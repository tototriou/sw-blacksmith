# Le compte en direct : le plugin SWEX « SW Blacksmith Live »

Partie de [L'application de bureau](README.md), § « Le dossier SW Exporter ».

SW Exporter (SWEX) n'écrit l'export du compte qu'à la **connexion** au jeu
(plugin ProfileExport). Une session de meulage, des runes vendues ou
équipées n'apparaissent donc dans « Mon compte » qu'à la connexion suivante.
Le plugin **SW Blacksmith Live** tient le compte à jour **pendant la partie**,
à partir de ce que le serveur renvoie à chaque commande : les objets du compte,
et les **équipes du jeu** (decks, builds et favoris RTA, défenses de siège). Il garde aussi les
combats de guilde et l'**arène dimensionnelle**, que l'export ne décrit pas :
aucun autre plugin de SWEX n'est nécessaire.

Code : **`plugin-swex/`**, à la racine du dépôt, versionné avec l'app. Ce
qu'en fait l'application de bureau : « Dans l'application de bureau »,
plus bas.

## Le plugin — `plugin-swex/source/plugin.ts`

Ce que SW Exporter charge depuis son dossier `plugins` : un **seul fichier**,
`SWBlacksmithLive.js`, assemblé par esbuild
(`scripts/lib/construirePluginSwex.mjs`, CommonJS, cible `node16` : SWEX
embarque son propre Electron, parfois ancien).

- **Émis par Vite** ([vite.config.ts](vite.config.ts), `pluginSwex`) : à la
  construction dans `dist/plugin-swex/SWBlacksmithLive.js` (non suivi, comme
  tout `dist/`) — le site le sert, l'app de bureau l'embarque —, et en
  développement à la même adresse, reconstruit à chaque demande. La page
  [SW Exporter](../sw-exporter/) le donne à télécharger. `npm run plugin-swex`
  le construit seul ; `node scripts/construire-plugin-swex.mjs <dossier>`
  l'écrit ailleurs.
- ⚠️ **Sa version est celle de l'app** (`package.json`), injectée à la
  construction (`__VERSION_PLUGIN__`), écrite dans sa description, en tête
  du fichier et dans la première ligne de chaque session (`plugin`). Un test
  le vérifie sur le fichier construit.
- ⚠️ **Sa bannière porte aussi l'empreinte de son code** :
  `// SW Blacksmith Live 2.6.0 · code 1a2b3c4d5e6f — …`, les 12 premiers
  chiffres du SHA-256 du plugin construit avec un numéro neutre, fins de
  ligne ramenées à `\n` (le site et l'installeur Windows doivent trouver la
  même). Deux versions de l'app qui ne changent pas le plugin lui donnent la
  même empreinte : c'est elle que l'app de bureau compare, pas le numéro. Un
  test vérifie que le même code construit sous un autre numéro garde son
  empreinte.
- Réglages dans SWEX : **activé**, et **combats de guilde** (tous deux par
  défaut). Description et libellés en anglais et en français : SWEX n'a qu'une
  langue.

Ce qu'il fait :

Deux types de données, chacun en **deux fichiers** : la **session en cours**
(`….live.jsonl`, une ligne ajoutée aussitôt par changement) et son
**archive** (`….jsonl.gz`).

1. **À la connexion** (`HubUserLogin`), pour chaque invocateur (`wizard_id`),
   une **nouvelle session** commence : l'état allégé du compte s'ajoute à son
   archive et le fichier live du compte repart de la réponse du serveur ; la
   session de guilde finie s'archive en entier, et une nouvelle commence.
2. **À chaque commande** de cet invocateur, il applique le moteur ; si le compte
   a changé, une ligne s'ajoute **aussitôt** à son fichier live ; si c'est un
   contenu de guilde, une ligne s'ajoute au fichier live de la guilde.
3. Avant la première connexion vue depuis le lancement de SWEX, il ne fait
   rien : il n'a pas de compte de départ.

Ses fichiers, dans **son dossier** à lui (`plugin-swex/source/fichiers.ts`) :

```
Summoners War Exporter Files/          ← le dossier de SWEX (son réglage)
  tototriou-12889591.json              ← l'export de ProfileExport
  SWBlacksmith/
    tototriou-12889591/                ← un dossier par invocateur
      compte.live.jsonl                ← le compte : la session en cours
      compte.jsonl.gz                  ← son archive : un état par connexion
      guilde.live.jsonl                ← la guilde : la session en cours
      guilde.jsonl.gz                  ← son archive : chaque session, en entier
      dimension.json                   ← l'arène dimensionnelle : la saison tenue
```

Et l'**arène dimensionnelle**, en un seul fichier réécrit à chaque changement
(voir « L'arène dimensionnelle » plus bas).

Pour le compte, c'est le **direct** qui compte (le stock de runes, de meules
et de gemmes pendant la partie), et l'archive n'en garde qu'un état par
connexion. Pour la guilde, c'est l'**historique** : tout est gardé.

- ⚠️ **Hors de la racine** : l'app ne lit les exports (`<nom>-<id>.json`) qu'à
  la racine, les fichiers du plugin ne s'ajoutent jamais à la liste des
  comptes.
- **Le nom du dossier** d'un invocateur est celui de son export s'il est là
  (ProfileExport nettoie le pseudo à sa façon) — le plus récent s'il y en a
  plusieurs, après un changement de pseudo —, sinon le pseudo sans les
  caractères interdits.
- ⚠️ **Le lien est l'identifiant, pas le nom** : le nom n'est qu'une
  étiquette, qui peut différer de celui de l'export (première connexion avant
  que ProfileExport n'écrive, pseudo changé). C'est par le `-<id>` final que le
  dossier se relie à l'export. Le plugin tient **un dossier par
  identifiant** : si le nom a changé, l'ancien dossier est renommé, avec
  l'historique des combats de guilde ; si le renommage échoue (Windows, un
  fichier ouvert), il garde l'ancien.

