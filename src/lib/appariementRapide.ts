// Noyau de l'appariement sur tableaux typés : le chemin de production
// (`apparier` dans src/lib/rechercheRunes.ts en séquentiel,
// `appariementRapideParallele.ts` en parallèle). `pairBuckets`
// (runeBuildOptim.ts) reste la RÉFÉRENCE et le chemin du traceur de diagnostic.
// Voir docs/03-developpeur/optimizer/moteur/pipeline.md § Appariement séquentiel.
// Il ne remplace que la boucle la plus intérieure (`for comboB of bB.combos`) :
// ordre des paires de compartiments, prédicats de compartiment et de comboA,
// et tout ce qui suit `quickOk` restent ceux de la production.
//
// L'idée : `quickOk` rejette l'écrasante majorité des paires. Pour un comboA
// et une stat contrainte, la contribution d'un comboB se réduit à UN entier
// `W` (`b × pct + 100 × flat` pour PV/ATQ/DEF, `flat` sinon), et la paire
// échoue à `quickOk` si et seulement si, pour une stat, `W ≤ L` ou `W > H`,
// `L`/`H` calculés une fois par comboA. Ces deux équivalences (rejet du
// minimum `ceil(n / 100) < t` ⟺ `n ≤ 100 (t − 1)`, rejet du maximum
// `ceil(n / 100) > t` ⟺ `n > 100 t`) ne valent que sous des préconditions
// d'intégrité vérifiées avant toute paire (`verifierContrat`) ; sans elles,
// les colonnes se parcourent sans saut (`apparierSansSauts`).
//
// Les bornes écrites, leurs préconditions et l'ordre de visite :
// docs/03-developpeur/optimizer/moteur/noyau-appariement.md.
//
// Au-delà du plafond, une clé de plus : la part de note de chaque comboB,
// comparée au seuil de la sélection des meilleurs (`SeuilDeNote`). Une paire
// dont la note ne peut pas dépasser ce seuil est sautée comme une paire qui
// échoue à `quickOk` : elle ne serait pas gardée (§ Sauts sous le seuil de la
// sélection, plus bas ; src/lib/seuilDeNote.ts).
//
// ⚠️ **Ce qui suit `quickOk`** : `Collecteur.valider` est une copie conforme
// de `pairBuckets` (runeBuildOptim.ts, de `const runes` à `candidates.push`),
// avec la fonction privée dont il dépend (`totalCondition`) et la mesure du
// build (`mesureDesRunes`, exportée) — c'est le chemin de RÉFÉRENCE. S'y ajoute
// `Collecteur.validerTypee` : la même validation sur tableaux typés
// (validationRapide.ts), prise dès que son contrat numérique tient, avec le
// même quasi-succès (mêmes tentatives, mêmes remplacements) et des `StatRow`
// construits seulement quand ils sont gardés. Une divergence se voit au
// différentiel du banc et au test `validation-rapide`.

import { GearSet, RuneDetail } from '../types';
import { StatKey, activeSets } from './effects';
import { computeStats, StatRow } from './stats';
import { missingSets } from './recoMatch';
import { AurasPropres, aurasPropresDesSetsActifs, pointsAuraResPrePropres } from './damage';
import { BornesDeNote, LimitesEcarts, ValidationTypee } from './validationRapide';
import { Avancer, PAS_D_AVANCEMENT, partieDe } from './progressionEspace';
import { SortieCandidats, ColonnesCandidats, LIGNES_PAR_BLOC, ajouterObjetCandidat, extraireBlocs } from './candidatsCompacts';
import { Compartiment, VueCombo, idCombo, lireCombo, nouvelleVueCombo, objetsDesCompartiments } from './demiBuildsTypes';
import { SeuilDeNote, seuilDeLigne, seuilDeProduit, seuilDeSomme, seuilEnLog } from './seuilDeNote';
import { MARGE_GRILLE, TableDeMajorants, arrondiSup32, cleARefaire } from './tableDeMajorants';
import {
  BuildCandidate,
  BuildRequirement,
  CHECKPOINT_EVERY,
  NearMiss,
  NoteHorsRecherche,
  Objective,
  PairingProgress,
  PreparedSearch,
  SearchParams,
  SearchResult,
  StatShortfall,
  bucketPairFeasibleMin,
  comboAFeasible,
  pairBuckets,
  prepareSearch,
  fichesDuTestConjoint,
  mesureDesRunes,
  satisfiesSets,
} from './runeBuildOptim';

/** Taille d'un bloc de comboB consécutifs (ordre d'origine) pour le saut par bloc. */
export const TAILLE_BLOC = 64;
/** La dichotomie est prise quand la stat la plus sélective laisse au plus `n / FACTEUR_DICHOTOMIE` comboB. */
export const FACTEUR_DICHOTOMIE = 4;
/** Taille d'un bloc de l'ordre TRIÉ d'une stat (dichotomie), pour le saut par bloc dans cet ordre. */
export const TAILLE_BLOC_TRI = 16;

// Bornes du contrat numérique : valeurs entières, produits
// `b × p` exacts en Float64 avec une large marge, `W` dans un Int32.
const BORNE_BASE = 2 ** 20;
const BORNE_VALEUR = 2 ** 20;
const BORNE_W = 2 ** 30;

/* --------------------------------------------------------------------------
 * Copies conformes de deux fonctions PRIVÉES de runeBuildOptim.ts
 * ----------------------------------------------------------------------- */

// Copie de `totalCondition` (runeBuildOptim.ts) — privée là-bas.
function totalCondition(total: number, key: string, requirement: Pick<BuildRequirement, 'auraResPre'>, propres: AurasPropres): number {
  if (key !== 'res' && key !== 'acc') return total;
  const aura = requirement.auraResPre;
  if (!aura?.compter) return total;
  return total + aura[key] + pointsAuraResPrePropres(propres)[key];
}

// Copie de `orderedCompartmentPairs` (runeBuildOptim.ts) — privée là-bas —,
// qui rend les INDICES plutôt que les compartiments. Même tas, mêmes
// départages : la séquence est celle de `pairBuckets`.
export function* ordreDesCompartiments(bucketsA: Compartiment[], bucketsB: Compartiment[]): Generator<readonly [number, number], void, void> {
  interface Entry { i: number; j: number; sum: number }
  const heap: Entry[] = [];
  const seen = new Set<string>();
  function push(i: number, j: number): void {
    if (i >= bucketsA.length || j >= bucketsB.length) return;
    const key = `${i},${j}`;
    if (seen.has(key)) return;
    seen.add(key);
    const entry: Entry = { i, j, sum: bucketsA[i].potential + bucketsB[j].potential };
    heap.push(entry);
    let idx = heap.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (heap[parent].sum >= heap[idx].sum) break;
      [heap[parent], heap[idx]] = [heap[idx], heap[parent]];
      idx = parent;
    }
  }
  function pop(): Entry {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      for (;;) {
        const l = 2 * idx + 1;
        const r = 2 * idx + 2;
        let largest = idx;
        if (l < heap.length && heap[l].sum > heap[largest].sum) largest = l;
        if (r < heap.length && heap[r].sum > heap[largest].sum) largest = r;
        if (largest === idx) break;
        [heap[largest], heap[idx]] = [heap[idx], heap[largest]];
        idx = largest;
      }
    }
    return top;
  }
  push(0, 0);
  while (heap.length > 0) {
    const { i, j } = pop();
    yield [i, j] as const;
    push(i + 1, j);
    push(i, j + 1);
  }
}

/** Les prédicats de compartiment de `pairBuckets`, dans son ordre, par les fonctions de production. */
export function paireDeCompartimentsOuverte(prepared: PreparedSearch, bA: Compartiment, bB: Compartiment): boolean {
  const { distinctKeys, requirement, minEntries, guaranteedMin, relPctMax, artFlatMax, totalOf } = prepared;
  if (!satisfiesSets(bA.counts, bA.jokers, bB.counts, bB.jokers, distinctKeys, requirement)) return false;
  if (bA.jokers + bB.jokers > 1) return false;
  return bucketPairFeasibleMin(bA, bB, minEntries, guaranteedMin, relPctMax, artFlatMax, totalOf);
}

/** `comboAFeasible` de production, avec les arguments de `pairBuckets`. */
export function comboAOuvert(prepared: PreparedSearch, comboA: Pick<VueCombo, 'pct' | 'flat'>, bB: Compartiment): boolean {
  const { minEntries, maxEntries, guaranteed, guaranteedMin, relPctMax, artFlatMax, totalOf, artFlatMin, relPctMin } = prepared;
  return comboAFeasible(comboA, bB, minEntries, maxEntries, guaranteed, guaranteedMin, relPctMax, artFlatMax, totalOf, artFlatMin, relPctMin);
}

/**
 * Les LIGNES de l'espace, dans l'ordre de `pairBuckets` : chaque paire de
 * compartiments ouverte (`paireDeCompartimentsOuverte`) et, pour chacun de
 * ses comboA, le verdict de `comboAOuvert`. Le relevé se fait UNE fois, par
 * le Worker principal : `total` (le compte exact, celui de `totalPairCount`)
 * choisit le régime, et le plan des morceaux se découpe sur les mêmes
 * verdicts (`planifierMorceaux`) sans réévaluer un prédicat.
 */
export interface ReleveLignes {
  total: number;
  /** `(iA, iB)` de chaque paire de compartiments ouverte, dans l'ordre de `ordreDesCompartiments`. */
  paires: Int32Array;
  /** Un octet par comboA de chaque paire ouverte, à la suite (1 = ligne ouverte). */
  drapeaux: Uint8Array;
}

export function releverLignes(prepared: PreparedSearch, bucketsA: Compartiment[], bucketsB: Compartiment[], avancer?: Avancer): ReleveLignes {
  const ouvertes: number[] = [];
  let lignes = 0;
  for (const [iA, iB] of ordreDesCompartiments(bucketsA, bucketsB)) {
    if (!paireDeCompartimentsOuverte(prepared, bucketsA[iA], bucketsB[iB])) continue;
    ouvertes.push(iA, iB);
    lignes += bucketsA[iA].combos.length;
  }
  const drapeaux = new Uint8Array(lignes);
  const vue = nouvelleVueCombo();
  let total = 0;
  let pos = 0;
  for (let p = 0; p < ouvertes.length; p += 2) {
    const bA = bucketsA[ouvertes[p]];
    const bB = bucketsB[ouvertes[p + 1]];
    const nB = bB.combos.length;
    for (let a = 0; a < bA.combos.length; a++, pos++) {
      if (avancer && (pos & (PAS_D_AVANCEMENT - 1)) === 0) avancer(pos / lignes);
      if (!comboAOuvert(prepared, lireCombo(bA, a, vue), bB)) continue;
      drapeaux[pos] = 1;
      total += nB;
    }
  }
  return { total, paires: Int32Array.from(ouvertes), drapeaux };
}

/** Le compte exact de production, avec les mêmes prédicats que totalPairCount (le `total` du relevé). */
export function compterPaires(prepared: PreparedSearch, bucketsA: Compartiment[], bucketsB: Compartiment[]): number {
  return releverLignes(prepared, bucketsA, bucketsB).total;
}

/** `compterPaires(…) >= seuil`, sans compter au-delà du seuil ni garder de verdict. */
export function compteAuMoins(prepared: PreparedSearch, bucketsA: Compartiment[], bucketsB: Compartiment[], seuil: number): boolean {
  let total = 0;
  if (total >= seuil) return true;
  const vue = nouvelleVueCombo();
  for (const [iA, iB] of ordreDesCompartiments(bucketsA, bucketsB)) {
    const bA = bucketsA[iA];
    const bB = bucketsB[iB];
    if (!paireDeCompartimentsOuverte(prepared, bA, bB)) continue;
    for (let a = 0; a < bA.combos.length; a++) {
      if (!comboAOuvert(prepared, lireCombo(bA, a, vue), bB)) continue;
      total += bB.combos.length;
      if (total >= seuil) return true;
    }
  }
  return false;
}

/* --------------------------------------------------------------------------
 * Disposition en tableaux typés
 * ----------------------------------------------------------------------- */

export interface MoitieTypee {
  /** `debut[i]` : indice global du premier demi-build du compartiment `i` ; longueur = compartiments + 1. */
  debut: Int32Array;
  /** Les trois runes de chaque demi-build (Float64 : les identifiants du jeu dépassent l'Int32). */
  ids: Float64Array;
  /** Seules les contraintes PV/ATQ/DEF ont une colonne de pourcentages. */
  pasPct: number;
  indicesPct: Int8Array;
  pct: Int32Array;
  /** `flat[c·m + k]` : `combo.flat[cle] ?? 0`. */
  flat: Int32Array;
}

function pctDe(moitie: MoitieTypee, g: number, k: number): number {
  const i = moitie.indicesPct[k];
  return i < 0 ? 0 : moitie.pct[g * moitie.pasPct + i];
}

export interface MoitieBTypee extends MoitieTypee {
  /** `W[c·m + k]` : contribution scalaire du comboB à la stat `k`. */
  W: Int32Array;
  /** Par compartiment `i`, stat `k` : `W` trié croissant (`tri`) et indices locaux d'origine (`perm`), au segment `m·debut[i] + k·n`. */
  tri: Int32Array;
  perm: Int32Array;
  /** `debutBlocs[i]` : premier bloc du compartiment `i` ; `blocMin`/`blocMax[(bloc)·m + k]`. */
  debutBlocs: Int32Array;
  blocMin: Int32Array;
  blocMax: Int32Array;
  /**
   * L'ordre trié de chaque stat `s` (`perm`) découpé en blocs de `TAILLE_BLOC_TRI` :
   * `debutBlocsTri[i]` est le premier bloc trié du compartiment `i` (`nb` blocs par stat),
   * `triBlocMin`/`triBlocMax[(m·debutBlocsTri[i] + s·nb + bloc)·m + k]` les bornes de `W_k`
   * sur les comboB de ce bloc.
   */
  debutBlocsTri: Int32Array;
  triBlocMin: Int32Array;
  triBlocMax: Int32Array;
}

