// Le cœur du harnais : il ORCHESTRE les fonctions de production et OBSERVE
// ce qu'elles font. Il ne réimplémente AUCUNE étape algorithmique.
//
// La séquence exécutée ici est celle de `runeBuildOptim.worker.ts`, c'est-à-
// dire du chemin de production : `prepareSearch` → moitiés typées dans leurs
// Workers → `compterPaires` et contrat numérique → `lancerAppariement`,
// en compact et avec les crédits de l'écran → `sortCandidates`.
//
// ⚠️ **Pourquoi le harnais orchestre lui-même au lieu d'appeler
// `runSearchToCompletion`** : ce dernier fait prepare + build + pair d'un
// bloc. Piloter étage par étage est nécessaire pour `arretApres`, les
// observations et les temps par phase. Aucune étape n'est pour autant
// recréée : chaque appel est celui de la prod.
//
// ⚠️ **Le régime n'est pas un choix offert à l'utilisateur.** Par défaut le
// harnais applique le MÊME seuil que la production
// (`PARALLEL_PAIRING_THRESHOLD` contre `totalPairCount`), donc il est fidèle
// par construction, et il affiche lequel s'est appliqué et pourquoi. Forcer
// un régime reste possible — c'est un override, marqué comme tel.

import { contexteResultat } from '../../src/lib/contexteResultat';
import { classerEnLocal } from '../../src/lib/classementCompact';
import { triDesResultats } from '../../src/lib/colonnesResultats';
import {
  ALL_STAT_KEYS,
  Bucket,
  BuildCandidate,
  HalfCombo,
  NearMiss,
  PER_STAT_KEEP,
  PER_STAT_KEEP_OBJECTIVE,
  PrepareStage,
  PrepareStageObserver,
  PreparedSearch,
  SearchParams,
  SearchResult,
  bucketPairFeasibleMin,
  candidateMetricTotal,
  comboAFeasible,
  diagnoseFeasibility,
  mainStatFilteredBySlot,
  objectiveKeysOf,
  CHECKPOINT_EVERY,
  prepareSearch,
  rankBlockingConditions,
  relevance,
  runeContribution,
  satisfiesSets,
  weightedContribution,
} from '../../src/lib/runeBuildOptim';
// ⚠️ Les DEUX fonctions que `pairBuckets` appelle pour décider d'accepter une
// paire, prises TELLES QUELLES — l'étage 0 du build cible ne recopie aucune
// règle de compatibilité de sets.
import { activeSets } from '../../src/lib/effects';
import { missingSets } from '../../src/lib/recoMatch';
import { availableParallelism } from 'os';
import { PARALLEL_PAIRING_THRESHOLD, nombreDeTravailleurs, regimeAppariement } from '../../src/workers/parallelPairing';
import { releverLignes, verifierContrat, verifierEtEncoder } from '../../src/lib/appariementRapide';
import { ColonnesCandidats, identifiantsDesCandidats } from '../../src/lib/candidatsCompacts';
import { CompartimentType, objetsDesCompartiments } from '../../src/lib/demiBuildsTypes';
import { RuneDetail } from '../../src/types';
import { buildRealDamageContext } from './realDamageCli';
import { loadMonstersList } from './monstersData';
import { DEFAULT_DAMAGE_SETUP } from '../../src/lib/damage';
import { ConfigResolue, resoudreConfig } from './diagnosticConfig';
import { apparierNode, assurerBundleAppariementRapide } from './appariementRapideNode';
import type { IssueDuTri } from '../../src/lib/constructionTriee';
import { construireMoitiesEnParallele, ensureBuildHalfBundle } from './buildHalvesNode';
// ⚠️ `import type` IMPÉRATIF : `build-half-worker.ts` exécute du code au
// chargement (`workerData`, `parentPort!`). Un import de valeur le ferait
// tourner dans le fil principal — même précaution que perf-battery.ts.
import type { MemoireMoitie, ProgressionMoitie } from './build-half-worker';
import {
  AdmissibiliteBuild,
  AdmissibiliteRune,
  AppariementBuildCible,
  ArretApres,
  Completude,
  ConfigHarnais,
  DemiBuildCombo,
  DecouverteBuildCible,
  DetailDemiBuild,
  JalonRendement,
  DetailFiltrage,
  DistributionIntervalles,
  EtagePopulation,
  Faisabilite,
  NatureEtage,
  ProgressionConstruction,
  ProgressionMoitieRendue,
  QuasiSucces,
  RegimeAppariement,
  ResultatHarnais,
  RetentionConstruction,
  RetentionMoitie,
  SerieTemps,
  TempsParPhase,
  TaillesParEtage,
  TraceSurvie,
  Verdict,
  VerdictBuildCible,
} from './diagnosticTypes';

/**
 * La nature de chaque étage de préparation — ce qui décide de ce qu'une
 * disparition SIGNIFIE.
 *
 * ⚠️ `filterslot` est `mixte`, jamais `heuristique` : il contient AUSSI un
 * élagage SÛR en tête (le cas « combo à coût complet », documenté avec sa
 * preuve dans `filterSlot`). Le classer purement heuristique rendrait le
 * verdict faux dans un sens, purement sûr dans l'autre.
 */
const NATURE_ETAGE: Record<PrepareStage, NatureEtage> = {
  mainstat: 'contrainte',
  dominance: 'sûr',
  feasibility: 'sûr',
  filterslot: 'mixte',
};

const SIGNIFICATION: Record<NatureEtage, string> = {
  contrainte: 'ne satisfait pas une exigence posée (statistique principale imposée)',
  sûr: 'PROUVÉ : ne peut entrer dans aucun build valide — jamais un rejet heuristique',
  mixte:
    'écartée par le pré-filtrage — ⚠️ AMBIGU : `filterSlot` élague sûrement (combo à coût complet) ET retient ' +
    'heuristiquement (top-K). Sans autre indice, on ne peut PAS conclure que la rune était inutile.',
};

const ORDRE_ETAGES: PrepareStage[] = ['mainstat', 'dominance', 'feasibility', 'filterslot'];

/** Un passage complet, mesuré. Rejoué à l'identique par répétition. */
interface Passage {
  prepared: PreparedSearch | null;
  etages: EtagePopulation[];
  taillesParEtage: TaillesParEtage[];
  /**
   * Le pool RÉEL en entrée de `filterSlot` (sortie de l'étage `feasibility`),
   * conservé pour `detailFiltrage` — jamais recalculé, lu depuis `onStage`.
   */
  feasibilityBySlot?: RuneDetail[][];
  bucketsA?: CompartimentType[];
  bucketsB?: CompartimentType[];
  totalPairs?: number;
  regime?: RegimeAppariement;
  /** Pourquoi le noyau ne prend pas l'appariement (`verifierContrat`), `null` s'il le prend. */
  motifContrat?: string | null;
  /** Workers de l'appariement parallèle, par la règle de production sur cette machine. */
  travailleurs?: number;
  resultat?: SearchResult;
  msPreparation: number;
  /** Le temps RÉEL de la phase — le maximum des deux fils, pas leur somme. */
  msDemiBuilds: number;
  /** Coût interne à chaque fil : diagnostic du DÉSÉQUILIBRE entre moitiés. */
  msDemiBuildA?: number;
  msDemiBuildB?: number;
  /** Relevé mémoire de fin de fil, un tas par moitié. */
  memoireA?: MemoireMoitie;
  memoireB?: MemoireMoitie;
  /** A₂ — les intervalles bruts entre `BuildingProgress`. OPT-IN. */
  progressionA?: ProgressionMoitie;
  progressionB?: ProgressionMoitie;
  tri?: IssueDuTri;
  msAppariement: number;
  /** L'instant de découverte et la courbe. Absent sans cible complète. */
  decouverte?: ObservateurDecouverte;
  msTotal: number;
}

/**
 * Ce qu'une `ConfigHarnais` porte EN PLUS de ce que `resoudreConfig`
 * consomme — l'orchestration, pas la configuration du moteur.
 *
 * ⚠️ `ConfigHarnais` satisfait ce type par construction : c'est ce qui
 * permet à `executerHarnais` de relayer sa config telle quelle.
 */
export interface OptionsHarnais {
  arretApres?: ArretApres;
  suivre?: number[];
  blocages?: boolean;
  /** A₂ — OPT-IN, voir `ConfigHarnais.horodaterProgression`. */
  horodaterProgression?: boolean;
  repetitions?: number;
}

/**
 * ⚠️ **La configuration est résolue UNE SEULE FOIS, par l'appelant.**
 *
 * `executerHarnais(config)` la résolvait à son tour alors que le CLI venait
 * de le faire pour afficher le palier 1 — donc DEUX résolutions par run. Ce
 * n'était pas qu'un coût : en mode recette, la seconde relit l'export de
 * compte et la recette sur le disque, qui ont pu changer entre-temps. Le
 * palier 1 pouvait alors décrire une configuration qui n'est PAS celle qui
 * s'exécute, sans que rien ne le dise — c'est-à-dire exactement la garantie
 * que le palier 1 existe pour donner (« challenger la configuration
 * d'un run AVANT de le laisser tourner vingt minutes »).
 *
 * En mode synthétique le pool était reconstruit une seconde fois ; la seed
 * le rend identique, mais le défaut conceptuel était le même.
 */
export async function executerHarnaisResolu(
  resolue: ConfigResolue,
  options: OptionsHarnais = {}
): Promise<ResultatHarnais> {
  const resultat = await deroulerHarnais(resolue, options);
  // ⚠️ **Le verdict est assemblé à UN SEUL endroit, après TOUS les points
  // d'arrêt.** Le calculer à chaque retour anticipé aurait multiplié les
  // versions d'un raisonnement qui doit rester unique — et un arrêt qui
  // l'oublierait ne se verrait pas. Il ne calcule rien : il ORDONNE les
  // étages déjà observés, et rend `NON_OBSERVABLE` partout où l'observation
  // s'est arrêtée avant la réponse.
  if ((options.suivre ?? []).length === 6) {
    resultat.verdictBuildCible = verdictBuildCible(resultat, options.suivre!, resolue);
  }
  return resultat;
}

