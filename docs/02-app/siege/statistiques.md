# Siège — les statistiques des sièges

Partie de [Siège](README.md). Ce que les sièges ont remonté, ceux de la guilde et ceux du joueur,
lu dans les fichiers de guilde du plugin SWEX « SW Blacksmith Live »
([feat-swex-direct.md](../bureau/feat-swex-direct.md) § « Le contenu des combats de guilde »).
Les relevés sont des fichiers sur le disque, lus par l'**application de bureau** ; un membre qui a le
plugin les **publie sur Discord**, où les autres les lisent, sur le site comme dans l'app (« Les
sièges sur Discord »).

Piste encore ouverte (les runes de mes attaques) :
[pistes-guilde.md](../../05-feuille-de-route/pistes-guilde.md).

## La page — `#/siege/statistiques`

Quatrième sous-section du Siège (`SiegeTab` `'stats'`, `SIEGE_SUBS` de [menus.tsx](src/components/menus.tsx)),
écrite dans [SiegeStatistiques.tsx](src/components/siege/SiegeStatistiques.tsx) ; ses données par
[useSiegesSwex.ts](src/hooks/useSiegesSwex.ts), relues à chaque changement d'un fichier de guilde
tant qu'elle est ouverte. Pas de panneau « Options » : aucune action de page (`aPanneau`).

- **Sur le site** : les sièges publiés sur Discord (« Les sièges sur Discord ») ; tant qu'aucun ne
  s'affiche, la page dit d'où ils viennent — le plugin, dans l'application de bureau, avec des liens
  vers [Télécharger](../telecharger/README.md) et la page [SW Exporter](../sw-exporter/README.md) —
  et où en est Discord.
- **Dans l'app, sans sièges à lire** : sans dossier SW Exporter, invocateur suivi ou dossier du
  plugin, la page dit de choisir le dossier et d'installer le plugin ; sans siège relevé, d'ouvrir
  la carte du siège en jeu. Les sièges de Discord restent proposés, comme sur le site.
- **La saison** en tête : classement (sur combien de guildes), score, victoires, nuls, défaites,
  taux de victoire, et le meilleur classement.
- **Le siège** se choisit dans une liste, du plus récent au plus ancien : sa date et ses
  adversaires (« contre … »), « en cours » tant qu'il n'est pas fini — c'est ainsi qu'on le
  reconnaît, pas à ses points. La page s'ouvre sur **le plus récent**. **« Tous les sièges »**, en
  tête de la liste, les cumule tous
  (`siegesCumules`) : chaque vue les lit comme un seul siège — combats et monstres utilisés
  additionnés, chaque joueur et chaque deck dans sa dernière version ; ni guildes, ni résultat, ni
  courbe heure par heure ; la vue d'ensemble y montre le nombre de sièges à la place du rang et du
  score. Si le résumé des combats manque à un siège, la page dit le cumul incomplet.
  - ⚠️ **Un joueur qui a changé de guilde** garde, dans le cumul, sa dernière version **chez
    nous** : un ancien membre retrouvé chez un adversaire reste dans nos tableaux. Partout, **un
    membre, ce sont ses combats POUR la guilde** (en attaque, en défense) : ceux qu'il a menés
    contre nous, avant d'arriver ou après être parti, ne comptent ni dans sa ligne, ni dans sa vue,
    ni dans son détail ; ses monstres utilisés et ses attaques attendues ne s'additionnent que sur
    les sièges où il était chez nous. Les lignes des membres retombent ainsi sur le bilan de la
    guilde.
  - **Les anciens membres** (`anciensMembres`) : vus chez nous pendant un siège, absents de la
    dernière liste des membres de la guilde (`GetGuildInfo`). ⚠️ Seulement si cette liste date
    d'**après** le dernier siège où on les a vus chez nous : un membre arrivé depuis la dernière
    ouverture de la fiche de guilde n'y figure pas encore, il n'est pas parti. Sans liste relevée,
    aucun. Dans « Tous les sièges » seulement (dans un siège seul, chacun était membre), ils
    **restent** — c'est l'historique de la guilde — mais **à part, après les membres actuels**,
    comme un second tableau : en fin de chaque tableau sous l'intertitre « Anciens membres », quel
    que soit le tri (il s'applique dans chaque groupe) ; dans leur propre grille « Anciens
    membres » au détail ; dans leur groupe du sélecteur « Membre ». Leur nom se distingue aussi :
    encre pâle et icône devant, « Ancien membre » dans l'infobulle et le nom accessible.

  Sous lui, **ce qui manque** (`manquesDuSiege` :
  carte, défenses, journal des combats, résultat jamais vus en jeu).
- **Les guildes du siège** (`comparatifDesGuildes`,
  [SiegeComparatif.tsx](src/components/siege/SiegeComparatif.tsx)), un siège choisi, sous l'angle
  « Guilde » seulement (ces chiffres sont ceux des guildes) : dans la vue d'ensemble **sous nos
  chiffres** (rang, score…), en tête du détail. Deux blocs, côte à côte à la souris, empilés au
  doigt :
  - **le classement** : une ligne par guilde, au rang une fois le siège fini (« provisoire, au
    score » avant) — le rang, l'emblème de la guilde (la forme de son territoire : bouclier,
    rond, carré), son nom (la mienne marquée), son score et **une barre de score à sa couleur** ;
    sous elle, sa participation en petit (joueurs, attaques sur attendues, monstres sur le
    maximum) ;
  - **le face-à-face** avec chaque AUTRE guilde : **nos attaques sur elle** et **les siennes sur
    nous**, chacune en barre — gagnées pleines, perdues pâles — à la couleur de la guilde qui
    attaque, les deux à la même échelle ; le compte et le taux à côté. ⚠️ Il ne
    compte que les combats entre NOUS et elle : ceux entre les deux autres guildes, que le résumé
    donne aussi, n'y sont pas ; score, attaques faites et monstres viennent de la carte, pour tout le
    siège. Les deux cadres, côte à côte, sont **alignés et de même hauteur** (`Bloc aligne` :
    titres, aide et cadres sur les rangées de la grille) — l'aide du face-à-face ne décale pas
    son cadre.
- ⚠️ **Trois guildes par siège en saison, deux en tournoi** : rien ne suppose un seul
  adversaire — une courbe par guilde, les défenses adverses de toutes les autres guildes, nos
  défenses contre les attaques de toutes ; les équipes jouées et les défenses les plus dures à battre ne
  comptent que NOS attaques (testé sur un siège à trois guildes).
