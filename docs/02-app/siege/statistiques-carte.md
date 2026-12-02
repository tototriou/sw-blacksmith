# Siège › Statistiques — l'onglet « Carte »

Écran : [SiegeEnDirect.tsx](../../../src/components/siege/SiegeEnDirect.tsx). La page qui le porte et
la lecture des relevés : [statistiques.md](statistiques.md). Ce qui reste à faire :
[pistes-siege-direct.md](../../05-feuille-de-route/pistes-siege-direct.md).

Un siège suivi en direct, ou revu. Calculs dans
[siegeEnDirect.ts](../../../src/lib/siegeEnDirect.ts). Il s'ouvre sur **tout siège**, en cours ou fini,
dont un combat ou une carte est relevé (`siegeMontrable`) ; depuis « Tous les sièges », sur le plus
récent. Sinon l'onglet reste affiché, désactivé ; l'angle « Membre » ramène à la vue d'ensemble.

- **Le tableau des scores** : une colonne par guilde, de la première à la dernière — score, tours
  tenues (sans le QG, dont les 4★), points par minute, attaques faites sur attendues, V, D, WR,
  restantes —, à l'heure montrée. En direct, l'heure du dernier **changement** de la carte (le plugin
  n'écrit pas une carte inchangée), la fin prévue et la pause.
- **La frise** ([SiegeFrise.tsx](../../../src/components/siege/SiegeFrise.tsx)) : le temps du siège, et
  chaque prise de tour en trait à la couleur de qui prend. On la fait glisser : le tableau, la carte,
  le journal et les défenses suivent. Au bout, la carte suit le siège ; « Revenir au direct » y
  ramène. C'est un `<input type="range">` sous le dessin.
- **La lecture** : « Rejouer le siège » fait avancer la frise d'elle-même, à la vitesse choisie (×1,
  le temps réel, ×30, ×120, ×600) ; au bout, elle repart du début. La page montre alors tout ce
  qu'elle montrait en direct. Glisser la frise ou toucher le journal déplace l'heure sans arrêter la
  lecture ; arrivée au bout, elle s'arrête. La **pause** du siège se saute (`avancerLecture`).
  ⚠️ La carte n'est refaite qu'aux changements (`heuresDesChangements`, 0,3 ms l'un) : entre deux,
  seuls les scores et les minuteries avancent, et les lignes du journal sont mémorisées.
- **Reculer de 10 s** (`reculer`) : pour revoir ce qu'une tour contenait juste avant sa prise — toucher
  la prise au journal, reculer, toucher la tour. La lecture s'arrête, la tour mise en avant le reste.
- **La carte** ([SiegeCarte.tsx](../../../src/components/siege/SiegeCarte.tsx)) : les tours et les
  chemins à leur place ([siegeCarte.ts](../../../src/lib/siegeCarte.ts)), pour la saison et le tournoi.
  Chaque tour : son bâtiment à la couleur de qui la tient, son écusson, une case par défense (pleine
  debout, orange en combat, sombre abattue), le temps avant de pouvoir l'attaquer
  (`battle_start_time`), nos combats en cours, le **tag** (1 à 5) et la
  **croix** de la guilde (`alert_ping_info_list` : `ping`, une liste ordonnée, et `prohibit`), un
  **message** (`alert_memo_list`), un anneau orange sur une tour **attaquable maintenant**
  (`visible_base_number_list`, et ouverte — nos 356 combats en cours relevés visaient tous une telle
  tour). ⚠️ SUPPOSÉ : le rang dans `ping` est le numéro du tag. ⚠️ `alert_memo_list` est un tableau
  quand il est vide, un **objet rangé par base** sinon (relevé en jeu). Toucher une tour ouvre ses
  défenses en fenêtre.
  - ⚠️ **Le décor est le nôtre**, jamais l'image du jeu ; ses couleurs sont fixes (`forge-carte-*`,
    `forge-guilde-*`) dans tous les thèmes. Ses tailles suivent la largeur de la carte ; plus étroite
    que 44 rem, elle défile.
  - **Sur ordinateur, la carte tient dans la fenêtre**, avec une marge (`LARGEUR_DE_LA_CARTE`) ; le
    journal prend la largeur qu'elle laisse. Au téléphone, elle garde toute la largeur.
  - ⚠️ **Places, numéros et chemins sont vérifiés** : les tours que le jeu dit atteignables sont
    exactement celles qu'un chemin relie à une tour que nous tenons ou avons tenue — 5 815 sur 5 815
    en saison, 2 643 sur 2 643 en tournoi, aucune de trop.
- **Le journal** ([SiegeJournal.tsx](../../../src/components/siege/SiegeJournal.tsx)), à côté de la
  carte (sous elle, fenêtre étroite) : les combats et les prises de tours jusqu'à l'heure montrée, du
  plus récent au plus ancien, filtrables (gagnés, perdus, prises), cent à la fois. Toucher une ligne
  mène la frise à son heure et **met sa tour en avant** sur la carte (un anneau, le terrain assombri
  autour), jusqu'à ce qu'on la retouche, qu'on bouge la frise ou qu'on rejoue. La carte défile chez elle
  jusqu'à la tour ; la page ne bouge pas. Un combat sans tour connue n'en montre aucune. À la place du
  journal, les **défenses** tour par tour.
