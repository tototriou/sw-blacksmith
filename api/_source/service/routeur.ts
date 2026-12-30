// Le service Discord des recommandations : une fonction Vercel sans état, qui
// relaie chaque requête vers l'API de Discord et ne garde rien
// (docs/04-decisions/adr/local-par-defaut.md, docs/04-decisions/adr/un-salon-une-reco.md).
// Routes et réponses : docs/02-app/siege/feat-recommandations/service-discord.md.
//
// Toutes les dépendances sont injectées (fetch, horloge, hasard, clés) : les
// tests rejouent chaque route contre un Discord simulé.

import type { Dictionnaire } from '../../../src/i18n/fr';
import type { RecoPayload } from '../../../src/types';
import { client, ErreurDiscord, API, type Recuperer } from './discordApi';
import { droitsMiseEnForme, droitsServeur, droitsSurSalon, estAdministrateur, resumeDroits, type DroitsMiseEnForme, type DroitsSalon, type Exception, type Role, type Salon } from './droits';
import type { Monster } from '../../../src/types';
import type { Emojis } from '../speedtune/emojis';
import { encadresCompteRendu, lireCompteRendu } from './compteRendu';
import { Cache } from './cache';
import { categorieDe, ordreDuServeur } from './categories';
import { parLots } from './parLots';
import { buildCouvert, clePanneau, fichiersDiffuses, plafondBuild, type MessageDiffusion } from './diffusionSalon';
import { candidats, descriptionPublication, lireVersion, messagePublication, nomDeFichier, nomDuMembre, preparerPublication, sourceDuSalon, TAILLE_MAX, type MessageDiscord } from './recoSalon';
import { entreesSieges, lireNomFichierSiege, meilleursSieges, messageSiege, nomFichierSiege, PAGES_MAX, PREFIXE_SALON_SIEGES, type EntreeSiege } from './siegeSalon';
import { comparerCompletude, completude, lireFichierSiege, TAILLE_MAX_SIEGE, type FichierSiege } from '../../../src/lib/siegePublie';
import {
  COOKIE_ETAT, COOKIE_SESSION, cookie, cookieEfface, desceller, DUREE_CODE_S, DUREE_ETAT_S, DUREE_SESSION_S, empreinte, ENTETE_SESSION, estCodeBureau,
  estSession, FORME_DEFI, jetonPorteur, lireCookies, sceller, signer, verifierSignature, type Cle, type CodeBureau, type Session,
} from './session';

export const PREFIXE_SALON = 'blacksmith-reco';
// ⚠️ Un identifiant Discord (snowflake) : des chiffres seulement. Un identifiant
// reçu de la page entre tel quel dans un chemin de l'API de Discord, appelé avec
// le jeton du bot : `../`, `?` ou `#` y feraient appeler une autre route.
// (Les adresses internes `brut` et `salons-serveur` n'en ont pas besoin : leur
// signature prouve que le service a lui-même tiré l'identifiant de Discord.)
export const FORME_ID = /^\d{1,20}$/;
const ROUTE_RECOS = '#/siege/recommandations';
export const PAGE_RECOS = `/${ROUTE_RECOS}`;
// Les pages où la connexion du site peut revenir (`?retour=` de `login`) : une
// liste fermée, jamais une adresse reçue — le retour ne mène pas ailleurs.
const ROUTES_RETOUR: Record<string, string> = { statistiques: '#/siege/statistiques' };
// ⚠️ Une clé PROPRE de la liste : `in` accepterait `toString` ou `constructor`.
const estPageDeRetour = (page: string) => Object.prototype.hasOwnProperty.call(ROUTES_RETOUR, page);
// ⚠️ Le paramètre AVANT la route : `/?discord=refus#/siege/…`. Collé après
// `PAGE_RECOS`, il deviendrait `discord=refus/`, que la page ne reconnaît pas.
export const retourPage = (parametre: string, valeur: string, route = ROUTE_RECOS) => `/?${parametre}=${valeur}${route}`;
const DUREE_CACHE_MS = 30_000; // droits, rôles et salons d'un serveur (décision du 2026-11-09)
const CACHE_LECTURE_S = 15; // lecture d'un salon, partagée par le CDN entre membres
const CACHE_SALONS_S = 60; // liste des salons d'un serveur : 10 lectures par minute chez Discord
// Le fichier d'un siège publié ne change jamais : son message est remplacé, pas
// modifié. Une heure de CDN, partagée par toute la guilde.
const CACHE_FICHIER_SIEGE_S = 3600;
// Les salons lus en même temps par `tout` : sans borne, un membre de plusieurs
// guildes ferait partir toutes ses lectures d'un coup, sur le quota du bot.
const SALONS_A_LA_FOIS = 4;
// Le jeton d'accès (7 jours) se renouvelle un jour avant son échéance : si
// Discord ne répond pas à ce moment-là, il sert encore, et la requête suivante
// réessaie.
const MARGE_RENOUVELLEMENT_MS = 24 * 3600_000;
// Un renouvellement réussi, rendu aux requêtes qui portent encore l'ancienne session.
const DUREE_RENOUVELLEMENT_MS = 60_000;
// Un compte rendu : des noms de fichiers et du texte borné (compteRendu.ts),
// quelques dizaines de Ko au plus.
export const TAILLE_MAX_COMPTE_RENDU = 128 * 1024;

export interface Environnement {
  clientId: string;
  clientSecret: string;
  jetonBot: string;
  cle: Cle; // CLE_SESSION
  contournement?: string; // VERCEL_AUTOMATION_BYPASS_SECRET : la lecture interne passe la protection des aperçus
  salonsDiffusion?: ReadonlySet<string>; // SALONS_DIFFUSION : les seuls salons que sert la route `diffusion`
  clePanneau?: Cle; // CLE_PANNEAU : d'où la route `diffusion` tire la clé de déchiffrement d'une page (clePanneau)
}

// La variable `SALONS_DIFFUSION` : des identifiants de salon séparés par des
// virgules ou des espaces. Ce qui n'est pas un identifiant est ignoré ; absente
// ou vide, aucun salon n'est servi.
export const lireSalonsDiffusion = (texte: string | undefined): ReadonlySet<string> =>
  new Set((texte ?? '').split(/[\s,]+/).filter((id) => FORME_ID.test(id)));

