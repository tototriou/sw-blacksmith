import type { ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import SaisieAdversaire from '../../src/components/outils/SaisieAdversaire';
import CalculateurSection from '../../src/components/outils/calculateur/CalculateurSection';
import { CLE_CALCULATEUR_DEGATS } from '../../src/hooks/useCalculateurDegats';
import { saveLocal } from '../../src/hooks/usePersistence';
import { ETAT_CALCULATEUR_INITIAL, avecSaisie, ficheDeLEspece, type EtatCalculateur } from '../../src/lib/calculateurFiche';
import { DEFAULT_DAMAGE_SETUP, type DamageSetup } from '../../src/lib/damage';
import { avecTotauxAdversaire } from '../../src/lib/saisieAdversaire';
import type { Monster } from '../../src/types';
import { pagePrete } from './calculateur-stabilite-banc';

// Le tableau des stats en parties (TableauStatsEnParties.tsx), monté là où
// l'app le montre, puis MESURÉ (tableau-stats.test.ts) : le nom de chaque
// colonne est centré sur ce qu'il coiffe, rangée par rangée ; dans la fiche du
// Calculateur de dégâts, taper une valeur ou choisir un lead ne déplace ni les
// champs ni le menu du lead. Le rendu serveur ne mesure rien : un nom calé à
// gauche d'une colonne dont le champ est centré, ou une colonne qui s'élargit
// avec son nombre, y passent inaperçus.

const image = () => new Promise((r) => requestAnimationFrame(() => r(null)));
const pause = (ms = 80) => new Promise((r) => setTimeout(r, ms));

// Ce qu'un scénario a monté reste à l'écran jusqu'au suivant : une capture
// prise après lui montre ce qui vient d'être mesuré.
let montee: Root | null = null;
async function demonter() {
  if (!montee) return;
  montee.unmount();
  montee = null;
  await pause();
}
function monter(hote: HTMLElement, element: ReactElement) {
  const racine = createRoot(hote);
  montee = racine;
  flushSync(() => racine.render(element));
}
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
  await demonter();
  const hote = document.getElementById('racine')!;
  // La largeur du corps de la fenêtre « Dégâts réels » à chaque format.
  hote.className = telephone ? 'px-4' : 'p-4';
  if (!telephone) hote.style.maxWidth = '900px';
  const preuves: [boolean, string][] = [];

  monter(hote, <SaisieAdversaire setup={ADVERSAIRE} maj={() => {}} stats={['hp', 'def', 'atk', 'spd']} etroit={telephone} monstres={[]} />);
  await image();
  await image();
  const table = hote.querySelector('table')!;
  const { colonnes, ecarts } = ecartsDeCentrage(table);
  const attendues = telephone ? ['base', 'runes', 'total'] : ['base', 'runes', 'lead', 'invocateur', 'total'];
  preuves.push([JSON.stringify(colonnes) === JSON.stringify(attendues), `« Dégâts réels » : les colonnes mesurées sont ${attendues.join(', ')} (${colonnes.join(', ')})`]);
  preuves.push([ecarts.length === 0, `« Dégâts réels » : chaque nom de colonne est centré sur son champ ou son nombre (${ecarts.slice(0, 4).join(' ; ') || 'aucun écart'})`]);
  preuves.push([table.scrollWidth <= hote.clientWidth, `« Dégâts réels » : le tableau tient dans sa place (${table.scrollWidth} px pour ${hote.clientWidth})`]);
  return preuves;
}

const LUSHEN = 13413;
const FLYING_CARDS = 4703;
const XING_ZHE = 16813;

