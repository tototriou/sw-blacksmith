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

// Masquer (`oui`) ou réafficher une recommandation : par son salon si elle en a un.
// Réafficher une recommandation de salon la rend visible quelle que soit la façon dont
// elle est masquée (`afficherSalon`, avec les salons de son serveur connus ici).
export function masquerReco(m: Masquees, r: Reco, oui: boolean, recos: readonly Reco[] = []): Masquees {
  if (r.lien) {
    if (oui) return { ...m, salons: avec(m.salons, r.lien.salonId, true) };
    const serveurId = r.lien.serveurId;
    const salonsDuServeur = recos.flatMap((x) => (x.lien?.serveurId === serveurId ? [x.lien.salonId] : []));
    return afficherSalon(m, r.lien.salonId, serveurId, salonsDuServeur);
  }
  return { ...m, recos: avec(m.recos, r.id, oui) };
}

export const masquerServeur = (m: Masquees, serveurId: string, oui: boolean): Masquees => ({ ...m, serveurs: avec(m.serveurs, serveurId, oui) });

// Réafficher UN salon, quelle que soit la façon dont il est masqué : par lui-même, par
// son serveur, ou les deux. ⚠️ Dans un serveur masqué en entier, le serveur se réaffiche
// et ses AUTRES salons restent masqués, un par un (`salonsDuServeur` : ceux qu'on
// connaît ici) — sinon « Afficher » sur un salon réafficherait tout le serveur, ou rien.
export function afficherSalon(m: Masquees, salonId: string, serveurId: string, salonsDuServeur: readonly string[]): Masquees {
  const salons = m.salons.filter((s) => s !== salonId);
  if (!m.serveurs.includes(serveurId)) return { ...m, salons };
  const autres = salonsDuServeur.filter((s) => s !== salonId && !salons.includes(s));
  return { ...m, salons: [...salons, ...autres], serveurs: m.serveurs.filter((s) => s !== serveurId) };
}

// Ce que la liste déroulante « Masquées » montre : les recommandations de l'appareil
// masquées, puis chaque serveur qui a quelque chose de masqué — masqué en entier, ou
// seulement certains de ses salons —, et ses salons masqués.
export interface ArbreMasquees {
  appareil: Reco[];
  serveurs: { serveurId: string; nom: string; entier: boolean; salons: { salonId: string; nom: string; reco: Reco }[] }[];
}
export function arbreMasquees(recos: readonly Reco[], m: Masquees): ArbreMasquees {
  const appareil = recos.filter((r) => !r.lien && m.recos.includes(r.id));
  const serveurs = new Map<string, ArbreMasquees['serveurs'][number]>();
  for (const r of recos) {
    const l = r.lien;
    if (!l || !estMasquee(r, m)) continue;
    const s = serveurs.get(l.serveurId) ?? { serveurId: l.serveurId, nom: l.nomServeur, entier: m.serveurs.includes(l.serveurId), salons: [] };
    if (!s.salons.some((x) => x.salonId === l.salonId)) s.salons.push({ salonId: l.salonId, nom: l.nomSalon, reco: r });
    serveurs.set(l.serveurId, s);
  }
  return { appareil, serveurs: [...serveurs.values()] };
}
