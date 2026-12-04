# Recommandations — défenses visées

Partie de [Siège · Recommandations](README.md).

## Défenses visées — « Fort contre »

Une recommandation dit quoi jouer, et **contre quoi** : un deck porte une
liste de **défenses adverses qu'il bat** (`RecoDeck.counters`) :
**3 monstres** et une **précision facultative** (« si le Chloe est en lead »).

- **Facultatif et multiple** : un même deck bat souvent plusieurs compositions,
  et la plupart des decks n'en portent aucune.
- ⚠️ **Une identité, pas un build.** Ni sets, ni stats, ni propriétés
  d'artéfact : on décrit ce qu'on **affronte**, pas comment c'est runé. Le
  runage adverse n'est pas connaissable depuis l'app, et l'exiger transformerait
  une information de terrain en fiche que personne ne remplirait.
- ⚠️ **Purement informatif : jamais confronté au compte.** L'app ne connaît que
  **mes** équipes, pas celles des adversaires — il n'y a rien à quoi comparer.
  Ce bloc ne porte donc ni statut, ni badge, ni couleur de résultat, et
  n'intervient pas dans « Confronter à mon compte ».
- Même clé stable que partout : le **`com2usId`**. Un monstre perso n'y entre
  pas.
- Un monstre ne peut pas occuper deux emplacements de **la même** défense ; il
  peut revenir dans une autre.