### Le compte : un fichier live, une archive

**`compte.live.jsonl`** — la session en cours, en JSON Lines (un objet JSON
par ligne) :

- la **première ligne** (`type: 'connexion'`, format
  `swblacksmith/compte-live`, version 1) : le compte à la connexion — l'export
  **compact** (3,4 Mo là où ProfileExport, indenté, en écrit 8,2) et **sans
  la clé de session** —, l'invocateur, l'heure serveur et la version du
  plugin ;
- puis **une ligne par commande** qui a changé le compte
  (`type: 'changement'`) : l'heure serveur, la commande, l'**état final** de
  chaque objet touché (`maj`) et ce qui a disparu (`retires`). Quelques
  centaines d'octets — un monstre y figure sans les runes ni les artéfacts
  qu'il porte, qui y sont pour eux-mêmes.

L'app le relit en repartant de la connexion et en posant chaque changement
(`depuisLignesLive`, pur) : l'état final est celui que tient le plugin.

- ⚠️ **Écrit aussitôt, ligne à ligne** : rien n'est temporisé, une meule
  arrive dans le fichier dans la foulée. Seule la première ligne remplace le
  fichier, en **atomique** (`ecrireAtomique` : un fichier temporaire, puis
  renommé ; sous Windows, le renommage échoue tant qu'un autre programme lit
  le fichier — `EBUSY`, `EPERM`, `EACCES` — : on réessaie, de plus en plus
  tard). Une ligne qui s'ajoute n'en a pas besoin : **une dernière ligne
  incomplète s'ignore** à la lecture.
- ⚠️ **Une seule file d'écritures** : chaque ligne s'ajoute après la
  précédente, et après la première ligne de sa session, jamais avant. Les
  textes sont faits au moment de la commande, pas au tour d'écriture : le
  compte aura bougé entre-temps.
- ⚠️ **Le fichier a disparu** (dossier supprimé pendant la partie) : il repart
  de l'état tenu. Les lignes encore en file disent l'état final de ce qu'elles
  touchent : reposées après, elles ne changent rien.

**`compte.jsonl.gz`** — l'archive, **un état par connexion**, pour retracer
l'évolution du compte (courbes de runes, score, stock de meules et de
gemmes) :

- l'**état allégé** (`versEtatArchive`, format `swblacksmith/compte-archive`) :
  les runes, les artéfacts, les pierres et les monstres réduits (identifiant,
  espèce, étoiles, niveau). Les objets **bruts**, pas un score calculé : un
  changement de formule dans l'app vaut pour toute la timeline. Environ
  190 Ko compressé pour un compte de 3 253 runes ;
- pas le détail des actions : il ne sert qu'au direct ;
- ⚠️ **une reconnexion sans rien de changé n'ajoute rien** : l'empreinte de
  l'état, heure exclue, est celle du dernier bloc.

**L'app de bureau en tire l'historique des runes** (lu sans rien écrire,
`bureau/swexHistorique.ts`) : la liste des états vient des seuls en-têtes,
un état ne se décompresse que demandé. Mon compte › Runes › Comparaison ›
Historique les trace : [comparaison.md](../compte/feat-runes/comparaison.md).

### L'archive — `plugin-swex/source/archive.ts`

Un fichier, fait de **blocs gzip ajoutés à la suite**, un par session. Le
format gzip permet d'enchaîner des blocs : `zcat`, 7-Zip ou le `zlib` de Node
relisent le tout comme un seul texte JSON Lines. La compression, d'un bloc
entier, divise la taille par dix (ligne par ligne, on perdrait plus de la
moitié du gain).

- ⚠️ **Chaque bloc dit sa taille, ses dates et son empreinte** dans un champ
  prévu par le format gzip (FEXTRA, sous-champ `SB` : version, taille du bloc,
  heures serveur de début et de fin, 8 octets de SHA-1), que les outils
  ignorent — le principe du format BGZF. En sautant d'en-tête en en-tête,
  lister les sessions coûte quelques octets lus par session, et on ne
  décompresse que celles qu'on demande (`parcourirArchive`, `lireEntete`).
- ⚠️ **Un ajout interrompu ne perd rien.** Un dernier bloc tronqué rendrait
  toute l'archive illisible d'un seul `gunzip` (`Z_BUF_ERROR`). Avant chaque
  ajout (`ajouterAuFichier`), la chaîne des en-têtes est parcourue : là où un
  bloc annonce plus d'octets qu'il n'en reste, ou n'a pas d'en-tête valide,
  l'archive est coupée. Un bloc dont l'empreinte est celle du dernier bloc
  n'est pas ajouté deux fois.
