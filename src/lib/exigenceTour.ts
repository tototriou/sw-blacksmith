// Ce que l'ordre de tour et le tick d'un membre demandent à la RECHERCHE : une
// plage de VIT de fiche, posée dans l'exigence envoyée au moteur.
//
// Spec : docs/02-app/optimizer/feat-ordre-et-tick.md. PUR. ⚠️ Un membre attaché à
// un speed tune ne passe pas ici : son tick resserre la zone du plan
// (`useSpeedTuneMembre`), qui donne seule la VIT de fiche.
//
// ⚠️ **La plage remplace « VIT min » dès qu'elle a un bas** : le champ n'est plus
// montré. La valeur saisie reste gardée ; elle ne compte que si elle RELÈVE le
// minimum sans sortir de la plage (une recommandation à 295 au tick 5), et
// l'encart la montre avec de quoi la retirer.

import type { BuildRequirement } from './runeBuildOptim';
import { plageDeFicheCommune, plageLibre, plageVide, type Plage } from './ordreEtTick';
import type { TourMembre } from './toursOptimizer';

export type ConflitVitesse = { type: 'max' | 'min'; saisi: number; limite: number };

export interface ExigenceTour {
  // La VIT de fiche cherchée, la saisie de l'utilisateur comprise.
  fiche: Plage;
  // La VIT min saisie qui relève le minimum ; `null` : elle ne compte pas.
  minimumSaisi: number | null;
  // Un champ des conditions sort de la plage : la recherche ne part pas.
  conflit: ConflitVitesse | null;
  requirement: BuildRequirement;
}

export type EtatExigenceTour =
  // Aucun réglage n'agit sur ce membre.
  | { etat: 'libre' }
  // Le kit du monstre charge : la recherche attend.
  | { etat: 'kits' }
  // Aucune vitesse ne convient : la recherche ne part pas.
  | { etat: 'vide' }
  | ({ etat: 'prete' } & ExigenceTour);

const saisie = (v: number | undefined): number | null => (v != null && v > 0 ? v : null);

export function exigenceDuTour(m: Pick<TourMembre, 'plages' | 'decalage'> | null, requirement: BuildRequirement, etatsSwift: readonly boolean[]): EtatExigenceTour {
  if (!m || plageLibre(m.plages.commune)) return { etat: 'libre' };
  if (m.plages.vide) return { etat: 'vide' };
  if (!m.decalage) return { etat: 'kits' };
  const plage = plageDeFicheCommune(m.plages.commune, m.decalage, etatsSwift);
  // Une vitesse unique de combat peut n'être celle d'aucun build valable dans
  // les deux états de Rapidité.
  if (plageVide(plage)) return { etat: 'vide' };
  const minSaisi = saisie(requirement.minStats.spd), maxSaisi = saisie(requirement.maxStats?.spd);
  const minimumSaisi = plage.min !== null && minSaisi !== null && minSaisi > plage.min && (plage.max === null || minSaisi <= plage.max) ? minSaisi : null;
  const min = plage.min === null ? minSaisi : minimumSaisi ?? plage.min;
  const max = plage.max === null ? maxSaisi : Math.min(plage.max, maxSaisi ?? plage.max);
  const conflit: ConflitVitesse | null = min === null || max === null || min <= max ? null
    // Le champ « VIT min » n'est montré que si la plage n'a pas de bas.
    : plage.min === null && plage.max !== null && min > plage.max ? { type: 'min', saisi: min, limite: plage.max }
      : { type: 'max', saisi: maxSaisi!, limite: min };
  const { spd: _min, ...minStats } = requirement.minStats;
  const { spd: _max, ...maxStats } = requirement.maxStats ?? {};
  return { etat: 'prete', fiche: { min, max }, minimumSaisi, conflit, requirement: {
    ...requirement,
    minStats: min === null ? minStats : { ...minStats, spd: min },
    maxStats: max === null ? maxStats : { ...maxStats, spd: max },
  } };
}
