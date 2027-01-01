import type { MarqueursChanges } from '../../plugin-swex/source/etatDirect';
import type { RuneDetail } from '../types';

// Les marqueurs de runes changés en jeu depuis la connexion (bureau/swexMarqueurs.ts),
// posés sur l'inventaire du compte de l'app pour l'affichage de « Mon compte ».
//
// ⚠️ **Le compte de l'app ne change pas** : le remplacer remettrait
// l'Optimizer à zéro à chaque marqueur.
export type MarqueursJeu = MarqueursChanges;

// Rien à changer : le MÊME tableau, et une rune non touchée garde son objet.
export function poserMarqueurs(runes: RuneDetail[], changes: Record<number, number>): RuneDetail[] {
  let touche = false;
  const suite = runes.map((r) => {
    const n = changes[r.id];
    if (n === undefined || (r.marker ?? 0) === n) return r;
    touche = true;
    const { marker: _avant, ...reste } = r;
    // Sans marqueur, le champ est ABSENT, jamais à 0 (`runeToDetail`).
    return n > 0 ? { ...reste, marker: n } : reste;
  });
  return touche ? suite : runes;
}

// Un nom vidé en jeu disparaît : l'écran revient à « Marqueur N ».
export function poserNoms(libelles: Record<number, string>, noms: Record<number, string>): Record<number, string> {
  const change = Object.entries(noms).filter(([n, nom]) => (libelles[Number(n)] ?? '') !== nom);
  if (!change.length) return libelles;
  const suite = { ...libelles };
  for (const [n, nom] of change) {
    if (nom) suite[Number(n)] = nom;
    else delete suite[Number(n)];
  }
  return suite;
}
