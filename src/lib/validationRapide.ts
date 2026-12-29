// La validation exacte des paires qui passent `quickOk`, sur tableaux
// typés : celle de l'appariement de production (`Collecteur.validerTypee`,
// appariementRapide.ts), séquentiel et parallèle, dès que son contrat tient ;
// sinon la référence, `Collecteur.valider`, copie du bloc de `pairBuckets`
// (runeBuildOptim.ts). Voir docs/03-developpeur/optimizer/moteur/noyau-appariement.md.
//
// Ce que `pairBuckets` fait après `quickOk`, et ce que ce module en garde :
//
// 1. **Sets réels** : `activeSets` sur les six runes, puis `missingSets`. Ici :
//    les six indices de set, un compte par set, `floor(n / pièces)`
//    activations, le joker qui complète le SEUL set incomplet s'il ne lui
//    manque qu'une pièce (`jokers ≥ missing`, `jokers` plafonné à 1), puis la
//    multiplicité de chaque set demandé — la même règle, écrite sur des
//    comptes. L'ordre de `activeSets` (4 pièces d'abord) ne sert qu'à l'ordre
//    des additions de bonus : sommes d'entiers, ordre indifférent.
// 2. **Stats** (`computeStats`) : `base + ceil(base × Σ% / 100) + Σplat` pour
//    PV/ATQ/DEF, `base + Σplat` sinon. Σ% et Σplat sont des sommes
//    d'ENTIERS (lignes de rune, principale d'artéfact, principale de relique,
//    bonus de set dont le `ceil(base × 25 / 100)` de Swift par activation) :
//    exactes en Float64 dans n'importe quel ordre, donc égales à celles de
//    `computeStats` au bit près, et l'expression finale est recopiée
//    OPÉRANDE PAR OPÉRANDE. D'où le contrat (`motif`) : toute valeur sommée
//    est entière et bornée, sinon ce module refuse et le chemin de
//    référence (`Collecteur.valider`, copie de `pairBuckets`) est pris.
// 3. **Test conjoint** : les tentatives de `pairBuckets` dans le même ordre,
//    un apport de `artPossibles` (ou la paire figée) × une fiche — en mode
//    `recherche`, une par relique représentative (`fichesDuTestConjoint`),
//    sa principale ajoutée à Σ% avant le `ceil` de sa stat ; sinon la fiche
//    du build —, auras RES/PRE propres (activations Tolerance/Accuracy du
//    point 1) : `actual` recalculé par la MÊME suite d'opérations que
//    `totalCondition(total + décalage)`, dans le même ordre.
// 4. Les `StatRow` ne se construisent qu'à l'adaptation objet ou quand le
//    quasi-succès s'améliore (`lignes`), avec les libellés, suffixes et
//    l'ordre des lignes LUS sur `computeStats` lui-même (sonde sans rune) ;
//    `effTotal` est la même somme gauche-droite que `runes.reduce` (préfixe
//    des trois runes de A, puis les trois de B une à une).

import { RuneDetail } from '../types';
import { ARTIFACT_MAIN, INTANGIBLE_SET, RELIC_MAIN, RUNE_EFFECT, SET_STAT_BONUS, StatKey, runeEfficiency, runeScore, setPieces } from './effects';
import { StatRow, computeStats } from './stats';
import { NoteHorsRecherche, Objective, PreparedSearch, StatShortfall, objectiveScore } from './runeBuildOptim';
import { ColonnesCandidats, GabaritCandidat, ajouterValeursCandidat } from './candidatsCompacts';
import { AUCUNE_AURA_PROPRE, AurasPropres, DEF_FACTOR_COEF, DEF_FACTOR_CONST, POINTS_RES_PRE_PAR_AURA, PreparationReglage, SetAura, nombreAura, pctPvEtDefDebutCombat } from './damage';
import { apportExclusive, facteurTenacite } from './relicExclusive';
import { AxeDeMajorant, BUDGET_DE_PARCOURS, TableDeMajorants, construireTableDeMajorants } from './tableDeMajorants';
import type { Avancer } from './progressionEspace';
import { PLAFONDS_EFFICIENCE, echelle, ratioDeLaRune, retenueDeLaStat, supplementDuPlafond, type PlafondEfficience } from './efficiencePlafonnee';
import type { OptimMetric } from './runeOptim';

/** Les huit stats, dans l'ordre des voies plates ; voies 8 à 10 : les % de PV, ATQ, DEF. */
const CLES: readonly StatKey[] = ['hp', 'atk', 'def', 'spd', 'cr', 'cd', 'res', 'acc'];
const NV = 11;
const voiePlate = (k: StatKey): number => CLES.indexOf(k);
const voiePct = (k: StatKey): number => (k === 'hp' ? 8 : k === 'atk' ? 9 : k === 'def' ? 10 : -1);
const estPct = (k: StatKey) => k === 'hp' || k === 'atk' || k === 'def';

/** Borne d'une valeur sommée : 6 runes × ~10 lignes restent loin de 2^31 par moitié, et de 2^53 au total. */
const BORNE_VALEUR = 2 ** 20;
const entierBorne = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= BORNE_VALEUR;

/** Indices de set réservés : 0 = clé vide (ignorée par `activeSets`), 1 = Intangible. */
const SET_IGNORE = 0;
const SET_JOKER = 1;

/** Une condition jugée par le test conjoint, dans l'ordre de `pairBuckets` : minimums puis maximums. */
export interface ConditionTypee {
  key: StatKey;
  kind: 'min' | 'max';
  /** Le seuil BRUT (`requested` du quasi-succès). */
  seuil: number;
  /** Indice dans `stats` (ordre des voies plates). */
  stat: number;
  /** `totalCondition` ajoute l'aura (RES/PRE, toggle actif). */
  aura: boolean;
  auraExterne: number;
  /** 'tolerance' pour RES, 'accuracy' pour PRE. */
  auraSet: number;
  /** `${key}-${kind}` : la clé du quasi-succès par condition. */
  cle: string;
}

/**
 * Une borne de la note de l'objectif lancé, pour toute paire que la
 * validation retient (`ValidationTypee.bornesDeNote`).
 *
 * - Sans `produit` : `note ≤ a[ga] + b[gb]`.
 * - Avec `produit` : `note ≤ (xA[ga] + xB[gb]) · (yA[ga] + yB[gb])`, les deux
 *   facteurs positifs ; `a` et `b` en sont la relaxation en une somme,
 *   `(xA + xB) · (yA + yB) ≤ ((a[ga] + b[gb]) / 2)²`.
 * - Avec `table` : `note ≤ table.borne(ga, gb)` ; `a` et `b` en sont une clé
 *   en logarithme, ancrée à un seuil (`TableDeMajorants.cle`) : tant que le
 *   seuil reste dans la plage de la clé (`cleARefaire`), une paire dont la
 *   borne le dépasse a `a[ga] + b[gb]` au-dessus de son logarithme.
 * - Avec `retenue` (« Plafonner l'efficience ») : `note ≤ a[ga] + b[gb]`
 *   moins la retenue que la paire subit au moins (`RetenueDesParts`).
 */
export interface BornesDeNote {
  a: Float64Array;
  b: Float64Array;
  retenue?: RetenueDesParts;
  produit?: { xA: Float64Array; yA: Float64Array; xB: Float64Array; yB: Float64Array };
  table?: TableDeMajorants;
}

/**
 * Un minorant de la retenue du plafond d'efficience d'une paire, en parts de
 * demi-build, sur `n` stats plafonnées :
 *
 *   retenue ≥ Σ_k max(0, min(eA + eB, rA + rB))
 *
 * où `e` est l'excès de la stat au-delà de son seuil et `r` ce que les runes
 * lui donnent dans la mesure, tous deux à l'échelle de la mesure. Côté A,
 * `a[2·(n·ga + k)]` est la part d'excès, et la case suivante la part des
 * runes ; de même pour B.
 */
