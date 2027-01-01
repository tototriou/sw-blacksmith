import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

// Les entrées et les sorties en transitions CSS, jouées au navigateur
// (docs/03-developpeur/interface/design/mouvement-et-gestes.md) : un rendu
// serveur n'exécute ni les effets ni les transitions, donc ni la sortie d'un
// panneau, ni ce qui reste d'un mouvement réduit.

async function jouer(reduit: boolean) {
  titre(`Mouvement · panneaux, onglets, accueil · téléphone${reduit ? ' · mouvement réduit' : ''}`);
  const { browser, page } = await navigateurOptimizer(true, 'tests/rendu/mouvement-banc.tsx');
  try {
    await page.emulateMedia({ reducedMotion: reduit ? 'reduce' : 'no-preference' });
    const preuves = await page.evaluate((r) => (globalThis as unknown as {
      bancOptimizer: { scenario: (reduit: boolean) => Promise<[boolean, string][]> };
    }).bancOptimizer.scenario(r), reduit);
    ok(preuves.length > 40, `parcours joué (${preuves.length} preuves)`);
    for (const [condition, texte] of preuves) ok(condition, texte);
  } finally { await browser.close(); }
}

export const testRenduTelephoneMouvement = () => jouer(false);
export const testRenduTelephoneMouvementReduit = () => jouer(true);
