/// <reference lib="webworker" />
// Premier Worker de l'app. Le calcul lui-même (pur, sans React) vit dans
// lib/runeBuildOptim.ts et reste réutilisable dans les tests sans passer par
// un Worker. Voir docs/02-app/compte/ §6 (Perf).
//
// ⚠️ Orchestre `prepareSearch` → `construireMoitieTypee` (une par moitié ET par
// préréglage construit, EN PARALLÈLE, chacune dans son propre Worker enfant —
// buildHalf.worker.ts, `construireMoitiesEmboiteesTypees`) → l'appariement par le
// noyau sur tableaux typés, plutôt que de piloter `searchBuildsSteps` d'un
// bloc : les deux moitiés A et B sont indépendantes (aucune ne dépend du
// résultat construit de l'autre, seulement de bornes calculées d'avance par
// `prepareSearch`), tout comme les préréglages d'une même moitié, donc les
// construire sur plusieurs cœurs (2 à 8 Workers) plutôt qu'un seul accélère
// cette phase — voir docs/03-developpeur/optimizer/moteur/pipeline.md
// § Construction des moitiés. L'appariement séquentiel (`apparier`) est piloté
// PAS À PAS dans CE Worker : c'est ce qui permet de rendre la main à la
// boucle d'évènements entre deux points de passage, condition nécessaire pour
// qu'un message d'arrêt envoyé pendant que la recherche tourne soit reçu et
// traité. Au-delà du seuil, l'appariement parallèle
// (`apparierRapideEnParallele`) attend des Workers enfants, et la main revient
// d'elle-même entre deux messages.

import { MAX_COLLECTED, PreparedSearch, SearchParams, SearchResult, type DemiBuildsSurs } from '../lib/runeBuildOptim';
import { BlocCandidats, ColonnesCandidats, creerColonnesCandidats, routerMessageDuClasseur } from '../lib/candidatsCompacts';
import { CompartimentType } from '../lib/demiBuildsTypes';
import { RelicVide } from '../lib/relicOptim';
import { AvancementMorceau, ResultatMorceau, analyserEspace } from '../lib/appariementRapide';
import {
  ErreurAppariementParallele, PoigneeTravailleur, erreurDeWorkerEnfant, resultatApresErreur, type LancerTravailleur,
} from '../lib/appariementRapideParallele';
import { BuildHalfRequest, BuildHalfResponse } from './buildHalf.worker';
import { construireMoitiesEmboiteesTypees } from '../lib/constructionEmboitee';
import { trierLesPrereglages } from '../lib/constructionTriee';
import { sansHeuristiqueDe } from '../lib/rechercheRunes';
import { MessageVersAppariement } from './appariementRapide.worker';
import { nombreDeTravailleurs, regimeAppariement } from './parallelPairing';
import { EmetteurCandidats, lancerAppariement, PROGRESS_THROTTLE_MS } from './pairingDriver';
import { prepareOrRefuse } from './prepareForSearch';
import { avecPlafondDeLaMachine } from '../lib/plafondBuilds';
import { SeuilDeNote } from '../lib/seuilDeNote';
import { estEchecAllocation } from '../lib/classementCompact';
import { compartimentsDuParcours } from '../lib/tranchesDeNote';
import { cederLaMain } from '../lib/cession';
import { suiviDeLEspace, type EtapeEspace } from '../lib/progressionEspace';
import { TropDeDemiBuilds, deroulerPaliers, etatExhaustif, limiteDesUtiles, type EtatExhaustif, type Palier } from '../lib/profondeurExhaustive';
import { moitiesUtiles } from '../lib/demiBuildsUtiles';

