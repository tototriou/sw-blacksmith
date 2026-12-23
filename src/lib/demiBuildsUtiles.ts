// Les demi-builds UTILES d'une recherche : ceux qu'au moins un demi-build de
// l'autre moitié complète jusqu'à tous les minimums à la fois. Les autres
// n'entrent dans aucun build, quelle que soit la profondeur : les écarter
// n'est pas une heuristique.
//
// Des minimums serrés en laissent très peu. Mesuré sur un export réel (Lushen,
// Rage, ATQ 3 400, Taux Crit 100, Dgts Crit 220, toutes les runes) : 584 552
// utiles sur 18,95 millions de demi-builds que les sets laissent. La recherche
// exacte tient alors sans tas de rétention ni compartiments à dimensionner.
//
// Comment on le sait sans construire les paires. Chaque demi-build se réduit,
// par stat, à l'entier `W` du noyau d'appariement (appariementRapide.ts) : une
// paire passe le test rapide si et seulement si `W_A + W_B ≥ S` pour chaque
// minimum. L'enveloppe d'une moitié (`Enveloppe`) retient, pour trois minimums
// à la fois, le plus grand `W` d'une stat parmi ses demi-builds qui atteignent
// déjà telle valeur des deux autres. Un demi-build à qui l'enveloppe de
// l'autre moitié ne peut pas donner ce qui lui manque ne sert à rien.
//
// ⚠️ L'enveloppe répond « peut-être » ou « non », jamais « non » à tort : ses
// axes sont rangés par paliers, arrondis du côté qui garde, et à plus de trois
// minimums chaque triplet se juge à part. Un demi-build inutile gardé ne coûte
// que du temps ; l'appariement et la validation exacte restent seuls juges.
// Voir docs/03-developpeur/optimizer/moteur/elagages.md § Demi-builds utiles.

import { INTANGIBLE_SET, StatKey, setPieces } from './effects';
import { constantesNoyau } from './appariementRapide';
import { compartimentsDesCodes, type OrdreCombos } from './constructionRapide';
import type { CompartimentType } from './demiBuildsTypes';
import { TropDeDemiBuilds } from './profondeurExhaustive';
import { PAS_D_AVANCEMENT, partieDe, type Avancer } from './progressionEspace';
import { PreparedSearch, moitieSansBrokenMorte, runeContribution, satisfiesSets } from './runeBuildOptim';

/** Par défaut, les paliers d'un axe de l'enveloppe : au moins un par point pour Taux Crit, Dgts Crit, RES, PRÉ et VIT, donc exacte sur eux. */
const PALIERS = 160;
/** Cases de toutes les enveloppes d'une moitié : au-delà, les axes ont moins de paliers. */
const CASES_MAX = 6_000_000;
/** Triplets de minimums jugés ensemble : tous jusqu'à six minimums. */
const TRIPLETS_MAX = 20;
/** Par défaut, au-delà de ce nombre de couples de compartiments, l'accord de leurs sets ne se juge plus couple par couple : tous comptent comme accordés. */
const COUPLES_MAX = 40_000;
const RIEN = -0x80000000;
/** La part du tri dans l'avancement de `moitiesUtiles`, relevée à neuf millions de demi-builds utiles ; le reste construit leurs compartiments. */
const PART_DU_TRI = 0.1;

/** Les runes d'un emplacement qui comptent pareil pour les sets, avec leurs `W`. */
interface Classe { set: number; joker: number; idx: Int32Array; W: Int32Array; max: Int32Array; min: Int32Array }
interface Compartiment { counts: number[]; jokers: number }
interface Moitie {
  slots: readonly [number, number, number];
  n1: number;
  n2: number;
  classes: Classe[][];
  /** Les triplets de classes que les sets laissent, chacun dans son compartiment. */
  triplets: { c: [Classe, Classe, Classe]; compartiment: number }[];
  compartiments: Compartiment[];
}

/** Trois stats jugées ensemble : `x` et `y` rangent, `v` est la valeur gardée. `−1` : pas d'axe. */
interface Triplet { x: number; y: number; v: number }
interface Probleme { m: number; S: Int32Array; H: Float64Array; avecMax: boolean; triplets: Triplet[]; pas: Float64Array; G: number }
/** Ce qu'une moitié peut apporter à un compartiment de l'autre. */
interface Enveloppe { max: Float64Array; min: Float64Array; tables: Int32Array | null }