async function deroulerHarnais(
  resolue: ConfigResolue,
  options: OptionsHarnais = {}
): Promise<ResultatHarnais> {
  const arretApres: ArretApres = options.arretApres ?? 'classement';
  const repetitions = Math.max(1, options.repetitions ?? 1);
  const avertissements = [...resolue.avertissements];
  if (options.horodaterProgression && irAuDelaDeLaPreparation(options.arretApres ?? 'classement')) avertissements.push(AVERTISSEMENT_A2_SANS_TRI);

  // ⚠️ Les DEUX bundles sont produits UNE FOIS, AVANT la première mesure : le
  // coût d'esbuild ne doit jamais entrer dans un temps mesuré. Celui des
  // moitiés est préparé dès qu'on ira au-delà de la préparation ; celui des
  // tranches d'appariement seulement si l'appariement aura lieu.
  const bundleMoities = irAuDelaDeLaPreparation(arretApres) ? await ensureBuildHalfBundle() : null;
  const bundleTranches = doitPouvoirParalleliser(arretApres) ? await assurerBundleAppariementRapide() : null;

  const passages: Passage[] = [];
  for (let i = 0; i < repetitions; i++) {
    passages.push(
      await unPassage(
        resolue,
        arretApres,
        bundleMoities,
        bundleTranches,
        options.horodaterProgression ?? false,
        // La découverte n'a de sens qu'avec les SIX identifiants, la
        // même condition d'entrée que `verdictBuildCible` juste en dessous.
        (options.suivre ?? []).length === 6 ? options.suivre! : null
      )
    );
  }
  // ⚠️ Le DERNIER passage sert de source aux résultats non temporels. Tous
  // sont identiques par construction (mêmes paramètres, même pool, ordre de
  // collecte séquentiel dans les deux régimes) SAUF sous une troncature par
  // le temps, et sauf l'instant de découverte d'une cible en parallèle, qui
  // dépend de l'arrivée des morceaux.
  const dernier = passages[passages.length - 1];

  const resultat: ResultatHarnais = {
    source: resolue.source,
    descriptionSource: resolue.descriptionSource,
    parametres: resolue.parametres,
    fidelite: resolue.fidelite,
    avertissements,
    arretApres,
    preparation: dernier.taillesParEtage,
    suivi: (options.suivre ?? []).map((id) => {
      const trace = suivrePiece(id, resolue.poolInitial, dernier.etages);
      // ⚠️ Le rang dans `filterSlot` n'a de sens QUE pour une rune qui a
      // atteint son entrée réelle (sortie de `feasibility`) — pas pour une
      // rune déjà écartée avant.
      if (dernier.feasibilityBySlot && trace.parEtage.find((e) => e.etage === 'feasibility')?.present) {
        const slot = resolue.poolInitial.find((r) => r.id === id)?.slot;
        if (slot != null) trace.detailFiltrage = detailFiltrage(id, dernier.feasibilityBySlot[slot - 1], resolue.params);
      }
      return trace;
    }),
    bornesFaisabilite: bornes(dernier.prepared),
    faisabilite: evaluerFaisabilite(resolue.params),
  };
  // ⚠️ **ÉTAGE 0 — placé ICI, c'est-à-dire AVANT tous les retours anticipés.**
  // L'admissibilité à l'entrée ne dépend d'aucune phase, elle ne coûte rien,
  // et elle doit être rendue même sur une configuration invalide ou un arrêt
  // dans la préparation : c'est elle qui empêche d'attribuer au moteur une
  // absence causée par l'ENTRÉE. Déclenchée par SIX identifiants suivis,
  // sans option séparée — même extension du suivi générique que
  // `detailDemiBuilds` pour trois.
  if ((options.suivre ?? []).length === 6) {
    resultat.admissibiliteBuildCible = admissibiliteBuild(options.suivre!, resolue.params);
  }
  // ⚠️ Les blocages sont calculés soit sur demande, soit quand la
  // configuration n'a AUCUNE issue — c'est-à-dire au seul moment où ils
  // servent, et jamais « au cas où » sur une recherche qui a bien abouti.
  if ((options.blocages ?? false) || dernier.prepared == null) {
    resultat.faisabilite.blocages = evaluerBlocages(resolue.params);
  }

  if (dernier.prepared == null) {
    // ⚠️ `prepareSearch` renvoie `null` quand un emplacement est VIDE après
    // filtrage. Ce n'est pas un verdict sur le build : c'est une
    // configuration qui ne peut rien produire, et le dire — avec sa CAUSE —
    // est tout l'objet de la complétude (« jamais un 0 candidat nu »).
    resultat.completude = {
      complet: false,
      explored: 0,
      totalPairs: 0,
      configurationInvalide: causeConfigurationInvalide(resolue.params, dernier.taillesParEtage),
    };
    // ⚠️ La préparation a bel et bien TOURNÉ, et son temps est mesuré : le
    // jeter ici recréerait le défaut corrigé juste en dessous, à un second
    // endroit. Une configuration invalide n'est pas une raison de taire ce
    // qu'elle a coûté.
    resultat.temps = agregerTemps(passages, arretApres, false);
    return resultat;
  }

  // ⚠️ **Les temps sont rendus AUSSI sur un arrêt DANS la préparation.** Ce
  // retour agrège les temps AVANT de rendre : sinon le harnais mesurerait la
  // préparation — N fois si `--repetitions` le demande — puis JETTERAIT les N
  // relevés. `--arret=filterslot`, qui est le point d'arrêt naturel de la
  // question « que produit la préparation, et à quel prix ? », ne répondait
  // qu'à la première moitié.
  if (estEtagePreparation(arretApres)) {
    resultat.temps = agregerTemps(passages, arretApres, false);
    return resultat;
  }

  const combosA = dernier.bucketsA!.reduce((s, b) => s + b.combos.length, 0);
  const combosB = dernier.bucketsB!.reduce((s, b) => s + b.combos.length, 0);
  resultat.demiBuilds = {
    compartimentsA: dernier.bucketsA!.length,
    compartimentsB: dernier.bucketsB!.length,
    combosA,
    combosB,
    retention: retentionConstruction(dernier.taillesParEtage, combosA, combosB),
    tri: dernier.tri!,
    memoire: { A: dernier.memoireA!, B: dernier.memoireB!, caveat: CAVEAT_MEMOIRE },
    // ⚠️ Absent quand l'horodatage n'a pas été demandé — A₂ est le seul
    // instrument A-INSTRUMENTÉ du harnais, donc le seul qui se paie.
    ...(dernier.progressionA != null && dernier.progressionB != null
      ? {
          progression: progressionConstruction(
            dernier.taillesParEtage,
            dernier.progressionA,
            dernier.progressionB
          ),
        }
      : {}),
  };
  // ⚠️ Déclenché AUTOMATIQUEMENT, sans option séparée : dès que `--suivre`
  // porte exactement les 3 runes d'UNE moitié (3 emplacements distincts,
  // 1-3 ou 4-6), c'est un demi-build suivi — extension naturelle du suivi
  // générique plutôt qu'une deuxième surface de configuration.
  // ⚠️ Les deux moitiés sont résolues UNE fois : `detailDemiBuilds` (le rang
  // lisible) et l'étage 4 (la paire de compartiments à évaluer) doivent
  // parler des mêmes trios, sans quoi ils pourraient se contredire.
  const moities = moitiesSuivies(options.suivre ?? [], resolue.poolInitial);
  // Les diagnostics de suivi lisent les runes ; le chemin sans suivi garde
  // ses colonnes. Ces conversions ont lieu hors des chronos de phase.
  const objetsA = moities.A ? objetsDesCompartiments(dernier.bucketsA!, dernier.prepared!.filtered) : [];
  const objetsB = moities.B ? objetsDesCompartiments(dernier.bucketsB!, dernier.prepared!.filtered) : [];
  {
    const detail: DetailDemiBuild[] = [];
    if (moities.A) detail.push(detailDemiBuild('A', moities.A, objetsA, dernier.prepared!.retentionKeys));
    if (moities.B) detail.push(detailDemiBuild('B', moities.B, objetsB, dernier.prepared!.retentionKeys));
    if (detail.length > 0) resultat.detailDemiBuilds = detail;
  }
  resultat.regime = {
    applique: dernier.regime!,
    totalPairs: dernier.totalPairs!,
    seuil: PARALLEL_PAIRING_THRESHOLD,
    // ⚠️ Lu sur la config RÉSOLUE, jamais re-dérivé des overrides bruts :
    // c'est `resoudreConfig` qui décide si un régime a été forcé, et le
    // harnais ne doit pas pouvoir répondre autrement qu'elle.
    force: resolue.regimeForce != null,
    explication:
      (resolue.regimeForce != null
        ? `régime FORCÉ (${resolue.regimeForce}) — ⚠️ ne décrit la production que par coïncidence`
        : dernier.regime === 'parallele'
          ? `totalPairs ≥ seuil → PARALLÈLE (${dernier.travailleurs} Workers, nombreDeTravailleurs de cette machine), comme la production pour ce cas`
          : dernier.totalPairs! >= PARALLEL_PAIRING_THRESHOLD
            ? 'totalPairs ≥ seuil mais hors contrat numérique du noyau → SÉQUENTIEL, comme la production pour ce cas'
            : `totalPairs < seuil → SÉQUENTIEL, comme la production pour ce cas`) +
      (dernier.motifContrat ? ` ; appariement par pairBuckets (contrat numérique non tenu : ${dernier.motifContrat})` : ''),
  };
  resultat.temps = agregerTemps(passages, arretApres, true);

  if (arretApres === 'demi-builds') return resultat;

  resultat.completude = evaluerCompletude(dernier.resultat!, dernier.totalPairs!, resolue.params);
  if (dernier.resultat!.traceur) resultat.traceCandidat = dernier.resultat!.traceur;
  // Le résultat brut, entier — voir `ResultatHarnais.brut`.
  resultat.brut = dernier.resultat;

  // ⚠️ Le classement complet n'est payé que s'il sert : un `--arret=appariement`
  // sans build cible n'a rien à classer.
  if (arretApres === 'appariement' && !(moities.A && moities.B)) return resultat;

  // ⚠️ **Phase D : TOUJOURS par `sortCandidates`.** `SearchResult.candidates`
  // sort dans l'ordre de COLLECTE de l'appariement, pas classé par
  // l'objectif : `candidates[0]` n'est pas le meilleur build. Un diagnostic
  // a déjà conclu « le moteur manque un build meilleur » en lisant ce
  // premier élément — le build cherché était au rang 6.
  const { classes, total } = classer(dernier.resultat!.candidates, resolue);

  // ── ÉTAGES 4-5 du build cible : la paire a-t-elle été explorée, et à quel
  // RANG la cible sort-elle ? ⚠️ Le rang est pris sur `classes`, la liste
  // ENTIÈRE — jamais sur le top rendu ci-dessous, qui est déjà coupé.
  // ── QUAND la cible est apparue, et à quel rythme les candidats se
  // sont accumulés. ⚠️ Lu sur le DERNIER passage, comme tout le reste des
  // grandeurs non temporelles — et rendu avec ses trois marques, jamais nu.
  if (dernier.decouverte && dernier.totalPairs != null) {
    resultat.decouverteBuildCible = rendreDecouverte(
      dernier.decouverte,
      dernier.totalPairs,
      dernier.regime!,
      resultat.completude
    );
  }

  if (moities.A && moities.B) {
    resultat.appariementBuildCible = appariementBuildCible(
      moities.A,
      moities.B,
      dernier.prepared!,
      objetsA,
      objetsB,
      classes,
      total
    );
  }

  if (arretApres === 'appariement') return resultat;

  resultat.meilleurs = classes.slice(0, TAILLE_TOP_RENDU).map((c) => ({ runeIds: c.runeIds, total: total(c) }));

  // ⚠️ **Une recherche qui aboutit à ZÉRO candidat est l'autre moment où les
  // blocages servent** — et le plus trompeur : la configuration était valide,
  // la recherche est allée au bout, et pourtant rien. Sans ce classement,
  // l'utilisateur n'a aucune prise sur ce qu'il faudrait relâcher. ⚠️ Les
  // PREUVES (au-dessus) restent la première chose à lire : si l'une d'elles
  // dit « impossible », le classement des blocages ne fait que confirmer.
  if (resultat.meilleurs.length === 0 && resultat.faisabilite.blocages == null) {
    resultat.faisabilite.blocages = evaluerBlocages(resolue.params);
  }
  // ⚠️ Sous-produit GRATUIT de `pairBuckets` (voir docs/03-developpeur/optimizer/
  // (diagnostics), « Quasi-succès à l'appariement ») — jamais recalculé, seulement mis en forme.
  // Rendu SEULEMENT quand `meilleurs` est vide : sinon rien à chercher.
  if (resultat.meilleurs.length === 0) {
    resultat.quasiSucces = evaluerQuasiSucces(dernier.resultat!, resolue);
  }
  return resultat;
}

/**
 * La signature historique — CONSERVÉE. Elle résout la configuration puis
 * délègue, ce qui reste correct pour tout appelant qui n'a pas déjà besoin
 * de la configuration résolue (les tests, notamment : ils la passent en
 * déclaratif et ne rendent aucun palier 1).
 *
 * ⚠️ `ConfigHarnais` satisfait `OptionsHarnais` par construction — elle est
 * donc relayée telle quelle, sans recopie champ à champ, qui serait
 * exactement le genre d'endroit où un champ ajouté plus tard s'oublierait.
 */
export async function executerHarnais(config: ConfigHarnais): Promise<ResultatHarnais> {
  return executerHarnaisResolu(resoudreConfig(config), config);
}

/* --------------------------------------------------------------------------
 * Taux de rétention de la CONSTRUCTION
 * ----------------------------------------------------------------------- */

/**
 * ⚠️ **Niveau A-passif : les deux nombres sont DÉJÀ rendus.** Le produit des
 * trois longueurs de `filtered` par moitié vient de l'étage `filterslot`
 * observé par `onStage` — et c'est EXACTEMENT le tableau que
 * `prepareSearch` renvoie comme `prepared.filtered`, donc celui que
 * `construireMoitiesEnParallele` passe aux deux fils (`slotIdxs` [0,1,2] et
 * [3,4,5]). Rien n'est reconstruit, rien ne peut diverger.
 *
 * ⚠️ Ce que ça TRANCHE : si A a trois fois le produit brut de B et retient
 * autant, l'hypothèse « plafonnement par `bucketCap` » est étayée — sans
 * aucune instrumentation. Ce que ça ne tranche PAS : voir la règle
 * d'interprétation ci-dessous, qui part AVEC le résultat.
 */
function retentionConstruction(taillesParEtage: TaillesParEtage[], combosA: number, combosB: number): RetentionConstruction {
  const filterslot = taillesParEtage.find((t) => t.etage === 'filterslot')!.parEmplacement;
  const moitie = (idx: number[], retenus: number): RetentionMoitie => {
    const parEmplacement = idx.map((i) => filterslot[i]);
    const produitBrut = parEmplacement.reduce((p, n) => p * n, 1);
    return { produitBrut, parEmplacement, retenus, taux: produitBrut > 0 ? retenus / produitBrut : 0 };
  };
  return {
    A: moitie([0, 1, 2], combosA),
    B: moitie([3, 4, 5], combosB),
    regleInterpretation: REGLE_INTERPRETATION_RETENTION,
  };
}

/**
 * ⚠️ **La règle d'interprétation, imprimée AVEC le résultat** — pas laissée
 * à une prose à part, au même titre que l'`avertissementComparaison` qui
 * accompagne déjà toute mesure de temps. « Resserre sans démontrer » est
 * une formulation trop faible : ce taux peut produire une causalité FAUSSE.
 */
/* --------------------------------------------------------------------------
 * Cartographie de l'ÉLAGAGE (A₂, A-INSTRUMENTÉ)
 * ----------------------------------------------------------------------- */

/**
 * ⚠️ **Niveau A-INSTRUMENTÉ, et ce que ça coûte est dit.** A₁ et A₁ bis
 * combinent des valeurs DÉJÀ rendues ; A₂, lui, ASSOCIE un horodatage à des
 * événements que la production émet déjà. Le principe fondateur tient — le
 * harnais orchestre et observe, il ne réimplémente aucune étape, aucun
 * `yield` n'est ajouté, rien de `src/` n'est touché — mais « A » ne veut pas
 * dire « sans coût » : il y a un `performance.now()` par rune extérieure
 * dans le worker, le périmètre exact de l'horloge doit voyager avec les
 * chiffres, et le surcoût doit être MESURÉ, jamais argumenté.
 *
 * ⚠️ **Rien n'est recalculé** : les intervalles viennent du fil qui a
 * réellement construit la moitié, `runesExterieures` est le `total` annoncé
 * par `BuildingProgress`, et le diviseur arithmétique est pris sur le MÊME
 * tableau `filtered` que le taux de rétention — donc sur le pool qui
 * est réellement entré dans `buildBuckets`.
 */
