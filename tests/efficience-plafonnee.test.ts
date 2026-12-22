// « Plafonner l'efficience » (Optimizer, réglages avancés) : la mesure d'un
// build ne compte plus Taux Crit et RES au-delà de 100 %, ni Précision
// au-delà de 85 %, lead d'« État de mon monstre » et auras Tolerance et
// Accuracy compris. La retenue est vérifiée sur des cas écrits à la main, puis
// le moteur est comparé à une référence NAÏVE et EXHAUSTIVE (skill
// algo-verify) : mêmes builds valides, même mesure au bit près sur les deux
// chemins de validation, même meilleur build, et, au-delà du plafond de
// résultats, les mêmes meilleurs gardés. La référence recalcule le plafond
// depuis `computeStats` et les lignes des runes, sans lire
// efficiencePlafonnee.ts.

import { readFileSync } from 'node:fs';
import { BaseStats, RuneDetail } from '../src/types';
import { MAINSTAT_MAX, SCORE_MAX, SUBSTAT_MAX, activeSets, runeEfficiency, runeScore } from '../src/lib/effects';
import { computeStats } from '../src/lib/stats';
import { missingSets } from '../src/lib/recoMatch';
import {
  BuildRequirement,
  buildBuckets,
  candidateMetricTotal,
  pairBuckets,
  prepareSearch,
  sortCandidates,
  type BuildCandidate,
  type SearchParams,
} from '../src/lib/runeBuildOptim';
import { PLAFONDS_EFFICIENCE, plafondEfficienceDe, retenueDePlafond, type PlafondEfficience } from '../src/lib/efficiencePlafonnee';
import { DEFAULT_DAMAGE_SETUP } from '../src/lib/damage';
import { searchBuilds } from '../src/lib/rechercheRunes';
import { colonneDuLancement, noteDuLancement } from '../src/lib/classementCompact';
import { ajouterObjetCandidat, creerColonnesCandidats, extraireBlocs } from '../src/lib/candidatsCompacts';
import { parseOptimizerRecipe } from '../src/lib/optimizerRecipe';
import type { OptimMetric } from '../src/lib/runeOptim';
import { fr } from '../src/i18n/fr';
import { runSearchToCompletion } from '../scripts/lib/runSearch';
import { SETS_JOKER, SETS_VARIES, mulberry32, randomPool } from '../scripts/lib/randomPool';
import { demandeClassementTest } from './classement-fixture';
import { apparierRapide, survivantsSousRetenue } from '../src/lib/appariementRapide';
import { construire } from './appariement-rapide.test';
import { EspaceNote, cleDe, contexteDe, noterPour, notesDe, testMorceaux, testSequentiel } from './seuil-de-note.test';
import { egal, ok, titre } from './outils';

// Une base haute en Taux Crit, RES et Précision : les runes tirées au hasard
// font souvent passer les seuils, et le plafond change le meilleur build.
const BASE: BaseStats = { hp: 8000, atk: 500, def: 400, spd: 100, cr: 45, cd: 50, res: 40, acc: 30 };
const SEUILS: Record<'cr' | 'res' | 'acc', number> = { cr: 100, res: 100, acc: 85 };
const CODES: Record<'cr' | 'res' | 'acc', number> = { cr: 9, res: 11, acc: 12 };

const SANS_LEAD: PlafondEfficience = { lead: { cr: 0, res: 0, acc: 0 }, auras: null };
const avecLead = (stat: 'cr' | 'res' | 'acc', pct: number): PlafondEfficience => ({ lead: { ...SANS_LEAD.lead, [stat]: pct }, auras: null });
const avecAuras = (res: number, acc: number, base: PlafondEfficience = SANS_LEAD): PlafondEfficience => ({ ...base, auras: { res, acc } });