export interface Dependances {
  env: Environnement;
  recuperer: Recuperer;
  maintenant: () => number;
  attendre: (ms: number) => Promise<void>;
  t: Dictionnaire;
  // Lecture d'un salon par l'adresse interne mise en cache. Désactivée dans les
  // tests, qui lisent directement.
  lectureEnCache: boolean;
  // Le compte rendu de siège : un monstre des données par son `com2usId` (son nom,
  // son portrait), et ses icônes en émojis de l'application (speedtune/emojis.ts).
  // Sans eux, les monstres s'écrivent par leur numéro.
  monstre?: (com2usId: number) => Monster | null;
  emojis?: Emojis;
}

interface MembreDiscord { roles: string[]; nick?: string | null; user?: { id: string; username: string; global_name?: string | null } }
interface ServeurDiscord { id: string; name: string; icon: string | null; owner_id: string; roles: Role[]; preferred_locale?: string }
interface ServeurMembre { id: string; name: string; icon: string | null; owner?: boolean }
interface SalonBrut { id: string; guild_id?: string; name: string; type: number; position?: number; parent_id?: string | null; permission_overwrites?: Exception[] }

export interface Version { messageId: string; date: string; texte: string }
export interface VersionLue { messageId: string; date: string; reco: RecoPayload | null }

interface Acces { serveurId: string; salon: Salon; membre: MembreDiscord; utilisateur: DroitsSalon; bot: DroitsSalon; botForme: DroitsMiseEnForme }

function json(statut: number, corps: unknown, entetes: Record<string, string> = {}, cookies: string[] = []): Response {
  const h = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...entetes });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(statut === 204 ? null : JSON.stringify(corps), { status: statut, headers: h });
}

function redirection(vers: string, cookies: string[] = []): Response {
  const h = new Headers({ Location: vers, 'Cache-Control': 'no-store' });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers: h });
}

// Le jeton de renouvellement n'est plus accepté par Discord : déjà utilisé, ou révoqué.
class JetonPerime extends Error {}