function progressionConstruction(
  taillesParEtage: TaillesParEtage[],
  brutA: ProgressionMoitie,
  brutB: ProgressionMoitie
): ProgressionConstruction {
  const filterslot = taillesParEtage.find((t) => t.etage === 'filterslot')!.parEmplacement;
  // ⚠️ `buildBuckets` boucle sur `slotIdxs[0]` (l'emplacement EXTÉRIEUR) et
  // parcourt `slotIdxs[1]`/`slotIdxs[2]` à l'intérieur — les fils reçoivent
  // [0,1,2] et [3,4,5], d'où les deux paires d'indices ci-dessous.
  return {
    A: moitieRendue(brutA, [filterslot[1], filterslot[2]]),
    B: moitieRendue(brutB, [filterslot[4], filterslot[5]]),
    avertissementPortee: AVERTISSEMENT_PORTEE_A2,
    perimetreHorloge: PERIMETRE_HORLOGE_A2,
    coutInstrumentation: COUT_INSTRUMENTATION_A2,
  };
}

function moitieRendue(brut: ProgressionMoitie, interieurs: number[]): ProgressionMoitieRendue {
  const distribution = distributionIntervalles(brut.intervallesMs);
  const diviseur = interieurs.reduce((p, n) => p * n, 1);
  return {
    runesExterieures: brut.runesExterieures,
    prologueMs: brut.prologueMs,
    derniereEtEpilogueMs: brut.derniereEtEpilogueMs,
    distribution,
    divisionParPairesInterieures: {
      diviseur,
      parEmplacementInterieurs: interieurs,
      medianeNs: diviseur > 0 ? (distribution.medianeMs * 1e6) / diviseur : 0,
      libelle: LIBELLE_DIVISION_A2,
    },
  };
}

/**
 * ⚠️ **JAMAIS un scalaire** — c'est la raison d'être d'A₂.
 * Une moyenne écraserait une série possiblement BIMODALE (une rune extérieure
 * dont l'élagage coupe tout au premier test, une autre qui force une
 * exploration profonde) ; c'est cette dispersion qui dit *où* `buildBuckets`
 * coupe. D'où min/médiane/p90/max ET un histogramme : quatre quantiles disent
 * l'étalement, seule la forme dit s'il y a deux bosses.
 */
function distributionIntervalles(intervalles: number[], classes = 12): DistributionIntervalles {
  const n = intervalles.length;
  if (n === 0) {
    return { n: 0, minMs: 0, medianeMs: 0, p90Ms: 0, maxMs: 0, totalMs: 0, histogramme: [] };
  }
  const tries = [...intervalles].sort((x, y) => x - y);
  const quantile = (q: number) => tries[Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1))];
  const minMs = tries[0];
  const maxMs = tries[n - 1];
  // ⚠️ Médiane vraie (moyenne des deux valeurs centrales sur un effectif
  // pair), pas `tries[n>>1]` — sur une série bimodale à deux effectifs
  // proches, l'approximation bascule d'un mode à l'autre selon la parité.
  const medianeMs = n % 2 === 1 ? tries[(n - 1) / 2] : (tries[n / 2 - 1] + tries[n / 2]) / 2;
  const largeur = (maxMs - minMs) / classes;
  const histogramme =
    largeur > 0
      ? Array.from({ length: classes }, (_, k) => ({
          basseMs: minMs + k * largeur,
          hauteMs: minMs + (k + 1) * largeur,
          effectif: 0,
        }))
      : [{ basseMs: minMs, hauteMs: maxMs, effectif: n }];
  if (largeur > 0) {
    for (const v of tries) {
      histogramme[Math.min(classes - 1, Math.floor((v - minMs) / largeur))].effectif++;
    }
  }
  return {
    n,
    minMs,
    medianeMs,
    p90Ms: quantile(0.9),
    maxMs,
    totalMs: intervalles.reduce((s, v) => s + v, 0),
    histogramme,
  };
}

const AVERTISSEMENT_A2_SANS_TRI =
  '⚠️ A₂ observe la construction, que le tri des demi-builds utiles remplace d’ordinaire : ce run s’est construit SANS ' +
  'ce tri, donc ses demi-builds et ses builds ne sont pas exactement ceux de la production.';

/**
 * ⚠️ **La phrase la plus importante d'A₂, et elle part DANS LA SORTIE.**
 * L'instrument est CONSERVÉ bien qu'il ne réponde PAS à la question qui
 * l'avait fait proposer. Sans cette phrase, quelqu'un lira un temps par
 * rune élevé côté A comme « A est plus lent » — conclusion que ces chiffres
 * n'autorisent pas, et classe d'erreur que ce harnais existe pour empêcher.
 */
const AVERTISSEMENT_PORTEE_A2 =
  '⚠️ A₂ NE DÉPARTAGE PAS L’ASYMÉTRIE A/B — IL EN EST INCAPABLE. Le temps par rune extérieure MÉLANGE ' +
  'vitesse d’exécution et taux d’élagage : un temps élevé côté A reste compatible avec « A énumère plus » ' +
  'ET avec « A énumère plus lentement », donc il ne tranche entre aucune des deux. Ce que cette ' +
  'distribution dit, et pour quoi elle est ici : OÙ `buildBuckets` coupe — une série à deux bosses ' +
  'signale des runes extérieures dont l’élagage tombe au premier test à côté d’autres qui forcent une ' +
  'exploration profonde. C’est une information sur la TOPOLOGIE du pool, jamais un verdict de performance. ' +
  'Ce qui trancherait l’asymétrie A/B reste le compteur exact d’énumération (niveau C).';

/**
 * ⚠️ **Le périmètre de l'horloge, imprimé avec la mesure** — sans quoi ces
 * intervalles se relisent comme « le temps passé dans `buildBuckets` », ce
 * qu'ils ne sont pas.
 */
const PERIMETRE_HORLOGE_A2 =
  '⚠️ PÉRIMÈTRE DE L’HORLOGE : un intervalle est mesuré entre deux `gen.next()` du CONSOMMATEUR — il ' +
  'couvre le corps de la boucle extérieure, mais AUSSI la suspension et la reprise du générateur et ce que ' +
  'la coquille fait entre-temps. Ce n’est donc pas « le temps passé dans buildBuckets ». Trois périmètres ' +
  'sont séparés, jamais mélangés : le PROLOGUE (1ᵉʳ next(), aucune rune traitée), la série HOMOGÈNE (un ' +
  'intervalle = le corps d’UNE rune extérieure — c’est la seule sur laquelle une distribution a un sens), ' +
  'et le DERNIER next(), qui exécute la dernière rune PLUS l’épilogue (tri des combos de chaque ' +
  'compartiment, puis tri des compartiments).';

/**
 * ⚠️ **A₂ est AUTO-VÉRIFIANT — le coût ne s'argumente pas, il se mesure.**
 * Mesuré sur les 7 cas réels de `perfShared.ts`, préréglage
 * « Moyen » (80), `--arret=demi-builds`, protocole ENTRELACÉ (témoin, A₂,
 * témoin, A₂…) × 5, estimateur = MINIMUM.
 *
 * ⚠️ **Le différentiel ne conclut RIEN, et c'est le résultat.** Les 14
 * écarts (7 cas × 2 moitiés) vont de −9,6 % à +11,0 %, 7 négatifs et 7
 * positifs, et CHACUN tombe sous son propre plancher de bruit (2,3 % à
 * 46,9 %). Un écart NÉGATIF est la preuve qu'on mesure sous le plancher :
 * une instrumentation ne peut pas accélérer ce qu'elle observe. D'où la
 * borne arithmétique, qui elle tranche.
 */
const COUT_INSTRUMENTATION_A2 =
  '⚠️ COÛT DE L’INSTRUMENTATION, MESURÉ — pas argumenté. Différentiel entrelacé sur les 7 cas ' +
  'réels (préréglage « Moyen », 5 répétitions, estimateur = minimum) : les 14 écarts vont de −9,6 % à ' +
  '+11,0 %, moyenne −0,4 %, et CHACUN tombe sous son propre plancher de bruit (2,3 % à 46,9 %) — sept ' +
  'd’entre eux sont NÉGATIFS, ce qui prouve qu’on mesure sous le plancher plutôt que de démontrer un coût ' +
  'nul. ⚠️ « Invisible sous le bruit » ne veut pas dire « nul » : la borne, elle, est ARITHMÉTIQUE — un ' +
  '`performance.now()` coûte ≈ 47 ns (mesuré à part, boucle témoin déduite), et la moitié la plus lourde ' +
  'des 7 cas compte 196 runes extérieures, soit ≈ 9 µs d’horodatage pour une phase de 4 720 ms : ' +
  '≈ 0,0002 %. C’est trois ordres de grandeur sous le plancher de bruit, ce qui explique qu’aucun ' +
  'protocole différentiel ne puisse le voir.';

/**
 * ⚠️ **Le vocabulaire est IMPOSÉ, et ce libellé est la garde.** Jamais
 * « temps par triplet énumérable » : le compteur d'A₂ ne mesure AUCUNE
 * itération interne.
 */
const LIBELLE_DIVISION_A2 =
  '⚠️ DIVISION ARITHMÉTIQUE, pas une mesure : la médiane des intervalles divisée par |f₁|×|f₂|, le ' +
  'MAJORANT des paires intérieures. Ce n’est PAS un temps par triplet énumérable — aucune itération ' +
  'interne n’est comptée, et les continue de faisabilité et de jokers coupent des sous-arbres entiers ' +
  'sans laisser de trace dans ce compteur.';

const REGLE_INTERPRETATION_RETENTION =
  '⚠️ UNE CORRÉLATION ENTRE RÉTENTION ET TEMPS NE PROUVE PAS QUE LA RÉTENTION EXPLIQUE LE TEMPS. ' +
  'Lire « A retient moins · A est plus lent · donc A est lent parce qu’il travaille plus » est autorisé ' +
  'par la corrélation, jamais démontré par elle. Deux raisons de fond : (1) le produit brut est le ' +
  'MAJORANT de l’énumération, pas l’énumération — les continue de faisabilité et de jokers coupent des ' +
  'sous-arbres entiers sans laisser de trace ; (2) d’autres explications restent ouvertes — distribution ' +
  'des pools, coût des prédicats de faisabilité, profondeur des branches coupées, composition en sets. ' +
  '⚠️ Et ce n’est pas un « rendement » ni une « efficacité » : le ratio ne dit RIEN de la qualité des ' +
  'demi-builds retenus, ni de la probabilité que l’optimum survive.';

/**
 * ⚠️ **Caveat OBLIGATOIRE, imprimé AVEC la mesure**, de la même
 * classe que la note de plateforme sur les temps. Un chiffre de mémoire
 * détaché de cette phrase se relit comme une prédiction de ce que vit
 * l'utilisateur, ce qu'il n'est pas.
 */
const CAVEAT_MEMOIRE =
  '⚠️ Le ramasse-miettes de Node N’EST PAS celui du navigateur : ces chiffres valent pour comparer A à B ' +
  'DANS LE MÊME PROCESSUS, jamais comme prédiction de ce que vit l’utilisateur. ⚠️ Relevé de FIN de fil ' +
  '(arrayBuffers comprend les colonnes hors tas avant transfert ; rss porte sur tout le processus) ' +
  '(palier LÉGER) : il dit ce que la moitié laisse derrière elle, pas son pic instantané, et ne compte ni ' +
  'les pauses de ramassage ni leur durée — le PerformanceObserver sur gc reste ÉCARTÉ tant que ce relevé ' +
  'ne montre pas d’écart, son propre coût s’insérant dans la phase qu’il mesurerait.';

function evaluerQuasiSucces(resultat: SearchResult, resolue: ConfigResolue): NonNullable<ResultatHarnais['quasiSucces']> {
  const runeById = new Map(resolue.poolInitial.map((r) => [r.id, r]));
  const metric = resolue.params.metric;
  const versQuasiSucces = (miss: NearMiss): QuasiSucces => ({
    runeIds: miss.runeIds,
    total: candidateMetricTotal(miss, runeById, metric, resolue.params.plafondEfficience ?? null),
    manques: miss.shortfalls.map((s) => ({ stat: s.key, borne: s.kind, demande: s.requested, atteint: s.actual, manque: s.shortfall })),
  });
  return {
    parCondition: resultat.nearMissByCondition.map((e) => ({ stat: e.key, borne: e.kind, quasiSucces: versQuasiSucces(e.miss) })),
    global: resultat.globalNearMiss ? versQuasiSucces(resultat.globalNearMiss) : null,
  };
}

/* --------------------------------------------------------------------------
 * Un passage complet
 * ----------------------------------------------------------------------- */

