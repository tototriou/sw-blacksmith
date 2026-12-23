// L'indicateur « sans heuristique » du moteur (`SearchResult.sansHeuristique`),
// qui arrête la profondeur « Exhaustif » : il ne doit JAMAIS être vrai quand
// une heuristique a écarté un build valide. Discipline algo-verify : une
// référence naïve (tous les produits des 6 emplacements, après les seuls
// élagages sûrs), des jeux aléatoires à graine fixe, et une rétention
// volontairement étroite (`bucketCap` de 1 à l'infini) pour que l'indicateur
// soit faux sur une partie des cas et vrai sur d'autres.
//
// La référence part des listes de l'étage `feasibility` (principale imposée,
// dominance, faisabilité : les élagages sûrs, testés ailleurs) : ce qu'elle
// compte est exactement ce qu'une recherche sans heuristique doit rendre.

import { readFileSync } from 'node:fs';
import { BaseStats, RuneDetail } from '../src/types';
import { activeSets, runeEfficiency } from '../src/lib/effects';
import { computeStats } from '../src/lib/stats';
import { missingSets } from '../src/lib/recoMatch';
import { BuildRequirement, SearchParams, filtreSurDuCombo, prepareSearch } from '../src/lib/runeBuildOptim';
import { construireMoitieTypee, retentionPleine, sansHeuristiqueDe, searchBuilds } from '../src/lib/rechercheRunes';
import type { Compartiment } from '../src/lib/demiBuildsTypes';
import { SETS_JOKER, mulberry32, randomPool } from '../scripts/lib/randomPool';
import { egal, ok, titre } from './outils';

const BASE: BaseStats = { hp: 8000, atk: 500, def: 400, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 };

// Tous les builds valides des listes données, sans rien écarter.
function reference(listes: RuneDetail[][], requirement: BuildRequirement): { count: number; best: number } {
  let count = 0;
  let best = -Infinity;
  for (const r0 of listes[0]) for (const r1 of listes[1]) for (const r2 of listes[2])
    for (const r3 of listes[3]) for (const r4 of listes[4]) for (const r5 of listes[5]) {
      const runes = [r0, r1, r2, r3, r4, r5];
      if (runes.filter((r) => r.set === 'intangible').length > 1) continue;
      if (missingSets(requirement.sets, activeSets(runes.map((r) => r.set))).length > 0) continue;
      const stats = computeStats({ base: BASE, runes, artifacts: [] });
      if (Object.entries(requirement.minStats).some(([k, min]) => min != null && (stats.find((s) => s.key === k)?.total ?? -Infinity) < min)) continue;
      count++;
      best = Math.max(best, runes.reduce((s, r) => s + runeEfficiency(r), 0));
    }
  return { count, best };
}

// Les listes après les élagages sûrs, telles que `prepareSearch` les voit.
function listesSures(params: SearchParams): RuneDetail[][] | null {
  let sures: RuneDetail[][] | null = null;
  prepareSearch(params, (etage, listes) => { if (etage === 'feasibility') sures = listes.map((l) => [...l]); });
  return sures;
}

function tirerExigence(rng: () => number): BuildRequirement {
  const tirage = rng();
  // Un combo à coût complet (4 + 2) une fois sur quatre : `filtreSurDuCombo` y retire les runes hors combo.
  const sets = tirage < 0.25 ? ['violent', 'will'] : tirage < 0.6 ? [SETS_JOKER[Math.floor(rng() * (SETS_JOKER.length - 1))]] : [];
  const minStats: BuildRequirement['minStats'] = {};
  if (rng() < 0.5) minStats.spd = 100 + Math.floor(rng() * 60);
  if (rng() < 0.3) minStats.hp = 8000 + Math.floor(rng() * 2000);
  return { sets, minStats };
}