export interface CompartimentsTypes {
  /** Les stats contraintes, dans l'ordre : clés des minimums puis celles des maximums absentes des minimums. */
  cles: StatKey[];
  m: number;
  A: MoitieTypee;
  B: MoitieBTypee;
}

/** Les tampons d'un `CompartimentsTypes`, pour un transfert (`Transferable`). */
export function tamponsDe(ct: CompartimentsTypes): ArrayBuffer[] {
  const { A, B } = ct;
  return [
    A.debut, A.ids, A.indicesPct, A.pct, A.flat, B.debut, B.ids, B.indicesPct, B.pct, B.flat, B.W, B.tri, B.perm, B.debutBlocs, B.blocMin, B.blocMax,
    B.debutBlocsTri, B.triBlocMin, B.triBlocMax,
  ].map(
    (t) => t.buffer as ArrayBuffer
  );
}

/** Une copie indépendante (chaque Worker reçoit la sienne, transférée). */
export function copierCompartiments(ct: CompartimentsTypes): CompartimentsTypes {
  const c = (t: Int32Array) => t.slice();
  const { A, B } = ct;
  return {
    cles: [...ct.cles],
    m: ct.m,
    A: { debut: c(A.debut), ids: A.ids.slice(), pasPct: A.pasPct, indicesPct: A.indicesPct.slice(), pct: c(A.pct), flat: c(A.flat) },
    B: {
      debut: c(B.debut), ids: B.ids.slice(), pasPct: B.pasPct, indicesPct: B.indicesPct.slice(), pct: c(B.pct), flat: c(B.flat), W: c(B.W), tri: c(B.tri), perm: c(B.perm),
      debutBlocs: c(B.debutBlocs), blocMin: c(B.blocMin), blocMax: c(B.blocMax),
      debutBlocsTri: c(B.debutBlocsTri), triBlocMin: c(B.triBlocMin), triBlocMax: c(B.triBlocMax),
    },
  };
}

function clesContraintes(prepared: PreparedSearch): StatKey[] {
  const cles: StatKey[] = [];
  for (const { k } of prepared.minEntries) if (!cles.includes(k)) cles.push(k);
  for (const { k } of prepared.maxEntries) if (!cles.includes(k)) cles.push(k);
  return cles;
}

const estPct = (k: StatKey) => k === 'hp' || k === 'atk' || k === 'def';
const entierBorne = (v: number, borne: number) => Number.isInteger(v) && Math.abs(v) <= borne;

/**
 * Constantes par stat contrainte, lues une fois : base, aura externe déjà
 * ajoutée par `totalOf` (`A0`), seuils, termes fixes de `quickOk`.
 */
export interface ConstantesNoyau {
  cles: StatKey[];
  m: number;
  b: Float64Array;
  pct: Uint8Array;
  A0: Float64Array;
  /** `ceil(min)` (NaN sans minimum) et `floor(max)` (NaN sans maximum). */
  minC: Float64Array;
  maxF: Float64Array;
  /** Termes fixes côté minimum : `guaranteedMin.pct + relPctMax`, `guaranteedMin.flat + artFlatMax`. */
  fixPctMin: Float64Array;
  fixFlatMin: Float64Array;
  /** Côté maximum : `guaranteed.pct + relPctMin`, `guaranteed.flat + artFlatMin`. */
  fixPctMax: Float64Array;
  fixFlatMax: Float64Array;
  /** Pour la garde de référence : les termes un à un, dans l'ordre de `quickOk`. */
  minEntrees: { k: StatKey; min: number; kk: number; gmP: number; rp: number; gmF: number; af: number }[];
  maxEntrees: { k: StatKey; max: number; kk: number; gP: number; rp: number; gF: number; af: number }[];
  totalOf: (k: StatKey, pct: number, flat: number) => number;
}

export function constantesNoyau(prepared: PreparedSearch): ConstantesNoyau {
  const cles = clesContraintes(prepared);
  const m = cles.length;
  const baseRec = prepared.base as unknown as Record<string, number>;
  const { guaranteed, guaranteedMin, artFlatMax, artFlatMin, relPctMax, relPctMin, totalOf } = prepared;
  const c: ConstantesNoyau = {
    cles, m,
    b: new Float64Array(m), pct: new Uint8Array(m), A0: new Float64Array(m),
    minC: new Float64Array(m).fill(NaN), maxF: new Float64Array(m).fill(NaN),
    fixPctMin: new Float64Array(m), fixFlatMin: new Float64Array(m), fixPctMax: new Float64Array(m), fixFlatMax: new Float64Array(m),
    minEntrees: [], maxEntrees: [], totalOf,
  };
  cles.forEach((k, kk) => {
    const b = baseRec[k] ?? 0;
    c.b[kk] = b;
    c.pct[kk] = estPct(k) ? 1 : 0;
    // L'aura externe que `totalOf` ajoute DÉJÀ (RES/PRE, toggle actif) : lue,
    // jamais recalculée ni rajoutée.
    c.A0[kk] = estPct(k) ? 0 : totalOf(k, 0, 0) - b;
    c.fixPctMin[kk] = (guaranteedMin.pct[k] ?? 0) + (relPctMax[k] ?? 0);
    c.fixFlatMin[kk] = (guaranteedMin.flat[k] ?? 0) + (artFlatMax[k] ?? 0);
    c.fixPctMax[kk] = (guaranteed.pct[k] ?? 0) + (relPctMin[k] ?? 0);
    c.fixFlatMax[kk] = (guaranteed.flat[k] ?? 0) + (artFlatMin[k] ?? 0);
  });
  for (const { k, min } of prepared.minEntries) {
    const kk = cles.indexOf(k);
    c.minC[kk] = Math.ceil(min);
    c.minEntrees.push({ k, min, kk, gmP: guaranteedMin.pct[k] ?? 0, rp: relPctMax[k] ?? 0, gmF: guaranteedMin.flat[k] ?? 0, af: artFlatMax[k] ?? 0 });
  }
  for (const { k, max } of prepared.maxEntries) {
    const kk = cles.indexOf(k);
    c.maxF[kk] = Math.floor(max);
    c.maxEntrees.push({ k, max, kk, gP: guaranteed.pct[k] ?? 0, rp: relPctMin[k] ?? 0, gF: guaranteed.flat[k] ?? 0, af: artFlatMin[k] ?? 0 });
  }
  return c;
}

/**
 * Le contrat numérique (valeurs entières, produits exacts), vérifié AVANT toute paire. Rend `null`
 * s'il tient, sinon le motif du repli sur le chemin actuel. Même lecture que `verifierEtEncoder`,
 * sans rien écrire.
 */
export function verifierContrat(prepared: PreparedSearch, bucketsA: Compartiment[], bucketsB: Compartiment[]): string | null {
  return contratEtEncodage(prepared, bucketsA, bucketsB, false).motifContrat;
}

/** Le contrat tenu et l'encodage, ou son motif de repli et rien d'encodé. */
export type ContratEtEncodage = { motifContrat: null; compartiments: CompartimentsTypes } | { motifContrat: string; compartiments: null };

/**
 * Le contrat et, s'il tient, l'encodage des compartiments (`encoderCompartiments`),
 * en UNE lecture des demi-builds : chaque valeur est écrite dans les Int32Array juste
 * après avoir été vérifiée, dans l'ordre et avec les motifs de `verifierContrat`.
 */
export function verifierEtEncoder(prepared: PreparedSearch, bucketsA: Compartiment[], bucketsB: Compartiment[], avancer?: Avancer): ContratEtEncodage {
  return contratEtEncodage(prepared, bucketsA, bucketsB, true, avancer) as ContratEtEncodage;
}

/**
 * Ce que le Worker principal calcule UNE fois, les moitiés construites, pour
 * choisir le régime (`releve.total`, `motifContrat`) et que l'appariement
 * reprend tel quel (`lancerAppariement` → `apparierRapide` ou
 * `apparierRapideEnParallele`) : le relevé des lignes, d'où se découpe le
 * plan, et l'encodage. ⚠️ Consommé par un seul appariement : en parallèle, le
 * dernier Worker reçoit l'encodage par transfert, ses tampons sont alors
 * détachés.
 */
export type EspaceAppariement = ContratEtEncodage & { releve: ReleveLignes };

/** La part du relevé des lignes dans l'analyse, le reste allant à l'encodage : un poids de la barre, rien d'autre. */
const PART_DU_RELEVE = 0.65;

export function analyserEspace(prepared: PreparedSearch, bucketsA: Compartiment[], bucketsB: Compartiment[], avancer?: Avancer): EspaceAppariement {
  const releve = releverLignes(prepared, bucketsA, bucketsB, partieDe(avancer, 0, PART_DU_RELEVE));
  const espace = { releve, ...verifierEtEncoder(prepared, bucketsA, bucketsB, partieDe(avancer, PART_DU_RELEVE, 1)) };
  avancer?.(1);
  return espace;
}

function contratEtEncodage(
  prepared: PreparedSearch,
  bucketsA: Compartiment[],
  bucketsB: Compartiment[],
  encoder: boolean,
  avancer?: Avancer
): { motifContrat: string | null; compartiments: CompartimentsTypes | null } {
  const refus = (motifContrat: string) => ({ motifContrat, compartiments: null });
  if (prepared.traceur) return refus('traceur de diagnostic demandé (le noyau ne le remplit pas)');
  const c = constantesNoyau(prepared);
  const { guaranteed, guaranteedMin, artFlatMax, artFlatMin, relPctMax, relPctMin } = prepared;
  for (let kk = 0; kk < c.m; kk++) {
    const k = c.cles[kk];
    if (!entierBorne(c.b[kk], BORNE_BASE)) return refus(`base ${k} non entière ou hors borne (${c.b[kk]})`);
    if (!entierBorne(c.A0[kk], BORNE_VALEUR)) return refus(`aura externe ${k} non entière (${c.A0[kk]})`);
    for (const [nom, v] of [
      ['guaranteedMin.pct', guaranteedMin.pct[k] ?? 0], ['guaranteedMin.flat', guaranteedMin.flat[k] ?? 0],
      ['guaranteed.pct', guaranteed.pct[k] ?? 0], ['guaranteed.flat', guaranteed.flat[k] ?? 0],
      ['artFlatMax', artFlatMax[k] ?? 0], ['artFlatMin', artFlatMin[k] ?? 0],
      ['relPctMax', relPctMax[k] ?? 0], ['relPctMin', relPctMin[k] ?? 0],
    ] as const) {
      if (!entierBorne(v, BORNE_VALEUR)) return refus(`${nom}[${k}] non entier ou hors borne (${v})`);
    }
  }
  for (const { k, min } of prepared.minEntries) if (!Number.isFinite(min)) return refus(`minimum ${k} non fini`);
  for (const { k, max } of prepared.maxEntries) if (!Number.isFinite(max)) return refus(`maximum ${k} non fini`);
  const A = encoder ? moitieVide(bucketsA, c.cles) : null;
  const B = encoder ? moitieVide(bucketsB, c.cles) : null;
  const W = B ? new Int32Array(c.m * B.debut[bucketsB.length]) : null;
  // La lecture des deux moitiés compte pour la première moitié de l'encodage, les tris de B pour la seconde.
  const aLire = 2 * [...bucketsA, ...bucketsB].reduce((n, b) => n + b.combos.length, 0);
  let lus = 0;
  for (const [moitie, buckets, cible] of [['A', bucketsA, A], ['B', bucketsB, B]] as const) {
    const vue = nouvelleVueCombo();
    let g = 0;
    for (const bucket of buckets) {
      for (let i = 0; i < bucket.combos.length; i++, g++) {
        if (avancer && (lus++ & (PAS_D_AVANCEMENT - 1)) === 0) avancer(lus / aLire);
        const combo = lireCombo(bucket, i, vue);
        for (let r = 0; r < 3; r++) {
          const id = idCombo(bucket, i, r);
          if (!Number.isSafeInteger(id)) return refus(`identifiant de rune non entier (${id})`);
          if (cible) cible.ids[3 * g + r] = id;
        }
        for (let kk = 0; kk < c.m; kk++) {
          const k = c.cles[kk];
          const p = combo.pct[k] ?? 0;
          const f = combo.flat[k] ?? 0;
          if (!entierBorne(p, BORNE_VALEUR) || !entierBorne(f, BORNE_VALEUR)) return refus(`demi-build ${moitie} : ${k} non entier ou hors borne (${p} %, ${f})`);
          if (moitie === 'B') {
            const w = c.pct[kk] ? c.b[kk] * p + 100 * f : f;
            if (Math.abs(w) >= BORNE_W) return refus(`contribution W de ${k} hors Int32 (${w})`);
            if (W) W[g * c.m + kk] = w;
          }
          if (cible) {
            if (cible.indicesPct[kk] >= 0) cible.pct[g * cible.pasPct + cible.indicesPct[kk]] = p;
            cible.flat[g * c.m + kk] = f;
          }
        }
      }
    }
  }
  if (!A || !B || !W) return { motifContrat: null, compartiments: null };
  return { motifContrat: null, compartiments: { cles: c.cles, m: c.m, A, B: colonnesDeSaut(c.m, B, W, bucketsB.length, partieDe(avancer, 0.5, 1)) } };
}