/**
 * Le relevé d'un passage de préparation — ce que l'observateur `onStage`
 * accumule, étage par étage.
 *
 * ⚠️ **Extrait de `unPassage` pour une raison précise, pas par goût du
 * découpage.** Ce corps est le SEUL travail que le harnais ajoute à l'intérieur
 * de la fenêtre chronométrée de `prepareSearch` : `temps.preparation` n'est donc
 * pas un temps de `prepareSearch` PUR, et personne ne savait de combien. Le
 * mesurer depuis un script demandait de pouvoir appeler **exactement ce
 * corps-là** — retaper une copie aurait mesuré la copie, la classe d'erreur que
 * la discipline « fidélité des scripts de diagnostic » existe pour empêcher. Inline et non
 * exporté, c'était impossible ; nommé, ça devient une mesure honnête.
 */
export interface RelevePreparation {
  etages: EtagePopulation[];
  taillesParEtage: TaillesParEtage[];
  /**
   * Le pool RÉEL en entrée de `filterSlot` (sortie de l'étage `feasibility`),
   * conservé pour `detailFiltrage` — jamais recalculé, lu depuis `onStage`.
   */
  feasibilityBySlot?: RuneDetail[][];
  observateur: PrepareStageObserver;
}

/**
 * ⚠️ Le corps est rigoureusement celui qui vivait dans `unPassage` — un
 * `Set` d'identifiants par étage, plus les longueurs par emplacement. C'est
 * O(taille du pool) sur 4 étages, contre une préparation dominée par le O(n²)
 * de `pruneDominated` : le raisonnement dit « négligeable », et c'est
 * précisément ce que cette extraction permet enfin de VÉRIFIER au lieu de
 * l'affirmer.
 */
export function releverPreparation(): RelevePreparation {
  const releve: RelevePreparation = {
    etages: [],
    taillesParEtage: [],
    observateur: () => {},
  };
  releve.observateur = (stage, bySlot) => {
    releve.etages.push({ nom: stage, nature: NATURE_ETAGE[stage], presents: new Set(bySlot.flat().map((r) => r.id)) });
    releve.taillesParEtage.push({
      etage: stage,
      nature: NATURE_ETAGE[stage],
      parEmplacement: bySlot.map((l) => l.length),
      total: bySlot.reduce((s, l) => s + l.length, 0),
    });
    if (stage === 'feasibility') releve.feasibilityBySlot = bySlot;
  };
  return releve;
}

/**
 * Met l'observateur en forme — et lui attache ses TROIS marques, qui ne se
 * déduisent pas de la valeur : la granularité, la reproductibilité selon le
 * régime, et ce qu'une absence autorise à conclure sur un run tronqué.
 *
 * ⚠️ **La marque voyage avec le chiffre.** Même doctrine que
 * `coutInstrumentation` pour A₂ et `perimetrePreparation` pour les temps :
 * rangée dans une spec, elle serait lue une fois et perdue ; portée par la
 * valeur, elle part avec chaque `--json` collé dans une conversation.
 */
function rendreDecouverte(
  obs: ObservateurDecouverte,
  totalPairs: number,
  regime: RegimeAppariement,
  completude: Completude | undefined
): DecouverteBuildCible {
  const sequentiel = regime === 'sequentiel';
  const trouvee = obs.exploredALaDecouverte !== null;
  const tronque = completude ? !completude.complet : false;
  return {
    exploredALaDecouverte: obs.exploredALaDecouverte,
    fractionExploree: trouvee && totalPairs > 0 ? obs.exploredALaDecouverte! / totalPairs : null,
    jalons: obs.jalons,
    regime,
    granularitePaires: sequentiel ? CHECKPOINT_EVERY : null,
    reproductible: sequentiel,
    ...(trouvee
      ? {}
      : {
          absente: tronque
            ? `JAMAIS VUE AVANT LA COUPE (${completude!.motif}) — ⚠️ ce n’est PAS « le moteur ne la trouve pas ». ` +
              'Sur un run tronqué une absence ne prouve rien, alors qu’une présence est monotone et solide : ' +
              'aucune exploration supplémentaire ne peut retirer un candidat déjà collecté. Relancer complet, ou par quota.'
            : 'JAMAIS VUE, sur un run COMPLET — la cible n’a été produite à aucun moment de l’appariement. ' +
              'Là, et seulement là, l’absence est un résultat.',
        }),
    avertissement:
      `⚠️ CE QUE CET INSTANT EST, ET CE QU’IL N’EST PAS. Il dit QUAND la cible est apparue dans le flux de ` +
      `collecte, en PAIRES explorées — jamais son rang, qui vient de \`sortCandidates\` et décrit un état FINAL. ` +
      `Les deux sont indépendants : une cible peut sortir #1 au classement après avoir été découverte en toute fin ` +
      `d’appariement. ⚠️ C’est un MAJORANT, jamais la paire exacte : ` +
      (sequentiel
        ? `l’appariement séquentiel n’émet un point de passage que toutes les ${CHECKPOINT_EVERY} paires, donc la cible ` +
          'était déjà là quelque part dans les 500 précédentes. ✅ Reproductible : deux runs identiques rendent le même instant.'
        : '⚠️⚠️ le régime PARALLÈLE relève sa progression à chaque PUBLICATION fusionnée, et `explored` y est la SOMME des ' +
          'morceaux déjà fusionnés, préfixe du plan qui avance par bonds selon l’ordre où les fils les rendent. L’ordre des candidats est celui du ' +
          'séquentiel, mais l’instant où l’un d’eux apparaît dépend de l’arrivée des morceaux : ' +
          'DEUX RUNS IDENTIQUES PEUVENT RENDRE DEUX INSTANTS DIFFÉRENTS. Ne comparer deux configurations sur cette ' +
          'grandeur qu’en régime séquentiel, ou en répétant et en mesurant d’abord la dispersion.'),
  };
}

/**
 * ⚠️ **LE prédicat de reconnaissance de la cible, et il n'en existe qu'UN.**
 * Extrait de `appariementBuildCible`, où il vivait en ligne, au moment où
 * l'observateur de découverte a eu besoin de la même question. Deux copies
 * auraient pu diverger sans qu'aucune erreur `tsc` ne le dise — et le harnais
 * aurait alors trouvé la cible par une règle à lui, pas par celle qui décide
 * du rang. C'est la classe d'erreur que la discipline « fidélité des scripts
 * de diagnostic » existe pour empêcher, appliquée au harnais lui-même.
 *
 * L'ordre des identifiants est indifférent : `pairBuckets` assemble une moitié
 * A et une moitié B, l'ordre dans `runeIds` suit les emplacements, jamais
 * l'ordre dans lequel l'utilisateur les a écrits.
 */
export function estLeBuildCible(candidat: { runeIds: number[] }, cibles: number[]): boolean {
  return candidat.runeIds.length === cibles.length && candidat.runeIds.every((id) => cibles.includes(id));
}

/**
 * Les jalons de la courbe de rendement, en % de `totalPairs`.
 *
 * ⚠️ **Les mêmes que ceux de `combos-order-mode-real-account-diag`**, dont
 * cette extension reprend la grandeur : garder les jalons identiques
 * est ce qui permet de comparer un relevé du harnais à ceux déjà consignés
 * dans l'historique, au lieu de repartir de zéro.
 */
export const JALONS_RENDEMENT = [1, 5, 10, 25, 50, 75, 100];

/**
 * L'observateur de DÉCOUVERTE.
 *
 * Il lit les colonnes d'ids des points de passage séquentiels ou des
 * publications parallèles déjà émises, sans ajouter de yield ni matérialiser
 * les fiches. La recherche de la cible cesse dès sa première apparition.
 */
class ObservateurDecouverte {
  exploredALaDecouverte: number | null = null;
  readonly jalons: JalonRendement[] = [];
  private prochainJalon = 0;
  private dernierExplored = 0;
  private derniersCandidats = 0;

  constructor(
    private readonly cibles: number[],
    private readonly totalPairs: number
  ) {}

  /** Point de passage séquentiel ou publication parallèle, avant transfert. */
  observer(explored: number, candidats: ColonnesCandidats, cumul: number): void {
    this.dernierExplored = explored;
    this.derniersCandidats = cumul;
    if (this.exploredALaDecouverte === null) for (const runeIds of identifiantsDesCandidats(candidats)) {
      if (estLeBuildCible({ runeIds }, this.cibles)) { this.exploredALaDecouverte = explored; break; }
    }
    this.avancerJalons(explored, cumul);
  }

  /**
   * Vide tous les jalons que cet `explored` franchit.
   *
   * ⚠️ Un seul point de passage peut en franchir PLUSIEURS d'un coup (500
   * paires sur un espace de 4 096) : la boucle les vide tous, sinon la courbe
   * aurait des trous qu'on lirait comme « rien collecté ».
   *
   * ⚠️ **Appelée AUSSI à la clôture**, et c'est ce qui rend le dernier jalon
   * juste : le jalon 100 % n'est jamais franchi par un `yield` — le générateur
   * rend son `explored` final dans sa valeur de RETOUR, pas dans un point de
   * passage. Sans ce second appel, un run parfaitement COMPLET déclarait son
   * jalon 100 % « jamais atteint ». Trouvé par le test, pas à la relecture.
   */
  private avancerJalons(explored: number, cumul: number): void {
    while (
      this.prochainJalon < JALONS_RENDEMENT.length &&
      this.totalPairs > 0 &&
      explored >= (JALONS_RENDEMENT[this.prochainJalon] / 100) * this.totalPairs
    ) {
      this.jalons.push({ jalonPct: JALONS_RENDEMENT[this.prochainJalon], explored, candidats: cumul, atteint: true });
      this.prochainJalon++;
    }
  }

  /**
   * ⚠️ **La dernière chance, et elle n'est pas une commodité.** Le premier
   * point de passage peut tomber APRÈS que la cible soit entrée dans les
   * candidats : sans ce rattrapage sur le résultat FINAL, une cible trouvée
   * entre deux points de passage serait rendue « jamais vue » — une absence
   * fabriquée, exactement ce que le verdict du build cible interdit.
   */
  cloturer(resultat: SearchResult): void {
    // ⚠️ L'`explored` FINAL vient du résultat, jamais du dernier relevé vu :
    // en séquentiel les relevés tombent aux points de passage, et la fin du
    // parcours peut suivre le dernier ; en parallèle, un relevé par publication
    // fusionnée, dont le dernier vaut le résultat — le prendre au résultat vaut
    // pour les deux régimes.
    this.dernierExplored = Math.max(this.dernierExplored, resultat.explored);
    this.derniersCandidats = Math.max(this.derniersCandidats, resultat.candidates.length);
    if (this.exploredALaDecouverte === null && resultat.candidates.some((c) => estLeBuildCible(c, this.cibles))) {
      this.exploredALaDecouverte = this.dernierExplored;
    }
    // ── D'abord les jalons que l'`explored` FINAL franchit réellement.
    this.avancerJalons(this.dernierExplored, this.derniersCandidats);
    // ⚠️ ENSUITE seulement, les jalons restants sont marqués NON ATTEINTS,
    // jamais remplis en silence avec le dernier état : sur un run tronqué à
    // 0,006 % de son espace, les recopier donnerait une courbe plate qu'on
    // lirait « la collecte a saturé » alors qu'elle n'a pas commencé.
    while (this.prochainJalon < JALONS_RENDEMENT.length) {
      this.jalons.push({
        jalonPct: JALONS_RENDEMENT[this.prochainJalon],
        explored: this.dernierExplored,
        candidats: this.derniersCandidats,
        atteint: false,
      });
      this.prochainJalon++;
    }
  }
}

