# Harnais de diagnostic — extensions

Voir aussi : mode-d-emploi.md, scripts.md, ../invariants/README.md, ../verification/README.md.

Ce fichier prolonge [mode-d-emploi.md](mode-d-emploi.md), le mode d'emploi (sources,
phases, palier 1, suivi d'une rune, complétude, temps, régime) : ce que le
harnais fait en plus, et où le code le porte (`fichier:lignes`). Les sorties
décrites impriment elles-mêmes leurs avertissements ; la spec dit pourquoi.
Le lot sur les cas connus et les scripts de diagnostic voisins sont dans
[scripts.md](scripts.md).

## Étendre le harnais : quatre niveaux de coût

Le principe — orchestrer et observer la production, ne réimplémenter aucune
étape — a des degrés. Une extension se classe avant d'être écrite :

| Niveau | Ce qu'il touche | Rapport au principe |
|---|---|---|
| **A-passif** | lit ou combine des valeurs déjà rendues ; aucune mesure ajoutée, rien de `src/` touché | le respecte |
| **A-instrumenté** | associe une information externe (horodatage, compteur) à des événements que la production émet déjà, depuis la coquille de diagnostic | le respecte, mais coûte : le périmètre de la mesure s'écrit avec elle, son coût se mesure |
| **B** | un observateur optionnel de plus dans `src/`, sans effet s'il est omis (le précédent : `onStage`) | le tend ; même validation qu'`onStage` |
| **C** | recalcule ce que la production calcule, ou instrumente une boucle assez chaude pour changer le temps mesuré | le rompt ; en dernier recours |

Le test du niveau C : *ce calcul duplique-t-il une DÉCISION de la
production, donc peut-il en diverger ?* Multiplier des longueurs de tableaux
rendus n'en duplique aucune ; au critère inverse (« toute arithmétique que la
production ne fait pas »), la somme `combosA` serait déjà du niveau C
(`scripts/lib/diagnosticHarness.ts:333-334`). Un niveau C se justifie par une
question falsifiable — deux hypothèses incompatibles produisent les mêmes
observations A, seule une mesure interne les départage —, jamais par « plus
de détail » ; c'est à ce titre que `scripts/monster-search-rank-diag.ts`
reste à part (mode-d-emploi.md § Limite : la rétention interne de buildBuckets).
Le code étiquette ses instruments par niveau
(`scripts/lib/diagnosticHarness.ts:469-485`, `scripts/lib/diagnosticHarness.ts:500-525`).
Ne pas reprendre une recherche depuis un état intermédiaire réinjecté tant
qu'aucune équivalence avec une exécution normale n'est définie : ce serait
une seconde sémantique du moteur, aux écarts difficiles à voir.

## Configuration : une résolution, des arguments refusés, une fidélité bornée

**Une résolution par run.** `executerHarnaisResolu(resolue, options)` est la
fonction de travail ; `executerHarnais(config)` résout puis délègue
(`scripts/lib/diagnosticHarness.ts:193-224`, `scripts/lib/diagnosticHarness.ts:455-467`).
Le CLI lui passe la `ConfigResolue` qu'il vient d'imprimer au palier 1
(`scripts/diagnostic-harness.ts:1041-1065`) : une seconde résolution
relirait recette et export, et le palier 1 pourrait décrire une autre
configuration que celle qui s'exécute. `OptionsHarnais` (`arretApres`,
`suivre`, `blocages`, `horodaterProgression`, `repetitions`) porte
l'orchestration, `ConfigResolue` la configuration du moteur
(`scripts/lib/diagnosticHarness.ts:177-191`) ; `ConfigHarnais` satisfait
`OptionsHarnais` par construction, et la façade la relaie telle quelle, sans
recopie champ à champ où un champ ajouté s'oublierait sans que `tsc` le voie.
Un régime forcé se lit sur `resolue.regimeForce`, jamais re-dérivé des
overrides (`scripts/lib/diagnosticHarness.ts:373-375`).

