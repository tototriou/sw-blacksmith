import { useSyncExternalStore } from 'react';
import { lireMasquees, masquerReco, masquerServeur, type Masquees } from '../lib/recosMasquees';
import type { Reco } from '../types';

// Les recommandations masquées (lib/recosMasquees.ts) : un RÉGLAGE de l'appareil, comme les
// salons favoris (useReglagesDiscord.ts) — écrit même sans l'accord de conservation
// (`CLES_DE_REGLAGE`, usePersistence.ts), sur le site comme dans l'application de bureau
// (décision de l'utilisateur). Ce n'est pas une donnée : c'est ce qu'on veut voir.
//
// Store externe : un second écran monté (écran partagé) suit en direct.

export const CLE_RECOS_MASQUEES = 'swblacksmith-recos-masquees-v1';

function lire(): string | null {
  try {
    return localStorage.getItem(CLE_RECOS_MASQUEES);
  } catch {
    return null;
  }
}

function ecrire(m: Masquees) {
  try {
    if (!m.recos.length && !m.salons.length && !m.serveurs.length) localStorage.removeItem(CLE_RECOS_MASQUEES);
    else localStorage.setItem(CLE_RECOS_MASQUEES, JSON.stringify(m));
  } catch {
    /* stockage indisponible : le réglage vaut pour la session */
  }
}

let courant: Masquees = lireMasquees(lire());
const abonnes = new Set<() => void>();
const changer = (m: Masquees) => {
  courant = m;
  ecrire(m);
  for (const a of abonnes) a();
};

// `recos` : toutes les recommandations — réafficher un salon d'un serveur masqué en entier
// garde ses autres salons masqués (`afficherSalon`).
export const masquerRecommandation = (r: Reco, oui: boolean, recos: readonly Reco[] = []) => changer(masquerReco(courant, r, oui, recos));
export const masquerServeurDiscord = (serveurId: string, oui: boolean) => changer(masquerServeur(courant, serveurId, oui));

// Relit le disque : pour les tests, qui posent un faux stockage avant le rendu.
export function relireRecosMasquees() {
  courant = lireMasquees(lire());
  for (const a of abonnes) a();
}

function abonner(a: () => void) {
  abonnes.add(a);
  return () => abonnes.delete(a);
}

export function useRecosMasquees(): Masquees {
  return useSyncExternalStore(abonner, () => courant, () => courant);
}