- **Deux angles, chacun en deux vues** (deux `Segmented`) : **Guilde** ou **Membre** ; puis
  **Vue d'ensemble** (chiffres et graphes) ou **Détail** (combats et défenses, filtrables). Un siège
  dont la carte a été vue en a une troisième, **Carte** (plus bas). La
  vue d'ensemble de la guilde s'ouvre par défaut ; un nom cliqué ouvre la vue d'ensemble du
  membre.
  - **Guilde › Vue d'ensemble** ([SiegeVueEnsemble.tsx](src/components/siege/SiegeVueEnsemble.tsx)) :
    - **les chiffres de ma guilde** (`bilanDeLaGuilde`) — rang, score, attaques (gagnées,
      perdues), victoires en attaque, victoires en défense ;
    - **la tendance de chaque WR, sous lui** (`wrGlissant`, `Tendance`), sur « Tous les sièges »
      seulement (un siège dure deux jours) — pour la guilde, et pour un membre dans sa vue
      d'ensemble : l'**écart en points** entre le WR des `JOURS_GLISSANTS` (30) derniers jours
      et celui des 30 jours d'avant — « +2 % » en vert, flèche montante ; « −0,5 % » en rouge,
      flèche descendante ; un écart arrondi à zéro reste neutre ; le détail en infobulle. Pas de
      chiffre de plus : la flèche s'ajoute au WR déjà affiché. ⚠️ Jamais la couleur seule : la
      flèche et le signe disent le sens. ⚠️ **« Aujourd'hui », c'est le dernier combat relevé**,
      pas l'horloge : des relevés anciens donnent leur dernier mois, pas un mois vide. Sans
      combat au résultat connu sur l'une des deux périodes, pas de flèche ; en défense, seuls les
      sièges au résumé des combats comptent (comme `bilanDeLaGuilde`) ;
    - **le WR de la guilde au fil des sièges** (`evolutionDeLaGuilde`) — la même courbe que celle
      d'un membre (`GrapheEvolution`, [SiegeGraphes.tsx](src/components/siege/SiegeGraphes.tsx)) :
      un point par siège relevé, WR en attaque et en défense. ⚠️ **Sur « Tous les sièges »
      seulement** : un siège choisi, on veut SES chiffres (de même pour celle d'un membre). Ici
      seulement, l'infobulle nomme les **adversaires** du siège survolé (une guilde en tournoi, deux
      en saison) et un **clic ouvre ce siège** (le sélecteur le suit) ;
    - **les attaques au fil du siège** (`courbesDuSiege`) — un graphe en deux bandes sur le même
      axe des heures : en haut, les attaques **faites** (pointillé) et **gagnées** (trait plein) de
      chaque guilde, cumulées, en escalier ; en bas, leur **WR** au fil du siège, sur une échelle **centrée sur ses valeurs**
      (`bornesWr` : de la dizaine sous le plus bas WR à celle au-dessus du plus haut, tous les points
      comptés, sur au moins 20 points — 50 à 100 % sur le siège relevé). ⚠️
      **Deux bandes, jamais deux échelles sur un même tracé** : un WR posé sur l'axe des attaques
      inventerait des croisements qui n'existent pas. Au survol, un trait vertical sur les deux
      bandes et l'infobulle de l'heure (attaques, gagnées, WR de chaque guilde) ; en bout de ligne,
      les attaques gagnées et le WR final. ⚠️ **Siège en cours** : l'axe va jusqu'à sa fin prévue, les
      lignes s'arrêtent au dernier écran vu en jeu (`finDesCourbes`) et s'allongent avec le siège ;
    - **le tableau des attaques par membre** (`tableauAttaques`) : V, D,
      attaques manquées, **WR** (win rate : victoires sur les attaques jouées), **5★** et **4★** (par
      tour : « gagnées/toutes », le WR en infobulle) ; et **le tableau des défenses par
      membre** (`tableauDefenses`) : decks, combats subis, gagnés, perdus, **WR** (combats gagnés sur les combats subis) — d'après
      les combats, pas les compteurs des decks
      ([SiegeTableauxMembres.tsx](src/components/siege/SiegeTableauxMembres.tsx)). ⚠️ **Compacts** :
      aucune colonne qui se déduit des autres (attaques faites = V + D, monstres utilisés = 3 par
      attaque), ni performance ni points (retirés à la demande de l'utilisateur ; `tableauAttaques`
      les calcule encore). Dessinés par le `Tableau` de la librairie
      ([composants.md](../../03-developpeur/interface/librairie-ui/composants.md), « `Tableau` »),
      tiré du tableau des résultats de l'Optimizer : ils s'ouvrent par **ordre alphabétique** des joueurs, l'ordre de base où ils reviennent au troisième clic sur un en-tête ; chaque colonne se trie (un inconnu toujours en
      dernier), la colonne triée est teintée, ma ligne est marquée, une
      ligne ouvre la vue d'ensemble du membre ; le tableau défile sur le côté au téléphone, la colonne du
      joueur fixée. Les deux tableaux, **moitié-moitié** quand la place le permet (deux colonnes d'au moins
      30 rem), l'un sous l'autre sinon ; ⚠️ **alignés** : titres, aides et tableaux partagent les
      rangées de la grille (`grid-rows-subgrid`, `Section aligne`), une aide plus longue d'un côté
      ne décale plus le tableau de l'autre. Vérifié sur le siège relevé contre le tableau d'un autre outil : la même ligne
      (9 V, 1 D, 90 %, 9/10 en 5★, et 90 % de performance, 135 points — calculés) et la même répartition par tour ;
    - **les équipes les plus jouées en attaque** (`equipesJouees`) et **les défenses les plus
      dures à battre** (`equipesQuiNousBattent` : les défenses adverses contre lesquelles ma
      guilde a perdu le plus d'attaques ; la barre, « nos attaques perdues contre elle ») — les
      trois portraits, la barre, combats et taux. ⚠️ **Toujours des équipes, jamais
      un monstre seul** : en siège, c'est l'équipe de trois qui se joue et se bat, un monstre isolé
      ne dit rien. Une équipe = ses trois monstres, quel que soit leur ordre (le leader ne
      fait pas une autre équipe), montrée dans l'ordre le
      plus vu ;
    - **le score de la guilde par siège** (`historiqueDesSieges`), dès deux sièges relevés ;
      sans infobulle (date, score et rang sont écrits sur la ligne).
    - ⚠️ **Couleurs** ([tokens-couleurs.md](../../03-developpeur/interface/design/tokens-couleurs.md)),
      toutes validées pour les daltoniens ; les pièces communes des graphes (cadre, légende,
      interrupteur, barres d'équipes) dans [SiegeGraphes.tsx](src/components/siege/SiegeGraphes.tsx) :
      - **une guilde prend la couleur de sa place sur la carte du jeu** (`couleurDeGuilde`, tokens
        `guilde-bleue`, `guilde-rouge`, `guilde-jaune`) : **ma guilde toujours en bleu**, en bas
        à gauche — le jeu la montre toujours là (dit le joueur) ; les autres se lisent par leur
        place (`pos_id`) à partir de la mienne (`maPosition`) : en saison, la précédente en rouge
        (en haut), l'autre en jaune (à droite) ; en tournoi, l'autre en rouge — courbes, légende,
        cartes des guildes, territoire d'une tour. Établi en jeu : en saison, ma guilde en place 3,
        la 2 en rouge et la 1 en jaune ; en tournoi, ma guilde en place 1, la 2 en rouge. ⚠️
        SUPPOSÉ : que la carte tourne ainsi quand ma guilde a une autre place ; un tel siège le
        dira ;
      - **ce qui n'est pas une guilde** (WR en attaque, en défense ; un graphe à une seule série) :
        les tokens `serie-1..3` (bleu, orange, aqua).
      Le texte reste aux encres de l'app. La courbe se dessine en pixels réels (largeur mesurée),
      pour que ses textes gardent leur taille au téléphone.
    - **Une légende sur chaque graphe** : la courbe nomme ses guildes (pastilles de couleur) et ses
      traits (pointillé : attaques faites ; plein : attaques gagnées, et WR en dessous) ; les graphes
      d'équipes et de score disent ce que mesure leur barre. ⚠️ **Une légende à plusieurs entrées
      se clique** (`Pastille` de la librairie) : chaque entrée affiche ou masque sa guilde ou sa
      mesure ; elle porte la couleur de ce qu'elle désigne (contour, et fond teinté tant qu'elle
      est affichée) — on lit d'un coup d'œil qui est qui ; masquée, son nom est barré. La dernière entrée affichée d'un groupe (les guildes, les
      traits) ne se masque pas — désactivée, à sa place. Le choix est retenu par graphe le temps de
      la session. Les axes de la courbe du siège restent ceux de toutes les guildes (une échelle
      qui sauterait à chaque clic se lirait mal) ; celle du WR au fil des sièges se resserre sur
      les séries affichées.
    - **Chaque graphe porte l'interrupteur de ses infobulles**, d'office, dans la ligne de sa
      légende (« Infobulles », activé par défaut, retenu par graphe le temps de la session :
      `useStickyState`) : coupées, la courbe n'a plus de repère au survol. Les classements
      d'équipes ne sont pas des graphes : pas d'interrupteur, l'infobulle (les noms des trois
      monstres) reste. Le score par siège n'a **ni infobulle ni interrupteur** : sa date, son
      score et son rang sont écrits sur chaque ligne. Les tableaux gardent les leurs (le sens des
      en-têtes).
    - **Les courbes se zooment et se déplacent** (la courbe d'un siège, le WR au fil des sièges
      de la guilde et d'un membre ; `src/hooks/useZoomGraphe.ts`, les mêmes gestes que les
      Courbes des runes : [courbes.md](../compte/feat-runes/courbes.md)) : la **molette** zoome
      autour du pointeur, sur les deux axes, dès qu'il est sur la courbe ; **glisser** déplace la
      vue ; **« Revenir à la vue entière »** (toujours affiché, désactivé à la vue entière) se
      range dans la ligne de la légende, à côté des infobulles. L'aide de chaque courbe le dit
      (`aideZoom`).
      - ⚠️ **La courbe d'un siège zoome la BANDE sous le pointeur** : le temps est commun, mais
        les attaques et le WR gardent chacun leur échelle (jamais deux échelles sur un même
        tracé). Chaque bande a son propre détourage : zoomée, une ligne d'attaques ne descend
        pas dans le WR.
      - La vue reste dans les données (pas de vide au-delà du premier ou du dernier point) ;
        planchers : dix minutes et deux attaques pour la courbe d'un siège, deux sièges pour
        l'évolution, deux points de WR. Les graduations restent les deux bords et le milieu de
        la fenêtre, avec une décimale quand un bord tombe entre deux entiers ; les attaques
        restent des entiers.
      - Les libellés en bout de ligne (dernières valeurs) ne s'écrivent que si leur point est
        à l'écran.
      - ⚠️ **Le clic qui termine un glisser n'ouvre pas de siège** (le WR de la guilde, où un
        clic ouvre le siège visé) ; un clic sans glisser l'ouvre.
      - La vue n'est pas retenue : un graphe rouvert montre tout. **Ni plein écran ni
        pincement.**
    - Pas de filtres sur les vues d'ensemble : ils servent le détail.
  - **Guilde › Détail** : chaque membre (`bilanParJoueur`) — attaques, victoires, défaites, decks en
    défense ; un membre s'ouvre sur sa vue d'ensemble. Puis **les combats de la
    guilde** aux monstres connus (`combatsDeLaGuilde`), **ses défenses** (`defensesDeLaGuilde`) et
    **les défenses adverses** (`defensesAdverses`), les plus attaquées d'abord.
  - **Membre** : moi par défaut, choisi dans une liste (« Membre »).
    - **Membre › Vue d'ensemble** ([SiegeVueMembre.tsx](src/components/siege/SiegeVueMembre.tsx)) :
      ses chiffres du siège choisi (`bilanDuMembre` : attaques, victoires en attaque, victoires
      en défense) ; **son WR au fil des sièges** (`evolutionDuMembre`, sur « Tous les sièges »
      seulement) — une courbe, un point par siège relevé où il était de la guilde, WR en attaque
      (série 1) et en défense (série 2) sur une même échelle de %, centrée sur leurs valeurs
      (`bornesDesValeurs`) ; un siège sans combat au résultat connu n'a pas de point ; un seul
      siège relevé, la page le dit ; **ses offenses les plus jouées** sur les tours **5★** et sur
      les tours **4★** (`offensesDuMembre`, par le type de la tour attaquée) ; **les défenses les
      plus dures à battre pour lui** (`defensesQuiBattentLeMembre` : celles contre lesquelles il a
      perdu le plus d'attaques). Sur le siège relevé, le type de tour est connu
      pour toutes les attaques de la guilde.
    - **Membre › Détail** : ses attaques, puis ses défenses. Au titre de ses attaques, le bouton
      **« Compte rendu »** (« Le compte rendu d'un membre »).
  - **Les combats du détail, siège par siège** (`combatsParSiege`, des deux angles) : sur « Tous
    les sièges », un groupe par siège, du plus récent au plus ancien, sous sa date, ses
    adversaires et son bilan ; sur un siège seul, ses combats sans en-tête. Un siège sans combat
    retenu par les filtres n'a pas de groupe.
  - ⚠️ **Des pages d'un nombre BORNÉ de cartes, jamais d'un nombre de sièges** : au plus
    `COMBATS_PAR_PAGE` (30) combats par page (`pagesDeCombats`), `DEFENSES_PAR_PAGE` (24)
    défenses par bloc (`pageDe`). Un siège relevé compte 204 combats aux monstres connus (six
    portraits chacun), 101 défenses de la guilde et 89 adverses : trois sièges par page rendaient
    des milliers de portraits, et la page ramait. Un siège plus long qu'une page reprend sur la
    suivante sous son en-tête, marqué « suite » ; son bilan reste celui du siège entier. Le pager
    est en tête de chaque bloc et répété au pied — depuis le pied, changer de page remonte en tête
    du bloc. Un autre siège, angle, membre ou filtre ramène à la première page. Les défenses
    restent cumulées sur les sièges : une défense se juge sur tous ses combats.
- ⚠️ **Fluide à tout instant** : le DOM du détail reste borné à une page par bloc ; les calculs se
  font une fois par siège, angle ou filtre (`useMemo`), les noms des
  joueurs d'un siège sont indexés une fois (`nomDuJoueur`), une carte de combat ne se redessine
  pas si elle n'a pas changé. Les contrôles (siège, angle, vue, membre, filtres) suivent le geste
  tout de suite ; le contenu suit en différé (`useDeferredValue`) et pâlit le temps qu'il arrive.
- **La base d'un combat se lit comme sur la carte du jeu** (`tourDeBase`, `EcussonTour`) :
  l'écusson de la tour — **la forme dit le territoire** (bouclier : le mien, rond : celui d'en
  haut, carré : celui de droite), **la couleur la guilde qui tient la tour** au moment du combat,
  donc celle qui la défend (relevé en jeu : une tour prise garde sa forme et change de couleur) ;
  son numéro ou « QG » au centre, fond sombre dans les deux thèmes comme en jeu ; le détail, la
  guilde qui a pris la tour s'il y en a une, et le numéro de base de la carte en infobulle.
  ⚠️ Les bases vont par **blocs
  de 13**, un par position, QG en tête (établi) ; mais **le numéro d'une tour n'est pas le rang
  de sa base** : le jeu suit sa propre table, **une par carte** (`NUMERO_PAR_RANG`,
  `carteDuSiege` : trois guildes → saison, deux → tournoi) :
  - **saison** : tous les rangs ont leur numéro (1 à 12 → 1, 9, 3, 4, 5, 6, 8, 7, 2, 10, 12, 11),
    relevés en comparant la carte du jeu à l'état des bases au même instant. Le territoire
    **jaune** (à droite de l'écran) échange 1 et 3, quelle que soit sa place : `tourDeBase` prend ma
    place (relevé sur deux sièges, ma guilde en place 3 puis en place 2). Déduits : le rang 9
    (dernier numéro restant), et par les mêmes chemins ce qui n'est lu que dans un territoire ;
  - **tournoi** : rangs 1 à 12 → 1, 2, 3, 4, 6, 7, 8, 5, 9, 11, 12, 10. Cinq relevés sur le journal des
    combats, les autres sur l'ordre des tours d'un siège de tournoi publié.
  - Les numéros des deux cartes s'accordent avec leurs chemins et les tours que le jeu dit
    atteignables ([statistiques-carte.md](statistiques-carte.md)).
- **Un combat** : en tête l'heure, la base si elle est connue et le résultat ; les trois monstres de
  l'attaque **face** aux trois de la défense (portraits, dans l'ordre du jeu) ; qui contre qui,
  **un joueur adverse suivi du nom de sa guilde à sa couleur** (`guildeDe` : sa place dans ce
  siège, sinon `guildesDesSieges` pour le cumul) — de même pour le joueur d'une défense ; ma
  guilde n'est jamais nommée, elle va de soi. ⚠️ Ce nom est
  le seul texte à la couleur d'une guilde (demande de l'utilisateur), en gras : le jaune n'atteint
  que 3:1 sur le clair.
