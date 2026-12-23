# Speed tuning — `/speedtune` sur Discord, depuis une capture

⚠️ **Prototype.** Une commande Discord qui lit une capture de l'écran de
préparation d'un combat de siège et répond par le speed tune de l'équipe,
calculé par le moteur de l'outil. Construit pour être essayé avec
l'application Discord de test ; ses limites sont listées plus bas.

Voir aussi : README.md, feat-competences.md, feat-deux-camps.md,
[service-discord.md](../siege/feat-recommandations/service-discord.md).

## Ce que fait la commande

`/speedtune capture:<image>`, dans un serveur où est le bot :

1. Discord appelle `POST /api/interactions` ; la signature Ed25519 de la
   requête est vérifiée (clé publique de l'application), sinon 401.
2. Réponse différée tout de suite (« réfléchit… ») : Discord n'attend que
   3 s. ⚠️ Le calcul n'est lancé qu'après 50 ms : sinon, en occupant le
   processeur 1 à 3 s, il passait avant l'envoi de la réponse.
3. En tâche de fond (`waitUntil` de Vercel) : la pièce jointe est téléchargée
   — seulement sur le CDN de Discord, 25 Mo au plus ; toute pièce jointe
   s'accepte, quel que soit son type annoncé (absent, ou quelconque pour une
   capture collée par Ctrl+V) : ses octets décident. Ni PNG ni JPEG (WebP
   d'une image copiée depuis Discord, GIF, AVIF…), elle est redemandée au
   proxy d'images de Discord, rendue en PNG
   (`format=png`) ; un refus est journalisé avec le type reçu et les premiers
   octets —, lue,
   analysée, puis la réponse différée est remplacée (si Discord refuse le
   message, le refus est journalisé et remplacé par le message de panne) par
   **un seul encart**
   compact, coloré selon le verdict, à la manière des bots de statistiques :
   - la **vignette** : l'icône de l'app (celle du site de production : Discord
     télécharge l'image lui-même, un aperçu protégé la lui refuserait) ;
   - deux **champs côte à côte** : l'**équipe** à régler (les trois icônes
     dans l'ordre de la capture, leader en premier, et son lead s'il vaut en
     siège) et la VIT de la défense à battre (l'adversaire de référence,
     passif compris) ;
   - l'**ordre de jeu**, une ligne par attaquant avec son icône **dans le
     texte** : rang, VIT de combat lue, ✅ ou ❌ cut (le mot des joueurs, en français aussi) ; en dessous, sa VIT de
     fiche (`base + runes`) ou la VIT de combat à viser — dans l'échelle
     de la VIT lue, sans le passif, comme l'écran de préparation — et la fiche
     correspondante, et le sort de vitesse retenu par l'analyse, par son
     **numéro** (S1, S2…) : peu de joueurs en connaissent le nom. Pas de
     tick : la simulation le calcule pour l'ordre, le message ne l'affiche
     pas ;
   - les autres valeurs **précisées** par le joueur (voir ci-dessous) ;
   - la **défense lue**, icônes et noms (l'écran ne montre pas sa VIT) ;
   - en description, ce qui reste **incertain** dans la lecture (deux
     portraits proches) ;
   - sans pied : le set Rapide ne change rien à une VIT de combat (voir plus
     bas) ;
   - sous l'encart, un bouton **« Ouvrir l'outil de speed tuning »** : l'outil
     du site de production (`#/outils/speed-tuning`), pour régler l'équipe à
     la main. Il s'ouvre vide : l'équipe lue n'y est pas reportée.

   Les icônes dans le texte sont des **émojis d'application** du bot
   ([emojis.ts](../../../api/_source/speedtune/emojis.ts)) : nommés
   `m<com2usId>`, utilisables sur tous les serveurs où le bot est installé.
   Ils sont **téléversés d'avance**, une fois par application (test, puis
   production), par `DISCORD_CLIENT_ID=… DISCORD_BOT_TOKEN=… node
   scripts/televerser-emojis-monstres.mjs` ([le script](../../../scripts/televerser-emojis-monstres.mjs),
   `--simulation` pour compter sans rien envoyer) : les 1 171 monstres éveillés
   et obtenables des données, depuis leur icône SWARFARM (celle de l'app), au
   rythme que Discord impose. Une application en porte 2 000 au plus : les
   monstres non éveillés n'y tiendraient pas. Les émojis vivent chez Discord,
   sur l'application (portail Discord › Emojis), jamais dans le dépôt. Un
   monstre qui manque encore est créé à la demande, un à un et dans un temps
   borné : Discord limite les créations, et le compte rendu de siège en
   demandait des dizaines d'un coup. La liste se lit une fois par instance. Il
   faut pour cela `DISCORD_BOT_TOKEN` (celui du service des recos) ; sans lui,
   ou si Discord refuse, le monstre s'écrit sans icône — la réponse ne dépend
   jamais des émojis.

### Une VIT mal lue : demandée — jamais un refus

⚠️ **Les monstres d'abord** : sans eux, l'écran n'est pas reconnu. Une VIT,
elle, n'est jamais une raison de refuser — ni mal lue, ni absente (« Une
capture sans VIT », plus bas) —, et la commande ne demande **jamais une
capture plus grande** : la capture est celle que le joueur a.

- **VIT sûre** (règle de prudence, voir « La lecture de la capture ») :
  prise telle quelle.
- **VIT mal lue** (pas sûre, ou d'une confiance sous 0,75) : elle s'affiche
  « ? » et le message la **demande avant tout calcul**.

⚠️ **Toutes les VIT mal lues se saisissent ensemble** : un bouton,
**« Saisir les VIT (… , …) »** (« Saisir la VIT de … » s'il n'y en a qu'une),
en tête des menus, ouvre une fenêtre de saisie (modale Discord) avec **un
champ par monstre**, « VIT de combat de … », prérempli de la plus probable
des **hypothèses** du lecteur, vide s'il n'en a aucune. Une hypothèse sous
la VIT de base du monstre est écartée (lead, tour et runes s'y ajoutent
toujours). Les VIT saisies (1 à 999) sont prises et le bouton disparaît ;
une seule qui n'est pas une VIT, et rien n'est pris — un message que seul
l'auteur voit le dit. Les boutons d'un message de la 2.4.6, un par monstre,
ouvrent la même fenêtre.

### Une capture sans VIT : la VIT des runes demandée

⚠️ **Une capture dont les cartes ne portent pas de VIT n'est pas refusée** (un
écran du jeu sans pastille, trois portraits recadrés…). La lecture se fait en
deux temps
([interactions.ts](../../../api/_source/speedtune/interactions.ts),
`traiterCapture`) :

1. d'abord **par les VIT** : les attaquants sont les cartes qui en portent —
   la règle qui écarte la défense et la liste des monstres d'un écran entier ;
2. faute de trois cartes qui en portent, **sans les exiger**
   (`vitFacultative`, la lecture de l'app : trois cartes de même taille côte à
   côte, les portraits départagent). Jamais dans l'autre ordre : une capture
   avec VIT se lit toujours par ses VIT.

Lue au second temps, l'équipe n'a aucune VIT : le message pose d'abord **une
question** pour chacun de ses monstres. ⚠️ **Ce qui se demande est la VIT des
RUNES** — le **+X vert** à côté de la VIT sur la fiche du monstre, hors combat
(set Rapide compris) — **jamais la VIT totale ni la VIT de combat** : le joueur
la lit telle quelle, sans calcul, et c'est la seule qu'il trouve facilement
hors combat. Le texte de la question, le titre de la fenêtre, son en-tête,
le libellé de chaque champ (« VIT des runes de … (+X) ») et son exemple (« Le
+X vert de sa fiche, ex. 156 — pas la VIT totale ») le répètent.

- Un bouton, **« Saisir la VIT des runes (… , …) »**, ouvre une fenêtre
  titrée « VIT des runes : le +X vert de la fiche ». ⚠️ **En tête, avant les
  champs, un texte le dit en toutes lettres** (composant Text Display, type 10
  — le titre est limité à 45 caractères) : le +X vert à côté de la VIT sur la
  fiche, un exemple (« 104 **+156** → saisis 156 »), et **pas la VIT totale**,
  celle que le joueur voit en premier. Puis un champ vide par monstre (rien à
  proposer). Un « + » devant le nombre est accepté. Les autres fenêtres (VIT
  mal lue, Effet aug. VIT) n'ont pas d'en-tête.
- ⚠️ **Au-delà de 300, refusé** (message que seul l'auteur voit) : c'est une
  VIT totale tapée par erreur — aucun runage n'y arrive (42 de principale,
  des sous-stats meulées, le set Rapide : 260 environ). `RUNES_SAISIE_MAX`
  d'[etat.ts](../../../api/_source/speedtune/etat.ts).
- La **VIT de combat s'en déduit** (`combatDepuisRunes`
  d'[analyse.ts](../../../api/_source/speedtune/analyse.ts)) : `combatSpeed`,
  VIT de base, lead du premier monstre (filtré par élément) et tour de siège
  (15 %) compris.
- ⚠️ **Ici, le set Rapide se demande** — à l'inverse d'une VIT lue (plus bas).
  Le +X porte le Rapide arrondi à part, le jeu le somme avec la tour et le lead
  avant d'arrondir : la VIT de combat peut perdre **un point** en Rapide.
  Mesuré sur toutes les VIT de base des monstres obtenables et tous les leads
  de siège : 179 couples (VIT de base, lead) sur 456 ; sans lead, 845 monstres
  sur 1 985. Un point décide d'un cut.
- ⚠️ **Demandé pour toute l'équipe, toujours** — une règle, jamais une
  exception par monstre (choix du mainteneur : un monstre questionné et pas
  son voisin déroutait). Après la VIT des runes et avant les cumuls, **un seul
  menu** à choix multiples, « Lesquels sont en set Rapide ? » : une option par
  monstre, qui dit la VIT de combat qu'elle donne (« 288 VIT de combat en
  Rapide (289 sans) », ou « … en Rapide ou non » quand c'est la même), et
  « Aucun ». Au moins un choix (un menu vide ne revient pas au bot) ;
  « Aucun » avec des monstres est ignoré. Les places choisies sont en Rapide,
  les autres non (`combatsSelonRapide` pour les VIT affichées). Le choix est
  rappelé dans « Précisé » (« Set Rapide : **Susano** », ou « aucun »).
- Le résultat le dit en tête (« VIT de combat calculée depuis la VIT des
  runes saisie… ») ; la question, une fois la saisie faite, rappelle chaque
  VIT en « +X » ; la fiche affichée est la VIT des runes saisie, pas une
  déduction. Le reste — cumuls, Effet aug. VIT, ordre de jeu, VIT à viser —
  est celui d'une capture lue.
- Dans l'état, le 5ᵉ champ d'un attaquant vaut `r` (VIT absente, runes à
  saisir), puis `b` (runes saisies, portées par le champ de la VIT, set Rapide
  non précisé), `s` (en Rapide) ou `n` (sans) ; le menu revient sous l'action
  `w`, ses valeurs étant les places choisies (`x` : aucun). Les messages d'avant restent compris (`st3`).

### Ce que la capture ne montre pas : la question

Deux choses font la VIT en combat sans se voir sur l'écran de préparation.
Quand l'une compte, le message pose d'abord la question :

- un **passif de vitesse qui se cumule** (`gain.parCumul` de
  [speedTunePassif.ts](../../../src/lib/speedTunePassif.ts)) : buffs portés
  (Chilling), buffs posés (Miles, Elsharion), tours adverses (Monkey King)…
  48 monstres. Un menu déroulant par passif (ceux qui attendent une réponse
  passent d'abord, dans la limite de cinq rangées de Discord) propose le
  **nombre de cumuls au premier tour**, de 0
  au plafond du passif (10 sans plafond, 24 au plus), chacun avec la VIT qu'il
  ajoute. C'est la case « cumuls » de l'outil
  ([feat-passifs-vitesse.md](feat-passifs-vitesse.md)). Les passifs qui dépendent des PV
  (Shumar, Hellhound…) ne sont pas demandés : au premier tour, les PV sont
  pleins ;
- l'**Effet aug. VIT** des artéfacts, pour chaque attaquant qui **reçoit un
  buff de VIT** d'un sort retenu par l'analyse (de toute l'équipe, sur soi, ou
  sur un allié — n'importe lequel, le lanceur compris). ⚠️ Il se **saisit**,
  comme les VIT mal lues : un second bouton, **« Saisir l'Effet aug. VIT
  (… , …) »**, ouvre sa propre fenêtre, un champ par monstre buffé (« Effet
  aug. VIT de … (%) », de 0 à 60), prérempli s'il est déjà donné. Le bouton
  porte les places des monstres buffés (`e<masque>`) : la fenêtre se répond
  sans relire les kits sur le site, dans les 3 s de Discord. Les menus d'un
  message de la 2.4.6 se comprennent encore.

Pour une **VIT lue** (ou saisie telle quelle), le **set Rapide** ne se demande pas : il ne change rien à l'ordre, ni à qui
se fait cut, ni à la VIT de combat à viser (la VIT lue ou saisie est celle du
combat, qui le contient). Il ne
jouerait que sur la **VIT de fiche** (`base + runes`, le « +X » que le
monstre montre hors combat, Rapide compris comme dans l'app, voir
`swiftFlat` de [speed.ts](../../../src/lib/speed.ts)), d'un point au plus :
le jeu arrondit la somme des pourcentages (totem, lead, Rapide). ⚠️ Les
fiches affichées, l'actuelle comme celle à viser, sont donc celles du **cas
le plus défavorable** : la plus haute des deux VIT de runes déduites, avec et
sans le set (`runesAuPire` d'[analyse.ts](../../../api/_source/speedtune/analyse.ts)) —
l'atteindre donne la VIT de combat dans les deux cas. La fiche à viser se
déduit de la VIT à viser elle-même, pas de l'écart ajouté à la fiche
actuelle. Le message n'en dit rien. Une première version demandait le set
par des boutons sous le résultat ; retirés, ils coûtaient un clic pour un
point d'arrondi.

Le service reste **sans état** : la lecture entière (monstres, VIT, valeurs
déjà choisies, doutes, défense) voyage dans le `custom_id` de chaque menu,
bouton et modale ([etat.ts](../../../api/_source/speedtune/etat.ts), relu
strictement ; une VIT à saisir sans hypothèse s'y écrit 0). Chaque choix revient en
interaction de composant (type 3) — un bouton de saisie (VIT, Effet aug. VIT) y reçoit la
modale (type 9), dont la soumission revient en type 5 — : seul l'auteur de la commande
peut répondre (les autres reçoivent un message que seuls eux voient). Le
doute sur une VIT ne tombe jamais de l'état : il la fait demander. ⚠️ Son identifiant voyage **dans l'état**,
écrit à la commande : les métadonnées du message que Discord renvoie avec un
clic peuvent manquer, et la première version, qui s'y fiait, laissait alors
répondre n'importe qui. Les nombres de l'état s'écrivent en base 36 pour
tenir, auteur compris, dans les 100 caractères ; le message est mis à jour en différé (type 6),
puis remplacé par le résultat une fois tout précisé — les menus disparaissent.

Le message est en français si Discord l'est (`locale`), sinon en anglais ;
aucune mention n'y est possible (`allowed_mentions` vide). Un refus dit
pourquoi : pièce jointe qui n'est pas une image, trop lourde, écran non
reconnu (pas trois cartes côte à côte de monstres reconnus). Une VIT n'en est
jamais la cause.

## La lecture de la capture

`src/lib/capture/`, sans dépendance native ni API de Node : la même lecture
sert le service (empaquetée par esbuild) et l'app, dans le navigateur — l'ajout
d'un counter depuis une capture
([interactions.md](../siege/feat-recommandations/interactions.md)). Seul le
décodage du service reste côté `api/` :

- [decodage.ts](../../../api/_source/capture/decodage.ts) — décodage PNG
  (`pngjs`) et JPEG (`jpeg-js`), pour Node. Plus de 40 millions de pixels :
  refusée avant décodage — pour un PNG, la taille se lit dans son en-tête IHDR
  (un PNG uni de 10 Mo peut annoncer des milliards de pixels). En deçà, toute
  capture passe, même de tout un bureau (`Win + Impr. écran` prend tous les
  écrans : deux écrans 4K font 16,6 millions de pixels) ; un écran 8K se lit
  en 2,3 s avec 0,5 Go de mémoire. L'app, elle, décode par le navigateur.
- [image.ts](../../../src/lib/capture/image.ts) — l'image en mémoire, découpe,
  réduction par moyenne de surface, et la taille annoncée par un PNG.
- [cartes.ts](../../../src/lib/capture/cartes.ts) — les cartes
  **trouvées** dans l'image, quels que soient sa taille et son format :
  téléphone, tablette, fenêtre PC avec ou sans barre de titre, capture
  décentrée, recadrée sur les trois attaquants seuls, ou capture de tout
  l'écran où la fenêtre du jeu n'occupe qu'un coin. Aucune taille, aucune
  position n'est supposée.
  1. **Tous les cadres** de l'image, de toute taille (un bord de 12 pixels au
     moins : un seuil en pixels, pas en part de l'image). ⚠️ La couleur du
     cadre ne compte pas : elle varie (bleu d'un deck préréglé, doré d'un deck
     composé sur le moment, bronze sombre, emplacements vides éteints) ; seul
     son contour sert. Un bord est un écart de couleur de plus de 60 (somme R,
     V, B) entre deux pixels à deux pas l'un de l'autre. Un cadre : un bord
     haut horizontal, qui le couvre d'un côté à l'autre à ses coins arrondis
     près, des bords gauche et droit à mi-hauteur près de ses bouts (3 % de sa
     longueur : plus loin, on prend le bord de ce qui est posé à côté), et un
     bas là où ces bords s'arrêtent ; à peu près carré. Seconde source, pour
     un liseré peu contrasté que l'agrandissement rend flou : trois bords
     hauts de même longueur, à la même rangée et à pas régulier, dont les
     côtés se cherchent jusqu'à la moitié de l'espace entre deux cartes.
  2. **Les attaquants sont les cadres qui portent une VIT** (pastille.ts) :
     sur cet écran, seuls eux l'affichent ; la défense et la liste des
     monstres, aux vignettes presque de même taille, n'en ont pas. Il en faut
     trois de même taille, sur une même ligne, côte à côte à pas régulier,
     dont au moins deux où la pastille porte un nombre net. Plusieurs trios :
     les nombres nets disent **quelles** cartes (celui aux trois nombres
     nets, puis les plus grandes). ⚠️ **Deux rectangles par attaquant** : la
     VIT se lit dans le cadre qui porte son nombre (`vit`), le portrait se
     reconnaît sur le **contour** de la carte (`attaquants`). Le contour :
     parmi **tous** les cadres, le trio qui recouvre ces cartes une à une et
     dont les trois cadres sont, ensemble, les plus grands (sans dépasser
     1,5 fois leur surface : le bord d'une capture posée dans une autre image
     n'est pas un contour). Le trio qui porte les VIT ne suffit pas : seule
     sa première carte y est choisie pour sa taille, et sur un téléphone
     (coins arrondis) le contour ne se trouve que par la rangée, après le bord
     intérieur — une capture en 2340 × 1080 donnait des cartes de 159 pixels
     pour 172, chaque portrait perdait 10 pixels à droite et son score tombait
     de 0,95 à 0,86. Le bord intérieur, plus petit d'un huitième et décalé,
     sortait déjà des découpes essayées (un monstre à 0,41 sur une capture de
     téléphone réduite de moitié). Et la pastille ne se cherche pas dans le
     contour : sur un cadre bleu, sa recherche descend jusqu'au liseré sombre
     du bas du cadre (la VIT 400 de la carte du milieu, sur la même capture).
  3. **La défense** : les cadres de même taille, à droite, sur la même ligne,
     à **leur** contour et à leur taille (un cadre doré fait deux ou trois
     pixels de moins qu'un cadre bleu) ; sinon le symétrique des attaquants
     par rapport au centre ; une capture recadrée sur les attaquants n'en a
     pas.
  - ⚠️ **VIT facultative** (`vitFacultative`) : faute de
    trois cartes portant une VIT, trois cartes de même taille côte à côte font
    l'équipe — la plus grande, puis la plus haute, puis la plus à gauche ;
    six cartes alignées donnent l'offense puis la défense à sa droite, chaque
    trio à son contour comme plus haut. Aucune
    défense n'est alors supposée par symétrie. Un counter de recommandation se
    lit ainsi sur trois portraits recadrés, sans pastille ; les portraits
    départagent ensuite (un trio qui n'est pas de monstres n'est pas
    reconnu). Le bot ne l'active **qu'en second recours**, quand la lecture
    par les VIT n'a pas trouvé l'équipe : sa règle des VIT écarte la défense
    et la liste des monstres d'un écran entier. Il demande alors la VIT des
    runes (« Une capture sans VIT », plus haut).
  4. ⚠️ **Une grande image sans équipe trouvée est relue réduite**
     (`trouverCartesAToutesEchelles`) : de moitié, puis de moitié encore,
     tant que son plus grand côté fait 1 200 pixels ; les cartes trouvées sont
     ramenées à sa taille, et la pastille et les chiffres se lisent sur
     l'image entière. Les seuils de la détection sont au pixel près : agrandie
     ×3, une capture étale ses bords et arrondit ses coins au-delà de ce qu'ils
     couvrent. Une image dont les cartes se trouvent n'est jamais réduite — ni
     la fenêtre du jeu dans un coin d'un écran 4K, dont les petites cartes ne
     survivraient pas à la réduction. Coût : 5 à 9 s pour une image de 3 700
     à 7 900 pixels de large.
- [pastille.ts](../../../src/lib/capture/pastille.ts) — la pastille de
  VIT d'une carte, ce qui en fait un attaquant. La VIT est écrite en blanc
  dans une pastille sombre, en bas à droite de la carte ; la pastille est
  **trouvée** dans la carte, pas placée par des proportions. Son bas : la
  plus basse rangée sombre (plus sombre que 60) qui va jusqu'au bord droit de
  la carte, sur au moins 0,25 fois sa largeur. ⚠️ Cette rangée tolère des
  trous de 2,5 % de la largeur de la carte : en JPEG, les pixels près du cadre
  clair « sonnent » au-dessus du seuil (la fenêtre PC entière en qualité 50
  perdait la pastille d'une carte, et l'écran avec elle). Sans pastille
  trouvée sous 60, une seconde passe prend le sombre sous 90 : floutée, une
  pastille de 8 pixels de haut n'a plus une rangée sous 60 (cartes de
  49 pixels) ; une fausse pastille reste écartée par le nombre net et le
  trio. Au-dessus, les rangées qui
  portent du blanc (plus faible composante d'au moins 150) posé sur du
  sombre, des deux côtés à moins d'un dixième de la carte ; la première qui
  n'en porte plus est le haut. Un portrait n'a pas ce blanc encadré de
  sombre, même quand il est sombre lui-même ou blanc au coin de la pastille.
  À gauche, la zone part du premier blanc (l'icône de vitesse), avec une
  marge ; ⚠️ à droite, la même marge au-delà de la rangée sombre du bas : elle
  s'arrête au coin arrondi de la pastille, et le dernier chiffre la dépasse
  parfois (1 à 2 pixels sur une capture de téléphone en 2640 × 1080, qui
  coupaient le 8 de 328) ; en haut, un quart de la hauteur de la zone (une
  rangée au moins) : le haut d'un chiffre mêle blanc et fond, sous le seuil du
  clair — deux ou trois rangées sur une capture agrandie, qui perdait sinon le
  haut de ses chiffres. Une carte porte un **nombre net** quand sa zone se découpe en deux à
  quatre glyphes : un coin de portrait sombre au reflet clair ressemble à une
  pastille, surtout en JPEG, pas à un nombre.
- [ecranPreparation.ts](../../../src/lib/capture/ecranPreparation.ts) —
  la lecture des cartes trouvées. ⚠️ Aucune position n'est supposée : sans
  trois attaquants trouvés, l'écran n'est pas reconnu. Elle se fait d'un coup
  (`lireEcranPreparation`, le bot et l'app) ou en deux temps : les portraits
  (`lirePortraits`, qui rend aussi le cadre où lire chaque VIT), puis la VIT
  d'un attaquant à la demande (`lireVitesse`). Les deux temps donnent la
  lecture d'un coup ; ils servent à l'overlay Android, qui montre les
  contre-équipes dès les portraits reconnus : une VIT coûte plus à lire
  (de l'ordre de 0,3 s) qu'un portrait à reconnaître (0,05 s). ⚠️ Une VIT fausse donnée
  pour sûre est pire qu'une VIT demandée : hors de 100 à 450 (en
  siège, aucune vitesse réglée n'est sous 100 ; un chiffre perdu, « 66 »
  pour 314, y tombe), sous une confiance de 0,7, ou quand un de ses chiffres
  est presque à égalité avec un autre (écart sous 0,05) sans que la lecture
  agrandie donne le même nombre, la VIT n'est pas sûre. Sous 7 pixels, seul
  l'accord des deux lectures vaut ; sous 6 pixels, la VIT n'est jamais sûre —
  à 5 pixels, les deux lectures se sont accordées sur un « 340 » pour 349.
  Sous 0,75, la commande la demande aussi.
- [portraits.ts](../../../src/lib/capture/portraits.ts) — le monstre
  reconnu à son portrait, porté du projet « Youtube-to-offenses-decks »
  (portraits.py) : zone centrale ramenée à 24 × 24 en Lab, centrée-réduite,
  corrélée à chaque icône de la banque, moins une pénalité d'écart de teinte
  (même dessin, autre élément) ; découpe recalée sur 75 voisines. Les deux
  faces d'une paire collab comptent pour un monstre. Score d'un portrait
  juste : 0,8 à 0,93 ; sous 0,5, l'écran n'est pas reconnu. ⚠️ **En deux
  temps** : comparer les 75 découpes aux 1 171 icônes prenait 0,2 s par
  portrait. Un premier tri, sur un dessin grossi en blocs de 3 × 3 et sur
  les neuf découpes les plus proches de la carte, retient les 96 monstres
  les plus probables ; eux seuls reçoivent leur score exact sur les 75
  découpes (cinq fois plus rapide, signatures comprises). Ce n'est pas une
  garantie, c'est un relevé, comparé à la comparaison complète
  (`reconnaitre(…, exhaustif)`) : sur les 51 portraits reconnus de vraies
  captures de téléphone (à leur taille, réduites à 75 % et 50 % et
  compressées), les quatre candidats rendus et leurs scores sont les mêmes ;
  sur les 1 171 icônes SWARFARM posées dans un cadre, décalées et
  compressées, le monstre reconnu est toujours le même, et 7 fois le
  troisième ou le quatrième candidat change, à un score sous 0,4.
- [chiffres.ts](../../../src/lib/capture/chiffres.ts) — la VIT : seuil
  d'Otsu sur la plus petite composante (l'écriture est claire), découpage par
  colonnes. La hauteur d'un chiffre est celle du glyphe notable le plus à
  droite (le dernier chiffre), pas du plus haut (l'icône de vitesse, grandie
  d'un bout de portrait) ; les colonnes se recomptent dans la seule bande de
  ses rangées, et chaque glyphe se borne à sa plus longue bande d'encre
  continue — un bout de portrait au-dessus ne relie ni ne grandit les
  chiffres. Un morceau collé au bord gauche est l'icône ; un glyphe plus
  large que 0,9 fois sa hauteur est coupé à sa colonne la moins encrée (deux
  chiffres soudés par l'anticrénelage, courant à la taille PC). Le nombre est
  le groupe de glyphes le plus à droite ; l'icône de vitesse en est séparée
  par plus de 0,8 fois la hauteur des chiffres, ou — dès qu'un écart entre
  deux chiffres est connu — par plus de 0,3 fois et le double de cet écart
  (sur un grand écran, l'icône n'est qu'à 0,4 fois, deux chiffres à 0,1).
  ⚠️ **Chaque chiffre se compare à sa taille d'origine** : agrandi à
  12 × 18, un chiffre de 7 pixels n'a plus sa forme (un 9 y ressemble à un
  3). Chaque gabarit est au contraire réduit à la taille exacte du glyphe,
  par moyenne de surface (l'anticrénelage du jeu), sous de petits décalages
  d'une fraction de pixel (hauteur ± 0,5, haut et centre ± 0,5), et corrélé
  à la luminosité brute de la zone (sans seuil), tel quel et flouté (noyau
  3 × 3 de poids 1-2-1), le meilleur des deux comptant : une capture repassée
  par une application qui la redimensionne n'a plus de bord net. La même
  méthode vaut à toutes les tailles. L'ancienne lecture (glyphe agrandi à 12 × 18, sous sa
  découpe et ses huit voisines d'un pixel) sert de second avis : un nombre
  que les deux donnent est lu même quand deux chiffres sont proches. Sous 3
  pixels de haut, un chiffre n'a plus de forme : il n'est pas lu.
- **Les hypothèses**, quand la VIT n'est pas sûre (`hypothesesVit`
  d'[ecranPreparation.ts](../../../src/lib/capture/ecranPreparation.ts)) :
  les 351 VIT possibles (100 à 450) sont classées **en entier** — un chiffre
  qui hésite seul se départage par ce qu'une VIT peut être (549 n'en est pas
  une). Trois glyphes ou plus : la somme des scores de ses chiffres à la
  taille d'origine, sur chaque suite de trois glyphes (un intrus colle parfois
  au nombre : « 3168 » pour 316). Moins de trois — chiffres soudés ou perdus
  par le seuil, « 00 » pour 384 — : **le nombre entier est rendu** à partir
  des gabarits dans la boîte de son encre (chaque chiffre à sa largeur,
  l'espace restant partagé) et comparé à la zone, sans découpage
  (`scoresParSynthese` de chiffres.ts ; moyenne d'un gabarit sur un pixel par
  sa table de sommes cumulées, 16 ms par VIT). Relevé sur les VIT mal lues du
  banc de stress : glyphes à la taille d'origine justes en tête 72 fois sur
  100, y ajouter la lecture agrandie en perdait la moitié ; la synthèse, 50,
  ne sert que sans glyphes.

Dans l'app, la même lecture donne un counter de recommandation :

- [lectureNavigateur.ts](../../../src/lib/capture/lectureNavigateur.ts) — le
  navigateur décode la capture (PNG, JPEG, WebP, image collée), sans
  conversion de couleur ni alpha prémultiplié ; un **Web Worker**
  ([lectureCapture.worker.ts](../../../src/workers/lectureCapture.worker.ts))
  la lit, VIT facultative : 1 à 3 s, l'écran ne fige pas. Le Worker est créé
  à la première lecture, gardé pour les suivantes, et **arrêté après 60 s sans
  lecture** (`REPOS_WORKER_MS`) : la banque décodée ne se libère qu'avec lui,
  et la capture suivante en recrée un. La banque de portraits n'est chargée
  qu'avec lui, ni la page ni le paquet principal ne la portent. ⚠️ La capture
  ne quitte jamais l'appareil.
- [counterDepuisCapture.ts](../../../src/lib/capture/counterDepuisCapture.ts) —
  la lecture devient un deck : la règle du bot pour les monstres (sous 0,5,
  ou absent des données : l'écran n'est pas reconnu ; un second candidat à
  moins de 0,05 est « à vérifier »), les attaquants dans l'ordre, la défense
  lue en défense visée (une place non reconnue reste vide), la VIT ignorée.
  Les corrections faites dans l'aperçu (remplacer, vider) y passent.

Les données voyagent dans le paquet de la fonction. Dans l'app, les gabarits
sont dans celui du Worker ; la banque est un **fichier à part**
(`assets/banque-portraits-<empreinte>.bin`), que le Worker demande à sa
première lecture. Son adresse ne change qu'avec son contenu : une version de
l'app qui change la lecture ne la retélécharge pas. Un échec de chargement rend une panne
et n'est pas retenu : la capture suivante la redemande.

| Fichier | Contenu | Reconstruit par |
| --- | --- | --- |
| `banque-portraits.bin` (2 Mo, format en tête d'`ecrireBanque`, [portraits.ts](../../../src/lib/capture/portraits.ts)) | une signature par icône SWARFARM de monstre obtenable et éveillé (1 171) | `node scripts/construire-banque-portraits.mjs`, après une mise à jour de `public/data/monsters.json` |
| `chiffres-gabarits.json` | les dix chiffres d'Inter 500/600/700, plus ceux relevés sur de vraies captures | `node scripts/construire-gabarits-chiffres.mjs [capture.png 357,367,385]…` (Chromium de Playwright, police Inter installée) ; `--ajouter capture.png 364,396,361` complète le fichier sans le refaire — les captures déjà relevées ne sont pas versionnées, une reconstruction perdrait leurs glyphes |

⚠️ **Inter** est la police installée la plus proche de celle du jeu : seule,
parmi onze familles et quatre graisses, à lire sans erreur les 18 chiffres
relevés sur deux vraies captures (score minimal 0,80). Les captures restent
hors du dépôt (public) : seuls les glyphes normalisés le sont.

## Le calcul

[analyse.ts](../../../api/_source/speedtune/analyse.ts) reprend
l'enchaînement de l'outil ([feat-ecran.md](feat-ecran.md)) : une ligne
vierge par attaquant, le lead du premier filtré par élément
(`siegeLeadFor`), `plateauDeLignes`, puis `analyseAutomatique` avec les kits
(sorts de barre et de buff de vitesse, passifs), adversaire de référence
compris ([feat-deux-camps.md](feat-deux-camps.md)). La VIT de runes vient de
la VIT de combat lue (`runeSpeedForTarget`) : la vitesse de combat
reconstituée est exactement celle lue. Les kits sont lus sur le site lui-même
(`/data/skills/<id>.json`, avec le secret de contournement sur un aperçu
protégé).

**Les sorts et leurs cibles se désignent, s'il y a lieu** : chaque attaquant
peut porter un `choix` (`ChoixAttaquant`), que `analyserEquipe` traduit dans
les choix de l'analyse (`OptionsAuto.choix`, ceux de l'« Ordre des sorts » de
l'outil, [feat-ecran.md](feat-ecran.md)) :

| Champ | Ce qu'il désigne | Absent |
| --- | --- | --- |
| `sort` | le sort de son tour, par son nom ; `''` : aucun sort qui touche la vitesse | le sort retenu du kit |
| `sort2` | le sort de son tour rendu, quand celui de son tour le lui rend ; `''` : aucun | le meilleur sort restant du kit |
| `cible` | l'allié visé par un sort « sur un allié » que le joueur vise : sa place dans l'équipe (lui-même compris), la même pour le tour et le tour rendu ; sans effet sur un sort dont le jeu choisit la cible (*Breeze*, voir [feat-competences.md](feat-competences.md)) | la barre la plus basse |
| `atbChoisi` | les paliers d'un remplissage au choix (buffs retirés par Blade Fan), pour le sort de son tour | aucun palier |

Un sort à taux de réussite ne se lance que désigné, et compte alors comme
réussi. Un nom qui n'est pas dans le kit ne lance rien, une place hors de
l'équipe est ignorée. Le résultat nomme les sorts réellement lancés (`sort`,
et `sort2` pour le tour rendu) ; `sortsLances` les annonce sans calcul, pour
qui laisse choisir. ⚠️ **Le bot ne désigne rien** : sans `choix`,
le calcul est exactement celui d'avant. C'est l'overlay Android, qui appelle
ce même calcul, qui les laisse choisir.

## Configurer l'essai

1. Variable d'environnement Vercel (Preview) : `DISCORD_PUBLIC_KEY`, la clé
   publique de l'application de test (portail Discord, *General
   Information*). `DISCORD_CLIENT_ID` et `DISCORD_BOT_TOKEN` y sont déjà
   (le second sert aux icônes des monstres).
2. Portail Discord, application de test, *Interactions Endpoint URL* :
   `<alias de la branche>/api/interactions?x-vercel-protection-bypass=<secret>`
   — l'aperçu est protégé, Discord ne passerait pas sans le secret de
   contournement. Discord vérifie l'adresse en l'enregistrant (un PING signé,
   puis un faux).
3. Déclarer la commande, une fois, **globalement** — comme en prod :
   `DISCORD_CLIENT_ID=… DISCORD_BOT_TOKEN=… node scripts/enregistrer-commande-speedtune.mjs`
   ([le script](../../../scripts/enregistrer-commande-speedtune.mjs)). Elle
   vaut sur tous les serveurs où le bot est installé, présents et à venir
   (quelques minutes pour apparaître) ; à refaire seulement si la commande
   change (nom, description, options), pas pour un changement du traitement.
   `--serveur <id>` la limite à un serveur, où elle apparaît aussitôt ;
   `--retirer` (avec ou sans `--serveur`) la retire — une commande déclarée
   sur un serveur ET globalement y apparaît deux fois.
4. Un serveur l'obtient en invitant le bot : l'invitation de l'app
   (`/api/discord/invitation`, « Inviter le bot ») porte les scopes `bot` et
   `applications.commands`. Un serveur invité sans ses commandes les obtient
   en réinvitant le bot.

## Limites du prototype

- **Validé sur des captures d'un téléphone** (2556 × 1179, français ; la
  gestion des decks en 2640 × 1080, chiffres de 17 pixels plus fins), **de la
  fenêtre PC** (1417 × 784, 1199 × 682, 1184 × 662 avec la barre de titre ;
  1187 × 646 sans elle ; en anglais et en français), **de l'écran recadré**
  (le milieu seul, les trois cartes seules, plus larges que hautes ou non),
  avec des attaquants à cadres bleus, dorés et bronze (1229 × 415, 596 × 249,
  en français), et de la gestion des decks d'attaque dans une petite fenêtre
  PC (705 × 276, chiffres de 7 pixels). Chaque capture a été lue avec des
  gabarits qui n'avaient pas ses chiffres, telle quelle, réduite, agrandie
  et en JPEG : les cartes sont toujours trouvées, aucune VIT fausse ne passe
  (168 justes, 18 refusées sur 186). Chacune a aussi été posée dans une
  capture de tout un écran (3840 × 2160, 5120 × 1440, 1080 × 2400) : toutes
  lues. Leurs chiffres servent ensuite de gabarits.
- **Une capture très réduite ou très compressée n'est pas toujours lue** :
  sous 6 pixels de haut, les chiffres ne sont pas lus ; à 6 pixels, ils ne le
  sont que si les deux lectures s'accordent ; un JPEG très compressé (qualité
  50 ou moins) de chiffres de 7 ou 8 pixels, ou une capture floutée à cette
  taille, peut être mal lu. Agrandir une capture aux chiffres trop petits n'y
  ajoute rien. La commande demande alors la VIT au joueur, préremplie de la
  lecture la plus probable (juste deux fois sur trois sur le banc de stress).
- **Banc de stress** (19 vraies captures, chacune réduite de ×0,4 à ×3,
  compressée, floutée, recadrée, posée dans un écran 4K — 1 197 VIT) :
  **aucune VIT fausse donnée pour sûre** ; les VIT demandées portent sur des
  chiffres sous 7 pixels, des JPEG très compressés et des captures floutées.
- **Seul l'écran de siège est reconnu** : trois attaquants côte à côte. Les
  quatre monstres en losange d'un autre mode sont trouvés avec leurs VIT,
  mais l'écran est refusé.
- La conversion d'une image ni PNG ni JPEG compte sur le proxy d'images de
  Discord (`format=png`) ; s'il la refuse, le journal de la fonction donne le
  type reçu.
- La tablette et les autres formats de téléphone ne sont vérifiés que sur des
  écrans recomposés.
- Un monstre mal reconnu ne se corrige pas depuis Discord : il fausse le
  résultat, que le message signale comme incertain. Une VIT mal lue, elle,
  est demandée ; absente, c'est la VIT des runes qui l'est.
- **Capture sans VIT** : la VIT de combat déduite de la VIT des runes suppose
  la tour de siège au maximum (15 %), comme tout le calcul.

## Vérifier

**Les vraies captures** se posent en local dans `tests/captures-speedtune/`
(gitignoré : le dépôt est public), et leurs valeurs attendues dans
[attendus.json](../../../tests/captures-speedtune/attendus.json), versionné.
`node tests/run.mjs testCapturesReelles` les lit toutes : telle quelle, chacune
rend ses trois VIT et ses trois monstres ; réduite, agrandie, en JPEG ou
posée dans un écran 4K, aucune VIT fausse. Deux captures aux chiffres de 5
pixels y sont inscrites avec leurs VIT refusées (`vit` à `null`, les vraies
dans `vitReelles`) : c'est la limite actuelle.

[tests/speedtune-capture.test.ts](../../../tests/speedtune-capture.test.ts),
sans aucune vraie capture : écrans recomposés aux positions réelles avec des
portraits synthétiques (sombres, jusque contre la pastille), des cadres de
plusieurs couleurs et des chiffres dessinés depuis les gabarits — téléphone,
fenêtre PC avec et sans barre de titre, tablette 4:3, téléphone 20:9, cartes
plus larges que hautes, attaquants seuls, attaquants à cadres dorés, bronze
et gris, liste des monstres sous l'équipe, rangée de six cartes sans VIT, cartes
plus grandes sans VIT au-dessus de l'équipe, capture de tout un écran 4K,
cartes aux coins arrondis d'un téléphone (le contour de chaque carte rendu au
pixel, la défense à sa propre taille, chaque VIT lue dans un cadre de sa
carte ; de même sans VIT, pour trois et pour six cartes),
capture trop réduite, une seule carte, écran vide ; chiffres de 7 à 9 pixels
lus, de 2 non ; hypothèses départagées en entier, glyphe intrus écarté,
nombre rendu par synthèse ; calcul
sur les vrais monstres et leurs vrais kits (Susano, Chilling, Tarq), fiches
actuelle et à viser au pire du set Rapide ; état
des menus (aller-retour, pire cas sous 100 caractères, refus) ; interactions
signées, réponse différée, question, choix (y compris d'un autre que
l'auteur), VIT mal lues demandées avant tout calcul (un bouton, une modale
au champ prérempli par monstre, saisie invalide refusée en privé, boutons de
la 2.4.6 encore compris), Effet aug. VIT saisi d'un second bouton (une
fenêtre, un champ par monstre buffé, au-delà de 60 % refusé en privé), aucun
pied sous le résultat, capture collée (type annoncé absent ou quelconque) lue, capture
WebP rendue en PNG par Discord, GIF non converti refusé,
et message final devant un Discord simulé. `testCaptureSansVit` : trois cartes
sans VIT non trouvées par la règle des VIT, lues sans elle, six cartes alignées en offense
puis défense, un écran complet lu de même avec ou sans l'option.
`testSpeedtuneSansVit` : la capture sans VIT au bot — l'état (`r`, `b`,
au-delà de 300 refusé), la VIT de combat déduite des runes (même ordre et
mêmes VIT à viser qu'une capture qui les aurait montrées), puis la route :
question qui demande la VIT des runes et pas la VIT totale, un bouton, une
fenêtre dont le titre et l'en-tête disent de saisir le +X de la fiche et pas la VIT totale, aux champs vides, VIT totale refusée en
privé, « +156 » accepté, le set Rapide demandé à toute l'équipe d'un seul
menu (Tarq compris, même si rien ne change pour lui), chaque option avec sa
VIT, « Aucun », une place inconnue refusée, les questions habituelles (cumuls,
Effet aug. VIT), et le résultat qui dit d'où viennent ses VIT et rappelle le
set Rapide choisi.
`testSpeedtuneChoixSorts` : les sorts et les cibles désignés (Mihyang, Kroa,
Yeji and Sapsaree) — aucun choix ou un choix vide ne changent rien, une cible
désignée pour *Gold Please!* change les VIT à viser, une cible désignée pour
*Breeze* ne change rien (le jeu choisit), nommer les sorts retenus ne change
rien, une place hors de l'équipe est ignorée, « aucun sort » pour le tour ou
pour le tour rendu, un sort à taux de réussite lancé une fois désigné, un nom
inconnu qui ne lance rien, les paliers de Blade Fan (bornés à trois, sans
effet sans le sort), et `sortsLances` qui annonce les sorts que le résultat
nomme.
[tests/capture-counter.test.ts](../../../tests/capture-counter.test.ts) : la
lecture devenue un deck de recommandation, et les corrections de l'aperçu.
