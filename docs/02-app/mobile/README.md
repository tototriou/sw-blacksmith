# L'application Android

Voir aussi : [../bureau/](../bureau/README.md) (l'application de bureau), [un seul code pour toutes les plateformes](../../04-decisions/adr/un-seul-code-pour-toutes-les-plateformes.md).

SW Blacksmith existe aussi en **application Android**, construite avec
**Capacitor** : la même app que le site, affichée par la WebView du système,
installée sur le téléphone. Elle s'adresse à tous les joueurs, comme le
site ; elle ne lit ni l'écran ni le jeu.

Code : **`mobile/android`** (le projet Android, hors de `src/`),
`capacitor.config.ts` (à la racine : la CLI de Capacitor lit le
`package.json` du dossier de sa configuration), `src/lib/mobile.ts` (ce que
la page en sait), `src/lib/pontMobile.ts` (le pont vers le code natif),
`src/lib/discordMobile.ts` (la connexion à Discord),
`scripts/synchroniser-mobile.mjs` et `scripts/construire-mobile.mjs` (le
build). Elle se télécharge depuis la page « Télécharger » du site
([telecharger/](../telecharger/README.md)), comme l'application de bureau.

## Construire et lancer

Capacitor `9.2` (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`,
`package.json`). Il demande Node 24, un JDK 21 et le SDK d'Android
(`ANDROID_HOME`, ou `mobile/android/local.properties`) ; Gradle télécharge
sa propre version et le reste. Android 8 au minimum (`minSdkVersion` de
`mobile/android/variables.gradle`).

- `npm run mobile:synchroniser` : `vite build`, puis
  `scripts/synchroniser-mobile.mjs` — Capacitor copie `dist/` et sa
  configuration dans le projet Android (`cap sync android`), et les couleurs
  de l'écran de lancement y sont écrites (voir « L'habillage »). Ensuite, le
  projet s'ouvre dans Android Studio (`mobile/android`).
- `npm run mobile:paquet` : la même chose, puis
  `scripts/construire-mobile.mjs` — Gradle construit l'APK
  (`:app:assembleDebug`), copié dans `paquets/SW-Blacksmith-<version>-debug.apk`
  (non suivi).
- ⚠️ **C'est un APK de débogage**, signé par la clé de débogage de la machine
  qui le construit : il s'installe pour un essai, ne se publie pas, et ne met
  pas à jour un APK construit sur une autre machine (Android demande alors de
  désinstaller le premier). Aucune clé de publication n'est dans le dépôt ni
  dans son outillage : l'APK publié est construit par la CI du tag (voir
  « Publier l'APK »).
- La CI le construit sur chaque pull request qui touche l'application
  (`.github/workflows/mobile.yml`) et le garde en artefact du lancement :
  c'est la seule vérification que le projet Android se compile.

Ce que la synchronisation écrit n'est pas suivi par Git
(`mobile/android/.gitignore`) : la copie du build
(`app/src/main/assets/public`), les fichiers de configuration que Capacitor
génère, les couleurs de l'écran de lancement. Le reste du projet Android est
suivi, tel que Capacitor le crée (`cap add android`), à ce qui suit près.

## Un seul code

⚠️ **Aucune fonctionnalité ne s'écrit deux fois.** La WebView affiche le
build Vite (`dist/`) tel quel, au format que sa largeur appelle ; seul ce
qu'elle ne sait pas faire est propre à l'application. Une ligne propre à
l'application se lit derrière `estMobile()` ; le site et le bureau ne
changent pas. Ce qui en dépend :

| Sur le site | Dans l'application Android |
|-------------|----------------------------|
| Un fichier exporté (prépa, équipes, recommandations, objectifs, recette de l'Optimizer, runes) est téléchargé par le navigateur | la boîte « Enregistrer sous » d'Android s'ouvre, avec le nom proposé ; la WebView d'Android ignore un lien de téléchargement (`telechargerTexte`) |
| Textes qui parlent du navigateur (« dans ton navigateur », « en fermant l'onglet », « ta prochaine visite », thème et langue « Auto ») | la variante de l'application (« en fermant l'application », « ton système »…), et « sur ton appareil », « sur cet appareil » là où le bureau dit « machine » ou « ordinateur » (`selonSupport(site, app, mobile)`) |
| « Se connecter à Discord » mène à l'autorisation de Discord, la session est un cookie du site | la connexion de l'application de bureau : le navigateur du téléphone s'ouvre, le site affiche un code, collé dans l'app ; la session part en `Authorization: Bearer`, par le réseau natif (voir « Discord ») |
| Symboles de la barre d'état, réglés par le navigateur | accordés au thème de l'app (voir « L'habillage ») |

Tout le reste se comporte comme le site au téléphone : l'import d'un export
par le sélecteur de fichiers, « Garder mes données », l'arène dimensionnelle et
la sauvegarde de session réservées au bureau. Seule la page « Télécharger »
manque, comme dans l'app de bureau : on a déjà l'app (`estApplication()`). Un lien externe (GitHub, Discord, SWARFARM) s'ouvre
dans le navigateur du téléphone.

Le site et l'application ne partagent pas leurs données (deux origines) : le
compte se réimporte, la prépa et les équipes s'exportent puis s'importent.

## Le pont

`src/lib/mobile.ts` est le seul module que la page interroge.
`installerPontMobile()`, attendu au démarrage (`src/main.tsx`) avant l'import
de l'app, charge `src/lib/pontMobile.ts` quand Capacitor est sur la page, et
pose son objet sur `globalThis.swblacksmithMobile` : `estMobile()` se lit
ensuite sans attendre, y compris au chargement d'un module.

⚠️ **`src/lib/pontMobile.ts` est le seul fichier de `src/` qui importe
`@capacitor/core`**, et il n'est chargé que par un import dynamique, dans
l'application : le site n'en télécharge rien (un morceau à part dans le
build). Un pont qui ne se charge pas laisse l'app se comporter comme le
site.

| Pont (`PontMobile`) | Code natif | Rôle |
|---------------------|-----------|------|
| `fichiers.enregistrer(nom, texte)` | plugin `Fichiers`, `FichiersPlugin.java` | La boîte « Enregistrer sous » du système (`ACTION_CREATE_DOCUMENT`), puis l'écriture du texte dans le fichier choisi. Rend `enregistre` ou `annule` ; rejette si l'écriture échoue |
| `barres.style(themeSombre)` | plugin `SystemBars` de Capacitor | Symboles clairs ou foncés dans les barres du système |
| `discord` (le `PontDiscord` du bureau) | plugin `CapacitorHttp` de Capacitor | La connexion à Discord et les appels au service (voir « Discord ») |
| `miseAJour.telecharger()`, `miseAJour.installer()` | plugin `MiseAJour`, `MiseAJourPlugin.java` | L'APK de la dernière release téléchargé dans le cache, puis l'installateur d'Android (voir « La mise à jour ») |

- **Aucune permission de stockage** : l'app n'écrit que le fichier que
  l'utilisateur vient de désigner.
- **Un échec d'écriture ne s'affiche pas** : il est journalisé. La boîte du
  système a déjà montré le fichier choisi.
- ⚠️ **Le plugin ne garde rien quand Android met l'app en veille boîte
  ouverte** (`saveInstanceState` rend `null`). Capacitor y rangerait le texte
  entier de l'appel, et Android plante une app dont l'état gardé dépasse
  environ 1 Mo. Si Android tue l'app pendant que la boîte est ouverte, la page
  redémarre et l'export se relance.

## Discord

La connexion à Discord des recommandations de siège, du compte rendu et des
sièges publiés : **le parcours de l'application de bureau**
([bureau/ § Discord](../bureau/README.md#discord)), au même contrat pour la
page (`PontDiscord`, que `discordBureau()` rend aussi dans l'app Android).
Les dialogues, les textes et la synchronisation sont ceux du bureau.

- **La connexion** : « Se connecter à Discord » tire un secret
  (`crypto.getRandomValues`) et ouvre le navigateur du téléphone sur
  `login?bureau=<défi>` (une adresse d'un autre hôte : Capacitor la confie à
  Android). Après l'autorisation, le site affiche le code ; revenu dans l'app,
  l'utilisateur le colle dans « Coller le code de connexion », et l'app
  l'échange contre la session (`bureau-echange`). Le site dit « l'application
  qui l'a demandé, sur ton ordinateur ou ton téléphone » : il ne sait pas
  laquelle.
- ⚠️ **Par le réseau natif** (`CapacitorHttp`, `src/lib/pontMobile.ts`) : la
  page de l'app n'est pas servie par le site, et le service ne répond pas à
  une autre origine. Un corps JSON, déjà lu par Capacitor, est rendu en
  texte, comme par `fetch`.
- ⚠️ **Mêmes routes que le bureau** (`routeAutorisee`, bornes des corps :
  `src/lib/discordConnexion.ts`, partagé avec `bureau/discordPur.ts`) : la
  session ne part que vers le service, et seulement pour ce que la page
  demande.
- **La session** : renouvelée par l'en-tête `x-session-discord`, oubliée à
  la déconnexion (même sans réseau) et à un 401 confirmé
  (`creerAppelsSession`, partagé avec le bureau). Gardée après fermeture **seulement avec
  « Garder mes données »** (`saveLocal`, clé
  `swblacksmith-discord-session-v1`), dans le stockage privé de l'app, exclu
  de toute sauvegarde ; « Tout supprimer » et le refus de conservation
  l'effacent. Acceptée après la connexion, la conservation la garde
  aussitôt.
- **Limite** : une connexion en attente de son code ne survit pas à l'app
  fermée par Android pendant que le navigateur est ouvert ; « Rouvrir la page
  dans le navigateur » la relance.

## Publier l'APK

Au **tag `v*`**, le job `android` de `.github/workflows/bureau.yml`
construit l'APK de publication (`npm run mobile:publication` :
`:app:assembleRelease`, code réduit par R8) et l'attache à la release sous
**`SW-Blacksmith.apk`**, avec les installeurs du bureau. Ce nom sans version
est celui que la page « Télécharger » donne
(`…/releases/latest/download/SW-Blacksmith.apk`).

- **La clé de signature** vient de deux secrets du dépôt : `ANDROID_CLE` (le
  fichier `.jks`, en base64) et `ANDROID_CLE_MOT_DE_PASSE` (celui du fichier
  et de la clé, d'alias `swblacksmith`). `app/build.gradle` la lit par
  l'environnement (`ANDROID_CLE_FICHIER`, `ANDROID_CLE_MOT_DE_PASSE`) ; sans
  elle, `mobile:publication` s'arrête au lieu de rendre un APK non signé.
  Créer la clé, une fois :
  `keytool -genkeypair -v -keystore swblacksmith.jks -alias swblacksmith -keyalg RSA -keysize 4096 -validity 10000`
  (JDK), puis poser le fichier en base64 dans `ANDROID_CLE`.
- ⚠️ **Toujours la même clé** : Android n'installe une mise à jour que signée
  comme l'app installée. Une clé perdue oblige chaque joueur à désinstaller
  l'app, donc à perdre ce qu'elle garde. Elle se conserve hors du dépôt, en
  double.
- **Sans les secrets**, le job `android` échoue en le disant ; l'app de
  bureau est publiée quand même.
- Distribuée hors du Play Store : Android demande au joueur d'autoriser son
  navigateur à installer des applications.

## La mise à jour

L'app propose elle-même ses mises à jour, avec la notification du bureau
(`MiseAJourBureau`, phases `EtatMiseAJour`) : `src/lib/miseAJourMobile.ts`
côté page, `MiseAJourPlugin.java` côté natif.

- **La recherche** : au lancement, une lecture de
  `api.github.com/repos/tototriou/sw-blacksmith/releases/latest`, publique,
  sans compte ni identifiant. Une version plus récente que celle de l'app
  (`package.json`), publiée et portant déjà `SW-Blacksmith.apk`, s'annonce :
  « Nouvelle version X disponible · Mettre à jour ». Brouillon, préversion
  ou release sans APK (le job du tag tourne encore) : rien.
- ⚠️ **L'utilisateur décide** : rien ne se télécharge sans « Mettre à
  jour ». L'APK est alors téléchargé dans le cache de l'app (un fichier
  partiel jusqu'au bout : jamais un APK tronqué), puis confié à
  l'installateur d'Android par le `FileProvider` de l'app : « Mise à jour
  prête · Installer », qui reste jusqu'à l'installation.
- **La première fois**, Android fait autoriser SW Blacksmith à installer
  des applications (`REQUEST_INSTALL_PACKAGES`, réglage ouvert par l'app) ;
  revenu, l'utilisateur retouche « Installer ». Android demande ensuite
  confirmation à chaque mise à jour : rien ne s'installe en silence.
- ⚠️ **Une seule adresse**, écrite dans le code natif (`ADRESSE_APK`, égale
  à celle de la page « Télécharger ») : la page n'en transmet aucune. Android
  refuse un APK d'une autre clé ou d'un autre paquet.
- Un APK vidé du cache par Android est retéléchargé ; un téléchargement en
  échec propose « Réessayer ».

## Le projet Android

`mobile/android/app/src/main` :

- **Identité** : paquet `com.swblacksmith.app` (`capacitor.config.ts`,
  `app/build.gradle`), le même identifiant que l'application de bureau.
  ⚠️ Définitif : Android reconnaît par lui l'app installée et ses mises à
  jour. Nom affiché : « SW Blacksmith ».
- **Version** : celle de `package.json`, lue par `app/build.gradle` ;
  `versionCode`, l'entier qu'Android compare, en dérive (« 2.8.1 » donne
  20801).
- **Deux permissions** (`AndroidManifest.xml`) : le réseau, pour ce que la
  page charge comme sur le site (les portraits des monstres ; sans réseau,
  l'app s'ouvre et calcule, les portraits manquent), et `REQUEST_INSTALL_PACKAGES`, pour installer sa mise à jour
  (voir « La mise à jour »).
- ⚠️ **Rien ne part dans une sauvegarde** : `allowBackup="false"` et
  `res/xml/regles_extraction.xml` excluent l'app de la sauvegarde Google et du
  transfert d'un téléphone à l'autre. Rien ne quitte l'appareil sans un geste
  de l'utilisateur
  ([local-par-defaut.md](../../04-decisions/adr/local-par-defaut.md)) : ce
  qu'il veut emporter, il l'exporte.
- **Le bouton et le geste « retour »** (`MainActivity.java`) : la page
  précédente de l'app, qui navigue par `location.hash` ; sans page
  précédente, l'app passe à l'arrière-plan sans se fermer.

### L'habillage

- **L'icône** (`res/mipmap-anydpi-v26/ic_launcher.xml`) : le symbole du logo
  (`res/drawable/ic_lanceur_avant.xml`, les tracés de `TRACES_LOGO`) sur le
  fond du favicon, aux couleurs du favicon. Elle ne suit pas le thème ; le
  même tracé sert d'icône monochrome (icônes à thème d'Android 13).
- **L'écran de lancement** : le symbole (`res/drawable/ic_lancement.xml`) sur
  le fond du thème. Android l'affiche avant la page : il suit le thème du
  SYSTÈME, clair (Cendre) ou sombre (Forge), ce que fait aussi l'app tant que
  son thème est « Auto ».
  ⚠️ Ses couleurs sont LUES dans `src/index.css`
  (`scripts/lib/couleursMobile.mjs`, à la synchronisation), jamais recopiées
  à la main : un thème retouché y arrive sans autre changement.
- **Les barres du système** : la page passe dessous (`viewport-fit=cover`,
  les marges de `env(safe-area-inset-*)` déjà posées pour l'iPhone), et
  `habillerMobile()` accorde leurs symboles au thème de l'app, lu sur le jeton
  `--bg` calculé, à chaque changement de thème. Une WebView antérieure à la
  version 140 ne sait pas dire ces marges : Capacitor garde alors la page
  entre les barres, sur le fond du thème du système.

## Vérification

- `node tests/run.mjs testMobile` : le pont côté page, simulé puis réel
  jusqu'à la frontière du code natif ; les noms que le code Java attend ;
  l'identité, les deux permissions et les règles de sauvegarde du projet
  Android ; l'icône comparée au logo et au favicon ; les couleurs de l'écran
  de lancement tirées de la vraie feuille de jetons.
- `node tests/run.mjs testRenduMobileTextes` : les textes de l'application,
  et la connexion à Discord qui passe par le pont sans quitter la page.
- `node tests/run.mjs testMiseAJourMobile` : la version proposée, les
  phases de la mise à jour sur un code natif simulé, la notification ;
  `testMobile` lit le plugin natif (nom, adresse unique, issues, autorisation,
  `FileProvider`) et les deux permissions.
- `node tests/run.mjs testDiscordMobile` : la connexion à Discord sur un
  transport simulé (défi, code, routes, session en Bearer, renouvelée ou
  oubliée, conservation) ; `testMobile` la suit jusqu'à `CapacitorHttp`.
- `node tests/run.mjs testBureauMiseAJour` : l'APK de publication, son nom,
  sa clé lue dans l'environnement, son job de publication.
- ⚠️ Aucune de ces vérifications ne tourne sur un téléphone : la boîte
  « Enregistrer sous », les barres du système, le bouton retour, l'écran de
  lancement, le passage par le navigateur pour Discord et l'installation de
  la mise à jour ne s'éprouvent que sur un appareil.
