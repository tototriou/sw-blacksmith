// Au navigateur : passer d'une page à l'autre ne relit pas les salons Discord. Banc :
// discord-pages-banc.tsx.
import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

type Banc = { scenario: () => Promise<[boolean, string][]> };

export async function testRenduDiscordPages() {
  titre('rendu · Discord — changer de page ne relit pas les salons lus à l’instant');
  const { browser, page } = await navigateurOptimizer(false, 'tests/rendu/discord-pages-banc.tsx');
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  try {
    const preuves = await page.evaluate(() => (globalThis as unknown as { bancOptimizer: Banc }).bancOptimizer.scenario());
    for (const [vrai, message] of preuves) ok(vrai, message);
    ok(erreurs.length === 0, `aucune erreur de la page (${erreurs.join(' | ') || 'aucune'})`);
  } finally { await browser.close(); }
}
