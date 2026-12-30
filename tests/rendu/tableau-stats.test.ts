import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

// Le tableau des stats en parties (Base, Runes, Lead, Invoc., Total), mesuré
// au navigateur : le nom de chaque colonne est centré sur le champ ou sur le
// nombre qu'il coiffe (demande de l'utilisateur, docs/02-app/optimizer/ecran/
// objectif-de-recherche.md, « Dégâts réels — adversaire »).
//
// ⚠️ Défaut corrigé, invisible au rendu serveur : « Base » et « Runes » étaient
// calés à gauche de leur colonne, au-dessus du bouton « − » du champ, et
// « Lead », « Invoc. » et « Total » à droite.

async function verifier(telephone: boolean) {
  titre(`Tableau des stats en parties · les noms de colonnes centrés · ${telephone ? 'téléphone' : 'ordinateur'}`);
  const { browser, page } = await navigateurOptimizer(telephone, 'tests/rendu/tableau-stats-banc.tsx');
  try {
    const preuves = await page.evaluate((telephone) => (globalThis as unknown as {
      bancOptimizer: { scenario: (telephone: boolean) => Promise<[boolean, string][]> };
    }).bancOptimizer.scenario(telephone), telephone);
    ok(preuves.length === 3, `le tableau de la fenêtre « Dégâts réels » est mesuré (${preuves.length} preuves)`);
    for (const [condition, texte] of preuves) ok(condition, texte);
    if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/tableau-stats-${telephone ? 'telephone' : 'ordinateur'}.png`, fullPage: true, animations: 'disabled' });
  } finally { await browser.close(); }
}
export const testRenduTableauStats = () => verifier(false);
export const testRenduTelephoneTableauStats = () => verifier(true);
