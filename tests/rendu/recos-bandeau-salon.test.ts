// Au navigateur : « Publier » s'affiche dans les deux vues quand on regarde un salon Discord.
// Banc : recos-bandeau-salon-banc.tsx.
import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

type Banc = { scenario: () => Promise<[boolean, string][]> };

export async function testRenduRecosBandeauSalon() {
  titre('rendu · recos — le bandeau du salon et « Publier », dans les deux vues');
  for (const telephone of [false, true]) {
    const { browser, page } = await navigateurOptimizer(telephone, 'tests/rendu/recos-bandeau-salon-banc.tsx');
    try {
      const preuves = await page.evaluate(() => (globalThis as unknown as { bancOptimizer: Banc }).bancOptimizer.scenario());
      for (const [vrai, message] of preuves) ok(vrai, `${telephone ? 'téléphone' : 'ordinateur'} : ${message}`);
    } finally { await browser.close(); }
  }
}