/** Les colonnes d'une moitié, allouées à zéro : `contratEtEncodage` les remplit à la lecture. */
function moitieVide(buckets: Compartiment[], cles: StatKey[]): MoitieTypee {
  const m = cles.length;
  const debut = new Int32Array(buckets.length + 1);
  for (let i = 0; i < buckets.length; i++) debut[i + 1] = debut[i] + buckets[i].combos.length;
  const n = debut[buckets.length];
  let pasPct = 0;
  const indicesPct = Int8Array.from(cles, (k) => estPct(k) ? pasPct++ : -1);
  return { debut, ids: new Float64Array(3 * n), pasPct, indicesPct, pct: new Int32Array(pasPct * n), flat: new Int32Array(m * n) };
}

/**
 * L'encodage des compartiments pour le noyau. Lève hors contrat : les valeurs
 * ne sont écrites dans les Int32Array qu'une fois vérifiées (`verifierEtEncoder`).
 */
export function encoderCompartiments(prepared: PreparedSearch, bucketsA: Compartiment[], bucketsB: Compartiment[]): CompartimentsTypes {
  const r = verifierEtEncoder(prepared, bucketsA, bucketsB);
  if (r.motifContrat !== null) throw new Error(`encodage hors contrat numérique (${r.motifContrat})`);
  return r.compartiments;
}

/** Pour B : `W` (écrit à la vérification), puis son tri par compartiment et stat, ses bornes par bloc et celles des blocs de chaque ordre trié. */
function colonnesDeSaut(m: number, base: MoitieTypee, W: Int32Array, nCompartiments: number, avancer?: Avancer): MoitieBTypee {
  const nB = base.debut[nCompartiments];
  const tri = new Int32Array(m * nB);
  const perm = new Int32Array(m * nB);
  const debutBlocs = new Int32Array(nCompartiments + 1);
  for (let i = 0; i < nCompartiments; i++) debutBlocs[i + 1] = debutBlocs[i] + Math.ceil((base.debut[i + 1] - base.debut[i]) / TAILLE_BLOC);
  const nBlocs = debutBlocs[nCompartiments];
  const blocMin = new Int32Array(m * nBlocs);
  const blocMax = new Int32Array(m * nBlocs);
  const debutBlocsTri = new Int32Array(nCompartiments + 1);
  for (let i = 0; i < nCompartiments; i++) debutBlocsTri[i + 1] = debutBlocsTri[i] + Math.ceil((base.debut[i + 1] - base.debut[i]) / TAILLE_BLOC_TRI);
  const nBlocsTri = debutBlocsTri[nCompartiments];
  const triBlocMin = new Int32Array(m * nBlocsTri * m);
  const triBlocMax = new Int32Array(m * nBlocsTri * m);
  for (let i = 0; i < nCompartiments; i++) {
    const off = base.debut[i];
    const n = base.debut[i + 1] - off;
    const nbTri = debutBlocsTri[i + 1] - debutBlocsTri[i];
    for (let kk = 0; kk < m; kk++) {
      const seg = m * off + kk * n;
      if (n > 0) avancer?.(seg / (m * nB));
      const idx = Array.from({ length: n }, (_, j) => j);
      idx.sort((x, y) => W[(off + x) * m + kk] - W[(off + y) * m + kk] || x - y);
      for (let p = 0; p < n; p++) {
        perm[seg + p] = idx[p];
        tri[seg + p] = W[(off + idx[p]) * m + kk];
      }
      // Bornes de chaque stat sur les blocs de l'ordre trié de `kk`.
      const segTri = m * debutBlocsTri[i] + kk * nbTri;
      for (let blk = 0; blk < nbTri; blk++) {
        const fin = Math.min(n, (blk + 1) * TAILLE_BLOC_TRI);
        for (let k = 0; k < m; k++) {
          let lo = Infinity;
          let hi = -Infinity;
          for (let p = blk * TAILLE_BLOC_TRI; p < fin; p++) {
            const w = W[(off + idx[p]) * m + k];
            if (w < lo) lo = w;
            if (w > hi) hi = w;
          }
          triBlocMin[(segTri + blk) * m + k] = lo;
          triBlocMax[(segTri + blk) * m + k] = hi;
        }
      }
      for (let blk = 0; blk * TAILLE_BLOC < n; blk++) {
        let lo = Infinity;
        let hi = -Infinity;
        const fin = Math.min(n, (blk + 1) * TAILLE_BLOC);
        for (let j = blk * TAILLE_BLOC; j < fin; j++) {
          const w = W[(off + j) * m + kk];
          if (w < lo) lo = w;
          if (w > hi) hi = w;
        }
        blocMin[(debutBlocs[i] + blk) * m + kk] = lo;
        blocMax[(debutBlocs[i] + blk) * m + kk] = hi;
      }
    }
  }
  return { ...base, W, tri, perm, debutBlocs, blocMin, blocMax, debutBlocsTri, triBlocMin, triBlocMax };
}

/* --------------------------------------------------------------------------
 * Seuils d'une ligne et noyau
 * ----------------------------------------------------------------------- */

/**
 * Les seuils de la ligne du comboA d'indice global `ga` : la paire échoue à
 * `quickOk` ⟺ il existe `k` tel que `W_k ≤ L[k]` ou `W_k > H[k]`.
 *
 * PV/ATQ/DEF (`C = b × Pfix`, `T = b + Ffix + ceil((C + W) / 100)`) :
 *   `L = 100 × (ceil(min) − 1 − b − Ffix) − C` ; `H = 100 × (floor(max) − b − Ffix') − C'`.
 * Autres stats (`T = b + A0 + Ffix + W`) :
 *   `L = ceil(min) − 1 − b − A0 − Ffix` ; `H = floor(max) − b − A0 − Ffix'`.
 */
export function seuilsLigne(c: ConstantesNoyau, A: MoitieTypee, ga: number, L: Float64Array, H: Float64Array): void {
  const m = c.m;
  for (let kk = 0; kk < m; kk++) {
    const pA = pctDe(A, ga, kk);
    const fA = A.flat[ga * m + kk];
    const b = c.b[kk];
    const minC = c.minC[kk];
    const maxF = c.maxF[kk];
    if (c.pct[kk]) {
      L[kk] = minC === minC ? 100 * (minC - 1 - b - (fA + c.fixFlatMin[kk])) - b * (pA + c.fixPctMin[kk]) : -Infinity;
      H[kk] = maxF === maxF ? 100 * (maxF - b - (fA + c.fixFlatMax[kk])) - b * (pA + c.fixPctMax[kk]) : Infinity;
    } else {
      const a0 = c.A0[kk];
      L[kk] = minC === minC ? minC - 1 - b - a0 - (fA + c.fixFlatMin[kk]) : -Infinity;
      H[kk] = maxF === maxF ? maxF - b - a0 - (fA + c.fixFlatMax[kk]) : Infinity;
    }
  }
}

