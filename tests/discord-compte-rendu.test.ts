// Le compte rendu de siège publié par le bot (api/_source/service/compteRendu.ts,
// routes `salons-ecriture` et `compte-rendu` de routeur.ts) : ce que le service
// accepte, l'encadré qu'il en fait — la mise en page de `/speedtune` —, et les
// routes rejouées contre un Discord simulé. Données fabriquées.

import { EMOJIS_EXTERNES, ENVOYER, HISTORIQUE, INTEGRER, VOIR_LE_SALON } from '../api/_source/service/droits';
import { encadresCompteRendu, lireCompteRendu, LIMITES, URL_ICONE_APP, type CompteRenduRecu } from '../api/_source/service/compteRendu';
import { creerRouteur } from '../api/_source/service/routeur';
import { COOKIE_SESSION, sceller, type Cle, type Session } from '../api/_source/service/session';
import { fr } from '../src/i18n/fr';
import type { Monster } from '../src/types';
import { bits, monde, S, simulateur, type Monde } from './discord-simule';
import { egal, ok, titre } from './outils';

const attaque = (note = '', victoire: boolean | null = true, ids: (number | null)[] = [11, 12, 13]) => ({ attaque: ids, defense: [21, 22, 23], victoire, note });
const cr = (attaques: (ReturnType<typeof attaque> & { conseil?: unknown })[], synthese = 'Bon siège') => ({ joueur: 'Moi_même', siege: 'lun. 17 nov. · contre Les Autres', synthese, attaques });
const emoji = (id: number | null) => (id === null ? '?' : `<:m${id}:9${id}>`);