// La demande d'une recherche : ses paramètres, et ce que la page sait de la
// machine et que ce Worker ne peut pas lire lui-même — les cœurs physiques,
// que seule l'application de bureau connaît (`coeursPhysiques`,
// src/lib/bureau.ts), `null` ailleurs ; le nombre de Workers d'appariement en
// dérive (`nombreDeTravailleurs`) ; la mémoire totale, de même
// (`memoireTotale`), d'où le plafond de builds (`plafondDeBuilds`). ⚠️
// Obligatoires : un constructeur qui les oublierait ne compile pas.
export interface DemandeDeRecherche {
  type: 'recherche';
  params: SearchParams;
  coeursPhysiques: number | null;
  memoireTotale: number | null;
  // Profondeur « Exhaustif » : les étapes de `deroulerPaliers`, dans un seul flux.
  exhaustif: boolean;
  classement?: { port: MessagePort; idRecherche: number };
}
export type WorkerRequest = DemandeDeRecherche | { stop: true } | { credit: true };

// ⚠️ Deux formes, comme `SearchProgress` côté moteur (voir son commentaire) :
// la construction des compartiments (`phase: 'building'`) peut à elle seule
// prendre jusqu'à environ une minute sur un compte réel avec beaucoup de
// conditions à la fois, ENTIÈREMENT AVANT que `phase: 'pairing'` (l'ancien
// comportement, inchangé) ne commence — sans cette distinction, l'UI n'avait
// aucune information pendant cette phase (voir docs/03-developpeur/optimizer/
// § Construction des moitiés).
export interface WorkerBuildingMessage {
  type: 'progress';
  phase: 'building';
  half: 'A' | 'B';
  scanned: number;
  total: number;
  pct: number; // 0..1, approximatif — voir `estimatePct`
}
export interface WorkerPairingMessage {
  type: 'progress';
  phase: 'pairing';
  explored: number;
  found: number;
  pct: number; // 0..1, approximatif — voir `estimatePct`
  // Taille RÉELLE de l'espace de recherche à épuiser (voir
  // `totalPairCount`) — CONSTANTE pour toute la phase d'appariement (les
  // deux moitiés sont déjà construites), et EXACTE : c'est le nombre de
  // paires que l'appariement parcourra s'il va au bout. Depuis la
  // suppression du budget de nœuds, c'est le seul dénominateur
  // que le Worker ait à transmettre.
  totalPairs: number;
}
// Entre les deux : les demi-builds rangés par note, puis les combinaisons
// comptées (`suiviDeLEspace`), après le tri des demi-builds utiles quand il
// remplace la construction. Un seul `pct` pour toutes les étapes. Le Worker est
// occupé pendant chacune : il poste, mais ne lit « Arrêter » qu'après le tri,
// puis à la fin.
export interface WorkerEspaceMessage {
  type: 'progress';
  phase: 'espace';
  etape: EtapeEspace;
  pct: number;
}
export type WorkerProgressMessage = WorkerBuildingMessage | WorkerEspaceMessage | WorkerPairingMessage;
type Bilan = Omit<SearchResult, 'candidates'>;
// `exhaustif` : où et pourquoi la profondeur « Exhaustif » s'est arrêtée.
export type WorkerResultMessage = { type: 'result'; nombre: number; exhaustif?: EtatExhaustif } & Bilan;
/** Une étape d'« Exhaustif » commence. */
export interface WorkerPalierMessage { type: 'palier'; etat: EtatExhaustif }
export type WorkerCandidatsMessage = { type: 'candidats'; bloc: BlocCandidats };
// Refus NOMMÉ (pool de reliques vide en mode `recherche`) — jamais un
// `result` vide qui se présenterait comme « 0 build ». `useBuildOptimSearch.ts` le distingue de
// `error` par un statut propre (`'refused'`).
export interface WorkerRefusMessage {
  type: 'refus';
  motif: 'relique-pool-vide';
  vide: RelicVide;
}
export interface WorkerErrorMessage {
  type: 'error';
  message: string;
}
export type WorkerResponse = WorkerProgressMessage | WorkerPalierMessage | WorkerResultMessage | WorkerCandidatsMessage | WorkerRefusMessage | WorkerErrorMessage;

