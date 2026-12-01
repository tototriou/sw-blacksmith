// Les CARTES du siège : où est chaque tour, et les chemins qui les relient. Relevé
// sur la carte du jeu, les données ne portent ni l'un ni l'autre. Un territoire se
// nomme par sa couleur, vue depuis ma guilde (la mienne est toujours « bleue », en
// bas à gauche). Deux cartes : la saison (trois guildes) et le tournoi (deux).

import type { CarteSiege, CouleurGuilde } from './siegeStatistiques';

export type NumeroTour = number | 'QG';
export interface PointCarte {
  x: number;
  y: number;
}

// Les dimensions de la carte. La hauteur est étirée par rapport au jeu : chaque
// tour porte ici sa minuterie et ses repères sans toucher sa voisine.
export const LARGEUR_CARTE = 1030;
const ETIREMENT = 1.4;
const MARGE_HAUTE = 66;
export const HAUTEUR_CARTE = 740;

// Les positions relevées. Le QG rouge est hors de la capture : placé au bout de ses
// trois chemins.
type Territoires = Partial<Record<CouleurGuilde, Partial<Record<NumeroTour, [number, number]>>>>;
const SAISON: Territoires = {
  bleue: {
    QG: [122, 415], 1: [91, 293], 2: [216, 354], 3: [301, 438], 4: [275, 281], 5: [352, 345], 6: [148, 210],
    7: [259, 197], 8: [355, 216], 9: [455, 240], 10: [467, 316], 11: [499, 391], 12: [428, 443],
  },
  rouge: {
    QG: [528, -8], 1: [677, 56], 2: [538, 64], 3: [373, 56], 4: [608, 108], 5: [459, 92], 6: [828, 123],
    7: [740, 144], 8: [642, 169], 9: [531, 180], 10: [424, 163], 11: [338, 138], 12: [240, 121],
  },
  jaune: {
    QG: [935, 415], 1: [970, 293], 2: [842, 354], 3: [744, 429], 4: [702, 321], 5: [806, 290], 6: [578, 443],
    7: [621, 380], 8: [578, 319], 9: [598, 245], 10: [704, 220], 11: [809, 205], 12: [919, 203],
  },
};

// Le tournoi, symétrique par demi-tour : le rouge est le bleu retourné. Ces
// positions sont déjà dans les dimensions de la carte.
const TOURNOI: Territoires = {
  bleue: {
    QG: [95, 624], 1: [111, 452], 2: [243, 550], 3: [357, 673], 4: [177, 293], 5: [292, 391], 6: [374, 477],
    7: [473, 588], 8: [571, 686], 9: [423, 342], 10: [539, 440], 11: [638, 563], 12: [769, 526],
  },
  rouge: {
    QG: [933, 83], 1: [933, 267], 2: [802, 182], 3: [687, 83], 4: [933, 452], 5: [818, 367], 6: [736, 280],
    7: [638, 193], 8: [539, 108], 9: [655, 378], 10: [571, 293], 11: [473, 206], 12: [342, 244],
  },
};

export function pointDeTour(carte: CarteSiege, territoire: CouleurGuilde, numero: NumeroTour | null): PointCarte | null {
  const p = numero === null ? undefined : (carte === 'saison' ? SAISON : TOURNOI)[territoire]?.[numero];
  if (!p) return null;
  return { x: p[0], y: carte === 'saison' ? Math.round(p[1] * ETIREMENT + MARGE_HAUTE) : p[1] };
}