export function testDiscordCompteRenduMessages() {
  titre('Service Discord — compte rendu de siège : ce qui est accepté, l’encadré');
  const lu = lireCompteRendu(cr([attaque('  Belle victoire  '), attaque('', false, [11, null, 13])]));
  egal(lu?.attaques.map((a) => [a.note, a.victoire]), [['Belle victoire', true], ['', false]], 'accepté, les textes trimés, le résultat gardé');
  egal(lireCompteRendu({ ...cr([attaque()]), synthese: 'x'.repeat(2000) })?.synthese.length, 1500, 'une synthèse trop longue est coupée');
  egal(
    [
      lireCompteRendu(cr([attaque('', true, ['14105' as unknown as number, null, null])])),
      lireCompteRendu(cr([attaque('', true, [-1, null, null])])),
      lireCompteRendu(cr([attaque('', true, [11, 12])])),
      lireCompteRendu(cr([{ ...attaque(), victoire: 'oui' as unknown as boolean }])),
      lireCompteRendu(cr(Array.from({ length: 21 }, () => attaque()))),
      lireCompteRendu({ ...cr([attaque()]), joueur: '' }),
      lireCompteRendu(cr([], '')),
      lireCompteRendu('texte'),
    ],
    [null, null, null, null, null, null, null, null],
    'refusés : un monstre qui n’est pas un numéro, une équipe qui n’a pas trois places, un résultat illisible, plus de 20 attaques, sans joueur, vide, pas un objet'
  );

  const [e] = encadresCompteRendu(lu as CompteRenduRecu, 'U', 'fr', emoji);
  ok(e.title === 'Compte rendu de siège · Moi\\_même' && e.thumbnail.url === URL_ICONE_APP, `un encadré comme /speedtune : le titre (le nom du joueur sans mise en forme), l’icône de l’app (${e.title})`);
  ok(e.description.includes('Publié par <@U>') && e.description.endsWith('Bon siège'), 'en tête, le siège et le membre qui publie, mentionné ; puis la synthèse');
  egal(e.fields.map((f) => f.name), ['Attaque 1 · ✅ Victoire', 'Attaque 2 · ❌ Défaite'], 'une attaque par champ, avec son résultat');
  egal(e.fields[0].value, '<:m11:911> <:m12:912> <:m13:913>  ⚔️  <:m21:921> <:m22:922> <:m23:923>\nBelle victoire', 'les icônes des deux équipes sur une ligne, la note dessous');
  egal(e.fields[1].value.split('  ⚔️  ')[0], '<:m11:911>, ?, <:m13:913>', 'un monstre inconnu : « ? »');
  const sansEmoji = encadresCompteRendu(lu as CompteRenduRecu, 'U', 'fr', (id) => (id === null ? '?' : `Monstre ${id}`))[0];
  egal(sansEmoji.fields[0].value.split('\n')[0], 'Monstre 11, Monstre 12, Monstre 13  ⚔️  Monstre 21, Monstre 22, Monstre 23', 'sans émojis : les noms');
  ok(encadresCompteRendu(lu as CompteRenduRecu, 'U', 'en-US', emoji)[0].fields[0].name === 'Attack 1 · ✅ Win', 'serveur anglophone : en anglais');

  // Les dix attaques d'un siège, notées : un seul message.
  egal(encadresCompteRendu(lireCompteRendu(cr(Array.from({ length: 10 }, () => attaque('Une note de quelques lignes.'))))!, 'U', 'fr', emoji).length, 1, 'dix attaques notées et une synthèse : un message');
  // Au-delà des limites de Discord : plusieurs messages, chacun avec son en-tête.
  const longues = encadresCompteRendu(lireCompteRendu(cr(Array.from({ length: 10 }, () => attaque('x'.repeat(1000)))))!, 'U', 'fr', emoji);
  const poids = (x: (typeof longues)[number]) => x.title.length + x.description.length + x.fields.reduce((n, f) => n + f.name.length + f.value.length, 0);
  ok(longues.length > 1 && longues.every((x) => poids(x) <= LIMITES.encadre && x.fields.every((f) => f.value.length <= LIMITES.valeur)), `dix notes de 1 000 caractères : ${longues.length} messages, chacun sous les limites de Discord`);
  ok(longues[1].title.endsWith(`(2/${longues.length})`) && longues[1].description.includes('<@U>'), 'chaque message dit sa place et qui l’a publié');
  egal(longues.flatMap((x) => x.fields.filter((f) => f.name !== '​').map((f) => f.name)), Array.from({ length: 10 }, (_, i) => `Attaque ${i + 1} · ✅ Victoire`), 'les attaques gardent leur ordre d’un message à l’autre');

  // L'équipe conseillée : sous la note, ses icônes, sans ses places vides.
  const conseillee = lireCompteRendu(cr([{ ...attaque('Ratée de peu', false), conseil: [31, null, 33] }, attaque(), { ...attaque(), conseil: null }]));
  egal(conseillee?.attaques.map((a) => a.conseil), [[31, null, 33], null, null], 'le conseil lu ; absent (une page d’avant) ou nul : aucun');
  egal(lireCompteRendu(cr([{ ...attaque(), conseil: [null, null, null] }]))?.attaques[0].conseil, null, 'trois places vides : pas un conseil');
  egal(
    [lireCompteRendu(cr([{ ...attaque(), conseil: [31, 32] }])), lireCompteRendu(cr([{ ...attaque(), conseil: ['31', null, null] }])), lireCompteRendu(cr([{ ...attaque(), conseil: 'Lushen' }]))],
    [null, null, null],
    'refusés : un conseil qui n’a pas trois places, un monstre qui n’est pas un numéro, un conseil qui n’est pas une équipe'
  );
  const [k] = encadresCompteRendu(conseillee as CompteRenduRecu, 'U', 'fr', emoji);
  egal(k.fields[0].value.split('\n').slice(1), ['Ratée de peu', '💡 Conseil : <:m31:931> <:m33:933>'], 'la note, puis le conseil et ses icônes');
  ok(!k.fields[1].value.includes('💡'), 'une attaque sans conseil : aucune ligne de conseil');
  ok(encadresCompteRendu(conseillee as CompteRenduRecu, 'U', 'en', emoji)[0].fields[0].value.endsWith('💡 Suggested team: <:m31:931> <:m33:933>'), 'serveur anglophone : en anglais');
  // Une note de 1 000 caractères : le conseil suit sa fin, sous les limites.
  const longue = encadresCompteRendu(lireCompteRendu(cr([{ ...attaque('x'.repeat(1000)), conseil: [31, 32, 33] }]))!, 'U', 'fr', emoji)[0];
  ok(longue.fields.every((f) => f.value.length <= LIMITES.valeur) && longue.fields[longue.fields.length - 1].value.endsWith('💡 Conseil : <:m31:931> <:m32:932> <:m33:933>'), 'une note longue : le conseil après sa fin, chaque champ sous la limite');
}