export interface RetenueDesParts { n: number; a: Float64Array; b: Float64Array }

/** Les sets d'aura, dans l'ordre des axes de la borne de « Dégâts réels ». */
const SETS_AURA: readonly SetAura[] = ['fight', 'determination', 'enhance', 'accuracy', 'tolerance'];
const AURA_ACCURACY = SETS_AURA.indexOf('accuracy');
const AURA_TOLERANCE = SETS_AURA.indexOf('tolerance');

/** Le plus d'activations propres qu'un build de six runes donne à un set d'aura (deux pièces). */
const AURAS_AU_PLUS: AurasPropres = { fight: 3, determination: 3, enhance: 3, accuracy: 3, tolerance: 3 };

function plusGrand(t: Float64Array): number {
  let m = -Infinity;
  for (let g = 0; g < t.length; g++) if (t[g] > m) m = t[g];
  return m;
}

/**
 * La pente `λ` de la relaxation d'un produit en une somme : pour tout
 * `λ > 0`, `x·y ≤ ((λ·x + y/λ) / 2)²`, avec égalité quand `y/x = λ²`. Toute
 * pente est valable ; celle-ci est tangente au rapport des plus grands
 * facteurs, autour duquel se tiennent les meilleures notes. `null` : pas de
 * pente finie et positive.
 */
function penteDuProduit(xA: Float64Array, yA: Float64Array, xB: Float64Array, yB: Float64Array): number | null {
  const lambda = Math.sqrt((plusGrand(yA) + plusGrand(yB)) / (plusGrand(xA) + plusGrand(xB)));
  return lambda > 0 && Number.isFinite(lambda) ? lambda : null;
}

/** État local du collecteur, relu à chaque tentative ; les tampons restent partagés en lecture. */
export interface LimitesEcarts {
  readonly slotDe: Int32Array;
  readonly existe: Uint8Array;
  readonly meilleur: Float64Array;
  readonly distanceGlobale: () => number;
}

export class ValidationTypee {
  /** `null` si le contrat tient ; sinon pourquoi le chemin de référence est pris. */
  readonly motif: string | null;
  readonly conditions: ConditionTypee[] = [];
  /** Nombre d'apports jugés (`artPossibles`, ou la paire figée). */
  readonly nApports: number;
  /** Nombre de fiches jugées par apport : les reliques représentatives en mode `recherche`, 1 sinon. */
  readonly nFiches: number;

  private readonly nA: number;
  private readonly nB: number;
  /** Par demi-build : sommes des voies (`NV` par demi-build), indices de set (3), valeurs de rune pour `effTotal`. */
  private readonly sommeA: Int32Array;
  private readonly sommeB: Int32Array;
  private readonly setsA: Uint8Array;
  private readonly setsB: Uint8Array;
  /** A : `((0 + v0) + v1) + v2` ; B : `v3, v4, v5`. */
  private readonly effA: Float64Array;
  private readonly effB: Float64Array;
  private readonly idsA: Float64Array;
  private readonly idsB: Float64Array;
  private readonly metric: OptimMetric;
  /** « Plafonner l'efficience » de la recherche (`PreparedSearch.plafondEfficience`), `null` éteint. */
  private readonly plafond: PlafondEfficience | null;
  /** Les voies (`voiePlate`) de `PLAFONDS_EFFICIENCE` : des stats sans pourcentage, lues par `totalPlat`. */
  private readonly voiesPlafonnees: readonly number[] = PLAFONDS_EFFICIENCE.map(({ key }) => voiePlate(key));
  /**
   * `ratiosA[3·(3·g + r) + k]` : `ratioDeLaRune` de la rune `r` du demi-build
   * A `g` pour la k-ième stat de `PLAFONDS_EFFICIENCE` ; de même pour B.
   * Vides sans plafond.
   */
  private readonly ratiosA: Float64Array;
  private readonly ratiosB: Float64Array;

  /** La clé de chaque indice de set ('' et Intangible aux indices réservés). */
  private readonly clesDesSets: readonly string[];
  /** Par indice de set : pièces, voie de son bonus de fiche (−1 sans), valeur par activation. */
  private readonly pieces: Uint8Array;
  private readonly voieBonus: Int8Array;
  private readonly valeurBonus: Int32Array;
  /** Les sets demandés, avec leur multiplicité. */
  private readonly demandes: Int32Array;
  private readonly multiplicites: Int32Array;

  /** Voies fixes : principales d'artéfact (plat), principale de relique (%, hors mode `recherche`). */
  private readonly fixe = new Float64Array(NV);
  private readonly base = new Float64Array(8);
  /** `(apport[k] ?? 0) − (artFlatFige[k] ?? 0)`, par apport et condition. */
  private readonly decalage: Float64Array;
  /**
   * Par fiche (`fichesDuTestConjoint`) : la voie plate de la stat de sa
   * relique (0 à 2 ; −1 sans relique ou principale inconnue) et la valeur de
   * sa principale.
   */
  private readonly ficheVoie: Int8Array;
  private readonly ficheValeur: Float64Array;
  /** Par fiche : le total de la stat de sa relique pour la paire courante (calculé si une condition lit cette stat). */
  private readonly ficheTotal: Float64Array;
  /** Les stats lues par au moins une condition. */
  private readonly statsUtiles: Int32Array;
  /** L'ordre, les libellés et les suffixes des lignes de `computeStats`. */
  private readonly gabarit: { key: StatKey; label: string; suffix: string; i: number }[];

  // Tampons d'une paire.
  private readonly compte: Int8Array;
  private readonly activations: Int8Array;
  private readonly touches = new Int32Array(6);
  private readonly voiesSet = new Float64Array(NV);
  /** Total `computeStats` de chaque stat utile de la paire courante. */
  readonly total = new Float64Array(8);
  /** Activations Tolerance (RES) et Accuracy (PRE) propres de la paire courante. */
  private auraRes = 0;
  private auraAcc = 0;
  /**
   * Les indices des sets de `SETS_AURA` (−1 : absent du pool), dès qu'une
   * note exacte se calcule ici (`noteExacte`) ou que le plafond d'efficience
   * compte les auras propres ; `null` sinon.
   * `aurasDeLaPaire` tient alors leurs activations pour la paire courante.
   */
  private aurasSuivies: Int32Array | null = null;
  private readonly aurasDeLaPaire = new Int8Array(SETS_AURA.length);
  /** Les conditions en échec du dernier apport jugé (`ecarts`). */
  readonly echecs: Int32Array;
  readonly actuels: Float64Array;
  readonly manques: Float64Array;

  private ga = -1;
  private gb = -1;
  /** `effTotal` de la paire courante, `NaN` tant qu'il n'est pas lu. */
  private mesureDeLaPaire = NaN;
  private readonly totauxCollectes = new Float64Array(8);
  private gabaritsCollectes: GabaritCandidat[] | null = null;

