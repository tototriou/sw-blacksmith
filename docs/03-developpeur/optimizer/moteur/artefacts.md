# Le choix des artéfacts — un second problème, séparé

Voir aussi : optimiseur-artefacts.md, elagages.md, pipeline.md, reliques.md, ../../../02-app/optimizer/ (ecran/resultats.md), ../invariants/README.md.

Choisir la paire d'un build donné est un problème exact et sans
heuristique : le build de runes est fixe pendant ce choix, et une double
boucle exhaustive sur les deux emplacements le résout, contrainte
d'intangible comprise —
[optimiseur-artefacts.md § Le build est fixe, les artéfacts se posent ensuite](optimiseur-artefacts.md),
[optimiseur-artefacts.md § Éligibilité et contrainte de paire](optimiseur-artefacts.md)
et
[optimiseur-artefacts.md § Pré-filtrage exact — pertinence, obligation, dominance](optimiseur-artefacts.md).
Ce fichier dit comment ce second problème s'articule avec la recherche de
runes : la paire n'est pas figée avant la recherche.

## Pourquoi la paire n'est pas figée avant la recherche

- La principale d'un artéfact est un apport plat de PV, d'ATQ ou de DEF
  (`ARTIFACT_MAIN`, `src/lib/effects.ts`), et c'est tout ce que
  `computeStats` (`src/lib/stats.ts`) lit d'un artéfact : elle entre dans
  les stats que jugent les minimums et les maximums. Figer une paire avant
  la recherche déciderait donc d'avance quels builds sont seulement
  faisables : si la paire figée ne porte pas de DEF, un minimum de DEF doit
  être franchi par les runes seules, alors que l'inventaire contient des
  artéfacts DEF.
- L'erreur frapperait dès le premier étage : la faisabilité écarte des
  runes entières avant toute construction (`eliminateInfeasible`), puis des
  demi-builds, bien avant le classement.
- « Libre » autorise toutes les paires qu'autorise une principale imposée,
  et d'autres. Les bornes d'inventaire de « Libre » contiennent donc
  celles d'une principale imposée : « Libre » ne peut pas rendre moins de
  builds. Avec une paire figée choisie pour son score, il le pourrait.
- La recherche de runes reçoit donc deux entrées distinctes :
  - **la paire représentative** (`SearchParams.artifacts`) note les
    candidats pendant la recherche (`objectiveScore` lit `gear.artifacts`) ;
    elle ne décide pas de leur faisabilité ;
  - **les bornes d'inventaire** (`SearchParams.artifactBounds`) décident de
    la faisabilité.

## Quand ce choix a lieu

1. **Avant la recherche**, l'écran choisit la paire représentative,
   `paireRepresentative(artifactParams)` (`src/lib/artifactOptim.ts`) : la
   meilleure paire pour l'équipement affiché, sous les mêmes principales et
   les mêmes verrous, notée par `evaluateursArtefactsFiche(…).representatif`
   (`src/lib/artifactFiche.ts`). Son régime suit l'**objectif** de la
   recherche, jamais le tri : `Objective` ne vaut jamais PV, ATQ ni DEF,
   donc `degats_reels`, `ehp` ou `aucun`. Il calcule aussi les bornes
   (§ Bornes d'apport pendant la recherche).
2. **Pendant la recherche**, les bornes élaguent et la validation finale
   teste les apports réellement atteignables
   (§ Test conjoint exact à la validation finale). Les stats d'un candidat
   collecté sont calculées avec la paire représentative : elles sont
   provisoires.
3. **Pendant la recherche et après**, la file résout la vraie paire de
   chaque build (`resoudreEquipementDuBuild`, `src/lib/relicQueue.ts`), hors
   du fil de l'écran dans un Worker dédié quand il est disponible : la page
   affichée d'abord, puis l'avance de fond, qui vise `K` combinaisons
   **confirmées** (résolues et conformes) dans l'ordre de base — 300 en mode
   relique `recherche`, 100 sinon (`kDeLaFile`, `src/lib/artifactQueue.ts`),
   l'infini avec « Vérifier toutes les combinaisons trouvées »
   (`cibleDeLaFile`). `K` est fixé par le contexte relique de la recherche
   lancée, jamais par les réglages courants. Trois cents en mode
   `recherche` parce que l'ordre de base y note sans relique : un build
   classé au-delà du centième peut remonter dans la première page une fois
   sa relique résolue. Trois cents réduit ce manque sans l'annuler. Détail
   de la file : [pipeline.md § File de résolution](pipeline.md).

Sans optimisation d'artéfacts, les paramètres de paires restent construits,
avec « Comme équipé » imposé des deux côtés
(`parametresArtefactsFiche`, `src/lib/artifactFiche.ts`) : la seule paire
possible est la portée, et il n'y a pas de file (`resoudreEquipement` est
nul).

