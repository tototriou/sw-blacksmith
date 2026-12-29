// Un stockage plein se dit, une fois, dans le vrai App et un vrai navigateur
// (tests/rendu/stockage-plein-banc.tsx) : l'alerte naît d'un effet, qu'un rendu
// serveur ne joue pas.
import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

type Banc = { scenario: () => Promise<[boolean, string][]> };

export async function testRenduStockagePlein() {
  titre('rendu · stockage plein');
  for (const telephone of [false, true]) {
    const { browser, page } = await navigateurOptimizer(telephone, 'tests/rendu/stockage-plein-banc.tsx');
    try {
      const preuves = await page.evaluate(() => (globalThis as unknown as { bancOptimizer: Banc }).bancOptimizer.scenario());
      ok(preuves.length > 0, 'scénario exécuté');
      for (const [vrai, message] of preuves) ok(vrai, `${telephone ? 'téléphone' : 'ordinateur'} : ${message}`);
    } finally { await browser.close(); }
  }
}
