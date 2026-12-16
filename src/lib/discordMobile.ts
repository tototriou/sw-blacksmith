// La connexion à Discord de l'application Android (docs/02-app/mobile/,
// « Discord ») : le même parcours que l'application de bureau
// (bureau/discord.ts), et le même contrat pour la page (`PontDiscord`).
//
// « Se connecter » ouvre le navigateur du téléphone sur le service, avec le
// défi d'un secret que seule l'app connaît ; après l'autorisation, le site
// affiche un code, que l'utilisateur colle dans l'app ; l'app l'échange, avec
// son secret, contre la session, qu'elle envoie ensuite en
// `Authorization: Bearer`.
//
// ⚠️ **Les appels passent par le réseau natif** (`TransportMobile`, branché
// par src/lib/pontMobile.ts sur `CapacitorHttp`) : la page de l'app n'est pas
// servie par le site, et le service ne répond pas à une autre origine.
// ⚠️ **Mêmes routes que le bureau** (`routeAutorisee`) : la session ne part
// que vers le service, et seulement pour ce que l'app demande.
// ⚠️ **La session ne survit à la fermeture qu'avec « Garder mes données »**
// (`saveLocal`, dans le stockage privé de l'app, exclu de toute sauvegarde) ;
// « Tout supprimer » et le refus de conservation l'effacent avec le reste.

import type { IssueCodeDiscord, PontDiscord } from './bureau';
import { adresseConnexion, adresseInvitation, codeColle, corpsAutorise, corpsTropGros, ENTETE_SESSION, routeAutorisee, SERVICE_PAR_DEFAUT } from './discordConnexion';
import { loadLocal, oublierLocal, saveLocal } from '../hooks/usePersistence';

export const CLE_SESSION_DISCORD_MOBILE = 'swblacksmith-discord-session-v1';

export interface ReponseNative {
  statut: number;
  corps: string;
  entetes: Record<string, string>;
}

export interface TransportMobile {
  // Rejette quand le service ne répond pas (réseau coupé).
  requete: (url: string, methode: string, entetes: Record<string, string>, corps?: string) => Promise<ReponseNative>;
  // Le navigateur du téléphone.
  ouvrir: (url: string) => void;
}

const base64url = (octets: Uint8Array) => btoa(String.fromCharCode(...octets)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Le secret (32 octets aléatoires) et son empreinte SHA-256, le défi : la même
// forme que `nouveauSecret` du bureau, par la cryptographie de la WebView.
export async function nouveauSecretMobile(): Promise<{ secret: string; defi: string }> {
  const secret = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const empreinte = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return { secret, defi: base64url(new Uint8Array(empreinte)) };
}

const entete = (entetes: Record<string, string>, nom: string) =>
  Object.entries(entetes).find(([k]) => k.toLowerCase() === nom)?.[1] ?? null;

export function creerDiscordMobile(transport: TransportMobile, service: string = SERVICE_PAR_DEFAUT): PontDiscord {
  // Lue même sans conservation : ce qui est là appartient à l'utilisateur
  // (`loadLocal`), et un refus l'a déjà effacé.
  let session: string | null = loadLocal(CLE_SESSION_DISCORD_MOBILE);
  let secret: string | null = null;

  function changerSession(nouvelle: string | null) {
    session = nouvelle;
    if (nouvelle) saveLocal(CLE_SESSION_DISCORD_MOBILE, nouvelle);
    else oublierLocal(CLE_SESSION_DISCORD_MOBILE);
  }

  return {
    // Le stockage de l'app est privé et exclu des sauvegardes : la session y
    // est conservable, toujours sous « Garder mes données ».
    etat: async () => ({ conservable: true, attente: secret !== null }),

    connecter: async () => {
      const s = await nouveauSecretMobile();
      secret = s.secret;
      transport.ouvrir(adresseConnexion(service, s.defi));
      return true;
    },

    inviter: async () => {
      transport.ouvrir(adresseInvitation(service));
      return true;
    },

    annuler: async () => {
      secret = null;
      return null;
    },

    code: async (texte): Promise<IssueCodeDiscord> => {
      if (!secret) return 'sans-demande';
      const code = codeColle(texte);
      if (!code) return 'invalide';
      let r: ReponseNative;
      try {
        r = await transport.requete(`${service}/api/discord/bureau-echange`, 'POST', { 'Content-Type': 'application/json' }, JSON.stringify({ code, secret }));
      } catch {
        return 'indisponible';
      }
      if (r.statut === 400) return 'invalide';
      let corps: { session?: unknown } | null = null;
      try {
        corps = JSON.parse(r.corps) as { session?: unknown };
      } catch {
        /* illisible : indisponible */
      }
      if (r.statut < 200 || r.statut >= 300 || typeof corps?.session !== 'string') return 'indisponible';
      secret = null;
      changerSession(corps.session);
      return 'connecte';
    },

    // Un appel au service pour la page. `statut` 0 : le service n'a pas répondu.
    appeler: async (chemin, methode, corpsBrut) => {
      const route = routeAutorisee(chemin, methode);
      if (route && corpsTropGros(route, corpsBrut)) return { statut: 413, corps: '{"erreur":"trop-gros"}' };
      const corps = route ? corpsAutorise(route, corpsBrut) : null;
      if (!route || corps === null) return { statut: 400, corps: '{"erreur":"route"}' };
      if (!session) return { statut: 401, corps: '{"connecte":false}' };
      const envoyee = session;
      let r: ReponseNative;
      try {
        r = await transport.requete(
          `${service}/api/discord/${route}`,
          methode,
          { Authorization: `Bearer ${envoyee}`, ...(corps !== undefined ? { 'Content-Type': 'application/json' } : {}) },
          corps,
        );
      } catch {
        return { statut: 0, corps: '' };
      }
      const renouvelee = entete(r.entetes, ENTETE_SESSION);
      // Une déconnexion, une session échue ou refusée : oubliée, si c'est
      // encore celle qui a été envoyée (une connexion a pu la remplacer).
      if (route === 'deconnexion' || r.statut === 401) {
        if (session === envoyee) changerSession(null);
      } else if (renouvelee && session === envoyee) changerSession(renouvelee);
      return { statut: r.statut, corps: r.corps };
    },
  };
}
