// Profondeur de recherche « Exhaustif » : la recherche part d'Extrême, puis
// passe à un palier qu'aucune heuristique ne devrait amputer : toutes les
// runes de chaque emplacement gardées par le pré-filtrage, aucun compartiment
// plein à la rétention (`SearchResult.sansHeuristique`). Ce palier, complet,
// est le résultat exact de la recherche (sous le plafond de builds).
//
// Après Extrême, un seul palier de plus, le plus haut que la recherche
// s'autorise. Si l'espace des demi-builds que les élagages sûrs laissent est
// petit (`espaceDesMoities` ≤ `ESPACE_TOUT_MAX`), le palier « toutes les
// runes » : pré-filtrage au-delà du plus grand emplacement, rétention sans
// limite (`bucketCap` infini) ; il est sans heuristique par construction.
// Sinon le palier de `CAP_MAX` runes par emplacement, la rétention avec lui
// (`bucketCapFor`). Mesuré sur un export réel (VIT ≥ 320) : après les élagages
// sûrs, 94 à 215 runes par emplacement, déjà toutes gardées par Extrême ; un
// palier « toutes les runes » prouve la recherche exhaustive en 25 s (5
// millions de demi-builds possibles, pic de 2,6 Go au CLI).
//
// Pas de paliers intermédiaires (décision de l'utilisateur, 2026-12-21) : ils
// doublaient le pré-filtrage d'Extrême à `CAP_MAX`, chacun une recherche
// entière. Mesuré sur un export réel (Lushen, Rage, Dégâts réels, 124 millions
// de demi-builds sûrs, CLI) : huit paliers et 7 minutes, les cinq meilleurs
// builds identiques à chaque palier, et le dernier seul en 2 minutes, au même
// pic de mémoire que dans la série.
//
// Les paliers sont emboîtés (docs/03-developpeur/optimizer/moteur/elagages.md
// § Préréglages emboîtés) : un palier complet trouve tous les builds valides
// du précédent, et d'autres. Chacun est une recherche entière, dont le
// résultat remplace celui du palier précédent.
//
// Un palier coupé (plafond de builds, mémoire, filet de temps, « Arrêter »)
// ne garde que les premiers builds visités, et peut être moins bon que le
// palier complet qui le précède (mesuré sur un export réel, VIT ≥ 300 : 600
// runes par emplacement, saturé, meilleur build 701,3 ; Moyen, complet,
// 732,9). Extrême, complet, est donc GARDÉ pendant le palier suivant (son
// classeur, à l'écran, où ses résultats restent affichés ; son résultat, au
// CLI), et c'est lui qui fait le résultat quand le suivant est coupé : rien
// ne se relance. Extrême coupé n'a rien de gardé : la série s'arrête là et
// garde ses builds. Coupée par le plafond ou la mémoire, la recherche n'a pas
// pu être exhaustive : l'écran demande de resserrer les critères
// (`EtatExhaustif.resserrer`).
//
// Au-delà du plafond de builds (`SearchParams.auDelaDuPlafond`), un palier
// n'est plus coupé : il va au bout et ne garde que les meilleurs selon
// l'objectif (`PalierTermine.depasse`). Il est complet, donc il fait le
// résultat, mais un palier plus large trouverait encore plus de builds que le
// plafond n'en garde : la série s'arrête là, comme saturée, et l'écran demande
// de resserrer. Seul un palier sans heuristique reste « exhaustif » : ses
// meilleurs sont ceux de la recherche exacte.
//
// Réservée à l'application de bureau (`profondeurPermise`) ; le CLI la déroule
// aussi. Fonctions pures, partagées par l'écran (useBuildOptimSearch) et le
// CLI (scripts/optimizer-search.ts) : la règle d'arrêt n'existe qu'ici.
import { SLOT_FILTER_PRESETS, type SlotFilterPresetKey } from './runeBuildOptim';

/** Ce que l'écran et la recette portent : un préréglage, ou « Exhaustif ». */
export type ProfondeurRecherche = SlotFilterPresetKey | 'exhaustif';

const EXTREME = SLOT_FILTER_PRESETS.find((p) => p.key === 'extreme')!.cap;

