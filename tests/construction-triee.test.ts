// Le tri des demi-builds utiles avant la rétention (src/lib/constructionTriee.ts),
// de Bas à Extrême : aucun build de la construction seule ne doit y être perdu,
// et chaque profondeur doit contenir la précédente.
//
// Références : la construction seule du même préréglage (`construireMoitieTypee`),
// celle qui n'a aucune limite de places quand le tri dit tout garder, et un
// classement naïf des demi-builds quand il retient. Les moitiés passent par
// l'orchestrateur de l'app (`construireMoitiesEmboiteesTypees`) et par le
// lanceur du tri ; la dernière vérification les compare aux vrais fils de Node.

import { readFileSync } from 'node:fs';
import type { BaseStats, RuneDetail } from '../src/types';
import {
  BUCKET_CAP_DIVISEUR_SANS_BROKEN, bucketCapFor, bucketKeyOf, prepareSearch, weightedContribution,
  type BuildRequirement, type HalfCombo, type Objective, type PreparedSearch, type SearchParams, type SearchResult,
} from '../src/lib/runeBuildOptim';
import { construireMoitieTypee, sansHeuristiqueDe } from '../src/lib/rechercheRunes';
import { construireMoitiesEmboiteesTypees, type RequeteMoitie } from '../src/lib/constructionEmboitee';
import { PLACES_EN_TOUT, UTILES_MAX, placesEnTout, trierLesPrereglages, type IssueDuTri } from '../src/lib/constructionTriee';
import { compartimentsDesCodes, type OrdreCombos } from '../src/lib/constructionRapide';
import { demiBuildsUtiles } from '../src/lib/demiBuildsUtiles';
import { objetsDesCompartiments, type CompartimentType } from '../src/lib/demiBuildsTypes';
import { apparierRapide } from '../src/lib/appariementRapide';
import { construireMoitiesEnParallele, ensureBuildHalfBundle } from '../scripts/lib/buildHalvesNode';
import { SETS_JOKER, mulberry32, randomPool } from '../scripts/lib/randomPool';
import { drain } from '../scripts/lib/drain';
import { egal, ok, titre } from './outils';

const BASE: BaseStats = { hp: 8073, atk: 517, def: 401, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 };
const PROFONDEURS = [['Bas', 40], ['Moyen', 80], ['Haut', 150], ['Extrême', 300]] as const;
const OBJECTIFS: [Objective, SearchParams['objectiveStats']][] = [['efficience', undefined], ['ehp', undefined], ['vitesse', undefined], ['degats_reels', ['atk', 'cr', 'cd']]];

type Moities = { A: CompartimentType[]; B: CompartimentType[] };

function parametres(pool: RuneDetail[], requirement: BuildRequirement, slotFilterCap: number, autres: Partial<SearchParams> = {}): SearchParams {
  return { base: BASE, artifacts: [], pool, requirement, slotFilterCap, metric: 'eff', maxMs: Infinity, maxCollected: Infinity, ...autres };
}

/** Le fil de construction, sans Worker : ce que `build-half-worker.ts` et `buildHalf.worker.ts` calculent. */
const construire = (r: RequeteMoitie): CompartimentType[] => drain(construireMoitieTypee(r.half, r.slotIdxs, r, r.otherHalfMaxSets, r.combosOrderMode));

/** Les moitiés d'une recherche telles que l'app les bâtit, avec ou sans le tri, et les fils lancés pour elles. */
async function moities(p: PreparedSearch, avecTri = true, ordre?: OrdreCombos): Promise<Moities & { issue: IssueDuTri; fils: string[]; progression: number }> {
  const fils: string[] = [];
  let progression = 0;
  const lancer = async (r: RequeteMoitie, avancer: (vus: number, total: number) => void) => {
    const runes = r.filtered[r.slotIdxs[0]].length;
    fils.push(`${r.half}${r.rangPrereglage}`);
    avancer(runes, runes);
    return construire(r);
  };
  const tri = avecTri ? trierLesPrereglages(p, ordre) : null;
  const { bucketsA, bucketsB } = await construireMoitiesEmboiteesTypees(p, ordre, tri ? tri.lanceur(lancer) : lancer, (_half, vus, total) => { progression = vus / total; });
  return { A: bucketsA, B: bucketsB, issue: tri?.issue ?? 'aucun', fils: fils.sort(), progression };
}

