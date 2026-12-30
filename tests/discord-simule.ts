// Un Discord simulé, pour rejouer le service des recommandations (api/_source/)
// sans réseau : un serveur, ses rôles, ses salons, ses membres, les messages
// et pièces jointes de chaque salon. Les tests du service
// (tests/discord-service.test.ts) et la preuve de l'application de bureau
// (`npm run bureau:preuve -- --discord`) s'en servent.

import { ENVOYER, JOINDRE, HISTORIQUE, VOIR_LE_SALON, type Role, type Salon } from '../api/_source/service/droits';
import { API } from '../api/_source/service/discordApi';
import type { MessageDiscord } from '../api/_source/service/recoSalon';
import { creerRouteur } from '../api/_source/service/routeur';
import { fr } from '../src/i18n/fr';
import { encodeRecosJson } from '../src/lib/recoShare';
import type { Reco } from '../src/types';

export const S = 'G1'; // serveur
export const CDN = 'https://cdn.discordapp.com/attachments/'; // seul hébergeur de pièces jointes accepté
export const bits = (...b: bigint[]) => b.reduce((a, x) => a | x, 0n).toString();
export const LIRE = bits(VOIR_LE_SALON, HISTORIQUE);
export const TOUT_SALON = bits(VOIR_LE_SALON, HISTORIQUE, ENVOYER, JOINDRE);

// Une publication reçue par le faux Discord : le fichier, et ce que dit le
// message (`payload_json`).
export interface Poste {
  salon: string;
  texte: string;
  nomFichier: string;
  charge: { attachments: { id: number; filename: string; description?: string }[]; allowed_mentions?: { parse: string[] }; content?: string };
}

// Un message en JSON (compte rendu de siège) reçu par le faux Discord : son encadré.
export interface PosteEncadre {
  salon: string;
  charge: { embeds: { title: string; description: string; color: number; fields: { name: string; value: string }[]; thumbnail: { url: string } }[]; allowed_mentions?: { parse: string[] } };
}

export interface Monde {
  roles: Role[];
  salons: { id: string; name: string; type: number; position?: number; parent_id?: string | null; permission_overwrites?: Salon['permission_overwrites'] }[];
  encadres?: PosteEncadre[];
  membres: Record<string, { roles: string[]; nick?: string | null; user: { id: string; username: string; global_name?: string | null } }>;
  messages: Record<string, MessageDiscord[]>;
  pieces: Record<string, string>;
  postes: Poste[];
  appels: string[];
  revoques: string[]; // « jeton:type » de chaque révocation
  supprimes?: string[]; // les messages supprimés par le bot
  jetonRefuse?: boolean;
  jetonEnPanne?: number; // le statut que rend l'échange de jetons, Discord en panne ou qui limite
  jetonsUtilises?: Set<string>; // posé : un jeton de renouvellement ne sert qu'une fois, comme chez Discord
}

export function monde(): Monde {
  return {
    roles: [{ id: S, permissions: LIRE }, { id: 'officier', permissions: bits(ENVOYER, JOINDRE) }],
    salons: [
      { id: '1001', name: 'blacksmith-reco-siege', type: 0 },
      { id: '1002', name: 'general', type: 0 },
      { id: '1003', name: 'blacksmith-reco-cache', type: 0, permission_overwrites: [{ id: S, type: 0, allow: '0', deny: bits(VOIR_LE_SALON) }] },
    ],
    membres: {
      B: { roles: ['officier'], user: { id: 'B', username: 'bot' } },
      U: { roles: ['officier'], nick: 'Toto le chef', user: { id: 'U', username: 'toto', global_name: 'Toto' } },
      L: { roles: [], user: { id: 'L', username: 'lulu' } },
    },
    messages: { '1001': [] },
    pieces: {},
    postes: [],
    appels: [],
    revoques: [],
  };
}

// Un fichier déposé dans un salon par `auteur` : message et pièce jointe.
export function deposer(w: Monde, salon: string, id: string, texte: string, auteur = 'B', nomFichier = 'recommandation.json') {
  w.pieces[`${CDN}${id}`] = texte;
  (w.messages[salon] ??= []).unshift({ id, timestamp: `t${id}`, author: { id: auteur }, attachments: [{ url: `${CDN}${id}`, filename: nomFichier, size: 1 }] });
}

// Une recommandation d'un deck, valide pour le service.
export function recoSimple(nom: string, monstre = 14105): Reco {
  const slot = (id: number | null) => ({ com2usId: id, name: id ? `M${id}` : '', stats: {}, setOptions: [], artifacts: { element: [], archetype: [] } });
  return { id: 'x', origin: 'mine', name: nom, author: 'saisi', note: '', decks: [{ name: '', note: '', slots: [slot(monstre), slot(null), slot(null)], counters: [] }] };
}

// Le VRAI service devant ce Discord simulé, pour la preuve de l'application de
// bureau : deux salons qui portent chacun une recommandation. Le membre qui se
// connecte est `U` (« Toto »).
export function serviceDePreuve() {
  const w = monde();
  w.salons.push({ id: '1004', name: 'blacksmith-reco-offs', type: 0 });
  deposer(w, '1001', '501', encodeRecosJson([recoSimple('Défenses GvO')]));
  deposer(w, '1004', '502', encodeRecosJson([recoSimple('Offs de guilde')]));
  const routeur = creerRouteur({
    env: { clientId: 'client', clientSecret: 'secret', jetonBot: 'bot', cle: new Uint8Array(32).fill(5) },
    recuperer: simulateur(w), maintenant: () => Date.now(), attendre: async () => {}, t: fr, lectureEnCache: false,
  });
  return { traiter: routeur.traiter, monde: w };
}