const CLE: Cle = new Uint8Array(32).fill(4);
const ORIGINE = 'https://sw-blacksmith.vercel.app';
const MONSTRES: Record<number, Monster> = Object.fromEntries([11, 12, 13, 21, 22, 23].map((id) => [id, { com2usId: id, name: `Monstre ${id}` } as Monster]));
const banc = (w: Monde, demandes: number[][] = []) =>
  creerRouteur({
    env: { clientId: 'client', clientSecret: 'secret', jetonBot: 'bot', cle: CLE }, recuperer: simulateur(w), maintenant: () => 1_000_000, attendre: async () => {}, t: fr, lectureEnCache: false,
    monstre: (id) => MONSTRES[id] ?? null,
    emojis: async (ms) => {
      demandes.push(ms.map((m) => m.com2usId!));
      return new Map(ms.map((m) => [m.com2usId!, emoji(m.com2usId!)]));
    },
  });
const cookie = async (u = 'U') => `${COOKIE_SESSION}=${await sceller({ acces: 'a', renouvellement: 'r', expire: 1e12, fin: 1e12, utilisateur: { id: u, nom: 'Toto' } } satisfies Session, CLE)}`;
const requete = async (chemin: string, corps?: unknown, u = 'U') =>
  new Request(`${ORIGINE}/api/discord?chemin=${chemin}`, {
    method: corps === undefined ? 'GET' : 'POST',
    headers: { cookie: await cookie(u), ...(corps === undefined ? {} : { origin: ORIGINE }) },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
// Un monde où le bot a, dans chaque salon, ce que demande un compte rendu.
const mondeCompteRendu = (droitsBot = bits(VOIR_LE_SALON, HISTORIQUE, ENVOYER, INTEGRER, EMOJIS_EXTERNES)) => {
  const w = monde();
  w.roles.push({ id: 'bot', permissions: droitsBot });
  w.membres.B.roles = ['bot'];
  return w;
};

export async function testDiscordCompteRenduRoutes() {
  titre('Service Discord — compte rendu de siège : salons où écrire, publication');
  const w = mondeCompteRendu();
  w.salons.push({ id: '1005', name: 'vocal', type: 2 });
  w.salons[1].position = -1; // « general » avant les salons de recommandations
  const demandes: number[][] = [];
  const r = banc(w, demandes);

  type Serveurs = { serveurs: { id: string; salons: { id: string; nom: string }[] }[] };
  const ecrire = (await (await r.traiter(await requete('salons-ecriture'))).json()) as Serveurs;
  egal(ecrire.serveurs.map((g) => [g.id, g.salons.map((c) => c.id)]), [[S, ['1002', '1001']]],
    'tout salon de texte où le membre et le bot écrivent, dans l’ordre du serveur — ni un salon caché, ni un salon vocal');
  egal(((await (await r.traiter(await requete('salons-ecriture', undefined, 'L'))).json()) as Serveurs).serveurs, [], 'un membre qui n’écrit nulle part : aucun salon');

  // Les catégories Discord : chaque salon porte le nom et l'identifiant de la sienne, et l'ordre
  // est celui du serveur — les salons sans catégorie d'abord.
  const rangee = mondeCompteRendu();
  rangee.salons.push({ id: '1010', name: 'Guerre de guilde', type: 4, position: 0 });
  rangee.salons[0].parent_id = '1010';
  type Ranges = { serveurs: { salons: { id: string; categorie: string | null; categorieId: string | null }[] }[] };
  const rangeeEcriture = (await (await banc(rangee).traiter(await requete('salons-ecriture'))).json()) as Ranges;
  egal(rangeeEcriture.serveurs[0]?.salons.map((c) => [c.id, c.categorie, c.categorieId]), [['1002', null, null], ['1001', 'Guerre de guilde', '1010']],
    'salons où écrire : la catégorie de chacun, ceux sans catégorie d’abord ; la catégorie elle-même n’est pas un salon');
  const rangeeSources = (await (await banc(rangee).traiter(await requete('sources'))).json()) as Ranges;
  egal(rangeeSources.serveurs[0]?.salons.map((c) => [c.id, c.categorie, c.categorieId]), [['1001', 'Guerre de guilde', '1010']], 'salons de recommandations : la catégorie aussi');

  const corps = { salon: '1002', compteRendu: cr([attaque('Belle victoire'), attaque('', false, [11, null, 99])]) };
  const rep = await r.traiter(await requete('compte-rendu', corps));
  const publie = (await rep.json()) as { messages: string[]; lien: string; salon: string };
  egal([rep.status, publie.messages.length, publie.salon], [201, 1, 'general'], 'publié : un message, dans le salon choisi');
  egal(publie.lien, `https://discord.com/channels/${S}/1002/${publie.messages[0]}`, 'le lien du message');
  const poste = w.encadres?.[0];
  egal([poste?.salon, poste?.charge.embeds.length, poste?.charge.allowed_mentions], ['1002', 1, { parse: [] }], 'un encadré, sans notifier personne');
  egal(poste?.charge.embeds[0].fields[1].value, '<:m11:911>, ?, #99  ⚔️  <:m21:921> <:m22:922> <:m23:923>', 'les icônes des monstres connus du service ; un inconnu « ? », un monstre hors des données par son numéro');
  egal(demandes, [[11, 12, 13, 21, 22, 23]], 'les émojis des monstres des données, une fois chacun');

  // Les monstres conseillés : leurs émojis aussi, tirés des données du service.
  demandes.length = 0;
  const avecConseil = { salon: '1002', compteRendu: cr([{ ...attaque('Ratée', false), conseil: [21, null, 13] }]) };
  egal((await r.traiter(await requete('compte-rendu', avecConseil))).status, 201, 'publié avec un conseil');
  egal(w.encadres?.[w.encadres.length - 1].charge.embeds[0].fields[0].value.split('\n')[2], '💡 Conseil : <:m21:921> <:m13:913>', 'le conseil sous la note, en icônes');
  egal(demandes, [[11, 12, 13, 21, 22, 23]], 'les monstres conseillés déjà parmi les équipes : pas d’émoji demandé deux fois');

  egal((await r.traiter(await requete('compte-rendu', { ...corps, compteRendu: cr([attaque('', true, [0, null, null])]) }))).status, 400, 'un monstre qui n’en est pas un : refusé');
  egal((await r.traiter(await requete('compte-rendu', { ...corps, salon: '../1002' }))).status, 400, 'un salon qui n’est pas un identifiant : refusé');
  egal((await r.traiter(await requete('compte-rendu', { ...corps, salon: '1005' }))).status, 403, 'un salon vocal : refusé');
  egal((await r.traiter(await requete('compte-rendu', corps, 'L'))).status, 403, 'un membre qui ne peut pas écrire dans le salon : refusé');

  // Le bot sans « Utiliser des émojis externes » : les monstres par leur nom.
  const sansEmojis = mondeCompteRendu(bits(VOIR_LE_SALON, HISTORIQUE, ENVOYER, INTEGRER));
  await banc(sansEmojis).traiter(await requete('compte-rendu', corps));
  ok(sansEmojis.encadres?.[0].charge.embeds[0].fields[0].value.startsWith('Monstre 11, Monstre 12, Monstre 13') === true, 'le bot sans émojis d’ailleurs : les noms des monstres');
  // Le bot sans « Intégrer des liens » : Discord n'afficherait pas l'encadré.
  const sansLiens = mondeCompteRendu(bits(VOIR_LE_SALON, HISTORIQUE, ENVOYER));
  const b = await banc(sansLiens).traiter(await requete('compte-rendu', corps));
  egal([b.status, ((await b.json()) as { erreur: string }).erreur], [503, 'bot-sans-droit'], 'le bot sans le droit d’intégrer des liens : dit comme tel');
  egal(((await (await banc(sansLiens).traiter(await requete('salons-ecriture'))).json()) as Serveurs).serveurs, [], '… et ces salons ne sont pas proposés');
}