/** Chaque demi-build d'une moitié, précédé de son compartiment. */
function demiBuilds(l: CompartimentType[]): Set<string> {
  const out = new Set<string>();
  for (const c of l) for (let i = 0; i < c.combos.length; i++) out.add(`${bucketKeyOf(c.counts, c.jokers)} ${c.combos.ids[3 * i]},${c.combos.ids[3 * i + 1]},${c.combos.ids[3 * i + 2]}`);
  return out;
}
const nombre = (m: Moities) => [...m.A, ...m.B].reduce((n, c) => n + c.combos.length, 0);

function builds(p: PreparedSearch, m: Moities): Set<string> {
  const gen = apparierRapide(p, m.A, m.B);
  let s = gen.next();
  while (!s.done) s = gen.next();
  const r: SearchResult = s.value;
  if (r.truncated) throw new Error('recherche tronquée : la comparaison ne vaudrait rien');
  return new Set(r.candidates.map((c) => c.runeIds.join()));
}
const manquants = (petit: Set<string>, grand: Set<string>) => [...petit].filter((x) => !grand.has(x)).length;

export async function testConstructionTrieeBuilds() {
  titre('Optimizer · tri avant la rétention — aucun build perdu, chaque profondeur dans la suivante, quatre objectifs');
  const minimums: BuildRequirement[] = [
    { sets: ['violent'], minStats: { spd: 255, cr: 105, cd: 230 } },
    { sets: [], minStats: { atk: 2900, cr: 140, cd: 270 } },
    { sets: ['swift'], minStats: { spd: 320, hp: 25_000 }, maxStats: { cr: 60 } },
  ];
  let gagnes = 0, avant = 0, apres = 0;
  const vus = new Set<IssueDuTri>();
  const fautes: string[] = [];
  for (const [i, requirement] of minimums.entries()) for (const [objective, objectiveStats] of OBJECTIFS) {
    const pool = randomPool(mulberry32(6100 + i), 32, SETS_JOKER);
    let precedent: Set<string> | null = null;
    // Des places réduites : à ces tailles de pool, les vraies ne coupent rien.
    for (const [nom, cap] of PROFONDEURS) {
      const p = prepareSearch(parametres(pool, requirement, cap, { objective, objectiveStats, bucketCap: cap * 2 }))!;
      p.cransEmboites = p.cransEmboites.map((c, j) => ({ ...c, bucketCap: [150, 80, 40].filter((x) => x < cap)[j] * 2 }));
      const seule = await moities(p, false), triee = await moities(p);
      const b0 = builds(p, seule), b1 = builds(p, triee);
      vus.add(triee.issue);
      const quoi = `${objective}, ${requirement.sets.join() || 'sans set'}, ${nom}`;
      if (manquants(b0, b1) > 0) fautes.push(`${quoi} : ${manquants(b0, b1)} builds de la construction seule perdus`);
      if (precedent && manquants(precedent, b1) > 0) fautes.push(`${quoi} : ${manquants(precedent, b1)} builds de la profondeur d’avant perdus`);
      precedent = b1;
      avant += b0.size; apres += b1.size;
      if (b1.size > b0.size) gagnes++;
    }
  }
  egal(fautes.slice(0, 4), [], `aucun build perdu sur ${minimums.length * OBJECTIFS.length * PROFONDEURS.length} recherches (${avant} builds sans le tri, ${apres} avec)`);
  ok(avant > 1000 && gagnes >= 20, `et le tri en trouve de plus : ${gagnes} recherches en gagnent`);
  ok(vus.has('tous') && vus.has('meilleurs'), 'les deux issues du tri ont servi');
}

