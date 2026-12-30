// Le travail gardé de chaque compte (application de bureau) : bureau/travaux.ts,
// la demande de changement et les sessions par compte (bureau/sessionPur.ts),
// la pose avant le premier rendu (src/lib/chargementSession.ts), et la reprise
// des données d'avant cette fonction.
// Voir docs/02-app/transverse/feat-travail-par-compte.md.

import 'fake-indexeddb/auto';
import { indexedDB } from 'fake-indexeddb';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { travauxParCompte } from '../bureau/travaux';
import { FORMAT_FICHIER_SESSION, lireDemandeCompte, lireSessionRetenue, lireSessionsParCompte } from '../bureau/sessionPur';
import { changerDeSuivi, lireReglage, RIEN_LU } from '../bureau/swexPur';
import { setPersistence, lireTravail, saveLocal, viderMiroir } from '../src/hooks/usePersistence';
import { amorcerMemoire, photographierMemoire, reinitialiserSticky } from '../src/hooks/useStickyState';
import { ACCOUNT_SCHEMA, clearAccount, loadAccount, saveAccount, type StoredAccount } from '../src/lib/accountStore';
import { appliquerSession, appliquerTravailDuCompte, sessionChargee } from '../src/lib/chargementSession';
import { creerEquipe, type EquipeEnregistree } from '../src/lib/equipesEnregistrees';
import { chargerEquipes, enregistrerEquipes, viderEquipes } from '../src/lib/equipesStore';
import { runesUtiliseesVides } from '../src/lib/importAccount';
import { CLES_COMMUNES, CLES_COMPTE, CLES_SESSION, composerSession, ecrireSession, lireSession, type Session } from '../src/lib/session';
import { monstreEx } from './equipes-enregistrees.test';
import { egal, faussLocalStorage, ok, titre } from './outils';

const T0 = new Date(0);
const RTA = 'swblacksmith-rta-v1';
const THEME = 'swblacksmith-theme-v1';
const RECOS = 'swblacksmith-siege-recos-v1';

const equipe = (id: string): EquipeEnregistree => ({
  ...creerEquipe(id, 'arene/offense', `Équipe ${id}`, T0),
  monstres: [monstreEx('a', 1, 11), monstreEx('b', 2, 12)],
  leader: 'a',
});

const compteDe = (nom: string, wizardId: number): StoredAccount => ({
  schema: ACCOUNT_SCHEMA,
  savedAt: 1,
  exportedAt: 2,
  wizardName: nom,
  wizardId,
  box: [],
  runes: [],
  artifacts: [],
  relics: [],
  crafts: [],
  usedRuneIds: runesUtiliseesVides(),
  relicUsageById: {},
  runeMarkerLabels: {},
});

// Une valeur par clé de compte, propre au compte `qui`.
const travailDe = (qui: string) => Object.fromEntries(CLES_COMPTE.map((cle) => [cle, JSON.stringify({ de: qui, cle })]));
const communs = { [THEME]: 'dark', [RECOS]: '[]' };

// Ce que la page relancée aurait en mémoire : rien.
const redemarrer = () => {
  viderMiroir();
  reinitialiserSticky('');
};

const lesEquipes = async () => (await chargerEquipes())?.equipes.map((e) => e.id).sort();

// La session de la page telle qu'elle est, comme App.tsx la compose au départ.
const photographier = async (): Promise<Session> =>
  composerSession({
    maintenant: T0,
    versionApp: 'test',
    stockage: Object.fromEntries(CLES_SESSION.map((cle) => [cle, lireTravail(cle)])),
    compte: await loadAccount(),
    equipes: (await chargerEquipes())?.equipes ?? [],
    memoire: photographierMemoire(),
    optimizer: sessionChargee()?.optimizer ?? null,
  });

async function avecDossier(f: (dossier: string, racine: string) => Promise<void>) {
  const racine = mkdtempSync(join(tmpdir(), 'swb-travaux-'));
  try {
    await f(join(racine, 'comptes'), racine);
  } finally {
    rmSync(racine, { recursive: true, force: true });
  }
}

