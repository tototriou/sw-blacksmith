import { useCallback, useEffect, useRef, useState } from 'react';
import { useApiStable } from './useStable';
import type { SearchParams, SearchResult } from '../lib/runeBuildOptim';
import type { RelicContext, RelicVide } from '../lib/relicOptim';
import { coeursPhysiques, memoireTotale } from '../lib/bureau';
import { noteHorsRechercheDe, type ContexteResultat } from '../lib/contexteResultat';
import type { InstantaneClassement, VueClassement } from '../lib/classementCompact';
import { ClassementDistant, type ReponseClassement } from '../workers/classementDistant';
import { nombreDeResolveurs } from '../workers/parallelPairing';
import type { DemandeDeRecherche, WorkerResponse } from '../workers/runeBuildOptim.worker';
import type { EtapeEspace } from '../lib/progressionEspace';
import { etatExhaustif, PALIER_DIRECT, type EtatExhaustif } from '../lib/profondeurExhaustive';

export type BuildOptimStatus = 'idle' | 'running' | 'done' | 'error' | 'refused';
export interface HalfBuildProgress { scanned: number; total: number; pct: number }
export type BuildOptimProgress =
  | { phase: 'building'; halves: { A: HalfBuildProgress | null; B: HalfBuildProgress | null } }
  // Les demi-builds rangés par note, puis les combinaisons comptées : une seule barre.
  | { phase: 'espace'; etape: EtapeEspace; pct: number }
  | { phase: 'pairing'; explored: number; found: number; pct: number; totalPairs: number }
  // La recherche est finie (son résultat est arrivé) ; le classeur range les
  // builds trouvés avant de publier le bilan. Rien à arrêter : la recherche
  // ne tourne plus, et le classement est ce qui rend les builds lisibles.
  | { phase: 'classement'; trouves: number };
/**
 * Le bilan d'une recherche finie, sans ses candidats : ils restent dans le
 * classeur. `nombre` : les builds trouvés par le moteur, gardés ou non (un
 * arrêt sur la mémoire n'en garde qu'une partie).
 */
export type BilanRecherche = Omit<SearchResult, 'candidates'> & { nombre: number };
// Le compte du moteur : les reçus, ou, après un arrêt sur la mémoire, tout le
// trouvé (celui de son avis), dont le classeur n'a gardé qu'une partie.
const bilanDe = (bilan: Omit<SearchResult, 'candidates'>, p: InstantaneClassement): BilanRecherche =>
  ({ ...bilan, nombre: p.arretMemoire?.trouves ?? p.comptes.recus });
// `resolutions` : le pool, indexé par voie ; une case vide est un Worker retiré.
type Classement = { worker: Worker; resolutions: (Worker | null)[]; pilote: ClassementDistant };