// La référence : la mesure des six runes, moins, par stat plafonnée, les
// points au-delà du seuil (total de la fiche, plus le lead, plus, quand elles
// comptent, les auras externes et 10 points par set Tolerance ou Accuracy
// actif sur le build) au barème d'une sous-stat, bornés par ce que les runes
// donnent à la stat dans la mesure.
function mesureReference(runes: RuneDetail[], base: BaseStats, metric: OptimMetric, plafond: PlafondEfficience | null): number {
  const brute = runes.reduce((s, r) => s + (metric === 'eff' ? runeEfficiency(r) : runeScore(r)), 0);
  if (!plafond) return brute;
  const stats = computeStats({ base, runes, artifacts: [] });
  const table = metric === 'eff' ? SUBSTAT_MAX : SCORE_MAX;
  const echelle = (ratio: number) => (metric === 'eff' ? (ratio / 2.8) * 100 : ratio * 100);
  let retenue = 0;
  for (const key of ['cr', 'res', 'acc'] as const) {
    const code = CODES[key];
    const actifs = activeSets(runes.map((r) => r.set));
    const propre = key === 'res' ? 10 * actifs.filter((x) => x === 'tolerance').length : key === 'acc' ? 10 * actifs.filter((x) => x === 'accuracy').length : 0;
    const aura = plafond.auras && key !== 'cr' ? plafond.auras[key] + propre : 0;
    const total = stats.find((s) => s.key === key)!.total + plafond.lead[key] + aura;
    if (total <= SEUILS[key]) continue;
    let part = 0;
    for (const r of runes) {
      if (metric === 'eff' && r.main.code === code) part += Math.min(r.main.value / MAINSTAT_MAX[code], 1);
      for (const l of [...(r.innate ? [r.innate] : []), ...r.subs]) if (l.code === code) part += l.value / table[code];
    }
    retenue += Math.min(echelle((total - SEUILS[key]) / table[code]), echelle(part));
  }
  return brute - retenue;
}

function bruteForce(pool: RuneDetail[], requirement: BuildRequirement, metric: OptimMetric, plafond: PlafondEfficience): Map<string, { brute: number; plafonnee: number }> {
  const bySlot: RuneDetail[][] = [[], [], [], [], [], []];
  for (const r of pool) bySlot[r.slot - 1].push(r);
  const builds = new Map<string, { brute: number; plafonnee: number }>();
  for (const r0 of bySlot[0]) for (const r1 of bySlot[1]) for (const r2 of bySlot[2])
    for (const r3 of bySlot[3]) for (const r4 of bySlot[4]) for (const r5 of bySlot[5]) {
      const runes = [r0, r1, r2, r3, r4, r5];
      if (runes.filter((r) => r.set === 'intangible').length > 1) continue;
      if (missingSets(requirement.sets, activeSets(runes.map((r) => r.set))).length > 0) continue;
      const stats = computeStats({ base: BASE, runes, artifacts: [] });
      if (!Object.entries(requirement.minStats).every(([k, min]) => min == null || (stats.find((s) => s.key === k)?.total ?? 0) >= min)) continue;
      builds.set(runes.map((r) => r.id).join(','), { brute: mesureReference(runes, BASE, metric, null), plafonnee: mesureReference(runes, BASE, metric, plafond) });
    }
  return builds;
}

function drain<T>(gen: Generator<unknown, T, void>): T {
  let step = gen.next();
  while (!step.done) step = gen.next();
  return step.value;
}

const rune = (id: number, slot: number, lignes: [number, number][], main: [number, number] = [2, 63], set = 'violent'): RuneDetail =>
  ({ id, slot, set, rank: 6, rarity: 5, level: 15, main: { code: main[0], value: main[1] }, subs: lignes.map(([code, value]) => ({ code, value })) });

