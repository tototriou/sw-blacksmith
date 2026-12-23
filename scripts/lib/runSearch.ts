// Recherche complète du CLI : préparation, moitiés typées dans leurs Workers,
// régime de l'écran, puis son lanceur compact et ses crédits. Les objets sont
// matérialisés après le scellement, pour le classement et la résolution.
// Usage : await runSearchToCompletion(params).
// Voir docs/03-developpeur/optimizer/moteur/pipeline.md.

import {
  type DemiBuildsSurs,
  SearchParams,
  SearchResult,
  prepareSearch,
} from '../../src/lib/runeBuildOptim';
import { analyserEspace } from '../../src/lib/appariementRapide';
import { moitiesUtiles } from '../../src/lib/demiBuildsUtiles';
import { sansHeuristiqueDe } from '../../src/lib/rechercheRunes';
import { nombreDeTravailleurs, regimeAppariement } from '../../src/workers/parallelPairing';
import { availableParallelism } from 'os';
import { construireMoitiesEnParallele, ensureBuildHalfBundle } from './buildHalvesNode';
import { apparierNode, assurerBundleAppariementRapide } from './appariementRapideNode';
import { MAX_COLLECTED } from '../../src/lib/runeBuildOptim';
import { SelectionDesMeilleurs, type ColonneDeNote, type NoterSelection } from '../../src/lib/selectionMeilleurs';
import { SeuilDeNote } from '../../src/lib/seuilDeNote';
import { compartimentsDuParcours } from '../../src/lib/tranchesDeNote';

export interface TimedSearchResult extends SearchResult {
  /** Au-delà du plafond : tout ce que la recherche a trouvé, dont `candidates` garde les meilleurs. */
  trouves?: number;
  prepMs: number;
  buildWallMs: number;
  pairingMs: number;
  totalMs: number;
}

/**
 * `noter` : au-delà du plafond (`params.auDelaDuPlafond`), la note qui
 * choisit les builds gardés. Obligatoire dans ce cas.
 *
 * `colonne` : la colonne des blocs où cette note se lit déjà, quand elle en a
 * une (`colonneDuLancement`).
 *
 * `noteDeLObjectif` : `noter` est la note de l'objectif lancé
 * (`noteDuLancement`, celle du classeur de l'écran). Le seuil de la sélection
 * remonte alors à l'appariement, qui saute les paires qui ne peuvent pas le
 * dépasser (seuilDeNote.ts) : mêmes builds gardés, et `trouves` ne compte
 * plus que ce qui n'a pas été sauté. ⚠️ Jamais avec une autre note : la borne
 * de l'appariement est celle de l'objectif.
 *
 * `etape` : une étape d'« Exhaustif », versée dans la sélection qu'elle
 * partage avec les autres (`apparierNode`) ; `candidates` reste vide et
 * `trouves` compte cette étape seule, doublons des précédentes compris.
 *
 * `utiles` : ne prendre que les demi-builds utiles, et combien au plus
 * (`TropDeDemiBuilds` au-delà) ; comme le Worker de recherche.
 */
export async function runSearchToCompletion(params: SearchParams,
  options: { noter?: NoterSelection; colonne?: ColonneDeNote | null; noteDeLObjectif?: boolean; etape?: SelectionDesMeilleurs; utiles?: ((demiBuilds: DemiBuildsSurs) => number) | null } = {}): Promise<TimedSearchResult> {
  if (params.auDelaDuPlafond && !options.noter) throw new Error('Au-delà du plafond, le CLI doit savoir noter les builds pour garder les meilleurs');
  const [bundleMoities, cheminBundle] = await Promise.all([ensureBuildHalfBundle(), assurerBundleAppariementRapide()]);
  const t0 = performance.now();
  const prepared = prepareSearch(params);
  const tPrepared = performance.now();
  if (!prepared) {
    return {
      candidates: [], explored: 0, truncated: false, nearMissByCondition: [], globalNearMiss: null, sansHeuristique: true,
      prepMs: tPrepared - t0, buildWallMs: 0, pairingMs: 0, totalMs: tPrepared - t0,
    };
  }

  let { bucketsA, bucketsB } = options.utiles ? moitiesUtiles(prepared, params.combosOrderMode, options.utiles(prepared.demiBuildsSurs)) : await construireMoitiesEnParallele(prepared, params, bundleMoities);
  const tBuild = performance.now();

  // Comme le Worker de recherche : `sansHeuristique` lu sur les compartiments de la construction, puis les
  // tranches de note au-delà du plafond (tranchesDeNote.ts), qui les remplacent (l'appariement ne tient que ce
  // qu'il parcourt), puis relevé, contrat et encodage une fois, repris par l'appariement.
  const sansHeuristique = sansHeuristiqueDe(prepared, bucketsA, bucketsB);
  ({ bucketsA, bucketsB } = compartimentsDuParcours(prepared, params, bucketsA, bucketsB));
  const espace = analyserEspace(prepared, bucketsA, bucketsB);
  const totalPaires = espace.releve.total;
  const selection = options.etape ?? (params.auDelaDuPlafond
    ? new SelectionDesMeilleurs(params.maxCollected ?? MAX_COLLECTED, options.noter!, undefined, options.colonne ?? null) : undefined);
  const dejaRecus = selection?.trouves ?? 0;
  // Le seuil d'une étape part de celui que les précédentes ont atteint.
  const seuil = selection && options.noteDeLObjectif ? new SeuilDeNote() : undefined;
  if (selection) seuil?.relever(selection.seuilDEntree);
  const { resultat: result } = await apparierNode({ params, prepared, bucketsA, bucketsB, totalPaires, espace,
    regime: regimeAppariement(totalPaires, espace.motifContrat),
    travailleurs: nombreDeTravailleurs(availableParallelism(), null), startedAt: prepared.startedAt, cheminBundle, selection,
    ...(options.etape ? { etape: true } : {}), ...(seuil ? { seuil } : {}) });
  const tEnd = performance.now();

  return {
    ...result,
    sansHeuristique,
    poolsSurs: prepared.poolsSurs,
    demiBuildsSurs: prepared.demiBuildsSurs,
    ...(selection ? { trouves: selection.trouves - dejaRecus } : {}),
    prepMs: tPrepared - t0,
    buildWallMs: tBuild - tPrepared,
    pairingMs: tEnd - tBuild,
    totalMs: tEnd - t0,
  };
}