Avec des bornes explicites et des apports atteignables, la faisabilité ne
dépend pas de la note de la représentative. Sans bornes (appelant sans
inventaire) ou sans apport atteignable au filtre final, c'est l'apport de la
représentative (`artFlatFige`) qui juge : changer sa note — par exemple en
comptant l'effet unique de la relique de la fiche, en « Dégâts réels » et en
« PV effectifs » — peut changer sa principale, donc l'ensemble des builds
admissibles. Ce repli ne garantit pas l'optimum sur l'inventaire entier.

## Bornes d'apport pendant la recherche

- **`bornesArtefacts(params, statsAvecMinimum, statsAvecMaximum)`**
  (`src/lib/artifactOptim.ts`) rend `BornesArtefacts` : `max`, `min` et
  `possibles` (§ Test conjoint exact à la validation finale).
  - `max[k]` est le meilleur apport atteignable en `k` : borne optimiste,
    pour les branches **minimum** ;
  - `min[k]` est l'apport incompressible, `0` dès que l'emplacement vide
    est candidat : borne pessimiste, pour les branches **maximum**.
  - C'est la dissymétrie que le moteur applique déjà aux sets
    (`guaranteedMin` pour les minimums, `guaranteed` pour les maximums) :
    une borne optimiste ne peut que retenir trop, jamais trop peu. Ne
    jamais employer `max` pour un maximum ni `min` pour un minimum : une
    borne du mauvais côté écarterait des builds valides.
- **Calculées par `chercherPaires`**, avec un `evaluer` qui rend l'apport
  en `k` (son opposé pour `min`) : une recherche exhaustive par stat et par
  sens contraints. Elles héritent ainsi de l'éligibilité,
  d'`artifactPairAllowed` (deux intangibles), du filtre de principale, des
  lignes verrouillées et de l'emplacement vide. `avecCoutDesVerrous` y est
  forcé à faux : il désactiverait l'élagage par obligation. Ne pas calculer
  « le maximum par emplacement, puis la somme » : la forme reste sûre mais
  ignore la contrainte de paire — si les deux maxima sont intangibles, la
  somme n'est atteignable par aucune paire, et chaque point de borne inutile
  coûte de l'élagage.
- **Seulement ce qui est contraint, dans le sens qui l'est** : `max` pour
  les stats qui portent un minimum, `min` pour celles qui portent un
  maximum ; sans maximum posé, aucun balayage pour `min`. Les stats
  qu'aucune principale d'artéfact ne porte (VIT, Taux CRIT, Dgts CRIT, RES,
  PRE) sont ignorées : leur apport est nul des deux côtés. La liste des
  stats portables est déduite d'`ARTIFACT_MAIN`, jamais réécrite. Une stat
  dont aucune paire ne tient les verrous n'a pas d'entrée (lue `?? 0`).
- **Deux producteurs**, à tenir identiques : `searchArtifactBounds`
  (`src/components/outils/OptimizerSection.tsx`) et `resolveArtifactBounds`
  (`scripts/lib/recipeToSearchParams.ts`). Les deux partent des paramètres
  de paires de `parametresArtefactsFiche` et rendent `undefined` sans
  minimum ni maximum posé ; le CLI rend aussi `undefined` sans optimisation
  d'artéfacts, ce qui revient au même (une seule paire possible, la
  portée). Un écart entre eux ferait rejouer au CLI un moteur différent de
  celui de l'écran.
- **Trois consommateurs à l'écran**, avec les mêmes bornes : la recherche
  (`handleSearch`), `diagnoseFeasibility` et `rankBlockingConditions`.
  `diagnoseFeasibility` prouve une impossibilité (« hors de portée ») :
  nourri d'une borne plus étroite que celle qui a élagué, il l'affirmerait
  à tort, alors qu'un autre artéfact l'atteindrait.
