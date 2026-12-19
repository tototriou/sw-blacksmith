import { useCallback, useEffect, useState } from 'react';
import { avecConseil, avecNote, avecPublication, avecSynthese, lireComptesRendus, type ComptesRendus, type Conseil, type PublicationCompteRendu } from '../lib/compteRenduSiege';
import { lireTravail, saveLocal, usePersistence } from './usePersistence';

// Les comptes rendus de siège : une synthèse par membre, une note et une équipe
// conseillée par attaque
// (src/lib/compteRenduSiege.ts). Conservés comme le reste du travail : par
// `saveLocal`, seulement si l'utilisateur a accepté de garder ses données.
export const CLE_COMPTES_RENDUS_SIEGE = 'swblacksmith-siege-comptes-rendus-v1';

export function useComptesRendusSiege() {
  const [comptesRendus, setComptesRendus] = useState<ComptesRendus>(() => lireComptesRendus(lireTravail(CLE_COMPTES_RENDUS_SIEGE)));
  const persist = usePersistence();
  useEffect(() => {
    saveLocal(CLE_COMPTES_RENDUS_SIEGE, JSON.stringify(comptesRendus));
  }, [comptesRendus, persist]);
  const ecrireSynthese = useCallback((matchId: number, joueur: number, texte: string) => setComptesRendus((c) => avecSynthese(c, matchId, joueur, texte)), []);
  const ecrireNote = useCallback((matchId: number, joueur: number, cle: string, texte: string) => setComptesRendus((c) => avecNote(c, matchId, joueur, cle, texte)), []);
  const ecrireConseil = useCallback((matchId: number, joueur: number, cle: string, conseil: Conseil | null) => setComptesRendus((c) => avecConseil(c, matchId, joueur, cle, conseil)), []);
  const noterPublication = useCallback((matchId: number, joueur: number, publie: PublicationCompteRendu) => setComptesRendus((c) => avecPublication(c, matchId, joueur, publie)), []);
  return { comptesRendus, ecrireSynthese, ecrireNote, ecrireConseil, noterPublication };
}
