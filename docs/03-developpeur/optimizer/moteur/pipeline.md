# Pipeline de la recherche de runes

Voir aussi : elagages.md, artefacts.md, ../../../02-app/optimizer/ (feat-interruption.md, ecran/resultats.md), ../invariants/README.md.

Ce fichier suit une recherche dans l'ordre où le code l'exécute, une section
par étape : ce qu'elle fait, le fichier et la fonction qui la portent, et le
fichier qui la détaille. Il va du clic qui lance la recherche au résultat
affiché. La préparation, la construction des deux moitiés et leur
appariement trouvent les candidats, notés avec une paire d'artéfacts
supposée. Dès l'appariement, une file résout l'équipement réel des meilleurs
d'entre eux (paire d'artéfacts et relique), dans un Worker dédié quand il est
disponible. L'écran n'affiche que les builds ainsi vérifiés, sauf quand
l'optimisation d'artéfacts est coupée. La dernière section dit ce qu'un arrêt
avant terme rend. Les contraintes à ne pas casser sont dans
[../invariants/algorithme.md](../invariants/algorithme.md),
[../invariants/artefacts.md](../invariants/artefacts.md),
[../invariants/resultats.md](../invariants/resultats.md) et
[../invariants/workers.md](../invariants/workers.md).

| Étape | Fichier | Fonction | Détail |
| --- | --- | --- | --- |
| Lancement | `src/hooks/useBuildOptimSearch.ts` | `useBuildOptimSearch` (`run`, `stop`, `cancel`) | [02-app/optimizer/feat-interruption.md](../../../02-app/optimizer/feat-interruption.md) |
| Préparation | `src/workers/prepareForSearch.ts`, `src/lib/runeBuildOptim.ts` | `prepareOrRefuse`, `prepareSearch` | [elagages.md](elagages.md) |
| Construction des moitiés | `src/workers/runeBuildOptim.worker.ts`, `src/workers/buildHalf.worker.ts`, `src/lib/constructionTriee.ts`, `src/lib/demiBuildsUtiles.ts`, `src/lib/rechercheRunes.ts`, `src/lib/constructionRapide.ts`, `src/lib/demiBuildsTypes.ts` | `trierLesPrereglages`, `buildHalfInWorker`, `construireMoitieTypee`, `construireMoitieRapideTypee` | [elagages.md](elagages.md) |
| Choix du régime | `src/workers/runeBuildOptim.worker.ts`, `src/workers/parallelPairing.ts`, `src/lib/appariementRapide.ts`, `src/lib/tranchesDeNote.ts` | `compartimentsDuParcours`, `analyserEspace` (`releverLignes`, `verifierEtEncoder`), `regimeAppariement`, `nombreDeTravailleurs` | [parallelisation.md](parallelisation.md) |
| Appariement séquentiel | `src/workers/pairingDriver.ts`, `src/lib/rechercheRunes.ts`, `src/lib/appariementRapide.ts` | `lancerAppariement`, `drivePairing`, `apparier`, `apparierRapide` | [elagages.md](elagages.md), [02-app/optimizer/feat-interruption.md](../../../02-app/optimizer/feat-interruption.md) |
| Appariement parallèle | `src/lib/appariementRapideParallele.ts`, `src/workers/appariementRapide.worker.ts`, `src/lib/travailleurAppariement.ts`, `src/lib/appariementRapide.ts` | `apparierRapideEnParallele`, `servirAppariement`, `parcourirMorceau` | [parallelisation.md](parallelisation.md) |
| Fin de l'appariement | `src/workers/runeBuildOptim.worker.ts`, `src/hooks/useBuildOptimSearch.ts` | `useBuildOptimSearch` | — |
| Résolution de l'équipement d'un build | `src/lib/relicQueue.ts`, `src/lib/resolutionRapide.ts`, `src/lib/resolutionExhaustive.ts` | `entreeResolutionDuBuild`, `resoudreEquipementDuBuild`, `resoudreEquipementDuBuildRapide`, `resoudreEquipementDuBuildExhaustif` | [artefacts.md](artefacts.md), [reliques.md](reliques.md) |
| Worker de résolution | `src/workers/resolution.worker.ts`, `src/workers/resolutionBody.ts`, `src/workers/resolutionDistante.ts` | `CorpsResolution`, `ResolutionDistante` | [parallelisation.md](parallelisation.md) |
| File de résolution | `src/lib/classementCompact.ts`, `src/workers/resolutionDistante.ts` | `CorpsClassement`, `ResolutionDistante` | [artefacts.md](artefacts.md) |
| Résultat affiché | `src/lib/classementCompact.ts`, `src/lib/artifactQueue.ts`, `src/components/outils/OptimizerSection.tsx` | `InstantaneClassement`, `compteConfirmeDesComptes`, `compteAffichable` | [02-app/optimizer/ecran/resultats.md](../../../02-app/optimizer/ecran/resultats.md) |
| Interruption | `src/hooks/useBuildOptimSearch.ts`, `src/workers/runeBuildOptim.worker.ts`, `src/workers/pairingDriver.ts` | `stop`, `drivePairing` | [02-app/optimizer/feat-interruption.md](../../../02-app/optimizer/feat-interruption.md) |

## Lancement

`handleSearch` (`src/components/outils/OptimizerSection.tsx`) construit les
`SearchParams` et appelle `run`, que fournit `useBuildOptimSearch`
(`src/hooks/useBuildOptimSearch.ts`) ; le hook est instancié une seule fois,
par `useOptimizerState`. `run` termine d'abord la recherche en cours
(`cancel`, qui appelle `terminate()` sur le Worker), remet à zéro statut,
résultat, progression et refus, retient le contexte relique de la recherche
lancée (`relicContext`), puis crée un Worker neuf sur
`src/workers/runeBuildOptim.worker.ts` et lui poste les `SearchParams`.

