// Compilation TypeScript de sources réelles pour un rendu React au navigateur.
// Aucun serveur de l'application, ni moteur de recherche, n'est lancé.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import type { Browser, Page } from 'playwright';

let cssConstruit: string | undefined;
let cssPolices: string | undefined;

// ⚠️ Les polices de l'app, celles qu'`index.html` charge (Google Fonts) et
// que le `<body>` applique par `font-body` : sans elles, le texte tombe sur
// la police système de la machine (Segoe UI sous Windows, une autre sous
// Linux), et une mesure de largeur — le seuil du tableau des résultats —
// change d'une machine à l'autre. Lues dans `@fontsource` (dépendances de
// développement), pour rester hors ligne.
const POLICES = [
  { famille: 'Source Sans 3', paquet: 'source-sans-3', graisses: [400, 500, 600, 700] },
  { famille: 'JetBrains Mono', paquet: 'jetbrains-mono', graisses: [400, 500, 700] },
];
function declarerPolices(): string {
  return POLICES.flatMap(({ famille, paquet, graisses }) => graisses.map((g) => {
    const woff2 = readFileSync(resolve('node_modules', '@fontsource', paquet, 'files', `${paquet}-latin-${g}-normal.woff2`)).toString('base64');
    return `@font-face{font-family:"${famille}";font-style:normal;font-weight:${g};font-display:block;src:url(data:font/woff2;base64,${woff2}) format("woff2");}`;
  })).join('\n');
}

// Conteneur Linux (claude.ai/code) : Chromium y est préinstallé pour une autre
// version de Playwright. Même repli que le banc d'affichage (tests/banc/session.mjs).
const CHROMIUM_PREINSTALLE = '/opt/pw-browsers/chromium';

/**
 * `recharger` : un vrai `page.reload()` (le document, ses Workers et tout l'état
 * JavaScript disparaissent, le stockage de l'origine reste), puis le banc
 * réinjecté comme au premier chargement.
 */
/** La feuille de l'app, construite par Tailwind avec la configuration du dépôt (une fois par processus). */
export async function feuilleApp(): Promise<string> {
  if (cssConstruit === undefined) {
    const requireLocal = createRequire(resolve('package.json'));
    const postcss = requireLocal('postcss') as typeof import('postcss').default;
    const tailwind = requireLocal('tailwindcss') as (options: { config: string }) => import('postcss').Plugin;
    cssConstruit = (await postcss([tailwind({ config: resolve('tailwind.config.js') })])
      .process(readFileSync('src/index.css', 'utf8'), { from: resolve('src/index.css') })).css;
  }
  return cssConstruit;
}

/** Chromium sans tête, ou celui du conteneur quand Playwright n'a pas le sien. */
export async function lancerChromium(): Promise<Browser> {
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  return chromium.launch({ headless: true }).catch((err) => {
    if (!existsSync(CHROMIUM_PREINSTALLE)) throw err;
    return chromium.launch({ headless: true, executablePath: CHROMIUM_PREINSTALLE });
  });
}

/**
 * Les modules transpilés, gardés pour tout le processus : transpiler un banc et
 * ce qu'il importe prend plusieurs secondes, et les bancs partagent
 * l'essentiel (React, l'écran, les bibliothèques). Chaque page ne reçoit que
 * les modules que son banc atteint, et les évalue à neuf : aucun état ne passe
 * d'une vérification à l'autre.
 *
 * ⚠️ Suppose des sources inchangées pendant l'exécution.
 */
const modules: { code: string; liens: Record<string, number> }[] = [];
const ids = new Map<string, number>();
const workers = new Map<string, number>();