export function testEfficiencePlafonneeRetenue() {
  titre('Optimizer · plafonner l’efficience — la retenue');
  egal(PLAFONDS_EFFICIENCE.map((p) => `${p.key}>${p.plafond}`), ['cr>100', 'res>100', 'acc>85'], 'seuils : Taux Crit et RES à 100 %, Précision à 85 %');
  const totaux = (cr: number, res: number, acc: number) => (k: string) => ({ cr, res, acc }[k] ?? 0);
  const runes = [rune(1, 1, [[9, 30]]), rune(2, 2, [[9, 30], [11, 30]]), rune(3, 3, [[9, 25], [11, 30]]), rune(4, 4, [[9, 20], [11, 30], [12, 40]]),
    rune(5, 5, [[11, 25], [12, 40]]), rune(6, 6, [[12, 15]])];
  const proche = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  egal(retenueDePlafond(runes, totaux(100, 100, 85), 'eff'), 0, 'aux seuils exactement : rien n’est retenu');
  ok(proche(retenueDePlafond(runes, totaux(120, 0, 0), 'eff'), ((20 / 30) / 2.8) * 100),
    'Taux Crit 120 % : 20 points retenus au barème d’une sous-stat (/30), soit ≈ 23,8 points d’efficience sur le build');
  ok(proche(retenueDePlafond(runes, totaux(0, 115, 0), 'eff'), ((15 / 40) / 2.8) * 100), 'RES 115 % : 15 points retenus (/40)');
  ok(proche(retenueDePlafond(runes, totaux(0, 0, 95), 'eff'), ((10 / 40) / 2.8) * 100), 'Précision 95 % : 10 points au-delà de 85 % retenus (/40)');
  ok(proche(retenueDePlafond(runes, totaux(120, 115, 95), 'eff'), ((20 / 30 + 15 / 40 + 10 / 40) / 2.8) * 100), 'les trois stats : retenues additionnées');
  ok(proche(retenueDePlafond(runes, totaux(120, 0, 0), 'score'), (20 / 30) * 100), 'Score SW : même barème, sans le facteur 2,8');
  // Une base (ou un set) qui dépasse seule le seuil : jamais plus que ce que les runes donnent.
  const peu = [rune(1, 1, [[9, 3]]), ...[2, 3, 4, 5, 6].map((s) => rune(s, s, [[2, 5]]))];
  ok(proche(retenueDePlafond(peu, totaux(130, 0, 0), 'eff'), ((3 / 30) / 2.8) * 100), 'Taux Crit 130 % dont 3 des runes : seuls ces 3 points sont retenus');
  // La principale compte dans l'efficience (plafonnée à son maximum), pas dans le Score.
  const principale = [rune(1, 4, [], [9, 58]), ...[1, 2, 3, 5, 6].map((s) => rune(s + 10, s, [[2, 5]]))];
  ok(proche(retenueDePlafond(principale, totaux(200, 0, 0), 'eff'), (1 / 2.8) * 100), 'principale Taux Crit : toute sa part dans l’efficience, jamais plus');
  egal(retenueDePlafond(principale, totaux(200, 0, 0), 'score'), 0, 'principale Taux Crit : rien dans le Score, qui ne la compte pas');

  // `candidateMetricTotal` : la retenue lue sur la fiche du candidat, seulement plafonné.
  const runeById = new Map(runes.map((r) => [r.id, r]));
  const stats = computeStats({ base: { ...BASE, cr: 15, res: 15, acc: 0 }, runes, artifacts: [] });
  const candidat: BuildCandidate = { runeIds: runes.map((r) => r.id), stats, effTotal: 0 };
  const brute = runes.reduce((s, r) => s + runeEfficiency(r), 0);
  egal(candidateMetricTotal(candidat, runeById, 'eff', null), brute, 'non plafonné : la somme des six runes, comme avant');
  // TC 15 + 105 = 120, RES 15 + 115 = 130, PRÉ 0 + 95 = 95.
  ok(proche(candidateMetricTotal(candidat, runeById, 'eff', SANS_LEAD), brute - ((20 / 30 + 30 / 40 + 10 / 40) / 2.8) * 100),
    'plafonné : la retenue lue sur les totaux de la fiche du candidat');

  // Le lead compte dans le total jugé (règle de l'utilisateur) : un lead de 41 % de
  // Précision et 44 % de Précision sur la fiche font 85 %, rien de retenu ;
  // à 50 % sur la fiche, les 6 points au-delà de 85 % le sont.
  const pre = (valeur: number) => [rune(21, 1, [[12, valeur]]), ...[2, 3, 4, 5, 6].map((s) => rune(20 + s, s, [[2, 5]]))];
  const ficheSansPre = { ...BASE, acc: 0 };
  const candidatPre = (valeur: number): [BuildCandidate, Map<number, RuneDetail>] => {
    const rs = pre(valeur);
    return [{ runeIds: rs.map((r) => r.id), stats: computeStats({ base: ficheSansPre, runes: rs, artifacts: [] }), effTotal: 0 }, new Map(rs.map((r) => [r.id, r]))];
  };
  const [pre44, runes44] = candidatPre(44);
  egal(candidateMetricTotal(pre44, runes44, 'eff', avecLead('acc', 41)), candidateMetricTotal(pre44, runes44, 'eff', null),
    'lead Précision 41 % + 44 % du build = 85 % : rien n’est retenu');
  const [pre50, runes50] = candidatPre(50);
  ok(proche(candidateMetricTotal(pre50, runes50, 'eff', null) - candidateMetricTotal(pre50, runes50, 'eff', avecLead('acc', 41)), ((6 / 40) / 2.8) * 100),
    'lead Précision 41 % + 50 % du build = 91 % : les 6 points au-delà de 85 % sont retenus');
  egal(candidateMetricTotal(pre50, runes50, 'eff', SANS_LEAD), candidateMetricTotal(pre50, runes50, 'eff', null), 'sans lead, 50 % de Précision ne dépasse pas 85 %');
  ok(proche(candidateMetricTotal(pre50, runes50, 'eff', null) - candidateMetricTotal(pre50, runes50, 'eff', avecLead('acc', 90)), ((50 / 40) / 2.8) * 100),
    'un lead qui dépasse seul le seuil : jamais plus que ce que les runes donnent');
  egal(candidateMetricTotal(pre50, runes50, 'eff', avecLead('res', 41)), candidateMetricTotal(pre50, runes50, 'eff', null), 'un lead d’une autre stat ne touche pas la Précision');

  // Les auras Tolerance et Accuracy comptent aussi (règle de l'utilisateur) : 10 points
  // par activation, externes (État de mon monstre) ou propres au build.
  egal(candidateMetricTotal(pre44, runes44, 'eff', avecAuras(0, 0, avecLead('acc', 41))), candidateMetricTotal(pre44, runes44, 'eff', null),
    'auras comptées mais aucune : 41 + 44 = 85 %, rien de retenu');
  ok(proche(candidateMetricTotal(pre44, runes44, 'eff', null) - candidateMetricTotal(pre44, runes44, 'eff', avecAuras(0, 10, avecLead('acc', 41))), ((10 / 40) / 2.8) * 100),
    'une aura Accuracy externe : 41 + 44 + 10 = 95 %, 10 points retenus');
  const accuracy = (valeur: number) => [rune(31, 1, [[12, valeur]], [2, 63], 'accuracy'), rune(32, 2, [[2, 5]], [2, 63], 'accuracy'),
    ...[3, 4, 5, 6].map((s) => rune(30 + s, s, [[2, 5]]))];
  const runesAcc = accuracy(44);
  const candidatAcc: BuildCandidate = { runeIds: runesAcc.map((r) => r.id), stats: computeStats({ base: ficheSansPre, runes: runesAcc, artifacts: [] }), effTotal: 0 };
  const parIdAcc = new Map(runesAcc.map((r) => [r.id, r]));
  ok(proche(candidateMetricTotal(candidatAcc, parIdAcc, 'eff', null) - candidateMetricTotal(candidatAcc, parIdAcc, 'eff', avecAuras(0, 0, avecLead('acc', 41))), ((10 / 40) / 2.8) * 100),
    'un set Accuracy sur le build : ses 10 points comptent, 41 + 44 + 10 = 95 %');
  egal(candidateMetricTotal(candidatAcc, parIdAcc, 'eff', avecLead('acc', 41)), candidateMetricTotal(candidatAcc, parIdAcc, 'eff', null),
    'auras RES/PRÉ non comptées (interrupteur éteint) : ni le set du build ni les externes');
  ok(proche(candidateMetricTotal(pre50, runes50, 'eff', null) - candidateMetricTotal(pre50, runes50, 'eff', avecAuras(30, 0, avecLead('res', 41))), 0),
    'auras Tolerance : elles comptent en RES, jamais en Précision');

  // `plafondEfficienceDe` : le seul producteur, lead et auras de la recette ou de l'écran.
  const setup = (stat: Parameters<typeof plafondEfficienceDe>[1]['leaderSkill']) => ({ ...DEFAULT_DAMAGE_SETUP, leaderSkill: stat });
  egal(plafondEfficienceDe(false, setup({ stat: 'Accuracy', pct: 41 }), true), undefined, 'réglage éteint : rien dans la recherche');
  egal(plafondEfficienceDe(true, setup(undefined), false), SANS_LEAD, 'sans lead, auras non comptées : zéro sur les trois stats');
  egal(plafondEfficienceDe(true, setup({ stat: 'Accuracy', pct: 41 }), false), avecLead('acc', 41), 'lead Précision 41 % : compté en Précision');
  egal(plafondEfficienceDe(true, setup({ stat: 'Resistance', pct: 40 }), false), avecLead('res', 40), 'lead RES 40 % : compté en RES');
  egal(plafondEfficienceDe(true, setup({ stat: 'Critical Rate', pct: 33 }), false), avecLead('cr', 33), 'lead Taux Crit 33 % : compté en Taux Crit');
  egal(plafondEfficienceDe(true, setup({ stat: 'Attack Power', pct: 33 }), false), SANS_LEAD, 'lead d’une autre stat : rien');
  const externes = { ...setup(undefined), setsAuraExternes: [{ set: 'tolerance' as const, nombre: 2 }, { set: 'accuracy' as const, nombre: 1 }] };
  egal(plafondEfficienceDe(true, externes, true), avecAuras(20, 10), 'auras comptées : 10 points par aura Tolerance ou Accuracy externe');
  egal(plafondEfficienceDe(true, externes, false), SANS_LEAD, 'auras non comptées : rien des externes');

  // Le tri par Efficience suit le plafond de la recherche.
  // Six runes à 2,33 de ratio chacune : 500 points d'efficience, entre la
  // mesure plafonnée (≈ 467) et la mesure brute (≈ 527) du premier build.
  const runesB = [1, 2, 3, 4, 5, 6].map((s) => rune(10 + s, s, [[2, 20], [4, 20], [8, 10]]));
  for (const r of runesB) runeById.set(r.id, r);
  const b: BuildCandidate = { runeIds: runesB.map((r) => r.id), stats: computeStats({ base: BASE, runes: runesB, artifacts: [] }), effTotal: 0 };
  const ordre = (plafonner: boolean) => sortCandidates([candidat, b], 'efficience', { runeById, metric: 'eff', plafondEfficience: plafonner ? SANS_LEAD : null, aurasPropresDe: () => ({ fight: 0, determination: 0, enhance: 0, accuracy: 0, tolerance: 0 }) })
    .map((c) => c.runeIds[0]);
  ok(candidateMetricTotal(candidat, runeById, 'eff', null) > candidateMetricTotal(b, runeById, 'eff', null)
    && candidateMetricTotal(candidat, runeById, 'eff', SANS_LEAD) < candidateMetricTotal(b, runeById, 'eff', SANS_LEAD), 'cas construit : le plafond inverse les deux builds');
  egal(ordre(false), [1, 11], 'tri par Efficience, non plafonné : le build qui dépasse les seuils en tête');
  egal(ordre(true), [11, 1], 'tri par Efficience, plafonné : le build qui ne gaspille rien en tête');

  // Recette : champ optionnel et booléen.
  const brut = JSON.parse(readFileSync('tests/fixtures/optimizer-banc-recette.json', 'utf8'));
  egal(parseOptimizerRecipe(JSON.stringify(brut), fr).recipe!.plafonnerEfficience, undefined, 'recette d’avant le réglage : champ absent (lu `?? false`)');
  egal(parseOptimizerRecipe(JSON.stringify({ ...brut, plafonnerEfficience: true }), fr).recipe!.plafonnerEfficience, true, 'recette : `plafonnerEfficience` relu');
  ok(parseOptimizerRecipe(JSON.stringify({ ...brut, plafonnerEfficience: 'oui' }), fr).recipe === null, 'recette : une valeur non booléenne est refusée');
}

