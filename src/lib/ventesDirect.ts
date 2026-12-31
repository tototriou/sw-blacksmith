// Les artéfacts vendus pendant que « Direct » suit la partie (Mon compte › Artéfacts › Tri).
// ⚠️ Une vente est une disparition entre deux états SUCCESSIFS du même compte : la lecture entière
// du fichier (activation, nouvelle connexion) et la coupure ne marquent rien. Le moteur du plugin ne
// retire un artéfact que sur `SellArtifacts` (plugin-swex/source/etatDirect.ts).

import type { ArtifactDetail } from '../types';

export interface VentesDirect {
  wizardId: number | null;
  // Le dernier état vu ; `null` sans compte en direct.
  repere: readonly ArtifactDetail[] | null;
  // La dernière vente d'abord.
  vendus: readonly ArtifactDetail[];
}

export const SANS_VENTE: VentesDirect = { wizardId: null, repere: null, vendus: [] };

// `debut` : les artéfacts viennent d'une lecture entière du fichier live.
export function suivreVentes(avant: VentesDirect, compte: { wizardId: number; artifacts: readonly ArtifactDetail[] } | null, debut: boolean): VentesDirect {
  if (!compte) return avant.repere ? { ...avant, repere: null } : avant;
  const { wizardId, artifacts } = compte;
  const memeCompte = avant.wizardId === wizardId;
  if (memeCompte && !debut && avant.repere === artifacts) return avant;
  const presents = new Set(artifacts.map((a) => a.id));
  const connus = memeCompte ? avant.vendus : SANS_VENTE.vendus;
  // Une pièce de retour (rachetée) n'est plus vendue.
  const restants = connus.filter((a) => !presents.has(a.id));
  const disparus = memeCompte && !debut ? (avant.repere ?? []).filter((a) => !presents.has(a.id)) : [];
  const vendus = disparus.length ? [...disparus, ...restants] : restants.length === connus.length ? connus : restants;
  return { wizardId, repere: artifacts, vendus };
}

// La liste affichée après une vente : l'ordre d'avant, chaque pièce avec son jugement du moment, la
// pièce vendue avec son dernier.
export function garderEnPlace<T extends { art: { id: number } }>(affichee: readonly T[], juges: readonly T[], vendus: readonly { id: number }[]): T[] {
  const parId = new Map(juges.map((j) => [j.art.id, j]));
  const vendues = new Set(vendus.map((a) => a.id));
  return affichee.flatMap((j) => parId.get(j.art.id) ?? (vendues.has(j.art.id) ? [j] : []));
}