async function testTravaux() {
  titre('travail par compte · le rangement, conservation acceptée');
  await avecDossier(async (dossier) => {
    const t = travauxParCompte(dossier);
    await t.conserver(true);
    egal(t.lire('1'), null, 'un compte jamais rangé : rien');
    await t.ranger('1', 'travail de 1');
    await t.ranger('2', 'travail de 2');
    egal([t.lire('1'), t.lire('2')], ['travail de 1', 'travail de 2'], 'deux comptes : chacun le sien');
    egal(readdirSync(dossier).sort(), ['1.json', '2.json'], 'un fichier par compte, sans temporaire');
    egal(travauxParCompte(dossier).lire('1'), 'travail de 1', 'relu à l’ouverture suivante');
    t.oublier();
    ok(!existsSync(dossier) && t.lire('1') === null && t.lire('2') === null, '« Tout supprimer » : ni disque ni mémoire');
  });

  titre('travail par compte · conservation refusée dès l’ouverture');
  await avecDossier(async (dossier) => {
    mkdirSync(dossier);
    writeFileSync(join(dossier, '1.json'), 'reste d’une ouverture précédente');
    const t = travauxParCompte(dossier);
    await t.ranger('2', 'avant la réponse de la page');
    ok(!existsSync(join(dossier, '2.json')), 'avant la réponse de la page : rien ne s’écrit');
    await t.conserver(false);
    ok(!existsSync(dossier), 'refusée : le dossier est effacé');
    egal([t.lire('1'), t.lire('2')], [null, 'avant la réponse de la page'], 'l’app démarre sans l’ancien, garde ce qui vient d’elle');
    await t.ranger('3', 'en mémoire');
    ok(!existsSync(dossier) && t.lire('3') === 'en mémoire', 'rangé ensuite : en mémoire seulement');
    t.oublier();
    egal(t.lire('3'), null, '… et « Tout supprimer » l’oublie');
  });

  titre('travail par compte · conservation changée en cours d’usage');
  await avecDossier(async (dossier) => {
    const t = travauxParCompte(dossier);
    await t.conserver(true);
    await t.ranger('1', 'un');
    await t.ranger('2', 'deux');
    await t.conserver(false);
    ok(!existsSync(dossier), 'refusée : le disque s’efface');
    egal([t.lire('1'), t.lire('2')], ['un', 'deux'], '… et le travail passe en mémoire');
    await t.ranger('1', 'un, plus récent');
    await t.conserver(true);
    egal(readFileSync(join(dossier, '1.json'), 'utf8'), 'un, plus récent', 'acceptée ensuite : la mémoire s’écrit');
    egal(readFileSync(join(dossier, '2.json'), 'utf8'), 'deux', '… chaque compte');
  });

  titre('travail par compte · écriture impossible');
  await avecDossier(async (dossier) => {
    const t = travauxParCompte(dossier);
    await t.conserver(true);
    writeFileSync(dossier, 'un fichier à la place du dossier');
    let rejete = false;
    await t.ranger('1', 'un').catch(() => (rejete = true));
    ok(rejete, '`ranger` rejette : l’appelant ne change pas de compte');
  });

  // Disque refusé au moment d'accepter, puis redevenu disponible.
  await avecDossier(async (dossier) => {
    const t = travauxParCompte(dossier);
    await t.ranger('1', 'ancien travail');
    writeFileSync(dossier, 'un fichier à la place du dossier');
    await t.conserver(true).catch(() => {});
    rmSync(dossier);
    await t.ranger('1', 'travail récent');
    egal(t.lire('1'), 'travail récent', 'après une écriture ratée, le rangement suivant prime sur la copie en mémoire');
  });
}

function testDemandes() {
  titre('travail par compte · la demande de la page, relue avec méfiance');
  const texte = JSON.stringify({ format: FORMAT_FICHIER_SESSION });
  const bonne = { depart: { id: '1', texte }, vers: { id: '2', nom: 'Testeur' }, fichier: 'Testeur-2.json', importe: null, communs: '{}' };
  egal(lireDemandeCompte(bonne), bonne, 'une demande valide : reprise telle quelle');
  egal(lireDemandeCompte({ ...bonne, depart: null })?.depart, null, 'rien à ranger : acceptée');
  for (const [demande, pourquoi] of [
    [null, 'rien'],
    [{ ...bonne, vers: { id: 'abc' } }, 'identifiant choisi non numérique'],
    [{ ...bonne, vers: { id: '../x' } }, 'identifiant choisi avec un chemin'],
    [{ ...bonne, vers: { id: 2 } }, 'identifiant qui n’est pas un texte'],
    [{ ...bonne, depart: { id: '../x', texte } }, 'identifiant quitté avec un chemin'],
    [{ ...bonne, depart: { id: '1', texte: '{"format":"autre"}' } }, 'départ qui n’est pas une session'],
    [{ ...bonne, depart: { id: '1' } }, 'départ sans texte'],
    [{ vers: bonne.vers }, 'départ absent, qui n’est pas « null »'],
  ] as const) egal(lireDemandeCompte(demande), null, `refusée : ${pourquoi}`);

  const session = join(tmpdir(), 'ma-session.json');
  egal(
    lireSessionsParCompte({ parCompte: { 1: session, 2: 'relatif.json', 3: join(tmpdir(), 'notes.txt'), '../x': session, 4: 12 } }),
    { 1: session },
    'les sessions par compte : les entrées valides gardées, les abîmées écartées'
  );
  egal([lireSessionsParCompte(null), lireSessionsParCompte({ parCompte: 'abîmé' })], [{}, {}], 'réglage abîmé : aucune');
}