export async function testConstructionTrieeRegle() {
  titre('Optimizer · tri avant la rétention — tout garder, retenir parmi les utiles, ou construire');
  egal(PROFONDEURS.map(([, cap]) => PLACES_EN_TOUT * bucketCapFor(cap)), [150_000, 300_000, 562_500, 1_125_000], 'les demi-builds utiles que chaque profondeur garde tous');
  egal(placesEnTout({ bucketCap: bucketCapFor(80, true), sansBroken: true }), 300_000, `« Interdire les broken sets » divise les places d’un compartiment par ${BUCKET_CAP_DIVISEUR_SANS_BROKEN}, pas ce total`);

  const pool = randomPool(mulberry32(6200), 36, SETS_JOKER);
  const requirement: BuildRequirement = { sets: ['violent'], minStats: { spd: 235, cr: 95, cd: 200 } };
  const preparer = (bucketCap: number) => ({ ...prepareSearch(parametres(pool, requirement, 80, { bucketCap }))!, cransEmboites: [] });
  const u = demiBuildsUtiles(preparer(6000), Infinity)!, utiles = u.A.total + u.B.total;
  ok(utiles > 5000, `${utiles} demi-builds utiles sur ${2 * 36 ** 3}`);

  // Autant de places que de demi-builds utiles : tous gardés, donc les builds d'une construction sans aucune limite.
  const juste = Math.ceil(utiles / PLACES_EN_TOUT);
  const p = preparer(juste), tout = await moities(p);
  egal([tout.issue, nombre(tout), tout.fils], ['tous', utiles, []], `à ${juste} places par tranche : tous gardés, et aucun fil de construction lancé`);
  const infini = preparer(Infinity);
  const exact = builds(infini, await moities(infini, false)), obtenus = builds(p, tout);
  ok(exact.size > 100 && exact.size === obtenus.size && manquants(exact, obtenus) === 0, `et les ${exact.size} builds que ses runes permettent, comme sans limite de places`);

  // Une place de moins : les meilleurs, parmi les utiles seulement.
  const p2 = preparer(juste - 1), retenus = await moities(p2);
  egal([retenus.issue, retenus.fils], ['meilleurs', []], `à ${juste - 1} places : les meilleurs de chaque tranche`);
  const tranches = 2 + p2.retentionKeys.length;
  ok(nombre(retenus) < utiles, `${nombre(retenus)} demi-builds, sur ${tranches} tranches`);
  const seule = await moities(p2, false);
  for (const h of ['A', 'B'] as const) {
    const listeUtile = demiBuilds(tout[h]), gardes = demiBuilds(retenus[h]);
    egal(manquants(gardes, listeUtile), 0, `moitié ${h} : rien que des demi-builds utiles`);
    egal([...demiBuilds(seule[h])].filter((c) => listeUtile.has(c) && !gardes.has(c)).length, 0, `moitié ${h} : tous les utiles que la construction seule gardait`);
  }
  ok(!sansHeuristiqueDe({ preFiltrageComplet: true, bucketCap: 5 }, (await moities(preparer(5))).A, retenus.B), 'une rétention qui a coupé ne passe jamais pour « sans heuristique »');

  // Des réglages de mesure que les tas n'acceptent pas : la construction sait quoi en faire.
  for (const cap of [3.5, -1]) egal(trierLesPrereglages(preparer(cap), undefined).issue, 'aucun', `une limite de ${cap} : pas de tri`);
  egal(trierLesPrereglages(infini, undefined).issue, 'tous', 'sans limite de places : tout est gardé');
}