// Le `fetch` du service, branché sur le monde : l'API REST de Discord (le
// jeton du membre en `Bearer`, celui du bot autrement) et les pièces jointes.
export function simulateur(w: Monde) {
  let n = 100;
  return async (url: string, init: RequestInit = {}): Promise<Response> => {
    const methode = init.method ?? 'GET';
    const auth = (init.headers as Record<string, string> | undefined)?.Authorization ?? '';
    w.appels.push(`${methode} ${url.replace(API, '')}`);
    const r = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut });
    if (url in w.pieces) return new Response(w.pieces[url]);
    const chemin = url.replace(API, '');
    if (chemin === '/oauth2/token') {
      const p = init.body as URLSearchParams;
      if (w.jetonRefuse) return r({ error: 'invalid_grant' }, 400);
      if (w.jetonEnPanne) return r({ message: 'panne' }, w.jetonEnPanne);
      const renouvellement = p.get('refresh_token');
      if (renouvellement && w.jetonsUtilises) {
        if (w.jetonsUtilises.has(renouvellement)) return r({ error: 'invalid_grant' }, 400);
        w.jetonsUtilises.add(renouvellement);
      }
      return r({ access_token: `acces-${p.get('grant_type')}`, refresh_token: 'renouv-2', expires_in: 604800 });
    }
    if (chemin === '/oauth2/token/revoke') {
      const p = init.body as URLSearchParams;
      w.revoques.push(`${p.get('token')}:${p.get('token_type_hint')}`);
      return new Response(null, { status: 200 });
    }
    const user = auth.startsWith('Bearer ') ? 'U' : 'B';
    if (chemin === '/users/@me') return r(user === 'U' ? w.membres.U.user : { id: 'B', username: 'bot' });
    if (chemin === '/users/@me/guilds') return r(user === 'U' ? [{ id: S, name: 'Ma guilde', icon: null }, { id: 'G9', name: 'Sans bot', icon: null }] : [{ id: S }]);
    if (chemin === `/guilds/${S}`) return r({ id: S, name: 'Ma guilde', icon: null, owner_id: 'O', roles: w.roles, preferred_locale: 'fr' });
    if (chemin === `/guilds/${S}/channels`) return r(w.salons);
    const membre = chemin.match(/^\/guilds\/G1\/members\/(\w+)$/);
    if (membre) return w.membres[membre[1]] ? r(w.membres[membre[1]]) : r({ code: 10007 }, 404);
    const salon = chemin.match(/^\/channels\/(\w+)$/);
    if (salon) { const s = w.salons.find((x) => x.id === salon[1]); return s ? r({ ...s, guild_id: S }) : r({}, 404); }
    // Un message : le lire, ou le supprimer (le bot ne supprime que les siens).
    const unMessage = chemin.match(/^\/channels\/(\w+)\/messages\/(\w+)$/);
    if (unMessage) {
      const liste = w.messages[unMessage[1]] ?? [];
      const m = liste.find((x) => x.id === unMessage[2]);
      if (!m) return r({ code: 10008 }, 404);
      if (methode === 'GET') return r(m);
      if (methode === 'DELETE' && m.author.id === user) {
        w.messages[unMessage[1]] = liste.filter((x) => x !== m);
        (w.supprimes ??= []).push(m.id);
        return new Response(null, { status: 204 });
      }
      return r({ code: 50003 }, 403);
    }
    // Les messages d'un salon, du plus récent au plus ancien, 100 par page
    // (`before` : ceux d'avant ce message).
    const msgs = chemin.match(/^\/channels\/(\w+)\/messages(?:\?limit=100(?:&before=(\w+))?)?$/);
    if (msgs && methode === 'GET') {
      const liste = w.messages[msgs[1]] ?? [];
      const depuis = msgs[2] ? liste.findIndex((x) => x.id === msgs[2]) + 1 : 0;
      return r(liste.slice(depuis, depuis + 100));
    }
    if (msgs && methode === 'POST') {
      // Un message en JSON, sans fichier : un compte rendu de siège, gardé à part.
      if (typeof init.body === 'string') {
        (w.encadres ??= []).push({ salon: msgs[1], charge: JSON.parse(init.body) as PosteEncadre['charge'] });
        const id = String(++n);
        return r({ id, timestamp: `t${id}` });
      }
      const fd = init.body as FormData;
      const texte = await (fd.get('files[0]') as Blob).text();
      const id = String(++n);
      const charge = JSON.parse(String(fd.get('payload_json'))) as Poste['charge'];
      const nomFichier = (fd.get('files[0]') as File).name;
      w.postes.push({ salon: msgs[1], texte, charge, nomFichier });
      deposer(w, msgs[1], id, texte, 'B', nomFichier);
      return r({ id, timestamp: `t${id}` });
    }
    return r({ message: `route simulée absente : ${methode} ${chemin}` }, 500);
  };
}
