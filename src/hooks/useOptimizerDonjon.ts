import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { chargerDonjons, type DonneesDonjons } from '../lib/donjon/donjons';
import { lireEtatDonjon, type EtatDonjon } from '../lib/donjon/etat';
import type { EntreeRecherche, EquipeJugee, EtapeRecherche, ResultatRecherche } from '../lib/donjon/recherche';
import { chargerDetail, type DetailMonstre } from '../lib/monsterSkills';
import type { DemandeDonjon, ReponseDonjon } from '../workers/optimizerDonjon.worker';
import { lireTravail, saveLocal, usePersistence } from './usePersistence';

// L'état de l'écran de l'Optimizer de donjon : conservé comme le reste du
// travail, par `saveLocal`, seulement si l'utilisateur a accepté de garder ses
// données ; relu au montage de la page.
export const CLE_OPTIMIZER_DONJON = 'swblacksmith-optimizer-donjon-v1';

export function useEtatDonjon(): { etat: EtatDonjon; setEtat: Dispatch<SetStateAction<EtatDonjon>> } {
  const [etat, setEtat] = useState<EtatDonjon>(() => lireEtatDonjon(lireTravail(CLE_OPTIMIZER_DONJON)));
  const persist = usePersistence();
  useEffect(() => {
    saveLocal(CLE_OPTIMIZER_DONJON, JSON.stringify(etat));
  }, [etat, persist]);
  return { etat, setEtat };
}

/** Les vagues des donjons suivis (`public/data/donjons.json`) : `undefined` tant qu'elles se chargent, `null` quand le fichier manque. */
export function useDonneesDonjons(): DonneesDonjons | null | undefined {
  const [donnees, setDonnees] = useState<DonneesDonjons | null | undefined>(undefined);
  useEffect(() => {
    let vivant = true;
    chargerDonjons().then((d) => {
      if (vivant) setDonnees(d);
    });
    return () => {
      vivant = false;
    };
  }, []);
  return donnees;
}

/**
 * Les fiches de compétences de ces espèces (`chargerDetail`, mémorisée pour la
 * session), par `com2usId`. `pret` : toutes celles demandées sont là.
 */
export function useDetailsMonstres(com2usIds: readonly number[]): { details: ReadonlyMap<number, DetailMonstre | null>; pret: boolean } {
  const [details, setDetails] = useState<ReadonlyMap<number, DetailMonstre | null>>(() => new Map());
  const cle = [...new Set(com2usIds)].sort((a, b) => a - b).join(',');
  useEffect(() => {
    let vivant = true;
    const ids = cle === '' ? [] : cle.split(',').map(Number);
    Promise.all(ids.map((id) => chargerDetail(id).then((d) => [id, d] as const))).then((paires) => {
      if (vivant) setDetails((avant) => new Map([...avant, ...paires]));
    });
    return () => {
      vivant = false;
    };
  }, [cle]);
  return { details, pret: com2usIds.every((id) => details.has(id)) };
}

export type StatutDonjon = 'repos' | 'recherche' | 'simulation' | 'erreur';

export interface ResultatDonjon {
  /** `null` : une simulation de l'équipement porté, sans recherche. */
  recherche: ResultatRecherche | null;
  equipe: EquipeJugee;
  /** L'équipe et le donjon du résultat : il n'est montré que tant que l'écran les désigne encore. */
  signature: string;
}

/**
 * La recherche de l'Optimizer de donjon, dans son Worker. Une demande à la
 * fois : en lancer une autre, ou arrêter, termine le Worker en cours.
 */
export function useRechercheDonjon() {
  const [statut, setStatut] = useState<StatutDonjon>('repos');
  const [etape, setEtape] = useState<EtapeRecherche | null>(null);
  const [resultat, setResultat] = useState<ResultatDonjon | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);

  const arreter = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setStatut('repos');
    setEtape(null);
  }, []);
  useEffect(() => () => workerRef.current?.terminate(), []);

  const lancer = useCallback((type: DemandeDonjon['type'], entree: EntreeRecherche, signature: string) => {
    workerRef.current?.terminate();
    const worker = new Worker(new URL('../workers/optimizerDonjon.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    setStatut(type === 'chercher' ? 'recherche' : 'simulation');
    setEtape(null);
    setErreur(null);
    const finir = () => {
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
    worker.onmessage = (e: MessageEvent<ReponseDonjon>) => {
      if (workerRef.current !== worker) return;
      const reponse = e.data;
      if (reponse.type === 'etape') {
        setEtape(reponse.etape);
        return;
      }
      finir();
      setEtape(null);
      if (reponse.type === 'erreur') {
        setErreur(reponse.message);
        setStatut('erreur');
      } else {
        setResultat({ recherche: reponse.recherche, equipe: reponse.equipe, signature });
        setStatut('repos');
      }
    };
    worker.onerror = (e) => {
      if (workerRef.current !== worker) return;
      finir();
      setErreur(e.message);
      setStatut('erreur');
    };
    const demande: DemandeDonjon = { type, entree };
    worker.postMessage(demande);
  }, []);

  return { statut, etape, resultat, erreur, lancer, arreter };
}