**Aucun repli silencieux dans les arguments.** Les lecteurs typés du CLI
(`lireEnum`, `lireEntier` borné, `lireReelPositif`, `lireListeEntiers`, et
`refuser`, qui nomme l'attendu : `scripts/diagnostic-harness.ts:129-204`)
refusent aussi ce qui passait pour une autre valeur : une statistique
inconnue dans `--min`/`--max`, dont le « 0 build » se lirait comme un verdict
du moteur (`scripts/diagnostic-harness.ts:212-227`) ; un verrou hors des
emplacements 1-6 (`scripts/diagnostic-harness.ts:376-385`) ; un
`--assortiment` inconnu, qui mesurerait un autre pool
(`scripts/diagnostic-harness.ts:392-396`) ; une graine non entière, qui ne
rejouerait pas le même pool (`scripts/diagnostic-harness.ts:403-406`) ; un
`--siege` au `deckId` non entier ou à la variante autre que `defense`
(`scripts/diagnostic-harness.ts:425-443`). `--cap` reste sans défaut au CLI :
`resoudreConfig` refuse le run sans lui
(mode-d-emploi.md § Les overrides et leurs deux pièges).

**Ce que la fidélité ne prouve pas.** La liste imprimée sous son verdict
(`horsPerimetre` : composition du pool, paramètre absent de la table,
coquille d'exécution) est STRUCTURELLE : élargir la table des paramètres n'en
retire aucune ligne, aucune de ces choses n'étant un paramètre
(`scripts/lib/diagnosticConfig.ts:336-347`).

**Les paramètres effectifs non surchargeables** de la table
(mode-d-emploi.md § Le palier 1 : configuration effective et fidélité) ont leur
`valeurProd` égale à leur `valeur` : ils comblent un angle mort de l'aperçu
sans faire basculer aucun verdict de fidélité (`parametresNonSurchargeables`,
`scripts/lib/diagnosticConfig.ts:276-334`, `tests/diagnostic-harness.test.ts:108-126`).
Les stats d'objectif viennent d'`objectiveKeysOf`, la fonction qui décide en
production lesquelles `filterSlot` garde au budget `PER_STAT_KEEP_OBJECTIVE`.
La recherche exhaustive, qui ne se manifeste ailleurs que par un `maxMs`
infini, a sa ligne : un `--maxMs` posé sur une recette exhaustive fait
diverger `maxMs`, et cette ligne dit ce qui a été contredit.
`combosOrderMode` est listé même sans override, toujours effectif
(`scripts/lib/diagnosticConfig.ts:213-222`).

## La construction observée

Trois instruments rendent, sous `demiBuilds`, ce que `buildBuckets` a fait
dans chaque moitié (`scripts/lib/diagnosticHarness.ts:333-353`) ; le CLI
imprime chacun avec son avertissement (`scripts/diagnostic-harness.ts:701-782`).

**Taux de rétention de la construction** (`demiBuilds.retention`,
`retentionConstruction`, `scripts/lib/diagnosticHarness.ts:486-498`) : par
moitié, `parEmplacement`, `produitBrut` |f₀|×|f₁|×|f₂|, `retenus`
(demi-builds des compartiments) et `taux` ; le CLI y ajoute le rapport A/B.
A-passif :
les longueurs sont celles de l'étage `filterslot` lu par `onStage`, le
tableau même qui devient `prepared.filtered` et que reçoivent les fils du
préréglage de la recherche, emplacements 1-3 pour A et 4-6 pour B
(`src/lib/constructionEmboitee.ts:65`) ;
le produit est le majorant exact des triplets énumérables de la moitié qui a
tourné (`tests/diagnostic-harness.test.ts:209-240`). Le nom est imposé :
rétention **de la construction** (`buildBuckets` sous `bucketCap`), pas « du
pré-filtrage », qui serait `filterSlot` ; jamais « rendement » ni
« efficacité », que le test interdit : le ratio ne dit rien de la qualité des
retenus ni de la survie de l'optimum. Il peut étayer un plafonnement par
`bucketCap` quand A a plusieurs fois le produit brut de B et retient autant
(`scripts/lib/diagnosticHarness.ts:479-483`).

**Mémoire de fin de construction** (`demiBuilds.memoire`) : `heapUsed`,
`heapTotal`, `arrayBuffers`, `rss` par moitié ; le CLI y ajoute le rapport `heapUsed` A/B. Chaque moitié a
son `worker_threads`, donc son tas (`scripts/lib/build-half-worker.ts:45-64`) ;
`process.memoryUsage()` est lu en fin de fil, après le chronomètre et avant
le transfert des colonnes, hors de tout temps (`scripts/lib/build-half-worker.ts`).
`arrayBuffers` couvre leur stockage hors tas, que `heapUsed` ne compte pas,
ainsi que les autres tampons encore alloués dans le fil ; ce n'est pas une
taille attribuée aux seuls demi-builds. `rss` porte sur le processus entier,
pas sur le seul fil : ne pas y ajouter `arrayBuffers`.
C'est ce que la moitié laisse derrière elle, pas son pic, sans les pauses de
ramassage. Le caveat imprimé (`CAVEAT_MEMOIRE`,
`scripts/lib/diagnosticHarness.ts:692-697`, `tests/diagnostic-harness.test.ts:242-264`)
le dit, et que le ramasse-miettes de Node n'est pas celui du navigateur : le
chiffre compare A à B dans un même processus, il ne prédit pas ce que vit
l'utilisateur. Ne pas brancher un `PerformanceObserver` sur `gc` tant que ce
relevé ne montre pas d'écart : son coût s'insérerait dans la phase mesurée.
`scripts/lib/build-half-worker.ts` exécute du code au chargement : ses types
s'importent par `import type`, jamais par un import de valeur qui le ferait
tourner dans le fil principal (`scripts/lib/buildHalvesNode.ts:49-53`,
`scripts/lib/diagnosticHarness.ts:77-80`, `scripts/perf-battery.ts:114-118`) ;
`scripts/perf-battery.ts`, qui le partage, n'en lit que `buckets` et `ms`
(`scripts/perf-battery.ts:353-366`), puis convertit explicitement les colonnes
pour son union et ses diagnostics objets. Le harnais, lui, garde les colonnes
jusqu'à l'appariement ; seuls le suivi et le traceur demandent des objets.

**Cartographie de l'élagage** (`--progression`, `horodaterProgression`,
`scripts/diagnostic-harness.ts:81-84`, `scripts/diagnostic-harness.ts:332-332`) :
horodate les `BuildingProgress` que `buildBuckets` émet déjà, un par rune de
l'emplacement extérieur, et rend `demiBuilds.progression`, titré A₂ dans la
sortie. A-instrumenté, et OPT-IN parce que `scripts/perf-battery.ts` partage
le worker : sans le drapeau, le générateur est drainé par `drain()`, sans
horloge ni champ de plus (`scripts/lib/build-half-worker.ts:122-142`,
`tests/diagnostic-harness.test.ts:266-276`) ; avec, le worker l'itère à la
main, sans `yield` ajouté au moteur ni `drain.ts` touché, et le relevé part
une seule fois avec le résultat, jamais un message par `yield`. ⚠️ A₂ observe
la construction : le run se construit alors sans le tri des demi-builds utiles,
et un avertissement le dit, puisque ses demi-builds ne sont plus exactement ceux
de la production
(`scripts/lib/build-half-worker.ts:27-44`, `scripts/lib/build-half-worker.ts:143-173`).
Trois périmètres d'horloge, jamais mélangés (`ProgressionMoitie`,
`scripts/lib/build-half-worker.ts:66-110`) :

