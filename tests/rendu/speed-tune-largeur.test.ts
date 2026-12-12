import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

// Le speed tuning mesuré au navigateur, dans la largeur de la page
// (docs/02-app/speed-tuning/feat-ecran.md, « Au format mobile »).
//
// ⚠️ Défaut corrigé : les cards « Ordre des sorts » et « Analyse », de 440 px
// au moins, élargissaient la page d'un téléphone ; la première colonne des
// tableaux, collante et large de 210 px, n'y laissait voir qu'un tick. Quatre
// y tiennent désormais, sur un écran de 360 px. Le rendu serveur ne mesure
// rien : seul un navigateur voit un débordement.

async function verifier(telephone: boolean) {
  titre(`Speed tuning · largeur de la page · ${telephone ? 'téléphone' : 'bureau'}`);
  const { browser, page } = await navigateurOptimizer(telephone, 'tests/rendu/speed-tune-largeur-banc.tsx');
  try {
    const preuves = await page.evaluate((telephone) => (globalThis as unknown as {
      bancOptimizer: { scenario: (telephone: boolean) => Promise<[boolean, string][]> };
    }).bancOptimizer.scenario(telephone), telephone);
    ok(preuves.length > 2, 'speed tuning monté avec une équipe et un adversaire');
    for (const [condition, texte] of preuves) ok(condition, texte);
    if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/speed-tune-largeur-${telephone ? 'telephone' : 'bureau'}.png`, fullPage: true, animations: 'disabled' });
  } finally { await browser.close(); }
}
export const testRenduSpeedTuneLargeur = () => verifier(false);
export const testRenduTelephoneSpeedTuneLargeur = () => verifier(true);