// Barre de progression, pas une roue qui tourne : approxime « à quel point on
// approche d'un arrêt » en prenant le plus avancé des trois budgets qui
// peuvent chacun déclencher la fin de la recherche (le premier atteint
// l'arrête, donc c'est LUI qui compte). ⚠️ Approximatif par nature — le
// meet-in-the-middle ne consomme pas ces budgets à un rythme constant d'une
// recherche à l'autre, donc la barre peut accélérer ou ralentir en cours de
// route plutôt que progresser régulièrement.
// ⚠️ Contre `totalPairs` (l'espace RÉEL à épuiser, voir `totalPairCount`) —
// c'était DÉJÀ le cas quand un plafond de nœuds existait encore à côté (il
// grandissait avec l'escalade et n'avait plus grand-chose à voir avec la
// taille réelle du travail restant, voir docs/02-app/optimizer/
// § Barre de progression) ; ce choix de l'interface est l'un des arguments qui
// ont mené à sa suppression. Affiché à
// l'écran comme `X / totalPairs`, cohérent avec la ligne « Espace de
// recherche à épuiser » juste en dessous : les DEUX doivent montrer le
// MÊME dénominateur, sous peine de désaccord visible entre deux lignes
// voisines du même écran.
function estimatePct(prepared: PreparedSearch, totalPairs: number, explored: number, found: number, elapsedMs: number): number {
  const ratios = [
    totalPairs > 0 ? explored / totalPairs : 0,
    found / prepared.maxCollected,
    Number.isFinite(prepared.maxMs) ? elapsedMs / prepared.maxMs : 0,
  ];
  return Math.min(1, Math.max(0, ...ratios));
}

let stopped = false;
// Qui a demandé l'arrêt : l'utilisateur, ou le classeur à court de mémoire.
let raisonDeLArret: 'arret' | 'memoire' = 'arret';
// Workers enfants EN COURS (phase de construction des moitiés uniquement) —
// vidé dès qu'on en sort, dans un sens ou dans l'autre. Un arrêt manuel
// PENDANT cette phase les tue directement (`terminate()`, instantané) plutôt
// que d'attendre une coopération qu'ils n'ont pas (voir buildHalf.worker.ts).
let activeHalfWorkers: Worker[] = [];
// Termine tous les Workers de moitié encore en vol : à l'arrêt manuel, et à la
// sortie de la construction quelle qu'en soit l'issue — sur l'erreur de l'un,
// ses frères (jusqu'à 7, préréglages emboîtés) ne doivent pas continuer à
// tourner pour une recherche déjà rendue.
function terminerMoitiesEnCours() {
  for (const w of activeHalfWorkers) w.terminate();
  activeHalfWorkers = [];
}
// Rejette la promesse qui attend les deux moitiés, pour qu'un arrêt pendant
// cette phase fasse sortir `await` immédiatement plutôt que de rester
// bloqué indéfiniment (les Workers tués ne posteront plus jamais de message).
let stopBuildReject: (() => void) | null = null;
// L'arrêt COOPÉRATIF de l'appariement parallèle en cours, reçu du
// coordinateur (`surControle`) — contrairement à `activeHalfWorkers`, un arrêt
// manuel ici ne termine rien : le coordinateur cesse de distribuer des
// morceaux, demande à chaque Worker d'arrêter le sien à sa ligne suivante,
// attend leurs réponses et rend tout ce qui a été trouvé, comme un
// arrêt en phase séquentielle (« garde le meilleur trouvé jusque-là »).
let arreterAppariement: (() => void) | null = null;
let emetteur: EmetteurCandidats | null = null;