| `next()` | Ce qu'il exécute | Champ |
|---|---|---|
| le premier | le prologue, aucune rune | `prologueMs` |
| les suivants | le corps d'une rune extérieure | `intervallesMs`, seule série homogène |
| le dernier | la dernière rune **et** l'épilogue (tri des combos de chaque compartiment, puis des compartiments) | `derniereEtEpilogueMs`, qui majore l'épilogue sans l'isoler |

Un intervalle, pris entre deux `next()` du consommateur, couvre aussi la
suspension et la reprise du générateur : ce n'est pas « le temps passé dans
`buildBuckets` ». La restitution (`scripts/lib/diagnosticHarness.ts:526-609`)
est une distribution, jamais un scalaire : `n`, min, médiane vraie (moyenne
des deux valeurs centrales sur un effectif pair), p90, max, total et un
histogramme en 12 classes, parce qu'une série bimodale ne se voit dans aucun
jeu de quantiles et qu'une moyenne l'écraserait. `runesExterieures` est le
`total` annoncé par le moteur. Le relevé ne porte que sur le fil du
préréglage de la recherche : les préréglages plus étroits (préréglages
emboîtés) se construisent dans leurs propres fils, jamais horodatés
([moteur/pipeline.md § Construction des moitiés](../moteur/pipeline.md#construction-des-moitiés)) ;
`msA`/`msB` et le relevé mémoire sont aussi ceux de ce fil. La médiane divisée par |f₁|×|f₂| (|f₄|×|f₅|
pour la moitié B) est une
DIVISION ARITHMÉTIQUE par le majorant des paires intérieures, jamais un
« temps par triplet énumérable » (`scripts/lib/diagnosticHarness.ts:670-674`).
Partent avec la mesure, chacun verrouillé par un test
(`scripts/lib/diagnosticHarness.ts:618-663`, `tests/diagnostic-harness.test.ts:266-363`) :
ce que l'instrument n'est pas (`avertissementPortee`), le périmètre de
l'horloge (`perimetreHorloge`), son coût mesuré (`coutInstrumentation`). La
distribution dit OÙ `buildBuckets` coupe, une propriété de la topologie du
pool ; elle ne dit pas quelle moitié est plus lente, le temps par rune
extérieure mélangeant vitesse d'exécution et taux d'élagage.

**La règle d'interprétation** (`regleInterpretation`,
`scripts/lib/diagnosticHarness.ts:676-684`) part avec le résultat, comme
l'avertissement de comparaison des temps : « A retient moins · A est plus
lent · donc A est lent parce qu'il travaille plus » est permis par la
corrélation, jamais démontré par elle. Le produit brut est le majorant de
l'énumération, pas l'énumération — les `continue` de faisabilité et de jokers
coupent des sous-arbres sans trace —, et d'autres explications restent
ouvertes : distribution des pools, coût des prédicats de faisabilité,
profondeur des branches coupées, composition en sets. Aucun instrument ne
compte les triplets réellement énumérés : ce compteur, dans la boucle interne
de `buildBuckets`, serait du niveau C
(mode-d-emploi.md § Limite : la rétention interne de buildBuckets).

## Le suivi d'un build cible

`--suivre` avec les six identifiants d'un build — la même option, pas une de
plus (`scripts/diagnostic-harness.ts:69-77`) — répond à « ce build est-il
dans le résultat, et sinon, quel étage l'a perdu ? » : prouver d'abord
qu'une information a été perdue, chercher ensuite pourquoi.

| Étage | Champ du résultat | Code |
|---|---|---|
| 0 — admissibilité à l'entrée | `admissibiliteBuildCible` | `admissibiliteBuild`, `scripts/lib/diagnosticHarness.ts:1487-1577` |
| 1 à 3 — survie des runes, des deux demi-builds | `suivi`, `detailDemiBuilds` | le suivi d'une rune de mode-d-emploi.md |
| 4 et 5 — paire de compartiments, rang | `appariementBuildCible` | `scripts/lib/diagnosticHarness.ts:1369-1460` |
| verdict | `verdictBuildCible` | `scripts/lib/diagnosticHarness.ts:1641-1785` |

**Étage 0**, avant toute accusation d'élagage, sans quoi une absence causée
par l'entrée serait imputée au moteur : structure (six identifiants
distincts, six emplacements), présence dans le pool, admissibilité par
emplacement lue sur `mainStatFilteredBySlot` (verrou et principale imposée),
combo de sets lu par `activeSets` + `missingSets`, le test par lequel
`pairBuckets` accepte un build, jamais le pré-filtre optimiste
`satisfiesSets`. Chaque refus nomme sa cause (rune absente du pool, verrou
qui impose une autre rune, principale non portée, set manquant) ; l'étage est
calculé avant tout retour anticipé, donc rendu même sur une configuration
invalide (`scripts/lib/diagnosticHarness.ts:285-294`,
`tests/diagnostic-harness.test.ts:566-684`).

