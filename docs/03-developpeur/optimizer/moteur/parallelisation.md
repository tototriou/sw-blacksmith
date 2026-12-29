# Parallélisation de l'appariement et Worker de résolution

Voir aussi : pipeline.md, ../../../02-app/optimizer/ (feat-interruption.md), ../harnais/mode-d-emploi.md, ../verification/README.md, artefacts.md, ../invariants/README.md.

Deux usages des Workers suivent le même patron : un corps neutre, qui porte
toute la logique et ne connaît aucune plateforme, et une coquille par
plateforme, qui ne fait que brancher la messagerie. L'appariement parallèle
répartit l'appariement d'une grosse recherche sur plusieurs fils ; le Worker
de résolution sort du fil de l'écran la résolution de l'équipement des
builds trouvés. Leur place dans une recherche :
[pipeline.md § Appariement parallèle](pipeline.md) et
[pipeline.md § Worker de résolution](pipeline.md). Pourquoi un nombre de
Workers qui suit la machine et l'ordre séquentiel rendu en parallèle :
[ADR](../../../04-decisions/adr/appariement-par-seuils-exacts.md). Les contraintes à ne pas
casser : [../invariants/workers.md](../invariants/workers.md).

| Fichier | Rôle | Plateforme |
| --- | --- | --- |
| `src/workers/parallelPairing.ts` | le seuil du régime, la règle du nombre de Workers (`nombreDeTravailleurs`), le choix du régime (`regimeAppariement`) | neutre |
| `src/lib/appariementRapideParallele.ts` | coordinateur : plan des morceaux, distribution à la demande, fusion dans l'ordre, progression, arrêt (`apparierRapideEnParallele`) | neutre |
| `src/lib/travailleurAppariement.ts` | ce que fait un Worker d'appariement : `servirAppariement` (messages, tranches de `TRANCHE_MS`, arrêt), `MessageVersTravailleur` | neutre |
| `src/lib/cession.ts` | `cederLaMain` : la cession entre deux tranches, par message de canal (repli `setTimeout(0)`) | neutre |
| `src/lib/appariementRapide.ts` | corps d'un morceau (`initialiserTravailleur`, `parcourirMorceau` ; `traiterMorceau`, le même d'un bloc, pour les tests), le noyau, les types du protocole | neutre |
| `src/workers/runeBuildOptim.worker.ts` | choix du régime, lanceur `lancerTravailleurNavigateur`, arrêt et erreur | navigateur |
| `src/workers/pairingDriver.ts` | `lancerAppariement`, commun à l'écran et aux outils : pilotage compact et crédits vers le propriétaire | neutre |
| `src/workers/appariementRapide.worker.ts` | coquille d'un Worker d'appariement | navigateur |
| `scripts/lib/appariementRapideNode.ts` | lanceur `lancerTravailleurNode`, paquet `assurerBundleAppariementRapide` | Node |
| `scripts/lib/appariement-rapide-worker.ts` | coquille d'un Worker d'appariement | Node (`worker_threads`) |
| `src/workers/resolutionBody.ts` | corps de résolution (`CorpsResolution`), entrées et protocole | neutre |
| `src/workers/resolution.worker.ts` | coquille de résolution | navigateur |
| `src/workers/resolutionDistante.ts` | côté écran : quoi envoyer, annuler, écrire (`ResolutionDistante`) | neutre |

## Choix du régime

Les moitiés construites, le Worker principal analyse une fois l'espace
(`analyserEspace`, [pipeline.md § Choix du régime](pipeline.md)) : il
compare l'espace exact à parcourir, le `total` du relevé des lignes
(`totalPairCount` pour les compartiments objets des outils), au seuil
`PARALLEL_PAIRING_THRESHOLD` (100 000 000 paires), et vérifie le contrat
numérique du noyau en l'encodant (`verifierEtEncoder`) : `regimeAppariement` rend le
parallèle à partir du seuil, contrat tenu ; sinon le séquentiel, dans ce
Worker. Hors contrat (une valeur non entière, un dépassement), le séquentiel
parcourt les colonnes sans saut (`apparierSansSauts`) ; un traceur de
diagnostic demande `pairBuckets`. Ces générateurs rendent la main ;
le coordinateur parallèle, lui, n'a aucun repli et refuse un
appariement hors contrat. Ni le mode exhaustif, ni le filet de temps, ni le
plafond de candidats n'entrent dans le choix. La construction des moitiés,
elle, se fait toujours dans des Workers, un par moitié et par préréglage
construit, quelle que soit la taille du cas ; un préréglage dont le tri des
demi-builds utiles donne les compartiments n'est pas construit
([pipeline.md § Construction des moitiés](pipeline.md)).

Le nombre de Workers est DÉRIVÉ de la machine, par une seule règle pour les
deux plateformes : `nombreDeTravailleurs(concurrence, coeursPhysiques)` =
les cœurs physiques moins `COEURS_LAISSES` (2), au moins `TRAVAILLEURS_MIN`
(2), au plus `TRAVAILLEURS_MAX` (8). Sans cœurs physiques connus
(`coeursPhysiques` à `null`), ils valent la moitié des fils logiques :
`floor(concurrence / 2) − 2`, mêmes bornes ; ni l'un ni l'autre connu,
`TRAVAILLEURS_PAR_DEFAUT` (4). La concurrence se lit dans
`navigator.hardwareConcurrency` au navigateur, dans
`os.availableParallelism()` sous Node. Les cœurs physiques, seule
l'application de bureau les connaît : son processus principal les lit
([bureau/ § Les cœurs physiques](../../../02-app/bureau/README.md)), la
page les passe dans la demande au Worker de recherche
(`DemandeDeRecherche.coeursPhysiques`, posé par `useBuildOptimSearch`),
qui n'a pas accès au pont ; le site et les outils Node passent `null`. Sur
la machine de mesure (8 cœurs, 16 fils) : 6 Workers, par l'une ou l'autre
voie.

- La moitié des fils logiques vaut le nombre de cœurs physiques sur une
  machine à deux fils par cœur. Une machine sans deux fils par cœur
  (processeurs ARM, Apple) reçoit donc, sans ses cœurs physiques, moins de
  Workers que de cœurs : non mesuré.