export interface ReglagesDuTri {
  /** La finesse du tri : plus grossier, il garde davantage de demi-builds inutiles et n'en perd aucun d'utile. */
  paliers?: number;
  couplesMax?: number;
  /** Au-delà de la limite, s'arrêter là : le total rendu est `Infinity`, pas le compte. */
  sansCompter?: boolean;
}

/** Les demi-builds utiles d'une moitié, par compartiment. */
export interface MoitieUtile {
  compartiments: { counts: number[]; jokers: number; nombre: number; codes: Float64Array | null }[];
  total: number;
}

function classesDe(prepared: PreparedSearch, slot: number, stats: StatKey[], W: (k: number, pct: number, flat: number) => number): Classe[] {
  const m = stats.length;
  const par = new Map<number, number[]>();
  prepared.filtered[slot].forEach((r, i) => {
    const s = r.set === INTANGIBLE_SET ? -2 : prepared.distinctKeys.indexOf(r.set);
    const l = par.get(s);
    if (l) l.push(i);
    else par.set(s, [i]);
  });
  return [...par].map(([s, l]) => {
    const w = new Int32Array(l.length * m), max = new Int32Array(m).fill(RIEN), min = new Int32Array(m).fill(0x7fffffff);
    l.forEach((i, j) => stats.forEach((k, kk) => {
      const c = runeContribution(prepared.filtered[slot][i], k), v = W(kk, c.pct, c.flat);
      w[j * m + kk] = v;
      if (v > max[kk]) max[kk] = v;
      if (v < min[kk]) min[kk] = v;
    }));
    return { set: s === -2 ? -1 : s, joker: s === -2 ? 1 : 0, idx: Int32Array.from(l), W: w, max, min };
  });
}

function moitieDe(prepared: PreparedSearch, slots: readonly [number, number, number], autreMaxSets: number[], stats: StatKey[], W: (k: number, pct: number, flat: number) => number): Moitie {
  const { distinctKeys, requiredPieces, jokerCredit } = prepared;
  const classes = slots.map((s) => classesDe(prepared, s, stats, W));
  const pieces = prepared.sansBroken ? distinctKeys.map(setPieces) : null;
  const compartiments: Compartiment[] = [];
  const parCle = new Map<string, number>();
  const triplets: Moitie['triplets'] = [];
  for (const a of classes[0]) for (const b of classes[1]) for (const c of classes[2]) {
    const jokers = a.joker + b.joker + c.joker;
    if (jokers > 1) continue;
    const counts = distinctKeys.map((_, k) => +(a.set === k) + +(b.set === k) + +(c.set === k));
    if (counts.some((n, k) => n + autreMaxSets[k] + jokerCredit < requiredPieces[k])) continue;
    // Un set de quatre dont la moitié n'a rien, même pas l'Intangible : morte, comme à la construction.
    if (jokers === 0 && counts.some((n, k) => n === 0 && requiredPieces[k] > 3)) continue;
    if (pieces && moitieSansBrokenMorte(counts, jokers, pieces, autreMaxSets, jokerCredit)) continue;
    const cle = `${counts.join()}|${jokers}`;
    let i = parCle.get(cle);
    if (i === undefined) { i = compartiments.length; parCle.set(cle, i); compartiments.push({ counts, jokers }); }
    triplets.push({ c: [a, b, c], compartiment: i });
  }
  return { slots, n1: prepared.filtered[slots[1]].length, n2: prepared.filtered[slots[2]].length, classes, triplets, compartiments };
}

/** Par compartiment de `ici`, les compartiments de `la` dont les sets s'accordent avec lui ; `null` : tous. */
function accords(prepared: PreparedSearch, ici: Moitie, la: Moitie, iciEstA: boolean, couplesMax: number): number[][] | null {
  if (ici.compartiments.length * la.compartiments.length > couplesMax) return null;
  return ici.compartiments.map((x) => la.compartiments.flatMap((y, i) => {
    const [a, b] = iciEstA ? [x, y] : [y, x];
    return a.jokers + b.jokers <= 1 && satisfiesSets(a.counts, a.jokers, b.counts, b.jokers, prepared.distinctKeys, prepared.requirement) ? [i] : [];
  }));
}