// Lanceur de plateforme passé à `apparierRapideEnParallele` — la SEULE partie
// du chemin parallèle qui reste liée à Vite/navigateur (`new Worker(new
// URL(...))`). Son pendant Node : `lancerTravailleurNode`
// (scripts/lib/appariementRapideNode.ts). L'initialisation part en premier,
// ses tableaux typés transférés ; l'ordre des messages garantit qu'elle
// précède tout morceau.
const lancerTravailleurNavigateur: LancerTravailleur<ColonnesCandidats> = (init, transfert): PoigneeTravailleur<ColonnesCandidats> => {
  const worker = new Worker(new URL('./appariementRapide.worker.ts', import.meta.url), { type: 'module' });
  const message: MessageVersAppariement = { type: 'init', init };
  worker.postMessage(message, transfert);
  // Deux canaux sur le même `onmessage` : l'avancement (sans crédit) ne passe jamais par `surMessage`.
  let surResultat: (r: ResultatMorceau<ColonnesCandidats>) => void = () => {};
  let surAvancement: (a: AvancementMorceau) => void = () => {};
  worker.onmessage = (e: MessageEvent<ResultatMorceau<ColonnesCandidats> | AvancementMorceau>) => {
    if (e.data.type === 'avancement') surAvancement(e.data);
    else surResultat(e.data);
  };
  return {
    envoyer: (morceau, t) => worker.postMessage(morceau, t),
    acquitter: () => worker.postMessage({ type: 'credit' }),
    surMessage: (rappel) => {
      surResultat = rappel;
    },
    surAvancement: (rappel) => {
      surAvancement = rappel;
    },
    surErreur: (rappel) => {
      // ⚠️ L'événement est annulé (voir `erreurDeWorkerEnfant`) : il ne doit
      // pas remonter au hook, le coordinateur rend ce qui a été trouvé.
      worker.onerror = erreurDeWorkerEnfant(rappel);
      worker.onmessageerror = (e) => rappel(e);
    },
    arreter: () => {
      const arret: MessageVersAppariement = { type: 'arret' };
      worker.postMessage(arret);
    },
    relever: (valeur) => {
      const seuil: MessageVersAppariement = { type: 'seuil', valeur };
      worker.postMessage(seuil);
    },
    terminer: () => worker.terminate(),
  };
};

function buildHalfInWorker(request: BuildHalfRequest, onProgress: (scanned: number, total: number) => void): Promise<CompartimentType[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./buildHalf.worker.ts', import.meta.url), { type: 'module' });
    activeHalfWorkers.push(worker);
    const cleanup = () => {
      worker.terminate();
      activeHalfWorkers = activeHalfWorkers.filter((w) => w !== worker);
    };
    worker.onmessage = (e: MessageEvent<BuildHalfResponse>) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        onProgress(msg.scanned, msg.total);
        return;
      }
      cleanup();
      resolve(msg.buckets);
    };
    worker.onerror = (err) => {
      cleanup();
      reject(err);
    };
    worker.postMessage(request);
  });
}

function arreterRecherche(raison: 'arret' | 'memoire') {
  if (!stopped) raisonDeLArret = raison;
  stopped = true;
  terminerMoitiesEnCours();
  if (stopBuildReject) stopBuildReject();
  arreterAppariement?.();
}