/** Nombre d'éléments `≤ x` dans `tri[seg .. seg + n)`, trié croissant. */
function rangSup(tri: Int32Array, seg: number, n: number, x: number): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (tri[seg + mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export type CheminLigne = 'sautee' | 'dichotomie' | 'lineaire';

export interface CompteursNoyau {
  lignesSautees: number;
  lignesDichotomie: number;
  lignesLineaires: number;
  blocsSautes: number;
  /** Blocs de l'ordre trié écartés pendant une dichotomie. */
  blocsTriesSautes: number;
  gardeRejets: number;
  /** Lignes dont aucune paire ne peut dépasser le seuil de la sélection (au-delà du plafond). */
  lignesSousSeuil: number;
  /** Paires que la somme de leur note laissait passer et que son produit écarte (borne en produit). */
  pairesSousProduit: number;
  /** Paires que la clé de leur note laissait passer et que la table écarte (borne par table). */
  pairesSousTable: number;
  /** Paires que leur mesure brute laissait passer et que la retenue du plafond d'efficience écarte. */
  pairesSousRetenue: number;
  /** Builds valides dont la note même ne dépasse pas le seuil : jugés, pas collectés (`Collecteur.ecarterSousLeSeuil`). */
  buildsSousNote: number;
}

export const compteursVides = (): CompteursNoyau => ({
  lignesSautees: 0, lignesDichotomie: 0, lignesLineaires: 0, blocsSautes: 0, blocsTriesSautes: 0, gardeRejets: 0,
  lignesSousSeuil: 0, pairesSousProduit: 0, pairesSousTable: 0, pairesSousRetenue: 0, buildsSousNote: 0,
});

/**
 * Les comboB du compartiment B `ib` qui franchissent les seuils de la ligne,
 * par indice local CROISSANT (ordre d'origine), écrits dans `sortie`. Rend
 * leur nombre. Toute paire absente de `sortie` échoue à `quickOk`.
 *
 * `comptes` et `ordre` (longueur `m`) sont des tampons de travail : les
 * stats y sont rangées par nombre croissant de comboB dans `]L, H]`, et
 * chaque comboB est testé dans cet ordre. Le test est une conjonction sans
 * effet de bord : son ordre ne change que le nombre de comparaisons, jamais
 * le verdict.
 */
export function survivantsLigne(
  ct: CompartimentsTypes,
  ib: number,
  L: Float64Array,
  H: Float64Array,
  sortie: Int32Array,
  comptes: Int32Array,
  ordre: Int32Array,
  compteurs: CompteursNoyau,
  forcer?: 'dichotomie' | 'lineaire'
): number {
  const { m, B } = ct;
  const off = B.debut[ib];
  const n = B.debut[ib + 1] - off;
  const W = B.W;
  if (m === 0) {
    for (let j = 0; j < n; j++) sortie[j] = j;
    compteurs.lignesLineaires++;
    return n;
  }
  // 1. Par stat, combien de comboB dans ]L, H] ? (deux dichotomies ; une
  // borne infinie, stat sans minimum ou sans maximum, n'en demande pas :
  // aucun entier n'est ≤ −∞, tous sont ≤ +∞)
  let meilleure = 0;
  let meilleurCompte = Infinity;
  let meilleurDebut = 0;
  for (let kk = 0; kk < m; kk++) {
    const seg = m * off + kk * n;
    const bas = L[kk] === -Infinity ? 0 : rangSup(B.tri, seg, n, L[kk]);
    const haut = H[kk] === Infinity ? n : rangSup(B.tri, seg, n, H[kk]);
    const compte = haut > bas ? haut - bas : 0;
    if (compte === 0) {
      compteurs.lignesSautees++;
      return 0;
    }
    comptes[kk] = compte;
    if (compte < meilleurCompte) {
      meilleurCompte = compte;
      meilleure = kk;
      meilleurDebut = bas;
    }
  }
  // Tri par insertion stable : à compte égal, l'indice le plus petit d'abord,
  // si bien que `ordre[0]` est `meilleure`.
  for (let i = 0; i < m; i++) {
    const ci = comptes[i];
    let p = i;
    while (p > 0 && comptes[ordre[p - 1]] > ci) {
      ordre[p] = ordre[p - 1];
      p--;
    }
    ordre[p] = i;
  }
  let c = 0;
  if (forcer === 'dichotomie' || (forcer !== 'lineaire' && meilleurCompte * FACTEUR_DICHOTOMIE <= n)) {
    // 2. Dichotomie : seuls les comboB qui passent la stat la plus sélective
    // (elle-même n'est plus à tester), testés sur les autres, puis remis dans
    // l'ordre d'origine. Un bloc de son ordre trié est sauté dès qu'une autre
    // stat l'exclut tout entier : ses bornes couvrent le bloc entier, donc
    // aussi la part du bloc qui tombe dans l'intervalle.
    compteurs.lignesDichotomie++;
    const seg = m * off + meilleure * n;
    const nbTri = B.debutBlocsTri[ib + 1] - B.debutBlocsTri[ib];
    const segTri = m * B.debutBlocsTri[ib] + meilleure * nbTri;
    const p0 = meilleurDebut;
    const p1 = meilleurDebut + meilleurCompte;
    for (let blk = (p0 / TAILLE_BLOC_TRI) | 0; blk * TAILLE_BLOC_TRI < p1; blk++) {
      const bm = (segTri + blk) * m;
      let sauter = false;
      for (let o = 1; o < m; o++) {
        const kk = ordre[o];
        if (B.triBlocMax[bm + kk] <= L[kk] || B.triBlocMin[bm + kk] > H[kk]) {
          sauter = true;
          break;
        }
      }
      if (sauter) {
        compteurs.blocsTriesSautes++;
        continue;
      }
      const fin = Math.min(p1, (blk + 1) * TAILLE_BLOC_TRI);
      for (let p = Math.max(p0, blk * TAILLE_BLOC_TRI); p < fin; p++) {
        const j = B.perm[seg + p];
        const base = (off + j) * m;
        let passe = true;
        for (let o = 1; o < m; o++) {
          const kk = ordre[o];
          const w = W[base + kk];
          if (w <= L[kk] || w > H[kk]) {
            passe = false;
            break;
          }
        }
        if (passe) sortie[c++] = j;
      }
    }
    if (c > 1) sortie.subarray(0, c).sort();
    return c;
  }
  // 3. Balayage dans l'ordre d'origine, par blocs.
  compteurs.lignesLineaires++;
  const blocs0 = B.debutBlocs[ib];
  for (let blk = 0; blk * TAILLE_BLOC < n; blk++) {
    const bm = (blocs0 + blk) * m;
    let sauter = false;
    for (let o = 0; o < m; o++) {
      const kk = ordre[o];
      if (B.blocMax[bm + kk] <= L[kk] || B.blocMin[bm + kk] > H[kk]) {
        sauter = true;
        break;
      }
    }
    if (sauter) {
      compteurs.blocsSautes++;
      continue;
    }
    const fin = Math.min(n, (blk + 1) * TAILLE_BLOC);
    for (let j = blk * TAILLE_BLOC; j < fin; j++) {
      const base = (off + j) * m;
      let passe = true;
      for (let o = 0; o < m; o++) {
        const kk = ordre[o];
        const w = W[base + kk];
        if (w <= L[kk] || w > H[kk]) {
          passe = false;
          break;
        }
      }
      if (passe) sortie[c++] = j;
    }
  }
  return c;
}

/* --------------------------------------------------------------------------
 * Sauts sous le seuil de la sélection (au-delà du plafond)
 * ----------------------------------------------------------------------- */

/**
 * Ce qui permet de sauter les paires dont la note ne peut pas dépasser le
 * seuil de la sélection des meilleurs (seuilDeNote.ts) : une borne de la
 * note en deux parts, `note(ga, gb) ≤ a[ga] + b[gb]`
 * (`ValidationTypee.bornesDeNote`), et, pour B, les mêmes colonnes de saut
 * que pour une stat contrainte. Construit par chaque Worker à son premier
 * seuil reçu : une recherche qui ne dépasse pas le plafond ne le paie pas.
 *
 * Quand la borne est un produit (`BornesDeNote.produit`, PV effectifs), `a`
 * et `b` en sont la relaxation en une somme : elles se comparent à
 * `seuilDeSomme(seuil)`, et `produit` porte les deux facteurs, que chaque
 * survivant de la ligne repasse au seuil lui-même
 * (`survivantsAuDessusDuProduit`).
 *
 * Quand la borne est une table (`BornesDeNote.table`, Dégâts réels), `a` et
 * `b` sont une clé en logarithme : elles se comparent à `seuilEnLog(seuil)`,
 * et chaque survivant de la ligne relit sa borne dans la table
 * (`survivantsAuDessusDeLaTable`). La clé ne vaut que sur une plage de
 * seuils au-dessus de celui où elle est ancrée, `ancrage` : elle se refait
 * dès qu'il en sort (`notesDuSeuil`).
 *
 * Sous « Plafonner l'efficience » (`BornesDeNote.retenue`), `a` et `b` sont la
 * mesure brute, comparée au seuil lui-même, et chaque survivant de la ligne en
 * perd la retenue que sa paire subit au moins (`survivantsSousRetenue`).
 */
export interface NotesDeSaut {
  a: Float64Array;
  /** Par demi-build B, arrondie vers le haut en simple précision (la borne reste une borne). */
  b: Float32Array;
  /** Les deux facteurs d'une borne en produit ; les parts de B arrondies vers le haut comme `b`. */
  produit?: { xA: Float64Array; yA: Float64Array; xB: Float32Array; yB: Float32Array };
  /** Le minorant de la retenue de plafond (`BornesDeNote.retenue`) ; les parts de B arrondies vers le bas : la borne reste une borne. */
  retenue?: { n: number; a: Float64Array; b: Float32Array };
  table?: TableDeMajorants;
  ancrage?: number;
  /** Par compartiment B : la plus grande part `b` (`−Infinity` s'il est vide). */
  maxB: Float32Array;
  /** Par compartiment `i`, au segment `debut[i]` : `b` trié croissant (`tri`) et indices locaux d'origine (`perm`). */
  tri: Float32Array;
  perm: Int32Array;
  /** `blocMax[debutBlocs[i] + bloc]` : le plus grand `b` du bloc, dans l'ordre d'origine. */
  blocMax: Float32Array;
  /** `triBlocMax[m·debutBlocsTri[i] + s·nb + bloc]` : le plus grand `b` du bloc de l'ordre trié de la stat `s`. */
  triBlocMax: Float32Array;
  /** `noteBlocMin`/`noteBlocMax[(debutBlocsTri[i] + bloc)·m + k]` : bornes de `W_k` sur le bloc de l'ordre trié de la note. */
  noteBlocMin: Int32Array;
  noteBlocMax: Int32Array;
}

/** Au-delà, la part d'une note ne s'arrondit plus proprement en simple précision. */
const BORNE_NOTE = 1e30;

/**
 * L'ordre croissant de `valeurs[debut .. debut + n)`, en indices locaux
 * écrits dans `perm` au même segment : tri par base sur les bits des
 * flottants (quatre passes d'un octet), stable.
 */
function trierParNote(valeurs: Float32Array, debut: number, n: number, perm: Int32Array, cles: Uint32Array, tampon: Int32Array, comptes: Int32Array): void {
  const bits = new Uint32Array(valeurs.buffer, valeurs.byteOffset, valeurs.length);
  for (let j = 0; j < n; j++) {
    // Négatif : tous les bits inversés ; positif : le bit de signe posé. L'ordre des entiers non signés est alors celui des flottants.
    const v = bits[debut + j];
    cles[j] = (v & 0x80000000 ? ~v : v | 0x80000000) >>> 0;
    perm[debut + j] = j;
  }
  let source: Int32Array = perm.subarray(debut, debut + n);
  let cible: Int32Array = tampon.subarray(0, n);
  for (let decalage = 0; decalage < 32; decalage += 8) {
    comptes.fill(0);
    for (let p = 0; p < n; p++) comptes[((cles[source[p]] >>> decalage) & 0xff) + 1]++;
    for (let v = 0; v < 256; v++) comptes[v + 1] += comptes[v];
    for (let p = 0; p < n; p++) {
      const j = source[p];
      cible[comptes[(cles[j] >>> decalage) & 0xff]++] = j;
    }
    const t = source; source = cible; cible = t;
  }
  // Quatre passes : le résultat est revenu dans `perm`.
}

/** Les facteurs d'une borne en produit, ou `null` si l'un n'est pas un nombre positif borné. */
function facteursDeSaut(p: NonNullable<BornesDeNote['produit']>, nA: number, nB: number): NotesDeSaut['produit'] | null {
  if (p.xA.length !== nA || p.yA.length !== nA || p.xB.length !== nB || p.yB.length !== nB) throw new Error('Bornes de note : facteurs incohérents avec les compartiments');
  const borne = (t: Float64Array) => {
    for (let g = 0; g < t.length; g++) if (!(t[g] >= 0 && t[g] <= BORNE_NOTE)) return false;
    return true;
  };
  if (!borne(p.xA) || !borne(p.yA) || !borne(p.xB) || !borne(p.yB)) return null;
  return { xA: p.xA, yA: p.yA, xB: Float32Array.from(p.xB, arrondiSup32), yB: Float32Array.from(p.yB, arrondiSup32) };
}

/**
 * Les colonnes de saut de la note pour les compartiments `ct`, ou `null` si
 * une part n'est pas un nombre fini borné (aucun saut alors : la recherche
 * continue comme sans seuil).
 */
export function construireNotesDeSaut(
  ct: CompartimentsTypes, a: Float64Array, parts: Float64Array, facteurs?: BornesDeNote['produit'],
  parTable?: Required<Pick<NotesDeSaut, 'table' | 'ancrage'>>, retenueDesParts?: BornesDeNote['retenue']
): NotesDeSaut | null {
  const { m, B } = ct;
  const nC = B.debut.length - 1;
  const nB = B.debut[nC];
  if (parts.length !== nB || a.length !== ct.A.debut[ct.A.debut.length - 1]) throw new Error('Bornes de note : longueurs incohérentes avec les compartiments');
  for (let g = 0; g < a.length; g++) if (!(Math.abs(a[g]) <= BORNE_NOTE)) return null;
  const produit = facteurs ? facteursDeSaut(facteurs, a.length, nB) : undefined;
  if (produit === null) return null;
  if (retenueDesParts && (retenueDesParts.a.length !== 2 * retenueDesParts.n * a.length || retenueDesParts.b.length !== 2 * retenueDesParts.n * nB)) throw new Error('Bornes de note : retenue incohérente avec les compartiments');
  const retenue = retenueDesParts && { ...retenueDesParts, b: Float32Array.from(retenueDesParts.b, (v) => -arrondiSup32(-v)) };
  const b = new Float32Array(nB);
  for (let g = 0; g < nB; g++) {
    if (!(Math.abs(parts[g]) <= BORNE_NOTE)) return null;
    b[g] = arrondiSup32(parts[g]);
  }
  const maxB = new Float32Array(nC).fill(-Infinity);
  const tri = new Float32Array(nB);
  const perm = new Int32Array(nB);
  const blocMax = new Float32Array(B.debutBlocs[nC]);
  const nBlocsTri = B.debutBlocsTri[nC];
  const triBlocMax = new Float32Array(m * nBlocsTri);
  const noteBlocMin = new Int32Array(m * nBlocsTri);
  const noteBlocMax = new Int32Array(m * nBlocsTri);
  let plusGrand = 0;
  for (let i = 0; i < nC; i++) plusGrand = Math.max(plusGrand, B.debut[i + 1] - B.debut[i]);
  const cles = new Uint32Array(plusGrand);
  const tampon = new Int32Array(plusGrand);
  const comptes = new Int32Array(257);
  for (let i = 0; i < nC; i++) {
    const off = B.debut[i];
    const n = B.debut[i + 1] - off;
    if (n === 0) continue;
    trierParNote(b, off, n, perm, cles, tampon, comptes);
    for (let p = 0; p < n; p++) tri[off + p] = b[off + perm[off + p]];
    maxB[i] = tri[off + n - 1];
    for (let blk = 0; blk * TAILLE_BLOC < n; blk++) {
      let hi = -Infinity;
      const fin = Math.min(n, (blk + 1) * TAILLE_BLOC);
      for (let j = blk * TAILLE_BLOC; j < fin; j++) if (b[off + j] > hi) hi = b[off + j];
      blocMax[B.debutBlocs[i] + blk] = hi;
    }
    const nbTri = B.debutBlocsTri[i + 1] - B.debutBlocsTri[i];
    for (let blk = 0; blk < nbTri; blk++) {
      const fin = Math.min(n, (blk + 1) * TAILLE_BLOC_TRI);
      // Le plus grand `b` de chaque bloc de l'ordre trié de chaque stat.
      for (let s = 0; s < m; s++) {
        const seg = m * off + s * n;
        let hi = -Infinity;
        for (let p = blk * TAILLE_BLOC_TRI; p < fin; p++) {
          const v = b[off + B.perm[seg + p]];
          if (v > hi) hi = v;
        }
        triBlocMax[m * B.debutBlocsTri[i] + s * nbTri + blk] = hi;
      }
      // Les bornes de chaque stat sur ce bloc de l'ordre trié de la note.
      const bm = (B.debutBlocsTri[i] + blk) * m;
      for (let k = 0; k < m; k++) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let p = blk * TAILLE_BLOC_TRI; p < fin; p++) {
          const w = B.W[(off + perm[off + p]) * m + k];
          if (w < lo) lo = w;
          if (w > hi) hi = w;
        }
        noteBlocMin[bm + k] = lo;
        noteBlocMax[bm + k] = hi;
      }
    }
  }
  return { a, b, maxB, tri, perm, blocMax, triBlocMax, noteBlocMin, noteBlocMax, ...(produit ? { produit } : {}), ...(retenue ? { retenue } : {}), ...parTable };
}

/**
 * Le seuil auquel se compare la clé `a[ga] + b[gb]` de ces notes : le seuil
 * lui-même pour une borne en somme, sa racine doublée pour une borne en
 * produit (`seuilDeSomme`), son logarithme pour une table (`seuilEnLog`).
 */
export function seuilDeLaCle(notes: Pick<NotesDeSaut, 'produit' | 'table'>, seuil: number): number {
  return notes.produit ? seuilDeSomme(seuil) : notes.table ? seuilEnLog(seuil) : seuil;
}

/**
 * Borne par table : parmi les `n` survivants de la ligne (`sortie`, indices
 * locaux du compartiment qui commence à `offB`), ceux dont la borne lue dans
 * la table dépasse `seuilDeProduit(seuil)`, tassés en tête de `sortie` dans
 * le même ordre. Rend leur nombre. Une paire retirée ne peut pas dépasser le
 * seuil de la sélection. Même lecture que `TableDeMajorants.cellule`.
 */
export function survivantsAuDessusDeLaTable(table: TableDeMajorants, ga: number, offB: number, seuil: number, sortie: Int32Array, n: number): number {
  const { uA, uB, points, sauts, entier, valeurs } = table;
  const nd = table.n;
  const oa = ga * nd;
  const limite = seuilDeProduit(seuil);
  let c = 0;
  for (let s = 0; s < n; s++) {
    const j = sortie[s];
    const ob = (offB + j) * nd;
    let cellule = 0;
    for (let k = 0; k < nd; k++) {
      const u = uA[oa + k] + uB[ob + k] + MARGE_GRILLE;
      let i = entier[k] ? Math.floor(u) : Math.ceil(u);
      if (i < 0) i = 0;
      else if (i >= points[k]) i = points[k] - 1;
      cellule += i * sauts[k];
    }
    if (valeurs[cellule] > limite) sortie[c++] = j;
  }
  return c;
}

/**
 * Borne en produit : parmi les `n` survivants de la ligne (`sortie`, indices
 * locaux du compartiment qui commence à `offB`), ceux dont le produit des
 * deux facteurs dépasse `seuilDeProduit(seuil)`, tassés en tête de `sortie`
 * dans le même ordre. Rend leur nombre. Une paire retirée ne peut pas
 * dépasser le seuil de la sélection.
 */
