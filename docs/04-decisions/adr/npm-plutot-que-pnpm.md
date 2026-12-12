# npm plutôt que pnpm

## Décision

- **Les dépendances s'installent par npm** : `package.json`, `package-lock.json` et `npm ci`, en
  local, en CI et sur Vercel. pnpm (comme Yarn) n'est pas utilisé.
- **Toute dépendance qu'un fichier du dépôt importe est déclarée dans `package.json`**, même si
  une autre dépendance l'apporte déjà : `esbuild`, importé par des scripts et des tests, figure
  dans les `devDependencies` bien que Vite l'installe. npm ne refuse pas une dépendance implicite ;
  la règle tient à la relecture.
- **Les scripts d'installation des dépendances sont approuvés un par un** dans la clé
  `allowScripts` de `package.json` ([03-technique.md](../../01-presentation/03-technique.md#commandes)).

## Raisons

- **Le gain de vitesse de pnpm ne se voit pas.** Une installation complète prend moins de
  10 secondes avec npm (environ 4 avec pnpm à froid, moins d'une seconde avec un magasin déjà
  rempli), devant une suite de vérifications qui se compte en dizaines de minutes : la CI et le
  travail quotidien n'en sont pas raccourcis.
- **Le contrôle des scripts d'installation existe déjà avec npm** : `allowScripts` refuse à une
  dépendance de lancer un script qui n'a pas été relu, ce qu'apporterait l'approbation des builds
  de pnpm.
- **La rigueur de pnpm s'obtient sans lui.** Son `node_modules` isolé refuse un import non déclaré ;
  le dépôt n'en a qu'un (`esbuild`), déclaré. Ce bénéfice tient en une règle, pas en un
  changement d'outil.
- **Un dépôt sans espaces de travail** : un seul `package.json`, pas de paquets à lier entre eux,
  là où pnpm apporte le plus.
- **Changer d'outil coûte plus qu'il ne rapporte** : les deux workflows de CI, les hooks qui
  surveillent `package-lock.json`, les tests qui le lisent (`tests/alignement-version.test.ts`,
  `tests/rappel-dependances.test.ts`), la documentation qui cite `npm run …` presque partout, et
  les habitudes de chaque contributeur. pnpm transmet aussi `--` tel quel au script :
  `npm test -- --silencieux` n'a pas d'équivalent mot pour mot.
- **Vercel construit le site et le service avec npm sans réglage.** Avec pnpm, la version choisie
  dépend du format du lockfile et ne suit la dernière qu'avec Corepack et le champ
  `packageManager` ([doc Vercel](https://vercel.com/docs/package-managers)) : une source d'écart
  de plus entre la machine et le déploiement.

## Options écartées

- **pnpm en mode isolé** (possibilité écartée) : installation plus rapide et `node_modules` strict,
  pour les coûts ci-dessus. L'application de bureau n'en est pas la cause : electron-builder
  empaquette le même contenu avec pnpm qu'avec npm.
- **pnpm en mode `hoisted`** (possibilité écartée) : un `node_modules` à plat, comme npm, qui
  perd la rigueur de pnpm et ne garde que la vitesse d'installation.
- **Yarn** (possibilité écartée) : les mêmes coûts de bascule, sans gain propre au dépôt.

## Conséquences

- Les commandes de la documentation, d'[AGENTS.md](../../../AGENTS.md) et de la CI s'écrivent
  avec `npm` et `npx`.
- Un import d'un paquet nouveau dans `src/`, `scripts/`, `tests/`, `bureau/`, `api/` ou
  `plugin-swex/` s'accompagne de sa déclaration dans `package.json`, dans le même commit.
- Une montée de version d'un paquet qui a un script d'installation repasse par `allowScripts`
  ([03-technique.md](../../01-presentation/03-technique.md#commandes)).
