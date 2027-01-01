# Bestiaire (`#/bestiary`)

Catalogue consultable de tous les monstres Summoners War. C'est la page
d'origine du projet ; elle reste la **moins centrale** de l'outil (dernière dans
la nav).

Fichier : [BestiaryPage.tsx](src/pages/BestiaryPage.tsx)

## Objectif

Rechercher / filtrer les monstres et voir leurs infos de base d'un coup d'œil.
Elle n'affiche que les **monstres officiels** (`data.monsters`), pas les monstres
perso (ceux-ci ne servent qu'à RTA / Siège).

## Contenu & interactions

### Recherche
[SearchBar.tsx](src/components/SearchBar.tsx) — filtre par nom (insensible à la
casse, `includes`).

### Filtres — [FilterBar.tsx](src/components/FilterBar.tsx)

⚠️ **Liste BLANCHE, tout coché par défaut** — même règle que les filtres de
runes ([compte/](../compte/)) : une pilule cochée est **affichée**,
n'en cocher **aucune** revient à **ne rien vouloir voir**.

- **Élément** : pilules Feu / Eau / Vent / Lumière / Ténèbres / Autre. Multi-sélection
  (toggle). Chaque pilule reprend la couleur de son élément.
- **Étoiles naturelles** : pilules 1★→6★. Multi-sélection. Filtre sur `stars`
  (étoiles à l'invocation, pas l'éveil).
  - ⚠️ Un monstre **sans grade naturel** (`stars === null`) échappe à ce filtre :
    aucune case ne peut le désigner, le masquer le rendrait introuvable.
- **Tri interne** (au sein de chaque groupe d'élément) :
  - `stars_desc` (défaut) : étoiles ↓ puis nom
  - `stars_asc` : étoiles ↑ puis nom
  - `name_asc` : nom A→Z
- ⚠️ **Contrôles de la librairie** : `Pastille`
  pour élément et étoiles, `Selecteur` pour le tri — les mêmes que « Ma box »
  ([compte/](../compte/)) : le même filtre d'élément se présente pareil d'un
  écran à l'autre.

### Paramètres avancés — [FiltresAvances.tsx](src/components/FiltresAvances.tsx)

Un bouton **« Paramètres avancés »** ferme la ligne des filtres et **déroule**
son panneau sous elle : le bouton ne bouge pas, la grille descend. Il dit le
nombre de choix qui s'écartent du défaut (« Paramètres avancés (3) ») ;
« Réinitialiser » rétablit le défaut.

⚠️ **Présenté comme la fenêtre « Chercher monstre » du jeu** : à la souris, une
rangée par famille, l'intitulé à gauche et ses réglages à droite ; les effets
en cases à cocher (case, icône, nom) dans des encarts. Au doigt, le même bouton
et le même panneau vivent dans le tiroir « Filtrer le bestiaire », **en une
colonne** : l'intitulé au-dessus, les effets sur deux colonnes (mise en page
propre, pas celle du bureau tassée).

Le calcul vit dans [filtresBestiaire.ts](src/lib/filtresBestiaire.ts). Cinq
familles, **additives** ; hors des formes, un filtre vide ne filtre rien :

- **Formes** : deux cases indépendantes, **cochées par défaut**
  (`filtrerFormesBestiaire`, [monsterForms.ts](src/lib/monsterForms.ts)). La
  première rangée du panneau.
  - **Jouables uniquement** : les formes qu'un joueur peut posséder
    (`obtainable` de SWARFARM, `estObtenable`). Relâchée, elle montre les
    formes de boss, les anciens doublons (Ifrit `17111` à `17115`) et les
    placeholders à nom coréen.
  - **Formes éveillées** : premier et second éveil (`estEveille`, `stars >
    naturalStars`). Relâchée, elle montre les formes non éveillées, angelmons
    et rainbowmons compris.
  - ⚠️ **Plus larges que les sélecteurs** (`formesJouables`) : la forme
    éveillée qu'une 2A remplace reste affichée — elle se joue, on la possède
    avant le second éveil. Les sélecteurs ne la proposent pas, le Bestiaire
    la montre.
  - ⚠️ Appliqués **après** les déduplications de transformation et de
    collaboration : la forme transformée n'est pas obtenable, et la carte
    gardée doit rester la même que les filtres soient cochés ou non.
  - Le compteur de la grille dit donc, filtres par défaut, « N sur M » : M
    reste le total de la base.
  - ⚠️ **Le défaut, c'est cochées** : le bouton ne compte une forme que
    **décochée** (elle élargit la liste), et « Réinitialiser » la recoche.
    Elles vivent dans le panneau, mais la page les applique **avant** la
    recherche, comme avant ; `filtrerAvances` ne les lit pas.
- **Lead** : la stat (PV, ATQ, DEF, VIT, Tx critiq., Dgts critiq., RES,
  Précision), chacune avec l'**icône de leader skill** du jeu (`leadIconUrl`,
  servie en local), et la zone (Général, Élément, Arène, Guilde, Donjon) du
  leader skill — plusieurs choix d'une rangée valent « l'un d'eux ».
  - Les zones, les stats de base et les détails des compétences restent en
    texte : l'app n'a pas d'icône du jeu pour eux (celles de lead portent
    « LEADER », et une seule icône de stat existe, la VIT).