async function unPassage(
  resolue: ConfigResolue,
  arretApres: ArretApres,
  cheminBundleMoities: string | null,
  cheminBundleTranches: string | null,
  /** A₂. ⚠️ `false` par défaut : l'instrument se paie, il s'assume. */
  horodaterProgression = false,
  /** Les SIX identifiants du build cible, ou `null` : sans cible, rien à découvrir. */
  cibleComplete: number[] | null = null
): Promise<Passage> {
  // ⚠️ Le traceur est un instrument de diagnostic posé sur une COPIE
  // des paramètres — la recette reste la vérité prod ; sans cible complète,
  // `resolue.params` passe tel quel.
  const params: SearchParams = cibleComplete ? { ...resolue.params, traceur: { runeIds: cibleComplete } } : resolue.params;
  const t0 = performance.now();

  // ── Phase A : préparation, observée étage par étage.
  const releve = releverPreparation();
  const prepared = prepareSearch(params, releve.observateur);
  const tPrepare = performance.now();
  const { etages, taillesParEtage } = releve;
  const feasibilityBySlot = releve.feasibilityBySlot;

  const passage: Passage = {
    prepared,
    etages,
    taillesParEtage,
    feasibilityBySlot,
    msPreparation: tPrepare - t0,
    msDemiBuilds: 0,
    msAppariement: 0,
    msTotal: tPrepare - t0,
  };
  if (prepared == null || estEtagePreparation(arretApres)) return passage;

  // ── Phase B : les deux moitiés, construites EN PARALLÈLE sur deux fils —
  // comme la production, qui les confie à deux Web Workers.
  //
  // ⚠️ **Pas seulement pour que le temps affiché soit juste.** Le budget
  // `maxMs` court depuis `prepared.startedAt`, construction comprise : une
  // construction séquentielle vole ce budget à l'appariement, donc sur un run
  // tronqué par le temps le harnais trouverait MOINS de candidats que la
  // prod. Surcoût mesuré sur la baseline : +0,2 % du run là où l'appariement
  // domine, mais +7 % à +32 % sur les cas où il ne domine pas.
  const moities = await construireMoitiesEnParallele(prepared, params, cheminBundleMoities!, horodaterProgression, horodaterProgression);
  const bucketsA = moities.bucketsA;
  const bucketsB = moities.bucketsB;
  const tBuild = performance.now();
  passage.bucketsA = bucketsA;
  passage.bucketsB = bucketsB;
  passage.msDemiBuilds = tBuild - tPrepare;
  passage.msDemiBuildA = moities.msA;
  passage.msDemiBuildB = moities.msB;
  passage.memoireA = moities.memoireA;
  passage.memoireB = moities.memoireB;
  passage.progressionA = moities.progressionA;
  passage.progressionB = moities.progressionB;
  passage.tri = moities.tri;
  passage.msTotal = tBuild - t0;

  // ── Le régime, décidé comme la production le déciderait.
  const lignes = releverLignes(prepared, bucketsA, bucketsB);
  const totalPairs = lignes.total;
  passage.totalPairs = totalPairs;
  // Hors contrat numérique, le parallèle n'existe pas : la production apparie
  // alors en séquentiel, et un régime forcé aussi. ⚠️ Le contrat se juge SANS
  // le traceur, que la production ne pose jamais : suivre une cible ne doit
  // pas changer le régime. En parallèle, l'appariement tourne sans lui (le
  // noyau ne le remplit pas) — la trace d'appariement n'existe qu'en séquentiel.
  const sansTraceur = { ...prepared, traceur: undefined };
  const motifContrat = verifierContrat(sansTraceur, bucketsA, bucketsB);
  const regime: RegimeAppariement =
    resolue.regimeForce === 'sequentiel' || motifContrat != null
      ? 'sequentiel'
      : resolue.regimeForce ?? regimeAppariement(totalPairs, motifContrat);
  passage.regime = regime;
  passage.motifContrat = motifContrat;
  // Node ne connaît que les fils logiques : la règle du site (moitié des fils).
  passage.travailleurs = nombreDeTravailleurs(availableParallelism(), null);

  if (arretApres === 'demi-builds') return passage;

  // ── Phase C : appariement, par le chemin que la production emprunterait.
  // ⚠️ L'observateur de découverte n'existe que si une cible COMPLÈTE
  // est suivie : `null` sinon, sans modifier le lanceur ni son protocole.
  const observateur = cibleComplete ? new ObservateurDecouverte(cibleComplete, totalPairs) : null;
  // Comme la production, le relevé et l'encodage passent à l'appariement
  // (`espace`) ; sauf en séquentiel avec le traceur, qui sort du contrat et
  // demande `pairBuckets` : l'appariement juge alors son contrat lui-même.
  const espace = regime === 'parallele' || !prepared.traceur ? { releve: lignes, ...verifierEtEncoder(sansTraceur, bucketsA, bucketsB) } : undefined;
  const { resultat } = await apparierNode({
    params: regime === 'parallele' ? { ...params, traceur: undefined } : params,
    prepared: regime === 'parallele' ? { ...prepared, traceur: undefined } : prepared,
    bucketsA, bucketsB, totalPaires: totalPairs, travailleurs: passage.travailleurs, ...(espace ? { espace } : {}),
    startedAt: prepared.startedAt, regime, cheminBundle: cheminBundleTranches!,
    ...(observateur ? { observer: (explored: number, candidats: ColonnesCandidats) => observateur.observer(explored, candidats, candidats.length) } : {}),
  });
  if (observateur) {
    observateur.cloturer(resultat);
    passage.decouverte = observateur;
  }
  const tPair = performance.now();
  passage.resultat = resultat;
  passage.msAppariement = tPair - tBuild;
  passage.msTotal = tPair - t0;
  return passage;
}

/**
 * Ce que le moteur PROUVE impossible.
 *
 * ⚠️ **Réutiliser, jamais recopier**, et surtout conserver la sémantique des
 * deux fonctions : `diagnoseFeasibility` produit une PREUVE sur une stat
 * isolée (`satisfiable: false` = mathématiquement hors de portée, aucune
 * recherche n'y changera rien), `rankBlockingConditions` un simple INDICE de
 * classement. Un libellé qui les confondrait ferait exactement le dégât que
 * ce harnais existe pour empêcher : présenter une heuristique comme un
 * verdict.
 *
 * ⚠️ Appelé UNE fois, hors des chronos de phase — un diagnostic n'a pas à
 * entrer dans le temps attribué à la préparation.
 */
function evaluerFaisabilite(params: SearchParams): Faisabilite {
  return {
    preuves: diagnoseFeasibility(params).map((f) => ({
      stat: f.key,
      borne: f.kind,
      demande: f.requested,
      atteignable: f.bound,
      satisfiable: f.satisfiable,
    })),
  };
}

/**
 * ⚠️ **Séparé des preuves, et pour une raison de fond** : c'est un INDICE, il
 * est COÛTEUX (une dichotomie par condition, chacune relançant le
 * pré-filtrage plusieurs fois), et il n'a d'intérêt qu'au moment où la
 * recherche n'a rien rendu. Le fondre dans la fonction ci-dessus obligerait
 * soit à le payer toujours, soit à recalculer les preuves pour l'obtenir
 * après coup.
 *
 * Le prix est mesuré et rendu : un diagnostic dont on ignore le coût finit
 * lancé au mauvais moment.
 */
function evaluerBlocages(params: SearchParams): NonNullable<Faisabilite['blocages']> {
  const t0 = performance.now();
  const classement = rankBlockingConditions(params);
  return {
    poolMinActuel: classement.baselineMinSlot,
    impacts: classement.impacts.map((i) => ({
      stat: i.key,
      borne: i.kind,
      demande: i.requested,
      seuil: i.threshold,
      ecart: i.delta,
      poolAuSeuil: i.poolMinSlotAtThreshold,
    })),
    coutMs: performance.now() - t0,
  };
}

/**
 * POURQUOI la configuration ne peut rien produire.
 *
 * ⚠️ « Emplacement 3 vide » n'est pas un diagnostic : ça se lit comme une
 * limite de l'algorithme. La cause la plus fréquente ne l'est pas du tout —
 * une rune IMPOSÉE absente du pool, ou posée à un autre emplacement que celui
 * qu'on lui assigne, vide l'emplacement **exprès** (le moteur le documente :
 * mieux vaut zéro build qu'un build qui ignore le verrou). On lit donc le
 * verrou et le pool, sans rien recalculer, pour nommer la cause.
 */
function causeConfigurationInvalide(params: SearchParams, taillesParEtage: TaillesParEtage[]): string {
  const apresMainstat = taillesParEtage.find((t) => t.etage === 'mainstat')!.parEmplacement;
  const apresFiltrage = taillesParEtage.find((t) => t.etage === 'filterslot')!.parEmplacement;
  const vides = apresFiltrage.map((n, i) => ({ slot: i + 1, vide: n === 0 })).filter((e) => e.vide);
  const verrous = params.requirement.lockedRunes ?? {};
  const raisons: string[] = [];

  for (const { slot } of vides) {
    const idVerrouille = verrous[slot];
    if (idVerrouille != null) {
      const rune = params.pool.find((r) => r.id === idVerrouille);
      if (!rune) {
        raisons.push(
          `emplacement ${slot} : la rune IMPOSÉE #${idVerrouille} est absente du pool ` +
            `(exclue par ailleurs, ou venue d'un autre compte) — l'emplacement est vidé exprès, ce n'est pas un verdict sur les builds`
        );
        continue;
      }
      if (rune.slot !== slot) {
        raisons.push(
          `emplacement ${slot} : la rune IMPOSÉE #${idVerrouille} est en réalité à l'emplacement ${rune.slot} — ` +
            `un verrou ne déplace pas une rune, il vide l'emplacement`
        );
        continue;
      }
      raisons.push(`emplacement ${slot} : la rune imposée #${idVerrouille} existe bien, mais n'a survécu à aucun étage`);
      continue;
    }
    // Pas de verrou : l'étage fautif suffit à orienter.
    raisons.push(
      apresMainstat[slot - 1] === 0
        ? `emplacement ${slot} : aucune rune ne peut porter la statistique principale imposée`
        : `emplacement ${slot} : vidé après la statistique principale — dominance, faisabilité ou pré-filtrage`
    );
  }

  return (
    `Préparation impossible — aucune combinaison n'existe. ⚠️ Ce n'est PAS une conclusion sur la qualité des builds.\n` +
    raisons.map((r) => `  · ${r}`).join('\n')
  );
}

/**
 * Les bornes que l'étage de faisabilité a réellement appliquées.
 *
 * ⚠️ Lues sur le `PreparedSearch` de production, jamais recalculées : les
 * recalculer ici serait précisément la reconstruction qu'on supprime. Elles
 * servent à distinguer « aucune rune n'était à la marge » de « la correction
 * n'est pas active » — deux situations qui produisent le MÊME nombre.
 */
function bornes(prepared: PreparedSearch | null): ResultatHarnais['bornesFaisabilite'] {
  if (!prepared) return [];
  return prepared.constrainedKeys.map((k) => ({
    stat: k,
    guaranteed: { pct: prepared.guaranteed.pct[k] ?? 0, flat: prepared.guaranteed.flat[k] ?? 0 },
    guaranteedMin: { pct: prepared.guaranteedMin.pct[k] ?? 0, flat: prepared.guaranteedMin.flat[k] ?? 0 },
    artFlatMax: prepared.artFlatMax[k] ?? 0,
    artFlatMin: prepared.artFlatMin[k] ?? 0,
  }));
}

/**
 * ⚠️ **Remplace `monster-search-filterslot-diag.ts`.** Le rang exact d'une
 * rune sur `relevance()` (le score combiné qui alimente `matchCap`/
 * `fillCap`) et sur chaque stat individuelle (budgets `PER_STAT_KEEP`/
 * `PER_STAT_KEEP_OBJECTIVE`) — RÉUTILISE `relevance`/`runeContribution`/
 * `weightedContribution`, jamais une reformulation de `filterSlot`. Le
 * `matchCap`/`fillCap` réel de la production sont TOUJOURS égaux à
 * `slotFilterCap` (voir `prepareSearch`, `slotCap` passé deux fois à
 * `filterSlot`) — aucune valeur à redériver.
 */
function detailFiltrage(id: number, pool: RuneDetail[], params: SearchParams): DetailFiltrage | undefined {
  const rune = pool.find((r) => r.id === id);
  if (!rune) return undefined;
  const { requirement, base } = params;
  const requiredKeys = new Set(requirement.sets);

  const scored = pool.map((r) => ({ r, s: relevance(r, requirement, base) })).sort((a, b) => b.s - a.s);
  const rang = scored.findIndex((s) => s.r.id === id) + 1;
  const matches = scored.filter(({ r }) => requiredKeys.has(r.set) || r.set === 'intangible');
  const rangMatch = matches.findIndex((s) => s.r.id === id) + 1;

  const objectiveKeys = objectiveKeysOf(params.objective, params.objectiveStats);
  const parStat = ALL_STAT_KEYS.map((k) => {
    const keepN = objectiveKeys.includes(k) ? PER_STAT_KEEP_OBJECTIVE : PER_STAT_KEEP;
    const classes = pool
      .map((r) => {
        const c = runeContribution(r, k);
        return { r, v: weightedContribution(base, k, c.pct, c.flat) };
      })
      .sort((a, b) => b.v - a.v);
    const rangStat = classes.findIndex((c) => c.r.id === id) + 1;
    return {
      stat: k,
      rang: rangStat,
      total: pool.length,
      keepN,
      retenue: rangStat > 0 && rangStat <= keepN,
      valeur: classes[rangStat - 1]?.v ?? 0,
      meilleure: classes[0]?.v ?? 0,
    };
  });

  return {
    relevance: { rang, total: pool.length, score: scored[rang - 1]?.s ?? 0, meilleur: scored[0]?.s ?? 0 },
    relevanceParmiSet: rangMatch > 0 ? { rang: rangMatch, total: matches.length } : null,
    parStat,
  };
}

/**
 * ⚠️ **Remplace `half-build-rank-diag.ts` et
 * `monster-search-buildbuckets-diag.ts`.** Le rang du demi-build CIBLE dans
 * son compartiment, et les mieux classés à côté de lui — lu directement sur
 * `Bucket.combos` (déjà fusionné, dédupliqué, trié par potentiel), jamais
 * recalculé.
 */
function detailDemiBuild(moitie: 'A' | 'B', runeIds: number[], buckets: Bucket[], retentionKeys: string[], top = 10): DetailDemiBuild {
  const toDto = (c: HalfCombo): DemiBuildCombo => ({
    runeIds: c.runes.map((r) => r.id),
    relevanceScore: c.relevanceScore,
    parStat: retentionKeys.map((k) => ({ stat: k, pct: c.pct[k] ?? 0, flat: c.flat[k] ?? 0 })),
  });
  const place = localiserDemiBuild(runeIds, buckets);
  if (place) {
    const b = buckets[place.compartiment];
    return {
      moitie,
      runeIds,
      compartimentRang: place.compartiment + 1,
      compartimentTotal: buckets.length,
      comboRang: place.combo + 1,
      comboTotal: b.combos.length,
      cible: toDto(b.combos[place.combo]),
      meilleurs: b.combos.slice(0, top).map(toDto),
    };
  }
  return { moitie, runeIds, absent: 'ABSENT de tous les compartiments retenus : aucun demi-build de l’autre moitié ne le complète, ou bucketCap l’a éliminé, ou il l’a été en amont.' };
}

