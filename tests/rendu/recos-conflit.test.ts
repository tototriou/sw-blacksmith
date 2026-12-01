// Au navigateur : un conflit avec un salon Discord se règle dès qu'il est détecté. Banc :
// recos-conflit-banc.tsx.
import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

type Banc = { scenario: () => Promise<[boolean, string][]> };

export async function testRenduRecosConflit() {
  titre('rendu · recos — un conflit se règle dès qu’il est détecté');
  for (const telephone of [false, true]) {
    const { browser, page } = await navigateurOptimizer(telephone, 'tests/rendu/recos-conflit-banc.tsx');
    const erreurs: string[] = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    try {
      const preuves = await page.evaluate(() => (globalThis as unknown as { bancOptimizer: Banc }).bancOptimizer.scenario());
      for (const [vrai, message] of preuves) ok(vrai, `${telephone ? 'téléphone' : 'ordinateur'} : ${message}`);
      ok(erreurs.length === 0, `aucune erreur de la page (${erreurs.join(' | ') || 'aucune'})`);
    } finally { await browser.close(); }
  }
}
