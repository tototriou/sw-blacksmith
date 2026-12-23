// Profondeur de recherche « Exhaustif » : la recherche part d'Extrême, puis
// reprend avec toutes les runes de chaque emplacement et des compartiments
// aussi grands que la mémoire de la machine le permet. Quand ils tiennent sans
// limite, aucune heuristique n'ampute cette seconde étape
// (`SearchResult.sansHeuristique`) : le classement est celui de la recherche
// exacte.
//
// Pour l'utilisateur, c'est UNE recherche (décision du 2026-12-23) : un seul
// classement, montré dès la fin d'Extrême, où la seconde étape verse les
// builds qu'elle trouve en plus (`SelectionDesMeilleurs.nouvelleRecherche`
// écarte ceux qu'il tient déjà). Au-delà du plafond de builds, les meilleurs
// remplacent les moins bons, comme dans toute recherche. Coupée (mémoire,
// filet de temps, « Arrêter »), elle garde tout ce qui est trouvé : la seconde
// étape ne fait qu'ajouter.
//
// La taille des compartiments, et non le pré-filtrage, fait la différence.
// Mesuré sur un export réel (Lushen, Rage, Dégâts réels, CLI) : Extrême,
// 400 558 builds ; toutes les runes, compartiments d'Extrême (22 500 places),
// 400 879 ; 90 000 places, 489 606 ; 360 000, 541 517 ; 1 440 000 et sans
// limite, 547 913.
//
// Ce que la seconde étape pèserait se compte d'avance, sans rien construire
// (`SearchResult.demiBuildsSurs`, `compterLesDemiBuilds`). Le produit des runes
// par emplacement le surestime largement : sur la même recherche, 124,6 millions
// de triplets, dont 18,95 millions que les élagages sûrs laissent.
//
// Réservée à l'application de bureau (`profondeurPermise`) ; le CLI la déroule
// aussi. La règle n'existe qu'ici : le Worker de recherche et le CLI
// (scripts/optimizer-search.ts) passent par `deroulerPaliers`.
import { SLOT_FILTER_PRESETS, bucketCapFor, type DemiBuildsSurs, type SearchResult, type SlotFilterPresetKey } from './runeBuildOptim';

/** Ce que l'écran et la recette portent : un préréglage, ou « Exhaustif ». */
export type ProfondeurRecherche = SlotFilterPresetKey | 'exhaustif';

const EXTREME = SLOT_FILTER_PRESETS.find((p) => p.key === 'extreme')!.cap;

/**
 * La part de la mémoire de la machine que les demi-builds peuvent prendre.
 * Avec le plafond de builds (`PART_DE_LA_MEMOIRE`, 25 %), il reste un tiers de
 * la mémoire au système et aux autres programmes.
 */
export const PART_DES_DEMI_BUILDS = 0.4;
/** La mémoire supposée d'une machine qui ne la dit pas. */
const MEMOIRE_PAR_DEFAUT = 8 * 2 ** 30;
/** Au-delà, une moitié prend des minutes à construire et à ranger, quelle que soit la mémoire. */
export const DEMI_BUILDS_MAX = 40_000_000;
/** Un compartiment se dédoublonne dans un `Set`, qui refuse 2^24 entrées. */
export const COMPARTIMENT_MAX = 2 ** 24 - 1;

/** Ce que l'on sait de la machine : sa mémoire en octets (`null` : inconnue) et ses Workers d'appariement. */
export interface MachineExhaustive {
  memoireTotale: number | null;
  travailleurs: number;
}

/**
 * Ce que pèsent `nombre` demi-builds au pic : leurs colonnes, le temps de les
 * ranger, puis une copie encodée par Worker d'appariement. Calé sur le pic de
 * la recherche de l'en-tête (18,95 millions, trois stats suivies, deux
 * Workers) : 9,1 Go mesurés, 7,8 Go comptés ici, sans le reste du processus.
 */
export function octetsDesDemiBuilds(nombre: number, demiBuilds: DemiBuildsSurs, travailleurs: number): number {
  return nombre * (230 + 16 * demiBuilds.colonnes + travailleurs * (32 + 12 * demiBuilds.contraintes));
}

/**
 * La taille des compartiments de la seconde étape, en places par tranche de
 * rétention (`bucketCap`) : sans limite (`Infinity`) si tout tient dans la
 * mémoire, sinon celle d'Extrême (`base`), doublée tant que cela tient, au
 * moins une fois.
 */
