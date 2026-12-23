import { useCallback, useEffect, useRef, useState } from 'react';
import { useApiStable } from './useStable';
import { MAX_COLLECTED, type SearchParams, type SearchResult } from '../lib/runeBuildOptim';
import type { RelicContext, RelicVide } from '../lib/relicOptim';
import { coeursPhysiques, memoireTotale } from '../lib/bureau';
import { noteHorsRechercheDe, type ContexteResultat } from '../lib/contexteResultat';
import type { InstantaneClassement, VueClassement } from '../lib/classementCompact';
import { ClassementDistant, type ReponseClassement } from '../workers/classementDistant';
import { nombreDeResolveurs } from '../workers/parallelPairing';
import type { DemandeDeRecherche, WorkerResponse } from '../workers/runeBuildOptim.worker';
import { etatExhaustif, filetDuPalier, parametresDuPalier, plafondDuPalier, PREMIER_PALIER, suiteExhaustive, type EtatExhaustif, type Palier } from '../lib/profondeurExhaustive';

export type BuildOptimStatus = 'idle' | 'running' | 'done' | 'error' | 'refused';
export interface HalfBuildProgress { scanned: number; total: number; pct: number }
export type BuildOptimProgress =
  | { phase: 'building'; halves: { A: HalfBuildProgress | null; B: HalfBuildProgress | null } }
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
// Profondeur « Exhaustif » en cours : la photo et la vue du lancement, le
// palier, et l'instant du lancement, qui juge le filet de temps de l'ensemble
// (src/lib/profondeurExhaustive.ts).
type Paliers = { photo: ContexteResultat; vue: VueClassement; palier: Palier; debut: number };
// Le dernier palier complet d'« Exhaustif », gardé pendant le suivant : son
// classeur, sa photo, la vue qu'il sert, sa dernière page et son bilan. Ses
// résultats restent à l'écran pendant que le suivant tourne ; il revient tel
// quel si le suivant est coupé.
type Garde = { classement: Classement; palier: Palier; photo: ContexteResultat; vue: VueClassement | null;
  publication: InstantaneClassement; resultat: BilanRecherche };

