# Siège › Statistiques — l'onglet « Carte »

Écran : [SiegeEnDirect.tsx](../../../src/components/siege/SiegeEnDirect.tsx). La page qui le porte et
la lecture des relevés : [statistiques.md](statistiques.md). Ce qui reste à faire :
[pistes-siege-direct.md](../../05-feuille-de-route/pistes-siege-direct.md).

Un siège suivi en direct, ou revu. Calculs dans
[siegeEnDirect.ts](../../../src/lib/siegeEnDirect.ts). Il s'ouvre sur tout siège dont la carte a été
vue **pendant qu'il se jouait** (`aUneCarte`) ; depuis « Tous les sièges », sur le plus récent. Sinon
l'onglet reste affiché, désactivé ; l'angle « Membre » ramène à la vue d'ensemble.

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
  mène la frise à son heure. À sa place, les **défenses** tour par tour.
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
- **Les scores** : `match_score` vaut à `match_score_last_update_time` et monte de
  `match_score_increment` **par minute**, plus 5 ou 15 par combat gagné (1 286 écarts sur 1 288) ; il ne
  bouge pas pendant la pause (`war_rest_…`) ; `match_finish_time` est la fin prévue au rythme du
  premier, pause comprise. ⚠️ Le score affiché ignore les combats gagnés depuis la carte.