- **Pas de SQLite ni de format binaire** : le plugin tourne dans l'Electron de
  SWEX, ancien et de version inconnue — un module natif peut ne pas s'y
  charger, la version WebAssembly réécrit toute la base. Les formats binaires
  (MessagePack, CBOR) gagnent bien moins que la compression, et ne se lisent
  plus.

### Pour tous les fichiers

- ⚠️ **Jamais d'exception vers SWEX** : une erreur est écrite dans le journal
  de SWEX, et le plugin continue. Une commande qu'il ne comprend pas ne doit
  gêner ni le jeu ni les autres plugins. Le message commence par la commande
  (`HubUserLogin : …`) : un signalement dit ainsi où chercher.
- Le plugin construit est vérifié sous Node 18 : SWEX embarque un Electron
  ancien.

- ⚠️ **Une seule file d'écritures**, compte et guilde ensemble : chaque ligne
  s'ajoute après la précédente et après l'en-tête de sa session ; une session
  s'archive avant que son fichier live ne reparte.

### La guilde : un fichier live, une archive complète

**`guilde.live.jsonl`** — la session en cours : un **en-tête**
(`type: 'session'`, format `swblacksmith/guilde-live`, version 1 :
l'invocateur, l'heure serveur de la connexion, la version du plugin), puis
**une ligne par événement** de guilde, ajoutée aussitôt (voir « Le contenu des
combats de guilde »).

- ⚠️ **Une vue inchangée ne se réécrit pas** (`contenuDeVue` de `guilde.ts`) : le jeu redemande
  certains écrans en boucle — sur une session relevée, 953 fois les défenses de la guilde pour 9
  contenus distincts, 37 Mo. Le plugin garde l'empreinte du dernier contenu écrit de chaque écran
  (commande et paramètres), heure exclue, pour la session ; une vue identique est sautée. L'heure
  de la dernière vue écrite est donc celle de son dernier **changement**. Guilde désactivée, les
  empreintes s'oublient : réactivée, le fichier repart de son en-tête et chaque vue s'y réécrit.

**`guilde.jsonl.gz`** — l'archive : à la connexion suivante, la session finie
y est ajoutée **en entier**, en un bloc daté de sa plus ancienne à sa plus
récente heure serveur (`blocSessionGuilde`). Une dernière ligne à moitié
écrite est laissée ; une session sans événement n'est pas archivée. Rien
n'est plafonné : 3 sessions réelles (111 vues, 3 combats) pèsent 488 Ko
compressés.

- **Guilde désactivée dans SWEX** : aucun événement écrit ; à la connexion,
  la session finie s'archive et aucune autre ne commence. Réactivée en cours
  de session, le fichier live repart de son en-tête.

**Installer à la main** : déposer `SWBlacksmithLive.js` dans
`Summoners War Exporter Files\plugins`, puis redémarrer SWEX. ProfileExport
doit rester activé : c'est lui qui écrit l'export de départ.

## Dans l'application de bureau

L'app de bureau lit le fichier live de l'**invocateur suivi** (Paramètres ›
Général › Dossier SW Exporter). Deux usages, et ⚠️ **jamais une écriture dans le
dossier de SWEX** : l'app ne fait que lire.

### Trouver le fichier, le juger — [bureau/swexPur.ts](bureau/swexPur.ts), [bureau/swexLive.ts](bureau/swexLive.ts)

- **Le dossier** : parmi ceux du dossier `SWBlacksmith` dont le nom finit par
  `-<id>` de l'export suivi, celui dont le `compte.live.jsonl` est le plus
  récent (`dossierDeLInvocateur`). Jamais un autre identifiant.
- ⚠️ **Le fichier doit être celui de la DERNIÈRE connexion** (`liveAJour`) :
  l'heure serveur de sa connexion, lue dans ses premiers octets
  (`enteteLive` — la première ligne pèse plusieurs Mo), n'est pas plus
  ancienne que celle de l'export (`tvalue`, relue à chaque nouvel export).
  Plus ancienne, le plugin ne tournait pas à la dernière connexion (retiré,
  désactivé) : le fichier est **périmé**, l'app l'ignore.
- **Le plugin installé** : la bannière des `.js` du dossier `plugins` de
  SWEX (`pluginsInstalles`, `lirePlugin`), comparée à celle du plugin que
  sert l'app, lue une fois dans son build (`dist/plugin-swex/`,
  `CHEMIN_PLUGIN_SERVI`). `statutPlugin` : absent, à jour, ancien, plus
  récent.
  - ⚠️ **L'empreinte du code fait foi** : même empreinte, à jour, quel que
    soit le numéro ; empreinte différente, ancien, sauf numéro plus récent
    que l'app.
  - Sans empreinte d'un côté (plugin 2.5.1 ou plus ancien, ou app sans le
    fichier servi, en développement), le numéro décide.
  - Plusieurs copies (`pluginAMontrer`) : une ancienne d'abord, la plus
    ancienne des anciennes, puis une plus récente que l'app. C'est celle
    qu'il faut remplacer.
