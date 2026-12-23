import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import pkg from './package.json';
import { NOM_APP } from './src/marque';
import { dernierePublication } from './src/data/journal';
import { RELEASES } from './src/data/releases';
import { RELEASES_EN } from './src/data/releases.en';
import { postcssVolets } from './scripts/lib/postcssVolets';
import { prechargerApp } from './scripts/lib/prechargerApp';
import { CHEMIN_PLUGIN, texteDuPluginSwex } from './scripts/lib/construirePluginSwex.mjs';

// Le nom de l'app dans `index.html` (titre de l'onglet, aperçus de partage) :
// `%NOM_APP%` y est remplacé par la constante de `src/marque.ts`, la même que
// lit l'app. Sans cela, le nom serait écrit deux fois, et les deux copies
// divergeraient au prochain changement.
function nomDansIndex(): Plugin {
  return {
    name: 'nom-dans-index',
    transformIndexHtml: (html) => html.replaceAll('%NOM_APP%', NOM_APP),
  };
}

// La police du TEXTE, demandée dès la page (`<link rel="preload">`) : sans
// cela, le navigateur ne la découvre qu'au premier texte affiché, une fois tout
// le code chargé. Les autres attendent qu'un caractère les demande. Le nom du
// fichier porte une empreinte : il se lit dans le build.
function prechargerPolice(): Plugin {
  return {
    name: 'precharger-police',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (_html, { bundle }) => {
        const police = Object.keys(bundle ?? {}).find((f) => /\/source-sans-3-latin-wght-normal-[^/]+\.woff2$/.test(f));
        if (!police) throw new Error('Police du texte absente du build (src/polices.css).');
        return [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${police}`, crossorigin: '' }, injectTo: 'head' }];
      },
    },
  };
}

// Le plugin SWEX « SW Blacksmith Live » (plugin-swex/), téléchargeable depuis
// la page SW Exporter : émis à la construction dans `dist/plugin-swex/` (le
// site le sert, l'app de bureau l'embarque), et servi en développement à la
// même adresse, reconstruit à chaque demande. Voir
// docs/02-app/bureau/feat-swex-direct.md.
function pluginSwex(): Plugin {
  return {
    name: 'plugin-swex',
    configureServer(serveur) {
      serveur.middlewares.use(`/${CHEMIN_PLUGIN}`, (_req, res, suite) => {
        texteDuPluginSwex().then(({ texte }) => {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          res.end(texte);
        }, suite);
      });
    },
    async generateBundle() {
      const { texte } = await texteDuPluginSwex();
      this.emitFile({ type: 'asset', fileName: CHEMIN_PLUGIN, source: texte });
    },
  };
}

// Servi à la racine du domaine (Vercel) -> base '/'.
export default defineConfig({
  plugins: [react(), nomDansIndex(), prechargerPolice(), prechargerApp(), pluginSwex()],
  base: '/',
  // La version affichée dans l'app vient de package.json : UNE seule source,
  // celle que la release incrémente (voir README, « Versions & releases »).
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // La seule entrée du journal que l'accueil et « Télécharger » montrent.
    __DERNIERE_PUBLICATION__: JSON.stringify(dernierePublication(RELEASES, RELEASES_EN)),
  },
  // Les pages se chargent à la demande (src/pages/chargeurs.ts). Les icônes,
  // que presque toutes emploient, tiennent dans UN fichier : laissée au
  // découpage automatique, chaque icône partagée par deux pages en devenait un,
  // et une page en demandait une quarantaine.
  // ⚠️ **Que des modules SANS EFFET ici, jamais un hook ni `src/ui/`.** Un
  // morceau s'évalue d'un bloc : y ranger un module qui lit un réglage à son
  // chargement (`useLangue`…) avec React, que src/main.tsx importe d'emblée, le
  // ferait lire avant la migration des clés et avant une session chargée.
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
          if (/\/node_modules\/lucide-react\/|\/src\/components\/Icones\w+\.tsx$/.test(id)) return 'icones';
          return undefined;
        },
      },
    },
  },
  // PostCSS déclaré ICI et non dans un `postcss.config.js` : le plugin de
  // l'écran partagé est écrit en TypeScript, que seule cette configuration
  // sait charger. ⚠️ `postcssVolets` APRÈS Tailwind : il dédouble les `@media`
  // que Tailwind vient d'émettre (voir scripts/lib/postcssVolets.ts).
  css: { postcss: { plugins: [tailwindcss(), autoprefixer(), postcssVolets()] } },
});