export function testConstructionTrieeRetention() {
  titre('Optimizer · tri avant la rétention — les meilleurs de chaque tranche, à égalité comprise, contre un classement naïf');
  let compares = 0, coupes = 0, egalites = 0;
  const cle = (c: HalfCombo) => c.runes.map((x) => x.id).join();
  for (const [i, sets] of [['violent'], ['swift', 'will'], []].entries()) for (const [objective, objectiveStats] of OBJECTIFS) for (const bucketCap of [1, 7, 60]) {
    const ordre = (['objective', 'potential', 'relevance', 'combined'] as const)[(i + bucketCap) % 4];
    const params = parametres(randomPool(mulberry32(6300 + i), 14, SETS_JOKER), { sets, minStats: { spd: 120, cr: 30 } }, 80, { objective, objectiveStats, bucketCap });
    const p = { ...prepareSearch(params)!, cransEmboites: [] }, large = { ...p, bucketCap: 5000 };
    for (const [half, slots, autre] of [['A', [0, 1, 2], p.maxSetsForA], ['B', [3, 4, 5], p.maxSetsForB]] as const) {
      const tous = drain(construireMoitieTypee(half, slots, large, autre, ordre)), objets = objetsDesCompartiments(tous, p.filtered);
      const construits = objetsDesCompartiments(drain(construireMoitieTypee(half, slots, p, autre, ordre)), p.filtered);
      const rang = new Map<number, number>();
      for (const s of slots) p.filtered[s].forEach((r, j) => rang.set(r.id, j));
      const n1 = p.filtered[slots[1]].length, n2 = p.filtered[slots[2]].length;
      const obtenus = objetsDesCompartiments(compartimentsDesCodes(p, slots, objets.map((c) => ({ counts: c.counts, jokers: c.jokers,
        codes: Float64Array.from(c.combos, ({ runes: [a, b, d] }) => (rang.get(a.id)! * n1 + rang.get(b.id)!) * n2 + rang.get(d.id)!) })), ordre, undefined, true), p.filtered);
      for (const [k, c] of objets.entries()) {
        // Le classement naïf : la note générique, la note combinée des minimums, puis chaque stat retenue.
        const notes: ((x: HalfCombo) => number)[] = [(x) => x.relevanceScore,
          (x) => p.minEntries.reduce((n, e) => n + (e.min > 0 ? weightedContribution(BASE, e.k, x.pct[e.k] ?? 0, x.flat[e.k] ?? 0) / e.min : 0), 0),
          ...p.retentionKeys.map((s) => (x: HalfCombo) => weightedContribution(BASE, s, x.pct[s] ?? 0, x.flat[s] ?? 0))];
        const seuils = notes.map((f) => c.combos.map(f).sort((x, y) => y - x)[bucketCap - 1] ?? -Infinity);
        const attendus = c.combos.filter((x) => notes.some((f, s) => f(x) >= seuils[s])).map(cle).sort();
        const gardes = obtenus[k].combos.map(cle).sort(), quoi = `${sets.join('+') || 'sans set'}, ${objective}, ${bucketCap} places, moitié ${half}, ${bucketKeyOf(c.counts, c.jokers)}`;
        if (attendus.join('|') !== gardes.join('|')) ok(false, `${quoi} : ${gardes.length} gardés, ${attendus.length} attendus`);
        const avant = construits.find((x) => bucketKeyOf(x.counts, x.jokers) === bucketKeyOf(c.counts, c.jokers))!, dedans = new Set(gardes);
        const perdus = avant.combos.filter((x) => !dedans.has(cle(x))).length;
        if (perdus > 0) ok(false, `${quoi} : ${perdus} demi-builds de la construction perdus`);
        if (JSON.stringify([obtenus[k].maxPct, obtenus[k].maxFlat, obtenus[k].potential]) !== JSON.stringify([avant.maxPct, avant.maxFlat, avant.potential])) ok(false, `${quoi} : d’autres bornes que la construction`);
        compares++;
        if (gardes.length < c.combos.length) coupes++;
        if (gardes.length > avant.combos.length) egalites++;
      }
    }
  }
  ok(compares > 100 && coupes > 50 && egalites > 20, `${compares} compartiments : les demi-builds attendus, tous ceux de la construction, mêmes bornes (${coupes} coupés par la limite, ${egalites} avec des égalités en plus)`);
}

export async function testConstructionTrieeSansMinimum() {
  titre('Optimizer · tri avant la rétention — trop de demi-builds utiles : la construction habituelle, les profondeurs plus étroites comprises');
  const pool = randomPool(mulberry32(6400), 120, SETS_JOKER);
  const p = prepareSearch(parametres(pool, { sets: [], minStats: {} }, 150))!;
  // Tous les triplets de runes, sauf ceux qui portent deux Intangible : un build n'en a qu'une.
  const triplets = (slots: number[]) => {
    const [a, b, c] = slots.map((s) => { const j = p.filtered[s].filter((r) => r.set === 'intangible').length; return { j, reste: p.filtered[s].length - j }; });
    return a.reste * b.reste * c.reste + a.j * b.reste * c.reste + a.reste * b.j * c.reste + a.reste * b.reste * c.j;
  };
  const utiles = triplets([0, 1, 2]) + triplets([3, 4, 5]);
  ok(utiles > UTILES_MAX, `aucun minimum : les ${utiles} demi-builds sont utiles, plus que la limite`);
  const u = demiBuildsUtiles(p, UTILES_MAX)!, arret = demiBuildsUtiles(p, UTILES_MAX, { sansCompter: true })!;
  egal([u.A.total + u.B.total, u.A.compartiments.length, arret.A.total], [utiles, 0, Infinity], 'ils se comptent sans se parcourir');
  const m = await moities(p);
  egal([m.issue, m.fils, m.progression], ['aucun', ['A0', 'B0'], 1], 'la recherche se construit, Bas et Moyen se trient sans fil, et l’avancement va jusqu’au bout');
  const seule = await moities(p, false);
  egal([manquants(demiBuilds(seule.A), demiBuilds(m.A)), manquants(demiBuilds(seule.B), demiBuilds(m.B))], [0, 0], 'aucun demi-build de la construction seule perdu');
  const bas = prepareSearch(parametres(pool, { sets: [], minStats: {} }, 40))!;
  const triBas = await moities(bas);
  egal([manquants(demiBuilds(triBas.A), demiBuilds(m.A)), manquants(demiBuilds(triBas.B), demiBuilds(m.B))], [0, 0], `et Haut contient ses ${nombre(triBas)} demi-builds`);
}