/** Les bornes seules, lues sur les classes : ce qu'une moitié peut apporter au plus et au moins, stat par stat. */
function bornesDesClasses(p: Probleme, m: Moitie): Enveloppe[] {
  const env = m.compartiments.map(() => ({ max: new Float64Array(p.m).fill(-Infinity), min: new Float64Array(p.m).fill(Infinity), tables: null }));
  for (const { c, compartiment } of m.triplets) for (let k = 0; k < p.m; k++) {
    env[compartiment].max[k] = Math.max(env[compartiment].max[k], c[0].max[k] + c[1].max[k] + c[2].max[k]);
    env[compartiment].min[k] = Math.min(env[compartiment].min[k], c[0].min[k] + c[1].min[k] + c[2].min[k]);
  }
  return env;
}

/** Pour chaque compartiment, l'enveloppe de tous ceux de l'autre moitié qui s'accordent avec lui ; `null` : aucun. */
function reunir(p: Probleme, env: Enveloppe[], accord: number[][] | null, nombre: number): (Enveloppe | null)[] {
  const connues = new Map<string, Enveloppe | null>();
  const tous = env.map((_, i) => i);
  return Array.from({ length: nombre }, (_, i) => {
    const liste = (accord ? accord[i] : tous).filter((j) => env[j].max.every((v) => v > -Infinity));
    const cle = liste.join();
    let e = connues.get(cle);
    if (e === undefined) {
      e = liste.length === 0 ? null : { max: new Float64Array(p.m).fill(-Infinity), min: new Float64Array(p.m).fill(Infinity), tables: env[liste[0]].tables ? env[liste[0]].tables!.slice() : null };
      if (e) for (const j of liste) {
        for (let k = 0; k < p.m; k++) { e.max[k] = Math.max(e.max[k], env[j].max[k]); e.min[k] = Math.min(e.min[k], env[j].min[k]); }
        const de = env[j].tables, vers = e.tables;
        if (de && vers) for (let q = 0; q < de.length; q++) if (de[q] > vers[q]) vers[q] = de[q];
      }
      connues.set(cle, e);
    }
    return e;
  });
}

/** Chaque case devient le meilleur de toutes celles d'au moins ses deux paliers. */
function fermer(p: Probleme, env: Enveloppe[]): void {
  const { G } = p;
  for (const { tables } of env) if (tables) for (let t = 0; t < p.triplets.length; t++) {
    const o = t * G * G;
    for (let x = G - 1; x >= 0; x--) for (let y = G - 1; y >= 0; y--) {
      const i = o + x * G + y;
      if (x + 1 < G && tables[i + G] > tables[i]) tables[i] = tables[i + G];
      if (y + 1 < G && tables[i + 1] > tables[i]) tables[i] = tables[i + 1];
    }
  }
}

/** Reçoit les codes des demi-builds gardés, compartiment par compartiment, jusqu'à `limite`. */
class Recolte {
  readonly codes: Float64Array[];
  readonly n: Int32Array;
  reste: number;
  constructor(nombre: number, limite: number) {
    this.codes = Array.from({ length: nombre }, () => new Float64Array(256));
    this.n = new Int32Array(nombre);
    this.reste = limite;
  }
  ajouter(b: number, code: number): void {
    if (this.reste-- <= 0) return;
    let c = this.codes[b];
    if (this.n[b] === c.length) { const g = new Float64Array(2 * c.length); g.set(c); this.codes[b] = c = g; }
    c[this.n[b]++] = code;
  }
}

/**
 * Parcourt les triplets de runes d'une moitié et garde ceux que `filtre` (ce
 * que l'autre moitié peut apporter à chaque compartiment) laisse utiles. Rend
 * leur nombre par compartiment et, si demandé, leur propre enveloppe. `null` :
 * arrêté sur une récolte pleine (`sansCompter`).
 */