- **Stats de base** : un minimum et un maximum par stat (`NumberField`), sur
  les valeurs de la fiche (`Monster.stats`). ⚠️ Une stat inconnue n'est écartée
  que si une borne la vise.
- **Effets des compétences** : la logique **Tous** (ET) ou **Au moins un**
  (OU), puis trois familles.
  - Chaque famille est un **encart de cases** (`Case`) : la case, l'**icône du
    jeu** quand l'effet en a une, le nom du lexique (tronqué, entier au
    survol). On reconnaît les effets comme sur un monstre en combat, et deux
    effets au même nom s'y distinguent (« Marque » : Brand et Mark).
  - **Effets bénéfiques**, **effets néfastes** : sur quatre colonnes à la
    souris. **Autres effets** (sans icône dans les données) : la plus longue,
    sur trois colonnes, défile dans son encart, comme en jeu.
  - Pendant le chargement de l'index, chaque encart le dit à la place de ses
    cases.
- **Détails des compétences** : **« Dégâts proportionnels »**, puis trois
  cases : attaque de zone, compétence passive, effet sur coup critique.
  - Dégâts proportionnels : chaque grandeur des formules de l'app, **soi-même
    et la cible distingués** — ATQ, DEF, VIT, PV max (soi-même), PV actuels,
    % de PV restants, PV perdus, niveau, PV max (cible), % de PV restants
    (cible), VIT (cible), VIT comparée à la cible, ennemis en vie, alliés en
    vie, sacrifices accumulés. Plusieurs choix valent « l'un d'eux ». La liste
    vient de l'index : une grandeur nouvelle y apparaît d'elle-même.

