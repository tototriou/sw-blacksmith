// Une borne par TABLE, pour une note qui ne baisse jamais quand ce qu'elle
// lit monte (« Dégâts réels », `ValidationTypee.bornesDeNote`).
//
// La note d'une paire `(ga, gb)` se majore par `D(x)`, où chaque coordonnée
// `x_d = cst_d + a_d[ga] + b_d[gb]` majore une grandeur que la note lit (un
// total de stat, un nombre d'activations d'un set), et où `D` est croissante
// en chacune. `D` coûte une note entière : elle se calcule une fois sur une
// grille, et une paire lit la valeur au point de grille qui domine ses
// coordonnées. Par la croissance de `D`, cette valeur majore sa note.
//
// La table ne suppose pas la croissance : elle la contrôle sur la grille, le
// long de chaque axe, et se refuse (`null`) à la première baisse.
//
// Voir docs/03-developpeur/optimizer/moteur/noyau-appariement.md § Une borne par table.

import { seuilDeProduit } from './seuilDeNote';

/** Une coordonnée additive de la borne : `x = cst + a[ga] + b[gb]`. */
export interface AxeDeMajorant {
  cst: number;
  a: Float64Array;
  b: Float64Array;
  /**
   * `D` lit la partie entière de la coordonnée, au plus `plafond` (un nombre
   * d'activations) ; sans ce champ, la coordonnée elle-même.
   */
  entier?: { plafond: number };
}

/** Nombre de notes calculées pour une table, au plus : son coût de construction. */
export const BUDGET_TABLE = 250_000;

/** Le budget d'une table suit la taille de l'espace : tant de notes par demi-build, et au moins `BUDGET_TABLE_AU_MOINS`. */
const NOTES_PAR_DEMI_BUILD = 2;
const BUDGET_TABLE_AU_MOINS = 4096;

/**
 * Le budget de la table d'un espace de `nA` et `nB` demi-builds : une table
 * ne sert qu'à écarter des paires, elle ne doit pas coûter plus que le petit
 * espace qu'elle borne.
 */
export function budgetDeTable(nA: number, nB: number): number {
  return Math.min(BUDGET_TABLE, Math.max(BUDGET_TABLE_AU_MOINS, NOTES_PAR_DEMI_BUILD * (nA + nB)));
}

/**
 * Le budget d'une table dont la clé ne sert qu'à ranger le parcours
 * (`ValidationTypee.clesDeParcours`) : elle n'écarte aucune paire, sa finesse
 * ne change que l'ordre.
 */
export const BUDGET_DE_PARCOURS = 4096;

/** Baisse relative tolérée entre deux points voisins de la grille : l'arrondi d'un calcul croissant. */
const TOLERANCE_BAISSE = 1e-12;

/** Marge ajoutée à une coordonnée de grille avant son arrondi : elle couvre l'arrondi des sommes flottantes. */
export const MARGE_GRILLE = 1e-6;

/** Points où un axe continu est sondé seul, avant la grille. */
const SONDES_PAR_AXE = 33;

/** Variation en logarithme attribuée à un axe dont le bas de la plage annule la note. */
const VARIATION_AU_PLUS = 20;

/** Le pas de `ln D` le plus fin d'une grille : en dessous, un axe ne sépare plus rien. */
const PAS_AU_PLUS_FIN = 1e-7;

/** Une clé de ligne ancrée à un seuil vaut jusqu'à ce facteur au-dessus de lui. */
export const PAS_DE_REANCRAGE = 1.1;

/** Marge ajoutée au plafond d'une clé, en logarithme : l'arrondi du logarithme du haut de sa plage. */
const MARGE_PLAFOND = 1e-6;

/** Portée, en points de grille, de la pente prise autour de l'ancre d'une clé ; quatre fois plus pour la pente large. */
const PORTEE_DE_PENTE = 2;

/** Paires tirées pour comparer les pentes candidates d'une clé. */
const PAIRES_SONDEES = 16_384;

const vue32 = new Float32Array(1);
const bits32 = new Uint32Array(vue32.buffer);

