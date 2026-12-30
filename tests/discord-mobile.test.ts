// La connexion à Discord de l'application Android (src/lib/discordMobile.ts),
// branchée sur un transport simulé : le défi envoyé au navigateur, l'échange
// du code, les routes et la session en `Authorization: Bearer`, la session
// renouvelée ou oubliée, sa conservation sous « Garder mes données » ; et la
// page qui la trouve par `discordBureau()`. Le réseau natif lui-même
// (`CapacitorHttp`) : tests/mobile.test.ts, « le vrai pont ».

import { createHash } from 'node:crypto';
import { FORME_DEFI } from '../api/_source/service/session';
import { setPersistence } from '../src/hooks/usePersistence';
import { discordBureau, recupererParLeBureau, type PontDiscord } from '../src/lib/bureau';
import { avecSecondEssai, lireTout } from '../src/lib/discordClient';
import { adresseConnexion, adresseInvitation, creerAppelsSession, ENTETE_SESSION, SERVICE_PAR_DEFAUT, type ReponseService } from '../src/lib/discordConnexion';
import { CLE_SESSION_DISCORD_MOBILE, creerDiscordMobile, type ReponseNative, type TransportMobile } from '../src/lib/discordMobile';
import type { PontMobile } from '../src/lib/mobile';
import { egal, faussLocalStorage, ok, titre } from './outils';

interface Requete { url: string; methode: string; entetes: Record<string, string>; corps?: string }

function fauxTransport(reponse: (r: Requete) => ReponseNative | Error) {
  const requetes: Requete[] = [];
  const ouverts: string[] = [];
  const transport: TransportMobile = {
    requete: async (url, methode, entetes, corps) => {
      const r = { url, methode, entetes, corps };
      requetes.push(r);
      const rep = reponse(r);
      if (rep instanceof Error) throw rep;
      return rep;
    },
    ouvrir: (url) => void ouverts.push(url),
  };
  return { transport, requetes, ouverts };
}

const S = 'https://s.example';
const CODE = 'C'.repeat(60);