const LEADS: readonly PlafondEfficience[] = [SANS_LEAD, avecLead('acc', 41), avecAuras(10, 20), avecLead('cr', 33), avecAuras(0, 0), avecLead('res', 40),
  avecAuras(20, 10, avecLead('acc', 26))];
// Des sets d'aura Tolerance et Accuracy dans le pool, pour que leurs
// activations propres comptent dans le total.
const SETS_AURAS = ['violent', 'tolerance', 'accuracy', 'will', 'intangible'];

export function testEfficiencePlafonneeDifferentiel() {
  titre('Optimizer · plafonner l’efficience — moteur contre la référence exhaustive');
  let compares = 0, meilleurChange = 0, retenus = 0;
  for (let s = 0; s < 24; s++) {
    const rng = mulberry32(4200 + s);
    const metric: OptimMetric = s % 3 === 2 ? 'score' : 'eff';
    // Le jeu de sets tourne indépendamment de la mesure (`s % 3`).
    const sets = [SETS_JOKER, SETS_VARIES, SETS_AURAS][Math.floor(s / 3) % 3];
    const pool = randomPool(rng, 3, sets);
    const minStats: BuildRequirement['minStats'] = {};
    if (rng() < 0.3) minStats.spd = 105 + Math.floor(rng() * 30);
    const requirement: BuildRequirement = { sets: s % 4 === 1 ? ['violent'] : [], minStats };
    // Un scénario sur deux porte un lead de Taux Crit, de RES ou de Précision.
    const plafond = LEADS[s % LEADS.length];
    const ref = bruteForce(pool, requirement, metric, plafond);
    const params: SearchParams = { base: BASE, artifacts: [], pool, requirement, metric, plafondEfficience: plafond };
    const res = searchBuilds(params);
    const lead = (PLAFONDS_EFFICIENCE.filter((p) => plafond.lead[p.key] > 0).map((p) => `lead ${p.key} ${plafond.lead[p.key]}`).join('') || 'sans lead')
      + (plafond.auras ? `, auras RES ${plafond.auras.res} PRÉ ${plafond.auras.acc}` : '');
    const nom = `scénario ${s} (${metric}, ${requirement.sets.join('+') || 'sans set'}, ${lead})`;
    const runeById = new Map(pool.map((r) => [r.id, r]));
    egal(res.truncated, false, `${nom} : recherche complète`);
    egal(res.candidates.map((c) => c.runeIds.join(',')).sort(), [...ref.keys()].sort(), `${nom} : mêmes builds valides que la référence (${ref.size})`);
    const ecarts = res.candidates.filter((c) => Math.abs(c.effTotal - ref.get(c.runeIds.join(','))!.plafonnee) > 1e-9);
    egal(ecarts.length, 0, `${nom} : chaque mesure du moteur est la mesure plafonnée de la référence`);
    ok(res.candidates.every((c) => Object.is(c.effTotal, candidateMetricTotal(c, runeById, metric, plafond))),
      `${nom} : la mesure du moteur est celle de l’affichage (candidateMetricTotal) au bit près`);
    // Le chemin de référence (`pairBuckets`) écrit la même mesure que le noyau typé.
    const prepared = prepareSearch(params)!;
    const bucketsA = drain(buildBuckets('A', [0, 1, 2], prepared, prepared.maxSetsForA));
    const bucketsB = drain(buildBuckets('B', [3, 4, 5], prepared, prepared.maxSetsForB));
    const parReference = new Map(drain(pairBuckets(prepared, bucketsA, bucketsB)).candidates.map((c) => [c.runeIds.join(','), c.effTotal]));
    ok(res.candidates.every((c) => Object.is(parReference.get(c.runeIds.join(',')), c.effTotal)), `${nom} : pairBuckets et le noyau typé, même mesure au bit près`);
    if (ref.size === 0) continue;
    compares++;
    const builds = [...ref.entries()];
    const meilleur = (cle: 'brute' | 'plafonnee') => builds.reduce((m, e) => (e[1][cle] > m[1][cle] ? e : m))[0];
    if (meilleur('brute') !== meilleur('plafonnee')) meilleurChange++;
    if (builds.some(([, v]) => v.plafonnee < v.brute)) retenus++;
    const tries = sortCandidates(res.candidates, 'efficience', { runeById, metric, plafondEfficience: plafond, aurasPropresDe: () => ({ fight: 0, determination: 0, enhance: 0, accuracy: 0, tolerance: 0 }) });
    egal(tries[0].runeIds.join(','), meilleur('plafonnee'), `${nom} : le premier du tri est le meilleur build plafonné de la référence`);
    // Sans le réglage, la recherche d'avant à l'identique.
    const avant = searchBuilds({ ...params, plafondEfficience: undefined });
    ok(avant.candidates.every((c) => Object.is(c.effTotal, ref.get(c.runeIds.join(','))!.brute)), `${nom} : réglage absent, la mesure brute d’avant`);
  }
  ok(compares >= 16, `l’optimum est comparé sur au moins 16 scénarios (${compares})`);
  ok(retenus >= 12, `le plafond retient quelque chose dans au moins 12 scénarios (${retenus})`);
  ok(meilleurChange >= 3, `le plafond change le meilleur build dans au moins 3 scénarios (${meilleurChange})`);
}