/** Le plus petit flottant simple précision qui vaut au moins `x` (fini). */
export function arrondiSup32(x: number): number {
  vue32[0] = x;
  if (vue32[0] >= x) return vue32[0];
  // L'arrondi au plus proche est tombé dessous : le flottant suivant.
  if (vue32[0] > 0) bits32[0]++;
  else if (vue32[0] < 0) bits32[0]--;
  else bits32[0] = 1;
  return vue32[0];
}

function etendue(t: Float64Array): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (let g = 0; g < t.length; g++) {
    if (t[g] < lo) lo = t[g];
    if (t[g] > hi) hi = t[g];
  }
  return [lo, hi];
}

/**
 * La table d'une borne : `D` aux points d'une grille des axes le long
 * desquels elle varie, les autres tenus à leur plus haut.
 *
 * Pour la paire `(ga, gb)`, l'indice de l'axe `k` se lit de
 * `u = uA[ga·n + k] + uB[gb·n + k] + MARGE_GRILLE` : `ceil(u)` (axe continu,
 * le point de grille au-dessus) ou `floor(u)` (axe entier, la valeur que `D`
 * lit), ramené dans `[0, points[k] − 1]`. La note de la paire ne dépasse pas
 * `valeurs[Σ indice_k · sauts[k]]`.
 */
export class TableDeMajorants {
  /** Nombre d'axes de la table. */
  readonly n: number;
  /** Les axes de la table : leurs rangs parmi ceux reçus à la construction. */
  readonly axes: Int32Array;
  readonly points: Int32Array;
  readonly sauts: Int32Array;
  /** 1 : axe entier (`floor`) ; 0 : axe continu (`ceil`). */
  readonly entier: Uint8Array;
  /** `D` aux points de la grille, croissante le long de chaque axe. */
  readonly valeurs: Float64Array;
  /** Coordonnées en unités de grille, `n` par demi-build ; celles de B arrondies vers le haut en simple précision. */
  readonly uA: Float64Array;
  readonly uB: Float32Array;
  private readonly nA: number;
  private readonly nB: number;
  private logs: Float64Array | null = null;
  /** Les pentes de la dernière clé rendue : un candidat de la suivante. */
  private pentes: Float64Array | null = null;
  private sondes: Float64Array | null = null;

  constructor(e: { axes: Int32Array; points: Int32Array; entier: Uint8Array; valeurs: Float64Array; uA: Float64Array; uB: Float32Array; nA: number; nB: number }) {
    this.n = e.points.length;
    this.axes = e.axes;
    this.points = e.points;
    this.entier = e.entier;
    this.valeurs = e.valeurs;
    this.uA = e.uA;
    this.uB = e.uB;
    this.nA = e.nA;
    this.nB = e.nB;
    this.sauts = new Int32Array(this.n);
    let saut = 1;
    for (let k = this.n - 1; k >= 0; k--) {
      this.sauts[k] = saut;
      saut *= this.points[k];
    }
  }

  /** L'indice de la cellule de la paire `(ga, gb)`. */
  cellule(ga: number, gb: number): number {
    const { n, uA, uB, points, sauts, entier } = this;
    let c = 0;
    for (let k = 0; k < n; k++) {
      const u = uA[ga * n + k] + uB[gb * n + k] + MARGE_GRILLE;
      let i = entier[k] ? Math.floor(u) : Math.ceil(u);
      if (i < 0) i = 0;
      else if (i >= points[k]) i = points[k] - 1;
      c += i * sauts[k];
    }
    return c;
  }

  /** La borne de la note de la paire `(ga, gb)`. */
  borne(ga: number, gb: number): number {
    return this.valeurs[this.cellule(ga, gb)];
  }