  /**
   * `runesA[3·g + r]` : la rune `r` du demi-build A d'indice global `g` (ordre
   * des compartiments, comme `encoderCompartiments`) ; de même pour B.
   */
  constructor(prepared: PreparedSearch, runesA: readonly RuneDetail[], runesB: readonly RuneDetail[]) {
    this.nA = runesA.length / 3;
    this.nB = runesB.length / 3;
    const { base, artifacts, relic, relicRelache, requirement, minEntries, maxEntries, artPossibles, artFlatFige, metric } = prepared;
    this.motif = ValidationTypee.contrat(prepared, runesA, runesB);
    this.metric = metric;
    this.plafond = prepared.plafondEfficience;
    const ratios = (runes: readonly RuneDetail[]) => {
      if (!this.plafond) return new Float64Array(0);
      const out = new Float64Array(runes.length * PLAFONDS_EFFICIENCE.length);
      runes.forEach((r, n) => PLAFONDS_EFFICIENCE.forEach(({ code }, k) => { out[n * PLAFONDS_EFFICIENCE.length + k] = ratioDeLaRune(r, code, metric); }));
      return out;
    };
    this.ratiosA = ratios(runesA);
    this.ratiosB = ratios(runesB);

    // Sets : un indice par clé rencontrée (runes, puis demandes).
    const indice = new Map<string, number>();
    const cles: string[] = ['', INTANGIBLE_SET];
    const indiceDe = (key: string): number => {
      if (!key) return SET_IGNORE;
      if (key === INTANGIBLE_SET) return SET_JOKER;
      let i = indice.get(key);
      if (i === undefined) {
        i = cles.length;
        indice.set(key, i);
        cles.push(key);
      }
      return i;
    };
    // Une rune revient dans des centaines de demi-builds : chacune n'est vue
    // qu'une fois (même objet), dans l'ordre de première apparition, qui est
    // celui où les indices de set sont attribués.
    const vues = new Set<RuneDetail>();
    for (const runes of [runesA, runesB]) {
      for (const r of runes) {
        if (vues.has(r)) continue;
        vues.add(r);
        indiceDe(r.set);
      }
    }
    const parDemande = new Map<number, number>();
    for (const key of requirement.sets) {
      const i = indiceDe(key);
      parDemande.set(i, (parDemande.get(i) ?? 0) + 1);
    }
    const nSets = cles.length;
    this.clesDesSets = cles;
    if (this.plafond?.auras) this.suivreLesAuras();
    this.pieces = new Uint8Array(nSets);
    this.voieBonus = new Int8Array(nSets).fill(-1);
    this.valeurBonus = new Int32Array(nSets);
    for (let i = 2; i < nSets; i++) {
      const key = cles[i];
      this.pieces[i] = setPieces(key);
      // Même lecture que `computeStats` : `flat` d'abord, puis `pct`.
      const bonus = SET_STAT_BONUS[key];
      if (!bonus) continue;
      if (bonus.flat != null) {
        this.voieBonus[i] = voiePlate(bonus.stat);
        this.valeurBonus[i] = bonus.flat;
      } else if (bonus.pct != null) {
        if (estPct(bonus.stat)) {
          this.voieBonus[i] = voiePct(bonus.stat);
          this.valeurBonus[i] = bonus.pct;
        } else {
          this.voieBonus[i] = voiePlate(bonus.stat);
          this.valeurBonus[i] = Math.ceil((base[bonus.stat] * bonus.pct) / 100);
        }
      }
    }
    this.demandes = Int32Array.from(parDemande.keys());
    this.multiplicites = Int32Array.from(parDemande.values());
    this.compte = new Int8Array(nSets);
    this.activations = new Int8Array(nSets);
    const tolerance = indice.get('tolerance') ?? -1;
    const accuracy = indice.get('accuracy') ?? -1;

    // Voies fixes, comme les boucles `gear.artifacts` et `gear.relic` de `computeStats`.
    for (const a of artifacts) {
      const def = ARTIFACT_MAIN[a.main.code];
      if (def) this.fixe[voiePlate(def.stat)] += a.main.value;
    }
    const relique = relicRelache ? undefined : relic;
    if (relique) {
      const def = RELIC_MAIN[relique.main.code];
      if (def) this.fixe[voiePct(def.stat)] += relique.main.value;
    }
    CLES.forEach((k, i) => {
      this.base[i] = base[k];
    });

    // Conditions et apports.
    const aura = requirement.auraResPre;
    const condition = (key: StatKey, kind: 'min' | 'max', seuil: number): ConditionTypee => {
      const compte = (key === 'res' || key === 'acc') && !!aura?.compter;
      return {
        key, kind, seuil, stat: voiePlate(key),
        aura: compte, auraExterne: compte ? aura![key as 'res' | 'acc'] : 0,
        auraSet: key === 'res' ? tolerance : accuracy,
        cle: `${key}-${kind}`,
      };
    };
    for (const { k, min } of minEntries) this.conditions.push(condition(k, 'min', min));
    for (const { k, max } of maxEntries) this.conditions.push(condition(k, 'max', max));
    const apports = artPossibles.length > 0 ? artPossibles : [artFlatFige];
    this.nApports = apports.length;
    const E = this.conditions.length;
    this.decalage = new Float64Array(this.nApports * E);
    apports.forEach((apport, a) => {
      this.conditions.forEach((c, e) => {
        this.decalage[a * E + e] = (apport[c.key] ?? 0) - (artFlatFige[c.key] ?? 0);
      });
    });
    // Les fiches, dans l'ordre de `fichesDuTestConjoint`.
    const reps = relicRelache ? prepared.reliquesRepresentatives : null;
    this.nFiches = reps ? reps.length : 1;
    this.ficheVoie = reps ? Int8Array.from(reps, (r) => {
      const def = RELIC_MAIN[r.main.code];
      return def ? voiePlate(def.stat) : -1;
    }) : Int8Array.of(-1);
    this.ficheValeur = reps ? Float64Array.from(reps, (r) => r.main.value) : Float64Array.of(0);
    this.ficheTotal = new Float64Array(this.nFiches);
    this.statsUtiles = Int32Array.from(new Set(this.conditions.map((c) => c.stat)));
    this.echecs = new Int32Array(E);
    this.actuels = new Float64Array(E);
    this.manques = new Float64Array(E);

    // L'ordre et les libellés des lignes, lus sur `computeStats` lui-même.
    this.gabarit = computeStats({ base, runes: [], artifacts: [] }).map((r) => ({ key: r.key, label: r.label, suffix: r.suffix, i: voiePlate(r.key) }));

    // Demi-builds.
    const valeur = (r: RuneDetail) => (metric === 'eff' ? runeEfficiency(r) : runeScore(r));
    // Par rune distincte (même objet), lue une fois : ses lignes `(voie, valeur)`
    // dans l'ordre de lecture (principale, innée, sous-stats), son indice de set,
    // sa valeur. Chaque demi-build rejoue ensuite les mêmes additions, dans le
    // même ordre, que la lecture rune par rune.
    const parRune = new Map<RuneDetail, number>();
    const lignesRune: number[][] = [];
    const setRune: number[] = [];
    const valeurRune: number[] = [];
    const indexDe = (rune: RuneDetail): number => {
      const connu = parRune.get(rune);
      if (connu !== undefined) return connu;
      const lignes: number[] = [];
      const ligne = (code: number, value: number) => {
        const def = RUNE_EFFECT[code];
        if (!def) return;
        // Un % hors PV/ATQ/DEF n'entre dans aucun total de `computeStats` (voie −1 : ignoré).
        const voie = def.pct ? voiePct(def.stat) : voiePlate(def.stat);
        if (voie >= 0) lignes.push(voie, value);
      };
      ligne(rune.main.code, rune.main.value);
      if (rune.innate) ligne(rune.innate.code, rune.innate.value);
      for (const s of rune.subs) ligne(s.code, s.value);
      const k = lignesRune.length;
      lignesRune.push(lignes);
      setRune.push(indiceDe(rune.set));
      valeurRune.push(valeur(rune));
      parRune.set(rune, k);
      return k;
    };
    const encoder = (runes: readonly RuneDetail[], n: number, estA: boolean) => {
      const somme = new Int32Array(NV * n);
      const sets = new Uint8Array(3 * n);
      const eff = new Float64Array(estA ? n : 3 * n);
      const ids = new Float64Array(3 * n);
      if (this.motif) return { somme, sets, eff, ids };
      for (let g = 0; g < n; g++) {
        let pre = 0;
        for (let r = 0; r < 3; r++) {
          const rune = runes[3 * g + r];
          const k = indexDe(rune);
          const lignes = lignesRune[k];
          for (let l = 0; l < lignes.length; l += 2) somme[g * NV + lignes[l]] += lignes[l + 1];
          sets[3 * g + r] = setRune[k];
          ids[3 * g + r] = rune.id;
          if (estA) pre = pre + valeurRune[k];
          else eff[3 * g + r] = valeurRune[k];
        }
        if (estA) eff[g] = pre;
      }
      return { somme, sets, eff, ids };
    };
    const a = encoder(runesA, this.nA, true);
    const b = encoder(runesB, this.nB, false);
    this.sommeA = a.somme;
    this.setsA = a.sets;
    this.effA = a.eff;
    this.idsA = a.ids;
    this.sommeB = b.somme;
    this.setsB = b.sets;
    this.effB = b.eff;
    this.idsB = b.ids;
  }

