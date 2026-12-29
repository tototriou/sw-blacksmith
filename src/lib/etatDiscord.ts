// L'état de Discord, UNIQUE pour toute l'app : les pages qui s'en servent
// (Recommandations, Statistiques, Mes équipes, Paramètres) lisent et changent le
// même, si bien qu'aller de l'une à l'autre ne relit pas les salons
// (docs/02-app/siege/feat-recommandations/synchronisation-discord.md § « Quand
// la page lit les salons »). En mémoire seulement : un rechargement de l'app
// repart de zéro, et relit.
//
// Store externe, comme les réglages Discord : deux pages ouvertes côte à côte
// (écran partagé) se suivent en direct.

import type { Reco } from '../types';
import type { Sources, Utilisateur } from './discordClient';
import type { SalonAccessible, VersionValide } from './recoDiscord';

export type StatutDiscord = 'inactif' | 'code' | 'lecture' | 'connecte' | 'indisponible';

export interface EtatDiscord {
  statut: StatutDiscord;
  utilisateur: Utilisateur | null;
  sources: Sources | null;
  salons: SalonAccessible[];
  luA: number | null; // dernière lecture réussie, en ms
  // Application de bureau : la session ne peut pas être chiffrée par le
  // système, elle ne survit pas à la fermeture. Toujours vrai sur le site.
  conservable: boolean;
}

export const ETAT_INACTIF: EtatDiscord = { statut: 'inactif', utilisateur: null, sources: null, salons: [], luA: null, conservable: true };

// Ouvrir une page ne relit pas les salons lus depuis moins longtemps ;
// « Actualiser » les relit toujours.
export const FRAICHEUR_MS = 60_000;

let courant: EtatDiscord = ETAT_INACTIF;
// Les salons qui portaient une version valide à la dernière lecture.
let remplis: readonly string[] = [];
let lecture: Promise<void> | null = null;
let generation = 0;
const abonnes = new Set<() => void>();

export const etatDiscord = (): EtatDiscord => courant;

export function changerEtatDiscord(changer: (e: EtatDiscord) => EtatDiscord) {
  courant = changer(courant);
  for (const a of abonnes) a();
}

export function abonnerEtatDiscord(a: () => void) {
  abonnes.add(a);
  return () => { abonnes.delete(a); };
}

export function retenirSalonsRemplis(ids: readonly string[]) {
  remplis = ids;
}

// Déconnexion, session échue, autre compte : l'état repart de zéro, et une
// lecture encore en route ne le changera plus.
export function oublierDiscord() {
  generation++;
  lecture = null;
  remplis = [];
  changerEtatDiscord((e) => ({ ...ETAT_INACTIF, conservable: e.conservable }));
}

// Une seule lecture à la fois : la demander pendant qu'elle court rend la même.
// `perimee` : la session a changé pendant l'attente, la réponse ne vaut plus rien.
export function partagerLecture(lire: (perimee: () => boolean) => Promise<void>): Promise<void> {
  if (lecture) return lecture;
  const g = generation;
  const p: Promise<void> = lire(() => g !== generation).finally(() => {
    if (lecture === p) lecture = null;
  });
  lecture = p;
  return p;
}

// Faut-il lire les salons à l'ouverture d'une page ? Non si la dernière lecture
// est fraîche et que chaque salon rempli a encore sa recommandation : « Tout
// effacer » ou une session chargée ont pu la retirer, et seule une lecture la
// ramène.
export function lectureDue(recos: readonly Reco[], maintenant: number): boolean {
  const age = courant.luA === null ? Infinity : maintenant - courant.luA;
  // Un âge négatif : l'horloge de l'appareil a reculé.
  if (courant.statut !== 'connecte' || age < 0 || age >= FRAICHEUR_MS) return true;
  const lies = new Set(recos.map((r) => r.lien?.salonId));
  return remplis.some((id) => !lies.has(id));
}

// Les versions que l'appareil a déjà, par message : la base de chaque
// recommandation liée, et celle qui attend une fusion. Le service n'en renvoie
// pas le contenu (`lireTout`).
export function versionsConnues(recos: readonly Reco[]): Map<string, VersionValide> {
  const connues = new Map<string, VersionValide>();
  for (const { lien } of recos) {
    if (!lien) continue;
    connues.set(lien.base.messageId, lien.base);
    if (lien.enAttente) connues.set(lien.enAttente.messageId, lien.enAttente);
  }
  return connues;
}