export function testRechercheSansHeuristiqueRetention() {
  titre('Optimizer · « sans heuristique » — jamais vrai quand la rétention a écarté un build (différentiel)');
  const CAPS = [1, 4, 16, Infinity];
  let vrais = 0, faux = 0, pertesVues = 0, comparables = 0, vides = 0;
  for (let s = 0; s < 12; s++) {
    const rng = mulberry32(7100 + s);
    const pool = randomPool(rng, 4);
    const requirement = tirerExigence(rng);
    const commun: SearchParams = { base: BASE, artifacts: [], pool, requirement, metric: 'eff', maxMs: 60_000 };
    const sures = listesSures(commun);
    const ref = sures ? reference(sures, requirement) : { count: 0, best: -Infinity };
    for (const bucketCap of CAPS) {
      const res = searchBuilds({ ...commun, bucketCap });
      if (res.truncated) continue;
      comparables++;
      const n = res.candidates.length;
      const best = n > 0 ? Math.max(...res.candidates.map((c) => c.effTotal)) : -Infinity;
      // 4 runes par emplacement : le pré-filtrage garde tout, et une rétention infinie aussi.
      if (bucketCap === Infinity) ok(res.sansHeuristique === true, `scénario ${s} : rien de plafonné, la recherche est sans heuristique`);
      if (res.sansHeuristique === true) {
        if (n === 0) vides++;
        else vrais++;
        ok(n === ref.count && (n === 0 || Math.abs(best - ref.best) < 1e-6),
          `scénario ${s}, bucketCap ${bucketCap} : sans heuristique, le moteur rend tous les builds de la référence (${n} / ${ref.count})`);
      } else {
        faux++;
        if (n < ref.count) pertesVues++;
      }
      ok(n <= ref.count, `scénario ${s}, bucketCap ${bucketCap} : jamais plus de builds que la référence (${n} / ${ref.count})`);
    }
    // Le palier « toutes les runes » d'« Exhaustif » : rétention sans limite à un
    // pré-filtrage qui a des préréglages plus étroits, dont l'union est sautée.
    const tout = searchBuilds({ ...commun, slotFilterCap: 300, bucketCap: Infinity });
    ok(!tout.truncated && tout.sansHeuristique === true && tout.candidates.length === ref.count,
      `scénario ${s}, toutes les runes : sans heuristique, tous les builds de la référence (${tout.candidates.length} / ${ref.count})`);
  }
  ok(comparables > 0 && vrais >= 6 && faux >= 6,
    `l’indicateur varie selon la rétention : ${vrais} vrai(s) avec des builds, ${vides} sans build valide, ${faux} faux sur ${comparables} recherches`);
  ok(pertesVues > 0, `des recherches ont réellement perdu des builds, toutes signalées (${pertesVues})`);
}

export function testRechercheSansHeuristiquePreFiltrage() {
  titre('Optimizer · « sans heuristique » — pré-filtrage complet, à l’échelle de centaines de runes');
  for (let s = 0; s < 4; s++) {
    const rng = mulberry32(7200 + s);
    // 120 runes par emplacement : au-delà de ce que garde un pré-filtrage étroit.
    const pool = randomPool(rng, 120);
    const requirement: BuildRequirement = s % 2 === 0 ? { sets: ['violent', 'will'], minStats: {} } : { sets: ['swift'], minStats: { spd: 130 } };
    for (const slotFilterCap of [1, 40, 1000]) {
      const params: SearchParams = { base: BASE, artifacts: [], pool, requirement, metric: 'eff', slotFilterCap };
      const sures = listesSures(params);
      const prepared = prepareSearch(params);
      if (!sures || !prepared) continue;
      const attendu = prepared.filtered.every((l, i) => {
        const ids = new Set(l.map((r) => r.id));
        const surs = filtreSurDuCombo(sures![i], requirement);
        return surs.length === ids.size && surs.every((r) => ids.has(r.id));
      });
      egal(prepared.poolsSurs, sures.map((l) => filtreSurDuCombo(l, requirement).length), `scénario ${s} : les runes sûres de chaque emplacement`);
      egal(prepared.preFiltrageComplet, attendu,
        `scénario ${s}, ${slotFilterCap} runes par emplacement : complet si et seulement si chaque emplacement garde toutes ses runes sûres`);
      if (slotFilterCap === 1) ok(!prepared.preFiltrageComplet, `scénario ${s} : un pré-filtrage d’une rune écarte des runes`);
      if (slotFilterCap === 1000) ok(prepared.preFiltrageComplet, `scénario ${s} : un pré-filtrage plus large que le pool garde tout`);
      if (slotFilterCap === 1000) {
        ok(prepared.cransEmboites.length > 0 && prepareSearch({ ...params, bucketCap: Infinity })!.cransEmboites.length === 0,
          `scénario ${s} : rétention sans limite, aucun préréglage plus étroit à unir`);
      }
      if (slotFilterCap === 1000 && requirement.sets.length === 2) {
        ok(prepared.filtered.some((l, i) => l.length < sures![i].length),
          `scénario ${s} : à coût complet, les runes hors combo retirées ne comptent pas comme une perte`);
      }
    }
  }
}

