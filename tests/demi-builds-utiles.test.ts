// Les demi-builds utiles (src/lib/demiBuildsUtiles.ts), sur lesquels la
// profondeur « Exhaustif » fonde une recherche EXACTE : en perdre un seul
// ferait mentir l'écran, qui annonce que rien n'a été écarté. Les autres
// profondeurs trient les leurs avant leur rétention
// (tests/construction-triee.test.ts).
//
// Référence naïve : toutes les paires des deux moitiés construites sans
// limite, jugées une à une par `quickOk` (`enumerer`,
// tests/appariement-rapide.test.ts). Un demi-build est utile s'il est dans au
// moins une paire qui passe. Puis les mêmes builds et les mêmes quasi-succès
// qu'une recherche sans limite, et l'échelle de centaines de milliers de
// demi-builds, où les enveloppes se remplissent vraiment.

import type { BaseStats } from '../src/types';
import type { StatKey } from '../src/lib/effects';
import { prepareSearch, type BuildRequirement, type PreparedSearch, type SearchParams, type SearchResult } from '../src/lib/runeBuildOptim';
import { construireMoitieTypee, sansHeuristiqueDe } from '../src/lib/rechercheRunes';
import { apparierRapide } from '../src/lib/appariementRapide';
import { compartimentsDesCodes } from '../src/lib/constructionRapide';
import { demiBuildsUtiles, moitiesUtiles, type MoitieUtile, type ReglagesDuTri } from '../src/lib/demiBuildsUtiles';
import { TropDeDemiBuilds } from '../src/lib/profondeurExhaustive';
import type { CompartimentType } from '../src/lib/demiBuildsTypes';
import { construire, enumerer, espacesDeProfils, espacesGeneres, espacesPortes, type Espace } from './appariement-rapide.test';
import { SETS_JOKER, mulberry32, randomPool } from '../scripts/lib/randomPool';
import { drain } from '../scripts/lib/drain';
import { egal, ok, titre } from './outils';

const BASE: BaseStats = { hp: 8073, atk: 517, def: 401, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 };
const A = [0, 1, 2] as const, B = [3, 4, 5] as const;
type Slots = readonly [number, number, number];

/** Ce que les espaces d'appariement n'ont pas : quatre à sept minimums, plusieurs sets, « Interdire les broken sets ». */
function espacesDuTri(): Espace[] {
  const espaces: Espace[] = [];
  const PALETTE: [StatKey, number, number][] = [['hp', 9000, 6000], ['atk', 600, 700], ['def', 500, 500], ['spd', 110, 90], ['cr', 20, 60], ['cd', 60, 80], ['res', 20, 50], ['acc', 5, 50]];
  const COMBOS = [[], ['violent', 'will'], ['swift', 'will'], ['fight', 'fight'], ['shield', 'will', 'fight'], ['violent'], ['will']];
  for (let s = 0; espaces.length < 24 && s < 600; s++) {
    const rng = mulberry32(9100 + s);
    const nombre = 1 + (espaces.length % 8);
    const melange = PALETTE.map((p) => ({ p, t: rng() })).sort((x, y) => x.t - y.t).slice(0, nombre);
    const serre = 0.9 - 0.1 * nombre + 0.35 * rng();
    const minStats: BuildRequirement['minStats'] = {};
    for (const { p: [k, bas, etendue] } of melange) minStats[k] = Math.round(bas + Math.max(0, serre) * etendue);
    const sets = COMBOS[Math.floor(rng() * COMBOS.length)];
    const requirement: BuildRequirement = { sets, minStats, ...(rng() < 0.3 ? { maxStats: { hp: 13_000 + Math.floor(rng() * 8000) } } : {}), ...(rng() < 0.35 ? { sansBroken: true } : {}) };
    const params: SearchParams = { base: BASE, artifacts: [], pool: randomPool(rng, sets.length > 1 || requirement.sansBroken ? 10 : 7), requirement, metric: 'eff', maxMs: Infinity, maxCollected: Infinity,
      ...(rng() < 0.4 ? { artifactBounds: { max: { hp: 1500, atk: 100, def: 100 }, min: { hp: 0, atk: 0, def: 0 }, possibles: [{ hp: 1500 }, { atk: 100 }, { def: 100 }] } } : {}) };
    const e = construire(`${nombre} minimum(s), ${sets.join('+') || 'sans set'}${requirement.sansBroken ? ', sans broken' : ''} (${s})`, sansLimite(params));
    if (!e || e.bucketsA.length === 0 || e.bucketsB.length === 0) continue;
    if (e.bucketsA.reduce((n, b) => n + b.combos.length, 0) * e.bucketsB.reduce((n, b) => n + b.combos.length, 0) > 1_500_000) continue;
    espaces.push(e);
  }
  return espaces;
}