- **La notification** ([MiseAJourPlugin.tsx](src/components/MiseAJourPlugin.tsx)) :
  plugin ancien, « Nouvelle version du plugin SW Blacksmith Live disponible ·
  **Mettre à jour** », qui ouvre la page [SW Exporter](../sw-exporter/).
  - Une **question** : elle reste jusqu'à l'action ou la croix. Une annonce
    passagère (un export appliqué) qui la remplace lui rend la place en
    partant.
  - **Une fois par plugin installé et par lancement** : l'état du direct
    revient à chaque action en jeu, elle ne revient pas avec lui. Une autre
    copie ancienne, ou une autre version de l'app, se notifie.
  - Fermée, la carte de la page SW Exporter le dit encore. Un dossier
    SW Exporter suffit : elle n'attend pas le choix de l'invocateur.

### Le direct

L'interrupteur **« Direct »**, dans la barre du haut, pour **toute
l'application** ([InterrupteurDirect.tsx](src/components/InterrupteurDirect.tsx),
[barre-superieure.md](../transverse/feat-navigation/barre-superieure.md)) :
**coupé par défaut**, retenu par l'app (`swex.json`, comme le dossier). Absent
sur le site, et tant que ni plugin, ni session, ni interrupteur activé ne le
justifient. Activable sans session : il suit la prochaine connexion. Son
libellé ne change pas ; l'heure de la dernière action est dans son infobulle.

| Activé, la partie gagne… | Par |
|---|---|
| « Mon compte » (sauf « Mes équipes ») | le compte en direct, objet par objet (ci-dessous) |
| la prépa RTA, le siège (défenses et attaques) et l'arène — et le speed tuning, par les équipes qu'il en ouvre | le compte du fichier live, appliqué comme un export à chaque changement (« Les équipes du jeu ») |
| ⚠️ **pas l'Optimizer**, ni « Mes équipes » qui échange ses builds avec lui | ils gardent le compte de l'app : chaque action en jeu remettrait la recherche à zéro. « Mettre à jour mon compte » le change. |

⚠️ **Coupé, rien ne suit** : les pages attendent l'export de la connexion
suivante, ou « Mettre à jour mon compte ». Le réactiver leur donne ce que la
partie a changé entre-temps.

**« Synchroniser » une seule page**, « Direct » coupé : pour reprendre une
défense rerunée en jeu sans qu'une autre page, où l'on travaille, bouge en même
temps. Le bouton ouvre les actions de la prépa RTA, du siège (défense,
attaque) et de l'arène (défense, attaque, interserveur) : en tête de
l'en-tête au bureau, seul en tête du panneau « Options » au téléphone
([useSynchroPage.ts](src/hooks/useSynchroPage.ts)). Affiché comme
l'interrupteur, **désactivé avec sa raison** quand « Direct » est activé (la
page suit déjà) ou sans session ; absent pour l'arène dimensionnelle, qui a sa
propre source.

1. Le processus principal lit le fichier live sous la forme d'un export
   (`bureau:swex-lire-live`, `exportDuLive`). ⚠️ **Rien n'est marqué lu** —
   contrairement à « Mettre à jour mon compte » — et « Direct » coupé ne
   l'empêche pas.
2. La page (`synchroniserPage`, [App.tsx](src/App.tsx)) l'applique à **cette
   page seule**, par le même chemin qu'un export suivi (`suivrePages`) : vide,
   elle se remplit ; pleine, elle s'actualise, son travail gardé (leads, ticks,
   sections). « Mon compte », le compte de l'app et l'Optimizer ne bougent pas.
3. Une notification dit le résultat : synchronisée, ou rien de lisible.

Pour « Mon compte », activé et le fichier à jour :

1. **Le processus principal** ([bureau/swex.ts](bureau/swex.ts)) surveille
   le dossier `SWBlacksmith` (récursif, 0,3 s après la dernière écriture) et lit le
   fichier (`lireLive`) : **en entier** la première fois, puis **seulement ce
   qui s'y ajoute**. Il retient l'identité du fichier et l'octet lu : le
   fichier réécrit à la connexion (autre fichier) ou raccourci se relit en
   entier. ⚠️ Une dernière ligne sans fin de ligne **attend** la lecture
   suivante — gardée en octets : un caractère peut être coupé en deux.
   ⚠️ **Jamais de surveillance sur un dossier absent** : sous Linux, la
   surveillance récursive de Node ne lève rien sur un chemin qui n'existe
   pas, elle ne surveille rien. Elle ne démarre donc qu'une fois
   `SWBlacksmith` créé (vu par la surveillance de la racine), et repart s'il
   est supprimé puis recréé (son inode change).
2. Il donne les lignes à la page (`bureau:swex-direct-lignes` : `debut` et
   les lignes), puis l'état du direct (`bureau:swex-direct-etat`).
   Interrupteur coupé ou fichier périmé : `debut` sans ligne, la page oublie
   le compte en direct.
3. **La page** ([compteDirect.ts](src/lib/compteDirect.ts),
   [useCompteDirect.ts](src/hooks/useCompteDirect.ts)) tient l'état avec le
   moteur du plugin (`depuisLignesLive`, `poserChangement`) et le convertit
   avec les fonctions de l'import (`runeToDetail`, `artifactToDetail`,
   `craftLineOf`, `boxMonsterOf`).

