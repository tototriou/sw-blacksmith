// L'ORDRE DE TOUR d'un deck recommandé : qui joue premier, deuxième, troisième, sans
// vitesse à atteindre (docs/02-app/siege/feat-recommandations/consignes.md).
// ⚠️ **Jamais confronté au compte** : un bonus de barre d'attaque fait jouer un monstre
// plus lent avant un plus rapide, la VIT de fiche ne dit pas l'ordre.

import type { RecoSlot } from '../types';

export const TOURS = [1, 2, 3] as const;

// Un tour relu d'un fichier ou du stockage : 1, 2 ou 3, rien d'autre.
export const tourValide = (v: unknown): number | undefined => TOURS.find((t) => t === v);

const avecTour = ({ tour: _avant, ...slot }: RecoSlot, tour: number | undefined): RecoSlot => (tour === undefined ? slot : { ...slot, tour });

// Donne son tour à un monstre (`null` : aucun). Celui qui l'avait prend le sien en échange.
export function poserTour(slots: readonly RecoSlot[], idx: number, tour: number | null): RecoSlot[] {
  const nouveau = tourValide(tour);
  const avant = slots[idx]?.tour;
  return slots.map((s, i) => (i === idx ? avecTour(s, nouveau) : nouveau !== undefined && s.tour === nouveau ? avecTour(s, avant) : s));
}

// Des emplacements relus : un tour ne vaut qu'une fois, et seulement pour un monstre.
export function toursUniques(slots: readonly RecoSlot[]): RecoSlot[] {
  const pris = new Set<number>();
  return slots.map((s) => {
    if (s.tour === undefined) return s;
    if (s.com2usId === null || pris.has(s.tour)) return avecTour(s, undefined);
    pris.add(s.tour);
    return s;
  });
}

// Les emplacements qui ont un tour, du premier à jouer au dernier.
export const ordreDeTour = (slots: readonly RecoSlot[]): { idx: number; tour: number }[] =>
  slots.flatMap((s, idx) => (s.tour === undefined || s.com2usId === null ? [] : [{ idx, tour: s.tour }])).sort((a, b) => a.tour - b.tour);