/** Le pré-filtrage du palier qui suit Extrême quand l'espace est trop grand pour « toutes les runes » : 38 400 runes par emplacement, au-delà des plus gros comptes connus. */
export const CAP_MAX = EXTREME * 2 ** 7;

/**
 * Au-delà de cet espace de demi-builds (`espaceDesMoities`), pas de palier
 * « toutes les runes » : sa rétention sans limite garde chaque demi-build.
 * Mesuré au CLI (VIT ≥ 320, 5 millions) : pic de 2,6 Go, contre 0,6 Go pour
 * une recherche qui en garde peu. Fixe, faute de connaître la mémoire de la
 * machine ici.
 */
export const ESPACE_TOUT_MAX = 6_000_000;

/**
 * Un palier de la série : son rang (0 pour Extrême), son pré-filtrage par
 * emplacement, et `tout` pour le palier « toutes les runes » (rétention sans
 * limite, `bucketCap` infini).
 */
export interface Palier {
  rang: number;
  cap: number;
  tout: boolean;
}

export const PREMIER_PALIER: Palier = { rang: 0, cap: EXTREME, tout: false };

/** Les paramètres de la recherche d'un palier : son pré-filtrage, et la rétention sans limite du palier « toutes les runes ». */
export function parametresDuPalier(palier: Palier): { slotFilterCap: number; bucketCap?: number } {
  return palier.tout ? { slotFilterCap: palier.cap, bucketCap: Infinity } : { slotFilterCap: palier.cap };
}

/** Le nombre de demi-builds possibles des deux moitiés : le produit des runes de leurs trois emplacements. */
export function espaceDesMoities(pools: readonly number[]): number {
  return pools[0] * pools[1] * pools[2] + pools[3] * pools[4] * pools[5];
}

export const PROFONDEURS_ACCEPTEES: ReadonlySet<string> = new Set<string>([...SLOT_FILTER_PRESETS.map((p) => p.key), 'exhaustif']);

export function estProfondeur(valeur: unknown): valeur is ProfondeurRecherche {
  return typeof valeur === 'string' && PROFONDEURS_ACCEPTEES.has(valeur);
}

/** Les profondeurs proposées : « Exhaustif », après Extrême, dans l'application de bureau seulement. */
export function profondeursOffertes(appBureau: boolean): ProfondeurRecherche[] {
  const prereglages = SLOT_FILTER_PRESETS.map((p) => p.key);
  return appBureau ? [...prereglages, 'exhaustif'] : prereglages;
}

/**
 * La profondeur qu'une recherche prend sur cet appareil : hors de
 * l'application de bureau, « Exhaustif » (une recette, une session venues du
 * bureau) retombe sur Moyen, le défaut.
 */
export function profondeurPermise(profondeur: ProfondeurRecherche, appBureau: boolean): ProfondeurRecherche {
  return profondeur === 'exhaustif' && !appBureau ? 'moyen' : profondeur;
}

/**
 * Le pré-filtrage par emplacement d'une profondeur. Pour « Exhaustif », celui
 * du palier le plus large qui ne garde pas toutes les runes : ce que la recherche peut atteindre au plus
 * (l'estimation du pool à l'écran, un script qui ne déroule pas les paliers).
 * Les paliers eux-mêmes passent leur propre valeur.
 */
export function capDeProfondeur(profondeur: ProfondeurRecherche): number {
  if (profondeur === 'exhaustif') return CAP_MAX;
  return SLOT_FILTER_PRESETS.find((p) => p.key === profondeur)!.cap;
}

/** Ce qui coupe un palier avant sa fin. */
export type RaisonCoupe = 'plafond' | 'memoire' | 'temps' | 'arret';
export type FinExhaustive = RaisonCoupe | 'exhaustif' | 'dernier';

export interface PalierTermine {
  palier: Palier;
  tronque: boolean;
  /** « Arrêter » demandé pendant le palier. */
  arrete: boolean;
  /** Arrêt du classeur sur la mémoire. */
  memoire: boolean;
  /** Plus de builds trouvés que le plafond n'en garde : seuls les meilleurs selon l'objectif restent (`auDelaDuPlafond`). */
  depasse: boolean;
  /** Aucune heuristique n'a amputé ce palier (`SearchResult.sansHeuristique`) ; absent : inconnu, donc non. */
  sansHeuristique: boolean;
  /** Les runes sûres de chaque emplacement (`SearchResult.poolsSurs`), ou `null` : inconnues. */
  poolsSurs: readonly number[] | null;
  /** Depuis le lancement du premier palier. */
  ecouleMs: number;
  /** Le filet de temps de l'ensemble (10 minutes à l'écran et au CLI). */
  filetMs: number;
}