async function traiterMessage(e: MessageEvent<WorkerRequest>) {
  if ('credit' in e.data) { emetteur?.acquitter(); return; }
  if ('stop' in e.data) {
    arreterRecherche('arret');
    return;
  }
  stopped = false;
  const { coeursPhysiques, memoireTotale, classement } = e.data;
  // Au bureau, le plafond de builds suit la mémoire de la machine. Au-delà,
  // c'est le classeur qui garde les meilleurs : sans lui, personne ne
  // sélectionne, et la recherche s'arrête au plafond comme avant.
  const demandee = avecPlafondDeLaMachine(e.data.params, memoireTotale);
  const params = demandee.auDelaDuPlafond && !classement ? { ...demandee, auDelaDuPlafond: false } : demandee;
  // Sans la sélection du classeur, personne n'écarterait les builds que la seconde étape retrouve.
  const exhaustif = e.data.exhaustif && params.auDelaDuPlafond === true;
  const travailleurs = nombreDeTravailleurs(self.navigator?.hardwareConcurrency, coeursPhysiques);
  const machine = { memoireTotale, travailleurs };
  let sequence = 0;
  // Au-delà du plafond : le seuil de la sélection du classeur, que
  // l'appariement suit pour sauter ce qui n'y entrerait plus (seuilDeNote.ts).
  // Chaque étape a le sien, que ses Workers écoutent ; il part de la valeur du précédent.
  let seuil = params.auDelaDuPlafond ? new SeuilDeNote() : undefined;
  if (classement) {
    // Du classeur : un crédit par bloc reçu, le seuil de sa sélection, ou
    // l'arrêt sur sa mémoire, qui s'applique comme « Arrêter » (ce qui est
    // trouvé se scelle et reste).
    classement.port.onmessage = (m: MessageEvent<unknown>) => routerMessageDuClasseur(m.data, {
      acquitter: () => emetteur?.acquitter(), arreter: () => arreterRecherche('memoire'), relever: (valeur) => seuil?.relever(valeur) });
    classement.port.start();
    // Le nombre de builds à garder part avant le premier bloc.
    if (params.auDelaDuPlafond) classement.port.postMessage({ type: 'selection', idRecherche: classement.idRecherche, plafond: params.maxCollected ?? MAX_COLLECTED });
  }
  const posterBloc = (bloc: BlocCandidats, transfert: ArrayBuffer[]) => {
    if (classement) {
      classement.port.postMessage({ type: 'candidats', idRecherche: classement.idRecherche, sequence: sequence++, bloc }, transfert);
      return;
    }
    const message: WorkerCandidatsMessage = { type: 'candidats', bloc };
    (self as unknown as Worker).postMessage(message, transfert);
  };
  // Les builds envoyés dans le flux, étapes finies comprises, et le plus grand nombre qu'une étape a trouvé.
  let envoyes = 0, trouves = 0;
  // Une recherche entière : le classeur a tout reçu, rien n'est scellé.
  const mener = async (p: SearchParams, palier?: Palier): Promise<Bilan> => {
    const flux = new EmetteurCandidats(posterBloc, envoyes);
    emetteur = flux;
    const { candidates, ...bilan } = await chercher(p, { flux, classement, travailleurs, seuil, dejaTrouves: trouves,
      utiles: palier?.utiles ? (demiBuilds) => limiteDesUtiles(palier, demiBuilds, machine) : null });
    const nombre = await flux.sceller(candidates);
    envoyes += nombre; trouves = Math.max(trouves, nombre);
    return bilan;
  };
  const conclure = (bilan: Bilan, etat?: EtatExhaustif) => {
    if (classement) classement.port.postMessage({ type: 'sceller', idRecherche: classement.idRecherche, nombre: envoyes, derniereSequence: sequence - 1, bilan });
    const message: WorkerResultMessage = { type: 'result', nombre: trouves, ...bilan, ...(etat ? { exhaustif: etat } : {}) };
    (self as unknown as Worker).postMessage(message);
  };
  try {
    if (!exhaustif) { conclure(await mener(params)); return; }
    const { bilan, etat } = await deroulerPaliers({
      filetMs: params.maxMs ?? Infinity, machine, sansBroken: params.requirement.sansBroken === true,
      maintenant: () => performance.now(), arret: () => (stopped ? raisonDeLArret : null),
      surPalier: (palier: Palier) => {
        if (palier.rang > 0) {
          classement?.port.postMessage({ type: 'palier', idRecherche: classement.idRecherche });
          const suivant = new SeuilDeNote();
          if (seuil) suivant.relever(seuil.valeur);
          seuil = suivant;
        }
        const message: WorkerPalierMessage = { type: 'palier', etat: etatExhaustif(palier) };
        (self as unknown as Worker).postMessage(message);
      },
      lancer: async (palier, p) => {
        try {
          return await mener({ ...params, ...p }, palier);
        } catch (erreur) {
          // La seconde étape ne fait qu'ajouter : sa panne ne reprend rien de ce qui est trouvé.
          if (palier.rang === 0) throw erreur;
          console.error('Seconde étape interrompue par une erreur ; ce qui est trouvé reste :', erreur);
          terminerMoitiesEnCours(); arreterAppariement?.();
          if (estEchecAllocation(erreur) || erreur instanceof TropDeDemiBuilds) arreterRecherche('memoire');
          envoyes += await emetteur!.clore();
          return { explored: 0, truncated: true, nearMissByCondition: [], globalNearMiss: null };
        }
      },
    });
    conclure(bilan, etat);
  } catch (erreur) {
    if (!(erreur instanceof PreparationRefusee)) throw erreur;
    (self as unknown as Worker).postMessage(erreur.reponse);
  }
}