**Placement : en onglets, au-dessus des 3 monstres** du deck déplié (`RangeeRunage` de
[RecoCard.tsx](../../../../src/components/siege/RecoCard.tsx)) — « Base », puis chaque défense
visée, reconnue à ses **3 portraits** (son nom en infobulle et pour le lecteur d'écran). ⚠️ **Un
seul endroit** (décision de l'utilisateur) : l'onglet d'une défense choisit aussi le runage montré
(« Un runage par défense », plus bas), et un bloc « Fort contre » sous les monstres les redisait —
il a été retiré. La ligne repliée du deck en montre toujours un aperçu : jusqu'à trois défenses en
petit, puis « … » ([rendu-de-la-page.md](rendu-de-la-page.md#la-ligne-dun-deck)).

- Ce sont les **`Onglets` de la librairie** : ils coiffent les monstres, rien ne bouge sous le clic,
  et au doigt la rangée **défile de côté** plutôt que de passer à la ligne. Tous les libellés ont la
  même hauteur (`HAUTEUR_ONGLET_RUNAGE`) : « Base » est du texte, les autres des portraits.
- **La bande de la défense choisie**, sous les onglets (`data-bande-defense`) : sa **fiabilité**
  (notée sur place), sa **précision en entier** — sous les onglets, elle a la place qu'une vignette
  n'avait pas : ni bulle ni chevron — et le **crayon** « Modifier cette défense ». Sur « Base », pas
  de bande.
- **La recherche** : l'onglet d'une défense qui contient le monstre cherché prend le même fond
  d'accent léger qu'un slot trouvé ; rien ne s'ouvre d'office.

### ⚠️ Un « + », pas un bouton « Éditer »

Les défenses **n'ont pas de mode édition d'ensemble**. Noter la défense qu'on vient d'affronter
est un geste **de passage** : le geste réel est simplement « + ».

- **« + Défense »** ajoute une entrée, **ouvre son onglet et l'ouvre en édition** — sinon on aurait
  posé un onglet vide sans moyen de le remplir. Tant qu'elle n'a pas de monstre, son onglet dit
  « Nouvelle défense ».
- Le **« + » vit au bout de la rangée d'onglets**, hors de la partie qui défile au doigt : toujours
  atteignable, à la même place. Il est **toujours visible**, y compris sur un deck qui n'en porte
  aucune (« Base » seul) — c'est lui qui rend la fonctionnalité découvrable.
- ⚠️ **L'édition est PAR DÉFENSE**, sous son onglet, et **une seule à la fois** : on note une
  composition, pas six. Le formulaire (3 sélecteurs, la précision, la fiabilité, ✓ et la
  corbeille) prend la place de la bande, avec une **bordure d'accent** ; le crayon de la bande
  l'ouvre.
- ⚠️ **L'index en édition est remis à `null` si le nombre de défenses change** : une défense
  supprimée laisserait l'édition pointer sur sa voisine, ou dans le vide.

#### ⚠️ Une défense sans AUCUN monstre n'est pas conservée

L'entrée est bien **créée** au clic sur « + » — c'est le formulaire qu'on
remplit —, mais si on la referme sans avoir rien choisi, elle est **retirée** :
elle ne décrit aucune composition, n'a rien à montrer dans son onglet, et voyagerait telle
quelle dans l'export.

Refermer sans rien poser vaut donc « j'abandonne », pas « j'enregistre du vide ».
Les **quatre** sorties sont couvertes :

| Sortie | Ce qui se passe |
|--------|-----------------|
| **Terminer** (✓) | l'entrée vide est retirée |
| **Changer d'onglet** | la précédente, restée vide, est retirée (l'index visé est décalé si elle était avant lui) |
| **Replier le deck** | la rangée est démontée → nettoyage au démontage, sinon l'entrée vide survivrait |
| **Re-cliquer « + »** | aucune seconde entrée n'est créée tant que l'ouverte est vide — on réutilise celle qui est là |

- ⚠️ **La note seule ne suffit pas à la retenir** : une précision sans les
  portraits qu'elle qualifie (« si le Chloe est en lead ») ne veut rien dire. Ce
  sont les **3 monstres** qui font la défense.
- La même règle vaut déjà à l'**export** (`counterListToJson`) et à l'**import**
  (`jsonToCounter` renvoie `null`) : une défense vide n'est ni écrite, ni relue.
  Les trois chemins disent donc la même chose.
- ⚠️ Supprimer une défense la retire **pour de bon**, sans repli sur une entrée
  vide — contrairement aux decks, dont une recommandation garde toujours au
  moins un. **Zéro défense visée est l'état normal.**
- La rangée vit **dans la partie dépliée du deck** : son état d'édition se
  réinitialise donc de lui-même au repli, sans rien à gérer.

## Fiabilité : quelle offense jouer d'abord

Quand plusieurs decks battent la même défense, on veut jouer **le plus sûr
d'abord**, puis les autres. Chaque défense visée porte donc une **fiabilité** :
celle de **ce deck contre cette défense** (`RecoCounter.fiabilite`), pas celle
du deck en général — un deck sûr contre une défense peut être un pari contre
une autre.

- **En étoiles, de 0 à 5, saisie par étoile entière** (0, 1, 2, 3, 4, 5 —
  `FIABILITE_PAS_SAISIE`) ; 5 est le mieux. **Absente = « non notée »**,
  distincte de 0 : « pas encore jugé » n'est pas « ne passe pas ». ⚠️ **Relue
  par demi-étoile** (`FIABILITE_PAS`) : des notes en demi-étoiles existent dans
  les stockages, les salons et les fichiers ; les refuser les effacerait. Elles
  s'affichent telles quelles (une demi-étoile dessinée) et passent à l'entier
  voisin au premier « + » ou « − ». Calcul pur dans
  [recoDefenses.ts](../../../../src/lib/recoDefenses.ts) (`fiabiliteValide`,
  `tonFiabilite`, `parFiabilite`), affichage et saisie dans
  [EtoilesFiabilite.tsx](../../../../src/components/siege/EtoilesFiabilite.tsx).
- **Couleur selon la note**, sur les étoiles pleines : **rouge** sous 2,
  **jaune** de 2 à 3,5, **vert** à partir de 4 (tokens `bad`, `warn`,
  `good`). Les étoiles vides restent grises.
- **Lecture** : cinq étoiles **au-dessus des portraits** de chaque défense sur
  la ligne d'un deck (vue Decks), dans la **bande de la défense choisie** sous
  son onglet dans le deck ouvert, et sur la ligne de l'offense dans la vue Défenses (contre la
  défense regardée). Infobulle et nom accessible : « Fiabilité 4,5 sur 5 ».
- ⚠️ **Elle se note SUR PLACE, sans éditer le deck** (`FiabiliteRapide`) : les
  étoiles — ou « ☆ Noter », sans note — ouvrent le choix dans un flottant.
  ⚠️ **Noter dit contre QUOI** : un deck n'est pas aussi fort contre toutes ses
  défenses. Sur la ligne d'un deck, chaque vignette de défense note la
  sienne, ses portraits en tête du choix ; « … » liste TOUTES les défenses du
  deck, chacune sa rangée (portraits, étoiles, « − », « + », « × »). Dans la
  vue Défenses, la défense est celle du volet. Hors du flux : la ligne ne
  bouge pas à l'ouverture.
- **Le choix** (`ChoixFiabilite`), sur place comme dans la défense en
  édition :
  - toucher la k-ième étoile note k ;
  - ⚠️ **« − » et « + »** font le même geste étoile par étoile, en cibles
    tactiles : une étoile de 20 px reste juste à viser au doigt. 0 s'obtient
    par « − » depuis 1 ; « + » sur une défense non notée donne 1 ;
  - **« × »** la rend non notée. ⚠️ Toujours rendu, désactivé sans note : il
    apparaissait au premier clic et décalait la rangée ;
  - la note s'écrit à côté (« 3 / 5 », ou « Non notée ») — sauf dans la liste
    des défenses d'un deck, où les étoiles la disent : chaque rangée y tient
    sur une ligne au téléphone.
- ⚠️ **Classement dans la vue Défenses** : rangées « Par fiabilité », les
  offenses d'une défense passent **de la plus fiable à la moins fiable**, 0
  avant les non notées ; à égalité, l'ordre par recommandation
  ([recherche-par-monstre.md](recherche-par-monstre.md#la-vue-défenses)). La
  vue Decks ne réordonne rien.
- **Partage** : voyage dans l'export, champ facultatif `fiabilite`
  ([persistance-et-partage.md](persistance-et-partage.md#le-champ-fiabilite-dune-défense-visée)).

## Un runage par défense

Une même offense bat plusieurs défenses, mais pas avec les mêmes runes ni les mêmes artéfacts. Le
deck garde son **runage de base** ; chaque défense visée **n'ajuste que ce qui change**
(`RecoCounter.ajustements`, calcul dans [recoRunage.ts](../../../../src/lib/recoRunage.ts)) — décision
de l'utilisateur : ni runages nommés, ni copie complète du runage par défense.

- ⚠️ **Mon runage, pas celui de l'adversaire.** La défense reste une identité (« Une identité, pas un
  build », plus haut) : ce qui s'ajuste, c'est la façon de jouer MON offense contre elle.
- **Ce qui s'ajuste**, par monstre de l'offense : les **stats minimum** (une stat peut aussi n'être
  plus exigée contre cette défense), les **sets** (ils remplacent ceux de la base), les
  **propriétés d'artéfact** (par sorte, attribut ou type : une sorte ajustée remplace celle de la
  base, l'autre reste héritée) et le **rang dans l'ordre de tour**.
- **Le runage contre une défense** (`runageContre`) : la base, et par-dessus ce que la défense
  ajuste. Une défense sans ajustement joue la base telle quelle.
- ⚠️ **On édite le runage fusionné, on garde la différence** (`ajustementDepuis`, `avecRunage`) :
  seul ce qui diffère de la base est retenu. Un ajustement revenu à la base disparaît de lui-même.
- ⚠️ **Rattaché au monstre** (`com2usId`), pas à sa place dans le deck : deux monstres intervertis
  gardent chacun leur ajustement ; un monstre retiré du deck emporte le sien
  (`ajustementsUtiles`).
- ⚠️ **Un rang ajusté l'emporte sur un rang hérité** : « Loren premier contre cette défense » retire
  son rang à celui qui l'avait dans la base, jamais l'inverse — l'ordre fusionné reste sans doublon.
- **Les runages d'un deck** (`runagesDuDeck`) : la base, puis celui de chaque défense qui ajuste.

### À l'écran

- **Les onglets « Runage »** ([RecoCard.tsx](../../../../src/components/siege/RecoCard.tsx),
  `DetailDeck`) : dans le volet d'un deck qui vise au moins une défense, au-dessus de ses trois
  monstres — « Base », puis chaque défense visée, reconnue à ses trois portraits (son nom en
  infobulle et pour le lecteur d'écran). Ce sont des `Onglets` de la librairie : ils coiffent les
  monstres, rien ne bouge sous le clic, et au doigt la rangée défile de côté plutôt que de passer
  à la ligne. Ces onglets sont aussi la liste des défenses visées (« Placement », plus haut) :
  sans défense visée, « Base » seul et « + Défense ».
- ⚠️ **Le runage montré — et édité — suit l'onglet** (décision de l'utilisateur). Sur une défense,
  les monstres montrent son runage fusionné, et la confrontation au compte celle de ce runage
  (`matchDuRunage`). Ce qui diffère de la base porte **« ajusté »** (`MarqueAjuste`, pastille
  d'accent, distincte du « Modifié » qui parle de publication) : sur les sets, les stats (les
  stats ajustées en infobulle), les artéfacts et le rang dans l'ordre de tour.
- **L'édition sur une défense** (`useGestesRunage`) : les gestes de runage (stats, sets,
  artéfacts, ordre de tour) s'appliquent au runage fusionné, et seule la différence avec la base
  est gardée dans les ajustements de la défense ; une phrase, à hauteur réservée sous les
  onglets, le dit. Changer un monstre, intervertir deux places, les défenses et les consignes
  restent des gestes du deck.
- **Vue Défenses** : l'offense s'ouvre sur l'onglet de la défense regardée. « Envoyer vers
  l'Optimizer » y envoie le runage contre cette défense ; depuis la vue Decks, la base.
- **Le verdict** dit contre quelle défense le deck est jouable quand seule la base ne passe pas
  : « jouable · Offense 3 · contre Chloe - Odin - Adriana »
  ([confrontation.md](confrontation.md#-un-deck-plusieurs-runages--un-seul-suffit)).
- **Partage** : voyage dans l'export, champ facultatif `ajustements` de chaque défense visée
  ([persistance-et-partage.md](persistance-et-partage.md#le-champ-ajustements-dune-défense-visée)).
