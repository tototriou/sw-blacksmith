// Les sections de la box (Mon compte) — calcul pur.
//
// ⚠️ **Ce qui compte d'abord, en tête** : les nat5 Lumière et Ténèbres de
// parchemin, les nat5, les nat4 Lumière et Ténèbres, les nat4, puis tout le
// reste. C'est l'ordre dans lequel on parcourt une box pour savoir ce qu'on a,
// et chaque section se voit d'un coup d'œil, sans page à tourner.
//
// La section ne fait que DÉCOUPER : à l'intérieur, les monstres gardent l'ordre
// reçu (élément puis tri choisi, `monsterSort.ts`).

import type { ElementKey, Monster } from '../types';
import { familleDe } from './monsterSort';

export type CleSection = 'nat5ld' | 'nat5' | 'nat4ld' | 'nat4' | 'reste';
export const ORDRE_SECTIONS: readonly CleSection[] = ['nat5ld', 'nat5', 'nat4ld', 'nat4', 'reste'];

// Les éléments que nomme l'en-tête d'une section : Lumière et Ténèbres pour
// les sections « LD », aucun pour les autres (un nat5 gratuit Lumière ou
// Ténèbres rejoint les nat5).
export const ELEMENTS_DE_SECTION: Record<CleSection, ElementKey[]> = {
  nat5ld: ['light', 'dark'],
  nat5: [],
  nat4ld: ['light', 'dark'],
  nat4: [],
  reste: [],
};

// ⚠️ **Les nat5 Lumière et Ténèbres GRATUITS** ne comptent pas dans leur section :
// elle ne porte que ceux qu'on n'obtient QUE par parchemin. Les gratuits vont
// dans les nat5.
//
// Une famille ET un élément (`famille × 100 + suffixe`, le chiffre des unités du
// suffixe dit l'élément : 4 Lumière, 5 Ténèbres) : la forme éveillée et sa 2A
// sont le même monstre.
//
// ⚠️ **Les deux faces d'une COLLABORATION** sont le même monstre : Altaïr est
// Frederic. La box garde la face au plus petit `com2usId` (`sansDoublonDeCollab`),
// souvent celle de la collab — d'où le test sur le jumeau aussi, sinon un Frederic
// acheté en pièces antiques s'afficherait en Altaïr parmi les nat5 de parchemin.
//
// Gratuits : les FUSIONS, les monstres de la boutique des PIÈCES ANTIQUES, ceux
// qu'un ÉVÉNEMENT de collab donne (Ryomen Sukuna), les homonculus (craft).
//
// ⚠️ Table CURÉE, pas un champ : SWARFARM donne bien la provenance d'un monstre
// (`source`), mais pas à ceux sortis ces dernières années (122 des 189 nat5
// Lumière/Ténèbres jouables n'en ont aucune), et jamais la boutique des pièces
// antiques. Les fusions viennent de sa liste de fusions (`/api/v2/fusions/`),
// les pièces antiques d'un guide de septembre 2024 — à compléter si la boutique
// a changé. Un monstre absent d'ici est supposé de parchemin.
const NAT5_LD_GRATUITS: ReadonlySet<string> = new Set([
  '192-5', // Veromos (Ifrit Ténèbres) — fusion
  '218-4', // Jeanne (Paladin Lumière) — fusion
  '289-5', // Gapsoo (Dokkaebi Lord Ténèbres) — fusion
  '192-4', // Elsharion (Ifrit Lumière) — pièces antiques
  '230-5', // Eirgar (Vampire Lord Ténèbres) — pièces antiques
  '278-4', // Frederic (Dual Blade Lumière, jumeau d'Altaïr) — pièces antiques
  '302-5', // Ryomen Sukuna (Ténèbres, jumeau de Hayato) — événement de la collab Jujutsu Kaisen (doigts de Sukuna)
  '10002-4', // Homonculus Support Lumière — craft
  '10002-5', // Homonculus Support Ténèbres — craft
]);
const gratuit = (id: number | null | undefined) => id != null && NAT5_LD_GRATUITS.has(`${familleDe(id)}-${id % 10}`);
export function estNat5LdGratuit(m: Pick<Monster, 'com2usId' | 'jumeauCollab'>): boolean {
  return gratuit(m.com2usId) || gratuit(m.jumeauCollab);
}

// ⚠️ La rareté NATURELLE (`naturalStars`), pas le grade (`stars`) : une 2A
// garde la section de sa rareté, un nat4 éveillé n'est pas un nat5. Une rareté
// inconnue va au reste, plutôt que d'être devinée ; un élément inconnu aussi.
export function sectionDe(m: Pick<Monster, 'naturalStars' | 'element' | 'com2usId' | 'jumeauCollab'>): CleSection {
  if (m.element === 'unknown') return 'reste';
  const ld = m.element === 'light' || m.element === 'dark';
  if (m.naturalStars === 5) return ld && !estNat5LdGratuit(m) ? 'nat5ld' : 'nat5';
  if (m.naturalStars === 4) return ld ? 'nat4ld' : 'nat4';
  return 'reste';
}

// Les sections non vides, dans l'ordre de `ORDRE_SECTIONS`, chacune dans
// l'ordre reçu.
export function enSections<T>(items: readonly T[], monstre: (x: T) => Pick<Monster, 'naturalStars' | 'element' | 'com2usId' | 'jumeauCollab'>): { cle: CleSection; items: T[] }[] {
  const par = new Map<CleSection, T[]>(ORDRE_SECTIONS.map((c) => [c, []]));
  for (const x of items) par.get(sectionDe(monstre(x)))!.push(x);
  return ORDRE_SECTIONS.map((cle) => ({ cle, items: par.get(cle)! })).filter((s) => s.items.length > 0);
}