/** Propriétaire remonté dans App : la navigation ne termine aucun de ces Workers. */
export function useBuildOptimSearch() {
  const workerRef = useRef<Worker | null>(null);
  const classementRef = useRef<Classement | null>(null);
  const runIdRef = useRef(0);
  const demarrerRef = useRef<((idRecherche: number) => void) | null>(null);
  const arretDemandeRef = useRef(false);
  const publicationRef = useRef<InstantaneClassement | null>(null);
  const vueRef = useRef<VueClassement | null>(null);
  const [status, setStatus] = useState<BuildOptimStatus>('idle');
  const [result, setResult] = useState<BilanRecherche | null>(null);
  const [progress, setProgress] = useState<BuildOptimProgress | null>(null);
  const [refusal, setRefusal] = useState<{ motif: 'relique-pool-vide'; vide: RelicVide } | null>(null);
  const [relicContext, setRelicContext] = useState<RelicContext | undefined>(undefined);
  const [contexte, setContexte] = useState<ContexteResultat | null>(null);
  const [classement, setClassement] = useState<InstantaneClassement | null>(null);
  // Le propriétaire est perdu : le dernier instantané reste montré, non actionnable.
  const [classementInterrompu, setClassementInterrompu] = useState(false);
  // Profondeur « Exhaustif » : l'étape en cours, puis où et pourquoi la recherche s'est arrêtée. La fin attend
  // le classement, comme le bilan : tant qu'il se range, l'écran montre la dernière étape.
  const [exhaustif, setExhaustif] = useState<EtatExhaustif | null>(null);
  const finExhaustiveRef = useRef<EtatExhaustif | null>(null);
  const coeursPhysiquesRef = useRef<number | null>(null);
  const memoireTotaleRef = useRef<number | null>(null);
  useEffect(() => {
    let actif = true;
    void coeursPhysiques().then((n) => { if (actif) coeursPhysiquesRef.current = n; });
    void memoireTotale().then((n) => { if (actif) memoireTotaleRef.current = n; });
    return () => { actif = false; };
  }, []);
  const terminerRecherche = useCallback(() => {
    runIdRef.current++; demarrerRef.current = null;
    arretDemandeRef.current = false;
    const worker = workerRef.current;
    if (worker) { worker.onmessage = null; worker.onerror = null; worker.onmessageerror = null; worker.terminate(); }
    workerRef.current = null;
  }, []);
  const detruire = useCallback((d: Classement) => {
    d.worker.onmessage = null; d.worker.onerror = null; d.worker.onmessageerror = null;
    d.worker.terminate(); for (const r of d.resolutions) r?.terminate();
  }, []);
  const detruireClassement = useCallback(() => {
    const d = classementRef.current; classementRef.current = null;
    if (d) detruire(d);
  }, [detruire]);
  const echouer = useCallback((erreur: unknown) => {
    console.error('Recherche de runes interrompue :', erreur);
    setExhaustif(null);
    terminerRecherche(); detruireClassement();
    // Aucune reconstitution : la dernière page reçue reste, marquée interrompue.
    setClassementInterrompu(publicationRef.current !== null);
    setProgress(null); setStatus('error');
  }, [terminerRecherche, detruireClassement]);

  // `exhaustif` : la profondeur « Exhaustif », que le Worker de recherche déroule (`deroulerPaliers`).
  const run = useCallback((_params: SearchParams, photo: ContexteResultat, vue: VueClassement, options?: { exhaustif?: boolean }) => {
    const params = photo.recherche;
    terminerRecherche();
    const myRunId = runIdRef.current;
    setStatus('running'); setResult(null); setProgress(null); setRefusal(null); setClassementInterrompu(false);
    setExhaustif(options?.exhaustif ? etatExhaustif(PALIER_DIRECT) : null); finExhaustiveRef.current = null;
    vueRef.current = vue; publicationRef.current = null;
    setRelicContext(params.relicContext); setContexte(photo); setClassement(null);
    try {
      let d = classementRef.current;
      if (!d) {
        const worker = new Worker(new URL('../workers/classement.worker.ts', import.meta.url), { type: 'module' });
        const vivant = () => classementRef.current?.worker === worker;
        // Le pool de résolveurs, pour la vie du classeur, indexé par voie ; une case vide est un Worker retiré.
        const pool: (Worker | null)[] = [];
        const pilote = new ClassementDistant({ envoyer: (m) => worker.postMessage(m),
          publier: (p) => {
            const precedent = publicationRef.current;
            publicationRef.current = p; setClassement(p);
            if (!p?.bilan) return;
            if (!precedent?.bilan || precedent.versions.idRecherche !== p.versions.idRecherche) {
              setResult(bilanDe(p.bilan, p)); setProgress(null); setStatus('done');
              if (finExhaustiveRef.current) setExhaustif(finExhaustiveRef.current);
            }
          }, ouverte: (id) => demarrerRef.current?.(id),
          erreur: echouer,
          incident: (raison, detail, voie) => {
            if (voie !== undefined) {
              console.error(`File de résolution : ${raison} — résolveur ${voie} retiré, les autres continuent.`, detail);
              pool[voie]?.terminate(); pool[voie] = null;
            } else {
              console.error(`File de résolution : ${raison} — repli dans le classeur.`, detail);
              pool.forEach((r, i) => { r?.terminate(); pool[i] = null; });
            }
          } });
        d = { worker, resolutions: pool, pilote }; classementRef.current = d;
        worker.onmessage = (e: MessageEvent<ReponseClassement>) => {
          if (!vivant()) return;
          try { pilote.recevoir(e.data); } catch (err) { pilote.panne(err); }
        };
        worker.onerror = (e) => pilote.panne(e.message || e);
        worker.onmessageerror = (e) => pilote.panne(e);
        // Un Worker de résolution par voie, avec son canal. Un Worker qui ne se
        // crée pas réduit le pool ; aucun créé, le premier besoin de résolution
        // déclenchera le repli dans le classeur.
        const ports: MessagePort[] = [];
        for (let i = 0, n = nombreDeResolveurs(navigator.hardwareConcurrency, coeursPhysiquesRef.current); i < n; i++) {
          try {
            const resolution = new Worker(new URL('../workers/resolution.worker.ts', import.meta.url), { type: 'module' });
            const canal = new MessageChannel(), voie = ports.length;
            pool.push(resolution); ports.push(canal.port1);
            resolution.postMessage({ type: 'port', port: canal.port2 }, [canal.port2]);
            const panne = (detail: string) => {
              if (!vivant() || pool[voie] !== resolution) return;
              resolution.terminate(); pool[voie] = null;
              worker.postMessage({ type: 'panneResolution', versionSchema: 1, idRecherche: pilote.idRecherche, raison: 'Résolveur interrompu', detail, voie });
            };
            resolution.onerror = (e) => panne(e.message);
            resolution.onmessageerror = () => panne('Réponse du résolveur illisible');
          } catch (err) {
            console.error('Worker de résolution impossible à créer :', err);
          }
        }
        if (ports.length) worker.postMessage({ type: 'portsResolution', ports }, ports);
      }
      const distant = d;
      demarrerRef.current = (idRecherche) => {
        if (runIdRef.current !== myRunId) return;
        try {
          const worker = new Worker(new URL('../workers/runeBuildOptim.worker.ts', import.meta.url), { type: 'module' });
          workerRef.current = worker;
          worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
            if (runIdRef.current !== myRunId) return;
            const data = e.data;
            if (data.type === 'progress') {
              if (publicationRef.current?.bilan) return;
              if (data.phase === 'building') setProgress((prev) => ({ phase: 'building', halves: {
                ...(prev?.phase === 'building' ? prev.halves : { A: null, B: null }),
                [data.half]: { scanned: data.scanned, total: data.total, pct: data.pct },
              } }));
              else if (data.phase === 'espace') setProgress({ phase: 'espace', etape: data.etape, pct: data.pct });
              else setProgress({ phase: 'pairing', explored: data.explored, found: data.found, pct: data.pct, totalPairs: data.totalPairs });
            } else if (data.type === 'refus') {
              setExhaustif(null);
              distant.pilote.liberer(); setRefusal({ motif: data.motif, vide: data.vide }); setProgress(null); setStatus('refused');
            } else if (data.type === 'error') echouer(new Error(data.message));
            // Le bilan arrive dans la publication atomique du classeur ; d'ici là, l'écran dit qu'il range.
            else if (data.type === 'result') {
              finExhaustiveRef.current = data.exhaustif ?? null;
              if (!publicationRef.current?.bilan) setProgress({ phase: 'classement', trouves: data.nombre });
              else if (data.exhaustif) setExhaustif(data.exhaustif);
            } else if (data.type === 'palier') setExhaustif(data.etat);
          };
          worker.onerror = (e) => { if (runIdRef.current === myRunId) echouer(e.message || e); };
          worker.onmessageerror = (e) => { if (runIdRef.current === myRunId) echouer(e); };
          const canal = new MessageChannel();
          distant.worker.postMessage({ type: 'portRecherche', idRecherche, port: canal.port1 }, [canal.port1]);
          // Ce que la note lit hors de la recherche part avec elle : la borne de l'appariement s'en sert au-delà du plafond.
          const demande: DemandeDeRecherche = { type: 'recherche', params: { ...params, noteHorsRecherche: noteHorsRechercheDe(photo) },
            coeursPhysiques: coeursPhysiquesRef.current,
            memoireTotale: memoireTotaleRef.current,
            exhaustif: options?.exhaustif === true,
            classement: { port: canal.port2, idRecherche } };
          worker.postMessage(demande, [canal.port2]);
          if (arretDemandeRef.current) worker.postMessage({ stop: true });
        } catch (err) { echouer(err); }
      };
      d.pilote.ouvrir(photo, vue);
    } catch (err) { echouer(err); }
  }, [terminerRecherche, echouer]);

  const changerVue = useCallback((vue: VueClassement) => {
    if (JSON.stringify(vueRef.current) === JSON.stringify(vue)) return;
    vueRef.current = vue; classementRef.current?.pilote.changerVue(vue);
  }, []);
  const stop = useCallback(() => { arretDemandeRef.current = true; workerRef.current?.postMessage({ stop: true }); }, []);
  const cancel = useCallback(() => { terminerRecherche(); classementRef.current?.pilote.liberer(); }, [terminerRecherche]);
  const reset = useCallback(() => {
    cancel(); publicationRef.current = null; setClassement(null); setClassementInterrompu(false); setExhaustif(null);
    setStatus('idle'); setResult(null); setProgress(null); setRefusal(null); setRelicContext(undefined); setContexte(null);
  }, [cancel]);
  useEffect(() => () => { terminerRecherche(); detruireClassement(); }, [terminerRecherche, detruireClassement]);
  return useApiStable({ status, result, progress, refusal, relicContext, contexte, classement, classementInterrompu, exhaustif, changerVue, run, stop, cancel, reset });
}
