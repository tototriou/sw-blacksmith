// Les langues et le journal chargés à la demande — docs/02-app/transverse/feat-langues.md.

import { build, type Metafile } from 'esbuild';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { setChoixLangue, useEchecLangue, useTraduction } from '../src/hooks/useLangue';
import { EchecJournal } from '../src/pages/ReleasesPage';
import { CHARGEURS, chargerDictionnaire, oublierDictionnaire } from '../src/i18n';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { egal, ok, titre } from './outils';

/** Le texte que rendrait un composant dans la langue affichée. */
const affiche = () => renderToString(createElement(() => createElement('i', null, useTraduction().nouveautes.titre)));

/** Ce que `depart` entraîne par des `import` statiques (les `import()` ne sont pas suivis). */
function statiques(meta: Metafile, departs: string[]): Set<string> {
  const vus = new Set(departs);
  const pile = [...departs];
  while (pile.length) {
    for (const i of meta.inputs[pile.pop()!]?.imports ?? []) {
      if (i.external || i.kind === 'dynamic-import' || vus.has(i.path)) continue;
      vus.add(i.path);
      pile.push(i.path);
    }
  }
  return vus;
}

export async function testChargementALaDemande() {
  titre('langues et journal — chargés à la demande');

  const { metafile } = await build({
    entryPoints: ['src/main.tsx'], bundle: true, write: false, metafile: true, outdir: 'graphe',
    splitting: true, format: 'esm', packages: 'external', logLevel: 'silent',
    loader: { '.css': 'empty' },
  });
  // Ce que le premier écran télécharge : l'entrée, puis l'app que `main.tsx`
  // importe aussitôt.
  const premier = statiques(metafile, ['src/main.tsx', 'src/App.tsx']);
  ok(premier.has('src/i18n/index.ts'), 'le graphe suivi contient bien l’app');
  egal(
    ['src/i18n/fr.ts', 'src/i18n/en.ts', 'src/data/releases.ts', 'src/data/releases.en.ts'].filter((f) => premier.has(f)),
    [], 'ni dictionnaire ni journal dans le premier chargement',
  );
  ok(!statiques(metafile, ['src/main.tsx']).has('src/hooks/useLangue.ts'),
    'la langue n’est lue qu’après la session : `main.tsx` n’importe pas useLangue d’emblée');

  // Le changement de langue attend son dictionnaire.
  setChoixLangue('fr');
  oublierDictionnaire('en');
  try {
    setChoixLangue('en');
    egal(affiche(), `<i>${fr.nouveautes.titre}</i>`, 'tant que l’anglais n’est pas chargé, l’écran reste en français');
    await chargerDictionnaire('en');
    await new Promise((r) => setTimeout(r, 0));
    egal(affiche(), renderToString(createElement('i', null, en.nouveautes.titre)), 'puis il passe à l’anglais');
  } finally {
    await chargerDictionnaire('en');
    setChoixLangue('auto');
  }

  // Un téléchargement raté se dit, et rechoisir la même langue le redemande.
  const attendre = () => new Promise((r) => setTimeout(r, 0));
  // La modale elle-même n'existe qu'au navigateur (portail) : ici, ce qu'elle lit.
  const manquante = () => renderToString(createElement(() => createElement('i', null, useEchecLangue() ?? '')));
  const vrai = CHARGEURS.en;
  setChoixLangue('fr');
  oublierDictionnaire('en');
  try {
    CHARGEURS.en = () => Promise.reject(new Error('hors ligne'));
    egal(manquante(), '<i></i>', 'rien à dire tant que rien n’a échoué');
    setChoixLangue('en');
    await attendre();
    ok(affiche() === renderToString(createElement('i', null, fr.nouveautes.titre)), 'l’échec laisse la langue affichée');
    egal(manquante(), '<i>en</i>', 'il est signalé à l’écran');
    CHARGEURS.en = vrai;
    setChoixLangue('en');
    await attendre();
    egal(affiche(), renderToString(createElement('i', null, en.nouveautes.titre)), 'la même langue rechoisie est redemandée');
    egal(manquante(), '<i></i>', 'et le message disparaît');
  } finally {
    CHARGEURS.en = vrai;
    await chargerDictionnaire('en');
    setChoixLangue('auto');
  }

  const journal = renderToString(createElement(EchecJournal, { onReessayer: () => {} }));
  ok(journal.includes('role="alert"') && journal.includes(fr.nouveautes.reessayer), 'le journal manquant est annoncé et se réessaie');
}