/** Les demi-builds que `prepareSearch` annonce, contre ceux qu'une construction sans pré-filtrage ni limite garde vraiment. */
export function testDemiBuildsSurs() {
  titre('Optimizer · demi-builds utiles — comptés sans les construire, contre la construction sans limite');
  let cas = 0, ecarts = 0, compartiments = 0, coupes = 0;
  const premiers: string[] = [];
  const SETS: string[][] = [[], ['violent', 'will'], ['swift'], ['rage'], ['blade', 'blade'], ['will', 'will', 'will'], ['despair', 'focus']];
  for (let s = 0; s < 42; s++) {
    const rng = mulberry32(7300 + s), requirement: BuildRequirement = { sets: SETS[s % SETS.length], minStats: s % 3 === 0 ? { spd: 130 } : {}, ...(s % 2 ? { sansBroken: true } : {}) };
    const pool = randomPool(rng, 14);
    // Un compte sans Intangible une fois sur trois : aucun crédit de joker.
    const params: SearchParams = { base: BASE, artifacts: [], pool: s % 3 === 2 ? pool.filter((r) => r.set !== 'intangible') : pool, requirement, metric: 'eff', slotFilterCap: 2, maxMs: 60_000 };
    const etroite = prepareSearch(params), large = prepareSearch({ ...params, slotFilterCap: 1000, bucketCap: Infinity });
    if (!etroite || !large) continue;
    cas++;
    for (const [moitie, slots, maxSets] of [['A', [0, 1, 2], large.maxSetsForA], ['B', [3, 4, 5], large.maxSetsForB]] as const) {
      const gen = construireMoitieTypee(moitie, slots, large, maxSets, undefined);
      let pas = gen.next(); while (!pas.done) pas = gen.next();
      const trier = (l: number[]) => [...l].sort((x, y) => y - x);
      const construits = trier(pas.value.map((b) => b.combos.length));
      compartiments += construits.length;
      if (construits.reduce((t, n) => t + n, 0) < slots.reduce<number>((t, i) => t * large.poolsSurs[i], 1)) coupes++;
      // Le compte ne dépend pas du pré-filtrage de la recherche qui le fait : c'est Extrême qui le donne à la seconde étape.
      for (const [nom, p] of [['pré-filtrage étroit', etroite], ['toutes les runes', large]] as const) {
        if (JSON.stringify(trier(p.demiBuildsSurs[moitie])) === JSON.stringify(construits)) continue;
        ecarts++;
        if (premiers.length < 3) premiers.push(`scénario ${s}, moitié ${moitie}, ${nom} : ${trier(p.demiBuildsSurs[moitie]).slice(0, 5)} annoncés, ${construits.slice(0, 5)} construits`);
      }
    }
    egal(large.demiBuildsSurs.tranches, 1 + (Object.keys(requirement.minStats).length > 0 ? 1 : 0) + large.retentionKeys.length, `scénario ${s} : les tranches de rétention d’un compartiment`);
  }
  ok(cas > 30 && compartiments > 200 && coupes > 20, `${cas} recherches, ${compartiments} compartiments, ${coupes} moitiés où des demi-builds sont morts d’avance`);
  egal(ecarts, 0, `mêmes effectifs, compartiment par compartiment${premiers.length ? ` — ${premiers.join(' ; ')}` : ''}`);
}