// Au-delà du plafond de résultats, la sélection garde les meilleurs selon la
// mesure plafonnée, et le seuil renvoyé à l'appariement (borne brute,
// majorante) ne perd aucun d'eux.
export async function testEfficiencePlafonneeAuDelaDuPlafond() {
  titre('Optimizer · plafonner l’efficience — meilleurs gardés au-delà du plafond');
  let differents = 0;
  for (let s = 0; s < 6; s++) {
    const rng = mulberry32(8800 + s);
    const pool = randomPool(rng, 4, SETS_JOKER);
    const requirement: BuildRequirement = { sets: [], minStats: {} };
    const lead = s % 2 === 0 ? SANS_LEAD : avecAuras(8, 8, avecLead('acc', 41));
    const ref = bruteForce(pool, requirement, 'eff', lead);
    const plafond = 25;
    const { params, photo } = demandeClassementTest({ base: BASE, pool, requirement, metric: 'eff', objective: 'efficience', plafondEfficience: lead });
    const noter = noteDuLancement(photo);
    const nom = `scénario ${s}`;
    const entiere = await runSearchToCompletion({ ...params, maxCollected: Infinity });
    egal(entiere.candidates.length, ref.size, `${nom} : recherche entière, tous les builds (${ref.size})`);
    // La colonne du bloc (mesure du moteur) est la note du lancement au bit près.
    const colonnes = creerColonnesCandidats(); entiere.candidates.forEach((c) => ajouterObjetCandidat(colonnes, c));
    const colonne = colonneDuLancement(photo)!;
    let ecarts = 0;
    for (const b of extraireBlocs(colonnes)) {
      const lue = colonne(b)!;
      for (let i = 0; i < b.longueur; i++) {
        const c = entiere.candidates.find((x) => x.runeIds.every((id, j) => id === b.ids[j][i]))!;
        if (!Object.is(lue[i], noter(c))) ecarts++;
      }
    }
    egal(ecarts, 0, `${nom} : la colonne d’efficience des blocs est la note du lancement, plafond compris`);
    const attendus = [...ref.entries()].sort((a, b) => b[1].plafonnee - a[1].plafonnee).slice(0, plafond).map(([cle]) => cle).sort();
    const bruts = [...ref.entries()].sort((a, b) => b[1].brute - a[1].brute).slice(0, plafond).map(([cle]) => cle).sort();
    if (JSON.stringify(attendus) !== JSON.stringify(bruts)) differents++;
    for (const noteDeLObjectif of [false, true]) {
      const gardee = await runSearchToCompletion({ ...params, maxCollected: plafond, auDelaDuPlafond: true }, { noter, colonne, noteDeLObjectif });
      egal(gardee.candidates.map((c) => c.runeIds.join(',')).sort(), attendus,
        `${nom}${noteDeLObjectif ? ', seuil renvoyé à l’appariement' : ''} : les ${plafond} gardés sont les meilleurs plafonnés de la référence`);
    }
  }
  ok(differents >= 2, `le plafond change les ${25} meilleurs dans au moins 2 scénarios (${differents})`);
}