- **Une offense contre une défense** : dans le détail (les combats de la guilde, les attaques
  d'un membre), **toute la carte d'un combat se clique** et ouvre une fenêtre
  ([SiegeFaceAFace.tsx](../../../src/components/siege/SiegeFaceAFace.tsx), calcul `faceAFace`) en
  **trois onglets** (`Onglets`, décision de l'utilisateur), trois angles sur les attaques de la
  guilde :
  - **« Offense et défense »** (ouvert d'abord) : **la même offense contre la même défense** ;
  - **« Cette offense »** : la même offense contre **n'importe quelle défense** ;
  - **« Cette défense »** : **n'importe quelle offense** contre la même défense.

  « La même » équipe : les trois mêmes monstres, dans n'importe quel ordre (`cleEquipe`), quel
  que soit le joueur qui défend ; seule l'équipe comparée doit être connue (une offense contre
  une défense jamais vue compte dans « Cette offense »). ⚠️ **Les attaques de ma guilde
  seulement** (décision de l'utilisateur) : un adversaire qui joue la même offense contre la même
  défense n'y entre pas. ⚠️ **Une collaboration et sa version SW sont le même monstre** (décision
  de l'utilisateur) : Satoru Gojo joué à la place de Werner, en attaque comme en défense, compte
  comme Werner (`idCanoniqueCollab`, [monsterForms.ts](../../../src/lib/monsterForms.ts)) ;
  chaque carte montre le monstre joué.
  - En tête, les onglets, puis les deux équipes du combat cliqué — celle qui ne compte pas dans
    l'onglet (« n'importe laquelle ») **pâlit à sa place** —, puis l'aide de l'onglet, puis **la
    portée** (`Segmented`, commune aux trois onglets) : **« Tous les sièges »** par défaut — dans
    un seul siège, un même face-à-face revient rarement — ou **« Ce siège »**, celui du combat
    cliqué, quel que soit le siège choisi dans la page. Un seul siège relevé : « Tous les sièges »
    reste affiché, désactivé, la raison en infobulle. À côté, **le résultat** (`Segmented` : Tous,
    Victoires, Défaites, demande de l'utilisateur, commun aux trois onglets, `filtrerGroupes`) :
    ⚠️ il filtre **la liste seulement** — les chiffres restent ceux de tous les combats, un WR sur
    les seules victoires ne dirait rien ; aucun combat retenu, la fenêtre le dit. Puis **qui**
    (`Segmented` : « Toute la guilde » ou le **nom du membre** qui a mené le combat cliqué, demande
    de l'utilisateur) : lui aussi filtre **la liste seulement** (les deux tuiles montrent déjà la
    guilde et le membre), commun aux trois onglets, « Toute la guilde » d'abord — même ouverte depuis
    le détail d'un membre. Les trois contrôles côte à côte quand ils tiennent, l'un sous l'autre au
    doigt.
    - ⚠️ **Un attaquant inconnu** (combat sans attaquant relevé) : ses combats ne se distinguent pas
      de ceux des autres attaquants inconnus — sa tuile n'a pas de chiffres (« — », la raison
      dessous ; `joueur` null dans `faceAFace`), et son choix reste affiché, désactivé, la raison
      en infobulle.
  - **Les chiffres** : ceux de **la guilde** et ceux du **joueur** qui a mené le combat cliqué (ses
    combats à lui sous cet angle) — le WR en grand, sur les résultats connus, et combats,
    victoires, défaites dessous.
  - **Les combats** retenus, siège par siège du plus récent au plus ancien (sous le nom du siège
    sur « Tous les sièges »), en cartes de combat avec leur attaquant ; le combat cliqué y est
    marqué. Par pages de `FACE_A_FACE_PAR_PAGE` (12 : des rangées pleines à deux, trois ou quatre
    colonnes), le pager en tête ; un autre onglet, une autre portée ou un autre résultat ramène à la
    première page.
  - **Une fenêtre très large** (1400 px, demande de l'utilisateur) : les cartes s'y rangent au pas
    de celles du détail (19 rem), jusqu'à quatre colonnes à la souris ; au doigt, une seule, jamais
    plus large que la boîte. ⚠️ **La liste n'a pas de défilement à elle** (demande de
    l'utilisateur) : seul le corps de la fenêtre défile, quand l'écran est trop bas.
  - ⚠️ **Rien n'y bouge sous le doigt** : la **boîte a une hauteur fixe** (90 % de l'écran, comme
    la fenêtre des runes exclues) — une page plus courte, un filtre, un autre onglet ne la
    recentrent pas ; les trois aides sont superposées dans la même case (la hauteur de la plus
    longue, une seule visible), le pager reste en tête de la liste. Une fenêtre qu'on consulte :
    la croix pour sortir, aucune action.
  - ⚠️ **Un combat dont une équipe est inconnue ne s'ouvre pas** (`faceAFaceConnu` : sans elle,
    pas de face-à-face à montrer) — pas de rôle de bouton, la raison en infobulle.
  - Le bouton « Ajouter à une recommandation » garde son propre geste : la carte est une
    `ZoneCliquable` imbriquée, qui laisse à un contrôle posé en elle son clic et ses touches.
- **Ajouter une offense à une recommandation** : chaque carte de combat (les combats de la guilde,
  les attaques d'un membre) porte, au bout de sa ligne d'en-tête, le bouton « Ajouter à une
  recommandation » (icône liste +). Il ouvre une fenêtre
  ([AjoutOffenseReco.tsx](../../../src/components/siege/AjoutOffenseReco.tsx), calcul dans
  [ajoutOffenseReco.ts](../../../src/lib/ajoutOffenseReco.ts), la même fenêtre que depuis
  [Mes équipes](../compte/feat-equipes.md)) : les trois monstres de l'attaque deviennent
  un deck, les trois de la défense battue sa **défense visée**, sans note de fiabilité (un jugement
  de l'auteur, pas un taux de victoire) ; ni runes, ni stats, ni sets : les combats ne les donnent
  pas.
  - ⚠️ **Toujours affiché, actif sur une VICTOIRE aux six monstres connus** — seule une victoire
    dit que l'offense bat la défense, et un deck se compose de monstres des données chargées. Sur
    une défaite, un résultat inconnu ou un monstre absent (journal jamais ouvert, monstre hors des
    données), désactivé, la raison en infobulle.
  - **La fenêtre** montre le combat, puis une ligne par recommandation qui dit d'avance ce que fera
    le clic : **« Nouveau deck »** ; **« Défense ajoutée à son deck »** quand l'offense y est déjà
    (même équipe au sens de `cleEquipe`, [modele.md](feat-recommandations/modele.md)) ;
    **« Déjà dedans »**, désactivée, quand elle y bat déjà cette défense. ⚠️ **Jamais de doublon** :
    une offense déjà recommandée ne refait pas de deck. Une recommandation neuve (« Nouvelle
    recommandation », dans le pied) reçoit le deck à la place de son deck vide.
  - Dans une recommandation de salon, le deck qui reçoit l'offense est **« Modifié »** tant
    qu'il n'est pas publié : la page Recommandations le retrouve d'un interrupteur pour y poser
    stats et sets ([interactions.md](feat-recommandations/interactions.md#modifiés)).
  - La fenêtre **reste ouverte** après un ajout : la ligne passe à « Ajoutée », on peut ajouter
    ailleurs ; « Voir les recommandations » mène à `#/siege/recommandations` — après un ajout
    dans une recommandation de salon, il devient « Voir mes modifications » et la page s'ouvre
    filtre « Modifiés » allumé. La liste a une
    **hauteur fixe** : une recommandation créée ne regrandit pas la fenêtre (recentrée, elle ferait
    bouger le bouton touché).
  - ⚠️ **Les recommandations partagées viennent de Discord.** La page lit les salons **en
    arrière-plan** à son ouverture (`useDiscord`, comme la page Recommandations,
    [synchronisation-discord.md](feat-recommandations/synchronisation-discord.md)) quand Discord
    est activé et qu'une autre page ne vient pas de les lire : la fenêtre les propose déjà, chacune avec le nom de son salon. Éteint, rien ne
    part. Une zone à **hauteur réservée**, sous le combat, dit l'état de Discord :
    - **pas connecté** (jamais connecté, déconnecté, connexion en attente de son code) : la phrase
      le dit, et « Se connecter à Discord » mène à la page Recommandations, où l'on se connecte ;
    - **lecture des salons** en cours ; **Discord injoignable** (les recommandations partagées sont
      celles de la dernière lecture) ;
    - **connecté** : une recommandation d'un salon se publie ensuite depuis la page
      Recommandations. L'ajout est une modification de la copie locale (état « modifiée »),
      **jamais publiée d'office**.
  - ⚠️ **Le premier monstre d'une équipe du journal est son leader.** Le deck garde l'ordre du
    combat, et le slot 0 d'un deck porte le lead. Établi : le `leader_unit` des replays relevés est
    le premier monstre de l'équipe au journal du même combat (10 sur 10), et au replay (22 sur 22).
    Une offense déjà recommandée avec un autre leader ne se reconnaît pas : elle fait un deck de
    plus, sans rien perdre.
  **Une défense** : ses trois monstres, son joueur, ses combats gagnés sur les combats
  subis, son WR. ⚠️ Côté défense, la page dit **gagnés** ou **perdus**, jamais « tenus ». Des monstres jamais montrés par le jeu : « monstres non vus en jeu » (une équipe
  inconnue dans un combat : « ? »).
- ⚠️ **Les défenses se reconstituent d'après les COMBATS du siège** (`DefenseCombats`), jamais
  d'après les decks : une défense = un défenseur et une équipe (ses trois monstres, quel que soit
  leur ordre), et les combats où elle a été attaquée. Pas besoin d'ouvrir en jeu les défenses de
  chaque joueur : les monstres viennent du journal de chaque combat ; les combats sans journal
  forment, par défenseur, une défense aux monstres inconnus. Sur le siège relevé : 101 défenses
  de la guilde (100 aux monstres connus) sur 235 combats, 89 défenses adverses sur 204.
- **Les filtres**, sous les guildes (`FiltreSiege`, `filtrerCombats`, `filtrerDefenses`) : le
  **résultat** (tous, victoires, défaites), des **monstres** — choisis parmi ceux vus dans ce
  siège, les plus fréquents d'abord (`monstresDuSiege`) ; ils doivent TOUS être dans la même
  équipe — et le **côté** où les chercher (attaque ou défense, en attaque, en défense ; désactivé
  sans monstre choisi). Ils s'appliquent aux combats et aux défenses du détail, des deux angles, et restent
  d'un siège à l'autre. Au-dessus des combats, leur **bilan** (`bilanDesCombats`) : combien, gagnés,
  perdus, taux de victoire sur les résultats connus.
  - ⚠️ Un combat ou une défense aux monstres **inconnus** ne passe jamais un filtre de monstres :
    on ne sait pas s'il les contient. Le résultat ne filtre pas les défenses (chacune a des
    victoires ET des défaites), ni « en attaque ».
- ⚠️ **Decks inconnus** (`sources.defenses` faux : la carte vue après la fin du siège ne les donne
  plus) : aucun membre n'affiche « 0 déf. », la colonne Decks dit « — ». Les défenses, elles, se
  reconstituent quand même d'après les combats.
- ⚠️ **Toute la largeur, en grilles de cartes** (`Grille`) : autant de colonnes que la place en
  permet, d'une largeur minimale par sorte de carte (12 rem un membre, 14 une défense, 19 un
  combat) — trois à six à la souris, une ou deux au doigt. Une ligne par membre étalée sur la
  largeur laissait tout son milieu vide. Les chiffres des cartes sont abrégés (« 10 att. », « 9 V »,
  « 1 D ») ; le texte entier est dans l'infobulle. Un seul rendu pour les deux formats, vérifié aux
  deux ([tests/rendu/siege-statistiques.test.tsx](tests/rendu/siege-statistiques.test.tsx)).

## Le compte rendu d'un membre

Le bouton **« Compte rendu »**, au titre des attaques de **Membre › Détail**, ouvre une fenêtre
([SiegeCompteRendu.tsx](src/components/siege/SiegeCompteRendu.tsx), calcul dans
[compteRenduSiege.ts](src/lib/compteRenduSiege.ts)) : après un siège, écrire ce qu'on retient du
siège d'un membre, pour le lui transmettre. Pas de vue de plus (choix de l'utilisateur) : le compte
rendu part des attaques qu'on vient de relire.

- ⚠️ **N'importe qui écrit** (décision de l'utilisateur) : un officier sur un membre, un membre
  sur lui-même. Les notes restent sur l'appareil de celui qui les écrit.