/** La préparation n'a rien à chercher : sa réponse, à poster telle quelle à la page. */
class PreparationRefusee extends Error {
  constructor(readonly reponse: WorkerRefusMessage | WorkerErrorMessage) { super('Préparation refusée'); }
}

async function chercher(params: SearchParams, { flux, classement, travailleurs, seuil, dejaTrouves, utiles }: {
  flux: EmetteurCandidats; classement: DemandeDeRecherche['classement']; travailleurs: number; seuil: SeuilDeNote | undefined;
  /** Ce qu'une étape précédente a trouvé, que celle-ci retrouve : le compte montré ne redescend pas. */
  dejaTrouves: number;
  /** Ne prendre que les demi-builds utiles, et combien au plus (`TropDeDemiBuilds` au-delà) ; `null` : la construction habituelle. */
  utiles: ((demiBuilds: DemiBuildsSurs) => number) | null;
}): Promise<SearchResult<ColonnesCandidats>> {
  const startedAt = Date.now();
  // ⚠️ `prepareSearch` peut lever `RechercheRefusee` (pool de reliques vide
  // en mode `recherche`) — jamais un simple appel direct ICI : un rejet
  // dans un handler `async self.onmessage` non intercepté ne déclenche NI
  // réponse du Worker NI `Worker.onerror` côté parent (piège JS/navigateur
  // réel) — l'UI restait
  // bloquée en `'running'` indéfiniment. `prepareOrRefuse` (module neutre,
  // testable en Node sans `self`) convertit refus et erreur en résultats
  // NOMMÉS plutôt que de laisser échapper l'exception.
  const outcome = prepareOrRefuse(params);
  if (outcome.kind === 'refus') {
    throw new PreparationRefusee({ type: 'refus', motif: outcome.motif, vide: outcome.vide });
  }
  if (outcome.kind === 'error') {
    throw new PreparationRefusee({ type: 'error', message: outcome.message });
  }
  // Un emplacement vide après les élagages sûrs : la réponse vide est exacte.
  if (outcome.kind === 'empty') {
    return { candidates: creerColonnesCandidats(), explored: 0, truncated: false, nearMissByCondition: [], globalNearMiss: null, sansHeuristique: true };
  }
  const prepared = outcome.prepared;
  const suivre = () => suiviDeLEspace((etape, pct) => {
    const message: WorkerEspaceMessage = { type: 'progress', phase: 'espace', etape, pct };
    (self as unknown as Worker).postMessage(message);
  }, PROGRESS_THROTTLE_MS);
  let suivi = suivre();

  // ⚠️ Deux moitiés INDÉPENDANTES (aucune ne dépend du résultat CONSTRUIT de
  // l'autre — seulement de `maxSetsForA`/`maxSetsForB`, déjà calculés par
  // `prepareSearch`) : construites en parallèle, un Worker par moitié ET par
  // préréglage construit (2 à 8), pour utiliser plusieurs cœurs plutôt qu'un
  // seul pendant cette phase.
  let bucketsA: CompartimentType[];
  let bucketsB: CompartimentType[];
  // La construction habituelle a ses propres messages : après elle, le délai avant le premier de l'espace repart.
  let construit = false;
  if (utiles) {
    // Sur ce fil : le tri lit les deux moitiés l'une contre l'autre. Rien n'est encore parti au classeur : une étape qui se
    // refuse (`TropDeDemiBuilds`), faute de place comprise, laisse la recherche repartir autrement.
    try {
      ({ bucketsA, bucketsB } = moitiesUtiles(prepared, params.combosOrderMode, utiles(prepared.demiBuildsSurs), suivi.tri));
    } catch (erreur) {
      throw estEchecAllocation(erreur) ? new TropDeDemiBuilds(Infinity) : erreur;
    }
    await cederLaMain();
  } else try {
    // ⚠️ Pas de throttle ICI (contrairement à la phase d'appariement plus
    // bas) : chacun des Workers enfants (buildHalf.worker.ts) throttle
    // déjà SES PROPRES messages indépendamment — un throttle commun aux DEUX
    // moitiés ferait courir le message de l'une contre celui de l'autre (un
    // message de A qui arrive juste après un de B ferait sauter celui de B,
    // et vice-versa), aggravant le risque qu'aucun des deux ne semble jamais
    // atteindre 100 % — voir le point de passage final garanti dans
    // buildHalf.worker.ts. Relayer sans throttle supplémentaire reste sûr :
    // le débit combiné des Workers enfants (2 à 8 selon les préréglages
    // emboîtés, chacun ≤ ~1 message/150ms) ne peut pas flooder le fil
    // principal. Le compte d'une moitié somme ceux de ses Workers.
    const postBuildProgress = (half: 'A' | 'B', scanned: number, total: number) => {
      const message: WorkerBuildingMessage = { type: 'progress', phase: 'building', half, scanned, total, pct: total > 0 ? scanned / total : 0 };
      (self as unknown as Worker).postMessage(message);
    };
    const tri = trierLesPrereglages(prepared, params.combosOrderMode, suivi.tri);
    construit = tri.issue === 'aucun';
    await cederLaMain();
    if (stopped) throw new Error('stopped');
    const abortPromise = new Promise<never>((_, reject) => {
      stopBuildReject = () => reject(new Error('stopped'));
    });
    // Un Worker enfant par moitié ET par préréglage construit (préréglages
    // emboîtés), tous lancés ensemble ; l'union des rétentions se fait ici,
    // par moitié, dans l'ordre des préréglages (`construireMoitiesEmboitees`).
    ({ bucketsA, bucketsB } = await Promise.race([
      construireMoitiesEmboiteesTypees(prepared, params.combosOrderMode, tri.lanceur(buildHalfInWorker), construit ? postBuildProgress : undefined),
      abortPromise,
    ]));
  } catch {
    // Arrêt manuel pendant la construction, ou erreur d'un Worker de moitié :
    // rien n'existe encore à ressortir (aucune paire n'a pu être évaluée) — un
    // résultat vide, tronqué, est le seul choix honnête, même comportement que
    // l'ancien code pour `phase: 'building'`.
    return { candidates: creerColonnesCandidats(), explored: 0, truncated: true, nearMissByCondition: [], globalNearMiss: null };
  } finally {
    stopBuildReject = null;
    // La construction rejette dès la PREMIÈRE moitié en erreur
    // (`construireMoitiesEmboitees`) : les autres sont encore en vol ici.
    terminerMoitiesEnCours();
  }
  if (stopped) {
    return { candidates: creerColonnesCandidats(), explored: 0, truncated: true, nearMissByCondition: [], globalNearMiss: null };
  }

  // Taille RÉELLE de l'espace à épuiser (voir `totalPairCount`), contrat
  // numérique et encodage — calculés UNE SEULE FOIS, maintenant que les deux
  // moitiés sont construites (avant ça, seule l'estimation brute
  // pré-recherche, `estimateSearchSpace`, existe), puis repris tels quels par
  // l'appariement (`espace`) : le plan des morceaux se découpe sur le relevé
  // des lignes qui donne `totalPairs`. Les prédicats de ligne lisent chaque
  // demi-build A pour chaque paire de compartiments ouverte, jamais le
  // produit des demi-builds A × B.
  // ⚠️ Le relevé se fait sur ce qui est parcouru : au-delà du plafond, les
  // tranches de note des compartiments (tranchesDeNote.ts), mêmes paires dans
  // un autre ordre. `sansHeuristique`, lui, se lit sur les compartiments de la
  // construction : les tranches d'un compartiment plein sont plus petites que lui.
  const sansHeuristique = sansHeuristiqueDe(prepared, bucketsA, bucketsB);
  if (construit) suivi = suivre();
  ({ bucketsA, bucketsB } = compartimentsDuParcours(prepared, params, bucketsA, bucketsB, {}, suivi.rangement));
  const espace = analyserEspace(prepared, bucketsA, bucketsB, suivi.comptage);
  const totalPairs = espace.releve.total;

  // Le régime (parallelPairing.ts) : parallèle à partir du seuil, séquentiel
  // en dessous ET hors contrat numérique du noyau, où `apparier` parcourt
  // les colonnes sans saut — le coordinateur parallèle, lui, n'a
  // pas de repli.
  {
    const regime = regimeAppariement(totalPairs, espace.motifContrat);
    let dernierMessage = 0;
    // L'écran montre l'AVANCEMENT (paires parcourues, morceaux non fusionnés
    // compris en parallèle), jamais la seule fusion, qui attend le morceau de
    // tête ; le résultat garde `explored` = paires traitées.
    const postProgress = async (_traitees: number, candidats: ColonnesCandidats, avancement: number) => {
      classement?.port.postMessage({ type: 'activer', idRecherche: classement.idRecherche });
      const now = Date.now();
      // drivePairing espace déjà le séquentiel, vidages de blocs compris.
      if (regime === 'parallele' && now - dernierMessage <= PROGRESS_THROTTLE_MS) return;
      dernierMessage = now;
      const message: WorkerPairingMessage = {
        type: 'progress',
        phase: 'pairing',
        explored: avancement,
        found: Math.max(dejaTrouves, candidats.length),
        pct: estimatePct(prepared, totalPairs, avancement, candidats.length, now - startedAt),
        totalPairs,
      };
      (self as unknown as Worker).postMessage(message);
    };
    // ⚠️ `try/catch` à ne pas retirer, comme pour la phase de construction
    // juste au-dessus : sur l'erreur d'un Worker enfant, le coordinateur
    // termine tous les Workers puis rejette, et une rejection NON interceptée
    // dans un handler `async self.onmessage` ne remonte PAS via
    // `Worker.onerror` au parent — sans ce `catch`, aucun message `result`/
    // `error` ne serait posté, l'UI resterait bloquée en `'running'`. Le rejet
    // porte ce qui a été fusionné avant l'erreur (`resultatApresErreur`) :
    // l'écran garde les candidats déjà montrés, et l'erreur est journalisée.
    let resultatFinal: SearchResult<ColonnesCandidats>;
    try {
      const { resultat } = await lancerAppariement({
        collecte: creerColonnesCandidats(),
        regime, flux,
        estArrete: () => stopped,
        params, prepared, bucketsA, bucketsB, totalPaires: totalPairs, espace,
        travailleurs,
        lancer: lancerTravailleurNavigateur, startedAt,
        surControle: (controle) => {
          arreterAppariement = controle.arreter;
        },
        surProgression: postProgress,
        ...(seuil ? { seuil } : {}),
      });
      resultatFinal = resultat;
    } catch (erreur) {
      if (!(erreur instanceof ErreurAppariementParallele)) throw erreur;
      console.error('Appariement parallèle interrompu par une erreur ; résultat rendu tronqué, avec ce qui a été fusionné :', erreur);
      resultatFinal = resultatApresErreur(erreur, creerColonnesCandidats());
    } finally {
      arreterAppariement = null;
    }
    return { ...resultatFinal, sansHeuristique, poolsSurs: prepared.poolsSurs, demiBuildsSurs: prepared.demiBuildsSurs };
  }

}

// Une promesse rejetée par onmessage ne déclenche pas onerror chez le parent.
// Cette garde couvre aussi le scellement du flux, y compris depuis un rattrapage de panne.
self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  void traiterMessage(e).catch((erreur: unknown) => {
    stopped = true;
    terminerMoitiesEnCours();
    stopBuildReject?.();
    arreterAppariement?.();
    console.error('Recherche de runes interrompue :', erreur);
    const message: WorkerErrorMessage = { type: 'error', message: erreur instanceof Error ? erreur.message : String(erreur) };
    (self as unknown as Worker).postMessage(message);
  });
};