  /** Le contrat numérique de la validation : valeurs entières, sommes bornées. */
  static contrat(prepared: PreparedSearch, runesA: readonly RuneDetail[], runesB: readonly RuneDetail[]): string | null {
    const { base, artifacts, relic, relicRelache } = prepared;
    for (const k of CLES) if (typeof base[k] !== 'number' || !Number.isFinite(base[k])) return `base ${k} non finie (${base[k]})`;
    for (const { k } of [...prepared.minEntries, ...prepared.maxEntries]) if (!CLES.includes(k)) return `condition sur une stat inconnue (${k})`;
    const verifierLigne = (code: number, value: number, ou: string): string | null =>
      RUNE_EFFECT[code] && !entierBorne(value) ? `${ou} : valeur non entière ou hors borne (${value})` : null;
    const ensembles = new Set<string>();
    // Une rune déjà jugée (même objet) l'est à l'identique : la première
    // occurrence en échec reste la première rune en échec, et le motif le même.
    const jugees = new Set<RuneDetail>();
    for (const runes of [runesA, runesB]) {
      if (runes.length % 3 !== 0) return 'demi-builds incomplets';
      for (const r of runes) {
        if (jugees.has(r)) continue;
        jugees.add(r);
        if (r.set) ensembles.add(r.set);
        const m = verifierLigne(r.main.code, r.main.value, `rune ${r.id}, principale`)
          ?? (r.innate ? verifierLigne(r.innate.code, r.innate.value, `rune ${r.id}, innée`) : null)
          ?? r.subs.reduce<string | null>((acc, s) => acc ?? verifierLigne(s.code, s.value, `rune ${r.id}, sous-stat`), null);
        if (m) return m;
      }
    }
    if (ensembles.size + prepared.requirement.sets.length > 250) return `trop de sets distincts (${ensembles.size})`;
    for (const a of artifacts) if (ARTIFACT_MAIN[a.main.code] && !entierBorne(a.main.value)) return `artéfact ${a.id} : principale non entière (${a.main.value})`;
    if (!relicRelache && relic && RELIC_MAIN[relic.main.code] && !entierBorne(relic.main.value)) return `relique ${relic.id} : principale non entière (${relic.main.value})`;
    if (relicRelache) {
      for (const r of prepared.reliquesRepresentatives) {
        if (RELIC_MAIN[r.main.code] && !entierBorne(r.main.value)) return `relique ${r.id} : principale non entière (${r.main.value})`;
      }
    }
    for (const key of ensembles) {
      const bonus = SET_STAT_BONUS[key];
      if (!bonus) continue;
      const v = bonus.flat != null ? bonus.flat : bonus.pct != null ? (estPct(bonus.stat) ? bonus.pct : Math.ceil((base[bonus.stat] * bonus.pct) / 100)) : 0;
      if (!entierBorne(v)) return `bonus du set ${key} non entier ou hors borne (${v})`;
    }
    return null;
  }

