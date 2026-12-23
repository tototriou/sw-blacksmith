// Le premier chargement en UN temps. Sans ce plugin, le navigateur ne découvre
// l'app et la page de l'adresse qu'une fois le premier fichier (src/main.tsx)
// téléchargé puis exécuté : un aller-retour de plus avant le premier écran. Le
// build annonce les deux dans index.html (`modulepreload`) : ils se
// téléchargent avec le premier fichier, et ne s'exécutent qu'à leur import.
//
// ⚠️ Annoncer l'app SANS la page ne gagne rien (mesuré) : la page arriverait
// toujours un aller-retour plus tard, et c'est elle qu'on attend.
//
// ⚠️ Il refuse aussi un build où le premier fichier entraîne un module qui lit
// un réglage à son chargement : ce réglage serait lu avant la migration des
// clés (src/lib/migrationStockage.ts) et avant une session chargée, et rien ne
// le montrerait. Un découpage du build (`manualChunks`) suffit à le provoquer.
//
// Voir docs/02-app/transverse/feat-navigation/chargement-des-pages.md.

import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import type { Plugin } from 'vite';
import { PAGE_PAR_DEBUT } from '../../src/pages/adresses';

// Ce que le plugin lit d'un morceau du build.
export interface Morceau {
  fileName: string;
  isEntry: boolean;
  facadeModuleId: string | null;
  imports: string[];
  moduleIds: string[];
}

export interface APrecharger {
  app: string[];
  // Par page (`ClePage`), ce qu'elle demande EN PLUS de l'app.
  pages: Record<string, string[]>;
}

// Tous les réglages lus au chargement d'un module le sont dans un hook.
const LISENT_UN_REGLAGE = /\/src\/hooks\//;

// Le fichier de chaque page, lu dans src/pages/chargeurs.ts : `cle` → chemin
// sous la racine, sans extension.
export function pagesDesChargeurs(source: string): Record<string, string> {
  const lus = new Map([...source.matchAll(/^ {2}(\w+): moduleALaDemande\(\(\) => import\('([^']+)'\)\)/gm)].map(([, cle, f]) => [cle, f]));
  const pages: Record<string, string> = {};
  for (const cle of new Set(['accueil', ...Object.values(PAGE_PAR_DEBUT)])) {
    const f = lus.get(cle);
    if (!f) throw new Error(`prechargerApp : la page « ${cle} » est introuvable dans src/pages/chargeurs.ts.`);
    pages[cle] = posix.join('src/pages', f);
  }
  return pages;
}

export function aPrecharger(morceaux: Morceau[], pages: Record<string, string>): APrecharger {
  const parNom = new Map(morceaux.map((m) => [m.fileName, m]));
  const chemin = (id: string | null) => (id ?? '').replace(/\\/g, '/');
  // Un morceau et tout ce qu'il importe d'emblée.
  const fermeture = (depart: string, vu = new Set<string>()): Set<string> => {
    if (vu.has(depart)) return vu;
    vu.add(depart);
    for (const i of parNom.get(depart)?.imports ?? []) fermeture(i, vu);
    return vu;
  };
  const trouver = (quoi: string, critere: (m: Morceau) => boolean): string => {
    const m = morceaux.find(critere);
    if (!m) throw new Error(`prechargerApp : ${quoi} n'est pas un morceau du build.`);
    return m.fileName;
  };
  const deFichier = (f: string) => (m: Morceau) => m.moduleIds.some((id) => chemin(id).endsWith(`/${f}`) || chemin(id).endsWith(`/${f}.tsx`));

  const entree = fermeture(trouver('le premier fichier', (m) => m.isEntry && chemin(m.facadeModuleId).endsWith('/index.html')));
  const tropTot = [...entree].flatMap((f) => parNom.get(f)?.moduleIds ?? []).map(chemin).filter((id) => LISENT_UN_REGLAGE.test(id));
  if (tropTot.length > 0) {
    throw new Error(`prechargerApp : lu avant la session chargée et la migration des clés — ${tropTot.join(', ')}. Voir src/main.tsx et manualChunks (vite.config.ts).`);
  }
  const app = [...fermeture(trouver('src/App.tsx', deFichier('src/App.tsx')))].filter((f) => !entree.has(f));
  const connus = new Set([...entree, ...app]);
  return {
    app,
    pages: Object.fromEntries(
      Object.entries(pages).map(([cle, f]) => [cle, [...fermeture(trouver(f, deFichier(f)))].filter((x) => !connus.has(x))])
    ),
  };
}

// Le script d'index.html : il annonce la page de l'adresse. Le même choix que
// `pageDeLAdresse` (src/pages/adresses.ts), en ligne parce qu'il doit passer
// avant tout téléchargement ; un test compare les deux.
export function scriptDeLaPage(pages: Record<string, string[]>): string {
  const fichiers = [...new Set(Object.values(pages).flat())];
  const table = Object.fromEntries(Object.entries(pages).map(([cle, fs]) => [cle, fs.map((f) => fichiers.indexOf(f))]));
  return `(function () {
  var f = ${JSON.stringify(fichiers)}, p = ${JSON.stringify(table)}, d = ${JSON.stringify(PAGE_PAR_DEBUT)};
  var h = location.hash.replace(/^#\\/?/, '').split('/');
  p[d[h[0] + '/' + h[1]] || d[h[0]] || 'accueil'].forEach(function (i) {
    var l = document.createElement('link');
    l.rel = 'modulepreload';
    l.crossOrigin = '';
    l.href = '/' + f[i];
    document.head.appendChild(l);
  });
})();`;
}

// ⚠️ AVANT le premier fichier et la feuille de styles : un script en ligne posé
// après une feuille attend qu'elle soit arrivée, et n'annoncerait plus rien
// d'avance (mesuré).
export function insererAvantLePremierFichier(html: string, balises: string): string {
  const repere = '<script type="module"';
  if (!html.includes(repere)) throw new Error("prechargerApp : le premier fichier est introuvable dans index.html.");
  return html.replace(repere, () => `${balises}\n    ${repere}`);
}

export function prechargerApp(): Plugin {
  return {
    name: 'precharger-app',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html, { bundle }) => {
        const morceaux = Object.values(bundle ?? {}).filter((o) => o.type === 'chunk');
        const { app, pages } = aPrecharger(morceaux, pagesDesChargeurs(readFileSync('src/pages/chargeurs.ts', 'utf8')));
        const liens = app.map((f) => `<link rel="modulepreload" crossorigin href="/${f}">`).join('\n    ');
        return insererAvantLePremierFichier(html, `<script>${scriptDeLaPage(pages)}</script>\n    ${liens}`);
      },
    },
  };
}