// Ce que la retenue lit : bonus de set de Taux Crit, RES et Précision, auras
// Tolerance et Accuracy, joker.
const SETS_RETENUE = ['violent', 'blade', 'endure', 'focus', 'tolerance', 'accuracy', 'intangible'];

/** Des espaces « Efficience plafonnée » au-delà du plafond : chaque lead et aura, sets demandés, minimum, les deux mesures. */
function espacesPlafonnes(): EspaceNote[] {
  const sets = [[], ['violent'], ['blade'], ['tolerance', 'accuracy'], [], ['endure'], ['focus', 'focus']];
  return Array.from({ length: 14 }, (_, s) => {
    const pool = randomPool(mulberry32(6100 + s), 5, SETS_RETENUE);
    const plafondEfficience = LEADS[s % LEADS.length];
    const e = construire(`espace ${s}`, {
      base: BASE, artifacts: [], pool, requirement: { sets: sets[(s + (s >= 7 ? 1 : 0)) % sets.length], minStats: s % 3 === 1 ? { spd: 110 } : {} }, metric: s % 4 === 3 ? 'score' : 'eff',
      objective: 'efficience', maxMs: Infinity, maxCollected: Infinity, slotFilterCap: 80, auDelaDuPlafond: true, plafondEfficience,
    });
    if (!e) throw new Error(`espace ${s} : préparation vide`);
    return e;
  });
}