export type SuiteExhaustive =
  | { suivant: Palier }
  // Ce palier coupé cède la place au palier gardé, le dernier complet, qui fait le résultat.
  | { garde: true; fin: RaisonCoupe }
  | { fin: FinExhaustive };

/** Le palier suivant à lancer, le palier gardé qui fait le résultat, ou la raison de s'arrêter là. */
export function suiteExhaustive(p: PalierTermine): SuiteExhaustive {
  if (p.memoire || p.tronque) {
    // « Arrêter », le filet de temps (que le palier a reçu entamé,
    // `filetDuPalier`), sinon le plafond de builds.
    const fin: RaisonCoupe = p.memoire ? 'memoire' : p.arrete ? 'arret' : p.ecouleMs >= p.filetMs ? 'temps' : 'plafond';
    // Le premier palier n'a rien de gardé : son résultat partiel reste.
    return p.palier.rang > 0 ? { garde: true, fin } : { fin };
  }
  // « Arrêter » arrivé après la fin du palier : il est complet, il fait le résultat.
  if (p.arrete) return { fin: 'arret' };
  // Complet et sans heuristique : le résultat exact, un palier de plus ne trouverait rien d'autre.
  // Le palier « toutes les runes » l'est par construction ; s'il ne le dit pas, rien au-delà.
  if (p.sansHeuristique) return { fin: 'exhaustif' };
  // Complet mais au-delà du plafond : ses meilleurs font le résultat, et la recette est à resserrer.
  if (p.depasse) return { fin: 'plafond' };
  // Un seul palier après Extrême : complet, il fait le résultat.
  if (p.palier.rang > 0) return { fin: 'dernier' };
  if (p.poolsSurs && espaceDesMoities(p.poolsSurs) <= ESPACE_TOUT_MAX) {
    // Au-delà du plus grand emplacement, le pré-filtrage garde tout.
    return { suivant: { rang: 1, cap: Math.max(p.palier.cap, ...p.poolsSurs), tout: true } };
  }
  return { suivant: { rang: 1, cap: CAP_MAX, tout: false } };
}

/** Le filet de temps d'un palier : ce qu'il reste de celui de l'ensemble. */
export function filetDuPalier(ecouleMs: number, filetMs: number): number {
  return Math.max(1, filetMs - ecouleMs);
}

/**
 * Le plafond de builds d'un palier lancé pendant qu'un autre est gardé : ce
 * qu'il reste du plafond, pour que les deux classements tiennent ensemble
 * dans son budget de mémoire. Atteint, le palier est coupé et le gardé revient.
 */
export function plafondDuPalier(plafond: number, gardes: number): number {
  return Math.max(1, plafond - gardes);
}

/**
 * L'état d'« Exhaustif » que l'écran montre : le palier en cours, puis la
 * raison de l'arrêt. `affiche` : pendant le palier en cours, le palier gardé
 * dont les résultats restent à l'écran. `coupe` : le palier coupé et
 * pourquoi, quand `palier` est le palier gardé qui fait le résultat à sa
 * place. `resserrer` : la série a buté sur le plafond de builds ou sur la
 * mémoire (une recette trop peu contrainte) ; l'écran demande de resserrer
 * les critères.
 */
export interface EtatExhaustif {
  palier: Palier;
  fin: FinExhaustive | null;
  affiche: Palier | null;
  coupe: { palier: Palier; raison: RaisonCoupe } | null;
  resserrer: boolean;
}

export function etatExhaustif(palier: Palier, fin: FinExhaustive | null = null, coupe: { palier: Palier; raison: RaisonCoupe } | null = null,
  affiche: Palier | null = null): EtatExhaustif {
  return { palier, fin, affiche, coupe, resserrer: fin === 'plafond' || fin === 'memoire' };
}
