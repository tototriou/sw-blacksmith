// « Interdire les broken sets » (Optimizer, réglages avancés) : chacune des
// six runes appartient à une activation de set. Comparé à une référence
// NAÏVE et EXHAUSTIVE, sur des pools aléatoires déterministes (skill
// algo-verify) : mêmes builds valides, même optimum, aucun faux positif, et
// `totalPairCount` égal aux paires explorées. La référence ne lit que
// `activeSets` : elle ne doit rien au découpage en compartiments, à la
// réduction de pool ni à la dominance que le réglage change.

import { BaseStats, RuneDetail } from '../src/types';
import { activeSets, runeEfficiency, setPieces } from '../src/lib/effects';
import { computeStats } from '../src/lib/stats';
import { missingSets } from '../src/lib/recoMatch';
import {
  BuildRequirement,
  avecInterdictionBroken,
  buildBuckets,
  clesDesCompartiments,
  mainStatFilteredBySlot,
  prepareSearch,
  sansPieceBroken,
  totalPairCount,
} from '../src/lib/runeBuildOptim';
import { searchBuilds } from '../src/lib/rechercheRunes';
import { egal, ok, titre } from './outils';
import { readFileSync } from 'node:fs';
import { parseOptimizerRecipe } from '../src/lib/optimizerRecipe';
import { exigenceDeLaRecette } from '../scripts/lib/recipeToSearchParams';
import { fr } from '../src/i18n/fr';
import { SETS_JOKER, SETS_VARIES, mulberry32, randomPool } from '../scripts/lib/randomPool';

// Douze sets et l'Intangible : sous le réglage, les compartiments comptent
// tous les sets du pool, assez pour quitter l'index dense des codes
// (constructionRapide.ts).
const SETS_NOMBREUX = ['violent', 'swift', 'despair', 'will', 'shield', 'fight', 'focus', 'endure', 'revenge', 'nemesis', 'guard', 'blade', 'intangible'];

const BASE: BaseStats = { hp: 8000, atk: 500, def: 400, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 };

// La règle, lue sur `activeSets` seul : les pièces des activations couvrent
// les six runes.
function sansBrokenReference(sets: string[]): boolean {
  return activeSets(sets).reduce((n, key) => n + setPieces(key), 0) === sets.length;
}

function bruteForce(pool: RuneDetail[], requirement: BuildRequirement): { ids: Set<string>; best: number } {
  const bySlot: RuneDetail[][] = [[], [], [], [], [], []];
  for (const r of pool) bySlot[r.slot - 1].push(r);
  const ids = new Set<string>();
  let best = -Infinity;
  for (const r0 of bySlot[0]) for (const r1 of bySlot[1]) for (const r2 of bySlot[2])
    for (const r3 of bySlot[3]) for (const r4 of bySlot[4]) for (const r5 of bySlot[5]) {
      const runes = [r0, r1, r2, r3, r4, r5];
      if (runes.filter((r) => r.set === 'intangible').length > 1) continue;
      const sets = runes.map((r) => r.set);
      if (missingSets(requirement.sets, activeSets(sets)).length > 0) continue;
      if (requirement.sansBroken && !sansBrokenReference(sets)) continue;
      const stats = computeStats({ base: BASE, runes, artifacts: [] });
      const valide = Object.entries(requirement.minStats).every(([k, min]) => min == null || (stats.find((s) => s.key === k)?.total ?? 0) >= min);
      if (!valide) continue;
      ids.add(runes.map((r) => r.id).join(','));
      const eff = runes.reduce((s, r) => s + runeEfficiency(r), 0);
      if (eff > best) best = eff;
    }
  return { ids, best };
}

function drain<T>(gen: Generator<unknown, T, void>): T {
  let step = gen.next();
  while (!step.done) step = gen.next();
  return step.value;
}