const sansLimite = (p: SearchParams): SearchParams => ({ ...p, slotFilterCap: 38_400, bucketCap: Infinity });
const cleDe = (ids: ArrayLike<number>, i = 0) => `${ids[i]},${ids[i + 1]},${ids[i + 2]}`;

/** Les demi-builds d'une moitié utile, par leurs runes. */
function triplets(prepared: PreparedSearch, slots: Slots, m: MoitieUtile): Set<string> {
  const [p0, p1, p2] = slots.map((s) => prepared.filtered[s]);
  const out = new Set<string>();
  for (const { codes } of m.compartiments) for (const code of codes!) {
    const i2 = code % p2.length, r = (code - i2) / p2.length, i1 = r % p1.length;
    out.add(`${p0[(r - i1) / p1.length].id},${p1[i1].id},${p2[i2].id}`);
  }
  return out;
}

/** Les demi-builds qui sont dans au moins une paire acceptée par `quickOk`. */
function reference(e: Espace): { A: Set<string>; B: Set<string>; tous: number } {
  const ref = { A: new Set<string>(), B: new Set<string>(), tous: 0 };
  for (const cle of enumerer(e.prepared, e.bucketsA, e.bucketsB).passantes) {
    const [iA, a, iB, b] = cle.split(':').map(Number);
    ref.A.add(e.bucketsA[iA].combos[a].runes.map((r) => r.id).join()); ref.B.add(e.bucketsB[iB].combos[b].runes.map((r) => r.id).join());
  }
  for (const x of [...e.bucketsA, ...e.bucketsB]) ref.tous += x.combos.length;
  return ref;
}

export function testDemiBuildsUtilesReference() {
  titre('Optimizer · demi-builds utiles — aucun perdu, contre toutes les paires jugées une à une');
  const espaces = [...espacesGeneres(), ...espacesPortes(), ...espacesDeProfils()].map((e) => construire(e.nom, sansLimite(e.params))!).concat(espacesDuTri());
  // Le tri tel qu'il sert, puis volontairement grossier : des axes de 3 paliers, l'accord des sets jamais jugé.
  const TRIS: [string, ReglagesDuTri][] = [['tri de production', {}], ['tri grossier', { paliers: 3, couplesMax: 0 }]];
  for (const [nom, reglages] of TRIS) {
    let perdus = 0, gardes = 0, utiles = 0, tous = 0, exacts = 0, vides = 0;
    const fautes: string[] = [];
    for (const e of espaces) {
      const ref = reference(e), u = demiBuildsUtiles(e.prepared, Infinity, reglages);
      if (!u) { fautes.push(`${e.nom} : hors contrat`); continue; }
      const gA = triplets(e.prepared, A, u.A), gB = triplets(e.prepared, B, u.B);
      const manque = [...ref.A].filter((c) => !gA.has(c)).length + [...ref.B].filter((c) => !gB.has(c)).length;
      if (manque > 0) fautes.push(`${e.nom} : ${manque} perdus`);
      if (gA.size !== u.A.total || gB.size !== u.B.total) fautes.push(`${e.nom} : des demi-builds rendus deux fois`);
      perdus += manque; gardes += gA.size + gB.size; utiles += ref.A.size + ref.B.size; tous += ref.tous;
      if (gA.size === ref.A.size && gB.size === ref.B.size) exacts++;
      if (ref.A.size === 0) vides++;
    }
    egal([perdus, fautes.slice(0, 3)], [0, []], `${nom} : aucun demi-build utile perdu sur ${espaces.length} recherches (${utiles} utiles sur ${tous})`);
    ok(utiles > 5000 && utiles * 2 < tous, `${nom} : les recherches ont de quoi trier (${utiles} utiles sur ${tous}, ${vides} sans aucune paire)`);
    if (reglages.paliers === undefined) ok(gardes <= utiles * 1.05 && exacts >= 20, `${nom} : presque rien d’inutile gardé (${gardes} gardés pour ${utiles} utiles ; exact sur ${exacts} recherches)`);
    else ok(gardes > utiles, `${nom} : il garde des demi-builds inutiles, jamais l’inverse (${gardes} pour ${utiles})`);
  }
}

