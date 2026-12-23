# Profondeur « Exhaustif » — la recherche sans élimination heuristique

« Exhaustif » est le cinquième cran de la « Profondeur de recherche », après
Extrême
([ecran/conditions-et-reglages.md § Réglages avancés](ecran/conditions-et-reglages.md)).
Pour l'utilisateur, c'est **une seule recherche** : elle montre d'abord les
builds d'Extrême, puis cherche avec toutes les runes et des compartiments
aussi grands que la mémoire de la machine le permet, et ajoute ce qu'elle
trouve au même classement. Quand les compartiments tiennent sans limite,
aucune heuristique n'ampute la recherche : le classement contient tous les
builds valides, et l'optimum. Moyen reste le défaut.

**Dans l'application de bureau seulement**, aux deux formats de sa fenêtre
(décision de l'utilisateur). Sur le site, « Exhaustif » n'est pas proposé ; une
valeur « Exhaustif » venue d'une recette ou d'une session se montre et cherche
en Moyen (`profondeurPermise`), et l'import d'une recette le dit
(`optimizer.section.recette.exhaustifBureau`). Le CLI
(`scripts/optimizer-search.ts`) déroule les mêmes étapes.

## Une recherche, deux étapes

Décision de l'utilisateur (2026-12-23) : « Exhaustif » se comporte comme une
recherche normale, et ce sont les compartiments qui grandissent. La règle
(`src/lib/profondeurExhaustive.ts`) et son déroulement (`deroulerPaliers`)
n'existent qu'une fois, pour le Worker de recherche et le CLI :

1. **Extrême** (`PREMIER_PALIER`) : 300 runes par emplacement, ses
   compartiments. Ses builds sont tous classés dès qu'elle finit. Si elle n'a
   rien écarté (`SearchResult.sansHeuristique`), la recherche est finie.
2. **Toutes les runes** de chaque emplacement que les élagages sûrs laissent
   (`SearchResult.poolsSurs`), et des compartiments agrandis (`bucketCap`,
   § Taille des compartiments).

Jamais d'autre étape : après la seconde, la recherche a pris tout ce que la
machine permet. Une étape ne change que `slotFilterCap`, `bucketCap` et
`maxMs`, le reste du filet de 10 minutes, commun aux deux.

La seconde étape est une recherche entière, qui retrouve les builds de la
première : le classement les écarte (§ Un seul classement).

**Ce sont les compartiments qui comptent**, pas les runes. Mesuré sur un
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
La seconde étape choisit sa taille avant de construire quoi que ce soit
(`placesDesCompartiments`) :

- **sans limite** si tous les demi-builds utiles tiennent : au plus 40 % de
  la mémoire de la machine (`PART_DES_DEMI_BUILDS`), 40 millions en tout
  (`DEMI_BUILDS_MAX`, au-delà la construction prend des minutes) et 2^24 par
  compartiment (`COMPARTIMENT_MAX`, la limite d'un `Set`) ;
- **sinon la plus grande taille qui tient**, celle d'Extrême doublée autant
  de fois que possible, au moins une.

**Les demi-builds utiles se comptent sans être construits**
(`compterLesDemiBuilds`, `SearchResult.demiBuildsSurs`, relevés dès Extrême) :
compartiment par compartiment, ceux que les sets demandés, le crédit de joker
et « Interdire les broken sets » laissent vivre. Le produit des runes par
emplacement surestime : sur la recherche ci-dessus, 124,6 millions de
triplets, dont 18,95 millions utiles. Le compte est celui d'une construction
sans limite, au demi-build près (`testDemiBuildsSurs`).

**Leur poids** (`octetsDesDemiBuilds`) compte les colonnes, le rangement et
une copie par Worker d'appariement. Calé sur cette même recherche : 9,1 Go
mesurés au pic avec deux Workers, processus entier compris. Une machine de
32 Go la mène sans limite avec six Workers ; une machine de 16 Go prend
1 440 000 places, et trouve les mêmes 547 913 builds (109 s en tout sur
quatre cœurs, dont 11 s pour Extrême).

La construction des moitiés n'a pas d'autre garde-fou que ce compte
([limites-connues.md](limites-connues.md)).

## Un seul classement

Le Worker de recherche mène les deux étapes dans le même flux, et le Worker de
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

Le résultat est celui d'une seule recherche au pré-filtrage et aux
compartiments de la seconde étape : l'union des préréglages emboîtés contient
déjà les builds d'Extrême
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
  « oui »).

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

- pendant la recherche, l'étape : « Recherche exhaustive, étape 1 sur 2 :
  profondeur Extrême. », puis « … étape 2 sur 2 : toutes les runes,
  compartiments sans limite. Les nouveaux builds rejoignent le classement. »,
  ou « compartiments de N places » ;
- à la fin, « terminée et complète », « terminée » avec les compartiments
  qui ont débordé, ou « arrêtée à l'étape N sur 2 » et sa raison.

La seconde étape range et compte des millions de demi-builds avant ses premiers
nouveaux builds : la progression le montre en pourcentage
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
- **Garder le classement d'Extrême à côté de celui de la seconde étape**, et
  choisir l'un des deux à la fin (retiré le 2026-12-23) : les nouveaux builds
  ne se voyaient qu'à la fin, le plafond se partageait entre les deux, et une
  seconde étape coupée était jetée.

## Tests

- `tests/profondeur-exhaustive.test.ts` : la règle (taille des compartiments
  selon la mémoire, raisons d'arrêt), le déroulement des étapes, la recette et
  le CLI, la source de l'écran ;
- `tests/recherche-sans-heuristique.test.ts` : l'indicateur contre une
  référence exhaustive, le compte des demi-builds contre une construction sans
  limite, la source du Worker ;
- `tests/selection-meilleurs.test.ts` : la seconde étape contre un seul flux
  sans doublon, à la sélection (`testSelectionMeilleursProlongee`), au
  classeur (`testClassementProlonge`) et au CLI ;
- `tests/rendu/optimizer-ecran.test.tsx`,
  `testRenduOptimizerProfondeurExhaustive` (cran au bureau seulement, lignes
  de progression) ; `tests/rendu/langue.test.tsx` (la ligne en anglais).
