// Ce que le build annonce dans index.html (scripts/lib/prechargerApp.ts) : l'app
// et la page de l'adresse, téléchargées avec le premier fichier. Le plugin
// lui-même tourne à chaque build, et l'arrête s'il ne retrouve pas ses fichiers.

import { readFileSync } from 'fs';
import { runInNewContext } from 'vm';
import { aPrecharger, insererAvantLePremierFichier, pagesDesChargeurs, scriptDeLaPage, type Morceau } from '../scripts/lib/prechargerApp';
import { pageDeLAdresse } from '../src/pages/adresses';
import { PAGES } from '../src/pages/chargeurs';
import { ADRESSES } from './navigation-adresses.test';
import { egal, ok, titre } from './outils';

const chargeurs = () => pagesDesChargeurs(readFileSync('src/pages/chargeurs.ts', 'utf8'));
// Des chemins de Windows : c'est là que tourne la CI.
const morceau = (fileName: string, imports: string[], moduleIds: string[], entree = false): Morceau => ({
  fileName, imports, moduleIds: moduleIds.map((m) => `C:\\depot\\src\\${m.replace(/\//g, '\\')}`), isEntry: entree, facadeModuleId: entree ? 'C:\\depot\\index.html' : null,
});
const build = (socle: string[]): Morceau[] => [
  morceau('entree.js', ['react.js'], ['main.tsx'], true),
  morceau('react.js', [], socle),
  morceau('app.js', ['react.js', 'commun.js'], ['App.tsx']),
  morceau('commun.js', [], ['ui/Bouton.tsx', 'hooks/useLangue.ts']),
  morceau('rta.js', ['commun.js', 'tours.js'], ['pages/RtaPage.tsx']),
  morceau('tours.js', ['react.js'], ['lib/speed.ts']),
];
const leve = (faire: () => unknown): string => {
  try {
    faire();
    return '';
  } catch (e) {
    return (e as Error).message;
  }
};

export function testPrechargerAppFichiers() {
  titre('préchargement — ce qui est annoncé avec le premier fichier');
  const r = aPrecharger(build(['react.js']), { rta: chargeurs().rta });
  egal(r.app, ['app.js', 'commun.js'], 'l’app et ses imports, sans ceux que le premier fichier demande déjà');
  egal(r.pages, { rta: ['rta.js', 'tours.js'] }, 'la page, sans ce que l’app apporte');
  ok(/avant la session/.test(leve(() => aPrecharger(build(['hooks/useTheme.ts']), {}))), 'un réglage lu par le premier fichier arrête le build');
  ok(/Absente/.test(leve(() => aPrecharger(build([]), { rta: 'Absente' }))), 'une page absente du build l’arrête aussi');

  const html = insererAvantLePremierFichier('<meta><script type="module" src="a"></script><link rel="stylesheet">', '<i>$&</i>');
  ok(html.indexOf('<i>$&</i>') < html.indexOf('<script type="module"') && html.includes('src="a"'), 'annoncé avant le premier fichier et la feuille de styles');
}

export function testPrechargerAppPages() {
  titre('préchargement — la page annoncée est celle de l’adresse');
  const pages = chargeurs();
  egal(Object.keys(pages).sort(), Object.keys(PAGES).sort(), 'chaque page de chargeurs.ts est lue');
  const script = scriptDeLaPage(Object.fromEntries(Object.keys(pages).map((cle) => [cle, [`${cle}.js`]])));
  for (const hash of [...Object.keys(ADRESSES), '', '#/inconnue']) {
    const annonces: string[] = [];
    runInNewContext(script, {
      location: { hash },
      document: { createElement: () => ({}), head: { appendChild: (l: { rel: string; href: string }) => annonces.push(`${l.rel} ${l.href}`) } },
    });
    egal(annonces, [`modulepreload /${pageDeLAdresse(hash)}.js`], hash || '(vide)');
  }
}
