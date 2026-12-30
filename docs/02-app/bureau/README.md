# L'application de bureau (Windows, Linux)

Voir aussi : [../telecharger/](../telecharger/) (la page du site), [../transverse/feat-import-compte/bouton-import.md](../transverse/feat-import-compte/bouton-import.md) § « Le dossier SW Exporter ».

SW Blacksmith existe aussi en **application de bureau**, construite avec
**Electron** : la même app que le site, dans sa propre fenêtre, installée
sur la machine.

Code : **`bureau/`** (processus principal, hors de `src/` : il tourne dans
Node), `src/lib/bureau.ts` (ce que la page en sait), `electron-builder.yml`
(l'empaquetage), `.github/workflows/bureau.yml` (la publication). Carte des
fichiers : [01-presentation/03-technique.md](../../01-presentation/03-technique.md) (application de bureau).

## Construire et lancer

Electron `44.11.4`, electron-builder `26.15.3`, electron-updater `6.8.9`
(`package.json`, dont `main` désigne le `main.cjs` compilé).

- `scripts/construire-bureau.mjs` compile `bureau/main.ts` et
  `bureau/preload.ts` avec esbuild en `main.cjs` et `preload.cjs`, dans le
  dossier `dist-bureau` (non suivi) : un fichier chacun, CommonJS, cible `node22`, `electron`
  laissé externe. Il lit dans `src/index.css` les couleurs du clair par défaut et du sombre
  (`--bg`, `--bar`, `--ink` de Cendre, leur première déclaration ;
  `--forge-bg`, `--forge-bar`, `--forge-ink`) et les injecte en `#rrggbb`
  (`__COULEURS_THEMES__`) : la fenêtre s'habille avant que la page soit
  chargée. Atelier n'y figure pas : qui l'a choisi retrouve ses couleurs par
  celles du dernier thème, mémorisées à la fermeture.
- `npm run bureau` : le serveur de dev Vite (par son API), la compilation,
  puis Electron sur l'adresse du serveur (`SWBLACKSMITH_DEV_URL`),
  rechargement à chaud ; fermer la fenêtre arrête tout. Un cadre bleu et un
  onglet « DEV » (`src/components/MarqueurDev.tsx`), et « [DEV] » dans le titre de la
  fenêtre, la distinguent de l'app installée ; de même sous `npm run dev`.
- `npm run bureau:construire` : la compilation seule. `npm run bureau:local` :
  `vite build --mode essai`, la compilation, puis l'app sur ce build. Le mode
  `essai` montre le même cadre « DEV » et le « [DEV] » du titre, pour la distinguer
  de l'app installée. Le build publié (`npm run build`, et `npm run bureau:paquet`,
  qui le reconstruit sans `--mode`) retire ce bloc (`import.meta.env.DEV` et
  `MODE === 'essai'` sont faux) : aucun cadre ni titre « DEV » dans l'installeur.
  `npm run bureau:paquet` : la même chose, puis electron-builder (voir
  « L'installeur »).
- Tout lancement passe par `scripts/lib/electron.mjs`, qui nettoie
  l'environnement hérité d'un terminal de VS Code
  (`scripts/lib/environnementElectron.mjs`, pur, testé ; en JavaScript pour
  marcher avec le Node du terminal, quel qu'il soit) :
  - `ELECTRON_RUN_AS_NODE` est retirée : elle fait démarrer Electron comme
    un simple Node ;
  - ⚠️ **VS Code installé en snap** (Linux) : ses variables GIO, GSettings
    et GTK (`GIO_MODULE_DIR`, `GSETTINGS_SCHEMA_DIR`, `GTK_PATH`…) pointent
    vers les modules et les schémas du snap, et Electron plante à la
    création de la fenêtre (SIGSEGV, après « Schema
    org.gnome.desktop.interface does not have key font-antialiasing »).
    Celles qui pointent dans un snap sont retirées, et celles dont VS Code
    garde l'origine (`<NOM>_VSCODE_SNAP_ORIG`, dont `XDG_DATA_DIRS`) la
    retrouvent. Ni Wayland ni la version d'Electron n'y sont pour rien.
  `scripts/generer-icone-bureau.mjs`, qui se relance dans Electron, applique
  la même règle.

## Le démarrage

`bureau/main.ts` :

1. **Avant `ready`** : `protocol.registerSchemesAsPrivileged` pour `app`
   (`standard`, `secure`, `supportFetchAPI`, `corsEnabled`, `stream`) ; avec
   `SWBLACKSMITH_PREUVE`, le dossier des données passe dans
   `<dossier>/donnees`. ⚠️ **Une seule instance par dossier de données**
   (`app.requestSingleInstanceLock`) : un second lancement quitte et ramène
   la fenêtre du premier au premier plan. Deux processus sur les mêmes
   données se disputeraient le stockage de la page et réécriraient tour à
   tour `session.json`, `swex.json` et `fenetre.json`.
2. **À `ready`** : aucun menu (`Menu.setApplicationMenu(null)`) ;
   `protocol.handle` sert les fichiers du build ; la fenêtre est créée,
   puis branchés la navigation, la mise à jour, le dossier SW Exporter, la
   session en cours et le canal des cœurs physiques ;
   elle charge `SWBLACKSMITH_DEV_URL` sinon `app://swblacksmith/`. En mode
   preuve, le scénario demandé par les variables d'environnement se lance.
3. Toutes les fenêtres fermées : l'app quitte.

## Le pont entre la page et le bureau

Le préchargement (`bureau/preload.ts`) expose par `contextBridge` un seul
objet figé, `window.swblacksmithBureau` ; `src/lib/bureau.ts` en est le seul
lecteur côté page (`estBureau()` = l'objet présent, avec `bureau: true`).

| Côté page | Canal | Sens |
|-----------|-------|------|
| `bureau`, `plateforme` (`process.platform`) | — | valeurs |
| `couleurs({ fond, barre, symboles })` | `bureau:couleurs` | page → bureau |
| `langue(langue)` | `bureau:langue` | page → bureau : la langue de l'app (`html[lang]`), au chargement et à chaque changement |
| `coeursPhysiques()` | `bureau:coeurs-physiques` (`invoke`) | rend le nombre de cœurs physiques, ou `null` |
| `miseAJour.etat()` | `bureau:mise-a-jour` (`invoke`) | état courant |
| `miseAJour.surChangement(rappel)` | `bureau:mise-a-jour` | bureau → page ; rend de quoi se désabonner |
| `miseAJour.rechercher()`, `telecharger()`, `redemarrer()` | `bureau:rechercher`, `bureau:telecharger`, `bureau:redemarrer` | page → bureau |
| `swex.etat()`, `choisirDossier()`, `choisirInvocateur(fichier)`, `aucunInvocateur()`, `oublier()` | `bureau:swex-etat`, `bureau:swex-choisir-dossier`, `bureau:swex-choisir-invocateur`, `bureau:swex-aucun-invocateur`, `bureau:swex-oublier` (`invoke`) | rendent l'état du réglage |
| `swex.surEtat(rappel)`, `swex.surExport(rappel)` | `bureau:swex-etat`, `bureau:swex-export` | bureau → page |
| `swex.pret(pageIncomplete, pageSansDimension)`, `swex.lu(modifie)` | `bureau:swex-pret`, `bureau:swex-lu` | page → bureau |
| `swex.surEquipes(rappel)`, `swex.equipesLues(cle)` | `bureau:swex-equipes`, `bureau:swex-equipes-lues` | bureau → page : les équipes du jeu changées pendant la partie ; page → bureau : appliquées |
| `swex.surMarqueurs(rappel)` | `bureau:swex-marqueurs` | bureau → page : les marqueurs de runes changés depuis la connexion, `null` sans fichier live à jour |
| `swex.etatDirect()`, `swex.activerDirect(oui)`, `swex.mettreAJour()` | `bureau:swex-direct-etat`, `bureau:swex-direct-activer`, `bureau:swex-mettre-a-jour` (`invoke`) | le direct du plugin SWEX : son état, l'interrupteur, le compte du fichier live sous forme d'export ([feat-swex-direct.md](feat-swex-direct.md)) |
| `swex.surEtatDirect(rappel)`, `swex.surLignesDirect(rappel)` | `bureau:swex-direct-etat`, `bureau:swex-direct-lignes` | bureau → page |
| `swex.historique()`, `swex.etatHistorique(cle)` | `bureau:swex-historique`, `bureau:swex-historique-etat` (`invoke`) | l'archive du compte du plugin SWEX, de l'invocateur suivi : la liste des états (sans rien décompresser), puis les runes brutes d'un état ([comparaison.md](../compte/feat-runes/comparaison.md), « Historique ») |
| `swex.surHistoriqueChange(rappel)` | `bureau:swex-historique-change` | bureau → page : une connexion archivée, un autre invocateur suivi |
| `session.etat()`, `retenir(oui)`, `choisirDossier()`, `oublierDossier()`, `oublier()` | `bureau:session-etat`, `bureau:session-retenir`, `bureau:session-choisir-dossier`, `bureau:session-oublier-dossier`, `bureau:session-oublier` (`invoke`) | rendent l'état : session en cours, dossier SW Blacksmith |
| `session.sauvegarder(texte, nomPropose)`, `sauvegarderSous(texte, nomPropose)` | `bureau:session-sauvegarder`, `bureau:session-sauvegarder-sous` (`invoke`) | rendent l'issue de l'écriture |
| `session.charger()`, `confirmerChargement()`, `aCharger()` | `bureau:session-charger`, `bureau:session-charger-confirmer`, `bureau:session-a-charger` (`invoke`) | « Charger… » : le fichier choisi et lu ; confirmé, il devient la session en cours ; la page redémarrée le reprend, une fois ([feat-sauvegarde-session.md](../transverse/feat-sauvegarde-session.md#charger-application-de-bureau)) |
| `session.surEtat(rappel)` | `bureau:session-etat` | bureau → page |
| `discord.etat()`, `connecter()`, `annuler()`, `code(code)` | `bureau:discord-etat`, `bureau:discord-connecter`, `bureau:discord-annuler`, `bureau:discord-code` (`invoke`) | la connexion à Discord (voir « Discord ») |
| `discord.inviter()` | `bureau:discord-inviter` (`invoke`) | ouvre l'invitation du bot dans le navigateur du système (la page ne connaît pas l'adresse du service) |
| `discord.appeler(chemin, methode, corps)` | `bureau:discord-appeler` (`invoke`) | un appel au service, que le processus principal fait avec la session ; rend `{ statut, corps }` |

Le processus principal n'accepte un message que de la page de SA fenêtre
(`evenement.sender`), et vérifie son contenu.

**Les boîtes du système** (enregistrer un fichier, sauvegarder la session
sous…, remplacer un fichier, choisir le dossier SW Blacksmith ou SW Exporter)
s'affichent dans la langue de l'APP : la page l'envoie (`langue`), et
[bureau/textes.ts](../../../bureau/textes.ts) en tire leurs textes ; avant le
premier envoi, la langue du système, par la règle de l'app. Le reste des
textes du bureau s'affiche dans la page et vient de `src/i18n/` ; un échec
de session revient en motif et code d'erreur, rédigés par la page. Le mode
preuve fixe la page en français (`--lang=fr-FR`) : il cherche ses libellés
français.

## Un seul code

⚠️ **Aucune fonctionnalité ne s'écrit deux fois**
([pourquoi, et pourquoi Electron](../../04-decisions/adr/un-seul-code-pour-toutes-les-plateformes.md)).
La fenêtre affiche le build Vite (`dist/`) tel quel ; seul ce que le
navigateur ne sait pas faire est propre au bureau. Une ligne propre au bureau se lit derrière
`estBureau()` (le préchargement a posé `swblacksmithBureau`) ; le site ne
change pas. Ce qui en dépend aujourd'hui :

| Sur le site | Dans l'app |
|-------------|-----------|
| Page « Télécharger », son entrée sous Ressources, le bouton et la carte de l'accueil ([telecharger/](../telecharger/)) | absents ; `#/telecharger` mène à l'accueil |
| — | bloc « Application » des Réglages, en fin de Paramètres › Général : version, mise à jour, dossier SW Exporter |
| — | ligne « Dossier SW Blacksmith » du bloc « Mes données », Paramètres › Compte et données ([transverse/](../transverse/) (sauvegarde de session)) |
| « Se déconnecter », barre du haut (ordinateur) | absent : sans compte ni ordinateur partagé, il n'a pas de sens ; « Sauvegarder sous… » à sa place, « Tout supprimer » (Paramètres) reste le moyen de tout effacer |
| — | la sauvegarde de session : « Sauvegarder » (barre du haut aux deux formats, ligne « Session » des Paramètres, palette, Ctrl+S) réécrit la session en cours ; « Sauvegarder sous… » dans la barre du haut et la palette ([transverse/](../transverse/) (sauvegarde de session)) |
| Textes qui parlent du navigateur (« dans ton navigateur », « en fermant l'onglet », « ta prochaine visite », thème « Auto », « un autre navigateur ») | leur variante : « sur ta machine », « en fermant l'application »… (`selonSupport(site, app)`) |
| Workers de la recherche de runes : la moitié des fils logiques moins deux (`navigator.hardwareConcurrency`) | les cœurs physiques moins deux, lus par le bureau (« Les cœurs physiques ») ; la règle du site si la lecture échoue |
| Connexion à Discord : le navigateur part vers Discord et revient connecté (cookie) | le navigateur du système, puis un code à coller ; la session gardée par le processus principal (« Discord ») |
| — | les étoiles de favoris des salons (Recommandations) |

## La coquille

- **Protocole `app://swblacksmith/`** (`bureau/protocole.ts`, pur et testé) :
  sert `dist/` à la racine d'une origine sécurisée — l'app a besoin d'une
  origine (`BASE_URL`, `fetch` des données, workers module) ; jamais
  `file://`. ⚠️ Rien hors du build : toute adresse qui en sortirait
  (`..` encodé, chemin absolu, octet nul) répond 404.
- **Sécurité** : `contextIsolation`, `sandbox`, `nodeIntegration: false` ; la
  page ne reçoit qu'un objet figé (`bureau/preload.ts`), une fonction à la
  fois. Les messages de la page sont vérifiés (expéditeur, contenu).
- **La fenêtre** (`bureau/fenetre.ts`, pur) : barre de titre intégrée
  (`titleBarStyle: 'hidden'`) — la barre du haut de l'app sert de zone de
  déplacement (`html[data-bureau]`, `index.css`), les boutons de Windows
  sont dessinés par-dessus aux couleurs du thème, sur 47 px
  (`HAUTEUR_BARRE` : la barre de l'app en fait 48, filet compris). Défaut
  1440 × 900, minimum 1024 × 640 (`lg` de Tailwind : jamais le format
  téléphone). Taille normale, position, état agrandi et couleurs du dernier
  thème mémorisés à la fermeture dans `fenetre.json` (dossier des données),
  relus avec méfiance (`lireEtat`) : une position dont la barre n'est plus
  saisissable (120 × 47 px sur un écran) est oubliée, la fenêtre s'ouvre
  centrée sur l'écran principal, jamais plus grande que lui. Affichée une
  fois peinte, fond au dernier thème vu, sinon au thème du système. Titre
  `SW Blacksmith`, icône `favicon.png`.
- **Les couleurs** : au démarrage (`habillerBureau`, `main.tsx`), la page
  pose `data-bureau` et envoie `--bg`, `--bar`, `--ink` calculés, puis à
  chaque changement de `data-theme`, de `data-theme-clair` ou du thème du
  système ; le processus
  principal n'accepte que trois `#rrggbb` (`couleursValides`) et recolore
  boutons et fond.
- **Navigation** (`bureau/navigation.ts`) : un lien externe s'ouvre dans le
  navigateur du système (`http`/`https` seulement) ; toute navigation hors
  de l'app est bloquée (un fichier déposé à côté de la zone d'import ne
  remplace plus l'app) ; un téléchargement passe par « Enregistrer le
  fichier », dans Téléchargements.

## Les cœurs physiques

La recherche de runes répartit son appariement sur des Workers, un par cœur
physique moins deux
([parallelisation.md § Choix du régime](../../03-developpeur/optimizer/moteur/parallelisation.md)).
Le navigateur n'annonce que des fils logiques, et le site suppose deux fils
par cœur ; l'app lit le vrai nombre (`bureau/coeurs.ts`, lecture pure et
testée dans `bureau/coeursPur.ts`), aucune API de Node ne le donnant
(`os.cpus()` compte les fils) et sans module natif :

- **Windows** : `powershell.exe -NoProfile -NonInteractive -Command
  "(Get-CimInstance -ClassName Win32_Processor).NumberOfCores"`, une ligne
  par processeur, sommées. L'exécutable est pris par son chemin absolu sous
  `SystemRoot`, lu à l'exécution : `System32\WindowsPowerShell\v1.0\powershell.exe`.
  Sans dossier système absolu, la lecture échoue sans recherche dans le PATH ;
- **Linux** : `/proc/cpuinfo` (paires `physical id` / `core id`
  distinctes), puis `lscpu --parse=CORE,SOCKET` si le fichier ne les porte
  pas (processeurs ARM, certaines machines virtuelles).

Lu une fois, à la première demande de la page, puis gardé ; la commande est
lancée sans fenêtre et abandonnée après 15 s. Une lecture en échec ou
illisible rend `null`, et la recherche garde la règle du site. Côté page,
`coeursPhysiques()` (`src/lib/bureau.ts`) rend `null` sur le site et pour
toute réponse qui n'est pas un entier positif ; le hook de la recherche
(`src/hooks/useBuildOptimSearch.ts`) le demande au montage et le passe dans
chaque demande au Worker de recherche (`DemandeDeRecherche.coeursPhysiques`),
qui n'a pas accès au pont.


## La mémoire de la machine

Une recherche de runes garde tous ses builds jusqu'à un plafond, puis les
meilleurs selon l'objectif : un million sur le site, où le navigateur ne dit
pas sa mémoire. L'app lit la mémoire totale
(`bureau/memoire.ts`, `os.totalmem()`, sans commande ni module natif) et la
donne à la page à sa demande (`bureau:memoire-totale`, seulement à la page de
sa fenêtre). Le Worker de recherche en tire le plafond
(`avecPlafondDeLaMachine`, src/lib/plafondBuilds.ts) : un quart de la
mémoire à 600 octets par build, au million inférieur, entre 1 et 20 millions
([ADR plafond-de-builds.md](../../04-decisions/adr/plafond-de-builds.md)).
Une lecture en échec, ou une réponse qui n'est pas un entier positif, garde
le plafond du site.
## Discord

La connexion à Discord des recommandations de siège
([synchronisation-discord.md](../siege/feat-recommandations/synchronisation-discord.md)).
`bureau/discord.ts` (branchement), `bureau/discordPur.ts` (pur, testé), qui
réexporte ce qu'il partage avec l'application Android
(`src/lib/discordConnexion.ts` : adresses, code collé, routes, bornes ; voir
[mobile/](../mobile/README.md#discord)). Le
côté du service : [service-discord.md § Application de bureau](../siege/feat-recommandations/service-discord.md#application-de-bureau).

- **La connexion** : « Se connecter à Discord », puis « Continuer vers
  Discord », tire un secret dans le processus principal et ouvre le
  navigateur du système sur le service, avec le défi (l'empreinte du secret)
  seulement. Au retour de Discord, le site affiche un code ; la page de l'app
  ouvre le dialogue « Coller le code de connexion ». Le code collé (les
  blancs retirés) s'échange contre la session avec le secret. Un code refusé
  laisse le dialogue ouvert ; « Rouvrir la page dans le navigateur » tire un
  nouveau secret ; « Annuler » abandonne la connexion.
- **« Inviter le bot »** (guide d'installation) : le processus principal ouvre
  `<service>/api/discord/invitation` dans le navigateur du système.
- ⚠️ **La page ne voit jamais la session** : elle demande une route au
  processus principal (`discord.appeler`), qui l'appelle avec la session en
  `Authorization: Bearer` et rend le statut et le corps. Seules les routes de
  la page passent (`session`, `sources`, `tout`, `tout?connus=`,
  `salon?id=`, `publier`,
  `deconnexion`, pour le compte rendu de siège `salons-ecriture` et
  `compte-rendu`, pour les sièges publiés `sieges`, `siege?salon=&message=` et
  `publier-siege` ; `routeAutorisee`), avec leur méthode : jamais une adresse
  quelconque. Côté page, `recupererParLeBureau` (`src/lib/bureau.ts`) en
  fait le `fetch` du client : la synchronisation est celle du site.
- **Le corps d'une publication** est borné comme par le service
  (`CORPS_PUBLICATION_MAX`, le double de `TAILLE_MAX` de
  `api/_source/service/recoSalon.ts`, comparés par
  `tests/bureau-discord.test.ts`) : au-delà, le processus principal répond
  413 sans appeler le service, et la page dit la recommandation trop
  volumineuse. ⚠️ Une borne plus basse que celle du service refuserait ici
  ce que le site publie (une recommandation tirée de vidéos pèse plus d'un Mo).
  Celui d'un compte rendu de siège de même (`CORPS_COMPTE_RENDU_MAX`, égal à
  `TAILLE_MAX_COMPTE_RENDU` du routeur, 128 Ko), et celui d'un siège publié
  (`CORPS_SIEGE_MAX`, `TAILLE_MAX_SIEGE` de `src/lib/siegePublie.ts` × 1,2).
- **La session** : remplacée par celle que rend le service quand il la
  renouvelle (en-tête `x-session-discord`) ; oubliée à la déconnexion (même
  sans réseau), à un 401 et par « Tout supprimer ». ⚠️ Un 401 attend d'abord les
  appels partis avec la même session : si l'un d'eux l'a renouvelée, l'appel
  repart avec la nouvelle (`creerAppelsSession`, `src/lib/discordConnexion.ts`). Un appel attend la première réponse de la
  page à « Garder mes données » (5 s au plus), pour reprendre la session
  retenue avant de dire « non connecté » ; passé ce délai, il répond
  « injoignable », jamais « non connecté ».
- ⚠️ **Retenue après fermeture seulement avec « Garder mes données »**, dans
  `discord.json`, chiffrée par le système (`safeStorage`) ; « Garder mes
  données » et « Tout supprimer » lui parviennent par `bureau/session.ts`.
  **Sans chiffrement sûr** — Linux sans trousseau, où Electron se rabat sur
  une clé connue de tous (`basic_text`) —, elle reste en mémoire et le pied
  de la colonne le dit.
- **L'adresse du service** : la production, ou `SWBLACKSMITH_SERVICE_DISCORD`
  (`https`, ou `http` sur la machine) — `vercel dev` en développement
  (`http://localhost:3000`), le faux service de la preuve.

## Les données

- **Le stockage est celui de la page**, comme sur le site : `localStorage`
  (prépa, équipes, recos, réglages) et IndexedDB (compte), dans le dossier
  de l'app — `%APPDATA%\SW Blacksmith` sous Windows. Même règle : « Garder
  mes données » décide si tout survit à la fermeture.
- ⚠️ **Le site et l'app ne partagent rien** (deux origines) : passer de l'un
  à l'autre = réimporter son compte SWEX, exporter puis importer prépa et
  équipes.
- **Le dossier SW Blacksmith** (réglage, `dossier-swblacksmith.json`) est
  retenu même sans « Garder mes données » ; **la session en cours**
  (`session.json`) seulement avec (`bureau/session.ts`,
  [transverse/feat-sauvegarde-session.md](../transverse/feat-sauvegarde-session.md#la-session-en-cours-application-de-bureau) (sauvegarde de session) § La session en cours (application de bureau)).
- **La connexion à Discord** (`discord.json`, chiffrée) : seulement avec
  « Garder mes données » (« Discord »).
- `npm run bureau:local` garde ses données à part (`%APPDATA%\swblacksmith`,
  nom npm) : il ne touche jamais celles de l'app installée.
- **Données du jeu** : celles de l'installeur, rafraîchies à chaque version
  ([transverse/feat-donnees-monstres.md](../transverse/feat-donnees-monstres.md#chargement-côté-app) (données monstres), « Chargement côté app »).

## Le dossier SW Exporter

`bureau/swex.ts` (disque, surveillance), `bureau/swexPur.ts` (pur, testé),
`src/components/SuiviSwex.tsx` (page), bloc « Application » des Réglages.
Le compte tenu à jour **pendant la partie** par le plugin SWEX du dépôt :
[feat-swex-direct.md](feat-swex-direct.md).

- **L'invocateur se choisit aussi depuis la carte du compte**, en tête de
  la barre latérale : avec un dossier choisi, la carte ouvre un menu — les
  invocateurs (celui suivi, coché), puis « Importer un fichier… ». Un seul
  réglage, deux accès (`useEtatSwex`) ; le processus principal diffuse
  l'état après chaque choix, pour que l'accès qui n'a pas choisi suive.
- **Le réglage** : « Dossier SW Exporter » (« Choisir… » ouvre la boîte du
  système ; « Retirer ») et « Invocateur » (les exports `<nom>-<id>.json` à
  la **racine** ; sous-dossiers `live`, `plugins`, `cert` ignorés ; un seul export →
  choisi d'office ; deux homonymes → l'identifiant les sépare). Retenu dans
  `swex.json` (dossier des données de l'app) **même sans « Garder mes
  données »** : c'est un réglage. Relu avec méfiance — un nom de fichier,
  jamais un chemin.
- **Ce qui est importé** : **tout** (prépa RTA, siège, « Mon compte »)
  pour l'export qui suit le choix d'un invocateur — ou d'un dossier qui en
  désigne un d'office —, après la proposition de sauvegarder la session si
  le travail a changé ; puis **« Mon compte »** pour chaque export suivant,
  et **chaque page vide** (prépa RTA, défenses et attaques de siège, chaque
  côté de l'arène classique) remplie de l'export, chaque page pleine **actualisée**
  sans toucher au travail de l'utilisateur (voir [transverse/feat-import-compte/bouton-import.md](../transverse/feat-import-compte/bouton-import.md), § « Le dossier SW
  Exporter »). Le processus principal marque `complet` l'export qui suit un
  choix (`bureau:swex-export`), jusqu'au `bureau:swex-lu` de la page.
- **Un pseudo changé en jeu** : SW Exporter écrit un autre fichier (`<nouveau>-<id>.json`) ; l'app suit
  l'export le plus récent du même identifiant (`exportASuivre`).
- ⚠️ **Un import manuel lâche l'invocateur suivi** (`aucunInvocateur`,
  après un import réussi ; le dossier reste) : plus aucun n'est coché, ni
  dans le menu de la carte du compte, ni dans les Réglages, et ses exports
  ne sont plus appliqués. Sinon, son prochain export remplaçait « Mon
  compte » sous la prépa RTA et le siège du fichier : deux comptes mêlés,
  selon la page. Le rechoisir est un changement de compte : import complet.
  Le compte en direct et les marqueurs changés en jeu quittent aussi l'écran :
  ils couvriraient ceux du fichier.
- ⚠️ **Une page vide importe tout** : ni compte, ni équipes (prépa RTA,
  siège, arènes) — le lancement avec la conservation refusée. L'export de
  l'invocateur suivi s'y importe en entier, comme après un choix : elle n'a
  rien à perdre, et « Mon compte » seul laissait la prépa et le siège vides.
- **Quand** : au chargement de la page, si l'export est plus récent que le
  dernier appliqué (annoncé), ou si la page est incomplète — sans compte
  (conservation refusée), ou avec une page vide que l'export sait remplir :
  relu en silence, en entier si la page n'a ni compte ni équipes, sinon pour
  ses pages vides (`pageIncomplete`, `aDonner`) ; puis à chaque changement du dossier, **1,5 s
  après la dernière écriture** (SW Exporter écrit plusieurs Mo).
- ⚠️ **La page confirme ce qu'elle a appliqué** : un export illisible (à
  moitié écrit) ne passe pas « lu » et sera redonné au prochain changement.
- ⚠️ La page ne se déclare prête qu'**après** le chargement des monstres et
  la relecture du compte conservé : plus tôt, la box serait vide, ou écrasée
  par un compte plus ancien.
- **Un export qui disparaît pendant la lecture du dossier** (SW Exporter le
  réécrit à cet instant) est sauté, sans rendre le dossier « introuvable ».
- ⚠️ **Une surveillance perdue se relance** toutes les 5 s (disque démonté
  un instant, dossier synchronisé, dossier absent au lancement) : l'état est
  diffusé entre-temps, et la surveillance revenue relit le dossier et
  l'export suivi.
- **Le direct** (plugin SWEX) : une seconde surveillance, sur
  le dossier `SWBlacksmith` (`bureau/swexLive.ts`), donne à la page les lignes du
  fichier live de l'invocateur suivi pour « Mon compte » (interrupteur
  « Direct », coupé par défaut, retenu dans `swex.json`), et « Mettre à jour
  mon compte » (page SW Exporter) applique son compte comme un nouvel export.
  Les **équipes du jeu** qu'il tient (`bureau/swexEquipes.ts`) actualisent la
  prépa RTA, le siège et l'arène, interrupteur coupé ou non ; les **marqueurs
  de runes** (`bureau/swexMarqueurs.ts`) suivent de même dans « Mon compte ».
  Détail : [feat-swex-direct.md](feat-swex-direct.md) § « Dans l'application
  de bureau ».

### L'arène dimensionnelle : la saison du plugin SWEX

[bureau/swexDimension.ts](bureau/swexDimension.ts) (disque, testé). Sa box
n'est pas dans l'export : le plugin « SW Blacksmith Live » la tient dans
`SWBlacksmith/<nom>-<id>/dimension.json` — la saison que le jeu envoie à
l'**ouverture du mode** (`dimensionarena_getSeasonInfo`), réécrite à chaque
changement fait dans le mode (runes posées, défense, invocation, runes
gagnées, attaques jouées). Détail : [feat-swex-direct.md](feat-swex-direct.md)
§ « L'arène dimensionnelle » ; l'écran :
[arene-dimensionnelle/](../arene-dimensionnelle/README.md). Aucun autre plugin
de SWEX n'est nécessaire.

- **Quand** : lue à la page prête, après un choix, au retour de la
  surveillance, puis **à chaque écriture du fichier** par le plugin (la
  surveillance du dossier `SWBlacksmith`, une rafale ne faisant qu'une
  lecture).
- **Ce qui est lu** : la saison de l'**invocateur suivi** (le dossier du
  plugin de son identifiant ; la saison doit porter la marque du plugin et son
  `wizard_id`), ses deux heures serveur — `ouverture` (la dernière ouverture du
  mode) et `t` (le dernier changement) — et les **attaques jouées** que le
  plugin a vues (`deck_recent_list`, type 28) ; aucune encore, celle de
  l'export. La saison part à la page (`bureau:swex-dimension`).
- **Ce qui est importé** : la défense, les attaques et les runes de l'arène
  dimensionnelle, **remplacées** à chaque écriture (un miroir du jeu ;
  `appliquerDimension`, App.tsx). ⚠️ **Annoncée seulement après une
  ouverture du mode** que la page n'a pas appliquée (`nouvelle`) : un
  changement fait dans le mode s'applique en silence, comme le direct de
  « Mon compte ». Rien d'autre ne bouge.
- ⚠️ **La page confirme ce qu'elle a appliqué** (`bureau:swex-dimension-lue`,
  l'heure `t` du dernier changement) : retenue dans `swex.json`
  (`dimensionLue`), une saison n'est redonnée que plus récente. Choisir un
  dossier ou un invocateur l'oublie. ⚠️ **Sauf à une page qui n'a rien de ce
  mode** (aucune rune dimensionnelle : données non gardées, ou saison lue
  avant l'onglet Runes) : au lancement, la dernière saison lui est redonnée
  **en silence** (`pageSansDimension`, `nouvelle: false`), comme l'export
  d'une page sans compte.
- **Sans plugin**, mode jamais ouvert, ou fichier à moitié écrit (le prochain
  changement redonne) : rien, en silence ; les onglets disent comment
  l'obtenir.

## L'installeur

`npm run bureau:paquet` → dossier `paquets`, non suivi (`electron-builder.yml`) :

- **Deux plateformes : Windows et Linux.** Pas de macOS. Sous Linux, **deux
  paquets** :
  - le **`.deb`** (Debian, Ubuntu et dérivées), celui que propose le site :
    installé par le gestionnaire de paquets dans `/opt/SW Blacksmith`, sans
    FUSE, avec le profil AppArmor sans lequel Ubuntu 24.04 refuse le bac à
    sable d'Electron (posé par son script d'installation). ⚠️ Il exige un
    mainteneur (`linux.maintainer`, l'adresse noreply GitHub : public par
    `apt show`) et une page du projet (`extraMetadata.homepage`, le site) ;
  - l'**AppImage**, pour les autres distributions et pour les AppImage déjà
    installées : sans elle, elles ne recevraient plus de mise à jour. Elle
    demande `libfuse2`, qu'Ubuntu 24.04 n'installe plus d'office.

  `extraMetadata.desktopName` (`swblacksmith.desktop`) et
  `linux.syncDesktopName` : Electron en tire l'identifiant de sa fenêtre,
  qui doit être le nom du `.desktop` installé pour que le bureau rattache la
  fenêtre à son lanceur et à son icône.
- **Windows** : assistant NSIS dans la langue de Windows, français ou, pour
  toute autre, anglais, sans sélecteur (`multiLanguageInstaller`,
  `installerLanguages: [fr_FR, en_US]`, `language: "1033"` en repli ; le
  désinstalleur suit) ; `oneClick: false` — pour qui
  (« juste pour moi » par défaut, `perMachine: false` : dans le profil,
  sans droits administrateur, et la mise à jour passe sans demande
  d'autorisation ; « tous les utilisateurs » la fait demander à chaque
  fois), quel dossier (`allowToChangeInstallationDirectory`), avancement ;
  désinstallation avec ses pages (bienvenue, avancement, fin). L'icône de
  l'app est sur l'exécutable, l'installeur et les raccourcis (`SW
  Blacksmith`). **Non signé** : Windows avertit au premier lancement (la
  page « Télécharger » dit comment passer). **Linux** : `.deb` et
  AppImage, icône `public/favicon.png`.
- **`appId` `com.swblacksmith.app` — définitif** : Windows et la mise à jour
  reconnaissent l'app par lui.
- Fichiers **sans numéro de version** (`SW-Blacksmith-Setup.exe`,
  `SW-Blacksmith.deb`, `SW-Blacksmith.AppImage`) : seule adresse fixe pour
  `releases/latest/download`.
- Le paquet ne contient que `dist/`, les deux `.cjs` et `package.json`
  (aucun `node_modules`) ; `LICENSE.md` et `NOTICE.md` sont posés à côté de
  l'exécutable (`extraFiles`), comme les licences d'Electron : qui reçoit
  l'app reçoit les termes de sa licence. L'icône Windows est `bureau/icone.ico`
  (`scripts/generer-icone-bureau.mjs`), petites tailles en BMP.
- **Une mise à jour garde les données** (l'ancien désinstalleur passe avec
  `--updated`) ; **une désinstallation efface tout** — données, raccourcis,
  copie de l'installeur gardée pour la mise à jour (`bureau/installeur.nsh`).

## La publication

Au **tag `v*`**, `.github/workflows/bureau.yml` construit l'installeur
Windows, le `.deb` et l'AppImage (et l'APK de l'application Android, job
`android` : [mobile/](../mobile/README.md#publier-lapk)), puis les attache à la release du tag
**par `gh`**, avec `latest.yml` et `latest-linux.yml` (qui liste les deux
paquets Linux) —
ajoutés à une release déjà rédigée (titre et notes intacts), ou dans un
brouillon créé sinon. La version de l'app est celle du tag. ⚠️ Pas par
electron-builder : il ignore sans échouer une release publiée depuis plus de
2 heures.

## La mise à jour

`bureau/miseAJour.ts`, avec electron-updater, dans l'app installée
seulement (`app.isPackaged` ; lancée par `bureau:local`, « Rechercher »
répond « à jour »). ⚠️ **L'utilisateur décide** : au lancement, une
recherche dans les releases GitHub, **rien ne se télécharge** sans
« Mettre à jour » (`autoDownload = false`, `downloadUpdate()` au clic ;
`autoInstallOnAppQuit = true`). Sous Linux, electron-updater prend le
paquet du format installé (`resources/package-type`, écrit par le `.deb` ;
l'AppImage sinon) : le `.deb` s'installe par `dpkg`, avec le mot de passe
administrateur. Phases données à la page (`EtatMiseAJour`) :
`aucune`, `recherche`, `a-jour`, `injoignable`, `disponible`,
`telechargement`, `prete`, `echec` ; « Redémarrer » =
`quitAndInstall(true, true)`. Composants : `MiseAJourBureau` (la
notification), `BlocApplication` (Réglages).

- « Nouvelle version X disponible · Mettre à jour » — reste jusqu'à la
  réponse (notification `persistante`) ; puis « Téléchargement… », puis
  « Mise à jour prête · Redémarrer » ; sans redémarrage, installée à la
  fermeture. « Réessayer » si le téléchargement demandé échoue.
- **Remise à plus tard** : le bloc « Application » des Réglages garde
  l'offre, et peut relancer une recherche (« Rechercher »).
- **Puis chaque jour, le même mécanisme** : app restée ouverte, un contrôle
  toutes les heures (`PAS_CONTROLE_MS`) et au réveil de la machine
  (`powerMonitor` `resume`) relance la recherche du lancement dès que 24 h
  (`DELAI_VERIFICATION_MS`) sont passées depuis la précédente — du
  lancement, de « Rechercher » ou périodique ; l'heure reste en mémoire,
  chaque lancement recherchant déjà. Une version déjà proposée (notification
  fermée par la croix, ou téléchargement échoué) n'est pas recherchée à
  nouveau : la même question « Nouvelle version X disponible · Mettre à
  jour » revient, et une recherche hors ligne ne peut pas effacer l'offre.
  Rien pendant une recherche, un téléchargement, ni une mise à jour prête.
  Décision pure : `actionPeriodique` (`bureau/miseAJourPur.ts`).
- **Jamais de bruit sans demande** : une recherche qui échoue au lancement
  ou au contrôle quotidien ne dit rien ; tout va dans `mise-a-jour.log` (dossier des données).
- ⚠️ **Une recherche se conclut toujours** : quand `checkForUpdates` se
  termine sans aucun événement (il rend `null` quand electron-updater
  s'estime inactif, une AppImage extraite par exemple), elle passe en
  `injoignable` si on l'a demandée, sinon en `aucune` — jamais bloquée sur
  « Recherche… », que « Rechercher » refuserait de relancer.

## Le bloc « Application » des Réglages

`src/components/BlocApplication.tsx`, en dernier dans la liste des
réglages (`SettingsList`) : en fin du menu ⚙, et en fin de la section
**Général** de la page Paramètres (`#/parametres/general`) — deux lignes ne
valent pas une section à elles seules ; l'ancienne adresse
`#/parametres/application` mène à Général. **Dans l'app seulement**
(`estBureau()`) : sur le site, le bloc n'existe pas. Chaque
rangée a toujours une ligne de texte dessous (hauteur constante), et ses
boutons restent affichés, désactivés quand il n'y a rien à faire.

- **« Version X »** et UN bouton qui suit la phase de la mise à jour
  (`presentationMiseAJour`, pure) — largeur réservée, pour que « Rechercher »
  → « Recherche… » ne déplace pas le bouton cliqué :

  | Phase | Bouton | Ligne dessous |
  |-------|--------|---------------|
  | `aucune` (ou rien reçu) | Rechercher | Les nouvelles versions sont cherchées au lancement, puis chaque jour. |
  | `recherche` | Recherche… (désactivé) | Recherche d'une nouvelle version… |
  | `a-jour` | Rechercher | Tu as la dernière version. |
  | `injoignable` | Rechercher | Impossible de vérifier : pas de connexion ? |
  | `disponible` | Mettre à jour | Nouvelle version X disponible. |
  | `telechargement` | Téléchargement… (désactivé) | Téléchargement de la version X… |
  | `prete` | Redémarrer | Version X prête : installée au redémarrage, ou à la fermeture de l'app. |
  | `echec` | Réessayer | Le téléchargement n'a pas abouti. |

- **« Dossier SW Exporter »** — « Retirer » (désactivé sans dossier) et
  « Choisir… » ; dessous, le chemin, ou sans dossier : « Choisis le dossier
  où SW Exporter enregistre ses exports : « Mon compte » suivra chaque
  nouvel export. »
- **« Invocateur »** — un `Selecteur` (« Invocateur à suivre »), désactivé
  sans export ; dessous (`presentationSwex`, pure) : « Aucun dossier
  choisi. », « Dossier introuvable : vérifie qu'il existe encore, ou
  choisis-en un autre. », « Aucun export de compte à la racine de ce
  dossier. », « Choisis l'invocateur à suivre. », puis « Export du <date> —
  lu. » ou « … — lecture en cours… » tant que la page ne l'a pas confirmé.

## Vérifier

```
npm run bureau:preuve                  # l'app se contrôle elle-même (resultats.json)
npm run bureau:preuve -- --conservation  # les données et la session en cours survivent à la fermeture
npm run bureau:preuve -- --swex        # le dossier SW Exporter, sur des fixtures : choix, sauvegarde proposée, import complet, exports suivants, relance sans conservation, import manuel qui lâche l'invocateur ; puis le direct du plugin (« Direct », ligne ajoutée, « Mettre à jour mon compte », dossier SWEX intact)
npm run bureau:preuve -- --session     # « Sauvegarder », « Sauvegarder sous… », conservation refusée
npm run bureau:preuve -- --discord     # la connexion à Discord, devant le vrai service et un Discord simulé : code collé, conservation refusée puis acceptée, favori, réouverture, déconnexion
npm run bureau:preuve -- <dossier> --exe "<app installée>"  # la même chose, sur l'app installée
npm run bureau:local                   # la regarder
node tests/run.mjs bureau              # protocole, fenêtre, mise à jour, noms de fichiers, cœurs physiques, lancement, Discord
```

Le mode preuve (`bureau/preuve.ts`, variables `SWBLACKSMITH_PREUVE` et
`SWBLACKSMITH_PREUVE_*`) vit dans ses propres données (`<dossier>/donnees`) :
il ne touche jamais celles de l'utilisateur. Il note les liens au lieu de
les ouvrir, range les téléchargements dans `<dossier>/telechargements` et
les sessions dans `<dossier>/swblacksmith/sessions` (le dossier SW
Blacksmith « choisi ») sans boîte de dialogue, simule la
mise à jour (et son contrôle quotidien, à une heure simulée), se contrôle de l'intérieur,
écrit ses résultats en JSON puis quitte, sans capture d'écran ; le script
compare et rend 1 si un verdict échoue.
