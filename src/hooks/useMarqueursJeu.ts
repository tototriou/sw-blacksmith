import { useEffect, useMemo, useState } from 'react';
import { swex } from '../lib/bureau';
import { poserMarqueurs, poserNoms, type MarqueursJeu } from '../lib/marqueursJeu';
import type { RuneDetail } from '../types';

// L'inventaire et les noms de marqueurs que montre « Mon compte » quand
// « Direct » est coupé : ceux du compte de l'app, avec les marqueurs changés en
// jeu depuis la connexion. Application de bureau ; sur le site, ceux du compte.
export function useMarqueursJeu(runes: RuneDetail[], libelles: Record<number, string>) {
  const [jeu, setJeu] = useState<MarqueursJeu | null>(null);
  useEffect(() => swex()?.surMarqueurs(setJeu), []);
  const marquees = useMemo(() => (jeu ? poserMarqueurs(runes, jeu.runes) : runes), [runes, jeu]);
  const noms = useMemo(() => (jeu ? poserNoms(libelles, jeu.noms) : libelles), [libelles, jeu]);
  return { runes: marquees, libelles: noms };
}
