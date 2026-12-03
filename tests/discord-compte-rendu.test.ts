// Le compte rendu de siège publié par le bot (api/_source/service/compteRendu.ts,
// imageAttaque.ts, routes `salons-ecriture` et `compte-rendu` de routeur.ts) :
// ce que le service accepte, les messages qu'il en fait, l'image d'une attaque,
// et les routes rejouées contre un Discord simulé. Données fabriquées.

import { PNG } from 'pngjs';
import { ENVOYER, HISTORIQUE, VOIR_LE_SALON } from '../api/_source/service/droits';
import { COMPOSANTS_V2, lireCompteRendu, LIMITES_MESSAGE, messagesCompteRendu, URL_PORTRAITS, type CompteRenduRecu } from '../api/_source/service/compteRendu';
import { composerAttaque, COTE, HAUTEUR, LARGEUR, lirePortrait } from '../api/_source/service/imageAttaque';
import { creerRouteur } from '../api/_source/service/routeur';
import { COOKIE_SESSION, sceller, type Cle, type Session } from '../api/_source/service/session';
import { fr } from '../src/i18n/fr';
import { bits, monde, S, simulateur, type Monde } from './discord-simule';
import { egal, ok, titre } from './outils';

const PORTRAIT = 'unit_icon_0010_2_1.png';
// Un portrait de 100 px tout rouge, comme ceux de SWARFARM (une centaine de pixels).
function portraitRouge(): Uint8Array {
  const p = new PNG({ width: 100, height: 100 });
  for (let i = 0; i < p.data.length; i += 4) p.data.set([255, 0, 0, 255], i);
  return new Uint8Array(PNG.sync.write(p));
}
const attaque = (note = '', portraits: (string | null)[] = [PORTRAIT, PORTRAIT, null]) => ({ attaque: portraits, defense: [null, PORTRAIT, PORTRAIT], note });
const cr = (attaques: ReturnType<typeof attaque>[], synthese = 'Bon siège') => ({ joueur: 'Moi_même', siege: 'lun. 17 nov. · contre Les Autres', synthese, attaques });