  /**
   * Une clé de ligne en logarithme, ancrée à `seuil` : pour tout seuil `s` de
   * `[seuil, seuil · PAS_DE_REANCRAGE]`, une paire dont la borne dépasse `s`
   * a `a[ga] + b[gb] > ln(s)`, à la marge de `seuilDeLigne` près. Ancrée à un
   * seuil nul ou négatif, elle vaut à tout seuil (`cleARefaire`).
   *
   * La clé est affine en les coordonnées de grille : des pentes `α_k ≥ 0` par
   * axe et une constante `β`. Elle n'a à majorer `ln(valeurs)` que sur les
   * cellules au-dessus du seuil d'ancrage, et seulement jusqu'au logarithme du
   * plus haut seuil de sa plage : `β` est le plus grand écart
   * `min(ln(valeurs), plafond) − Σ α_k · indice_k` de ces cellules. Sous le
   * seuil, la clé n'a rien à tenir : un palier de la note ne la relâche pas.
   *
   * Toute pente positive est valable. Plusieurs sont essayées autour de
   * l'ancre, la première cellule au-dessus du seuil sur le rayon qui va de la
   * moyenne des paires au coin le plus haut : les pentes de `ln(valeurs)` à
   * deux portées, la corde vers le haut de chaque axe, chaque axe seul, et
   * celles de la clé précédente. Celle qui laisse passer le moins de paires
   * d'un échantillon fixe est gardée. L'indice d'un axe continu dépasse la
   * coordonnée d'au plus un pas : la marge le couvre.
   */
  cle(seuil: number): { a: Float64Array; b: Float64Array } {
    const { n, points, sauts, entier, valeurs, uA, uB, nA, nB } = this;
    const taille = valeurs.length;
    const logs = (this.logs ??= Float64Array.from(valeurs, (v) => (v > 0 ? Math.log(v) : -Infinity)));
    const a = new Float64Array(nA);
    const b = new Float64Array(nB);
    const ancree = seuil > 0;
    const limite = ancree ? Math.max(0, seuilDeProduit(seuil)) : 0;
    // Aucune cellule au-dessus du seuil (le coin haut porte la plus grande valeur) : la clé est cette valeur.
    if (!(valeurs[taille - 1] > limite)) {
      a.fill(logs[taille - 1]);
      return { a, b };
    }
    const plafond = ancree ? Math.log(seuil * PAS_DE_REANCRAGE) + MARGE_PLAFOND : Infinity;
    const logSeuil = ancree ? Math.log(seuil) : -Infinity;
    // L'ancre : le long du rayon, la première cellule au-dessus du seuil (le coin haut l'est).
    const moyenne = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      let sa = 0, sb = 0;
      for (let g = 0; g < nA; g++) sa += uA[g * n + k];
      for (let g = 0; g < nB; g++) sb += uB[g * n + k];
      moyenne[k] = sa / nA + sb / nB;
    }
    const indices = new Int32Array(n);
    let ancre = taille - 1;
    for (let pas = 0; pas <= 500; pas++) {
      let c = 0;
      for (let k = 0; k < n; k++) {
        const u = moyenne[k] + (pas / 500) * (points[k] - 1 - moyenne[k]);
        const i = Math.min(points[k] - 1, Math.max(0, entier[k] ? Math.floor(u) : Math.ceil(u)));
        c += i * sauts[k];
      }
      if (valeurs[c] > limite) {
        ancre = c;
        break;
      }
    }
    for (let k = 0, r = ancre; k < n; k++) {
      indices[k] = Math.floor(r / sauts[k]);
      r -= indices[k] * sauts[k];
    }
    // La pente d'un axe entre deux cellules de sa ligne, de part et d'autre de l'ancre, jamais négative.
    const pente = (k: number, bas: number, haut: number): number => {
      if (bas + haut === 0) return 0;
      const p = (logs[ancre + haut * sauts[k]] - logs[ancre - bas * sauts[k]]) / (bas + haut);
      return p > 0 && Number.isFinite(p) ? p : 0;
    };
    const autour = (portee: number) => Float64Array.from(indices, (i, k) => {
      const p = entier[k] ? 1 : portee;
      return pente(k, Math.min(i, p), Math.min(points[k] - 1 - i, p));
    });
    const locales = autour(PORTEE_DE_PENTE);
    const candidats: Float64Array[] = [locales, autour(4 * PORTEE_DE_PENTE), Float64Array.from(indices, (i, k) => pente(k, 0, points[k] - 1 - i))];
    if (this.pentes) candidats.push(this.pentes);
    for (let k = 0; k < n; k++) {
      const seul = new Float64Array(n);
      seul[k] = Math.max(1, locales[k]);
      candidats.push(seul);
    }
    // La constante de chaque candidat, sur les cellules au-dessus du seuil.
    const nc = candidats.length;
    const betas = new Float64Array(nc).fill(-Infinity);
    indices.fill(0);
    for (let c = 0; c < taille; c++) {
      if (valeurs[c] > limite) {
        const v = logs[c] < plafond ? logs[c] : plafond;
        for (let q = 0; q < nc; q++) {
          const alpha = candidats[q];
          let lin = 0;
          for (let k = 0; k < n; k++) lin += alpha[k] * indices[k];
          if (v - lin > betas[q]) betas[q] = v - lin;
        }
      }
      for (let k = n - 1; k >= 0; k--) {
        if (++indices[k] < points[k]) break;
        indices[k] = 0;
      }
    }
    // Le candidat qui laisse passer le moins de paires de l'échantillon ; à égalité, le premier.
    const sondes = this.pairesSondees();
    let choisi = 0, auMoins = Infinity;
    for (let q = 0; q < nc && n > 0; q++) {
      const alpha = candidats[q];
      const reste = logSeuil - betas[q];
      let passent = 0;
      for (let j = 0; j < sondes.length; j += n) {
        let lin = 0;
        for (let k = 0; k < n; k++) lin += alpha[k] * sondes[j + k];
        if (lin > reste) passent++;
      }
      if (passent < auMoins) {
        auMoins = passent;
        choisi = q;
      }
    }
    const alpha = this.pentes = candidats[choisi];
    let marge = 0;
    for (let k = 0; k < n; k++) marge += alpha[k] * (entier[k] ? MARGE_GRILLE : 1 + 2 * MARGE_GRILLE);
    for (let g = 0; g < nA; g++) {
      let s = betas[choisi] + marge;
      for (let k = 0; k < n; k++) s += alpha[k] * uA[g * n + k];
      a[g] = s;
    }
    for (let g = 0; g < nB; g++) {
      let s = 0;
      for (let k = 0; k < n; k++) s += alpha[k] * uB[g * n + k];
      b[g] = s;
    }
    return { a, b };
  }

  /**
   * Les coordonnées de grille, marge de la clé comprise, d'un échantillon de
   * paires : toujours les mêmes, réparties sur tous les demi-builds.
   */
  private pairesSondees(): Float64Array {
    if (this.sondes) return this.sondes;
    const { n, uA, uB, nA, nB, entier } = this;
    const m = Math.min(PAIRES_SONDEES, nA * nB);
    const sondes = new Float64Array(m * n);
    for (let j = 0; j < m; j++) {
      // Suite de Kronecker à deux dimensions (nombre plastique) : des paires étalées sur A et sur B.
      const ga = Math.min(nA - 1, Math.floor((((j + 0.5) * 0.7548776662466927) % 1) * nA));
      const gb = Math.min(nB - 1, Math.floor((((j + 0.5) * 0.5698402909980532) % 1) * nB));
      for (let k = 0; k < n; k++) sondes[j * n + k] = uA[ga * n + k] + uB[gb * n + k] + (entier[k] ? MARGE_GRILLE : 1 + 2 * MARGE_GRILLE);
    }
    return this.sondes = sondes;
  }
}