**Étages 4 et 5.** La paire de compartiments s'arrête à `sets-compartiment`,
`joker`, `borne-compartiment`, `borne-comboA` ou `explorée`, dans l'ordre de
`pairBuckets` (`src/lib/runeBuildOptim.ts:4159-4187`), pas dans celui de
`totalPairCount`, qui teste le joker avant les sets
(`src/lib/runeBuildOptim.ts:3028-3032`) : c'est la boucle d'appariement qui
décide. Les prédicats du moteur sont exportés et appelés, jamais retapés
(`src/lib/runeBuildOptim.ts:2894-2894`, `src/lib/runeBuildOptim.ts:2936-2936`,
`src/lib/runeBuildOptim.ts:2965-2965`). `explorée` dit qu'aucun élagage
n'écarte la paire — la boucle l'aurait visitée, pas qu'elle l'a visitée.
Suit le RANG de la cible dans le classement ENTIER par `sortCandidates`, jamais
dans le top rendu, avec sa population et la taille du top
(`scripts/lib/diagnosticHarness.ts:406-408`, `tests/diagnostic-harness.test.ts:686-785`).

**Le verdict** prend huit valeurs (`scripts/lib/diagnosticTypes.ts:947-955`) :
`ENTRÉE_INADMISSIBLE`, `MOITIÉ_A_ÉCARTÉE`, `MOITIÉ_B_ÉCARTÉE`,
`ABSENT_DES_COMPARTIMENTS`, `PERDUE_À_L_APPARIEMENT`, `PRÉSENT_DANS_LE_TOP_N`,
`PRÉSENT_HORS_TOP_N`, `NON_OBSERVABLE`. Il ne calcule rien : il ordonne les
étages observés, l'étage 0 d'abord, nomme le PREMIER point de divergence et
rend `NON_OBSERVABLE` là où l'observation s'est arrêtée avant la réponse, ce
qui l'empêche de fabriquer une cause ; il est assemblé à un seul endroit,
après tous les points d'arrêt (`scripts/lib/diagnosticHarness.ts:211-221`).
Trois garde-fous :

1. la complétude est COPIÉE dans le verdict et ses chiffres `explored /
   totalPairs` sont dans `avertissementTroncature` : extraire le seul verdict
   d'un `--json` emporte la troncature (`scripts/lib/diagnosticHarness.ts:1583-1608`) ;
2. « paire explorée, cible absente » ne rend `PERDUE_À_L_APPARIEMENT` que sur
   un run complet, sinon `NON_OBSERVABLE` ;
3. chaque branche écrit sa conséquence — un élagage sûr ne craint pas la
   troncature, une cible trouvée garde un rang relatif aux seuls candidats
   collectés —, jamais un avertissement unique sous tous les verdicts
   (`scripts/lib/diagnosticHarness.ts:1610-1626`).

