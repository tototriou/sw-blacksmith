import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import OptimizerDonjonSection from '../../src/components/outils/donjon/OptimizerDonjonSection';
import { CLE_OPTIMIZER_DONJON } from '../../src/hooks/useOptimizerDonjon';
import { saveLocal } from '../../src/hooks/usePersistence';
import { fr } from '../../src/i18n/fr';
import { mapBoxMonsters } from '../../src/lib/applyAccount';
import { ETAT_DONJON_PAR_DEFAUT, type EtatDonjon } from '../../src/lib/donjon/etat';
import { parseAccountBox, parseAccountInventory } from '../../src/lib/importAccount';
import type { Monster } from '../../src/types';
import compte from '../fixtures/compte-banc.json';

// La page de l'Optimizer de donjon, montée avec le compte du banc, le
// bestiaire, les vagues et les fiches de compétences du dépôt, puis TOUS ses
// contrôles touchés l'un après l'autre : aucun ne doit avoir bougé après le
// geste (optimizer-donjon-stabilite.test.ts).
//
// Les situations sont celles où un geste change la hauteur d'un bloc :
//  - l'équipe complète, conditions, niveaux des sorts et tours imposés dépliés ;
//  - une équipe à trous, où échanger deux places change la hauteur de chacune ;
//  - un combat simulé, dont le résultat arrive sous les boutons de lancement.

interface Situation {
  nom: string;
  etat: EtatDonjon;
  /** Simuler l'équipement porté avant de toucher le reste. */
  simuler: boolean;
  /** Le plus petit nombre de contrôles qu'un parcours complet touche. */
  attendus: number;
  /** … dont les listes de niveau des sorts : une par sort améliorable des monstres placés au départ. */
  niveaux: number;
}

// Les unités 106 à 110 du compte du banc : Frodo, Julie, Prilea, Luna, Deborah.
const EQUIPE = ['106', '107', '108', '109', '110'];
const OBJECTIFS: EtatDonjon['objectifs'] = {
  'geant-abysses-hard': [{ sansTourEnnemi: 'tous', auPlusTard: { allie: '107', tour: 2 } }, { sansTourEnnemi: 'tous' }, { sansTourEnnemi: 'tous' }, { sansTourEnnemi: 'cible' }],
};
const SITUATIONS: readonly Situation[] = [
  { nom: 'équipe complète', etat: { ...ETAT_DONJON_PAR_DEFAUT, equipe: EQUIPE, objectifs: OBJECTIFS }, simuler: false, attendus: 300, niveaux: 13 },
  { nom: 'équipe à trous', etat: { ...ETAT_DONJON_PAR_DEFAUT, equipe: ['106', null, '108', null, '110'] }, simuler: false, attendus: 300, niveaux: 7 },
  { nom: 'combat simulé', etat: { ...ETAT_DONJON_PAR_DEFAUT, equipe: EQUIPE, objectifs: OBJECTIFS, mode: 'aleatoire' }, simuler: true, attendus: 300, niveaux: 13 },
];

const CONTROLES = 'button, select, input';
// La recherche dure : elle ne se lance pas ici. La simulation se touche à part.
const HORS_PARCOURS = '[data-donjon-chercher], [data-donjon-simuler]';

const pause = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const image = () => new Promise((r) => requestAnimationFrame(() => r(null)));
const visible = (e: Element) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
// Une case à cocher est rendue hors de l'écran : c'est son libellé qu'on touche.
const repere = (e: HTMLElement) => e.closest('label') ?? e;
const place = (e: HTMLElement): [number, number] => {
  const r = repere(e).getBoundingClientRect();
  return [Math.round(r.left + window.scrollX), Math.round(r.top + window.scrollY)];
};
const nomDe = (e: HTMLElement) => (e.getAttribute('aria-label') ?? repere(e).textContent ?? e.getAttribute('placeholder') ?? '').trim().slice(0, 40);
// Ce qui distingue un contrôle d'un autre du même nom : sa place, sa vague, son tour, sa stat, son build.
const ou = (e: HTMLElement) => {
  const marques: string[] = [];
  for (let p: HTMLElement | null = e; p; p = p.parentElement) {
    for (const [cle, valeur] of Object.entries(p.dataset)) if (cle.startsWith('donjon')) marques.push(`${cle}=${valeur}`);
  }
  return marques.join(' ');
};
const signature = (e: HTMLElement) => `${e.tagName} ${nomDe(e)} · ${ou(e)}`;
// Changer un monstre de l'équipe change les lignes de toute la page : ces listes se touchent en dernier.
// ⚠️ La liste du monstre seulement : celles du niveau de ses sorts, dans la même place, se touchent
// à leur tour, sur le monstre de la situation.
const deLEquipe = (e: HTMLElement) => e.matches('[data-donjon-place] select') && !e.closest('[data-donjon-niveau]');

function controles(hote: HTMLElement): HTMLElement[] {
  return [...hote.querySelectorAll<HTMLElement>(CONTROLES)].filter((e) => visible(repere(e)) && !e.matches(HORS_PARCOURS) && !(e as HTMLButtonElement).disabled);
}

/** Le geste d'un joueur sur ce contrôle : un clic, un autre choix dans une liste, une valeur dans un champ. */
function toucher(e: HTMLElement) {
  if (e instanceof HTMLSelectElement) {
    e.selectedIndex = (e.selectedIndex + 1) % e.options.length;
    e.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (e instanceof HTMLInputElement && e.type !== 'checkbox') {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, '10');
    e.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    e.click();
  }
}

async function poser() {
  await image();
  await image();
  await pause(20);
}