/**
 * Vrai quand une clé ancrée à `ancrage` (`TableDeMajorants.cle`) est à
 * refaire au seuil `seuil` : il est sorti de la plage où elle vaut, ou elle
 * était ancrée à un seuil qui n'écartait rien.
 */
export function cleARefaire(ancrage: number, seuil: number): boolean {
  return ancrage > 0 ? !(seuil >= ancrage && seuil <= ancrage * PAS_DE_REANCRAGE) : seuil > 0;
}

/**
 * `D` le long de l'axe `d` seul, du bas au haut de sa plage, les autres
 * coordonnées tenues à celles de `x` (qui garde la dernière valeur posée) :
 * sa valeur au bas de la plage, ou `null` si elle baisse ou manque en chemin.
 */
function sonder(D: (x: Float64Array) => number, x: Float64Array, d: number, lo: number, hi: number, entier: boolean): number | null {
  const n = entier ? hi - lo + 1 : SONDES_PAR_AXE;
  let bas = 0, plusHaut = -Infinity;
  for (let i = 0; i < n; i++) {
    x[d] = i === n - 1 ? hi : lo + (i * (hi - lo)) / (n - 1);
    const v = D(x);
    if (!(v >= 0) || !Number.isFinite(v) || plusHaut - v > TOLERANCE_BAISSE * plusHaut) return null;
    if (i === 0) bas = v;
    if (v > plusHaut) plusHaut = v;
  }
  return bas;
}