function ajouter(fichier: string): number {
  const connu = ids.get(fichier);
  if (connu !== undefined) return connu;
  const id = modules.length;
  ids.set(fichier, id); modules.push({ code: '', liens: {} });
  const sourceBrute = readFileSync(fichier, 'utf8');
  const urlModule = `http://optimizer.test/${id}.js`;
  const source = sourceBrute
    .replace(/import\.meta\.env/g, '({ BASE_URL: "/", MODE: "test", DEV: false, PROD: true })')
    .replace(/import\.meta\.url/g, JSON.stringify(urlModule));
  const code = fichier.endsWith('.json') ? `module.exports = ${source};` :
    ts.transpileModule(source, { fileName: fichier, compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      allowJs: true,
    } }).outputText;
  if (/import\.meta/.test(code.replace(/\/\/[^\n]*/g, ''))) throw new Error(`import.meta restant dans ${fichier}`);
  const liens: Record<string, number> = {};
  for (const [, nom] of code.matchAll(/require\(["']([^"']+)["']\)/g)) {
    const chemin = resolve(dirname(fichier), nom);
    const local = nom.startsWith('.') && [chemin, ...['.ts', '.tsx', '.js', '/index.ts', '/index.tsx', '/index.js'].map(e => chemin + e)].find(p => existsSync(p) && /\.(ts|tsx|js|json)$/.test(p));
    let cible: string;
    try { cible = local || createRequire(fichier).resolve(nom); }
    catch (erreur) {
      // Dépendance facultative de framer-motion, également absente en
      // production : son propre try/catch traite le refus de require.
      if (nom === '@emotion/is-prop-valid') continue;
      throw erreur;
    }
    if (!existsSync(cible)) throw new Error(`Module du navigateur non résolu : ${nom}`);
    liens[nom] = ajouter(cible);
  }
  modules[id] = { code, liens };
  for (const [, , relatif] of sourceBrute.matchAll(/new URL\(\s*(['"])([^'"]+\.worker\.ts)\1\s*,\s*import\.meta\.url\s*\)/g)) {
    workers.set(new URL(relatif, urlModule).pathname, ajouter(resolve(dirname(fichier), relatif)));
  }
  return id;
}

/** `ajouter`, sans laisser au registre un graphe à moitié lu quand un module manque. */
function chargerGraphe(fichier: string): number {
  try { return ajouter(fichier); }
  catch (erreur) { modules.length = 0; ids.clear(); workers.clear(); throw erreur; }
}

/** Le code qui évalue `entree` dans une page ou un Worker, avec les seuls modules qu'elle atteint. */
function paquet(entree: number): string {
  const retenus: Record<number, typeof modules[number]> = {};
  const visiter = (id: number) => {
    if (retenus[id]) return;
    retenus[id] = modules[id];
    Object.values(modules[id].liens).forEach(visiter);
  };
  visiter(entree);
  return `const modules = ${JSON.stringify(retenus)}, cache = {};
    function charger(id) {
      if (id === undefined) throw new Error('Module facultatif absent');
      if (cache[id]) return cache[id].exports;
      const module = cache[id] = { exports: {} };
      new Function('module', 'exports', 'require', modules[id].code)(module, module.exports, nom => charger(modules[id].liens[nom]));
      return module.exports;
    }`;
}

export async function navigateurOptimizer(telephone = false, entreeBanc = 'tests/rendu/optimizer-memoire-banc.tsx'): Promise<{ browser: Browser; page: Page; recharger: () => Promise<void> }> {
  const feuille = await feuilleApp();
  cssPolices ??= declarerPolices();
  const entree = chargerGraphe(resolve(entreeBanc));
  const browser = await lancerChromium();
  try {
    // ⚠️ `locale` : l'app suit la langue du navigateur (« Auto »), et ces
    // vérifications cherchent des libellés français. Sans elle, un Chromium en
    // anglais (celui de la CI) afficherait l'app en anglais.
    // Au bureau, 1 400 px de haut : les scénarios les plus chargés (rapport,
    // build validé et ses absences) y gardent l'exemplaire sous la liste dans
    // « Monstre » ; plus bas, il passerait dans son onglet, forme vérifiée par
    // les gabarits (optimizer-gabarits-navigateur.test.ts).
    const page = await browser.newPage({ viewport: telephone ? { width: 390, height: 844 } : { width: 1440, height: 1400 }, isMobile: telephone, hasTouch: telephone, locale: 'fr-FR' });
    const erreurs: string[] = [];
    page.on('pageerror', erreur => erreurs.push(erreur.stack ?? erreur.message));
    const publicRoot = resolve('public');
    await page.route('http://optimizer.test/**', route => {
      const chemin = new URL(route.request().url()).pathname;
      const worker = workers.get(chemin);
      if (worker !== undefined) return route.fulfill({ contentType: 'text/javascript', body: `${paquet(worker)}\ncharger(${worker});` });
      // Au bureau, le contenu posé à 68 px du haut, comme dans l'app (barre fixe
      // de 48 px et marge de 20, App.tsx) : la page de bureau de l'Optimizer
      // colle ses essentiels à cette hauteur (`HAUT_PAGE`, PageBureau.tsx), et
      // un contenu posé plus haut serait poussé par le collage.
      // `font-body` sur le `<body>`, comme `index.html`.
      if (chemin === '/') return route.fulfill({ contentType: 'text/html', body: `<meta name="viewport" content="width=device-width, initial-scale=1.0"><body class="font-body"><div id="racine"${telephone ? '' : ' style="padding-top:68px"'}></div></body>` });
      const fichier = resolve(publicRoot, `.${decodeURIComponent(chemin)}`);
      if (!fichier.startsWith(publicRoot + sep) || !existsSync(fichier)) return route.fulfill({ status: 404, body: '' });
      const contentType = fichier.endsWith('.svg') ? 'image/svg+xml' : fichier.endsWith('.png') ? 'image/png' :
        fichier.endsWith('.webp') ? 'image/webp' : fichier.endsWith('.woff2') ? 'font/woff2' : 'application/octet-stream';
      return route.fulfill({ contentType, body: readFileSync(fichier) });
    });
    // Les polices chargées AVANT tout rendu : une mesure prise pendant leur
    // chargement lirait celle de repli.
    const styler = async () => {
      await page.addStyleTag({ content: feuille });
      await page.addStyleTag({ content: cssPolices });
      const absentes = await page.evaluate(async (polices) => (await Promise.all(polices.flatMap(({ famille, graisses }) =>
        graisses.map(async (g) => (await document.fonts.load(`${g} 16px "${famille}"`)).length ? null : `${famille} ${g}`)))).filter(Boolean), POLICES);
      if (absentes.length) throw new Error(`Polices du banc non chargées : ${absentes.join(', ')}`);
    };
    await page.goto('http://optimizer.test/');
    await styler();
    const script = `
      globalThis.process = { env: { NODE_ENV: 'development' } };
      globalThis.__APP_VERSION__ = 'test';
      ${paquet(entree)}
      globalThis.bancOptimizer = charger(${entree});
    `;
    await page.addScriptTag({ content: script });
    if (erreurs.length) throw new Error(erreurs.join('\n'));
    page.on('pageerror', erreur => { throw erreur; });
    const recharger = async () => {
      await page.reload();
      await styler();
      await page.addScriptTag({ content: script });
    };
    return { browser, page, recharger };
  } catch (erreur) { await browser.close(); throw erreur; }
}