/**
 * Les moitiés COMPLÈTES parmi les runes suivies — un trio de 3 emplacements
 * DISTINCTS du même côté, sinon `null`.
 *
 * ⚠️ Extrait pour être appelé UNE fois : `detailDemiBuilds` et l'étage 4 ont
 * besoin des mêmes trios, et deux résolutions écrites séparément pourraient
 * diverger sur le même `--suivre`.
 */
function moitiesSuivies(suivre: number[], pool: RuneDetail[]): { A: number[] | null; B: number[] | null } {
  const suivies = suivre.map((id) => pool.find((r) => r.id === id)).filter((r): r is RuneDetail => r != null);
  const complet = (g: RuneDetail[]) =>
    g.length === 3 && new Set(g.map((r) => r.slot)).size === 3 ? g.map((r) => r.id) : null;
  return { A: complet(suivies.filter((r) => r.slot <= 3)), B: complet(suivies.filter((r) => r.slot >= 4)) };
}

/**
 * Où se trouve un demi-build dans les compartiments retenus — indices BRUTS,
 * `null` s'il n'y est pas.
 *
 * ⚠️ **Factorisée, pas dupliquée** : `detailDemiBuild` (le rang lisible) et
 * l'étage 4 (la paire de compartiments à évaluer) ont besoin de la MÊME
 * localisation. Deux recherches écrites séparément pourraient répondre
 * différemment sur le même demi-build — le harnais dirait alors « rang #3 »
 * d'un côté et « absent des compartiments » de l'autre, avec l'autorité d'un
 * diagnostic.
 */
function localiserDemiBuild(runeIds: number[], buckets: Bucket[]): { compartiment: number; combo: number } | null {
  for (let bi = 0; bi < buckets.length; bi++) {
    const idx = buckets[bi].combos.findIndex(
      (c) => c.runes.length === runeIds.length && c.runes.every((r) => runeIds.includes(r.id))
    );
    if (idx >= 0) return { compartiment: bi, combo: idx };
  }
  return null;
}

/* --------------------------------------------------------------------------
 * ÉTAGES 4-5 du build cible — la PAIRE et le RANG
 * ----------------------------------------------------------------------- */

/**
 * ⚠️ **Les prédicats sont ceux du moteur, appelés — jamais retapés.**
 * `satisfiesSets`, `bucketPairFeasibleMin` et `comboAFeasible` ont été
 * EXPORTÉS pour ce seul usage : les
 * réécrire côté harnais aurait mesuré la copie, et une copie qui diverge du
 * moteur ressemble EXACTEMENT à un vrai bug du moteur.
 *
 * ⚠️ **L'ordre est celui de `pairBuckets`**, pas celui de `totalPairCount` :
 * les deux appliquent les mêmes prédicats, mais `pairBuckets` teste
 * `satisfiesSets` avant le joker. C'est la boucle d'appariement qui décide
 * réellement, donc c'est son ordre qui nomme le PREMIER point de divergence.
 *
 * ⚠️ « Explorée » veut dire « aucun prédicat d'élagage ne l'écarte », donc
 * « la boucle l'aurait visitée » — pas « la boucle l'a effectivement
 * visitée » : une troncature (temps ou quota) peut l'avoir coupée avant.
 * C'est `completude` qui porte cette réserve, et c'est pour ça que le verdict
 * ne se lit jamais sans elle.
 */
function appariementBuildCible(
  idsA: number[],
  idsB: number[],
  prepared: PreparedSearch,
  bucketsA: Bucket[],
  bucketsB: Bucket[],
  classement: BuildCandidate[],
  totalMetrique: (c: BuildCandidate) => number
): AppariementBuildCible {
  const placeA = localiserDemiBuild(idsA, bucketsA);
  const placeB = localiserDemiBuild(idsB, bucketsB);
  const cibles = [...idsA, ...idsB];
  const indice = classement.findIndex((c) => estLeBuildCible(c, cibles));
  const commun = {
    compartimentA: placeA ? placeA.compartiment + 1 : null,
    compartimentB: placeB ? placeB.compartiment + 1 : null,
    presenteDansLesCandidats: indice >= 0,
    ...(indice >= 0
      ? {
          rang: {
            rang: indice + 1,
            population: classement.length,
            tailleTopRendu: TAILLE_TOP_RENDU,
            dansLeTopRendu: indice < TAILLE_TOP_RENDU,
            totalMetrique: totalMetrique(classement[indice]),
          },
        }
      : {}),
  };

  if (!placeA || !placeB) {
    return {
      ...commun,
      arreteA: null,
      explication:
        `la moitié ${!placeA ? 'A' : 'B'} n’est dans aucun compartiment retenu — il n’y a pas de paire à apparier, ` +
        'la question de l’appariement ne se pose donc pas.',
    };
  }

  const bA = bucketsA[placeA.compartiment];
  const bB = bucketsB[placeB.compartiment];
  const comboA = bA.combos[placeA.combo];
  const { distinctKeys, requirement, minEntries, maxEntries, guaranteed, guaranteedMin, relPctMax, relPctMin, artFlatMax, artFlatMin, totalOf } = prepared;

  if (!satisfiesSets(bA.counts, bA.jokers, bB.counts, bB.jokers, distinctKeys, requirement)) {
    return {
      ...commun,
      arreteA: 'sets-compartiment',
      explication:
        'paire de compartiments écartée par `satisfiesSets` : les comptes de sets des deux moitiés réunies ne peuvent ' +
        'PAS atteindre le combo demandé. ⚠️ Élagage SÛR (le pré-filtre est plus optimiste que la réalité, donc un refus ' +
        'ici garantit un refus réel) — la paire n’a jamais pu produire un build valide.',
    };
  }
  if (bA.jokers + bB.jokers > 1) {
    return {
      ...commun,
      arreteA: 'joker',
      explication:
        `paire écartée par la règle du joker : ${bA.jokers} + ${bB.jokers} runes Intangible, or une seule est ` +
        'sertissable par monstre. ⚠️ Élagage SÛR — ce build n’est pas équipable en jeu.',
    };
  }
  if (!bucketPairFeasibleMin(bA, bB, minEntries, guaranteedMin, relPctMax, artFlatMax, totalOf)) {
    return {
      ...commun,
      arreteA: 'borne-compartiment',
      explication:
        'paire écartée par `bucketPairFeasibleMin` : même en réunissant les bornes MAXIMALES des deux compartiments, ' +
        'un minimum posé reste hors d’atteinte. ⚠️ Élagage SÛR, et il porte sur les COMPARTIMENTS entiers, pas sur ce ' +
        'demi-build en particulier.',
    };
  }
  if (!comboAFeasible(comboA, bB, minEntries, maxEntries, guaranteed, guaranteedMin, relPctMax, artFlatMax, totalOf, artFlatMin, relPctMin)) {
    return {
      ...commun,
      arreteA: 'borne-comboA',
      explication:
        'paire écartée par `comboAFeasible` : la moitié A CIBLE, complétée par le meilleur cas du compartiment B, ne ' +
        'peut pas tenir les minimums — ou dépasse déjà un maximum à elle seule. ⚠️ Élagage SÛR, et cette fois il porte ' +
        'bien sur le demi-build A cible.',
    };
  }
  return {
    ...commun,
    arreteA: 'explorée',
    explication:
      'aucun prédicat d’élagage n’écarte cette paire : la boucle d’appariement l’aurait VISITÉE. ⚠️ « Aurait » et non ' +
      '« a » — une troncature (temps ou quota) peut l’avoir coupée avant de l’atteindre. Lire `completude` avant de ' +
      'conclure quoi que ce soit d’une absence.',
  };
}

/* --------------------------------------------------------------------------
 * ÉTAGE 0 du build cible — l'ADMISSIBILITÉ À L'ENTRÉE
 * ----------------------------------------------------------------------- */

/**
 * ⚠️ **Se fait AVANT d'accuser l'élagage.** Un build cible peut être absent
 * du résultat pour une raison qui n'a rien d'algorithmique : une rune exclue
 * du pool, deux runes du même emplacement, une principale imposée que la rune
 * ne porte pas, un combo de sets que les six runes n'activent pas. Sans cet
 * étage, le harnais attribuerait au moteur une absence causée par l'ENTRÉE —
 * exactement l'erreur commise avec l'autorité d'un diagnostic que le n° 6
 * existe pour empêcher.
 *
 * ⚠️ **Aucune règle recopiée** (« réutiliser, jamais recopier ») :
 * - l'admissibilité par emplacement est LUE sur `mainStatFilteredBySlot`, la
 *   fonction de production qui applique le verrou de rune ET la statistique
 *   principale imposée — et qui documente être « le point le plus AMONT du
 *   pipeline, traversé par TOUS les chemins » ;
 * - le combo de sets est LU par `activeSets` + `missingSets`, c'est-à-dire
 *   l'appel exact que `pairBuckets` fait pour accepter une paire, jamais le
 *   pré-filtre optimiste `satisfiesSets` du niveau compartiment.
 *
 * Le harnais ne peut donc pas répondre autrement que le moteur.
 */
export function admissibiliteBuild(runeIds: number[], params: SearchParams): AdmissibiliteBuild {
  const { pool, requirement } = params;
  const motifs: string[] = [];

  // ── Structure : six identifiants DISTINCTS. Vérifiée en premier — deux
  // fois le même identifiant ne forme pas un build, et rendre un verdict
  // d'admissibilité sur un objet qui n'en est pas un serait un diagnostic
  // inventé.
  let structure: AdmissibiliteBuild['structure'] = null;
  const distincts = new Set(runeIds);
  if (distincts.size !== runeIds.length) {
    structure = { motif: `identifiant(s) en double : [${runeIds.join(', ')}] ne compte que ${distincts.size} rune(s) distincte(s)` };
  }

  // ── Par rune : présence dans le pool, puis admissibilité à son emplacement.
  // ⚠️ `mainStatFilteredBySlot` est appelée UNE fois, sur les paramètres du
  // run — c'est le pool que le moteur voit, pas une reconstruction.
  const admisBySlot = mainStatFilteredBySlot(pool, requirement);
  const parRune: AdmissibiliteRune[] = runeIds.map((id) => {
    const rune = pool.find((r) => r.id === id);
    if (!rune) {
      return {
        id,
        presenteDansLePool: false,
        slot: null,
        admiseAuDepart: null,
        motif:
          `rune #${id} ABSENTE du pool d’entrée — exclue par ailleurs (portée par un autre monstre), ` +
          'ou venue d’un autre compte. Ce n’est PAS un verdict sur les builds.',
      };
    }
    const admise = admisBySlot[rune.slot - 1].some((r) => r.id === id);
    if (admise) return { id, presenteDansLePool: true, slot: rune.slot, admiseAuDepart: true };
    // ⚠️ La cause est NOMMÉE, jamais « écartée par mainStatFilteredBySlot » :
    // les deux règles que cette fonction applique sont distinctes, et l'une
    // (le verrou) n'est pas une contrainte sur la rune cible mais sur une
    // AUTRE rune qu'on lui a préférée.
    const verrou = requirement.lockedRunes?.[rune.slot];
    const motif =
      verrou != null && verrou !== id
        ? `rune #${id} (emplacement ${rune.slot}) écartée par le VERROU de cet emplacement, qui impose la rune #${verrou}`
        : `rune #${id} (emplacement ${rune.slot}) ne porte pas la statistique principale IMPOSÉE ` +
          `(${(requirement.mainStats?.[rune.slot as 2 | 4 | 6] ?? []).join(' | ')}) — la sienne est « ${rune.main.code} »`;
    return { id, presenteDansLePool: true, slot: rune.slot, admiseAuDepart: false, motif };
  });

  // ── Structure, suite : les six emplacements, une fois les runes résolues.
  const runes = parRune.map((a, i) => (a.presenteDansLePool ? pool.find((r) => r.id === runeIds[i])! : null));
  if (structure == null && runeIds.length !== 6) {
    structure = { motif: `un build cible compte SIX runes — ${runeIds.length} identifiant(s) fourni(s)` };
  }
  if (structure == null && runes.every((r) => r != null)) {
    const slots = runes.map((r) => r!.slot).sort((a, b) => a - b);
    if (slots.join(',') !== '1,2,3,4,5,6') {
      structure = { motif: `les six runes doivent couvrir les six emplacements — reçu [${slots.join(', ')}]` };
    }
  }
  if (structure) motifs.push(structure.motif);
  for (const a of parRune) if (a.motif) motifs.push(a.motif);

  // ── Sets : le test RÉEL sur les six vraies runes, jamais le pré-filtre
  // optimiste au niveau des compartiments.
  let sets: AdmissibiliteBuild['sets'] = null;
  if (runes.every((r) => r != null)) {
    const actifs = activeSets(runes.map((r) => r!.set));
    const manquants = missingSets(requirement.sets, actifs);
    sets = { demandes: requirement.sets, actifs, manquants };
    if (manquants.length > 0) {
      motifs.push(
        `les six runes n’activent PAS le combo demandé — manque ${manquants.join(', ')} ` +
          `(actifs : ${actifs.length > 0 ? actifs.join(', ') : 'aucun'})`
      );
    }
  }

  return { runeIds, admissible: motifs.length === 0, parRune, structure, sets, motifs };
}

