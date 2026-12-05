// Les sièges publiés sur Discord, côté service (api/_source/service/siegeSalon.ts,
// routes `sieges`, `siege` et `publier-siege` de routeur.ts) : l'index tiré des
// messages du bot, la publication qui remplace une version moins complète, et
// les droits. Rejoué contre un Discord simulé ; données fabriquées.

import type { MessageDiscord } from '../api/_source/service/recoSalon';
import { creerRouteur, PAGE_RECOS } from '../api/_source/service/routeur';
import { COOKIE_ETAT, COOKIE_SESSION, sceller, type Cle, type Session } from '../api/_source/service/session';
import { lireSiege, publierSiege } from '../src/lib/discordClient';
import { entreesSieges, lireNomFichierSiege, meilleursSieges, messageSiege, nomFichierSiege, type EntreeSiege } from '../api/_source/service/siegeSalon';
import { fr } from '../src/i18n/fr';
import { completude, lireFichierSiege } from '../src/lib/siegePublie';
import { CDN, deposer, monde, S, simulateur, type Monde } from './discord-simule';
import { egal, ok, titre } from './outils';
import { fichierDeTest } from './siege-publie.test';

const SALON = '1006';
const message = (id: string, auteur: string, filename: string, url = `${CDN}${id}`): MessageDiscord => ({ id, timestamp: `t${id}`, author: { id: auteur }, attachments: [{ url, filename, size: 1 }] });

export function testDiscordSiegesIndex() {
  titre('Service Discord — sièges : l’index d’un salon');
  const c = { combats: 724, connus: 566, suivi: 32_137 };
  const nom = nomFichierSiege(70, 1_000.6, c);
  egal(nom, 'siege-70-1000-724-566-32137.json', 'le nom du fichier : le match, le début, la complétude');
  egal(lireNomFichierSiege(nom), { matchId: 70, debut: 1_000, completude: c }, 'relu tel quel');
  egal(nomFichierSiege(70, null, c).split('-')[2], '0', 'un début inconnu : 0');
  egal([lireNomFichierSiege('siege-70.json'), lireNomFichierSiege('recommandation.json'), lireNomFichierSiege('siege-70-1-2-3-4.json.exe')], [null, null, null], 'un autre nom : pas un siège');

  const messages = [
    message('9', 'B', 'siege-70-100-2-2-0.json'),
    message('8', 'U', 'siege-71-100-9-9-9.json'),
    message('7', 'B', 'siege-72-50-1-1-0.json', 'https://ailleurs.example/7'),
    message('6', 'B', 'recommandation-U.json'),
    message('5', 'B', 'siege-70-100-3-1-0.json'),
    message('4', 'B', 'siege-60-10-1-1-0.json'),
  ];
  const entrees = entreesSieges(messages, 'B');
  egal(entrees.map((e) => e.messageId), ['9', '5', '4'], 'seuls les fichiers de siège du bot, hébergés par Discord — ni ceux d’un membre, ni un autre fichier');
  egal(meilleursSieges(entrees).map((e) => [e.matchId, e.messageId]), [[70, '5'], [60, '4']], 'un siège par match, le plus complet (plus de combats), du plus récent au plus ancien');
  const egaux: EntreeSiege[] = entreesSieges([message('3', 'B', 'siege-70-1-2-2-0.json'), message('2', 'B', 'siege-70-1-2-2-0.json')], 'B');
  egal(meilleursSieges(egaux)[0].messageId, '3', 'à égalité : le plus récent publié');

  egal(messageSiege('U', false, 'fr'), 'Siège publié par <@U>', 'le message : qui a publié, par une mention');
  egal(messageSiege('U', true, 'en-US'), 'Siege completed by <@U>', 'un siège complété ; en anglais sur un serveur anglophone');
}

const CLE: Cle = new Uint8Array(32).fill(4);
const ORIGINE = 'https://sw-blacksmith.vercel.app';
const banc = (w: Monde) =>
  creerRouteur({ env: { clientId: 'client', clientSecret: 'secret', jetonBot: 'bot', cle: CLE }, recuperer: simulateur(w), maintenant: () => 1_000_000, attendre: async () => {}, t: fr, lectureEnCache: false });