function parcourir(p: Probleme, mo: Moitie, filtre: (Enveloppe | null)[], avecTables: boolean, recolte: Recolte | null, avancer?: Avancer, sansCompter = false): { nombre: Float64Array; env: Enveloppe[] } | null {
  const { m, S, H, avecMax, G, pas, triplets } = p;
  const nT = triplets.length, G2 = G * G;
  const tx = Int32Array.from(triplets, (t) => t.x), ty = Int32Array.from(triplets, (t) => t.y), tv = Int32Array.from(triplets, (t) => t.v);
  const nombre = new Float64Array(mo.compartiments.length);
  const env: Enveloppe[] = mo.compartiments.map(() => ({ max: new Float64Array(m).fill(-Infinity), min: new Float64Array(m).fill(Infinity), tables: avecTables && nT > 0 ? new Int32Array(nT * G2).fill(RIEN) : null }));
  const w = new Int32Array(m), w0 = new Int32Array(m), w01 = new Int32Array(m), palier = new Int32Array(m), manque = new Int32Array(m);
  const rang = (k: number, v: number): number => { const r = v <= 0 ? 0 : (v * pas[k]) | 0; return r < G ? r : G - 1; };
  /** Vrai si le vecteur `v` (exact, ou un majorant) peut encore être complété. */
  const possible = (v: Int32Array, f: Enveloppe): boolean => {
    for (let k = 0; k < m; k++) {
      const d = S[k] - v[k];
      if (d > f.max[k]) return false;
      manque[k] = d;
    }
    const tables = f.tables;
    if (tables) {
      for (let k = 0; k < m; k++) palier[k] = rang(k, manque[k]);
      for (let t = 0; t < nT; t++) {
        const c = t * G2 + (tx[t] < 0 ? 0 : palier[tx[t]] * G) + (ty[t] < 0 ? 0 : palier[ty[t]]);
        if (tables[c] < manque[tv[t]]) return false;
      }
    }
    return true;
  };
  const trop = (): boolean => sansCompter && recolte !== null && recolte.reste < 0;
  const somme = new Int32Array(m);
  const aVoir = mo.triplets.reduce((n, { c }) => n + c[0].idx.length * c[1].idx.length * c[2].idx.length, 0);
  let vus = 0, dits = 0;
  for (const { c: [c0, c1, c2], compartiment } of mo.triplets) {
    const f = filtre[compartiment];
    if (!f) continue;
    const e = env[compartiment], tab = e.tables;
    const nr0 = c0.idx.length, nr1 = c1.idx.length, nr2 = c2.idx.length, W2 = c2.W;
    let gardes = 0;
    for (let i = 0; i < nr0; i++) {
      if (trop()) return null;
      vus += nr1 * nr2;
      if (avancer && vus - dits >= PAS_D_AVANCEMENT) { dits = vus; avancer(vus / aVoir); }
      for (let k = 0; k < m; k++) { w0[k] = c0.W[i * m + k]; somme[k] = w0[k] + c1.max[k] + c2.max[k]; }
      if (!possible(somme, f)) continue;
      for (let j = 0; j < nr1; j++) {
        for (let k = 0; k < m; k++) { w01[k] = w0[k] + c1.W[j * m + k]; somme[k] = w01[k] + c2.max[k]; }
        if (!possible(somme, f)) continue;
        const base = (c0.idx[i] * mo.n1 + c1.idx[j]) * mo.n2;
        for (let r = 0; r < nr2; r++) {
          for (let k = 0; k < m; k++) w[k] = w01[k] + W2[r * m + k];
          if (!possible(w, f)) continue;
          if (avecMax) {
            let depasse = false;
            for (let k = 0; k < m; k++) if (w[k] + f.min[k] > H[k]) depasse = true;
            if (depasse) continue;
          }
          gardes++;
          for (let k = 0; k < m; k++) { if (w[k] > e.max[k]) e.max[k] = w[k]; if (w[k] < e.min[k]) e.min[k] = w[k]; }
          if (tab) {
            for (let k = 0; k < m; k++) palier[k] = rang(k, w[k]);
            for (let t = 0; t < nT; t++) {
              const o = t * G2 + (tx[t] < 0 ? 0 : palier[tx[t]] * G) + (ty[t] < 0 ? 0 : palier[ty[t]]);
              if (w[tv[t]] > tab[o]) tab[o] = w[tv[t]];
            }
          }
          if (recolte) recolte.ajouter(compartiment, base + c2.idx[r]);
        }
      }
    }
    nombre[compartiment] += gardes;
  }
  if (trop()) return null;
  if (avecTables) fermer(p, env);
  return { nombre, env };
}