/* --------------------------------------------------------------------------
 * LE VERDICT du build cible
 * ----------------------------------------------------------------------- */

/**
 * L'ÉTAT FACTUEL de la complétude — motif, `explored / totalPairs`,
 * incohérence. ⚠️ **Il part avec CHAQUE verdict, sans exception et sans
 * condition** : c'est la moitié non négociable du garde-fou du verdict.
 *
 * ⚠️ La CONSÉQUENCE, elle, n'est pas ici : elle dépend du verdict rendu, et
 * chaque branche écrit la sienne (voir `Divergence.consequence`). Une phrase
 * unique du genre « la cible n'est peut-être pas absente » collée sous un
 * verdict `PRÉSENT_DANS_LE_TOP_N` se lirait de travers — et un avertissement
 * qu'on lit de travers finit par ne plus être lu du tout. Constaté sur la
 * sortie réelle avant d'être corrigé ici.
 */
function etatCompletude(completude: Completude | null): string {
  if (completude == null) {
    return '⚠️ Aucune phase d’appariement n’a tourné (arrêt précoce) : ce run ne dit RIEN sur la présence ou l’absence de la cible dans le résultat.';
  }
  const compte = `explored ${completude.explored.toLocaleString('fr-FR')} / totalPairs ${completude.totalPairs.toLocaleString('fr-FR')}`;
  if (completude.configurationInvalide) return `⚠️ Configuration INVALIDE (${compte}) : la recherche n’a jamais eu lieu.`;
  if (completude.incoherence) {
    return `⚠️ Run INCOHÉRENT (${compte}) — annoncé complet sans avoir parcouru tout l’espace, motif NON déductible.`;
  }
  if (!completude.complet) {
    return `⚠️ Run TRONQUÉ (motif : ${completude.motif}, ${compte}).`;
  }
  return `✅ Run COMPLET (${compte}) : tout l’espace a été parcouru.`;
}

/**
 * Un point de divergence : le verdict, ce qui s'est passé, et ⚠️ **ce que la
 * complétude autorise à en conclure DANS CE CAS-LÀ**. La `consequence` est
 * écrite par la branche qui connaît sa propre situation — une paire coupée
 * par un élagage SÛR ne craint pas la troncature, une cible absente d'un run
 * tronqué ne prouve rien du tout, et une cible trouvée garde un rang relatif
 * aux seuls candidats collectés.
 */
interface Divergence {
  verdict: Verdict;
  explication: string;
  consequence: string;
}

/** Pourquoi un demi-build n'est dans aucun compartiment, selon ce que le tri a fait du préréglage de la recherche. */
const CAUSE_D_UNE_ABSENCE: Record<IssueDuTri, string> = {
  tous:
    'les demi-builds utiles ont TOUS été gardés, donc celui-ci n’entre dans aucun build qui remplit les conditions. ' +
    'C’est un élagage SÛR : ni `bucketCap` ni une profondeur plus grande n’y changeraient rien.',
  meilleurs:
    'soit aucun demi-build de l’autre moitié ne le complète jusqu’aux conditions (élagage SÛR), soit il a été coupé par ' +
    '`bucketCap` parmi les demi-builds utiles. ⚠️ Cette seconde cause est une rétention HEURISTIQUE : relancer avec un ' +
    '`--bucketCap` plus haut départagerait les deux.',
  aucun:
    'il a été coupé par `bucketCap` pendant la construction. ' +
    '⚠️ C’est une rétention HEURISTIQUE, pas un élagage prouvé — relancer avec un `--bucketCap` plus haut le dirait.',
};

/** Pour tout verdict qui se joue AVANT la phase d'appariement. */
const AVANT_APPARIEMENT =
  'Ce verdict se joue AVANT la phase d’appariement : la troncature n’y change rien, quel que soit l’état ci-dessus.';

/**
 * Le PREMIER POINT DE DIVERGENCE, jamais le constat de l'absence finale.
 *
 * ⚠️ **Cette fonction ne calcule RIEN** : elle ORDONNE les étages déjà
 * observés (admissibilité, survie des runes, présence dans les compartiments,
 * paire, rang) et rend `NON_OBSERVABLE` partout où l'observation s'est
 * arrêtée avant la réponse. C'est ce qui garantit qu'elle ne peut pas
 * FABRIQUER une cause : elle n'a accès à aucune information que les étages
 * n'aient déjà établie.
 *
 * ⚠️ L'ordre des tests EST le verdict. L'étage 0 passe avant tout le reste —
 * sans quoi une absence causée par l'ENTRÉE serait imputée à l'élagage.
 */
function verdictBuildCible(resultat: ResultatHarnais, ids: number[], resolue: ConfigResolue): VerdictBuildCible {
  const completude = resultat.completude ?? null;
  const d = divergence(resultat, ids, resolue, completude);
  return {
    runeIds: ids,
    verdict: d.verdict,
    explication: d.explication,
    // ⚠️ COPIE de la complétude DANS le verdict : un lecteur de `--json` qui
    // extrait le seul champ `verdictBuildCible` doit emporter la troncature
    // avec lui, sinon cette fonctionnalité recrée l'erreur qu'elle existe
    // pour empêcher.
    completude,
    avertissementTroncature: `${etatCompletude(completude)} ${d.consequence}`,
  };
}

function divergence(
  resultat: ResultatHarnais,
  ids: number[],
  resolue: ConfigResolue,
  completude: Completude | null
): Divergence {
  // ── ÉTAGE 0 : l'entrée, AVANT toute accusation d'élagage.
  const adm = resultat.admissibiliteBuildCible!;
  if (!adm.admissible) {
    return {
      verdict: 'ENTRÉE_INADMISSIBLE',
      explication: `le build ne peut pas être une réponse de cette recherche : ${adm.motifs.join(' · ')}`,
      consequence:
        'La cause est dans l’ENTRÉE, pas dans le moteur : aucune troncature, aucun réglage d’élagage n’y changerait quoi que ce soit.',
    };
  }

  // ── Une configuration sans issue n'est pas un verdict sur le build.
  if (completude?.configurationInvalide) {
    return {
      verdict: 'NON_OBSERVABLE',
      explication:
        'la configuration ne peut rien produire, la recherche n’a jamais eu lieu — le sort de la cible est ' +
        `inobservable, et ce n’est PAS une conclusion sur le build. ${completude.configurationInvalide.split('\n')[0]}`,
      consequence: 'Corriger la configuration avant toute lecture algorithmique de ce run.',
    };
  }

  // ── ÉTAGES 1-3 : la survie des runes, moitié par moitié.
  const disparues = ids
    .map((id) => ({ id, rune: resolue.poolInitial.find((r) => r.id === id), trace: resultat.suivi.find((s) => s.id === id) }))
    .filter((e) => e.trace?.premiereDisparition != null);
  if (disparues.length > 0) {
    const detail = (e: (typeof disparues)[number]) =>
      `#${e.id} (emplacement ${e.rune?.slot}) à l’étage ${e.trace!.premiereDisparition!.etage} ` +
      `[${e.trace!.premiereDisparition!.nature}]`;
    // ⚠️ La moitié A est nommée en premier quand les deux ont perdu une rune,
    // mais l'explication LISTE les deux : les deux moitiés se construisent en
    // parallèle, il n'y a aucune antériorité réelle entre elles.
    const cote: 'A' | 'B' = disparues.some((e) => (e.rune?.slot ?? 9) <= 3) ? 'A' : 'B';
    return {
      verdict: cote === 'A' ? 'MOITIÉ_A_ÉCARTÉE' : 'MOITIÉ_B_ÉCARTÉE',
      explication:
        `${disparues.length} rune(s) de la cible n’ont pas survécu à la préparation : ${disparues.map(detail).join(', ')}. ` +
        `⚠️ La NATURE de l’étage décide de ce que ça signifie : ${disparues[0].trace!.premiereDisparition!.signification}`,
      consequence: AVANT_APPARIEMENT,
    };
  }

  // ── Au-delà, il faut que la construction ait tourné.
  if (resultat.detailDemiBuilds == null) {
    return {
      verdict: 'NON_OBSERVABLE',
      explication:
        'les six runes survivent à toute la préparation OBSERVÉE, mais la construction des demi-builds n’a pas ' +
        'tourné (arrêt anticipé) : la suite est inobservable. Relancer sans `--arret`, ou avec `--arret=classement`.',
      consequence: 'Rien ne peut être imputé au moteur tant que la recherche n’est pas allée jusqu’au bout.',
    };
  }
  const absents = resultat.detailDemiBuilds.filter((d) => d.absent != null);
  if (absents.length > 0) {
    return {
      verdict: 'ABSENT_DES_COMPARTIMENTS',
      explication:
        `les six runes survivent à la préparation, mais le demi-build ${absents.map((d) => d.moitie).join(' et ')} ` +
        `n’est dans AUCUN compartiment retenu : ${CAUSE_D_UNE_ABSENCE[resultat.demiBuilds!.tri]}`,
      consequence: AVANT_APPARIEMENT,
    };
  }

  // ── ÉTAGES 4-5 : la paire, puis le rang.
  const ap = resultat.appariementBuildCible;
  if (ap == null || ap.arreteA == null) {
    return {
      verdict: 'NON_OBSERVABLE',
      explication:
        'les deux demi-builds sont retenus, mais la phase d’appariement n’a pas tourné (arrêt anticipé) : ' +
        'la suite est inobservable.',
      consequence: 'Rien ne peut être imputé au moteur tant que l’appariement n’a pas eu lieu.',
    };
  }
  const sain = completude != null && completude.complet;
  if (ap.rang) {
    const rg = ap.rang;
    return {
      verdict: rg.dansLeTopRendu ? 'PRÉSENT_DANS_LE_TOP_N' : 'PRÉSENT_HORS_TOP_N',
      explication:
        `la cible EST dans le résultat, au rang #${rg.rang.toLocaleString('fr-FR')} sur ` +
        `${rg.population.toLocaleString('fr-FR')} candidat(s) collecté(s)` +
        (rg.dansLeTopRendu
          ? `, donc dans les ${rg.tailleTopRendu} rendus.`
          : `, donc HORS des ${rg.tailleTopRendu} rendus. ⚠️ Elle serait invisible dans un top-N — ` +
            'exactement la situation où un diagnostic conclut à tort que « le moteur manque le build ».'),
      consequence: sain
        ? 'La cible est trouvée, et le rang porte sur la population COMPLÈTE des builds valides.'
        : '⚠️ La cible est TROUVÉE, donc la troncature ne menace pas ce constat — mais le RANG, lui, est relatif aux ' +
          'seuls candidats COLLECTÉS : il peut bouger avec un plafond plus haut ou un maxMs plus long.',
    };
  }
  if (ap.arreteA !== 'explorée') {
    return {
      verdict: 'PERDUE_À_L_APPARIEMENT',
      explication: `paire de compartiments écartée à l’étage « ${ap.arreteA} ». ${ap.explication}`,
      consequence:
        '⚠️ Cet étage est un élagage SÛR du moteur, appliqué AVANT toute troncature : l’état ci-dessus n’y change ' +
        'rien, et « perdue » nomme l’ÉTAGE, pas une perte — la paire ne pouvait rien produire.',
    };
  }
  // ── Explorée, et pourtant absente. ⚠️ La déduction n'est SÛRE que sur un
  // run complet : c'est là que la complétude cesse d'être un ornement.
  if (sain) {
    return {
      verdict: 'PERDUE_À_L_APPARIEMENT',
      explication:
        'la paire a été VISITÉE (aucun prédicat d’élagage ne l’écarte) et le run est COMPLET — le moteur a donc ' +
        'testé ces six runes, et le build a échoué le test conjoint exact : il ne satisfait pas les conditions posées. ' +
        '⚠️ Ce n’est PAS une perte du moteur. Voir le quasi-succès pour savoir de combien.',
      consequence:
        'C’est la complétude qui rend cette déduction possible : sur un run tronqué, la même observation ne dirait rien du tout.',
    };
  }
  return {
    verdict: 'NON_OBSERVABLE',
    explication:
      'la paire aurait été visitée, la cible n’est pas dans les candidats — mais le run n’est pas complet, donc la ' +
      'boucle a pu s’arrêter AVANT de l’atteindre.',
    consequence:
      '⚠️ C’EST EXACTEMENT LE PIÈGE : « la cible n’est pas dans le classement » ne veut pas dire « le moteur ne la ' +
      'trouve pas ». Attribuer cette absence au moteur serait fabriquer une cause. Relancer avec un plafond plus haut ' +
      'ou un maxMs plus long, puis relire le verdict.',
  };
}

/* --------------------------------------------------------------------------
 * Complétude
 * ----------------------------------------------------------------------- */

/**
 * ⚠️ **Le motif se DÉDUIT**, dans les deux régimes : le noyau (comme
 * `pairBuckets`) teste le budget-TEMPS *avant* de collecter un candidat et ne
 * tronque par plafond qu'*après* une collecte. Donc au moment où `truncated`
 * sort vrai, le nombre de candidats vaut exactement le plafond si la cause
 * est le plafond, et strictement moins si c'est le temps. Exacte en
 * parallèle aussi : la fusion garde le plafond GLOBAL dans l'ordre
 * séquentiel, et s'arrête à lui.
 */
