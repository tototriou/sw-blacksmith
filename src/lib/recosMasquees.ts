// Les recommandations masquées (docs/02-app/siege/feat-recommandations/rendu-de-la-page.md
// § « Masquées ») : pour ne pas être pollué quand on a accès à trop de recommandations.
// Calcul pur, testé (tests/recos-masquees.test.ts).
//
// ⚠️ **Ce qu'on masque** (décision de l'utilisateur) : une recommandation, ou un serveur
// Discord entier. Une recommandation de salon se masque par son SALON (un salon = une
// recommandation) : la marque survit à une relecture, qui recrée la recommandation ; une
// recommandation de l'appareil, par son identifiant.
// ⚠️ **Masquer n'est que l'affichage** : une recommandation de salon masquée reste lue et
// synchronisée avec les autres ; la réafficher la montre à jour.

import type { Reco } from '../types';

export interface Masquees {
  recos: string[]; // identifiants des recommandations de l'appareil
  salons: string[];
  serveurs: string[];
}

export const AUCUNE_MASQUEE: Masquees = { recos: [], salons: [], serveurs: [] };

// Relu avec méfiance : ce qui n'est pas une liste de textes est écarté, les doublons aussi.
export function lireMasquees(brut: string | null): Masquees {
  let v: unknown;
  try {
    v = JSON.parse(brut ?? 'null');
  } catch {
    return AUCUNE_MASQUEE;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return AUCUNE_MASQUEE;
  const o = v as Record<string, unknown>;
  const textes = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string' && s.length > 0 && s.length <= 100))] : []);
  return { recos: textes(o.recos), salons: textes(o.salons), serveurs: textes(o.serveurs) };
}

export const estVide = (m: Masquees) => !m.recos.length && !m.salons.length && !m.serveurs.length;

// Pourquoi une recommandation est masquée : son serveur, son salon, elle-même ; `null` : elle
// ne l'est pas. Le serveur l'emporte : la réafficher, c'est réafficher le serveur.
export type RaisonMasquee = 'serveur' | 'salon' | 'reco';
export function raisonMasquee(r: Reco, m: Masquees): RaisonMasquee | null {
  if (r.lien) {
    if (m.serveurs.includes(r.lien.serveurId)) return 'serveur';
    if (m.salons.includes(r.lien.salonId)) return 'salon';
    return null;
  }
  return m.recos.includes(r.id) ? 'reco' : null;
}
export const estMasquee = (r: Reco, m: Masquees) => raisonMasquee(r, m) !== null;

// Les recommandations affichées (hors masquées), et les masquées seules.
export const sansMasquees = (recos: readonly Reco[], m: Masquees): Reco[] => (estVide(m) ? [...recos] : recos.filter((r) => !estMasquee(r, m)));
export const recosMasquees = (recos: readonly Reco[], m: Masquees): Reco[] => recos.filter((r) => estMasquee(r, m));

const avec = (liste: string[], x: string, oui: boolean) => (oui ? (liste.includes(x) ? liste : [...liste, x]) : liste.filter((y) => y !== x));

// Masquer (`oui`) ou réafficher une recommandation : par son salon si elle en a un. Réafficher
// une recommandation masquée par son serveur réaffiche le serveur.
export function masquerReco(m: Masquees, r: Reco, oui: boolean): Masquees {
  if (!oui && r.lien && m.serveurs.includes(r.lien.serveurId)) return masquerServeur(m, r.lien.serveurId, false);
  if (r.lien) return { ...m, salons: avec(m.salons, r.lien.salonId, oui) };
  return { ...m, recos: avec(m.recos, r.id, oui) };
}

export const masquerServeur = (m: Masquees, serveurId: string, oui: boolean): Masquees => ({ ...m, serveurs: avec(m.serveurs, serveurId, oui) });

// Les serveurs masqués qui ont encore des recommandations ici, avec leur nom (le nom
// vient de la recommandation liée : un serveur masqué a quitté la colonne).
export function serveursMasques(recos: readonly Reco[], m: Masquees): { serveurId: string; nom: string; n: number }[] {
  const parServeur = new Map<string, { serveurId: string; nom: string; n: number }>();
  for (const r of recos) {
    if (!r.lien || !m.serveurs.includes(r.lien.serveurId)) continue;
    const s = parServeur.get(r.lien.serveurId) ?? { serveurId: r.lien.serveurId, nom: r.lien.nomServeur, n: 0 };
    s.n++;
    parServeur.set(r.lien.serveurId, s);
  }
  return [...parServeur.values()];
}