type Bout = `${'B' | 'R' | 'J'}${number | 'QG'}`;
// Les chemins d'un territoire du tournoi (les deux ont les mêmes), puis ceux de
// l'un à l'autre.
const INTERNES_TOURNOI: [NumeroTour, NumeroTour][] = [
  ['QG', 1], ['QG', 2], ['QG', 3], [1, 2], [1, 4], [1, 5], [2, 3], [2, 5], [2, 6], [2, 7], [3, 7], [3, 8], [4, 5], [5, 6], [5, 9],
  [6, 7], [6, 9], [7, 8], [7, 10], [8, 10], [8, 11], [9, 10], [10, 11], [10, 12], [11, 12],
];
const CHEMINS_TOURNOI: [Bout, Bout][] = [
  ...INTERNES_TOURNOI.flatMap(([a, b]): [Bout, Bout][] => [[`B${a}`, `B${b}`], [`R${a}`, `R${b}`]]),
  ['B4', 'R12'], ['B5', 'R12'], ['B9', 'R12'], ['B9', 'R10'], ['B10', 'R9'], ['B12', 'R9'], ['B12', 'R4'], ['B12', 'R5'],
];
// Ceux de la saison, une fois chacun : B le territoire bleu, R le rouge, J le jaune.
const CHEMINS_SAISON: [Bout, Bout][] = [
  ['BQG', 'B1'], ['BQG', 'B2'], ['BQG', 'B3'], ['B1', 'B2'], ['B1', 'B4'], ['B1', 'B6'], ['B2', 'B3'], ['B2', 'B4'], ['B2', 'B5'],
  ['B3', 'B5'], ['B3', 'B12'], ['B4', 'B5'], ['B4', 'B7'], ['B4', 'B8'], ['B4', 'B9'], ['B5', 'B9'], ['B5', 'B10'], ['B5', 'B11'],
  ['B6', 'B7'], ['B7', 'B8'], ['B8', 'B9'], ['B9', 'B10'], ['B10', 'B11'], ['B11', 'B12'],
  ['RQG', 'R1'], ['RQG', 'R2'], ['RQG', 'R3'], ['R1', 'R2'], ['R1', 'R4'], ['R1', 'R6'], ['R2', 'R3'], ['R2', 'R4'], ['R2', 'R5'],
  ['R3', 'R5'], ['R3', 'R12'], ['R4', 'R5'], ['R4', 'R7'], ['R4', 'R8'], ['R4', 'R9'], ['R5', 'R9'], ['R5', 'R10'], ['R5', 'R11'],
  ['R6', 'R7'], ['R7', 'R8'], ['R8', 'R9'], ['R9', 'R10'], ['R10', 'R11'], ['R11', 'R12'],
  ['JQG', 'J1'], ['JQG', 'J2'], ['JQG', 'J3'], ['J1', 'J2'], ['J1', 'J5'], ['J1', 'J12'], ['J2', 'J3'], ['J2', 'J4'], ['J2', 'J5'],
  ['J3', 'J4'], ['J3', 'J6'], ['J4', 'J5'], ['J4', 'J7'], ['J4', 'J8'], ['J4', 'J9'], ['J5', 'J9'], ['J5', 'J10'], ['J5', 'J11'],
  ['J6', 'J7'], ['J7', 'J8'], ['J8', 'J9'], ['J9', 'J10'], ['J10', 'J11'], ['J11', 'J12'],
  // D'un territoire à l'autre.
  ['B6', 'R12'], ['B7', 'R11'], ['B8', 'R10'], ['B9', 'R9'], ['B9', 'J9'], ['B10', 'J8'], ['B11', 'J7'], ['B12', 'J6'],
  ['R6', 'J12'], ['R7', 'J11'], ['R8', 'J10'], ['R9', 'J9'],
];
const TERRITOIRE: Record<string, CouleurGuilde> = { B: 'bleue', R: 'rouge', J: 'jaune' };
const pointDeBout = (carte: CarteSiege, b: Bout): PointCarte => pointDeTour(carte, TERRITOIRE[b[0]], b.slice(1) === 'QG' ? 'QG' : Number(b.slice(1)))!;

// Les mêmes, de tour à tour.
export interface BoutDeChemin {
  couleur: CouleurGuilde;
  numero: NumeroTour;
}
const tourDeBout = (b: Bout): BoutDeChemin => ({ couleur: TERRITOIRE[b[0]], numero: b.slice(1) === 'QG' ? 'QG' : Number(b.slice(1)) });
export const cheminsDesTours = (carte: CarteSiege): [BoutDeChemin, BoutDeChemin][] =>
  (carte === 'saison' ? CHEMINS_SAISON : CHEMINS_TOURNOI).map(([a, b]) => [tourDeBout(a), tourDeBout(b)]);

export const cheminsDeLaCarte = (carte: CarteSiege): [PointCarte, PointCarte][] =>
  (carte === 'saison' ? CHEMINS_SAISON : CHEMINS_TOURNOI).map(([a, b]) => [pointDeBout(carte, a), pointDeBout(carte, b)]);