async function testPose() {
  (globalThis as { indexedDB?: unknown }).indexedDB = indexedDB;
  for (const conserve of [true, false]) {
    const regime = conserve ? 'conservation acceptée' : 'conservation refusée';
    titre(`travail par compte · le travail d’un compte posé — ${regime}`);
    faussLocalStorage();
    redemarrer();
    setPersistence(conserve);
    for (const [cle, v] of Object.entries(travailDe('A'))) saveLocal(cle, v);
    // Comme leurs hooks : le réglage écrit tel quel, les recos par `saveLocal`.
    localStorage.setItem(THEME, communs[THEME]);
    saveLocal(RECOS, communs[RECOS]);
    if (conserve) {
      await saveAccount(compteDe('A', 1));
      await viderEquipes();
      await enregistrerEquipes([equipe('a1')]);
    }
    // La session de B porte, à tort, d'autres réglages : ils ne doivent pas s'appliquer.
    const deB = composerSession({
      maintenant: T0,
      versionApp: 'test',
      stockage: { ...travailDe('B'), [THEME]: 'light', [RECOS]: '[{"de":"B"}]' },
      compte: compteDe('B', 2),
      equipes: [equipe('b1')],
      memoire: { 'box.query': 'de B' },
      optimizer: { sortBy: 'spd' },
    });
    // La page redémarre : seul le disque lui reste, et ce que le bureau lui rend.
    const rendus = JSON.stringify(Object.fromEntries(CLES_COMMUNES.map((cle) => [cle, lireTravail(cle)])));
    redemarrer();
    await appliquerTravailDuCompte(deB, 'B', null, [], rendus);
    egal(CLES_COMPTE.map(lireTravail), CLES_COMPTE.map((cle) => travailDe('B')[cle]), 'les clés de compte : celles de B');
    egal(lireTravail(THEME), 'dark', 'un réglage commun ne bouge pas, même si la session en porte un autre');
    egal(lireTravail(RECOS), '[]', 'les recommandations, communes aux comptes, ne bougent pas');
    const c = sessionChargee();
    egal([c?.origine, c?.compte?.wizardId, c?.equipes?.map((e) => e.id), c?.optimizer], [{ motif: 'compte', repris: true, importe: null }, 2, ['b1'], { sortBy: 'spd' }], 'repris : compte, équipes et Optimizer pour App.tsx');
    if (conserve) {
      egal((await loadAccount())?.wizardId, 2, 'le compte : écrit, avec son identifiant');
      egal(await lesEquipes(), ['b1'], '« Mes équipes » : remplacées');
    } else {
      egal(localStorage.getItem(RTA), null, 'rien du travail sur le disque');
    }

    redemarrer();
    await appliquerTravailDuCompte(null, 'C', '{"importé":1}', ['travailIllisible'], rendus);
    egal(CLES_COMPTE.map(lireTravail), CLES_COMPTE.map(() => null), 'sans travail gardé : tout le travail du compte vidé');
    egal(lireTravail(THEME), 'dark', '… réglages intacts');
    egal(lireTravail(RECOS), '[]', '… et recommandations aussi');
    egal([sessionChargee()?.origine, sessionChargee()?.compte, sessionChargee()?.equipes], [{ motif: 'compte', repris: false, importe: '{"importé":1}' }, null, []], 'app vide, avec le fichier à appliquer ensuite');
    egal(sessionChargee()?.avertissements, ['travailIllisible'], 'l’avertissement suit');
    if (conserve) egal([await loadAccount(), await lesEquipes()], [null, []], 'ni compte ni équipes sur le disque');
  }
}

async function testAllerRetour() {
  titre('travail par compte · A → B → A : le travail de A, à l’identique');
  (globalThis as { indexedDB?: unknown }).indexedDB = indexedDB;
  faussLocalStorage();
  redemarrer();
  setPersistence(true);
  await avecDossier(async (dossier) => {
    const t = travauxParCompte(dossier);
    await t.conserver(true);
    for (const [cle, v] of Object.entries({ ...travailDe('A'), ...communs })) saveLocal(cle, v);
    await saveAccount(compteDe('A', 1));
    await viderEquipes();
    await enregistrerEquipes([equipe('a1'), equipe('a2')]);
    amorcerMemoire({ 'box.query': 'de A', 'runesList.sets': new Set(['violent']) });
    const deA = await photographier();
    await t.ranger('1', ecrireSession(deA));

    // Vers B, jamais ouvert, puis il travaille.
    redemarrer();
    await appliquerTravailDuCompte(null, 'B', null, [], null);
    for (const [cle, v] of Object.entries(travailDe('B'))) saveLocal(cle, v);
    await enregistrerEquipes([equipe('b1')]);
    await saveAccount(compteDe('B', 2));
    await t.ranger('2', ecrireSession(await photographier()));

    redemarrer();
    const relu = lireSession(t.lire('1')!);
    ok(relu.ok, 'le travail rangé de A se relit');
    if (!relu.ok) return;
    await appliquerTravailDuCompte(relu.session, 'A', null, relu.avertissements, null);
    const retour = await photographier();
    egal(retour.stockage, deA.stockage, 'le travail et les réglages');
    egal(retour.compte && { ...retour.compte, savedAt: 0 }, deA.compte && { ...deA.compte, savedAt: 0 }, 'le compte');
    egal(retour.equipes, deA.equipes, '« Mes équipes »');
    egal(retour.outils.memoire, deA.outils.memoire, 'la mémoire des écrans');
    const deB = lireSession(t.lire('2')!);
    egal(deB.ok && deB.session.equipes.map((e) => e.id), ['b1'], 'celui de B reste rangé, sans rien de A');
  });
}

