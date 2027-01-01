# Algorithme (résumé fonctionnel)

Voir aussi : pipeline.md, artefacts.md, ../../../02-app/optimizer/ (feat-interruption.md), ../verification/README.md, ../invariants/README.md.

Calcul pur dans `src/lib/runeBuildOptim.ts`, exécuté dans un Web Worker
(`src/workers/runeBuildOptim.worker.ts`) pour ne jamais geler l'interface.
Le chemin d'une recherche, du lancement au résultat affiché, est décrit dans
[pipeline.md § Pipeline de la recherche de runes](pipeline.md) ; ce fichier
dit ce que le moteur garde, coupe et retient, et lesquelles de ces coupes
sont sûres. Lancer une **nouvelle** recherche termine sèchement celle en
cours (`cancel`, `terminate()` sur le Worker), et la réponse de l'ancienne
n'écrase jamais la nouvelle demande. Arrêter la recherche **en cours** pour
en garder le résultat passe par un canal différent, coopératif :
[02-app/optimizer/feat-interruption.md § Interruption — filet de temps, pré-filtrage et arrêt manuel](../../../02-app/optimizer/feat-interruption.md#interruption--filet-de-temps-pré-filtrage-et-arrêt-manuel).

## Recherche des runes — meet-in-the-middle et élagages

- **Jamais de brute-force.** *Meet-in-the-middle* : les 6 emplacements sont
  scindés en **deux moitiés de 3** (emplacements 1 à 3, puis 4 à 6), chacune
  énumérée depuis le pool déjà pré-filtré (`buildBuckets`). Chaque
  combinaison d'une moitié est rangée dans un compartiment, selon le
  **compte exact** de pièces de chaque set demandé qu'elle apporte et son
  nombre de runes Intangible (`bucketKeyOf`) : deux compartiments dont les
  comptes s'additionnent pour satisfaire le combo s'apparient (`pairBuckets`)
  **sans jamais énumérer le produit complet** des runes individuelles. Ne
  pas revenir à un *branch-and-bound* linéaire sur les 6 emplacements : il
  ne détecte un combo de sets impossible qu'une fois les 6 runes choisies,
  et gaspille des branches entières.
- **Ordre fixe de la préparation** (`prepareSearch`, étapes de
  `PrepareStage`) : statistique principale imposée et runes imposées, puis
  les deux élagages sûrs (dominance, puis faisabilité), puis seulement le
  pré-filtrage heuristique. Un emplacement que l'une de ces étapes vide fait
  rendre `null` à `prepareSearch`, et la recherche un résultat vide.
- **Statistique principale imposée (emplacements 2, 4 et 6) et runes
  imposées** : appliquées **avant** tout le reste, dans la construction même
  du pool par emplacement (`mainStatFilteredBySlot`). Une rune dont la
  principale n'est pas dans la liste autorisée n'entre jamais en jeu ; un
  emplacement verrouillé ne garde que la rune choisie, et le reste du moteur
  travaille sur un pool simplement plus petit, sans connaître la notion de
  verrou
  ([02-app/optimizer/feat-exclusion.md § Runes imposées — verrouiller un emplacement sur une rune précise](../../../02-app/optimizer/feat-exclusion.md#runes-imposées--verrouiller-un-emplacement-sur-une-rune-précise)).

### Élagages sûrs

- **Jamais un faux rejet.** Les deux élagages qui suivent (`pruneDominated`
  puis `eliminateInfeasible`) ne retirent qu'une rune qui ne peut entrer
  dans aucun build valide, ou qu'une autre rune remplace sans rien perdre —
  auras **propres** au build, Intangible, effet unique de la relique et
  lignes d'artéfact 218–221 compris. Des oracles exhaustifs indépendants le
  vérifient : `tests/rune-optim-auras-coupes.test.ts`,
  `tests/rune-optim-dominance-relique.test.ts`,
  `tests/rune-optim-dominance-lignes.test.ts` et
  `tests/rune-optim-dominance-sets-formables.test.ts` (auras : voir
  [02-app/degats-reels/feat-effets-equipe-et-leaders.md § Sets d'aura d'équipe — modèle](../../../02-app/degats-reels/feat-effets-equipe-et-leaders.md#sets-daura-déquipe--modèle)).
- **Dominance** (`pruneDominated`, `isDominated`) : une rune A est retirée
  quand une rune B du **même** emplacement l'égale ou la dépasse sur le
  pourcentage **et** le plat de chacune des 8 stats, et sur l'efficience
  (`runeEfficiency`), avec un avantage strict quelque part : tout build
  valide qui utilise A reste valide, et au moins aussi bon, avec B à sa
  place. Pourcentage et plat se comparent séparément, jamais additionnés :
  ils ne sont pas sur la même échelle (`totalOf`). Deux runes identiques en
  tout point : seule celle de plus petit `id` reste.
  - **Quels sets se comparent** (`isSetComparable`) : deux runes du même set
    se comparent toujours, deux Intangible comprises ; un set demandé ou
    l'Intangible ne se compare qu'à lui-même, sinon une rune aux stats
    brutes meilleures mais inutile au combo prendrait la place d'une pièce
    essentielle. Entre deux sets hors combo différents, la comparaison n'a
    lieu que si tous deux sont **interchangeables** : ni l'un ni l'autre ne
    peut **se former**. `contexteDominance` les calcule une fois par
    recherche, sur le pool après statistique principale et verrous. Un set
    se forme quand des emplacements **distincts** du pool le portent en
    nombre suffisant, une Intangible comprise, dans la limite des
    emplacements libres (la règle de `sansSetsImpossibles`).
    - **Un set qui peut se former n'est jamais remplacé** par la rune d'un
      autre set, que son effet serve la recherche ou non : un joueur peut
      vouloir une Juno en Despair + Revenge à stats un peu moindres qu'en
      Despair + Will (décision de l'utilisateur, 2026-12-15). La règle
      couvre d'elle-même les bonus de fiche, les auras, l'effet unique d'une
      relique, les lignes d'artéfact 218–221 et le joker.
    - **Un set qui ne peut jamais se former** reste incomplet dans tout
      build : il n'apporte ni bonus ni aura, et ne change rien au joker,
      puisque l'Intangible ne complète que le **seul** set incomplet
      (`activeSets`, `src/lib/effects.ts`). Le remplacer par la rune d'un
      autre set jamais formable ne change que des stats, que la dominance
      compare toutes.
    - **Mesuré** sur un vrai compte (2026-12-15), contre la règle
      précédente, qui ne protégeait qu'un set à effet utile à la recherche
      ou complet par ses seules runes en présence d'une Intangible : avec
      une Intangible dans le pool, pool après dominance identique ; sans
      Intangible, 5 à 15 % de runes de plus passent la dominance, même
      meilleur build sur cinq recettes non saturées, temps dans le bruit.
  - **Ce que la garantie couvre** : pour tout build valide qui utilise une
    rune retirée, le build où sa dominante la remplace reste valide, avec
    les mêmes sets complets et une fiche au moins égale sur les huit stats.
    Un tri après coup sur n'importe quelle stat, ou le choix d'un build par
    ses sets, ne perd donc rien à la dominance
    (`tests/rune-optim-dominance-sets-formables.test.ts`). La rétention
    (`filterSlot`, `retentionKeys`), elle, reste heuristique.
  - ⚠️ **Sur une stat plafonnée** (un maximum est demandé dessus), « plus »
    n'est plus sans risque : cela peut faire dépasser le plafond. Seule
    l'égalité stricte y est sûre à comparer.
  - **Garde-fou de coût** : la comparaison est quadratique ; au-delà de
    `DOMINANCE_MAX_POOL` (2000) runes sur un emplacement, `pruneDominated`
    renonce à cet élagage plutôt que de ralentir la recherche.

### Élagage sûr — faisabilité

- **Faisabilité** (`eliminateInfeasible`) : une rune ne peut entrer dans
  aucun build valide si, même complétée par le meilleur de chacun des 5
  autres emplacements, un minimum demandé reste hors de portée — ou si elle
  dépasse déjà, **à elle seule**, un maximum demandé (les autres
  emplacements ne peuvent qu'ajouter, jamais retirer). Ce meilleur est celui
  du pool **réellement possédé** (`computeSlotMaxBounds`), jamais une borne
  théorique du jeu codée en dur : plus étroit, et aussi sûr, puisque c'est
  un maximum observé.
  - ⚠️ **Côté minimum, la borne compte aussi ce que les sets pourraient
    encore ajouter** (`guaranteedMin`) : le bonus d'un set non demandé, ou
    d'une activation de plus d'un set demandé
    (`additionalSetActivationHeadroom`), et, interrupteur RES/PRE activé,
    10 points par activation Tolerance ou Accuracy **propre** possible
    (`auraResPreHeadroom`, `pointsAuraResPrePropres`) — une Intangible
    pouvant, dans les deux cas, en compléter la dernière pièce. Le compte
    porte sur tout le pool, plafonné aux emplacements libres : une borne
    volontairement large (plusieurs sets crédités sur les mêmes
    emplacements, le joker crédité à chacun), jamais trop basse. Côté
    maximum, seul l'inévitable compte (`guaranteed`, le bonus des sets
    demandés) : aucune de ces activations n'y est supposée.
  - ⚠️ **L'apport des artéfacts compte pour ce que l'inventaire peut
    donner, jamais pour ce qu'une paire choisie d'avance apporte**
    (`SearchParams.artifactBounds`, produit par `bornesArtefacts`,
    `src/lib/artifactOptim.ts`). Deux bornes distinctes : `max`, le meilleur
    apport atteignable, pour juger d'un minimum ; `min`, l'apport
    incompressible, pour juger d'un maximum. La paire représentative est
    choisie pour son score : prise comme borne, elle peut n'apporter aucune
    DEF quand l'inventaire en contient, et « Libre » rendrait alors moins de
    résultats qu'une principale imposée. Sans `artifactBounds` (scripts de
    diagnostic), l'apport de la paire représentative sert des deux côtés.
  - **La relique** entre de la même façon : la relique portée hors mode
    `recherche` ; en mode `recherche`, les bornes du contexte relique à sa
    place (`relPctMax` pour un minimum, `relPctMin` pour un maximum), jamais
    un cumul des deux.
  - Ces bornes (`deriveMinMaxContext`) servent aussi à l'appariement
    (`bucketPairFeasibleMin`, `comboAFeasible`, le repli `quickOk`) et aux
    diagnostics de faisabilité (`diagnoseFeasibility`,
    `rankBlockingConditions`).
- ⚠️ **Ces bornes sont calculées stat par stat**, donc plus optimistes que
  ce qu'une paire réelle peut fournir : deux emplacements ne portent que
  deux principales. Elles servent à couper, où être large ne coûte que du
  travail en trop. **La décision finale se prend sur de VRAIES paires**
  (`artifactBounds.possibles`) : un build n'est retenu que si l'une des
  combinaisons réellement équipables lui fait tenir *toutes* ses conditions,
  minimums et maximums avec la même paire. En mode `recherche` de la
  relique, ce test reste une borne, et le filtre exact a lieu à la
  résolution, avec la relique réelle (`respecteConditionsAvecRelique`).

### Paire d'artéfacts d'un build

- **La meilleure paire d'artéfacts d'un build suit l'objectif de la
  recherche**, jamais le tri affiché : chercher sur PV effectifs ne retient
  pas les mêmes pièces que chercher sur Dégâts réels, un artéfact changeant
  les statistiques du monstre. Le choix lui-même :
  [artefacts.md § Le choix des artéfacts — un second problème, séparé](artefacts.md).
- ⚠️ **Un artéfact ne fait varier que PV, ATQ et DEF** (sa principale est
  plate, `artifactFlatBonus`). D'où quatre régimes (`regimeArtefacts`,
  `src/lib/artifactEvaluation.ts`) :
  - **PV, ATQ ou DEF** — la paire maximise CETTE stat, pas la somme des
    principales, qui classerait par ATQ sur une ATQ qu'une autre paire
    dépasse. La stat est celle de la **fiche**, sans les points Bravoure,
    Éternité ni Origine : la valeur que la carte affiche et qui classe
    (`statTotal`, la même expression dans `scorerPour` et
    `evaluerPourRegime`). Aucun objectif de recherche ne mène à ce régime :
    il reste pour un appelant qui le demande explicitement. Deux reliques de même
    principale y sont souvent **ex æquo** : la relique **portée** l'emporte
    si elle est parmi les meilleures, sinon la plus petite `id`
    (`bestRelicForBuild`, option `departagePortee`, `src/lib/relicOptim.ts`).
  - **PV effectifs** et **Dégâts réels** — la paire maximise l'objectif ;
    deux reliques ex æquo se départagent par `id` croissant. Sans sort
    calculable, « Dégâts réels » se rabat sur le régime sans artéfact
    (`regimeEquipementDe`).
  - **Efficience, Vitesse, Taux CRIT, Dgts CRIT, Résistance, Précision** —
    aucun artéfact n'entre dans ces classements : rien à y maximiser, seule
    compte la faisabilité. Basculer de l'un à l'autre ne recalcule donc
    **rien**. La relique y est la portée si elle est candidate et faisable,
    sinon la première faisable par `id` croissant.

### Pré-filtrage heuristique et compartiments

- **Pré-filtrage heuristique par emplacement** (`filterSlot`), après les
  élagages sûrs : chaque emplacement ne garde qu'un nombre borné de runes
  candidates, réglé par le préréglage de l'écran (`slotFilterCap`,
  `SLOT_FILTER_PRESETS` : Bas 40, Moyen 80 par défaut, Haut 150,
  Extrême 300 ; 40 quand le paramètre est omis). Sont gardées, sans
  doublon :
  - les runes du ou des sets recherchés, Intangible comprises, les mieux
    classées par pertinence vis-à-vis des minimums demandés (`relevance`) ;
  - les meilleures toutes provenances, selon la même pertinence ;
  - **une tranche garantie de runes hors du set demandé** (`offSet`), de
    même taille que la précédente : sans elle, quand les meilleures runes du
    joueur sont justement du set demandé, aucune alternative d'un autre set
    n'a de place garantie, et la recherche ne propose que des builds
    tout-un-set ;
  - le meilleur de l'emplacement sur **chacune des 8 stats**, même sans
    minimum demandé dessus (`PER_STAT_KEEP`, 6 runes par stat), pour que le
    tri après coup reste honnête sur un critère non contraint. Les stats de
    l'objectif (`objectiveKeysOf`) en gardent davantage
    (`PER_STAT_KEEP_OBJECTIVE`, 24) : c'est ce choix, fait avant de lancer
    la recherche, qui oriente le type de rune étudié.
- **Au-delà de 4 conditions minimum posées à la fois**, les deux premiers
  paquets s'élargissent de 20 runes par condition de plus
  (`FILTER_SLOT_WIDENING_THRESHOLD`, `FILTER_SLOT_WIDENING_PER_CONDITION`) :
  la pertinence somme une contribution par condition, et une rune utile à
  une partie seulement des conditions se classe d'autant plus mal qu'elles
  sont nombreuses.
- **Combo à coût complet** (les sets demandés occupent les 6 emplacements,
  Rage + Blade par exemple) : aucune rune hors combo ne peut figurer dans un
  build valide, et `filterSlot` les écarte avant de classer — un élagage
  sûr, pas une heuristique. La tranche hors set y est vide.
- ⚠️ **Heuristique malgré tout** : au-delà de ce pré-filtrage, le résultat
  est « le meilleur trouvé parmi le pool retenu », pas une preuve
  d'optimalité sur l'inventaire entier
  ([02-app/optimizer/limites-connues.md § Limites connues](../../../02-app/optimizer/limites-connues.md#limites-connues)).
- **L'estimation affichée avant de lancer** (`estimateSearchSpace`,
  [02-app/optimizer/ecran/lancer-la-recherche.md § Lancer la recherche](../../../02-app/optimizer/ecran/lancer-la-recherche.md#lancer-la-recherche))
  est le produit des tailles de pool par emplacement après statistique
  principale imposée et pré-filtrage, par le même `filterSlot`
  (`buildFilteredBySlot`). Elle saute la dominance et la faisabilité : c'est
  un ordre de grandeur, pas le pool exact de la recherche, ni le nombre de
  paires que l'appariement visite.
- **Compartiments construits EN FLUX, bornés en mémoire** (`buildBuckets`, la
  référence, et le noyau sur tableaux typés qui en rend exactement les
  compartiments en production, `construireMoitieRapideTypee` :
  [pipeline.md § Construction des moitiés](pipeline.md)) :
  chaque combinaison d'une moitié est évaluée puis, selon son mérite,
  retenue ou **immédiatement jetée** — jamais de tableau intermédiaire de
  `cap³` combinaisons, qui épuiserait la mémoire sur un vrai compte. La
  rétention se fait sur **plusieurs tas en parallèle** par compartiment, pas
  sur un seul score : une tranche générique (`relevanceScore`, l'efficience
  des 3 runes), une tranche combinée des minimums dès qu'un minimum est
  posé (`combinedRetentionScore`), et une tranche par stat à protéger
  (`retentionKeys` : les stats à minimum et celles de l'objectif, jamais
  celles à maximum, où « plus » n'est pas sûrement « mieux »). Un seul
  score agrégé écarterait des builds spécialisés sur une stat au profit de
  builds plus généralistes.
  - Chaque tranche a ses propres places, `bucketCap`, jamais une part d'un
    total : un total partagé diluerait chaque tranche à mesure qu'on pose
    des conditions. La mémoire d'un compartiment grandit donc avec le
    nombre de conditions. `bucketCap` vaut `bucketCapFor(slotFilterCap)`,
    soit `round(BUCKET_CAP × slotFilterCap / 40)` avec `BUCKET_CAP` = 3000 :
    il suit la largeur du pré-filtrage, qui multiplie les combinaisons en
    concurrence. `SearchParams.bucketCap` le remplace pour la mesure, et
    depuis l'écran à la seule profondeur « Exhaustif » : infini quand elle ne
    garde que les demi-builds utiles, sinon agrandi à sa seconde étape selon la
    mémoire de la machine.
  - À l'écran et au CLI, ces places ne se disputent qu'entre demi-builds
    **utiles**, et ne limitent rien quand ils sont peu nombreux
    ([§ Le tri avant la rétention](#le-tri-avant-la-rétention)).
  - Les tas sont binaires (`heapPush`) : une insertion ou une éviction
    coûte O(log cap), et une combinaison moins bonne que la pire déjà gardée
    s'écarte en un test. Les tranches sont fusionnées sans doublon et triées
    une seule fois par compartiment, à la fin.
  - Le noyau typé ne note même pas une combinaison qu'aucun tas de son
    compartiment n'accepterait (borne de sa note sous la racine de chaque
    tas plein, au début de la ligne des deux premières runes) : c'est un
    élagage SÛR de la rétention, pas une heuristique de plus — la rétention
    garde exactement les mêmes demi-builds dans le même ordre, et les bornes
    `maxPct`/`maxFlat` comptent toujours ces combinaisons. Détail :
    [pipeline.md § Construction des moitiés](pipeline.md#construction-des-moitiés).
  - Les tranches par stat ont toutes `bucketCap` places : aucune stat n'en
    reçoit plus selon sa dispersion. `adaptiveTrancheWeighting` est retiré
    des paramètres et de l'état
    ([retention-a-parts-egales.md](../../../04-decisions/adr/retention-a-parts-egales.md)) ;
    les lecteurs de recette et de session ignorent le champ historique
    sans erreur ni avertissement, qu'il soit vrai ou faux.
  - Les bornes d'élagage d'un compartiment (`maxPct`/`maxFlat`, par stat
    contrainte) s'étendent à partir de **toute** combinaison rencontrée,
    même celles finalement jetées : rester large ici ne coûte rien et
    n'écarte jamais une paire à tort.
  - À l'intérieur d'un compartiment, l'ordre des combinaisons suit
    `combosOrderMode` (défaut `'objective'` : les stats de l'objectif, à
    défaut `relevanceScore`).
- **Compartiments triés par potentiel décroissant** avant l'appariement
  (`Bucket.potential`) : le meilleur score de chaque tranche, rapporté au
  maximum que cette tranche atteint dans n'importe quel compartiment, pris
  sur toutes les tranches. Les paires de compartiments sont ensuite
  visitées par potentiel combiné décroissant (`orderedCompartmentPairs`) :
  les plus prometteuses d'abord, ce qui compte dès que le temps ou le
  plafond de candidats arrête la recherche avant d'avoir tout exploré.
  Au-delà du plafond, en PV effectifs et en Dégâts réels, une grande
  recherche parcourt de la même façon les tranches de note de ces
  compartiments, dont le potentiel est la plus grande clé de note
  ([pipeline.md § Au-delà du plafond, les paires les mieux notées d'abord](pipeline.md#au-delà-du-plafond-les-paires-les-mieux-notées-dabord)).
- **Savoir si l'heuristique a joué** (`SearchResult.sansHeuristique`, lu par
  la profondeur « Exhaustif ») : vrai quand le pré-filtrage a gardé toutes
  les runes sûres de chaque emplacement (`PreparedSearch.preFiltrageComplet`,
  comparé à `filtreSurDuCombo`, la part sûre de `filterSlot`) et qu'aucun
  compartiment des deux moitiés n'atteint `bucketCap` (`retentionPleine`,
  rechercheRunes.ts). Chaque demi-build entre dans toutes les tranches de son
  compartiment et une tranche n'évince qu'une fois pleine : sous le plafond,
  la rétention n'a rien écarté ; l'union des préréglages emboîtés n'ajoute
  rien à un préréglage qui n'a rien écarté. Un compartiment pile au plafond
  compte comme plein, jamais un faux « oui ». L'indicateur se lit sur les
  compartiments de la construction, avant leurs tranches de note : celles
  d'un compartiment plein sont plus petites que lui. Vérifié contre une référence
  exhaustive à rétention étroite (`tests/recherche-sans-heuristique.test.ts`).
  Les runes sûres de chaque emplacement (`PreparedSearch.poolsSurs`) voyagent
  avec l'indicateur (`SearchResult.poolsSurs`), et avec le nombre de
  demi-builds sûrs de chaque compartiment (`SearchResult.demiBuildsSurs`,
  `compterLesDemiBuilds`) : le compte qu'une construction sans limite
  garderait, obtenu sans construire, en combinant les runes de même set et en
  appliquant les coupes de sets de la construction (pièces demandées, crédit
  de joker, broken sets interdits). Il ne dépend pas du pré-filtrage de la
  recherche qui le fait. « Exhaustif » en déduit la taille des compartiments
  de sa seconde étape, quand ses demi-builds utiles
  ([§ Demi-builds utiles](#demi-builds-utiles)) ne tiennent pas en mémoire
  ([feat-profondeur-exhaustive.md § Taille des compartiments](../../../02-app/optimizer/feat-profondeur-exhaustive.md#taille-des-compartiments)).
  À rétention sans limite, aucun préréglage emboîté n'est construit
  (`prepareSearch`). Vérifié contre la construction, compartiment par
  compartiment (`testDemiBuildsSurs`).

### Demi-builds utiles

Un demi-build est **utile** si au moins un demi-build de l'autre moitié le
complète jusqu'à tous les minimums à la fois, avec des sets qui s'accordent.
Les autres n'entrent dans aucune paire que `quickOk` accepte, donc dans aucun
build ni aucun quasi-succès. Les écarter est un élagage SÛR, qui ne dépend ni du
pré-filtrage ni de la rétention. `demiBuildsUtiles`
(`src/lib/demiBuildsUtiles.ts`) les trouve sans construire ni les moitiés ni
les paires. La profondeur « Exhaustif » les garde tous
([feat-profondeur-exhaustive.md](../../../02-app/optimizer/feat-profondeur-exhaustive.md)) ;
Bas à Extrême trient les leurs avant leur rétention
([§ Le tri avant la rétention](#le-tri-avant-la-rétention)).

**Le test.** Par stat contrainte, un demi-build se réduit à l'entier `W` du
noyau d'appariement (`b × % + 100 × fixe` pour PV, ATQ et DEF, la valeur fixe
sinon). Une paire passe un minimum si et seulement si `W_A + W_B ≥ S`, avec le
seuil `S` du noyau (`constantesNoyau`), artéfacts, relique, auras et bonus de
set garantis compris. Hors de ce contrat entier, le tri se refuse (`null`).

**L'enveloppe d'une moitié** retient ce qu'elle peut apporter à plusieurs stats
**à la fois**, là où `maxPct` et `maxFlat` jugent chaque stat à part. Pour
trois minimums, une table dit, à deux d'entre eux au moins atteints, le plus
grand `W` du troisième. Un demi-build à qui l'enveloppe de l'autre moitié ne
peut pas donner ce qui lui manque est inutile. Chaque compartiment a la sienne,
et n'est jugé que sur celles des compartiments dont les sets s'accordent avec
lui (`satisfiesSets`).

**Trois passages** sur les triplets de runes, groupés par set :

1. la plus petite moitié, jugée sur les bornes seules de l'autre ; elle donne
   son enveloppe ;
2. l'autre, jugée sur cette enveloppe ; elle donne la sienne ;
3. la plus petite, de nouveau, jugée sur celle-ci.

Chaque passage coupe aussi une rune, ou deux, que même les meilleures runes des
emplacements restants ne sauvent pas. Les moitiés que les sets condamnent
(`demiBuildMort`, `moitieSansBrokenMorte`) ne sont jamais parcourues, comme à la
construction.

**Une limite de nombre** borne ce qu'il garde en mémoire. Au-delà, il rend
seulement le compte, dont « Exhaustif » a besoin pour choisir ses étapes ; avec
`sansCompter`, il s'arrête dès la limite passée et ne rend pas de compte.

**Il garde, dans le doute.** Les axes des tables ont au plus 160 paliers,
arrondis du côté qui garde ; au-delà de trois minimums, chaque trio se juge à
part ; un maximum ne se juge que stat par stat ; au-delà de 40 000 couples de
compartiments, l'accord des sets ne se juge plus. Un demi-build inutile gardé
ne coûte que du temps : l'appariement et la validation exacte restent seuls
juges.

**Les compartiments** (`moitiesUtiles`, `compartimentsDesCodes`) se construisent
sur cette liste, sans tas ni union : mêmes colonnes, même potentiel et même
ordre qu'une construction sans limite. Leurs bornes ne couvrent plus que les
demi-builds utiles, et l'appariement écarte d'autant plus de paires.

Mesuré sur un export réel (Lushen, Rage, Dégâts réels, toutes les runes, un
cœur) :

| | Sans le tri | Demi-builds utiles |
| --- | --- | --- |
| demi-builds | 18 945 315 | 584 552 |
| paires à parcourir | 2,2 × 10¹¹ | 1,6 × 10⁹ |
| temps du tri | | 0,3 s |

Sur les sept cas de la batterie (`scripts/lib/perfShared.ts`), dont les
minimums sont ceux du build porté : 1 à 119 demi-builds utiles, 0,03 s au plus.
Des minimums 10 % plus bas en laissent jusqu'à 7,4 millions, en 2,7 s.

Vérifié contre toutes les paires jugées une à une, avec les paliers de
production puis avec trois paliers, et contre une recherche sans limite
(`tests/demi-builds-utiles.test.ts`).

### Le tri avant la rétention

La rétention garde les mieux notés de chaque tranche sans savoir s'ils servent.
Mesuré sur un export réel (Lushen, Rage, ATQ 3 400, Taux Crit 100,
Dgts Crit 220), en Moyen : les trois quarts des demi-builds retenus n'entraient
dans aucun build, et occupaient les places d'autres qui en font.
`trierLesPrereglages` (`src/lib/constructionTriee.ts`) trie donc d'abord les
demi-builds utiles de chaque préréglage, sur SES runes, celles de son
pré-filtrage. Leur nombre décide de la suite :

| Demi-builds utiles du préréglage | Ce qu'il garde |
| --- | --- |
| au plus 50 fois ses places (`PLACES_EN_TOUT`) : 150 000 en Bas, 300 000 en Moyen, 562 500 en Haut, 1 125 000 en Extrême | tous |
| au-delà, jusqu'à 3 millions (`UTILES_MAX`) | dans chaque tranche, les `bucketCap` meilleurs des utiles, et tous ceux qui égalent le dernier gardé |
| plus de 3 millions, ou pas la place de trier | sa construction, sans tri |

Le nombre se compte, il ne s'estime pas : aucune règle ne devine si des minimums
sont « bas ». « Interdire les broken sets » divise les places de chaque
compartiment, pas ce total (`placesEnTout`).

- **Rien d'utile n'est perdu.** Tout demi-build utile que la construction
  gardait est gardé. Dans une tranche, écarter les inutiles ne peut que faire
  monter le rang des autres. ⚠️ D'où les égalités : les notes par stat sont
  entières, et un tas seul les départage par l'ordre d'arrivée ; la même
  tranche, sans ses inutiles, en garderait d'autres. Garder tous ceux qui
  égalent le dernier coûte environ 5 % de demi-builds en plus.
- **Ce qui peut changer** : au-delà du plafond de builds, un build moins bien
  classé cède sa place à un meilleur que la recherche ne trouvait pas.
- **Les préréglages emboîtés** se trient de la même façon, à leur requête. Quand
  la recherche garde tous ses utiles, ils n'ont rien à ajouter : leurs runes
  sont les siennes. Sinon, l'union
  ([§ Préréglages emboîtés](#préréglages-emboîtés)) ne reçoit d'eux que les
  compartiments que la recherche a gardés. Ceux qui passent les 3 millions se
  construisent. L'inclusion Bas ⊆ Moyen ⊆ Haut ⊆ Extrême vaut entre demi-builds
  utiles, donc en builds valides.
- **Le tri se fait sur le fil de la recherche**, avant tout Worker : il lit les
  deux moitiés l'une contre l'autre. Il remplace la construction, il ne s'y
  ajoute que s'il renonce
  ([pipeline.md § Construction des moitiés](pipeline.md#construction-des-moitiés)).
- **`sansHeuristique`** se lit comme avant, sur les compartiments rendus : un
  compartiment trié plus grand que `bucketCap` compte comme plein, jamais un
  faux « oui ».
- ⚠️ **La référence ne trie pas** : `searchBuilds`, `searchBuildsSteps` et
  `construireMoitieTypee`, que seuls les tests et les outils appellent, gardent
  la rétention seule. L'écran, le CLI, la batterie et le harnais trient.

Mesuré sur le même export (Dégâts réels, CLI, quatre cœurs), sans puis avec le
tri :

| Recherche | Bas | Moyen | Haut | Extrême |
| --- | --- | --- | --- | --- |
| minimums de la recette, builds | 184 694 → 239 464 | 274 170 → 452 992 | 343 586 → 522 034 | 400 558 → 545 810 |
| durée | 2,1 → 2,1 s | 3,3 → 3,9 s | 4,7 → 4,9 s | 7,1 → 6,0 s |
| minimums plus serrés, builds | 6 737 → 16 283 | 10 995 → 20 474 | 14 076 → 21 989 | 16 751 → 24 323 |
| durée | 1,4 → 0,9 s | 2,4 → 1,0 s | 3,9 → 1,2 s | 6,7 → 1,4 s |

Avec des minimums 3 % plus bas, un million de builds gardés : la dernière note
gardée monte (Extrême, 603,3 → 604,1) pour 0 à 1,5 s de plus sur 5 à 14. À
− 10 % en Extrême, le tri renonce : 0,7 s perdue sur 11. Le meilleur build était
le même avec et sans le tri dans toutes ces recherches.

Les deux constantes viennent de là. À 50 fois les places, l'appariement parcourt
encore moins de paires que la rétention seule ; à 100, davantage, et la recherche
dure plus longtemps. À deux millions d'utiles, trier ne change plus que la fin du
classement : au-delà de trois, il ne rend plus son coût.

Vérifié par `tests/construction-triee.test.ts` : les builds de la référence, plus
d'autres, tous valides ; les trois lignes du tableau, chacune à sa limite ; aucun
demi-build utile perdu, égalités comprises ; le branchement au Worker.

### Préréglages emboîtés

- **Un préréglage contient ce que retient chaque préréglage plus étroit** :
  Bas ⊆ Moyen ⊆ Haut ⊆ Extrême, en demi-builds retenus, donc en builds
  valides sur une recherche que ni le filet de temps ni le plafond de
  candidats n'arrêtent — l'appariement juge chaque paire pour elle-même :
  plus de demi-builds, c'est plus de paires et jamais un build valide de
  moins. Pourquoi :
  [prereglages-emboites.md](../../../04-decisions/adr/prereglages-emboites.md).
- **La rétention d'une moitié est une union** (`construireMoitieTypee`,
  `UnionDesRetentionsTypees`, `src/lib/retentionEmboitee.ts` ; adaptateurs
  objets `construireMoitie` et `UnionDesRetentions` pour les outils) : celle du
  préréglage de la recherche, puis, compartiment par compartiment, les
  demi-builds que retient chaque préréglage plus étroit et qui lui
  manquent. Chaque préréglage plus étroit se construit avec SES paramètres,
  ceux qu'aurait une recherche lancée à ce préréglage (`CranEmboite`,
  `PreparedSearch.cransEmboites`, calculés par `prepareSearch`) : son pool
  (`filterSlot` à son `slotFilterCap`, sur le même pool après principale
  imposée, dominance et faisabilité), son `bucketCapFor`, son crédit de
  joker et les bornes de sets de l'autre moitié tirées de son pool. Aucun
  `bucketCap` n'est agrandi.
- **La profondeur « Exhaustif »** (application de bureau, CLI) n'est pas un
  préréglage du moteur : elle cherche avec toutes les runes et les seuls
  demi-builds utiles, sans rétention ni emboîtement, ou enchaîne deux recherches
  entières, Extrême puis toutes les runes, dans un seul classement.
  Même à compartiments limités, la seconde contient les builds de la première,
  grâce à cet emboîtement : le
  résultat est celui de la seconde seule ([feat-profondeur-exhaustive.md](../../../02-app/optimizer/feat-profondeur-exhaustive.md)).
- **Les préréglages plus étroits** sont ceux de `SLOT_FILTER_PRESETS` dont le
  `slotFilterCap` est strictement inférieur à celui de la recherche : aucun
  pour Bas (ou un `slotFilterCap` omis, 40), Bas pour Moyen, Moyen et Bas
  pour Haut, Haut, Moyen et Bas pour Extrême ; un `slotFilterCap` hors
  préréglage (mesure) emboîte de même ceux qui lui sont inférieurs.
  `SearchParams.bucketCap` (mesure) ne remplace que le `bucketCap` du
  préréglage de la recherche, jamais celui d'un préréglage plus étroit ;
  infini, il supprime les préréglages plus étroits, dont l'union n'ajouterait
  rien.
- **Ce qui reste exact** :
  - le pool d'un préréglage plus étroit est inclus dans celui de la
    recherche, emplacement par emplacement : `filterSlot` garde des préfixes
    d'un même classement plus des tranches par stat indépendantes du
    préréglage ; `prepareSearch` le vérifie rune par rune et lève sinon ;
  - ses élagages de set sont plus stricts (bornes et joker de son pool, plus
    petit) : chacun de ses demi-builds est un triplet que la construction de
    la recherche a énuméré. Son compartiment existe donc (l'union lève
    sinon), les bornes `maxPct`/`maxFlat` le couvrent déjà, et le meilleur
    score de chaque tranche ne change pas : potentiel et ordre des
    compartiments sont inchangés ;
  - dans un compartiment, le tri est celui de `buildBuckets`
    (`ordonnerCombos`), stable, sur les demi-builds de la recherche dans
    leur ordre suivis des ajouts : les premiers gardent leur ordre relatif,
    les ajouts prennent leur place selon `combosOrderMode`, et un
    compartiment sans ajout est rendu tel quel.
- **Un Worker par préréglage à construire** (`construireMoitiesEmboiteesTypees`,
  `src/lib/constructionEmboitee.ts` ; le tri en épargne d'ordinaire tous ou
  presque) : à l'écran, chaque moitié construit
  ses 1 + n préréglages en même temps, chacun dans son Worker, et l'union se
  fait ensuite, dans l'ordre des préréglages ; le résultat est exactement
  celui de `construireMoitieTypee` d'un bloc, qui les construit l'un après
  l'autre dans un seul fil (CLI, tests). Le temps de construction est donc
  celui du préréglage de la recherche, le plus coûteux (un préréglage plus
  étroit coûte bien moins : ses triplets croissent comme le cube de son
  pool), au prix de Workers de plus. L'appariement voit les paires des
  demi-builds ajoutés en plus.
- ⚠️ **Pas d'une seule passe** sur le pool de la recherche qui remplirait
  en même temps la liste de chaque préréglage : elle ne retient pas les mêmes
  demi-builds. L'ordre du pool d'un préréglage plus étroit n'est pas une
  sous-suite de celui du préréglage de la recherche (les runes que gardent
  les tranches par stat de `filterSlot` s'y rangent ailleurs), et les tas de
  la rétention départagent les scores égaux — fréquents, les scores par
  stat sont entiers — par l'ordre d'arrivée : parcouru dans l'ordre du pool
  de Moyen, Bas ne garde pas les mêmes demi-builds que sa propre
  construction (mesuré : quelques centaines sur 100 000 à 140 000 par moitié
  sur deux recherches réelles, `tests/retention-emboitee.test.ts` en garde
  un témoin). L'inclusion Bas ⊆ Moyen ne vaudrait plus.
- **Mémoire** : la construction et l'union gardent les demi-builds en
  colonnes typées, sans objets `HalfCombo` sur le chemin de l'écran.
  L'union n'ajoute que les demi-builds qui manquent, repérés
  par la position de leurs trois runes dans le pool de la recherche ; dans
  un seul fil, elle ne garde d'un préréglage plus étroit que ces ajouts,
  jamais ses compartiments entiers. En parallèle, les compartiments de
  chaque préréglage arrivent entiers, tampons transférés, au Worker de
  recherche avant l'union. Le tri de leurs indices passe par
  `ordonnerCombos`, avec une vue de stats réutilisée, comme le tri objet.
- ⚠️ **Sous troncature, l'inclusion ne vaut plus.** Les ajouts s'intercalent
  dans leurs compartiments : l'ordre de visite change, et une recherche que
  le filet de temps ou `MAX_COLLECTED` arrête ne rend pas forcément les
  builds qu'aurait rendus le préréglage plus étroit, arrêté au même point.
- **Le traceur** (`SearchParams.traceur`) ne suit que la construction du
  préréglage de la recherche ; sa présence finale (`retenue`, `rang`,
  `population`) se relit sur les compartiments de l'union, si bien qu'un
  demi-build évincé de toutes les tranches de la recherche (`tranches`)
  peut y être retenu par un préréglage plus étroit.
- **L'estimation affichée avant de lancer** (`estimateSearchSpace`) ne
  compte que le préréglage de la recherche.

### Faisabilité de set, groupage par compte et jokers

- **Faisabilité de set, précoce** (`stillFeasible`, pendant la construction
  d'une moitié, pas seulement à l'appariement) : pour chaque set demandé, si
  les pièces déjà choisies, plus le meilleur cas du reste de la moitié, plus
  le maximum que l'autre moitié peut apporter (`maxSetsForA`,
  `maxSetsForB`), plus un crédit de joker volontairement généreux
  (`jokerCredit`, 1 dès qu'une Intangible reste dans le pool pré-filtré) ne
  peuvent plus atteindre le compte requis, la branche est coupée avant même
  de choisir le 3ᵉ emplacement.
- Pendant cette construction, trois autres coupes sûres : une branche qui
  porte déjà deux Intangible (jamais appariable) ; pour un set demandé de
  plus de 3 pièces que les deux premiers emplacements n'ont pas entamé, sans
  joker, seules les runes de ce set ou les Intangible sont essayées au
  troisième ; et une moitié sans aucune pièce d'un tel set ni joker propre
  est écartée, l'autre moitié ne pouvant pas fournir toutes ses pièces.
- **Groupage par compte de pièces sûr, jamais approximatif dans le sens
  dangereux** (`satisfiesSets`) : le regroupement ne connaît que des
  comptes agrégés, pas les runes réelles. Il ne voit donc pas qu'un joker
  pourrait, dans la vraie combinaison, être disputé par une rune d'un set
  **hors combo demandé** (un Shield isolé, par exemple) : plus optimiste
  que la réalité, mais seulement dans le sens qui ne casse rien — s'il
  écarte une paire, la vraie combinaison échouerait aussi. Chaque candidat
  qu'il laisse passer est **revérifié sur les runes réelles** (`activeSets`,
  `missingSets`) avant d'être retenu.
- **Au plus 1 rune Intangible par proposition** : le jeu n'autorise à en
  sertir qu'une seule par monstre (voir
  [02-app/compte/feat-calcul-runes.md § 5.2 Bonus de set — **à ne pas oublier**](../../../02-app/compte/feat-calcul-runes.md#52-bonus-de-set--à-ne-pas-oublier)).
  Une paire de compartiments dont les jokers additionnés dépassent 1 est
  écartée **avant** d'ouvrir la boucle des combinaisons
  (`bA.jokers + bB.jokers > 1`) : ce compte, exact, définit le compartiment
  (`bucketKeyOf`), donc jamais un faux rejet. Sans ce garde-fou, une
  combinaison à deux Intangible pourrait être proposée : ses stats seraient
  justes (`activeSets` ne compte qu'un joker), mais elle resterait
  inéquipable en jeu.

### Interdire les broken sets

Réglage avancé « Interdire les broken sets »
([conditions-et-reglages.md § Réglages avancés](../../../02-app/optimizer/ecran/conditions-et-reglages.md#réglages-avancés)) :
chacune des six runes appartient à une activation de set (`activeSets`,
l'Intangible comprise quand elle complète le seul set incomplet). L'écran
(`requirementSansSpeedTune`) et le CLI (`exigenceDeLaRecette`) le posent
dans l'exigence par `avecInterdictionBroken`, seul producteur de
`BuildRequirement.sansBroken`. Quand les sets demandés prennent les six
emplacements (`setsCost` ≥ 6 : 4 + 2, 2 + 2 + 2), `avecInterdictionBroken`
rend l'exigence telle quelle : tout build valide y est déjà sans broken, et
la recherche reste celle d'avant à l'identique (pool, dominance,
compartiments, rétention). La règle est **exacte**, jugée à
l'appariement, jamais un filtre après coup ; quatre étages la portent :

- **Pool** (`sansSetsImpossibles`, appelé par `mainStatFilteredBySlot`, au
  même point amont que le verrou) : réduction sûre. Une rune sans set, ou
  d'un set hors combo qui ne peut pas se compléter (plus de pièces que
  d'emplacements libres, ou présent sur trop peu d'emplacements, Intangible
  comptée), n'entre dans aucun build valide et sort du pool. Un set demandé
  et l'Intangible restent.
- **Dominance** : le pool ne gardant que des sets formables, aucun set
  hors combo n'est interchangeable (`contexteDominance`, la règle de la
  recherche normale). Une rune d'un autre set qui en domine une pourrait ne
  compléter aucun set : la retirer perdrait le seul build valide (cas
  Will/Shield croisés de `tests/rune-optim-sans-broken.test.ts`). Entre
  deux runes du même set, la dominance reste.
- **Compartiments** (`clesDesCompartiments`) : `distinctKeys` compte les
  sets demandés, puis tous les autres sets du pool filtré (`requiredPieces`
  0 pour ceux-ci). Les comptes de deux compartiments décrivent alors tous
  les sets des six runes, et `satisfiesSets` juge la règle exactement
  (`sansPieceBroken`), pour l'appariement, `totalPairCount` et
  `releverLignes` à la fois. Le code de compartiment de la construction en
  colonnes passe d'un tableau dense à une table au-delà de 2 × 4⁷ codes.
- **Construction** (`moitieSansBrokenMorte`, partagé par `buildBuckets` et
  constructionRapide.ts) : un demi-build dont les pièces manquantes ne
  tiennent pas dans l'autre moitié (3 emplacements, plus le joker de
  celle-ci, et pas plus d'un set que l'autre moitié n'en porte, sauf par le
  joker) n'entre dans aucun compartiment : aucune paire ne l'aurait ouvert.

⚠️ **Rétention divisée** : avec des centaines de compartiments au lieu de
quelques-uns, `bucketCap` plein chacun épuisait la mémoire (Extrême sans set
demandé, compte réel de 4 426 runes). Sous ce réglage, `bucketCapFor`
divise le plafond par `BUCKET_CAP_DIVISEUR_SANS_BROKEN` (25), pour chaque
préréglage emboîté comme pour celui de la recherche. Mesuré sur ce compte,
recherches non tronquées (Extrême, VIT ≥ 315) : de 10 à 100, le meilleur
build est le même ; le nombre de builds valides trouvés baisse avec le
diviseur (sans set demandé : 112 046 à 10, 104 757 à 25, 82 250 à 100) et
le pic de mémoire du CLI monte quand il baisse (0,9 Go à 100, 1,6 Go à 25,
2,3 Go à 10). 25 est le choix de l'utilisateur. `estimatePairBound`
(outils de mesure) ne connaît pas le réglage.

### Plafonner l'efficience

Réglage avancé « Plafonner l'efficience »
([conditions-et-reglages.md § Réglages avancés](../../../02-app/optimizer/ecran/conditions-et-reglages.md#réglages-avancés)) :
la mesure d'un build (`BuildCandidate.effTotal`, Efficience ou Score SW)
perd ce que Taux Crit et RES apportent au-delà de 100 % et la Précision
au-delà de 85 %, sur le total de la fiche plus le lead d'« État de mon
monstre », plus, sous `compterAurasResPre`, 10 points par aura
Tolerance ou Accuracy, externe ou propre au build (la règle de
`totalCondition`). `SearchParams.plafondEfficience` n'a qu'un producteur,
`plafondEfficienceDe` (efficiencePlafonnee.ts), appelé par l'écran
(`handleSearch`, lead effectif du membre) et par le CLI
(`recipeToSearchParams`, lead de la recette) ; il fige le lead et les
auras externes en points (`PlafondEfficience.lead`, `.auras`). Les auras
propres sont celles du build ; `supplementDuPlafond` est le seul calcul de ce
qui s'ajoute au total de la fiche, à partir de leur nombre d'activations.

- **Une seule formule** : `mesureDesRunes` (runeBuildOptim.ts) écrit
  `effTotal` dans `pairBuckets` et dans `Collecteur.valider`
  (appariementRapide.ts), et `candidateMetricTotal` la relit pour
  l'affichage et le tri. Le noyau typé (`ValidationTypee.effTotal`) refait
  l'expression de `retenueDePlafond` avec la même `retenueDeLaStat`, sur ses
  totaux et sur des `ratioDeLaRune` précalculés par demi-build, sommés dans
  l'ordre des six runes. Les quatre écrivent la même valeur au bit près
  (`tests/efficience-plafonnee.test.ts`).
- **Des lectures que la paire a déjà faites.** Le noyau typé lit les
  activations des auras propres dans les comptes de sets de la paire
  (`aurasDeLaPaire`), sans relire les six runes, et ne calcule la mesure
  qu'une fois par paire (`mesureDeLaPaire`). `retenueDesLignes`, qui n'a que
  le build, sort d'abord par `peutDepasser` : la retenue est nulle quand ni
  Taux Crit, ni RES, ni PRÉ ne peut dépasser son seuil.
- **Une retenue, jamais une note recalculée** : la mesure plafonnée vaut la
  mesure brute moins une retenue positive. Le potentiel des compartiments et
  la somme brute des runes restent donc des majorants sûrs.
- **La borne perd déjà ce que la paire perd au moins.** Au-delà du plafond de
  résultats, la mesure plafonnée est plus basse, donc le seuil de la
  sélection aussi : comparée à la somme brute, il n'écarterait presque plus
  rien. `ValidationTypee.retenueDesParts` minore la retenue d'une paire en
  parts de demi-build, `Σ max(0, min(eA + eB, rA + rB))` sur les stats
  plafonnées (`e` : l'excès, `r` : ce que les runes donnent à la stat), et
  `survivantsSousRetenue` la retire à chaque survivant de la ligne. L'excès y
  est exact, sauf pour un bonus de set ou une aura propre, comptés seulement
  s'ils viennent des sets demandés ou de trois runes d'une même moitié : la
  retenue ne baisse jamais quand un total monte, moins d'activations la
  minorent. Un bonus de set négatif retire le minorant. Un build validé dont
  la mesure ne dépasse pas le seuil n'est pas collecté non plus
  (`Collecteur.viserObjectif`).
- **Pré-filtrage** : il classe toujours les runes sur leur mesure brute. Il
  est heuristique de toute façon ; sous ce réglage, il peut garder une rune
  dont l'apport au-delà du seuil ne compte plus.
- **Coût au-delà du plafond.** Mesuré sur un compte réel de 4 426 runes
  (Efficience, sans set, plafond d'un million, CLI séquentiel, appariement
  seul), mêmes builds gardés avec et sans ces deux filtres :

  | Préréglage, lead et aura | Réglage éteint | Allumé, borne brute | Allumé |
  | --- | --- | --- | --- |
  | Bas, aucun | 4,1 s | 5,6 s | 4,6 s |
  | Bas, Précision 41 % et une Accuracy | 3,3 s | 9,5 s | 5,6 s |
  | Extrême, aucun | 4,8 à 5,9 s | 8,6 s | 6,4 à 6,8 s |
  | Extrême, Précision 41 % et une Accuracy | 5,4 à 5,8 s | 18,1 s | 7,7 à 8,5 s |

  Ranger le parcours par tranches de mesure plafonnée, comme pour PV
  effectifs, a été essayé et ralentit (8,9 à 9,7 s en Extrême avec lead et
  aura) : la mesure des runes borne déjà la note de près.
- **Artéfacts et relique** : aucune principale Taux Crit, RES ou Précision
  (`ARTIFACT_MAIN`, `RELIC_MAIN`). La résolution de l'équipement ne change
  donc pas la retenue, qui ne lit que les runes, la base, le lead et les
  auras RES/PRÉ.

### Élagage min/max, périmètre figé et exécution en générateur

- **Élagage de faisabilité MIN et MAX, pas d'optimisation vers un seul
  critère** : la recherche collecte un ensemble large mais borné de
  combinaisons valides (au plus `maxCollected`, défaut `MAX_COLLECTED`,
  1 000 000), pour permettre le tri après coup sur n'importe quel critère
  sans recalcul. Le maximum se prête à un élagage plus simple que le
  minimum : compléter les 6 runes ne peut qu'ajouter, donc dès qu'une
  combinaison de la moitié A dépasse seule un maximum (plus le contexte
  fixe), aucune moitié B ne la ramène sous la barre, et `comboAFeasible` la
  coupe sans ouvrir la boucle de B. Avant `activeSets` et `computeStats`, un
  repli exact sur les pourcentages et plats déjà cumulés par moitié écarte
  les paires qui échoueraient à coup sûr (`quickOk`).
- **Trois arrêts seulement** : le temps (`maxMs`, défaut `DEFAULT_MAX_MS` ;
  l'écran passe le sien), le plafond de candidats, l'épuisement de
  l'espace. Ne pas réintroduire de plafond de paires : `totalPairCount`
  compte exactement les paires que l'appariement TRAITE — celles que
  `pairBuckets` juge une à une, celles que le noyau visite ou saute (mêmes
  prédicats, dans un ordre qui diffère sans changer le compte ; égalité
  vérifiée par `tests/rune-optim-differential.test.ts` et
  `tests/appariement-rapide.test.ts`),
  si bien qu'un tel plafond ne protégerait de rien et changerait une future
  divergence de comptage en troncature silencieuse.
- **La recherche de runes optimise uniquement les 6 runes.** Les artéfacts
  y entrent comme **paire représentative**, qui note les candidats
  (`SearchParams.artifacts`), et comme **bornes d'inventaire** pour la
  faisabilité (`artifactBounds`) ; leur choix est un second problème,
  séparé ([elagages.md § Paire d'artéfacts d'un build](elagages.md)). La relique portée
  (`SearchParams.relic`) reste fixe hors mode `recherche`. En mode
  `recherche`, les bornes du contexte relique la remplacent pendant la
  recherche, le candidat est collecté sans relique, et la relique n'est
  choisie qu'à la résolution de l'équipement du build, qui repasse
  minimums et maximums avec elle :
  [pipeline.md § Résolution de l'équipement d'un build](pipeline.md). Dans
  les deux cas, une borne pendant la recherche, une pièce réelle après.
- Toutes les valeurs sont recalculées avec `computeStats`
  (`src/lib/stats.ts`), la même fonction que partout ailleurs dans l'app.
- **Écrit comme un générateur** (`searchBuildsSteps`,
  `src/lib/rechercheRunes.ts` : `prepareSearch`,
  puis `construireMoitieTypee` pour chaque moitié, puis `apparier`), pas une seule
  boucle qui tourne jusqu'au bout : l'appariement rend un point de passage
  toutes les `CHECKPOINT_EVERY` (500) paires traitées, la construction à
  chaque rune du premier emplacement de la moitié. `searchBuilds`, appelé
  par les tests et les scripts, ne fait que le drainer d'un bloc. Le Worker,
  lui, pilote ces étapes pas à pas et poste sa progression par paliers de
  temps :
  [02-app/optimizer/feat-interruption.md § Barre de progression](../../../02-app/optimizer/feat-interruption.md#barre-de-progression).
- **Parallélisme, invisible à l'écran** : les deux moitiés se construisent
  en même temps dans des Web Workers dédiés, un par moitié et par préréglage
  construit (`src/workers/buildHalf.worker.ts`), et l'appariement se répartit sur
  plusieurs Workers dès que l'espace compte au moins
  `PARALLEL_PAIRING_THRESHOLD` paires (`totalPairCount`), en recherche
  quel que soit le filet de temps. Mêmes
  résultats, dans le même ordre : `tests/appariement-parallele.test.ts`
  compare le parallèle au séquentiel, sur des Workers simulés et sur de
  vrais `worker_threads`. Détail :
  [pipeline.md § Appariement parallèle](pipeline.md).
- **Le test rapide sans paire jugée une à une** : en production, la boucle
  des combinaisons B passe par un noyau sur tableaux typés qui saute,
  sans les juger, les paires qui échoueraient sûrement à `quickOk`, et
  rend exactement le résultat de `pairBuckets` :
  [noyau-appariement.md](noyau-appariement.md).

### Variantes écartées ou gardées en réserve

Chaque ligne dit une variante déjà essayée ou raisonnée, et pourquoi elle
n'est pas en production. Les pistes encore ouvertes sont dans
[05-feuille-de-route/pistes-optimizer.md](../../../05-feuille-de-route/pistes-optimizer.md).

- Ne pas ajouter de dominance entre demi-builds (frontière de Pareto par
  compartiment, `skylineKeys`) : mesurée sur des comptes réels, son coût
  croît bien plus vite que linéairement avec le nombre de stats suivies,
  au point de ne pas finir à sept. Le prototype est resté dans le code,
  inutilisé ([05-feuille-de-route/pistes-optimizer.md § Prototypes de `buildBuckets`](../../../05-feuille-de-route/pistes-optimizer.md#prototypes-de-buildbuckets)).
- Ne pas garder TOUS les demi-builds utiles aux profondeurs Bas à Extrême :
  avec des minimums à peine plus bas, leur nombre passe de quelques centaines de
  milliers à plusieurs millions, et l'appariement dure plus longtemps qu'avec la
  rétention, pour les mêmes meilleurs builds. D'où la limite de
  [§ Le tri avant la rétention](#le-tri-avant-la-rétention) ; sans limite, c'est
  « Exhaustif ».
- Ne pas éliminer un set formable par une rune d'un autre set meilleure
  d'au moins le bonus du set (« dominance avec marge ») : le joueur peut
  vouloir le build qui porte ce set, à stats moindres (décision de
  l'utilisateur, 2026-12-15, § Élagages sûrs).
- Ne pas faire dépendre la dominance de l'utilité d'un set pour la
  recherche (conditions, objectif, effet unique de la relique, lignes
  218–221) : c'était la règle jusqu'au 2026-12-15, elle perdait les builds
  à set d'offset qu'un tri après coup ou le joueur pouvaient préférer, et
  la protection de tout set formable ne coûte rien de mesurable.
- Ne pas rendre la dominance directionnelle sur une stat qui n'a qu'un
  maximum (y tenir « moins » pour « mieux ») : un tri après coup par cette
  stat cherche les valeurs proches du plafond, pas les plus basses ; seule
  l'égalité y est sûre (§ Élagages sûrs), et la rétention écarte les
  maximums pour la même raison (`prepareSearch`, `retentionKeys`).
- Ne pas élargir un objectif pour retrouver plus de builds (l'union de
  Dégâts et de Vitesse, par exemple) : il retient plus de runes au
  pré-filtrage, ce qui accroît la concurrence dans les compartiments au
  lieu de la réduire ; à `bucketCap` égal, cette union n'a jamais fait
  mieux que Vitesse seule.
- Ne pas avantager au classement de rétention un demi-build parce que son
  Intangible complète un set de plus de 3 pièces : aucun cas réaliste de
  perte n'est connu. Quand le plafond de candidats arrête la recherche,
  le choix est déjà trop large ; quand c'est le temps, seul un set à très
  peu d'exemplaires est menacé, et son pool, minuscule, s'épuise vite.
- Ne pas remplacer le pré-filtrage par une enveloppe convexe : elle ne vaut
  que pour un critère fixé d'avance, combinaison linéaire de deux stats,
  alors que le tri se choisit après coup, et elle ignore les contraintes de
  set (raisonnement, non mesuré).
- Ne pas passer les stats en `Float32Array` : environ sept chiffres
  significatifs contre des stats au centième de pour cent, pour aucun coût
  de ramasse-miettes identifié (raisonnement, non mesuré).
- Ne pas répartir les places des tranches par stat selon la dispersion de
  chaque stat, mesurée sur le pool filtré avant la boucle (« Prioriser les
  stats les plus difficiles ») : à budget égal, elle trouvait 5 à 11 % de
  builds valides en moins et aucun meilleur build
  ([retention-a-parts-egales.md](../../../04-decisions/adr/retention-a-parts-egales.md)).
- Ne pas reprendre sans la mesurer en builds valides trouvés, à
  pré-filtrage égal, une autre façon de prioriser les stats les plus
  difficiles, qui répartit les places des tranches d'après des
  accumulateurs tenus pendant la construction : elle coûte à la
  construction, son avantage pour trouver n'a été vu que sur un cas, et
  c'est cette mesure qui a écarté la répartition par dispersion.
