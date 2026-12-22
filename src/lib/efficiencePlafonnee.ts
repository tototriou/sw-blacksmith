// Efficience plafonnée (réglage avancé « Plafonner l'efficience » de
// l'Optimizer) : la mesure d'un build (efficience ou Score SW, somme des six
// runes) ne compte plus ce qu'une stat apporte au-delà du seuil où elle cesse
// de servir en jeu.
//
// - Taux Crit et RES : plafonnés à 100 % par le jeu.
// - Précision : plafonnée à 100 % par le jeu, mais tout monstre a au moins
//   15 % de RES, et la chance de résister vaut au moins `RES − PRÉ`, plancher
//   15 % : au-delà de 85 %, la PRÉ ne change plus rien.
//
// ⚠️ **Une retenue, jamais une note recalculée.** La mesure plafonnée vaut la
// mesure des runes MOINS une retenue positive : elle ne dépasse jamais la
// mesure brute, si bien que toute borne de la mesure brute (`bornesDeNote`
// d'Efficience, potentiel des compartiments) reste une borne de la mesure
// plafonnée.
//
// ⚠️ **Le total jugé est celui de la fiche** (`computeStats` : base, runes,
// sets), celui des colonnes de résultats, **plus le lead** choisi dans « État
// de mon monstre » (Taux Crit, RES ou Précision, en points : un lead de 41 %
// de Précision ne laisse que 44 points utiles aux runes ; règle
// de l'utilisateur). Ni artéfact ni relique n'ont de principale Taux
// Crit, RES ou PRÉ (`ARTIFACT_MAIN`, `RELIC_MAIN`) : la résolution de
// l'équipement ne change donc pas la retenue, qui ne lit que les runes du
// build, la base du monstre et ce lead, figé dans la recherche
// (`PlafondEfficience`).
//
// ⚠️ **Les auras Tolerance et Accuracy comptent aussi** (règle de
// l'utilisateur), comme pour les conditions RES/PRÉ (`totalCondition`,
// runeBuildOptim.ts) et sous le même interrupteur (`compterAurasResPre`) :
// +10 points par activation, celles d'« État de mon monstre »
// (`pointsAuraResPre`, figées dans la recherche) et celles des propres sets
// du build (`aurasPropresDesRunes`, relues sur ses six runes).
// Aucune autre aura d'équipe, aucune compétence d'invocateur.
//
// ⚠️ **Barème** : les points en trop valent ce qu'ils vaudraient en sous-stat
// (TC /30, RES et PRÉ /40, même table que la mesure), et la retenue d'une stat
// ne dépasse jamais ce que les six runes lui donnent dans la mesure (une base
// ou un set qui dépasse seul le seuil ne retire rien de plus).
import type { RuneDetail } from '../types';
import { MAINSTAT_MAX, SCORE_MAX, SUBSTAT_MAX, type StatKey } from './effects';
import type { OptimMetric } from './runeOptim';
import { POINTS_RES_PRE_PAR_AURA, aurasPropresDesRunes, pointsAuraResPre, pointsAuraResPrePropres, resolvedLeaderSkill, type DamageSetup, type LeaderSkillStat } from './damage';

/** Une stat plafonnée. */
export type StatPlafonnee = 'cr' | 'res' | 'acc';

/**
 * Le réglage tel que la recherche le porte (`SearchParams.plafondEfficience`) :
 * présent = plafond actif. `lead` : les points que le lead ajoute à chaque
 * stat plafonnée, figés au lancement comme le reste de la recherche.
 */
export interface PlafondEfficience {
  readonly lead: Readonly<Record<StatPlafonnee, number>>;
  /**
   * Les points RES/PRÉ des auras Tolerance et Accuracy d'« État de mon
   * monstre » (`pointsAuraResPre`) ; `null` quand les auras RES/PRÉ ne
   * comptent pas (`compterAurasResPre` éteint) : ni externes ni propres.
   */
  readonly auras: Readonly<{ res: number; acc: number }> | null;
}

const STAT_DU_LEAD: Partial<Record<LeaderSkillStat, StatPlafonnee>> = { 'Critical Rate': 'cr', Resistance: 'res', Accuracy: 'acc' };

/**
 * Le SEUL producteur de `SearchParams.plafondEfficience`, pour l'écran
 * (`handleSearch`) comme pour le CLI (`recipeToSearchParams`) : `undefined`
 * réglage éteint ; sinon le lead de `setup` (`resolvedLeaderSkill`) compté sur
 * sa stat s'il est de Taux Crit, de RES ou de Précision, zéro ailleurs, et,
 * `compterAuras` actif, les auras RES/PRÉ externes de `setup`.
 */
export function plafondEfficienceDe(actif: boolean, setup: DamageSetup, compterAuras: boolean): PlafondEfficience | undefined {
  if (!actif) return undefined;
  const lead = { cr: 0, res: 0, acc: 0 };
  const choisi = resolvedLeaderSkill(setup);
  const stat = choisi ? STAT_DU_LEAD[choisi.stat] : undefined;
  if (choisi && stat && Number.isFinite(choisi.pct) && choisi.pct > 0) lead[stat] = choisi.pct;
  return { lead, auras: compterAuras ? pointsAuraResPre(setup, true) : null };
}

/** Le plus que les sets propres d'un build ajoutent à RES ou à PRÉ : trois sets de deux pièces. */
const AURAS_PROPRES_AU_PLUS = 3 * POINTS_RES_PRE_PAR_AURA;

/**
 * Vrai si une stat plafonnée PEUT dépasser son seuil, sans relire les sets du
 * build : total de la fiche, plus le lead, plus les auras externes, plus le
 * plus que les auras propres peuvent ajouter. Faux : la retenue est nulle,
 * et la mesure plafonnée vaut la brute au bit près (`somme - 0`). Sert de
 * sortie rapide à `retenueDesLignes` et au noyau typé, l'appariement jugeant
 * des millions de builds.
 */
