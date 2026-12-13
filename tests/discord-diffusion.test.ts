// Le salon de diffusion, côté service (api/_source/service/diffusionSalon.ts,
// route `diffusion` de routeur.ts) : les fichiers d'un salon, rendus au seul
// membre qui peut le lire. Rejoué contre un Discord simulé ; données fabriquées.

import { clePanneau, fichiersDiffuses, FICHIERS_MAX, type FichierDiffuse } from '../api/_source/service/diffusionSalon';
import { HISTORIQUE, VOIR_LE_SALON } from '../api/_source/service/droits';
import type { MessageDiscord } from '../api/_source/service/recoSalon';
import { creerRouteur, lireSalonsDiffusion, type Environnement } from '../api/_source/service/routeur';
import { COOKIE_SESSION, sceller, type Cle, type Session } from '../api/_source/service/session';
import { fr } from '../src/i18n/fr';
import { bits, CDN, deposer, monde, S, simulateur, type Monde } from './discord-simule';
import { egal, ok, titre } from './outils';

const SALON = '1007';
const message = (id: string, fichiers: string[], url = (i: number) => `${CDN}${id}-${i}`): MessageDiscord => ({
  id, timestamp: `t${id}`, author: { id: 'W' }, attachments: fichiers.map((filename, i) => ({ url: url(i), filename, size: 10 + i })),
});

export function testDiscordDiffusionFichiers() {
  titre('Service Discord — diffusion : les fichiers d’un salon');
  const messages = [
    message('9', ['app-1.2.0.apk']),
    message('8', []),
    message('7', ['notes.txt', 'app-1.1.0.apk']),
    message('6', ['ailleurs.apk'], () => 'https://ailleurs.example/6'),
    message('5', ['app-1.0.0.apk']),
  ];
  egal(
    fichiersDiffuses(messages),
    [
      { nom: 'app-1.2.0.apk', taille: 10, messageId: '9', date: 't9' },
      { nom: 'notes.txt', taille: 10, messageId: '7', date: 't7' },
      { nom: 'app-1.1.0.apk', taille: 11, messageId: '7', date: 't7' },
      { nom: 'app-1.0.0.apk', taille: 10, messageId: '5', date: 't5' },
    ] satisfies FichierDiffuse[],
    'chaque pièce jointe hébergée par Discord, du message le plus récent au plus ancien — ni un message sans fichier, ni un fichier hébergé ailleurs',
  );
  ok(!JSON.stringify(fichiersDiffuses(messages)).includes(CDN), 'jamais l’adresse d’un fichier');
  const beaucoup = Array.from({ length: 40 }, (_, i) => message(String(100 - i), [`f${i}.bin`]));
  egal([fichiersDiffuses(beaucoup).length, fichiersDiffuses(beaucoup)[0].nom], [FICHIERS_MAX, 'f0.bin'], 'les plus récents seulement');
  egal(fichiersDiffuses([message('1', ['x'.repeat(500)])])[0].nom.length, 200, 'un nom borné');
  egal(fichiersDiffuses([]), [], 'un salon vide : aucun fichier');
}

const CLE: Cle = new Uint8Array(32).fill(6);
const ORIGINE = 'https://sw-blacksmith.vercel.app';
const requete = async (salon: string, u: string | null = 'U', build?: string) =>
  new Request(`${ORIGINE}/api/discord?chemin=diffusion&salon=${salon}${build === undefined ? '' : `&build=${build}`}`, {
    headers: u === null ? {} : { cookie: `${COOKIE_SESSION}=${await sceller({ acces: 'a', renouvellement: 'r', expire: 1e12, fin: 1e12, utilisateur: { id: u, nom: 'Toto' } } satisfies Session, CLE)}` },
  });

// Un salon réservé au rôle `testeur` : fermé à @everyone, ouvert au rôle et au bot.
function mondeDiffusion(): Monde {
  const w = monde();
  const lire = bits(VOIR_LE_SALON, HISTORIQUE);
  w.roles.push({ id: 'testeur', permissions: '0' });
  w.salons.push({
    id: SALON, name: 'versions', type: 0,
    permission_overwrites: [
      { id: S, type: 0, allow: '0', deny: bits(VOIR_LE_SALON) },
      { id: 'testeur', type: 0, allow: lire, deny: '0' },
      { id: 'B', type: 1, allow: lire, deny: '0' },
    ],
  });
  w.membres.U.roles = ['testeur'];
  return w;
}

