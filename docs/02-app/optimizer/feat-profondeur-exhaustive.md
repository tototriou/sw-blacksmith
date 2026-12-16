# Profondeur « Exhaustif » — la recherche sans élimination heuristique

« Exhaustif » est le cinquième cran de la « Profondeur de recherche », après
Extrême
([ecran/conditions-et-reglages.md § Réglages avancés](ecran/conditions-et-reglages.md)).
La recherche part d'Extrême et monte palier par palier, jusqu'à une recherche
qu'aucune heuristique n'a amputée : son résultat contient alors tous les builds
valides, et l'optimum. Moyen reste le défaut.

**Dans l'application de bureau seulement**, aux deux formats de sa fenêtre
(décision de l'utilisateur). Sur le site, « Exhaustif » n'est pas proposé ; une
valeur « Exhaustif » venue d'une recette ou d'une session se montre et cherche
en Moyen (`profondeurPermise`), et l'import d'une recette le dit
(`optimizer.section.recette.exhaustifBureau`). Le CLI
(`scripts/optimizer-search.ts`) déroule les mêmes paliers.

## Paliers

Le premier palier est Extrême, 300 runes par emplacement (`PREMIER_PALIER`,
`src/lib/profondeurExhaustive.ts`). Après lui, deux façons de monter, choisies
par l'espace des demi-builds que les élagages sûrs laissent
(`espaceDesMoities` : le produit des runes sûres des trois emplacements de
chaque moitié, `SearchResult.poolsSurs`) :

- **espace d'au plus 6 millions** (`ESPACE_TOUT_MAX`) : un seul palier
  « toutes les runes, compartiments sans limite », au pré-filtrage du plus
  grand emplacement et à rétention sans limite (`bucketCap` infini,
  `parametresDuPalier`). Il est sans heuristique par construction : complet,
  il fait la recherche exhaustive. Les préréglages emboîtés n'y sont pas
  construits : la rétention sans limite garde déjà tout ce qu'ils retiendraient ;
- **au-delà** : le pré-filtrage double à chaque palier (600, 1 200, 2 400…
  jusqu'à 38 400, `CAP_MAX`), la rétention avec lui (`bucketCapFor` : chaque
  tranche d'un compartiment garde 22 500 demi-builds à 300, 45 000 à 600,
  90 000 à 1 200 ; 25 fois moins sous « Interdire les broken sets »,
  [elagages.md § Interdire les broken sets](../../03-developpeur/optimizer/moteur/elagages.md#interdire-les-broken-sets)).

Mesures sur un export réel (CLI, plafond d'un million, efficience, VIT ≥ 320) :
après les élagages sûrs, 94 à 215 runes par emplacement, déjà toutes gardées
par Extrême, mais une moitié compte 3,8 millions de demi-builds. Huit
doublements (environ 110 s cumulées, pic de 2,8 Go) ne prouvaient rien ; un
palier « toutes les runes » prouve la recherche exhaustive en 25 s (59 967
builds, pic de 2,6 Go). Le seuil est fixe, choisi avec l'utilisateur ; une
recherche qui garde peu de demi-builds reste vers 0,6 Go. Il borne aussi la
mémoire de la construction des moitiés, qu'aucun garde-fou ne surveille
([limites-connues.md](limites-connues.md)).

Les paliers sont emboîtés : un palier complet trouve tous les builds valides
du précédent, et d'autres
([elagages.md § Préréglages emboîtés](../../03-developpeur/optimizer/moteur/elagages.md#préréglages-emboîtés)).
Chaque palier est une recherche entière, au pré-filtrage du palier.

## Recherche « sans heuristique »

Le moteur dit, à la fin de chaque recherche, si une heuristique a pu écarter
un build (`SearchResult.sansHeuristique`). Deux conditions :

- **pré-filtrage complet** (`PreparedSearch.preFiltrageComplet`) : chaque
  emplacement garde toutes les runes que les élagages sûrs laissaient
  (principale imposée, dominance, faisabilité, et les runes hors combo d'un
  combo à coût complet, `filtreSurDuCombo`) ;
- **aucun compartiment plein** (`retentionPleine`, `src/lib/rechercheRunes.ts`)
  : aucun compartiment des deux moitiés construites n'atteint `bucketCap`.
  Un demi-build entre dans toutes les tranches de son compartiment, et une
  tranche n'évince qu'une fois pleine : sous le plafond, rien n'a été écarté.
  Un compartiment rempli pile au plafond compte comme plein (jamais un faux
  « oui »).

Le relevé se fait sur les moitiés construites, au Worker de recherche
(`runeBuildOptim.worker.ts`), au CLI (`scripts/lib/runSearch.ts`) et au moteur
synchrone (`searchBuildsSteps`). Un emplacement vidé par les élagages sûrs
(aucun build possible) rend une réponse vide exacte, donc « sans heuristique ».
L'indicateur ne dit rien de la troncature, qui se lit à côté (`truncated`).
L'optimum garanti l'est avec la réserve de la dominance : conditions, objectif
et efficience ([limites-connues.md](limites-connues.md)).

## Quand la série s'arrête

La règle est `suiteExhaustive`, la même à l'écran et au CLI :

- **un palier complet sans heuristique** (« toutes les runes » l'est
  toujours) : la recherche est exhaustive, son résultat est le résultat ;
- **un palier coupé** (plafond de builds, mémoire, filet de temps,
  « Arrêter ») : le palier complet qui le précède fait le résultat ;
- **Extrême coupé**, qui n'a rien avant lui : la série s'arrête là et garde
  ses builds (règle de l'utilisateur : une recette peu contrainte ne perd pas
  ses résultats) ;
- **un palier complet au-delà du plafond de builds** (`depasse`) : la
  recherche ne s'arrête plus au plafond, elle va au bout et ne garde que les
  meilleurs selon l'objectif (`auDelaDuPlafond`,
  [plafond-de-builds.md](../../04-decisions/adr/plafond-de-builds.md)). Ce palier, complet, fait le
  résultat (ses meilleurs viennent d'un espace plus large que ceux du palier
  gardé) et la série s'arrête là, comme saturée : un palier plus large
  trouverait encore plus de builds que le plafond n'en garde. S'il est aussi
  sans heuristique, la recherche reste exhaustive : ses meilleurs sont ceux de
  la recherche exacte ;
- **le dernier palier qui double**, complet, ou un palier « toutes les
  runes » qui ne se dirait pas sans heuristique (jamais une boucle).

Coupée par le plafond de builds ou par la mémoire, ou arrêtée au-delà du plafond
sans être sans heuristique, la recherche n'a pas pu être exhaustive : l'écran demande de **resserrer les critères**
(`EtatExhaustif.resserrer`). Il n'y a pas de budget de temps propre aux
paliers ; le filet de 10 minutes vaut pour l'ensemble, chaque palier reçoit ce
qu'il en reste (`filetDuPalier`).

⚠️ **Un palier coupé peut être moins bon que le palier complet qui le précède**
: il ne garde que les premiers builds visités. Mesuré sur un export réel
(VIT ≥ 300, efficience) : 600 runes par emplacement, saturé au million, meilleur
build 701,3 ; Moyen, complet, 732,9. D'où le repli sur le dernier palier
complet, jamais sur le palier coupé.

## Le palier complet est gardé, pas relancé

Pendant qu'un palier tourne, le précédent, complet, est **gardé** : son
classeur (le Worker qui tient le classement, avec ses résolveurs) est mis de
côté et le nouveau palier reçoit le sien (`useBuildOptimSearch`, `Garde`).

- Le palier finit complet : l'ancien classeur est libéré, le nouveau est
  gardé à son tour pendant le palier suivant.
- Le palier est coupé : son classeur est libéré, le gardé revient à l'écran
  tel quel, avec sa dernière page, son bilan et sa photo ; si l'écran a changé
  de tri pendant le palier coupé, le gardé reçoit la vue courante. Rien ne se
  relance.
- Le gardé continue son travail hors de l'écran (sa file de résolution) : ses
  pages attendent son retour, aucune ne s'affiche. Perdu (panne de son
  Worker), il est oublié et le palier en cours continue, sans repli.

**Mémoire** : le palier lancé pendant qu'un autre est gardé reçoit le reste
du plafond de builds (`plafondDuPalier` : le plafond moins les builds
gardés), pour que les deux classements tiennent ensemble dans son budget.

Le CLI garde de même le résultat du palier précédent.

Variante écartée : écrire le palier complet sur le disque pour le relire. Le
classement devrait être sérialisé puis relu, plus lentement qu'un classeur
gardé, pour le même pic de mémoire pendant le palier suivant.

## À l'écran

Pendant la recherche, chaque palier repart des résultats en direct ; une
ligne au-dessus de la progression nomme le palier (« Recherche exhaustive :
palier Extrême », puis « … palier toutes les runes, compartiments sans
limite » ou « … palier 600 runes par emplacement »). À la fin, elle
dit le palier complet sans heuristique, ou le palier atteint et la raison, ou
le palier coupé, sa raison et le palier gardé qui fait le résultat ; suivie,
sur le plafond ou la mémoire, de l'invitation à resserrer les critères
(`ProgressionRecherche`, `ligneExhaustif` ; textes
`optimizer.resultats.progression.exhaustif`).

## Recette

`slotFilterPreset: "exhaustif"` (`ProfondeurRecherche`, validé par
`PROFONDEURS_ACCEPTEES`). Un script qui ne déroule pas les paliers prend le
pré-filtrage du dernier (`capDeProfondeur`), et `chargerRecette` le signale.

## Tests

`tests/profondeur-exhaustive.test.ts` (règle, recette, CLI, source de l'écran,
hook avec Workers simulés : paliers, palier gardé et rendu, plafond réduit, vue
transmise, palier « toutes les runes », arrêt sans heuristique, Extrême saturé,
palier au-delà du plafond, « Arrêter ») ; `tests/recherche-sans-heuristique.test.ts` (l'indicateur contre
une référence exhaustive à rétention étroite et sans limite, les runes sûres
et le pré-filtrage complet à 120 runes par emplacement, la source du Worker) ; `tests/rendu/optimizer-ecran.test.tsx`,
`testRenduOptimizerProfondeurExhaustive` (cran au bureau seulement, lignes de
progression) ; `tests/rendu/langue.test.tsx` (la ligne en anglais).
