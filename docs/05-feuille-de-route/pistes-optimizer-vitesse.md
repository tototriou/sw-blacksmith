# Optimizer — pistes de vitesse et de vérification

Voir aussi : pistes-optimizer.md, [../03-developpeur/optimizer/](../03-developpeur/optimizer/) (vérification, harnais), [../02-app/optimizer/](../02-app/optimizer/) (limites connues).

Même forme et même règle que [pistes-optimizer.md](pistes-optimizer.md) : une entrée donne le
**constat** (ce que le code fait, avec sa coordonnée), l'**idée** et ce qui
la **bloque** ; une variante écartée tient en une ligne « ne pas… parce
que… » dans la spec de son mécanisme. Ajouter une piste :
[pistes-optimizer.md § Ajouter une piste](pistes-optimizer.md).

## Vitesse de la recherche

Sur les cas mesurés, l'appariement prenait presque tout le temps de la
recherche, et une paire y coûtait bien moins qu'un calcul de stats complet :
les replis rapides de `pairBuckets` écartent presque toutes les paires avant
`computeStats`. Le gain le plus large viendrait donc d'explorer moins de
paires, pas de les parcourir plus vite. Au préréglage le plus large, c'est
la construction des compartiments qui domine
([03-developpeur/optimizer/verification/mesures.md § Benchmarks](../03-developpeur/optimizer/verification/mesures.md#benchmarks)).

Les entrées ci-dessous accélèrent la recherche sans changer ce qu'elle
cherche. Celles qui changent le pool, les garanties ou le résultat, même
pour aller plus vite, sont dans
[pistes-optimizer.md § Moteur de recherche des runes](pistes-optimizer.md) — explorer moins de
paires (§ Optimalité prouvée : Branch & Bound sur les paires, statuts du
résultat), couper plus tôt, autre partition des moitiés, GPU — et touchent
la justesse : aucune sans la référence exhaustive qu'exige le skill
`algo-verify` ([03-developpeur/optimizer/verification/runes.md § Référence exhaustive : le test différentiel](../03-developpeur/optimizer/verification/runes.md#référence-exhaustive--le-test-différentiel)).

### Un seuil d'entrée avant la première réduction

- **Constat** : au-delà du plafond, l'appariement saute ce que le seuil de
  la sélection écarte
  ([03-developpeur/optimizer/moteur/pipeline.md § Le seuil de la sélection, renvoyé à l'appariement](../03-developpeur/optimizer/moteur/pipeline.md#le-seuil-de-la-sélection-renvoyé-à-lappariement)),
  mais la sélection n'a de seuil qu'après sa première réduction, donc après
  `plafond + lot` builds reçus, et ce seuil monte ensuite par paliers :
  jusque-là, l'appariement valide et transmet plus qu'il ne faut. En
  Efficience, sur la mesure de cette section (Extrême, plafond d'un
  million), il transmet 4,4 millions de builds en 6 s ; avec le seuil final
  posé dès le départ, un million, en 3,3 s. En PV effectifs et en Dégâts
  réels, une grande recherche parcourt d'abord les paires les mieux notées
  ([03-developpeur/optimizer/moteur/pipeline.md § Au-delà du plafond, les paires les mieux notées d'abord](../03-developpeur/optimizer/moteur/pipeline.md#au-delà-du-plafond-les-paires-les-mieux-notées-dabord)) :
  le seuil y monte plus tôt, sans être posé d'avance, et l'appariement
  transmet encore trois fois le plafond. Sur trois recherches au préréglage
  Extrême, plafond d'un million, il prend 15, 15 et 20 s ; avec le seuil
  final posé dès le départ, 6,4, 5,5 et 6,6 s. Au plafond de l'application
  de bureau, cette part grandit d'autant : sur un PC à six Workers, pour
  14 millions de builds gardés, l'appariement en transmet 30 et 35 millions
  en 36 et 66 s (PV effectifs, Dégâts réels), puis 7 à 9 s séparent sa fin
  du bilan ([§ Le classement complet au scellé](#le-classement-complet-au-scellé)).
- **Idée** : un passage éclaireur, qui cherche d'abord une note que
  `plafond` builds valides atteignent, sans les garder, et la donne comme
  seuil de départ. Tout seuil de cette sorte laisse le résultat inchangé
  (`testSeuilDeNoteRecherche`, le seuil connu d'avance). En Efficience et en
  Vitesse, les tranches de note elles-mêmes : mesurées en Efficience, elles
  gagnent peu (9,5 s → 9 s) et changent les builds gardés à note égale.
- **Bloque** : à mesurer. Compter des builds valides au-dessus d'une note
  demande de les valider : le passage n'est gagnant que s'il vise des
  paires de forte note en visitant peu de l'espace. En PV effectifs et en
  Dégâts réels, un passage sur les demi-builds les mieux notés ne fait pas
  mieux que les tranches ; il faudrait une note de départ qui ne coûte pas
  un passage.

### Des morceaux plus fins là où les builds valides sont denses

- **Constat** : la fusion du parallèle suit l'ordre des morceaux, et un
  Worker dont le morceau n'est pas en tête s'arrête dès que sa réception
  tient quatre blocs pleins (`LIGNES_EN_ATTENTE_PAR_TRAVAILLEUR`,
  16 384 lignes ;
  [03-developpeur/optimizer/moteur/parallelisation.md § Fusion des résultats](../03-developpeur/optimizer/moteur/parallelisation.md#fusion-des-résultats)).
  Un morceau porte au moins `TAILLE_MIN_MORCEAU` paires : s'il donne plus de
  builds valides que cette réception, les autres Workers l'attendent, et là
  où les builds valides sont denses ils avancent l'un après l'autre. Mesuré
  sur un vrai compte, deux Workers, en Dégâts réels au préréglage Moyen,
  1,1 milliard de paires et 5,8 millions de builds valides sous un plafond
  de 5 millions, une mesure par réglage : l'appariement prend 16,2 s avec
  les morceaux du plan (8,7 millions de paires) et 11,1 s avec des morceaux
  de 200 000 paires. Le parcours par tranches de note concentre les builds
  valides en tête quand la note suit une stat contrainte : sur la même
  recherche, 18,1 s avec les morceaux du plan, 14,1 s à 200 000 paires,
  15,7 s à 50 000
  ([03-developpeur/optimizer/moteur/pipeline.md § Au-delà du plafond, les paires les mieux notées d'abord](../03-developpeur/optimizer/moteur/pipeline.md#au-delà-du-plafond-les-paires-les-mieux-notées-dabord)).
- **Idée** : une cible de morceau plus basse, un morceau recoupé quand il
  sature sa réception, ou une réception plus large pour les Workers qui
  suivent la tête.
- **Bloque** : à mesurer sur des recherches peu denses, où des morceaux
  fins ajoutent des messages sans rien débloquer, et avec plus de deux
  Workers. La réception borne la mémoire en transit : l'élargir déplace
  cette borne.

### Une table de majorants pour tous les Workers

- **Constat** : en Dégâts réels, chaque Worker d'appariement construit sa
  table de majorants à son premier seuil reçu (`notesDuSeuil`,
  appariementRapide.ts), à une note par cellule : environ une seconde pour
  les 250 000 cellules de `BUDGET_TABLE`
  ([03-developpeur/optimizer/moteur/noyau-appariement.md § Une borne par table](../03-developpeur/optimizer/moteur/noyau-appariement.md#une-borne-par-table)).
  Une table plus fine écarte plus de paires avant la note même du build,
  mais son coût se paie dans chaque Worker quand son gain se partage entre
  eux. Mesuré sur un vrai compte, deux Workers, trois recherches au
  préréglage Extrême, plafond d'un million, une mesure par réglage (bruit
  de 10 à 25 %) : à 250 000 cellules, 28, 74 et 89 s ; à 500 000, 29, 68 et
  86 s ; à un million, 37, 58 et 71 s ; à deux notes par demi-build sans
  plafond, 32, 61 et 67 s. La première recherche, reprise deux fois en
  alternance : 28 et 31 s à 250 000 cellules, 33 et 31 s à un million. Les
  deux recherches qui gagnent sont celles où la table laisse le plus de
  builds à la note même : 15 et 21 millions de builds validés puis écartés
  sur leur note (`buildsSousNote`), contre 0,4 million pour la première. Au
  préréglage Moyen, plafond de 100 000, deux notes par demi-build sans
  plafond donnent 6,9, 11,6 et 11,9 s, contre 5,9, 11,4 et 10,9 s à
  250 000 cellules. Le pas de réancrage de la clé (`PAS_DE_REANCRAGE`) ne
  pèse pas : à 1,03 au lieu de 1,1, la table relit 3 à 7 % de survivants de
  moins, sans gain net de temps (31, 81 et 84 s, contre 35, 75 et 90 s dans
  la même série).
- **Idée** : calculer les valeurs de la grille une fois pour tous les
  Workers et leur en envoyer une copie (huit octets par cellule) ; le budget
  de la table peut alors monter avec la taille de l'espace. Ou garder la
  table de départ et la refaire plus fine en cours de recherche, quand le
  nombre de builds écartés sur leur note dépasse un multiple de ses
  cellules : seules les recherches qui en ont l'usage la paient.
- **Bloque** : à mesurer avec plus de deux Workers, où le gain d'une table
  fine se partage davantage ; la grille dépend des moitiés que chaque Worker
  reçoit, les mêmes pour tous : à tenir par un test avant de la partager.
  Le seuil d'un raffinement en cours de recherche est à caler sur plus de
  trois recherches.

### Le classement complet au scellé

- **Constat** : au scellé, le classement de tous les builds gardés
  (`trierBaseEtapes`, `src/lib/classementCompact.ts`) retient le bilan, les
  pages lointaines et un tri sur tous les builds. Une grande sélection
  montre avant lui la page de ses meilleurs builds
  ([03-developpeur/optimizer/moteur/pipeline.md § Au scellé d'une grande sélection, ses meilleures lignes d'abord](../03-developpeur/optimizer/moteur/pipeline.md#au-scellé-dune-grande-sélection-ses-meilleures-lignes-dabord)).
  Par le chemin de l'écran, à deux Workers, le bilan arrive 14 à 15 s après
  le scellé pour 14 millions de builds gardés, 0,8 à 1,4 s pour un million ;
  sur un PC à six Workers, 7 à 9 s et 0,5 s.
  Hors recherche, sur les 14 millions de lignes gardées d'une vraie
  recherche en Efficience, il prend 10 à 12 s (0,6 à 0,8 s au million) : le
  magasin (`initialiserDepuisBlocs`), 4 à 5 s, dont 1 s à recopier les
  colonnes des blocs
  ([03-developpeur/optimizer/moteur/optimiseur-artefacts.md § Magasin compact et publications versionnées](../03-developpeur/optimizer/moteur/optimiseur-artefacts.md#magasin-compact-et-publications-versionnées)) ;
  l'ordre du fond, rangé par base, 0,8 s ; l'arbre (`actualiserEtapes`),
  4,5 à 5,5 s, dont 1,2 s à départager par clé les notes égales et 1,5 s à
  bâtir l'arbre, six colonnes écrites nœud par nœud dans un ordre dispersé
  ([§ Classement incrémental](../03-developpeur/optimizer/moteur/optimiseur-artefacts.md#classement-incrémental)).
  Les notes égales sont la règle : au million, 98 % des lignes en
  Efficience, 76 % en PV effectifs, 80 % en Dégâts réels, par plages de 162
  à 2 782 lignes. Les tris par base prennent des tableaux de travail (32
  octets par groupe au rang des clés, 24 par ligne à l'ordre des notes),
  que le moteur ne rend qu'à son ramassage suivant. Pour 14 millions de
  builds gardés, le pic de mémoire du processus est de 5,6 Go sur un PC à
  six Workers, contre 5,4 Go avec un tri par fusion et des rangs cherchés
  identifiant par identifiant ; au cloud, à deux Workers, il est le même des
  deux façons (7,2 Go, à la fin de la tâche finale).
- **Idée** : regrouper les colonnes de l'arbre par nœud, pour qu'un nœud
  bâti n'écrive qu'à un endroit ; faire adopter au magasin les colonnes des
  blocs reçus au lieu de les recopier ; pour la mémoire, réemployer les
  tableaux d'un tri au suivant, et ranger les numéros du groupement dans les
  mots du tri des clés.
- **Bloque** : à mesurer. Les deux premières touchent des structures que
  tout le classeur lit (`OrdreCompact`, `CandidatsCompacts`). Sauter le
  départage par clé ne gagne rien : presque toutes les lignes sont en
  égalité. Sur le PC, l'étape qui atteint le pic n'est pas connue.

### Noter un build sans allouer

- **Constat** : au-delà du plafond, en PV effectifs et en Dégâts réels,
  chaque Worker d'appariement calcule la note même de chaque build qu'il
  valide (`ValidationTypee.noteExacte`, validationRapide.ts) par le calcul
  de `noteDuLancement` : les lignes de stats, les auras propres, le
  candidat et l'apport de la relique s'allouent à chaque build. Relevé sur
  un vrai compte (Extrême, plafond d'un million, six Workers) : le tas
  utilisé de chaque Worker oscille entre 20 et 90 Mo pendant l'appariement,
  et le moteur JavaScript lui en réserve jusqu'à 180 Mo quand les builds à
  noter arrivent vite
  ([03-developpeur/optimizer/moteur/pipeline.md § Au-delà du plafond, les paires les mieux notées d'abord](../03-developpeur/optimizer/moteur/pipeline.md#au-delà-du-plafond-les-paires-les-mieux-notées-dabord)).
- **Idée** : une note qui lit les stats de la paire là où la validation les
  tient et réutilise ses objets d'un build à l'autre.
- **Bloque** : à mesurer. La part du ramasse-miettes dans le temps d'un
  Worker n'est pas connue, et la note doit rester celle de
  `noteDuLancement` au bit près (`testColonneDeNote`).

### Le temps relu à chaque paire

- **Constat** : dans la boucle la plus interne de `pairBuckets`
  (`src/lib/runeBuildOptim.ts`), `overBudget()` lit l'horloge
  (`Date.now()`) à chaque paire explorée, alors que le point de passage
  (`CHECKPOINT_EVERY`, 500 paires) ne revient qu'une fois sur 500.
- **Idée** : ne lire l'horloge qu'aux points de passage ; le filet de temps
  serait dépassé d'au plus 500 paires.
- **Bloque** : jamais mesuré. Le coût d'un appel d'horloge face à celui
  d'une paire est une estimation, et le moteur JavaScript peut le réduire
  de lui-même : le mesurer d'abord (skill `optimizer-perf-testing`). Le
  harnais déduit le motif d'arrêt de l'ordre des tests dans la boucle
  ([03-developpeur/optimizer/harnais/README.md](../03-developpeur/optimizer/harnais/README.md)) :
  à revérifier avec le nouvel ordre.

### Rendre la main moins souvent pendant l'appariement

- **Constat** : au navigateur, `drivePairing` rend la main toutes les
  50 ms (`YIELD_THROTTLE_MS`, `src/workers/pairingDriver.ts`) par un
  `setTimeout(0)`, que les navigateurs retardent de quelques millisecondes
  quand il s'enchaîne ([03-developpeur/optimizer/harnais/README.md § Note de plateforme : Node et navigateur](../03-developpeur/optimizer/harnais/README.md)).
  Le commentaire de la constante justifie le principe, ne pas rendre la
  main à chaque point de passage, pas la valeur 50.
- **Idée** : porter le délai à 200 ms : le surcoût de planification serait
  divisé par quatre, et « Arrêter » répondrait en 200 ms au plus.
- **Bloque** : jamais mesuré au navigateur, ni le gain ni la latence
  ressentie du bouton.

### Seuil et nombre de Workers de l'appariement parallèle

- **Constat** : `PARALLEL_PAIRING_THRESHOLD` a été placé, pour
  l'appariement par `pairBuckets`, entre une zone où le parallèle perdait et
  une zone où il gagnait, sans mesure entre les deux ; il n'est pas remesuré
  pour le noyau sur tableaux typés. La règle du nombre de Workers
  (`nombreDeTravailleurs` : cœurs physiques − 2, bornés à [2, 8] ; sans
  cœurs connus, la moitié des fils logiques − 2) est mesurée à 2, 4, 6 et
  8 Workers, mais sur une seule machine (8 cœurs, 16 fils), et ne suit pas
  la taille de l'espace : sous la seconde, 2 Workers battent 8, écart laissé
  sans règle propre aux petits espaces
  ([03-developpeur/optimizer/moteur/parallelisation.md § Choix du régime](../03-developpeur/optimizer/moteur/parallelisation.md#choix-du-régime)).
- **Idée** : mesurer le seuil pour le noyau, et la règle sur une machine
  sans deux fils par cœur ou à moins de 8 fils.
- **Bloque** : une campagne de mesure (`scripts/banc-appariement-rapide.ts`,
  `--workers=`, skill `optimizer-perf-testing`), jamais faite.

### Ordre des emplacements dans une moitié

- **Constat** : `buildBuckets` parcourt les trois emplacements d'une moitié
  dans l'ordre de `slotIdxs`, quel qu'il soit ; la faisabilité de set
  (`stillFeasible`) coupe une branche dès qu'elle ne peut plus atteindre le
  compte de pièces demandé
  ([03-developpeur/optimizer/moteur/elagages.md § Faisabilité de set, groupage par compte et jokers](../03-developpeur/optimizer/moteur/elagages.md#faisabilité-de-set-groupage-par-compte-et-jokers)).
- **Idée** : mettre en position extérieure l'emplacement le plus contraint,
  pour couper les branches mortes avant d'avoir parcouru les deux autres.
  Pur réordonnancement : la justesse ne change pas.
- **Bloque** : jamais construit ni mesuré.

### Recherche à beaucoup de conditions simultanées

- **Constat** : sur un cas réel à sept conditions simultanées, la seule
  construction des moitiés dépasse le filet de temps. Ce cas est absent
  exprès de la batterie de mesure (`scripts/lib/perfShared.ts`, commentaire
  qui précède `CASES`). Rien dans le moteur ne le traite.
- **Idée** : localiser où la construction passe son temps à ce nombre de
  conditions (harnais, arrêt après les demi-builds), puis la borner.
- **Bloque** : non remesuré sur le code actuel, et jamais retouché.

### WebAssembly

- **Constat** : le moteur calcule sur des objets JavaScript, sans tableaux
  typés.
- **Idée** : porter la boucle la plus chaude en WebAssembly.
- **Bloque** : suppose d'abord des tableaux typés à disposition fixe, qui
  n'existent pas ; le chantier le plus lourd et le plus risqué, jamais
  commencé.

### Changement de page des résultats

- **Constat** : passer à la page suivante prend ~80 ms en médiane et
  110 à 130 ms au 95e centile, sur toutes les recettes mesurées, pendant la
  file de résolution comme après. Le classeur compose la page en
  O(log N + 20) ([03-developpeur/optimizer/moteur/optimiseur-artefacts.md](../03-developpeur/optimizer/moteur/optimiseur-artefacts.md)) :
  le temps se passe après lui, dans l'envoi de l'instantané à l'écran
  (`src/hooks/useBuildOptimSearch.ts`) et le rendu des vingt cartes. Le
  budget visé pour un clic sur les résultats est de 100 ms au 95e centile ;
  le dépassement est accepté pour l'instant.
- **Idée** : profiler le geste dans l'app pour situer ces ~100 ms (transfert,
  rendu, effets), puis réduire la part qui domine.
- **Bloque** : aucun profil du geste ; changement de code à décider après.

### Tri des résultats

- **Constat** : un clic de tri publie la page de son aperçu avant l'ordre
  complet, mais l'aperçu attend les notes de base du nouveau critère pour
  toute la population (`trierBaseEtapes`, `src/lib/classementCompact.ts`,
  appel de `notesDeBaseEtapes` avant `apercuEtapes`) ; seuls les objectifs
  (Dégâts réels, PV effectifs, Efficience) sont notés d'avance au repos
  (`OBJECTIFS_AU_REPOS`). Sur la recette mesurée la plus lourde (~63 500
  builds), un tri pendant la file répond en ~125 ms en médiane et 168 ms au
  95e centile (tri du tableau : 126 ms) ; le budget visé est 100 ms au
  95e centile, le maximum de 200 ms est tenu. Accepté pour l'instant.
- **Idée** : profiler le geste pour savoir si les notes dominent ; si oui,
  publier l'aperçu sur les seules lignes que la page lit (les confirmées, en
  file), ou noter aussi les colonnes de stat au repos.
- **Bloque** : aucun profil du geste ; la mémoire d'une note par colonne et
  par build au million est à chiffrer avant de noter toutes les colonnes.

## Mesurer la recherche

### Une batterie au plus près de l'usage réel

- **Constat** : les cas de `scripts/perf-battery.ts`
  (`CASES`, `scripts/lib/perfShared.ts`) se cherchent en `efficience` avec
  `objectiveStats`, un seul en `ehp`, toujours à `slotFilterCap` 80 : le
  type `Case` ne porte aucun contexte de dégâts. Ces builds précis se
  cherchent pourtant en « Dégâts réels » : leurs temps ne disent rien de la
  vitesse ressentie, et aucun cas ne mesure le régime « Dégâts réels »,
  bornes d'artéfact comprises. Au préréglage « Bas », un build cible peut
  être écarté avant l'appariement : une question de justesse, que
  `--monotonicity` suit, préréglage par préréglage.
- **Idée** : au moins un cas en « Dégâts réels », avec son sort et sa
  cible, et le temps de découverte au préréglage « Bas ».
- **Bloque** : `Case` à étendre d'un contexte de dégâts ; la référence
  `scripts/perf-baseline.json` serait à figer de nouveau, ses repères
  devenant incomparables.

### Ce que coûte la construction des demi-builds

- **Constat** : le harnais rapporte, par moitié, les demi-builds retenus au
  produit brut des pools, la mémoire de fin de fil et, avec
  `--progression`, une progression par rune extérieure
  ([03-developpeur/optimizer/harnais/extensions.md § La construction observée](../03-developpeur/optimizer/harnais/extensions.md#la-construction-observée)) ;
  il ne compte pas les combinaisons réellement énumérées, et le dernier
  intervalle mêle la dernière rune extérieure et l'épilogue
  ([02-app/optimizer/limites-connues.md § Harnais de diagnostic](../02-app/optimizer/limites-connues.md#harnais-de-diagnostic)). Sur
  la plupart des cas mesurés, la moitié A retenait moins de demi-builds par
  milliseconde que la moitié B, sans cause établie : énumération plus
  lente, énumération plus longue pour retenir autant (plafond `bucketCap`),
  ou ramasse-miettes ; la liste n'est pas close.
- **Idée** : deux instruments expérimentaux, jamais permanents : un
  compteur exact d'énumération dans la boucle interne de `buildBuckets`, et
  un chronomètre dans son épilogue, pour vérifier que le poids du dernier
  intervalle vient du tri des combinaisons retenues.
- **Bloque** : le compteur est du niveau C
  ([03-developpeur/optimizer/harnais/extensions.md § Étendre le harnais : quatre niveaux de coût](../03-developpeur/optimizer/harnais/extensions.md#étendre-le-harnais--quatre-niveaux-de-coût)) :
  il instrumente la boucle la plus chaude et change le temps qu'il mesure.
  Il ne s'ouvre que sur une question falsifiable — une moitié A à fort
  produit brut au débit pourtant équilibré énumère-t-elle tout son
  produit, ou coupe-t-elle tôt ? Le chronomètre, autour des tris de
  l'épilogue, hors de la triple boucle, est un observateur de plus dans
  `src/` (niveau B), jamais construit ; aucune piste sur le tri ne se tire
  avant lui.
  Suite de [pistes-optimizer.md § Partition des moitiés selon leur coût](pistes-optimizer.md).

## Vérifier le moteur

### Tests et scripts qui ne passent pas par la production

- **Constat** : plusieurs contrôles exercent une copie, qu'aucun `tsc` ne
  tient à jour.
  - La construction parallèle a deux coquilles autour de `construireMoitie`,
    chacune avec son relais de progression : `src/workers/buildHalf.worker.ts`
    et `scripts/lib/build-half-worker.ts`.
  - `tests/rune-optim-onstage.test.ts` garde sa propre copie du générateur
    de pool, identique à `scripts/lib/randomPool.ts`.
  - `scripts/monster-search-rank-diag.ts` prend l'apport d'artéfact de la
    paire portée, pas les bornes de la production : il mesure un moteur
    plus contraint.
- **Idée** : un corps neutre et deux coquilles pour la construction, comme
  pour l'appariement
  ([03-developpeur/optimizer/moteur/parallelisation.md § Coquilles et lanceurs](../03-developpeur/optimizer/moteur/parallelisation.md#coquilles-et-lanceurs)) ;
  migrer le générateur du test, sans changer son tirage ; brancher le script de rang sur
  `artifactBounds` avant de lui faire produire une mesure.
- **Bloque** : des changements de code, jamais faits.

### Oracle exhaustif du quasi-succès

- **Constat** : un scénario dérivé à la main
  ([03-developpeur/optimizer/ § Vérification des diagnostics](../03-developpeur/optimizer/))
  et, sur deux scénarios, l'oracle de `tests/rune-optim-auras-coupes.test.ts`
  vérifient les valeurs `actual` du quasi-succès, global et par condition,
  pour la paire retenue. Rien ne vérifie que cette paire est la PLUS
  PROCHE de toutes.
- **Idée** : balayer toutes les paires d'un petit pool, sans borne
  optimiste, et vérifier que le quasi-succès que `pairBuckets` retient
  est bien la plus proche, globalement et par condition.
- **Bloque** : jamais construit ; le pool doit exercer le test conjoint,
  que les replis rapides court-circuitent sur un pool trop simple.

### Harnais : défauts connus

- **Constat** : décrits dans
  [02-app/optimizer/limites-connues.md § Harnais de diagnostic](../02-app/optimizer/limites-connues.md#harnais-de-diagnostic) et
  [03-developpeur/optimizer/moteur/diagnostics.md § Rendu du quasi-succès — écran, harnais, CLI](../03-developpeur/optimizer/moteur/diagnostics.md#rendu-du-quasi-succès--écran-harnais-cli).
  - `--cas` ignore `--profil` sans le dire
    (`scripts/diagnostic-harness.ts`).
  - Le palier 1 annonce `combosOrderMode` « relevance (défaut) »
    (`scripts/lib/diagnosticConfig.ts`), quand `buildBuckets` prend
    `'objective'`.
  - Aucun profil de `scripts/lib/diagnosticProfils.ts` ne porte
    d'objectif : le différentiel ne compare aucun ordre d'énumération.
  - Trois scripts conservés ne reproduisent plus leur référence
    ([03-developpeur/optimizer/harnais/scripts.md § Les scripts voisins](../03-developpeur/optimizer/harnais/scripts.md#les-scripts-voisins)).
  - Le harnais et le CLI rendent le score brut du quasi-succès
    (`candidateMetricTotal`), l'écran la moyenne par rune.
- **Idée** : refuser `--cas` avec `--profil` ; corriger le libellé ; un
  profil qui porte un objectif ; recalibrer ou retirer les trois scripts
  ([03-developpeur/optimizer/harnais/scripts.md § Garder ou retirer un script de diagnostic](../03-developpeur/optimizer/harnais/scripts.md#garder-ou-retirer-un-script-de-diagnostic)) ;
  le score à l'échelle de l'écran.
- **Bloque** : des changements de code, jamais faits.