export default function testRuneOptimSansBroken() {
  titre('Optimizer · interdire les broken sets');

  // ── La règle sur des comptes, contre `activeSets` ──
  const cles = ['swift', 'will', 'shield', 'violent', 'revenge'];
  const rng0 = mulberry32(42);
  let accord = true;
  for (let t = 0; t < 2000 && accord; t++) {
    const sets = Array.from({ length: 6 }, () => (rng0() < 0.12 ? 'intangible' : cles[Math.floor(rng0() * cles.length)]));
    const jokers = sets.filter((s) => s === 'intangible').length;
    const compte = (i: number) => sets.filter((s) => s === cles[i]).length;
    if (sansPieceBroken(cles, compte, jokers) !== (jokers <= 1 && sansBrokenReference(sets))) accord = false;
  }
  ok(accord, 'sansPieceBroken suit activeSets sur 2000 tirages de six runes (Intangible comprise)');
  ok(sansBrokenReference(['swift', 'swift', 'swift', 'swift', 'will', 'will']), 'Swift + Will : autorisé');
  ok(!sansBrokenReference(['swift', 'swift', 'swift', 'swift', 'will', 'shield']), 'Swift + Will isolée + Shield isolée : refusé');
  ok(sansBrokenReference(['will', 'will', 'shield', 'shield', 'revenge', 'revenge']), 'Will + Shield + Revenge : autorisé');
  ok(!sansBrokenReference(['swift', 'swift', 'swift', 'swift', 'swift', 'swift']), 'six Swift : refusé (deux pièces en trop)');
  ok(sansBrokenReference(['will', 'will', 'will', 'will', 'shield', 'shield']), 'Will ×4 + Shield : autorisé (deux Will complets)');
  ok(sansBrokenReference(['swift', 'swift', 'swift', 'swift', 'will', 'intangible']), 'Intangible qui complète Will : autorisée');
  ok(!sansBrokenReference(['will', 'will', 'shield', 'shield', 'swift', 'intangible']), 'Intangible qui ne peut compléter aucun set (Swift seule) : refusé');

  // ── Producteur : éteint, l'exigence ne change pas ──
  const exigence: BuildRequirement = { sets: ['swift'], minStats: {} };
  ok(avecInterdictionBroken(exigence, false) === exigence && !('sansBroken' in exigence), 'avecInterdictionBroken éteint : exigence rendue telle quelle');
  egal(avecInterdictionBroken(exigence, true).sansBroken, true, 'avecInterdictionBroken actif : sansBroken posé');
  // Sets demandés sur les six emplacements : réglage éteint en silence.
  for (const sets of [['violent', 'will'], ['will', 'shield', 'revenge'], ['will', 'will', 'will']]) {
    const complet: BuildRequirement = { sets, minStats: { spd: 100 } };
    ok(avecInterdictionBroken(complet, true) === complet, `avecInterdictionBroken, combo complet ${sets.join(' + ')} : exigence rendue telle quelle`);
  }
  egal(avecInterdictionBroken({ sets: ['violent'], minStats: {} }, true).sansBroken, true, 'avecInterdictionBroken, Violent seul : sansBroken posé');
  egal(avecInterdictionBroken({ sets: ['will', 'shield'], minStats: {} }, true).sansBroken, true, 'avecInterdictionBroken, deux sets de 2 : sansBroken posé');

  // ── Recette : champ optionnel, lu par le CLI comme par l'écran ──
  {
    const brut = JSON.parse(readFileSync('tests/fixtures/optimizer-banc-recette.json', 'utf8'));
    const ancienne = parseOptimizerRecipe(JSON.stringify(brut), fr).recipe!;
    egal(ancienne.interdireBroken, undefined, 'recette d’avant le réglage : champ absent');
    egal(exigenceDeLaRecette(ancienne, []).sansBroken, undefined, 'CLI, recette d’avant : broken sets autorisés (repli `?? false`)');
    const active = parseOptimizerRecipe(JSON.stringify({ ...brut, interdireBroken: true }), fr).recipe!;
    egal(active.interdireBroken, true, 'recette : `interdireBroken` relu');
    egal(exigenceDeLaRecette(active, []).sansBroken, true, 'CLI : `interdireBroken` devient `sansBroken` dans l’exigence du moteur');
    ok(parseOptimizerRecipe(JSON.stringify({ ...brut, interdireBroken: 'oui' }), fr).recipe === null, 'recette : une valeur non booléenne est refusée');
    const combo = parseOptimizerRecipe(JSON.stringify({ ...brut, requirement: { ...brut.requirement, sets: ['violent', 'will'] }, interdireBroken: true }), fr).recipe!;
    egal(exigenceDeLaRecette(combo, []).sansBroken, undefined, 'CLI, Violent + Will demandés : réglage éteint, recherche d’avant');
  }

  // ── Réduction de pool : seuls les sets qui peuvent se compléter ──
  {
    const rune = (id: number, slot: number, set: string): RuneDetail => ({ id, slot, set, rank: 6, rarity: 5, level: 15, main: { code: 2, value: 63 }, subs: [] });
    const pool = [
      rune(1, 1, 'swift'), rune(2, 2, 'swift'), rune(3, 3, 'swift'), rune(4, 4, 'swift'), rune(5, 5, 'will'), rune(6, 6, 'will'),
      rune(7, 5, 'violent'), rune(8, 6, 'shield'), rune(9, 1, ''),
    ];
    const reduit = mainStatFilteredBySlot(pool, { sets: ['swift'], minStats: {}, sansBroken: true }).flat().map((r) => r.id).sort((a, b) => a - b);
    egal(reduit.join(','), '1,2,3,4,5,6', 'Swift demandé : Violent (4 pièces sur 2 libres), Shield seule et la rune sans set sont retirées');
    const intact = mainStatFilteredBySlot(pool, { sets: ['swift'], minStats: {} }).flat().length;
    egal(intact, pool.length, 'réglage éteint : pool inchangé');
  }

  // ── Dominance : plus de comparaison entre sets différents ──
  // Emplacement 1 : Will A meilleure partout que Shield B ; emplacement 2 :
  // Shield C meilleure partout que Will D. Swift sur 3 à 6. Les deux builds
  // valides sont A+D (Will) et B+C (Shield) ; si A dominait B et C dominait
  // D, il ne resterait que A+C, deux runes isolées.
  {
    const rune = (id: number, slot: number, set: string, vit: number): RuneDetail =>
      ({ id, slot, set, rank: 6, rarity: 5, level: 15, main: { code: 8, value: 42 }, subs: [{ code: 8, value: vit }, { code: 2, value: vit }] });
    const pool = [
      rune(1, 1, 'will', 20), rune(2, 1, 'shield', 5), rune(3, 2, 'shield', 20), rune(4, 2, 'will', 5),
      rune(5, 3, 'swift', 10), rune(6, 4, 'swift', 10), rune(7, 5, 'swift', 10), rune(8, 6, 'swift', 10),
    ];
    const requirement: BuildRequirement = { sets: ['swift'], minStats: {}, sansBroken: true };
    const ids = searchBuilds({ base: BASE, artifacts: [], pool, requirement, metric: 'eff' }).candidates.map((c) => c.runeIds.join(',')).sort();
    egal(ids, [...bruteForce(pool, requirement).ids].sort(), 'Will/Shield croisées : les deux builds sans broken (A+D, B+C) sont trouvés');
    egal(ids.length, 2, 'Will/Shield croisées : deux builds');
  }

  // ── Différentiel contre la référence ──
  const SCENARIOS: { sets: string[]; assortiment: string[] }[] = [];
  const rngS = mulberry32(777);
  const choix = [[], ['swift'], ['violent'], ['will'], ['will', 'shield'], ['swift', 'will'], ['fight']];
  for (let s = 0; s < 28; s++) {
    const tirage = rngS();
    SCENARIOS.push({ sets: choix[s % choix.length], assortiment: tirage < 0.35 ? SETS_JOKER : tirage < 0.7 ? SETS_VARIES : SETS_NOMBREUX });
  }
  let comparesOptimum = 0;
  let avecTable = 0;
  SCENARIOS.forEach(({ sets, assortiment }, s) => {
    const rng = mulberry32(9100 + s);
    const pool = randomPool(rng, 4, assortiment);
    const minStats: BuildRequirement['minStats'] = {};
    if (rng() < 0.4) minStats.spd = 100 + Math.floor(rng() * 50);
    const requirement: BuildRequirement = { sets, minStats, sansBroken: true };
    const ref = bruteForce(pool, requirement);
    const res = searchBuilds({ base: BASE, artifacts: [], pool, requirement, metric: 'eff' });
    const nom = `scénario ${s} (sets=${JSON.stringify(sets)}, ${assortiment.length} sets)`;

    egal(res.candidates.length > 0, ref.ids.size > 0, `${nom} : faisabilité identique (référence ${ref.ids.size}, moteur ${res.candidates.length})`);
    const fauxPositifs = res.candidates.filter((c) => !ref.ids.has(c.runeIds.join(',')));
    egal(fauxPositifs.length, 0, `${nom} : chaque build rendu est valide pour la référence (aucun broken set)`);
    if (!res.truncated) {
      egal(res.candidates.length, ref.ids.size, `${nom} : recherche complète, tous les builds valides trouvés`);
      if (ref.ids.size > 0) {
        comparesOptimum++;
        const bestFound = Math.max(...res.candidates.map((c) => c.effTotal));
        ok(Math.abs(bestFound - ref.best) < 1e-6, `${nom} : optimum ${bestFound.toFixed(2)} = référence ${ref.best.toFixed(2)}`);
      }
      const prepared = prepareSearch({ base: BASE, artifacts: [], pool, requirement, metric: 'eff' });
      if (prepared) {
        if (2 * 4 ** prepared.distinctKeys.length > 1 << 16) avecTable++;
        const bucketsA = drain(buildBuckets('A', [0, 1, 2], prepared, prepared.maxSetsForA));
        const bucketsB = drain(buildBuckets('B', [3, 4, 5], prepared, prepared.maxSetsForB));
        egal(totalPairCount(prepared, bucketsA, bucketsB), res.explored, `${nom} : totalPairCount = paires explorées`);
      }
    }
  });
  ok(comparesOptimum >= 10, `l'optimum est comparé sur au moins 10 scénarios complets (${comparesOptimum})`);
  ok(avecTable >= 1, `au moins un scénario dépasse l'index dense des compartiments (${avecTable})`);

  // ── Combo complet : la recherche d'avant ne rend déjà aucun broken ──
  // Ce qui justifie d'éteindre le réglage (`avecInterdictionBroken`) : les
  // builds valides sans le réglage sont exactement ceux avec.
  {
    let combosNonVides = 0;
    for (let s = 0; s < 6; s++) {
      const sets = s % 2 === 0 ? ['violent', 'will'] : ['will', 'shield', 'swift'];
      // Peu de sets et 6 runes par emplacement, pour que les combos se
      // forment ; l'Intangible et un set hors combo restent dans le pool.
      const pool = randomPool(mulberry32(4400 + s), 6, [...sets, 'despair', 'intangible']);
      const normale = bruteForce(pool, { sets, minStats: {} });
      const sansBroken = bruteForce(pool, { sets, minStats: {}, sansBroken: true });
      egal([...normale.ids].sort(), [...sansBroken.ids].sort(), `combo complet ${sets.join(' + ')} (tirage ${s}) : mêmes builds valides avec ou sans le réglage`);
      if (normale.ids.size > 0) combosNonVides++;
    }
    ok(combosNonVides >= 2, `combo complet : au moins deux tirages ont des builds valides (${combosNonVides})`);
  }

  // ── Clés des compartiments ──
  {
    const pool = randomPool(mulberry32(31), 4, SETS_VARIES);
    const filtered = mainStatFilteredBySlot(pool, { sets: ['swift'], minStats: {}, sansBroken: true });
    const cles2 = clesDesCompartiments({ sets: ['swift'], minStats: {}, sansBroken: true }, filtered);
    egal(cles2[0], 'swift', 'clés des compartiments : le set demandé d’abord');
    ok(!cles2.includes('intangible') && !cles2.includes('violent') && !cles2.includes('despair'),
      'clés des compartiments : ni Intangible (comptée en jokers) ni set 4 pièces impossible sur 2 emplacements libres');
    egal(clesDesCompartiments({ sets: ['swift'], minStats: {} }, filtered).join(','), 'swift', 'réglage éteint : seuls les sets demandés');
  }
}
