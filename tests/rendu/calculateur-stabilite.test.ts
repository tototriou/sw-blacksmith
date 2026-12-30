import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

// Le Calculateur de dégâts, touché au navigateur : un clic ne déplace jamais
// ce qu'on vient de toucher (docs/02-app/calculateur-degats/feat-ecran.md,
// « Rien ne bouge sous le doigt »).
//
// ⚠️ Défauts corrigés, tous invisibles au rendu serveur, qui ne mesure rien :
//  - le premier « + » d'un set changeait la provenance de la fiche (« Sans
//    équipement » → « Saisie à la main »), plus longue : elle passait à la
//    ligne et poussait le bouton de 24 px ;
//  - à l'ordinateur, une remarque de plus ou de moins sous le détail du
//    résultat poussait les deux fiches ;
//  - une valeur longue du détail (« de 0 % à 30 % ») repliait le libellé
//    voisin, et le détail grandissait d'une ligne ;
//  - au téléphone, la ligne d'un coup critique absent était plus basse de 4 px
//    que celle d'un coup qui porte son verdict.
//
// Les largeurs sont celles où ces défauts se voyaient : un téléphone de
// 430 px, et une fenêtre d'ordinateur de 1 100 px, dont la barre latérale
// laisse 804 px à la page.

const TELEPHONE = { width: 430, height: 900 };
const ORDINATEUR = { width: 1100, height: 900 };
const LARGEUR_DE_LA_PAGE = 804;

async function verifier(telephone: boolean) {
  titre(`Calculateur de dégâts · rien ne bouge sous le doigt · ${telephone ? 'téléphone' : 'ordinateur'}`);
  const { browser, page } = await navigateurOptimizer(telephone, 'tests/rendu/calculateur-stabilite-banc.tsx');
  try {
    await page.setViewportSize(telephone ? TELEPHONE : ORDINATEUR);
    const preuves = await page.evaluate(([telephone, largeur]) => (globalThis as unknown as {
      bancOptimizer: { scenario: (telephone: boolean, largeur: number | null) => Promise<[boolean, string][]> };
    }).bancOptimizer.scenario(telephone, largeur), [telephone, telephone ? null : LARGEUR_DE_LA_PAGE] as const);
    ok(preuves.length === 9, `les trois duels sont joués (${preuves.length} preuves)`);
    for (const [condition, texte] of preuves) ok(condition, texte);
    if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/calculateur-stabilite-${telephone ? 'telephone' : 'ordinateur'}.png`, fullPage: true, animations: 'disabled' });
  } finally { await browser.close(); }
}
export const testRenduCalculateurStabilite = () => verifier(false);
export const testRenduTelephoneCalculateurStabilite = () => verifier(true);