const finir = (gen: Generator<unknown, SearchResult, void>): SearchResult => { let s = gen.next(); while (!s.done) s = gen.next(); return s.value; };
const builds = (r: SearchResult) => r.candidates.map((c) => c.runeIds.join()).sort();
/** Ce que l'écran lit d'un quasi-succès : la condition et ce qui manque, au plus près. */
const manques = (r: SearchResult) => ({
  parCondition: r.nearMissByCondition.map((n) => `${n.key} ${n.kind} ${n.miss.shortfalls.map((s) => s.actual).join()}`).sort(),
  global: r.globalNearMiss?.shortfalls.length ?? null,
});

export function testDemiBuildsUtilesRecherche() {
  titre('Optimizer · demi-builds utiles — mêmes builds et mêmes quasi-succès qu’une recherche sans limite');
  const espaces = [...espacesGeneres(), ...espacesPortes(), ...espacesDuTri()];
  let trouves = 0, quasi = 0, paires = 0, pairesUtiles = 0;
  const ecarts: string[] = [];
  for (const e of espaces) {
    const p = prepareSearch(sansLimite(e.params))!;
    const a = drain(construireMoitieTypee('A', A, p, p.maxSetsForA)), b = drain(construireMoitieTypee('B', B, p, p.maxSetsForB));
    const m = moitiesUtiles(p, undefined, Infinity);
    ok(sansHeuristiqueDe(p, m.bucketsA, m.bucketsB), `${e.nom} : une recherche sans heuristique`);
    const tout = finir(apparierRapide(p, a, b)), utile = finir(apparierRapide(p, m.bucketsA, m.bucketsB));
    if (builds(tout).join('|') !== builds(utile).join('|')) ecarts.push(`${e.nom} : ${tout.candidates.length} builds, ${utile.candidates.length} avec les utiles`);
    if (JSON.stringify(manques(tout)) !== JSON.stringify(manques(utile))) ecarts.push(`${e.nom} : quasi-succès ${JSON.stringify(manques(tout))} / ${JSON.stringify(manques(utile))}`);
    trouves += tout.candidates.length; quasi += tout.nearMissByCondition.length; paires += tout.explored; pairesUtiles += utile.explored;
  }
  egal(ecarts.slice(0, 3), [], `mêmes builds, mêmes quasi-succès sur ${espaces.length} recherches (${trouves} builds, ${quasi} quasi-succès)`);
  ok(trouves > 1000 && quasi > 0 && pairesUtiles < paires, `des builds, des quasi-succès, et moins de paires à voir (${pairesUtiles} contre ${paires})`);
}

