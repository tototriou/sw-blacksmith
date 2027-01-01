// Appels de la page au service Discord (api/, même origine que le site).
// `fetch` est injecté : les tests rejouent chaque réponse du service.
// Routes et réponses : docs/02-app/siege/feat-recommandations/service-discord.md.

import type { VersionSalon } from '../types';
import type { SalonAccessible, VersionValide } from './recoDiscord';
import { lireFichierSiege, type Completude, type FichierSiege } from './siegePublie';

export const URL_CONNEXION = '/api/discord/login';
// Après la connexion, le service ramène à la page Recommandations ; depuis les
// statistiques, à elles (`retour`, que le service ne lit que parmi ses pages).
export const URL_CONNEXION_STATISTIQUES = `${URL_CONNEXION}?retour=statistiques`;
// L'invitation du bot sur un serveur (sans aucun droit), sur le site.
export const URL_INVITATION = '/api/discord/invitation';
const BASE = '/api/discord';

export type Recuperer = (url: string, init?: RequestInit) => Promise<Response>;

// Sur le site, un 401 se redemande une fois avant de dire « session expirée » :
// une requête parallèle (un autre onglet) a pu renouveler la session, et le
// nouveau cookie part alors avec le second essai. Un 401 précède toute écriture :
// le redemander ne publie rien deux fois.
export function avecSecondEssai(recuperer: Recuperer, attendre: () => Promise<void> = () => new Promise((r) => setTimeout(r, 1000))): Recuperer {
  return async (url, init) => {
    const r = await recuperer(url, init);
    if (r.status !== 401) return r;
    await attendre();
    return recuperer(url, init);
  };
}

export interface Utilisateur { id: string; nom: string }
// `categorie` : le nom de la catégorie Discord du salon, `categorieId` son
// identifiant, `null` hors catégorie ; absents d'un service plus ancien
// (l'application de bureau peut le précéder).
export interface SalonDuService { id: string; nom: string; ecrire: boolean; categorie?: string | null; categorieId?: string | null }
export interface ServeurDuService { id: string; nom: string; icone: string | null; botAdmin: boolean; salons: SalonDuService[] }
export interface Sources { utilisateur: Utilisateur; serveurs: ServeurDuService[] }

// Une réponse du service que la page sait lire, ou la raison de son échec :
// non connecté (session absente ou échue), refusé (droits), service ou réseau
// en panne.
export type Echec = 'non-connecte' | 'refuse' | 'limite' | 'indisponible';
export type Reponse<T> = { ok: true; valeur: T } | { ok: false; echec: Echec };

async function appeler<T>(recuperer: Recuperer, chemin: string, init?: RequestInit): Promise<Reponse<T> & { statut?: number; corps?: unknown }> {
  let r: Response;
  try {
    r = await recuperer(BASE + chemin, { credentials: 'same-origin', ...init });
  } catch {
    return { ok: false, echec: 'indisponible' };
  }
  const corps = await r.json().catch(() => null);
  if (r.ok) return { ok: true, valeur: corps as T, statut: r.status };
  if (r.status === 401) return { ok: false, echec: 'non-connecte', statut: r.status, corps };
  if (r.status === 403) return { ok: false, echec: 'refuse', statut: r.status, corps };
  // Discord limite les appels (voir le service) : à réessayer plus tard.
  if (r.status === 503 && (corps as { erreur?: string } | null)?.erreur === 'limite') return { ok: false, echec: 'limite', statut: r.status, corps };
  return { ok: false, echec: 'indisponible', statut: r.status, corps };
}

export async function lireSession(recuperer: Recuperer): Promise<Reponse<Utilisateur>> {
  const r = await appeler<{ utilisateur: Utilisateur }>(recuperer, '/session');
  return r.ok ? { ok: true, valeur: r.valeur.utilisateur } : { ok: false, echec: r.echec };
}

export async function lireSources(recuperer: Recuperer): Promise<Reponse<Sources>> {
  const r = await appeler<Sources>(recuperer, '/sources');
  return r.ok ? { ok: true, valeur: r.valeur } : { ok: false, echec: r.echec };
}

// Les salons d'une réponse `sources`, sous la forme que la synchronisation lit.
export function salonsAccessibles(s: Sources): SalonAccessible[] {
  return s.serveurs.flatMap((g) => g.salons.map((c) => ({ serveurId: g.id, salonId: c.id, nomServeur: g.nom, nomSalon: c.nom, ecrire: c.ecrire })));
}

export interface LectureSalon { salonId: string; ecrire: boolean; version: VersionSalon | null }