// Ce qu'une version d'avant « travail par compte » a laissé sur la machine.
async function testAnciennesDonnees() {
  titre('travail par compte · session.json et swex.json d’avant');
  const chemin = join(tmpdir(), 'ma-session.json');
  egal([lireSessionRetenue({ chemin }), lireSessionsParCompte({ chemin })], [chemin, {}], 'session.json sans « parCompte » : la session en cours reste, aucune de côté');
  const vieux = { dossier: 'C:\\SWEX', fichier: 'Testeur-1.json', dernierLu: 5, dimensionLue: 6, equipesLues: '6:1', direct: true };
  // `complet` : un champ qu'un réglage pourrait encore porter, ignoré.
  const reglage = lireReglage({ ...vieux, complet: true });
  egal(reglage, { ...lireReglage(vieux), ...vieux }, 'swex.json sans « lusParCompte » : rien de perdu');
  egal(changerDeSuivi(reglage, 'Testeur-2.json', false).lusParCompte, { 1: { dernierLu: 5, dimensionLue: 6, equipesLues: '6:1' } }, '… et le premier changement met de côté ce qui était lu');
  egal(changerDeSuivi(reglage, 'Testeur-2.json', true).dernierLu, RIEN_LU.dernierLu, 'un travail gardé sans lecture connue : tout se redonne');

  titre('travail par compte · un compte conservé sans « wizardId »');
  (globalThis as { indexedDB?: unknown }).indexedDB = indexedDB;
  faussLocalStorage();
  setPersistence(true);
  const { wizardId: _, ...ancien } = compteDe('Ancien', 1);
  await saveAccount(compteDe('Autre', 3)); // crée la base
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('swblacksmith', 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('account', 'readwrite');
      tx.objectStore('account').put(ancien, 'current');
      tx.oncomplete = () => { req.result.close(); resolve(); };
    };
  });
  const relu = await loadAccount();
  egal(relu, ancien, 'relu sans erreur et sans perte');
  egal(relu?.wizardId, undefined, '… sans identifiant inventé');
  const session = lireSession(ecrireSession(composerSession({ maintenant: T0, versionApp: 'test', stockage: {}, compte: relu, memoire: {}, optimizer: null })));
  egal(session.ok && [session.session.compte, session.avertissements], [ancien, []], 'et dans un fichier de session, de même');

  titre('travail par compte · un fichier de session sans équipes');
  await viderEquipes();
  await enregistrerEquipes([equipe('presente')]);
  const sansEquipes = JSON.parse(ecrireSession(composerSession({ maintenant: T0, versionApp: 'test', stockage: {}, compte: null, memoire: {}, optimizer: null })));
  delete sansEquipes.equipes;
  const lecture = lireSession(JSON.stringify(sansEquipes));
  ok(lecture.ok, 'il se relit');
  if (lecture.ok) {
    await appliquerSession(lecture.session, 'ancienne.json', []);
    egal(await lesEquipes(), ['presente'], '« Charger… » laisse les équipes présentes');
    egal(sessionChargee()?.equipes, null, '… et le dit à App.tsx');
  }

  titre('travail par compte · un travail rangé illisible');
  await avecDossier(async (dossier) => {
    mkdirSync(dossier);
    writeFileSync(join(dossier, '1.json'), '{"format":"swblacksm');
    const t = travauxParCompte(dossier);
    await t.conserver(true);
    const texte = t.lire('1');
    ok(texte !== null, 'le bureau le rend tel quel');
    egal(lireSession(texte!).ok, false, 'la page le refuse, sans planter (main.tsx repart vide et le dit)');
  });
}

export async function testTravailParCompte() {
  try {
    await testTravaux();
    testDemandes();
    await testPose();
    await testAllerRetour();
    await testAnciennesDonnees();
  } finally {
    await clearAccount();
    await viderEquipes();
    redemarrer();
    setPersistence(false);
  }
}
