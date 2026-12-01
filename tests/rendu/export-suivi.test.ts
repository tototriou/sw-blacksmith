// Au navigateur : un nouvel export du compte suivi tient les pages à jour. Banc :
// export-suivi-banc.tsx.
import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

type Banc = { scenario: () => Promise<[boolean, string][]> };

export async function testRenduExportSuivi() {
  titre('rendu · app — un nouvel export du compte suivi tient les pages à jour');
  const { browser, page } = await navigateurOptimizer(false, 'tests/rendu/export-suivi-banc.tsx');
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  try {
    for (const [vrai, message] of await page.evaluate(() => (globalThis as unknown as { bancOptimizer: Banc }).bancOptimizer.scenario())) ok(vrai, message);
    ok(erreurs.length === 0, `aucune erreur de la page (${erreurs.join(' | ') || 'aucune'})`);
  } finally { await browser.close(); }
}