export default async function testDiscordMobile() {
  titre('Android — connexion à Discord : défi, code, session');
  const stockage = faussLocalStorage();
  setPersistence(true);
  {
    let reponse: ReponseNative | Error = { statut: 200, corps: '{"session":"SESSION1"}', entetes: {} };
    const { transport, requetes, ouverts } = fauxTransport(() => reponse);
    const d = creerDiscordMobile(transport, S);
    egal(await d.etat(), { conservable: true, attente: false }, 'conservable (stockage privé de l\'app), aucune connexion en attente');
    egal(await d.code(CODE), 'sans-demande', 'un code sans connexion demandée : refusé');
    egal(requetes.length, 0, '… sans appel au service');

    ok(await d.connecter(), '« Se connecter »');
    egal((await d.etat())?.attente, true, 'une connexion attend son code');
    const defi = new URL(ouverts[0]).searchParams.get('bureau') ?? '';
    egal(ouverts[0], adresseConnexion(S, defi), 'le navigateur du téléphone s\'ouvre sur la connexion du service');
    ok(FORME_DEFI.test(defi), 'le défi a la forme que le service accepte');

    egal(await d.code('court'), 'invalide', 'un code mal formé : refusé sans appel');
    egal(requetes.length, 0, '… sans appel au service');

    reponse = { statut: 400, corps: '{"erreur":"code"}', entetes: {} };
    egal(await d.code(CODE), 'invalide', 'un code refusé par le service (400) : invalide');
    reponse = new Error('réseau');
    egal(await d.code(CODE), 'indisponible', 'service injoignable : indisponible');
    reponse = { statut: 200, corps: '{"session":"SESSION1"}', entetes: {} };
    egal(await d.code(`${CODE.slice(0, 30)}\n${CODE.slice(30)}`), 'connecte', 'le code collé (retour à la ligne compris) ouvre la session');
    const echange = requetes[requetes.length - 1];
    egal([echange.url, echange.methode, echange.entetes['Content-Type']], [`${S}/api/discord/bureau-echange`, 'POST', 'application/json'], 'échange : POST bureau-echange, en JSON');
    const { code, secret } = JSON.parse(echange.corps ?? '{}') as { code: string; secret: string };
    egal(code, CODE, 'le code sans ses blancs');
    egal(createHash('sha256').update(secret).digest('base64url'), defi, 'le secret envoyé est celui dont le navigateur n\'a reçu que l\'empreinte');
    egal((await d.etat())?.attente, false, 'plus de connexion en attente');
    egal(stockage.get(CLE_SESSION_DISCORD_MOBILE), 'SESSION1', '« Garder mes données » : la session est gardée');
    egal(await d.code(CODE), 'sans-demande', 'le même code ne resert pas : le secret est oublié');

    titre('Android — connexion à Discord : les appels de la page');
    reponse = { statut: 200, corps: '{"ok":true}', entetes: {} };
    const avant = requetes.length;
    egal(await d.appeler('https://ailleurs.example', 'GET'), { statut: 400, corps: '{"erreur":"route"}' }, 'une adresse quelconque : refusée');
    egal(await d.appeler('bureau-echange', 'POST', '{}'), { statut: 400, corps: '{"erreur":"route"}' }, 'une route interne du service : refusée');
    egal(await d.appeler('tout', 'DELETE'), { statut: 400, corps: '{"erreur":"route"}' }, 'une autre méthode : refusée');
    egal((await d.appeler('compte-rendu', 'POST', 'x'.repeat(200 * 1024)))?.statut, 413, 'un corps trop gros : 413, comme le service');
    egal(requetes.length, avant, '… rien n\'est parti');

    egal(await d.appeler('tout', 'GET'), { statut: 200, corps: '{"ok":true}' }, 'une lecture autorisée : le statut et le corps du service');
    const lecture = requetes[requetes.length - 1];
    egal([lecture.url, lecture.methode, lecture.entetes.Authorization, lecture.corps], [`${S}/api/discord/tout`, 'GET', 'Bearer SESSION1', undefined], 'la session part en Bearer, vers le service seulement, sans corps');
    reponse = { statut: 200, corps: '{}', entetes: { 'X-Session-Discord': 'SESSION2' } };
    await d.appeler('publier', 'POST', '{"a":1}');
    const publication = requetes[requetes.length - 1];
    egal([publication.entetes['Content-Type'], publication.corps], ['application/json', '{"a":1}'], 'une publication : son corps, en JSON');
    egal(stockage.get(CLE_SESSION_DISCORD_MOBILE), 'SESSION2', `la session renouvelée par le service (${ENTETE_SESSION}, quelle que soit la casse) remplace l'ancienne`);
    reponse = { statut: 200, corps: '{}', entetes: {} };
    await d.appeler('session', 'GET');
    egal(requetes[requetes.length - 1].entetes.Authorization, 'Bearer SESSION2', 'et c\'est elle qui part ensuite');

    reponse = new Error('réseau');
    egal(await d.appeler('tout', 'GET'), { statut: 0, corps: '' }, 'service injoignable : statut 0, la session reste');
    egal(stockage.get(CLE_SESSION_DISCORD_MOBILE), 'SESSION2', '… gardée');

    reponse = { statut: 401, corps: '{"connecte":false}', entetes: {} };
    egal((await d.appeler('tout', 'GET'))?.statut, 401, 'une session échue : 401 rendu à la page');
    ok(!stockage.has(CLE_SESSION_DISCORD_MOBILE), '… et oubliée');
    const sansSession = requetes.length;
    egal(await d.appeler('tout', 'GET'), { statut: 401, corps: '{"connecte":false}' }, 'sans session : 401, sans appel');
    egal(requetes.length, sansSession, '… rien n\'est parti');

    ok(await d.inviter(), '« Inviter le bot »');
    egal(ouverts[ouverts.length - 1], adresseInvitation(S), 'l\'invitation s\'ouvre dans le navigateur, par le service');
  }

  titre('Android — connexion à Discord : conservation et déconnexion');
  {
    const stockage2 = faussLocalStorage({ [CLE_SESSION_DISCORD_MOBILE]: 'GARDEE' });
    setPersistence(true);
    let reponse: ReponseNative = { statut: 204, corps: '', entetes: {} };
    const { transport, requetes } = fauxTransport(() => reponse);
    const d = creerDiscordMobile(transport);
    await d.appeler('session', 'GET');
    egal(requetes[0].url, `${SERVICE_PAR_DEFAUT}/api/discord/session`, 'par défaut, le service de production');
    egal(requetes[0].entetes.Authorization, 'Bearer GARDEE', 'la session gardée reprend à l\'ouverture de l\'app');
    await d.appeler('deconnexion', 'POST');
    ok(!stockage2.has(CLE_SESSION_DISCORD_MOBILE), 'la déconnexion l\'oublie');

    // Sans « Garder mes données » : la session vaut jusqu'à la fermeture.
    const stockage3 = faussLocalStorage();
    setPersistence(false);
    reponse = { statut: 200, corps: '{"session":"EPHEMERE"}', entetes: {} };
    const t3 = fauxTransport(() => reponse);
    const d3 = creerDiscordMobile(t3.transport, S);
    await d3.connecter();
    egal(await d3.code(CODE), 'connecte', 'connexion sans conservation');
    ok(!stockage3.has(CLE_SESSION_DISCORD_MOBILE), 'rien n\'est écrit');
    reponse = { statut: 200, corps: '{}', entetes: {} };
    await d3.appeler('tout', 'GET');
    egal(t3.requetes[t3.requetes.length - 1].entetes.Authorization, 'Bearer EPHEMERE', 'la session sert pendant que l\'app est ouverte');
    setPersistence(true);
    egal(stockage3.get(CLE_SESSION_DISCORD_MOBILE), 'EPHEMERE', '« Garder mes données » accepté après la connexion : la session est gardée aussitôt');
    egal(await d3.annuler(), null, '« Annuler »');
  }

  titre('Applications — deux appels ensemble, dont un seul renouvelle la session');
  {
    let session: string | null = 'A';
    const appeler = creerAppelsSession(() => session, (s) => { session = s; });
    const envois: string[] = [];
    let finir: (r: ReponseService) => void = () => {};
    const lent = appeler('tout', (s) => { envois.push(s); return new Promise((r) => { finir = r; }); });
    const refuse = appeler('sieges', async (s) => { envois.push(s); return { statut: s === 'A' ? 401 : 200, corps: s, renouvelee: null }; });
    await new Promise((r) => setTimeout(r, 0));
    egal(session, 'A', 'un 401 attend l\'autre appel avant d\'oublier la session');
    finir({ statut: 200, corps: '', renouvelee: 'B' });
    egal([(await lent).statut, await refuse, session, envois], [200, { statut: 200, corps: 'B' }, 'B', ['A', 'A', 'B']], 'l\'autre l\'a renouvelée : l\'appel repart avec la nouvelle');
    const refus = async () => ({ statut: 401, corps: '', renouvelee: null });
    egal([(await Promise.all([appeler('tout', refus), appeler('sieges', refus)])).map((r) => r.statut), session], [[401, 401], null], 'les deux refusés : oubliée, sans s\'attendre l\'un l\'autre');
    session = 'C';
    egal([await appeler('deconnexion', async () => null), session], [{ statut: 0, corps: '' }, null], 'se déconnecter sans réseau : oubliée quand même');

    let reponses = [401, 200];
    const site = avecSecondEssai(async () => new Response(null, { status: reponses.shift() }), async () => {});
    egal((await site('/x')).status, 200, 'site : un 401 se redemande une fois, un autre onglet a pu renouveler');
    reponses = [401, 401, 200];
    egal([(await site('/x')).status, reponses.length], [401, 1], '… une seule fois');
  }

  titre('Android — la page trouve la connexion par `discordBureau()`');
  {
    const globales = globalThis as { swblacksmithMobile?: PontMobile };
    egal(discordBureau(), null, 'sur le site : aucun pont, le site appelle le service lui-même');
    const reponse: ReponseNative = { statut: 200, corps: JSON.stringify({ utilisateur: { id: 'U', nom: 'T' }, serveurs: [], versions: {} }), entetes: {} };
    faussLocalStorage({ [CLE_SESSION_DISCORD_MOBILE]: 'S' });
    const { transport } = fauxTransport(() => reponse);
    const discord: PontDiscord = creerDiscordMobile(transport, S);
    globales.swblacksmithMobile = { mobile: true, fichiers: { enregistrer: async () => 'annule' }, barres: { style: async () => {} }, discord, miseAJour: { telecharger: async () => {}, installer: async () => 'installation' as const } };
    try {
      egal(discordBureau(), discord, 'dans l\'app Android : sa connexion');
      ok((await lireTout(recupererParLeBureau(discordBureau()!))).ok, 'la page lit les salons par le réseau natif, comme au bureau');
    } finally {
      delete globales.swblacksmithMobile;
    }
  }
  setPersistence(false);
}
