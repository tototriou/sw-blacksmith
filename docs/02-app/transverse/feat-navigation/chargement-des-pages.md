# Chargement des pages à la demande

Partie de [Navigation](README.md).

Chaque page est un fichier à part du build : le premier écran n'attend que le code de la page
demandée, pas celui de l'Optimizer pour qui ouvre l'accueil.

Fichiers : [chargeurs.ts](src/pages/chargeurs.ts) (la liste des pages),
[adresses.ts](src/pages/adresses.ts) (la page de chaque adresse),
[moduleALaDemande.ts](src/lib/moduleALaDemande.ts) (un `import()` lu ensuite de façon synchrone),
[composantALaDemande.tsx](src/components/composantALaDemande.tsx) (attente et échec),
[App.tsx](src/App.tsx) (les pages affichées), [main.tsx](src/main.tsx) (l'ordre des demandes).

## L'ordre

1. **L'app et la page de l'adresse, avec le premier fichier.** Le build les annonce dans
   `index.html` ([prechargerApp.ts](scripts/lib/prechargerApp.ts), `modulepreload`) : elles se
   téléchargent sans attendre que `main.tsx` soit arrivé, et ne s'exécutent qu'à leur import.
   `main.tsx` les demande ensemble, puis les affiche d'un coup : au lancement, pas d'écran
   d'attente. ⚠️ L'app s'importe toujours APRÈS la lecture d'une session chargée : l'annoncer ne
   change pas cet ordre.
   Les textes de la langue affichée ([feat-langues.md](docs/02-app/transverse/feat-langues.md))
   sont annoncés de même, d'après le réglage ou le navigateur.
2. **Le reste, une fois l'écran affiché et le navigateur au repos**, une page après l'autre
   (`chargerLeResteAuRepos`). ⚠️ Sans cela, un onglet resté ouvert perdrait ses autres pages dès que
   le réseau se coupe, ou qu'une nouvelle version remplace les fichiers de la sienne. Pas lancé si
   le navigateur demande d'économiser les données (`saveData`).
3. **À l'ouverture**, une page qui n'est pas encore arrivée passe devant. Chargée, elle s'affiche au
   premier rendu, sans attente.

Le speed tuning ouvert par la palette suit la même règle (`DIALOGUES`) : rien pendant l'attente,
une modale en cas d'échec.

## Attente et échec

- **L'attente est muette pendant 300 ms** (`.attente-page`) : une page qui arrive vite ne fait pas
  clignoter un message.
- **L'échec se dit, avec « Réessayer »** (réseau coupé, ou version remplacée). ⚠️ Jamais de
  rechargement d'office : sans « Garder mes données », il effacerait le travail en cours.

## Une page ne se redessine que pour elle

`App` porte presque tout l'état de l'app : il se redessine pour un menu ouvert, une notification,
chaque pas d'une recherche de l'Optimizer. `composantALaDemande` met chaque page en `memo` : elle ne
suit que si une de ses props change.

⚠️ **Tout ce que `pageDe` donne à une page garde donc son identité d'un rendu à l'autre**
([useStable.ts](src/hooks/useStable.ts)) :

- un geste passe par `useGestionnaire` (ou `useCallback`), jamais par une fonction écrite dans le
  JSX ;
- un objet composé pour la page passe par `useMemo` ;
- un hook d'état (`useRtaState`, `useSiegeState`, `useOptimizerState`…) rend son objet par
  `useApiStable` : le même tant qu'aucune de ses valeurs n'a changé. ⚠️ Un état lu par un de ses
  gestes sans être rendu s'ajoute à ses `sources`, sinon le geste lirait une valeur périmée.

⚠️ L'inverse vaut aussi : une page qui lit autre chose que ses props (l'adresse, un réglage) s'y
abonne par un hook ; un rendu d'`App` ne la rafraîchit plus.

## Ajouter une page

L'inscrire dans `PAGES` (`chargeurs.ts`, une par ligne : le build y lit son fichier) et dans
`PAGE_PAR_DEBUT` (`adresses.ts`), puis en faire un composant dans
`App.tsx` par `composantALaDemande`. ⚠️ **Jamais d'`import` direct d'une page** dans `App.tsx` ni
dans un module que toutes emploient : elle reviendrait dans le premier chargement sans que rien ne
le signale. Un `import type` est sans effet.

⚠️ `chargeurs.ts` ne contient que des `import()` : `main.tsx` le lit avant d'avoir appliqué une
session chargée ([feat-sauvegarde-session.md](../feat-sauvegarde-session.md)). Pour la même raison,
les morceaux nommés de `vite.config.ts` (`manualChunks`) n'accueillent que React et les icônes,
jamais un module qui lit un réglage à son chargement ; le build s'arrête si le premier fichier
entraîne un hook. `main.tsx` n'importe la lecture de session que si le bureau en donne une.

Tests : `node tests/run.mjs pages modulealademande precharger`. `pagesstables` ouvre chaque
adresse au navigateur et nomme la prop dont l'identité change. Les rendus d'`App` en Node ont leurs pages
chargées d'avance (`preparerPages`, `tests/index.ts`).