export function survivantsAuDessusDuProduit(produit: NonNullable<NotesDeSaut['produit']>, ga: number, offB: number, seuil: number, sortie: Int32Array, n: number): number {
  const { xB, yB } = produit;
  const xa = produit.xA[ga];
  const ya = produit.yA[ga];
  const limite = seuilDeProduit(seuil);
  let c = 0;
  for (let s = 0; s < n; s++) {
    const j = sortie[s];
    if ((xa + xB[offB + j]) * (ya + yB[offB + j]) > limite) sortie[c++] = j;
  }
  return c;
}

/**
 * « Plafonner l'efficience » : parmi les `n` survivants de la ligne
 * (`sortie`, indices locaux du compartiment qui commence à `offB`), ceux dont
 * la mesure brute, moins la retenue que leur paire subit au moins, dépasse
 * `seuilDeProduit(seuil)`, tassés en tête de `sortie` dans le même ordre.
 * Rend leur nombre. Une paire retirée ne peut pas dépasser le seuil de la
 * sélection.
 */
export function survivantsSousRetenue(notes: Pick<NotesDeSaut, 'a' | 'b'>, retenue: NonNullable<NotesDeSaut['retenue']>, ga: number, offB: number, seuil: number, sortie: Int32Array, n: number): number {
  const { a, b, n: K } = retenue;
  const parts = notes.b;
  const oa = 2 * K * ga;
  // Ce que la mesure brute de B peut perdre sans passer sous le seuil.
  const marge = notes.a[ga] - seuilDeProduit(seuil);
  let c = 0;
  for (let s = 0; s < n; s++) {
    const j = sortie[s];
    const g = offB + j;
    const ob = 2 * K * g;
    let reste = marge + parts[g];
    for (let k = 0; k < 2 * K; k += 2) {
      const exces = a[oa + k] + b[ob + k];
      if (exces <= 0) continue;
      const runes = a[oa + k + 1] + b[ob + k + 1];
      reste -= exces < runes ? exces : runes;
    }
    if (reste > 0) sortie[c++] = j;
  }
  return c;
}