export function placesDesCompartiments(demiBuilds: DemiBuildsSurs, machine: MachineExhaustive, base: number): number {
  const memoire = machine.memoireTotale !== null && machine.memoireTotale > 0 ? machine.memoireTotale : MEMOIRE_PAR_DEFAUT;
  // Les préréglages emboîtés ajoutent chacun leur rétention, moins de deux fois celle d'Extrême en tout.
  const tient = (places: number): boolean => {
    let nombre = 0;
    for (const total of [...demiBuilds.A, ...demiBuilds.B]) {
      const gardes = Math.min(total, places === Infinity ? total : demiBuilds.tranches * (places + 2 * base));
      if (gardes > COMPARTIMENT_MAX) return false;
      nombre += gardes;
    }
    return nombre <= DEMI_BUILDS_MAX && octetsDesDemiBuilds(nombre, demiBuilds, machine.travailleurs) <= memoire * PART_DES_DEMI_BUILDS;
  };
  if (tient(Infinity)) return Infinity;
  let places = 2 * base;
  while (tient(2 * places)) places *= 2;
  return places;
}

/**
 * Une étape de la recherche : son rang (0 pour Extrême), son pré-filtrage par
 * emplacement, et les places par compartiment (`null` : celles du
 * pré-filtrage, `Infinity` : sans limite).
 */
export interface Palier {
  rang: number;
  cap: number;
  places: number | null;
}

export const PREMIER_PALIER: Palier = { rang: 0, cap: EXTREME, places: null };

/** Les paramètres de la recherche d'une étape. */
export function parametresDuPalier(palier: Palier): { slotFilterCap: number; bucketCap?: number } {
  return { slotFilterCap: palier.cap, ...(palier.places !== null ? { bucketCap: palier.places } : {}) };
}

