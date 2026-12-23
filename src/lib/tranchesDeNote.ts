// Le parcours d'une recherche au-delà du plafond, rangé par note : en PV
// effectifs et en Dégâts réels, les compartiments construits sont recoupés en
// tranches de note avant l'appariement, pour que les paires de demi-builds les
// mieux notées passent d'abord. Le seuil de la sélection des meilleurs
// (seuilDeNote.ts) vient alors de bons builds dès la première réduction, et
// l'appariement saute d'autant plus du reste de l'espace.
//
// Une tranche est un compartiment comme un autre : mêmes sets, mêmes bornes
// que celui dont elle vient, et pour potentiel sa plus grande clé de note.
// Relevé des lignes, plan des morceaux, noyau et Workers n'en savent rien, et
// l'espace parcouru est le même, paire pour paire. Seul l'ordre change : il
// ne s'applique donc jamais à une recherche qui s'arrête au plafond, dont le
// résultat est les premiers builds trouvés.
// Voir docs/03-developpeur/optimizer/moteur/pipeline.md § Au-delà du plafond, les paires les mieux notées d'abord.

import { TAILLE_BLOC, compteAuMoins, runesAPlat, validationDe } from './appariementRapide';
import { CompartimentType, copierLigne, nouvellesColonnes } from './demiBuildsTypes';
import { Avancer, partieDe } from './progressionEspace';
import { MAX_COLLECTED, Objective, PreparedSearch, SearchParams } from './runeBuildOptim';

/**
 * Le nombre de paires de l'espace (`compterPaires`) à partir duquel le
 * parcours se range par note. En dessous, l'appariement est trop court pour
 * rendre le prix des clés et du tri.
 */
export const PAIRES_POUR_TRANCHER = 5e8;

/**
 * Les tailles des tranches d'un compartiment de `n` lignes : la première de
 * `premiere` lignes, puis chacune aussi grande que toutes celles d'avant. Le
 * coin des meilleurs demi-builds reste petit, et le nombre de tranches ne
 * croît que comme le logarithme du compartiment. Un reste de moins d'une
 * demi-tranche rejoint la dernière.
 */
export function taillesDesTranches(n: number, premiere: number): number[] {
  const tailles: number[] = [];
  let taille = Math.max(1, Math.floor(premiere));
  for (let fait = 0; fait < n; ) {
    let t = Math.min(taille, n - fait);
    if (n - fait - t < taille / 2) t = n - fait;
    tailles.push(t);
    fait += t;
    if (tailles.length > 1) taille *= 2;
  }
  return tailles;
}

/**
 * La première tranche d'un compartiment : les premières tranches d'un
 * compartiment A et d'un compartiment B se croisent en `plafond` paires, et
 * aucune n'est plus petite qu'un bloc de l'appariement.
 */
export function premiereTranche(plafond: number): number {
  return Math.max(TAILLE_BLOC, Math.ceil(Math.sqrt(plafond)));
}

/**
 * Les compartiments `buckets` recoupés en tranches de clé décroissante
 * (`taillesDesTranches`), rangées entre elles par plus grande clé
 * décroissante. `cles[g]` est la clé du demi-build d'indice global `g`
 * (compartiments à la suite, lignes dans l'ordre). À clé égale, l'ordre de
 * construction est gardé. Chaque ligne se retrouve dans une tranche et une
 * seule.
 */
export function trancherParCle(buckets: readonly CompartimentType[], cles: ArrayLike<number>, premiere: number, avancer?: Avancer): CompartimentType[] {
  const tranches: CompartimentType[] = [];
  let g = 0;
  for (const b of buckets) {
    const n = b.combos.length;
    const debut = g;
    const ordre = new Int32Array(n);
    for (let j = 0; j < n; j++) ordre[j] = j;
    ordre.sort((x, y) => cles[debut + y] - cles[debut + x] || x - y);
    let fait = 0;
    for (const taille of taillesDesTranches(n, premiere)) {
      const combos = nouvellesColonnes(taille, b.combos.cles);
      for (let i = 0; i < taille; i++) copierLigne(combos, i, b.combos, ordre[fait + i]);
      tranches.push({ ...b, combos, potential: cles[debut + ordre[fait]] });
      fait += taille;
      avancer?.((debut + fait) / cles.length);
    }
    g += n;
  }
  // Le tri d'un tableau est stable : à potentiel égal, l'ordre des compartiments d'origine.
  return tranches.sort((x, y) => y.potential - x.potential);
}

const toutesFinies = (cles: Float64Array) => cles.every((v) => Number.isFinite(v));