`PERDUE_À_L_APPARIEMENT` nomme l'ÉTAGE, pas une perte : paire écartée par un
élagage sûr ou build visité qui échoue le test conjoint, aucun des deux un
défaut du moteur. `ABSENT_DES_COMPARTIMENTS` se lit avec le tri
(`demiBuilds.tri`), et l'explication le dit : quand il a gardé `tous` les
demi-builds utiles, l'absence est un élagage sûr ; sinon c'est, ou ce peut être,
la rétention heuristique (`bucketCap`), pas un élagage prouvé. Un test garde un run complet où la
cible, trouvée, sort hors du top rendu : lire `candidates[0]` ou les vingt
premiers conclurait à tort au build manqué (`tests/diagnostic-harness.test.ts:787-867`).

## Instant de découverte d'un build cible

Rendu après l'appariement, lu sur la production, jamais recalculé
(`scripts/lib/diagnosticHarness.ts:409-419`).

**L'instant de découverte** (`decouverteBuildCible`) existe dès que
`--suivre` porte six identifiants (`scripts/lib/diagnosticHarness.ts:249-252`) :
`exploredALaDecouverte`, les paires explorées au premier point de passage où
la cible figure parmi les candidats, sa fraction de `totalPairs`, et la
courbe de rendement, candidats cumulés aux jalons `JALONS_RENDEMENT` (1, 5,
10, 25, 50, 75 et 100 % de l'espace, `scripts/lib/diagnosticHarness.ts:845-845`).
Il dit QUAND la cible est apparue, en paires et non en temps, donc à l'abri
de la dérive machine ; jamais son rang, état final de `sortCandidates` : les
deux sont indépendants (`DecouverteBuildCible`, `scripts/lib/diagnosticTypes.ts:849-897`,
`tests/diagnostic-decouverte.test.ts:46-60`). Trois marques partent avec la
valeur (`rendreDecouverte`, `scripts/lib/diagnosticHarness.ts:778-818`) :
c'est un MAJORANT, à `CHECKPOINT_EVERY` paires près en séquentiel
(`granularitePaires`) ; en parallèle, relevé à chaque publication sur les
paires des blocs fusionnés dans l'ordre des morceaux (un préfixe du plan,
qui avance par bonds selon leur arrivée), deux runs identiques peuvent rendre deux instants
(`reproductible: false`, `tests/diagnostic-decouverte.test.ts:79-100`), d'où
une comparaison de configurations en séquentiel ou après mesure de la
dispersion ; une absence (`absente`) ne conclut rien sur un run tronqué, et
n'est un résultat que sur un run complet. Un jalon jamais atteint porte
`atteint: false` et s'imprime « — », jamais la dernière valeur connue, qui
dessinerait une collecte saturée ; le jalon 100 % et une cible apparue entre
deux points de passage se rattrapent sur le résultat final, dont l'`explored`
fait foi (`scripts/lib/diagnosticHarness.ts:909-935`). A-passif : sans
`yield` ajouté, l'observateur lit les colonnes d'identifiants des points de
passage séquentiels ou des publications parallèles du lanceur commun.
Sans cible, aucun observateur n'est installé ; le lanceur et ses crédits
restent identiques.
Un seul prédicat reconnaît la cible, partagé avec le rang (`estLeBuildCible`,
`scripts/lib/diagnosticHarness.ts:820-835`).

## Le différentiel : l'oracle

`--differentiel` compare deux CONFIGURATIONS du même code
(`scripts/lib/diagnosticDifferentiel.ts`) ; deux versions du code, c'est
`scripts/perf-battery-compare.ts`. Un seul élément de l'oracle est bruité,
l'INSTANT DE TRONCATURE, et seulement sous `maxMs` ; le reste est une fonction
déterministe du préfixe exploré (`scripts/lib/diagnosticDifferentiel.ts:10-28`).
L'alternance ne sert donc qu'aux temps et à `explored` sous `maxMs` ; le
reste tient en deux runs et un refus de comparer des préfixes différents.

### Sept éléments, dans l'ordre du pipeline

`ORDRE_LECTURE` (`scripts/lib/diagnosticDifferentiel.ts:137-152`,
`tests/diagnostic-differentiel.test.ts:31-37`) cherche le premier point de
divergence : une divergence de classement rapportée sans dire que les
populations diffèrent déjà accuse le mauvais étage. Lecteurs :
`scripts/lib/diagnosticDifferentiel.ts:728-1163`.