export function creerRouteur(d: Dependances) {
  const discord = client(d.recuperer, d.env.jetonBot, d.attendre);
  const cacheBot = new Cache<{ id: string }>(d.maintenant, 24 * 3600_000);
  const cacheServeursBot = new Cache<Set<string>>(d.maintenant, DUREE_CACHE_MS);
  const cacheServeur = new Cache<{ serveur: ServeurDiscord; bot: MembreDiscord }>(d.maintenant, DUREE_CACHE_MS);
  const cacheSalonsServeur = new Cache<SalonBrut[]>(d.maintenant, CACHE_SALONS_S * 1000);
  const cacheMembre = new Cache<MembreDiscord | null>(d.maintenant, DUREE_CACHE_MS);
  const cacheSalon = new Cache<SalonBrut | null>(d.maintenant, DUREE_CACHE_MS);
  // ⚠️ Discord n'accepte un jeton de renouvellement qu'UNE fois : deux requêtes
  // parties ensemble avec la même session partagent le même renouvellement.
  const cacheRenouvellement = new Cache<{ session: Session; renouvelee: string }>(d.maintenant, DUREE_RENOUVELLEMENT_MS);

  // L'identifiant du bot est la première partie de son jeton (base64) : un
  // appel à Discord de moins. Repli sur `/users/@me` pour un jeton d'une autre forme.
  const idDuJeton = Buffer.from(d.env.jetonBot.split('.')[0] ?? '', 'base64').toString();
  const idBot = () => /^\d+$/.test(idDuJeton)
    ? Promise.resolve(idDuJeton)
    : cacheBot.obtenir('moi', () => discord.bot<{ id: string }>('/users/@me')).then((b) => b.id);

  // Un serveur : ses rôles, son propriétaire, et le bot qui y est membre — ce
  // qu'il faut pour les droits. ⚠️ Jamais sa liste de salons : voir `salonsDuServeur`.
  function serveur(id: string) {
    return cacheServeur.obtenir(id, async () => {
      const botId = await idBot();
      const [serveur, bot] = await Promise.all([
        discord.bot<ServeurDiscord>(`/guilds/${id}`),
        discord.bot<MembreDiscord>(`/guilds/${id}/members/${botId}`),
      ]);
      return { serveur, bot };
    });
  }

  // ⚠️ La liste des salons d'un serveur : Discord n'en accepte que 10 lectures
  // par MINUTE et par serveur, pour tout le bot (mesuré le 2026-11-09) — un
  // quota partagé par toute la guilde. Elle passe donc par une adresse interne
  // signée que le CDN garde 60 s, commune à tous les membres ; seule la
  // découverte des salons (`tout`, `sources`) en a besoin, jamais l'accès à un
  // salon précis, qui lit le salon seul.
  function salonsDirect(serveurId: string) {
    return discord.bot<SalonBrut[]>(`/guilds/${serveurId}/channels`);
  }
  function salonsDuServeur(origine: string, serveurId: string) {
    return cacheSalonsServeur.obtenir(serveurId, async () => {
      if (!d.lectureEnCache) return salonsDirect(serveurId);
      const sig = await signer(`salons:${serveurId}`, d.env.cle);
      try {
        const r = await d.recuperer(`${origine}/api/discord/salons-serveur?serveur=${encodeURIComponent(serveurId)}&sig=${encodeURIComponent(sig)}`, { headers: contournement() });
        if (r.ok) return ((await r.json()) as { salons: SalonBrut[] }).salons;
      } catch { /* repli ci-dessous */ }
      return salonsDirect(serveurId);
    });
  }
  const contournement = (): Record<string, string> => (d.env.contournement ? { 'x-vercel-protection-bypass': d.env.contournement } : {});

  // Un membre absent du serveur (404) n'y a aucun accès.
  function membre(serveurId: string, userId: string) {
    return cacheMembre.obtenir(`${serveurId}:${userId}`, () => discord.bot<MembreDiscord>(`/guilds/${serveurId}/members/${userId}`)
      .catch((e) => { if (e instanceof ErreurDiscord && e.statut === 404) return null; throw e; }));
  }

  function droits(s: { serveur: ServeurDiscord; bot: MembreDiscord }, salon: Salon, m: MembreDiscord, userId: string, botId: string) {
    const serveurId = s.serveur.id;
    const duBot = droitsSurSalon(serveurId, s.serveur.owner_id, s.serveur.roles, salon, { roles: s.bot.roles, userId: botId });
    return {
      utilisateur: resumeDroits(droitsSurSalon(serveurId, s.serveur.owner_id, s.serveur.roles, salon, { roles: m.roles, userId })),
      bot: resumeDroits(duBot),
      botForme: droitsMiseEnForme(duBot),
    };
  }

  const estSalonDeRecos = (s: SalonBrut) => s.type === 0 && s.name.startsWith(PREFIXE_SALON);
  // Un compte rendu de siège se publie dans N'IMPORTE QUEL salon de texte où le
  // membre et le bot écrivent (décision de l'utilisateur) : salon texte ou
  // d'annonces.
  const estSalonDeTexte = (s: SalonBrut) => s.type === 0 || s.type === 5;
  const estSalonDeSieges = (s: SalonBrut) => s.type === 0 && s.name.startsWith(PREFIXE_SALON_SIEGES);
  const SORTES = { recos: estSalonDeRecos, texte: estSalonDeTexte, sieges: estSalonDeSieges };

  // `sorte` : un salon de recommandations, de sièges, ou tout salon de texte.
  async function acces(salonId: string, userId: string, sorte: keyof typeof SORTES = 'recos'): Promise<Acces | null> {
    const salon = await cacheSalon.obtenir(salonId, () => discord.bot<SalonBrut>(`/channels/${salonId}`)
      .catch((e) => { if (e instanceof ErreurDiscord && (e.statut === 403 || e.statut === 404)) return null; throw e; }));
    if (!salon?.guild_id || !SORTES[sorte](salon)) return null;
    const [s, m, botId] = await Promise.all([serveur(salon.guild_id), membre(salon.guild_id, userId), idBot()]);
    if (!m) return null;
    const complet: Salon = { ...salon, guild_id: salon.guild_id };
    return { serveurId: salon.guild_id, salon: complet, membre: m, ...droits(s, complet, m, userId, botId) };
  }

  // La version courante : le plus récent fichier VALIDE du salon, du bot ou
  // d'un membre (voir `candidats`). Un candidat illisible ou invalide passe au
  // suivant ; un téléchargement en échec aussi.
  async function lireDirect(salonId: string): Promise<Version | null> {
    const messages = await discord.bot<MessageDiscord[]>(`/channels/${salonId}/messages?limit=100`);
    for (const c of candidats(messages)) {
      const texte = await discord.telecharger(c.url).catch(() => null);
      if (texte !== null && lireVersion(texte, d.t)) return { messageId: c.message.id, date: c.message.timestamp, texte };
    }
    return null;
  }

  // La lecture passe par une adresse interne signée, que le CDN garde 15 s :
  // un soir de siège, toute la guilde ouvre la page, et Discord n'accepte
  // qu'environ 5 lectures par seconde et par salon. Les droits, eux, restent
  // vérifiés pour chaque membre AVANT cette lecture. Repli sur une lecture
  // directe si l'adresse interne ne répond pas.
  async function lireEnCache(origine: string, salonId: string): Promise<Version | null> {
    if (!d.lectureEnCache) return lireDirect(salonId);
    const sig = await signer(`brut:${salonId}`, d.env.cle);
    try {
      const r = await d.recuperer(`${origine}/api/discord/brut?salon=${encodeURIComponent(salonId)}&sig=${encodeURIComponent(sig)}`, { headers: contournement() });
      if (r.ok) return ((await r.json()) as { version: Version | null }).version;
    } catch { /* repli ci-dessous */ }
    return lireDirect(salonId);
  }

  const versionLue = (v: Version | null): VersionLue | null => (v ? { messageId: v.messageId, date: v.date, reco: lireVersion(v.texte, d.t) } : null);

  // ── Les sièges d'un salon (siegeSalon.ts) ──

  // Tous les sièges publiés par le bot, du plus récent publié au plus ancien :
  // les messages page par page (100 par appel), `PAGES_MAX` pages au plus.
  async function indexDirect(salonId: string): Promise<EntreeSiege[]> {
    const botId = await idBot();
    const entrees: EntreeSiege[] = [];
    let avant: string | null = null;
    for (let page = 0; page < PAGES_MAX; page++) {
      const messages: MessageDiscord[] = await discord.bot<MessageDiscord[]>(`/channels/${salonId}/messages?limit=100${avant ? `&before=${avant}` : ''}`);
      entrees.push(...entreesSieges(messages, botId));
      if (messages.length < 100) break;
      avant = messages[messages.length - 1].id;
    }
    return entrees;
  }
  // Comme la lecture d'un salon de recommandations : une adresse interne signée,
  // gardée 15 s par le CDN pour toute la guilde ; repli sur la lecture directe.
  async function indexEnCache(origine: string, salonId: string): Promise<EntreeSiege[]> {
    if (!d.lectureEnCache) return indexDirect(salonId);
    const sig = await signer(`index-sieges:${salonId}`, d.env.cle);
    try {
      const r = await d.recuperer(`${origine}/api/discord/index-sieges?salon=${encodeURIComponent(salonId)}&sig=${encodeURIComponent(sig)}`, { headers: contournement() });
      if (r.ok) return ((await r.json()) as { entrees: EntreeSiege[] }).entrees;
    } catch { /* repli ci-dessous */ }
    return indexDirect(salonId);
  }

  // Le fichier d'un siège : un message DU BOT qui porte un fichier de siège,
  // relu par le validateur complet. `null` sinon (message supprimé, d'un membre,
  // fichier illisible).
  async function fichierDirect(salonId: string, messageId: string): Promise<FichierSiege | null> {
    const [m, botId] = await Promise.all([
      discord.bot<MessageDiscord>(`/channels/${salonId}/messages/${messageId}`).catch((e) => {
        if (e instanceof ErreurDiscord && e.statut === 404) return null;
        throw e;
      }),
      idBot(),
    ]);
    const pj = m && m.author.id === botId ? m.attachments.find((a) => lireNomFichierSiege(a.filename) && a.size <= TAILLE_MAX_SIEGE) : undefined;
    if (!pj || !entreesSieges([m!], botId).length) return null;
    return lireFichierSiege(await discord.telecharger(pj.url).catch(() => null));
  }
  async function fichierEnCache(origine: string, salonId: string, messageId: string): Promise<FichierSiege | null> {
    if (!d.lectureEnCache) return fichierDirect(salonId, messageId);
    const sig = await signer(`fichier-siege:${salonId}:${messageId}`, d.env.cle);
    try {
      const r = await d.recuperer(
        `${origine}/api/discord/fichier-siege?salon=${encodeURIComponent(salonId)}&message=${encodeURIComponent(messageId)}&sig=${encodeURIComponent(sig)}`,
        { headers: contournement() }
      );
      if (r.ok) return lireFichierSiege(((await r.json()) as { fichier: unknown }).fichier);
    } catch { /* repli ci-dessous */ }
    return fichierDirect(salonId, messageId);
  }

  async function jetons(corps: Record<string, string>) {
    const r = await d.recuperer(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...corps, client_id: d.env.clientId, client_secret: d.env.clientSecret }),
    });
    if (!r.ok) {
      const corps = (await r.json().catch(() => null)) as { error?: unknown } | null;
      throw corps?.error === 'invalid_grant' ? new JetonPerime() : new ErreurDiscord(r.status, null, 'jeton refusé');
    }
    return (await r.json()) as { access_token: string; refresh_token: string; expires_in: number };
  }

  const finDeSession = () => d.maintenant() + DUREE_SESSION_S * 1000;

  // La session — du cookie (site) ou de `Authorization: Bearer` (application
  // de bureau) —, sans la renouveler.
  async function sessionPortee(requete: Request, jeton: string | null): Promise<Session | null> {
    const scellee = jeton ?? lireCookies(requete.headers.get('cookie')).get(COOKIE_SESSION);
    const brut = await desceller<unknown>(scellee, d.env.cle);
    return estSession(brut) && brut.fin > d.maintenant() ? brut : null;
  }

  // La même, renouvelée si son jeton d'accès arrive à échéance : `renouvelee`
  // est alors la session scellée à rendre.
  // ⚠️ Seul un refus du jeton par Discord (`invalid_grant`) met fin à la
  // session, et seulement une fois le jeton d'accès échu : une autre requête a
  // pu le renouveler à l'instant. Une panne ou une limite de Discord remonte
  // en erreur, et le membre reste connecté.
  async function lireSession(requete: Request, jeton: string | null): Promise<{ session: Session; renouvelee: string | null } | null> {
    const brut = await sessionPortee(requete, jeton);
    if (!brut) return null;
    if (brut.expire > d.maintenant() + MARGE_RENOUVELLEMENT_MS) return { session: brut, renouvelee: null };
    try {
      return await cacheRenouvellement.obtenir(brut.renouvellement, async () => {
        const j = await jetons({ grant_type: 'refresh_token', refresh_token: brut.renouvellement });
        const session: Session = { ...brut, acces: j.access_token, renouvellement: j.refresh_token, expire: d.maintenant() + j.expires_in * 1000, fin: finDeSession() };
        return { session, renouvelee: await sceller(session, d.env.cle) };
      });
    } catch (e) {
      if (brut.expire > d.maintenant()) return { session: brut, renouvelee: null };
      if (e instanceof JetonPerime) return null;
      throw e instanceof ErreurDiscord ? e : new ErreurDiscord(0, null, 'Discord injoignable');
    }
  }

  async function traiter(requete: Request): Promise<Response> {
    const url = new URL(requete.url);
    const chemin = (url.searchParams.get('chemin') ?? url.pathname.replace(/^\/api\/discord\/?/, '')).replace(/\/+$/, '');
    const securise = url.protocol === 'https:';
    const route = `${requete.method} ${chemin}`;
    // ⚠️ Le cookie n'est PAS effacé : une requête parallèle a pu le renouveler,
    // et cette réponse, arrivée après la sienne, effacerait le nouveau.
    const nonConnecte = () => json(401, { connecte: false });
    // L'application de bureau envoie sa session en `Authorization: Bearer` ;
    // le cookie est alors ignoré.
    const jeton = jetonPorteur(requete.headers.get('authorization'));

    // Une requête qui modifie quelque chose vient de la page elle-même : même
    // origine, jamais un formulaire d'un autre site (le cookie SameSite=Lax
    // l'écarte déjà, ceci le vérifie une seconde fois). L'application de
    // bureau n'a pas d'origine web : sa session n'est pas un cookie, qu'un
    // autre site ne peut donc pas faire porter à une requête ; l'échange du
    // code, lui, ne vaut rien sans le secret de l'app.
    const sansCookie = jeton !== null || route === 'POST bureau-echange';
    if (requete.method === 'POST' && !sansCookie && requete.headers.get('origin') !== url.origin) return json(403, { erreur: 'origine' });

    // `?bureau=<défi>` : la connexion est demandée par l'application de bureau.
    // Le défi est gardé avec l'état anti-falsification, dans le même cookie.
    if (route === 'GET login') {
      const defi = url.searchParams.get('bureau');
      if (defi !== null && !FORME_DEFI.test(defi)) return json(400, { erreur: 'defi' });
      // La page où revenir, gardée avec l'état : un nom de la liste, sinon rien.
      const retour = url.searchParams.get('retour') ?? '';
      const page = estPageDeRetour(retour) ? retour : '';
      const etat = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
      // ⚠️ `prompt=none` (pas d'écran de Discord pour un membre qui a déjà
      // autorisé l'app) SEULEMENT sur le site : pour l'application de bureau,
      // l'écran de Discord reste — un lien de connexion envoyé par un tiers
      // n'afficherait sinon qu'un code, qu'on pourrait lui recopier.
      const params = new URLSearchParams({
        response_type: 'code', client_id: d.env.clientId, scope: 'identify guilds',
        redirect_uri: `${url.origin}/api/discord/callback`, state: etat, ...(defi ? {} : { prompt: 'none' }),
      });
      const valeur = page ? `${etat}.${defi ?? ''}.${page}` : defi ? `${etat}.${defi}` : etat;
      return redirection(`https://discord.com/oauth2/authorize?${params}`, [cookie(COOKIE_ETAT, valeur, DUREE_ETAT_S, securise)]);
    }

    // L'invitation du bot sur un serveur, SANS AUCUN DROIT : l'admin l'ajoute
    // ensuite aux salons de recommandations, avec les quatre droits qu'il y
    // faut. ⚠️ Avec ses commandes (`applications.commands`) : sans ce scope,
    // /speedtune et les suivantes n'apparaissent pas sur le serveur. Réinviter
    // le bot sur un serveur où il est déjà ajoute le scope sans le retirer.
    // L'identifiant vient de l'environnement : un aperçu invite le bot de
    // test, la production le sien.
    if (route === 'GET invitation') {
      const params = new URLSearchParams({ client_id: d.env.clientId, scope: 'bot applications.commands', permissions: '0' });
      return redirection(`https://discord.com/oauth2/authorize?${params}`);
    }

    if (route === 'GET callback') {
      const efface = cookieEfface(COOKIE_ETAT, securise);
      const [etat, defi, page] = (lireCookies(requete.headers.get('cookie')).get(COOKIE_ETAT) ?? '').split('.');
      const route = (page && estPageDeRetour(page) && ROUTES_RETOUR[page]) || ROUTE_RECOS;
      // Pour l'application de bureau, l'échec est dit sur le site sans toucher
      // à la connexion du site.
      const echec = (quoi: 'refus' | 'erreur') => redirection(retourPage('discord', defi ? `${quoi}-bureau` : quoi, route), [efface]);
      const code = url.searchParams.get('code');
      if (url.searchParams.get('error')) return echec('refus');
      if (!code || !etat || etat !== url.searchParams.get('state')) return echec('erreur');
      try {
        const j = await jetons({ grant_type: 'authorization_code', code, redirect_uri: `${url.origin}/api/discord/callback` });
        const moi = await discord.membre<{ id: string; username: string; global_name?: string | null }>(j.access_token, '/users/@me');
        const session: Session = {
          acces: j.access_token, renouvellement: j.refresh_token, expire: d.maintenant() + j.expires_in * 1000, fin: finDeSession(),
          utilisateur: { id: moi.id, nom: (moi.global_name || moi.username).slice(0, 40) },
        };
        // Application de bureau : aucun cookie de session sur le site ; la
        // page du site affiche le code à copier dans l'app.
        if (defi) {
          const pourBureau: CodeBureau = { session, defi, expire: d.maintenant() + DUREE_CODE_S * 1000 };
          return redirection(retourPage('discord-bureau', await sceller(pourBureau, d.env.cle)), [efface]);
        }
        return redirection(`/${route}`, [efface, cookie(COOKIE_SESSION, await sceller(session, d.env.cle), DUREE_SESSION_S, securise)]);
      } catch {
        return echec('erreur');
      }
    }

    // L'application de bureau échange le code collé contre sa session, en
    // prouvant qu'elle a demandé la connexion : son secret, dont le défi est
    // l'empreinte.
    if (route === 'POST bureau-echange') {
      let corps: { code?: unknown; secret?: unknown };
      try { corps = JSON.parse(await requete.text()); } catch { return json(400, { erreur: 'corps' }); }
      const c = typeof corps.code === 'string' ? await desceller<unknown>(corps.code, d.env.cle) : null;
      const valide = estCodeBureau(c) && c.expire > d.maintenant() && typeof corps.secret === 'string' && (await empreinte(corps.secret)) === c.defi;
      if (!valide) return json(400, { erreur: 'code' });
      const session: Session = { ...c.session, fin: finDeSession() };
      return json(200, { session: await sceller(session, d.env.cle), utilisateur: session.utilisateur });
    }

    if (route === 'GET brut') {
      const salonId = url.searchParams.get('salon') ?? '';
      if (!(await verifierSignature(`brut:${salonId}`, url.searchParams.get('sig'), d.env.cle))) return json(403, { erreur: 'signature' });
      return json(200, { version: await lireDirect(salonId) }, { 'Vercel-CDN-Cache-Control': `max-age=${CACHE_LECTURE_S}` });
    }

    if (route === 'GET salons-serveur') {
      const serveurId = url.searchParams.get('serveur') ?? '';
      if (!(await verifierSignature(`salons:${serveurId}`, url.searchParams.get('sig'), d.env.cle))) return json(403, { erreur: 'signature' });
      return json(200, { salons: await salonsDirect(serveurId) }, { 'Vercel-CDN-Cache-Control': `max-age=${CACHE_SALONS_S}` });
    }

    if (route === 'GET index-sieges') {
      const salonId = url.searchParams.get('salon') ?? '';
      if (!(await verifierSignature(`index-sieges:${salonId}`, url.searchParams.get('sig'), d.env.cle))) return json(403, { erreur: 'signature' });
      return json(200, { entrees: await indexDirect(salonId) }, { 'Vercel-CDN-Cache-Control': `max-age=${CACHE_LECTURE_S}` });
    }

    if (route === 'GET fichier-siege') {
      const salonId = url.searchParams.get('salon') ?? '';
      const messageId = url.searchParams.get('message') ?? '';
      if (!(await verifierSignature(`fichier-siege:${salonId}:${messageId}`, url.searchParams.get('sig'), d.env.cle))) return json(403, { erreur: 'signature' });
      const fichier = await fichierDirect(salonId, messageId);
      // Un fichier absent n'est pas gardé : le message peut n'être pas encore lisible.
      return fichier ? json(200, { fichier }, { 'Vercel-CDN-Cache-Control': `max-age=${CACHE_FICHIER_SIEGE_S}` }) : json(404, { erreur: 'siege' });
    }

    // ⚠️ Les DEUX jetons sont révoqués : la session est sans état, le service
    // ne peut pas l'oublier ; une copie volée du cookie ne vaut plus rien dès
    // que Discord refuse ses jetons — celui d'accès comme celui qui le renouvelle.
    // Sans renouvellement d'abord : une panne de Discord n'empêche pas de se déconnecter.
    if (route === 'POST deconnexion') {
      const session = await sessionPortee(requete, jeton);
      if (session) {
        const revoquer = (token: string, token_type_hint: string) => d.recuperer(`${API}/oauth2/token/revoke`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token, token_type_hint, client_id: d.env.clientId, client_secret: d.env.clientSecret }),
        }).catch(() => undefined);
        await Promise.all([revoquer(session.acces, 'access_token'), revoquer(session.renouvellement, 'refresh_token')]);
      }
      return json(204, null, {}, [cookieEfface(COOKIE_SESSION, securise)]);
    }

    let lue: Awaited<ReturnType<typeof lireSession>>;
    try {
      lue = await lireSession(requete, jeton);
    } catch (e) {
      if (!(e instanceof ErreurDiscord)) throw e;
      return e.statut === 429 ? json(503, { erreur: 'limite' }) : json(502, { erreur: 'discord', statut: e.statut });
    }
    // Une session renouvelée revient au site par son cookie, à l'application
    // de bureau par un en-tête.
    const renouvelee = lue?.renouvelee ?? null;
    const enTetes: Record<string, string> = renouvelee && jeton ? { [ENTETE_SESSION]: renouvelee } : {};
    const cookies = renouvelee && !jeton ? [cookie(COOKIE_SESSION, renouvelee, DUREE_SESSION_S, securise)] : [];
    const repondre = (statut: number, corps: unknown) => json(statut, corps, enTetes, cookies);

    if (route === 'GET session') {
      return lue ? repondre(200, { connecte: true, utilisateur: lue.session.utilisateur }) : nonConnecte();
    }

    if (!lue) return nonConnecte();
    const { session } = lue;

    // Les serveurs communs au membre et au bot, et dans chacun les salons de
    // recommandations (ou de sièges) que le bot et le membre peuvent lire.
    async function decouvrir(sorte: 'recos' | 'sieges' = 'recos') {
      const [siens, duBot, botId] = await Promise.all([
        discord.membre<ServeurMembre[]>(session.acces, '/users/@me/guilds'),
        cacheServeursBot.obtenir('serveurs', async () => new Set((await discord.bot<{ id: string }[]>('/users/@me/guilds')).map((g) => g.id))),
        idBot(),
      ]);
      const serveurs = await Promise.all(siens.filter((g) => duBot.has(g.id)).map(async (g) => {
        const [s, salonsBruts, m] = await Promise.all([serveur(g.id), salonsDuServeur(url.origin, g.id), membre(g.id, session.utilisateur.id)]);
        if (!m) return null;
        // Dans l'ordre du serveur, chacun avec sa catégorie (`null` hors catégorie).
        const salons = ordreDuServeur(salonsBruts, salonsBruts.filter(SORTES[sorte])).flatMap((brut) => {
          const salon: Salon = { ...brut, guild_id: g.id };
          const r = droits(s, salon, m, session.utilisateur.id, botId);
          return r.bot.lire && r.utilisateur.lire
            ? [{ id: salon.id, nom: salon.name, ...categorieDe(salonsBruts, brut), ecrire: r.utilisateur.ecrire && r.bot.joindre }]
            : [];
        });
        const botAdmin = estAdministrateur(droitsServeur(g.id, null, s.serveur.roles, { roles: s.bot.roles, userId: botId }));
        return salons.length ? { id: g.id, nom: g.name, icone: g.icon, botAdmin, salons } : null;
      }));
      return serveurs.filter((s) => s !== null);
    }

    // Les serveurs communs, et dans chacun les salons de texte où le membre ET le
    // bot peuvent écrire, le bot en intégrant des liens (son encadré) : là où un
    // compte rendu de siège peut partir. Dans l'ordre du serveur, avec leur catégorie.
    async function salonsEcriture() {
      const [siens, duBot, botId] = await Promise.all([
        discord.membre<ServeurMembre[]>(session.acces, '/users/@me/guilds'),
        cacheServeursBot.obtenir('serveurs', async () => new Set((await discord.bot<{ id: string }[]>('/users/@me/guilds')).map((g) => g.id))),
        idBot(),
      ]);
      const serveurs = await Promise.all(siens.filter((g) => duBot.has(g.id)).map(async (g) => {
        const [s, salonsBruts, m] = await Promise.all([serveur(g.id), salonsDuServeur(url.origin, g.id), membre(g.id, session.utilisateur.id)]);
        if (!m) return null;
        const salons = ordreDuServeur(salonsBruts, salonsBruts.filter(estSalonDeTexte))
          .flatMap((brut) => {
            const r = droits(s, { ...brut, guild_id: g.id }, m, session.utilisateur.id, botId);
            return r.utilisateur.ecrire && r.bot.ecrire && r.botForme.integrer ? [{ id: brut.id, nom: brut.name, ...categorieDe(salonsBruts, brut) }] : [];
          });
        return salons.length ? { id: g.id, nom: g.name, icone: g.icon, salons } : null;
      }));
      return serveurs.filter((s) => s !== null);
    }

    try {
      if (route === 'GET salons-ecriture') {
        return repondre(200, { utilisateur: session.utilisateur, serveurs: await salonsEcriture() });
      }

      // Le compte rendu de siège d'un membre : le bot le poste en un encadré par
      // message, comme `/speedtune` — pour chaque attaque, les icônes des deux
      // équipes, la note, puis l'équipe conseillée (compteRendu.ts).
      if (route === 'POST compte-rendu') {
        const texte = await requete.text();
        if (texte.length > TAILLE_MAX_COMPTE_RENDU) return repondre(413, { erreur: 'trop-gros' });
        let corps: { salon?: unknown; compteRendu?: unknown };
        try { corps = JSON.parse(texte); } catch { return repondre(400, { erreur: 'corps' }); }
        const cr = lireCompteRendu(corps.compteRendu);
        if (typeof corps.salon !== 'string' || !FORME_ID.test(corps.salon) || !cr) return repondre(400, { erreur: 'corps' });
        const a = await acces(corps.salon, session.utilisateur.id, 'texte');
        if (!a || !a.utilisateur.ecrire) return repondre(403, { acces: !!a?.utilisateur.lire });
        // Sans « Intégrer des liens », Discord n'affiche pas l'encadré du bot.
        if (!a.bot.ecrire || !a.botForme.integrer) return repondre(503, { erreur: 'bot-sans-droit' });
        const langue = (await serveur(a.serveurId)).serveur.preferred_locale;
        // Les monstres viennent des DONNÉES du service, jamais de la page : leur nom,
        // leur portrait. Les icônes, seulement si le bot peut utiliser ses émojis ici.
        const ids3 = [...new Set(cr.attaques.flatMap((x) => [...x.attaque, ...x.defense, ...(x.conseil ?? [])]).filter((x): x is number => x !== null))];
        const monstres = ids3.flatMap((id) => (d.monstre?.(id) ? [d.monstre(id)!] : []));
        const icones = a.botForme.emojis && d.emojis ? await d.emojis(monstres) : new Map<number, string>();
        const icone = (id: number | null) => (id === null ? '?' : icones.get(id) ?? d.monstre?.(id)?.name ?? `#${id}`);
        const ids: string[] = [];
        // Les messages l'un après l'autre : ils doivent arriver dans l'ordre.
        for (const encadre of encadresCompteRendu(cr, session.utilisateur.id, langue, icone)) {
          const message = await discord.bot<{ id: string }>(`/channels/${corps.salon}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ embeds: [encadre], allowed_mentions: { parse: [] } }),
          });
          ids.push(message.id);
        }
        return repondre(201, { messages: ids, lien: `https://discord.com/channels/${a.serveurId}/${corps.salon}/${ids[0]}`, salon: a.salon.name });
      }

      // Les salons de sièges lisibles, et dans chacun le siège retenu de chaque
      // match (le plus complet) : la page télécharge ensuite chaque fichier.
      if (route === 'GET sieges') {
        const serveurs = await decouvrir('sieges');
        const avecSieges = await Promise.all(serveurs.map(async (s) => ({
          ...s,
          salons: await Promise.all(s.salons.map(async (c) => ({ ...c, sieges: meilleursSieges(await indexEnCache(url.origin, c.id)) }))),
        })));
        return repondre(200, { utilisateur: session.utilisateur, serveurs: avecSieges });
      }

      if (route === 'GET siege') {
        const salonId = url.searchParams.get('salon') ?? '';
        const messageId = url.searchParams.get('message') ?? '';
        if (!FORME_ID.test(salonId) || !FORME_ID.test(messageId)) return repondre(400, { erreur: 'salon' });
        const a = await acces(salonId, session.utilisateur.id, 'sieges');
        if (!a || !a.utilisateur.lire || !a.bot.lire) return repondre(403, { acces: false });
        const fichier = await fichierEnCache(url.origin, salonId, messageId);
        return fichier ? repondre(200, { fichier }) : repondre(404, { erreur: 'siege' });
      }

      // Publier un siège : posté seulement s'il est PLUS complet que celui du
      // salon (décision de l'utilisateur), qui est alors supprimé — un seul
      // message du bot par siège.
      if (route === 'POST publier-siege') {
        const texte = await requete.text();
        // Le fichier, échappé dans le corps JSON : un peu plus lourd que lui.
        if (texte.length > TAILLE_MAX_SIEGE * 1.2) return repondre(413, { erreur: 'trop-gros' });
        let corps: { salon?: unknown; fichier?: unknown };
        try { corps = JSON.parse(texte); } catch { return repondre(400, { erreur: 'corps' }); }
        const fichier = lireFichierSiege(corps.fichier);
        if (typeof corps.salon !== 'string' || !FORME_ID.test(corps.salon) || !fichier) return repondre(400, { erreur: 'corps' });
        const a = await acces(corps.salon, session.utilisateur.id, 'sieges');
        if (!a || !a.utilisateur.ecrire) return repondre(403, { acces: !!a?.utilisateur.lire });
        if (!a.bot.joindre) return repondre(503, { erreur: 'bot-sans-droit' });
        // ⚠️ Lecture DIRECTE, jamais par le cache : la comparaison doit voir le
        // tout dernier état du salon.
        const s = fichier.siege;
        const c = completude(s);
        const memeSiege = (await indexDirect(corps.salon)).filter((e) => e.matchId === s.matchId);
        const meilleur = meilleursSieges(memeSiege)[0];
        if (meilleur && comparerCompletude(c, meilleur.completude) <= 0) {
          return repondre(409, { erreur: 'moins-complet', publie: meilleur });
        }
        // Le fichier relu, jamais le texte reçu : seuls les champs connus partent.
        const nom = nomFichierSiege(s.matchId, s.debut, c);
        const publieur = nomDuMembre(a.membre) || session.utilisateur.nom;
        const langue = (await serveur(a.serveurId)).serveur.preferred_locale;
        const fd = new FormData();
        fd.append('payload_json', JSON.stringify({
          content: messageSiege(session.utilisateur.id, memeSiege.length > 0, langue),
          attachments: [{ id: 0, filename: nom, description: descriptionPublication(publieur, session.utilisateur.id) }],
          allowed_mentions: { parse: [] },
        }));
        fd.append('files[0]', new Blob([JSON.stringify(fichier)], { type: 'application/json' }), nom);
        const message = await discord.bot<{ id: string; timestamp: string }>(`/channels/${corps.salon}/messages`, { method: 'POST', body: fd });
        // Les anciennes versions de ce siège : les messages du bot, qu'il peut
        // supprimer sans autre droit. Un échec n'annule pas la publication (la
        // lecture retient de toute façon le plus complet).
        let remplaces = 0;
        for (const e of memeSiege) {
          const supprime = await discord.bot(`/channels/${corps.salon}/messages/${e.messageId}`, { method: 'DELETE' }).then(() => true, () => false);
          if (supprime) remplaces++;
        }
        const entree: EntreeSiege = { matchId: s.matchId, debut: Math.max(0, Math.floor(s.debut ?? 0)), completude: c, messageId: message.id, date: message.timestamp };
        return repondre(201, { siege: entree, remplaces, lien: `https://discord.com/channels/${a.serveurId}/${corps.salon}/${message.id}`, salon: a.salon.name });
      }

      if (route === 'GET sources') {
        return repondre(200, { utilisateur: session.utilisateur, serveurs: await decouvrir() });
      }

      // ⚠️ La lecture d'ouverture de page, en UNE requête : les sources, puis
      // la version de chaque salon lisible. Le serveur, le bot et le membre ne
      // sont lus qu'une fois, là où un appel par salon les relirait chacun.
      // `connus` : les messages que la page a déjà, dont le contenu ne repart pas.
      // Une app installée qui ne l'envoie pas reçoit tout, comme avant.
      if (route === 'GET tout') {
        const serveurs = await decouvrir();
        const salons = serveurs.flatMap((s) => s.salons.map((c) => c.id));
        const connus = new Set((url.searchParams.get('connus') ?? '').split(','));
        const lues = await parLots(SALONS_A_LA_FOIS, salons, async (id) => {
          const v = await lireEnCache(url.origin, id);
          return v && connus.has(v.messageId) ? { messageId: v.messageId, date: v.date, inchangee: true as const } : versionLue(v);
        });
        const versions = Object.fromEntries(salons.map((id, i) => [id, lues[i]]));
        return repondre(200, { utilisateur: session.utilisateur, serveurs, versions });
      }

      if (route === 'GET salon') {
        const salonId = url.searchParams.get('id') ?? '';
        if (!FORME_ID.test(salonId)) return repondre(400, { erreur: 'salon' });
        const a = await acces(salonId, session.utilisateur.id);
        if (!a || !a.utilisateur.lire || !a.bot.lire) return repondre(403, { acces: false });
        const version = versionLue(await lireEnCache(url.origin, salonId));
        return repondre(200, { serveurId: a.serveurId, salonId, nom: a.salon.name, ecrire: a.utilisateur.ecrire && a.bot.joindre, version });
      }

      // Un salon de diffusion : les fichiers qu'il porte, pour une application
      // distribuée par ce salon (diffusionSalon.ts). ⚠️ Le 403 est AUSSI la
      // réponse utile : l'application y lit que ce membre n'a pas, ou plus,
      // accès au salon. Un salon de texte désigné par son identifiant ;
      // lecture directe, sans cache — une lecture par démarrage de
      // l'application, pour quelques membres.
      // ⚠️ Seuls les salons de `SALONS_DIFFUSION` sont servis : sans cette
      // liste, tout membre connecté ferait lire au bot n'importe quel salon
      // qu'il voit, sur le quota partagé par toutes les guildes. Hors liste,
      // 404 AVANT tout appel à Discord : pour l'application, la route n'existe
      // pas, ce qui n'est pas un refus du membre.
      if (route === 'GET diffusion') {
        const salonId = url.searchParams.get('salon') ?? '';
        if (!FORME_ID.test(salonId)) return repondre(400, { erreur: 'salon' });
        if (!d.env.salonsDiffusion?.has(salonId)) return repondre(404, { erreur: 'salon' });
        const a = await acces(salonId, session.utilisateur.id, 'texte');
        if (!a || !a.utilisateur.lire || !a.bot.lire) return repondre(403, { acces: false });
        const messages = await discord.bot<MessageDiffusion[]>(`/channels/${salonId}/messages?limit=100`);
        // La clé qui déchiffre la page d'une application chiffrée au build : rendue
        // ici, dans la seule réponse 200, donc au seul membre qui lit le salon.
        // Seulement si `CLE_PANNEAU` est configurée et que l'application dit son
        // build (`build=<versionCode>`). Sans l'un ou l'autre, pas de clé : une
        // application à page en clair n'en a pas besoin.
        // ⚠️ Et seulement jusqu'au dernier build qu'un webhook entrant a déposé
        // (plafondBuild) : un membre ne demande pas à l'avance la clé d'un build
        // à venir pour la garder après son départ. Au-delà, 200 sans clé.
        const build = url.searchParams.get('build');
        const cle = d.env.clePanneau && build && buildCouvert(build, plafondBuild(messages)) ? await clePanneau(d.env.clePanneau, salonId, build) : undefined;
        return repondre(200, { serveurId: a.serveurId, salonId, nom: a.salon.name, fichiers: fichiersDiffuses(messages), ...(cle ? { cle } : {}) });
      }

      if (route === 'POST publier') {
        const texte = await requete.text();
        if (texte.length > TAILLE_MAX * 2) return repondre(413, { erreur: 'trop-gros' });
        let corps: { salon?: unknown; base?: unknown; contenu?: unknown };
        try { corps = JSON.parse(texte); } catch { return repondre(400, { erreur: 'corps' }); }
        if (typeof corps.salon !== 'string' || !FORME_ID.test(corps.salon) || typeof corps.contenu !== 'string' || (corps.base !== null && typeof corps.base !== 'string')) {
          return repondre(400, { erreur: 'corps' });
        }
        const a = await acces(corps.salon, session.utilisateur.id);
        if (!a || !a.utilisateur.ecrire) return repondre(403, { acces: !!a?.utilisateur.lire });
        if (!a.bot.joindre) return repondre(503, { erreur: 'bot-sans-droit' });
        // ⚠️ Lecture DIRECTE, jamais par le cache : la comparaison à la base
        // doit voir la toute dernière version (« publier relit le salon »).
        const courante = await lireDirect(corps.salon);
        if ((courante?.messageId ?? null) !== corps.base) return repondre(409, { conflit: true, version: versionLue(courante) });
        const precedente = courante ? lireVersion(courante.texte, d.t) : null;
        const publieur = nomDuMembre(a.membre) || session.utilisateur.nom;
        const p = preparerPublication(corps.contenu, publieur, precedente, sourceDuSalon(a.serveurId, corps.salon), d.t);
        // Trop gros : 413, comme le corps entier trop gros, pour que la page le dise.
        if (!p.ok) return repondre(p.erreurs.includes('trop-gros') ? 413 : 400, { erreur: 'contenu', details: p.erreurs });
        // Dans Discord, le message est celui du BOT : le membre qui a publié
        // se lit dans son texte (une mention, sans notification), dans le nom
        // du fichier (son identifiant, que le JSON ne peut pas forger) et dans
        // sa description, pour la modération.
        const nom = nomDeFichier(session.utilisateur.id);
        const langue = (await serveur(a.serveurId)).serveur.preferred_locale;
        const fd = new FormData();
        fd.append('payload_json', JSON.stringify({
          content: messagePublication(session.utilisateur.id, courante !== null, langue),
          attachments: [{ id: 0, filename: nom, description: descriptionPublication(publieur, session.utilisateur.id) }],
          allowed_mentions: { parse: [] },
        }));
        fd.append('files[0]', new Blob([p.texte], { type: 'application/json' }), nom);
        const message = await discord.bot<{ id: string; timestamp: string }>(`/channels/${corps.salon}/messages`, { method: 'POST', body: fd });
        return repondre(201, { version: { messageId: message.id, date: message.timestamp, reco: p.reco } });
      }
    } catch (e) {
      // Le jeton du membre refusé par Discord : la session ne vaut plus rien.
      if (e instanceof ErreurDiscord && e.statut === 401 && e.duMembre) return nonConnecte();
      // Discord limite les appels au-delà de ce que le service attend : la
      // page le dit (« réessaie dans une minute ») plutôt qu'une panne.
      if (e instanceof ErreurDiscord && e.statut === 429) return repondre(503, { erreur: 'limite' });
      if (e instanceof ErreurDiscord) return repondre(502, { erreur: 'discord', statut: e.statut });
      // ⚠️ Une session renouvelée repart même avec une panne : l'ancien jeton
      // de renouvellement a déjà servi, la perdre déconnecterait le membre.
      if (!renouvelee) throw e;
      console.error(e);
      return repondre(500, { erreur: 'service' });
    }

    return repondre(404, { erreur: 'route' });
  }

  return { traiter };
}