export function testDiscordCompteRenduMessages() {
  titre('Service Discord — compte rendu de siège : ce qui est accepté, les messages');
  const lu = lireCompteRendu(cr([attaque('  Belle victoire  ')]));
  egal(lu?.attaques[0].note, 'Belle victoire', 'accepté, les textes trimés');
  egal(lireCompteRendu({ ...cr([attaque()]), synthese: 'x'.repeat(2000) })?.synthese.length, 1500, 'une synthèse trop longue est coupée');
  egal(
    [
      lireCompteRendu(cr([attaque('', ['../secret.png', null, null])])),
      lireCompteRendu(cr([attaque('', ['https://ailleurs.example/x.png', null, null])])),
      lireCompteRendu(cr([{ ...attaque(), attaque: [PORTRAIT, PORTRAIT] }])),
      lireCompteRendu(cr(Array.from({ length: 21 }, () => attaque()))),
      lireCompteRendu({ ...cr([attaque()]), joueur: '' }),
      lireCompteRendu(cr([], '')),
      lireCompteRendu('texte'),
    ],
    [null, null, null, null, null, null, null],
    'refusés : un portrait qui n’est pas un nom de fichier SWARFARM, une équipe qui n’a pas trois places, plus de 20 attaques, sans joueur, vide, pas un objet'
  );

  const un = messagesCompteRendu(lu as CompteRenduRecu, 'U', 'fr');
  egal(un.length, 1, 'une attaque : un message');
  egal(un[0].composants.map((c) => c.type), [10, 10, 14, 12, 10], 'l’en-tête, la synthèse, un blanc, puis l’image de l’attaque et sa note dessous — sans blanc final');
  const tete = String(un[0].composants[0].content);
  ok(tete.startsWith('**Compte rendu de Moi\\_même**') && tete.includes('Publié par <@U>'), `l’en-tête : le joueur (sa mise en forme neutralisée), et le membre qui publie, mentionné (${tete})`);
  egal((un[0].composants[3] as { items: { media: { url: string } }[] }).items[0].media.url, 'attachment://attaque-1.png', 'l’image, jointe au message');
  ok(String(messagesCompteRendu(lu as CompteRenduRecu, 'U', 'en-US')[0].composants[0].content).startsWith('**Siege report for'), 'serveur anglophone : en anglais');
  const sansNote = messagesCompteRendu(lireCompteRendu(cr([attaque(), attaque()], ''))!, 'U', 'fr');
  egal(sansNote[0].composants.map((c) => c.type), [10, 12, 14, 12], 'sans synthèse ni note : les images seules, un blanc entre deux attaques');

  // Les dix attaques d'un siège, notées : un seul message.
  egal(messagesCompteRendu(lireCompteRendu(cr(Array.from({ length: 10 }, () => attaque('note'))))!, 'U', 'fr').length, 1, 'dix attaques notées et une synthèse : un message');
  // Au-delà des limites de Discord : plusieurs messages, chacun avec son en-tête.
  const douze = messagesCompteRendu(lireCompteRendu(cr(Array.from({ length: 12 }, () => attaque('note'))))!, 'U', 'fr');
  egal(douze.map((m) => m.attaques.length), [LIMITES_MESSAGE.fichiers, 2], `douze attaques : ${LIMITES_MESSAGE.fichiers} images au plus par message`);
  ok(String(douze[1].composants[0].content).includes('(2/2)'), 'chaque message dit sa place');
  const longues = messagesCompteRendu(lireCompteRendu(cr(Array.from({ length: 6 }, () => attaque('x'.repeat(1000)))))!, 'U', 'fr');
  ok(
    longues.length === 2 && longues.every((m) => m.composants.reduce((n, c) => n + String(c.content ?? '').length, 0) <= LIMITES_MESSAGE.texte),
    `six notes de 1 000 caractères : deux messages, chacun sous ${LIMITES_MESSAGE.texte} caractères`
  );
  egal(longues.flatMap((m) => m.attaques), [0, 1, 2, 3, 4, 5], 'les attaques gardent leur ordre d’un message à l’autre');

  // L'image : trois attaquants à gauche, trois défenseurs à droite, un inconnu en gris.
  const rouge = lirePortrait(portraitRouge());
  const image = PNG.sync.read(composerAttaque([rouge, null, rouge], [rouge, rouge, rouge]));
  const pixel = (x: number, y: number) => [...image.data.subarray((y * LARGEUR + x) * 4, (y * LARGEUR + x) * 4 + 4)];
  egal([image.width, image.height], [LARGEUR, HAUTEUR], `une image de ${LARGEUR} × ${HAUTEUR}`);
  egal(pixel(6 + COTE / 2, 6 + COTE / 2), [255, 0, 0, 255], 'le premier attaquant, son portrait');
  egal(pixel(6 + COTE + 6 + COTE / 2, 6 + COTE / 2), [0x6b, 0x70, 0x78, 255], 'un monstre inconnu : une case grise');
  egal(pixel(0, 0)[3], 0, 'fond transparent, sur le thème du lecteur');
  egal(lirePortrait(new Uint8Array([1, 2, 3])), null, 'un portrait illisible : un inconnu');
}

const CLE: Cle = new Uint8Array(32).fill(4);
const ORIGINE = 'https://sw-blacksmith.vercel.app';
const banc = (w: Monde) =>
  creerRouteur({ env: { clientId: 'client', clientSecret: 'secret', jetonBot: 'bot', cle: CLE }, recuperer: simulateur(w), maintenant: () => 1_000_000, attendre: async () => {}, t: fr, lectureEnCache: false });
