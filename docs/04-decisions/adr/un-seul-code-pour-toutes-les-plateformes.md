# Un seul code pour toutes les plateformes

## Décision

SW Blacksmith est maintenu sur quatre plateformes — le **site au téléphone**, le
**site à l'ordinateur**, l'**application de bureau** (Windows, Linux) et
l'**application Android** — et **un seul code les sert toutes** :

- **le site** est une application responsive, un seul build Vite ; téléphone et
  ordinateur y sont deux formats de premier rang
  ([deux-formats-de-premier-rang.md](deux-formats-de-premier-rang.md)) ;
- **l'application de bureau** est construite avec **Electron**, qui affiche ce
  même build tel quel ;
- **l'application Android** est construite avec **Capacitor**, qui affiche ce
  même build dans la WebView du système ;
- ⚠️ **aucune fonctionnalité ne s'écrit deux fois** : seul ce que le navigateur
  ne sait pas faire est propre à une application, derrière `estBureau()` ou
  `estMobile()` ;
- **au téléphone, le site reste de premier rang** : l'application Android ne le
  remplace pas, et l'iPhone n'a que lui.

## Raisons

- **Une fonctionnalité écrite deux fois diverge.** Avec un seul code, ce qui
  est fait pour une plateforme existe sur toutes.
- **Les applications servent ceux qui veulent l'app en local**, dans sa
  propre fenêtre ou sur l'écran d'accueil de leur téléphone, sans rien retirer
  au site. Elles reçoivent ce que le navigateur ne donne pas : au bureau, le
  dossier de SW Exporter et la sauvegarde de session ; sur Android,
  l'enregistrement d'un fichier exporté par la boîte du système.
- **Electron garde tout en TypeScript et Node**, comme le reste du dépôt ;
  Chromium embarqué donne le même rendu partout, et l'outillage est mûr
  (electron-builder, mise à jour automatique).
- **Capacitor garde la page telle quelle** : la partie native tient en une
  activité et un plugin, et la coquille (projet Android, pont entre la page et
  le code natif) est entretenue par d'autres.

## Options écartées

- **Tauri ou une PWA pour le bureau** : Electron l'emporte pour les raisons
  ci-dessus.
- **Un code par plateforme** : la base est commune, même si les plateformes
  sont empaquetées séparément.
- **Tauri pour Android** : rien de plus que Capacitor ici, au prix de Rust et
  du NDK dans un dépôt tout en TypeScript.
- **Le site empaqueté pour un magasin d'applications** (une « Trusted Web
  Activity ») : il reste affiché par Chrome et ne reçoit aucun pont natif.
- **Une application iOS** : elle demande un Mac, un compte de développeur
  payant et la validation d'un magasin ; le site au téléphone en tient lieu.

## Conséquences

- **Le poids d'Electron est accepté** : un installeur de 100 à 150 Mo, et plus
  de mémoire qu'un onglet.
- **Chaque écran est pensé deux fois**, pour le doigt et pour la souris ;
  l'application Android affiche le format que la largeur de son écran appelle,
  comme le site.
- **Le site et les applications ne partagent rien** (une origine chacun) :
  passer de l'un à l'autre, c'est réimporter son compte, exporter puis importer
  prépa et équipes.
- **Les installeurs ne sont pas dans le dépôt** : ceux du bureau sont
  construits au tag et attachés à la release, la page Télécharger du site y
  mène ; l'APK d'Android se construit à la demande
  (`npm run mobile:paquet`).
- **Capacitor sort une version majeure par an**, et chacune relève
  l'outillage d'Android (Node, plugin Android de Gradle, Gradle, SDK) : le
  projet `mobile/android` suit.
- Ce qui diffère entre le site et chaque application, la coquille, les
  données, l'installeur et la mise à jour :
  [bureau/](../../02-app/bureau/README.md),
  [mobile/](../../02-app/mobile/README.md) ; la page du site :
  [telecharger/](../../02-app/telecharger/README.md).
