// Le salon de diffusion, côté service (api/_source/service/diffusionSalon.ts,
// route `diffusion` de routeur.ts) : les fichiers d'un salon, rendus au seul
// membre qui peut le lire. Rejoué contre un Discord simulé ; données fabriquées.

import { createHmac } from 'node:crypto';
import { buildCouvert, clePanneau, deWebhookEntrant, fichiersDiffuses, FICHIERS_MAX, plafondBuild, type FichierDiffuse, type MessageDiffusion } from '../api/_source/service/diffusionSalon';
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

// Le message d'un webhook entrant (le build de l'application qui dépose son APK),
// et ses variantes : ce que Discord rend pour un membre, une application, un relais.
const deWebhook = (id: string, fichiers: string[], autres: Partial<MessageDiffusion> = {}): MessageDiffusion => ({
  ...message(id, fichiers), author: { id: 'H' }, type: 0, webhook_id: 'H', flags: 0, ...autres,
});

export function testDiscordDiffusionPlafond() {
  titre('Service Discord — diffusion : le plafond des clés, le dernier build déposé par un webhook');
  egal(plafondBuild([deWebhook('3', ['app-0.8.1-build15100.apk']), deWebhook('2', ['notes.txt', 'app-0.8.0-build15000.apk'])]), 15100, 'le plus grand numéro des fichiers déposés par un webhook entrant');
  egal(plafondBuild([deWebhook('3', ['app-build900.apk']), deWebhook('2', ['app-build15000.apk'])]), 15000, 'comparé en nombre, pas dans l’ordre des messages');
  egal(plafondBuild([]), null, 'un salon vide : aucun plafond');
  egal(plafondBuild([deWebhook('4', ['app-build999999999.apk'])]), 999_999_999, 'un numéro à neuf chiffres compte');

  // Qui dépose : seul un webhook entrant relève le plafond.
  const pieges: [string, MessageDiffusion][] = [
    ['un membre', { ...message('9', ['app-build99999.apk']), type: 0 }],
    ['une réponse d’application (commande)', deWebhook('9', ['app-build99999.apk'], { type: 20, application_id: 'A', interaction_metadata: { id: 'i' } })],
    ['la suite d’une commande, de type 0', deWebhook('9', ['app-build99999.apk'], { application_id: 'A', interaction_metadata: { id: 'i' } })],
    ['une application installée par un membre, sans métadonnées', deWebhook('9', ['app-build99999.apk'], { application_id: 'A' })],
    ['une interaction sans application_id', deWebhook('9', ['app-build99999.apk'], { interaction_metadata: { id: 'i' } })],
    ['un relais d’un autre salon (suivi de salon)', deWebhook('9', ['app-build99999.apk'], { flags: 1 << 1 })],
    ['un relais qui porte d’autres drapeaux', deWebhook('9', ['app-build99999.apk'], { flags: (1 << 1) | (1 << 2) })],
    ['un relais publié à son tour', deWebhook('9', ['app-build99999.apk'], { flags: (1 << 0) | (1 << 1) })],
    ['un message sans type', deWebhook('9', ['app-build99999.apk'], { type: undefined as unknown as number })],
    ['un message de type nul', deWebhook('9', ['app-build99999.apk'], { type: null as unknown as number })],
    ['un autre type de message', deWebhook('9', ['app-build99999.apk'], { type: 19 })],
  ];
  for (const [qui, m] of pieges) {
    egal(deWebhookEntrant(m), false, `${qui} : pas un webhook entrant`);
    egal(plafondBuild([m, deWebhook('1', ['app-build15000.apk'])]), 15000, `${qui} ne relève pas le plafond`);
  }
  ok(deWebhookEntrant(deWebhook('1', [], { flags: 1 << 0 })), 'un message publié vers les abonnés (CROSSPOSTED) reste du webhook');

  // Le nom : exactement `-build<N>.apk` à la fin, sur le nom d'origine.
  egal(
    ['x-build7.apk.exe', 'x-build1234567890.apk', 'x-BUILD7.apk', 'x-build7.APK', 'x-build.apk', 'x-build-7.apk', 'xbuild7.apk', 'x-build 7.apk'].map((nom) => plafondBuild([deWebhook('1', [nom])])),
    [null, null, null, null, null, null, null, null],
    'une extension de plus, dix chiffres, une autre casse, un numéro absent ou décollé : rien ne compte',
  );
  egal(plafondBuild([deWebhook('1', [`${'x'.repeat(300)}-build42.apk`])]), 42, 'un nom long se lit en entier, pas tronqué comme dans la liste');
  egal(plafondBuild([deWebhook('1', [`${'x'.repeat(189)}-build7.apk.exe`])]), null, 'un nom dont les 200 premiers caractères finissent en `-build7.apk` ne compte pas');
  egal(plafondBuild([deWebhook('1', ['app-build777.apk'], { attachments: [{ url: 'https://ailleurs.example/1', filename: 'app-build777.apk', size: 1 }] })]), null, 'un fichier hébergé ailleurs que chez Discord : ne compte pas');
  const tard = [...Array.from({ length: 40 }, (_, i) => deWebhook(String(200 - i), [`f${i}.bin`])), deWebhook('100', ['app-build15000.apk'])];
  egal(plafondBuild(tard), 15000, 'un APK au-delà des 25 fichiers de la liste compte');

  // La clé est-elle due ? Le build reçu, lu comme un nombre, ne dépasse pas le plafond.
  egal(
    [['15000', 15000], ['14999', 15000], ['1', 15000], ['15001', 15000], ['15000', null], ['00012', 12], ['00013', 12], ['', 15000], ['-1', 15000], ['1e3', 15000], ['1.5', 15000], [' 12', 15000], ['1234567890', 2_000_000_000]].map(([b, p]) => buildCouvert(b as string, p as number | null)),
    [true, true, true, false, false, true, false, false, false, false, false, false, false],
    'le plafond et en dessous : oui ; au-dessus ou sans plafond : non ; seuls 1 à 9 chiffres se lisent',
  );
}