// Les salons que ce déploiement sert : celui de l'essai, un inconnu de Discord, et les deux de la fin.
const ENV: Environnement = { clientId: 'client', clientSecret: 'secret', jetonBot: 'bot', cle: CLE, salonsDiffusion: lireSalonsDiffusion(`${SALON},9999,1008,1009`) };

type Reponse = { serveurId: string; salonId: string; nom: string; fichiers: FichierDiffuse[] };

export async function testDiscordDiffusionRoute() {
  titre('Service Discord — diffusion : le salon, pour qui peut le lire');
  const w = mondeDiffusion();
  let heure = 1_000_000;
  const r = creerRouteur({ env: ENV, recuperer: simulateur(w), maintenant: () => heure, attendre: async () => {}, t: fr, lectureEnCache: false });
  const lire = async (salon = SALON, u: string | null = 'U') => r.traiter(await requete(salon, u));

  const vide = await lire();
  egal([vide.status, (await vide.json()) as Reponse], [200, { serveurId: S, salonId: SALON, nom: 'versions', fichiers: [] }], 'un salon au nom libre, lisible par le membre et le bot : le serveur, le salon, aucun fichier');

  deposer(w, SALON, '701', 'binaire', 'W', 'app-1.0.0.apk');
  deposer(w, SALON, '702', 'binaire', 'W', 'app-1.1.0.apk');
  const lu = await lire();
  const corps = await lu.text();
  egal((JSON.parse(corps) as Reponse).fichiers.map((f) => [f.nom, f.messageId]), [['app-1.1.0.apk', '702'], ['app-1.0.0.apk', '701']], 'les fichiers du salon, le plus récent d’abord, avec leur message');
  ok(!corps.includes(CDN) && !corps.includes('binaire'), 'ni l’adresse ni le contenu d’un fichier ne sortent du service');
  egal(lu.headers.get('cache-control'), 'no-store', 'jamais gardée par le navigateur');

  // Qui n'a pas le rôle n'apprend rien du salon.
  const refuse = await lire(SALON, 'L');
  egal([refuse.status, await refuse.json()], [403, { acces: false }], 'un membre sans le rôle : refusé, sans rien du salon');
  egal((await lire(SALON, 'X')).status, 403, 'un compte absent du serveur : refusé');
  egal((await lire(SALON, null)).status, 401, 'sans session : non connecté');
  egal((await lire('9999')).status, 403, 'un salon inconnu : refusé');
  egal((await lire('../1007')).status, 400, 'un salon qui n’est pas un identifiant : refusé avant tout appel à Discord');

  // Le rôle retiré : l'accès tombe, une fois passé le cache des droits (30 s).
  w.membres.U.roles = [];
  heure += 31_000;
  egal((await lire()).status, 403, 'le rôle retiré : refusé à la lecture suivante');
  w.membres.U.roles = ['testeur'];
  heure += 31_000;
  egal((await lire()).status, 200, 'le rôle rendu : de nouveau lisible');

  // Le bot hors du salon : rien n'est lu pour le membre.
  const sansBot = mondeDiffusion();
  sansBot.salons[sansBot.salons.length - 1].permission_overwrites!.pop();
  const r2 = creerRouteur({ env: ENV, recuperer: simulateur(sansBot), maintenant: () => heure, attendre: async () => {}, t: fr, lectureEnCache: false });
  egal((await r2.traiter(await requete(SALON))).status, 403, 'un salon que le bot ne lit pas : refusé');

  // Hors de la liste du déploiement, la route n'existe pas : le bot n'appelle pas Discord pour ce salon.
  const horsListe = mondeDiffusion();
  horsListe.salons.push({ id: '2001', name: 'ailleurs', type: 0 });
  const r4 = creerRouteur({ env: ENV, recuperer: simulateur(horsListe), maintenant: () => heure, attendre: async () => {}, t: fr, lectureEnCache: false });
  const ailleurs = await r4.traiter(await requete('2001'));
  egal([ailleurs.status, await ailleurs.json()], [404, { erreur: 'salon' }], 'un salon lisible mais hors de la liste : pas servi, et ce n’est pas un refus du membre');
  egal(horsListe.appels.filter((a) => a.includes('2001')), [], 'aucun appel à Discord pour un salon hors de la liste');
  egal((await r4.traiter(await requete('2001', null))).status, 401, 'sans session, la liste ne dit rien : non connecté');
  const sansListe = creerRouteur({ env: { ...ENV, salonsDiffusion: undefined }, recuperer: simulateur(mondeDiffusion()), maintenant: () => heure, attendre: async () => {}, t: fr, lectureEnCache: false });
  egal((await sansListe.traiter(await requete(SALON))).status, 404, 'sans la variable, aucun salon n’est servi');
  egal(
    [[...lireSalonsDiffusion(' 1007, 1008\n1009 ,,')], [...lireSalonsDiffusion('1007,../1008,abc,123456789012345678901')], [...lireSalonsDiffusion(undefined)], [...lireSalonsDiffusion('')]],
    [['1007', '1008', '1009'], ['1007'], [], []],
    'la variable : des identifiants séparés par des virgules ou des espaces, le reste ignoré ; absente ou vide, aucun salon',
  );

  // Un salon d'annonces convient ; un salon vocal, non.
  const autres = mondeDiffusion();
  autres.salons.push({ id: '1008', name: 'annonces', type: 5 }, { id: '1009', name: 'vocal', type: 2 });
  const r3 = creerRouteur({ env: ENV, recuperer: simulateur(autres), maintenant: () => heure, attendre: async () => {}, t: fr, lectureEnCache: false });
  egal([(await r3.traiter(await requete('1008'))).status, (await r3.traiter(await requete('1009'))).status], [200, 403], 'un salon d’annonces : lu ; un salon qui n’est pas de texte : refusé');
}