// L'appariement sous un seuil : le minorant de la retenue ne dépasse jamais
// la retenue réelle, donc aucun build dont la mesure plafonnée dépasse le
// seuil n'est sauté, et les gardés sont ceux de la recherche entière.
export async function testEfficiencePlafonneeSousSeuil() {
  titre('Optimizer · plafonner l’efficience — paires sautées sous le seuil de la sélection');
  const espaces = espacesPlafonnes();
  let builds = 0, retenus = 0, exacts = 0, plusBas = 0, sousLaNote = 0, sautes = 0, ecartes = 0, laisses = 0;
  const seule = new Int32Array(1);
  for (const e of espaces) {
    const ctx = contexteDe(e);
    const notes = notesDe(e, ctx);
    const noter = noterPour(e);
    const { retenue } = notes;
    if (!retenue) continue;
    const index = (ids: Float64Array) => new Map(Array.from({ length: ids.length / 3 }, (_, g) => [cleDe(ids, 3 * g), g]));
    const indexA = index(ctx.ct.A.ids), indexB = index(ctx.ct.B.ids);
    for (const c of drain(apparierRapide(e.prepared, e.bucketsA, e.bucketsB)).candidates) {
      const ga = indexA.get(cleDe(c.runeIds, 0))!, gb = indexB.get(cleDe(c.runeIds, 3))!;
      const note = noter(c);
      let minorant = 0;
      for (let k = 0; k < retenue.n; k++) {
        const [oa, ob] = [2 * (retenue.n * ga + k), 2 * (retenue.n * gb + k)];
        minorant += Math.max(0, Math.min(retenue.a[oa] + retenue.b[ob], retenue.a[oa + 1] + retenue.b[ob + 1]));
      }
      const jeu = notes.a[ga] + notes.b[gb] - minorant - note;
      builds++;
      if (jeu < -1e-9 * (note + 1)) sousLaNote++;
      if (minorant > 0) retenus++;
      if (minorant > 0 && jeu < 1e-3) exacts++;
      if (jeu > 1) plusBas++;
      const garde = (seuil: number) => { seule[0] = 0; return survivantsSousRetenue(notes, retenue, ga, gb, seuil, seule, 1) === 1; };
      // À un cheveu sous sa note, le build reste ; au-dessus de sa borne, il est écarté.
      if (!garde(note - 1e-6)) sautes++;
      if (garde(note + jeu + 1e-3)) laisses++; else ecartes++;
    }
  }
  egal([sousLaNote, sautes, laisses], [0, 0, 0], `${builds} builds : la borne ne passe jamais sous la mesure plafonnée, et le filtre ne saute que sous elle (${ecartes} écartés au-dessus)`);
  ok(retenus > builds / 5 && exacts > retenus / 3, `la borne retient quelque chose sur ${retenus} builds, tout ce que le build perd sur ${exacts}`);
  ok(plusBas > 0, `une activation à cheval sur les deux moitiés n’est pas comptée : la borne reste au-dessus sur ${plusBas} builds`);
  testSequentiel(espaces, 'efficience');
  await testMorceaux(espaces, 'efficience');

  // Sans rien au-delà d'un plafond, aucune colonne de retenue ; sans le réglage non plus.
  const basse = { ...BASE, cr: 0, res: 0, acc: 0 };
  const maigre = [1, 2, 3, 4, 5, 6].flatMap((slot) => [rune(slot, slot, [[2, 5]]), rune(10 + slot, slot, [[4, 5]])]);
  const colonnes = (params: Partial<SearchParams>) => {
    const e = construire('sans retenue', { ...espaces[0].params, base: basse, pool: maigre, ...params })!;
    return notesDe(e, contexteDe(e)).retenue;
  };
  egal([colonnes({ plafondEfficience: SANS_LEAD }), colonnes({ plafondEfficience: undefined, base: BASE })], [undefined, undefined], 'rien ne peut dépasser un plafond, ou réglage éteint : aucune retenue à lire');
  ok(colonnes({ plafondEfficience: { lead: { cr: 101, res: 0, acc: 0 }, auras: null } }) !== undefined, 'un lead qui dépasse seul le plafond : la retenue se lit');
}