- Deux cœurs laissés, mesuré sur 8 cœurs et 16 fils. Au calme, 6 Workers
  vont aussi vite que 8 sur la plus lourde recherche (20 milliards de
  paires, 3,9 s contre 3,8 s) et plus vite sur une autre (10 milliards,
  7,1 s contre 8,1 s). Avec 4 ou 8 fils occupés par d'autres tâches, 6 et 8
  Workers restent proches (8 devant de 4 à 6 % sur la première, 6 devant
  de 4 à 5 % sur la seconde), mais ce que la recherche prend à ces tâches croît avec le
  nombre de Workers : avec 8 fils occupés, leur débit baisse de 8 % à 6
  Workers et de 13 % à 8, par rapport à 2 Workers.
- Sous la seconde, le lancement, la copie des compartiments et la
  préparation par Worker dominent : 2 Workers y battent 8 de 27 % (0,14 à
  0,23 s). Aucune règle propre aux petits espaces n'en est tirée (décision).
- Au moins 2 : une machine de moins de 8 fils n'est pas mesurée.
- Au plus 8 : au-delà rien n'est mesuré, et chaque Worker reçoit sa copie
  des compartiments et refait la préparation ; la mémoire croît avec leur
  nombre.
- Sur un petit espace, démarrer et alimenter les fils coûte plus que le
  calcul gagné. Le seuil a été placé, pour l'appariement par `pairBuckets`,
  entre une zone où le parallèle perdait et une zone où il gagnait, sans
  mesure fine entre les deux ; il n'est pas remesuré pour le noyau.
- L'appariement ne tourne pas sur GPU : sa chaîne de filtres à sortie
  anticipée fait diverger les fils, et WebGPU n'est pas disponible partout ;
  le CPU suffit aux plus gros cas mesurés.

## Répartition et partage du plafond

`apparierRapideEnParallele` (`src/lib/appariementRapideParallele.ts`)
découpe le travail en LIGNES, jamais en compartiments : une ligne est une
combinaison A ouverte face à un compartiment B ouvert, avec les prédicats de
`pairBuckets` (`satisfiesSets`, jokers, `bucketPairFeasibleMin`,
`comboAFeasible`) et dans son ordre de parcours.