export function peutDepasser(plafond: PlafondEfficience, cr: number, res: number, acc: number): boolean {
  const auras = plafond.auras;
  const propres = auras ? AURAS_PROPRES_AU_PLUS : 0;
  return cr + plafond.lead.cr > 100
    || res + plafond.lead.res + (auras ? auras.res : 0) + propres > 100
    || acc + plafond.lead.acc + (auras ? auras.acc : 0) + propres > 85;
}

/**
 * Ce que le plafond ajoute au total de la fiche de chaque stat plafonnée :
 * le lead, plus les auras RES/PRÉ externes et propres au build quand elles
 * comptent. Le seul calcul de ce supplément, pour `retenueDesLignes` comme
 * pour le noyau typé (`ValidationTypee.effTotal`), d'où une même mesure au
 * bit près.
 */
export function supplementDuPlafond(plafond: PlafondEfficience, runes: readonly { set: string }[]): Record<StatPlafonnee, number> {
  if (!plafond.auras) return { cr: plafond.lead.cr, res: plafond.lead.res, acc: plafond.lead.acc };
  // Sans deux runes Tolerance ou deux Accuracy (Intangible comptée), aucune
  // activation propre : `activeSets` n'est relu que si l'une peut exister.
  let tolerance = 0, accuracy = 0;
  for (const r of runes) {
    if (r.set === 'tolerance' || r.set === 'intangible') tolerance++;
    if (r.set === 'accuracy' || r.set === 'intangible') accuracy++;
  }
  const propres = tolerance >= 2 || accuracy >= 2 ? pointsAuraResPrePropres(aurasPropresDesRunes(runes)) : { res: 0, acc: 0 };
  return {
    cr: plafond.lead.cr,
    res: plafond.lead.res + plafond.auras.res + propres.res,
    acc: plafond.lead.acc + plafond.auras.acc + propres.acc,
  };
}

/** Les stats plafonnées, leur code d'effet de rune et leur seuil (en points de %). */
export const PLAFONDS_EFFICIENCE: readonly { key: StatPlafonnee; code: number; plafond: number }[] = [
  { key: 'cr', code: 9, plafond: 100 },
  { key: 'res', code: 11, plafond: 100 },
  { key: 'acc', code: 12, plafond: 85 },
];

const echelle = (ratio: number, metric: OptimMetric): number => (metric === 'eff' ? (ratio / 2.8) * 100 : ratio * 100);

/**
 * Ce qu'une rune donne à une stat plafonnée, en ratio de sa table (avant
 * l'échelle de la mesure). L'efficience compte la principale (plafonnée à son
 * maximum) ; le Score SW, comme le jeu, ne la compte pas.
 */
export function ratioDeLaRune(r: RuneDetail, code: number, metric: OptimMetric): number {
  const table = metric === 'eff' ? SUBSTAT_MAX : SCORE_MAX;
  let ratio = 0;
  if (metric === 'eff' && r.main.code === code) ratio += Math.min(r.main.value / MAINSTAT_MAX[code], 1);
  if (r.innate?.code === code) ratio += r.innate.value / table[code];
  for (const s of r.subs) if (s.code === code) ratio += s.value / table[code];
  return ratio;
}

/**
 * La retenue d'une stat plafonnée : `exces` points au-delà du seuil, au
 * barème d'une sous-stat, jamais plus que `ratio` (la somme des
 * `ratioDeLaRune` des six runes, dans leur ordre). Le noyau typé l'appelle
 * avec ses ratios précalculés, `retenueDePlafond` avec ceux des runes : même
 * expression, même valeur au bit près.
 */
export function retenueDeLaStat(exces: number, code: number, ratio: number, metric: OptimMetric): number {
  const table = metric === 'eff' ? SUBSTAT_MAX : SCORE_MAX;
  return Math.min(echelle(exces / table[code], metric), echelle(ratio, metric));
}

/**
 * La retenue de plafond d'un build : pour chaque stat plafonnée, les points
 * de son total au-delà du seuil, au barème d'une sous-stat, bornés par ce que
 * les runes lui donnent. Toujours ≥ 0. `total` : le total jugé d'une stat
 * (fiche, plus `supplementDuPlafond`).
 */
export function retenueDePlafond(runes: readonly RuneDetail[], total: (key: StatKey) => number, metric: OptimMetric): number {
  let retenue = 0;
  for (const { key, code, plafond } of PLAFONDS_EFFICIENCE) {
    const exces = total(key) - plafond;
    if (!(exces > 0)) continue;
    let ratio = 0;
    for (const r of runes) ratio += ratioDeLaRune(r, code, metric);
    retenue += retenueDeLaStat(exces, code, ratio, metric);
  }
  return retenue;
}

/** `retenueDePlafond` sur les lignes d'une fiche (`computeStats`, `BuildCandidate.stats`), lead et auras RES/PRÉ compris. */
export function retenueDesLignes(runes: readonly RuneDetail[], lignes: readonly { key: StatKey; total: number }[], metric: OptimMetric,
  plafond: PlafondEfficience): number {
  const total = (key: StatPlafonnee) => lignes.find((l) => l.key === key)?.total ?? 0;
  if (!peutDepasser(plafond, total('cr'), total('res'), total('acc'))) return 0;
  const supplement = supplementDuPlafond(plafond, runes);
  return retenueDePlafond(runes, (key) => (lignes.find((l) => l.key === key)?.total ?? 0) + (supplement[key as StatPlafonnee] ?? 0), metric);
}