- ⚠️ **Seul ce qui est touché change.** Chaque objet converti est retenu par
  son objet brut : une rune que la ligne ne touche pas garde le même détail,
  une liste qu'elle ne touche pas le même tableau — React ne recalcule rien
  pour elle. Les **runes utilisées** (les decks sans préréglage jouent avec
  les runes portées) ne se recalculent que si une rune change de porteur, ou
  si un monstre arrive ou part. Sur un compte de 3 253 runes et 726 monstres :
  80 ms pour le fichier entier, 5 ms pour une meule, 15 ms pour une rune posée.
- ⚠️ **Le résultat est celui de l'import**, dans le même ordre : à chaque ligne
  d'une partie, [tests/compte-direct.test.ts](tests/compte-direct.test.ts)
  compare le compte en direct à l'import de l'export que le plugin écrirait.
- ⚠️ **« Mon compte » seulement** (`enDirect`, App.tsx) ; la RTA, le siège et
  l'arène suivent à part (« Les équipes du jeu »). **Aucune notification**,
  rien d'enregistré : le compte en direct vit en mémoire, et le fichier live
  se relit au lancement. Couper « Direct » ramène « Mon compte » au compte de
  l'app.

### Les équipes du jeu — [bureau/swexEquipes.ts](bureau/swexEquipes.ts)

Un deck changé en jeu n'est dans l'export qu'à la connexion suivante. Le plugin
le tient : « Direct » activé, les pages **prépa RTA, siège et arène** suivent
pendant la partie, en silence.

- **Quand** : à **chaque** ligne ajoutée au fichier live (`estChangement`), pas
  seulement celles des decks : une rune améliorée change l'équipe qui la porte.
  Le processus principal ne lit que les lignes ajoutées pour les compter ; le
  fichier entier se relit alors (`exportDuLive`, ~75 ms sur un fichier de
  3,5 Mo) et part à la page sous la forme d'un export (`bureau:swex-equipes`).
  « Direct » coupé, rien ne part (`donnerEquipes`) ; activé, ce qui a changé
  depuis la connexion part aussitôt.
- **La page** (`appliquerEquipes`, [App.tsx](src/App.tsx)) l'applique comme un
  nouvel export du compte suivi : une page vide se remplit, une page pleine
  s'actualise, travail gardé
  ([bouton-import.md](../transverse/feat-import-compte/bouton-import.md)).
  ⚠️ **Le compte de l'app ne bouge pas** : chaque action en jeu remettrait
  l'Optimizer à zéro.
- ⚠️ **La clé d'un changement** (`cleEquipes`) est l'heure de la connexion et le
  nombre de changements depuis elle, pas l'heure : deux changements tiennent
  dans une seconde. La page la confirme une fois appliquée (`equipesLues`,
  `swex.json`) : au lancement, ce qui a changé app fermée lui est donné.
- ⚠️ **Toujours après l'export** : celui du disque est d'avant elles. Une page
  incomplète, que l'export déjà lu vient de remplir, les reçoit même déjà
  appliquées ; et tant que l'import complet qui suit un choix d'invocateur n'est
  pas appliqué, rien ne part — la page porte encore l'autre compte.
- Sans changement depuis la connexion, rien ne part : l'export dit tout.

### « Mettre à jour mon compte »

Sur la page [SW Exporter](../sw-exporter/), dans l'app de bureau : reporte la
session sur le compte de l'app **sans se reconnecter au jeu** — une rune
qu'on vient de looter sert tout de suite dans l'Optimizer. Fonctionne aussi
interrupteur coupé.

- Le processus principal relit le fichier live en entier et rend son compte
  **sous la forme d'un export** (`versExport`) ; la page l'applique comme un
  nouvel export du dossier SWEX (`rafraichirCompte` : « Mon compte », et la prépa RTA et
  les équipes actualisées, leur travail gardé) — l'Optimizer revérifie ses
  listes comme après un import, et le compte s'enregistre si « Garder mes
  données » est activé.
- L'export du disque, plus ancien, est **marqué lu** : il ne revient pas
  écraser le compte mis à jour au prochain changement du dossier.
- Pas de notification : le résultat s'écrit sous le bouton.
- Ce que le plugin ne suit pas encore (voir « Limites connues ») reste celui
  de la connexion jusqu'à la suivante.

## Le moteur — `plugin-swex/source/etatDirect.ts`

Calcul pur, sans disque ni Electron, testé par
[tests/plugin-swex.test.ts](tests/plugin-swex.test.ts).

- **`depuisConnexion(réponse)`** part de la réponse de `HubUserLogin`.
  ⚠️ C'est **exactement** l'export de ProfileExport : mêmes clés, mêmes runes,
  monstres et pierres (vérifié sur un compte réel).
- **`appliquer(état, commande, requête, réponse)`** applique une commande
  réussie (`ret_code` 0) de l'invocateur suivi ; rend **ce qui a changé** (la
  ligne du fichier live), ou `null` si rien n'a bougé.
