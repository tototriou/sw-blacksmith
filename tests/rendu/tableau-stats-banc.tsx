import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import SaisieAdversaire from '../../src/components/outils/SaisieAdversaire';
import { DEFAULT_DAMAGE_SETUP, type DamageSetup } from '../../src/lib/damage';
import { avecTotauxAdversaire } from '../../src/lib/saisieAdversaire';

// Le tableau des stats en parties (TableauStatsEnParties.tsx), monté là où
// l'app le montre, puis MESURÉ : le nom de chaque colonne est centré sur ce
// qu'il coiffe, rangée par rangée (tableau-stats.test.ts). Le rendu serveur ne
// mesure rien : un nom calé à gauche d'une colonne dont le champ est centré y
// passe inaperçu.

const image = () => new Promise((r) => requestAnimationFrame(() => r(null)));
const visible = (e: Element) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
const milieu = (r: DOMRect) => (r.left + r.right) / 2;
// Le texte d'un élément, et non sa boîte : c'est lui que l'œil aligne.
function texte(e: Element): DOMRect {
  const plage = document.createRange();
  plage.selectNodeContents(e);
  return plage.getBoundingClientRect();
}

/**
 * Les écarts de centrage d'un tableau, colonne par colonne : le texte de
 * l'en-tête contre le champ (son cadre entier) ou le nombre de chaque rangée.
 * Rend aussi les colonnes mesurées, pour qu'un tableau vide ne passe pas.
 */
export function ecartsDeCentrage(table: HTMLTableElement, tolerance = 1.5): { colonnes: string[]; ecarts: string[] } {
  const colonnes: string[] = [];
  const ecarts: string[] = [];
  for (const th of table.querySelectorAll<HTMLElement>('thead th[data-colonne]')) {
    if (!visible(th)) continue;
    const colonne = th.dataset.colonne!;
    colonnes.push(colonne);
    const attendu = milieu(texte(th));
    table.querySelectorAll<HTMLElement>(`tbody td[data-colonne="${colonne}"]`).forEach((td, rang) => {
      const champ = td.querySelector('input')?.parentElement;
      const recu = milieu(champ ? champ.getBoundingClientRect() : texte(td));
      if (Math.abs(recu - attendu) > tolerance) ecarts.push(`${colonne}, rangée ${rang + 1} : ${(recu - attendu).toFixed(1)} px`);
    });
  }
  return { colonnes, ecarts };
}

// L'adversaire de la fenêtre « Dégâts réels » : une base, des runes, un lead
// de PV et les compétences d'invocateur, pour que les cinq colonnes portent
// des nombres de longueurs différentes.
const ADVERSAIRE: DamageSetup = avecTotauxAdversaire({
  ...DEFAULT_DAMAGE_SETUP,
  enemyElement: 'wind',
  adversaire: {
    monstreId: null,
    base: { hp: 11040, def: 604, atk: 494, spd: 101 },
    runes: { hp: 12450, def: 350, atk: 8, spd: 62 },
    lead: { stat: 'HP', pct: 33 },
  },
});

export async function scenario(telephone: boolean): Promise<[boolean, string][]> {
  const hote = document.getElementById('racine')!;
  // La largeur du corps de la fenêtre « Dégâts réels » à chaque format.
  hote.className = telephone ? 'px-4' : 'p-4';
  if (!telephone) hote.style.maxWidth = '900px';
  const preuves: [boolean, string][] = [];

  const racine = createRoot(hote);
  flushSync(() => racine.render(
    <SaisieAdversaire setup={ADVERSAIRE} maj={() => {}} stats={['hp', 'def', 'atk', 'spd']} etroit={telephone} monstres={[]} />
  ));
  await image();
  await image();
  const table = hote.querySelector('table')!;
  const { colonnes, ecarts } = ecartsDeCentrage(table);
  const attendues = telephone ? ['base', 'runes', 'total'] : ['base', 'runes', 'lead', 'invocateur', 'total'];
  preuves.push([JSON.stringify(colonnes) === JSON.stringify(attendues), `« Dégâts réels » : les colonnes mesurées sont ${attendues.join(', ')} (${colonnes.join(', ')})`]);
  preuves.push([ecarts.length === 0, `« Dégâts réels » : chaque nom de colonne est centré sur son champ ou son nombre (${ecarts.slice(0, 4).join(' ; ') || 'aucun écart'})`]);
  preuves.push([table.scrollWidth <= hote.clientWidth, `« Dégâts réels » : le tableau tient dans sa place (${table.scrollWidth} px pour ${hote.clientWidth})`]);
  racine.unmount();
  return preuves;
}