// La clé que la route rend pour déchiffrer la page d'une application : seulement
// à un membre du salon, seulement si CLE_PANNEAU est configurée et le build dit.
const CLE_P: Cle = new Uint8Array(32).fill(9);

export async function testDiscordDiffusionCle() {
  titre('Service Discord — diffusion : la clé de déchiffrement de la page');
  const avecCle: Environnement = { ...ENV, clePanneau: CLE_P };
  const r = creerRouteur({ env: avecCle, recuperer: simulateur(mondeDiffusion()), maintenant: () => 1_000_000, attendre: async () => {}, t: fr, lectureEnCache: false });
  const corps = async (salon: string, u: string | null, build?: string) => (await r.traiter(await requete(salon, u, build))).json() as Promise<{ cle?: string }>;

  const attendue = await clePanneau(CLE_P, SALON, '15000');
  egal((await corps(SALON, 'U', '15000')).cle, attendue, 'un membre du salon, avec son build : la clé liée au salon et au build');
  egal(await clePanneau(CLE_P, SALON, '15001') !== attendue, true, 'un autre build : une autre clé');
  egal(await clePanneau(CLE_P, '1008', '15000') !== attendue, true, 'un autre salon : une autre clé');
  egal((await corps(SALON, 'U')).cle, undefined, 'sans build demandé : pas de clé');
  egal((await corps(SALON, 'U', '../x')).cle, undefined, 'un build mal formé : pas de clé');

  // Qui n'a pas accès n'obtient pas la clé, même en demandant un build.
  egal([(await r.traiter(await requete(SALON, 'L', '15000'))).status, (await corps(SALON, 'L', '15000')).cle], [403, undefined], 'sans le rôle : refusé, aucune clé');

  // Sans CLE_PANNEAU configurée, la route ne rend jamais de clé.
  const sansCle = creerRouteur({ env: ENV, recuperer: simulateur(mondeDiffusion()), maintenant: () => 1_000_000, attendre: async () => {}, t: fr, lectureEnCache: false });
  egal(((await (await sansCle.traiter(await requete(SALON, 'U', '15000'))).json()) as { cle?: string }).cle, undefined, 'sans le secret, aucune clé même pour un membre');
}