| Élément | Champ lu | Statut | Piège |
|---|---|---|---|
| troncature | `completude.complet`, `motif`, `incoherence`, `configurationInvalide` | déterministe, sauf un bras qui frôle son quota (`maxMs` ↔ `maxCollected`) : les répétitions l'attrapent | un motif qui diffère est un ARRÊT, pas une ligne parmi d'autres |
| étage de perte | `appariementBuildCible.arreteA`, `compartimentA`, `compartimentB` | déterministe sans condition, en amont de toute troncature | `explorée` n'est pas un élagage de plus |
| verdict | `verdictBuildCible.verdict` | déterministe à préfixe égal | `NON_OBSERVABLE` est une absence d'observation ; `PRÉSENT_DANS_LE_TOP_N` contre `PRÉSENT_HORS_TOP_N` tient à l'instant où la collecte s'arrête, pas au build |
| population | `appariementBuildCible.rang.population`, `meilleurs` | déterministe à préfixe égal | seuls le top-N et le cardinal se comparent, et le cardinal exige un build cible |
| classement | ordre de `meilleurs`, `appariementBuildCible.rang.rang` | déterministe à préfixe égal | rang ET population, jamais le rang seul |
| near-miss | `quasiSucces.global`, `quasiSucces.parCondition` | déterministe à préfixe égal | absent dès que `meilleurs` n'est pas vide : d'un seul côté, c'est la divergence du verdict ; le manque se compare en valeur absolue, dans l'unité de la stat |
| explored | `completude.explored` | bruité sous `maxMs` seulement | mélange vitesse du moteur et coût par paire |

### Le portier, le préfixe et NON_COMPARABLE

En cascade, pas en parallèle (`evaluerAdmissibilite`,
`scripts/lib/diagnosticDifferentiel.ts:539-639`) :

1. **le portier** : si complétude, motif, incohérence ou invalidité de
   configuration diffèrent, les bras n'ont pas parcouru le même espace ; la
   troncature est rendue divergente, rien de ce qui dépend du préfixe ne se
   compare. Une condition d'entrée, pas un seuil ;
2. **le préfixe** : deux bras complets n'en ont pas de partiel, un
   `explored` différent y est l'effet de la configuration. Deux bras tronqués
   ne se comparent que si l'écart d'`explored` ne dépasse pas la dispersion
   mesurée sur leurs propres répétitions — à une répétition, seule l'égalité
   à l'unité passe ; le plancher ne s'importe jamais d'une autre grandeur.
   Sinon verdict, population, classement et near-miss sont `NON_COMPARABLE` ;
3. **le refus est local** : l'étage de perte, évalué sur la structure des
   compartiments, reste lisible portier fermé
   (`tests/diagnostic-differentiel.test.ts:130-164`).

Un élément qui varie DANS un bras ne se compare pas ENTRE bras ; pour un
élément catégoriel, le plancher est l'égalité stricte de sa signature sur
tous les passages (`scripts/lib/diagnosticDifferentiel.ts:640-683`).
`NON_COMPARABLE` est le mot réservé, jamais une case vide, « aucune
différence » ou « inconclusif » : une case vide se lit « pareil ».
`INDISPONIBLE` en est distinct : l'élément n'existe dans aucun bras
(`scripts/lib/diagnosticDifferentiel.ts:154-166`). Sous `maxMs`, l'estimateur
d'`explored` est le MAXIMUM : dans un budget de temps, une interférence ne
peut que retirer des paires, l'inverse d'un temps ; hors `maxMs`, `explored`
est déterministe (`scripts/lib/diagnosticDifferentiel.ts:494-522`).

### Ce qu'une divergence dit

Chaque lecture porte quatre champs exigés (`LectureElement`,
`scripts/lib/diagnosticDifferentiel.ts:168-189`,
`tests/diagnostic-differentiel.test.ts:55-65`) : **OÙ** (le chemin du
champ comparé ; le rang divergent précis va dans COMBIEN et dans les
exemples), **COMBIEN** (dans son unité : rang, pourcentage de métrique,
candidats, paires ; pour le quasi-succès, un nombre de conditions, le
manque de chacune dans l'unité de sa stat allant dans les exemples),
**SUR COMBIEN** (la taille du support), **CE QUE ÇA AUTORISE** sur ce couple
de runs. Un classement rapporte le premier rang divergent, la population et
l'écart de métrique à ce rang ; l'écart dit seulement si la divergence
départage des ex æquo ou change l'ordre.

L'avertissement (`AVERTISSEMENT_DIFFERENTIEL`,
`scripts/lib/diagnosticDifferentiel.ts:289-313`) s'imprime AVANT le tableau,
dans l'annonce du run, puis avec le résultat, et voyage dans `--json`
(`scripts/lib/diagnosticDifferentiel.ts:1205-1245`, `scripts/lib/diagnosticDifferentiel.ts:1385-1385`).
Il nomme ce que l'alternance ne corrige pas : deux colonnes ressemblent à une
causalité, alors que la cause se lit à l'ÉTAGE de la divergence ; un écart
plus petit que la dispersion ; des bras que le portier sépare, ou qui n'ont
pas exploré autant de paires — l'alternance ne corrige qu'un biais de
position ; le régime d'appariement, à tenir constant ou à prendre pour axe,
le seuil de la production le faisant basculer seul quand `bucketCap` change
`totalPairs`. Les bras alternent (témoin, comparé, témoin…), un run à la
fois, jamais en blocs (`scripts/lib/diagnosticDifferentiel.ts:315-356`,
`tests/diagnostic-differentiel.test.ts:44-53`), ni en même temps comme les
deux processus de `scripts/perf-battery-compare.ts` : le harnais ouvre déjà
ses workers, et deux bras simultanés créeraient une contention inconnue de la
production.

