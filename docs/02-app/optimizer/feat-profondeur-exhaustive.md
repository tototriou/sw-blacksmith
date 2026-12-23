# Profondeur « Exhaustif » — la recherche sans élimination heuristique

« Exhaustif » est le cinquième cran de la « Profondeur de recherche », après
Extrême
([ecran/conditions-et-reglages.md § Réglages avancés](ecran/conditions-et-reglages.md)).
Elle prend toutes les runes que les élagages sûrs laissent. Quand les minimums
sont serrés, elle va droit au résultat exact, **en une étape** : le classement
contient tous les builds valides, et l'optimum. Quand ils sont lâches, elle
montre d'abord les builds d'Extrême, puis cherche plus large et ajoute ce
qu'elle trouve au même classement. Pour l'utilisateur, c'est toujours **une
seule recherche**. Moyen reste le défaut.

**Dans l'application de bureau seulement**, aux deux formats de sa fenêtre
(décision de l'utilisateur). Sur le site, « Exhaustif » n'est pas proposé ; une
valeur « Exhaustif » venue d'une recette ou d'une session se montre et cherche
en Moyen (`profondeurPermise`), et l'import d'une recette le dit
(`optimizer.section.recette.exhaustifBureau`). Le CLI
(`scripts/optimizer-search.ts`) déroule les mêmes étapes.

## Une étape, ou deux

La règle (`src/lib/profondeurExhaustive.ts`) et son déroulement
(`deroulerPaliers`) n'existent qu'une fois, pour le Worker de recherche et le
CLI. Tout part des **demi-builds utiles** (`src/lib/demiBuildsUtiles.ts`) :
ceux qu'au moins un demi-build de l'autre moitié complète jusqu'à tous les
minimums à la fois. Les autres n'entrent dans aucun build : les écarter n'est
pas une heuristique
([elagages.md § Demi-builds utiles](../../03-developpeur/optimizer/moteur/elagages.md#demi-builds-utiles)).
Les trier prend une à trois secondes, sans rien construire. Bas à Extrême trient
aussi les leurs, mais sur les seules runes de leur pré-filtrage, et sans les
garder tous quand ils sont nombreux
([elagages.md § Le tri avant la rétention](../../03-developpeur/optimizer/moteur/elagages.md#le-tri-avant-la-rétention)).

**En une étape** (`PALIER_DIRECT`), s'il y en a au plus quatre millions
(`UTILES_DIRECTS`) et qu'ils tiennent en mémoire : la recherche ne garde
qu'eux, sans pré-filtrage ni rétention, et rend le résultat exact.

**En deux étapes** au-delà (`TropDeDemiBuilds`), parce que les premiers builds
se feraient attendre des dizaines de secondes :

1. **Extrême** (`PALIER_EXTREME`) : 300 runes par emplacement, ses
   compartiments. Ses builds sont tous classés dès qu'elle finit. Si elle n'a
   rien écarté (`SearchResult.sansHeuristique`), la recherche est finie.
2. **Toutes les runes** de chaque emplacement que les élagages sûrs laissent.
   Si les demi-builds utiles tiennent en mémoire, elle ne garde qu'eux, et le
   résultat est exact ; sinon elle construit des compartiments agrandis
   (`bucketCap`, § Taille des compartiments).

Jamais d'autre étape : après la seconde, la recherche a pris tout ce que la
machine permet. Une étape ne change que `slotFilterCap`, `bucketCap`, `maxMs`
(le reste du filet de 10 minutes, commun à toutes) et le tri des demi-builds
utiles.

Mesuré sur un export réel (Lushen, Rage, Dégâts réels ; vrais Workers sous
Node, quatre cœurs, 16 Go), les minimums de la recette puis les mêmes baissés :

| Minimums | Demi-builds utiles | Déroulement | Premiers builds | Fin | Mémoire |
| --- | --- | --- | --- | --- | --- |
| ATQ 3 400, Taux Crit 100, Dgts Crit 220 | 584 552 | une étape | 3 s | 6 s | 1,4 Go |
| les mêmes, sans le tri des utiles | (18,95 millions sûrs) | deux étapes, 1 440 000 places | 3 s | 71 à 79 s | 7,1 Go |
| − 3 % | 2,95 millions | une étape | 12 s | 82 s, plafond de builds dépassé | 4,7 Go |
| − 7 % | 9,41 millions | deux étapes | 5 s | 206 s, plafond de builds dépassé | 10,9 Go |

Les deux premières lignes rendent les mêmes 547 913 builds.

La seconde étape est une recherche entière, qui retrouve les builds de la
première : le classement les écarte (§ Un seul classement).

**Sans le tri des utiles, ce sont les compartiments qui comptent**, pas les runes. Mesuré sur un
export réel (Lushen, Rage, Dégâts réels, CLI ; 147 à 860 runes par
emplacement après les élagages sûrs) :

| Recherche | Builds valides |
| --- | --- |
| Extrême | 400 558 |
| toutes les runes, compartiments d'Extrême (22 500 places) | 400 879 |
| toutes les runes, 90 000 places | 489 606 |
| toutes les runes, 360 000 places | 541 517 |
| toutes les runes, 1 440 000 places, ou sans limite | 547 913 |

## Taille des compartiments

Un compartiment réunit les demi-builds d'une moitié qui portent les mêmes
sets ; `bucketCap` est le nombre de places de chacune de ses tranches de
rétention
([elagages.md § Pré-filtrage heuristique et compartiments](../../03-developpeur/optimizer/moteur/elagages.md#pré-filtrage-heuristique-et-compartiments)).
Quand les demi-builds utiles ne tiennent pas en mémoire, la seconde étape
choisit cette taille avant de construire quoi que ce soit
(`placesDesCompartiments`), sur les **demi-builds sûrs**, ceux que les sets
laissent vivre :

- **sans limite** s'ils tiennent tous : au plus 40 % de
  la mémoire de la machine (`PART_DES_DEMI_BUILDS`), 40 millions en tout
  (`DEMI_BUILDS_MAX`, au-delà la construction prend des minutes) et 2^24 par
  compartiment (`COMPARTIMENT_MAX`, la limite d'un `Set`) ;
- **sinon la plus grande taille qui tient**, celle d'Extrême doublée autant
  de fois que possible, au moins une.

**Les demi-builds sûrs se comptent sans être construits**
(`compterLesDemiBuilds`, `SearchResult.demiBuildsSurs`, relevés dès Extrême) :
compartiment par compartiment, ceux que les sets demandés, le crédit de joker
et « Interdire les broken sets » laissent vivre. Le produit des runes par
emplacement surestime : sur la recherche ci-dessus, 124,6 millions de
triplets, dont 18,95 millions sûrs. Le compte est celui d'une construction
sans limite, au demi-build près (`testDemiBuildsSurs`).

**Leur poids** (`octetsDesDemiBuilds`) compte les colonnes, le rangement et
une copie par Worker d'appariement. Calé sur cette même recherche : 9,1 Go
mesurés au pic avec deux Workers, processus entier compris. Le même poids borne
les demi-builds utiles (`limiteDesUtiles`, `suiteExhaustive`), dont la
construction, sans tas ni `Set`, pèse moins.

La construction des moitiés n'a pas d'autre garde-fou que ce compte
([limites-connues.md](limites-connues.md)).

## Un seul classement

Quand il y a deux étapes, le Worker de recherche les mène dans le même flux, et le Worker de
classement les range ensemble
([pipeline.md § Une recherche qui en prolonge une autre](../../03-developpeur/optimizer/moteur/pipeline.md#une-recherche-qui-en-prolonge-une-autre)) :

- **les builds d'Extrême restent**, triables, filtrables et validables,
  pendant toute la seconde étape ;
- **les nouveaux builds les rejoignent** toutes les quelques secondes, chacun
  à son rang ; un build retrouvé ne compte et ne paraît qu'une fois ;
- **au-delà du plafond de builds**, les meilleurs selon l'objectif
  remplacent les moins bons, comme dans toute recherche
  ([plafond-de-builds.md](../../04-decisions/adr/plafond-de-builds.md)) : le
  plafond, entier pour les deux étapes, n'arrête jamais la recherche ;
- **coupée, elle garde tout** ce qui est trouvé : la seconde étape ne fait
  qu'ajouter, jusque dans la panne d'un de ses Workers.

Le résultat est celui d'une seule recherche aux paramètres de la seconde
étape : exacte, elle contient tous les builds ; à compartiments limités, l'union
des préréglages emboîtés contient déjà les builds d'Extrême
([elagages.md § Préréglages emboîtés](../../03-developpeur/optimizer/moteur/elagages.md#préréglages-emboîtés)).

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
  « oui »). Sans plafond, comme pour les demi-builds utiles, rien ne déborde.

Le relevé se fait sur les moitiés construites, au Worker de recherche
(`runeBuildOptim.worker.ts`), au CLI (`scripts/lib/runSearch.ts`) et au moteur
synchrone (`searchBuildsSteps`). Un emplacement vidé par les élagages sûrs
(aucun build possible) rend une réponse vide exacte, donc « sans heuristique ».
L'indicateur ne dit rien de la troncature, qui se lit à côté (`truncated`).
L'optimum garanti l'est avec la réserve de la dominance : conditions, objectif
et efficience ([limites-connues.md](limites-connues.md)).

## Quand elle s'arrête

`suiteExhaustive` donne l'étape suivante ou la raison de s'arrêter
(`FinExhaustive`) :

- `exhaustif` : une étape complète sans heuristique ; le classement est
  celui de la recherche exacte ;
- `dernier` : la seconde étape est allée au bout, mais des compartiments ont
  débordé ; des builds peuvent manquer ;
- `memoire`, `temps` (le filet de 10 minutes), `arret` (« Arrêter »),
  `erreur` (un Worker tombé) : coupée, elle garde ce qui est trouvé. Seule la
  mémoire invite à resserrer les critères (`EtatExhaustif.resserrer`).

## À l'écran

Une ligne au-dessus de la progression (`ProgressionRecherche`,
`ligneExhaustif` ; textes `optimizer.resultats.progression.exhaustif`) dit :

- pendant la recherche en une étape, « Recherche exhaustive : toutes les runes,
  sans rien écarter. » ;
- en deux, l'étape : « Recherche exhaustive, étape 1 sur 2 : profondeur
  Extrême. », puis « … étape 2 sur 2 : toutes les runes, compartiments sans
  limite. Les nouveaux builds rejoignent le classement. », ou « compartiments
  de N places » ;
- à la fin, « terminée et complète », « terminée » avec les compartiments
  qui ont débordé, ou « arrêtée » (« à l'étape N sur 2 » s'il y en a deux) et
  sa raison.

La ligne d'une étape paraît dès le lancement ; le temps de compter les
demi-builds utiles, celle d'Extrême peut la remplacer. Une étape qui range et
compte des millions de demi-builds avant ses premiers builds le montre en
pourcentage
([pipeline.md § Choix du régime](../../03-developpeur/optimizer/moteur/pipeline.md#choix-du-régime)),
et les builds d'Extrême restent utilisables pendant ce temps.

L'écran ne parle jamais de « runes par emplacement » pour la seconde étape :
elle les prend toutes.

## Recette

`slotFilterPreset: "exhaustif"` (`ProfondeurRecherche`, validé par
`PROFONDEURS_ACCEPTEES`). Un script qui ne déroule pas les étapes prend un
pré-filtrage qui garde toutes les runes (`capDeProfondeur`), et
`chargerRecette` le signale.

## Ce qui a été écarté

- **Des étapes intermédiaires** (pré-filtrage doublé de 600 à 38 400, retirées
  le 2026-12-21) : chacune une recherche entière, huit sur l'export ci-dessus
  et sept minutes, pour les mêmes cinq meilleurs builds.
- **Toujours commencer par Extrême** (retiré le 2026-12-23) : avec des minimums
  serrés, la seconde étape construisait 18,95 millions de demi-builds, dont
  97 % n'entraient dans aucun build, et la recherche exacte finit en moins de
  temps qu'Extrême seul.
- **Toujours une seule étape** tant que la mémoire suffit : avec 9,41 millions
  de demi-builds utiles, la fin arrive un peu plus tôt (171 s au lieu de
  206 s), mais le premier build se fait attendre 37 s au lieu de 5 s.
- **Garder le classement d'Extrême à côté de celui de la seconde étape**, et
  choisir l'un des deux à la fin (retiré le 2026-12-23) : les nouveaux builds
  ne se voyaient qu'à la fin, le plafond se partageait entre les deux, et une
  seconde étape coupée était jetée.

## Tests

- `tests/demi-builds-utiles.test.ts` : aucun demi-build utile perdu contre
  toutes les paires jugées une à une, mêmes builds et mêmes quasi-succès
  qu'une recherche sans limite, compartiments identiques à ceux d'une
  construction, l'échelle de 200 000 demi-builds, la limite de nombre ;
- `tests/profondeur-exhaustive.test.ts` : la règle (une étape ou deux, taille
  des compartiments selon la mémoire, raisons d'arrêt), le déroulement des
  étapes, la recette et le CLI, la source de l'écran ;
- `tests/recherche-sans-heuristique.test.ts` : l'indicateur contre une
  référence exhaustive, le compte des demi-builds sûrs contre une construction sans
  limite, la source du Worker ;
- `tests/selection-meilleurs.test.ts` : la seconde étape contre un seul flux
  sans doublon, à la sélection (`testSelectionMeilleursProlongee`), au
  classeur (`testClassementProlonge`) et au CLI ;
- `tests/rendu/optimizer-ecran.test.tsx`,
  `testRenduOptimizerProfondeurExhaustive` (cran au bureau seulement, lignes
  de progression) ; `tests/rendu/langue.test.tsx` (la ligne en anglais).