/**
 * La table de la borne `D(x)` pour ces axes, ou `null` : aucun demi-build,
 * `D` non finie ou nulle au plus haut, ou une baisse de `D` vue le long d'un
 * axe, sur la grille ou en le sondant seul (la borne ne vaut alors rien, la
 * recherche continue sans saut).
 *
 * `D` reçoit une valeur par axe, dans l'ordre de `axes` : la coordonnée d'un
 * axe continu, la partie entière plafonnée d'un axe entier. Les axes le long
 * desquels elle ne varie pas, du plus bas au plus haut de leur plage, sont
 * tenus à leur plus haut ; les autres se partagent `budget` points
 * (`budgetDeTable` par défaut), chacun selon sa part de la variation de `ln D`.
 * Un axe dont toute la variation tient dans le pas commun de la grille est
 * tenu lui aussi à son plus haut, le moins variable d'abord, comme tant que
 * la plus petite table dépasse le budget : la table garde les axes qui
 * séparent le plus, et aucun budget ne la refuse.
 */
export function construireTableDeMajorants(axes: readonly AxeDeMajorant[], D: (x: Float64Array) => number, budget?: number): TableDeMajorants | null {
  const N = axes.length;
  const nA = axes[0]?.a.length ?? 0;
  const nB = axes[0]?.b.length ?? 0;
  if (nA === 0 || nB === 0) return null;
  budget ??= budgetDeTable(nA, nB);
  // La plage de chaque axe, en valeurs lues par `D`.
  const lo = new Float64Array(N);
  const hi = new Float64Array(N);
  const minB = new Float64Array(N);
  for (let d = 0; d < N; d++) {
    const axe = axes[d];
    if (axe.a.length !== nA || axe.b.length !== nB) throw new Error('Table de majorants : axes de longueurs différentes');
    const [a0, a1] = etendue(axe.a);
    const [b0, b1] = etendue(axe.b);
    lo[d] = axe.cst + a0 + b0;
    hi[d] = axe.cst + a1 + b1;
    minB[d] = b0;
    if (!Number.isFinite(lo[d]) || !Number.isFinite(hi[d])) return null;
    if (axe.entier) {
      lo[d] = Math.min(axe.entier.plafond, Math.floor(lo[d] + MARGE_GRILLE));
      hi[d] = Math.min(axe.entier.plafond, Math.floor(hi[d] + MARGE_GRILLE));
    }
  }
  const x = Float64Array.from(hi);
  const sommet = D(x);
  if (!(sommet > 0) || !Number.isFinite(sommet)) return null;
  // Chaque axe sondé seul, les autres à leur plus haut puis à leur plus bas :
  // la grille peut n'avoir que deux points sur un axe, la sonde en voit le milieu.
  const auBas = Float64Array.from(lo);
  const retenus: number[] = [];
  const variation: number[] = [];
  for (let d = 0; d < N; d++) {
    if (!(hi[d] > lo[d])) continue;
    const bas = sonder(D, x, d, lo[d], hi[d], axes[d].entier !== undefined);
    x[d] = hi[d];
    const basDuBas = sonder(D, auBas, d, lo[d], hi[d], axes[d].entier !== undefined);
    auBas[d] = lo[d];
    if (bas === null || basDuBas === null) return null;
    retenus.push(d);
    variation.push(bas > 0 ? Math.min(VARIATION_AU_PLUS, Math.log(sommet / bas)) : VARIATION_AU_PLUS);
  }
  // Le pas commun `eps` de `ln D` : le plus fin qui tienne dans le budget, ou le plus large si
  // aucun n'y tient. Un axe dont toute la variation tient dans ce pas n'aurait que deux points,
  // pour sa part entière du budget, et ne séparerait presque rien : il est tenu à son plus haut,
  // le moins variable d'abord, et le pas se recalcule. Au pas le plus large, toute variation y
  // tient : une table qui dépasse le budget perd ainsi ses axes un à un, jusqu'à y entrer.
  const pointsPour = (eps: number): number[] => retenus.map((d, k) => (axes[d].entier ? hi[d] - lo[d] + 1 : Math.max(2, Math.ceil(variation[k] / eps) + 1)));
  const taillePour = (eps: number) => pointsPour(eps).reduce((p, v) => p * v, 1);
  let eps: number;
  for (;;) {
    let fin = PAS_AU_PLUS_FIN, large = VARIATION_AU_PLUS;
    for (let i = 0; i < 60 && taillePour(fin) > budget; i++) {
      const milieu = Math.sqrt(fin * large);
      if (taillePour(milieu) > budget) fin = milieu;
      else large = milieu;
    }
    eps = taillePour(fin) > budget ? large : fin;
    let moindre = -1;
    for (let k = 0; k < retenus.length; k++) {
      if (variation[k] <= eps && (moindre < 0 || variation[k] < variation[moindre])) moindre = k;
    }
    if (moindre < 0) break;
    retenus.splice(moindre, 1);
    variation.splice(moindre, 1);
  }
  const n = retenus.length;
  const entier = Uint8Array.from(retenus, (d) => (axes[d].entier ? 1 : 0));
  const points = Int32Array.from(pointsPour(eps));
  const pas = retenus.map((d, k) => (entier[k] ? 1 : (hi[d] - lo[d]) / (points[k] - 1)));
  const taille = points.reduce((p, v) => p * v, 1);
  const valeurs = new Float64Array(taille);
  const indices = new Int32Array(n);
  for (let c = 0; c < taille; c++) {
    for (let k = 0; k < n; k++) {
      const d = retenus[k];
      x[d] = indices[k] === points[k] - 1 ? hi[d] : lo[d] + indices[k] * pas[k];
    }
    const v = D(x);
    if (!(v >= 0) || !Number.isFinite(v)) return null;
    valeurs[c] = v;
    for (let k = n - 1; k >= 0; k--) {
      if (++indices[k] < points[k]) break;
      indices[k] = 0;
    }
  }
  // Le contrôle de la croissance, axe par axe, sur les valeurs calculées ; puis un écart
  // d'arrondi est ramené au voisin du dessous (un maximum courant garde la croissance des autres axes).
  for (const corriger of [false, true]) {
    let saut = 1;
    for (let k = n - 1; k >= 0; k--) {
      for (let c = 0; c + saut < taille; c++) {
        if (Math.floor(c / saut) % points[k] === points[k] - 1) continue;
        const dessous = valeurs[c];
        if (!(valeurs[c + saut] < dessous)) continue;
        if (corriger) valeurs[c + saut] = dessous;
        else if (dessous - valeurs[c + saut] > TOLERANCE_BAISSE * dessous) return null;
      }
      saut *= points[k];
    }
  }
  // Les coordonnées de chaque demi-build, en unités de grille.
  const uA = new Float64Array(nA * n);
  const uB = new Float32Array(nB * n);
  for (let k = 0; k < n; k++) {
    const d = retenus[k];
    const axe = axes[d];
    // Axe continu : `(x − lo) / pas`, le bas de la plage de B compté du côté de A. Axe entier : `x − lo`.
    const origine = entier[k] ? lo[d] : lo[d] - minB[d];
    for (let g = 0; g < nA; g++) uA[g * n + k] = (axe.cst + axe.a[g] - origine) / pas[k];
    for (let g = 0; g < nB; g++) uB[g * n + k] = arrondiSup32((axe.b[g] - (entier[k] ? 0 : minB[d])) / pas[k]);
  }
  return new TableDeMajorants({ axes: Int32Array.from(retenus), points, entier, valeurs, uA, uB, nA, nB });
}