Chaque `run` incrémente un numéro de recherche (`runIdRef`) : un message
d'un Worker déjà remplacé est ignoré, même s'il arrive après le lancement
suivant. Le Worker répond par cinq sortes de messages (`WorkerResponse`) :
bloc de candidats, progression, résultat, refus, erreur. Le statut (`BuildOptimStatus`) passe à
`running`, puis à `done`, `refused` ou `error` ; `reset` revient à `idle`
sans relancer. `stop` poste `{ stop: true }` au Worker : l'arrêt coopératif,
décrit dans
[02-app/optimizer/feat-interruption.md § Interruption — filet de temps, pré-filtrage et arrêt manuel](../../../02-app/optimizer/feat-interruption.md#interruption--filet-de-temps-pré-filtrage-et-arrêt-manuel).

## Préparation

Le Worker (`self.onmessage` de `runeBuildOptim.worker.ts`) note l'instant de
départ (`startedAt`), puis appelle `prepareOrRefuse`
(`src/workers/prepareForSearch.ts`). Celui-ci enveloppe `prepareSearch`
(`src/lib/runeBuildOptim.ts`) et rend l'une de quatre issues nommées
(`PrepareOutcome`) :

- `refus` — `prepareSearch` a levé `RechercheRefusee` : pool de reliques
  vide en mode `recherche`, testé avant toute construction. Le Worker poste
  un message `refus`, le hook passe en `refused`.
- `error` — toute autre exception : message `error`, statut `error`.
  L'enveloppe existe parce qu'un rejet non intercepté dans le gestionnaire
  `async` du Worker ne produit ni réponse ni `onerror` côté parent : l'écran
  resterait en `running`.
- `empty` — `prepareSearch` a rendu `null`, un emplacement étant vide après
  le pré-filtrage : résultat vide, non tronqué.
- `prepared` — la `PreparedSearch`, que partagent les deux moitiés et
  l'appariement.

`prepareSearch` fixe les plafonds (`maxCollected`, défaut `MAX_COLLECTED`,
l'infini quand l'appelant garde les meilleurs au-delà, `auDelaDuPlafond` ;
`maxMs`, défaut `DEFAULT_MAX_MS` ; taille du pré-filtrage `slotFilterCap`,
défaut `MAX_PER_SLOT_MATCH`), pose son propre `startedAt`, dérive les bornes
des conditions minimum et maximum (`deriveMinMaxContext`) et les stats
protégées à la rétention (`retentionKeys` : minimums demandés et stats de
l'objectif ; `objectiveKeys` : l'objectif seul). Suivent quatre étages, dans
l'ordre de `PrepareStage` :

1. `mainstat` — `mainStatFilteredBySlot` : le pool par emplacement, la
   statistique principale imposée appliquée.
2. `dominance` — `contexteDominance`, puis `pruneDominated` emplacement par
   emplacement.
3. `feasibility` — `eliminateInfeasible`.
4. `filterslot` — `filterSlot`, le pré-filtrage heuristique.

L'observateur facultatif `onStage` reçoit l'état après chaque étage ; omis,
il ne change rien. Enfin, `prepareSearch` calcule ce que moitiés et
appariement partagent : pièces exigées par set demandé (`requiredPieces`),
crédit de joker Intangible (`jokerCredit`, par `anyJokerAvailable`), nombre
maximal de pièces de chaque set que l'AUTRE moitié peut apporter
(`maxSetCountsForSlots` : `maxSetsForA` sur les indices 3 à 5, `maxSetsForB`
sur 0 à 2) et capacité des compartiments (`bucketCap`, `bucketCapFor` de la
taille du pré-filtrage sauf valeur passée). Les élagages et le pré-filtrage
eux-mêmes : [elagages.md § Élagages sûrs](elagages.md),
[elagages.md § Élagage sûr — faisabilité](elagages.md) et
[elagages.md § Pré-filtrage heuristique et compartiments](elagages.md).

## Construction des moitiés

Le Worker trie d'abord les demi-builds utiles (`trierLesPrereglages`,
`src/lib/constructionTriee.ts`). Le tri rend lui-même les compartiments d'un
préréglage, sans Worker, sauf quand les minimums n'écartent presque rien
([elagages.md § Le tri avant la rétention](elagages.md#le-tri-avant-la-rétention)).
Tout le reste de cette section décrit ce qu'il ne rend pas : son `lanceur` se
glisse devant celui des Workers, et l'union, elle, ne change pas.

Le Worker construit les moitiés en parallèle, UN Worker enfant par moitié
ET par préréglage construit (`construireMoitiesEmboiteesTypees`,
`src/lib/constructionEmboitee.ts`, avec `buildHalfInWorker` sur
`src/workers/buildHalf.worker.ts`) : le préréglage de la recherche, puis
chaque préréglage plus étroit (`PreparedSearch.cransEmboites`, préréglages
emboîtés), soit 2 Workers à Bas et jusqu'à 8 à Extrême, tous lancés
ensemble. La moitié A porte sur les indices d'emplacement 0 à 2 avec
`maxSetsForA`, la moitié B sur 3 à 5 avec `maxSetsForB`. Chaque requête
(`BuildHalfRequest` = `RequeteMoitie`, produite par `requetesDeLaMoitie`,
jamais assemblée à la main) porte UN préréglage : son rang
(`rangPrereglage` : 0 pour celui de la recherche, puis l'ordre de
`cransEmboites`, par lequel un outil de mesure repère le fil de la
recherche), son pool, son `bucketCap`,
son crédit de joker, les bornes de sets de l'autre moitié tirées de son
pool, les champs communs de `PreparedSearch`, `cransEmboites` vide, et
`combosOrderMode` repris des `SearchParams`. Le champ
`adaptiveTrancheWeighting` est retiré. Les deux moitiés sont indépendantes :
chacune ne lit que des bornes calculées par la préparation, jamais l'autre
moitié construite.

Chaque Worker enfant pilote le générateur `construireMoitieTypee`
(`src/lib/rechercheRunes.ts`) jusqu'au bout, poste sa progression au plus
une fois par palier de temps, puis un dernier point de passage garanti, puis
ses compartiments (`CompartimentType[]`), dont les tampons sont transférés.
Le Worker de recherche fait l'union des
rétentions de chaque moitié (`UnionDesRetentionsTypees`) dans l'ORDRE des
préréglages, du préréglage de la recherche au plus étroit, quel que soit
l'ordre d'arrivée des Workers : il rend exactement ce que `construireMoitieTypee`
rend d'un bloc, préréglage après préréglage, dans un seul fil
(`tests/retention-emboitee.test.ts`). Pourquoi des Workers séparés plutôt
qu'une seule passe qui remplirait la liste de chaque préréglage :
[elagages.md § Préréglages emboîtés](elagages.md#préréglages-emboîtés).

La progression d'une moitié est UN compte, `scanned` sur `total` : la somme
de ce qu'ont parcouru ses Workers (les runes du premier emplacement de leur
pool), sur la somme de leurs totaux (`totalConstruction` ; une même rune
compte une fois par préréglage). À Moyen, `total` vaut donc les runes du
premier emplacement de Moyen plus celles de Bas ; à Bas, celles de Bas
seules. Le Worker de recherche relaie chaque somme sans palier
supplémentaire (`phase: 'building'`), et le hook garde la progression des
deux moitiés séparément (`halves.A`, `halves.B`). Le compte ne recule jamais
et finit à `total`. Ce n'est pas une mesure du travail : une rune d'un
préréglage plus étroit coûte moins (ses deux autres emplacements sont plus
petits), et ses Workers finissent avant celui du préréglage de la recherche.
Quand le tri a répondu pour le préréglage de la recherche, ces messages ne
partent pas : l'écran montre la progression du tri (`phase: 'espace'`, étape
`tri`).

Hors Worker, `construireMoitieTypee` fait le
même travail d'un bloc : le préréglage de la recherche, puis chaque
préréglage plus étroit, et l'union au fil de l'eau ; le compte de sa
progression enchaîne les préréglages dans cet ordre. Sans préréglage plus
étroit (Bas), le résultat et les points de passage sont ceux du préréglage
seul. Détail :
[elagages.md § Préréglages emboîtés](elagages.md#préréglages-emboîtés).

La construction énumère les combinaisons des trois emplacements de la moitié
et les range en compartiments, par le compte exact de pièces de chaque set
demandé et le nombre de jokers (`bucketKeyOf`). Elle coupe une branche qui
porterait deux jokers ou qui ne peut plus compléter un set demandé
(`stillFeasible`), retient les combinaisons dans plusieurs tas en parallèle
(`heapPush`), bornés à partir de `bucketCap`, et rend les compartiments triés
par potentiel décroissant ; `combosOrderMode` ordonne les combinaisons à
l'intérieur d'un compartiment. Détail :
[elagages.md § Pré-filtrage heuristique et compartiments](elagages.md).

`construireMoitieTypee` confie la construction de chaque préréglage à un noyau
sur tableaux typés, `construireMoitieRapideTypee` (`src/lib/constructionRapide.ts`),
qui rend exactement les compartiments de `buildBuckets`, la référence :

- aucune allocation par combinaison : les sommes de chaque triplet vont dans
  un tampon, son compartiment est un entier (comptes en base 4, jokers en
  tête), une entrée de tas un couple (score, code du triplet) ; les
  triplets restés dans les tas sont dédupliqués dans le même ordre, puis
  écrits directement dans les colonnes de `ColonnesCombos`
  (`src/lib/demiBuildsTypes.ts`) : trois identifiants, pourcentages et
  valeurs plates des stats suivies, score générique, tous en `Float64Array`.
  Aucun `HalfCombo` entre la construction et l'appariement de l'écran ;
- mêmes nombres au bit près : mêmes expressions dans le même ordre
  (`p0 + p1 + p2`, `ceil(b × pct / 100) + flat`, la tranche combinée sommée
  minimum par minimum) ; même tas, comparaison par comparaison et échange
  par échange, donc mêmes ex æquo et même ordre final ;
- le code d'un triplet, `(idx0 × n1 + idx1) × n2 + idx2`, croît dans l'ordre
  d'énumération de `buildBuckets` : il donne l'ordre de création des
  compartiments et celui des clés de `maxPct`/`maxFlat` ;
- les triplets qu'aucun tas n'accepterait ne sont ni sommés, ni notés, ni
  poussés : sur une recherche réelle, 90 à 96 % de ceux que les filtres de
  set laissent passer (Kinki Moyen, Eivor, Kinki Extrême). Un tas plein
  refuse une note `≤` sa racine sans rien changer, et sa racine ne fait que
  croître : pour chaque ligne `(idx0, idx1)`, `candidatsDeLaLigne` majore la
  note de chaque tranche par une expression linéaire en la troisième rune
  (`ceil(x) < x + 1`, marge relative de 1e-9 pour l'arrondi ; efficience et
  stats sans pourcentage bornées exactement), triée d'avance par classe
  (set, joker) de la troisième rune, et ne garde que les runes qui peuvent
  battre la racine d'au moins une tranche de leur compartiment. Les triplets
  écartés étendent quand même `maxPct`/`maxFlat`, d'un coup par classe
  (`fl(a + max c) = max fl(a + c)`, l'addition flottante étant monotone).
  Une classe se traite triplet par triplet si son compartiment n'existe
  pas encore, si un de ses tas n'est pas plein, ou si elle poserait la
  première borne non nulle d'une stat ; l'élagage s'abstient sur une
  contribution non finie ou au-delà de 1e12. Les candidats gardent l'ordre
  des codes : mêmes tas, mêmes ex æquo, mêmes bornes
  (`tests/construction-elagage.test.ts`, contre la même construction sans
  élagage) ;
- le même point de passage, une fois par rune du premier emplacement.

L'union conserve aussi des colonnes : elle copie seulement les lignes
manquantes des crans plus étroits, puis trie les indices par
`ordonnerCombos`, le tri stable partagé avec la référence objet. Comptes,
jokers, bornes et potentiel restent des métadonnées par compartiment.
`Float64` préserve les entrées fractionnaires ; les codes des triplets
passent d'`Int32` à `Float64` au-delà de 2³¹ − 1, les capacités des tas ne
sont pas tronquées en entiers 32 bits. La comparaison de capacité garde
la sémantique de `heapPush`, y compris pour un override fractionnaire,
négatif ou infini.

La référence objet reste disponible à l'outillage : `construireMoitie`
(CLI), `construireMoitieRapide` et
`objetsDesCompartiments` matérialisent les objets quand leur consommateur
en a besoin. `motifRepliConstruction` garde les replis de cette API objet
vers `buildBuckets` (traceur, codes ou capacités hors Int32). Un traceur
de diagnostic demande cette référence, jamais le chemin de l'écran.
`searchBuildsSteps` construit directement les deux moitiés en colonnes, sans le
tri : c'est la recherche de référence des tests et des outils.
Le harnais et le CLI suivent le chemin de l'écran : `construireMoitiesEnParallele`
trie, puis orchestre `construireMoitiesEmboiteesTypees` ; chaque fil Node appelle
`construireMoitieTypee` et transfère les tampons des colonnes. Les outils
qui lisent encore les runes des `HalfCombo` passent explicitement par
`construireMoitiesObjetsEnParallele`. Les diagnostics `--suivre` adaptent
seulement les moitiés suivies, hors des chronos de phase ; le traceur séquentiel
garde son adaptation objet à l'entrée de `pairBuckets`.

Un arrêt pendant cette phase termine tous les Workers enfants de construction
(`terminate()`) et rejette l'attente (`stopBuildReject`) : la recherche rend
un résultat vide, tronqué, aucune paire n'ayant encore été examinée. Une
erreur d'un Worker enfant suit le même chemin : résultat vide tronqué, pas le
statut `error`.

## Choix du régime

Les deux moitiés construites, le Worker relève l'indicateur « sans
heuristique » sur leurs compartiments (`sansHeuristiqueDe`), puis fixe ce que
l'appariement parcourt (`compartimentsDuParcours`, src/lib/tranchesDeNote.ts) :
ces compartiments, ou, pour une grande recherche au-delà du plafond en PV
effectifs et en Dégâts réels, leurs tranches de note
([§ Au-delà du plafond, les paires les mieux notées d'abord](#au-delà-du-plafond-les-paires-les-mieux-notées-dabord)).
Tout ce qui suit se fait sur ce qui est parcouru.

Le Worker analyse une seule fois l'espace à parcourir,
`analyserEspace(prepared, bucketsA, bucketsB)` (`EspaceAppariement`) :

- le relevé des lignes (`releverLignes`) : dans l'ordre de `pairBuckets`,
  chaque paire de compartiments ouverte et, pour chacun de ses comboA, le
  verdict de `comboAFeasible`, avec les mêmes tests que `pairBuckets`
  (`satisfiesSets`, jokers, `bucketPairFeasibleMin`, `comboAFeasible`). Son
  `total` est le nombre de paires que l'appariement examinera s'il va au bout
  (`compterPaires` en rend le seul total) ;
- le contrat numérique du noyau et, s'il tient, l'encodage des compartiments,
  en une lecture des demi-builds (`verifierEtEncoder`).

Le tri des demi-builds utiles, à la place de la construction
([elagages.md § Demi-builds utiles](elagages.md#demi-builds-utiles)),
le rangement par note et cette analyse tiennent un seul fil, celui du
Worker : quelques dixièmes de seconde d'ordinaire, des dizaines de secondes
quand les compartiments comptent des millions de demi-builds. Chacun reçoit
donc un `Avancer` facultatif (`src/lib/progressionEspace.ts`), à qui il dit la
part faite, et `suiviDeLEspace` en tire une seule barre pour tous
(`phase: 'espace'`, étapes `tri`, `rangement`, `comptage`, puis `lancement`, barre
pleine, le temps que les Workers reçoivent leurs tableaux) : elle ne recule pas,
un message part au plus tous les `PROGRESS_THROTTLE_MS`, et rien n'est montré
d'un espace analysé plus vite que cela. Les poids des étapes sont des durées
relevées sur une recherche ; ils ne servent qu'à la barre. Suivis ou non, ces
calculs rendent la même chose (`tests/tranches-de-note.test.ts`,
`tests/progression-espace.test.ts`). ⚠️ Le Worker ne rend pas la main pendant
chacun d'eux : « Arrêter » n'est lu qu'après le tri, puis à la fin de l'analyse.

L'appariement reprend cette analyse telle quelle (`espace`, passé à
`lancerAppariement`) : ni le contrat ni l'encodage ne se refont, et le plan
des morceaux du parallèle se découpe sur le relevé, sans réévaluer un
prédicat. Le CLI (`runSearchToCompletion`) et `perf-battery` font de même ;
le harnais aussi, sauf en séquentiel avec un traceur, qui sort du contrat.
Le CLI fixe son parcours par le même `compartimentsDuParcours` que le
Worker ; `perf-battery` et le harnais, qui s'arrêtent au plafond, parcourent
les compartiments de la construction.
⚠️ Ce compte, `totalPairCount` sur la référence objet et l'appariement
doivent rester égaux : leurs prédicats sont partagés, et le différentiel
`tests/construction-colonnes.test.ts` compare leurs comptes ;
`tests/serie-coordinateur.test.ts` compare relevé, plan, contrat et encodage
aux boucles qui relisaient chaque demi-build.

Ce total sert de dénominateur à la progression et décide du régime, avec le
motif du contrat numérique du noyau : `regimeAppariement`
(`src/workers/parallelPairing.ts`) rend le séquentiel, dans ce Worker, sous
`PARALLEL_PAIRING_THRESHOLD` ou hors contrat ; le parallèle à partir du
seuil, sur `nombreDeTravailleurs(navigator.hardwareConcurrency,
coeursPhysiques)` Workers (cœurs physiques moins deux ; les cœurs viennent
de la demande, lus par l'application de bureau, `null` sur le site où ils
se déduisent des fils logiques).
Détail du régime parallèle et de la règle du nombre de Workers :
[parallelisation.md § Choix du régime](parallelisation.md).

## Appariement séquentiel

La collecte du Worker écrit directement les six identifiants, huit totaux et
l'efficience en colonnes Float64, selon le schéma de `candidatsCompacts.ts`.
Au-delà du plafond, en PV effectifs et en Dégâts réels, une seizième colonne,
`note`, porte la note de l'objectif lancé de chaque ligne
([§ Au-delà du plafond, les meilleurs selon l'objectif](#au-delà-du-plafond-les-meilleurs-selon-lobjectif)).
La validation typée partage son expression des totaux avec `lignes` ; le
repli objet n'en garde qu'un candidat temporaire. Les quasi-succès restent
des objets. Les outils gardent les colonnes jusqu'au scellement ; leurs
objets de sortie servent au classement et au différentiel.

Les blocs scellés portent des ordinaux contigus et sont transférés une seule
fois. Leurs colonnes, quinze, ou seize avec `note`, sont ajustées à la
longueur écrite avant de quitter le collecteur : exactement `8 × longueur`
octets de tampon chacune, `15 × 8 × longueur` sans `note`, même pour un bloc
d'une ligne ou coupé à la fusion. Une sous-vue d'un tampon
plus grand ne respecte pas ce contrat et le récepteur la refuse. Le bilan
final scelle leur nombre sans réémettre l'aperçu. La page
matérialise les 3 000 premières lignes pour l'aperçu, puis les suivantes à la
fin, en réutilisant les objets déjà publiés. Les autres blocs attendent en
colonnes et sont libérés à leur adaptation ; aucun écran ne change de contrat.
L'API synchrone `apparier` conserve aussi les colonnes entre ses points de
passage et ne projette ses objets qu'à son retour.

`lancerAppariement` (`src/workers/pairingDriver.ts`) est le lanceur de
l'écran et des outils Node. En séquentiel, `drivePairing` pilote pas à pas le
générateur `apparierRapide` avec sa sortie en colonnes. `EmetteurCandidats`
transfère les blocs dans l'ordre, avec une fenêtre de seize blocs non
acquittés au plus. Il attend la page seulement à saturation de cette
fenêtre ; le scellement attend tous les acquittements avant le bilan final.
Le pilote vide aussi les blocs dès que deux sont prêts, sans attendre le
palier de progression. Il rend la main à la boucle d'événements (`cederLaMain` : message de
canal, non bridé) au plus une fois par `YIELD_THROTTLE_MS`, ce qui laisse arriver le message d'arrêt ; à l'arrêt
(`isStopped`), il rend un résultat tronqué fait des candidats et du
quasi-succès déjà accumulés. Les messages de progression portent `found`,
`totalPairs` et un pourcentage (`estimatePct`), espacés au plus par
`PROGRESS_THROTTLE_MS` sauf vidage des blocs. `RecepteurCandidats` garde les
blocs reçus, les contrôle et matérialise l'aperçu dans la limite de
`PREVIEW_CANDIDATES_CAP`, dont le tableau reste stable une fois plein.
Barre et pourcentage : [02-app/optimizer/feat-interruption.md § Barre de progression](../../../02-app/optimizer/feat-interruption.md#barre-de-progression).

`apparier` confie l'appariement au noyau sur tableaux typés,
`apparierRapide` (`src/lib/appariementRapide.ts`), qui rend exactement le
résultat de `pairBuckets` (`src/lib/runeBuildOptim.ts`), la référence ; hors
contrat numérique, `apparierSansSauts` parcourt les colonnes sans saut,
avec les expressions et points de passage de la référence. Avec un traceur,
`pairBuckets` lui-même
(détail du noyau : [noyau-appariement.md § Trois sauts](noyau-appariement.md#trois-sauts)).
L'un et l'autre parcourent toutes les paires de compartiments, par potentiel
combiné décroissant (`orderedCompartmentPairs`). Pour chaque paire de
compartiments : sets satisfaisables d'après les comptes agrégés
(`satisfiesSets`), au plus un joker pour les deux, borne optimiste des
minimums (`bucketPairFeasibleMin`). Pour chaque combinaison A :
`comboAFeasible`. Pour chaque combinaison B, la paire compte comme TRAITÉE
(`explored`) : `pairBuckets` la juge une à une ; le noyau saute sans les
juger les paires qui échoueraient sûrement au test rapide (1 ci-dessous) et
visite les autres dans le même ordre. Un point de passage tombe toutes les
`CHECKPOINT_EVERY` paires traitées, sautées comprises, et le filet de temps
est testé (`maxMs`, couru depuis `prepared.startedAt`, construction des
moitiés comprise) à chaque point de passage.

Une paire visitée passe ensuite :

1. un test rapide des minimums et maximums sur les pourcentages et valeurs
   fixes cumulés par moitié, plus les apports maximaux (minimums) ou
   incompressibles (maximums) des sets, de la relique et des artéfacts ;
2. la revérification des sets sur les six vraies runes (`activeSets`,
   `missingSets`) ;
3. le calcul de la fiche (`computeStats`), sans la relique en mode
   `recherche` ; en ce mode, une fiche de plus par relique représentative
   (`fichesDuTestConjoint`) ;
4. le test conjoint : la paire est retenue si UN apport d'artéfacts
   réellement atteignable (`artPossibles`, ou la paire figée à défaut) et,
   en mode `recherche`, UNE relique représentative lui font tenir toutes
   les conditions à la fois
   ([reliques.md § Contexte transporté, bornes relâchées, filtre exact](reliques.md) ;
   pourquoi la relique en « OU » :
   [ADR](../../../04-decisions/adr/relique-en-ou-a-la-validation.md)).
   Une tentative qui échoue alimente le quasi-succès
   (`nearMissByCondition`, `globalNearMiss`).

Le calcul des écarts et de leur distance se coupe seulement quand ni le
quasi-succès par condition ni le global ne peuvent s'améliorer ;
[noyau-appariement.md](noyau-appariement.md) précise cette règle.

La collecte s'arrête au plafond `maxCollected`. Trois arrêts seulement : le
temps, le plafond de candidats, l'épuisement de l'espace ; aucun plafond de
paires. Au-delà du plafond (`SearchParams.auDelaDuPlafond`, l'écran et le
CLI), `PreparedSearch.maxCollected` vaut l'infini : il ne reste que le temps,
l'arrêt et l'épuisement, et le consommateur du flux garde les meilleurs
(§ Au-delà du plafond, les meilleurs selon l'objectif). Le résultat (`SearchResult`) porte les candidats dans l'ordre de
leur découverte, `explored`, `truncated`, le quasi-succès, et la trace de
diagnostic si elle a été demandée (`traceur`). Détail des tests :
[elagages.md § Élagage sûr — faisabilité](elagages.md) et
[elagages.md § Faisabilité de set, groupage par compte et jokers](elagages.md).

## Appariement parallèle

À partir du seuil, contrat tenu, `apparierRapideEnParallele`
(`src/lib/appariementRapideParallele.ts`) découpe l'espace en morceaux de
lignes consécutives, dans l'ordre de `pairBuckets`, et les distribue à la
demande à ses Workers (`lancerTravailleurNavigateur`, coquille
`src/workers/appariementRapide.worker.ts`). Chaque Worker reçoit une fois
les paramètres, l'instant de départ global et sa copie des compartiments sur
tableaux typés, transférée ; il y refait la préparation (`prepareSearch` :
une `PreparedSearch` porte des fonctions et ne traverse pas `postMessage`),
remplace son `startedAt` par l'instant global, puis apparie chaque morceau
reçu par le noyau (`parcourirMorceau`, piloté par tranches par
`servirAppariement`).

Les résultats se fusionnent dans l'ORDRE des morceaux : le parallèle rend le
résultat du séquentiel, plafond de candidats global compris, à la seule
différence d'une recherche coupée par le temps ou arrêtée. La progression
compte les paires traitées et les candidats des morceaux déjà fusionnés,
comme le résultat. Un arrêt cesse de distribuer, arrête chaque Worker à sa
ligne suivante et rend tout ce qui a été trouvé ;
une erreur d'un Worker est rattrapée : tous les Workers terminés, erreur
journalisée, et ce qui a été fusionné avant elle rendu, tronqué. Détail : [parallelisation.md § Répartition et partage du plafond](parallelisation.md),
[parallelisation.md § Fusion des résultats](parallelisation.md) et
[parallelisation.md § Arrêt, erreur et nettoyage](parallelisation.md).

## Fin de l'appariement

Le Worker transfère les derniers blocs, attend leur acquittement, puis poste
le bilan (`type: 'result'`, nombre, comptes, quasi-succès, troncature), sans
candidats. Dans l'app, le port de recherche scelle ce flux chez le classeur ;
sa publication du bilan fait enregistrer le résultat par le hook, effacer
la progression et passer en `done`. Le hook ne garde du bilan que ses
comptes et quasi-succès, avec le nombre de candidats reçus : aucun
candidat ne quitte le classeur. Le bilan part avec le classement de tous les
builds gardés ; une grande sélection publie avant lui la page de ses
meilleurs builds
([§ Au scellé d'une grande sélection, ses meilleures lignes d'abord](#au-scellé-dune-grande-sélection-ses-meilleures-lignes-dabord)).
Une plage
manquante, répétée ou hors schéma est refusée par le récepteur.
Ce refus est journalisé, passe le hook en `error` et termine le Worker avec
ses enfants ; toute réponse tardive est invalidée. Un rejet de publication
finale dans le Worker principal poste un message `error` par la garde de
messagerie, qui couvre aussi les appels depuis les chemins de repli.

Le même enchaînement existe hors Worker : `searchBuildsSteps`
(`src/lib/rechercheRunes.ts`, à part de `runeBuildOptim.ts` pour qu'aucun
import n'y fasse de cycle) appelle
`prepareSearch`, `construireMoitieTypee` pour A puis pour B dans le même fil, puis
`apparier` ; `searchBuilds` le draine en un appel, sans Worker ni
appariement parallèle. Des tests l'utilisent. Le CLI (`runSearchToCompletion`,
asynchrone) et le harnais construisent les moitiés typées dans leurs Workers
Node, choisissent le régime avec les règles de l'écran, puis passent par
`apparierNode` et `lancerAppariement` : mêmes crédits et distribution
compacte, objets seulement après scellement. Un traceur séquentiel reste
l'instrument explicite de l'oracle objet.
Des scripts de diagnostic appellent `buildBuckets` et `pairBuckets`
directement : ils mesurent la référence, pas la production.

## Résolution de l'équipement d'un build

La recherche de runes note ses candidats avec une paire d'artéfacts
supposée. L'équipement réel d'un build se résout ensuite, un build à la
fois, par `resoudreEquipementDuBuild` (`src/lib/relicQueue.ts`) : sa paire
d'artéfacts et, en mode relique `recherche`, sa relique, ensemble. Son entrée
(`EntreeResolution`) est assemblée par `entreeResolutionDuBuild`, le même
producteur pour la résolution sur le fil de l'écran (`resoudreEquipement`,
`OptimizerSection.tsx`), pour le CLI et pour le Worker de résolution.
L'équipement est celui de la fiche, dont seules les runes sont remplacées
par celles du candidat (`runesDuBuild`). La fabrique `faireParams(relique)`
rend les paramètres de `chercherPaires`, avec un `evaluer` du régime effectif
(`evaluerPourRegime`) calculé sur des stats qui incluent la relique essayée.

Deux cas :

- hors mode `recherche`, la relique portée est fixe : la paire retenue est
  la première, par score décroissant, qui tient les conditions
  (`respecteConditions`, nul quand `conditionsPaireFixePosees` ne trouve
  aucune condition à tester) ; si aucune ne les tient, `conforme: false` ;
- en mode `recherche`, chaque relique éligible du contexte (`eligibles`)
  remplace la portée ; pour chacune, le premier couple, par score
  décroissant, qui tient minimums et maximums
  (`respecteConditionsAvecRelique`) est retenu avec son score, et
  `bestRelicForBuild` (`src/lib/relicOptim.ts`) choisit le meilleur couple
  faisable entre reliques. Aucun couple faisable : `conforme: false`. Un pool
  d'éligibles vide lève `RechercheRefusee`.

Ce point d'entrée passe par la résolution rapide (`src/lib/resolutionRapide.ts`),
qui juge la faisabilité d'une paire sur ses principales avant de la noter :
une relique dont aucune forme de paire n'est faisable n'est pas notée, et
seules les paires faisables le sont. Pour un build conforme, le résultat est
celui du calcul exhaustif (`resoudreEquipementDuBuildExhaustif`,
`src/lib/resolutionExhaustive.ts`), qui note toutes les paires ; un build
rejeté ne porte ni paire ni relique, son diagnostic ne se calculant qu'à la
demande : [reliques.md § Résolution rapide — le chemin de l'app](reliques.md#résolution-rapide--le-chemin-de-lapp).

Le résultat (`ResultatArtefacts`, `src/lib/artifactQueue.ts`) porte la paire,
ses artéfacts, les stats recalculées avec l'équipement retenu, la conformité
(`conforme`) et, en mode `recherche`, la relique retenue (`relique`). Il entre
dans le cache conforme ou non : c'est le classement qui écarte un build non
conforme (§ Résultat affiché ci-dessous). Les caches qu'une file partage
entre ses builds (`CachesResolution`, créés par `nouveauxCachesResolution`)
ne changent aucun résultat ; l'écran les recrée quand `signatureArtefacts`
ou `artifactParams` change. Détail du choix de la paire :
[artefacts.md § Quand ce choix a lieu](artefacts.md) et
[artefacts.md § Partage entre les builds d'une file](artefacts.md) ; de la
relique : [reliques.md § Résolution exacte par build, file, classement](reliques.md).

## Worker de résolution

La résolution tourne sur un POOL de résolveurs : autant de Workers que
l'appariement (`nombreDeResolveurs`, la règle « cœurs − 2 » de
`nombreDeTravailleurs`), créés avec le classeur et réutilisés d'une
recherche à l'autre. Chacun garde son corps neutre `CorpsResolution` et les
producteurs `entreeResolutionDuBuild` / `resoudreEquipementDuBuild` ; sa
coquille accepte un MessagePort relié au classeur, une voie par Worker, et
traite une demande par tâche. `ResolutionDistante` décide, dans le fil du
classeur, des deux places en vol de chaque voie, de la voie de chaque
demande, des annulations et de la validité des réponses, quel que soit leur
ordre d'arrivée. **Une seule voie reçoit des demandes tant que la collecte
n'est pas scellée** : la recherche active la file pendant l'appariement
(`activer`), et le pool entier prendrait alors des cœurs à ses Workers
d'appariement ; au scellé (`sceller`), toutes les voies résolvent. Les identifiants ne repartent
pas à zéro au remplacement d'une recherche : une ancienne réponse ne peut
pas devenir une nouvelle demande. Le détail du protocole et du repli est dans
[parallelisation.md § Worker de résolution](parallelisation.md#worker-de-résolution).
Pourquoi un pool, une seule voie pendant l'appariement et des pannes
silencieuses à l'écran : [ADR](../../../04-decisions/adr/pool-de-resolveurs.md).

## File de résolution

### Propriétaire et contexte du résultat

Le propriétaire des candidats, du cache et du classement est le Worker dédié
`classement.worker.ts`. Son corps neutre est dans `classementCompact.ts` ;
`classementDistant.ts` porte le protocole, sans React ni API de plateforme.
Le contrôleur appartient à la recherche remontée dans l'état applicatif :
démonter l'écran ne détruit ni le magasin ni la file. Une nouvelle recherche
invalide immédiatement la génération précédente. Pourquoi un Worker dédié, un
contexte figé et des filtres séparés de la recherche :
[ADR](../../../04-decisions/adr/classement-dans-un-worker-dedie.md).

`contexteResultat.ts` photographie les données au lancement, par un producteur
pur partagé avec Node : paramètres de recherche, fiche, inventaires de
résolution, combat, signature et identité de l'import. Les fonctions de
notation et de résolution se reconstruisent depuis cette photographie.
Modifier un critère de recherche ne modifie pas le résultat vivant.
« Vérifier toutes les combinaisons trouvées » est photographié avec le reste
(`ContexteResultat.toutVerifier`) : le changer après le lancement prépare la
prochaine recherche, il ne lance aucune résolution. L'équipement se résout
pour l'objectif de la recherche lancée, rabattu une fois sur `aucun` quand son
sort n'est pas calculable (`resolutionDuContexte`). La vue ne porte que le
tri, la mesure et la page : aucun de ces trois ne change le régime ni le cache.

La page relie recherche → classeur et classeur ↔ résolveur par deux
MessageChannel. Les blocs scellés sont transférés directement au classeur,
acquittés après ingestion, puis scellés par un bilan sans réémission des
candidats. Le protocole distingue schéma, recherche, inventaire, contexte de
résolution, révision des données, vue, publication et demande. Une réponse
ancienne libère sa place sans écriture. Une publication regroupe les données
d'une seule recherche et d'une seule vue ; la dernière est forcée à la fin
de la file et au dernier build attendu de la page. Elle n'attend aucun
acquittement de la page : elle ne transporte rien que la page devrait adopter
avant la suivante.

Une publication forcée demandée pendant une étape de classement reste due
jusqu'à la fin de cette étape, même si le fond continue. Une actualisation
en cours rend la file indisponible, jamais vide : sa fin seule permet de
décider si la page ou la file est réellement terminée. Un geste de vue
(page, tri, sens, mesure, bornes) force aussi sa publication, dès que son
instantané est prêt : celui d'un tri ou de bornes sort de l'**aperçu** de la
tâche, avant l'ordre complet (moteur/optimiseur-artefacts.md § Magasin
compact et publications versionnées), sinon de sa fin. Retenu par la cadence, il n'attendrait
que la prochaine réponse du résolveur, qui peut tarder (relique
« recherche », deux résolutions longues en vol), et l'écran garderait
l'ancienne page sous le nouveau numéro. Le geste vient de l'utilisateur :
une publication de plus par geste, jamais une par réponse. Le scellement de
la recherche force de même la sienne : le bilan, donc le statut « terminé »
de l'écran, n'attend pas une réponse du résolveur, une fois par recherche.
Hors de ces fins, du scellement, des gestes et des forçages explicites ou
incidents, le fond respecte les 400 ms.
Une réponse déjà reçue et retenue pendant une tâche rend son crédit avant
d'être abandonnée par une ouverture ou une libération ; son équipement
n'entre jamais dans la nouvelle génération. Une demande réellement sans
réponse conserve sa place, annulée comprise, dans la limite de deux par
voie.
Un arrêt demandé
avant l'acquittement d'ouverture est retenu et transmis dès le lancement
du Worker de recherche. Un incident du résolveur termine ce Worker même
si la recherche vient d'être libérée.

Le classeur consomme ses étapes (construction de l'index, notation, ordre)
par tranches visées de 4 ms. Entre deux tranches, il cède la main par un
message de canal (`Relance`, `src/lib/cession.ts`, qui passe par
`cederLaMain`), jamais par des `setTimeout(0)` enchaînés, que Chromium bride
à ~4 ms au-delà de quelques imbrications : la moitié du temps du classeur se
passait à attendre. Le message de cession prend son tour derrière ceux déjà
reçus : une annulation, un crédit du flux de candidats ou une réponse du
résolveur arrivés pendant une tranche passent avant la suivante. Une seule
relance est en attente à la fois ; la libérer l'annule.

Pendant l'appariement, le classeur prépare au fil des blocs reçus les notes et
l'ordre de base de la vue et de l'objectif lancé (`avancerAuFil`,
[optimiseur-artefacts.md § Magasin compact et publications versionnées](optimiseur-artefacts.md#magasin-compact-et-publications-versionnées)),
pour qu'il ne reste presque rien à faire au scellé. Ce travail ne passe
qu'après la tâche courante et la file, en tranche d'au plus 1 ms : une
réponse du résolveur ou un bloc n'attend pas davantage. Le crédit d'un bloc
part dès son ingestion, avant tout travail sur lui : la recherche n'attend
jamais la notation. Aucun message ni aucune copie de plus n'est demandé aux
Workers : le classeur note les blocs qu'il garde déjà jusqu'au scellé.
Au scellé d'une grande sélection, le classement de toutes ses lignes se
prépare de la même façon derrière la tâche et la file, dans le reste de la
tranche de 4 ms
([§ Au scellé d'une grande sélection, ses meilleures lignes d'abord](#au-scellé-dune-grande-sélection-ses-meilleures-lignes-dabord)).

Le résolveur reste séparé. La panne d'un Worker du pool termine ce Worker
et son canal ; ses demandes en vol redeviennent à faire sur les autres
voies, sans incident dans l'instantané. La panne du dernier, ou une
réponse `erreur`, fait reprendre la résolution par les mêmes producteurs
dans le fil du classeur ; l'instantané porte alors l'incident. La perte ou l'impossibilité de créer le classeur
passe par le statut `error` de la recherche et son message existant : aucune
relance automatique ni copie de secours. Le magasin perdu n'est jamais
reconstitué : la page garde le dernier instantané reçu, marqué interrompu,
dont les actions sont désactivées (§ Résultat affiché). Cette règle vaut
aussi après libération ou refus : une faute termine le propriétaire
inactif, et le lancement explicite suivant en crée un nouveau. Une réponse
ordinaire périmée reste seulement ignorée.

Le CLI et le harnais appellent le même corps compact directement, sans
Worker, par `classerEnLocal`, qui lit sa projection objet complète
(`CorpsClassement.projection` : candidats, ordre de base, classement affiché
et Map du cache) une fois la file terminée. Cette projection n'est jamais
envoyée à la page ; la référence objet sert uniquement à l'oracle des tests.

`CorpsClassement` décide de la file dans le Worker. Il conserve l'ordre
de base indépendamment des équipements résolus, les états par groupe et
les comptes de l'index. **Le fond suit l'ordre de la recherche lancée** :
son objectif et sa mesure photographiés, jamais le tri ni
la mesure de la vue. Quand la vue garde ce tri et cette mesure, l'ordre du
fond est l'ordre de base de la vue lui-même ; sinon il est calculé une fois
par source. Changer le tri ou la mesure ne remet donc aucun build en
résolution : seules les cartes et les comptes de la vue changent.
La page attend les premiers non résolus nécessaires pour compléter ses vingt
cartes vérifiées ; ils passent devant le fond **seulement pour une page
demandée explicitement** : la vue d'ouverture, ou une vue qui ne change que
la page (navigation). Une vue qui change le tri ou la mesure, même ramenée
en page 1, n'en demande aucune : sa page montre les confirmées dans le
nouvel ordre, puis des places en attente que le fond ou une navigation
remplit. Le fond conserve la règle de `prochainsATraiter` : K compte les
confirmées et les lignes non résolues rencontrées dans l'ordre du fond,
jamais les rejets. Les doublons comptent comme lignes, mais ne partent pas deux fois en
résolution. La sélection de la file travaille sur les ordinaux et les états
typés ; seuls les builds des places en vol, plus un, sont matérialisés
(`maxEnVol + 1`).

Pour K infini, une liste doublement chaînée de groupes inconnus suit l'ordre
du fond, en trois colonnes Uint32 : suivant, précédent, premier ordinal du
groupe. Une construction parcourt N lignes ; le journal retire un groupe
seulement lorsque son cache est commis, conforme ou rejeté. Lire, envoyer,
annuler ou acquitter ne consomme rien ; un groupe encore en vol reste inconnu.
La sélection lit les ordinaux fournis par la page (au plus vingt), puis
des maillons jusqu'à `maxEnVol + 1` choix au total, sauts de doublons
compris (trois avec un seul résolveur). Le compte total des inconnus est
conservé séparément de ces choix.

À base et génération stables, avec un journal consécutif, le travail de
sélection est O(N + R + Q) pour R écritures et Q lectures, en O(N) mémoire
(12 octets de colonnes par ligne). Cette borne exclut l'extraction de page
dans l'index, la notation, l'AVL, les publications et la résolution.
Un nouvel ordre du fond, une nouvelle source ou génération et un repli
complet du journal reconstruisent les liens depuis le magasin courant.
Chaque reconstruction coûte O(N) ; elle n'est jamais réduite au dernier
delta d'un journal discontinu. K fini conserve son parcours du préfixe du
fond, qui peut s'allonger avec les rejets.

K vient toujours de `cibleDeLaFile`, avec le contexte relique et « Vérifier
toutes les combinaisons trouvées » photographiés : K ne change pas pendant
la vie d'un résultat.

**Confirmation en fond.** Une fois la collecte scellée, chaque build reçu que
la file ne note pas est CONFIRMÉ, au plus bas niveau de priorité : une
demande `confirmer` (même protocole qu'une résolution : contexte, voie,
crédits, annulation, `idDemande`), que le résolveur traite par
`confirmerEquipementDuBuild` ([reliques.md § Confirmation sans note](reliques.md#confirmation-sans-note)) :
il s'arrête au premier couple faisable, sans note. Réponse `confirme`
(conforme) ou `resultat` portant le rejet, le même que celui de la
résolution. Ce qui en découle :

- **Ce qui part.** `aConfirmer` (classementCompact.ts) parcourt l'ordre du
  fond au-delà de la fenêtre des notes (la même boucle que la file, vers K
  confirmées), hors de la page demandée, sans groupe déjà jugé ni doublon,
  et ne matérialise que `maxEnVol` builds. Un curseur garde la position
  au-delà de laquelle il reste à juger : la fenêtre ne fait que s'allonger
  et un groupe jugé le reste, si bien que le parcours total est O(N) par
  ordre du fond. Le pilote sert d'abord les builds à noter (`restants`),
  puis les confirmations avec les crédits laissés ; une confirmation en
  vol qui n'est plus parmi les `maxEnVol` premiers de cette file (une page
  demandée) s'annule comme une résolution. La clé d'une demande est sa
  nature et son build : confirmation et résolution du même build sont
  deux demandes. Rien avant le scellé (le pool garde alors une voie, la
  collecte change l'ordre), rien sous « Vérifier toutes les combinaisons
  trouvées », où tout est noté.
- **Où le verdict va.** Un rejet s'écrit dans le cache des notés, comme le
  rejet d'une résolution (jamais par-dessus un résultat déjà noté). Une
  confirmation conforme n'y entre pas : elle pose un drapeau sur le groupe
  dans le magasin compact (`CandidatsCompacts.confirmer`, un octet par
  groupe), qui garde le compte des lignes confirmées sans note, tenu à
  jour à la confirmation et à l'ingestion d'un résultat noté. Le groupe
  reste « non résolu » pour la page, la file et les filtres : la page se
  compose toujours des builds NOTÉS dans l'ordre réel, et une page au-delà
  des notés fait noter ses builds à la demande. Un groupe confirmé puis
  noté rejeté contredit la confirmation : `console.error`, le noté fait foi.
  Les drapeaux vivent avec l'index de la recherche : une relance aux mêmes
  réglages garde les équipements notés, pas les confirmations, refaites.
  Seul le passage de la tête d'une grande sélection à son classement complet
  les reporte d'un magasin à l'autre, par clé de build (`quitterLaTete`).
- **Comptes.** `ComptesClassement.confirmees` compte les notées conformes
  et les confirmées sans note, `resolus` les deux et les rejets : en fin de
  fond, chaque reçu est jugé, il ne reste aucun non vérifié, le nombre de
  pages est exact (`compteConfirmeDesComptes`) et la pagination n'a plus de
  « + ». Les comptes sous des bornes d'affichage (`ComptesDeLaVue`) restent
  ceux des notés : la valeur affichée d'un build dépend de sa vraie paire,
  qu'une confirmation ne choisit pas.
- **Publication et temps mort.** Une confirmation suit la cadence de 400 ms
  ; la file entièrement vide, confirmations comprises, force la dernière
  publication. Une écriture notée garde ses forçages (dernier build de la
  page, file des notes vide). Le temps mort n'attend que la file des notes
  (`demandesDeNoteEnVol`) : une réponse de confirmation peut attendre une
  tranche de temps mort (1 ms au plus), jamais une réponse notée.
- **CLI et harnais.** `classerEnLocal` confirme aussi, dans le fil
  (`travailEnRepli` compte les confirmations) ; la projection porte
  `confirmeesSansNote`, et la ligne de résolution du CLI les compte.

Vérification : `testConfirmationEnFond` (`tests/resolution-pool.test.ts` :
oracle par la résolution directe de chaque build, comptes exacts, aucun non
vérifié, pages notées identiques à la file sans confirmation, ouvertes l'une
après l'autre), `testResolutionPoolDifferentiel` (le pool de vrais Workers :
mêmes confirmées que le résolveur unique), `testClassementTempsMortApresLaFile`.
`ResolutionDistante` limite les demandes sans réponse à deux par voie
vivante.

**Ordre d'arrivée et état final.** Les réponses du pool arrivent dans
n'importe quel ordre ; chacune retrouve sa demande par `idDemande`.
L'ensemble résolu final n'en dépend pas **sur une file née après le scellé,
pour une vue qui suit l'objectif lancé sans borne, sans geste** : le fond ne
demande jamais un build au-delà du plus court préfixe qui contient K
conformes (avant le K-ième conforme final, au moins K lignes ne sont pas
connues comme rejetées), la file ne se vide que lorsque ce préfixe est
résolu, et la page d'ouverture demande parmi les 40 premières lignes non
rejetées (K vaut 100 ou 300). Ce préfixe ne dépend que du verdict de chaque
build, identique sur tout Worker (les mémos ne changent aucun résultat).
Hors de ces conditions, l'ensemble résolu dépend du moment, déjà avec un
seul résolveur, et davantage avec le pool, qui a plus de demandes en vol :
avant le scellé, la file travaille sur l'ordre des candidats déjà reçus,
qu'un meilleur build arrivé ensuite déplace ; une page demandée par un geste
ou des bornes qui masquent des confirmées peuvent faire résoudre un build
hors du préfixe. Ce qui reste vrai dans tous les cas : aucune réponse
périmée n'est écrite, chaque équipement écrit est celui de la résolution
directe dans le contexte courant, et la page publiée est la composition
exacte du cache (`testResolutionPoolGestes`).
Le repli exécute une demande par tâche du classeur ; il utilise les mêmes
entrées sérialisables et le même corps de résolution.

Le cache reste compatible sous la même signature, import et régime
effectif, celui de l'objectif lancé : ni le tri ni la page ne le vident ;
un changement des critères de recherche ne change rien avant le lancement
suivant. Le cache résolu est en colonnes
(`cacheResolutionCompact.ts`) : totaux Float64, index de pièces, note,
coût et drapeaux. Aucune réponse objet ni profil de dégâts par candidat
n'est retenu dans le propriétaire. Le journal porte les écritures seules.

## Résultat affiché

**La page ne reçoit que l'instantané de sa vue** (`InstantaneClassement`,
classementCompact.ts), jamais un candidat ni un ordinal par build trouvé :

- les versions (recherche, inventaire, contexte de résolution, données, vue,
  publication, demande) et la vue réellement rendue ;
- les comptes de la vue : candidats reçus de la recherche, affichables (reçus
  moins les écartés de la résolution), résolus et confirmées (notés ou
  confirmés en fond sans note, § File de résolution), et si une file
  vérifie ;
- la page : son premier rang, ses vingt cartes au plus et ses places en
  attente. Une carte porte son ordinal, le candidat avec les statistiques de
  sa vraie paire, son équipement résolu (paire, artéfacts, relique, ou rien
  sans file) et, quand le critère du classement les demande, les PV effectifs
  et Dégâts réels qui l'ont classée — `scoreDuCandidat` avec les options du
  classement, calculé dans le classeur ;
- le reste de la file (`enAttente`), l'incident du résolveur éventuel et le
  bilan de la recherche, sans ses candidats ;
- le filtre de la vue (`filtre`) : bornes actives, inactives (colonne
  indisponible) et contradictoires, comptes globaux et de la vue filtrée
  (visibles, masqués, potentiels, non vérifiés masqués, indéterminés), pages
  sous filtre et vue vide signalée. Les comptes ci-dessus restent ceux de la
  recherche, que les bornes ne changent pas.

Le classeur compose cet instantané sur son index : comptes de l'arbre,
extraction des confirmées de la page, places attendues. Une publication
coûte donc quelques dizaines de lignes, quel que soit le nombre de builds
trouvés ; aucune projection de N objets ni copie de N ordinaux n'est faite
pour la page, et le résolveur n'attend plus derrière une publication lourde.
L'écran garde ses contrôles, brouillons, rendu et gestes : il calcule la
seule ligne de progression et l'en-tête par deux fonctions pures sur ces
comptes (`compteAffichable`, `compteConfirmeDesComptes`), l'état de la
relique de chaque carte (`etatReliqueDuBuild`) et ses écarts à la fiche
comparée. Aucune ancienne carte ne se mélange à de nouveaux comptes :
l'instantané est atomique et ses versions sont vérifiées par
`ClassementDistant` avant d'être montrées.
La référence « Comparer » reste la fiche affichée courante (`selected.gear`),
pour les statistiques comme pour les PV effectifs et dégâts. Seuls les
paramètres de calcul des résultats restent photographiés ; valider un build
ne dégèle ni les candidats ni leur contexte de recherche. Valider, Comparer
et ouvrir un détail vérifient que la recherche et la publication de la
carte sont encore les courantes.

**Perte du classeur.** Quand le propriétaire est perdu (Worker en faute,
message illisible, refus du flux, création impossible), le hook passe en
`error`, termine ses Workers et garde le dernier instantané reçu, marqué
interrompu (`classementInterrompu`) : la page le montre tel quel, avec un
avis à la place de la ligne « en vérification », et désactive le tri, la
pagination, Comparer et Valider, aux deux formats. Rien n'est reconstitué ni
relancé : seul Rechercher crée un nouveau propriétaire ; il efface la page
interrompue, comme toute nouvelle recherche efface la précédente, et la
remplit de ses propres publications.

`CorpsClassement` est le même corps de notation, d'ordre et de choix de file
pour le Worker, le CLI et le harnais. `classerEnLocal` le consomme sans
Worker, avec sa résolution directe ; le harnais sans résolution désactive
simplement cette dernière dans son contexte. `ordreCollecte` produit l'ordre
de base sur les ordinaux. Les objets
non compactables des appels génériques utilisent le tri stable d'indices
sans mémoire de versions. L'oracle objet et sa mémoire de notes vivent
dans les tests, jamais dans le chemin de production.

La vue précise ce que son consommateur montre. L'écran attend les places de
ses cartes vérifiées ; le CLI imprime vingt lignes du classement, y compris
les non vérifiées (`pageImprimee: true`). Le corps sélectionne dans le même
index les non résolus de cette tranche avant le fond. Il poursuit donc
jusqu'à ce que toutes les lignes imprimées soient résolues et que le fond
ait atteint K confirmées, comme le CLI de référence. Confondre la page
imprimée avec une page de cartes complètes arrêterait trop tôt cette
vérification. Les notes et l'ordre de base restent communs.

La page de l'instantané suit la règle de `compositionDePage` (artifactQueue.ts),
qui reste sa référence de test : ses cartes sont les seuls builds vérifiés,
résolus et conformes, dans l'ordre du classement ; les places restantes
attendent, « Vérification… », tant qu'il reste des builds non résolus.
`compteConfirmeDesComptes` donne l'en-tête, en combinaisons confirmées, et le
nombre de pages, sur les comptes (`compteConfirme` en est la forme sur une
liste, pour les tests et le CLI), et si ce nombre peut encore monter
(`pagesPeuventMonter`, « / N+ ») ; `compteAffichable` donne le compte des
trouvées, de la ligne de progression et de l'en-tête (« … sur YY
trouvée(s) », avec une file). Sans file (optimisation d'artéfacts coupée), la page
est la tranche du classement. Détail de l'écran :
[02-app/optimizer/ecran/resultats.md § Compte des combinaisons confirmées et pagination](../../../02-app/optimizer/ecran/resultats.md#compte-des-combinaisons-confirmées-et-pagination).

## Interruption

Une recherche s'arrête avant d'avoir tout examiné par le filet de temps, par
le plafond de candidats (sauf quand l'appelant garde les meilleurs au-delà)
ou par l'arrêt manuel. Valeurs, réglages et
messages : [02-app/optimizer/feat-interruption.md § Interruption — filet de temps, pré-filtrage et arrêt manuel](../../../02-app/optimizer/feat-interruption.md#interruption--filet-de-temps-pré-filtrage-et-arrêt-manuel).

Le filet de temps, `maxMs` (défaut `DEFAULT_MAX_MS`), court depuis
`prepared.startedAt`. Le noyau le teste à chaque point de passage, chaque
Worker du parallèle aussi à chaque entrée de ligne, et rend alors un résultat
tronqué (`truncated`). Les points de passage comptent les paires sautées :
l'arrêt peut tomber jusqu'à `CHECKPOINT_EVERY − 1` paires plus loin qu'avec
`pairBuckets`, sur une recherche coupée par le temps seulement.
Quand `maxMs` n'est pas fini, le terme de temps d'`estimatePct` vaut 0.

L'arrêt manuel part du bouton « Arrêter » : il pose `stoppedManually` et
appelle `stop` (`useBuildOptimSearch`), qui poste `{ stop: true }` au Worker
de recherche. Le Worker (`self.onmessage`) lève son drapeau `stopped`, puis
agit selon la phase :

- tri des demi-builds utiles : le Worker lit l'arrêt dès le tri fini, et rend
  un résultat vide, tronqué ;
- construction des moitiés : les Workers enfants sont terminés
  (`terminate()`) et `stopBuildReject` fait sortir l'attente : résultat
  vide, tronqué ;
- appariement séquentiel : `drivePairing` lit `isStopped` à chaque pas du
  générateur et rend les candidats, `explored` et le quasi-succès
  accumulés, avec `truncated: true`. Le message d'arrêt n'est lu que quand le
  pilote rend la main (`YIELD_THROTTLE_MS`) ;
- appariement parallèle : le Worker appelle l'arrêt que le coordinateur lui
  a donné (`arreterAppariement`) ; plus aucun morceau ne part, chaque
  Worker reçoit l'arrêt entre deux tranches de `TRANCHE_MS` (100 ms) et rend
  son morceau en cours tel quel, et tout ce qui a été trouvé est fusionné et
  rendu, tronqué.

Dans tous les cas, le Worker poste un résultat ordinaire (`type: 'result'`)
et le hook passe en `done`. Le message affiché sous un résultat tronqué
dépend de `stoppedManually`, remis à faux à chaque lancement par
`handleSearch` : le meilleur trouvé jusque-là après un arrêt manuel, une
invitation à resserrer les critères sinon. Le résultat ne porte pas de
motif : l'écran ne lit que `truncated`.

« Arrêter » n'arrête que la recherche de runes. La file de résolution lit le
résultat posté, tronqué ou non, et continue vers `K` confirmées. `cancel`, au
démontage et par `run` avant une nouvelle recherche, termine le Worker de
recherche sans rien récupérer (§ Lancement).

### Arrêt sur la mémoire du classeur

Le plafond `MAX_COLLECTED` vaut un million de builds, tous gardés en colonnes
compactes ; au bureau, le Worker de recherche le remplace par celui de la
machine (`avecPlafondDeLaMachine`, d'après `DemandeDeRecherche.memoireTotale`)
(pourquoi, et ce qui est écarté :
[ADR](../../../04-decisions/adr/plafond-de-builds.md)). Ce qui croît avec le
nombre de builds vit dans le classeur : l'index (≈ 286 octets par build, plus
le hachage des groupes ; `testPlafondCompactMillion` le compte au million),
les blocs reçus (120 octets par build) jusqu'à la fin de sa construction au
scellé, le cache des notés (149 octets par build noté) et les notes au fil
des blocs. La recherche, elle, ne tient que des blocs en vol bornés par les
crédits.

Une allocation que le moteur JavaScript refuse dans le classeur
(`estEchecAllocation` : `RangeError` d'allocation, pas une longueur invalide)
passe par `reprendreSurMemoire` au lieu de perdre le propriétaire.
⚠️ Seule la forme de V8 (`Array buffer allocation failed` : Chromium,
application de bureau) est établie ; celle de Firefox et de Safari n'a pas
été relevée, et un refus qu'elle ne reconnaît pas reste une faute du
classeur (page gardée, marquée interrompue).
`CorpsClassement.arreterSurMemoire` abandonne la tâche qui allouait, garde
l'index déjà construit (au plus l'aperçu des 3 000 premiers trouvés quand le
refus tombe pendant la collecte ou au scellé ; au scellé d'une grande
sélection, ses 3 000 meilleurs,
[§ Au scellé d'une grande sélection, ses meilleures lignes d'abord](#au-scellé-dune-grande-sélection-ses-meilleures-lignes-dabord)),
ne l'agrandit plus
(`activer`, `sceller`), arrête la fenêtre de fond, la confirmation en fond,
« Vérifier toutes les combinaisons trouvées », le travail au fil des blocs
et le temps mort ; la page demandée se vérifie encore. Les réponses du
résolveur retenues derrière la tâche rendent leur crédit, comme à
l'ouverture (`abandonnerReponses`). Les blocs qui arrivent encore après
l'arrêt se comptent (`trouves`) sans être gardés ni notés : aucun ordre au
fil ne se recrée. Pendant la collecte, le classeur poste
`ARRET_MEMOIRE` à la recherche, qui s'arrête comme sur « Arrêter »
(`routerMessageDuClasseur`) et scelle ce qu'elle a. L'instantané porte
`arretMemoire` (`gardes`, `trouves`), que l'écran annonce ; le bilan de
l'écran compte `trouves`, le « + » des pages s'éteint (le reste trouvé ne
sera jamais reçu) et « Aucune combinaison… » ne s'affiche pas. L'arrêt vaut
pour une recherche ; une seconde panne pendant la même recherche n'est pas
reprise (propriétaire perdu). Rien ne devine la mémoire de l'appareil. Un
onglet tué par le système pour manque de mémoire n'a pas de reprise.

### Au-delà du plafond, les meilleurs selon l'objectif

L'écran (`handleSearch`) et le CLI (`optimizer-search.ts`) posent
`SearchParams.auDelaDuPlafond` : l'appariement ne s'arrête plus au plafond,
et le consommateur du flux en garde les `maxCollected` meilleurs
(`SelectionDesMeilleurs`, src/lib/selectionMeilleurs.ts ; pourquoi :
[ADR](../../../04-decisions/adr/plafond-de-builds.md)). Sans ce drapeau
(harnais, mesures, scripts de diagnostic, tests), la recherche s'arrête au
plafond, comme avant.

- **Le Worker de recherche** poste au classeur
  `{ type: 'selection', plafond }` avant son premier bloc, le plafond de la
  machine au bureau compris. Sans classeur (aucun appelant de l'écran), il
  retire le drapeau : personne ne garderait les meilleurs.
- **Le classeur** (`CorpsClassement.selectionner`) remplace son flux par une
  `SelectionDesMeilleurs` notée par `noteDuLancement` : la note de base de
  l'objectif lancé, celle de l'ordre du fond (paire d'artéfacts
  représentative, avant vérification). Chaque build est noté à son arrivée,
  une fois. Le flux grandit jusqu'à `plafond + lot` (lot : un huitième du
  plafond), puis se réduit aux `plafond` meilleurs par (note décroissante,
  ordre d'arrivée), dans leur ordre d'arrivée ; la note du dernier gardé
  devient le seuil, qu'un build reçu ensuite doit dépasser strictement. Le
  résultat scellé est exactement les `plafond` premiers de tout le flux dans
  cet ordre, quel que soit le lot (`testSelectionMeilleursDifferentiel`).
  Une note absente ou `NaN` passe après toutes les autres.
- **La note se lit dans le bloc quand elle y est.** Une colonne du bloc
  reçu porte déjà la note (`colonneDuLancement`) : la sélection la lit, sans
  reconstruire un build par ligne. En Efficience et en Vitesse, c'est une
  colonne de tout bloc : l'efficience totale que le moteur a sommée, le
  total de VIT de la fiche. En PV effectifs et en Dégâts réels, c'est la
  colonne `note`, où le Worker d'appariement écrit la note même de chaque
  build qu'il retient (`ValidationTypee.noteExacte`) : il la calcule sur les
  lignes et les auras propres de sa validation, avec ce que la note lit hors
  de la recherche (`SearchParams.noteHorsRecherche`). Un bloc porte la note
  de toutes ses lignes ou d'aucune (`ajouterValeursCandidat`) ; la sélection
  ne la garde pas avec ses lignes. Sans ce champ, sous la validation de
  référence, ou pour un sort en exception à la règle R, les blocs ne portent
  pas la colonne et leurs builds se notent un à un. Une colonne n'est qu'un
  raccourci de `noteDuLancement` : le premier bloc reçu est noté des deux
  façons, et au moindre écart tout le flux est noté par `noteDuLancement`.
  La colonne est comparée à la note sur chaque build d'une recherche entière
  (`testSelectionMeilleursCli`, `testColonneDeNote`) et sur chaque bloc que
  transmettent de vrais fils (`testFilsSousSeuil`), et la sélection qui la
  lit à celle qui note ligne à ligne (`testSelectionMeilleursDifferentiel`).
- **Une réduction ne trie pas.** Le seuil est la note de rang `plafond`,
  trouvée par partition (`valeurDeRang`) ; les lignes gardées se resserrent
  ensuite bloc par bloc, colonne par colonne. La première réduction écrit
  dans des blocs à elle, car les blocs reçus ne se réécrivent pas ; les
  suivantes resserrent ces blocs sur place.
- **Le classement relit les notes de la sélection.** Pour l'objectif lancé
  (même critère, même mesure, sens par défaut), les notes de base de l'index
  sont celles sur lesquelles la sélection a choisi ses lignes
  (`SelectionDesMeilleurs.notesGardees`, `CorpsClassement.notesDeLaSelection`) :
  le classeur ne renote aucun build gardé, ni pour l'aperçu, ni au scellé, et
  ne prépare pas ce critère au fil des blocs. Un autre critère de vue se
  note comme sans sélection. Une note absente ou `NaN`, que la sélection
  range après les autres sans la garder telle quelle, fait tout renoter.
- **Une réduction change les ordinaux** : le classeur abandonne sa tâche,
  son index, son aperçu et ses ordres au fil (`apresReduction`), puis
  reclasse sur les lignes gardées ; le cache des vérifiés, lu par clé de
  build, reste. Ce qu'il a lu des blocs de la sélection (`blocsRecus`)
  avant elle ne vaut plus : l'index recopie ses colonnes, il ne les
  partage pas. Il ne garde pas les blocs reçus tels quels : un bloc
  retransmis se reconnaît à sa plage. Au scellé, la dernière réduction
  laisse le reclassement à `activer`, qui reclasse alors tous les builds
  gardés, même quand l'aperçu en tenait déjà autant que le plafond (un
  plafond sous les 3 000 lignes de l'aperçu), ou d'abord les meilleurs d'une grande sélection
  ([§ Au scellé d'une grande sélection, ses meilleures lignes d'abord](#au-scellé-dune-grande-sélection-ses-meilleures-lignes-dabord)).
- **L'instantané** porte `depassement` (`plafond`, `trouves`) dès que la
  recherche a trouvé plus que le plafond, pendant la collecte comme après ;
  les comptes de la page sont ceux des builds gardés. Après un arrêt sur la
  mémoire, seul `arretMemoire` le dit.
- **Le CLI** (`runSearchToCompletion(params, { noter, colonne })`) tient la
  même sélection en réception d'`apparierNode`, notée par la même
  `noteDuLancement` et la même `colonneDuLancement` ;
  `TimedSearchResult.trouves` compte tout ce que la sélection a reçu.

La mémoire du classeur reste bornée par le plafond : `plafond + lot` lignes
au plus, plus un bloc. Le temps d'une recherche qui dépasse le plafond n'est
plus borné que par l'épuisement, le filet de temps et « Arrêter ».

### Une recherche qui en prolonge une autre

Quand ses demi-builds utiles sont trop nombreux pour une seule étape, la
profondeur « Exhaustif » mène deux recherches entières l'une après l'autre
([feat-profondeur-exhaustive.md](../../../02-app/optimizer/feat-profondeur-exhaustive.md)),
et leurs builds forment un seul classement.

- **Le Worker de recherche** déroule les étapes (`deroulerPaliers`) dans un
  seul flux : les blocs de la seconde continuent la numérotation de la
  première (`EmetteurCandidats`, `origine`), et le classeur n'est scellé
  qu'une fois, à la fin, avec le bilan des deux (`bilanDesPaliers`). Entre
  elles, il poste `{ type: 'palier' }` au classeur et l'étape à la page. Le
  seuil de la sélection passe de la première à la seconde : elle saute dès
  son départ ce qui ne peut plus entrer. Une erreur de la seconde étape clôt
  le flux sur ce qui est déjà envoyé (`clore`).
- **La sélection** (`nouvelleRecherche`) retient que ses lignes gardées
  viennent d'avant. Un build reçu ensuite se cherche parmi elles par ses six
  runes, dans une table d'ordinaux de quatre octets par case, refaite après
  chaque réduction. Une recherche ne rend jamais deux fois le même build : il
  suffit de comparer aux lignes d'avant. Un build d'avant que la réduction a
  écarté ne se reconnaît plus, et n'a pas à l'être : sa note ne dépasse pas
  le seuil.
- **Le classeur** (`palierTermine`) classe tout ce que la première étape a
  trouvé, comme au scellé, sans fermer la collecte. Puis il refait le
  classement avec les builds arrivés depuis (`rafraichir`), au plus toutes
  les 3 secondes et dix fois moins souvent que le temps qu'un classement
  prend, tant que le flux tient sous quatre millions de lignes. L'ancien
  classement reste servi jusqu'à ce que le nouveau soit prêt ; le cache des
  vérifiés, lu par clé de build, vaut pour les deux.
- **Une réduction pendant la seconde étape** ne retire pas le classement de
  l'écran : l'index porte ses propres lignes. Ses notes ne se relisent plus
  dans la sélection, dont les ordinaux ont changé (`generationDeLIndex`).
- **Au scellé**, tout se reclasse sur les lignes gardées, sauf si le dernier
  classement les porte déjà toutes. L'ancien reste servi pendant ce temps
  (`indexServiJusquAuSuivant`), sans passer par une tête, qui le ramènerait à
  3 000 lignes ; au-delà de quatre millions de lignes, il est rendu d'abord,
  comme sans étape.
- **Les confirmations en fond**, des drapeaux du magasin, passent d'un
  classement au suivant (`reporterLesConfirmations`).

Vérifié contre un classeur nourri d'un seul flux sans doublon
(`testClassementProlonge`), et la sélection contre un tri stable de la réunion
(`testSelectionMeilleursProlongee`).

### Au scellé d'une grande sélection, ses meilleures lignes d'abord

Au scellé, le classement de tous les builds gardés est une tâche du classeur
(`trierBaseEtapes`), pendant laquelle rien ne se publie et la file ne résout
rien ([§ File de résolution](#file-de-résolution)) : une seconde pour un
million de builds, une dizaine pour les 14 millions que garde un bureau.
Une sélection d'au moins `LIGNES_POUR_UNE_TETE` lignes se classe donc en
deux temps (`CorpsClassement.poserLaTete`) : ses `LIGNES_DE_L_APERCU`
meilleures lignes d'abord, que la file résout et que la page montre aussitôt,
puis toutes.

- **La tête.** `SelectionDesMeilleurs.meilleures(k)` rend les ordinaux des
  `k` premières lignes gardées par (note décroissante, ordre d'arrivée), sans
  rien trier ni déplacer : la note de coupe par partition (`valeurDeRang`)
  sur une copie des notes, puis un passage. L'index ne tient d'abord que ces
  lignes, lues dans la sélection par leur ordinal. Leur ordre du fond est le
  début exact de celui de toutes les lignes : mêmes notes, celles de la
  sélection, même départage par l'ordre d'arrivée. L'index d'aperçu de la
  recherche, qui tenait d'autres lignes, est abandonné ; le cache des
  vérifiés, lu par clé de build, reste.
- **Sous la tête.** La file résout, la confirmation en fond juge et la page
  se publie comme sur tout index scellé, sur ces seules lignes : les builds
  que la file demande sont ceux que le classement complet lui aurait donnés
  en premier. L'instantané ne porte pas le bilan : pour l'écran, la recherche
  se termine avec le classement complet. La source (les blocs de la
  sélection) reste à lire, elle n'est pas libérée.
- **La suite.** Derrière la tâche et la file, dans le reste de chaque
  tranche de 4 ms (`avancerLaSuite`), le classeur prépare à côté de l'index
  de la tête le magasin de toutes les lignes gardées et leur ordre du fond
  (`suiteEtapes`), rangé sur les notes de la sélection comme la tâche le
  ferait. Une réponse du résolveur attend au plus une tranche. Cela fait,
  une publication forcée montre ce que la file a résolu, puis la tâche du
  classement complet prend le magasin et l'ordre préparés : il ne lui reste
  qu'à poser l'ordre de base et à bâtir l'arbre. Cette tâche seule retient
  la file et les publications.
- **Le passage.** À la fin de la tâche (`quitterLaTete`), les drapeaux de la
  confirmation en fond passent du magasin de la tête à celui de toutes les
  lignes, par clé de build ; les équipements notés sont dans le cache. La
  révision des données avance (elle avait avancé à la pose de la tête), la
  source est libérée, et la publication qui suit porte le bilan.
- **Quand.** Dans le Worker de classement (`differe` ; `classerEnLocal`
  classe d'un bloc) ; la sélection tient au moins `LIGNES_POUR_UNE_TETE`
  lignes, qu'elle ait dépassé son plafond ou non ; la vue suit l'objectif
  lancé (`vueSuitLeLancement`), sans borne active, car une autre vue ne lit
  pas ces lignes en premier et des bornes pourraient les masquer toutes ; la
  sélection garde toutes ses notes (`notesGardees`). Sinon le scellé classe
  tout d'un bloc. Une activation reçue sous la tête ne la repose pas.
- **L'état final** est celui du classement d'un bloc : mêmes lignes, même
  ordre, mêmes comptes, même bilan.
- **Ce qui reste provisoire sous la tête.** La page se compose des builds
  notés parmi ces lignes : une page au-delà d'elles est vide jusqu'au
  classement complet. Un geste de vue (tri, mesure, bornes) publie sa page
  sur ces seules lignes, puis le classement complet le reprend sur toutes ;
  des bornes posées sous la tête n'annoncent jamais une vue vide
  (`aucune-sous-filtre`), que seules toutes les lignes peuvent établir.
- **Arrêt sur la mémoire.** Une allocation refusée pendant la suite ou la
  tâche du classement complet garde l'index de la tête : les
  `LIGNES_DE_L_APERCU` meilleurs builds, avec le bilan
  ([§ Arrêt sur la mémoire du classeur](#arrêt-sur-la-mémoire-du-classeur)).
- **La mémoire.** Le pic est celui du classement d'un bloc : le magasin de
  toutes les lignes se construit, dans les deux cas, pendant que la source
  est encore gardée ; l'index de la tête pèse 3 000 lignes.
- Ne pas ranger les meilleures lignes en tête de la sélection : les déplacer
  change les ordinaux, donc l'ordre d'arrivée qui départage les notes égales.
- Ne pas attendre que la page de la tête soit vérifiée pour lancer le
  classement complet d'une seule tâche : le délai serait arbitraire, et la
  file s'arrêterait encore le temps de toute la tâche. Préparé derrière la
  file, il ne la retient que le temps de bâtir l'arbre.

Vérifié par `tests/tete-au-scelle.test.ts`. `testTeteDeLaSelection` : la tête
contre un tri stable de référence, avant et après des réductions, sélection
intacte. `testTeteAuScelle`, sur une horloge virtuelle : la tête posée au
scellé et publiée avant le bilan ; ses lignes, dans l'ordre, sont le début du
classement complet ; la file résout sous elle, et ses confirmations passent
au classement complet ; le même état final qu'un classement d'un bloc, avec
et sans file, après un geste de vue ou des bornes posées en route ; un
résolveur distant sans réponse, qui ne retient pas le classement complet ;
l'arrêt sur la mémoire pendant la suite et pendant la tâche ; une recherche libérée
ou remplacée sous la tête ; chaque condition qui laisse le classement d'un
bloc.

**Mesuré** sur un vrai compte (2026-12-20, deux Workers d'appariement, le
vrai Worker de classement et deux vrais Workers de résolution hébergés en
Node, préréglage Extrême), le classement d'un bloc et la tête l'un après
l'autre, une mesure chacun. Temps comptés depuis le scellé ; la page est
dite finale à la première publication dont les vingt cartes ne changent plus.

| Recherche | D'un bloc : page finale, bilan | Avec la tête : page finale, bilan |
| --- | --- | --- |
| Efficience, un million de builds gardés | 1,1 s, 0,8 s | 0,5 s, 1,2 s |
| PV effectifs, un million | 1,3 s, 0,9 s | 0,5 s, 1,4 s |
| Dégâts réels, un million | 1,7 s, 0,9 s | 1,4 s, 1,4 s |
| Efficience, 14 millions (plafond d'un bureau) | 14,4 s, 14,0 s | 1,6 s, 15,0 s |

Avec la tête, le bilan arrive 0,3 à 0,6 s plus tard au million et 1 s plus
tard à 14 millions : la file passe avant la préparation du classement
complet, que la tête ne raccourcit pas
([pistes-optimizer-vitesse.md § Le classement complet au scellé](../../../05-feuille-de-route/pistes-optimizer-vitesse.md#le-classement-complet-au-scellé)).
Sa tâche finale, la seule part qui retient la file, dure 0,5 s pour un
million de builds et 7 s pour 14 millions. En Efficience et en PV effectifs,
la page est alors déjà finale ; en Dégâts réels, au million, la tâche arrive
avant que la file ait résolu les vingt builds de la page, qui n'est finale
qu'avec le bilan.

Sur un PC à six Workers d'appariement et six de résolution (même protocole,
une mesure chacun), à 14 millions de builds gardés, la page finale arrive
0,6 s après le scellé au lieu de 7,2 s en Efficience, et 0,8 s au lieu de
9,3 s en PV effectifs ; à un million, en Efficience, 0,3 s au lieu de 0,6 s.
Le bilan arrive à 7,0 s au lieu de 6,8 s, à 8,9 s au lieu de 8,5 s, et à
0,5 s dans les deux cas. La page finale est la même avec et sans la tête.

### Le seuil de la sélection, renvoyé à l'appariement

Une fois la sélection pleine, la note de son dernier build gardé est un
seuil : un build trouvé ensuite n'y entre que si sa note le dépasse
strictement. Ce seuil remonte à l'appariement, qui saute sans les valider
les paires dont la note ne peut pas le dépasser (src/lib/seuilDeNote.ts).
Les builds gardés sont les mêmes, dans le même ordre ; la recherche ne
valide et ne transmet plus que ce qui peut encore entrer, et s'épuise
d'autant plus vite que le plafond est largement dépassé.

- **Le trajet.** Le classeur poste `{ seuil }` à la recherche à chaque
  montée (`CorpsClassement.seuilDeLaSelection`, `messageDeSeuil`), sur le
  port des crédits, sans compter pour un crédit
  (`routerMessageDuClasseur`). Le Worker de recherche le pose dans un
  `SeuilDeNote`, que suit l'appariement : en séquentiel, `apparierRapide`
  le relit à chaque ligne ; en parallèle, le coordinateur l'envoie à chaque
  Worker (`{ type: 'seuil' }`), qui le lit entre deux tranches, comme
  l'arrêt. Au CLI, `apparierNode` le monte après chaque bloc reçu par sa
  sélection (`runSearchToCompletion(params, { noter, colonne, noteDeLObjectif: true })`).
- **La borne.** `ValidationTypee.bornesDeNote` majore la note de tout build
  retenu (`BornesDeNote`). Efficience et Vitesse : deux parts,
  `note ≤ a[demi-build A] + b[demi-build B]`. Efficience : la somme des
  valeurs des runes de chaque moitié, sans perte ; sous « Plafonner
  l'efficience », moins la retenue que la paire subit au moins
  (`BornesDeNote.retenue`,
  [elagages.md § Plafonner l'efficience](elagages.md#plafonner-lefficience)).
  Vitesse : la VIT des runes de chaque moitié, plus, du côté A, la VIT de base, les apports fixes et
  chaque set de VIT compté à son plus grand nombre d'activations
  (`activationsAuPlus` : celles que la recherche demande, plus ce que
  tiennent les emplacements que les sets demandés laissent libres). Sous la
  validation de référence, aucune borne : l'appariement n'y saute rien.
- **PV effectifs : un produit.** La note vaut
  `PV · (C + K · DEF) / 1000 · ténacité` (`pvEffectifs`, `facteurTenacite`),
  où PV et DEF sont les totaux de la fiche, leurs points du début du combat
  (invocateur, lead, auras externes et propres, `pctPvEtDefDebutCombat`) et
  l'apport de l'effet unique de la relique. Chaque facteur se
  majore en deux parts, et `note ≤ (xA + xB) · (yA + yB)`
  (`BornesDeNote.produit`, `bornesPvEffectifs`) :
  - le `ceil` du bonus en % et celui des points du début du combat comptent
    chacun pour un point ;
  - un bonus de set (Énergie, Gardien) et une aura propre (Amélioration,
    Détermination) se partagent entre les runes du set, `valeur / pièces`
    par rune ; le joker, qui complète au plus un set, reçoit la plus grande
    part. Un set qui s'active le même nombre de fois dans chaque build
    retenu (les sets demandés ne laissent la place d'aucune activation de
    plus) compte pour une constante, et un set qui n'a la place d'aucune
    activation ne compte pas ;
  - l'effet unique de la relique se majore par `apportExclusive` elle-même,
    appelée sur les plus grands totaux et sur trois activations de chaque
    aura propre : elle est croissante en chacun ;
  - une valeur négative (base, voie fixe, bonus de set, somme d'une moitié,
    aura externe, invocateur et lead ensemble, pourcentage de l'effet
    unique) ou une réduction des dégâts
    reçus qui peut atteindre 100 % retirent la borne : le produit de deux
    majorants ne majore que des facteurs positifs.
- **Dégâts réels : une table.** La note est le calcul de dégâts du sort
  lancé (`computeTotalDamage`), sans forme fermée. Elle se borne par ce
  calcul lui-même, appelé sur des majorants de ce que la paire lui donne à
  lire : `note ≤ D(x)` (`BornesDeNote.table`, `bornesDegatsReels`,
  [noyau-appariement.md § Une borne par table](noyau-appariement.md#une-borne-par-table)).
  - Les coordonnées : les huit totaux de stat de la fiche, majorés comme
    ceux des PV effectifs ; le nombre d'activations de chaque set d'aura
    propre ; et celui de chaque set à bonus de stat dont les activations
    changent d'un build retenu à l'autre, que `D` ajoute au total de sa
    stat. Un bonus de set compte ainsi par activation entière, jamais par
    pièce : trois runes d'un set de quatre ne donnent rien. Un demi-build
    compte ses runes du set, plus une pour un Intangible, divisées par les
    pièces du set ; la table lit la partie entière de la somme des deux
    moitiés, au plus `activationsAuPlus`.
  - L'effet unique de la relique se calcule sur ces mêmes majorants
    (`apportExclusive`, croissante en chaque total et en chaque aura propre) :
    une stat que le sort ne lit pas, mais que l'effet unique compte, garde
    ainsi sa coordonnée. Un pourcentage négatif retire la borne.
  - La borne vaut parce que la note ne baisse jamais quand un total, un
    nombre d'activations ou l'apport de la relique monte : la règle de jeu
    R, étendue aux huit stats et aux auras propres
    ([reliques.md § Dominance des reliques dans la résolution](reliques.md#dominance-des-reliques-dans-la-résolution)).
    Un sort en exception à cette règle n'a pas de borne
    (`NoteHorsRecherche.degats` vaut `null`), et la table se refuse d'elle-même
    à la première baisse qu'elle voit sur sa grille : la recherche continue
    alors sans saut.
- **La note même de chaque build.** Une borne ne dit que ce qu'une paire
  peut valoir au plus. En PV effectifs et en Dégâts réels, le Worker
  d'appariement calcule donc la note même de chaque build qu'il valide
  (`ValidationTypee.noteExacte`, la note de `noteDuLancement` au bit près),
  que la borne soit tenue ou refusée. Il ne transmet pas le build qu'elle
  laisse sous le seuil (`Collecteur.ecarterSousLeSeuil`), et l'écrit dans la
  colonne `note` du bloc de ceux qu'il transmet : la sélection ne les renote
  pas
  ([§ Au-delà du plafond, les meilleurs selon l'objectif](#au-delà-du-plafond-les-meilleurs-selon-lobjectif)).
  Un sort en exception à la règle R n'a pas cette note : son contexte de
  dégâts ne part pas avec la recherche.
- **Ce que la note lit hors de la recherche.** Les notes « PV effectifs » et
  « Dégâts réels » lisent le réglage de combat, l'élément et la relique de
  la fiche, que la recherche ne reçoit pas ; « Dégâts réels » lit aussi le
  contexte de dégâts du sort (`RealDamageContext`). Ils l'accompagnent dans
  `SearchParams.noteHorsRecherche`, produit par `noteHorsRechercheDe`
  (contexteResultat.ts) depuis la photo du lancement, celle qui note. Deux
  appelants le posent, le hook de l'écran à l'envoi de la demande (`lancer`,
  useBuildOptimSearch.ts) et le CLI. Absent
  (harnais, scripts de diagnostic), ou quand deux runes du pool portent le
  même identifiant, ces deux objectifs n'ont ni borne ni note à
  l'appariement.
- **Le saut.** Pour une ligne, `seuilDeLigne(seuil, a)` est la part `b` sous
  laquelle aucune paire ne dépasse le seuil ; la part de chaque demi-build B
  se traite comme une stat contrainte de plus, au seul minimum
  ([noyau-appariement.md § Le seuil de la sélection](noyau-appariement.md#le-seuil-de-la-sélection-une-clé-de-plus)).
  Une marge relative de 10⁻⁹ couvre l'arrondi des sommes : une paire sautée
  a une note strictement sous le seuil. Un produit passe par la même clé
  après une relaxation en somme, `x · y ≤ ((λ·x + y/λ) / 2)²`, comparée à
  `seuilDeSomme(seuil) = 2·√seuil` ; les survivants de la ligne repassent
  ensuite au produit lui-même (`survivantsAuDessusDuProduit`,
  `seuilDeProduit`). Une table passe par la même clé sous une forme affine
  de son logarithme, comparée à `seuilEnLog(seuil)` et refaite quand le
  seuil sort de la plage où elle vaut ; les survivants de la ligne relisent
  ensuite leur cellule (`survivantsAuDessusDeLaTable`). La retenue du
  plafond d'efficience se lit de même sur les survivants
  (`survivantsSousRetenue`). En PV effectifs, en Dégâts réels et en
  Efficience plafonnée, un build validé n'est collecté que si sa note même
  dépasse `seuilDeProduit(seuil)`.
- **Pourquoi le résultat ne change pas.** Le seuil est une note que
  `plafond` builds déjà reçus égalent ou dépassent. Une paire sautée, de
  note strictement inférieure, n'est donc jamais parmi les `plafond`
  premiers par (note décroissante, ordre d'arrivée), quel que soit le
  moment où le seuil atteint l'appariement ; et les builds transmis gardent
  leur ordre. Le seuil ne fait que monter : un seuil reçu en retard fait
  seulement sauter moins.
- **Ce qui change.** `trouves` (`depassement`, `arretMemoire`,
  `TimedSearchResult.trouves`) compte les builds transmis au consommateur,
  pas ceux qu'une recherche sans seuil aurait validés : l'écran n'annonce
  pas de nombre de builds trouvés à côté du plafond. Les paires visitées,
  les compteurs du noyau et le quasi-succès, qui ne voit plus les paires
  sautées, dépendent du moment où le seuil arrive ; les paires traitées
  (`explored`), non.
- **Sans dépassement, aucun coût.** Les colonnes de saut de la note
  (`NotesDeSaut`) et la table de « Dégâts réels » se construisent dans
  chaque Worker à son premier seuil reçu : une recherche qui ne dépasse pas
  le plafond ne les paie pas. La note de chaque build, elle, se calcule dès
  le premier : c'est celle que la sélection calculerait à sa réception,
  faite une fois, par les Workers d'appariement.

Vérifié par `tests/seuil-de-note.test.ts` : la ligne sous seuil contre les
survivants filtrés par la note, la borne contre la note de chaque build
collecté, la colonne `note` contre cette même note, et les builds gardés
sous seuil contre ceux de la recherche entière, en séquentiel, en morceaux
et par de vrais fils. Pour PV effectifs,
sur des espaces qui portent chaque terme de la note (bonus et auras de set,
joker, artéfacts, effet unique de chaque groupe, relique cherchée), avec ce
qui retire la borne et la demande que le hook de l'écran envoie. Pour
Dégâts réels, par `tests/seuil-de-note-degats-reels.test.ts`, de la même
façon, sur des sorts qui lisent chaque stat, des paliers et des sets
demandés ; la croissance de la note en chaque stat et en chaque aura propre,
sur tout le corpus des sorts, par `testMonotonieDegatsCorpus`. Pour
l'Efficience plafonnée, par `testEfficiencePlafonneeSousSeuil`, sur des
espaces qui portent chaque set, lead et aura que la retenue lit.

**Mesuré** sur un vrai compte (2026-12-19, CLI, deux Workers d'appariement,
objectif Efficience, VIT ≥ 300). Au préréglage Bas, plafond de 100 000 :
sans le seuil, l'appariement valide 259,5 millions de builds en 436 s ; avec
lui, il en transmet 0,44 million et la recherche prend 1,4 s, pour les mêmes
100 000 builds gardés. Au préréglage Extrême, plafond d'un million : sans le
seuil, le filet de dix minutes coupe la recherche à 2,5 % de ses
23,5 milliards de paires ; avec lui, elle s'épuise en 8 s, dont 6 s
d'appariement, 4,4 millions de builds transmis. Notée build par build et
réduite par un tri complet, la même sélection porte cette recherche à 18 s :
la note lue dans la colonne et la réduction sans tri
(§ Au-delà du plafond, les meilleurs selon l'objectif) en font l'écart. Avec
le seuil final posé dès le départ, l'appariement ne transmet qu'un million de
builds, en 3,3 s :
[pistes-optimizer-vitesse.md § Un seuil d'entrée avant la première réduction](../../../05-feuille-de-route/pistes-optimizer-vitesse.md#un-seuil-dentrée-avant-la-première-réduction).

Les temps qui suivent, en PV effectifs et en Dégâts réels, sont ceux du
parcours de la construction ; les tranches de note les abaissent
([§ Au-delà du plafond, les paires les mieux notées d'abord](#au-delà-du-plafond-les-paires-les-mieux-notées-dabord)).

En PV effectifs, même compte et même condition. Au préréglage Bas, plafond
de 100 000 : sans la borne, l'appariement valide 399,3 millions de builds en
1 003 s ; avec elle, il en transmet 0,83 million en 3 s, pour les mêmes
100 000 builds gardés. Au préréglage Extrême, plafond d'un million, les
51 milliards de paires s'épuisent en 39 s, dont 36 s d'appariement, pour
7,1 millions de builds transmis ; sur un monstre de défense, VIT ≥ 200,
125 milliards de paires s'épuisent en 23 s, dont 19 s d'appariement.

En Dégâts réels, même compte et même condition, sur un sort dont les dégâts
suivent l'ATQ et la VIT. Au préréglage Bas, plafond de 100 000 : sans la
borne, l'appariement valide 349,5 millions de builds, notés un à un par la
sélection, en 2 012 s ; avec elle, il en transmet 0,76 million en 3,7 s,
pour les mêmes 100 000 builds gardés. Au préréglage Extrême, plafond d'un
million, les 52,5 milliards de paires s'épuisent en 28 s, dont 25 s
d'appariement, pour 6,6 millions de builds transmis ; sur un autre monstre
et deux de ses sorts, 147 et 35 milliards de paires s'épuisent en 76 et
80 s. Juste au-dessus d'un plafond de 3 000 builds (254 000 builds valides,
100 millions de paires), la recherche prend 1,9 s avec la borne, 2,6 s sans
elle.

Dans ces deux objectifs, la colonne `note` compte dans ces temps. Notés un à
un par la sélection, les builds transmis portent les recherches au
préréglage Extrême à 48 et 39 s en PV effectifs, à 54, 86 et 93 s en Dégâts
réels : l'écart est le plus grand là où la sélection, sur un seul fil,
retenait l'appariement. Une recherche qui ne dépasse pas son plafond y gagne
aussi, ses builds étant notés par plusieurs Workers au lieu d'un fil : pour
254 000 builds en Dégâts réels, 1,7 s au lieu de 2,8 s ; pour 245 000 en PV
effectifs, 1,3 s au lieu de 1,6 s.

### Au-delà du plafond, les paires les mieux notées d'abord

Le saut sous le seuil vaut ce que vaut le seuil au moment où une paire se
présente. Dans les compartiments de la construction, l'ordre des lignes ne
suit pas la note : la sélection se remplit d'abord de builds quelconques, et
son seuil reste bas pendant que l'appariement valide et note presque tout ce
qu'il visite. En PV effectifs et en Dégâts réels, une grande recherche
au-delà du plafond parcourt donc d'abord les paires dont la note peut être
la plus haute (`compartimentsDuParcours`, src/lib/tranchesDeNote.ts) : le
seuil monte dès les premières paires, et le reste de l'espace se saute. Les
paires et les builds sont les mêmes ; seul leur ordre change.

- **La clé.** `ValidationTypee.clesDeParcours` rend un nombre par
  demi-build : plus la somme des clés de deux demi-builds est grande, plus
  la note de leur paire a des chances de l'être. PV effectifs : la somme qui
  relâche le produit de la borne (`bornesPvEffectifs`). Dégâts réels : la
  clé sans ancrage d'une table de `BUDGET_DE_PARCOURS` cellules
  ([noyau-appariement.md § Une borne par table](noyau-appariement.md#une-borne-par-table)),
  bien plus petite que celle de la borne : elle se construit sur le fil du
  Worker de recherche, avant l'appariement. La clé n'est pas une borne et
  n'écarte rien : un ordre moins bon ne coûte que du temps.
- **Les tranches.** Chaque compartiment est rangé par clé décroissante, à
  clé égale dans l'ordre de la construction, puis coupé en tranches de note
  (`trancherParCle`) : la première de `premiereTranche(plafond)` lignes, la
  racine du plafond de builds et au moins un bloc du noyau, puis chacune
  aussi grande que toutes celles d'avant (`taillesDesTranches`) ; un reste
  de moins d'une demi-tranche rejoint la dernière. Une tranche est un
  compartiment : les sets, les jokers et les majorants du compartiment dont
  elle vient, ses lignes recopiées, et pour `potential` sa plus grande clé.
  Les tranches fines du haut isolent les meilleures paires ; les larges du
  bas gardent de longues lignes, que le noyau saute par blocs.
- **Le parcours.** Les tranches sont rangées par potentiel décroissant, et
  l'appariement visite leurs paires par potentiel combiné décroissant, comme
  celles des compartiments
  ([§ Appariement séquentiel](#appariement-séquentiel)). Tout l'aval reçoit
  des compartiments et ne distingue pas une tranche : relevé des lignes,
  contrat et encodage, plan des morceaux, noyau, Workers, seuil.
- **Quand.** La recherche va au-delà du plafond (`auDelaDuPlafond`), en PV
  effectifs ou en Dégâts réels, sans build traceur ; elle ouvre au moins
  `PAIRES_POUR_TRANCHER` paires (`compteAuMoins`, les prédicats de
  `compterPaires` arrêtés au seuil) ; et chaque demi-build a
  une clé finie. Sinon l'appariement parcourt les compartiments de la
  construction, tels quels. La clé manque sans ce que la note lit hors de la
  recherche (`noteHorsRecherche`), hors du contrat de la validation typée
  et quand la borne de l'objectif est refusée ; elle n'est pas finie quand
  la note de dégâts est nulle partout. Efficience et Vitesse sortent avant
  tout calcul : le potentiel des compartiments y range déjà les paires, et
  les tranches n'y gagnent presque rien.
- **L'ordre des appels.** `sansHeuristiqueDe` se lit sur les compartiments
  de la construction, avant les tranches : celles d'un compartiment plein
  sont plus petites que lui, et l'indicateur deviendrait vrai à tort.
  `analyserEspace` vient après, sur ce qui est parcouru. Le Worker de
  recherche et le CLI (`runSearchToCompletion`) suivent cet ordre.
- **Ce que la sélection garde.** Les mêmes notes : les builds valides sont
  les mêmes, et le résultat reste les `plafond` premiers du flux par (note
  décroissante, ordre d'arrivée). Ce qui suit l'ordre d'arrivée suit donc le
  parcours : l'ordre des builds gardés avant leur classement ; parmi des
  builds de note égale à celle du dernier gardé, lesquels le sont ; le
  quasi-succès gardé à distance égale, le premier vu ; et ce que montre une
  recherche arrêtée en route (« Arrêter », filet de temps, mémoire), les
  mieux notés de la part parcourue, qui est la plus prometteuse.
- **Le coût.** Une clé par demi-build, un tri par compartiment et la recopie
  des lignes, sur le fil du Worker de recherche ; puis un relevé des lignes
  plus long, chaque ligne de A se relevant contre chaque tranche de B. Sous
  `PAIRES_POUR_TRANCHER` paires, ce coût dépasse ce que le seuil fait
  gagner : la recherche garde le parcours de la construction.
- **La mémoire.** Le temps de la découpe, le fil du Worker de recherche
  tient, en plus des compartiments de la construction, la validation typée
  qui donne les clés, puis leurs tranches. La validation est lâchée avant la
  recopie (`clesDeNote`), et l'appelant remplace les compartiments de la
  construction par leurs tranches, sans les garder. Pour 900 000 demi-builds
  (PV effectifs, Extrême) : 72 Mo de compartiments, 78 Mo de validation,
  72 Mo de tranches. Ensuite, seul le relevé des lignes grandit, d'un octet
  par ligne de A et par tranche de B ouverte (9,6 Mo au lieu de 1,3 Mo) : les
  Workers d'appariement ne tiennent rien de plus, tas utilisé et tampons
  relevés par Worker. Le pic du processus monte pourtant au plafond d'un
  million : à six Workers, 2,1 à 2,2 Go sans les tranches, 2,2 à 2,55 Go
  avec, à 0,3 Go près d'une mesure à l'autre. Ce que le moteur JavaScript
  réserve au tas de chaque Worker est alors plus gros (150 à 180 Mo au lieu
  de 85 à 110, pour 20 à 90 Mo utilisés dans les deux cas) : chaque build
  noté alloue, et ils arrivent deux à trois fois plus vite
  ([pistes-optimizer-vitesse.md § Noter un build sans allouer](../../../05-feuille-de-route/pistes-optimizer-vitesse.md#noter-un-build-sans-allouer)).
  Au plafond de l'application de bureau, où le classement domine, le pic ne
  change pas (5,1 à 5,4 Go pour 14 millions de builds).
- Ne pas ranger seulement les lignes de chaque compartiment par leur clé :
  l'ordre des paires de compartiments reste le même, et le temps aussi
  (36 s → 35 s mesurés en PV effectifs).
- Ne pas couper en tranches égales : huit tranches par compartiment
  ralentissent la recherche dont les builds valides sont les plus denses
  (25 s → 29 s) ; fines en haut et larges en bas, elles la font gagner.
- Ne pas chercher le seuil par un passage éclaireur sur les demi-builds les
  mieux notés : il ne fait pas mieux que les tranches en PV effectifs, au
  prix d'un second passage, et ne gagne rien en Dégâts réels.

Vérifié par `tests/tranches-de-note.test.ts` : les tailles et la découpe ;
chaque condition qui laisse les compartiments de la construction ; sur les
espaces de PV effectifs et de Dégâts réels des bornes de note, les mêmes
paires et les mêmes builds qu'en parcourant la construction, les mêmes notes
gardées sous le seuil en visitant moins de paires, et tout ce que le seuil
garantit en séquentiel, en morceaux et dans la colonne `note` ; puis de
vrais fils et le lanceur du CLI sur un espace de 1,5 milliard de paires.
L'ordre des appels dans le Worker de recherche est gardé par
`tests/recherche-sans-heuristique.test.ts`.

**Mesuré** sur un vrai compte (2026-12-19, CLI, deux Workers d'appariement),
le parcours de la construction et les tranches de note en alternance, temps
total, le meilleur de deux mesures. Cette série est plus lente d'un dixième
à un cinquième que celle de la section précédente, prise à un autre moment :
seuls les temps d'une même série se comparent.

| Recherche | Parcours de la construction | Tranches de note |
| --- | --- | --- |
| PV effectifs, Extrême, plafond d'un million (51 milliards de paires) | 47,0 s, 7,1 millions de builds transmis | 18,4 s, 2,9 millions |
| PV effectifs, Extrême, monstre de défense (125 milliards) | 28,3 s | 19,3 s |
| Dégâts réels, Extrême, plafond d'un million (52,5 milliards) | 31,2 s, 6,6 millions | 23,3 s, 3,1 millions |
| Dégâts réels, Extrême, autre monstre, deux sorts (147 et 35 milliards) | 87,8 s et 92,8 s | 49,4 s et 37,2 s |
| PV effectifs, Bas, plafond de 100 000, deux monstres (1,3 et 2,1 milliards) | 4,3 s et 3,0 s | 2,6 s et 2,7 s |
| Dégâts réels, Bas, plafond de 100 000, trois sorts (1,2 à 3,2 milliards) | 4,7 s, 7,7 s et 8,3 s | 4,1 s, 6,3 s et 5,4 s |
| Moyen, plafond de 100 000 (4,8 et 5,1 milliards) | 5,9 s en PV effectifs, 7,1 s en Dégâts réels | 4,7 s et 6,2 s |
| Moyen, VIT ≥ 335, plafond d'un million (1,1 milliard) | 7,1 s en PV effectifs, 12,7 s en Dégâts réels | 6,4 s et 10,8 s |

Les notes gardées sont les mêmes dans les dix-sept comparaisons ; les builds
gardés aussi, sauf sur deux recherches au préréglage Moyen, où des builds de
la note du dernier gardé en remplacent d'autres. Sous
`PAIRES_POUR_TRANCHER` paires et en Efficience, les temps ne changent pas
(Extrême, plafond d'un million : 10,2 s et 10,7 s).

Sur un PC de bureau à six Workers, par le chemin de l'écran (2026-12-19,
Extrême, deux mesures en alternance, temps total jusqu'au bilan) : au
plafond d'un million, PV effectifs passe de 27 s à 12 s et Dégâts réels de
33 s à 17 s ; au plafond de l'application de bureau (14 millions de builds),
de 190 s à 60 s et de 233 s à 87 s, pour 30 et 35 millions de builds
transmis au lieu de 84 et 93 millions. Les notes gardées sont les mêmes, et
Efficience ne change pas (45 s).

**La limite** : un plafond à peine dépassé. Le seuil n'arrive alors qu'à la
fin, et les tranches ne font rien sauter. Mesuré au préréglage Moyen,
VIT ≥ 335, sous un plafond de 5 millions pour 5,8 millions de builds
valides : PV effectifs gagne encore (19,7 s → 16,5 s, le meilleur de trois
mesures) ; Dégâts réels perd 2 s d'appariement sur 16. La note de ce sort suit la stat
contrainte : les builds valides se concentrent en tête du parcours, où les
Workers s'attendent davantage
([pistes-optimizer-vitesse.md § Des morceaux plus fins là où les builds valides sont denses](../../../05-feuille-de-route/pistes-optimizer-vitesse.md#des-morceaux-plus-fins-là-où-les-builds-valides-sont-denses)).
L'écart qui reste au seuil final posé dès le départ :
[pistes-optimizer-vitesse.md § Un seuil d'entrée avant la première réduction](../../../05-feuille-de-route/pistes-optimizer-vitesse.md#un-seuil-dentrée-avant-la-première-réduction).