/** Plus que la limite, sans savoir combien (`sansCompter`). */
const TROP = { A: { compartiments: [], total: Infinity }, B: { compartiments: [], total: Infinity } };

/**
 * Les demi-builds utiles des deux moitiés, sur les pools que garde la
 * préparation. Au-delà de `limite` au total, seul leur nombre est rendu
 * (`codes` nuls). `null` hors du contrat entier du noyau.
 */
export function demiBuildsUtiles(prepared: PreparedSearch, limite: number, reglages: ReglagesDuTri = {}, avancer?: Avancer): { A: MoitieUtile; B: MoitieUtile } | null {
  const c = constantesNoyau(prepared);
  const stats: StatKey[] = [], S: number[] = [], H: number[] = [];
  const rangs: number[] = [];
  for (let kk = 0; kk < c.m; kk++) {
    // Mêmes seuils que le noyau (`Seuils d'une ligne`) : `W > L` pour un minimum, `W ≤ H` pour un maximum.
    const mini = Number.isNaN(c.minC[kk]) ? -Infinity : c.pct[kk]
      ? 100 * (c.minC[kk] - 1 - c.b[kk] - c.fixFlatMin[kk]) - c.b[kk] * c.fixPctMin[kk] + 1
      : c.minC[kk] - c.b[kk] - c.A0[kk] - c.fixFlatMin[kk];
    const maxi = Number.isNaN(c.maxF[kk]) ? Infinity : c.pct[kk]
      ? 100 * (c.maxF[kk] - c.b[kk] - c.fixFlatMax[kk]) - c.b[kk] * c.fixPctMax[kk]
      : c.maxF[kk] - c.b[kk] - c.A0[kk] - c.fixFlatMax[kk];
    if (mini <= 0 && maxi === Infinity) continue;
    if (mini !== -Infinity && !Number.isSafeInteger(mini)) return null;
    stats.push(c.cles[kk]); rangs.push(kk); S.push(Math.max(mini, 0)); H.push(maxi);
  }
  const W = (k: number, pct: number, flat: number) => (c.pct[rangs[k]] ? c.b[rangs[k]] * pct + 100 * flat : flat);
  const A = moitieDe(prepared, [0, 1, 2], prepared.maxSetsForA, stats, W);
  const B = moitieDe(prepared, [3, 4, 5], prepared.maxSetsForB, stats, W);
  for (const m of [A, B]) for (const cl of m.classes.flat()) if (cl.W.some((v) => v < 0)) return null;

  const m = stats.length;
  if (m === 0) {
    // Aucune stat à juger : tout demi-build que les sets laissent est utile. Trop nombreux, ils se comptent sans se parcourir.
    const nombre = (mo: Moitie) => mo.triplets.reduce((n, { c }) => n + c[0].idx.length * c[1].idx.length * c[2].idx.length, 0);
    if (nombre(A) + nombre(B) > limite) return reglages.sansCompter ? TROP : { A: { compartiments: [], total: nombre(A) }, B: { compartiments: [], total: nombre(B) } };
  }
  // Les stats qui ont un minimum à atteindre, de la plus petite étendue à la plus grande : la dernière d'un triplet est sa valeur, jamais un axe.
  const utiles = S.map((_, k) => k).filter((k) => S[k] > 0).sort((x, y) => S[x] - S[y]);
  const triplets: Triplet[] = [];
  if (utiles.length === 2) triplets.push({ x: -1, y: utiles[0], v: utiles[1] });
  for (let i = 0; i < utiles.length; i++) for (let j = i + 1; j < utiles.length; j++) for (let k = j + 1; k < utiles.length; k++) {
    if (triplets.length < TRIPLETS_MAX) triplets.push({ x: utiles[i], y: utiles[j], v: utiles[k] });
  }
  const tablesAuPlus = Math.max(1, triplets.length) * Math.max(1, A.compartiments.length, B.compartiments.length);
  const G = Math.max(2, Math.min(reglages.paliers ?? PALIERS, Math.floor(Math.sqrt(CASES_MAX / tablesAuPlus))));
  const p: Probleme = { m, S: Int32Array.from(S), H: Float64Array.from(H), avecMax: H.some((h) => h !== Infinity), triplets, G,
    pas: Float64Array.from(S, (s) => (s + 1 <= G ? 1 : G / (s + 1))) };

  const couplesMax = reglages.couplesMax ?? COUPLES_MAX;
  const accordA = accords(prepared, A, B, true, couplesMax), accordB = accords(prepared, B, A, false, couplesMax);
  const pourA = (env: Enveloppe[]) => reunir(p, env, accordA, A.compartiments.length);
  const pourB = (env: Enveloppe[]) => reunir(p, env, accordB, B.compartiments.length);
  const taille = (mo: Moitie) => mo.slots.reduce((n, s) => n * prepared.filtered[s].length, 1);
  // La plus petite moitié d'abord, jugée sur les seules bornes de l'autre ; puis l'autre, sur l'enveloppe de celle-ci ; puis elle, de nouveau.
  const BdAbord = taille(B) <= taille(A);
  const [petite, grande, pourPetite, pourGrande] = BdAbord ? [B, A, pourB, pourA] as const : [A, B, pourA, pourB] as const;
  const tP = taille(petite), tG = taille(grande), tout = 2 * tP + tG;
  const brute = parcourir(p, petite, pourPetite(bornesDesClasses(p, grande)), true, null, partieDe(avancer, 0, tP / tout))!;
  const rG = new Recolte(grande.compartiments.length, limite);
  const sansCompter = reglages.sansCompter ?? false, total = (n: Float64Array) => n.reduce((x, y) => x + y, 0);
  const g = parcourir(p, grande, pourGrande(brute.env), true, rG, partieDe(avancer, tP / tout, (tP + tG) / tout), sansCompter);
  if (!g) return TROP;
  const rP = new Recolte(petite.compartiments.length, sansCompter ? limite - total(g.nombre) : limite);
  const q = parcourir(p, petite, pourPetite(g.env), false, rP, partieDe(avancer, (tP + tG) / tout, 1), sansCompter);
  if (!q) return TROP;
  const tient = total(g.nombre) + total(q.nombre) <= limite;
  const rendre = (mo: Moitie, nombre: Float64Array, r: Recolte): MoitieUtile => ({
    compartiments: mo.compartiments.map((b, i) => ({ counts: b.counts, jokers: b.jokers, nombre: nombre[i], codes: tient ? r.codes[i].slice(0, r.n[i]) : null })).filter((b) => b.nombre > 0),
    total: total(nombre),
  });
  const deG = rendre(grande, g.nombre, rG), deP = rendre(petite, q.nombre, rP);
  return BdAbord ? { A: deG, B: deP } : { A: deP, B: deG };
}