/**
 * La clé de note de chaque demi-build (`ValidationTypee.clesDeParcours`),
 * `null` si la validation n'en a pas. La validation typée du fil appelant ne
 * sert qu'à cela et pèse autant que les compartiments : rien d'elle ne sort
 * d'ici, pour que la recopie en tranches ne s'ajoute pas à elle en mémoire.
 * Une borne en produit porte aussi ses facteurs, que le rangement ne lit pas.
 */
function clesDeNote(
  prepared: PreparedSearch, objectif: Objective, hors: SearchParams['noteHorsRecherche'], bucketsA: CompartimentType[], bucketsB: CompartimentType[],
  avancer?: Avancer
): { a: Float64Array; b: Float64Array } | null {
  avancer?.(0);
  const runesA = runesAPlat(bucketsA, prepared.filtered);
  avancer?.(0.1);
  const runesB = runesAPlat(bucketsB, prepared.filtered);
  avancer?.(0.2);
  const { validation } = validationDe(prepared, runesA, runesB);
  avancer?.(0.5);
  const cles = validation?.clesDeParcours(objectif, hors, partieDe(avancer, 0.5, 1)) ?? null;
  return cles && { a: cles.a, b: cles.b };
}

/**
 * Les objectifs dont la note range le parcours : ceux dont
 * `ValidationTypee.clesDeParcours` rend une clé. Efficience et Vitesse ne
 * paient ni le compte des paires ni la validation typée du fil principal.
 */
const OBJECTIFS_RANGES: readonly Objective[] = ['ehp', 'degats_reels'];

/** Les deux grandeurs du parcours par note, que seule une vérification pose : la production garde leurs valeurs par défaut. */
export interface ReglagesDuParcours {
  /** Le nombre de paires à partir duquel le parcours se range par note ; par défaut `PAIRES_POUR_TRANCHER`. */
  auMoins?: number;
  /** La taille de la première tranche de chaque compartiment ; par défaut `premiereTranche` du plafond. */
  premiere?: number;
}

/** La part des clés de note dans le rangement, le reste allant aux tranches : un poids de la barre, rien d'autre. */
const PART_DES_CLES = 0.7;

/**
 * Les compartiments à parcourir : ceux de la construction, ou leurs tranches
 * de note quand la recherche va au-delà du plafond avec une note que la
 * validation sait ranger (`ValidationTypee.clesDeParcours`) et que l'espace
 * compte au moins `auMoins` paires.
 *
 * ⚠️ À appeler avant le relevé des lignes (`analyserEspace`), qui se fait sur
 * ce qui est parcouru. `sansHeuristiqueDe`, lui, lit les compartiments de la
 * construction : les tranches d'un compartiment rempli jusqu'à `bucketCap`
 * sont plus petites que lui, et sa rétention pleine ne s'y verrait plus.
 */
export function compartimentsDuParcours(
  prepared: PreparedSearch, params: Pick<SearchParams, 'auDelaDuPlafond' | 'objective' | 'noteHorsRecherche' | 'maxCollected'>,
  bucketsA: CompartimentType[], bucketsB: CompartimentType[], reglages: ReglagesDuParcours = {},
  avancer?: Avancer
): { bucketsA: CompartimentType[]; bucketsB: CompartimentType[] } {
  const tels = { bucketsA, bucketsB };
  const objectif = params.objective ?? 'efficience';
  if (!params.auDelaDuPlafond || prepared.traceur || !OBJECTIFS_RANGES.includes(objectif)) return tels;
  if (!compteAuMoins(prepared, bucketsA, bucketsB, reglages.auMoins ?? PAIRES_POUR_TRANCHER)) return tels;
  const cles = clesDeNote(prepared, objectif, params.noteHorsRecherche, bucketsA, bucketsB, partieDe(avancer, 0, PART_DES_CLES));
  if (!cles || !toutesFinies(cles.a) || !toutesFinies(cles.b)) return tels;
  const premiere = reglages.premiere ?? premiereTranche(params.maxCollected ?? MAX_COLLECTED);
  // Le poids de chaque moitié est son nombre de demi-builds.
  const finA = PART_DES_CLES + ((1 - PART_DES_CLES) * cles.a.length) / Math.max(1, cles.a.length + cles.b.length);
  return {
    bucketsA: trancherParCle(bucketsA, cles.a, premiere, partieDe(avancer, PART_DES_CLES, finA)),
    bucketsB: trancherParCle(bucketsB, cles.b, premiere, partieDe(avancer, finA, 1)),
  };
}