/** Le pré-filtrage qui, au-delà des plus gros comptes connus, garde toutes les runes sans connaître le compte (`capDeProfondeur`). */
const CAP_SANS_COMPTE = EXTREME * 2 ** 7;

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
 * Le pré-filtrage par emplacement d'une profondeur. Pour « Exhaustif »,
 * toutes les runes : ce que la recherche atteint (l'estimation du pool à
 * l'écran, un script qui ne déroule pas les étapes). Les étapes elles-mêmes
 * passent leur propre valeur.
 */
export function capDeProfondeur(profondeur: ProfondeurRecherche): number {
  if (profondeur === 'exhaustif') return CAP_SANS_COMPTE;
  return SLOT_FILTER_PRESETS.find((p) => p.key === profondeur)!.cap;
}

/** Ce qui coupe la recherche avant sa fin. */
export type RaisonCoupe = 'memoire' | 'temps' | 'arret' | 'erreur';
/** `exhaustif` : rien n'a été écarté. `dernier` : allée au bout, mais des compartiments ont débordé. */
export type FinExhaustive = RaisonCoupe | 'exhaustif' | 'dernier';

export interface PalierTermine {
  palier: Palier;
  tronque: boolean;
  /** « Arrêter » demandé. */
  arrete: boolean;
  /** Arrêt du classeur sur la mémoire. */
  memoire: boolean;
  /** Aucune heuristique n'a amputé cette étape (`SearchResult.sansHeuristique`) ; absent : inconnu, donc non. */
  sansHeuristique: boolean;
  /** Les runes sûres de chaque emplacement (`SearchResult.poolsSurs`), ou `null` : inconnues. */
  poolsSurs: readonly number[] | null;
  /** Les demi-builds sûrs de chaque compartiment (`SearchResult.demiBuildsSurs`), ou `null` : inconnus. */
  demiBuildsSurs: DemiBuildsSurs | null;
  /** Depuis le lancement de la première étape. */
  ecouleMs: number;
  /** Le filet de temps de l'ensemble (10 minutes à l'écran et au CLI). */
  filetMs: number;
  machine: MachineExhaustive;
  /** « Interdire les broken sets » : les compartiments d'Extrême sont plus petits (`bucketCapFor`). */
  sansBroken: boolean;
}

/** L'étape suivante, ou la raison de s'arrêter là. Le nombre de builds trouvés n'y entre pas : au-delà du plafond, les meilleurs restent. */
export function suiteExhaustive(p: PalierTermine): { suivant: Palier } | { fin: FinExhaustive } {
  if (p.memoire) return { fin: 'memoire' };
  // Coupée sans « Arrêter » ni filet écoulé : un Worker est tombé, et ce qui est trouvé est rendu.
  if (p.tronque) return { fin: p.arrete ? 'arret' : p.ecouleMs >= p.filetMs ? 'temps' : 'erreur' };
  // Le résultat exact : une étape de plus ne trouverait rien d'autre.
  if (p.sansHeuristique) return { fin: 'exhaustif' };
  if (p.palier.rang > 0 || !p.demiBuildsSurs) return { fin: 'dernier' };
  // « Arrêter » arrivé entre les deux étapes.
  if (p.arrete) return { fin: 'arret' };
  if (p.ecouleMs >= p.filetMs) return { fin: 'temps' };
  // Au-delà du plus grand emplacement, le pré-filtrage garde tout ; au-delà d'Extrême, il l'emboîte.
  return { suivant: { rang: 1, cap: Math.max(EXTREME + 1, ...(p.poolsSurs ?? [])),
    places: placesDesCompartiments(p.demiBuildsSurs, p.machine, bucketCapFor(EXTREME, p.sansBroken)) } };
}

/**
 * L'état d'« Exhaustif » que l'écran montre : l'étape en cours, ou la dernière
 * et la raison de l'arrêt. `resserrer` : la mémoire a manqué, l'écran demande
 * de resserrer les critères.
 */
export interface EtatExhaustif {
  palier: Palier;
  fin: FinExhaustive | null;
  resserrer: boolean;
}

export function etatExhaustif(palier: Palier, fin: FinExhaustive | null = null): EtatExhaustif {
  return { palier, fin, resserrer: fin === 'memoire' };
}

type BilanDePalier = Omit<SearchResult, 'candidates'>;

/**
 * Le bilan de la recherche entière : les paires de toutes ses étapes, le reste
 * de la dernière. Une étape coupée avant ses premières paires ne sait rien du
 * quasi-succès : celui de la précédente reste.
 */
export function bilanDesPaliers<R extends BilanDePalier>(precedent: BilanDePalier | null, dernier: R): R {
  if (!precedent) return dernier;
  const muet = dernier.nearMissByCondition.length === 0 && dernier.globalNearMiss === null;
  return { ...dernier, explored: precedent.explored + dernier.explored,
    ...(muet ? { nearMissByCondition: precedent.nearMissByCondition, globalNearMiss: precedent.globalNearMiss } : {}) };
}

/**
 * Déroule les étapes l'une après l'autre : `lancer` en mène une, avec ce qui
 * reste du filet de temps, et rend son bilan ; `surPalier` reçoit chaque
 * étape à son départ. `arret` : ce qui a été demandé jusqu'ici.
 */
export async function deroulerPaliers<R extends BilanDePalier>(o: {
  filetMs: number; machine: MachineExhaustive; sansBroken: boolean; maintenant: () => number;
  arret: () => 'arret' | 'memoire' | null;
  surPalier: (palier: Palier) => void;
  lancer: (palier: Palier, params: { slotFilterCap: number; bucketCap?: number; maxMs: number }) => Promise<R>;
}): Promise<{ bilan: R; etat: EtatExhaustif }> {
  const debut = o.maintenant();
  let precedent: BilanDePalier | null = null;
  for (let palier = PREMIER_PALIER; ; ) {
    o.surPalier(palier);
    const r = await o.lancer(palier, { ...parametresDuPalier(palier), maxMs: Math.max(1, o.filetMs - (o.maintenant() - debut)) });
    const bilan: R = bilanDesPaliers(precedent, r), arret = o.arret();
    const suite = suiteExhaustive({ palier, tronque: r.truncated, arrete: arret === 'arret', memoire: arret === 'memoire',
      sansHeuristique: r.sansHeuristique === true, poolsSurs: r.poolsSurs ?? null, demiBuildsSurs: r.demiBuildsSurs ?? null,
      ecouleMs: o.maintenant() - debut, filetMs: o.filetMs, machine: o.machine, sansBroken: o.sansBroken });
    if ('fin' in suite) return { bilan, etat: etatExhaustif(palier, suite.fin) };
    precedent = bilan; palier = suite.suivant;
  }
}
