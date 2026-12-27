# SW Blacksmith — guide agents & contributeurs

Boîte à outils **Summoners War** : préparation RTA et siège, exploration du compte, Optimizer de
runes, speed tuning, dégâts réels. **Local par défaut** : une app web qui lit un export de compte
dans le navigateur, et dont rien ne part sans un geste de l'utilisateur
([local-par-defaut.md](docs/04-decisions/adr/local-par-defaut.md)). La même app existe en **application de bureau**
(Electron, Windows et Linux) et en **application Android** (Capacitor). Le dépôt est **public**, sous licence **PolyForm Noncommercial
1.0.0** ([LICENSE.md](LICENSE.md), [NOTICE.md](NOTICE.md),
[licence-non-commerciale.md](docs/04-decisions/adr/licence-non-commerciale.md)) : jamais
« open source » dans un texte.

> Documentation : [`docs/`](docs/) (carte : [docs/README.md](docs/README.md)). Où se trouve quoi,
> par écran : [docs/01-presentation/02-architecture.md](docs/01-presentation/02-architecture.md). Décisions : [`docs/04-decisions/`](docs/04-decisions/README.md).
> Feuille de route (pistes, dette, questions ouvertes) : [`docs/05-feuille-de-route/`](docs/05-feuille-de-route/README.md).
> Les mots du jeu, de l'app et du moteur : [glossaire](docs/01-presentation/04-glossaire.md).

## ⚠️ Avant tout travail : lire la documentation de ce qui va être touché

Avant la première ligne écrite, code ou doc — pas après, pas en cours de route. Deux lectures,
toujours :

1. **Les bonnes pratiques du travail à faire** :
   - produire du code → [conventions.md](docs/03-developpeur/conventions.md) (règles communes à
     toutes les pages) et [qualite-code.md](docs/03-developpeur/qualite-code.md) (lint, hooks,
     commits) ; une fonctionnalité → [definition-de-fini.md](docs/03-developpeur/definition-de-fini.md)
     (la documentation et les tests qui viennent avec elle) ; un écran ou un composant en plus →
     [interface/](docs/03-developpeur/interface/README.md) (deux formats, système visuel, librairie UI) ;
   - écrire ou réorganiser la documentation →
     [documentation.md](docs/03-developpeur/documentation.md).
2. **La documentation du code qui va être touché** : la table « Le changement touche… » ci-dessous
   donne le dossier ; son README donne le document, dont on lit la section utile. Avant un chantier
   Optimizer, en plus : [invariants.md](docs/03-developpeur/optimizer/invariants.md) (en entier — le
   seul fichier lu ainsi) et le [routage par tâche](docs/02-app/optimizer/routage-par-tache.md).

Si la doc contredit le code ou manque, le dire avant de coder. La doc se met à jour dans le **même
commit** que le code.

## Stack