/**
 * Touche chaque contrôle une fois, ceux qu'un geste fait apparaître compris
 * (un dépliant ouvert, un set choisi). Un contrôle que son propre geste
 * retire de la page n'a pas bougé : il n'est plus là.
 */
async function toucherTout(hote: HTMLElement, deplaces: string[]): Promise<{ touches: number; niveaux: string[] }> {
  // Un contrôle est touché une fois : lui (son libellé peut changer, « Réglages (1) »), et celui
  // qui le remplace sous le même nom quand son bloc est remonté (la grille des sets).
  const touchesDeja = new WeakSet<HTMLElement>();
  const vus = new Set<string>();
  let touches = 0;
  const niveaux: string[] = [];
  for (let garde = 0; garde < 1500; garde++) {
    const restants = controles(hote).filter((e) => !touchesDeja.has(e) && !vus.has(signature(e)));
    const controle = restants.find((e) => !deLEquipe(e)) ?? restants[0];
    if (!controle) break;
    const nom = signature(controle);
    touchesDeja.add(controle);
    vus.add(nom);
    const avant = place(controle);
    toucher(controle);
    await poser();
    touches++;
    if (controle.matches('[data-donjon-niveau] select')) niveaux.push(nom);
    if (!controle.isConnected || !visible(repere(controle))) continue;
    const apres = place(controle);
    if (apres[0] !== avant[0] || apres[1] !== avant[1]) deplaces.push(`${nom} (${apres[0] - avant[0]} px, ${apres[1] - avant[1]} px)`);
  }
  return { touches, niveaux };
}

// Les vagues et les fiches de compétences sont lues par le réseau : la page
// est prête quand les quatre vagues sont là et que son texte ne change plus.
async function pagePrete(hote: HTMLElement, complete: boolean): Promise<boolean> {
  let avant = '';
  let stable = 0;
  for (let i = 0; i < 100 && stable < 3; i++) {
    await pause();
    const texte = hote.textContent ?? '';
    const vagues = hote.querySelectorAll('[data-donjon-vague]').length === 4;
    const lancable = !complete || !hote.querySelector<HTMLButtonElement>('[data-donjon-simuler]')?.disabled;
    stable = vagues && lancable && texte === avant ? stable + 1 : 0;
    avant = texte;
  }
  return stable >= 3;
}

export async function scenario(telephone: boolean, largeur: number | null): Promise<[boolean, string][]> {
  const brut = await (await fetch('/data/monsters.json')).json();
  const monstres: Monster[] = Array.isArray(brut) ? brut : brut.monsters;
  const parCom2us = new Map(monstres.flatMap((m) => (m.com2usId != null ? [[m.com2usId, m] as const] : [])));
  const box = mapBoxMonsters(parseAccountBox(compte, fr).monsters, parCom2us);
  const inventaire = parseAccountInventory(compte, fr);
  const hote = document.getElementById('racine')!;
  // La page a la largeur que l'app lui laisse : 16 px de marge de chaque côté
  // au téléphone ; à l'ordinateur, ce qui reste à droite de la barre latérale.
  if (telephone) hote.className = 'px-4';
  if (largeur) hote.style.maxWidth = `${largeur}px`;

  const preuves: [boolean, string][] = [];
  for (const situation of SITUATIONS) {
    saveLocal(CLE_OPTIMIZER_DONJON, JSON.stringify(situation.etat));
    const racine = createRoot(hote);
    flushSync(() => racine.render(
      <OptimizerDonjonSection box={box} runes={inventaire.runes} artifacts={inventaire.artifacts} relics={inventaire.relics} allMonsters={monstres} />,
    ));
    const complete = situation.etat.equipe.every((cle) => cle !== null);
    const prete = await pagePrete(hote, complete);
    const places = situation.etat.equipe.filter((cle) => cle !== null).length;
    const choisis = [...hote.querySelectorAll<HTMLSelectElement>('[data-donjon-place] select')].filter((s) => s.value !== '').length;
    preuves.push([prete && choisis === places, `${situation.nom} : la page est montée avec ses ${places} monstres (${choisis} choisis)`]);

    const deplaces: string[] = [];
    if (situation.simuler) {
      const lancer = hote.querySelector<HTMLButtonElement>('[data-donjon-simuler]')!;
      const avant = place(lancer);
      lancer.click();
      await poser();
      const pendant = place(lancer);
      let resultat: Element | null = null;
      for (let i = 0; i < 200 && !resultat; i++) {
        await pause();
        resultat = hote.querySelector('[data-donjon-resultat]');
      }
      await poser();
      const apres = place(lancer);
      preuves.push([resultat !== null, `${situation.nom} : le combat est simulé et son résultat affiché`]);
      preuves.push([String(pendant) === String(avant) && String(apres) === String(avant),
        `${situation.nom} : le bouton de simulation ne bouge ni au lancement ni à l'arrivée du résultat (${avant} → ${pendant} → ${apres})`]);
    }
    const { touches, niveaux } = await toucherTout(hote, deplaces);
    preuves.push([touches >= situation.attendus, `${situation.nom} : les contrôles de la page sont touchés (${touches})`]);
    preuves.push([niveaux.length >= situation.niveaux, `${situation.nom} : … dont le niveau de chaque sort améliorable (${niveaux.length}${niveaux.length >= situation.niveaux ? '' : ` : ${niveaux.join(' ; ')}`})`]);
    preuves.push([deplaces.length === 0, `${situation.nom} : aucun contrôle ne bouge quand on le touche (${deplaces.slice(0, 6).join(' ; ') || 'aucun'})`]);
    racine.unmount();
    await pause();
  }
  return preuves;
}
