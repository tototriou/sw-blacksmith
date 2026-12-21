# Profondeur « Exhaustif » — la recherche sans élimination heuristique

« Exhaustif » est le cinquième cran de la « Profondeur de recherche », après
Extrême
([ecran/conditions-et-reglages.md § Réglages avancés](ecran/conditions-et-reglages.md)).
La recherche part d'Extrême, dont les résultats s'affichent aussitôt, puis
lance un seul palier de plus, le plus large qu'elle s'autorise, qui vise une
recherche qu'aucune heuristique n'a amputée : son résultat contient alors tous
les builds valides, et l'optimum. Moyen reste le défaut.

**Dans l'application de bureau seulement**, aux deux formats de sa fenêtre
(décision de l'utilisateur). Sur le site, « Exhaustif » n'est pas proposé ; une
valeur « Exhaustif » venue d'une recette ou d'une session se montre et cherche
en Moyen (`profondeurPermise`), et l'import d'une recette le dit
(`optimizer.section.recette.exhaustifBureau`). Le CLI
(`scripts/optimizer-search.ts`) déroule les mêmes paliers.

## Paliers

Le premier palier est Extrême, 300 runes par emplacement (`PREMIER_PALIER`,
`src/lib/profondeurExhaustive.ts`). Après lui, un seul palier, choisi par
l'espace des demi-builds que les élagages sûrs laissent (`espaceDesMoities` :
le produit des runes sûres des trois emplacements de chaque moitié,
`SearchResult.poolsSurs`) :

- **espace d'au plus 6 millions** (`ESPACE_TOUT_MAX`) : un seul palier
  « toutes les runes, compartiments sans limite », au pré-filtrage du plus
  grand emplacement et à rétention sans limite (`bucketCap` infini,
  `parametresDuPalier`). Il est sans heuristique par construction : complet,
  il fait la recherche exhaustive. Les préréglages emboîtés n'y sont pas
  construits : la rétention sans limite garde déjà tout ce qu'ils retiendraient ;
- **au-delà** (ou runes sûres inconnues) : le palier de 38 400 runes par
  emplacement (`CAP_MAX`), au-delà des plus gros comptes connus, la rétention
  avec lui (`bucketCapFor` : chaque tranche d'un compartiment garde 22 500
  demi-builds à 300, 2 880 000 à 38 400 ; 25 fois moins sous « Interdire les
  broken sets »,
  [elagages.md § Interdire les broken sets](../../03-developpeur/optimizer/moteur/elagages.md#interdire-les-broken-sets)).
  Il peut rester amputé par la rétention : la série s'arrête là
  (`fin: 'dernier'`).

**Pas de paliers intermédiaires** (décision de l'utilisateur, 2026-12-21).
La série doublait le pré-filtrage d'Extrême jusqu'à 38 400 (600, 1 200…),
chaque palier une recherche entière dont rien ne s'affichait. Mesuré sur un
export réel (Lushen, Rage, Dégâts réels, CLI, un cœur) : 124 millions de
demi-builds sûrs, huit paliers et 7 minutes sans rien à l'écran ; les cinq
meilleurs builds étaient les mêmes à chaque palier (le 1 000e passait de
51 704 à 51 851) ; le palier de 38 400 lancé seul prend 2 minutes, au même
pic de mémoire que dans la série (environ 8 Go au CLI, atteint dès 19 200).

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
- **le palier après Extrême**, complet mais amputé par la rétention, ou un
  palier « toutes les runes » qui ne se dirait pas sans heuristique : il fait
  le résultat, et rien au-delà (jamais une boucle).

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

## Le palier complet est gardé, affiché, pas relancé

Pendant qu'un palier tourne, le précédent, complet, est **gardé** : son
classeur (le Worker qui tient le classement, avec ses résolveurs) reste à
l'écran et le nouveau palier reçoit le sien (`useBuildOptimSearch`, `Garde`).

- **Ses résultats restent affichés et utilisables** pendant le palier
  suivant (demande de l'utilisateur, 2026-12-21) : ses pages, sa photo (les
  chiffres des cartes), sa file de résolution qui continue ; un changement de
  tri ou de page va à son classeur, et à celui du palier en cours. Les pages
  du palier en cours attendent sa fin, aucune ne s'affiche avant
  (`enCoursRef` : la dernière page de la recherche en cours, affichée ou
  non ; `publicationRef` : la page à l'écran).
- Le palier finit complet : ses résultats remplacent ceux du gardé à
  l'écran, et l'ancien classeur est libéré.
- Le palier est coupé : son classeur est libéré, le gardé, déjà à l'écran,
  le reste tel quel, avec sa dernière page, son bilan et sa photo. Rien ne
  se relance.
- Perdu (panne de son Worker), le gardé est oublié et le palier en cours
  continue, sans repli.

**Mémoire** : le palier lancé pendant qu'un autre est gardé reçoit le reste
du plafond de builds (`plafondDuPalier` : le plafond moins les builds
gardés), pour que les deux classements tiennent ensemble dans son budget.

Le CLI garde de même le résultat du palier précédent.

Variante écartée : écrire le palier complet sur le disque pour le relire. Le
classement devrait être sérialisé puis relu, plus lentement qu'un classeur
gardé, pour le même pic de mémoire pendant le palier suivant.

## À l'écran

Pendant Extrême, les résultats arrivent en direct ; pendant le palier
suivant, ceux d'Extrême restent à l'écran. Une ligne au-dessus de la
progression nomme le palier (« Recherche exhaustive : palier Extrême », puis
« … palier toutes les runes, compartiments sans limite ; résultats du palier
Extrême affichés en attendant. » ou « … palier 38 400 runes par
emplacement ; … »). À la fin, elle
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
hook avec Workers simulés : paliers, palier gardé affiché pendant le suivant
et rendu, pages du palier en cours retenues jusqu'à sa fin, plafond réduit,
vue servie aux deux classeurs, palier « toutes les runes », arrêt sans
heuristique, Extrême saturé, palier au-delà du plafond, « Arrêter ») ; `tests/recherche-sans-heuristique.test.ts` (l'indicateur contre
une référence exhaustive à rétention étroite et sans limite, les runes sûres
et le pré-filtrage complet à 120 runes par emplacement, la source du Worker) ; `tests/rendu/optimizer-ecran.test.tsx`,
`testRenduOptimizerProfondeurExhaustive` (cran au bureau seulement, lignes de
progression) ; `tests/rendu/langue.test.tsx` (la ligne en anglais).
