// Au navigateur : un rendu d'App (palette ouverte) laisse la page ouverte tranquille, sur chaque
// adresse. Un échec nomme la prop dont l'identité change. Banc : pages-stables-banc.tsx.
import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

type Banc = { scenario: () => Promise<[boolean, string][]> };

export async function testRenduPagesStables() {
  titre('rendu · app — un rendu d’App ne redessine pas la page ouverte');
  const { browser, page } = await navigateurOptimizer(false, 'tests/rendu/pages-stables-banc.tsx');
  try {
    for (const [vrai, message] of await page.evaluate(() => (globalThis as unknown as { bancOptimizer: Banc }).bancOptimizer.scenario())) ok(vrai, message);
  } finally { await browser.close(); }
}