export function evaluerCompletude(resultat: SearchResult, totalPairs: number, params: SearchParams): Completude {
  const plafond = params.maxCollected!;
  const annonceComplet = !resultat.truncated;
  // ⚠️ L'autodiagnostic gratuit : `totalPairCount` est la borne EXACTE de
  // l'espace (mêmes prédicats que `pairBuckets`, égalité stricte vérifiée sur
  // 15 scénarios par le test différentiel). Un run annoncé complet qui n'a
  // pas exploré tout l'espace a donc été tronqué sans le dire — ou l'un des
  // deux comptages a divergé de l'autre, ce qui est tout aussi grave.
  const incoherent = annonceComplet && resultat.explored < totalPairs;
  const completude: Completude = {
    // ⚠️ **`complet` et `incoherence` ne peuvent JAMAIS être vrais ensemble.**
    // Dire dans le même objet « la recherche est
    // complète » ET « elle n'a pas exploré tout l'espace » tromperait un
    // lecteur JSON qui teste `complet` : c'est le genre de contradiction
    // qu'un outil de diagnostic commettrait avec l'autorité d'un diagnostic.
    complet: annonceComplet && !incoherent,
    // ⚠️ **Aucun motif FABRIQUÉ dans le cas incohérent.** On sait que la
    // recherche n'est pas complète ; on ne sait PAS pourquoi — la déduction
    // quota/temps ne vaut que quand `truncated` sort vrai, et il est faux
    // ici. Inventer `maxMs` par défaut serait un diagnostic inventé.
    motif: annonceComplet
      ? undefined
      : resultat.candidates.length >= plafond ? 'maxCollected' : 'maxMs',
    explored: resultat.explored,
    totalPairs,
  };
  if (incoherent) {
    completude.incoherence =
      `Run annoncé COMPLET mais explored (${resultat.explored.toLocaleString('fr-FR')}) < totalPairs ` +
      `(${totalPairs.toLocaleString('fr-FR')}) — il a été tronqué, ou totalPairCount et pairBuckets ` +
      'ne comptent plus la même chose (voir rune-optim-differential.test.ts, qui vérifie leur égalité stricte). ' +
      'Le verdict rendu est donc INCOMPLET SANS MOTIF : la cause n’est pas déductible ici.';
  }
  return completude;
}

/* --------------------------------------------------------------------------
 * Suivi d'une pièce
 * ----------------------------------------------------------------------- */

/**
 * ⚠️ **Générique sur (population, étages nommés, identifiant)** — le principe
 * vaut pour les runes, les artéfacts et les reliques. Seuls les ÉTAGES
 * changent d'un équipement à l'autre, et ils sont passés en paramètre. V1 ne
 * branche que les runes.
 */
export function suivrePiece(id: number, population: RuneDetail[], etages: EtagePopulation[]): TraceSurvie {
  const presenteAuDepart = population.some((r) => r.id === id);
  const parEtage = etages.map((e) => ({ etage: e.nom, nature: e.nature, present: e.presents.has(id) }));
  const trace: TraceSurvie = { id, presenteAuDepart, parEtage };
  if (!presenteAuDepart) return trace;
  const disparition = parEtage.find((e) => !e.present);
  if (disparition) {
    trace.premiereDisparition = {
      etage: disparition.etage,
      nature: disparition.nature,
      signification: SIGNIFICATION[disparition.nature],
    };
  }
  return trace;
}

/* --------------------------------------------------------------------------
 * Temps
 * ----------------------------------------------------------------------- */

export function serie(valeurs: number[]): SerieTemps {
  const tri = [...valeurs].sort((a, b) => a - b);
  const min = tri[0];
  const max = tri[tri.length - 1];
  const mediane = tri.length % 2 === 1 ? tri[(tri.length - 1) / 2] : (tri[tri.length / 2 - 1] + tri[tri.length / 2]) / 2;
  return {
    repetitions: valeurs.length,
    min,
    mediane,
    dispersionPct: min > 0 ? ((max - min) / min) * 100 : 0,
    valeurs,
    avertissement:
      valeurs.length === 1
        ? '⚠️ UNE SEULE répétition : aucune dispersion disponible, donc aucune conclusion comparative permise.'
        : undefined,
  };
}

/**
 * ⚠️ **Seules les phases qui ont RÉELLEMENT tourné sont agrégées.** Un arrêt
 * dans la préparation mesure la préparation (N fois si `--repetitions` le
 * demande) et rien d'autre : rendre `demiBuilds`/`appariement` en séries à
 * zéro ferait lire « la construction a coûté 0 ms » à un lecteur de `--json`,
 * sur un run qui n'a rien construit. `undefined` dit « pas exécutée ».
 *
 * ⚠️ `total` est TOUJOURS rendu et vaut ce qui a tourné — sur un arrêt de
 * préparation il est donc égal à `preparation`, ce qui est exact et non une
 * approximation.
 */
/**
 * ⚠️ **Le périmètre de la fenêtre `preparation`, imprimé avec elle.**
 *
 * Le harnais observe la préparation étage par étage, et ce travail tombe DANS
 * son chronomètre : `temps.preparation` n'est pas un `prepareSearch` pur. Le
 * dire sans le chiffrer aurait laissé le lecteur estimer l'écart lui-même —
 * exactement ce que le harnais refuse pour A₂. Il est donc MESURÉ.
 *
 * Protocole (7 cas connus, préréglage « moyen ») : différentiel
 * ENTRELACÉ témoin/observé × 7, estimateur minimum, PLUS un chronométrage
 * direct de `releverPreparation().observateur` — la fonction de production du
 * harnais elle-même, jamais une copie — sur les vrais `bySlot` capturés,
 * 300 passages, boucle témoin déduite, puits lu pour que le JIT ne supprime
 * rien.
 *
 * ⚠️ Le chronométrage direct rejoue le même tableau 300 fois, caches chauds :
 * c'est donc plutôt une SOUS-estimation. Il reste vingt fois sous le plancher
 * de bruit, ce qui explique pourquoi le différentiel ne le voit pas — et un
 * écart négatif y est la PREUVE qu'on mesure sous le plancher, jamais la
 * démonstration d'un coût nul.
 */
const PERIMETRE_PREPARATION =
  '⚠️ PÉRIMÈTRE DE `preparation` : cette fenêtre enclot l’observateur `onStage` du harnais (un `Set` ' +
  'd’identifiants et les longueurs par emplacement, à chacun des 4 étages), qui n’existe PAS en production — ' +
  'ce n’est donc pas un temps de `prepareSearch` pur. MESURÉ sur les 7 cas connus : 312 à 573 µs par ' +
  'préparation, soit 0,20 % à 0,40 % du temps rendu ici (~46 à 71 ns par rune observée). Le différentiel ' +
  'entrelacé ne le voit pas (écarts −0,6 % à +2,2 % pour des planchers de bruit de 5,0 % à 10,8 %), et c’est ' +
  'cohérent : 0,3 % est vingt fois sous le plancher. L’écart est donc BORNÉ et CONNU, pas nul.';

function agregerTemps(passages: Passage[], arretApres: ArretApres, construite: boolean): TempsParPhase {
  const apparie = arretApres === 'appariement' || arretApres === 'classement';
  return {
    preparation: serie(passages.map((p) => p.msPreparation)),
    perimetrePreparation: PERIMETRE_PREPARATION,
    ...(construite
      ? {
          demiBuilds: serie(passages.map((p) => p.msDemiBuilds)),
          // ⚠️ Le coût INTERNE de chaque fil, à côté du temps réel de la
          // phase : c'est le seul moyen de voir le DÉSÉQUILIBRE entre
          // moitiés. Paralléliser ne fait jamais mieux que le fil le plus
          // lent — un cas où A coûte 5,5 s et B 2,9 s (Lushen d15, baseline)
          // ne gagne pas ×2, il gagne ce que porte la moitié la plus légère.
          // Sans ces deux nombres, une phase de construction « lente malgré
          // la parallélisation » reste inexplicable.
          demiBuildA: serie(passages.map((p) => p.msDemiBuildA ?? 0)),
          demiBuildB: serie(passages.map((p) => p.msDemiBuildB ?? 0)),
        }
      : {}),
    ...(apparie ? { appariement: serie(passages.map((p) => p.msAppariement)) } : {}),
    total: serie(passages.map((p) => p.msTotal)),
    avertissementComparaison:
      '⚠️ COMPARER DEUX CONFIGURATIONS : ne pas lancer deux runs séparés et soustraire. ' +
      'C’est le protocole en BLOCS — chaque condition occupe toujours la même position dans la ' +
      'séquence, donc tout effet lié à cette position (échauffement, GC, montée en fréquence) ' +
      'revient identique à chaque exécution et RESSEMBLE à un résultat reproductible. Vécu : ' +
      '+4,8 % obtenu deux fois de suite, +0,3 % au protocole entrelacé. Le harnais sait répéter ' +
      'UNE condition, il ne sait pas encore ENTRELACER deux conditions (témoin, A, B, témoin, A, B…) : ' +
      'pour un dos-à-dos fiable, passer par scripts/perf-battery-compare.ts. ' +
      '⚠️ Et ne jamais conclure sur un écart PLUS PETIT que la dispersion affichée ci-dessus.',
  };
}

/* --------------------------------------------------------------------------
 * Classement, phase D
 * ----------------------------------------------------------------------- */

/**
 * Le nombre de candidats que la sortie rend. ⚠️ **Une seule constante** :
 * l'étage 5 doit pouvoir dire « rang #250, donc HORS du top rendu » avec
 * exactement la taille que la sortie utilise, sinon les deux se
 * contrediraient sur le même run.
 */
export const TAILLE_TOP_RENDU = 20;

/**
 * Le classement COMPLET par `sortCandidates` — ⚠️ **jamais tronqué ici**.
 * C'est la liste ENTIÈRE qui porte le rang de la cible : sur 100 000
 * candidats collectés, un build au rang 250 lu dans un top-20 déjà coupé
 * serait indistinguable d'un build ABSENT. La troncature à `TAILLE_TOP_RENDU`
 * est le fait de l'AFFICHAGE, pas du classement.
 *
 * ⚠️ **« Dégâts réels » exige son contexte** (sort, passifs, adversaire),
 * construit comme le CLI (`buildRealDamageContext`, `optimizer-search.ts`).
 * Sans ce contexte, `sortCandidates` laisse
 * alors l'ordre de COLLECTE, sans lever — et la sortie annonçait « classés
 * par sortCandidates » un top 20 qui n'était pas classé.
 */
export function classer(
  candidats: BuildCandidate[],
  resolue: ConfigResolue
): { classes: BuildCandidate[]; total: (c: BuildCandidate) => number } {
  const runeById = new Map(resolue.poolInitial.map((r) => [r.id, r]));
  const objectif = resolue.recette?.objective ?? resolue.params.objective ?? 'efficience';
  const realDamage =
    resolue.recette && resolue.monstre
      ? buildRealDamageContext(resolue.recette, resolue.monstre.com2usId, resolue.params.artifacts)
      : null;
  // ⚠️ Le producteur MÊME du CLI et de l'écran (`optionsDeClassement`),
  // avec les mêmes choix que le CLI : paire de `params.artifacts`
  // pour tous, relique de la fiche (`params.relic`) en `off`/`equipped`,
  // neutre en `recherche` (aucune résolution par build ici non plus).
  const setup = resolue.recette?.damageSetup ?? DEFAULT_DAMAGE_SETUP;
  const element = resolue.monstre ? (loadMonstersList().find((m) => m.com2usId === resolue.monstre!.com2usId)?.element ?? null) : null;
  const photo = contexteResultat({ params: { ...resolue.params, pool: resolue.poolInitial },
    fiche: resolue.monstre?.gear ?? { base: resolue.params.base, runes: [], artifacts: resolue.params.artifacts, relic: resolue.params.relic },
    realDamage, damageSetup: setup, exclusive: { setup, element }, signature: '', idInventaire: 0, idEspece: resolue.monstre?.com2usId ?? null, resolution: null, toutVerifier: false });
  const classes = classerEnLocal(photo, candidats, { tri: triDesResultats(objectif), metric: resolue.params.metric,
    page: 1 }).affichees;
  // ⚠️ `candidateMetricTotal` recalcule depuis les VRAIES runes dans la
  // mesure courante — jamais `effTotal`, figé au moment de la recherche. Il
  // est appliqué à la DEMANDE, pas à toute la liste : le classement peut
  // compter des dizaines de milliers d'entrées dont on n'affiche que vingt.
  return { classes, total: (c) => candidateMetricTotal(c, runeById, resolue.params.metric, resolue.params.plafondEfficience ?? null) };
}

/* --------------------------------------------------------------------------
 * Utilitaires
 * ----------------------------------------------------------------------- */

function estEtagePreparation(arret: ArretApres): arret is PrepareStage {
  return (ORDRE_ETAGES as string[]).includes(arret);
}

function irAuDelaDeLaPreparation(arret: ArretApres): boolean {
  return !estEtagePreparation(arret);
}

function doitPouvoirParalleliser(arret: ArretApres): boolean {
  return arret === 'appariement' || arret === 'classement';
}

export { resoudreConfig };
