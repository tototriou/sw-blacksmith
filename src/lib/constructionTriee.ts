// Le tri des demi-builds utiles (demiBuildsUtiles.ts) au service des
// profondeurs Bas à Extrême : un préréglage ne met en concurrence, pour ses
// places, que des demi-builds dont l'autre moitié peut faire un build.
//
// Pourquoi. La rétention garde les mieux notés de chaque tranche sans savoir
// s'ils servent. Mesuré sur un export réel (Lushen, Rage, ATQ 3 400, Taux
// Crit 100, Dgts Crit 220), en Moyen : 203 000 demi-builds retenus, dont les
// trois quarts n'entraient dans aucun build, et moins d'un cinquième des
// demi-builds utiles que ses runes permettaient.
//
// La règle d'un préréglage, la même qu'il soit celui de la recherche ou qu'il
// lui soit emboîté :
// 1. trier ses demi-builds utiles, sur SES runes ;
// 2. s'il y en a au plus `placesEnTout`, les garder tous ;
// 3. sinon retenir les meilleurs de chaque tranche, comme la construction,
//    parmi les utiles seulement, et tous ceux qui égalent le dernier gardé :
//    rien de ce que la construction gardait d'utile n'est perdu ;
// 4. au-delà de `UTILES_MAX`, construire sans trier : les minimums n'écartent
//    presque rien, et la rétention rend la même chose à peu près.
// Le nombre se compte, il ne s'estime pas : rien ne devine si des minimums
// sont « bas ».
//
// ⚠️ Ce module ne touche ni la construction d'un préréglage ni l'union des
// préréglages emboîtés (constructionEmboitee.ts, retentionEmboitee.ts) : il
// répond à la place du fil de construction quand le tri suffit. Voir
// docs/03-developpeur/optimizer/moteur/elagages.md § Le tri avant la rétention.

import { BUCKET_CAP_DIVISEUR_SANS_BROKEN, bucketKeyOf, type PreparedSearch } from './runeBuildOptim';
import type { CompartimentType } from './demiBuildsTypes';
import type { RequeteMoitie } from './constructionEmboitee';
import { compartimentsDesCodes, type CodesDeCompartiment, type OrdreCombos } from './constructionRapide';
import { demiBuildsUtiles, type MoitieUtile } from './demiBuildsUtiles';
import { partieDe, type Avancer } from './progressionEspace';
import { estEchecAllocation } from './classementCompact';

/**
 * Un préréglage garde tous ses demi-builds utiles tant qu'ils ne dépassent pas
 * ce nombre de fois les places d'une de ses tranches : 150 000 en Bas, 300 000
 * en Moyen, 562 500 en Haut, 1 125 000 en Extrême. Mesuré sur le même export
 * (minimums de la recette, puis baissés de 0,5 à 10 %) : à ce nombre,
 * l'appariement parcourt encore moins de paires que la rétention sans tri ; au
 * double, il en parcourt plus et la recherche dure plus longtemps.
 */
export const PLACES_EN_TOUT = 50;

/**
 * Au-delà, la recherche se construit sans tri. Mesuré en Extrême, un million
 * de builds gardés : à deux millions de demi-builds utiles, retenir parmi eux
 * ne change plus que la fin du classement (dernière note 604,1 au lieu de
 * 603,3) pour une seconde de plus sur douze. Le tri s'arrête dès qu'il
 * dépasse cette limite : 0,7 s perdue au pire, sur onze.
 */
export const UTILES_MAX = 3_000_000;

/** Les demi-builds utiles qu'un préréglage garde tous. « Interdire les broken sets » divise les places de chaque compartiment, bien plus nombreux, pas ce total. */
export function placesEnTout(p: Pick<PreparedSearch, 'bucketCap' | 'sansBroken'>): number {
  return PLACES_EN_TOUT * p.bucketCap * (p.sansBroken ? BUCKET_CAP_DIVISEUR_SANS_BROKEN : 1);
}

type Moities = Record<'A' | 'B', CompartimentType[]>;

/** Ce que le tri a fait d'un préréglage : `tous` ses demi-builds utiles gardés, les `meilleurs` des utiles, ou `aucun` tri, il se construit. */
export type IssueDuTri = 'tous' | 'meilleurs' | 'aucun';

/** Les compartiments d'un préréglage par le tri ; `null` : à construire sans lui. `complet` : aucun demi-build utile n'a été écarté. */
function trierUnPrereglage(p: PreparedSearch, ordre: OrdreCombos | undefined, avancer?: Avancer): (Moities & { complet: boolean }) | null {
  try {
    return trier(p, ordre, avancer);
  } catch (erreur) {
    // Pas la place de trier : la construction sans tri tient dans ses tas.
    if (estEchecAllocation(erreur)) return null;
    throw erreur;
  }
}

