import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

// Les graphes zoomables dans un vrai navigateur (tests/rendu/graphes-zoom-banc.tsx) :
// à la souris, molette et glisser sur les Courbes (montées par App) et sur les
// graphes du Siège ; au doigt, le pincement en plein écran seulement.
async function verifier(telephone: boolean) {
  titre(`Graphes · zoom et déplacement · ${telephone ? 'téléphone' : 'bureau'}`);
  const { browser, page } = await navigateurOptimizer(telephone, 'tests/rendu/graphes-zoom-banc.tsx');
  try {
    const preuves = await page.evaluate((telephone) => (globalThis as unknown as {
      bancOptimizer: { scenario: (telephone: boolean) => Promise<[boolean, string][]> };
    }).bancOptimizer.scenario(telephone), telephone);
    ok(preuves.length > 0, 'scénario joué');
    for (const [condition, texte] of preuves) ok(condition, texte);
    if (!telephone) {
      // La VRAIE souris : molette native, et un glisser qui part du graphe et
      // finit sur le texte de la page — il ne doit rien sélectionner.
      await page.evaluate(() => (globalThis as unknown as { bancOptimizer: { monterPourSouris: () => Promise<void> } }).bancOptimizer.monterPourSouris());
      const graphe = page.locator('svg[viewBox="0 0 820 380"]');
      const cadre = (await graphe.boundingBox())!;
      const rangs = () => graphe.locator('text[y="356"]').allTextContents();
      const [cx, cy] = [cadre.x + cadre.width * 0.4, cadre.y + cadre.height * 0.4];
      await page.mouse.move(cx, cy);
      const avant = await rangs();
      await page.mouse.wheel(0, -600);
      await page.waitForTimeout(150);
      const zoome = await rangs();
      ok(zoome.join() !== avant.join(), `vraie molette : le graphe zoome (${avant.join(' ')} → ${zoome.join(' ')})`);
      await page.mouse.down();
      await page.mouse.move(cx + 120, cy, { steps: 6 });
      // …puis au-delà du graphe, en haut à gauche, sur les titres et filtres.
      await page.mouse.move(cadre.x - 40, cadre.y - 120, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(150);
      const selection = await page.evaluate(() => window.getSelection()?.toString() ?? '');
      ok(selection === '', `vrai glisser jusque hors du graphe : aucun texte sélectionné (« ${selection.slice(0, 60)} »)`);
      ok((await rangs()).join() !== zoome.join(), 'vrai glisser : la vue s’est déplacée');
    }
  } finally { await browser.close(); }
}
export const testRenduGraphesZoom = () => verifier(false);
export const testRenduTelephoneGraphesZoom = () => verifier(true);
