import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import pkg from './package.json';
import { NOM_APP } from './src/marque';
import { postcssVolets } from './scripts/lib/postcssVolets';
import { CHEMIN_PLUGIN, texteDuPluginSwex } from './scripts/lib/construirePluginSwex.mjs';
import { formaterPaliers } from './scripts/lib/formaterPaliers.mjs';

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

// L'atelier des paliers de la progression (scripts/atelier-paliers/), en
// développement seulement : il enregistre ici les paliers qu'on y écrit, dans
// src/lib/paliersProgression.json, que l'app relit aussitôt. Rien d'autre
// n'est accepté : quatre branches de seize niveaux, chacun une liste. Voir
// docs/02-app/compte/feat-progression.md.
function atelierPaliers(): Plugin {
  const BRANCHES = ['efficience', 'vitesse', 'attribut', 'type'];
  return {
    name: 'atelier-paliers',
    apply: 'serve',
    configureServer(serveur) {
      serveur.middlewares.use('/__atelier-paliers/enregistrer', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let corps = '';
        req.on('data', (morceau) => (corps += morceau));
        req.on('end', () => {
          try {
            const donnees = JSON.parse(corps);
            const valide =
              Object.keys(donnees).length === BRANCHES.length &&
              BRANCHES.every((b) => Array.isArray(donnees[b]) && donnees[b].length === 16 && donnees[b].every(Array.isArray));
            if (!valide) throw new Error('forme');
            writeFileSync(fileURLToPath(new URL('./src/lib/paliersProgression.json', import.meta.url)), formaterPaliers(donnees));
            res.end('ok');
          } catch (erreur) {
            res.statusCode = 400;
            res.end(String(erreur));
          }
        });
      });
    },
  };
}

// Servi à la racine du domaine (Vercel) -> base '/'.
export default defineConfig({
  plugins: [react(), nomDansIndex(), pluginSwex(), atelierPaliers()],
  base: '/',
  // La version affichée dans l'app vient de package.json : UNE seule source,
  // celle que la release incrémente (voir README, « Versions & releases »).
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // PostCSS déclaré ICI et non dans un `postcss.config.js` : le plugin de
  // l'écran partagé est écrit en TypeScript, que seule cette configuration
  // sait charger. ⚠️ `postcssVolets` APRÈS Tailwind : il dédouble les `@media`
  // que Tailwind vient d'émettre (voir scripts/lib/postcssVolets.ts).
  css: { postcss: { plugins: [tailwindcss(), autoprefixer(), postcssVolets()] } },
});