- `planifierMorceaux` groupe les lignes, dans cet ordre, en MORCEAUX
  contigus d'au moins `cible = max(TAILLE_MIN_MORCEAU, totalPairs /
  (travailleurs × MORCEAUX_PAR_TRAVAILLEUR))` paires (2 000 000 et 64) :
  plus fins que les compartiments : une répartition par compartiments entre
  quatre fils peut laisser à l'un d'eux jusqu'à 63 % des paires (mesuré sur
  une recette réelle). Chaque morceau connaît sa position de départ
  globale (`offset`). Le plan se découpe sur le relevé des lignes que
  l'appelant a fait pour choisir le régime (`OptionsParallele.espace`) :
  aucun prédicat n'est réévalué, et les drapeaux d'un morceau sont une copie
  de la tranche du relevé qui couvre ses segments. La somme des tailles vaut
  `totalPairs`, que l'appelant a calculé pour choisir le régime ; un plan
  qui s'en écarte lève une erreur. Sans `espace` (tests, outils), le
  coordinateur fait lui-même le relevé, le contrat et l'encodage.
- Chaque Worker reçoit UNE fois, à son lancement (`InitTravailleur`), les
  paramètres de la recherche tels quels, l'instant de départ global et sa
  propre jeu de colonnes (l'encodage de `verifierEtEncoder`, repris de l'appelant),
  dont les tampons sont TRANSFÉRÉS : rien n'est partagé en mémoire. Les
  premiers Workers reçoivent une copie indépendante ; le dernier reçoit
  l'encodage original, que le coordinateur ne lit plus après le plan.
- Les morceaux partent ensuite à la demande, `EN_VOL_PAR_TRAVAILLEUR` (2)
  en vol par Worker : le suivant attend déjà quand l'un se termine, et un
  Worker rapide en prend davantage. Leur distribution ne dépend pas de
  l'ordre de fusion ; la réception de chaque producteur (quatre blocs pleins
  de lignes, seize messages) borne les retours en attente. Un morceau voyage avec ses segments de lignes
  et le verdict de `comboAFeasible` de chacune.
- Le plafond de candidats est GLOBAL : aucune part par Worker. Un morceau
  s'arrête de lui-même dès qu'il a `maxCollected` candidats (la fusion
  aurait de toute façon coupé avant), et la fusion coupe au
  `maxCollected`-ième dans l'ordre séquentiel. Dès que la fusion est
  terminée (plafond, arrêt déterministe), le coordinateur envoie `arret` à
  chaque Worker : les morceaux encore en vol, dont rien ne serait fusionné,
  rendent la main à leur ligne suivante au lieu d'aller au bout. Sans cet
  arrêt, une recherche coupée au plafond attendait la fin de ces morceaux
  (une dizaine en vol, jusqu'à plusieurs secondes chacun sur une recherche
  au préréglage Extrême) pour les jeter. Au-delà du plafond
  (`auDelaDuPlafond`, l'écran), `maxCollected` vaut l'infini : la fusion ne
  coupe plus, et le consommateur du flux garde les meilleurs
  ([pipeline.md § Au-delà du plafond, les meilleurs selon l'objectif](pipeline.md#au-delà-du-plafond-les-meilleurs-selon-lobjectif)).
- Au-delà du plafond, le seuil de la sélection du consommateur
  (`OptionsParallele.seuil`) part à tous les Workers à chaque montée
  (`PoigneeTravailleur.relever`, message `{ type: 'seuil' }`), avant la
  distribution des morceaux suivants. Un Worker le lit entre deux tranches,
  comme l'arrêt, et chaque ligne le relit : les paires dont la note ne peut
  pas le dépasser sont sautées
  ([pipeline.md § Le seuil de la sélection, renvoyé à l'appariement](pipeline.md#le-seuil-de-la-sélection-renvoyé-à-lappariement)).
  Un lanceur sans `relever` ne saute rien : même résultat, sans le gain.

Ce que le plafond global change :

- Le parallèle rend EXACTEMENT le résultat du séquentiel, non tronqué ou
  coupé par le plafond : mêmes candidats dans le même ordre, mêmes paires
  traitées, même quasi-succès, quel que soit le nombre de Workers. Sous un
  seuil de sélection (au-delà du plafond), ce qui est transmis dépend du
  moment où chaque Worker le reçoit ; les builds que la sélection garde,
  eux, sont ceux du séquentiel, dans le même ordre.
- Le filet de temps et l'arrêt manuel le font différer, de la même façon :
  chaque morceau déjà parti revient et se fusionne, coupé ou non
  (§ Fusion des résultats). Le résultat est une SOUS-SUITE des candidats du
  séquentiel non tronqué, qui en est le préfixe exact jusqu'au premier
  morceau coupé, celui-ci compris ; les morceaux suivants, achevés avant
  d'avoir reçu l'arrêt, y ajoutent leurs candidats, si bien que des
  candidats du séquentiel manquent entre deux morceaux. Rien de ce qui a
  été parcouru n'est perdu, et le parallèle peut rendre davantage que le
  séquentiel coupé au même instant ; ce n'est pas un préfixe.
- Ne pas donner à chaque Worker une part fixe du plafond : un Worker arrêté
  sur sa part laisserait le reste de son travail non visité, et les
  candidats gardés dépendraient du découpage.

## Le corps d'un Worker

`servirAppariement` (`src/lib/travailleurAppariement.ts`) reçoit les
messages d'un Worker et rend un résultat par morceau ; il appelle
`initialiserTravailleur(init)` puis parcourt chaque morceau par
`parcourirMorceau(contexte, morceau)` (`src/lib/appariementRapide.ts`).
Aucun contact avec la plateforme.

L'initialisation contient seulement les colonnes lues : pour A et B,
début de chaque compartiment, trois identifiants par demi-build, valeurs
plates des contraintes, pourcentages des seules contraintes PV/ATQ/DEF
et leur index ; pour B aussi `W`, tri, permutation, début des blocs,
minimum et maximum par bloc, dans l'ordre d'origine et dans l'ordre trié
de chaque stat. Aucun score de rétention, contribution non
contrainte, compte de set ni potentiel ne traverse ce message. Les
identifiants permettent de retrouver les runes complètes dans le pool
préparé du Worker, pour la validation et son repli de référence.

1. `initialiserTravailleur` refait la préparation, `prepareSearch(params)` :
   une `PreparedSearch` porte des fonctions (`totalOf`), que le clonage ne
   transporte pas. Sur les mêmes paramètres, la préparation du Worker
   retrouve le pool du Worker principal ; elle lève si elle rend `null`, ou
   si les stats contraintes diffèrent de celles des compartiments reçus. Ne
   pas transmettre aux Workers le pool que le Worker principal a préparé
   pour leur épargner ce travail : ce champ de plus devrait suivre tous les
   constructeurs du message (skill `optimizer-field-propagation`).
2. Il remplace `prepared.startedAt`, que sa propre préparation vient de
   poser, par l'instant de départ global, AVANT tout usage du filet de
   temps. Sans ce remplacement, le filet `maxMs` repartirait de la fin de la
   construction des moitiés au lieu du lancement de la recherche.
3. `parcourirMorceau` apparie les lignes du morceau par le noyau
   ([pipeline.md § Appariement séquentiel](pipeline.md)), et rend ses
   candidats en colonnes avec leur position globale, les améliorations successives de
   son quasi-succès, ses paires traitées et visitées (et, pour chaque
   candidat, les visitées jusqu'à lui), et son issue (`IssueMorceau`) :
   `complet`, `temps`, `plafond`, `limite` (l'arrêt déterministe des tests
   et du banc) ou `arret`. Le temps se teste à chaque ligne
   et à chaque point de passage (`CHECKPOINT_EVERY` paires
   TRAITÉES) qu'une ligne franchit, sautée ou non : une suite de lignes
   entièrement sautées ne le contourne pas. Coupé par le temps à un point de
   passage franchi pendant un saut, le morceau compte ses paires traitées
   jusqu'à ce point.
4. `parcourirMorceau` est un générateur qui rend la main après chaque
   ligne. `servirAppariement` le pilote par TRANCHES de `TRANCHE_MS`
   (100 ms) : entre deux tranches, il rend la main à la boucle d'événements
   du Worker (`cederLaMain` : un message de canal, `setTimeout(0)` si `MessageChannel`
   manque ; jamais des `setTimeout` enchaînés, que Chromium ramène à 4 ms dès le
   6ᵉ niveau : mesuré dans Chromium, ~3,6 % du temps d'un Worker d'appariement), qui lit les messages arrivés entre-temps.
   Une tranche court d'un morceau au SUIVANT : son chrono ne repart
   qu'après avoir rendu la main, jamais à l'entrée d'un morceau, et le temps
   se teste avant chaque ligne, la première d'un morceau comprise ; un
   message est donc lu au plus `TRANCHE_MS` plus une ligne après son
   arrivée, même quand des morceaux s'enchaînent. Le test est synchrone :
   rien n'est attendu par ligne, seulement pour rendre la main.
   Avant de rendre la main au milieu d'un morceau, il signale l'avancement
   de ce morceau (`{ type: 'avancement', id, traitees }` : ses paires
   traitées à la dernière ligne achevée, que `parcourirMorceau` lui
   tient à jour), s'il a changé depuis le précédent : au plus un par tranche
   et par Worker, avant le bilan du morceau, hors des crédits, sans
   candidat. Il ne sert qu'à l'affichage (§ Orchestration et progression).
   Un `{ type: 'arret' }` reçu arrête le morceau en cours à la ligne
   suivante, rendu avec ce qu'il a trouvé (issue `arret`), et chaque
   morceau qui attendait est rendu aussitôt, vide (`resultatVide`). Un
   `{ type: 'seuil', valeur }` monte le seuil de la sélection du contexte
   (`ContexteTravailleur.seuil`), qui vaut dès la ligne suivante ; une
   valeur qui ne le dépasse pas est ignorée. Un
   morceau d'un bloc, sans arrêt manuel (`traiterMorceau`), sert aux tests.

Un morceau n'a aucune borne propre au parallèle : il s'arrête sur le filet
de temps global, sur le plafond de candidats, sur l'arrêt manuel ou à sa
fin. Aucun plafond de paires.

La sortie objet est une adaptation explicite pour les outils. En colonnes,
le générateur rend aussi un état `suite` à chaque bloc plein, sans changer
le point où il lit l'arrêt manuel. `servirAppariement` attend un message
`credit` après chaque envoi, terminal compris ; les coquilles transfèrent
les tampons des candidats, des positions et des visites. Les messages sont
lus pendant cette attente aussi ; après acquittement, le même filet global
et les mêmes points de passage restent applicables.

## Coquilles et lanceurs

Seul le lancement d'un Worker dépend de la plateforme.
`apparierRapideEnParallele` reçoit un lanceur (`LancerTravailleur`) qui
démarre un Worker avec son initialisation et ses tampons à transférer, et
rend une poignée (`PoigneeTravailleur`) : `envoyer` un morceau,
`surMessage`, `surAvancement`, `surErreur`, `arreter`, `terminer`.
`surAvancement` est facultatif : les Workers simulés des tests n'en ont pas,
et la progression affichée n'avance alors qu'avec les morceaux reçus.

| | Navigateur | Node |
| --- | --- | --- |
| Coquille | `src/workers/appariementRapide.worker.ts` | `scripts/lib/appariement-rapide-worker.ts` |
| Lanceur | `lancerTravailleurNavigateur` (`runeBuildOptim.worker.ts`) | `lancerTravailleurNode` (`scripts/lib/appariementRapideNode.ts`) |
| Initialisation | `new Worker(new URL('./appariementRapide.worker.ts', import.meta.url), { type: 'module' })`, puis un message `{ type: 'init', init }`, tampons transférés | `new Worker(chemin du paquet, { workerData: init, transferList })` : l'initialisation arrive à la construction |
| Morceaux | un message par morceau, un résultat par morceau | idem |
| Avancement | message `{ type: 'avancement', id, traitees }`, aiguillé vers `surAvancement`, jamais vers `surMessage` | idem |
| Arrêt manuel | message `{ type: 'arret' }` | idem |
| Fin | `terminate()` | message `{ type: 'fin' }` : le serveur s'arrête, puis le fil ferme son port et sort de lui-même |
| Erreur | `onerror`, `onmessageerror` | événement `error`, sortie de code non nul |

- Les deux coquilles ne portent aucune logique : elles passent chaque
  message reçu au même `servirAppariement` et postent ce qu'il rend ; une
  exception du serveur est relancée hors de sa promesse, pour atteindre
  `onerror` (navigateur) ou l'événement `error` (Node). Les types du
  protocole (`InitTravailleur`, `Morceau`, `ResultatMorceau`, `AvancementMorceau`) vivent dans
  `appariementRapide.ts`, `MessageVersTravailleur` dans
  `travailleurAppariement.ts` ; les deux coquilles les importent de là,
  jamais l'une de l'autre.
- Un Worker ne lit aucun message pendant qu'il calcule : c'est pourquoi il
  travaille par tranches (§ Le corps d'un Worker). Sans elles, l'arrêt
  manuel attendrait la fin de chaque morceau en cours, et des morceaux en
  attente derrière lui.
- Côté Node, un `worker_threads` exécute du JavaScript :
  `assurerBundleAppariementRapide` assemble la coquille par esbuild en un
  `.cjs`, une fois par processus, dans un dossier temporaire, et tous les
  Workers le réutilisent ; le temps d'assemblage n'entre jamais dans une
  mesure d'appariement. La fin passe par un message plutôt que par
  `terminate()` : terminer un fil pendant le transfert initial a fait
  planter Node.

## Code commun aux deux plateformes

La construction Node du harnais suit aussi le chemin en colonnes :
`scripts/lib/build-half-worker.ts` appelle `construireMoitieTypee`, puis
transfère les tampons de `tamponsDesDemiBuilds` au parent.
`scripts/lib/buildHalvesNode.ts` réunit les rétentions par
`construireMoitiesEmboiteesTypees`, sans `HalfCombo` intermédiaire.
L'adaptation objet est explicite pour les consommateurs d'outillage
(`construireMoitiesObjetsEnParallele`) et pour les diagnostics de suivi.

- `parallelPairing.ts`, `appariementRapideParallele.ts`,
  `travailleurAppariement.ts` et `appariementRapide.ts` n'importent jamais `worker_threads`, ni `self`, ni
  `postMessage`, ni le `Worker` du DOM : Vite tenterait de résoudre du code
  Node dans le paquet du navigateur (construction en échec, ou polyfill
  embarqué). La plateforme arrive donc par injection (le lanceur, les
  rappels `surControle` et `surProgression`) : ne pas la remplacer par un
  test `if (isNode)`, qui ferait référencer les deux plateformes au module
  neutre.
- `PARALLEL_PAIRING_THRESHOLD` et `nombreDeTravailleurs` vivent dans
  `parallelPairing.ts`, importable depuis Node : un outil Node les lit et
  leur passe sa propre concurrence (`os.availableParallelism()`, cœurs
  physiques à `null` : la règle du site), il ne les recode jamais, sinon il
  cesse de reproduire le régime que la production choisirait.
- L'écran, le CLI, le harnais et les bancs passent par `lancerAppariement`
  (`pairingDriver.ts`) : `apparierRapide` piloté par `drivePairing` en
  séquentiel, `apparierRapideEnParallele` en parallèle, mêmes colonnes,
  distribution et crédits. L'adaptateur Node `apparierNode` injecte
  `lancerTravailleurNode` et un récepteur sans aperçu ; il ne matérialise
  les objets qu'après le scellement. Le harnais suit ce même chemin
  ([../harnais/mode-d-emploi.md § Régime d'appariement : le seuil de la production](../harnais/mode-d-emploi.md)).
  Apparier par une copie du corps mesure un comportement qui n'existe pas.
  `scripts/lib/pairing-worker.ts`, un autre fil Node du dépôt, apparie par
  `pairBuckets`, la référence : un prototype de débit, pas la production.
- L'injection coûte un message par morceau, quelques centaines par
  recherche, jamais un appel par paire : la boucle du noyau reste dans le
  corps du Worker.

## Orchestration et progression

`apparierRapideEnParallele(options)` (`src/lib/appariementRapideParallele.ts`) :

1. rappelle `surControle` avec l'arrêt manuel, avant tout travail, pour que
   l'appelant l'inscrive dans son registre d'arrêt (`arreterAppariement`
   dans `runeBuildOptim.worker.ts`) : le module neutre ne connaît pas ce
   registre ;
2. vérifie le contrat numérique sur les colonnes de construction (ou les
   objets d'un outil), projette les contraintes, planifie les
   morceaux, lance `min(travailleurs, morceaux)` Workers, puis distribue ;
3. à chaque bloc reçu, le met en file dans son morceau et rend le crédit
   dès réception tant que la fenêtre du producteur a une place libre ;
   une pompe unique fusionne ce qui suit le préfixe déjà fusionné
   (§ Fusion des résultats) et rappelle `surProgression(traitees,
   candidats, avancement)` : les paires traitées et les colonnes des candidats
   FUSIONNÉS, dans l'ordre séquentiel — les comptes du résultat, dont la
   dernière progression est l'état final —, et l'avancement à AFFICHER.
   Celui-ci compte les paires parcourues par tous les morceaux, fusionnés
   ou non : pour chacun, le plus grand compte connu, bloc, bilan ou
   avancement d'un morceau en cours (§ Le corps d'un Worker). La fusion,
   elle, attend le morceau de tête : `traitees` restait figé tant qu'un
   morceau lent était en tête, puis sautait de tous les morceaux reçus
   derrière lui (relevé sur une recherche au préréglage Extrême, 116 G
   paires, six Workers : 72 valeurs distinctes sur 186 messages, un saut de
   38 morceaux ; avec l'avancement, 186 valeurs distinctes, un saut d'au
   plus 9 morceaux). Un avancement réveille la pompe comme une réception,
   pour être publié. L'avancement ne recule jamais, vaut au moins
   `traitees` et au plus `totalPairs`, et finit à `traitees` sur une
   recherche menée au bout ou coupée par le temps ou l'arrêt manuel ; la
   fusion terminée (plafond, arrêt déterministe), il reste figé, et peut
   alors dépasser les paires traitées du résultat. Rien ne se décide
   dessus : coupe, plafond et `explored` du résultat lisent `traitees`.
   Le Worker principal affiche l'avancement (`explored` du message de
   progression, et son `pct`) ; les outils (`observer`) lisent les paires
   traitées. Le Worker principal transmet ces
   blocs puis les retire ; le crédit du producteur est indépendant de cette
   publication. La transmission admet jusqu'à seize
   blocs sans attendre la page ; seul le remplissage de cette fenêtre
   impose une contre-pression. Les messages de progression sont espacés
   (au plus un par `PROGRESS_THROTTLE_MS`), avec `totalPairs` et le
   pourcentage (`estimatePct`) :
   [02-app/optimizer/feat-interruption.md § Barre de progression](../../../02-app/optimizer/feat-interruption.md#barre-de-progression).
   L'aperçu est ainsi toujours un préfixe du résultat final ;
4. termine tous les Workers, puis rend le résultat (`ResultatParallele`,
   que `enResultatDeRecherche` réduit au `SearchResult` : `explored` = paires
   traitées, aucun compteur propre au noyau).

## Fusion des résultats

Sur le chemin compact, chaque morceau rend des blocs intermédiaires puis
un bilan terminal. Un bloc contient au plus 4 096 candidats, les positions
globales de coupe et les visites cumulées ; les améliorations du quasi-succès
voyagent avec le même préfixe. La fusion conserve le même morceau courant
jusqu'à son bilan, et coupe avant toute émission au candidat du plafond.

Un Worker attend l'acquittement de son bloc avant de produire le suivant.
Le coordinateur réserve à chaque Worker une réception comptée en LIGNES de
candidats, `LIGNES_EN_ATTENTE_PAR_TRAVAILLEUR` (quatre blocs pleins,
16 384 lignes), et au plus `MESSAGES_EN_ATTENTE_PAR_TRAVAILLEUR` (16)
messages reçus non fusionnés, bilans vides compris ; un message compte
pour ses lignes, au plus un bloc plein (le chemin compact n'en envoie
jamais davantage). Il acquitte dès la
réception, avant toute fusion, tant que la réception de ce producteur
garde la place d'un bloc plein de plus et retient moins de seize messages :
la borne vaut donc aussi pour le message que le crédit autorise. Sinon le
crédit attend la libération d'une place : seule la saturation de cette
fenêtre impose une contre-pression. Quatre blocs `suite` pleins la
saturent, comme avant ; des bilans courts, non. Compter les places en
messages laissait quatre petits bilans bloquer un Worker derrière un
morceau de tête lent : compté sur de vrais Workers, sur une recette réelle
aux préréglages Moyen et Extrême, ce crédit différé faisait 91 % et 83 % de
l'inactivité des six Workers, sans aucun bloc `suite` dans les places
retenues. Les places
d'un autre producteur ne peuvent pas la consommer ; le morceau de tête
peut donc toujours avancer. Les files sont des FIFO par morceau et la
fusion ne passe au suivant qu'après le bilan terminal, même lorsque
plusieurs blocs `suite` sont déjà reçus.

La pompe de fusion est unique et les réveils sont regroupés : pas de
promesse conservant chaque réponse après son adoption. Une publication
adopte au plus W blocs, où W est le nombre de Workers ; la pompe recommence
si le préfixe reçu permet encore d'avancer. En compact, la distribution
garde deux morceaux en vol par Worker, sans attendre la fusion des morceaux
terminés ; la réception de chaque producteur borne aussi leurs bilans en
attente. Au plus 18W morceaux distribués ne sont pas encore fusionnés
(16W bilans reçus, 2W morceaux en vol). Cette distribution est unique pour
l'écran et les outils ; aucun chemin objet parallèle ne la remplace.
L'attente cède la main aux messages et
compte dans le filet global. L'arrêt coopératif draine les blocs et bilans
des morceaux déjà partis, puis la fusion ou le rejet rend toute place.

Les crédits de la page sont distincts de ceux des producteurs.
`EmetteurCandidats` transfère au plus `BLOCS_EN_VOL_VERS_PAGE` (16) blocs
sans acquittement : 7,5 Mio de colonnes au maximum, ajustées aux lignes
réelles. Il attend seulement à saturation de cette fenêtre, puis au
scellement pour que tous les blocs soient reçus. Une page complètement
arrêtée impose donc encore une contre-pression ; aucune file illimitée ne
la masque. Avec W Workers, la collecte compacte en transit occupe au plus
16 + 5W blocs de colonnes : seize vers la page, W dans la publication
courante et, en lignes, 4W blocs chez les producteurs ou reçus en attente
de fusion. Les
colonnes transférées restent ajustées aux lignes ; les positions et visites
reçues occupent au plus `4W × 4096 × 16` octets, hors publication courante.
La réception bornée limite l'anticipation sans allouer un morceau entier.
Cette borne décrit le chemin de production, qui retire chaque publication ;
elle exclut les candidats déjà reçus par la page, qui constituent le
résultat, les positions de coupe et les métadonnées des morceaux.

- Dans l'ORDRE DES MORCEAUX, donc dans l'ordre séquentiel : chaque morceau
  rendu attend que ses prédécesseurs le soient, puis ses candidats se
  concatènent, coupés au `maxCollected`-ième.
- Les paires traitées et visitées décrivent le même périmètre : la somme
  de celles des morceaux fusionnés, celles du morceau du `maxCollected`-ième
  candidat comptées jusqu'à lui (sa position, les visitées jusqu'à lui) ;
  `sautees` en est la différence, jamais négative. Sous le plafond comme à
  l'arrêt déterministe, les trois valent celles du noyau séquentiel.
- Quasi-succès : chaque morceau rend les AMÉLIORATIONS successives de son
  propre état, avec leur position ; la fusion les rejoue dans l'ordre avec
  la règle de production (remplacé seulement si strictement meilleur, la
  première vue à égalité). Une tentative qui n'améliore pas son morceau ne
  peut pas améliorer l'état global : le rejeu redonne l'état séquentiel
  exact.
- Motif (`ResultatParallele.motif`) : `maxCollected` (le plafond, global),
  `maxMs` (un morceau coupé par le temps, ou plus rien de distribué une fois
  le filet dépassé), `manuel` (l'arrêt manuel), `erreur` (un Worker a
  échoué, § Arrêt, erreur et nettoyage) ; `arret` est l'arrêt
  déterministe à un nombre de paires donné, réservé aux tests et au banc. Le
  motif ne voyage pas dans le `SearchResult` : l'ordre étant séquentiel et
  le plafond global, il se déduit du plafond comme en séquentiel
  ([../harnais/mode-d-emploi.md § Complétude : jamais un « 0 candidat » nu](../harnais/mode-d-emploi.md)).
  L'écran ne lit que `truncated`.
- Le filet de temps et l'arrêt manuel n'arrêtent que la DISTRIBUTION :
  chaque morceau déjà parti revient (coupé ou non) et se fusionne, dans
  l'ordre, jusqu'au plafond global. Un morceau coupé (par le temps ou par
  l'arrêt) n'empêche donc pas de fusionner ceux qui le suivent : le
  résultat garde tout ce qui a été trouvé, ses paires traitées sont un
  compte et non une position, et il peut rendre davantage que le
  séquentiel, jamais moins de ce qui a été parcouru. Seuls le plafond et
  l'arrêt déterministe arrêtent la fusion ; ils arrêtent alors aussi les
  morceaux en vol, dont les retours sont drainés et jetés.
- Aucune trace de diagnostic : le noyau ne remplit pas le traceur, et un
  traceur fait sortir l'appariement du contrat numérique (séquentiel, par
  `pairBuckets`).

## Arrêt, erreur et nettoyage

Si une panne arrive pendant une publication asynchrone vers le propriétaire,
le coordinateur attend son achèvement avant de rendre le bilan de panne.
Les messages suivants sont ignorés : le préfixe déjà publié reste celui du
bilan, et son scellement ne précède jamais un transfert en cours.

Un refus de `RecepteurCandidats.recevoir` ou de `sceller` est rattrapé dans
le hook : erreur journalisée, progression effacée, statut `error`, Worker
de recherche terminé avec ses enfants et réponses tardives invalidées.
Un rejet de `posterResultat` est rattrapé à la frontière de messagerie du
Worker principal et devient un message `error` ; une promesse rejetée de
`onmessage` ne déclenche pas à elle seule `onerror` chez son parent.
Le hook termine également le Worker sur ce message. Une relance conserve
le canal coopératif du bouton « Arrêter ».

- Arrêt manuel : le Worker principal reçoit `{ stop: true }` et appelle
  l'arrêt inscrit (`arreterAppariement`). Le coordinateur ne distribue plus
  rien et envoie `arreter` à chaque Worker : celui-ci arrête son morceau en
  cours à la ligne qui suit sa tranche (au plus `TRANCHE_MS`, plus une
  ligne, la tranche courant d'un morceau au suivant), le rend avec ce
  qu'il a trouvé et rend vides ceux qui
  attendaient. Le coordinateur attend ces réponses, fusionne tout ce qui a
  été trouvé et rend un résultat tronqué. Arrêté avant toute
  distribution, il ne lance aucun Worker et rend un résultat vide, tronqué.
  Rien n'est terminé avant d'avoir répondu : « Arrêter » rend tout ce qui a
  été trouvé.
- Arrêt pendant la construction des moitiés :
  [pipeline.md § Interruption](pipeline.md).
- Erreur d'un Worker : le coordinateur cesse de fusionner (un résultat
  arrivé ensuite est ignoré), termine TOUS les Workers (`finally`) : aucun
  ne survit, quelle que soit l'issue. Puis il rejette par
  `ErreurAppariementParallele`, qui porte l'erreur du Worker et l'état
  fusionné jusque-là : les morceaux contigus reçus, comme à l'arrêt, motif
  `erreur`, tronqué. Un rejet plutôt qu'un résultat : un appelant qui ne le
  traite pas (harnais, banc, tests) échoue au lieu de prendre une panne pour
  une recherche coupée. Le Worker principal attrape le rejet, le journalise
  (`console.error`) et poste cet état (`resultatApresErreur`) : l'écran
  garde les candidats déjà montrés, au lieu d'annoncer zéro combinaison
  après les avoir affichés. Une erreur levée avant tout Worker (hors
  contrat, plan incohérent) n'a rien à rendre : résultat vide, tronqué.
  Une erreur reçue une fois la fusion terminée (plafond atteint, arrêt
  déterministe), pendant le retour des morceaux en vol, ne change pas le
  résultat, déjà complet pour sa coupe : l'attente se termine, tous les
  Workers sont terminés, et le résultat est rendu avec son motif, sans
  rejet.
- Au navigateur, le lanceur annule l'événement `error` d'un Worker enfant
  (`preventDefault`, `erreurDeWorkerEnfant`) avant de le remettre au
  coordinateur : non annulé, le
  standard HTML le signale à nouveau dans la portée qui a créé le Worker,
  ici le Worker de recherche, d'où il remonterait au `onerror` du hook
  (statut `error`), en concurrence avec le résultat posté.
- ⚠️ Ne pas retirer ce `try/catch` du Worker principal : un rejet non
  intercepté dans un `self.onmessage` asynchrone n'atteint pas le `onerror`
  du parent. Aucun message n'arriverait, et l'écran resterait « en cours ».

## Worker de résolution

Trois propriétaires de tâches restent distincts : recherche, classement,
résolution. Pourquoi la résolution tourne sur un pool de résolveurs :
[ADR](../../../04-decisions/adr/pool-de-resolveurs.md). La page crée le Worker de classement auprès de la recherche
remontée dans App, puis deux canaux transférés une fois : recherche →
classeur pour chaque lancement ; classeur ↔ résolveur pour la vie du
classeur. La page ne relaie ni les blocs collectés ni les réponses
d'équipement. Les crédits de collecte sont rendus après ingestion ;
le bilan scelle le flux sans réémettre l'aperçu.

### Entrées sérialisables

`contexteResultat` (`src/lib/contexteResultat.ts`) produit une copie
profonde immuable des identités d'import et d'espèce, des paramètres, de la fiche, des inventaires et du
combat. Fonctions, accesseurs et instances de classe sont refusés.
`entreesSerialisables` retire `evaluer` des paramètres de paires ;
`resolutionDuContexte` reconstruit le régime de la vue à partir de ces
données photographiées. `optionsDuContexte` reconstruit les fonctions de
notation. Le CLI et le harnais utilisent ces mêmes producteurs purs.

### Protocole et ordre

`ClassementDistant` (`src/workers/classementDistant.ts`) filtre avant
toute adaptation les schémas, recherches, inventaires, vues, demandes et
révisions publiées. Une ouverture est acquittée avant de lancer la
recherche. Une relance invalide l'ancien gestionnaire de recherche et
l'ancienne génération de classement. Les compteurs de transport sont des
entiers sûrs ; ils ne sont jamais tronqués par une opération binaire.

Les blocs du canal de recherche portent séquence et ordinal de début ;
les colonnes sont scellées et transférées. Une retransmission identique
est acquittée, un contenu différent est refusé. Le scellement vérifie le
dernier numéro et le nombre de lignes. La fusion des morceaux reste
canonique, indépendamment de l'ordre d'arrivée.

`ResolutionDistante` pilote le pool de résolveurs depuis le classeur :
contexte (vers chaque voie vivante), annulations (vers la voie de la
demande), puis demandes prioritaires, chacune vers la voie la moins chargée
(à égalité, la plus petite) ; deux places au plus par voie, annulées
comprises. Tant que la collecte n'est pas scellée, seule la première voie
vivante reçoit des demandes (`activerVoies(1)` à l'ouverture,
`activerVoies(Infinity)` au scellé) : la recherche active la file pendant
l'appariement, et le pool ne prend pas de cœurs à ses Workers. La plus ancienne demande de chaque voie, que son Worker a sans
doute commencée, n'est jamais annulée. Le pool compte
`nombreDeResolveurs(concurrence, coeursPhysiques)` Workers, la règle de
l'appariement : les deux ne se chevauchent que sur la fin de l'appariement,
une seconde au plus, quand la résolution dure ensuite des dizaines de
secondes. Ses canaux partent ensemble au classeur (`portsResolution`) ;
une voie est l'indice de son canal. Le corps `CorpsResolution` reconstruit les entrées
par `entreeResolutionDuBuild`, puis appelle `resoudreEquipementDuBuild`, ou,
pour une demande `confirmer` (confirmation en fond, verdict sans note),
`confirmerEquipementDuBuild` ; les deux natures partagent sa file, dans
l'ordre d'arrivée, et les crédits de la voie, les confirmations ne prenant
que ceux que les résolutions laissent
([pipeline.md § File de résolution](pipeline.md#file-de-résolution)).
Il répond exactement une fois par demande : résultat, confirmation (`confirme`,
sans équipement), annulation ou erreur ; une réponse qui ne correspond pas à
la nature de sa demande est un défaut du protocole, levé.
Le couple contexte/demande et l'identité courante sont vérifiés avant
chaque écriture ; une réponse périmée libère seulement sa place.

### Publication et panne

Une publication est l'instantané de la vue : versions, vue, comptes, page
(vingt cartes au plus, avec leur équipement), reste de la file, incident et
bilan. Elle ne transporte ni candidat ni ordinal par ligne et n'attend aucun
acquittement ; le récepteur vérifie recherche, inventaire, vue, demande et
révision publiée avant de la montrer.
La cadence reste de 400 ms ; dernière attente de page et file réellement
vide forcent la dernière publication, le scellement (bilan) et un geste de
vue (page, tri, mesure) la leur, dès que leur instantané est prêt. Une tâche d'actualisation n'est pas
une fin de file : la décision attend son résultat et tout forçage reste dû.

La panne d'un Worker du pool (`onerror`, réponse illisible) le termine et
retire sa voie (`retirerVoie`) : ses demandes en vol sont oubliées, leurs
crédits rendus, leurs builds repartent sur les autres voies ; une réponse
tardive ne correspond plus à aucune demande. L'incident nomme la voie, la
page n'en porte aucun. Le même Worker peut être signalé deux fois (par le
hook, `onerror`, et par le port du classeur, `onmessageerror`) : la panne
d'une voie déjà retirée est ignorée, jamais prise pour la perte du dernier
Worker. La panne du dernier Worker, ou une réponse `erreur`,
ferme tout le pool. Le classeur garde
les candidats et son cache, recrée les caches de calcul et reprend dans
son propre fil par `CorpsResolution`, une demande par tâche. Une erreur
métier levée également dans ce repli termine la recherche en erreur.
Aucun calcul de résolution ne revient sur la page.

La perte ou la création impossible du classeur utilise le statut
`error` et le message existant de la recherche. Les projections de
compatibilité sont jetées ; aucun résultat n'est reconstitué, aucune
relance n'est automatique. Démonter l'écran laisse le contrôleur vivant ;
détruire l'état applicatif termine les Workers et leurs ports, tout le pool
de résolution compris. Une faute du
classeur après libération ou refus termine aussi ce propriétaire inactif ;
la relance explicite crée un nouveau Worker, sans secours ni relance automatique.

## Vérifier un changement

- Le code commun s'exerce en Node tel quel :
  - `testAppariementParallele` (`tests/appariement-parallele.test.ts`) : la
    règle du nombre de Workers et du régime, puis le coordinateur avec des
    Workers simulés qui rendent leurs morceaux dans le désordre — résultat
    identique au séquentiel, plafond global, progression qui ne recule
    jamais et dont l'aperçu est un préfixe du résultat, arrêt manuel (avant
    et pendant la distribution), filet de temps déjà dépassé, panne d'un
    Worker (rejet porteur de l'état fusionné, rien de fusionné après, tous
    terminés ; `resultatApresErreur` et `erreurDeWorkerEnfant`, que le
    Worker principal appelle), refus hors contrat, et le corps d'un
    Worker qui court sur l'instant global, dont la tranche court d'un
    morceau au suivant (horloge simulée) ;
  - `testAppariementParalleleWorkers` : le même coordinateur sur de VRAIS
    `worker_threads` (`lancerTravailleurNode`) — identique au séquentiel,
    non tronqué et sous petit plafond ; arrêt manuel ;
  - `testAppariementParalleleCoupeWorkers` : sur de vrais `worker_threads`,
    deux morceaux d'au moins 1,5 s chacun (validation de référence), coupés
    EN COURS par le filet de temps puis par l'arrêt manuel, à un quart d'un
    morceau étalonné DANS un Worker (marge ×2 sur la vitesse des Workers) ;
    la précondition « coupé en cours » est vérifiée, jamais supposée. Chacun
    rend le début de ses candidats, et le résultat est une sous-suite du
    séquentiel, préfixe exact jusqu'au premier morceau coupé ; l'horloge n'y
    sert qu'à couper, aucun temps n'est jugé ;
  - `testAppariementParalleleProgressionWorkers` : sur de vrais
    `worker_threads`, deux Workers et huit morceaux allongés par la
    validation de référence ; précondition vérifiée (des avancements de
    morceaux en cours reçus), résultat identique au séquentiel, avancement
    qui ne recule jamais, encadré par les paires traitées et `totalPairs`,
    dernière publication égale aux paires du résultat, et plus de valeurs
    distinctes publiées que par les seules paires fusionnées. Les Workers
    simulés de `testAppariementParallele` vérifient les mêmes bornes, sous
    plafond compris, et que l'affichage devance la fusion quand les
    résultats arrivent dans le désordre ;
  - `testAppariementRapide` (`tests/appariement-rapide.test.ts`) : l'oracle
    du noyau et le différentiel contre `pairBuckets`, morceaux simulés
    compris ;
  - `testAurasPariteRegimes` (`tests/auras-modele.test.ts`) force
    l'appariement parallèle sur de vrais `worker_threads`, sur un petit pool
    sous le seuil (la production y choisirait le séquentiel), et compare ses
    builds, dans l'ordre, à ceux du séquentiel et du CLI ; il vérifie aussi
    qu'un Worker, qui refait la préparation sur les paramètres clonés,
    retrouve le même pool après dominance ;
  - `testAppariementParalleleBranchement` : le harnais, qui orchestre les
    fonctions de production, choisit le parallèle au-delà du seuil, au
    nombre de Workers de la règle pour la machine, et rend exactement les
    candidats et les paires traitées du séquentiel forcé (profil
    `quota-parallele`, coupé par le plafond global) ;
  - hors `npm test`, `scripts/banc-appariement-rapide.ts` compare, sans
    filet de temps, le chemin de production (séquentiel et parallèle, au
    nombre de Workers de la machine) à `pairBuckets` sur les cas de `CASES`
    (`scripts/lib/perfShared.ts`) et sur une recette et un export : non
    tronqué, sous petit plafond, arrêté à un nombre de paires donné.
- Ne jamais simuler séquentiellement, dans un seul processus, ce qui dépend
  de l'horloge ou de la concurrence : le test du temps lit l'horloge. Les
  Workers simulés ne vérifient que des décisions de coordination (ordre de
  fusion, plafond, arrêt), le filet de temps n'y est testé que déjà dépassé.
- La coquille navigateur ne s'exerce qu'au navigateur, à la main, sur une
  recherche au-dessus du seuil : la progression avance (barre, compte de
  candidats) ; « Arrêter » pendant l'appariement rend les candidats déjà
  trouvés, pas zéro, sans blocage ; une recherche menée jusqu'au bout rend
  des résultats ; aucun Worker d'appariement ne survit à la recherche, chemin
  d'erreur compris. Le Worker principal, lui, reste en vie après une
  recherche finie : il n'est terminé que par la recherche suivante ou au
  démontage (`src/hooks/useBuildOptimSearch.ts`), et ses Workers enfants
  avec lui. Pour comparer au navigateur sans outillage : exporter la recette,
  la rejouer sur la version d'avant le changement, comparer les premiers
  résultats.
- Worker de résolution : `testResolutionWorker`
  (`tests/resolution-worker.test.ts`) — corps neutre, entrées clonables,
  résolution par le corps derrière `structuredClone` identique à la
  résolution directe, caches neufs par contexte, une réponse par demande ;
  `testResolutionDistante` (`tests/resolution-distante.test.ts`) — envoi,
  annulation, réponses périmées jamais écrites, repli, publication, une file
  simulée qui remplit le même cache que la résolution directe, et le
  branchement du hook gardé par des contrôles de source. La coquille
  `resolution.worker.ts` est aussi exécutée avec `classement.worker.ts` par
  `testClassementDistantPanne` : vrais ports transférés et panne du résolveur.
- Pool de résolution (`tests/resolution-pool.test.ts`) :
  `testResolutionDistanteVoies` — crédits par voie, contexte sur chaque voie,
  plus ancienne de chaque voie gardée, voie retirée ; puis, sur de VRAIS
  `worker_threads` (coquilles de production), réponses retardées au hasard
  pour mélanger leur ordre d'arrivée : `testResolutionPoolDifferentiel`
  (même cache build par build, même classement et même page que la
  résolution directe, K = 100 avec écartés et « tout vérifier », mêmes
  confirmées en fond sans note),
  `testResolutionPoolPanne` (vrai classeur, un Worker terminé en cours de
  file : ses builds repris, même page, aucun incident sur la page ; le même
  Worker signalé deux fois avec une seule voie saine restante : aucun repli ;
  la perte du dernier Worker : repli complet, même page) et
  `testResolutionPoolAnnulation` (nouvelle recherche pendant que le pool
  calcule : aucune réponse de l'ancienne écrite, chaque crédit rendu) et
  `testResolutionPoolVoiesAvantScelle` (file activée sans scellé : une seule
  voie servie ; au scellé, toutes). `testResolutionPoolGestes` (relance,
  navigation et tri en cours de file) ne compare que des invariants,
  l'ensemble résolu dépendant alors du moment : aucune réponse périmée
  écrite, cache égal à la résolution directe build par build, page égale à
  la composition de ce cache. La confirmation en fond elle-même :
  `testConfirmationEnFond` (pipeline.md § File de résolution). Les tests qui
  attendent la fin de la file l'attendent confirmation comprise
  (`fileFinie` : rien à noter, chaque reçu jugé).