- **Une synthèse** en tête (1 500 caractères au plus, `SYNTHESE_MAX`), puis **chacune de ses
  attaques**, dans l'ordre où il les a jouées (`attaquesDuCompteRendu`) : la carte du combat, et
  une note dessous (1 000 caractères, `NOTE_MAX`). Les textes sont des `ZoneTexte`, trimés à la
  sortie du champ.
- **Une équipe conseillée par attaque** (demande de l'utilisateur : conseiller une équipe après
  un loupé), victoire comme défaite. Sous la note, « Conseiller une équipe » ; une fois choisie,
  l'équipe prend la place du bouton, à la même hauteur, avec « Modifier » et « Retirer ».
  - ⚠️ **Une étape de la même fenêtre** (« Conseiller une équipe · Attaque n »), pas une fenêtre
    de plus : deux `Modale` empilées se fermeraient ensemble à Échap. Pied : « Retour »,
    « Valider » — à la place de « Publier… ». ⚠️ La croix, Échap et le voile y ramènent à
    l'écriture, comme « Retour » : sortir de l'étape (aucune recommandation ne vise la défense,
    par exemple) ne ferme jamais le compte rendu. Revenu à l'écriture, l'attaque est remise sous
    les yeux, son geste de conseil focalisé.
  - **D'abord les offenses des recommandations** de la page qui battent la défense attaquée
    (`conseilsPossibles`) : reconnue comme dans la vue Défenses (`cleEquipe` : même chef, les
    deux autres dans n'importe quel ordre), la plus fiable d'abord, une équipe donnée par
    plusieurs recommandations une seule fois, avec leurs noms, la précision de la défense et les
    étoiles. Les recommandations masquées ne sont pas proposées. Défense inconnue (journal jamais
    ouvert) ou que rien ne vise : c'est dit.
  - ⚠️ **Sans connexion à Discord, c'est dit au-dessus des offenses** (demande de
    l'utilisateur : des recommandations ne sont parfois que dans un salon), avec « Se connecter à
    Discord » — dans l'application de bureau, le code se colle dans l'étape, comme pour publier ;
    sur le site, Discord ramène à Siège › Statistiques. Connecté, la lecture des salons de la page
    ajoute leurs recommandations à la liste sans rien en dire (décision de l'utilisateur) ; rien
    non plus pendant la lecture : une zone qui disparaîtrait à sa fin ferait remonter les offenses.
    Une fois montrée, sa place reste jusqu'à la fin de l'étape : le clic qui connecte ne fait pas
    remonter les offenses sous le pointeur.
  - **Puis les trois places de l'équipe**, le chef en premier : reprendre une offense les
    remplit, ou chacune se compose au sélecteur de monstre (sans les monstres perso, qui n'ont
    pas de `com2usId` à publier). ⚠️ Les offenses sont AU-DESSUS : en
    reprendre une remplit les places, sous elle — la ligne touchée ne bouge pas.
  - Une place peut rester vide ; trois places vides ne font pas un conseil (« Valider »
    désactivé, avec sa raison). Place vide et place remplie ont la même hauteur : placer un
    monstre ne fait pas descendre les suivantes.
  - **Le clavier** : l'étape reçoit le focus à son ouverture ; un monstre choisi passe à la
    place vide suivante, puis, le trio complet, à « Valider » ; retirer un monstre rend le
    focus à sa place, retirer un conseil au bouton qui le remplace. Échap dans un sélecteur
    de monstre ferme sa liste, puis le vide, sans quitter l'étape.
- **Un siège choisi** : sur « Tous les sièges », le bouton reste affiché, désactivé, et dit
  pourquoi. La fenêtre, hors du flux, laisse le détail à sa page ; le siège en sous-titre, croix de
  fermeture.
- ⚠️ **Une fenêtre en deux temps** (décision de l'utilisateur), le bouton principal du pied à la
  même place dans les deux :
  1. **Écrire** (« Compte rendu · <joueur> ») : la synthèse et les notes. Pied : « Fermer »,
     « Publier… » — désactivé, avec sa raison, s'il n'y a ni synthèse ni attaque.
  2. **Publier** (« Publier · <joueur> ») : où publier, sur Discord — le **serveur** et le
     **salon**, parmi les salons de texte où le membre et le bot écrivent (`salonsEcriture` de
     `useDiscord`, route `salons-ecriture`). ⚠️ **D'office, le salon au nom du joueur**
     (demande de l'utilisateur ; `salonDuJoueur`,
     [salonsDiscord.ts](../../../src/lib/salonsDiscord.ts)), sur n'importe lequel de ses
     serveurs : les noms mis à plat (sans majuscules, accents, tirets, espaces ni emojis), le nom
     exact d'abord, puis un nom qui contient l'autre, puis un nom à une ou deux lettres près ; un
     nom de moins de trois lettres, seulement exact. Les salons du service (`blacksmith-reco…`,
     `blacksmith-siege…`) n'en sont jamais. Rien qui ressemble assez : le dernier salon choisi,
     retenu le temps de la session — le salon d'un joueur ne l'est pas, pour ne pas suivre au
     joueur suivant. Un salon choisi dans la fenêtre l'emporte jusqu'à sa fermeture ;
     puis l'**aperçu** de ce que le bot postera, à son image : l'en-tête, la synthèse, et pour
     chaque attaque son résultat, les petites icônes des deux équipes sur une ligne, puis la
     note et l'équipe conseillée. Pied : « Retour », « Publier ».
  - ⚠️ **Pas connecté à Discord : on se connecte DANS la fenêtre** (demande de l'utilisateur :
    ne pas quitter le compte rendu en cours). Une zone à hauteur réservée le dit, avec ce que
    Discord donnera à l'app ; « Se connecter à Discord » ouvre le navigateur du système
    (`connecter` de `useDiscord`), puis la même zone reçoit le code affiché par le site (le corps
    du dialogue de la page Recommandations, `CorpsCodeBureau`), « Se connecter » ou « Annuler ».
    Connecté, les salons se lisent. Jamais un lien vers la page Recommandations. Une connexion
    expirée pendant la publication ramène à ce bouton, les notes en place. Aucun salon où
    écrire : c'est dit, avec les droits que le bot doit avoir.
  - **L'issue** : « Publié dans #salon » (en combien de messages) et « Ouvrir dans Discord » ;
    sinon la raison (pas le droit d'écrire, le bot sans droit d'intégrer des liens, Discord qui
    limite ou injoignable, connexion expirée — Discord s'éteint alors, comme ailleurs).
  - **La dernière publication est retenue** avec le compte rendu (date, salon, lien) et rappelée
    à la fois suivante : publier à nouveau poste de nouveaux messages, sans toucher aux anciens.
  - **Ce qui part** (`compteRenduAPublier`) : le nom du joueur et le siège tels que la page les
    affiche, la synthèse, et pour chaque attaque les six monstres par leur `com2usId` (un
    journal jamais ouvert : inconnus), son résultat, la note et l'équipe conseillée s'il y en a
    une. Le message (noms et icônes
    tirés des données du service) et son découpage se font sur le service
    ([service-discord.md](feat-recommandations/service-discord.md) § « Compte rendu de siège »).
- **Une note et un conseil restent attachés à leur combat** (`cleAttaque`) : son heure, l'attaquant et le
  défenseur — ni la base ni les monstres, qu'un journal ouvert plus tard complète.
- **Conservée comme le reste du travail** (`useComptesRendusSiege`, clé
  `swblacksmith-siege-comptes-rendus-v1`, par `saveLocal`), seulement si le joueur garde ses
  données, et dans une session de l'application de bureau. Relue avec méfiance
  (`lireComptesRendus`) : une entrée qui n'a pas la forme attendue est écartée (un conseil : trois
  places, chacune un `com2usId` ou vide, au moins une remplie), un texte trop long coupé. Un compte
  rendu gardé avant les conseils se relit sans eux. Un compte rendu vidé disparaît du stockage.

## Les sièges sur Discord

Un membre qui a le plugin publie ses sièges dans un salon Discord ; un membre sans plugin ni
application de bureau les relit pour avoir la même page.

### Le fichier d'un siège — [siegePublie.ts](../../../src/lib/siegePublie.ts)

- ⚠️ **Un fichier par siège** (`fichierDuSiege`, format `swblacksmith/siege`, version 1), carte
  comprise : le siège tel que la page le reçoit (`SiegeReleve`), la guilde du publieur, la saison et
  la liste des membres telles qu'il les avait vues. 120 à 360 Ko sur des sièges réels ; une saison
  dans un seul fichier, ou dans une seule réponse du service, approcherait les 4,5 Mo d'une requête
  Vercel. **Sans `moi`** : le lecteur n'est pas le publieur.
- ⚠️ **Relu avec méfiance** (`lireFichierSiege`) : chaque champ, jusqu'au fond de l'historique de la
  carte, a son type et ses bornes (3 guildes, des noms de 100 caractères, 3,5 Mo en tout). Un fichier
  qui s'en écarte est **écarté en entier**, jamais réparé ; un champ inconnu n'est pas recopié.
  Vérifié sur des sièges réels : chacun se relit identique.
- **Le plus complet l'emporte** (décision de l'utilisateur), pas le dernier publié
  (`completude`, `comparerCompletude`), dans l'ordre : le plus de combats, le plus de combats aux
  monstres connus, le plus de temps de carte suivi ; à égalité, le plus récent publié.
- **Les relevés d'un salon** (`assemblerReleves`) : un siège par match, le plus complet, du plus
  récent au plus ancien comme ceux du plugin ; la saison et les membres les plus récemment vus ; ma
  guilde, celle du siège le plus récent.
- **« Moi », c'est le lecteur** (`moiParNom`) : l'invocateur du compte importé, retrouvé par son nom
  parmi les joueurs de la guilde (un nom d'invocateur est unique sur un serveur du jeu) ; sans
  compte importé, ou absent de la guilde, personne — aucune ligne marquée. L'angle « Membre »
  s'ouvre alors sur le premier membre par son nom (`membreDeDepart`).

Le service qui les publie et les relit : [service-discord.md](feat-recommandations/service-discord.md)
§ « Sièges » ; le salon à créer : [installer-le-bot.md](feat-recommandations/installer-le-bot.md).

### Lire — [useSiegesDiscord.ts](../../../src/hooks/useSiegesDiscord.ts), [SiegeSourcesDiscord.tsx](../../../src/components/siege/SiegeSourcesDiscord.tsx)

- ⚠️ **Rien ne se lit sans s'être connecté à Discord** : la page lit l'index des salons
  `blacksmith-siege…` (`useIndexSieges`) une fois Discord connecté, comme les recommandations. Une
  relecture des recommandations pendant ce temps ne l'efface ni ne le relit.
- **Une source** : avec le plugin, **ses relevés d'abord** (décision de l'utilisateur) ; chaque salon
  lisible s'ajoute au choix « Source », qui n'apparaît qu'à partir de deux sources (`ChoixSource`).
  Sans le plugin, le premier salon qui a des sièges. Le choix est retenu le temps de la session.
- **Les fichiers d'un salon, un à un** (`useSiegesDuSalon`), le plus récent d'abord : la page
  s'affiche dès le premier, « Chargement des sièges… (n/N) » le temps des autres. Un fichier lu est
  gardé le temps de la page ; un échec du réseau se relit au passage suivant.
- **Tant qu'aucun siège ne s'affiche**, la zone « Les sièges sur Discord » (`ZoneDiscord`, hauteur
  réservée) dit où en est Discord :
  - **pas connecté** : « Se connecter à Discord » sur la page ; sur le site, la connexion **revient
    aux statistiques** (`login?retour=statistiques`), pas aux recommandations ; dans l'application
    de bureau, le code se colle dans la zone (`ConnexionParCode`) ;
  - la lecture des salons ; Discord injoignable ou qui limite, avec « Réessayer » ;
  - **aucun salon lisible** : c'est dit, avec « Le guide du bot » (`#/bot-discord`) ;
  - un salon sans siège ; des sièges en chargement ; des sièges illisibles.
- Lus sur Discord, les sièges ont **la même page** que ceux du plugin, sans « Publier sur Discord ».

### Publier — [SiegePublication.tsx](../../../src/components/siege/SiegePublication.tsx)

- **« Publier sur Discord »**, au bout de la rangée des choix (siège, angle, vue, membre), sur les
  relevés du plugin seulement — un membre choisi plus tôt dans la rangée ne le déplace pas. Il
  publie le siège choisi, ou **tous** sur « Tous les sièges » (`siegesAPublier`).
- **La fenêtre** : la règle en une phrase (un message par siège, le plus complet l'emporte), l'état
  de Discord et le salon (hauteur réservée), puis **chaque siège et ce que fera le clic**, dit
  d'avance (`etatDePublication`) : « Pas encore sur Discord », « Plus complet que celui du salon :
  il le remplacera », ou « Déjà sur Discord, au moins aussi complet » — celui-là ne part pas.
  Pied : « Fermer », « Publier » — désactivé, avec sa raison, sans connexion, sans salon, ou quand
  rien n'est à publier.
- **Le salon** : parmi les salons `blacksmith-siege…` où le membre et le bot écrivent ; le dernier
  choisi est retenu le temps de la session. Aucun : c'est dit, avec les droits du bot.
- ⚠️ **Pas connecté : on se connecte DANS la fenêtre**, comme pour le compte rendu.
- **L'issue, siège par siège** : « Publié » ou « Complété : l'ancien message est remplacé », et
  « Ouvrir dans Discord » ; sinon la raison (déjà plus complet sur le salon, pas le droit d'écrire,
  le bot sans droit de joindre des fichiers, connexion expirée — la suite s'arrête —, Discord qui
  limite ou injoignable). Puis l'index se relit : les états suivent ce que le salon porte.
- **Ce qui part** (`fichierDuSiege`) : le siège tel que la page le reçoit — les noms et identifiants
  des joueurs des guildes du siège, ses combats, sa carte —, la saison et la liste des membres. Des
  données du jeu, publiées d'un geste dans un salon de la guilde.

## Les données

### Lire les fichiers — [bureau/swexGuilde.ts](bureau/swexGuilde.ts)

- **Les fichiers** de l'invocateur suivi : `SWBlacksmith/<nom>-<id>/guilde.jsonl.gz` (l'archive,
  une session finie par bloc) puis `guilde.live.jsonl` (la session en cours), dans le dossier du
  plugin trouvé comme celui du compte live (`dossierDuPlugin` de
  [bureau/swexLive.ts](bureau/swexLive.ts) : par l'identifiant, jamais un autre invocateur). Seules
  les sessions de cet invocateur comptent (`parcourirLignesGuilde`), et seuls les événements de
  siège (`estEvenementSiege`).
- ⚠️ **Rien ne se relit deux fois.** Une session de siège pèse plusieurs Mo (le plugin n'écrit plus
  une vue inchangée, mais la carte change à chaque attaque).
  - **L'archive** se lit bloc par bloc : un bloc ne change plus une fois écrit, l'accumulateur des
    blocs déjà lus est gardé (`CacheGuilde.accu`), seuls les blocs ajoutés depuis sont posés. Une
    archive qui ne commence plus par les blocs connus se relit en entier.
  - **La session en cours** se lit comme le compte live (`lireLive`) : seules les lignes ajoutées,
    posées sur un accumulateur à elle (`CacheGuilde.live`), parti d'une **copie** de celui de
    l'archive — elle n'entre jamais dans celui-ci, sinon elle serait comptée une seconde fois
    quand elle s'archive. Elle repart de zéro si le fichier est réécrit (connexion) ou que
    l'archive a changé. Son en-tête n'étant que dans le premier morceau, la lecture retient d'un
    morceau à l'autre que la session est celle de l'invocateur (`suite` de `parcourirLignesGuilde`).
- Sur un dossier réel (une session de 39 Mo) : 170 ms la première lecture, 2 ms ensuite.
- **Le processus principal** ([bureau/swex.ts](bureau/swex.ts)) lit à la demande de la page
  (`bureau:swex-sieges`), une lecture à la fois, et lui signale tout changement d'un fichier de
  guilde (`bureau:swex-sieges-changes`, 0,3 s après la dernière écriture) ou du dossier suivi. Rien
  n'est écrit, ni dans le dossier de SWEX ni dans l'app.

### Les relever — [siegeStatistiques.ts](src/lib/siegeStatistiques.ts)

Calcul pur, testé par [tests/siege-statistiques.test.ts](tests/siege-statistiques.test.ts) ; la
lecture, par [tests/bureau-swex-guilde.test.ts](tests/bureau-swex-guilde.test.ts). Un siège est
identifié par son `match_id` ; chaque écran qui en parle le complète.

| Écran (commande) | Ce qu'on en tire |
| --- | --- |
| `GetGuildSiegeMatchupInfo`, `…ForFinished` | le match (début, fin), les guildes (place, rang, score, membres ayant joué, attaques, monstres utilisés), les joueurs, les défenses (victoires, nuls, défaites de ce siège) et leurs bases ; les monstres utilisés par chacun de mes membres, les attaques attendues ; d'une carte à la suivante, **les combats de toutes les guildes** (« Le direct ») |
| `getGuildSiegeMatchBattleLogSummary_v2` | **tous les combats du match**, sans monstres ; les monstres utilisés par joueur |
| `GetGuildSiegeBattleLogByWizardId`, `…ByDeckId` | les combats ouverts en détail : leur base, les monstres de l'attaque et de la défense |
| `GetGuildSiegeParticipationInfo` | les défenses de **ma** guilde (victoires, nuls, défaites, bases) ; le match dont elles parlent (`participation_info.match_id`) — la seule source des défenses après la fin du siège |
| `GetGuildSiegeBaseDefenseUnitList`, `GetGuildSiegeDefenseDeckByWizardId` | les monstres d'une défense |
| `BattleGuildSiegeStart_v2` (début de combat, mes attaques seulement) | mes monstres, ceux de la défense et son joueur, la base — même si le journal du combat n'a jamais été ouvert |
| `GetGuildSiegeAttackUnitListInBattle` (un combat regardé en cours) | l'attaquant, ses monstres, le deck et la base qu'il attaque |
| `getGuildSiegeMatchResult` | le rang final, le nombre de guildes, le score de siège et sa variation |
| `GetGuildSiegeRankingInfo`, `GetGuildInfo` | la saison : classement, score, victoires, nuls, défaites — courante, précédente, meilleure |
| `GetGuildInfo` (fiche de la guilde) | la liste de ses membres (`guild.guild_members`, `wizard_id`), celle de **ma** guilde à la dernière ouverture (`RelevesSiege.membres`) |

- ⚠️ **Rien d'inventé** : un écran jamais ouvert en jeu n'a rien laissé. Chaque siège dit ses
  sources (`sources` : carte, résumé, nombre de combats détaillés) ; un combat dont le journal
  n'a pas été ouvert n'a ni base ni monstres ; sans le résumé, les monstres utilisés sont inconnus
  (`null`), pas zéro.
- **Les combats** : ceux du résumé s'il a été ouvert, complétés par le détail du même combat ;
  ceux des journaux détaillés que le résumé n'a pas ; puis ceux que la carte a vus (« Le direct »).
- ⚠️ **La carte se complète liste par liste**, et seulement par une liste non vide : la carte de fin
  de siège (`…ForFinished`) arrive sans les défenses, elle effaçait celles de la carte d'avant.
- ⚠️ **Après la fin du siège, la carte ne donne plus les défenses** (relevé : une carte ouverte le
  lendemain, liste vide). Celles de ma guilde viennent alors de `GetGuildSiegeParticipationInfo`,
  qui l'emporte sur la carte quand il est plus récent ; celles des autres guildes restent celles de
  la carte vue pendant le siège. Aucun deck connu : `sources.defenses` faux, et le bilan par
  joueur dit « inconnu » pour ses decks (`decks: null`). Ces decks ne servent plus qu'à leur
  nombre : les défenses de l'écran se reconstituent d'après les combats (plus haut).
- **Les attaques attendues** (`attendues`) : `max_attack_unit_count` du résumé, ou de la carte sans lui, divisé par 3 (une
  attaque de siège = 3 monstres) — 30 sur le siège relevé, soit 10 attaques par membre, ce que
  compte aussi le jeu. Additionnées sur les sièges où le joueur était, pour « Tous les sièges ».
- **La tour d'une attaque** (`AttaqueSiege.tour`) : en siège, les tours 5★ n'ont pas de
  restriction, les tours 4★ n'acceptent que des monstres 4★ naturels et moins. Le type de la base
  attaquée (`base_list[].base_type` de la carte de CE siège — la disposition peut changer) donne la
  tour (`TOUR_PAR_TYPE`) : **2 → 5★, 3 → 4★**, établi sur données — les 69 défenses vues sur des
  bases de type 3 n'ont que des monstres 4★ naturels ou moins, celles de type 2 ont des 5★ ; le
  type 1 (une base par guilde, sans défense vue) est le QG, d'après le joueur : il ne compte pas. Vérifié contre le
  tableau d'un autre outil sur le siège relevé : la même répartition, membre par membre. Une
  attaque dont la base est inconnue n'a pas de tour.
- **Les points d'une attaque** (`AttaqueSiege.points`) : `match_score_var` de l'entrée de journal
  vue de l'ATTAQUANT (`log_type` 1) — vue du défenseur, c'est le gain du défenseur. Une victoire
  dont le journal n'a pas été ouvert n'a pas ses points : le tableau dit alors « — », jamais une
  somme partielle.
- **Le bilan par joueur** (`bilanParJoueur`) : pour chaque joueur d'une guilde, ses attaques, ses
  victoires et défaites, ses monstres utilisés, ses decks en défense, et les combats où il
  défendait (gagnés, perdus) — pour cette guilde seulement.
- ⚠️ **Les compteurs des decks ne sont PAS ceux du siège.** `win_count`, `draw_count`,
  `lose_count` des défenses : sur le siège relevé, 527 défaites comptées sur les decks d'une guilde
  que l'autre n'avait attaquée que 237 fois. Ce sont les compteurs du jeu pour chaque deck (le
  journal montre une commande qui les remet à zéro, `ResetGuildSiegeDefenseDeckStat` ; leur
  période exacte n'est pas établie). Les cartes de défense les affichent, avec une phrase qui le
  dit ; **les défenses d'un siège** (victoires en défense de la guilde, d'un joueur) se comptent sur les
  **combats** du siège, où le défenseur est connu (`combatsEnDefense`).

### Le direct — [siegeDirect.ts](../../../src/lib/siegeDirect.ts)

Le résumé des combats n'arrive que si le journal est ouvert en jeu ; la carte, elle, est redemandée
toutes les 30 s tant que l'écran de siège est ouvert. Le plugin garde chaque version de la carte :
leur **suite** dit les combats (`poserDirect`, `completerParLaCarte`).

⚠️ **Hors de l'écran de siège, le jeu ne demande rien** : rien n'arrive. La carte rouverte rattrape
d'un coup les combats manqués ; certains restent sans attaquant jusqu'au journal.
Relevé sur un siège : carte ouverte, un combat est vu 1 s après en médiane, 24 s pour neuf sur dix,
et **88 combats de ma guilde sur 88** y sont nommés, sans le journal.

- **Une variation de compteur est un combat** : `win_count` d'un deck monte quand la défense gagne,
  `lose_count` quand elle perd. Établi sur deux sièges : 672 variations sur 672 sont un combat du
  journal, au même défenseur et au même résultat, daté entre les deux cartes. ⚠️ Seule la variation
  compte (« Les compteurs des decks ne sont PAS ceux du siège ») ; un compteur qui baisse a été
  remis à zéro par son joueur.
- **Une défense abattue** (`defense_deck_status_list`, `status` 3) donne l'attaquant, la base et
  l'heure : `battle_start_time` est l'heure du journal, à la seconde (435 sur 435).
- **Un combat en cours** (`status` 2) donne son attaquant ; la carte ne montre que ceux de ma
  guilde. Si la carte d'après compte **un** combat fini sur ce deck, c'est le sien, gagné ou perdu
  (210 sur 210).
- ⚠️ **La victoire qui prend une tour n'est jamais une défense abattue** : les défenses de la tour
  quittent la carte (40 victoires sur 241). Le combat en cours la nomme ; la nouvelle guilde de la
  tour (`base_list`) est celle de l'attaquant, et `construct_time` moins la protection (1 h en
  saison, 30 min en tournoi) l'heure du combat (96 prises sur 99).
- **Ce qu'elles complètent** : la base et les monstres de la défense d'un combat connu, quand un
  seul combat peut être le sien. Vérifié contre les journaux : 165 bases sur 165, 157 équipes sur
  157.
- **Ce qu'elles ajoutent** : les combats d'**après** le dernier résumé (avant lui, il dit tout).
  ⚠️ L'attaquant d'une **défaite jamais vue en cours** n'est pas dans la carte — celles des autres
  guildes, et les combats livrés carte fermée : il reste inconnu jusqu'au prochain journal, et à
  trois guildes sa guilde aussi (`attack_count` ne la donne pas, une attribution sur deux est
  fausse). L'heure d'une défaite est celle de la carte qui l'a montrée. Un combat sans attaquant
  compte en défense, dans aucune attaque. La page dit combien (`combatsSansAttaquant`), siège en cours seulement.
- **Un début vu le nomme** : mon attaque, ou celle d'un allié regardé en plein combat
  (`GetGuildSiegeAttackUnitListInBattle`), contre le même défenseur, dans les 15 minutes.
- **Les attaques qui restent** à un membre (`manquees`) comptent ses monstres utilisés sur la carte
  (trois au plus par attaque) : une attaque en cours, ou pas encore nommée, est faite.
- **Vérifié par rejeu** des deux sièges, carte après carte : aucun combat faux ni en double.

### L'onglet « Carte »

Un siège suivi en direct, ou rejoué, sur sa carte : sa fiche est
[statistiques-carte.md](statistiques-carte.md).

### ⚠️ Le sens des codes du jeu

Établi par recoupement sur le journal d'un siège joué (439 combats, deux guildes de 25), jamais
supposé — skill `game-data-curation`. Un code mal lu inverse victoires et défaites, ou prête au
défenseur les monstres de l'attaquant.

- **`win_lose`** : 1 victoire, 2 défaite, du point de vue de `wizard_id`. Seul 1 rapporte des
  points (`match_score_var` : 15 en attaque, 5 en défense), 2 jamais. Aucun autre code n'a été
  vu : il reste inconnu (ni victoire ni défaite).
- **`log_type`** : 1 une attaque, 2 une défense. Le résumé donne chaque combat deux fois, une ligne
  de chaque type, au résultat inversé (439 sur 439). Dans une ligne de défense, `wizard_id` est le
  défenseur et `opp_wizard_id` l'attaquant ; `guild_id` est toujours la guilde de `wizard_id`.
  La somme des attaques des joueurs d'une guilde est son `attack_count` (204 sur 204).
- **`view_battle_deck_info`, en objet à une seule équipe** (`{"1": [...]}`, journaux des défenses
  de la guilde, `GetGuildSiegeBattleLog` log_type 2) : c'est la **défense** — 132 des 150 combats
  dont le défenseur avait des decks connus portent l'un de ces decks (les 18 autres, des decks
  vraisemblablement changés pendant le siège). L'attaque n'y est pas : elle reste inconnue, et un
  autre journal du même combat la complète s'il la donne.
- **`view_battle_deck_info`** : [monstres de l'attaque, monstres de la défense], dans les deux
  types — vérifié sur quatre combats vus des deux côtés, et sur les dix attaques du joueur
  (identiques à leur `BattleGuildSiegeStart_v2`). Les runes de la défense ne sont pas données.
- **Le début de mes attaques** (`BattleGuildSiegeStart_v2`) se relie à la **première** de mes
  attaques qui le suit, contre le **même défenseur** (`unit_info.wizard_id` des monstres
  adverses) : dix sur dix, de 12 à 93 s plus tard. Ses deux listes de monstres sont dans l'ordre du
  journal du même combat — gardées telles quelles, sans tri. Un début sans attaque après lui
  (abandonné) ne se relie à rien.
- **L'heure** d'un combat est la même, à la seconde, dans le résumé et dans son journal détaillé
  (75 sur 75) : c'est par elle, l'attaquant et le défenseur qu'ils se relient.
- **`getGuildSiegeMatchResult` ne dit pas de quel siège il parle** : c'est le dernier siège fini à
  son heure (relevé après la fin, avant le début du suivant). Avant la fin du premier siège vu, il
  arrive sans rang : il ne compte pas.
- **Pas de fin de combat** : aucun `BattleGuildSiegeResult` dans les journaux relevés — le jeu ne
  l'envoie plus par les commandes que SWEX voit. Le résultat se lit dans le résumé et les journaux.
- **Un match peut n'avoir que deux guildes** (`match_type` 4 sur le siège relevé) : rien ne
  suppose trois guildes.
- Non lus, sens non établi : `base_status`, `base_type`, le `status` des défenses et le `status` de
  `GetGuildSiegeStatusInfo`.

Les noms des joueurs et des guildes viennent du jeu : jamais dans un test, une fixture ni la
documentation du dépôt. Les fixtures sont fabriquées, de la forme relevée.