const cookie = async (u = 'U') => `${COOKIE_SESSION}=${await sceller({ acces: 'a', renouvellement: 'r', expire: 1e12, fin: 1e12, utilisateur: { id: u, nom: 'Toto' } } satisfies Session, CLE)}`;
const requete = async (chemin: string, corps?: unknown, u = 'U') =>
  new Request(`${ORIGINE}/api/discord?chemin=${chemin}`, {
    method: corps === undefined ? 'GET' : 'POST',
    headers: { cookie: await cookie(u), ...(corps === undefined ? {} : { origin: ORIGINE }) },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });

export async function testDiscordCompteRenduRoutes() {
  titre('Service Discord — compte rendu de siège : salons où écrire, publication');
  const w = monde();
  w.salons.push({ id: '1005', name: 'vocal', type: 2 });
  w.salons[1].position = -1; // « general » avant les salons de recommandations
  w.images = { [URL_PORTRAITS + PORTRAIT]: portraitRouge() };
  const r = banc(w);

  type Serveurs = { serveurs: { id: string; salons: { id: string; nom: string }[] }[] };
  const ecrire = (await (await r.traiter(await requete('salons-ecriture'))).json()) as Serveurs;
  egal(ecrire.serveurs.map((g) => [g.id, g.salons.map((c) => c.id)]), [[S, ['1002', '1001']]],
    'tout salon de texte où le membre et le bot écrivent, dans l’ordre du serveur — ni un salon caché, ni un salon vocal');
  egal(((await (await r.traiter(await requete('salons-ecriture', undefined, 'L'))).json()) as Serveurs).serveurs, [], 'un membre qui n’écrit nulle part : aucun salon');

  const corps = { salon: '1002', compteRendu: cr([attaque('Belle victoire'), attaque('', [PORTRAIT, null, null])]) };
  const rep = await r.traiter(await requete('compte-rendu', corps));
  const publie = (await rep.json()) as { messages: string[]; lien: string; salon: string };
  egal([rep.status, publie.messages.length, publie.salon], [201, 1, 'general'], 'publié : un message, dans le salon choisi');
  egal(publie.lien, `https://discord.com/channels/${S}/1002/${publie.messages[0]}`, 'le lien du message');
  const poste = w.composants?.[0];
  egal([poste?.salon, poste?.charge.flags, poste?.charge.allowed_mentions], ['1002', COMPOSANTS_V2, { parse: [] }], 'un message de composants, sans notifier personne');
  egal(poste?.charge.attachments.map((a) => a.filename), ['attaque-1.png', 'attaque-2.png'], 'une image par attaque, jointe');
  const image = PNG.sync.read(Buffer.from(poste!.images['attaque-1.png']));
  egal([image.width, image.height], [LARGEUR, HAUTEUR], 'l’image composée par le service');
  egal(w.appels.filter((a) => a.includes('swarfarm.com')).length, 1, 'un portrait SWARFARM n’est cherché qu’une fois');

  egal((await r.traiter(await requete('compte-rendu', { ...corps, compteRendu: cr([attaque('', ['../x.png', null, null])]) }))).status, 400, 'un portrait d’ailleurs : refusé');
  egal((await r.traiter(await requete('compte-rendu', { ...corps, salon: '../1002' }))).status, 400, 'un salon qui n’est pas un identifiant : refusé');
  egal((await r.traiter(await requete('compte-rendu', { ...corps, salon: '1005' }))).status, 403, 'un salon vocal : refusé');
  egal((await r.traiter(await requete('compte-rendu', corps, 'L'))).status, 403, 'un membre qui ne peut pas écrire dans le salon : refusé');

  // Le bot peut écrire, pas joindre de fichiers : il ne peut pas poster d'image.
  const sansFichiers = monde();
  sansFichiers.roles.push({ id: 'bot', permissions: bits(ENVOYER, VOIR_LE_SALON, HISTORIQUE) });
  sansFichiers.membres.B.roles = ['bot'];
  const b = await banc(sansFichiers).traiter(await requete('compte-rendu', corps));
  egal([b.status, ((await b.json()) as { erreur: string }).erreur], [503, 'bot-sans-droit'], 'le bot sans le droit de joindre des fichiers : dit comme tel');
}
