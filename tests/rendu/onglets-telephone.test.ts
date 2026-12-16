import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

// Les onglets du bas au format téléphone, joués au navigateur
// (docs/02-app/transverse/feat-navigation/barre-onglets.md, « Les cinq onglets »).
//
// ⚠️ Le rendu serveur ne montre que la barre : ce qu'un onglet OUVRE n'existe
// qu'après le toucher. « Outils » portait les deux arènes sans intitulé (deux
// « Défense », deux « Offense » à la suite), ce qu'aucun test ne voyait.

export async function testRenduTelephoneOnglets() {
  titre('Navigation · onglets du bas · téléphone');
  const { browser, page } = await navigateurOptimizer(true, 'tests/rendu/onglets-telephone-banc.tsx');
  try {
    const preuves = await page.evaluate(() => (globalThis as unknown as {
      bancOptimizer: { scenario: () => Promise<[boolean, string][]> };
    }).bancOptimizer.scenario());
    ok(preuves.length > 10, `app montée et parcours joué (${preuves.length} preuves)`);
    for (const [condition, texte] of preuves) ok(condition, texte);
    if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/onglets-telephone.png`, animations: 'disabled' });
  } finally { await browser.close(); }
}