export async function lireSalon(recuperer: Recuperer, salonId: string): Promise<Reponse<LectureSalon>> {
  const r = await appeler<LectureSalon>(recuperer, `/salon?id=${encodeURIComponent(salonId)}`);
  return r.ok ? { ok: true, valeur: r.valeur } : { ok: false, echec: r.echec };
}

// Les salons et la version courante de chacun, en UNE requête (route `tout`) :
// un appel par salon relirait chaque fois le serveur et le membre chez
// Discord, dont les quotas sont serrés. Un salon que le membre ne lit plus
// n'est pas dans la réponse : la synchronisation le traite comme un accès perdu.
//
// `connues` : les versions que l'appareil a déjà, par message. Le service les
// marque `inchangee` au lieu d'en renvoyer le contenu, repris ici ; un service
// qui ignore le paramètre renvoie tout, et se lit de même.
export const CONNUES_MAX = 200; // celui de `routeAutorisee` (discordConnexion.ts)
export async function lireTout(recuperer: Recuperer, connues: ReadonlyMap<string, VersionValide> = new Map()): Promise<Reponse<{ sources: Sources; salons: SalonAccessible[]; versions: Map<string, VersionSalon | null> }>> {
  const ids = [...connues.keys()].filter((id) => /^\d{1,20}$/.test(id)).slice(0, CONNUES_MAX);
  const r = await appeler<Sources & { versions: Record<string, (VersionSalon & { inchangee?: true }) | null> }>(recuperer, ids.length ? `/tout?connus=${ids.join(',')}` : '/tout');
  if (!r.ok) return { ok: false, echec: r.echec };
  const { versions, ...sources } = r.valeur;
  return { ok: true, valeur: { sources, salons: salonsAccessibles(sources), versions: new Map(Object.entries(versions ?? {}).map(([id, v]) => [id, v?.inchangee ? connues.get(v.messageId) ?? null : v])) } };
}

export type ResultatPublication =
  | { type: 'publie'; version: VersionValide }
  | { type: 'conflit'; version: VersionSalon | null }
  | { type: 'refuse' }
  | { type: 'invalide' }
  | { type: 'trop-gros' }
  | { type: 'non-connecte' }
  | { type: 'indisponible' };

// `base` : la version sur laquelle le membre a travaillé (null : il n'en
// connaissait aucune). Un 409 rend la version courante, à fusionner.
export async function publier(recuperer: Recuperer, salonId: string, base: string | null, contenu: string): Promise<ResultatPublication> {
  const r = await appeler<{ version: VersionValide }>(recuperer, '/publier', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ salon: salonId, base, contenu }),
  });
  if (r.ok) return { type: 'publie', version: r.valeur.version };
  if (r.statut === 409) return { type: 'conflit', version: (r.corps as { version?: VersionSalon | null } | null)?.version ?? null };
  // 413 : refusée pour sa taille, par le service ou par Vercel lui-même — à dire
  // comme telle, pas comme une recommandation sans deck.
  if (r.statut === 413) return { type: 'trop-gros' };
  if (r.statut === 400) return { type: 'invalide' };
  if (r.echec === 'non-connecte') return { type: 'non-connecte' };
  if (r.echec === 'refuse') return { type: 'refuse' };
  return { type: 'indisponible' };
}

// Le compte rendu de siège d'un membre (docs/02-app/siege/statistiques.md) : les
// salons où il peut partir, et sa publication par le bot.
export interface SalonEcriture { id: string; nom: string; categorie?: string | null; categorieId?: string | null }
export interface ServeurEcriture { id: string; nom: string; icone: string | null; salons: SalonEcriture[] }

export async function lireSalonsEcriture(recuperer: Recuperer): Promise<Reponse<ServeurEcriture[]>> {
  const r = await appeler<{ serveurs: ServeurEcriture[] }>(recuperer, '/salons-ecriture');
  return r.ok ? { ok: true, valeur: r.valeur.serveurs } : { ok: false, echec: r.echec };
}

// Ce que la page envoie : les monstres par leur `com2usId` (null : inconnu), le
// résultat et du texte, que le service valide et met en forme lui-même.
export interface CompteRenduEnvoye {
  joueur: string;
  siege: string;
  synthese: string;
  // `conseil` : l'équipe conseillée pour l'attaque, absente s'il n'y en a pas.
  attaques: { attaque: (number | null)[]; defense: (number | null)[]; victoire: boolean | null; note: string; conseil?: (number | null)[] }[];
}

export type ResultatCompteRendu =
  | { type: 'publie'; lien: string; salon: string; messages: number }
  | { type: 'refuse' }
  | { type: 'bot-sans-droit' }
  | { type: 'invalide' }
  | { type: 'non-connecte' }
  | { type: 'limite' }
  | { type: 'indisponible' };

