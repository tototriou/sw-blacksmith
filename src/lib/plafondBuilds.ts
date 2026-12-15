// Le plafond de builds gardés par une recherche de runes, selon la mémoire de
// la machine — seulement dans l'application de bureau, la seule qui la lise
// (`memoireTotale`, src/lib/bureau.ts). Le site et le téléphone gardent
// `MAX_COLLECTED` (un million) : un navigateur ne dit pas sa mémoire, et un
// onglet que le système ferme n'a pas de reprise
// (docs/04-decisions/adr/plafond-de-builds.md).

import { MAX_COLLECTED, type SearchParams } from './runeBuildOptim';

// Ce que coûte un build gardé au pic, en octets : 443 au classeur avec
// « Vérifier toutes les combinaisons trouvées » (cache des notés plein), plus
// 120 par build reçu en bloc jusqu'à la fin de la construction de l'index
// (mesures de l'ADR, comptées par `byteLength` au million), arrondis vers le
// haut pour la croissance des colonnes.
export const OCTETS_PAR_BUILD = 600;
// La part de la mémoire de la machine que le classement peut prendre au
// plafond : le reste va au système, au reste de l'app (compte, moitiés de la
// recherche, écran) et aux autres programmes ouverts.
export const PART_DE_LA_MEMOIRE = 0.25;
// Au-delà, trier, filtrer ou vérifier tous les builds prendrait trop de temps
// à l'écran, quelle que soit la mémoire.
export const PLAFOND_BUREAU_MAX = 20_000_000;
const PAS = 1_000_000;

// `null` (site, téléphone, lecture en échec) : le plafond du site. Sinon,
// la part de la mémoire divisée par le coût d'un build, au million inférieur,
// jamais sous le plafond du site ni au-dessus de `PLAFOND_BUREAU_MAX`.
export function plafondDeBuilds(memoireTotale: number | null): number {
  if (memoireTotale === null || !Number.isFinite(memoireTotale) || memoireTotale <= 0) return MAX_COLLECTED;
  const parLaMemoire = Math.floor((memoireTotale * PART_DE_LA_MEMOIRE) / OCTETS_PAR_BUILD / PAS) * PAS;
  return Math.min(PLAFOND_BUREAU_MAX, Math.max(MAX_COLLECTED, parLaMemoire));
}

// Les paramètres d'une recherche, avec le plafond de la machine
// (`memoireTotale`, `null` hors du bureau). Un plafond déjà posé par
// l'appelant (mesure, diagnostic) reste le sien ; hors du bureau, les
// paramètres sont rendus tels quels, sans copie.
export function avecPlafondDeLaMachine(params: SearchParams, memoireTotale: number | null): SearchParams {
  if (memoireTotale === null || params.maxCollected !== undefined) return params;
  return { ...params, maxCollected: plafondDeBuilds(memoireTotale) };
}