// Une valeur écrite comme par une frappe ou un choix : React relit la valeur
// native du champ ou du menu.
function ecrire(cible: HTMLInputElement | HTMLSelectElement, valeur: string) {
  const menu = cible instanceof HTMLSelectElement;
  Object.getOwnPropertyDescriptor(menu ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(cible, valeur);
  cible.dispatchEvent(new Event(menu ? 'change' : 'input', { bubbles: true }));
}

// Le tableau d'une fiche du calculateur : ses colonnes, leur centrage, puis ce
// qui bouge quand on y tape 99 999 de PV (le total passe à six chiffres) et
// qu'on choisit chaque lead du menu (sa part entre dans une colonne vide).
async function mesurerFiche(nom: string, fiche: HTMLElement, attendues: readonly string[], preuves: [boolean, string][]) {
  const table = fiche.querySelector<HTMLTableElement>('[data-stats-fiche] table')!;
  const { colonnes, ecarts } = ecartsDeCentrage(table);
  preuves.push([JSON.stringify(colonnes) === JSON.stringify(attendues), `${nom} : les colonnes mesurées sont ${attendues.join(', ')} (${colonnes.join(', ')})`]);
  preuves.push([ecarts.length === 0, `${nom} : chaque nom de colonne est centré sur son champ ou son nombre (${ecarts.slice(0, 4).join(' ; ') || 'aucun écart'})`]);
  const place = table.parentElement!.clientWidth;
  preuves.push([table.scrollWidth <= place, `${nom} : le tableau tient dans sa place (${table.scrollWidth} px pour ${place})`]);

  const menu = () => fiche.querySelector<HTMLSelectElement>('[data-lead-fiche] select')!;
  const reperes = () => [...table.querySelectorAll<HTMLElement>('input'), menu()];
  const lieu = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left + window.scrollX, y: r.top + window.scrollY }; };
  const depart = reperes().map(lieu);
  const bouges: string[] = [];
  const comparer = (geste: string) => reperes().forEach((e, i) => {
    const { x, y } = lieu(e);
    const dx = x - depart[i].x;
    const dy = y - depart[i].y;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) bouges.push(`${geste}, ${e.getAttribute('aria-label')} : ${dx.toFixed(1)} px ; ${dy.toFixed(1)} px`);
  });
  const totalPv = () => table.querySelector('[data-stat-fiche="hp"] td[data-colonne="total"]')?.textContent ?? '';
  const totaux = [totalPv()];
  ecrire(table.querySelector<HTMLInputElement>('[data-stat-fiche="hp"] input')!, '99999');
  await image();
  await image();
  totaux.push(totalPv());
  comparer('99 999 de PV');
  const leads = [...menu().options].map((o) => o.value).filter(Boolean);
  for (const lead of leads) {
    ecrire(menu(), lead);
    await image();
    await image();
    if (lead === 'HP') totaux.push(totalPv());
    comparer(`lead ${lead}`);
  }
  preuves.push([leads.length >= 4 && new Set(totaux).size === 3,
    `${nom} : la frappe et le lead PV changent le total des PV (${totaux.join(' ; ')}), ${leads.length} leads essayés`]);
  preuves.push([bouges.length === 0, `${nom} : ni les champs ni le menu du lead ne bougent (${bouges.slice(0, 3).join(' | ') || 'aucun'})`]);
}

/**
 * Les deux fiches du Calculateur de dégâts dans sa page : Lushen frappe Xing
 * Zhe. `largeur` est celle que l'app laisse à la page à l'ordinateur ;
 * `colonnes`, celles que le tableau doit montrer à cette largeur.
 */
export async function scenarioFiche(telephone: boolean, largeur: number | null, colonnes: readonly string[]): Promise<[boolean, string][]> {
  await demonter();
  const brut = await (await fetch('/data/monsters.json')).json();
  const monstres: Monster[] = Array.isArray(brut) ? brut : brut.monsters;
  const espece = (com2usId: number) => String(monstres.find((m) => m.com2usId === com2usId)?.id ?? '');
  const hote = document.getElementById('racine')!;
  hote.className = telephone ? 'px-4' : '';
  hote.style.maxWidth = largeur ? `${largeur}px` : '';
  const etat: EtatCalculateur = {
    ...ETAT_CALCULATEUR_INITIAL,
    attaquant: avecSaisie(ficheDeLEspece(espece(LUSHEN)), { bonus: { hp: 12345, atk: 1900, spd: 62, cr: 70, cd: 140 } }),
    defenseur: avecSaisie(ficheDeLEspece(espece(XING_ZHE)), { bonus: { hp: 9000, def: 500 } }),
    reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: FLYING_CARDS },
  };
  saveLocal(CLE_CALCULATEUR_DEGATS, JSON.stringify(etat));
  monter(hote, <CalculateurSection allMonsters={monstres} runes={[]} artifacts={[]} relics={[]} />);
  const preuves: [boolean, string][] = [[await pagePrete(hote), 'la page du calculateur est montée']];
  for (const [rang, role] of (['attaquant', 'defenseur'] as const).entries()) {
    // Au téléphone, une fiche à la fois : son onglet l'ouvre.
    if (telephone) {
      document.querySelectorAll<HTMLElement>('[role="tab"]')[rang]?.click();
      await pause();
    }
    const fiche = document.querySelector<HTMLElement>(`[data-fiche="${role}"]`);
    if (!fiche) preuves.push([false, `la fiche « ${role} » est absente`]);
    else await mesurerFiche(`fiche ${role}`, fiche, colonnes, preuves);
  }
  return preuves;
}