const cookie = async (u: string) => `${COOKIE_SESSION}=${await sceller({ acces: 'a', renouvellement: 'r', expire: 1e12, fin: 1e12, utilisateur: { id: u, nom: 'Toto' } } satisfies Session, CLE)}`;
const requete = async (chemin: string, corps?: unknown, u = 'U') =>
  new Request(`${ORIGINE}/api/discord?chemin=${chemin}`, {
    method: corps === undefined ? 'GET' : 'POST',
    headers: { cookie: await cookie(u), ...(corps === undefined ? {} : { origin: ORIGINE }) },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
const mondeSieges = () => {
  const w = monde();
  w.salons.push({ id: SALON, name: 'blacksmith-siege-guilde', type: 0 });
  return w;
};
type Sieges = { serveurs: { id: string; salons: { id: string; nom: string; ecrire: boolean; sieges: EntreeSiege[] }[] }[] };

export async function testDiscordSiegesRoutes() {
  titre('Service Discord — sièges : publier, lire');
  const w = mondeSieges();
  const r = banc(w);
  const lire = async (u = 'U') => (await (await r.traiter(await requete('sieges', undefined, u))).json()) as Sieges;
  const publier = async (fichier: unknown, salon = SALON, u = 'U') => r.traiter(await requete('publier-siege', { salon, fichier }, u));

  egal((await lire()).serveurs.map((g) => [g.id, g.salons.map((c) => [c.id, c.ecrire, c.sieges.length])]), [[S, [[SALON, true, 0]]]], 'les salons blacksmith-siege… lisibles, vides — pas ceux des recommandations');

  // Une première version, partielle.
  const partiel = fichierDeTest(1);
  const p1 = await publier({ ...partiel, intrus: 'x' });
  const r1 = (await p1.json()) as { siege: EntreeSiege; remplaces: number; lien: string; salon: string };
  egal([p1.status, r1.remplaces, r1.salon, r1.siege.completude], [201, 0, 'blacksmith-siege-guilde', completude(partiel.siege)], 'publié : le siège, sa complétude, rien de remplacé');
  const poste = w.postes[0];
  egal([poste.nomFichier, poste.charge.content, poste.charge.allowed_mentions], [nomFichierSiege(70, partiel.siege.debut, completude(partiel.siege)), 'Siège publié par <@U>', { parse: [] }], 'le fichier nommé par le service ; qui a publié, sans notifier personne');
  ok(poste.charge.attachments[0].description?.includes('(U)') === true, 'la description du fichier dit quel membre a publié');
  ok(!poste.texte.includes('intrus') && lireFichierSiege(poste.texte) !== null, 'le fichier relu part, jamais le texte reçu : un champ inconnu n’est pas posté');

  // Pas plus complet : rien n'est posté.
  const p2 = await publier(partiel, SALON, 'U');
  egal([p2.status, ((await p2.json()) as { erreur: string }).erreur, w.postes.length], [409, 'moins-complet', 1], 'aussi complet que la version du salon : refusé, rien de posté');

  // Plus complet : il remplace l'ancien message.
  const complet = fichierDeTest(3);
  const p3 = await publier(complet);
  const r3 = (await p3.json()) as { siege: EntreeSiege; remplaces: number };
  egal([p3.status, r3.remplaces, w.supprimes], [201, 1, [r1.siege.messageId]], 'plus complet : posté, et l’ancien message supprimé');
  egal(w.postes[1].charge.content, 'Siège complété par <@U>', 'le message dit qu’il complète le siège');
  egal(w.messages[SALON].map((m) => m.id), [r3.siege.messageId], 'un seul message du bot pour ce siège');

  // Un autre siège, et un fichier déposé à la main : seul le premier compte.
  await publier(fichierDeTest(1, 80));
  deposer(w, SALON, '999', JSON.stringify(fichierDeTest(9, 90)), 'L', 'siege-90-1-9-9-9.json');
  const lu = (await lire()).serveurs[0].salons[0].sieges;
  egal(lu.map((e) => [e.matchId, e.completude.combats]), [[80, 1], [70, 3]], 'les sièges du salon, le plus complet de chacun (même début : le plus récent publié d’abord) ; un fichier déposé par un membre ne compte pas');

  // Le fichier d'un siège.
  const f = await r.traiter(await requete(`siege&salon=${SALON}&message=${r3.siege.messageId}`));
  egal([f.status, ((await f.json()) as { fichier: unknown }).fichier], [200, lireFichierSiege(JSON.stringify(complet))], 'le fichier du siège, relu');
  egal((await r.traiter(await requete(`siege&salon=${SALON}&message=999`))).status, 404, 'le fichier d’un membre : pas un siège');
  egal((await r.traiter(await requete(`siege&salon=${SALON}&message=${r1.siege.messageId}`))).status, 404, 'une version remplacée : partie');
  egal((await r.traiter(await requete(`siege&salon=1001&message=${r3.siege.messageId}`))).status, 403, 'pas un salon de sièges : refusé');
  egal((await r.traiter(await requete(`siege&salon=../1006&message=1`))).status, 400, 'un salon qui n’est pas un identifiant : refusé');

  // Les droits, et ce qui est refusé.
  egal((await lire('L')).serveurs[0].salons.map((c) => [c.id, c.ecrire]), [[SALON, false]], 'un membre qui lit sans écrire : il voit les sièges, sans pouvoir publier');
  egal((await publier(fichierDeTest(5), SALON, 'L')).status, 403, 'il ne publie pas');
  egal((await publier({ ...complet, version: 9 })).status, 400, 'un fichier invalide : refusé');
  egal((await publier(complet, '1001')).status, 403, 'dans un salon de recommandations : refusé');
  egal((await publier(complet, '../1006')).status, 400, 'un salon qui n’est pas un identifiant : refusé');

  // La connexion lancée depuis les statistiques y revient ; une page hors de la liste, non.
  const login = async (retour: string) => {
    const rep = await r.traiter(new Request(`${ORIGINE}/api/discord?chemin=login&retour=${encodeURIComponent(retour)}`));
    const etat = new URL(rep.headers.get('location') ?? '').searchParams.get('state') ?? '';
    const cookieEtat = (rep.headers.get('set-cookie') ?? '').split(';')[0];
    ok(cookieEtat.startsWith(`${COOKIE_ETAT}=`), 'le cookie d’état est posé');
    return (await r.traiter(new Request(`${ORIGINE}/api/discord?chemin=callback&code=c&state=${etat}`, { headers: { cookie: cookieEtat } }))).headers.get('location');
  };
  egal(await login('statistiques'), '/#/siege/statistiques', 'connecté depuis les statistiques : retour aux statistiques');
  egal(await login('constructor'), PAGE_RECOS, 'une page hors de la liste : la page Recommandations, comme avant');
  egal(await login('https://ailleurs.example'), PAGE_RECOS, 'jamais une adresse reçue');

  // L'index lit au-delà des 100 derniers messages.
  const plein = mondeSieges();
  deposer(plein, SALON, '1', '{}', 'B', 'siege-50-1-1-1-0.json');
  for (let i = 0; i < 150; i++) deposer(plein, SALON, String(1000 + i), 'texte', 'U', 'image.png');
  const loin = (await (await banc(plein).traiter(await requete('sieges'))).json()) as Sieges;
  egal(loin.serveurs[0].salons[0].sieges.map((e) => e.matchId), [50], 'un siège publié avant 150 autres messages : toujours trouvé');

  // Le client de la page : chaque réponse du service, lue.
  const repond = (statut: number, corps: unknown) => async () => new Response(JSON.stringify(corps), { status: statut });
  egal(await lireSiege(repond(200, { fichier: { ...complet, version: 9 } }), SALON, '1'), { ok: true, valeur: null }, 'client : un fichier qui n’a pas la forme attendue n’atteint pas la page');
  egal(await lireSiege(repond(404, { erreur: 'siege' }), SALON, '1'), { ok: true, valeur: null }, 'client : un siège parti — rien, sans erreur');
  egal(
    await Promise.all([
      publierSiege(repond(409, { erreur: 'moins-complet' }), SALON, complet),
      publierSiege(repond(503, { erreur: 'bot-sans-droit' }), SALON, complet),
      publierSiege(repond(401, {}), SALON, complet),
      publierSiege(repond(413, {}), SALON, complet),
    ]).then((rs) => rs.map((x) => x.type)),
    ['moins-complet', 'bot-sans-droit', 'non-connecte', 'invalide'],
    'client : déjà plus complet, le bot sans droit, la session échue, trop lourd'
  );
}