/**
 * Les deux moitiés de la recherche, réduites à leurs demi-builds utiles et
 * prêtes pour l'appariement : mêmes builds qu'une construction sans limite de
 * places. Lève `TropDeDemiBuilds` au-delà de `limite` (`Infinity` demi-builds :
 * hors du contrat entier du noyau, leur nombre n'est pas connu).
 */
export function moitiesUtiles(prepared: PreparedSearch, ordre: OrdreCombos | undefined, limite: number, avancer?: Avancer): { bucketsA: CompartimentType[]; bucketsB: CompartimentType[] } {
  const u = demiBuildsUtiles(prepared, limite, {}, partieDe(avancer, 0, PART_DU_TRI)), utiles = u ? u.A.total + u.B.total : Infinity;
  if (!u || utiles > limite) throw new TropDeDemiBuilds(utiles);
  const batir = (m: MoitieUtile, slots: readonly [number, number, number], de: number, a: number) =>
    compartimentsDesCodes(prepared, slots, m.compartiments.map((c) => ({ counts: c.counts, jokers: c.jokers, codes: c.codes! })), ordre, partieDe(avancer, de, a));
  const entre = PART_DU_TRI + (1 - PART_DU_TRI) * (utiles > 0 ? u.A.total / utiles : 1);
  return { bucketsA: batir(u.A, [0, 1, 2], PART_DU_TRI, entre), bucketsB: batir(u.B, [3, 4, 5], entre, 1) };
}