### Tronquer par quota, et ce que maxMs autorise

Une question qui n'est pas de temps se pose sur un run complet ou tronqué par
`maxCollected`, jamais par `maxMs` : le protocole supprime le bruit au lieu
de le mesurer. Ce n'est pas le nombre de candidats qui met à l'abri, c'est la
distance à un seuil de découverte, inconnue avant de lancer : à faible
rendement, un candidat de plus d'un côté — la forme la plus convaincante d'un
faux résultat — peut ne venir que de la vitesse de la machine, et un candidat
découvert plus tard ne s'ajoute pas forcément en fin de classement.

| Si… | Alors |
|---|---|
| le quota mord | tronquer par `maxCollected` |
| le quota ne mord pas (peu de candidats) | fixer `maxCollected` ne tronque rien : aller au bout, ou tronquer par le temps aux conditions ci-dessous |
| la recherche ne peut pas finir | comparer en amont de la troncature, `--arret=demi-builds` : étage de perte, admissibilité et rétention ne dépendent d'aucun préfixe |
| rien de tout cela | le portier refuse, et le dit : `NON_COMPARABLE` |

`maxMs` reste un override disponible, marqué. Il est sûr par une asymétrie
que le code tient : une PRÉSENCE trouvée sous troncature prouve que la cible
est trouvable ; une ABSENCE n'est aucune conclusion, `NON_OBSERVABLE` et
jamais `PERDUE_À_L_APPARIEMENT` hors d'un run complet
(`scripts/lib/diagnosticHarness.ts:1739-1785`). Son échec est un run payé
pour rien, pas une conclusion fausse. Deux usages : rejouer un cas dont un run
complet ou tronqué par quota a montré que la cible sort tôt ; confirmer une
présence. Sur un cas neuf, il paie un run pour obtenir `NON_OBSERVABLE`. Dans
un différentiel, un bras tronqué par le temps ne soutient que « les deux bras
ont trouvé la cible », sans rang ni population : un test de fumée, jamais un
instrument de localisation.

### Ce qu'un profil de différentiel tient

Le différentiel prend un profil synthétique nommé
(`scripts/lib/diagnosticProfils.ts`), dont le test relit les promesses
(`AttenduProfil`, `scripts/lib/diagnosticProfils.ts:84-115`,
`tests/diagnostic-profils.test.ts:69-125`) : des bras COMPLETS de
préférence, qui suppriment portier, préfixe, plancher et bruit ; à défaut, une
troncature par quota vérifiée sur le `motif` rendu, un profil qui n'atteint
pas son quota retombant sur `maxMs` en silence ; un régime qui ne bascule pas
entre les bras, essayé bras par bras et consigné (`axesVerifies`) ; un build
cible (`cible`) qui n'est pas au rang 1, où il masquerait la sensibilité du
classement (`scripts/lib/diagnosticProfils.ts:117-166`) ; le générateur
partagé, à côté des générateurs biaisés que `randomPool` ne remplace pas,
jamais en les migrant (`scripts/lib/diagnosticProfils.ts:13-19` ;
mode-d-emploi.md § Deux sources : une recette ou un pool synthétique).

Trois profils, du moins cher au plus cher (`PROFILS`,
`scripts/lib/diagnosticProfils.ts:172-290`), chacun avec ses bras essayés
(`axesVerifies`) et ce qu'il ne détecte pas (`limites`) :

| Profil | Troncature, régime | Axes mesurés sensibles | Rôle |
|---|---|---|---|
| `fumee` | complet, séquentiel | aucun | vérifier que la boucle tourne : aucun plafond n'y mord, il ne détecte rien |
| `complet-sensible` | complet, séquentiel | `bucketCap` | la référence : bras complets, population qui bouge avec `bucketCap` quand les vingt premiers builds ne bougent pas (`tests/diagnostic-differentiel.test.ts`) ; l'axe `bucketCap` s'y mesure à `slotFilterCap` 40, sans quoi le tri de Bas, emboîté, s'ajoute aux deux bras ([moteur/elagages.md § Préréglages emboîtés](../moteur/elagages.md#préréglages-emboîtés)), et sous 152 places, au-dessus desquelles tous les demi-builds utiles sont gardés ([§ Le tri avant la rétention](../moteur/elagages.md#le-tri-avant-la-rétention)) |
| `quota-parallele` | `maxCollected`, parallèle | `bucketCap` | le versant au-dessus du seuil de régime, tronqué par le plafond de candidats |