- **Le combat touché** ([SiegeCombat.tsx](../../../src/components/siege/SiegeCombat.tsx)), sous le journal,
  à une place réservée : les deux équipes, qui contre qui, le résultat ; pour une prise, la victoire qui
  l'a faite (`combatDeLEvenement`). Il reste montré quand on recule. ⚠️ L'offense d'une autre guilde
  n'est pas donnée par le jeu : « ? ».
- **Sous la carte**, à l'heure montrée : nos combats en cours (la carte ne montre que ceux de notre guilde),
  les défenses marquées par un membre et encore debout (`defense_deck_mark_info` ; ⚠️ le mot du jeu
  n'est pas relevé), les attaques restantes par membre (`manquees`).
- **Toutes les défenses** : une colonne par guilde, tour par tour, à l'heure montrée. **Récapitulatif**
  (`recapDesJoueurs`) : chaque joueur des guildes du siège, attaques et défenses, triable.
- **L'histoire** (`noterEtat`, `HistoriqueSiege`) : les CHANGEMENTS d'une carte à l'autre, pas les
  cartes (112 Ko pour un siège) ; `etatA` refait l'état à une heure. Vérifié contre 797 cartes : aucun
  propriétaire, aucune ouverture, aucune défense posée, aucune tour atteignable, aucun tag, croix ni
  message faux. ⚠️ Avant la première carte vue, les tours sont celles de cette carte.
  - Un **combat en cours** se montre de son début à son heure au journal (135 sur 136 y sont, entre la
    dernière carte qui le montre et la suivante), sinon jusqu'à la carte qui ne le montre plus. ⚠️ Le
    jeu peut laisser un combat « en cours » alors que son attaquant en a fini un autre (un cas
    relevé) : il s'arrête là.
  - Les **attaques restantes** d'une heure passée comptent les attaques finies et celles en cours ;
    les monstres utilisés ne sont connus qu'à la dernière carte.
- **La reconstitution** ([siegeReconstitue.ts](../../../src/lib/siegeReconstitue.ts)) : quand l'écran de
  siège n'était pas ouvert en jeu — tout le siège, ou par moments (`lues` : une carte à plus de cinq
  minutes de la précédente) —, les **combats** disent le reste. La carte vue fait toujours foi ; la
  page dit ce qui est reconstitué, et combien de combats manquent ou n'ont pas leur tour.
  - Une tour est prise à la **cinquième victoire** d'une même guilde depuis qu'elle a changé de mains :
    120 prises sur 123, à la seconde. Deux des trois autres sont sans combat.
  - Une tour laissée **sans défense** se prend sans combat, à la fin de sa protection (trois
    relevées : 10, 16 et 42 s après). Le combat suivant, ou la carte d'après, dit qui la tient.
  - Les points par minute suivent les tours **reliées au QG** (`pointsParMinute`) : saison, 1 par tour,
    +5 à 13, +10 à partir de 14 ; tournoi, 2 par tour, +20 à partir de 13 — sans exception sur les
    802 cartes relevées. Une attaque gagnée rapporte 15 points, une défense gagnée 5.
  - Mesuré en cachant les cartes : en tournoi, aucun propriétaire ni points par minute faux (6 422 et
    494) ; en saison, 58 propriétaires faux sur 21 645 — une tour, dont dix combats n'ont pas la base —
    et 118 points par minute sur 1 665. ⚠️ Les tours **atteignables** sont moins sûres : 284 de trop ou
    de moins sur 6 422 en tournoi, 60 sur 21 645 en saison.
  - ⚠️ **Scores estimés** : exacts à quelques points dans la plupart des cas, mais un bonus du tournoi
    (`special_base_rule_info`, non modélisé) a donné jusqu'à 2 000 points de plus à une guilde. Le
    score de fin, quand le jeu l'a montré, est le vrai.
  - Les défenses d'une tour non vue sont celles qu'on y a affrontées, complétées à cinq inconnues. Ni
    combats en cours, ni marques, ni tags. Aucun combat à la tour connue : le journal seul, sans carte.
  - ⚠️ SUPPOSÉ : la pause d'un siège de saison jamais vu sur sa carte, douze heures dans le seul
    silence assez long des combats.
- **Les scores** : `match_score` vaut à `match_score_last_update_time` et monte de
  `match_score_increment` **par minute**, plus 5 ou 15 par combat gagné (1 286 écarts sur 1 288) ; il ne
  bouge pas pendant la pause (`war_rest_…`) ; `match_finish_time` est la fin prévue au rythme du
  premier, pause comprise. ⚠️ Le score affiché ignore les combats gagnés depuis la carte.
