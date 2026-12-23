# Limites connues

Voir aussi : [03-developpeur/optimizer/moteur/elagages.md](../../03-developpeur/optimizer/moteur/elagages.md), [03-developpeur/optimizer/moteur/diagnostics.md](../../03-developpeur/optimizer/moteur/diagnostics.md), [feat-interruption.md](feat-interruption.md).

Une limite dit ce qui n'est pas garanti, et pourquoi. Ce qui pourrait être
construit pour la lever est une piste, pas une limite, et n'est pas décrit
ici.

## Recherche des runes — le meilleur trouvé, pas l'optimum prouvé

- **Le résultat est le meilleur build trouvé dans le pool retenu**, pas une
  preuve d'optimalité sur l'inventaire entier. Après les élagages sûrs, qui
  ne retirent que des runes prouvées inutiles, deux étages heuristiques
  bornent ce qui est examiné : le pré-filtrage par emplacement (la
  « Profondeur de recherche » des réglages avancés : `filterSlot`,
  préréglage `slotFilterCap`) et la rétention par
  compartiment (`buildBuckets`, `bucketCap` places par tranche). Une rune
  ou un demi-build écarté à ces étages n'est jamais revu. Mécanisme :
  [03-developpeur/optimizer/moteur/elagages.md § Pré-filtrage heuristique et compartiments](../../03-developpeur/optimizer/moteur/elagages.md#pré-filtrage-heuristique-et-compartiments).
  Avec des minimums assez serrés, le second étage n'écarte plus rien d'utile : la
  recherche garde tous les demi-builds dont un build peut sortir
  ([§ Le tri avant la rétention](../../03-developpeur/optimizer/moteur/elagages.md#le-tri-avant-la-rétention)).
  Le premier reste : seule la profondeur « Exhaustif » prend toutes les runes.
- **Un set d'offset n'est jamais retiré par les élagages sûrs**, même sans
  effet utile à la recherche (une Juno en Despair + Revenge) : la dominance
  ne remplace jamais un set qui peut se former par la rune d'un autre set.
  Les deux étages heuristiques, eux, peuvent l'écarter : ses runes y
  concourent sans priorité. Mécanisme :
  [03-developpeur/optimizer/moteur/elagages.md § Élagages sûrs](../../03-developpeur/optimizer/moteur/elagages.md#élagages-sûrs).
- **Un préréglage plus large ne perd rien d'un plus étroit, sur une
  recherche complète seulement.** Chaque préréglage ajoute à sa rétention
  celle des préréglages plus étroits (Bas ⊆ Moyen ⊆ Haut ⊆ Extrême) ; une
  recherche que le filet de temps ou le plafond de candidats arrête visite
  ses demi-builds dans un autre ordre et peut rendre d'autres builds que le
  préréglage plus étroit :
  [03-developpeur/optimizer/moteur/elagages.md § Préréglages emboîtés](../../03-developpeur/optimizer/moteur/elagages.md#préréglages-emboîtés).
  La profondeur « Exhaustif » n'y est pas exposée en deux étapes : elle ajoute
  ses builds à ceux d'Extrême, déjà classés, et coupée elle garde les deux. En
  une étape, coupée par le filet de temps, elle peut manquer des builds
  qu'Extrême aurait vus
  ([feat-profondeur-exhaustive.md](feat-profondeur-exhaustive.md)).
  Une recherche « sans heuristique » (`SearchResult.sansHeuristique`) n'a, elle,
  rien écarté que les élagages sûrs : son optimum est garanti, avec la réserve
  de la dominance ci-dessous.
- **Plus il y a de conditions à la fois, plus le pré-filtrage les dilue.**
  `relevance` additionne une contribution par minimum posé : une rune utile
  à une partie seulement des conditions se classe d'autant plus bas qu'elles
  sont nombreuses, même si le build final en a besoin. Au-delà de 4
  minimums (un minimum de RES ou de PRE couvert par l'aura externe ne
  compte pas), les tranches de `filterSlot` classées par `relevance`
  s'élargissent de 20 runes par condition, pas la tranche par stat
  (`FILTER_SLOT_WIDENING_THRESHOLD`, `FILTER_SLOT_WIDENING_PER_CONDITION`) ;
  c'est une atténuation, pas une garantie : un build réel peut rester
  introuvable sur une recherche à beaucoup de conditions simultanées.
- **Le joker n'est pas crédité de ce qu'il complète, avant la rétention.**
  Au pré-filtrage, une rune Intangible entre dans la tranche des sets
  demandés, classée par `relevance` sans valeur de complétion, et jamais
  dans la tranche hors set : une Intangible aux stats faibles peut y être
  écartée. L'ordre d'exploration des compartiments ne la crédite pas non
  plus, ce qui ne joue que si le temps ou le plafond interrompt la
  recherche. La rétention, elle, n'est pas concernée : deux demi-builds en
  concurrence pour une place ont les mêmes comptes et le même nombre de
  jokers (`bucketKeyOf`). Avantager le joker au classement n'est pas retenu :
  [03-developpeur/optimizer/moteur/elagages.md § Variantes écartées ou gardées en réserve](../../03-developpeur/optimizer/moteur/elagages.md#variantes-écartées-ou-gardées-en-réserve).
- **L'ordre d'exploration est une heuristique.** Les compartiments sont
  triés par potentiel, les paires de compartiments visitées par potentiel
  combiné (`orderedCompartmentPairs`), les demi-builds d'un compartiment
  rangés selon `combosOrderMode` ; à l'intérieur d'une paire de
  compartiments, la boucle parcourt toutes les combinaisons A puis toutes
  les B, sans trier les paires par leur valeur. Aucune borne sur l'objectif
  n'arrête l'appariement : quand le filet de temps ou le plafond de
  candidats l'interrompt, la part non explorée peut contenir mieux que ce
  qui est affiché ([feat-interruption.md § Interruption — filet de temps, pré-filtrage et arrêt manuel](feat-interruption.md)).
- **Le plafond de candidats collectés n'a pas de réglage.**
  `MAX_COLLECTED` (1 000 000) s'applique sur le site et le téléphone ;
  l'application de bureau le tire de la mémoire de la machine (3 M pour
  8 Go, 7 M pour 16 Go, jusqu'à 20 M,
  [bureau/](../bureau/README.md#la-mémoire-de-la-machine)). Sous le plafond,
  tous les builds trouvés sont gardés, jamais un top K. Au-delà, la
  recherche continue jusqu'à son terme et ne garde que les meilleurs selon
  l'objectif lancé, autant que le plafond ; l'écran dit « Plafond dépassé :
  seuls les N meilleurs builds selon l'objectif sont gardés ». Un autre
  tri, une borne posée après coup ou « Vérifier toutes les combinaisons
  trouvées » ne voient que ceux-là, et une recherche qui dépasse le plafond
  dure jusqu'à l'épuisement, le filet de temps ou « Arrêter » :
  [ADR](../../04-decisions/adr/plafond-de-builds.md). La recherche saute
  les builds qui ne peuvent pas entrer dans ces N meilleurs et atteint son
  terme bien plus vite, quel que soit l'objectif. Seule exception : en
  Dégâts réels, un sort dont les dégâts peuvent baisser quand une stat monte
  (Ceres, Last Shot) les construit tous
  ([feat-interruption.md § Plafond dépassé](feat-interruption.md#plafond-dépassé)).
- **La mémoire peut arrêter une recherche avant le plafond.** Au million,
  les résultats occupent environ 281 Mio (443 Mio avec « Vérifier toutes
  les combinaisons trouvées »), plus 114 Mio le temps de construire le
  classement à la fin de la recherche. Si l'appareil refuse une de ces
  allocations, le classement garde ce qu'il avait déjà classé (au plus
  l'aperçu des 3 000 premiers trouvés, quand le refus tombe pendant la
  recherche ou à sa fin ; les 3 000 meilleurs builds, à la fin d'une
  recherche qui en garde au moins 500 000), cesse de vérifier en fond, arrête la
  recherche si elle collecte encore, et l'écran dit « Arrêt : mémoire — N
  builds gardés sur M trouvés ». Rien n'est retenté ; une nouvelle
  recherche repart entière. Ce refus n'est reconnu à coup sûr que sous
  Chromium et dans l'application de bureau : sous Firefox ou Safari, dont
  la forme du refus n'a pas été relevée, il peut interrompre le classement
  (page gardée, « Classement interrompu »). Un appareil qui manque de mémoire peut aussi
  fermer l'onglet sans que l'app puisse l'en empêcher : ce cas-là n'a pas
  de reprise.
- **La construction des moitiés n'a pas de garde-fou mémoire.** Seul le
  classement en a un. La profondeur « Exhaustif » borne la sienne d'avance :
  elle compte les demi-builds utiles et, s'ils ne tiennent pas dans 40 % de la
  mémoire de la machine, choisit la plus grande taille de compartiment dont le
  poids estimé y tient
  ([feat-profondeur-exhaustive.md § Taille des compartiments](feat-profondeur-exhaustive.md#taille-des-compartiments)).
  C'est une estimation, calée sur un export réel (9,1 Go au pic pour 18,95
  millions de demi-builds et deux Workers) : une machine déjà chargée par
  d'autres programmes peut manquer de mémoire malgré elle. Un refus
  d'allocation garde alors ce qui est trouvé ; un processus que le système
  ferme n'a pas de reprise.
- **« Exhaustif » peut rester incomplet.** Avec des minimums très lâches ou
  absents, presque tous les demi-builds sont utiles : quand ils ne tiennent pas
  en mémoire, des compartiments débordent et des builds peuvent manquer : l'écran
  le dit à la fin.
- **Au-delà de quatre millions de builds gardés, les builds ajoutés par la
  seconde étape d'« Exhaustif » n'entrent au classement qu'à la fin** : deux
  classements côte à côte pèseraient trop.
- **Aucun bonus de set ne pèse au pré-filtrage ni à la rétention.** Une
  rune y vaut par sa principale, son innée et ses sous-propriétés
  (`runeContribution`), plus, pour RES et PRÉ, la part EXTERNE d'aura
  déduite des minimums (`relevance`). Un set que le build activerait —
  set non demandé, activation supplémentaire d'un set demandé, set d'aura
  propre au build (Fight, Determination, Enhance, Accuracy, Tolerance) — ne
  donne aucune priorité à ses runes ni à ses demi-builds. Choix assumé pour
  les sets d'aura : leur valeur est surtout pour l'équipe. Les élagages
  sûrs, eux, comptent ces bonus, et ne coupent donc jamais un build qui en
  dépend : [03-developpeur/optimizer/moteur/elagages.md § Élagages sûrs](../../03-developpeur/optimizer/moteur/elagages.md#élagages-sûrs).
- **Un résultat « tout-un-set » n'est pas un défaut en soi.** `filterSlot`
  réserve une tranche aux runes hors du set demandé (`offSet`) ; une place
  au pré-filtrage n'en garantit aucune dans le résultat. Si les meilleures
  runes du joueur pour l'objectif sont toutes du set demandé, des builds à
  six pièces de ce set peuvent être la bonne réponse.

## L'objectif de recherche oriente, il ne garantit pas

- **La pertinence ne lit jamais l'objectif.** `relevance`, qui classe les
  runes des tranches de `filterSlot` hors tranche par stat, ne dépend que
  des minimums posés. La tranche générique de `buildBuckets` se classe,
  elle, par l'efficience des trois runes (`relevanceScore`).
- **L'objectif agit à trois endroits, tous heuristiques** : il élargit la
  tranche par stat de `filterSlot` pour ses stats (`PER_STAT_KEEP_OBJECTIVE`,
  24 runes au lieu de 6) ; il ajoute à chaque compartiment une tranche de
  rétention par stat de l'objectif (`retentionKeys`) ; il range les
  demi-builds d'un compartiment (`combosOrderMode`, défaut `'objective'`).
  Les stats de l'objectif viennent d'`objectiveKeysOf` : celles du sort
  choisi en « Dégâts réels » (`objectiveStats`), sinon
  `OBJECTIVE_RELEVANT_STATS`, aucune pour « Efficience ».
- **Conséquence** : le classement par l'objectif se fait sur les candidats
  collectés, après coup ; rien ne garantit que le meilleur build pour
  l'objectif sur tout l'inventaire en fasse partie. Un objectif à plus de
  stats retient plus : chaque tranche a ses propres `bucketCap` places, la
  mémoire et le nombre de paires grandissent avec elles. Les objectifs :
  [ecran/objectif-de-recherche.md § Les quatre objectifs disponibles](ecran/objectif-de-recherche.md).

## Réglages exposés, estimation et progression

- **Trois réglages de l'écran agissent sur la recherche**, sous
  « Réglages avancés » : le préréglage de pré-filtrage (`slotFilterCap`,
  dont dérive `bucketCap` par `bucketCapFor`), les trois lignes de
  simulation des runes maxées (le pool, en amont du moteur) et
  « Compter les effets d'auras Tolerance et Précision dans les
  conditions » (`compterAurasResPre`). Ne sont pas exposés :
  `MAX_COLLECTED`, `BUCKET_CAP` et `combosOrderMode` ;
  `adaptiveTrancheWeighting` est retiré des paramètres et de l'état ;
  `SearchParams.bucketCap` sert à la mesure, et à l'écran à la seule
  profondeur « Exhaustif », qui le choisit elle-même
  ([feat-profondeur-exhaustive.md](feat-profondeur-exhaustive.md)). Détail :
  [ecran/conditions-et-reglages.md § Réglages avancés](ecran/conditions-et-reglages.md).
- **L'estimation affichée avant de lancer est un ordre de grandeur**
  (`estimateSearchSpace`) : le produit des pools par emplacement après
  pré-filtrage, sans dominance ni faisabilité, et non le nombre de paires
  que l'appariement visite :
  [03-developpeur/optimizer/moteur/diagnostics.md § Ce que l'estimation du pool n'affirme pas](../../03-developpeur/optimizer/moteur/diagnostics.md#ce-que-lestimation-du-pool-naffirme-pas).
- **La barre de progression est approximative par construction** :
  [feat-interruption.md § Barre de progression](feat-interruption.md).

## Équipement d'un build et diagnostics de l'écran

- **En mode relique « recherche », le classement affiché n'est pas
  exhaustif.** L'ordre de base note les builds sans relique ; la file
  résout la page affichée puis l'ordre de base jusqu'à K combinaisons
  confirmées (`kDeLaFile` : 300 en mode « recherche », 100 sinon ;
  `prochainsATraiter`). Un build au-delà, que la relique et la paire
  retenues feraient remonter, n'est jamais résolu, donc jamais affiché.
  Aucune note affichée n'est fausse : le manque vient de la non-résolution.
  « Vérifier toutes les combinaisons trouvées » résout tout ; en ligne de
  commande, `--resoudre-tout` est la référence exacte. Rien ne le signale à
  l'écran :
  [ecran/resultats.md § Valeur d'objectif affichée sur les cartes](ecran/resultats.md).
- **Les diagnostics de l'écran ne reçoivent pas le contexte relique de la
  recherche** (`relicContext`). En mode relique « recherche », la preuve
  d'impossibilité porte sur la relique portée, pas sur les bornes du
  contexte relique avec lesquelles la recherche a élagué. Le harnais, lui,
  leur passe les paramètres complets :
  [03-developpeur/optimizer/moteur/diagnostics.md § Paramètres reçus par les diagnostics de l'écran](../../03-developpeur/optimizer/moteur/diagnostics.md#paramètres-reçus-par-les-diagnostics-de-lécran).
- **`chercherPaires` avec `avecCoutDesVerrous` : seul
  `meilleurSansVerrous` est fiable.** Ce drapeau retire les lignes
  verrouillées des dimensions de la dominance, pas seulement de
  l'obligation ; les `paires` rendues peuvent manquer une paire conforme.
  Sans effet à l'écran, dont le seul appel ne lit que
  `meilleurSansVerrous` :
  [03-developpeur/optimizer/moteur/optimiseur-artefacts.md § Lignes verrouillées](../../03-developpeur/optimizer/moteur/optimiseur-artefacts.md#lignes-verrouillées).
- **Sous une précision par sort, les diagnostics jugent le minimum relâché
  des runes.** Le quasi-succès et les conditions bloquantes nomment
  « Précision » avec le minimum moins le meilleur bonus de l'artéfact de
  type, jamais la condition sur chaque sort, qui ne se juge qu'à la
  résolution : [feat-precision-par-sort.md](feat-precision-par-sort.md).

## Exclusion et listes de travail

- **En ligne de commande, l'exclusion manuelle venue du Siège n'est pas
  rejouée.** L'écran identifie une équipe de siège par un identifiant tiré
  au hasard à sa création, puis conservé par position aux réimports
  (`useSiegeState.ts`) ; `scripts/lib/loadMonster.ts` numérote les équipes
  par position. Un sélecteur `{ teamId, slotIndex }` exporté depuis l'écran
  ne résout donc jamais : le script l'ignore et avertit que son pool est
  plus large qu'à l'écran (`scripts/lib/chargerRecette.ts`). Box et RTA sont
  fidèles, et l'exclusion automatique « Défenses siège », qui ne lit que
  `monsterId`, aussi :
  [feat-exclusion.md § Exclusion manuelle — un monstre précis, dans n'importe quelle source](feat-exclusion.md).
- **La réinitialisation des exclusions manuelles au changement de compte ne
  vaut que depuis le dernier chargement de la page.** L'identité du compte
  importé (`wizardIdRef`, `App.tsx`) n'est pas persistée, et
  `StoredAccount` ne garde pas le `wizard_id` : après un rechargement, le
  premier import d'un autre compte que celui conservé ne vide pas
  `excludedSelectors`.

## Dégâts réels

- **« Dégâts réels » applique une formule communautaire prédictive**, comme
  la page Mécaniques : la vraie formule du sort contre l'adversaire décrit,
  pas une simulation de combat. Ce qui reste hors modèle, jamais approximé
  en silence :
  [degats-reels/feat-formules-et-combat.md § Volontairement hors modèle](../degats-reels/feat-formules-et-combat.md#volontairement-hors-modèle) ;
  une formule hors grammaire est refusée plutôt que calculée de travers :
  [degats-reels/feat-formules-et-combat.md § Lecture des formules — tout ou rien](../degats-reels/feat-formules-et-combat.md#lecture-des-formules--tout-ou-rien).

## Harnais de diagnostic

Ce que les instruments du harnais ne mesurent pas, chacun décrit dans
[03-developpeur/optimizer/harnais/extensions.md § La construction observée](../../03-developpeur/optimizer/harnais/extensions.md#la-construction-observée)
et [03-developpeur/optimizer/harnais/extensions.md § Le différentiel : l'oracle](../../03-developpeur/optimizer/harnais/extensions.md#le-différentiel--loracle) :

- aucun compteur des combinaisons réellement énumérées par `buildBuckets` :
  la rétention se rapporte au produit brut des pools, un majorant ;
- le relevé mémoire est pris en fin de fil : ni pic instantané, ni pauses
  du ramasse-miettes ;
- `--progression` : le dernier intervalle mêle la dernière rune extérieure
  et l'épilogue, et chaque intervalle inclut la suspension et la reprise du
  générateur (`scripts/lib/build-half-worker.ts`) ;
- le harnais ne rend que le haut du classement (`TAILLE_TOP_RENDU`) et, avec
  un build cible seulement, le nombre de candidats collectés : le
  différentiel compare ce haut et ce nombre, jamais l'ensemble ;
- entre deux bras tronqués, le verdict, la population, le classement et le
  quasi-succès d'un différentiel ne se comparent pas quand le nombre de
  paires explorées diffère au-delà de leur dispersion
  (`scripts/lib/diagnosticDifferentiel.ts`) ; un plafond de candidats
  (`maxCollected`) que la recherche n'atteint pas ne la tronque pas, dans
  l'un ou l'autre régime ;
- le motif d'une troncature se déduit du plafond (atteint : `maxCollected`,
  sinon `maxMs`) : une recherche arrêtée à la main s'y lirait `maxMs`.
  L'écran n'en dépend pas, il sait lui-même qu'on a cliqué « Arrêter » ;
- en appariement parallèle, l'instant de découverte d'un build cible est
  relevé à chaque morceau reçu, non reproductible : comparer deux
  configurations sur cette grandeur demande le régime séquentiel. Un traceur
  (`--suivre`) n'est rempli qu'en séquentiel : en régime parallèle, le
  harnais apparie sans lui.

Ce que le harnais ne sait pas faire, ou dit de travers :

- **`--cas` ignore `--profil` sans le dire** : le lot de cas connus refuse
  `--synthetique`, `--compte` et `--recette`, pas `--profil`, et il est
  traité avant que `--profil` soit lu (`scripts/diagnostic-harness.ts`) ;
- **le palier 1 annonce `combosOrderMode` « relevance (défaut) »**
  (`scripts/lib/diagnosticConfig.ts`), alors que `buildBuckets` prend
  `'objective'` quand le paramètre est absent, comme en production, qui ne
  le pose pas. Le libellé est faux ; le run, qui relaie la même absence,
  reste fidèle ;
- **le différentiel refuse l'axe `combosOrderMode` sur tout profil sans
  objectif**, donc sur les profils fournis : aucun ordre d'énumération ne
  se compare. La raison affichée, un repli de `objective` et `combined` sur
  `relevanceScore`, est plus large que le code : `combined` ne replie
  qu'en l'absence de minimum, `potential` jamais ;
- **la source synthétique** ne force pas de principale par emplacement,
  n'injecte pas de rune et ne porte aucun artéfact :
  [03-developpeur/optimizer/harnais/extensions.md § Configuration : une résolution, des arguments refusés, une fidélité bornée](../../03-developpeur/optimizer/harnais/extensions.md#configuration--une-résolution-des-arguments-refusés-une-fidélité-bornée) ;
- **deux scripts conservés ne reproduisent plus leur référence**, chacun
  le dit dans son en-tête : `scripts/bucket-cap-scaling-diag.ts` et
  `scripts/filterslot-topk-diag.ts`, dont la copie `filterSlotOld` n'a pas
  l'élagage sûr de la production à combo de coût complet
  ([03-developpeur/optimizer/harnais/scripts.md § Les scripts voisins](../../03-developpeur/optimizer/harnais/scripts.md#les-scripts-voisins)).
