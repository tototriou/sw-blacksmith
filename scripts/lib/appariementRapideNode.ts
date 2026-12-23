// Le `LancerTravailleur` de Node de l'appariement parallèle de production —
// pendant de `lancerTravailleurNavigateur` (src/workers/runeBuildOptim.worker.ts) :
// bundle esbuild UNE fois par processus, hors de l'arbre, puis un
// `worker_threads` par Worker, tableaux typés transférés à la création. Le
// harnais, le banc et les tests apparient par lui.

import { Worker } from 'worker_threads';
import { existsSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { build } from 'esbuild';
import { AvancementMorceau, ResultatMorceau } from '../../src/lib/appariementRapide';
import { LancerTravailleur } from '../../src/lib/appariementRapideParallele';
import { SortieCandidats } from '../../src/lib/candidatsCompacts';
import { BuildCandidate } from '../../src/lib/runeBuildOptim';
import { ColonnesCandidats, RecepteurCandidats, creerColonnesCandidats } from '../../src/lib/candidatsCompacts';
import type { SelectionDesMeilleurs } from '../../src/lib/selectionMeilleurs';
import { OptionsParallele, ResultatParallele } from '../../src/lib/appariementRapideParallele';
import { SearchResult } from '../../src/lib/runeBuildOptim';
import { EmetteurCandidats, lancerAppariement } from '../../src/workers/pairingDriver';

let bundlePath: string | null = null;

export async function assurerBundleAppariementRapide(): Promise<string> {
  if (bundlePath && existsSync(bundlePath)) return bundlePath;
  const dir = join(tmpdir(), `swblacksmith-appariement-rapide-${Date.now()}-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  bundlePath = join(dir, 'appariement-rapide-worker.cjs');
  await build({
    entryPoints: ['scripts/lib/appariement-rapide-worker.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: bundlePath,
    logLevel: 'error',
  });
  return bundlePath;
}

export function lancerTravailleurNode<C extends SortieCandidats = BuildCandidate[]>(chemin: string): LancerTravailleur<C> {
  return (init, transfert) => {
    const worker = new Worker(chemin, { workerData: init, transferList: transfert });
    return {
      envoyer: (message, t) => worker.postMessage(message, t),
      // Deux canaux sur le même port : l'avancement (sans crédit) ne passe jamais par `surMessage`.
      surMessage: (rappel) => worker.on('message', (m: ResultatMorceau<C> | AvancementMorceau) => {
        if (m.type !== 'avancement') rappel(m);
      }),
      surAvancement: (rappel) => worker.on('message', (m: ResultatMorceau<C> | AvancementMorceau) => {
        if (m.type === 'avancement') rappel(m);
      }),
      acquitter: () => worker.postMessage({ type: 'credit' }),
      surErreur: (rappel) => {
        worker.on('error', rappel);
        worker.on('exit', (code) => {
          if (code !== 0) rappel(new Error(`Worker d’appariement sorti avec le code ${code}`));
        });
      },
      arreter: () => worker.postMessage({ type: 'arret' }),
      relever: (valeur) => worker.postMessage({ type: 'seuil', valeur }),
      // Fin coopérative (voir la coquille) ; le fil sort seul une fois son port fermé.
      terminer: () => {
        worker.postMessage({ type: 'fin' });
      },
    };
  };
}

/** Les objets appartiennent à la sortie de l'outil ; le transport reste celui de l'écran. */
export async function apparierNode(
  options: Omit<OptionsParallele<ColonnesCandidats>, 'lancer'> & {
    regime: 'sequentiel' | 'parallele';
    cheminBundle?: string;
    observer?: (explored: number, candidats: ColonnesCandidats) => void;
    estArrete?: () => boolean;
    /**
     * Au-delà du plafond (`SearchParams.auDelaDuPlafond`) : la réception qui garde les meilleurs, comme le classeur de l'écran.
     * Avec `seuil`, son seuil d'entrée remonte à l'appariement : à ne passer que si la sélection note par l'objectif lancé
     * (`noteDuLancement`), la seule note que l'appariement sait borner.
     */
    selection?: SelectionDesMeilleurs;
    /**
     * Une étape d'« Exhaustif » : d'autres recherches passent par la même sélection. Ses blocs suivent ceux qu'elle a déjà
     * reçus, et elle n'est pas scellée : `candidates` reste vide, l'appelant scelle après la dernière étape.
     */
    etape?: boolean;
  }
): Promise<{ resultat: SearchResult; parallele?: ResultatParallele }> {
  if (options.params.auDelaDuPlafond && !options.selection) throw new Error('Au-delà du plafond sans sélection : les candidats grandiraient sans borne');
  if (options.seuil && !options.selection) throw new Error('Seuil de note sans sélection pour le monter');
  const recepteur = options.selection ?? new RecepteurCandidats(0);
  const flux = new EmetteurCandidats((bloc, transfert) => {
    recepteur.recevoir([structuredClone(bloc, { transfer: transfert })]);
    // Le seuil de la sélection remonte à l'appariement dès qu'il change.
    if (options.selection) options.seuil?.relever(options.selection.seuilDEntree);
    flux.acquitter();
  }, options.etape && options.selection ? options.selection.trouves : 0);
  const r = await lancerAppariement({
    ...options, collecte: creerColonnesCandidats(), flux,
    lancer: lancerTravailleurNode<ColonnesCandidats>(options.cheminBundle ?? await assurerBundleAppariementRapide()),
  });
  const nombre = await flux.sceller(r.resultat.candidates);
  const candidates = options.etape ? [] : recepteur.sceller(nombre);
  return { resultat: { ...r.resultat, candidates },
    ...(r.parallele ? { parallele: { ...r.parallele, candidates } } : {}) };
}