| Couche | Techno |
| --- | --- |
| Runtime | **Node 24** (`.nvmrc`, `engines` à `24.x`), npm, ESM (`"type": "module"`) |
| App | **React 18** + **TypeScript 5**, **sans router** : routage par `window.location.hash` (`src/App.tsx`) |
| Build & style | **Vite 6**, **Tailwind 3** (PostCSS + autoprefixer, déclarés dans `vite.config.ts` avec le plugin de l'écran partagé `scripts/lib/postcssVolets.ts` ; requêtes de conteneur `@container` par `@tailwindcss/container-queries`), tokens CSS dans `src/index.css` |
| Dépendances runtime | `lucide-react` (icônes), `framer-motion` (animation), `react-resizable-panels` (séparateur de l'écran partagé, derrière `src/ui/DeuxVolets.tsx`) — aucune mesure d'audience |
| Calcul lourd | **Web Workers** (`src/workers/`) : recherche de l'Optimizer, classement, résolution de l'équipement, recherche de l'Optimizer de donjon |
| Langues | **français et anglais**, par dictionnaires TypeScript typés (`src/i18n/`), sans bibliothèque de traduction |
| Stockage | `localStorage` (prépa, équipes, réglages) + **IndexedDB** (compte importé), tous deux opt-in |
| Bureau | **Electron** + `electron-builder` + `electron-updater` (`bureau/`, hors de `src/`) |
| Android | **Capacitor 9** (`capacitor.config.ts`, projet Android dans `mobile/android`, hors de `src/`) ; `@capacitor/core` n'est importé que par `src/lib/pontMobile.ts`, chargé dans l'application seulement |
| Service | **Fonction Vercel** sans état (`api/`, hors de `src/`) : la synchronisation Discord des recommandations, empaquetée au build par esbuild ; en prototype, la commande Discord `/speedtune` (lecture d'une capture, `pngjs`, `jpeg-js`, `@vercel/functions`) |
| Tests | lanceur maison `tests/run.mjs` (registre `tests/index.ts`), `fake-indexeddb`, rendu par `react-dom/server`, polices de l'app pour le Chromium des tests (`@fontsource`) |
| Qualité | `tsc` strict (couvre `src/`, `scripts/`, `tests/`, `bureau/`, `api/`, `plugin-swex/`, `capacitor.config.ts`), ESLint (flat config) |

## Structure

```
src/
  App.tsx        # le shell : routage par hash, nav, état remonté, import de compte
  pages/         # une page par route (HomePage, RtaPage, SiegePage, AccountPage, OutilsPage…)
  components/    # composants par page : rta/, siege/, account/, outils/, palette/ ; à la racine,
                 # ce qui sert plusieurs pages (Sidebar, TopBar, MobileTabs, RuneWheel, MonsterAvatar…)
  ui/            # la librairie d'interface : TOUT contrôle vient d'ici (Bouton, Champ, Selecteur,
                 # Modale, Flottant, Pastille…) — point d'entrée src/ui/index.ts
  hooks/         # état et persistance (usePersistence, useOptimizerState, useSpeedTune, useLangue…)
  i18n/          # les textes de l'interface : un dictionnaire par langue (fr.ts source, en.ts), formats ;
                 # jeu/ : le vocabulaire du jeu dans chaque langue (sets, stats, effets…) ;
                 # articles/ : les longs textes suivis, un par langue (Mécaniques) ;
                 # phrasesDegats.ts : l'anglais des phrases curées des dégâts réels
  lib/           # calcul pur, testé : vitesse (speed.ts), runes, artéfacts, reliques, dégâts réels
                 # (damage.ts), moteur de l'Optimizer (runeBuildOptim.ts), import de compte, session
  workers/       # Web Workers de l'Optimizer (recherche, appariement parallèle, classement, résolution)
                 # et de l'Optimizer de donjon (recherche des builds d'une équipe)
  data/          # contenu statique (journal des versions : releases.ts, releases.en.ts)
bureau/          # application de bureau Electron (main, protocole, session, SW Exporter, mise à jour)
mobile/          # application Android : android/, le projet que Capacitor remplit du build (activité,
                 # plugin d'enregistrement des fichiers, manifeste, icône) ; configuré par capacitor.config.ts
plugin-swex/     # plugin SWEX « SW Blacksmith Live » : le compte et les combats de guilde suivis pendant la partie
api/             # service Discord des recommandations : discord.mjs (la fonction Vercel), _source/ (le
                 # service en TypeScript, empaqueté au build dans _paquet/, non suivi) ; interactions.mjs
                 # (prototype : /speedtune, lecture de capture dans src/lib/capture/, décodage Node
                 # dans _source/capture/, calcul dans _source/speedtune/)
public/          # icônes, portraits, données SWARFARM (public/data, régénérées par npm run fetch-data)
scripts/         # outillage Node : données, benchmarks, harnais de diagnostic, hooks, bureau
tests/           # vérifications (run.mjs + index.ts), fixtures, tests de rendu (tests/rendu/)
docs/            # documentation en sections (01-presentation … 05-feuille-de-route)
.githooks/       # sources des hooks pre-commit et commit-msg (installés par npm install)
```

## Commandes essentielles

```bash
npm install                    # dépendances + installation des hooks Git (script prepare)
npm run dev                    # serveur de dev Vite
npm run build                  # build de production (Tailwind n'émet que ce qu'il trouve dans le SOURCE ; Vite y émet le plugin SWEX), puis le service api/
npm run dev:api                # le site ET le service Discord en local (vercel dev, http://localhost:3000)
npm run lint                   # ESLint sur tout le dépôt
npx tsc --noEmit               # types : src/, scripts/, tests/, bureau/, api/, plugin-swex/ et capacitor.config.ts
node tests/run.mjs <filtre>    # les vérifications d'une zone (ex. speed-tune) ; plusieurs filtres possibles
node tests/run.mjs --depuis origin/<base>   # celles que touchent les fichiers modifiés depuis la base
node tests/run.mjs --lister <filtre>        # prévisualise la sélection finale sans lancer de vérification
node tests/run.mjs --max-entrees 30 <filtre> # refuse avant lancement si la sélection dépasse 30 entrées
node tests/run.mjs --lot <i>/<n>            # une part de la suite (celle d'une machine de la CI)
node tests/run.mjs --silencieux …           # sortie réduite aux échecs et au bilan (ajoutable aux lignes ci-dessus)
node tests/banc/run.mjs --ecrans <id>       # le banc d'affichage, aux deux formats et sur deux iPad (il construit l'app)
node tests/banc/run.mjs --ecrans <id> --etats <id> --tailles <id>   # un état, une taille : environ 30 s
node tests/banc/run.mjs --tous --parallele 4  # 4 cases à la fois (défaut : la moitié des cœurs, 4 au plus)
npm test                       # TOUTES les vérifications — la CI les passe sur chaque PR ; en local, seulement sur demande
npm run test:suivi [-- …]      # les mêmes, suivies en direct dans le terminal (--web : aussi dans le navigateur)
npm run fetch-data             # régénère les données SWARFARM de public/data (monstres, compétences, vagues des donjons)
npm run plugin-swex            # construit le plugin SWEX « SW Blacksmith Live » (dist/plugin-swex/SWBlacksmithLive.js)
node scripts/inventaire-competences.mjs --aide   # balayer les compétences du corpus, formule retenue par l'app
npm run bureau                 # l'application de bureau en développement
npm run bureau:preuve          # la vérification de l'application de bureau
npm run mobile:synchroniser    # le build copié dans le projet Android (mobile/android)
npm run mobile:paquet          # l'APK de débogage de l'application Android (JDK 21, SDK d'Android)
npm run mobile:publication     # l'APK signé à publier (clé : ANDROID_CLE_FICHIER, ANDROID_CLE_MOT_DE_PASSE) ; la CI du tag
```

## Données et persistance

- ⚠️ **Le dépôt est public** : jamais d'export de compte, de données personnelles ni de capture
  d'écran qui montre un compte, un pseudo, un avatar, un serveur ou un identifiant réel. Les seules
  captures suivies sont celles des guides de l'app (`public/bot-discord/`) : service simulé, ou
  noms floutés ([bot-discord/](docs/02-app/bot-discord/README.md)).
- **Rien ne quitte l'appareil sans un geste de l'utilisateur** : l'export de compte (SWEX) se lit
  en local, aucune requête ne l'envoie. Les données de jeu viennent de SWARFARM, figées dans
  `public/data`.
- **Un seul interrupteur de conservation** : `usePersistence` — aucun hook n'appelle
  `localStorage.setItem` directement, tout passe par `saveLocal` ; clés préfixées `swblacksmith-`.
  Les données (prépa, équipes, recommandations, monstres perso, compte) ne sont conservées que si
  l'utilisateur l'a accepté ; les clés de réglage font exception (détail :
  [persistance.md](docs/02-app/transverse/feat-import-compte/persistance.md)).
- Le compte importé vit en **IndexedDB** (`src/lib/accountStore.ts`), relu au démarrage s'il a été
  gardé. Détail : [feat-import-compte/](docs/02-app/transverse/feat-import-compte/README.md).
- Les fichiers exportés portent un identifiant `swblacksmith/<nom>` (`src/lib/formatsExport.ts`).

## Le changement touche… → documentation à lire

| Le changement touche… | Lire |
| --- | --- |
| `src/App.tsx`, `src/components/Sidebar.tsx`, `src/components/TopBar.tsx`, `src/components/MobileTabs.tsx`, `src/components/Palette.tsx`, `src/pages/SettingsPage.tsx`, l'écran partagé (`src/lib/volets.ts`, `src/components/VoletEcran.tsx`) | [transverse/feat-navigation/](docs/02-app/transverse/feat-navigation/README.md) |
| `src/pages/HomePage.tsx`, `src/data/releases.ts` | [accueil/](docs/02-app/accueil/README.md), [nouveautes/](docs/02-app/nouveautes/README.md) |
| `src/pages/RtaPage.tsx`, `src/components/rta/`, `src/lib/rtaShare.ts` | [rta/](docs/02-app/rta/README.md) |
| `src/pages/SiegePage.tsx`, `src/components/siege/`, les `reco…` et `siege…` de `src/lib/` | [siege/](docs/02-app/siege/README.md) |
| `src/pages/ArenePage.tsx`, le mode arène de `src/components/siege/SiegeBoard.tsx`, `useEquipesArene` | [arene/](docs/02-app/arene/README.md) |
| `src/pages/AccountPage.tsx`, `src/components/account/`, `src/lib/runeOptim.ts`, `src/lib/artifacts.ts`, les `equipes…` de `src/lib/` et `src/hooks/useEquipesEnregistrees.ts` | [compte/](docs/02-app/compte/README.md) |
| `src/pages/OutilsPage.tsx`, la garde d'accès aux outils | [outils/](docs/02-app/outils/README.md) |
| les `Optimizer…` de `src/components/outils/`, `src/components/outils/optimizer/`, `src/hooks/useOptimizerState.ts`, `src/hooks/useOptimizerLists.ts`, les `optimizer…` de `src/lib/`, `src/lib/equipesOptimizer.ts`, `src/lib/importEquipes.ts` | [optimizer/](docs/02-app/optimizer/README.md) |
| `src/lib/runeBuildOptim.ts`, `src/lib/rechercheRunes.ts`, `src/lib/constructionTriee.ts`, `src/lib/demiBuildsUtiles.ts`, `src/lib/constructionRapide.ts`, `src/lib/appariementRapide.ts`, `src/lib/validationRapide.ts`, `src/lib/appariementRapideParallele.ts`, `src/lib/travailleurAppariement.ts`, `src/lib/demiBuildsTypes.ts`, `src/lib/candidatsCompacts.ts`, `src/lib/selectionMeilleurs.ts`, `src/lib/seuilDeNote.ts`, `src/lib/tableDeMajorants.ts`, `src/lib/tranchesDeNote.ts`, `src/lib/classementCompact.ts`, `src/lib/artifactOptim.ts`, `src/lib/relicOptim.ts`, `src/lib/relicQueue.ts`, `src/workers/` | [03-developpeur/optimizer/](docs/03-developpeur/optimizer/README.md) |
| `src/lib/damage.ts`, `src/lib/contexteDegats.ts`, `src/components/outils/DamageSetupCard.tsx` | [degats-reels/](docs/02-app/degats-reels/README.md) |
| `src/components/outils/calculateur/`, `src/hooks/useCalculateurDegats.ts`, `src/lib/calculateurDegats.ts`, `src/lib/calculateurFiche.ts`, `src/lib/calculateurAffichage.ts`, `src/lib/reductionsSubies.ts` | [calculateur-degats/](docs/02-app/calculateur-degats/README.md) |
| `src/components/outils/donjon/`, `src/lib/donjon/`, `src/hooks/useOptimizerDonjon.ts`, `src/workers/optimizerDonjon.worker.ts`, `scripts/fetch-donjons.mjs`, `scripts/lib/vaguesDonjons.mjs`, `public/data/donjons.json` | [optimizer-donjon/](docs/02-app/optimizer-donjon/README.md) |
| `src/components/outils/SpeedTuningSection.tsx`, `src/hooks/useSpeedTune.ts`, les `speedTune…` de `src/lib/` | [speed-tuning/](docs/02-app/speed-tuning/README.md) |
| `src/lib/speed.ts`, `src/lib/stats.ts` | [transverse/feat-calcul-vitesse.md](docs/02-app/transverse/feat-calcul-vitesse.md) |
| `src/lib/importAccount.ts`, `src/lib/applyAccount.ts`, `src/lib/accountStore.ts`, `src/hooks/usePersistence.ts`, `src/lib/migrationStockage.ts`, `src/components/AccountImportControl.tsx` | [transverse/feat-import-compte/](docs/02-app/transverse/feat-import-compte/README.md) |
| `src/lib/session.ts`, `src/lib/sessionOptimizer.ts`, `src/hooks/useSessionEnCours.ts` | [transverse/feat-sauvegarde-session.md](docs/02-app/transverse/feat-sauvegarde-session.md) |
| `src/hooks/useMonsters.ts`, `src/components/CreateMonster.tsx`, `src/components/MonsterAvatar.tsx`, `public/data/` | [transverse/feat-donnees-monstres.md](docs/02-app/transverse/feat-donnees-monstres.md) |
| `src/hooks/useComboboxNav.ts`, une barre de recherche à suggestions | [transverse/feat-recherche-clavier.md](docs/02-app/transverse/feat-recherche-clavier.md) |
| `src/i18n/`, `src/hooks/useLangue.ts`, `scripts/lib/regleTexteEnDur.mjs`, un texte affiché | [transverse/feat-langues.md](docs/02-app/transverse/feat-langues.md) |
| `src/pages/BestiaryPage.tsx`, `src/components/MonsterGrid.tsx`, `src/components/MonsterCard.tsx`, `src/components/FilterBar.tsx`, `src/components/FiltresAvances.tsx`, `src/lib/filtresBestiaire.ts` | [bestiaire/](docs/02-app/bestiaire/README.md) |
| `src/pages/MechanicsPage.tsx` | [mecaniques/](docs/02-app/mecaniques/README.md) |
| `api/`, `vercel.json`, `scripts/construire-api.mjs` | [service-discord.md](docs/02-app/siege/feat-recommandations/service-discord.md) |
| `api/interactions.mjs`, `src/lib/capture/`, `api/_source/capture/`, `api/_source/speedtune/`, `scripts/construire-banque-portraits.*`, `scripts/construire-gabarits-chiffres.*`, `scripts/enregistrer-commande-speedtune.mjs`, `scripts/televerser-emojis-monstres.mjs` | [feat-discord-capture.md](docs/02-app/speed-tuning/feat-discord-capture.md) |
| `src/pages/BotDiscordPage.tsx`, `src/lib/botDiscord.ts`, `public/bot-discord/` | [bot-discord/](docs/02-app/bot-discord/README.md) |
| `bureau/`, `src/lib/bureau.ts`, `electron-builder.yml`, `src/pages/TelechargerPage.tsx` | [bureau/](docs/02-app/bureau/README.md), [telecharger/](docs/02-app/telecharger/README.md) |
| `mobile/`, `capacitor.config.ts`, `src/lib/mobile.ts`, `src/lib/pontMobile.ts`, `src/lib/discordMobile.ts`, `src/lib/discordConnexion.ts`, `src/lib/miseAJourMobile.ts`, `scripts/synchroniser-mobile.mjs`, `scripts/construire-mobile.mjs`, `scripts/lib/couleursMobile.mjs` | [mobile/](docs/02-app/mobile/README.md) |
| `plugin-swex/` (le plugin SWEX « SW Blacksmith Live ») | [feat-swex-direct.md](docs/02-app/bureau/feat-swex-direct.md) |
| `src/pages/SwExporterPage.tsx`, `src/lib/pluginSwex.ts` | [sw-exporter/](docs/02-app/sw-exporter/README.md), [feat-swex-direct.md](docs/02-app/bureau/feat-swex-direct.md) |
| `src/ui/`, `src/index.css`, `tailwind.config.js`, tout rendu d'écran | [03-developpeur/interface/](docs/03-developpeur/interface/README.md) |
| `eslint.config.js`, `.githooks/`, `scripts/installer-hooks.mjs`, `.github/workflows/` | [qualite-code.md](docs/03-developpeur/qualite-code.md) |
| `tests/renvois.test.ts`, un fichier déplacé ou renommé | [renvois.md](docs/03-developpeur/renvois.md) |
| `docs/` | [documentation.md](docs/03-developpeur/documentation.md) |

## Conventions de code

- **Français pour le dépôt** : commentaires, documentation, messages de commit. **L'interface
  existe en français et en anglais** : un texte affiché vient du dictionnaire de `src/i18n/`
  (`useTraduction()`), écrit dans `fr.ts` et dans `en.ts` — jamais en dur dans un composant. Les
  **libellés affichés sont ceux du jeu dans la langue choisie**, jamais reformulés ni traduits par
  nous ([feat-langues.md](docs/02-app/transverse/feat-langues.md)).
- **Un commentaire donne la raison et l'invariant**, sans récit.
- **Calcul pur dans `src/lib/`**, testé ; un composant ne calcule pas ce qu'une fonction de `src/lib/`
  peut porter (ex. `src/lib/speedTuneLignes.ts` pour l'écran du speed tuning).
- ⚠️ **Un type partagé entre l'écran et un script a PLUSIEURS constructeurs** (ex. `OptimizerRecipe`
  et `recipeToSearchParams.ts`). `tsc` attrape un champ dont le **type change** ou qui devient
  **obligatoire**, jamais un champ **optionnel** oublié dans l'un d'eux ; ces constructeurs se
  trouvent dans `src/`, `scripts/` et `tests/`. Les constructeurs connus : skill
  `optimizer-field-propagation`.
- **Toute page ou section ajoutée, renommée ou supprimée** se répercute sur l'accueil, sur la nav de
  `App.tsx` et sur [docs/02-app/README.md](docs/02-app/README.md), dans le même commit.

### Interface

- **Deux formats de premier rang** : téléphone et ordinateur. Aucun n'est le cas dégradé de
  l'autre — **une correction destinée à l'un ne touche pas l'autre**.
- **Rien de custom** : tout contrôle vient de `src/ui/`. On n'ajoute à la librairie que quand un
  **axe** manque, jamais une variante de plus.
- ⚠️ **Un clic ne déplace jamais ce qu'on vient de cliquer** : la place de ce qui s'ouvre est
  réservée d'avance, ou bien ce qui s'ouvre sort du flux (flottant, dialogue, panneau).
- **Contours : 1 px, et un seul** — pour l'interface ; runes, artéfacts et reliques se marquent
  comme dans le jeu.
- **Grammaire des modales** : titre en haut à gauche, croix en haut à droite, actions en bas à
  droite (empilées pleine largeur si elles ne tiennent pas sur une ligne), corps pleine largeur ou
  centré.
- **Aucune boîte native** (`confirm()`, `prompt()` : ESLint les refuse) : une confirmation passe
  par `src/ui/Dialogs.tsx`, et son défaut est l'action sans perte.
- **Aucune couleur Tailwind native, aucune valeur en dur** : tout passe par les tokens.

## Travail

- **Branches `<type>/<sujet>`**, nommées comme un commit : le type dit ce que la branche va
  faire (`feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `style`, `build`, `ci`, `chore`,
  `revert`), le sujet ce qu'elle contient — `feat/prepa-rta`, `fix/tri-runes`,
  `refactor/listes-optimizer`. ⚠️ **Toute nouvelle branche part de `main` ou de la branche de
  release visée** (`git fetch origin && git switch -c <type>/<sujet> origin/<base>`) ; elle
  fusionne dans la release, qui fusionne dans `main`. On ne travaille jamais sur `main` ni sur
  une release : on en part. Une branche ne fusionne la release en elle que si elle a besoin de ce
  qu'elle contient, ou pour résoudre un conflit. Le numéro de version se décide à la fusion.
  Procédure :
  [nouveautes/README.md § Modèle de branches](docs/02-app/nouveautes/README.md#modèle-de-branches-et-processus-de-release).
- **Commits atomiques** : un commit = une chose reviewable. L'atomicité se juge sur la cohérence du
  **pourquoi**, pas sur le nombre de fichiers ; plusieurs sujets traités ensemble font plusieurs
  commits.
- **Message de commit** : le sujet dit ce que fait le commit ; le corps, facultatif, donne en bref
  la raison quand le diff ne la montre pas. Jamais de journal : ni lot, ni étapes, ni liste des
  vérifications lancées.
- **Un registre de suivi (`pistes-*.md` et équivalents) et le fichier qu'il référence** se mettent à
  jour ensemble, jamais l'un sans l'autre.

## Pas de fonctionnalité sans sa documentation et ses tests

⚠️ **Une fonctionnalité, ou un changement de comportement, arrive avec sa documentation et ses
tests, dans la même branche — d'office, sans qu'on ait à les demander.** Sans eux, elle n'est pas
finie : elle ne se propose pas à la relecture et ne fusionne pas dans une release.

- **Documentation** : sa fiche dans `docs/02-app/`, les fiches voisines qu'elle change, et les
  documents d'ensemble dès qu'elle ajoute un fichier, une dépendance ou une commande
  ([02-architecture.md](docs/01-presentation/02-architecture.md),
  [03-technique.md](docs/01-presentation/03-technique.md), ce guide, le README).
- **Tests** : le calcul pur, le rendu des composants, ET le branchement dans l'app dans les
  conditions où elle s'active ; l'outillage touché, sur ses vraies entrées.
- ⚠️ **Tests existants** : toucher une fonctionnalité ou un écran, c'est mettre à jour les tests
  qui le décrivent déjà. On les retrouve par un `grep` de `tests/` sur les textes, composants et
  routes changés, puis on les lance par filtre avant la pull request. La CI ne sert pas à les
  découvrir.

La liste complète, à parcourir avant de proposer la fusion :
[definition-de-fini.md](docs/03-developpeur/definition-de-fini.md).

## Vérifier

Les commandes sont dans « Commandes essentielles » ; pendant le travail comme avant d'ouvrir
une pull request, on ne lance que les vérifications liées au changement (par filtre, ou
`--depuis origin/<base>`), sans procédure fixe. ⚠️ **La suite complète (`npm test`) ne se lance
pas en local, sauf si l'utilisateur la demande** : la CI la passe sur chaque pull request vers
`main` ou `release/**` ([qualite-code.md](docs/03-developpeur/qualite-code.md)).
Le filtre se compare au nom de la vérification, mis à plat (`speed-tune`, `speedtune`, `SpeedTune`) ;
un filtre qui ne correspond à rien échoue en listant ce qui existe. La sélection par fichiers
modifiés (`--depuis`, `--plage`), le manifeste et le banc d'affichage :
[tests/README.md](tests/README.md). Une classe Tailwind correcte dans le TSX peut n'être jamais
émise : quand un style ne s'applique pas, regarder le CSS construit.

## Hooks Git et CI

- **`pre-commit` refuse** : une erreur ESLint dans le code indexé, un commit sur `main`, un chemin
  privé dans l'index (`.history/`, `.vscode/`), un fichier de plus de 5 Mo (un export de compte),
  une référence à `src/` non déclarée dans un test.
- **`commit-msg` refuse** un sujet hors de la forme `type(portée): description`, un corps collé au
  sujet et un message qui commence par un BOM.
- **`post-checkout` et `post-merge` rappellent `npm ci`** quand `package-lock.json` change ; ils ne
  bloquent rien.
- Installés **par machine** par `npm install` (jamais en CI, jamais vers une version plus ancienne),
  jamais requis ; à la main : `node scripts/installer-hooks.mjs` (`--simulation` pour voir).
- `--no-verify` reste possible en local, **pas en CI** : chaque commit d'une pull request repasse par
  les deux hooks (`scripts/verifier-commits.mjs`). Détail :
  [qualite-code.md](docs/03-developpeur/qualite-code.md).

## Skills

Les skills du dépôt vivent dans `.claude/skills/<nom>/SKILL.md` (source canonique). Les adaptateurs
de `.agents/skills/` les rendent visibles à Codex : quand un adaptateur s'applique, lire
intégralement le `SKILL.md` canonique qu'il référence avant d'agir. Consignes locales non suivies
par Git : `CLAUDE.local.md` à la racine, s'il existe, à lire juste après ce fichier.