export function testDemiBuildsUtilesCompartiments() {
  titre('Optimizer · demi-builds utiles — les compartiments, ceux d’une construction sans limite');
  // Une ligne par demi-build : ses runes, puis ses colonnes. Hors de l'ordre de production, deux demi-builds à égalité peuvent se suivre autrement : l'ordre ne se compare pas.
  const plat = (c: CompartimentType, ordre: string) => {
    const T = c.combos.pct.length / Math.max(1, c.combos.length);
    const lignes = Array.from({ length: c.combos.length }, (_, i) =>
      [cleDe(c.combos.ids, 3 * i), ...c.combos.pct.slice(i * T, (i + 1) * T), ...c.combos.flat.slice(i * T, (i + 1) * T), c.combos.relevance[i]].join());
    return JSON.stringify([c.counts, c.jokers, c.potential, Object.entries(c.maxPct).sort(), Object.entries(c.maxFlat).sort(), ordre === 'objective' ? lignes : lignes.sort()]);
  };
  let compares = 0;
  for (const e of espacesDuTri().slice(0, 12)) for (const ordre of ['objective', 'potential', 'relevance', 'combined'] as const) {
    const p = e.prepared;
    const attendus = drain(construireMoitieTypee('A', A, p, p.maxSetsForA, ordre));
    const rang = new Map<number, number>();
    A.forEach((s) => p.filtered[s].forEach((r, i) => rang.set(r.id, i)));
    const n1 = p.filtered[1].length, n2 = p.filtered[2].length;
    const obtenus = compartimentsDesCodes(p, A, attendus.map((c) => ({ counts: c.counts, jokers: c.jokers,
      codes: Float64Array.from({ length: c.combos.length }, (_, i) => (rang.get(c.combos.ids[3 * i])! * n1 + rang.get(c.combos.ids[3 * i + 1])!) * n2 + rang.get(c.combos.ids[3 * i + 2])!) })), ordre);
    const parSets = (l: CompartimentType[]) => l.map((c) => plat(c, ordre)).sort();
    if (JSON.stringify(parSets(attendus)) !== JSON.stringify(parSets(obtenus))) ok(false, `${e.nom}, ordre ${ordre} : compartiments différents`);
    compares += attendus.length;
  }
  ok(compares > 100, `mêmes demi-builds, mêmes bornes, même potentiel, et le même ordre en production : ${compares} compartiments, quatre ordres`);
}

export function testDemiBuildsUtilesEchelle() {
  titre('Optimizer · demi-builds utiles — à l’échelle, et la limite de nombre');
  const pool = randomPool(mulberry32(77), 60, SETS_JOKER);
  const requirement: BuildRequirement = { sets: ['violent'], minStats: { atk: 2100, cr: 110, cd: 150, spd: 170 } };
  const params = sansLimite({ base: BASE, artifacts: [], pool, requirement, metric: 'eff', maxMs: Infinity, maxCollected: Infinity });
  const p = prepareSearch(params)!;
  const surs = [...p.demiBuildsSurs.A, ...p.demiBuildsSurs.B].reduce((s, n) => s + n, 0);
  const u = demiBuildsUtiles(p, Infinity)!, total = u.A.total + u.B.total;
  ok(surs > 100_000 && total > 0 && total * 5 < surs, `${surs} demi-builds sûrs, ${total} utiles`);
  const m = moitiesUtiles(p, undefined, total);
  const a = drain(construireMoitieTypee('A', A, p, p.maxSetsForA)), b = drain(construireMoitieTypee('B', B, p, p.maxSetsForB));
  const tout = finir(apparierRapide(p, a, b)), utile = finir(apparierRapide(p, m.bucketsA, m.bucketsB));
  ok(!tout.truncated && tout.candidates.length > 0 && builds(tout).join('|') === builds(utile).join('|'), `mêmes ${tout.candidates.length} builds, ${utile.explored} paires au lieu de ${tout.explored}`);

  const compte = demiBuildsUtiles(p, total - 1)!;
  ok(compte.A.total === u.A.total && compte.B.total === u.B.total && [...compte.A.compartiments, ...compte.B.compartiments].every((c) => c.codes === null), 'au-delà de la limite : le même compte, sans les demi-builds');
  const arret = demiBuildsUtiles(p, total - 1, { sansCompter: true })!, tenus = demiBuildsUtiles(p, total, { sansCompter: true })!;
  egal([arret.A.total + arret.B.total, arret.A.compartiments.length, arret.B.compartiments.length], [Infinity, 0, 0], 'sans compter : arrêté dès la limite dépassée, rien n’est rendu');
  egal([demiBuildsUtiles(p, u.B.total, { sansCompter: true })!.A.total, demiBuildsUtiles(p, 10, { sansCompter: true })!.A.total], [Infinity, Infinity], 'que ce soit sur la première moitié ou sur la seconde');
  egal([tenus.A.total, tenus.B.total], [u.A.total, u.B.total], 'et à la limite juste : les mêmes demi-builds');
  let leve: unknown = null;
  try { moitiesUtiles(p, undefined, total - 1); } catch (e) { leve = e; }
  ok(leve instanceof TropDeDemiBuilds && leve.utiles === total, 'au-delà de la limite : la recherche en une étape se refuse, et dit combien');
}
