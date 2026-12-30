import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

// Le tableau des stats en parties (Base, Runes, Lead, Invoc., Total), mesuré
// au navigateur là où l'app le montre : la fenêtre « Dégâts réels » de
// l'Optimizer et les fiches du Calculateur de dégâts.
//  - Le nom de chaque colonne est centré sur le champ ou sur le nombre qu'il
//    coiffe (demande de l'utilisateur, docs/02-app/optimizer/ecran/
//    objectif-de-recherche.md, « Dégâts réels — adversaire »).
//  - Dans une fiche du calculateur, taper une valeur ou choisir un lead ne
//    déplace ni les champs ni le menu du lead
//    (docs/02-app/calculateur-degats/feat-ecran.md, « Rien ne bouge sous le doigt »).
//
// ⚠️ Défauts corrigés, invisibles au rendu serveur :
//  - « Base » et « Runes » étaient calés à gauche de leur colonne, au-dessus du
//    bouton « − » du champ, et « Lead », « Invoc. » et « Total » à droite ;
//  - dans la fiche, un total passé à six chiffres ou la part d'un lead qu'on
//    venait de choisir élargissait sa colonne et déplaçait de 5 à 8 px le
//    champ où l'on tapait.
//
// Les fenêtres d'ordinateur sont celles des trois formes du tableau de la
// fiche : trois colonnes de nombres (1 100 px, la fiche est étroite), cinq aux
// champs étroits (1 400 px), cinq aux champs larges (1 536 px). La largeur de
// la page est ce que la barre latérale de l'app lui laisse.

const TROIS = ['base', 'runes', 'total'];
const CINQ = ['base', 'runes', 'lead', 'invocateur', 'total'];
const FENETRES = [
  { fenetre: 1100, page: 804, colonnes: TROIS },
  { fenetre: 1400, page: 1104, colonnes: CINQ },
  { fenetre: 1536, page: 1240, colonnes: CINQ },
];
// Une page montée, puis cinq preuves par fiche.
const PREUVES_DES_FICHES = 11;

// Le banc tel que la page le porte : lu DANS la page, par chaque fonction évaluée.
type Banc = { bancOptimizer: {
  scenario: (telephone: boolean) => Promise<[boolean, string][]>;
  scenarioFiche: (telephone: boolean, largeur: number | null, colonnes: readonly string[]) => Promise<[boolean, string][]>;
} };

async function verifier(telephone: boolean) {
  titre(`Tableau des stats en parties · les noms de colonnes centrés · ${telephone ? 'téléphone' : 'ordinateur'}`);
  const { browser, page } = await navigateurOptimizer(telephone, 'tests/rendu/tableau-stats-banc.tsx');
  try {
    const preuves = await page.evaluate((telephone) => (globalThis as unknown as Banc).bancOptimizer.scenario(telephone), telephone);
    ok(preuves.length === 3, `le tableau de la fenêtre « Dégâts réels » est mesuré (${preuves.length} preuves)`);
    for (const [condition, texte] of preuves) ok(condition, texte);
    if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/tableau-stats-${telephone ? 'telephone' : 'ordinateur'}.png`, fullPage: true, animations: 'disabled' });

    titre(`Tableau des stats en parties · les fiches du calculateur : centré, et rien ne bouge à la frappe ni au choix du lead · ${telephone ? 'téléphone' : 'ordinateur'}`);
    for (const { fenetre, page: largeur, colonnes } of telephone ? [{ fenetre: 390, page: null, colonnes: TROIS }] : FENETRES) {
      if (!telephone) await page.setViewportSize({ width: fenetre, height: 1400 });
      const fiches = await page.evaluate(([telephone, largeur, colonnes]) => (globalThis as unknown as Banc).bancOptimizer.scenarioFiche(telephone, largeur, colonnes),
        [telephone, largeur, colonnes] as const);
      ok(fiches.length === PREUVES_DES_FICHES, `fenêtre de ${fenetre} px : les deux fiches sont mesurées (${fiches.length} preuves)`);
      for (const [condition, texte] of fiches) ok(condition, `fenêtre de ${fenetre} px, ${texte}`);
      if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/tableau-stats-fiche-${fenetre}.png`, fullPage: true, animations: 'disabled' });
    }
  } finally { await browser.close(); }
}
export const testRenduTableauStats = () => verifier(false);
export const testRenduTelephoneTableauStats = () => verifier(true);