  /**
   * Sets réels de la paire `(ga, gb)`, puis, s'ils tiennent, les totaux de
   * `computeStats` des stats lues par une condition (`total`) et les
   * activations d'aura propres. Rend faux si un set demandé manque.
   */
  setsEtStats(ga: number, gb: number): boolean {
    this.ga = ga;
    this.gb = gb;
    this.mesureDeLaPaire = NaN;
    const { compte, activations, touches, pieces } = this;
    let nt = 0;
    let jokers = 0;
    for (let r = 0; r < 6; r++) {
      const s = r < 3 ? this.setsA[3 * ga + r] : this.setsB[3 * gb + r - 3];
      if (s === SET_IGNORE) continue;
      if (s === SET_JOKER) {
        jokers++;
        continue;
      }
      if (compte[s]++ === 0) touches[nt++] = s;
    }
    let partiels = 0;
    let partiel = -1;
    let manque = 0;
    for (let t = 0; t < nt; t++) {
      const s = touches[t];
      const n = compte[s];
      const req = pieces[s];
      const act = Math.floor(n / req);
      activations[s] = act;
      const reste = n - act * req;
      if (reste > 0) {
        partiels++;
        partiel = s;
        manque = req - reste;
      }
    }
    // Un seul joker compte ; il complète le seul set incomplet s'il ne lui manque qu'une pièce.
    if (jokers > 0 && partiels === 1 && manque <= 1) activations[partiel]++;
    let ok = true;
    for (let d = 0; d < this.demandes.length; d++) {
      if (activations[this.demandes[d]] < this.multiplicites[d]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const v = this.voiesSet;
      v.fill(0);
      for (let t = 0; t < nt; t++) {
        const s = touches[t];
        const vb = this.voieBonus[s];
        if (vb >= 0) v[vb] += activations[s] * this.valeurBonus[s];
      }
      this.auraRes = 0;
      this.auraAcc = 0;
      for (const c of this.conditions) {
        if (!c.aura || c.auraSet < 0) continue;
        if (c.key === 'res') this.auraRes = activations[c.auraSet];
        else this.auraAcc = activations[c.auraSet];
      }
      const suivies = this.aurasSuivies;
      if (suivies) {
        for (let k = 0; k < suivies.length; k++) this.aurasDeLaPaire[k] = suivies[k] >= 0 ? activations[suivies[k]] : 0;
      }
      const oa = ga * NV;
      const ob = gb * NV;
      for (let u = 0; u < this.statsUtiles.length; u++) {
        const i = this.statsUtiles[u];
        const b = this.base[i];
        const plat = this.sommeA[oa + i] + this.sommeB[ob + i] + this.fixe[i] + v[i];
        if (i < 3) {
          const p = 8 + i;
          const pct = this.sommeA[oa + p] + this.sommeB[ob + p] + this.fixe[p] + v[p];
          this.total[i] = b + Math.ceil((b * pct) / 100) + plat;
          // La stat de chaque relique représentative : sa principale entre
          // dans Σ% avant le `ceil`, comme dans `computeStats`.
          for (let f = 0; f < this.nFiches; f++) {
            if (this.ficheVoie[f] === i) this.ficheTotal[f] = b + Math.ceil((b * (pct + this.ficheValeur[f])) / 100) + plat;
          }
        } else {
          this.total[i] = b + plat;
        }
      }
    }
    for (let t = 0; t < nt; t++) {
      compte[touches[t]] = 0;
      activations[touches[t]] = 0;
    }
    return ok;
  }

  /**
   * Les conditions en échec de la paire courante pour la tentative (apport
   * `a`, fiche `f`), dans l'ordre de `pairBuckets` (`echecs`, `actuels`,
   * `manques`). Rend leur nombre (un préfixe suffit si les limites du
   * collecteur prouvent que le quasi-succès ne changera pas) ; 0 = le build
   * tient toutes ses conditions avec cet apport et cette fiche. La stat de la relique lit
   * `ficheTotal`, les autres `total`.
   */
  ecarts(a: number, f: number, limites?: LimitesEcarts): number {
    const E = this.conditions.length;
    const voie = this.ficheVoie[f];
    const distanceGlobale = limites ? limites.distanceGlobale() : Infinity;
    let distance = -Infinity;
    let n = 0;
    for (let e = 0; e < E; e++) {
      const c = this.conditions[e];
      let actual = (c.stat === voie ? this.ficheTotal[f] : this.total[c.stat]) + this.decalage[a * E + e];
      if (c.aura) actual = actual + c.auraExterne + POINTS_RES_PRE_PAR_AURA * (c.key === 'res' ? this.auraRes : this.auraAcc);
      if (c.kind === 'min' ? actual < c.seuil : actual > c.seuil) {
        this.echecs[n] = e;
        this.actuels[n] = actual;
        this.manques[n] = c.kind === 'min' ? c.seuil - actual : actual - c.seuil;
        n++;
        if (limites) {
          distance = Math.max(distance, this.manques[n - 1] / c.seuil);
          let parCondition = false;
          if (n === 1) {
            const slot = limites.slotDe[this.echecs[0]];
            parCondition = !limites.existe[slot] || this.manques[0] < limites.meilleur[slot];
          }
          // Sur ce préfixe, considererTypee rend sans écriture : aucune
          // amélioration par condition et maximum déjà atteint. Même repli
          // gauche-droite ; NaN interdit >=, même si une suite aurait un NaN.
          if (!parCondition && distance >= distanceGlobale) return n;
        }
      }
    }
    return n;
  }

  /** Les `StatShortfall` des `n` échecs du dernier `ecarts`, comme `pairBuckets` les construit. */
  manquesDe(n: number): StatShortfall[] {
    const out: StatShortfall[] = [];
    for (let i = 0; i < n; i++) {
      const c = this.conditions[this.echecs[i]];
      out.push({ key: c.key, kind: c.kind, requested: c.seuil, actual: this.actuels[i], shortfall: this.manques[i] });
    }
    return out;
  }

  /** Les six identifiants de la paire courante. */
  runeIds(): number[] {
    const a = 3 * this.ga;
    const b = 3 * this.gb;
    return [this.idsA[a], this.idsA[a + 1], this.idsA[a + 2], this.idsB[b], this.idsB[b + 1], this.idsB[b + 2]];
  }

  /**
   * Une borne de la note de l'objectif lancé (`noteDuLancement`,
   * classementCompact.ts) pour toute paire que la validation retient
   * (`BornesDeNote`), à l'arrondi des opérations flottantes près (quelques
   * unités de dernière position, que les marges de seuilDeNote.ts couvrent).
   * `null` : aucune borne pour cet objectif, ou contrat non tenu.
   *
   * - Efficience : la note est la somme des valeurs des six runes
   *   (`effTotal`) ; la borne est cette somme, sans perte. Sous « Plafonner
   *   l'efficience », elle perd aussi la retenue que la paire subit au moins
   *   (`retenueDesParts`).
   * - Vitesse : la note est la VIT de la fiche, `base + Σplat`
   *   (`totauxDeLaPaire`) ; la borne compte chaque bonus de set de VIT à son
   *   plus grand nombre d'activations (`activationsAuPlus`).
   * - PV effectifs : un produit de deux facteurs (`bornesPvEffectifs`), qui
   *   demande ce que la note lit hors de la recherche (`hors`).
   * - Dégâts réels : une table de la note sur les stats et les auras propres
   *   qu'elle lit (`bornesDegatsReels`), avec `hors` elle aussi ; sa clé de
   *   ligne est ancrée à `seuil`, le seuil de la sélection du moment.
   */
  bornesDeNote(objectif: Objective, hors?: NoteHorsRecherche, seuil = -Infinity): BornesDeNote | null {
    if (this.motif) return null;
    if (objectif === 'ehp') return hors ? this.bornesPvEffectifs(hors) : null;
    if (objectif === 'degats_reels') return hors ? this.bornesDegatsReels(hors, seuil) : null;
    if (objectif === 'efficience') {
      const b = new Float64Array(this.nB);
      for (let g = 0; g < this.nB; g++) b[g] = this.effB[3 * g] + this.effB[3 * g + 1] + this.effB[3 * g + 2];
      const retenue = this.retenueDesParts();
      return { a: this.effA, b, ...(retenue ? { retenue } : {}) };
    }
    if (objectif === 'vitesse') {
      const i = voiePlate('spd');
      let sets = 0;
      for (let s = 2; s < this.pieces.length; s++) {
        if (this.voieBonus[s] === i) sets += this.activationsAuPlus(s) * Math.max(0, this.valeurBonus[s]);
      }
      const fixe = this.base[i] + this.fixe[i] + sets;
      const a = new Float64Array(this.nA);
      const b = new Float64Array(this.nB);
      for (let g = 0; g < this.nA; g++) a[g] = fixe + this.sommeA[g * NV + i];
      for (let g = 0; g < this.nB; g++) b[g] = this.sommeB[g * NV + i];
      return { a, b };
    }
    return null;
  }

  /**
   * Le minorant de la retenue de plafond (`RetenueDesParts`), `null` sans
   * plafond, ou quand il ne retiendrait jamais rien.
   *
   * L'excès d'une paire est exact à deux choses près, comptées au moins : un
   * bonus de set et une aura propre ne comptent que pour les activations que
   * la recherche demande, ou que les trois runes d'un même demi-build
   * forment à elles seules. La retenue ne baisse jamais quand un total
   * monte : la compter sur moins d'activations la minore. Un bonus de set
   * négatif, que ce compte ne minore plus, retire le minorant.
   */
  private retenueDesParts(): RetenueDesParts | null {
    const plafond = this.plafond;
    if (!plafond) return null;
    const K = PLAFONDS_EFFICIENCE.length;
    const parts = PLAFONDS_EFFICIENCE.map(({ key, code, plafond: seuil }, k) => {
      const i = this.voiesPlafonnees[k];
      const points = Float64Array.from(this.pieces, (_, s) => (this.voieBonus[s] === i ? this.valeurBonus[s] : 0)
        + (key === 'cr' ? 0 : supplementDuPlafond(plafond, key, +(this.clesDesSets[s] === 'tolerance'), +(this.clesDesSets[s] === 'accuracy')) - supplementDuPlafond(plafond, key, 0, 0)));
      if (points.some((p) => p < 0)) return null;
      let cst = this.base[i] + this.fixe[i] + supplementDuPlafond(plafond, key, 0, 0) - seuil;
      for (let d = 0; d < this.demandes.length; d++) {
        cst += this.multiplicites[d] * points[this.demandes[d]];
        points[this.demandes[d]] = 0;
      }
      const cote = (n: number, somme: Int32Array, sets: Uint8Array, ratios: Float64Array, constante: number) => {
        const e = new Float64Array(n), r = new Float64Array(n);
        let auPlus = -Infinity;
        for (let g = 0; g < n; g++) {
          const s0 = sets[3 * g], s1 = sets[3 * g + 1], s2 = sets[3 * g + 2];
          // Trois runes ne forment à elles seules qu'un set de deux pièces.
          const forme = s0 === s1 || s0 === s2 ? s0 : s1 === s2 ? s1 : SET_IGNORE;
          const total = constante + somme[g * NV + i] + (this.pieces[forme] === 2 ? points[forme] : 0);
          if (total > auPlus) auPlus = total;
          e[g] = retenueDeLaStat(total, code, Infinity, this.metric);
          r[g] = echelle(ratios[3 * g * K + k] + ratios[(3 * g + 1) * K + k] + ratios[(3 * g + 2) * K + k], this.metric);
        }
        return { e, r, auPlus };
      };
      const a = cote(this.nA, this.sommeA, this.setsA, this.ratiosA, cst), b = cote(this.nB, this.sommeB, this.setsB, this.ratiosB, 0);
      return { a, b };
    });
    if (parts.includes(null)) return null;
    const utiles = parts.filter((p) => p !== null && p.a.auPlus + p.b.auPlus > 0) as NonNullable<(typeof parts)[number]>[];
    const n = utiles.length;
    if (n === 0) return null;
    const tresser = (cote: 'a' | 'b', nb: number) => {
      const out = new Float64Array(2 * n * nb);
      utiles.forEach((p, k) => {
        const { e, r } = p[cote];
        for (let g = 0; g < nb; g++) { out[2 * (n * g + k)] = e[g]; out[2 * (n * g + k) + 1] = r[g]; }
      });
      return out;
    };
    return { n, a: tresser('a', this.nA), b: tresser('b', this.nB) };
  }

  /**
   * Une clé par demi-build pour ranger le parcours d'une recherche au-delà du
   * plafond (tranchesDeNote.ts) : plus `a[ga] + b[gb]` est grand, plus la
   * note de la paire a des chances de l'être. Ce n'est pas une borne, et rien
   * ne s'écarte sur elle : un ordre moins bon ne coûte que du temps.
   *
   * - PV effectifs : la somme qui relâche le produit de sa borne.
   * - Dégâts réels : la clé sans ancrage d'une table de `BUDGET_DE_PARCOURS`
   *   cellules, qui ne coûte presque rien à construire.
   *
   * `null` pour Efficience et Vitesse, que le potentiel des compartiments
   * range déjà, et quand la borne de l'objectif est refusée.
   */
  clesDeParcours(objectif: Objective, hors?: NoteHorsRecherche, avancer?: Avancer): { a: Float64Array; b: Float64Array } | null {
    if (this.motif || !hors) return null;
    if (objectif === 'ehp') return this.bornesPvEffectifs(hors);
    if (objectif === 'degats_reels') return this.bornesDegatsReels(hors, -Infinity, BUDGET_DE_PARCOURS, avancer);
    return null;
  }

  /**
   * La note de l'objectif lancé pour des lignes et des auras propres données,
   * calculée comme `noteDuLancement` (classementCompact.ts) la calcule sans
   * résultat de file : même `objectiveScore`, même apport de la relique de la
   * fiche (`apportExclusive`), même réglage. `null` : cet objectif ne se note
   * pas ainsi (Efficience et Vitesse se lisent dans une colonne du bloc), ou
   * il manque ce que sa note lit hors de la recherche.
   */
  private noteur(objectif: Objective, hors: NoteHorsRecherche | undefined): ((stats: StatRow[], propres: AurasPropres) => number) | null {
    if (!hors) return null;
    const relique = hors.relique ?? undefined;
    const { setup, element } = hors.exclusive;
    if (objectif === 'ehp') {
      const externes = hors.damageSetup;
      return (stats, propres) => objectiveScore({ runeIds: [], stats, effTotal: 0 }, 'ehp', propres, undefined, apportExclusive(relique, stats, setup, propres, element), externes);
    }
    const degats = hors.degats;
    if (objectif !== 'degats_reels' || !degats) return null;
    const reglage = new PreparationReglage();
    return (stats, propres) =>
      objectiveScore({ runeIds: [], stats, effTotal: 0 }, 'degats_reels', propres, degats, apportExclusive(relique, stats, setup, propres, element), undefined, reglage);
  }

  /**
   * La note même de la paire courante (après un `setsEtStats` vrai) pour
   * l'objectif lancé, celle de `noteDuLancement` au bit près : mêmes lignes
   * (`lignes`), mêmes auras propres (les activations de `setsEtStats`), et le
   * calcul de `noteur`. Elle ne dépend d'aucune borne : un sort dont la borne
   * est refusée se note quand même. `null` : pas de note ici (`noteur`).
   */
  noteExacte(objectif: Objective, hors?: NoteHorsRecherche): (() => number) | null {
    if (this.motif) return null;
    const noter = this.noteur(objectif, hors);
    if (!noter) return null;
    this.suivreLesAuras();
    return () => {
      const p = this.aurasDeLaPaire;
      return noter(this.lignes(), { fight: p[0], determination: p[1], enhance: p[2], accuracy: p[3], tolerance: p[4] });
    };
  }

  /** « Plafonner l'efficience » s'applique : `effTotal` retient ce qui dépasse les plafonds. */
  get mesurePlafonnee(): boolean { return this.plafond !== null; }

  private suivreLesAuras(): void {
    this.aurasSuivies = Int32Array.from(SETS_AURA, (set) => this.clesDesSets.indexOf(set));
  }

  /**
   * Le plus d'activations du set `s` dans une paire que la validation
   * retient : celles que la recherche demande, plus ce que tiennent les
   * emplacements que les sets demandés laissent libres. Une activation occupe
   * toutes les pièces de son set, joker compris.
   */
  private activationsAuPlus(s: number): number {
    if (!(this.pieces[s] > 0)) return 0;
    let libres = 6;
    for (let d = 0; d < this.demandes.length; d++) libres -= this.multiplicites[d] * this.pieces[this.demandes[d]];
    return this.activationsDemandees(s) + Math.floor(Math.max(0, libres) / this.pieces[s]);
  }

  /** Les activations du set `s` que la recherche demande : toute paire retenue en a au moins autant. */
  private activationsDemandees(s: number): number {
    for (let d = 0; d < this.demandes.length; d++) if (this.demandes[d] === s) return this.multiplicites[d];
    return 0;
  }

  /**
   * Vrai si le nombre d'activations du set `s` change d'une paire retenue à
   * l'autre. Sinon il vaut `activationsAuPlus(s)` dans chacune : les sets
   * demandés ne laissent la place d'aucune activation de plus.
   */
  private activationsVariables(s: number): boolean {
    return this.activationsAuPlus(s) > this.activationsDemandees(s);
  }

  /** Les points que chaque activation du set `s` ajoute au total de la voie plate `i` ; un bonus en % se compte sur la base. */
  private pointsDuSet(s: number, i: number): number {
    if (this.voieBonus[s] === i) return this.valeurBonus[s];
    if (i < 3 && this.voieBonus[s] === 8 + i) return (this.base[i] * this.valeurBonus[s]) / 100;
    return 0;
  }

  /**
   * Un majorant du total `computeStats` de la stat de voie plate `i`, en trois
   * parts : `total ≤ cst + a[ga] + b[gb]` pour toute paire que la validation
   * retient. Le `ceil` du bonus en % compte pour un point.
   *
   * Le bonus d'un set dont le nombre d'activations ne change pas d'une paire
   * retenue à l'autre (`activationsVariables`) est une constante. Celui d'un
   * autre set se partage entre les pièces de son set :
   * `activations × valeur ≤ runes du set × valeur / pièces`, et le joker, qui
   * complète au plus un set, reçoit la plus grande part. Avec `setsAPart`,
   * ces sets-là ne sont pas comptés : l'appelant ajoute leurs activations
   * (`partsDActivations`) fois leurs points (`pointsDuSet`).
   *
   * `aura` : un set dont chaque activation vaut `points` de plus (aura propre
   * du build).
   */
  private partsDeStat(i: number, aura?: { set: string; points: number }, setsAPart = false): { cst: number; a: Float64Array; b: Float64Array } {
    const base = this.base[i];
    const p = i < 3 ? 8 + i : -1;
    const part = new Float64Array(this.pieces.length);
    let constants = 0;
    for (let s = 2; s < part.length; s++) {
      const auPlus = this.activationsAuPlus(s);
      if (auPlus === 0) continue;
      const valeur = (aura && this.clesDesSets[s] === aura.set ? aura.points : 0) + this.pointsDuSet(s, i);
      if (!this.activationsVariables(s)) {
        constants += auPlus * valeur;
        continue;
      }
      if (setsAPart) continue;
      part[s] = Math.max(0, valeur) / this.pieces[s];
      if (part[s] > part[SET_JOKER]) part[SET_JOKER] = part[s];
    }
    const cote = (somme: Int32Array, sets: Uint8Array, n: number): Float64Array => {
      const out = new Float64Array(n);
      for (let g = 0; g < n; g++) {
        const o = g * NV;
        out[g] = (p >= 0 ? (base * somme[o + p]) / 100 : 0) + somme[o + i] + part[sets[3 * g]] + part[sets[3 * g + 1]] + part[sets[3 * g + 2]];
      }
      return out;
    };
    const cst = base + this.fixe[i] + constants + (p >= 0 ? (base * this.fixe[p]) / 100 + 1 : 0);
    return { cst, a: cote(this.sommeA, this.setsA, this.nA), b: cote(this.sommeB, this.setsB, this.nB) };
  }

  /**
   * Vrai si rien ne retire rien à aucune stat : bases, voies fixes, bonus de
   * set et sommes de chaque demi-build, tous positifs. Chaque total vaut
   * alors au moins sa base, pour toute paire.
   */
  private contributionsPositives(): boolean {
    for (let i = 0; i < CLES.length; i++) if (!(this.base[i] >= 0)) return false;
    for (let v = 0; v < NV; v++) if (!(this.fixe[v] >= 0)) return false;
    for (let s = 2; s < this.pieces.length; s++) if (this.voieBonus[s] >= 0 && this.valeurBonus[s] < 0) return false;
    for (const somme of [this.sommeA, this.sommeB]) {
      for (let o = 0; o < somme.length; o++) if (somme[o] < 0) return false;
    }
    return true;
  }

  /**
   * Un majorant de l'apport de l'effet unique de la relique qui note
   * (`apportExclusive`), sous `contributionsPositives` : la fonction
   * elle-même, appelée sur les totaux et les auras propres au plus haut. Elle
   * est croissante en chacun : son assiette (`statsDebutCombat`) ajoute au
   * total un `ceil` croissant de l'aura, le nombre de tranches est un `floor`
   * de l'assiette, et chaque apport lui est proportionnel par un pourcentage
   * positif. Le même appel au plus bas (bases seules, aucune aura propre)
   * vérifie qu'aucun apport n'est négatif. `null` : pas de majorant.
   */
  private apportMajore(hors: NoteHorsRecherche): { hp: number; def: number; tenacite: number } | null {
    const relique = hors.relique ?? undefined;
    if (!relique?.unique) return { hp: 0, def: 0, tenacite: 1 };
    if (relique.unique.percent != null && !(relique.unique.percent >= 0)) return null;
    const lignes = (auPlusHaut: boolean): StatRow[] => this.gabarit.map(({ key, label, suffix, i }) => {
      const base = this.base[i];
      let total = base;
      if (auPlusHaut) {
        const parts = this.partsDeStat(i);
        total = parts.cst + plusGrand(parts.a) + plusGrand(parts.b);
      }
      return { key, label, base, bonus: total - base, total, suffix };
    });
    const { setup, element } = hors.exclusive;
    const bas = apportExclusive(relique, lignes(false), setup, AUCUNE_AURA_PROPRE, element);
    const haut = apportExclusive(relique, lignes(true), setup, AURAS_AU_PLUS, element);
    if (!(bas.hp >= 0 && bas.def >= 0 && bas.reductionPct >= 0 && haut.reductionPct < 100)) return null;
    return { hp: haut.hp, def: haut.def, tenacite: facteurTenacite(haut.reductionPct) };
  }

  /**
   * Un majorant du nombre d'activations du set d'indice `s` (`−1` : absent de
   * la recherche), en parts : `activations ≤ min(plafond, floor(cst + a[ga] +
   * b[gb]))` pour toute paire que la validation retient. Un demi-build compte
   * ses runes du set, plus une pour un Intangible (qui complète au plus un
   * set, d'une pièce), divisées par les pièces du set. Un set dont le nombre
   * d'activations ne change pas d'une paire à l'autre (`activationsVariables`)
   * est une constante.
   */
  private partsDActivations(s: number): AxeDeMajorant {
    const auPlus = s < 0 ? 0 : this.activationsAuPlus(s);
    const variable = s >= 0 && this.activationsVariables(s);
    const cote = (sets: Uint8Array, n: number): Float64Array => {
      const out = new Float64Array(n);
      if (!variable) return out;
      for (let g = 0; g < n; g++) {
        let runes = 0, joker = 0;
        for (let r = 0; r < 3; r++) {
          const v = sets[3 * g + r];
          if (v === s) runes++;
          else if (v === SET_JOKER) joker = 1;
        }
        out[g] = (runes + joker) / this.pieces[s];
      }
      return out;
    };
    return { cst: variable ? 0 : auPlus, a: cote(this.setsA, this.nA), b: cote(this.setsB, this.nB), entier: { plafond: auPlus } };
  }

  /**
   * La borne de la note « Dégâts réels » (`objectiveScore`,
   * `computeTotalDamage`) : une table (`TableDeMajorants`) de la note même,
   * calculée sur des majorants de ce que la paire lui donne à lire, l'apport
   * de l'effet unique de la relique compris (`apportExclusive` sur ces mêmes
   * majorants, croissante en chaque total et en chaque aura propre pour un
   * pourcentage positif).
   *
   * Ses axes : les huit totaux de stat hors des sets dont les activations
   * changent d'une paire à l'autre (`partsDeStat`), les activations de chaque
   * set d'aura propre, et celles de chacun de ces sets à bonus de stat
   * (`partsDActivations`), que la table ajoute au total de leur stat. Un
   * bonus de set compte ainsi par activation entière, jamais par pièce.
   *
   * Elle vaut parce que la note ne baisse jamais quand un total, un nombre
   * d'activations ou cet apport monte : la règle de jeu R, étendue aux huit
   * stats et aux auras propres, que le préfiltre de dominance des runes
   * suppose déjà. Le contrôle : `tests/monotonie-degats-corpus.test.ts` sur
   * chaque sort du corpus, et la table elle-même, qui se refuse à la première
   * baisse vue sur sa grille. Un sort en exception à la règle R n'arrive pas
   * ici (`NoteHorsRecherche.degats` vaut `null`).
   */
  private bornesDegatsReels(hors: NoteHorsRecherche, seuil: number, budget?: number, avancer?: Avancer): BornesDeNote | null {
    const noter = this.noteur('degats_reels', hors);
    if (!noter || this.nA === 0 || this.nB === 0) return null;
    const pourcentage = hors.relique?.unique?.percent;
    if (pourcentage != null && !(pourcentage >= 0)) return null;
    // Les sets à bonus de stat dont les activations changent d'une paire à l'autre : un axe chacun, hors des totaux.
    const sets: number[] = [];
    for (let s = 2; s < this.pieces.length; s++) if (this.voieBonus[s] >= 0 && this.activationsVariables(s)) sets.push(s);
    const voieDuSet = sets.map((s) => (this.voieBonus[s] >= 8 ? this.voieBonus[s] - 8 : this.voieBonus[s]));
    const pointsDuSet = sets.map((s, q) => this.pointsDuSet(s, voieDuSet[q]));
    const n = CLES.length;
    // Chaque axe lit tous les demi-builds ; la table et sa clé pèsent à peu près deux axes.
    const nAxes = n + SETS_AURA.length + sets.length;
    let axesFaits = 0;
    const compte = (axe: AxeDeMajorant) => { avancer?.(++axesFaits / (nAxes + 2)); return axe; };
    const axes: AxeDeMajorant[] = [
      ...CLES.map((_, i) => compte(this.partsDeStat(i, undefined, true))),
      ...SETS_AURA.map((set) => compte(this.partsDActivations(this.clesDesSets.indexOf(set)))),
      ...sets.map((s) => compte(this.partsDActivations(s))),
    ];
    const totaux = new Float64Array(n);
    const table = construireTableDeMajorants(axes, (x) => {
      for (let i = 0; i < n; i++) totaux[i] = x[i];
      for (let q = 0; q < sets.length; q++) totaux[voieDuSet[q]] += x[n + SETS_AURA.length + q] * pointsDuSet[q];
      const stats = this.gabarit.map(({ key, label, suffix, i }) => ({ key, label, base: this.base[i], bonus: totaux[i] - this.base[i], total: totaux[i], suffix }));
      return noter(stats, { fight: x[n], determination: x[n + 1], enhance: x[n + 2], accuracy: x[n + 3], tolerance: x[n + 4] });
    }, budget);
    if (!table) return null;
    return { ...table.cle(seuil), table };
  }

  /**
   * La borne de la note « PV effectifs » (`objectiveScore`, `pvEffectifs`) :
   *
   *   note = PV · (C + K · DEF) / 1000 · ténacité,
   *
   * où PV et DEF sont les totaux de la fiche, plus leurs points du début du
   * combat (`ceil(base × pct / 100)` : invocateur, lead, auras externes et
   * propres, `pctPvEtDefDebutCombat`) et l'apport de l'effet unique de la
   * relique, et où la ténacité est son facteur de réduction
   * (`facteurTenacite`).
   *
   * Chaque facteur se majore en parts : `partsDeStat` pour le total, l'aura
   * propre comptée comme un bonus de set de plus, un point pour ce
   * `ceil`, l'apport de la relique à son plus haut (`apportMajore`). Avec
   * `x = K · ténacité / 1000 · PV` et `y = C / K + DEF`, la note vaut `x · y`,
   * et le produit des majorants la majore parce que rien n'est négatif
   * (`contributionsPositives`).
   */
  private bornesPvEffectifs(hors: NoteHorsRecherche): BornesDeNote | null {
    if (this.nA === 0 || this.nB === 0 || !this.contributionsPositives()) return null;
    const iH = voiePlate('hp'), iD = voiePlate('def');
    // Ce qui ne dépend pas de la paire : les auras propres viennent de ses runes (`partsDeStat`).
    const pct = pctPvEtDefDebutCombat(hors.damageSetup, AUCUNE_AURA_PROPRE);
    if (!(nombreAura(hors.damageSetup, 'enhance') >= 0 && nombreAura(hors.damageSetup, 'determination') >= 0 && pct.hp >= 0 && pct.def >= 0)) return null;
    const apport = this.apportMajore(hors);
    if (!apport) return null;
    const auraH = (this.base[iH] * 8) / 100, auraD = (this.base[iD] * 8) / 100;
    const h = this.partsDeStat(iH, { set: 'enhance', points: auraH });
    const d = this.partsDeStat(iD, { set: 'determination', points: auraD });
    const cH = h.cst + (this.base[iH] * pct.hp) / 100 + 1 + apport.hp;
    const cD = d.cst + (this.base[iD] * pct.def) / 100 + 1 + apport.def;
    const echelle = (DEF_FACTOR_COEF * apport.tenacite) / 1000;
    const xA = h.a.map((v) => echelle * (cH + v)), xB = h.b.map((v) => echelle * v);
    const yA = d.a.map((v) => DEF_FACTOR_CONST / DEF_FACTOR_COEF + cD + v), yB = d.b;
    const lambda = penteDuProduit(xA, yA, xB, yB);
    if (lambda === null) return null;
    return { a: xA.map((x, g) => lambda * x + yA[g] / lambda), b: xB.map((x, g) => lambda * x + yB[g] / lambda), produit: { xA, yA, xB, yB } };
  }

  /**
   * `mesureDesRunes` (runeBuildOptim.ts) : la somme des six runes, même ordre
   * d'addition, moins la retenue de plafond lue sur les totaux de la paire,
   * ceux de `lignes`, et sur ses auras propres (`aurasDeLaPaire`). Calculée
   * une fois par paire : le tri sous le seuil et la collecte la lisent.
   */
  effTotal(): number {
    if (Number.isNaN(this.mesureDeLaPaire)) this.mesureDeLaPaire = this.calculerMesure();
    return this.mesureDeLaPaire;
  }

  private calculerMesure(): number {
    const b = 3 * this.gb;
    const somme = this.effA[this.ga] + this.effB[b] + this.effB[b + 1] + this.effB[b + 2];
    const plafond = this.plafond;
    if (!plafond) return somme;
    const a = 3 * this.ga;
    const accuracy = this.aurasDeLaPaire[AURA_ACCURACY], tolerance = this.aurasDeLaPaire[AURA_TOLERANCE];
    // L'expression de `retenueDePlafond` sur `retenueDesLignes` : total de la
    // ligne plus le supplément, ratios des six runes dans leur ordre (A puis B).
    const K = PLAFONDS_EFFICIENCE.length, rA = this.ratiosA, rB = this.ratiosB;
    let retenue = 0;
    for (let k = 0; k < K; k++) {
      const { key, code, plafond: seuil } = PLAFONDS_EFFICIENCE[k];
      const exces = this.totalPlat(this.voiesPlafonnees[k]) + supplementDuPlafond(plafond, key, tolerance, accuracy) - seuil;
      if (!(exces > 0)) continue;
      let ratio = 0;
      ratio += rA[a * K + k]; ratio += rA[(a + 1) * K + k]; ratio += rA[(a + 2) * K + k];
      ratio += rB[b * K + k]; ratio += rB[(b + 1) * K + k]; ratio += rB[(b + 2) * K + k];
      retenue += retenueDeLaStat(exces, code, ratio, this.metric);
    }
    return somme - retenue;
  }

  /**
   * Les `StatRow` de `computeStats` pour la paire courante (après un
   * `setsEtStats` vrai) : les huit lignes, `bonus` compris.
   */
  lignes(): StatRow[] {
    const totaux = this.totauxDeLaPaire();
    return this.gabarit.map(({ key, label, suffix, i }, j) => {
      const base = this.base[i], total = totaux[j];
      return { key, label, base, bonus: total - base, total, suffix };
    });
  }

  /** La collecte lit l'expression même de `lignes`, sans StatRow temporaire. `note` : celle de `noteExacte`, pour la colonne du bloc. */
  ecrireCandidat(sortie: ColonnesCandidats, note?: number): void {
    this.gabaritsCollectes ??= this.gabarit.map(({ key, label, suffix, i }) => ({ key, label, suffix, base: this.base[i] }));
    ajouterValeursCandidat(sortie, this.runeIds(), this.totauxDeLaPaire(), this.effTotal(), this.gabaritsCollectes, note);
  }

  /** Le total d'une stat sans pourcentage (voie ≥ 3), l'expression même de `totauxDeLaPaire`. */
  private totalPlat(i: number): number {
    return this.base[i] + (this.sommeA[this.ga * NV + i] + this.sommeB[this.gb * NV + i] + this.fixe[i] + this.voiesSet[i]);
  }

  private totauxDeLaPaire(): Float64Array {
    const oa = this.ga * NV;
    const ob = this.gb * NV;
    const v = this.voiesSet;
    this.gabarit.forEach(({ i }, j) => {
      const b = this.base[i];
      const plat = this.sommeA[oa + i] + this.sommeB[ob + i] + this.fixe[i] + v[i];
      let total: number;
      if (i < 3) {
        const p = 8 + i;
        const pct = this.sommeA[oa + p] + this.sommeB[ob + p] + this.fixe[p] + v[p];
        total = b + Math.ceil((b * pct) / 100) + plat;
      } else {
        total = b + plat;
      }
      this.totauxCollectes[j] = total;
    });
    return this.totauxCollectes;
  }
}
