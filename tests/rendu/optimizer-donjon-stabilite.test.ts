import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

// L'Optimizer de donjon, touché au navigateur : un geste ne déplace jamais ce
// qu'on vient de toucher (docs/02-app/optimizer-donjon/feat-ecran.md,
// « Rien ne bouge sous le doigt »).
//
// ⚠️ Défauts corrigés, tous invisibles au rendu serveur, qui ne mesure rien :
//  - « Faire jouer plus tôt » changeait la place du dessus : vide, pleine ou
//    dépliée, elle n'a pas la même hauteur, et le bouton touché partait avec
//    sa propre place ;
//  - le premier set imposé à un monstre ajoutait un jeton au-dessus de la
//    grille des sets, qui descendait sous le doigt.
//
// Les largeurs sont celles du Calculateur de dégâts
// (calculateur-stabilite.test.ts) : un téléphone de 430 px, et une fenêtre
// d'ordinateur de 1 100 px, dont la barre latérale laisse 804 px à la page.

const TELEPHONE = { width: 430, height: 900 };
const ORDINATEUR = { width: 1100, height: 900 };
const LARGEUR_DE_LA_PAGE = 804;

async function verifier(telephone: boolean) {
  titre(`Optimizer de donjon · rien ne bouge sous le doigt · ${telephone ? 'téléphone' : 'ordinateur'}`);
  const { browser, page } = await navigateurOptimizer(telephone, 'tests/rendu/optimizer-donjon-stabilite-banc.tsx');
  try {
    await page.setViewportSize(telephone ? TELEPHONE : ORDINATEUR);
    const preuves = await page.evaluate(([telephone, largeur]) => (globalThis as unknown as {
      bancOptimizer: { scenario: (telephone: boolean, largeur: number | null) => Promise<[boolean, string][]> };
    }).bancOptimizer.scenario(telephone, largeur), [telephone, telephone ? null : LARGEUR_DE_LA_PAGE] as const);
    ok(preuves.length === 11, `les trois situations sont jouées (${preuves.length} preuves)`);
    for (const [condition, texte] of preuves) ok(condition, texte);
    if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/optimizer-donjon-stabilite-${telephone ? 'telephone' : 'ordinateur'}.png`, fullPage: true, animations: 'disabled' });
  } finally { await browser.close(); }
}
export const testRenduOptimizerDonjonStabilite = () => verifier(false);
export const testRenduTelephoneOptimizerDonjonStabilite = () => verifier(true);