export async function publierCompteRendu(recuperer: Recuperer, salonId: string, compteRendu: CompteRenduEnvoye): Promise<ResultatCompteRendu> {
  const r = await appeler<{ lien: string; salon: string; messages: string[] }>(recuperer, '/compte-rendu', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ salon: salonId, compteRendu }),
  });
  if (r.ok) return { type: 'publie', lien: r.valeur.lien, salon: r.valeur.salon, messages: r.valeur.messages.length };
  if (r.statut === 400 || r.statut === 413) return { type: 'invalide' };
  if (r.statut === 503 && (r.corps as { erreur?: string } | null)?.erreur === 'bot-sans-droit') return { type: 'bot-sans-droit' };
  if (r.echec === 'non-connecte' || r.echec === 'refuse' || r.echec === 'limite') return { type: r.echec };
  return { type: 'indisponible' };
}

// Les sièges publiés dans les salons `blacksmith-siege…`
// (docs/02-app/siege/statistiques.md § « Les sièges sur Discord ») : l'index de
// chaque salon, le fichier d'un siège, sa publication.
export interface SiegePublie {
  matchId: number;
  debut: number;
  completude: Completude;
  messageId: string;
  date: string;
}
export interface SalonSieges { id: string; nom: string; ecrire: boolean; sieges: SiegePublie[] }
export interface ServeurSieges { id: string; nom: string; icone: string | null; salons: SalonSieges[] }

export async function lireSieges(recuperer: Recuperer): Promise<Reponse<ServeurSieges[]>> {
  const r = await appeler<{ serveurs: ServeurSieges[] }>(recuperer, '/sieges');
  return r.ok ? { ok: true, valeur: r.valeur.serveurs } : { ok: false, echec: r.echec };
}

// Le fichier d'un siège, relu ici aussi par le validateur : la page ne touche
// qu'un fichier de la forme attendue. `null` : absent ou illisible.
export async function lireSiege(recuperer: Recuperer, salonId: string, messageId: string): Promise<Reponse<FichierSiege | null>> {
  const r = await appeler<{ fichier: unknown }>(recuperer, `/siege?salon=${encodeURIComponent(salonId)}&message=${encodeURIComponent(messageId)}`);
  if (r.ok) return { ok: true, valeur: lireFichierSiege(r.valeur.fichier) };
  return r.statut === 404 ? { ok: true, valeur: null } : { ok: false, echec: r.echec };
}

export type ResultatSiege =
  | { type: 'publie'; siege: SiegePublie; remplaces: number; lien: string; salon: string }
  | { type: 'moins-complet' }
  | { type: 'refuse' }
  | { type: 'bot-sans-droit' }
  | { type: 'invalide' }
  | { type: 'non-connecte' }
  | { type: 'limite' }
  | { type: 'indisponible' };

export async function publierSiege(recuperer: Recuperer, salonId: string, fichier: FichierSiege): Promise<ResultatSiege> {
  const r = await appeler<{ siege: SiegePublie; remplaces: number; lien: string; salon: string }>(recuperer, '/publier-siege', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ salon: salonId, fichier }),
  });
  if (r.ok) return { type: 'publie', ...r.valeur };
  if (r.statut === 409) return { type: 'moins-complet' };
  if (r.statut === 400 || r.statut === 413) return { type: 'invalide' };
  if (r.statut === 503 && (r.corps as { erreur?: string } | null)?.erreur === 'bot-sans-droit') return { type: 'bot-sans-droit' };
  if (r.echec === 'non-connecte' || r.echec === 'refuse' || r.echec === 'limite') return { type: r.echec };
  return { type: 'indisponible' };
}

export async function deconnecter(recuperer: Recuperer): Promise<void> {
  await appeler(recuperer, '/deconnexion', { method: 'POST' });
}

// Le retour de l'autorisation Discord, lu dans l'adresse (`?discord=refus`,
// `?discord=erreur`) : à dire une fois, puis à effacer de l'adresse. Les
// variantes `-bureau` répondent à une connexion demandée par l'application de
// bureau : dites sur le site, sans toucher à sa propre connexion.
export type RetourConnexion = 'refus' | 'erreur' | 'refus-bureau' | 'erreur-bureau';
export function retourDeConnexion(search: string): RetourConnexion | null {
  const v = new URLSearchParams(search).get('discord');
  return v === 'refus' || v === 'erreur' || v === 'refus-bureau' || v === 'erreur-bureau' ? v : null;
}

// Le code à copier dans l'application de bureau (`?discord-bureau=<code>`),
// que le site affiche après une connexion qu'elle a demandée.
export function codeBureau(search: string): string | null {
  const v = new URLSearchParams(search).get('discord-bureau');
  return v && /^[A-Za-z0-9_-]+$/.test(v) ? v : null;
}