Les deux dernières familles lisent l'**index des compétences**
([feat-donnees-monstres.md](../transverse/feat-donnees-monstres.md#index-des-compétences-du-bestiaire)) :

- ⚠️ **Chargé à la demande** : à l'ouverture du panneau, ou dès qu'un filtre de
  compétence est actif — jamais pour le bestiaire seul. Pendant le chargement,
  ces filtres sont désactivés avec leur raison, et la grille dit « Chargement
  des compétences… », **jamais « aucun monstre »** ; un index indisponible le
  dit aussi. Le lead et les stats restent utilisables.
- ⚠️ **Un monstre transformable vaut pour ses DEUX formes** (Bellenus,
  Alexandra…) : ses compétences diffèrent d'une forme à l'autre, on réunit
  leurs profils. Sinon la carte disparaîtrait alors que son autre forme porte
  l'effet cherché.
- Un monstre sans fiche de compétences (monstre perso) est écarté par un filtre
  de compétence : rien ne permet de dire qu'il le respecte.
- Changer un filtre avancé ramène à la première page, comme les autres filtres.

### ⚠️ À la souris — en-tête et barre de « Ma box »

À la souris : un en-tête **« Bestiaire »** et le nombre de monstres de la
base, puis **la recherche** à largeur fixe (`Champ` de la librairie),
**élément et étoiles** sur une ligne, et **le tri** qui ouvre la ligne du
compte et de la pagination — il reste affiché sans résultat. Filtres visibles,
jamais en menus. Au doigt : grande recherche, filtres et tri dans le tiroir.

### Affichage — [MonsterGrid.tsx](src/components/MonsterGrid.tsx) + [MonsterCard.tsx](src/components/MonsterCard.tsx)
- Résultats **groupés par élément** (un bloc par élément dans l'ordre `ELEMENTS`),
  chacun avec son icône, son nom et son compte.
- **Une tuile = le portrait seul, 48 px** : cadre hexagonal coloré selon
  l'élément, image (fallback = initiales). Le nom est dans l'infobulle et
  l'étiquette de la tuile (« Voir la fiche de … »), le reste dans la fiche
  qu'ouvre le clic. La tuile est une `ZoneCliquable` (un vrai `<button>`) :
  focus clavier, Entrée et Espace.
  - ⚠️ **Partagée avec la box du compte** — même tuile, même bloc
    (`MonsterGrid` : un en-tête, puis les portraits) : deux composants
    divergeraient. Ce qui les distingue, ce sont des **options** : `count` (la
    bulle « ×N » d'exemplaires) et la possession des deux faces d'une paire de
    collaboration, que seule la box connaît.
  - ⚠️ **Une marge sous et à droite des tuiles** : un bloc est contenu
    (`content-visibility: auto`), il coupe ce qui dépasse de lui, et la bulle
    « ×N » comme le contour de focus débordent de la tuile d'un bord.
- Si un filtre ne renvoie rien : message « Aucun monstre ne correspond à ces
  filtres. »

### ⚠️ Un monstre transformable n'a qu'UNE fiche

**Bellenus**, les **Sœurs**… existent en **deux entrées** chez SWARFARM : la
forme de départ et la forme transformée. Elles portent le **même nom**, le
**même élément** et la **même icône** — côte à côte, on ne sait pas laquelle est
laquelle, et on ouvre l'une en croyant ouvrir l'autre.

`sansDoublonDeTransformation` ([monsterForms.ts](src/lib/monsterForms.ts)) n'en
garde qu'une, vérifié par
[monstre-formes.test.ts](tests/monstre-formes.test.ts).

- La relation vient du champ **`transforms_to`** de l'API, conservé sous
  `transformsTo`. ⚠️ Il référence un **id SWARFARM**, pas un `com2usId` — d'où
  `swarfarmId`, ajouté aux données pour pouvoir le résoudre.
- ⚠️ **Le lien est BIDIRECTIONNEL** (A → B et B → A) : il ne dit donc pas
  laquelle est « la vraie ». On retient celle au **`com2usId` le plus petit** —
  la forme de départ, celle qu'on invoque et sous laquelle on connaît le
  monstre. Le choix doit surtout être **déterministe** : n'importe quelle règle
  stable conviendrait, mais elle doit donner le même résultat à chaque rendu,
  sinon la fiche changerait sous le curseur.
- ⚠️ **Si l'autre forme est absente de la liste, rien n'est écarté** : le cas se
  produit dès qu'un filtre l'a retirée, et écarter quand même laisserait un trou
  que rien n'expliquerait.
- ⚠️ **Un second éveil n'est PAS une transformation.** Ses deux formes se
  distinguent (nom, icône, stats) et restent toutes les deux — c'est
  `formesJouables` qui les arbitre, et seulement dans les sélecteurs.
- ⚠️ **Les formes non obtenables ne sont pas proposées dans les sélecteurs** :
  formes de boss (Azazel `2003503`, Mouth of Sauron `2003805`…), anciens
  doublons (les Ifrit éveillés `17111` à `17115`, qui doublaient Veromos et ses
  frères), placeholders à nom coréen. `formesJouables` les écarte d'après le
  champ `obtainable` de SWARFARM (`estObtenable`, `src/lib/monsterForms.ts`),
  sans liste d'identifiants à tenir à la main.
- La règle s'applique **au Bestiaire comme à la box du compte** : posséder le
  monstre, c'est posséder ses deux formes. Sur ~3 000 entrées, **58** sont ainsi
  écartées.

### ⚠️ Un monstre de COLLABORATION partage la carte de son équivalent SW

**Satoru Gojo, c'est Werner.** Les collaborations (Jujutsu Kaisen, Street
Fighter, Tekken, Le Seigneur des Anneaux, Demon Slayer…) ajoutent des monstres
sous licence qui sont, mécaniquement, des monstres SW existants **réhabillés** :
mêmes stats, même lead, mêmes compétences. Seuls le nom et le portrait changent.

Les deux occupent donc **une seule tuile** — portrait coupé **verticalement**
(le monstre d'origine à gauche, son jumeau à droite), les deux noms séparés
d'une **virgule** (« Satoru Gojo, Werner ») dans son infobulle et son étiquette.
`sansDoublonDeCollab` / `jumeauDeCollab`
([monsterForms.ts](src/lib/monsterForms.ts)), vérifiés par
[collab-paires.test.ts](tests/collab-paires.test.ts).

- ⚠️ **Le lien est DONNÉ par l'API : `family_id` ≠ `skill_group_id`.**
  SWARFARM donne à chaque monstre sa famille *et* son groupe de compétences.
  Normalement identiques — quand ils divergent, le monstre **emprunte** les
  compétences d'un autre : Werner (famille 30900) porte le groupe 30300, celui
  de Gojo. [link-collabs.mjs](scripts/link-collabs.mjs) écrit le champ
  `jumeauCollab`. **163 paires**, 326 monstres liés.
  - ⚠️ **Ne pas déduire le lien des stats et des compétences.** Une signature
    comparée n'a jamais fini de se tromper : elle échoue **en silence**,
    laissant un monstre dépareillé au milieu de ses quatre frères, visible
    seulement en ouvrant la bonne carte. Quatre champs de SWARFARM seraient à
    écarter un par un — `aoe` (faux dans **14 %** du corpus), l'ordre des
    effets, les effets surnuméraires, le nombre de coups sur des compétences
    sans dégâts — et l'appariement resterait incomplet. Le champ, lui, est
    exact.
  - ⚠️ **Calculé à la GÉNÉRATION**, pas au rendu.
- ⚠️ **Le groupe de compétences ne suffit pas** : il recouvre **trois**
  relations, et une seule doit fusionner deux cartes.
  - **Collaboration** — familles différentes, **mêmes stats et même rareté**
    (un *reskin*). C'est le seul cas qu'on fusionne.
  - **Second éveil** — écart de **+10** entre les familles (Elucia 2A, famille
    10110, groupe 10100) : même monstre à deux stades, déjà arbitré par
    `formesJouables`. Les fusionner masquerait la 2A.
  - **Réutilisation de compétences** — Fairy Queen emprunte celles de Fairy,
    Vampire Lord celles de Vampire, **sans partager leurs stats**. Ce sont de
    vrais monstres distincts : la comparaison des stats et de la rareté écarte
    ainsi 27 faux appariements.
- ⚠️ **Les formes ÉVEILLÉES seulement.** Les entrées non éveillées d'une collab
  portent des noms **coréens** chez SWARFARM (« 에이보르(물) » pour Eivor eau) :
  appariées, elles produiraient des cartes titrées « Mercenary Queen,
  에이보르(물) ». Elles ne servent d'ailleurs à rien ici — on ne joue que des
  monstres éveillés, et la box n'en contient aucune (`class === 6` à l'import).
  - L'éveil se lit **`stars > naturalStars`** : un nat4 éveillé plafonne à 5★,
    un test sur 6★ écarterait la moitié des candidats.
  - Reste **une** paire à nom coréen : « 간달프(빛)(강화) » — une variante
    *renforcée* de Gandalf, doublon technique du jeu, correctement appariée mais
    sans nom anglais chez SWARFARM. On la garde telle quelle : la donnée est
    juste, et lui inventer un nom serait pire.
- ⚠️ **L'appariement se fait à SUFFIXE ÉGAL** : une famille porte cinq éléments,
  et le Gojo eau doit trouver le Werner eau, pas le Werner feu.
- ⚠️ **Un groupe de trois n'apparie rien** : on ne saurait pas qui associer à
  qui, et on préfère ne rien affirmer.
- ⚠️ **La FICHE porte les deux identités elle aussi** : même portrait partagé,
  mêmes deux noms en titre. On vient de cliquer cette carte — la fiche qui
  s'ouvre doit montrer la même chose, sans quoi on croirait s'être trompé.
  - Le portrait est **un seul composant**
    ([CollabPortrait.tsx](src/components/CollabPortrait.tsx)), partagé par la
    carte et la fiche : un `clip-path` recopié divergerait au premier
    ajustement.
  - ⚠️ **Rien à SÉLECTIONNER**, contrairement à un transformable : les deux
    formes de celui-ci ont des compétences différentes, d'où un sélecteur ; une
    paire de collab est le **même monstre**, donc le reste de la fiche vaut pour
    les deux.
  - ⚠️ Sur une **forme transformée**, les deux noms disparaissent : le jumeau ne
    vaut que pour le monstre reçu, et l'en-tête annoncerait sinon une paire qui
    n'existe pas.
- ⚠️ La seconde image est **posée par-dessus et découpée** (`clip-path`), et non
  accolée en deux moitiés : chaque portrait garde son cadrage d'origine, là où
  deux moitiés de 32 px écraseraient les visages. Leur `object-position` est
  **tiré vers l'extérieur** (30 % / 70 %) — les portraits SW centrent le visage,
  et n'en garder que la moitié le couperait en deux.
- ⚠️ **La recherche porte sur les DEUX noms** : la carte s'intitule « Satoru
  Gojo, Werner », et chercher « Werner » ne doit pas rester sans résultat.
- ⚠️ **Noms identiques → un seul affiché.** Certaines collabs reprennent le nom
  SW tel quel (Vendhan, Dyeus) : « Vendhan, Vendhan » se lirait comme un bug.
- La carte gardée est celle au **`com2usId` le plus petit** — l'entrée SW
  d'origine. Comme pour les transformations, ce qui compte est que la règle soit
  **déterministe**, sinon l'affichage changerait sous le curseur.
- ⚠️ **Dans la box du compte, le compte de l'écarté REVIENT à celui qu'on
  garde** : posséder un Werner et un Gojo, c'est posséder deux exemplaires du
  même monstre. Sans ce report, l'un des deux disparaîtrait de la box et le
  total ne tomberait pas juste.

### Pagination — ⚠️ 240 tuiles par page

Le bestiaire porte **~3 000 monstres** : tout rendre d'un coup ferait ramer le
navigateur au moindre filtre.

240 par page (`TUILES_PAR_PAGE`) : en portraits de 48 px, 60 laissaient la
moitié d'un grand écran vide, et 240 restent instantanés à chaque filtre. Le
pager est **le même composant** que les autres listes de l'app
([Pager.tsx](src/components/account/Pager.tsx)), donc même sensation d'un écran
à l'autre.

- ⚠️ **On pagine AVANT de grouper**, et non l'inverse : paginer chaque élément
  séparément donnerait **cinq paginations** à l'écran, et « page 2 » ne voudrait
  plus rien dire. La page découpe la liste entière — déjà triée dans l'ordre
  d'affichage — et les blocs d'élément se reconstituent à partir de ce qu'elle
  contient. Un bloc peut donc être **partiel**, ou **absent** d'une page.
- ⚠️ **Retour à la première page dès que le résultat change** (recherche, filtre,
  tri) : rester en page 12 après une recherche qui n'en rend que deux laisserait
  un écran vide, qu'on lirait comme « aucun résultat ».
- **Deux pagers**, en tête et en pied : après 240 tuiles on est loin du haut, et
  remonter pour cliquer « suivant » puis redescendre décourage de parcourir.
  - ⚠️ Seul celui du **bas** remonte en tête de liste au changement de page :
    sinon on arrive au pied de la page suivante, donc à sa fin, et on croit que
    rien n'a bougé. Celui du haut ne bouge rien — on y est déjà.
- Le compteur dit **« N sur M »** quand un filtre coupe : afficher le total alors
  qu'on en voit 240 se lit comme un bug d'affichage. Même règle que l'inventaire
  d'artéfacts.
- ⚠️ **Aucune animation de grille** : la tuile est un bouton ordinaire, son
  survol se fait en CSS — une animation de disposition (FLIP) saccaderait sur une page
  pleine. La tuile est mémoïsée (`React.memo`), et les jumeaux de collaboration
  sont cherchés une fois par bloc : la grille se redessine à chaque frappe.

### Fiche complète — au clic sur une tuile

La **même modale** que dans « Mon compte »
([MonsterDetailDialog.tsx](src/components/MonsterDetailDialog.tsx)) : stats, lead,
et le détail des compétences — coefficients, effets, améliorations. Voir
[compte/feat-monstres.md](../compte/feat-monstres.md#fiche-dun-monstre--au-clic-sur-sa-carte) (monstres, « Fiche d'un monstre »)
pour le détail du rendu et de la source des données.

- ⚠️ **Le même composant**, pas une copie : deux fiches auraient divergé au
  premier ajustement. Elle a d'ailleurs été **remontée** de `src/components/account/`
  vers `src/components/` au deuxième usage.
- C'est ici qu'elle sert le plus : le bestiaire couvre **tous** les monstres, y
  compris ceux qu'on ne possède pas — et c'est justement avant d'invoquer qu'on
  va lire des coefficients.
- Une poignée d'entrées techniques de SWARFARM (~16 « dummy ») n'ont aucune
  compétence : la fiche le **dit** au lieu d'afficher un bloc vide.

## Règles / attendus

- La **vitesse est fixe** dans SW (indépendante du niveau/étoiles) → `stats.speed`
  est la SPD de base réutilisée partout ailleurs (RTA/Siège).
- Les filtres se cumulent (ET entre catégories, OU au sein d'une catégorie).
- Un monstre sans image affiche ses initiales (2 premiers mots) sur fond coloré.
- Pas de persistance : les filtres sont réinitialisés au rechargement.