/** Nombre d'éléments `≤ x` dans `tri[seg .. seg + n)`, trié croissant. */
function rangSupNote(tri: Float32Array, seg: number, n: number, x: number): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (tri[seg + mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * `survivantsLigne`, la note en plus : les comboB du compartiment `ib` qui
 * franchissent les seuils de la ligne ET dont la part de note dépasse `Ln`
 * (`seuilDeLigne`), par indice local croissant. Toute paire absente de
 * `sortie` échoue à `quickOk`, ou sa note ne peut pas dépasser le seuil de
 * la sélection.
 *
 * La note se traite comme une stat de plus, au seul minimum `Ln` : elle
 * entre dans le choix de la plus sélective, et chaque chemin (ligne sautée,
 * dichotomie par blocs, balayage par blocs) la teste avec les autres.
 */
export function survivantsLigneSousSeuil(
  ct: CompartimentsTypes,
  notes: NotesDeSaut,
  ib: number,
  L: Float64Array,
  H: Float64Array,
  Ln: number,
  sortie: Int32Array,
  comptes: Int32Array,
  ordre: Int32Array,
  compteurs: CompteursNoyau,
  forcer?: 'dichotomie' | 'lineaire'
): number {
  const { m, B } = ct;
  const off = B.debut[ib];
  const n = B.debut[ib + 1] - off;
  const W = B.W;
  // La note d'abord : une comparaison suffit à sauter la ligne.
  if (!(notes.maxB[ib] > Ln)) {
    compteurs.lignesSousSeuil++;
    return 0;
  }
  const debutNote = rangSupNote(notes.tri, off, n, Ln);
  // −1 : la note ; sinon l'indice de la stat la plus sélective.
  let meilleure = -1;
  let meilleurCompte = n - debutNote;
  let meilleurDebut = debutNote;
  for (let kk = 0; kk < m; kk++) {
    const seg = m * off + kk * n;
    const bas = L[kk] === -Infinity ? 0 : rangSup(B.tri, seg, n, L[kk]);
    const haut = H[kk] === Infinity ? n : rangSup(B.tri, seg, n, H[kk]);
    const compte = haut > bas ? haut - bas : 0;
    if (compte === 0) {
      compteurs.lignesSautees++;
      return 0;
    }
    comptes[kk] = compte;
    if (compte < meilleurCompte) {
      meilleurCompte = compte;
      meilleure = kk;
      meilleurDebut = bas;
    }
  }
  // Les stats par compte croissant, comme dans `survivantsLigne` : si une stat
  // est la plus sélective, c'est `ordre[0]`.
  for (let i = 0; i < m; i++) {
    const ci = comptes[i];
    let p = i;
    while (p > 0 && comptes[ordre[p - 1]] > ci) {
      ordre[p] = ordre[p - 1];
      p--;
    }
    ordre[p] = i;
  }
  const b = notes.b;
  let c = 0;
  if (forcer === 'dichotomie' || (forcer !== 'lineaire' && meilleurCompte * FACTEUR_DICHOTOMIE <= n)) {
    compteurs.lignesDichotomie++;
    if (meilleure < 0) {
      // La note est la plus sélective : la fin de son ordre trié, par blocs,
      // chaque comboB testé sur toutes les stats.
      const blocs0 = B.debutBlocsTri[ib];
      for (let blk = (debutNote / TAILLE_BLOC_TRI) | 0; blk * TAILLE_BLOC_TRI < n; blk++) {
        const bm = (blocs0 + blk) * m;
        let sauter = false;
        for (let o = 0; o < m; o++) {
          const kk = ordre[o];
          if (notes.noteBlocMax[bm + kk] <= L[kk] || notes.noteBlocMin[bm + kk] > H[kk]) {
            sauter = true;
            break;
          }
        }
        if (sauter) {
          compteurs.blocsTriesSautes++;
          continue;
        }
        const fin = Math.min(n, (blk + 1) * TAILLE_BLOC_TRI);
        for (let p = Math.max(debutNote, blk * TAILLE_BLOC_TRI); p < fin; p++) {
          const j = notes.perm[off + p];
          const base = (off + j) * m;
          let passe = true;
          for (let o = 0; o < m; o++) {
            const kk = ordre[o];
            const w = W[base + kk];
            if (w <= L[kk] || w > H[kk]) {
              passe = false;
              break;
            }
          }
          if (passe) sortie[c++] = j;
        }
      }
    } else {
      // Une stat est la plus sélective : sa dichotomie, la note testée en plus.
      const seg = m * off + meilleure * n;
      const nbTri = B.debutBlocsTri[ib + 1] - B.debutBlocsTri[ib];
      const segTri = m * B.debutBlocsTri[ib] + meilleure * nbTri;
      const p0 = meilleurDebut;
      const p1 = meilleurDebut + meilleurCompte;
      for (let blk = (p0 / TAILLE_BLOC_TRI) | 0; blk * TAILLE_BLOC_TRI < p1; blk++) {
        const bm = (segTri + blk) * m;
        let sauter = !(notes.triBlocMax[segTri + blk] > Ln);
        for (let o = 1; o < m && !sauter; o++) {
          const kk = ordre[o];
          if (B.triBlocMax[bm + kk] <= L[kk] || B.triBlocMin[bm + kk] > H[kk]) sauter = true;
        }
        if (sauter) {
          compteurs.blocsTriesSautes++;
          continue;
        }
        const fin = Math.min(p1, (blk + 1) * TAILLE_BLOC_TRI);
        for (let p = Math.max(p0, blk * TAILLE_BLOC_TRI); p < fin; p++) {
          const j = B.perm[seg + p];
          if (!(b[off + j] > Ln)) continue;
          const base = (off + j) * m;
          let passe = true;
          for (let o = 1; o < m; o++) {
            const kk = ordre[o];
            const w = W[base + kk];
            if (w <= L[kk] || w > H[kk]) {
              passe = false;
              break;
            }
          }
          if (passe) sortie[c++] = j;
        }
      }
    }
    if (c > 1) sortie.subarray(0, c).sort();
    return c;
  }
  // Balayage dans l'ordre d'origine, par blocs.
  compteurs.lignesLineaires++;
  const blocs0 = B.debutBlocs[ib];
  for (let blk = 0; blk * TAILLE_BLOC < n; blk++) {
    const bm = (blocs0 + blk) * m;
    let sauter = !(notes.blocMax[blocs0 + blk] > Ln);
    for (let o = 0; o < m && !sauter; o++) {
      const kk = ordre[o];
      if (B.blocMax[bm + kk] <= L[kk] || B.blocMin[bm + kk] > H[kk]) sauter = true;
    }
    if (sauter) {
      compteurs.blocsSautes++;
      continue;
    }
    const fin = Math.min(n, (blk + 1) * TAILLE_BLOC);
    for (let j = blk * TAILLE_BLOC; j < fin; j++) {
      if (!(b[off + j] > Ln)) continue;
      const base = (off + j) * m;
      let passe = true;
      for (let o = 0; o < m; o++) {
        const kk = ordre[o];
        const w = W[base + kk];
        if (w <= L[kk] || w > H[kk]) {
          passe = false;
          break;
        }
      }
      if (passe) sortie[c++] = j;
    }
  }
  return c;
}

/**
 * La garde de référence : l'expression MÊME de `quickOk` (runeBuildOptim.ts,
 * `pairBuckets`), mêmes termes, sommés dans le même ordre, sur les valeurs
 * des Records recopiées telles quelles. Une paire visitée qui y échoue est
 * comptée (`gardeRejets`) et traitée comme par la production.
 */
export function quickOkReference(c: ConstantesNoyau, ct: CompartimentsTypes, ga: number, gb: number): boolean {
  const m = c.m;
  const { A, B } = ct;
  for (const e of c.minEntrees) {
    const p = pctDe(A, ga, e.kk) + pctDe(B, gb, e.kk) + e.gmP + e.rp;
    const f = A.flat[ga * m + e.kk] + B.flat[gb * m + e.kk] + e.gmF + e.af;
    if (c.totalOf(e.k, p, f) < e.min) return false;
  }
  for (const e of c.maxEntrees) {
    const p = pctDe(A, ga, e.kk) + pctDe(B, gb, e.kk) + e.gP + e.rp;
    const f = A.flat[ga * m + e.kk] + B.flat[gb * m + e.kk] + e.gF + e.af;
    if (c.totalOf(e.k, p, f) > e.max) return false;
  }
  return true;
}

/* --------------------------------------------------------------------------
 * Validation : copie conforme de `pairBuckets` après `quickOk`
 * ----------------------------------------------------------------------- */

export type EntreeQuasiSucces = { key: StatKey; kind: 'min' | 'max'; miss: NearMiss };

/** Une amélioration de l'état local du quasi-succès, avec la position de sa paire (rejeu ordonné, § fusion). */
export type Amelioration =
  | { pos: number; type: 'condition'; cle: string; entree: EntreeQuasiSucces }
  | { pos: number; type: 'global'; distance: number; miss: NearMiss };

export class Collecteur<C extends SortieCandidats = BuildCandidate[]> {
  readonly positions: number[] = [];
  readonly nearMissByCondition = new Map<string, EntreeQuasiSucces>();
  globalNearMiss: NearMiss | null = null;
  private globalNearMissDistance = Infinity;
  private instantane: EntreeQuasiSucces[] | null = [];
  readonly ameliorations: Amelioration[] | null;
  private pos = 0;

  /**
   * Chemin typé (`validerTypee`) : le miroir numérique de
   * `nearMissByCondition` (existe, plus petit manque), par condition — la
   * Map reste la vérité, le miroir évite de la lire à chaque tentative.
   */
  private readonly slotDe: Int32Array;
  private readonly existe: Uint8Array;
  private readonly meilleur: Float64Array;
  private readonly limitesEcarts: LimitesEcarts;
  /** Ce que la paire courante a déjà matérialisé (ids, lignes, effTotal), partagé entre ses apports. */
  private materielCourant: { runeIds: number[]; stats: StatRow[]; effTotal: number } | null = null;
  /** La note même de la paire que la validation typée vient de retenir (`noterLesBuilds`), et la limite qu'elle doit dépasser (`ecarterSousLeSeuil`). */
  private noteExacte: (() => number) | null = null;
  private limiteDeNote = -Infinity;
  /** Vrai quand la note de l'objectif lancé est la mesure du build, que sa borne ne donne pas exactement (`ValidationTypee.mesurePlafonnee`). */
  private mesureEstLaNote = false;
  /** Builds valides que leur note a laissés hors de la collecte (`ecarterSousLeSeuil`). */
  buildsSousNote = 0;

  constructor(
    private readonly prepared: PreparedSearch,
    enregistrerAmeliorations: boolean,
    private readonly avecPositions: boolean,
    private readonly validation: ValidationTypee | null = null,
    readonly candidates: C = [] as unknown as C
  ) {
    this.ameliorations = enregistrerAmeliorations ? [] : null;
    const conditions = validation?.conditions ?? [];
    this.slotDe = new Int32Array(conditions.length);
    conditions.forEach((c, e) => {
      this.slotDe[e] = conditions.findIndex((d) => d.cle === c.cle);
    });
    this.existe = new Uint8Array(conditions.length);
    this.meilleur = new Float64Array(conditions.length);
    this.limitesEcarts = {
      slotDe: this.slotDe, existe: this.existe, meilleur: this.meilleur,
      distanceGlobale: () => this.globalNearMissDistance,
    };
  }

  // Copie de `nearMissSnapshot` ; même contenu, recalculé seulement quand il change.
  snapshot(): EntreeQuasiSucces[] {
    if (this.instantane === null) this.instantane = Array.from(this.nearMissByCondition.values());
    return this.instantane;
  }

  // Copie de `considerNearMiss` (pairBuckets).
  private considerNearMiss(runeIds: number[], statsRow: StatRow[], effTotal: number, shortfalls: StatShortfall[]): void {
    if (shortfalls.length === 1) {
      const s = shortfalls[0];
      const mapKey = `${s.key}-${s.kind}`;
      const existing = this.nearMissByCondition.get(mapKey);
      if (!existing || s.shortfall < existing.miss.shortfalls[0].shortfall) {
        const entree: EntreeQuasiSucces = { key: s.key, kind: s.kind, miss: { runeIds, stats: statsRow, effTotal, shortfalls } };
        this.nearMissByCondition.set(mapKey, entree);
        this.instantane = null;
        this.ameliorations?.push({ pos: this.pos, type: 'condition', cle: mapKey, entree });
      }
    }
    const distance = Math.max(...shortfalls.map((s) => s.shortfall / s.requested));
    if (distance < this.globalNearMissDistance) {
      this.globalNearMissDistance = distance;
      this.globalNearMiss = { runeIds, stats: statsRow, effTotal, shortfalls };
      this.ameliorations?.push({ pos: this.pos, type: 'global', distance, miss: this.globalNearMiss });
    }
  }

  /**
   * La suite de `quickOk` dans `pairBuckets`, à l'identique : sets réels,
   * `computeStats`, test conjoint sur `artPossibles`, quasi-succès, collecte.
   * Rend vrai si le build est collecté. `pos` : position de la paire.
   */
  valider(runes: RuneDetail[], pos: number): boolean {
    this.pos = pos;
    const { base, artifacts, relic, requirement, metric, plafondEfficience, minEntries, maxEntries, artPossibles, artFlatFige, relicRelache } = this.prepared;
    const active = activeSets(runes.map((r) => r.set));
    if (missingSets(requirement.sets, active).length > 0) return false;
    const gear: GearSet = { base, runes, artifacts, relic: relicRelache ? undefined : relic };
    const stats = computeStats(gear);
    const apports = artPossibles.length > 0 ? artPossibles : [artFlatFige];
    const fiches = fichesDuTestConjoint(gear, stats, this.prepared);
    const propres = aurasPropresDesSetsActifs(active);
    const runeIds = runes.map((r) => r.id);
    const effTotal = mesureDesRunes(runes, stats, metric, plafondEfficience);
    let ok = false;
    tentatives: for (const apport of apports) {
      const decalage = (k: StatKey) => (apport[k] ?? 0) - (artFlatFige[k] ?? 0);
      for (const fiche of fiches) {
        const shortfalls: StatShortfall[] = [];
        for (const { k, min } of minEntries) {
          const row = fiche.find((r) => r.key === k);
          const actual = totalCondition((row?.total ?? 0) + decalage(k), k, requirement, propres);
          if (actual < min) shortfalls.push({ key: k, kind: 'min', requested: min, actual, shortfall: min - actual });
        }
        for (const { k, max } of maxEntries) {
          const row = fiche.find((r) => r.key === k);
          const actual = totalCondition((row?.total ?? 0) + decalage(k), k, requirement, propres);
          if (actual > max) shortfalls.push({ key: k, kind: 'max', requested: max, actual, shortfall: actual - max });
        }
        if (shortfalls.length === 0) {
          ok = true;
          break tentatives;
        }
        this.considerNearMiss(runeIds, stats, effTotal, shortfalls);
      }
    }
    if (!ok) return false;
    ajouterObjetCandidat(this.candidates, { runeIds, stats, effTotal });
    if (this.avecPositions) this.positions.push(pos);
    return true;
  }

  /**
   * `valider` sur tableaux typés, pour la paire des demi-builds d'indices
   * globaux `ga`/`gb` (ordre de `encoderCompartiments`). Même verdict, mêmes
   * tentatives de quasi-succès dans le même ordre, mêmes objets gardés ; rien
   * n'est alloué tant qu'une paire n'est ni collectée ni retenue au
   * quasi-succès. ⚠️ Suppose `validation` construite et son contrat tenu.
   */
  validerTypee(ga: number, gb: number, pos: number): boolean {
    const v = this.validation!;
    this.pos = pos;
    if (!v.setsEtStats(ga, gb)) return false;
    this.materielCourant = null;
    let ok = false;
    tentatives: for (let a = 0; a < v.nApports; a++) {
      for (let f = 0; f < v.nFiches; f++) {
        const n = v.ecarts(a, f, this.limitesEcarts);
        if (n === 0) {
          ok = true;
          break tentatives;
        }
        this.considererTypee(v, n);
      }
    }
    if (!ok) return false;
    const note = this.noteExacte ? this.noteExacte() : undefined;
    const jugee = this.mesureEstLaNote ? v.effTotal() : note;
    if (jugee !== undefined && this.limiteDeNote > -Infinity && jugee <= this.limiteDeNote) {
      this.buildsSousNote++;
      return false;
    }
    if (Array.isArray(this.candidates)) {
      const { runeIds, stats, effTotal } = this.materiel(v);
      this.candidates.push({ runeIds, stats, effTotal });
    } else v.ecrireCandidat(this.candidates, note);
    if (this.avecPositions) this.positions.push(pos);
    return true;
  }

  /**
   * Au-delà du plafond, `exacte` note chaque build que la validation typée
   * retient, de la note même de l'objectif lancé
   * (`ValidationTypee.noteExacte`) : elle part avec lui dans la colonne `note`
   * de son bloc, que la sélection lit au lieu de le renoter. À poser avant
   * la première paire : un bloc porte la note de toutes ses lignes, ou
   * d'aucune. `null` : rien n'est noté ici.
   */
  noterLesBuilds(exacte: (() => number) | null): void {
    this.noteExacte = exacte;
  }

  /**
   * L'objectif lancé d'une recherche au-delà du plafond. En Efficience, sous
   * « Plafonner l'efficience », la note est la mesure du build, que porte
   * déjà la colonne `efficience` : `ecarterSousLeSeuil` la lit, sans colonne
   * `note`. Sans plafond d'efficience, la borne est la note même.
   */
  viserObjectif(objectif: Objective | null): void {
    this.mesureEstLaNote = objectif === 'efficience' && this.validation?.mesurePlafonnee === true;
  }

  /**
   * Sous un seuil de la sélection, un build valide dont la note même
   * (`noterLesBuilds`) ne dépasse pas `seuil`, arrondis compris
   * (`seuilDeProduit`), n'est plus collecté : la sélection l'écarterait. Sans
   * note, tout build valide est collecté.
   */
  ecarterSousLeSeuil(seuil: number): void {
    this.limiteDeNote = seuilDeProduit(seuil);
  }

  private materiel(v: ValidationTypee): { runeIds: number[]; stats: StatRow[]; effTotal: number } {
    return (this.materielCourant ??= { runeIds: v.runeIds(), stats: v.lignes(), effTotal: v.effTotal() });
  }

  // `considerNearMiss` sur les échecs du dernier `v.ecarts` : mêmes deux
  // tests, sur les mêmes nombres ; les objets ne se construisent que si l'un
  // des deux remplace l'état.
  private considererTypee(v: ValidationTypee, n: number): void {
    let slot = -1;
    let parCondition = false;
    if (n === 1) {
      slot = this.slotDe[v.echecs[0]];
      parCondition = !this.existe[slot] || v.manques[0] < this.meilleur[slot];
    }
    // `Math.max(...shortfalls.map(…))`, replié de gauche à droite (même valeur, NaN compris).
    let distance = -Infinity;
    for (let i = 0; i < n; i++) {
      distance = Math.max(distance, v.manques[i] / v.conditions[v.echecs[i]].seuil);
      // Le maximum ne redescend pas ; un NaN ultérieur ne rendrait pas
      // non plus le test strict vrai. Garder le premier vu à égalité.
      if (!parCondition && distance >= this.globalNearMissDistance) return;
    }
    const global = distance < this.globalNearMissDistance;
    if (!parCondition && !global) return;
    const { runeIds, stats, effTotal } = this.materiel(v);
    const shortfalls = v.manquesDe(n);
    if (parCondition) {
      const s = shortfalls[0];
      const mapKey = `${s.key}-${s.kind}`;
      const entree: EntreeQuasiSucces = { key: s.key, kind: s.kind, miss: { runeIds, stats, effTotal, shortfalls } };
      this.nearMissByCondition.set(mapKey, entree);
      this.existe[slot] = 1;
      this.meilleur[slot] = s.shortfall;
      this.instantane = null;
      this.ameliorations?.push({ pos: this.pos, type: 'condition', cle: mapKey, entree });
    }
    if (global) {
      this.globalNearMissDistance = distance;
      this.globalNearMiss = { runeIds, stats, effTotal, shortfalls };
      this.ameliorations?.push({ pos: this.pos, type: 'global', distance, miss: this.globalNearMiss });
    }
  }
}

/**
 * La validation typée d'un espace, ou `null` pour le chemin de référence
 * (contrat non tenu, ou référence imposée par un test). `runesA[3·g + r]` :
 * les runes des demi-builds dans l'ordre de `encoderCompartiments`.
 */
export function validationDe(
  prepared: PreparedSearch,
  runesA: readonly RuneDetail[],
  runesB: readonly RuneDetail[],
  forcer?: 'reference'
): { validation: ValidationTypee | null; motif: string | null } {
  if (forcer === 'reference') return { validation: null, motif: 'chemin de référence imposé' };
  const v = new ValidationTypee(prepared, runesA, runesB);
  return v.motif ? { validation: null, motif: v.motif } : { validation: v, motif: null };
}

/** Les runes des demi-builds, à plat, dans l'ordre de `encoderCompartiments`. */
export function runesAPlat(buckets: Compartiment[], pools: readonly RuneDetail[][] = []): RuneDetail[] {
  const out: RuneDetail[] = [];
  const parId = new Map(pools.flat().map((r) => [r.id, r]));
  for (const b of buckets) {
    if (Array.isArray(b.combos)) {
      for (const c of b.combos) out.push(c.runes[0], c.runes[1], c.runes[2]);
    } else for (const id of b.combos.ids) {
      const r = parId.get(id);
      if (!r) throw new Error(`rune ${id} absente du pool préparé`);
      out.push(r);
    }
  }
  return out;
}

/* --------------------------------------------------------------------------
 * L'appariement séquentiel
 * ----------------------------------------------------------------------- */

export interface ResultatAppariementRapide<C = BuildCandidate[]> extends SearchResult<C> {
  /** Paires traitées (= `explored`) : visitées + sautées. */
  traitees: number;
  /** Paires jugées par la garde de référence. */
  visitees: number;
  /** Paires écartées par une borne du noyau, sans jugement individuel. */
  sautees: number;
  chemin: 'noyau' | 'actuel';
  /** Pourquoi le chemin actuel a été pris. */
  motifChemin?: string;
  /** Validation des paires qui passent `quickOk` : typée ou copie de `pairBuckets`. */
  cheminValidation: 'typee' | 'reference';
  motifValidation?: string;
  compteurs: CompteursNoyau;
}

export interface OptionsAppariementRapide<C extends SortieCandidats = BuildCandidate[]> {
  collecte?: C;
  /** Tests seulement : impose le chemin de chaque ligne non sautée. */
  forcerChemin?: 'dichotomie' | 'lineaire';
  /** Tests seulement : impose la validation de référence (copie de `pairBuckets`). */
  forcerValidation?: 'reference';
  /** Tests et banc : appelé pour chaque paire qui passe `quickOk`, avant sa validation (contrôle paire par paire). */
  controleValidation?: { paire(ga: number, gb: number, runes: RuneDetail[]): void };
  /** Tests seulement : appelé pour chaque paire VISITÉE (indices de compartiment et locaux). */
  observateur?: { visite(iA: number, a: number, iB: number, b: number): void };
  /** Le contrat et l'encodage déjà calculés par l'appelant pour choisir le régime (`analyserEspace`) ; absent, ils se calculent ici. */
  espace?: EspaceAppariement;
  /**
   * Une recherche au-delà du plafond : l'objectif lancé, et ce que sa note
   * lit hors de la recherche (`SearchParams.noteHorsRecherche`). La note de
   * chaque build retenu part dans la colonne `note` de son bloc quand elle
   * se calcule ici (`ValidationTypee.noteExacte`). `seuil` : le seuil de la
   * sélection des meilleurs, que le consommateur du flux monte entre deux
   * points de passage ; les paires dont la note ne peut pas le dépasser sont
   * sautées (seuilDeNote.ts).
   */
  auDela?: { objectif: Objective; horsRecherche?: NoteHorsRecherche; seuil?: SeuilDeNote };
}

/** Hors contrat entier : mêmes expressions et points de passage que pairBuckets, sans saut ni HalfCombo. */
function* apparierSansSauts<C extends SortieCandidats>(prepared: PreparedSearch, A: Compartiment[], B: Compartiment[], collecte: C): Generator<PairingProgress<C>, SearchResult<C>, void> {
  const collecteur = new Collecteur(prepared, false, false, null, collecte);
  const a = nouvelleVueCombo();
  const b = nouvelleVueCombo();
  const runesA = runesAPlat(A, prepared.filtered);
  const runesB = runesAPlat(B, prepared.filtered);
  const debuts = (buckets: Compartiment[]) => {
    const d = [0];
    for (const x of buckets) d.push(d[d.length - 1] + x.combos.length);
    return d;
  };
  const da = debuts(A);
  const db = debuts(B);
  const c = constantesNoyau(prepared);
  let explored = 0;
  let truncated = false;
  outer: for (const [iA, iB] of ordreDesCompartiments(A, B)) {
    if (!paireDeCompartimentsOuverte(prepared, A[iA], B[iB])) continue;
    for (let ia = 0; ia < A[iA].combos.length; ia++) {
      const ca = lireCombo(A[iA], ia, a);
      if (!comboAOuvert(prepared, ca, B[iB])) continue;
      for (let ib = 0; ib < B[iB].combos.length; ib++) {
        explored++;
        if (explored % CHECKPOINT_EVERY === 0) yield { phase: 'pairing', candidates: collecteur.candidates, explored, nearMissByCondition: collecteur.snapshot(), globalNearMiss: collecteur.globalNearMiss };
        if (Date.now() - prepared.startedAt > prepared.maxMs) { truncated = true; break outer; }
        const cb = lireCombo(B[iB], ib, b);
        let passe = true;
        for (const e of c.minEntrees) {
          const p = (ca.pct[e.k] ?? 0) + (cb.pct[e.k] ?? 0) + e.gmP + e.rp;
          const f = (ca.flat[e.k] ?? 0) + (cb.flat[e.k] ?? 0) + e.gmF + e.af;
          if (c.totalOf(e.k, p, f) < e.min) { passe = false; break; }
        }
        if (!passe) continue;
        for (const e of c.maxEntrees) {
          const p = (ca.pct[e.k] ?? 0) + (cb.pct[e.k] ?? 0) + e.gP + e.rp;
          const f = (ca.flat[e.k] ?? 0) + (cb.flat[e.k] ?? 0) + e.gF + e.af;
          if (c.totalOf(e.k, p, f) > e.max) { passe = false; break; }
        }
        if (!passe) continue;
        const ga = da[iA] + ia;
        const gb = db[iB] + ib;
        if (collecteur.valider([runesA[3 * ga], runesA[3 * ga + 1], runesA[3 * ga + 2], runesB[3 * gb], runesB[3 * gb + 1], runesB[3 * gb + 2]], explored)
          && collecteur.candidates.length >= prepared.maxCollected) { truncated = true; break outer; }
      }
    }
  }
  return { candidates: collecteur.candidates, explored, truncated, nearMissByCondition: collecteur.snapshot(), globalNearMiss: collecteur.globalNearMiss };
}

/**
 * Le pendant de `pairBuckets(prepared, bucketsA, bucketsB)` : même résultat,
 * mêmes points de passage (toutes les `CHECKPOINT_EVERY` paires TRAITÉES,
 * `explored` = `traitees`), le noyau en plus. Contrat non tenu → parcours
 * sans saut ; traceur → `pairBuckets` lui-même (`chemin: 'actuel'`).
 */
export function* apparierRapide<C extends SortieCandidats = BuildCandidate[]>(
  prepared: PreparedSearch,
  bucketsA: Compartiment[],
  bucketsB: Compartiment[],
  options: OptionsAppariementRapide<C> = {}
): Generator<PairingProgress<C>, ResultatAppariementRapide<C>, void> {
  const collecte = options.collecte ?? [] as unknown as C;
  // ⚠️ Un espace analysé sans le traceur ne vaut pas pour une préparation qui
  // le porte : le traceur sort du contrat (il demande `pairBuckets`).
  if (options.espace && prepared.traceur && options.espace.motifContrat === null) {
    throw new Error('apparierRapide : espace analysé sans le traceur, préparation avec traceur');
  }
  const { motifContrat: motif, compartiments } = options.espace ?? verifierEtEncoder(prepared, bucketsA, bucketsB);
  if (motif) {
    // Le traceur reste une API objet explicite ; il ne vient pas de l'écran.
    let r: SearchResult<C>;
    if (prepared.traceur) {
      const gen = pairBuckets(prepared, objetsDesCompartiments(bucketsA, prepared.filtered), objetsDesCompartiments(bucketsB, prepared.filtered));
      let n = 0, step = gen.next();
      while (!step.done) {
        for (; n < step.value.candidates.length; n++) ajouterObjetCandidat(collecte, step.value.candidates[n]);
        yield { ...step.value, candidates: collecte };
        step = gen.next();
      }
      for (; n < step.value.candidates.length; n++) ajouterObjetCandidat(collecte, step.value.candidates[n]);
      r = { ...step.value, candidates: collecte };
    } else r = yield* apparierSansSauts(prepared, bucketsA, bucketsB, collecte);
    return {
      ...r, traitees: r.explored, visitees: r.explored, sautees: 0, chemin: 'actuel', motifChemin: motif,
      cheminValidation: 'reference', motifValidation: 'chemin actuel (pairBuckets)', compteurs: compteursVides(),
    };
  }
  const { maxCollected, maxMs, startedAt } = prepared;
  const overBudget = () => Date.now() - startedAt > maxMs;
  const ct = compartiments!;
  const c = constantesNoyau(prepared);
  const L = new Float64Array(c.m);
  const H = new Float64Array(c.m);
  let maxB = 0;
  for (const b of bucketsB) maxB = Math.max(maxB, b.combos.length);
  const sortie = new Int32Array(maxB);
  const comptes = new Int32Array(c.m);
  const ordre = new Int32Array(c.m);
  const compteurs = compteursVides();
  const runesA = runesAPlat(bucketsA, prepared.filtered);
  const runesB = runesAPlat(bucketsB, prepared.filtered);
  const { validation, motif: motifValidation } = validationDe(prepared, runesA, runesB, options.forcerValidation);
  const runesDePaire = (ga: number, gb: number) => [runesA[3 * ga], runesA[3 * ga + 1], runesA[3 * ga + 2], runesB[3 * gb], runesB[3 * gb + 1], runesB[3 * gb + 2]];
  const collecteur = new Collecteur(prepared, false, false, validation, collecte);
  const auDela = options.auDela;
  if (auDela) collecteur.noterLesBuilds(validation?.noteExacte(auDela.objectif, auDela.horsRecherche) ?? null);
  collecteur.viserObjectif(auDela?.objectif ?? null);
  const candidates = collecteur.candidates;
  const progression = (traitees: number): PairingProgress<C> => ({
    phase: 'pairing', candidates, explored: traitees, nearMissByCondition: collecteur.snapshot(), globalNearMiss: collecteur.globalNearMiss,
  });

  let traitees = 0;
  let visitees = 0;
  // Le compteur logique inclut les sauts : au plus 499 paires entre
  // l'expiration du filet et le prochain contrôle, même sans survivant.
  let prochainPoint = CHECKPOINT_EVERY;
  let truncated = false;
  const vueA = nouvelleVueCombo();
  const seuil = auDela?.seuil;
  const contexteDuSeuil: Parameters<typeof notesDuSeuil>[0] = { ct, validation, objectifDuSeuil: auDela?.objectif ?? null, horsRecherche: auDela?.horsRecherche };

  outer: for (const [iA, iB] of ordreDesCompartiments(bucketsA, bucketsB)) {
    const bA = bucketsA[iA];
    const bB = bucketsB[iB];
    if (!paireDeCompartimentsOuverte(prepared, bA, bB)) continue;
    const nB = bB.combos.length;
    const offB = ct.B.debut[iB];
    for (let a = 0; a < bA.combos.length; a++) {
      const comboA = lireCombo(bA, a, vueA);
      if (!comboAOuvert(prepared, comboA, bB)) continue;
      const debutLigne = traitees;
      const ga = ct.A.debut[iA] + a;
      // Le seuil se relit à chaque ligne : le consommateur le monte entre deux points de passage.
      const valeur = seuil ? seuil.valeur : -Infinity;
      const notes = valeur > -Infinity ? notesDuSeuil(contexteDuSeuil, valeur) : null;
      if (valeur > -Infinity) collecteur.ecarterSousLeSeuil(valeur);
      let nSurv: number;
      if (notes) {
        const Ln = seuilDeLigne(seuilDeLaCle(notes, valeur), notes.a[ga]);
        if (notes.maxB[iB] > Ln) {
          seuilsLigne(c, ct.A, ga, L, H);
          nSurv = survivantsLigneSousSeuil(ct, notes, iB, L, H, Ln, sortie, comptes, ordre, compteurs, options.forcerChemin);
          if (notes.produit && nSurv > 0) {
            const gardes = survivantsAuDessusDuProduit(notes.produit, ga, offB, valeur, sortie, nSurv);
            compteurs.pairesSousProduit += nSurv - gardes;
            nSurv = gardes;
          } else if (notes.table && nSurv > 0) {
            const gardes = survivantsAuDessusDeLaTable(notes.table, ga, offB, valeur, sortie, nSurv);
            compteurs.pairesSousTable += nSurv - gardes;
            nSurv = gardes;
          } else if (notes.retenue && nSurv > 0) {
            const gardes = survivantsSousRetenue(notes, notes.retenue, ga, offB, valeur, sortie, nSurv);
            compteurs.pairesSousRetenue += nSurv - gardes;
            nSurv = gardes;
          }
        } else {
          compteurs.lignesSousSeuil++;
          nSurv = 0;
        }
      } else {
        seuilsLigne(c, ct.A, ga, L, H);
        nSurv = survivantsLigne(ct, iB, L, H, sortie, comptes, ordre, compteurs, options.forcerChemin);
      }
      for (let s = 0; s < nSurv; s++) {
        const j = sortie[s];
        const g = debutLigne + j + 1;
        while (prochainPoint <= g) {
          traitees = prochainPoint;
          yield progression(traitees);
          if (overBudget()) {
            truncated = true;
            break outer;
          }
          prochainPoint += CHECKPOINT_EVERY;
        }
        traitees = g;
        visitees++;
        options.observateur?.visite(iA, a, iB, j);
        if (!quickOkReference(c, ct, ga, offB + j)) {
          compteurs.gardeRejets++;
          continue;
        }
        options.controleValidation?.paire(ga, offB + j, runesDePaire(ga, offB + j));
        const collecte = validation
          ? collecteur.validerTypee(ga, offB + j, g)
          : collecteur.valider(runesDePaire(ga, offB + j), g);
        if (!collecte) continue;
        if (candidates.length >= maxCollected) {
          truncated = true;
          break outer;
        }
      }
      const fin = debutLigne + nB;
      while (prochainPoint <= fin) {
        traitees = prochainPoint;
        yield progression(traitees);
        if (overBudget()) {
          truncated = true;
          break outer;
        }
        prochainPoint += CHECKPOINT_EVERY;
      }
      traitees = fin;
    }
  }
  compteurs.buildsSousNote = collecteur.buildsSousNote;

  return {
    candidates, explored: traitees, truncated, nearMissByCondition: collecteur.snapshot(), globalNearMiss: collecteur.globalNearMiss,
    traitees, visitees, sautees: traitees - visitees, chemin: 'noyau',
    cheminValidation: validation ? 'typee' : 'reference', ...(motifValidation ? { motifValidation } : {}), compteurs,
  };
}

/* --------------------------------------------------------------------------
 * Corps d'un Worker : un MORCEAU de lignes consécutives
 * ----------------------------------------------------------------------- */

/** Ce que reçoit un Worker, une fois. ⚠️ Neutre : ni `worker_threads`, ni `self`. */
export interface InitTravailleur {
  collecteCompacte?: boolean;
  params: SearchParams;
  /** L'instant de départ GLOBAL du lancement (construction comprise), que le Worker pose sur sa préparation. */
  startedAt: number;
  compartiments: CompartimentsTypes;
  /** Tests seulement : la validation de référence (copie de `pairBuckets`). */
  forcerValidation?: 'reference';
}

/**
 * Un morceau : des segments `(iA, iB, aDebut, aFin)` de lignes consécutives
 * dans l'ordre de `pairBuckets`, et pour chaque comboA du segment le verdict
 * de `comboAFeasible` calculé par le coordinateur (`drapeaux`, 1 = ligne
 * ouverte). `offset` : la position globale de la paire qui précède le morceau.
 */
export interface Morceau {
  type: 'morceau';
  id: number;
  offset: number;
  taille: number;
  segments: Int32Array;
  drapeaux: Uint8Array;
  /**
   * Arrêt déterministe (tests et banc) : la position globale `N` du point de
   * passage où s'arrêter — les paires avant `N` sont jugées, `N` ne l'est pas.
   */
  limite?: number;
}

/**
 * Pourquoi un morceau a rendu la main : achevé, filet de temps (`maxMs`
 * depuis le `startedAt` global), plafond de candidats atteint DANS le
 * morceau, arrêt déterministe à `Morceau.limite`, arrêt manuel.
 */
export type IssueMorceau = 'complet' | 'temps' | 'plafond' | 'limite' | 'arret' | 'suite';

export interface ResultatMorceau<C = BuildCandidate[]> {
  type: 'resultat';
  id: number;
  /** Paires traitées dans le morceau (`taille` s'il est achevé). */
  traitees: number;
  visitees: number;
  candidats: C;
  positions: number[] | Float64Array;
  /** Pour chaque candidat, les paires visitées du morceau jusqu'à lui compris : la fusion coupe les comptes au même endroit que les candidats. */
  visitesAuCandidat: number[] | Float64Array;
  ameliorations: Amelioration[];
  issue: IssueMorceau;
  /** Le Worker a validé sur tableaux typés (sinon : copie de `pairBuckets`). */
  validationTypee: boolean;
  compteurs: CompteursNoyau;
}

/**
 * Où en est un morceau EN COURS : ses paires traitées à la dernière ligne
 * achevée. Un relevé pour l'affichage, hors du protocole de crédits ; il ne
 * porte aucun candidat et la fusion ne le lit jamais.
 */
export interface AvancementMorceau {
  type: 'avancement';
  id: number;
  traitees: number;
}

export interface ContexteTravailleur {
  prepared: PreparedSearch;
  ct: CompartimentsTypes;
  c: ConstantesNoyau;
  runeParId: Map<number, RuneDetail>;
  L: Float64Array;
  H: Float64Array;
  sortie: Int32Array;
  comptes: Int32Array;
  ordre: Int32Array;
  validation: ValidationTypee | null;
  /** L'objectif lancé d'une recherche au-delà du plafond, la seule où un seuil s'applique ; `null` sinon. */
  objectifDuSeuil: Objective | null;
  /** Ce que la borne de la note lit hors de la recherche (`SearchParams.noteHorsRecherche`). */
  horsRecherche?: NoteHorsRecherche;
  /**
   * Le seuil de la sélection des meilleurs (seuilDeNote.ts), `−Infinity` tant
   * qu'aucun n'est arrivé : `servirAppariement` le monte entre deux tranches,
   * chaque ligne le relit.
   */
  seuil: number;
  /** Les colonnes de saut de la note : construites au premier seuil (`notesDuSeuil`), `null` sans borne. */
  notes?: NotesDeSaut | null;
  /**
   * La note même de chaque build retenu, pour l'objectif lancé d'une recherche
   * au-delà du plafond (`ValidationTypee.noteExacte`) : elle part dans la
   * colonne `note` des blocs. `null` : cet objectif ne se note pas ici.
   */
  exacte?: (() => number) | null;
}

/**
 * Les colonnes de saut de la note, construites au premier appel ; `null` hors
 * d'une recherche au-delà du plafond, sans validation typée, ou pour un
 * objectif sans borne (`ValidationTypee.bornesDeNote`) : la recherche
 * continue alors sans saut, comme sans seuil. `seuil` : le seuil du moment,
 * auquel s'ancre la clé d'une borne par table ; elle se refait dès qu'il sort
 * de la plage où elle vaut (`cleARefaire`).
 */
export function notesDuSeuil(ctx: Pick<ContexteTravailleur, 'ct' | 'validation' | 'objectifDuSeuil' | 'horsRecherche' | 'notes'>, seuil: number): NotesDeSaut | null {
  const notes = ctx.notes;
  if (notes === undefined) {
    const bornes = ctx.objectifDuSeuil ? ctx.validation?.bornesDeNote(ctx.objectifDuSeuil, ctx.horsRecherche, seuil) ?? null : null;
    if (!bornes) return ctx.notes = null;
    const parTable = bornes.table ? { table: bornes.table, ancrage: seuil } : undefined;
    return ctx.notes = construireNotesDeSaut(ctx.ct, bornes.a, bornes.b, bornes.produit, parTable, bornes.retenue);
  }
  if (!notes?.table || !cleARefaire(notes.ancrage!, seuil)) return notes;
  const cle = notes.table.cle(seuil);
  // Une clé refusée ne laisse pas la précédente, qui ne vaut plus à ce seuil : plus de saut.
  return ctx.notes = construireNotesDeSaut(ctx.ct, cle.a, cle.b, undefined, { table: notes.table, ancrage: seuil });
}

export function initialiserTravailleur(init: InitTravailleur): ContexteTravailleur {
  const prepared = prepareSearch(init.params);
  if (!prepared) throw new Error('prepareSearch a rendu null dans un Worker alors que le coordinateur a des compartiments');
  // ⚠️ AVANT tout usage du filet de temps : le budget court depuis l'instant
  // GLOBAL du lancement (construction des moitiés comprise), jamais depuis
  // la préparation propre à ce Worker.
  prepared.startedAt = init.startedAt;
  const ct = init.compartiments;
  const c = constantesNoyau(prepared);
  if (c.cles.join(',') !== ct.cles.join(',')) throw new Error(`stats contraintes divergentes entre coordinateur (${ct.cles}) et Worker (${c.cles})`);
  const runeParId = new Map<number, RuneDetail>();
  for (const list of prepared.filtered) for (const r of list) runeParId.set(r.id, r);
  let maxB = 0;
  for (let i = 0; i + 1 < ct.B.debut.length; i++) maxB = Math.max(maxB, ct.B.debut[i + 1] - ct.B.debut[i]);
  // Les tables de la validation typée se reconstruisent ici, depuis les
  // identifiants transférés : aucun tableau de plus à copier vers chaque Worker.
  const runesDe = (ids: Float64Array) => Array.from(ids, (id) => {
    const r = runeParId.get(id);
    if (!r) throw new Error(`rune ${id} absente du pool préparé du Worker`);
    return r;
  });
  const { validation } = validationDe(prepared, runesDe(ct.A.ids), runesDe(ct.B.ids), init.forcerValidation);
  const objectifDuSeuil = init.params.auDelaDuPlafond ? init.params.objective ?? 'efficience' : null;
  return {
    prepared, ct, c, runeParId, L: new Float64Array(c.m), H: new Float64Array(c.m), sortie: new Int32Array(maxB), comptes: new Int32Array(c.m), ordre: new Int32Array(c.m), validation,
    objectifDuSeuil, horsRecherche: init.params.noteHorsRecherche, seuil: -Infinity,
    exacte: objectifDuSeuil ? validation?.noteExacte(objectifDuSeuil, init.params.noteHorsRecherche) ?? null : null,
  };
}

/** Un morceau d'un bloc, sans arrêt manuel possible : le générateur drainé. */
export function traiterMorceau(ctx: ContexteTravailleur, morceau: Morceau): ResultatMorceau {
  const gen = parcourirMorceau(ctx, morceau);
  let step = gen.next(false);
  while (!step.done) step = gen.next(false);
  return step.value;
}

/**
 * Le corps d'un morceau, sous forme de GÉNÉRATEUR : il rend la main après
 * chaque ligne, et la valeur renvoyée par `next(true)` demande l'arrêt
 * manuel (le morceau rend alors ce qu'il a trouvé, ligne achevée). Ce qui
 * pilote un Worker (`servirAppariement`) s'en sert pour lire ses messages
 * entre deux tranches de travail, sans rien changer à ce qui est jugé.
 *
 * Le filet de temps se teste à chaque entrée de ligne et à chaque point de
 * passage (`CHECKPOINT_EVERY` paires TRAITÉES, sautées comprises) : comme
 * dans `apparierRapide`, un saut de lignes entières ne le contourne pas.
 * Les points de passage franchis par un saut le sont au même instant ; un
 * seul test les couvre, et la troncature tombe sur le premier d'entre eux.
 *
 * `suivi`, s'il est fourni, reçoit les paires traitées du morceau à chaque
 * ligne achevée : `servirAppariement` en tire l'avancement qu'il signale
 * entre deux tranches, sans rien changer à ce qui est jugé.
 */
export function* parcourirMorceau<C extends SortieCandidats = BuildCandidate[]>(ctx: ContexteTravailleur, morceau: Morceau, collecte: C = [] as unknown as C, suivi?: { traitees: number }): Generator<ResultatMorceau<C> | void, ResultatMorceau<C>, boolean | undefined> {
  const { prepared, ct, c, runeParId, L, H, sortie, comptes, ordre, validation } = ctx;
  const { maxCollected, maxMs, startedAt } = prepared;
  const overBudget = () => Date.now() - startedAt > maxMs;
  const compteurs = compteursVides();
  const collecteur = new Collecteur(prepared, true, true, validation, collecte);
  collecteur.noterLesBuilds(ctx.exacte ?? null);
  collecteur.viserObjectif(ctx.objectifDuSeuil);
  const visitesAuCandidat: number[] = [];
  const rune = (id: number) => {
    const r = runeParId.get(id);
    if (!r) throw new Error(`rune ${id} absente du pool préparé du Worker`);
    return r;
  };
  const limite = morceau.limite ?? Infinity;
  let pos = morceau.offset;
  let visitees = 0;
  let issue: IssueMorceau = 'complet';
  const compact = !Array.isArray(collecte);
  const resultat = (issue: IssueMorceau): ResultatMorceau<C> => {
    const candidats = compact
      ? { length: collecteur.positions.length, blocs: extraireBlocs(collecte as ColonnesCandidats) } as C
      : collecte;
    compteurs.buildsSousNote = collecteur.buildsSousNote;
    const r: ResultatMorceau<C> = {
      type: 'resultat', id: morceau.id,
      traitees: (issue === 'complet' ? morceau.offset + morceau.taille : pos) - morceau.offset,
      visitees, candidats,
      positions: compact ? Float64Array.from(collecteur.positions) : collecteur.positions,
      visitesAuCandidat: compact ? Float64Array.from(visitesAuCandidat) : visitesAuCandidat,
      ameliorations: compact ? collecteur.ameliorations!.splice(0) : collecteur.ameliorations ?? [],
      issue, validationTypee: validation != null, compteurs: { ...compteurs },
    };
    if (compact) { collecteur.positions.length = 0; visitesAuCandidat.length = 0; }
    return r;
  };
  let prochainPoint = (Math.floor(morceau.offset / CHECKPOINT_EVERY) + 1) * CHECKPOINT_EVERY;
  // Les points de passage jusqu'à la position `jusqua` : un test du temps
  // pour tous ceux que l'on franchit. Vrai si le filet a expiré (`pos` posé
  // sur le premier d'entre eux).
  const passage = (jusqua: number): boolean => {
    if (prochainPoint > jusqua) return false;
    if (overBudget()) {
      pos = prochainPoint;
      return true;
    }
    prochainPoint = (Math.floor(jusqua / CHECKPOINT_EVERY) + 1) * CHECKPOINT_EVERY;
    return false;
  };
  let d = 0;
  const seg = morceau.segments;
  boucle: for (let s = 0; s + 3 < seg.length; s += 4) {
    const iA = seg[s];
    const iB = seg[s + 1];
    const nB = ct.B.debut[iB + 1] - ct.B.debut[iB];
    const offB = ct.B.debut[iB];
    for (let a = seg[s + 2]; a < seg[s + 3]; a++) {
      if (!morceau.drapeaux[d++]) continue;
      if (overBudget()) {
        issue = 'temps';
        break boucle;
      }
      const debutLigne = pos;
      const ga = ct.A.debut[iA] + a;
      // Le seuil se relit à chaque ligne : il monte pendant le morceau.
      const valeur = ctx.seuil;
      const notes = valeur > -Infinity ? notesDuSeuil(ctx, valeur) : null;
      if (valeur > -Infinity) collecteur.ecarterSousLeSeuil(valeur);
      let nSurv: number;
      if (notes) {
        const Ln = seuilDeLigne(seuilDeLaCle(notes, valeur), notes.a[ga]);
        if (notes.maxB[iB] > Ln) {
          seuilsLigne(c, ct.A, ga, L, H);
          nSurv = survivantsLigneSousSeuil(ct, notes, iB, L, H, Ln, sortie, comptes, ordre, compteurs);
          if (notes.produit && nSurv > 0) {
            const gardes = survivantsAuDessusDuProduit(notes.produit, ga, offB, valeur, sortie, nSurv);
            compteurs.pairesSousProduit += nSurv - gardes;
            nSurv = gardes;
          } else if (notes.table && nSurv > 0) {
            const gardes = survivantsAuDessusDeLaTable(notes.table, ga, offB, valeur, sortie, nSurv);
            compteurs.pairesSousTable += nSurv - gardes;
            nSurv = gardes;
          } else if (notes.retenue && nSurv > 0) {
            const gardes = survivantsSousRetenue(notes, notes.retenue, ga, offB, valeur, sortie, nSurv);
            compteurs.pairesSousRetenue += nSurv - gardes;
            nSurv = gardes;
          }
        } else {
          compteurs.lignesSousSeuil++;
          nSurv = 0;
        }
      } else {
        seuilsLigne(c, ct.A, ga, L, H);
        nSurv = survivantsLigne(ct, iB, L, H, sortie, comptes, ordre, compteurs);
      }
      for (let k = 0; k < nSurv; k++) {
        const j = sortie[k];
        const g = debutLigne + j + 1;
        if (g >= limite) {
          pos = limite;
          issue = 'limite';
          break boucle;
        }
        if (passage(g)) {
          issue = 'temps';
          break boucle;
        }
        pos = g;
        visitees++;
        const gb = offB + j;
        if (!quickOkReference(c, ct, ga, gb)) {
          compteurs.gardeRejets++;
          continue;
        }
        let collecte: boolean;
        if (validation) {
          collecte = collecteur.validerTypee(ga, gb, g);
        } else {
          const ia3 = 3 * ga;
          const ib3 = 3 * gb;
          const runes: RuneDetail[] = [
            rune(ct.A.ids[ia3]), rune(ct.A.ids[ia3 + 1]), rune(ct.A.ids[ia3 + 2]),
            rune(ct.B.ids[ib3]), rune(ct.B.ids[ib3 + 1]), rune(ct.B.ids[ib3 + 2]),
          ];
          collecte = collecteur.valider(runes, g);
        }
        // Au-delà de `maxCollected` candidats dans CE morceau, la fusion
        // globale a forcément déjà coupé : inutile d'aller plus loin.
        if (collecte) {
          visitesAuCandidat.push(visitees);
          if (collecteur.candidates.length >= maxCollected) {
            issue = 'plafond';
            break boucle;
          }
          // Pause de transport seulement : l'arrêt manuel se lit toujours à la fin de ligne.
          if (compact && collecteur.positions.length === LIGNES_PAR_BLOC) yield resultat('suite');
        }
      }
      const fin = debutLigne + nB;
      if (fin >= limite) {
        pos = limite;
        issue = 'limite';
        break boucle;
      }
      if (passage(fin)) {
        issue = 'temps';
        break boucle;
      }
      pos = fin;
      if (suivi) suivi.traitees = pos - morceau.offset;
      if (yield) {
        issue = 'arret';
        break boucle;
      }
    }
  }
  return resultat(issue);
}
