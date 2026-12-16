# Optimizer — pistes futures

Voir aussi : [../02-app/optimizer/](../02-app/optimizer/) (routage, limites connues), [../03-developpeur/optimizer/](../03-developpeur/optimizer/) (invariants), pistes-optimizer-vitesse.md.

Une piste est ce qui n'est pas fait. Chaque entrée donne le **constat** (ce
que le code fait aujourd'hui, avec sa coordonnée), l'**idée** et ce qui la
**bloque** : une mesure, un relevé en jeu, une décision de produit, un
chantier à ouvrir ou un changement de code pas encore fait. Ce qui
est fait se lit dans la spec du mécanisme, que le
[routage par tâche](../02-app/optimizer/) désigne ; une variante essayée puis écartée y tient en
une ligne « ne pas… parce que… », pour qu'on ne la réessaie pas sans sa
raison. Celles du moteur de recherche des runes :
[03-developpeur/optimizer/moteur/elagages.md § Variantes écartées ou gardées en réserve](../03-developpeur/optimizer/moteur/elagages.md#variantes-écartées-ou-gardées-en-réserve).
Les pistes qui accéléreraient la recherche sans changer ce qu'elle cherche,
et celles des tests, du harnais et des scripts de mesure :
[pistes-optimizer-vitesse.md](pistes-optimizer-vitesse.md).

## Moteur de recherche des runes

### Prototypes de `buildBuckets`

- **Constat** : un paramètre de `buildBuckets`
  (`src/lib/runeBuildOptim.ts`) est annoncé « PROTOTYPE EN MESURE ».
  `skylineKeys` (frontière de Pareto des demi-builds de chaque
  compartiment, `Bucket.skyline`, `insertIntoSkyline`,
  `dominatesHalfCombo`) n'est passé par aucun appel de `src/`, `scripts/`
  ni `tests/` : seuls ses deux auxiliaires sont testés
  (`tests/rune-optim.test.ts`), et le script de mesure que cite son
  commentaire n'existe plus.
- **Idée** : retirer `skylineKeys`, `Bucket.skyline` et leurs auxiliaires,
  ou les garder comme instrument appelé par un script de mesure.
- **Bloque** : un changement de code, et le choix entre retirer et garder.
  La variante elle-même est écartée
  ([03-developpeur/optimizer/moteur/elagages.md § Variantes écartées ou gardées en réserve](../03-developpeur/optimizer/moteur/elagages.md#variantes-écartées-ou-gardées-en-réserve)).

### Dominance « avec marge » entre sets différents

- **Constat** : deux runes de sets différents ne se comparent que si les
  deux sets sont interchangeables (`isSetComparable`,
  [03-developpeur/optimizer/moteur/elagages.md § Élagages sûrs](../03-developpeur/optimizer/moteur/elagages.md#élagages-sûrs)). Une rune d'un
  set protégé n'est donc jamais éliminée par une rune d'un autre set, même
  meilleure sur chaque stat d'une marge supérieure au bonus du set. La
  prudence coûte de la vitesse (plus de runes survivent), jamais le
  résultat.
- **Idée** : B élimine A, dont le set S est protégé, si B égale ou dépasse A
  partout et dépasse A d'au moins le bonus de S sur la stat de ce bonus.
- **Bloque** : les pièges à traiter avant tout code — l'Intangible ne
  complète un set que s'il est le seul incomplet, et retirer une pièce peut
  changer le set qu'elle complète ; une marge par set dans la bonne unité
  (Energy et Guard, 15 % de la stat de base ; Fatal, 35 % d'ATQ sur une
  seule rune ; Swift, 25 % de la VIT de base contre une VIT de rune en
  points ; Blade, 12 de Taux Crit ; auras, 8 % de la base et points de RES
  ou de PRE) ; une rune B qui ajoute un set incomplet ; les sets demandés,
  jamais comparés. Gain incertain : « meilleure partout, plus une marge »
  est rare sur un vrai inventaire. Avant de l'ouvrir : un oracle exhaustif
  noté par la note de production (skill `algo-verify`) et une mesure du
  gain sur des comptes réels (skill `optimizer-perf-testing`).

### Borne des sets comptée par emplacement distinct

- **Constat** : `additionalSetActivationHeadroom` et `auraResPreHeadroom`
  comptent les runes d'un set sur tout le pool (`runeBuildOptim.ts`),
  alors que la dominance compte les emplacements distincts du pool après
  verrous (`contexteDominance`). Un set dont toutes les runes sont sur un
  même emplacement n'apporte jamais plus d'une pièce. Ce n'est pas un faux
  rejet : la borne reste sûre, seulement plus large.
- **Idée** : compter les emplacements distincts, borne plus serrée et
  toujours sûre.
- **Bloque** : un gain attendu nul sur un vrai compte, où chaque set occupe
  les six emplacements, sauf avec des emplacements verrouillés (ces bornes
  se calculent sur le pool avant les verrous). À mesurer avant toute
  adoption (skill `algo-verify`).

### Écarter les runes hors combo avant la dominance

- **Constat** : quand le combo demandé coûte les six emplacements,
  `filterSlot` écarte toute rune qui n'est ni d'un set demandé ni une
  Intangible (`hasFreeSlots`, `src/lib/runeBuildOptim.ts`) : un élagage
  sûr, mais au dernier étage de `prepareSearch`, après
  `mainStatFilteredBySlot`, `pruneDominated` et `eliminateInfeasible`.
  `pruneDominated` compare chaque paire de runes d'un emplacement, et y
  renonce au-delà de `DOMINANCE_MAX_POOL` (2 000 runes).
- **Idée** : appliquer cette coupe en tête. La dominance coûterait moins,
  et un emplacement repassé sous le seuil la retrouverait : un pool mieux
  élagué pour toute la suite, pas seulement plus vite.
- **Bloque** : jamais mesuré, et sans effet dès qu'un emplacement reste
  libre. `contexteDominance` et `eliminateInfeasible` se calculent sur le
  pool de l'étage, que la coupe réduirait : vérifier contre un oracle que
  rien n'en devient faux (skill `algo-verify`).

### Partition des moitiés selon leur coût

- **Constat** : les moitiés sont fixes, emplacements 1 à 3 puis 4 à 6
  (`slotIdxs` de `src/workers/runeBuildOptim.worker.ts`). La moitié A porte
  deux des trois emplacements à principale fixe (1 et 3), dont les pools
  sont plus gros : sa construction est plus longue sur les cas mesurés, et
  comme les deux moitiés se construisent en parallèle
  ([03-developpeur/optimizer/moteur/pipeline.md § Construction des moitiés](../03-developpeur/optimizer/moteur/pipeline.md#construction-des-moitiés)), le
  temps perçu est celui de la plus lente. Le débit de demi-builds retenus
  est aussi plus faible côté A, et sa cause n'est pas établie : le
  plafonnement par compartiment l'explique en partie, l'énumération
  elle-même n'est pas comptée
  ([03-developpeur/optimizer/harnais/extensions.md § La construction observée](../03-developpeur/optimizer/harnais/extensions.md#la-construction-observée)).
- **Idée** : choisir la partition selon un modèle de coût réel, pas
  seulement le produit des tailles. Ce qui est cherché ne change pas, ce
  qui est retenu si : chaque compartiment d'une moitié (`bucketKeyOf`,
  `src/lib/runeBuildOptim.ts`) plafonne ses tranches à `bucketCap`, et une
  autre partition forme d'autres compartiments ; à vérifier comme une
  variante de rétention.
- **Bloque** : jamais construit ni mesuré. Avant d'attribuer une cause au
  débit, un compteur d'énumération dans la boucle interne de
  `buildBuckets`, sur une question falsifiable.

### Repli de `slotFilterCap` quand le paramètre est omis

- **Constat** : `prepareSearch` replie sur
  `params.slotFilterCap ?? MAX_PER_SLOT_MATCH`, soit 40, le préréglage
  « Bas », alors que l'écran envoie toujours son préréglage (« Moyen »,
  80, par défaut). Un appelant qui l'omet mesure moitié moins de
  rétention, et `bucketCapFor` lui donne aussi moitié moins de `bucketCap`.
  `MAX_PER_SLOT_MATCH` porte trois rôles : défaut de `filterSlot`, repli de
  `prepareSearch`, point de référence de `bucketCapFor`
  (`BUCKET_CAP_REFERENCE_SLOT_FILTER_CAP`).
- **Idée** : en deux temps. D'abord démêler les trois rôles (un défaut de
  repli distinct, la référence de `bucketCap` nommée pour ce qu'elle est),
  sans changement de comportement. Puis, au choix : porter le repli à 80,
  ou rendre `slotFilterCap` obligatoire, pour que tout appelant qui
  l'oublie échoue à la compilation.
- **Bloque** : ⚠️ passer `MAX_PER_SLOT_MATCH` à 80 sans le premier temps
  diviserait par deux le `bucketCap` de production (`bucketCapFor(80)`
  vaudrait 3000 au lieu de 6000), sans que `tsc` le voie. Le second temps
  change le comportement des tests et benchmarks qui omettent le
  paramètre, et rend leurs repères historiques incomparables ; le choix
  entre les deux options reste à faire.

### Le joker au pré-filtrage

- **Constat** : `filterSlot` (`src/lib/runeBuildOptim.ts`) classe une
  Intangible dans la tranche des sets demandés par `relevance`, sans valeur
  pour le set qu'elle complète, et ne l'admet jamais dans la tranche hors
  set (`offSet`) ; l'ordre des compartiments ne la crédite pas non plus
  ([02-app/optimizer/limites-connues.md § Recherche des runes — le meilleur trouvé, pas l'optimum prouvé](../02-app/optimizer/limites-connues.md#recherche-des-runes--le-meilleur-trouvé-pas-loptimum-prouvé)).
  Une Intangible aux stats faibles peut donc être écartée avant la
  rétention, qui n'est pas en cause (écart au classement :
  [03-developpeur/optimizer/moteur/elagages.md § Variantes écartées ou gardées en réserve](../03-developpeur/optimizer/moteur/elagages.md#variantes-écartées-ou-gardées-en-réserve)).
- **Idée** : lui réserver une place au pré-filtrage, ou lui créditer ce
  qu'elle complète quand un set demandé ne se complète pas sans elle.
- **Bloque** : aucune perte relevée sur un cas réel ; ce qu'elle complète
  dépend des autres emplacements, inconnus à l'étage d'un emplacement. Un oracle
  sur un pool où seule une Intangible complète le set (skill `algo-verify`)
  dirait si la perte existe.

### Optimalité prouvée : Branch & Bound sur les paires, statuts du résultat

- **Constat** : le résultat est « le meilleur trouvé parmi le pool retenu »
  ([03-developpeur/optimizer/moteur/elagages.md § Pré-filtrage heuristique et compartiments](../03-developpeur/optimizer/moteur/elagages.md#pré-filtrage-heuristique-et-compartiments)) :
  le pré-filtrage (`slotFilterCap`) et la rétention (`bucketCap`) sont
  heuristiques, et le produit n'a aucun mode « un seul objectif, arrêt
  précoce ».
- **Idée** : un *Branch & Bound* au niveau des paires de compartiments
  (une borne d'optimalité par paire, en prolongement de
  `bucketPairFeasibleMin`, les paires visitées par potentiel décroissant,
  arrêt dès que la meilleure borne restante est battue) ; puis des statuts
  sur un résultat : valide, meilleur trouvé, optimal prouvé.
- **Bloque** : le premier n'a de valeur que pour un mode qui n'existe pas,
  une décision de produit à prendre d'abord ; les statuts supposent en plus
  de lever le caractère heuristique du pré-filtrage, un chantier bien plus
  large.

### Seuil de la sélection remonté à l'appariement

- **Constat** : au-delà du plafond, l'écran et le CLI ne gardent que les
  meilleurs builds selon l'objectif lancé (`SelectionDesMeilleurs`,
  [03-developpeur/optimizer/moteur/pipeline.md § Au-delà du plafond, les meilleurs selon l'objectif](../03-developpeur/optimizer/moteur/pipeline.md#au-delà-du-plafond-les-meilleurs-selon-lobjectif)),
  mais l'appariement valide et transmet encore chaque build trouvé, même
  ceux que le seuil de la sélection écartera ; une recherche qui dépasse le
  plafond dure jusqu'à l'épuisement.
- **Idée** : renvoyer le seuil aux Workers d'appariement, pour écarter un
  build avant sa transmission, puis sauter les paires de compartiments dont
  la meilleure note possible reste sous le seuil.
- **Bloque** : la note de base de « Dégâts réels » demande le contexte de
  dégâts dans chaque Worker d'appariement, et une borne de note par paire
  n'existe pas (piste du *Branch & Bound* ci-dessus). À mesurer d'abord :
  la part du temps passée à valider et transmettre des builds sous le seuil.

### Calcul sur GPU, en flottants 64 bits, dans l'application de bureau

Le calcul sur GPU en flottants 32 bits est écarté : il ne garde pas
l'exactitude des seuils ni des notes (même raison que pour l'appariement,
[04-decisions/adr/appariement-par-seuils-exacts.md](../04-decisions/adr/appariement-par-seuils-exacts.md)).
Seule reste possible une version en flottants 64 bits, pour l'application
de bureau seulement.

- **Constat** : la recherche (appariement) et la vérification de
  l'équipement tournent sur CPU, en parallèle sur des Workers ; sur les
  recettes mesurées, ni l'une ni l'autre ne domine plus le temps au point de
  justifier une réécriture.
- **Idée** : porter sur GPU, en flottants 64 bits et dans l'application de
  bureau seulement, la partie qui redeviendrait le goulot (appariement
  d'un espace de 10¹¹ paires et plus, ou vérification d'un très grand
  nombre de builds).
- **Bloque** : aucun besoin prouvé ; le calcul 64 bits sur GPU n'est pas
  garanti par WebGPU (extension optionnelle selon le matériel, à vérifier)
  et un module natif est écarté pour garder un seul code
  ([04-decisions/adr/trois-plateformes-un-seul-code.md](../04-decisions/adr/trois-plateformes-un-seul-code.md)) ;
  toute la vérification serait à refaire contre le calcul CPU.

### Appariement sur GPU

- **Constat** : l'appariement tourne sur CPU, par le noyau sur tableaux
  typés qui saute par seuils exacts les paires vouées au rejet, en
  parallèle sur des Workers ; porter ce parcours tel quel sur GPU est
  écarté, sa chaîne de filtres à sortie anticipée faisant diverger les fils
  ([03-developpeur/optimizer/moteur/parallelisation.md § Choix du régime](../03-developpeur/optimizer/moteur/parallelisation.md#choix-du-régime)).
  Sur la recette la plus lourde mesurée (~2 × 10¹⁰ paires au préréglage
  Moyen), l'appariement ne pèse plus qu'autant que la construction des
  moitiés.
- **Idée** : réduire le temps de l'appariement là où il redevient le
  goulot, par une autre architecture sur GPU (WebGPU, repli CPU) : un
  pré-filtrage léger puis le produit cartésien intégral sans branchement.
- **Bloque** : repoussée, aucun besoin prouvé tant que l'appariement ne
  domine plus le temps total. La rouvrirait une recherche où il redevient
  le goulot (un préréglage large, des espaces de 10¹¹ paires et plus), un
  prototype se comparant alors à l'appariement CPU sur 2, 4 et 6 Workers,
  les machines courantes. Restent ensuite une réécriture majeure (toute la vérification
  à refaire) et une compatibilité WebGPU incertaine selon le matériel.

### Solveur joint sur plusieurs monstres

- **Constat** : le moteur optimise un monstre à la fois ; les listes de
  travail et la réservation de runes enchaînent des recherches
  mono-monstre ([02-app/optimizer/feat-listes-et-reservation.md § Créer, valider et réserver dans une liste](../02-app/optimizer/feat-listes-et-reservation.md#créer-valider-et-réserver-dans-une-liste)).
- **Idée** : répartir les runes de toute une box, d'une équipe RTA ou de
  siège en une seule recherche.
- **Bloque** : hors du périmètre du moteur actuel ; horizon lointain.

### Séparer de `runeBuildOptim.ts` ce que l'interface consomme

- **Constat** : l'interface importe de `src/lib/runeBuildOptim.ts` des
  constantes, des préréglages et des fonctions d'affichage, à côté du moteur
  de recherche. Un changement du fichier, même d'un commentaire, retient donc
  118 fichiers de test par un lien spécifique : `npm run test:suivi -- --depuis`
  sur une modification de ce seul fichier retient 473 des 567 entrées
  (560 exécutées, 16 003 vérifications) et dure 12 min 6 s, en un seul
  passage sans autre charge lourde (mesure unique, non une mesure de
  performance). Le sélecteur par fichiers modifiés ne peut pas restreindre
  ce coût : il suit les imports.
- **Idée** : déplacer ce que l'interface consomme dans un module distinct, de
  sorte qu'une modification du moteur ne retienne que les vérifications du
  moteur, et inversement.
- **Bloque** : à ouvrir après la fusion de la branche de performance du
  moteur de recherche, qui modifie le même fichier, et à conduire avec
  le skill `algo-verify`.

## Artéfacts et reliques

### Top affiché en mode relique « recherche »

- **Constat** : l'ordre de base note sans relique ; la file résout jusqu'à
  `K` combinaisons confirmées (`kDeLaFile`, 300 en mode `recherche`), et un
  build classé au-delà peut remonter très haut une fois résolu sans
  jamais l'être. « Vérifier toutes les combinaisons trouvées » résout
  tout ([03-developpeur/optimizer/moteur/artefacts.md § Quand ce choix a lieu](../03-developpeur/optimizer/moteur/artefacts.md#quand-ce-choix-a-lieu)).
- **Idée** : un critère d'arrêt prouvé par une borne optimiste du score
  avec relique, un ordre de base optimiste, ou un `K` adaptatif.
- **Bloque** : aucun n'est choisi ; chacun demande une borne sûre de
  l'apport d'une relique, et une mesure de ce qu'il coûte à la file.

### Maximums de PV, d'ATQ et de DEF revérifiés hors mode « recherche »

- **Constat** : hors mode `recherche`, le filtre final
  (`respecteConditionsPaireFixe`) ne revérifie que les minimums et les
  maximums de RES et de PRE avec la vraie paire
  ([03-developpeur/optimizer/moteur/artefacts.md § Filtre final sur la vraie paire](../03-developpeur/optimizer/moteur/artefacts.md#filtre-final-sur-la-vraie-paire)) :
  un build dont la paire retenue dépasse un maximum de PV, d'ATQ ou de DEF
  reste affiché.
- **Idée** : passer `respecteMinEtMax` sur ce chemin.
- **Bloque** : mesurer d'abord combien de builds affichés aujourd'hui
  disparaîtraient.

### Lignes « −DMG % subis » dans les PV effectifs

- **Constat** : `pvEffectifs` (`runeBuildOptim.ts`) ne pondère les PV que
  par la DEF ; la relique Ténacité s'y ajoute (`facteurTenacite`,
  `src/lib/relicExclusive.ts`), pas les lignes d'artéfact 305 à 309, que
  le modèle de dégâts range pourtant dans le même terme `Réductions`
  (commentaire de l'apport d'une relique, `relicExclusive.ts`). Deux
  sources du même terme sont traitées différemment.
- **Idée** : la forme de Ténacité, `pvEffectifs / (1 − X/100)`, avec `X`
  qui cumule les lignes 305 à 309 de la paire retenue et la Ténacité de la
  relique.
- **Bloque** : à instruire côté artéfacts, avec la mesure de ce que le
  classement change.

### Dominance des reliques non branchée

- **Constat** : `relicDominates` et `dimensionsRetenues` ne sont appelées
  que par les tests
  ([03-developpeur/optimizer/moteur/reliques.md § Pertinence et dominance — écrites, non appelées en production](../03-developpeur/optimizer/moteur/reliques.md#pertinence-et-dominance--écrites-non-appelées-en-production)) :
  justesse intacte, la résolution essaie toute relique éligible, mais sur
  des pièces qu'une dominance aurait écartées.
- **Idée** : brancher `relicDominates` dans `eligibleRelics` ou juste
  après, avec le régime du point d'appel ; ou retirer le module.
- **Bloque** : mesurer d'abord ce que le pool perd sur un compte réel.

### Gain par rapport à la relique portée

- **Constat** : la carte d'un candidat ne montre pas son gain face à la
  relique que porte le monstre ; la file ne calcule que le meilleur couple
  (paire, relique) de chaque build.
- **Idée** : afficher ce gain.
- **Bloque** : une seconde évaluation du même build avec la relique portée,
  donc un changement de la file, pas de l'écran ; utile seulement si la
  relique change souvent le classement, ce qui n'est pas mesuré.

### Arrondi des points de Bravoure, d'Éternité et d'Origine

- **Constat** : le code ne pose aucun arrondi sur ces points, faute de
  relevé
  ([03-developpeur/optimizer/moteur/reliques.md § L'effet unique — score de la propriété exclusive](../03-developpeur/optimizer/moteur/reliques.md#leffet-unique--score-de-la-propriété-exclusive)).
- **Idée** : relever l'arrondi en jeu, puis le poser.
- **Bloque** : le relevé en jeu (skill `game-data-curation`, demande d'un
  relevé) ; jamais l'arrondi de `computeStats` recopié par analogie.

### Artéfact reçu par lien RTA sans identifiant

- **Constat** : `cleanGear` (`src/lib/equipementPartage.ts`, qui lit
  aussi l'équipement d'un fichier d'équipes de siège) construit les
  artéfacts d'un lien sans `id`, alors qu'`ArtifactDetail.id` l'exige ; le
  `as GearSet` posé sur l'objet entier le masque. Un artéfact venu d'un
  lien n'est donc pas référençable. La relique d'un lien sans `id`, elle,
  est ignorée avec un avertissement.
- **Idée** : lire `id` dans `cleanGear`, ignorer avec un avertissement un
  artéfact qui n'en a pas, retirer le `as GearSet`.
- **Bloque** : rien qu'un changement de code.

### Diagnostic d'un build rejeté au CLI

- **Constat** : un build sans couple artéfacts/relique faisable n'est que
  compté par `scripts/optimizer-search.ts` (« rejeté(s) faute de couple
  artéfacts/relique faisable »). Son diagnostic, le meilleur couple au
  score, ne se calcule plus pendant la résolution de l'app, qui ne note que
  les paires faisables : la fonction du CLI `resoudreEquipementCli`
  (`scripts/lib/recipeToSearchParams.ts`) le calcule sur son option
  `diagnostic`, par le calcul exhaustif, mais seuls
  `scripts/banc-resolution-rapide.ts --diagnostic` et le test différentiel
  [tests/cli-classement.test.ts](../../tests/cli-classement.test.ts) (appel
  à la ligne 244) l'appellent ainsi ; ni le
  script du CLI (`classementCli.ts` résout sans l'option) ni le harnais ne
  l'exposent
  ([03-developpeur/optimizer/moteur/reliques.md § Résolution rapide — le chemin de l'app](../03-developpeur/optimizer/moteur/reliques.md#résolution-rapide--le-chemin-de-lapp)).
- **Idée** : une option `--diagnostic` de `scripts/optimizer-search.ts`
  qui résout par `resoudreEquipementCli(…, { diagnostic: true })` et
  imprime, pour chaque build rejeté, le meilleur couple et les conditions
  qu'il ne tient pas, sans rien changer au classement des builds conformes.
- **Bloque** : aucune question ne l'a encore demandée. L'écran ne montre
  jamais un build rejeté, et le compte des rejetés suffit à suivre la
  résolution. Ce qui la rouvrirait : une recette dont des builds sont
  rejetés sans qu'on sache quelle condition les écarte. Reste alors à
  décider ce que la ligne imprime ; le coût du calcul exhaustif par build
  rejeté n'est pas mesuré.

## Dégâts réels

Les pistes du calcul des dégâts réels sont dans [pistes-degats-reels.md](pistes-degats-reels.md) (dont les attaques conjointes) et [pistes-degats-reels-stats.md](pistes-degats-reels-stats.md) (dont l'arrondi de la VIT de Gold Headband).

## Écran, recette et listes

### Durée de la recherche

- **Constat** : l'écran montre une progression (part explorée, candidats
  trouvés), jamais un temps
  ([02-app/optimizer/feat-interruption.md § Barre de progression](../02-app/optimizer/feat-interruption.md#barre-de-progression)). L'instant de
  départ existe déjà côté moteur (`PreparedSearch.startedAt`, l'instant
  global repris par chaque Worker d'appariement parallèle), et `scripts/perf-battery.ts`
  calcule `foundMs` sur ce principe.
- **Idée** : quatre chiffres — un compteur de secondes pendant la
  recherche, l'instant du premier build trouvé, la durée de l'exploration
  complète quand elle va au bout, le temps écoulé à l'arrêt manuel.
- **Bloque** : en appariement parallèle, « premier build trouvé » arrive avec
  le premier morceau fusionné, pas au moment où un fil l'a trouvé : à
  traiter.

### Objectifs personnalisés

- **Constat** : les objectifs sont une liste fermée (`OBJECTIVE_LABELS`) ;
  aucun ne laisse choisir le poids de chaque stat.
- **Idée** : une pondération libre des stats, choisie par l'utilisateur.
- **Bloque** : jamais construit ni mesuré ; un objectif plus large retient
  plus de runes au pré-filtrage
  ([03-developpeur/optimizer/moteur/elagages.md § Variantes écartées ou gardées en réserve](../03-developpeur/optimizer/moteur/elagages.md#variantes-écartées-ou-gardées-en-réserve)).

### Détail des stats finales par source

- **Constat** : la fiche de stats d'un résultat (`src/components/StatPanel.tsx`)
  sépare la base du bonus, ou montre le total ; le bonus n'est pas détaillé
  entre runes, artéfacts, relique et buffs.
- **Idée** : afficher le détail par source.
- **Bloque** : jamais construit ; présentation seulement.

### Simuler des améliorations de runes

- **Constat** : la recherche prend les runes telles qu'elles sont.
- **Idée** : chercher le meilleur build en supposant une amélioration
  future des runes possédées (+15, meules, gemmes).
- **Bloque** : jamais évalué.

### Export et import des builds validés

- **Constat** : la recette exporte les critères d'une recherche, jamais les
  builds validés d'une liste
  ([02-app/optimizer/ecran/lancer-la-recherche.md § Lancer la recherche](../02-app/optimizer/ecran/lancer-la-recherche.md#lancer-la-recherche)) ;
  un compte réimporté peut perdre des validations (`revalidateBuilds`).
- **Idée** : un fichier réimportable des builds validés (liste, monstre,
  six identifiants de runes et paire d'artéfacts par exemplaire).
- **Bloque** : un format à concevoir, avec son écran d'import et la
  résolution contre un autre compte que celui d'origine.

### Listes : enchaîner les membres

- **Constat** : une équipe s'importe désormais d'un clic (siège, prépa RTA,
  recommandations, speed tuning), et chaque membre garde ses propres
  critères ([02-app/optimizer/feat-import-equipes.md § Import d'équipes](../02-app/optimizer/feat-import-equipes.md#import-déquipes-dans-loptimizer)).
  Mais rien n'enchaîne au membre suivant après une validation
  ([02-app/optimizer/feat-listes-et-reservation.md § Créer, valider et réserver dans une liste](../02-app/optimizer/feat-listes-et-reservation.md#créer-valider-et-réserver-dans-une-liste)).
- **Idée** : enchaîner « optimiser puis passer au membre suivant » sur la
  liste active.
- **Bloque** : jamais construit ; ordre des membres et comportement après
  un dernier membre à décider.

### La recette ne garde pas l'exemplaire choisi

- **Constat** : la recette porte le monstre par son `com2usId`, jamais
  l'exemplaire choisi (`OptimizerRecipe`, `src/lib/optimizerRecipe.ts`) :
  l'import retient le premier exemplaire de la box
  ([02-app/optimizer/ecran/lancer-la-recherche.md § Lancer la recherche](../02-app/optimizer/ecran/lancer-la-recherche.md#lancer-la-recherche)).
- **Idée** : garder l'exemplaire dans la recette.
- **Bloque** : une recette se partage entre comptes, où l'exemplaire n'a
  pas de sens : à concevoir, avec la checklist du skill
  `optimizer-field-propagation`.

### Le cran des artéfacts dans la recette

- **Constat** : le cran « Dégâts supplémentaires | Dégâts réels » de la
  proposition d'artéfacts (`critereArtefacts`,
  [02-app/optimizer/ecran/meilleurs-artefacts-offensifs.md § Deux crans : dégâts supplémentaires ou dégâts réels](../02-app/optimizer/ecran/meilleurs-artefacts-offensifs.md#deux-crans--dégâts-supplémentaires-ou-dégâts-réels))
  n'entre pas dans la recette.
- **Idée** : l'y faire entrer.
- **Bloque** : une décision de produit : c'est un mode d'affichage, pas un
  paramètre de recherche. S'il y entre, la checklist du skill
  `optimizer-field-propagation` s'applique.

### Le cran des artéfacts au choix d'un membre de liste

- **Constat** : choisir dans le bestiaire une autre espèce remet le cran
  des artéfacts à « Dégâts supplémentaires » (`pickSpecies`) ; choisir un
  membre de liste d'une autre espèce (`choisirExemplaire`) le laisse tel
  quel. Sur « Dégâts réels », la légende nomme alors le sort par défaut du
  nouveau monstre : le repli est visible, pas empêché
  ([02-app/optimizer/ecran/recherche-du-monstre.md § Recherche du monstre à optimiser](../02-app/optimizer/ecran/recherche-du-monstre.md#recherche-du-monstre-à-optimiser)).
- **Idée** : remettre aussi le cran au défaut dans `choisirExemplaire`.
- **Bloque** : une décision de produit.

### Diagnostics de l'écran avec les paramètres de la recherche

- **Constat** : l'écran appelle `diagnoseFeasibility` et
  `rankBlockingConditions` sans `relicContext`, sans objectif et sans
  `statsLignesArtefactsEquipables` : en mode relique « recherche », la
  preuve d'impossibilité porte sur la relique portée
  ([03-developpeur/optimizer/moteur/diagnostics.md § Paramètres reçus par les diagnostics de l'écran](../03-developpeur/optimizer/moteur/diagnostics.md#paramètres-reçus-par-les-diagnostics-de-lécran)).
  Le harnais leur passe les paramètres complets.
- **Idée** : leur passer les `SearchParams` de la recherche, comme le
  harnais.
- **Bloque** : un changement de code, jamais fait.

### Fiche du quasi-succès

- **Constat** : `NearMiss.stats` est la fiche calculée avec la paire
  figée, sans relique en mode « recherche », alors que les écarts viennent
  de l'apport essayé
  ([03-developpeur/optimizer/moteur/diagnostics.md § Ce que le quasi-succès retient](../03-developpeur/optimizer/moteur/diagnostics.md#ce-que-le-quasi-succès-retient)) ;
  l'écran en tire les « PV effectifs » qu'il affiche quand c'est
  l'objectif.
- **Idée** : une fiche qui tienne compte de l'apport essayé.
- **Bloque** : un apport essayé n'est qu'une valeur par stat
  (`artPossibles`), sans la paire qui le produit ; la fiche demanderait de
  garder cette paire, et, en mode « recherche », la relique. Jamais
  construit.

### Import d'une équipe : les sets d'aura des coéquipiers

- **Constat** : l'import d'une équipe reprend le lead (`lead` de
  `EquipeImportOptimizer`, `src/lib/importEquipes.ts`) et les critères de
  chaque membre, mais n'écrit aucun set d'aura externe : ces sets vivent
  dans le réglage de combat du membre (`setsAuraExternes`,
  `src/lib/aurasExternes.ts`) et restent à saisir à la main.
- **Idée** : déduire, des runes des coéquipiers de l'équipe importée, les
  sets d'aura que chaque membre reçoit, et les poser dans son réglage.
- **Bloque** : une décision de produit (quels runages comptent : portés,
  ou ceux que l'import propose) ; les sets d'aura sont aujourd'hui une
  saisie, jamais une dérivation.

### Contrainte de speed tune : ce qui reste à faire

- **Constat** : un membre exporté depuis le speed tuning porte une zone de
  couples (VIT de fiche, Effet aug. VIT) qui garde l'ordre des tours
  ([02-app/optimizer/feat-contrainte-speed-tune.md](../02-app/optimizer/feat-contrainte-speed-tune.md)).
  Restent hors du premier livrable : l'affichage des deux leads quand le
  lead effectif du membre diffère de celui du plan ; l'annonce, sur
  « Recalculer », que les gains d'une ligne changent ; le verdict d'équipe
  dans la liste des équipes (il n'est que dans l'encart du membre) ; un
  échec de lecture des kits, qui laisse l'encart sur « lecture des kits »
  (`src/hooks/useZoneSpeedTune.ts`).
- **Idée** : chacun est un ajout d'écran sur le calcul existant
  (`src/lib/speedTuneMembre.ts`).
- **Bloque** : rien de technique ; à prioriser.

### Un membre importé sans set

- **Constat** : un membre importé sans set (premier runage vide d'une
  recommandation, set autre que Swift au speed tuning) est seulement
  signalé dans le rapport : « aucun set sélectionné ; choisir un set avant
  de rechercher » (`src/lib/importRecoOptimizer.ts`,
  `src/lib/importSpeedTuneOptimizer.ts`). L'Optimizer n'a pas de mode
  « aucun set » : le rapport demande d'en choisir un.
- **Idée** : un mode « aucun set » (ou « tout set accepté ») que l'import
  puisse poser.
- **Bloque** : une décision de produit, puis un changement du moteur et de
  la recette.

### Identité des builds validés au réimport du compte

- **Constat** : au réimport, un membre est rattaché à un exemplaire de la
  même espèce, source par source, en retenant celui qui porte le plus de
  runes communes avec ses builds validés ; sans build validé, le premier
  candidat libre l'emporte (`destinationPour`,
  `src/lib/optimizerRattachement.ts`). Un build validé ne garde que ses
  identifiants de runes et d'artéfacts, jamais l'exemplaire visé.
- **Idée** : une identité d'exemplaire stable d'un export à l'autre, pour
  que le membre et ses builds suivent leur monstre au lieu d'une heuristique.
- **Bloque** : un relevé sur deux exports successifs d'un même compte, pour
  savoir quel identifiant d'exemplaire reste stable ; non fait.

## Ajouter une piste

1. Vérifier dans le code que l'idée n'est pas déjà faite, et dans la spec du
   mécanisme qu'elle n'y est pas écartée.
2. Ajouter une entrée dans la section de son domaine : un titre, puis
   **Constat** (ce que le code fait, avec sa coordonnée), **Idée** et
   **Bloque** (ce qui manque : mesure, relevé en jeu, décision, chantier
   ou changement de code).
3. Une piste réalisée sort d'ici dans le commit qui la réalise ; la spec du
   mécanisme décrit alors ce qui est fait. Une piste essayée puis écartée
   sort d'ici et laisse dans la spec du mécanisme une ligne « ne pas…
   parce que… ». Les deux mouvements se font dans le même commit que le
   code.