- **`versExport(état)`** rend le compte : la connexion, dont les monstres, les
  runes, les artéfacts, les pierres (`rune_craft_item_list`), les reliques, les
  decks, les builds et favoris RTA et les marqueurs sont remplacés par l'état
  tenu. ⚠️ **Sans `session_key`,
  `session_key_node` ni `reqid`** : ProfileExport les écrit, le plugin jamais.
- **`ligneConnexion`**, **`depuisLignesLive`**, **`versEtatArchive`** : la
  première ligne du fichier live, sa relecture, l'état allégé archivé.
- ⚠️ **Une liste du jeu peut arriver en objet indexé** (`{"1": …, "3": …}`,
  une liste à trous), par exemple les runes d'un monstre. Parcourue telle
  quelle, elle levait une exception dès la connexion (« object is not
  iterable ») : le plugin ne suivait rien de la session. Toute liste lue du
  jeu passe donc par `enListe` ou `objets` (ses valeurs, dans l'ordre), et un
  monstre reçu ainsi est écrit avec des listes (`uniteEnListes`) : l'export
  et l'import de l'app n'en lisent pas d'autre forme.

### ⚠️ Un registre, pas l'arbre de l'export

Le jeu renvoie une rune seule (meule, amélioration), un monstre **complet**
avec ses runes, artéfacts et reliques (équipement, combat), ou une liste à
retirer (vente). Le moteur tient un **registre par identifiant** (runes,
artéfacts, monstres, pierres, reliques), et c'est l'écriture qui range : une
rune dont `occupied_type` vaut 1 et dont le monstre existe est portée par lui,
toute autre est dans l'inventaire ; de même pour un artéfact (`occupied_id`).

- Un monstre reçu **rend à l'inventaire** ce qu'il portait et ne porte plus.
  Une rune passée à un autre monstre dans la même réponse est reprise par
  lui : son objet dit son nouveau porteur.
- Les **équipes du jeu** et les marqueurs de runes sont des registres comme les
  autres, sous les entrées de l'export : `deck_list` (clé : type et rang),
  `world_arena_rune_equip_list`, `favorite_unit_list`, `rune_lock_list`, et les
  défenses de siège, `guildsiege_defense_deck_unit_list` et
  `guildsiege_defense_deck_equip_list` (clé : `deck_id`). Une liste absente de
  la connexion et restée vide ne s'écrit pas.
- ⚠️ **Une relique n'est pas exclusive** : plusieurs monstres portent la même,
  et la liste du compte (`relics`) les contient toutes, portées ou non. Elle se
  tient à part, mise à jour à chaque relique vue.

### ⚠️ Une lecture générale pour ce qui change, une règle pour ce qui disparaît

Le serveur renvoie l'**état courant** de tout objet touché : une rune, un
monstre, un lot de pierres vus dans une réponse remplacent ceux du registre.
C'est ce qui couvre, sans règle par commande, les meules et gemmes, les
améliorations, réévaluations et raffinages, l'équipement, les combats, les
explorations, la faille dimensionnelle, le courrier, la boutique et les
invocations.

Un objet n'est retenu que s'il est **du compte** : son `wizard_id` est celui
de l'invocateur (sans lui passaient les monstres ennemis d'un donjon et ceux
des decks recommandés par la communauté), son identifiant n'est pas nul (un
`rune_id` 0 est un aperçu de récompense), et une rune est portée (1) ou en
inventaire (2) — `occupied_type` 3, c'est une rune **en vente** au marché noir.

Certaines réponses montrent des objets qui ne sont **pas** l'état du compte ;
elles sont écartées de la lecture générale (`HORS_LECTURE`) :

| Réponse | Ce qu'elle montre |
|---|---|
| `SellRune`, `SellArtifacts` | les objets **vendus**, pour le rachat |
| siège, guilde (hors labyrinthe), rivaux, RTA, arène dimensionnelle | des **instantanés** de monstres : défense posée il y a des jours, préréglages de runes, box dimensionnelle |
| aperçus de récompense (`…RewardInfo…`) | une rune reçue **puis vendue** y figure encore |

De même, certaines clés ne sont jamais lues (`CLES_IGNOREES`) : listes de
rachat, états « avant », historiques. ⚠️ `reward_result` de l'arène serveur est
l'historique de **toutes** les récompenses de la saison : seule l'entrée de la
récompense reçue est lue (`LECTURES_CIBLEES`).

Ce qui disparaît a sa règle (`REGLES`) : runes et artéfacts vendus (lus
dans la requête), pierres vendues (le lot restant, ou retiré). Les monstres
retirés (mis en stock, sacrifiés, convertis) se lisent dans
`remove_unit_id_list` — ⚠️ **à toute profondeur** : rangés dans le stockage
(`MoveStorageFromTo`), ils sont dans `result_to.remove_unit_id_list` — et
dans `source_unit_list` (requête).

Les équipes du jeu et les marqueurs ont aussi leur règle : leur réponse ne montre
pas d'objet du compte.

