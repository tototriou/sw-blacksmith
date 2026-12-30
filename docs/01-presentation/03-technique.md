# Technique

La pile, les commandes, le style, les données et les tests. Les règles de travail (branches,
commits, vérifications) sont dans [AGENTS.md](../../AGENTS.md) et
[03-developpeur/](../03-developpeur/README.md).

## Pile

| | |
| --- | --- |
| Framework | React 18 + TypeScript 5 strict, **sans router** (routage par `window.location.hash`) |
| Build | Vite 6, Tailwind 3, PostCSS + autoprefixer, le plugin de l'écran partagé (`scripts/lib/postcssVolets.ts`) et le préchargement de l'app (`scripts/lib/prechargerApp.ts`), tous déclarés dans `vite.config.ts` |
| Polices | servies avec l'app : `src/polices.css` déclare les fichiers des paquets `@fontsource` (dépendances de développement : le build les copie), et `vite.config.ts` précharge celle du texte |
| Dépendances runtime | `lucide-react` (icônes), `react-resizable-panels` (séparateur de l'écran partagé) — aucune mesure d'audience |
| Node | **24** (LTS active), déclaré à trois endroits qui doivent rester alignés : `engines` de `package.json` (`24.x` : une borne ouverte comme `>=24` fait construire Vercel sur la dernière version majeure, au mépris du réglage du projet), `.nvmrc` et la CI |
| Calcul lourd | Web Workers de recherche, classement et résolution (`src/workers/`) ; corps de calcul partagés avec les outils Node |
| Langues | français et anglais, par dictionnaires TypeScript typés (`src/i18n/`), sans bibliothèque de traduction ; règle ESLint locale `swblacksmith/texte-en-dur` ([feat-langues.md](../02-app/transverse/feat-langues.md)) |
| Stockage | `localStorage` (prépa, équipes, réglages) + **IndexedDB** (compte importé) |
| Déploiement du site | Vercel (preset Vite, sortie `dist`, projet `sw-blacksmith`) : déploiement automatique sur `main`, preview par branche |
| Service | une fonction Vercel sans état, `api/discord.mjs`, à Paris : la synchronisation Discord des recommandations ([service-discord.md](../02-app/siege/feat-recommandations/service-discord.md)). Prototype : `api/interactions.mjs`, la commande `/speedtune` qui lit une capture ([feat-discord-capture.md](../02-app/speed-tuning/feat-discord-capture.md)), avec `pngjs`, `jpeg-js` (décodage en JavaScript pur, empaquetable) et `@vercel/functions` (`waitUntil`) |
| Application de bureau | Electron, voir ci-dessous |
| Application Android | Capacitor 9 (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`), voir ci-dessous |

Développer sur une version de Node et vérifier sur une autre laisse passer des écarts d'API — c'est
déjà arrivé (`navigator` en lecture seule sous Node ≥ 22).

⚠️ **Pas de librairie de composants externe.** Tout `src/ui/` est écrit à la main.

### Application de bureau

Code dans **`bureau/`** (hors de `src/` : il tourne dans Node) :

- `main.ts` (fenêtre, protocole `app://swblacksmith/`), `protocole.ts` (règles pures, testées :
  fichier servi, adresse interne, lien ouvrable dehors), `navigation.ts` (liens vers le
  navigateur, navigations bloquées, « Enregistrer sous »), `fenetre.ts` (état mémorisé, pur),
  `preload.ts` ;
- `miseAJour.ts` + `miseAJourPur.ts` (mise à jour automatique, `electron-updater` : au lancement, puis chaque jour) ;
- `swex.ts` + `swexPur.ts` (dossier SW Exporter : « Mon compte » suit les exports) ;
  `swexLive.ts` (le fichier live du plugin SWEX, lu au fil de l'eau : « Mon compte » en direct,
  « Mettre à jour mon compte », la version du plugin installé) ;
  `swexEquipes.ts` (les équipes du jeu changées pendant la partie, tenues par le plugin) ;
  `swexMarqueurs.ts` (les marqueurs de runes changés depuis la connexion) ;
  `swexDimension.ts` (la saison de l'arène dimensionnelle tenue par le plugin SWEX) ;
  `swexGuilde.ts` (les fichiers de guilde du plugin : les sièges) ;
  `swexHistorique.ts` (l'archive du compte du plugin : l'historique des runes) ;
- `travaux.ts` (le travail rangé de chaque compte) ;
- `session.ts` + `sessionPur.ts` (session en cours : « Sauvegarder » la réécrit, « Sauvegarder
  sous… », `session.json` ; dossier SW Blacksmith et son sous-dossier `sessions`,
  `dossier-swblacksmith.json`) ;
- `coeurs.ts` + `coeursPur.ts` (nombre de cœurs physiques, lu par une commande du système et
  donné à la page : le nombre de Workers de la recherche de runes en dérive) ;
- `memoire.ts` (mémoire totale de la machine, donnée à la page : le plafond de builds de la
  recherche de runes en dérive) ;
- `discord.ts` + `discordPur.ts` (connexion à Discord : code collé, session gardée par le
  processus principal et chiffrée dans `discord.json`, appels au service relayés pour la page) ;
- `textes.ts` (textes des boîtes du système, dans la langue que la page envoie, pur) ;
- `preuve.ts`, `installeur.nsh` (désinstalleur Windows), `icone.ico` (générée par
  `scripts/generer-icone-bureau.mjs`).

Empaqueté par `electron-builder.yml`, publié au tag `v*` par `.github/workflows/bureau.yml`
(installeurs attachés à la release), compilé par `scripts/construire-bureau.mjs` vers le dossier
`dist-bureau` (non suivi), lancé par `scripts/lib/electron.mjs` (l'environnement hérité de VS
Code nettoyé par `scripts/lib/environnementElectron.mjs`). Côté page : `src/lib/bureau.ts` (`estBureau()`, couleurs du thème,
mise à jour, cœurs physiques), `src/components/MiseAJourBureau.tsx` (la mise à jour dite par la notification),
`src/components/MiseAJourPlugin.tsx` (le plugin SWEX à remplacer, dit par la notification),
`src/components/BlocApplication.tsx` (bloc « Application » des Réglages, en fin de la section
Général des Paramètres : version, mise à jour à portée, dossier SW Exporter), `src/components/SuiviSwex.tsx` (applique l'export : tout après le
choix d'un invocateur, « Mon compte » ensuite), `src/hooks/useCompteDirect.ts` +
`src/lib/compteDirect.ts` (« Mon compte » en direct, objet par objet, et « Mettre à jour mon compte »),
`src/hooks/useMarqueursJeu.ts` + `src/lib/marqueursJeu.ts` (les marqueurs changés en jeu, « Direct » coupé),
`src/components/account/InterrupteurDirect.tsx` (l'interrupteur « Direct » des vues de « Mon compte »),
`src/hooks/useEtatSwex.ts` (l'état du dossier, lu
par les Réglages et par `SidebarCompte`, dont la carte devient le menu des invocateurs ; ses choix
passent par `OuvrirInvocateur`), `src/components/ChangementCompteDialog.tsx`
(« Sauvegarder ta session ? » avant de remplacer un travail que rien ne garde), `src/hooks/useSessionEnCours.ts`
(la session en cours, « Garder mes données » redit au bureau ; `useEtatSession` pour la ligne
« Dossier SW Blacksmith » de `SettingsList`, bloc « Mes données » de la section Compte et données). Comportement :
[bureau/](../02-app/bureau/README.md).

**Plugin SWEX** (`plugin-swex/`, à la racine) : `plugin-swex/source/etatDirect.ts` (le compte tenu à jour, pur),
`plugin-swex/source/guilde.ts` (les combats de guilde, pur), `plugin-swex/source/archive.ts` (l'archive : un bloc gzip
par session), `plugin-swex/source/fichiers.ts` (noms, dossier par invocateur, écriture atomique),
`plugin-swex/source/plugin.ts` (ce que SWEX charge), assemblés par `scripts/lib/construirePluginSwex.mjs` en
`dist/plugin-swex/SWBlacksmithLive.js` (émis par Vite, `pluginSwex` de `vite.config.ts` ; seul :
`npm run plugin-swex`), téléchargeable depuis `src/pages/SwExporterPage.tsx`. Comportement :
[feat-swex-direct.md](../02-app/bureau/feat-swex-direct.md).

### Application Android

Le projet Android vit dans **`mobile/android`** (hors de `src/`), créé par Capacitor et configuré
par `capacitor.config.ts`, à la racine : `MainActivity.java` (la coquille, le bouton retour),
`FichiersPlugin.java` (la boîte « Enregistrer sous »), `MiseAJourPlugin.java` (la mise à jour de
l'app : l'APK téléchargé, puis l'installateur), `AndroidManifest.xml` (le réseau et l'installation de
la mise à jour, aucune sauvegarde), ses ressources (icône, écran de lancement). `scripts/synchroniser-mobile.mjs` y copie
le build et y écrit les couleurs de l'écran de lancement, tirées de `src/index.css`
(`scripts/lib/couleursMobile.mjs`) ; `scripts/construire-mobile.mjs` lance Gradle et range l'APK
dans le dossier `paquets` ; `.github/workflows/mobile.yml` le construit sur une pull request qui touche
l'application, et le job `android` de `.github/workflows/bureau.yml` construit l'APK signé au tag,
attaché à la release (`SW-Blacksmith.apk`). Côté page : `src/lib/mobile.ts` (`estMobile()`, l'enregistrement d'un fichier
exporté, les barres du système), `src/lib/discordMobile.ts` (la connexion à Discord, par le réseau
natif ; ce qu'elle partage avec le bureau : `src/lib/discordConnexion.ts`), `src/lib/miseAJourMobile.ts`
(la mise à jour proposée, lue dans les releases GitHub) et `src/lib/pontMobile.ts`, seul fichier qui importe
`@capacitor/core`, chargé dans l'application seulement. Comportement :
[mobile/](../02-app/mobile/README.md).

## Commandes

```bash
nvm use                # lit .nvmrc
npm install            # installe aussi les hooks Git (script prepare → scripts/installer-hooks.mjs --automatique)
npm run fetch-data     # régénère les données monstres et compétences depuis SWARFARM (mode démo si l'API est KO)
npm run dev            # serveur de dev, http://localhost:5173
npm run build          # build de prod (⚠️ seul endroit où l'on voit le CSS réellement émis ; Vite y émet le plugin SWEX), puis le service api/
npm run plugin-swex    # le plugin SWEX seul (dist/plugin-swex/SWBlacksmithLive.js)
npm run dev:api        # le site et le service Discord en local, http://localhost:3000 (vercel dev)
npm test               # = node tests/run.mjs
node tests/run.mjs --lister <filtre>        # sélection finale, sans exécution
node tests/run.mjs --max-entrees 30 <filtre> # limite explicite avant toute vérification
node tests/run.mjs --lot <i>/<n>            # une part de la suite (celle d'une machine de la CI)
npm run lint           # ESLint sur tout le dépôt (eslint.config.js)
npm run benchmark:optim
npm run bureau         # l'application de bureau sur le serveur de dev
npm run bureau:local   # l'application de bureau sur le build (comme installée)
npm run bureau:preuve  # l'app se contrôle elle-même, captures + resultats.json (--exe : l'app installée ;
                       # --conservation : les données survivent à la fermeture ; --swex : le dossier SW Exporter
                       # et le direct du plugin SWEX)
npm run bureau:paquet  # l'installeur de la plateforme courante dans paquets/ (electron-builder.yml)
npm run mobile:synchroniser  # le build copié dans le projet Android (mobile/android), prêt pour Android Studio
npm run mobile:paquet  # l'APK de débogage de l'application Android dans paquets/ (JDK 21 et SDK d'Android)
npm run mobile:publication  # l'APK signé à publier, paquets/SW-Blacksmith.apk (la clé par l'environnement ; la CI du tag)
```

Les scripts d'installation des dépendances sont approuvés un par un dans la clé `allowScripts` du
`package.json` (npm ≥ 11.19 avertit pour tout script non couvert) : `esbuild` et
`electron-winstaller`, à leur version exacte. Après une montée de version de l'un d'eux,
l'avertissement de `npm ci` revient : relire le script, puis
`npm install-scripts approve <paquet>` (jamais avec `--dry-run`, qui écrit quand même le fichier).

Toute dépendance qu'un fichier du dépôt importe est déclarée dans `package.json`, même quand une
autre l'apporte : `esbuild`, installé par Vite, l'est aussi dans les `devDependencies`, parce que
des scripts et des tests l'importent. Pourquoi npm et non pnpm :
[npm-plutot-que-pnpm.md](../04-decisions/adr/npm-plutot-que-pnpm.md).

Avant d'ouvrir une pull request : `npx tsc --noEmit` (TypeScript strict), `npm run lint` (une
erreur bloque, un avertissement s'affiche), `npm test` (calculs, intégration, rendu, outillage) et
`npm run build`. À chaque commit, les hooks refusent une erreur ESLint dans le code indexé et un
message hors de la forme `type(portée): description` ; la CI rejoue ces contrôles sur chaque commit
de la pull request, en plus des quatre commandes ci-dessus. Détail :
[qualite-code.md](../03-developpeur/qualite-code.md).

## Style — `src/index.css` + `tailwind.config.js`

Source de vérité du rendu : [03-developpeur/interface/](../03-developpeur/interface/README.md).

- ⚠️ **Les tokens sont des TRIPLETS RGB**, consommés avec `<alpha-value>`. Écrits en hexadécimal,
  Tailwind n'émet **aucune** règle pour `bg-panel/50`.
- **Trois thèmes** : Forge (sombre), Cendre (clair, le défaut) et Atelier (clair, au choix), + `data-theme` forcé et `data-theme-clair`.
- **Accent contextuel `--ctx`** : posé par un `data-ctx` sur un ancêtre. Un composant écrit
  `text-ctx` sans rien savoir de l'élément courant.
- **Variantes maison** : `hoverable:` (remplace `hover:`), `no-hover:`, `coarse:` (cibles),
  `compact:` (densité). ⚠️ `coarse` et `compact` valent tous deux `(pointer: coarse)` : **le
  pointeur décide, jamais la largeur**. La largeur (`lg:` = 1024 px) ne pilote que la
  **navigation**.
- **Échelle typo** : `nano` 10 (⚠️ `compact:` seulement) / `micro` 11 / `xs` 12 / `sm` 13 / `base`
  **15** / `lg` 17 / `xl` clamp.
- **Focus** : une règle globale de 1 px, désactivée là où une bordure marque déjà le focus.
- ⚠️ **`html` est le conteneur de défilement** (`body` a un `min-height` calculé).

### Pièges connus d'`index.css`

- ⚠️ **La famille `[data-tiroir]`** (panneau mobile) contient des règles **descendantes** qui
  touchent tout ce qui se trouve dedans — dont `[data-tiroir] .flex-col { align-items: flex-start }`,
  qui a décentré une modale entière. **Réponse structurelle : le portail.** Un dialogue ouvert
  depuis le panneau passe par `createPortal`, ce que `position: fixed` ne suffit pas à faire.
- ⚠️ **La règle des 40 px au doigt gonfle le cadre, pas le bouton** : d'où `data-cible-fine` sur les
  boutons internes de `BoutonGroupe`.
- ⚠️ **iOS zoome au focus** d'un `input`/`textarea` sous 16 px — **pas** d'un `select`. La règle
  des 16 px ne vise donc que les deux premiers.
- ⚠️ **L'ordre des classes dans l'attribut ne décide de rien**, seul l'ordre de la feuille compte :
  on ajoute un **axe** (`taille="carre"`) plutôt qu'un `p-0` en `className`.

## Données et scripts

- `public/` : icônes d'éléments, icônes de jeu, portraits ; `public/data/` : données SWARFARM.
- `scripts/fetch-monsters.mjs`, `scripts/fetch-skills.mjs`, `scripts/link-collabs.mjs` —
  régénèrent les données depuis SWARFARM ; `.github/workflows/update-data.yml` les rafraîchit
  chaque mois.
- `scripts/index-competences.mjs` — l'index des compétences du bestiaire
  (`public/data/competences-index.json`), construit sans réseau à partir des fiches de
  `public/data/skills`, avec la formule et la portée que retient `src/lib/damage.ts` ; lancé par
  `npm run fetch-data` et par le workflow des données. Module : `scripts/lib/indexCompetences.ts` ;
  lecture côté app : `src/lib/indexCompetences.ts` ; `tests/index-competences.test.ts` échoue si
  le fichier ne suit plus les fiches, ou si une formule retenue s'écarte de `scales_with` hors
  des écarts connus.
- `scripts/inventaire-competences.mjs` — inventaire des compétences du corpus, lu comme l'app le
  lit (formule et portée retenues par `src/lib/damage.ts`, statut de calcul), avec la prose
  complète et des signaux de doute ; filtres et sortie `--json` : `--aide`. Module :
  `scripts/lib/inventaireCompetences.ts`. ⚠️ Il trouve, il ne classe pas : ses limites
  (`LIMITES`, affichées par `--aide`) disent ce qu'un signal ne prouve pas et ce qu'il ne voit
  pas — `formule-sans-calcul` ne regarde que les sorts actifs, `mot-cle-sans-effet` trois mots
  seulement, rien n'est comparé au jeu.
- `scripts/benchmark-*.mjs` — mesures de l'Optimizer.
- `scripts/lib/worktreeMesure.ts` — création et nettoyage contrôlés des worktrees
  temporaires de comparaison, sans suivre les jonctions au retrait ; contrat dans
  [les scripts de diagnostic](../03-developpeur/optimizer/harnais/scripts.md#worktrees-de-comparaison).
- `scripts/lib/relicOracle.ts` — oracle de contrôle de la dimension relique : N recherches du
  moteur réel, une par principale éligible distincte, et point d'entrée CLI pour les mesures.
- `src/data/releases.ts` et `releases.en.ts` — le journal des versions, chargé à la demande par la
  page Nouveautés (`journal.ts`) ; l'accueil n'en reçoit que la dernière version publiée, au build.

## Tests — `tests/`

`node tests/run.mjs`, registre dans `tests/index.ts`, mode d'emploi dans
[tests/README.md](../../tests/README.md). Volontairement limités à ce qui serait **grave et
invisible** : vitesse de combat, lecture d'un export, stockage, conservation, tris, Optimizer (dont
un test différentiel).

⚠️ **Aucun test d'apparence** — elle se vérifie à l'œil ; des tests d'affichage ne feraient que
figer le rendu du jour. Aucune capture n'est comparée.

Une exception, qui ne fige PAS le rendu : les **tests de rendu** (`tests/rendu/`) — un vrai
composant affiché avec `react-dom/server` et des données d'exemple, interrogé sur le SENS (texte,
`aria-label`, `title`, `disabled`), jamais sur les classes ou la disposition — ils vérifient
qu'une fonctionnalité est là, pas à quoi elle ressemble.

Un rendu serveur n'exécute ni effet ni clic : ce qui suit une interaction sur l'**Optimizer** se
vérifie, dans `npm test` et en CI, par un **Chromium sans fenêtre** (Playwright), sur ses sources
réelles compilées sans serveur de l'application, avec les polices de l'app
(`tests/rendu/optimizer-navigable-banc.ts`). Ces vérifications cliquent, saisissent et lisent le
résultat : la borne d'un filtre qui masque un build, le choix enregistré d'un membre. Les seules
mesures de forme qu'elles prennent sont des invariants (le tableau des résultats au seuil de sa
largeur, sans rien rogner). Ailleurs, ce qui suit une interaction se vérifie à l'écran. Détail :
[tests/README.md](../../tests/README.md).

Seconde exception, qui ne fige pas davantage le rendu : le **banc d'affichage** (`tests/banc/`,
`node tests/banc/run.mjs`). Il construit l'app, l'ouvre dans Chromium sans fenêtre au téléphone
(360 × 800, tactile) et à l'ordinateur (1400 × 1000), amène chaque écran dans les états de
`tests/banc/ecrans.ts` et vérifie un **invariant** : rien ne déborde à l'horizontale, et une
pastille posée en coin d'un portrait de monstre ne recouvre rien d'autre que son portrait (règle et
limites connues : tête de `tests/banc/mesure.ts`). Il capture chaque état pour qu'on regarde ce qui
a été mesuré, mais ne compare **aucune** capture. Il ne tourne ni dans `npm test` ni en CI ; `tsc`
et ESLint couvrent en revanche ses fichiers, CI comprise. Mode d'emploi :
[tests/README.md](../../tests/README.md).

## Versions et releases

`main` est **toujours la version stable en ligne**, déployée sur Vercel. On n'y développe pas
directement : chaque version se prépare dans une branche **`<type>/<sujet>`** (le type comme
pour un commit : `feat/…`, `fix/…`, `docs/…`), fusionnée en
`--no-ff` puis taguée. Le processus complet — étapes, numérotation SemVer, conventions de branche
et de tag — vit dans [nouveautes/](../02-app/nouveautes/README.md) (« Modèle de branches et
processus de release »).
