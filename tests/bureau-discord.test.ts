// La connexion à Discord de l'application de bureau (bureau/discordPur.ts,
// bureau/discord.ts, bureau/preload.ts, src/lib/bureau.ts) : adresse du
// service, secret et défi, code collé, routes que la page peut faire appeler,
// chiffrement sûr, fichier retenu ; le relais de la page vers le processus
// principal ; et chaque canal vérifié du côté du processus principal.
//
// La connexion de bout en bout (navigateur simulé, vrai service, session
// retenue) : `npm run bureau:preuve -- --discord`.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  adresseConnexion, adresseInvitation, adresseService, chiffrementSur, codeColle, corpsAutorise, CORPS_COMPTE_RENDU_MAX, CORPS_PUBLICATION_MAX, CORPS_SIEGE_MAX, corpsTropGros, lireFichierSession, nouveauSecret, routeAutorisee, SERVICE_PAR_DEFAUT,
} from '../bureau/discordPur';
import { TAILLE_MAX_SIEGE } from '../src/lib/siegePublie';
import { ENTETE_SESSION, FORME_DEFI } from '../api/_source/service/session';
import { TAILLE_MAX } from '../api/_source/service/recoSalon';
import { TAILLE_MAX_COMPTE_RENDU } from '../api/_source/service/routeur';
import { ENTETE_SESSION as ENTETE_BUREAU } from '../bureau/discordPur';
import { recupererParLeBureau, type PontDiscord } from '../src/lib/bureau';
import { CONNUES_MAX, lireTout, publier } from '../src/lib/discordClient';
import { egal, ok, titre } from './outils';

const sansCommentaires = (source: string) =>
  source.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