// La clé que la route rend pour déchiffrer la page d'une application : seulement
// à un membre du salon, seulement si CLE_PANNEAU est configurée et le build dit,
// et jusqu'au dernier build déposé par un webhook entrant.
const CLE_P: Cle = new Uint8Array(32).fill(9);

export async function testDiscordDiffusionCle() {
  titre('Service Discord — diffusion : la clé de déchiffrement de la page');
  const avecCle: Environnement = { ...ENV, clePanneau: CLE_P };
  const w = mondeDiffusion();
  w.messages[SALON] = [deWebhook('801', ['app-0.8.0-build15000.apk'])];
  const r = creerRouteur({ env: avecCle, recuperer: simulateur(w), maintenant: () => 1_000_000, attendre: async () => {}, t: fr, lectureEnCache: false });
  const corps = async (salon: string, u: string | null, build?: string) => (await r.traiter(await requete(salon, u, build))).json() as Promise<{ cle?: string }>;
  // Un refus de clé reste une réponse 200 pour le membre : statut, clé, et les fichiers du salon.
  const sansCleMaisLu = async (routeur: typeof r, build?: string) => {
    const rep = await routeur.traiter(await requete(SALON, 'U', build));
    const c = (await rep.json()) as { cle?: string; fichiers?: unknown[] };
    return [rep.status, c.cle, Array.isArray(c.fichiers)];
  };

  const attendue = await clePanneau(CLE_P, SALON, '15000');
  // Un vecteur calculé hors du service : la dérivation que le build de l'application refait.
  egal(attendue, createHmac('sha256', CLE_P).update(`panneau:${SALON}:15000`).digest('base64url'), 'la clé : HMAC-SHA256 de « panneau:<salon>:<build> », en base64url');
  egal((await corps(SALON, 'U', '15000')).cle, attendue, 'un membre du salon, avec son build : la clé liée au salon et au build');
  egal((await corps(SALON, 'U', '14000')).cle, await clePanneau(CLE_P, SALON, '14000'), 'un build plus ancien que le dernier déposé : sa clé');

  // Un build pas encore déposé : 200, mais pas de clé. Le membre ne la garde pas d'avance.
  const avance = await r.traiter(await requete(SALON, 'U', '15001'));
  const corpsAvance = (await avance.json()) as { cle?: string; fichiers?: unknown[] };
  egal([avance.status, corpsAvance.cle, corpsAvance.fichiers?.length], [200, undefined, 1], 'un build au-delà du dernier déposé : 200 avec les fichiers, sans clé');
  // Un membre qui dépose un faux APK au grand numéro ne relève pas le plafond.
  w.messages[SALON].unshift(message('802', ['app-9.9.9-build999999.apk']));
  egal(await sansCleMaisLu(r, '999999'), [200, undefined, true], 'un fichier déposé par un membre : 200, pas de clé pour son numéro');
  w.messages[SALON].unshift(deWebhook('804', ['app-9.9.9-build888888.apk'], { flags: (1 << 1) | (1 << 2) }));
  egal(await sansCleMaisLu(r, '888888'), [200, undefined, true], 'un relais d’un salon suivi, même avec d’autres drapeaux : pas de clé pour son numéro');
  // Le build suivant, déposé par le webhook : sa clé vient.
  w.messages[SALON].unshift(deWebhook('803', ['app-0.8.1-build15100.apk']));
  egal((await corps(SALON, 'U', '15100')).cle, await clePanneau(CLE_P, SALON, '15100'), 'le build suivant, déposé par le webhook : sa clé');
  // Sans aucun fichier de webhook, aucune clé.
  const sansDepot = creerRouteur({ env: avecCle, recuperer: simulateur(mondeDiffusion()), maintenant: () => 1_000_000, attendre: async () => {}, t: fr, lectureEnCache: false });
  egal(await sansCleMaisLu(sansDepot, '1'), [200, undefined, true], 'un salon sans APK déposé par un webhook : 200, aucune clé');
  egal(await clePanneau(CLE_P, SALON, '15001') !== attendue, true, 'un autre build : une autre clé');
  egal(await clePanneau(CLE_P, '1008', '15000') !== attendue, true, 'un autre salon : une autre clé');
  egal(await sansCleMaisLu(r), [200, undefined, true], 'sans build demandé : 200, pas de clé');
  for (const forme of ['../x', '1e3', '0xC', '12.0', '%2012']) egal(await sansCleMaisLu(r, forme), [200, undefined, true], `un build mal formé (${forme}) : 200, pas de clé`);
  const grand = mondeDiffusion();
  grand.messages[SALON] = [deWebhook('821', ['app-build999999999.apk'])];
  const rGrand = creerRouteur({ env: avecCle, recuperer: simulateur(grand), maintenant: () => 1_000_000, attendre: async () => {}, t: fr, lectureEnCache: false });
  egal(((await (await rGrand.traiter(await requete(SALON, 'U', '999999999'))).json()) as { cle?: string }).cle, await clePanneau(CLE_P, SALON, '999999999'), 'un build déposé à neuf chiffres : sa clé');
  // Le HMAC porte sur la chaîne reçue, sans normalisation : `00012` n'a pas la clé de `12`.
  const douze = mondeDiffusion();
  douze.messages[SALON] = [deWebhook('811', ['app-build12.apk'])];
  const r12 = creerRouteur({ env: avecCle, recuperer: simulateur(douze), maintenant: () => 1_000_000, attendre: async () => {}, t: fr, lectureEnCache: false });
  const cle00012 = ((await (await r12.traiter(await requete(SALON, 'U', '00012'))).json()) as { cle?: string }).cle;
  egal([cle00012, cle00012 !== await clePanneau(CLE_P, SALON, '12')], [createHmac('sha256', CLE_P).update(`panneau:${SALON}:00012`).digest('base64url'), true], 'un build à zéros en tête : la clé de la chaîne reçue, pas celle du nombre');

  // Qui n'a pas accès n'obtient pas la clé, même en demandant un build.
  egal([(await r.traiter(await requete(SALON, 'L', '15000'))).status, (await corps(SALON, 'L', '15000')).cle], [403, undefined], 'sans le rôle : refusé, aucune clé');

  // Sans CLE_PANNEAU configurée, la route ne rend jamais de clé.
  // Le même salon, avec un dépôt qui couvre le build : seul le secret manque.
  const deposeSansSecret = mondeDiffusion();
  deposeSansSecret.messages[SALON] = [deWebhook('801', ['app-0.8.0-build15000.apk'])];
  const sansCle = creerRouteur({ env: ENV, recuperer: simulateur(deposeSansSecret), maintenant: () => 1_000_000, attendre: async () => {}, t: fr, lectureEnCache: false });
  egal(await sansCleMaisLu(sansCle, '15000'), [200, undefined, true], 'sans le secret, aucune clé même pour un membre et un build déposé');
}
