/// <reference types="vite/client" />

// Version de l'app, injectée au build depuis package.json (voir vite.config.ts).
declare const __APP_VERSION__: string;

// La dernière version publiée du journal, calculée au build (vite.config.ts) :
// l'accueil et « Télécharger » la montrent sans télécharger le journal.
declare const __DERNIERE_PUBLICATION__: import('./data/journal').DernierePublication;