export default async function testBureauDiscord() {
  titre('Bureau — connexion à Discord : service, code, routes, session');
  egal([adresseService(undefined), adresseService('http://localhost:3000/'), adresseService('https://apercu.vercel.app/x'),
    adresseService('http://ailleurs.example'), adresseService('pas une adresse')],
  [SERVICE_PAR_DEFAUT, 'http://localhost:3000', 'https://apercu.vercel.app', SERVICE_PAR_DEFAUT, SERVICE_PAR_DEFAUT],
  'le service : la production, sauf une autre adresse https, ou http sur la machine');

  const { secret, defi } = nouveauSecret();
  ok(FORME_DEFI.test(defi) && defi === createHash('sha256').update(secret).digest('base64url'), 'le défi est l\'empreinte du secret, dans la forme que le service accepte');
  ok(nouveauSecret().secret !== secret, 'un secret neuf à chaque connexion');
  egal(adresseConnexion('https://s.example', defi), `https://s.example/api/discord/login?bureau=${defi}`, 'le navigateur ne reçoit que le défi');
  egal(adresseInvitation('https://s.example'), 'https://s.example/api/discord/invitation', 'l\'invitation passe par le service, qui connaît le bot');
  egal(ENTETE_BUREAU, ENTETE_SESSION, 'la session renouvelée est lue dans l\'en-tête que le service écrit');

  const code = 'A'.repeat(60);
  egal([codeColle(`  ${code.slice(0, 30)}\n${code.slice(30)} `), codeColle('court'), codeColle('pas un code !'.repeat(10)), codeColle(42)],
    [code, null, null, null], 'code collé : les blancs d\'un copier-coller retirés ; trop court, autres caractères ou autre chose refusés');

  egal(['session', 'sources', 'tout', 'salons-ecriture', 'sieges', 'salon?id=123', 'siege?salon=7&message=9', 'salon?id=../x', 'siege?salon=7&message=../x', 'index-sieges?salon=7', 'bureau-echange', 'https://ailleurs.example'].map((c) => routeAutorisee(c, 'GET')),
    ['session', 'sources', 'tout', 'salons-ecriture', 'sieges', 'salon?id=123', 'siege?salon=7&message=9', null, null, null, null, null], 'GET : seules les lectures du service — les sièges compris, jamais ses adresses internes');
  egal(['publier', 'compte-rendu', 'publier-siege', 'deconnexion', 'tout'].map((c) => routeAutorisee(c, 'POST')), ['publier', 'compte-rendu', 'publier-siege', 'deconnexion', null], 'POST : publier, un compte rendu ou un siège, se déconnecter seulement');
  egal(['tout?connus=7', 'tout?connus=7,9', 'tout?connus=', 'tout?connus=7,', 'tout?connus=7&x=1', `tout?connus=${Array(CONNUES_MAX).fill('7').join(',')}`, `tout?connus=${Array(CONNUES_MAX + 1).fill('7').join(',')}`]
    .map((c) => routeAutorisee(c, 'GET') !== null), [true, true, false, false, false, true, false], '`tout` avec les versions déjà connues : des identifiants, autant que la page en envoie');
  egal(routeAutorisee('diffusion?salon=7', 'GET'), null, 'le salon de diffusion n’est pas une lecture de la page : refusé');
  egal(routeAutorisee('tout', 'DELETE'), null, 'aucune autre méthode');
  egal([corpsAutorise('publier', '{}'), corpsAutorise('compte-rendu', '{}'), corpsAutorise('publier-siege', '{}'), corpsAutorise('publier', undefined), corpsAutorise('tout', undefined), corpsAutorise('tout', 'x')],
    ['{}', '{}', '{}', null, undefined, null], 'un corps pour publier, pour un compte rendu et pour un siège seulement');
  egal(CORPS_COMPTE_RENDU_MAX, TAILLE_MAX_COMPTE_RENDU, 'le corps d\'un compte rendu borné comme par le service');
  egal(CORPS_SIEGE_MAX, TAILLE_MAX_SIEGE * 1.2, 'le corps d\'un siège borné comme par le service');
  const siegeTropGros = 'x'.repeat(Math.ceil(CORPS_SIEGE_MAX) + 1);
  egal([corpsAutorise('publier-siege', siegeTropGros), corpsTropGros('publier-siege', siegeTropGros)], [null, true], 'un siège trop lourd : refusé pour sa taille');
  const crTropGros = 'x'.repeat(CORPS_COMPTE_RENDU_MAX + 1);
  egal([corpsAutorise('compte-rendu', crTropGros), corpsTropGros('compte-rendu', crTropGros), corpsTropGros('compte-rendu', '{}')], [null, true, false], 'un compte rendu trop gros : refusé pour sa taille');
  // ⚠️ La borne est celle du service (routeur.ts : 413 au-delà de TAILLE_MAX * 2
  // caractères) : plus basse, l'app refusait une recommandation tirée de
  // vidéos (1,3 Mo compacte) que le site publie.
  egal(CORPS_PUBLICATION_MAX, TAILLE_MAX * 2, 'le corps d\'une publication borné comme par le service');
  const grosse = 'x'.repeat(2 * 1024 * 1024);
  egal([corpsAutorise('publier', grosse) === grosse, corpsTropGros('publier', grosse)], [true, false], 'une recommandation de 2 Mo passe');
  const tropGrosse = 'x'.repeat(CORPS_PUBLICATION_MAX + 1);
  egal([corpsAutorise('publier', tropGrosse), corpsTropGros('publier', tropGrosse), corpsTropGros('publier', 'x'.repeat(CORPS_PUBLICATION_MAX)), corpsTropGros('tout', tropGrosse)],
    [null, true, false, false], 'au-delà de la borne : refusée pour sa taille, la publication seulement');

  egal([chiffrementSur(true, 'win32', null), chiffrementSur(false, 'win32', null), chiffrementSur(true, 'linux', 'gnome_libsecret'),
    chiffrementSur(true, 'linux', 'basic_text'), chiffrementSur(true, 'linux', 'unknown')],
  [true, false, true, false, false], 'chiffrement sûr : Windows, ou un trousseau sous Linux ; la clé connue de tous ne compte pas');
  egal([lireFichierSession({ session: 'YWJj' }), lireFichierSession({ session: 3 }), lireFichierSession(null), lireFichierSession({ session: 'a b' })],
    ['YWJj', null, null, null], 'discord.json relu avec méfiance');

  // Le relais de la page : chaque appel du client passe par le pont.
  const appels: unknown[][] = [];
  const pont = (statut: number, corps: string): PontDiscord => ({
    etat: async () => null, connecter: async () => true, inviter: async () => true, annuler: async () => null, code: async () => null,
    appeler: async (...a: unknown[]) => { appels.push(a); return { statut, corps }; },
  });
  const tout = await lireTout(recupererParLeBureau(pont(200, JSON.stringify({ utilisateur: { id: 'U', nom: 'T' }, serveurs: [], versions: {} }))));
  ok(tout.ok, 'la page lit les salons par le processus principal');
  egal(appels[0], ['tout', 'GET', undefined], 'le chemin de la route, sans l\'adresse du service');
  egal(await lireTout(recupererParLeBureau(pont(401, '{"connecte":false}'))), { ok: false, echec: 'non-connecte' }, '401 : non connecté, comme sur le site');
  egal(await lireTout(recupererParLeBureau(pont(0, ''))), { ok: false, echec: 'indisponible' }, 'service injoignable : indisponible');
  egal(await publier(recupererParLeBureau(pont(413, '{"erreur":"trop-gros"}')), '1', null, '{}'), { type: 'trop-gros' }, '413 du processus principal : trop volumineuse, pas « sans deck »');

  // Les canaux : déclarés au préchargement, vérifiés (expéditeur) dans le
  // processus principal, branchés dans main.ts et suivis par la session.
  const preload = sansCommentaires(readFileSync('bureau/preload.ts', 'utf8'));
  const discord = sansCommentaires(readFileSync('bureau/discord.ts', 'utf8'));
  for (const canal of ['etat', 'connecter', 'inviter', 'annuler', 'code', 'appeler']) {
    ok(preload.includes(`ipcRenderer.invoke('bureau:discord-${canal}'`), `préchargement : bureau:discord-${canal}`);
    ok(new RegExp(`ipcMain\\.handle\\('bureau:discord-${canal}',[^]*?deLaPage\\(e\\)`).test(discord), `processus principal : bureau:discord-${canal}, de la page seulement`);
  }
  ok(/corpsTropGros\(route, corpsBrut\)\) return \{ statut: 413/.test(discord) && discord.indexOf('corpsTropGros(route') < discord.indexOf('corpsAutorise(route'),
    'un corps trop gros répond 413, avant le refus d\'une route ou d\'un corps (400)');
  ok(!/session/.test(preload.slice(preload.indexOf('discord:'))), 'la page ne reçoit jamais la session');
  const main = sansCommentaires(readFileSync('bureau/main.ts', 'utf8'));
  ok(/brancherSession\(fenetre, suiviSwex, preuve\?\.session, discord\)/.test(main), '« Garder mes données » et « Tout supprimer » suivis par la connexion');
  const session = sansCommentaires(readFileSync('bureau/session.ts', 'utf8'));
  ok(/suivre\?\.retenir\(oui\)/.test(session) && /suivre\?\.oublier\(\)/.test(session), 'la session relaie les deux signaux');
}