Un profil est une valeur de `ConfigHarnais` écrite en TypeScript, pas un
bouquet d'options : sa source porte le `BuildRequirement` entier et un
`objective`, que le CLI n'expose pas (`scripts/lib/diagnosticTypes.ts:31-53`).
Sa cible est posée dans `suivre` par construction et aucun bras ne l'écrase
(`configDuProfil`, `scripts/lib/diagnosticProfils.ts:308-328`) ; le CLI
refuse `--profil` avec une autre source ou avec `--suivre`, et un nom inconnu
en listant les profils (`scripts/diagnostic-harness.ts:340-368`) ;
`--profils` les décrit sans rien exécuter. `axesSensibles` liste les axes où
une divergence de l'oracle a été MESURÉE : il ne refuse rien, il qualifie
une absence de divergence, et un axe absent est non mesuré, pas insensible ;
la rétention affichée n'en dit rien, un profil complet pouvant n'être
sensible à aucun axe (`scripts/lib/diagnosticProfils.ts:142-159`).

### Lancer un différentiel

`--profil=<nom> --differentiel=<axe>:<témoin>,<comparé>`, avec
`--repetitions` et `--arret` (`scripts/diagnostic-harness.ts:41-55`). L'axe
est un champ de la surface d'override (`AxeDifferentiel`,
`scripts/lib/diagnosticDifferentiel.ts:74-86`), chaque valeur lue avec la
sévérité de l'option homonyme (`LECTEURS_AXE`, `scripts/diagnostic-harness.ts:251-297`).
Deux valeurs égales sont refusées dès la lecture (même plage). Refusés avant
tout run (`scripts/diagnostic-harness.ts:954-1005`) : un différentiel sans
`--profil`, ou avec `--cas`, `--synthetique`, `--compte`/`--recette` — un lot
fait varier le cas, un différentiel la condition ; `--suivre` ; l'axe
`combosOrderMode` sur un profil sans `objective`, soit aujourd'hui les trois.

Chaque bras est résolu une fois, avant la boucle, qui relaie
`executerHarnaisResolu` sans appeler le moteur ; `--repetitions` est consommé
par l'alternance, chaque run partant à une répétition, faute de quoi le
harnais ferait A×N puis B×N (`scripts/lib/diagnosticDifferentiel.ts:332-421`).
Avant l'oracle, la sortie compare les paramètres EFFECTIFS des deux paliers
1, pas seulement l'axe, et marque « ENTRAÎNÉ, pas demandé » ce qui varie sans
avoir été demandé (`diffParametres`, `scripts/lib/diagnosticDifferentiel.ts:444-469`,
`scripts/lib/diagnosticDifferentiel.ts:1281-1302`) : surcharger
`slotFilterCap` déplace `bucketCap` dérivé
(mode-d-emploi.md § Les overrides et leurs deux pièges) ; figer `--bucketCap` dans
les deux bras isole l'axe. L'annonce dit, avant de payer, le coût (2N
recherches), un axe absent d'`axesSensibles` et l'absence de plancher à un
passage (`annoncerDifferentiel`, `scripts/lib/diagnosticDifferentiel.ts:1205-1245`).

Suivent l'admissibilité et les sept éléments, tous rendus
(`tests/diagnostic-differentiel.test.ts:55-61`), le piège d'un élément
n'étant imprimé que là où il mord, `DIVERGENT` ou `NON_COMPARABLE`
(`scripts/lib/diagnosticDifferentiel.ts:1324-1328`). Le verdict
(`verdictGlobal`, `scripts/lib/diagnosticDifferentiel.ts:1180-1189`) vaut
`DIVERGENCE_LOCALISÉE` avec son premier point,
`AUCUNE_DIVERGENCE_SUR_UN_AXE_SENSIBLE`, `RIEN_DE_COMPARABLE`, ou
`AUCUNE_DIVERGENCE_SENSIBILITÉ_NON_ÉTABLIE` sur un axe que le profil ne
déclare pas sensible, jamais « aucune divergence » nu
(`tests/diagnostic-differentiel.test.ts:67-75`). À un seul passage, rien ne
mesure la dispersion : un écart d'`explored` entre bras tronqués est
`NON_COMPARABLE` (`scripts/lib/diagnosticDifferentiel.ts:1128-1140`), chaque
ligne de temps porte « 1 rép. : AUCUN plancher »
(`scripts/lib/diagnosticDifferentiel.ts:1362-1382`). Ne pas remplacer le
minimum d'un temps par un « minimum observé » : minimum, médiane et
dispersion partent déjà ensemble.