| Commande | Ce qui change |
|---|---|
| `setDeckList` | les decks enregistrés d'un contenu (attaques de siège 22, d'arène 1, donjons…). ⚠️ La réponse donne **tous** ceux du type : un deck absent est supprimé, les suivants renumérotés. Seuls ceux qui diffèrent s'écrivent. |
| `UpdateRuneEquip` (`content_type` 1, `type` 1) | un build RTA : les runes posées quittent le build qui les avait, les retirées n'en ont plus. Ce que le monstre porte hors RTA ne bouge pas. |
| `updateFavoriteUnitIdList` | une liste de favoris (type 1 : RTA), en entier dans la **requête** : la réponse ne la redit pas. |
| `setRuneMarker` | le marqueur d'une rune ; `lock_type` 0, retiré. |
| `ModifyGuildSiegeDefenseDeck`, `modifyGuildSiegeDefenseDeckEquip` | une défense de siège enregistrée, ou rerunée seule. La réponse donne les monstres du deck touché par place (`pos_id` 1 à 3, le leader en 1 : l'index 0 de `unit_id_list` ; une place absente est vide), et le préréglage de **toutes** les défenses. ⚠️ Aucune suppression : le jeu en donne un nombre fixe, aux mêmes identifiants d'une connexion à l'autre. Seules celles qui diffèrent s'écrivent. |

⚠️ **Le rachat** (`RepurchaseRune`) est hors lecture générale, comme tout ce
qui touche aux listes de rachat (des runes vendues) ; sa règle pose la rune
rachetée que donne sa réponse.

⚠️ **Une rune gagnée en combat** (`changed_item_list`) arrive avec des
sous-stats en deux cases, `[type, valeur]`, là où l'export en écrit quatre,
`[type, valeur, gemme, meule]` : le moteur complète par des zéros — une rune
qui vient de tomber n'est ni gemmée ni meulée.

### Vérifié par rejeu d'un journal réel

Un script hors dépôt rejoue le `full_log.txt` d'un compte réel dans le
plugin construit : à chaque connexion, le fichier live relu, puis l'état du
moteur, sont comparés au compte que renvoie le serveur (runes et leur place,
artéfacts, monstres, pierres, reliques). Le journal réel ne vient pas dans le
dépôt : il porte la clé de session du joueur. Les tests en reprennent chaque
piège sur un compte fabriqué.

Sur un journal de 3 885 échanges (trois intervalles entre connexions, 279, 192
et 994 lignes de changement) :

- **le fichier live relu est identique à l'état du moteur**, sur chaque
  intervalle ; le plugin écrit sans une erreur ;
- **le moteur est identique au serveur** sur les deux premiers intervalles
  (runes et leur place, artéfacts, monstres, pierres, reliques) ;
- sur le troisième, il garde 27 monstres (3★ et 4★, invoqués ou gagnés en
  donjon), 3 runes et un lot de pierres que le serveur n'a plus, et il lui
  manque 3 runes : **aucun échange du journal ne les mentionne** après leur
  arrivée — le journal n'a pourtant ni trou de temps ni échange illisible.
  Le moteur n'a rien à lire pour les suivre ; la connexion suivante remet
  tout à plat.

**Les équipes du jeu et les marqueurs**, sur un journal de 21 843 échanges et 21
connexions (48 changements d'équipes) : decks, builds RTA, favoris et marqueurs du
fichier live relu égalent ceux que le serveur renvoie à **19 connexions sur les 20**
précédées d'une session suivie. La vingtième suit six jours joués sans SW Exporter :
aucune commande n'en est au journal.

**Les défenses de siège**, sur un journal de 55 connexions (13 défenses enregistrées
et 2 rerunées seules) : monstres, places et préréglages tenus par le moteur égalent
ceux que le serveur renvoie aux **3 connexions sur 3** précédées d'une défense
changée.

Trois écarts relevés ainsi ont été corrigés : les monstres rangés dans le
stockage, les runes gagnées en combat, le rachat (voir plus haut).

## L'arène dimensionnelle — `plugin-swex/source/dimension.ts`

La box du mode n'est pas dans l'export (les commandes `dimensionarena_*` sont
hors du moteur du compte, `HORS_LECTURE` : elles montrent une autre box). Le
plugin la tient à part, dans **`dimension.json`** : la réponse que le jeu
envoie à l'**ouverture du mode** (`dimensionarena_getSeasonInfo` : monstres,
runes en inventaire, builds par défaut, défense), à laquelle il applique
chaque changement fait dans le mode, puis la **réécrit entière**, de façon
atomique. Le fichier garde la forme de la réponse du jeu : l'app la lit comme
telle ([bureau/README.md](README.md), « L'arène dimensionnelle »).

| Commande | Ce qui change |
| --- | --- |
| `dimensionarena_getSeasonInfo` | La saison entière, remplacée (sans clé de session). Les attaques gardées restent si c'est la même saison du jeu. |
| `dimensionarena_setRuneList` | Le monstre équipé, renvoyé entier ; dans `rune_list`, les **seules runes qui ont bougé** : posées sur lui (`occupied_type` 1) ou rendues à l'inventaire (`occupied_type` 2). ⚠️ Une rune prise à un **autre** monstre ne lui est pas renvoyée : toute rune vue est d'abord ôtée de partout, puis rangée. |
| `dimensionarena_setDefenseDeck` | La défense. |
| `dimensionarena_summonUnit` | Les monstres invoqués, ajoutés à la box. |
| `dimensionarena_receiveBattleCountReward` | La rune gagnée, dans l'inventaire. |
| `dimensionarena_battleStart` | L'équipe d'attaque, ajoutée devant les précédentes sous la forme de l'export (`deck_recent_list`, type 28) : leader en tête — l'ordre envoyé, celui de `leader_unit_id` dans l'export (relevé) —, sans doublon, les **5** dernières. L'export n'en garde qu'une. |
| `dimensionarena_battleResult`, `…updateFavoriteUnitList` | La participation, les favoris. |

- Le plugin ajoute une marque (`swblacksmith` : format, version, plugin) et
  deux heures serveur : `ouverture`, la dernière ouverture du mode, et `t`,
  le dernier changement. L'app n'annonce que ce qui suit une ouverture.
- Un changement **sans saison tenue**, ou d'une **autre saison** du jeu, est
  ignoré : la prochaine ouverture rattrape. À la connexion, la saison déjà
  écrite est reprise : SWEX relancé en plein mode, les changements
  s'appliquent encore.
- Rien d'autre n'est lu (classements, état de la saison, tickets de choix de
  rune) ; ce que le plugin ne suit pas, la prochaine ouverture du mode le
  remet à plat.

**Vérifié par rejeu d'un journal réel** (`testPluginSwexDimensionReel`, s'il
est là, gitignoré) : sur 217 échanges du mode et 21 ouvertures précédées de
changements (runes posées, défense, invocation, runes gagnées, attaques,
favoris), **chaque saison reconstruite égale celle que le jeu renvoie ensuite**
— la place de chaque rune, la box, la défense.

## Le contenu des combats de guilde — `plugin-swex/source/guilde.ts`

Siège, guerre de guilde, labyrinthe, rivaux, boss de guilde : rien de cela
n'est dans l'export. Le jeu ne l'envoie qu'en le **montrant** (carte du
siège, défenses d'une base, journaux de combat) ou en le **jouant** (début et
fin d'un combat). Le plugin le garde dans ses fichiers à part (« La guilde :
un fichier live, une archive complète »), pour ne pas mêler au compte des
données d'une autre nature, plus fréquentes et plus lourdes.

Calcul pur, testé par [tests/plugin-swex.test.ts](tests/plugin-swex.test.ts).
**L'écriture** — `evenementGuilde` fait, d'un échange réussi de l'invocateur
suivi, un **événement** : une ligne du fichier live, avec l'heure serveur, la
commande, le contenu, les paramètres de la requête et la réponse.

- **Trois sortes d'événements** : une **vue**, un écran que le jeu demande
  (`Get…` d'un contenu de guilde, plus les informations de la guilde) ; le
  **début** d'un combat (`battle…Start…`) et sa **fin** (`battle…Result…`),
  avec leur `battle_key`. Le contenu est reconnu au nom de la commande
  (`GuildWar`, `Siege`, `Maze`, `Rival`, `GuildBoss`).
- ⚠️ **Aucun secret, à aucune profondeur** : `session_key`,
  `session_key_node`, `infocsv`, `css`, `reqid`, `channel_uid` sont retirés
  des requêtes et des réponses gardées.

**La lecture** — `depuisLignesGuilde`, pour l'app : d'un fichier live ou du
texte de l'archive (plusieurs sessions à la suite ; seules celles de
l'invocateur demandé comptent), elle tire :

- **les vues** : la **dernière** réponse de chaque écran, **une par jeu de
  paramètres** — la défense de la base 12 ne remplace pas celle de la base 8 ;
- **les combats** : chacun à son début et à sa fin, reliés par `battle_key` ;
  une fin sans début connu (plugin lancé en plein combat) est gardée seule.
  ⚠️ **Le siège n'envoie pas de fin** dans le journal relevé : son résultat se
  lit dans les vues qui suivent (carte, journaux de combat par deck ou par
  joueur).

**L'app de bureau en tire les sièges** (archive et session en cours, lues sans rien écrire) :
[statistiques.md](../siege/statistiques.md) ; Siège › Statistiques les affiche. Les autres
contenus ne sont pas lus : voir [pistes-guilde.md](../../05-feuille-de-route/pistes-guilde.md).

### Limites connues

- ⚠️ **Ce que le journal ne dit pas, le moteur ne le suit pas** : au rejeu
  d'un journal réel, des monstres, des runes et des pierres ont disparu ou
  sont apparus sans qu'aucun échange ne les mentionne (« Vérifié par rejeu
  d'un journal réel »). Rattrapé à la connexion suivante.
- L'expérience gagnée **hors combat** (bâtiments) n'apparaît qu'à la
  connexion suivante.
- **Pas encore suivis** : les défenses d'arène et d'arène de serveur, les
  artéfacts des builds RTA. Le journal réel relevé ne contient aucune de ces
  actions : sans leurs commandes, pas de règle. « Mettre à jour mon compte » les
  laisse tels qu'à la connexion ; une mise à jour du plugin les ajoutera, sur un
  journal où ils se produisent.
- Une commande renommée par Com2uS n'est plus suivie jusqu'à la connexion
  suivante, qui remet tout à plat.