export async function testConstructionTrieeBranchement() {
  titre('Optimizer · tri avant la rétention — les vrais fils, un manque de mémoire, et le Worker de l’app');
  const pool = randomPool(mulberry32(6500), 60, SETS_JOKER);
  const requirement: BuildRequirement = { sets: ['violent'], minStats: { spd: 220, cr: 100, cd: 180 } };
  const bundle = await ensureBuildHalfBundle();
  // 5 places : la recherche retient, ses profondeurs plus étroites se trient à leur tour.
  for (const bucketCap of [undefined, 5]) {
    const params = parametres(pool, requirement, 80, { objective: 'efficience', ...(bucketCap ? { bucketCap } : {}) });
    const p = prepareSearch(params)!;
    const node = await construireMoitiesEnParallele(p, params, bundle), ici = await moities(p);
    egal(node.tri, ici.issue, `la ligne de commande dit ce que le tri a fait : ${node.tri}`);
    egal([[...demiBuilds(node.bucketsA)], [...demiBuilds(node.bucketsB)]], [[...demiBuilds(ici.A)], [...demiBuilds(ici.B)]], `mêmes demi-builds, même ordre (${nombre(ici)})`);
  }

  // Pas la place de trier : la construction prend le relais. Toute autre erreur remonte.
  const p = prepareSearch(parametres(pool, requirement, 80))!;
  const enPanne = (erreur: Error): PreparedSearch => ({ ...p, filtered: new Proxy(p.filtered, { get(cible, cle) { if (cle === 'length') return cible.length; throw erreur; } }) });
  egal(trierLesPrereglages(enPanne(new RangeError('Array buffer allocation failed')), undefined).issue, 'aucun', 'une allocation refusée : la recherche se construit');
  let leve = '';
  try { trierLesPrereglages(enPanne(new TypeError('autre chose')), undefined); } catch (e) { leve = (e as Error).message; }
  egal(leve, 'autre chose', 'une autre erreur n’est pas avalée');

  // Un traceur de diagnostic ne change rien à ce que le tri garde.
  const suivi = prepareSearch({ ...parametres(pool, requirement, 80), traceur: { runeIds: p.filtered.map((l) => l[0].id) } })!;
  egal([...demiBuilds((await moities(suivi)).A)].length, [...demiBuilds((await moities(p)).A)].length, 'un build suivi : les mêmes demi-builds');

  // Le Worker de l'écran ne s'exécute pas sous Node : sa source dit qu'il trie avant de construire, et s'arrête entre les deux.
  const worker = readFileSync('src/workers/runeBuildOptim.worker.ts', 'utf8');
  const rangs = [
    'const tri = trierLesPrereglages(prepared, params.combosOrderMode, suivi.tri);',
    'await cederLaMain();',
    "if (stopped) throw new Error('stopped');",
    'construireMoitiesEmboiteesTypees(prepared, params.combosOrderMode, tri.lanceur(buildHalfInWorker), construit ? postBuildProgress : undefined)',
    'if (construit) suivi = suivre();',
  ];
  let depuis = 0;
  for (const extrait of rangs) {
    const i = worker.indexOf(extrait, depuis);
    ok(i >= depuis, `Worker de recherche : ${extrait}`);
    depuis = Math.max(depuis, i);
  }
}
