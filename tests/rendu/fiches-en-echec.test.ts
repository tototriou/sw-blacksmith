import { navigateurOptimizer } from './optimizer-navigable-banc';
import { egal, titre } from '../outils';

export async function testRenduFichesEnEchec() {
  titre('Fiches de compétences · une coupure au chargement, écran resté ouvert');
  const { browser, page } = await navigateurOptimizer(false, 'tests/rendu/fiches-en-echec-banc.tsx');
  try {
    const { pendant, apres } = await page.evaluate(() => (globalThis as unknown as {
      bancOptimizer: { scenario: () => Promise<{ pendant: string; apres: string }> };
    }).bancOptimizer.scenario());
    egal(pendant, 'outil 990101 · plan attente', 'pendant la coupure : le monstre manque, le plan attend');
    egal(apres, 'outil 990101,990102 · plan 990101,990102', 'réseau revenu : les kits arrivent sans rouvrir l’écran');
  } finally { await browser.close(); }
}