- **Dans le moteur**, `deriveMinMaxContext` (`src/lib/runeBuildOptim.ts`)
  range les bornes dans `MinMaxContext` puis `PreparedSearch` :
  `artFlatMax`, `artFlatMin`, `artPossibles` et `artFlatFige` (l'apport de
  la paire représentative). Chaque lecture de `artFlatMax` ou `artFlatMin`
  va par paire avec l'homologue de set — `guaranteedMin` avec `artFlatMax`,
  `guaranteed` avec `artFlatMin` : `eliminateInfeasible`,
  `bucketPairFeasibleMin` (minimums seuls, donc `artFlatMax` seul),
  `comboAFeasible`, `totalPairCount` (mêmes prédicats que l'appariement),
  le repli rapide `quickOk` de `pairBuckets`, `diagnoseFeasibility`,
  `rankBlockingConditions` et `poolMinSlotSafe`. Le détail de chaque
  élagage : [elagages.md § Élagage sûr — faisabilité](elagages.md).
- **Repli** : `artifactBounds` absent, `artFlatMax` et `artFlatMin` valent
  tous deux `artifactFlatBonus(artifacts)`, l'apport de la paire
  représentative, et `artPossibles` est vide ; `eliminateInfeasible` fait
  de même quand son appelant omet `artFlatMin`, qui vaut alors `artFlatMax`. Le
  repli est sûr — il ne retient jamais un build qu'une paire réelle ne
  rendrait pas faisable — mais il fige le choix d'artéfact : un appelant
  qui l'emploie mesure un moteur plus contraint que la production.

## Test conjoint exact à la validation finale

- Les bornes sont calculées **par stat isolée** : avec des minimums sur PV,
  ATQ et DEF à la fois, `max` suppose les trois maxima réunis, alors qu'une
  paire ne porte que deux principales. Un build qui passe les pré-filtres
  n'est donc pas forcément équipable.
- **`possibles`** (`artPossibles` dans le moteur) liste les apports plats
  **réellement atteignables** par une paire, sur toutes les stats
  contraintes, minimum ou maximum. À la validation finale de
  `pairBuckets`, un build n'est retenu que si l'un d'eux lui fait tenir
  **toutes** ses conditions, minimums et maximums avec le même apport.
  Sans `artPossibles` (repli), c'est l'apport de la paire représentative
  (`artFlatFige`) qui est testé.
- **Aucun `computeStats` de plus** : l'apport d'un artéfact est plat, ajouté
  après le calcul des pourcentages, donc la stat d'un candidat avec un
  autre apport vaut `total − artFlatFige[k] + apport[k]`.
- **Placé à la validation finale seulement**, une fois par candidat retenu.
  Les pré-filtres, qui tournent sur des milliards de paires, gardent
  `artFlatMax` et `artFlatMin`, larges donc admissibles, à coût constant.
- **Construction** (`apportsAtteignables`, `src/lib/artifactOptim.ts`) :
  - « meilleur » suit le sens de chaque stat suivie : le plus fort sous
    minimum seul (ou sur une stat non suivie), le plus faible sous maximum
    seul, toutes les valeurs distinctes sous minimum ET maximum (l'ensemble
    admis est un intervalle) ;
  - sans ligne verrouillée, seule la principale compte ; par sorte, on
    garde, pour chaque code de principale, le meilleur artéfact **et** le
    meilleur non Intangible — le meilleur peut être Intangible, et la paire
    de deux Intangibles est interdite — (sous minimum ET maximum, une pièce
    par valeur, non Intangible de préférence), plus l'emplacement vide s'il
    est candidat ;
  - avec des lignes verrouillées, cette réduction est impossible (le
    meilleur d'un code peut violer le verrou) : on parcourt tous les
    candidats de `candidatsParSorte`, filtrés par `paireRespecteLignes` ;
  - les paires permises (`artifactPairAllowed`) sont dédoublonnées sur les
    stats suivies, puis réduites à leur frontière de Pareto, dans le même
    sens (égalité exigée sous minimum ET maximum).
- ⚠️ **Le sens compte** : pour toute vraie paire, `possibles` contient un
  apport au moins aussi bon sur CHAQUE condition, minimum comme maximum ; le
  test qui les juge avec la même paire est donc exact. Une réduction « le
  plus fort domine » partout perdait, sous un maximum de PV, d'ATQ ou de
  DEF, la paire plus faible qui le tient (ancien fonctionnement, remplacé) :
  aux valeurs du jeu (PV +1500 par artéfact), 20 000 PV sans artéfact et
  21 000 ≤ PV ≤ 22 000, seul +3 000 restait (23 000) et le build qu'un
  seul artéfact PV rend conforme (21 500) était écarté.
- Rien ne se perd au pré-filtrage de la file, qui passe par
  `preFiltrerCandidats` : la dominance y garde inconditionnellement les
  trois principales, et rend deux artéfacts incomparables sous un maximum
  actif sur leur principale
  ([optimiseur-artefacts.md § Pré-filtrage exact — pertinence, obligation, dominance](optimiseur-artefacts.md)).
- **En mode relique `recherche`**, les stats du candidat sont sans relique,
  et chaque apport s'essaie avec chaque relique représentative (la relique
  en « OU ») : le test est exact sur la relique comme sur la paire, et
  rejoint le jugement de la résolution —
  [reliques.md § Contexte transporté, bornes relâchées, filtre exact](reliques.md) ;
  pourquoi : [ADR](../../../04-decisions/adr/relique-en-ou-a-la-validation.md).

## Filtre final sur la vraie paire

La résolution d'un build ([pipeline.md § Résolution de l'équipement d'un build](pipeline.md))
repasse les conditions avec la paire qu'elle retient. Ce filtre est
obligatoire : sans lui, un build retenu sur une borne s'afficherait avec une
paire qui viole ses conditions, ce qui est pire qu'un build manquant.

- **Relique fixe** (hors mode `recherche`) : `resoudreReliqueFixe` parcourt
  les paires par score décroissant (`pairesParScore`) et retient la
  première qui tient `respecteConditionsPaireFixe` — les minimums, plus les
  seuls maximums de RES et de PRE ; aucune ne les tient : la meilleure au
  score, avec `conforme: false` ; aucune paire du tout (les verrous n'en
  laissent pas) : pas de paire. Sans minimum ni maximum RES/PRE posé
  (`conditionsPaireFixePosees`), toute paire convient.
- **Mode `recherche`** : chaque couple (paire, relique) est jugé par
  `respecteConditionsAvecRelique`, minimums et maximums avec la relique
  réelle — [reliques.md § Résolution exacte par build, file, classement](reliques.md).
- La première paire conforme dans l'ordre décroissant du score est la paire
  conforme qui maximise la note du régime (§ Régime de la paire).
- ⚠️ **Hors mode `recherche`, un maximum de PV, d'ATQ ou de DEF n'est pas
  revérifié avec la vraie paire.** La validation finale l'a tenu avec un
  apport atteignable, mais la paire retenue est la meilleure conforme aux
  minimums : elle peut porter une autre principale et dépasser le maximum.
  Les maximums des autres stats ne dépendent pas des artéfacts.
- `respecteMinimums` (`src/lib/artifactOptim.ts`) n'est appelé par aucun
  chemin de production ; seuls des tests l'emploient. Le filtre de
  production est celui des deux puces précédentes.
- Le résultat (`ResultatArtefacts`, `src/lib/artifactQueue.ts`) porte la
  paire, ses artéfacts, les stats **recalculées** avec la paire retenue (et
  la relique retenue en mode `recherche`), et `conforme`, champ
  obligatoire. Il entre dans le cache conforme ou non ; `classementResolu`
  écarte les builds non conformes, et `compositionDePage` n'affiche que les
  builds résolus et conformes — un build pas encore résolu occupe une place
  « Vérification… », jamais une carte provisoire
  ([pipeline.md § Résultat affiché](pipeline.md)).
- Les stats d'une carte sont celles de sa vraie paire, pas seulement son
  total : la principale d'un artéfact entre dans les stats du monstre, et un
  tri par ATQ porterait sinon sur une valeur périmée.
- Un build résolu peut passer devant dans le classement. La file lit
  l'ordre de base, que la résolution ne touche pas, et son cache ne fait que
  grandir : la boucle « trier → résoudre → retrier » converge. Sans
  condition qui écarte la représentative et à régime égal, la vraie paire
  note au moins autant qu'elle, puisqu'elle figure parmi les paires
  candidates ; quand la représentative ne tient pas les conditions du build,
  la meilleure conforme peut noter moins.

## Régime de la paire

- **Un artéfact ne fait varier que PV, ATQ et DEF**, d'où les régimes de
  `regimeArtefacts` (`src/lib/artifactEvaluation.ts`) : `aucun`, `hp`,
  `atk`, `def`, `ehp`, `degats_reels`. Ce que chacun maximise, et comment
  il départage les reliques :
  [elagages.md § Paire d'artéfacts d'un build](elagages.md) et
  [reliques.md § Régimes : ce qui note la relique](reliques.md).
- **Une seule définition de la note**, `evaluerPourRegime`, appelée par
  `evaluateursArtefactsFiche` (la représentative, à l'écran et au CLI) et
  par `entreeResolutionDuBuild` (la résolution, à l'écran, au CLI et dans le
  Worker). Ses surcharges exigent le contexte de dégâts en `degats_reels` :
  l'oubli échoue à la compilation. Un régime ajouté à `RegimeArtefacts`
  sans sa branche y échoue aussi (`const _exhaustif: never`) : jamais un
  `else` qui le noterait par la somme des principales. Elle vit hors
  d'`artifactOptim.ts`, qui reste sans logique de dégâts.
- **La représentative et la résolution suivent l'objectif de la
  recherche** : `regimeEquipement = regimeEquipementDe(regimeArtefacts(objective),
  contexte de dégâts disponible)`, photographié au lancement
  (`resolutionDuContexte`). « Dégâts réels » sans sort calculable est rabattu
  sur `aucun`. Le tri affiché ne choisit jamais le régime : il ne résout rien.
- **Régime `aucun`** (Efficience, Vitesse, VIT, Taux CRIT, Dgts CRIT, RES,
  PRE) : aucun artéfact n'entre dans le score, rien n'est à maximiser. La
  note est la somme des principales, pour un ordre qui ne soit pas
  arbitraire ; la résolution y revient à un test de faisabilité — garder ou
  écarter le build.
- Ne pas noter une paire par la somme de ses principales dans les autres
  régimes : elle additionne des PV plats et des DEF plats, sans commune
  mesure, et un tri par ATQ y retiendrait deux PV+1500 plutôt que deux
  ATQ+100.
- **Le régime effectif entre dans la clé du cache** (`signatureArtefacts`),
  pas le critère : deux critères ne la partagent que si la paire optimale
  y est démontrablement la même, ce qui n'est vrai que dans le régime
  `aucun`. Passer d'Efficience à Vitesse ne recalcule donc rien.
- Ne pas faire suivre le tri affiché à la paire (l'ancien interrupteur
  « Adapter les artéfacts et reliques au tri », retiré) : un changement de
  vue deviendrait une nouvelle résolution ; pour un autre critère, on
  relance la recherche avec cet objectif :
  [02-app/optimizer/ecran/resultats.md § Tri des résultats](../../../02-app/optimizer/ecran/resultats.md#tri-des-résultats).

## Recalcul quand la paire peut changer

Les entrées suivantes sont celles du contexte figé au lancement. Éditer les
critères ne modifie ni la file ni le cache du résultat vivant ; le prochain
lancement photographie ces changements. Le régime effectif est celui de
l'objectif lancé : ni le tri ni la page ne le changent.

Le cache de la file (paires et reliques résolues, clé `cleBuild`) ne fait que
grandir sous une même signature, et se vide quand `signatureArtefacts`
(`src/lib/artifactQueue.ts`, via `signatureReglages`) change. Elle couvre
tout ce qui change le score d'une paire, l'inventaire ou les conditions :

- le monstre, le réglage de dégâts **entier** (sérialisé, jamais quelques
  champs choisis : une clé de cache ne signale aucun champ oublié) et le
  compte des auras RES/PRE propres ;
- le régime effectif (§ Régime de la paire) et l'optimisation coupée ou
  non ;
- les principales choisies et les lignes verrouillées (minimum positif
  seulement, triées : taper puis effacer une valeur ne vide rien) ;
- la relique portée, le nombre d'artéfacts et l'empreinte du contexte
  relique de la recherche lancée ;
- les minimums et les maximums ;
- les **artéfacts réservés** par les autres builds validés de la liste
  active, lus comme un ensemble — « Libérer les artéfacts » sur un autre
  monstre de la liste, ou changer de liste active, refait les paires ;
- les **pièces des emplacements figés** sur « Comme équipé »
  (`piecesFigeesDe`, `src/lib/artifactFiche.ts`), seul candidat de leur
  emplacement : valider un build du monstre recherché, « Voir le runage
  réellement porté » ou changer d'exemplaire de la même espèce les
  remplace. La pièce portée d'un emplacement libre, jamais lue, n'y entre
  pas ;
- l'**identité de l'import du compte** (`importDuCompte`,
  `src/hooks/useOptimizerState.ts`) : un compteur à 0 au chargement de
  l'application, avancé par chaque `resetSearch('compte')`, donc par chaque
  import réel, jamais par la relecture du compte conservé. Le cache est
  indexé par les identifiants des runes et ne voit de l'inventaire que le
  nombre d'artéfacts : sans ce compteur, un réimport qui change une pièce à
  identifiants et nombre égaux garderait les paires de l'ancien compte.
  C'est une identité, pas une empreinte du contenu : tout réimport vide le
  cache, même d'un fichier identique.

Les composants facultatifs (réservations, pièces figées, import) sont omis
quand ils sont vides ou nuls, et la signature reste alors celle d'un écran
qui ne les connaîtrait pas. Une recherche relancée aux mêmes réglages garde
ce que la précédente a résolu. Changer de page repriorise la file sans rien
recalculer de ce qui est déjà connu ; changer de tri ne refait les paires
que s'il change le régime effectif.

## Résolution hors du fil de l'écran

Un pool de Workers `resolution.worker.ts` (autant que l'appariement)
exécute `CorpsResolution`, chacun sur un port reçu du Worker de classement. L'entrée reste dérivée par
`entreeResolutionDuBuild`, puis résolue par `resoudreEquipementDuBuild` ;
`entreesSerialisables` ne retire que `evaluer`, et `runesDuBuild` fournit
les runes de chaque demande. La priorité, le cache et les deux demandes au
plus sans réponse par Worker appartiennent au classeur, via
`ResolutionDistante`. Chaque Worker a ses propres caches de résolution, qui
ne changent aucun résultat : un build reçoit le même équipement sur
n'importe lequel.

Une réponse d'un contexte remplacé ou d'une demande annulée libère son crédit
sans écriture. Un nouveau contexte compatible conserve le cache ; un autre
régime effectif ou une autre signature le vide. Si un Worker du pool
échoue, il est journalisé et terminé, ses builds en vol repris par les
autres ; si le dernier échoue, la même résolution reprend dans le classeur,
avec son cache, sans calcul sur le fil de l'écran. Perdre le classeur lui-même
passe par l'erreur de recherche existante et perd ses données.

Protocole, annulation et cadence :
[pipeline.md § Worker de résolution](pipeline.md),
[pipeline.md § File de résolution](pipeline.md) et
[parallelisation.md § Worker de résolution](parallelisation.md).
`tests/resolution-distante.test.ts` contrôle le pilote neutre avec des
entrelacements de demandes ; `tests/classement-distant.test.ts` transfère
les vrais ports et termine réellement le résolveur avant de vérifier le repli.

## Partage entre les builds d'une file

Les builds d'une file essaient en grande partie les mêmes paires. Quatre
mémoires partagent ce qui ne dépend pas du build, sans changer aucun
résultat, et la lecture des notes ne trie rien sur le chemin de l'app
(dernier point) :

- le **profil de dégâts d'une paire** ne lit que ses deux pièces : il se
  calcule une fois par paire (`CacheProfilsParPaire`,
  `src/lib/artifactEvaluation.ts` ; clé = identifiants des pièces dans
  l'ordre reçu, emplacement vide compris ; une pièce d'identifiant ≤ 0 n'est
  pas une pièce et n'y entre jamais). ⚠️ La clé est propre à UN
  inventaire : un identifiant ne désigne la même pièce, donc le même
  profil, que dans l'inventaire où il a été lu — d'où la durée de vie d'une
  file, vidée avec l'inventaire (paragraphe suivant la liste) ;
- les **candidats élagués de chaque sorte** ne se recalculent que si leurs
  entrées changent (`MemoPreFiltre`, `src/lib/artifactOptim.ts`) : la
  pertinence reste sondée contre le vrai calcul à chaque build et à chaque
  relique, et la liste n'est réutilisée que pour la même pertinence, le
  même inventaire et les mêmes réglages de paires ;
- les **stats d'une paire** ne dépendent que des sommes de ses principales :
  `statsParPaire` (`src/lib/stats.ts`) rend le même tableau aux paires de
  mêmes sommes, et l'effet unique de la relique essayée n'est calculé
  qu'une fois par tableau (`evaluerPourRegime`) ;
- les **formes de paire** de la résolution rapide — par sorte, une pièce
  par principale `(code, valeur)` distincte de `candidatsParSorte`, plus
  l'emplacement vide — ne se recalculent que si les entrées de
  `candidatsParSorte` changent (`CachesResolutionRapide`,
  `src/lib/resolutionRapide.ts`, mémoïsé par identité comme
  `MemoPreFiltre`), avec l'indice de chaque forme, par lequel une paire se
  juge : [reliques.md § Résolution rapide — le chemin de l'app](reliques.md#résolution-rapide--le-chemin-de-lapp) ;
- la résolution ne note d'ordinaire que les **paires faisables** et ne lit
  que la meilleure d'entre elles, en un parcours de l'ordre de
  `chercherPaires` — plus grand score, premier dans l'ordre de l'inventaire
  en cas d'égalité, comme le tri stable. Le calcul exhaustif, lui, note
  toutes les paires et les parcourt par `pairesParScore`, qui trouve la
  meilleure en un parcours et ne trie toutes les paires que si l'on lit plus
  loin, ou si un score vaut NaN ; l'ordre rendu est exactement celui de
  `chercherPaires`.

Les trois premières mémoires sont bornées (`BORNE_PROFILS_PAR_PAIRE`,
`BORNE_MEMO_PREFILTRE`, `BORNE_STATS_PAR_APPORT`,
`BORNE_APPORTS_PAR_STATS`) et se vident d'un coup à leur borne ; celle des
formes ne garde qu'un jeu, celui des dernières entrées. Leur durée de vie
est celle d'une file (`nouveauxCachesResolution`) : l'écran les recrée avec
la signature des réglages et les paramètres de paires (donc l'inventaire), le
Worker de résolution à chaque contexte reçu, le CLI une fois par recette —
jamais un état global qu'un nouvel inventaire laisserait périmé. Ce qu'elles
rendent est partagé : à lire, jamais à modifier.

Dans un même build et une même relique, l'évaluateur « Dégâts réels » de
`evaluerPourRegime` note des milliers de paires ; il porte un
`MemoCombat` (`src/lib/damage.ts`) qui calcule une fois ce que
`computeTotalDamage` relit à l'identique d'une paire à l'autre : les stats
au début du combat (par tableau de stats, que `statsParPaire` partage entre
paires de mêmes principales) et les stats de combat (par tableau et par
amplifications de buff de la paire). Ce qui ne dépend que du réglage vit
dans sa **préparation du réglage** (`PreparationReglage`), que la file
partage entre tous ses builds et reliques (`CachesResolution.reglage`,
passée par `entreeResolutionDuBuild` à `evaluerPourRegime`) : elle se
calcule donc une fois par recherche, et non plus une fois par build et par
relique. Le classement en a une aussi : `optionsDuContexte` pose sur les
options de `optionsDeClassement` (champ `reglage`) celle de son contexte de
résultat, une par contexte, que `scorerPour` passe à `objectiveScore` puis à
`computeTotalDamage` sans memo de stats (une note par candidat) ; les notes
de base, du tri et des cartes la partagent. La précondition (entrées
jamais modifiées) tient dans l'écran parce que le contexte y est gelé
(`copierDonnees`) ; dans le Worker de classement, il arrive par
`postMessage`, une copie non gelée que seul le corps du classement tient et
qu'il ne modifie pas. `optionsDeClassement` appelé directement n'en pose aucune,
parce que l'API directe peut modifier sort ou réglage en place. Elle
retient :

- la chronologie des poses entre les coups (le sort et le réglage seuls) ;
- la préparation du sort de `computeTotalDamage` : contexte d'attaque
  conjointe, réglage à critique forcé, état de la cible après le sort, et
  pour chaque passif qui compte son contexte conjoint, son bonus acquis, son
  profil et ses réglages (mode critique, réduction de DEF après le sort, état
  avant chaque coup) ; les facteurs de fin de chaîne lus sur le seul réglage
  (stack saisi, bonus conditionnel, Velaska) ;
- la découpe d'un sort en appels : groupes d'une séquence curée, tronçons de
  coups (poses entre les coups, ignore DEF à partir d'un rang) ;
- les termes du réglage d'un calcul de sort (`TermesDuReglage`) : points de
  Dgts CRIT de l'invocateur, d'Euldong et d'un lead, Taux Crit d'un lead et
  des stats de combat, PV et VIT de la cible, PV propres, alliés et ennemis,
  effets comptés, facteur de réduction de DEF et mitigation sans DEF
  ignorée, réductions, facteurs d'effets, de bouton et de stack, coups
  résolus, préfixes de Rage Charge et de Calculated Sacrifice.

Ce qui lit le build, la paire ou l'état du combat reste calculé à chaque
paire : VIT de combat et critique forcé qui en découle, Taux Crit brut et
Dgts CRIT, conditions de combat, DEF ignorée selon la VIT ou les PV perdus
(la mitigation préparée ne sert que si aucune fraction n'est ignorée), DMG%
et bombe (profil de la paire), stats de combat et `valeurs` de la formule.

Reconnues à leur identité, ces entrées rendent la valeur de l'expression
elle-même, au bit près : aucune somme ni aucun produit n'est réassocié, un
terme préparé prend sa place dans l'expression, un préfixe seulement quand
elle se lit de gauche à droite (`tests/memo-combat.test.ts`, sur le corpus
avec une préparation partagée par tous ses contextes ; et, parce que le
calcul sans memo passe par le même code des termes, contre une empreinte
figée des notes de l'ancien calcul, d'avant la préparation). Ce qui ne peut pas
être relu ne se retient pas : une chronologie seulement pour un réglage
connu et le sort de `computeTotalDamage` ; une découpe ou des termes
seulement pour un profil et un réglage connus — le réglage et le sort de
`computeTotalDamage`, les réglages rendus par une chronologie retenue, les
profils et réglages que la préparation construit elle-même (critique forcé,
passifs, tronçons) ; un objet recopié par un appel (coups déduits du build)
se calcule sans mémoire. Un élément `undefined` vaut `null`, comme dans
`computeTotalDamage`. Bornes `BORNE_CHRONOLOGIES` (16),
`BORNE_SORTS_PREPARES` (16), `BORNE_DECOUPES` (64), `BORNE_TERMES` (256),
`BORNE_CONNUS` (64) pour la préparation ; `BORNE_STATS_PAR_REGLAGE` (64),
`BORNE_COMBATS_PAR_STATS` (16) et `BORNE_CONNUS` réglages pour le memo.
Au vidage des chronologies, tous les réglages, sorts et profils connus sont
oubliés, ceux de l'appel courant compris ; la chronologie courante est
ensuite retenue et ses réglages dérivés réinscrits. Durées de vie : le memo,
celle de l'évaluateur ; la préparation, celle de la file ou du contexte de
résultat — sans elle (API directe, fiche de l'écran), l'évaluateur crée la
sienne. Sans aucune préparation (`computeTotalDamage` sans memo), le sort
préparé et les termes s'écrivent dans deux brouillons du module
(`SORT_SANS_MEMOIRE`, `TERMES_SANS_MEMOIRE`), réécrits en entier à chaque
appel et lus par lui seul : aucun objet de plus par note qu'avant la
préparation, hors la découpe d'un sort en tronçons ou en groupes.

## Mesurer un changement des bornes

- **Le régime « avant » est un paramètre, pas une version du code** : sans
  `artifactBounds`, le moteur retombe sur la paire figée, bornes et test
  final compris (§ Bornes d'apport pendant la recherche). Un différentiel
  avant/après se fait en omettant ce champ, sans second arbre de travail.
- Une comparaison de candidats qui atteint `MAX_COLLECTED` des deux côtés
  compare deux troncatures et ne mesure rien : vérifier la saturation avant
  de lire l'écart, et comparer alors la qualité — `effTotal` du meilleur, la
  meilleure valeur équipable —, jamais les comptes.
- Avant une mesure longue, geler une copie de la recette : ne jamais relire
  le fichier de l'écran entre deux passages. Ne relâcher qu'une condition à
  la fois : plusieurs relâchées ensemble donnent un cas dont on ne sait plus
  quelle stat agit.
- Les cas de `scripts/perf-battery.ts` (`scripts/lib/perfShared.ts`) se
  cherchent en `efficience` avec `objectiveStats`, un seul en `ehp` : leurs
  temps, que la batterie suit contre une référence, ne reflètent pas une
  recherche en « Dégâts réels ». Elle dit aussi si le build cible est
  trouvé ; son mode `--monotonicity` ne compare que la justesse.
- `scripts/monster-search-rank-diag.ts` construit encore son apport
  d'artéfact à la main, depuis la paire portée : il mesure le repli, un
  moteur plus contraint que la production. `scripts/diagnostic-harness-parite.ts`
  reproduit volontairement l'ancien appel d'`eliminateInfeasible`, comme
  référence historique : ne pas le « corriger ».