function trier(p: PreparedSearch, ordre: OrdreCombos | undefined, avancer?: Avancer): (Moities & { complet: boolean }) | null {
  const u = demiBuildsUtiles(p, UTILES_MAX, { sansCompter: true }, partieDe(avancer, 0, 0.3));
  if (!u || u.A.total + u.B.total > UTILES_MAX) return null;
  const total = u.A.total + u.B.total, complet = total <= placesEnTout(p);
  // Une limite qui n'est pas un nombre de places (réglage de mesure) : la construction sait la refuser.
  if (!complet && !(Number.isInteger(p.bucketCap) && p.bucketCap > 0)) return null;
  const listes = (m: MoitieUtile): CodesDeCompartiment[] => m.compartiments.map((c) => ({ counts: c.counts, jokers: c.jokers, codes: c.codes! }));
  const entre = 0.3 + 0.7 * (total > 0 ? u.A.total / total : 1);
  return {
    A: compartimentsDesCodes(p, [0, 1, 2], listes(u.A), ordre, partieDe(avancer, 0.3, entre), !complet),
    B: compartimentsDesCodes(p, [3, 4, 5], listes(u.B), ordre, partieDe(avancer, entre, 1), !complet),
    complet,
  };
}

/** Lance la construction d'un préréglage d'une moitié, comme `construireMoitiesEmboiteesTypees` l'attend. */
type Lancer = (requete: RequeteMoitie, progression: (scanned: number, total: number) => void) => Promise<CompartimentType[]>;

export interface TriDesPrereglages {
  /** Pour le préréglage de la recherche. Autre chose qu'`aucun` : il est déjà trié, aucun fil de construction ne sera lancé pour lui. */
  readonly issue: IssueDuTri;
  /** Les compartiments d'une requête par le tri, ou `null` : à construire. */
  repondre(requete: Pick<RequeteMoitie, 'half' | 'rangPrereglage'>): CompartimentType[] | null;
  /** Le lanceur d'une plateforme, qui ne lance plus que ce que le tri ne donne pas. */
  lanceur(lancer: Lancer): Lancer;
}

/**
 * Trie le préréglage de la recherche tout de suite, sur ce fil : le tri lit
 * les deux moitiés l'une contre l'autre. Ses préréglages emboîtés ne se
 * trient qu'à leur requête, et seulement si leurs demi-builds peuvent
 * s'ajouter à ceux de la recherche.
 */
export function trierLesPrereglages(prepared: PreparedSearch, ordre: OrdreCombos | undefined, avancer?: Avancer): TriDesPrereglages {
  // Le traceur ne suit que la construction ; il ne change rien de ce qu'elle garde.
  const p: PreparedSearch = { ...prepared, traceur: undefined };
  const propre = trierUnPrereglage(p, ordre, avancer);
  const cles = propre && { A: clesDe(propre.A), B: clesDe(propre.B) };
  const etroits: (Moities | null)[] = [];
  const etroit = (i: number): Moities | null => {
    if (i in etroits) return etroits[i];
    const cran = p.cransEmboites[i];
    return (etroits[i] = trierUnPrereglage({
      ...p, filtered: cran.indices.map((idx, s) => idx.map((j) => p.filtered[s][j])), bucketCap: cran.bucketCap, jokerCredit: cran.jokerCredit,
      maxSetsForA: cran.maxSetsForA, maxSetsForB: cran.maxSetsForB, cransEmboites: [],
    }, ordre));
  };
  const repondre: TriDesPrereglages['repondre'] = ({ half, rangPrereglage }) => {
    if (rangPrereglage === 0) return propre && propre[half];
    // Ses runes sont celles de la recherche, qui a déjà gardé tous leurs demi-builds utiles.
    if (propre?.complet) return [];
    const m = etroit(rangPrereglage - 1);
    // Un compartiment que le tri de la recherche a vidé n'a aucun demi-build utile : l'union n'a rien à y ajouter.
    return m && (cles ? m[half].filter((b) => cles[half].has(bucketKeyOf(b.counts, b.jokers))) : m[half]);
  };
  return {
    issue: propre ? (propre.complet ? 'tous' : 'meilleurs') : 'aucun',
    repondre,
    lanceur: (lancer) => async (requete, progression) => {
      // Les fils de la recherche partent d'abord : un préréglage emboîté se trie pendant qu'ils construisent.
      if (requete.rangPrereglage > 0) await null;
      const tries = repondre(requete);
      if (!tries) return lancer(requete, progression);
      const runes = requete.filtered[requete.slotIdxs[0]].length;
      if (!propre) progression(runes, runes);
      return tries;
    },
  };
}

const clesDe = (buckets: CompartimentType[]): Set<string> => new Set(buckets.map((b) => bucketKeyOf(b.counts, b.jokers)));