/** Propriétaire remonté dans App : la navigation ne termine aucun de ces Workers. */
export function useBuildOptimSearch() {
  const workerRef = useRef<Worker | null>(null);
  const classementRef = useRef<Classement | null>(null);
  const runIdRef = useRef(0);
  const demarrerRef = useRef<((idRecherche: number) => void) | null>(null);
  const arretDemandeRef = useRef(false);
  // La page à l'écran : celle de la recherche en cours, ou celle du palier gardé pendant le suivant.
  const publicationRef = useRef<InstantaneClassement | null>(null);
  // La dernière page de la recherche en cours, affichée ou non : son bilan dit qu'elle est finie.
  const enCoursRef = useRef<InstantaneClassement | null>(null);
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
  const paliersRef = useRef<Paliers | null>(null);
  const gardeRef = useRef<Garde | null>(null);
  // La photo de la recherche en cours, au pré-filtrage de son palier.
  const photoRef = useRef<ContexteResultat | null>(null);
  const [exhaustif, setExhaustif] = useState<EtatExhaustif | null>(null);
  // Appelé au bilan d'une recherche : vrai si un palier de plus part à sa place.
  const poursuivrePaliersRef = useRef<((p: InstantaneClassement) => boolean) | null>(null);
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
  const oublierGarde = useCallback(() => {
    const g = gardeRef.current; gardeRef.current = null;
    if (g) detruire(g.classement);
  }, [detruire]);
  const detruireClassement = useCallback(() => {
    const d = classementRef.current; classementRef.current = null;
    if (d) detruire(d);
    oublierGarde();
  }, [detruire, oublierGarde]);
  const echouer = useCallback((erreur: unknown) => {
    console.error('Recherche de runes interrompue :', erreur);
    paliersRef.current = null; setExhaustif(null);
    terminerRecherche(); detruireClassement();
    // Aucune reconstitution : la dernière page reçue reste, marquée interrompue.
    setClassementInterrompu(publicationRef.current !== null);
    setProgress(null); setStatus('error');
  }, [terminerRecherche, detruireClassement]);

  const lancer = useCallback((photo: ContexteResultat, vue: VueClassement) => {
    const params = photo.recherche;
    terminerRecherche();
    const myRunId = runIdRef.current;
    setStatus('running'); setResult(null); setProgress(null); setRefusal(null); setClassementInterrompu(false);
    photoRef.current = photo; vueRef.current = vue; enCoursRef.current = null;
    // Un palier gardé reste à l'écran, avec sa photo, jusqu'à la fin de celui-ci.
    if (!gardeRef.current) { setRelicContext(params.relicContext); setContexte(photo); publicationRef.current = null; setClassement(null); }
    try {
      let d = classementRef.current;
      if (!d) {
        const worker = new Worker(new URL('../workers/classement.worker.ts', import.meta.url), { type: 'module' });
        // Le classeur de la recherche en cours, ou celui d'un palier
        // d'« Exhaustif » gardé, dont les pages restent à l'écran pendant le suivant.
        const garde = () => gardeRef.current?.classement.worker === worker;
        const vivant = () => classementRef.current?.worker === worker || garde();
        // Le pool de résolveurs, pour la vie du classeur, indexé par voie ; une case vide est un Worker retiré.
        const pool: (Worker | null)[] = [];
        const pilote = new ClassementDistant({ envoyer: (m) => worker.postMessage(m),
          publier: (p) => {
            // Gardé : ses pages (sa file de résolution) s'affichent, et la dernière attend son retour éventuel.
            const g = gardeRef.current;
            if (g?.classement.worker === worker) { if (p) { g.publication = p; publicationRef.current = p; setClassement(p); } return; }
            const precedent = enCoursRef.current;
            enCoursRef.current = p;
            // Pendant qu'un palier gardé est à l'écran, les pages de celui-ci attendent sa fin.
            if (!gardeRef.current) { publicationRef.current = p; setClassement(p); }
            if (!p?.bilan) return;
            if (!precedent?.bilan || precedent.versions.idRecherche !== p.versions.idRecherche) {
              if (poursuivrePaliersRef.current?.(p)) return;
              // Ce palier fait le résultat : il remplace à l'écran le palier gardé, oublié.
              if (publicationRef.current !== p) {
                const photo = photoRef.current;
                publicationRef.current = p; setClassement(p);
                if (photo) { setContexte(photo); setRelicContext(photo.recherche.relicContext); }
              }
              setResult(bilanDe(p.bilan, p)); setProgress(null); setStatus('done');
            }
          }, ouverte: (id) => demarrerRef.current?.(id),
          // Le classeur gardé perdu : le palier en cours continue, sans palier de repli.
          erreur: (err) => { if (garde()) { console.error('Palier gardé perdu :', err); oublierGarde(); } else echouer(err); },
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
              if (enCoursRef.current?.bilan) return;
              if (data.phase === 'building') setProgress((prev) => ({ phase: 'building', halves: {
                ...(prev?.phase === 'building' ? prev.halves : { A: null, B: null }),
                [data.half]: { scanned: data.scanned, total: data.total, pct: data.pct },
              } }));
              else setProgress({ phase: 'pairing', explored: data.explored, found: data.found, pct: data.pct, totalPairs: data.totalPairs });
            } else if (data.type === 'refus') {
              // Un refus vaut pour tous les paliers : « Exhaustif » s'arrête avec lui.
              paliersRef.current = null; setExhaustif(null); oublierGarde();
              distant.pilote.liberer(); setRefusal({ motif: data.motif, vide: data.vide }); setProgress(null); setStatus('refused');
            } else if (data.type === 'error') echouer(new Error(data.message));
            // Le bilan arrive dans la publication atomique du classeur ; d'ici là, l'écran dit qu'il range.
            else if (data.type === 'result' && !enCoursRef.current?.bilan) setProgress({ phase: 'classement', trouves: data.nombre });
          };
          worker.onerror = (e) => { if (runIdRef.current === myRunId) echouer(e.message || e); };
          worker.onmessageerror = (e) => { if (runIdRef.current === myRunId) echouer(e); };
          const canal = new MessageChannel();
          distant.worker.postMessage({ type: 'portRecherche', idRecherche, port: canal.port1 }, [canal.port1]);
          // Ce que la note lit hors de la recherche part avec elle : la borne de l'appariement s'en sert au-delà du plafond.
          const demande: DemandeDeRecherche = { type: 'recherche', params: { ...params, noteHorsRecherche: noteHorsRechercheDe(photo) },
            coeursPhysiques: coeursPhysiquesRef.current,
            memoireTotale: memoireTotaleRef.current,
            classement: { port: canal.port2, idRecherche } };
          worker.postMessage(demande, [canal.port2]);
          if (arretDemandeRef.current) worker.postMessage({ stop: true });
        } catch (err) { echouer(err); }
      };
      d.pilote.ouvrir(photo, vue);
    } catch (err) { echouer(err); }
  }, [terminerRecherche, echouer, oublierGarde]);

  // Un palier d'« Exhaustif » : la photo du lancement, au pré-filtrage du
  // palier, avec ce qu'il reste du filet de temps de l'ensemble, et, pendant
  // qu'un palier est gardé, ce qu'il reste du plafond de builds.
  const lancerPalier = useCallback((a: Paliers) => {
    const g = gardeRef.current, base = a.photo.recherche;
    const recherche = { ...base, ...parametresDuPalier(a.palier),
      maxMs: filetDuPalier(performance.now() - a.debut, base.maxMs ?? Infinity),
      ...(g ? { maxCollected: plafondDuPalier(base.maxCollected ?? MAX_COLLECTED, g.resultat.nombre) } : {}) };
    setExhaustif(etatExhaustif(a.palier, null, null, g?.palier ?? null));
    lancer({ ...a.photo, recherche }, a.vue);
  }, [lancer]);

  poursuivrePaliersRef.current = (p) => {
    const a = paliersRef.current;
    if (!a || !p.bilan) return false;
    const suite = suiteExhaustive({ palier: a.palier, tronque: p.bilan.truncated, arrete: arretDemandeRef.current, memoire: p.arretMemoire != null,
      depasse: p.depassement != null,
      sansHeuristique: p.bilan.sansHeuristique === true, poolsSurs: p.bilan.poolsSurs ?? null,
      ecouleMs: performance.now() - a.debut, filetMs: a.photo.recherche.maxMs ?? Infinity });
    const g = gardeRef.current;
    if ('garde' in suite && g) {
      // Le palier coupé cède la place au palier gardé, déjà à l'écran, tel
      // qu'il était : sa page, son bilan, sa photo et la vue courante.
      paliersRef.current = null; gardeRef.current = null;
      const coupe = classementRef.current; classementRef.current = g.classement;
      if (coupe) detruire(coupe);
      publicationRef.current = g.publication; enCoursRef.current = g.publication; setClassement(g.publication);
      setContexte(g.photo); photoRef.current = g.photo; setRelicContext(g.photo.recherche.relicContext);
      setResult(g.resultat); setProgress(null); setStatus('done');
      setExhaustif(etatExhaustif(g.palier, suite.fin, { palier: a.palier, raison: suite.fin }));
      return true;
    }
    if ('suivant' in suite) {
      // Ce palier, complet, est gardé pendant le suivant, qui reçoit son propre
      // classeur ; sa page, déjà à l'écran, y reste.
      oublierGarde();
      const d = classementRef.current, photo = photoRef.current;
      if (d && photo) {
        classementRef.current = null;
        gardeRef.current = { classement: d, palier: a.palier, photo, vue: vueRef.current, publication: p, resultat: bilanDe(p.bilan, p) };
      }
      const suivant: Paliers = { ...a, palier: suite.suivant };
      paliersRef.current = suivant;
      // Hors de la publication du classeur, qui ne rouvre pas une recherche en cours d'appel.
      queueMicrotask(() => { if (paliersRef.current === suivant) lancerPalier(suivant); });
      return true;
    }
    // Ce palier fait le résultat : le gardé ne sert plus.
    paliersRef.current = null; oublierGarde(); setExhaustif(etatExhaustif(a.palier, suite.fin));
    return false;
  };

  // `exhaustif` : la profondeur « Exhaustif », par paliers ; sinon la recherche de la photo, telle quelle.
  const run = useCallback((_params: SearchParams, photo: ContexteResultat, vue: VueClassement, options?: { exhaustif?: boolean }) => {
    oublierGarde();
    if (!options?.exhaustif) { paliersRef.current = null; setExhaustif(null); lancer(photo, vue); return; }
    const a: Paliers = { photo, vue, palier: PREMIER_PALIER, debut: performance.now() };
    paliersRef.current = a;
    lancerPalier(a);
  }, [lancer, lancerPalier, oublierGarde]);

  const changerVue = useCallback((vue: VueClassement) => {
    if (JSON.stringify(vueRef.current) === JSON.stringify(vue)) return;
    vueRef.current = vue; classementRef.current?.pilote.changerVue(vue);
    // Le palier gardé est à l'écran : il sert la vue aussi, et la sert encore s'il revient.
    const g = gardeRef.current;
    if (g) { g.vue = vue; g.classement.pilote.changerVue(vue); }
  }, []);
  const stop = useCallback(() => { arretDemandeRef.current = true; workerRef.current?.postMessage({ stop: true }); }, []);
  const cancel = useCallback(() => { paliersRef.current = null; oublierGarde(); terminerRecherche(); classementRef.current?.pilote.liberer(); }, [terminerRecherche, oublierGarde]);
  const reset = useCallback(() => {
    cancel(); publicationRef.current = null; setClassement(null); setClassementInterrompu(false); setExhaustif(null);
    setStatus('idle'); setResult(null); setProgress(null); setRefusal(null); setRelicContext(undefined); setContexte(null);
  }, [cancel]);
  useEffect(() => () => { terminerRecherche(); detruireClassement(); }, [terminerRecherche, detruireClassement]);
  return useApiStable({ status, result, progress, refusal, relicContext, contexte, classement, classementInterrompu, exhaustif, changerVue, run, stop, cancel, reset });
}