export function testRechercheSansHeuristiqueRegle() {
  titre('Optimizer · « sans heuristique » — rétention pleine, et branchement des chemins de production');
  const comp = (n: number) => ({ combos: { length: n } }) as unknown as Compartiment;
  ok(!retentionPleine([], 10), 'aucun compartiment : rien d’écarté');
  ok(!retentionPleine([comp(3), comp(9)], 10), 'tous sous le plafond : rien d’écarté');
  ok(retentionPleine([comp(3), comp(10)], 10), 'un compartiment au plafond : plein, même sans éviction (jamais un faux oui)');
  ok(retentionPleine([comp(11)], 10.2), 'plafond fractionnaire : arrondi au-dessus, comme les tas');
  ok(!retentionPleine([comp(1_000_000)], Infinity), 'plafond infini : jamais plein');
  ok(retentionPleine([comp(0)], 0), 'plafond nul : tout est refusé, donc plein');
  ok(sansHeuristiqueDe({ preFiltrageComplet: true, bucketCap: 10 }, [comp(2)], [comp(9)]), 'pré-filtrage complet, deux moitiés sous le plafond : sans heuristique');
  ok(!sansHeuristiqueDe({ preFiltrageComplet: false, bucketCap: 10 }, [comp(2)], [comp(9)]), 'pré-filtrage incomplet : jamais sans heuristique');
  ok(!sansHeuristiqueDe({ preFiltrageComplet: true, bucketCap: 10 }, [comp(2)], [comp(10)]), 'une moitié pleine suffit');

  // Le Worker de l'écran n'est pas exécuté par Node : sa source dit qu'il
  // relève l'indicateur sur ses deux moitiés construites et le joint au bilan,
  // avec ce qui dimensionne la seconde étape d'« Exhaustif ».
  const worker = readFileSync('src/workers/runeBuildOptim.worker.ts', 'utf8');
  for (const [extrait, quoi] of [
    ['const sansHeuristique = sansHeuristiqueDe(prepared, bucketsA, bucketsB);', 'relevé après la construction des deux moitiés'],
    ['return { ...resultatFinal, sansHeuristique, poolsSurs: prepared.poolsSurs, demiBuildsSurs: prepared.demiBuildsSurs };', 'joint au résultat de l’appariement, avec les runes et les demi-builds sûrs'],
    ['const { candidates, ...bilan } = await chercher(', 'le bilan entier, sans les builds'],
    ["postMessage({ type: 'sceller', idRecherche: classement.idRecherche, nombre: envoyes, derniereSequence: sequence - 1, bilan })", 'transmis au classeur, scellé une seule fois, à la fin'],
    ['const flux = new EmetteurCandidats(posterBloc, envoyes);', 'chaque étape continue le flux de la précédente'],
    ["postMessage({ type: 'palier', idRecherche: classement.idRecherche })", 'le classeur sait qu’une autre étape commence, et écarte ce qu’il tient déjà'],
    ['if (seuil) suivant.relever(seuil.valeur);', 'le seuil de la sélection passe d’une étape à la suivante'],
    ["arreter: () => arreterRecherche('memoire')", 'l’arrêt du classeur sur sa mémoire est nommé'],
    ['const exhaustif = e.data.exhaustif && params.auDelaDuPlafond === true;', 'jamais d’étapes sans la sélection qui écarte les doublons'],
    ['if (palier.rang === 0) throw erreur;', 'une panne de la seconde étape garde ce qui est trouvé'],
    ['utiles: palier?.utiles ? (demiBuilds) => limiteDesUtiles(palier, demiBuilds, machine) : null', 'une étape qui le demande ne prend que les demi-builds utiles, dans la limite de la règle'],
    ['({ bucketsA, bucketsB } = moitiesUtiles(prepared, params.combosOrderMode, utiles(prepared.demiBuildsSurs), suivi.tri));', 'à la place de la construction des moitiés'],
    ['throw estEchecAllocation(erreur) ? new TropDeDemiBuilds(Infinity) : erreur;', 'faute de place pour eux, la recherche repart par Extrême'],
  ] as const) ok(worker.includes(extrait), `Worker de recherche : ${quoi}`);
  egal(worker.split("type: 'sceller'").length - 1, 1, 'Worker de recherche : un seul scellement du classeur');
  // Au-delà du plafond, le parcours se range par tranches de note (tranchesDeNote.ts), plus petites que les compartiments
  // dont elles viennent : l'indicateur se relève avant elles, le relevé des lignes après, sur ce qui est parcouru.
  const rangs = [
    'const sansHeuristique = sansHeuristiqueDe(prepared, bucketsA, bucketsB);',
    '({ bucketsA, bucketsB } = compartimentsDuParcours(prepared, params, bucketsA, bucketsB, {}, suivi.rangement));',
    'const espace = analyserEspace(prepared, bucketsA, bucketsB, suivi.comptage);',
  ].map((extrait) => worker.indexOf(extrait));
  ok(rangs.every((r, i) => r >= 0 && (i === 0 || r > rangs[i - 1])),
    'Worker de recherche : l’indicateur relevé sur les compartiments de la construction, puis les tranches de note, puis le relevé des lignes');
}
