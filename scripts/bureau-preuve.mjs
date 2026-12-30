// `npm run bureau:preuve [dossier] [--exe <chemin>] [--conservation]` — lance
// l'application de bureau sur le BUILD en mode preuve (voir bureau/preuve.ts) :
// contrôles, `resultats.json`, puis l'app se ferme d'elle-même.
//
// Dossier par défaut : `preuve` dans `dist-bureau` (gitignoré). Le build
// (`dist/`) et `dist-bureau` doivent être à jour : `npm run bureau:local` les
// refait.
// `--exe` : rejoue la même preuve sur une app INSTALLÉE, par exemple
// `%LOCALAPPDATA%\Programs\SW Blacksmith\SW Blacksmith.exe`.
// `--conservation` : DEUX lancements sur un dossier de données neuf —
// le premier importe `tests/fixtures/compte-miniature.json` (conservation active
// par défaut) et choisit une session en cours, le second relit et
// la réécrit par Ctrl+S — puis compare ; code de sortie 1 si quelque chose
// s'est perdu.
// `--swex` : le dossier SW Exporter sur des fixtures — choix (sauvegarde
// proposée, puis import complet), export réécrit, rechargement,
// sous-dossier `live` ; après le choix, prépa RTA et siège jamais touchés ;
// puis le direct du plugin SWEX — « Direct » dans « Mon compte », une ligne
// ajoutée au fichier live, la carte du plugin et « Mettre à jour mon compte »
// de la page SW Exporter, rien d'écrit dans le dossier de SWEX ; enfin une
// relance avec la conservation refusée (tout importé) et un import manuel qui
// lâche l'invocateur suivi ; et « Tout supprimer », qui le lâche aussi.
// `--session` (docs/02-app/transverse/) : conservation refusée,
// « Sauvegarder » depuis les Paramètres, Ctrl K, Ctrl+S et la barre du haut,
// puis « Sauvegarder sous… » ; chaque fichier relu par `lireSession`.
// `--discord` : la connexion à Discord, devant le vrai service et un Discord
// simulé — code collé, conservation refusée puis acceptée, favori, réouverture
// connectée, déconnexion.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { lancerElectronEnFond, lancerElectronEtAttendre } from './lib/electron.mjs';

const args = process.argv.slice(2);
const iExe = args.indexOf('--exe');
const exe = iExe >= 0 ? args.splice(iExe, 2)[1] : undefined;
const iConservation = args.indexOf('--conservation');
const conservation = iConservation >= 0 && args.splice(iConservation, 1).length > 0;
const iSwex = args.indexOf('--swex');
const swex = iSwex >= 0 && args.splice(iSwex, 1).length > 0;
const iSession = args.indexOf('--session');
const session = iSession >= 0 && args.splice(iSession, 1).length > 0;
const iDiscord = args.indexOf('--discord');
const discord = iDiscord >= 0 && args.splice(iDiscord, 1).length > 0;

// Un module TypeScript de l'app, empaqueté par esbuild (comme tests/run.mjs)
// et chargé tel quel.
async function chargerModule(entree) {
  const { build } = await import('esbuild');
  const r = await build({ entryPoints: [entree], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error' });
  return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
}

if (discord) {
  // La connexion à Discord : le VRAI service (api/_source/), devant un Discord
  // simulé (tests/discord-simule.ts), servi ici sur 127.0.0.1 pendant que
  // l'app tourne. Deux lancements sur un dossier neuf : se connecter (code
  // collé, conservation refusée puis acceptée), puis relire et se déconnecter.
  const { serviceDePreuve } = await chargerModule('tests/discord-simule.ts');
  const { traiter, monde } = serviceDePreuve();
  const serveur = createServer(async (req, res) => {
    const morceaux = [];
    for await (const m of req) morceaux.push(m);
    const corps = Buffer.concat(morceaux);
    const reponse = await traiter(new Request(`http://${req.headers.host}${req.url}`, {
      method: req.method,
      headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'),
      body: req.method === 'POST' ? corps : undefined,
    })).catch((e) => new Response(String(e), { status: 500 }));
    const entetes = {};
    reponse.headers.forEach((v, k) => { if (k !== 'set-cookie') entetes[k] = v; });
    const cookies = reponse.headers.getSetCookie();
    if (cookies.length) entetes['set-cookie'] = cookies;
    res.writeHead(reponse.status, entetes);
    res.end(Buffer.from(await reponse.arrayBuffer()));
  });
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  const service = `http://127.0.0.1:${serveur.address().port}`;
  const dossier = resolve(args[0] ?? 'dist-bureau/preuve-discord');
  rmSync(dossier, { recursive: true, force: true }); // données neuves
  for (const etape of ['connecter', 'relire']) {
    const r = await lancerElectronEnFond({ SWBLACKSMITH_PREUVE: dossier, SWBLACKSMITH_PREUVE_DISCORD: etape, SWBLACKSMITH_SERVICE_DISCORD: service }, 90_000, exe);
    if (r.error) throw r.error;
  }
  serveur.close();
  const lire = (etape) => JSON.parse(readFileSync(resolve(dossier, `discord-${etape}.json`), 'utf8'));
  const c = lire('connecter');
  const l = lire('relire');
  console.log(JSON.stringify({ c, l, appelsDiscord: monde.appels.length }, null, 2));
  const session = (texte) => { try { return JSON.parse(texte ?? 'null')?.session ?? null; } catch { return null; } };
  const verdicts = {
    'au départ : l’encart de connexion, rien sur le disque': c.depart?.compte === 'deconnecte' && c.depart?.fichier === null,
    '« Inviter le bot » : le navigateur s’ouvre sur le service, qui renvoie vers l’invitation sans droit': c.guide === 'cliqué' && c.inviter === 'cliqué'
      && c.invitation === '/api/discord/invitation' && c.invitationVers === 'https://discord.com/oauth2/authorize?scope=bot&permissions=0' && c.fermerGuide === 'cliqué',
    '« Se connecter » : le navigateur s’ouvre sur le service, avec le défi seulement': c.connexion === 'cliqué' && c.continuer === 'cliqué' && c.lien === `${service}/api/discord/login?bureau=…`,
    'le dialogue du code s’ouvre': c.dialogueCode === true,
    'le site obtient un code': c.codeObtenu > 50,
    'un code abîmé est refusé, et c’est dit': c.collerFaux === 'collé' && c.validerFaux === 'cliqué' && c.refusDit === true,
    'le bon code (avec les blancs d’un copier-coller) connecte': c.coller === 'collé' && c.valider === 'cliqué' && c.connecte === true,
    'connecté : le membre, les deux salons, leurs recommandations': c.apresConnexion?.colonne?.includes('Toto') && c.apresConnexion?.colonne?.includes('blacksmith-reco-siege')
      && c.apresConnexion?.colonne?.includes('blacksmith-reco-offs') && c.apresConnexion?.recos === true,
    'les étoiles de favoris, dans l’application de bureau': c.apresConnexion?.etoiles?.length === 2,
    'conservation refusée : la session n’est pas écrite': c.apresConnexion?.fichier === null,
    'un favori, mis en tête de son serveur': c.favori === 'cliqué' && c.apresFavori?.colonne?.indexOf('blacksmith-reco-offs') < c.apresFavori?.colonne?.indexOf('blacksmith-reco-siege'),
    '« Garder mes données » : la session s’écrit, chiffrée par le système': c.reconnecteApresRechargement === true && typeof session(c.apresConservation?.fichier) === 'string'
      && !c.apresConservation.fichier.includes('acces'),
    'réouverture : connecté sans rien demander': l.connecteAuLancement === true && l.auLancement?.recos === true,
    'réouverture : le favori toujours en tête': l.auLancement?.colonne?.indexOf('blacksmith-reco-offs') < l.auLancement?.colonne?.indexOf('blacksmith-reco-siege'),
    '« Se déconnecter » : l’encart revient, la session est effacée du disque': l.deconnexion === 'cliqué' && l.deconnecte === true && l.apresDeconnexion?.fichier === null,
    'le jeton est révoqué chez Discord': monde.appels.includes('POST /oauth2/token/revoke'),
    'aucune erreur': !c.erreur && !l.erreur,
  };
  for (const [quoi, bon] of Object.entries(verdicts)) console.log(`${bon ? 'ok' : 'KO'}  ${quoi}`);
  if (Object.values(verdicts).some((v) => !v)) process.exit(1);
} else if (session) {
  // La sauvegarde de session : compte importé, conservation REFUSÉE, puis
  // chaque accès à « Sauvegarder » et « Sauvegarder sous… ». Chaque fichier
  // est relu par le vrai `lireSession`. Enfin « Charger… » (Ctrl+O) après un
  // rechargement qui a tout vidé.
  const dossier = resolve(args[0] ?? 'dist-bureau/preuve-session');
  rmSync(dossier, { recursive: true, force: true }); // données neuves
  // Active par défaut : un premier lancement la refuse.
  const refus = lancerElectronEtAttendre({ SWBLACKSMITH_PREUVE: dossier, SWBLACKSMITH_PREUVE_REFUS: '1' }, 60_000, exe);
  if (refus.error) throw refus.error;
  // Une session en cours retenue par une ouverture précédente : conservation
  // refusée, elle doit être oubliée au lancement, et son fichier jamais réécrit.
  const ancienne = resolve(dossier, 'ancienne-session.json');
  mkdirSync(resolve(dossier, 'donnees'), { recursive: true });
  writeFileSync(ancienne, 'ne pas réécrire');
  writeFileSync(resolve(dossier, 'donnees', 'session.json'), JSON.stringify({ chemin: ancienne }));
  const r = lancerElectronEtAttendre(
    { SWBLACKSMITH_PREUVE: dossier, SWBLACKSMITH_PREUVE_SESSION: '1', SWBLACKSMITH_PREUVE_COMPTE: resolve('tests/fixtures/compte-miniature.json') },
    90_000,
    exe
  );
  if (r.error) throw r.error;
  const res = JSON.parse(readFileSync(resolve(dossier, 'resultats-session.json'), 'utf8'));
  const { lireSession } = await chargerModule('src/lib/session.ts');
  const { CHAMPS_OPTIMIZER_SESSION } = await chargerModule('src/lib/sessionOptimizer.ts');
  const relire = (nom) => {
    const chemin = resolve(dossier, 'swblacksmith', 'sessions', nom);
    if (!existsSync(chemin)) return { ok: false, erreur: 'absent' };
    const texte = readFileSync(chemin, 'utf8');
    const lu = lireSession(texte);
    if (!lu.ok) return lu;
    const s = lu.session;
    return {
      ok: true,
      taille: texte.length,
      avertissements: lu.avertissements,
      cles: Object.keys(s.stockage),
      compte: s.compte ? { invocateur: s.compte.wizardName, monstres: s.compte.box.length, runes: s.compte.runes.length } : null,
      memoire: Object.keys(s.outils.memoire),
      optimizer: s.outils.optimizer ? Object.keys(s.outils.optimizer).length : null,
    };
  };
  // Les deux fichiers : le nom daté, écrit d'office par « Sauvegarder » des
  // Paramètres (aucune session en cours), puis `1-…`, choisi par
  // « Sauvegarder sous… ».
  const premier = res.apresReglages?.fichiers?.[0];
  const second = res.apresNouvelle?.fichiers?.find((f) => f !== premier);
  const dossierSwb = resolve(dossier, 'swblacksmith');
  const reglages = relire(premier ?? 'absent');
  const nouvelle = relire(second ?? 'absent');
  // L'aller-retour : la session de référence, et la même réécrite après son
  // chargement. Comparées sur le JSON BRUT (les Set y restent encodés, donc
  // comparables), partie par partie ; chaque clé qui diffère est nommée.
  const brut = (f) => {
    const p = resolve(dossier, f);
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
  };
  const avant = brut('reference-session.json');
  const apres = brut('resauvegarde-session.json');
  const differences = (x = {}, y = {}) =>
    [...new Set([...Object.keys(x ?? {}), ...Object.keys(y ?? {})])].filter((k) => JSON.stringify(x?.[k]) !== JSON.stringify(y?.[k]));
  const sansDate = (c) => (c ? { ...c, savedAt: 0 } : c);
  const allerRetour = avant && apres
    ? {
        stockage: differences(avant.stockage, apres.stockage),
        compte: JSON.stringify(sansDate(avant.compte)) === JSON.stringify(sansDate(apres.compte)),
        memoire: differences(avant.outils?.memoire, apres.outils?.memoire),
        optimizer: differences(avant.outils?.optimizer, apres.outils?.optimizer),
        clesStockage: Object.keys(avant.stockage ?? {}).length,
        clesMemoire: Object.keys(avant.outils?.memoire ?? {}).length,
        // Ce que les gestes de la preuve ont posé : sans eux, l'aller-retour
        // ne comparerait que des valeurs par défaut.
        theme: avant.stockage?.['swblacksmith-theme-v1'] ?? null,
        regemme: avant.outils?.memoire?.['optim.regemLibre'] ?? null,
        monstre: avant.outils?.optimizer?.selectedId ?? null,
      }
    : null;
  console.log(JSON.stringify({ res, reglages, nouvelle, allerRetour }, null, 2));
  const date = (etape, f) => res[etape]?.dates?.[f];
  const notifie = (etape, f) => res[etape]?.notification?.includes(`Session enregistrée · ${f}`);
  const infobulle = (etape, f) => res[etape]?.infobulle === `Sauvegarder dans ${f} (Ctrl+S)`;
  const verdicts = {
    'au lancement, la session retenue d’avant est oubliée': res.depart?.retenue === false && res.depart?.infobulle === 'Sauvegarder la session dans un fichier (Ctrl+S)',
    'et son fichier n’est jamais réécrit': readFileSync(ancienne, 'utf8') === 'ne pas réécrire',
    'import, conservation refusée': res.import === 'déposé' && res.refus === 'cliqué' && res.disque?.conservation === '0',
    'refusée : prépa RTA et siège absents du disque': res.disque?.prepaRta === null && res.disque?.siegeDefense === null,
    'ligne « Session » des Paramètres': typeof res.ligneSession === 'string' && res.ligneSession.startsWith('Session'),
    'Paramètres, avant : aucun dossier SW Blacksmith': res.avantReglages?.dossierRetenu === 'absent' && res.avantReglages?.ligneDossier?.includes('sous-dossier « sessions »'),
    'Paramètres : le dossier est demandé, puis la session s’écrit dans sessions/, sans autre question': res.clicReglages === 'cliqué' && /^swblacksmith-session-\d{4}-\d\d-\d\d-\d\dh\d\d\.json$/.test(premier ?? '') && JSON.stringify(res.apresReglages?.fichiers) === JSON.stringify([premier]),
    'le dossier est retenu (réglage, même conservation refusée), et affiché': res.apresReglages?.dossierRetenu === dossierSwb && res.apresReglages?.ligneDossier?.includes(dossierSwb),
    '« Session enregistrée · <nom> », et l’infobulle le nomme': notifie('apresReglages', premier) && infobulle('apresReglages', premier),
    'Ctrl K : réécrit la session en cours, sans autre fichier': res.clicPalette === 'cliqué' && res.apresPalette?.fichiers?.length === 1 && date('apresPalette', premier) > date('apresReglages', premier),
    'la palette propose « Sauvegarder sous… » dans l’app': res.actionsPalette?.some((t) => t.startsWith('Sauvegarder sous…')),
    'Ctrl+S : réécrit la session en cours, sans autre fichier': res.apresCtrlS?.fichiers?.length === 1 && date('apresCtrlS', premier) > date('apresPalette', premier),
    'Sauvegarder sous… : un second fichier dans sessions/, qui devient la session en cours': res.clicNouvelle === 'cliqué' && /^1-swblacksmith-session-/.test(second ?? '') && infobulle('apresNouvelle', second) && notifie('apresNouvelle', second) && date('apresNouvelle', premier) === date('apresCtrlS', premier),
    'Sauvegarder (barre) : réécrit la nouvelle, pas l’ancienne': res.clicBarre === 'cliqué' && res.apresBarre?.fichiers?.length === 2 && date('apresBarre', second) > date('apresNouvelle', second) && date('apresBarre', premier) === date('apresCtrlS', premier),
    'aucun fichier temporaire, aucun téléchargement': res.apresBarre?.fichiers?.every((f) => /^[^.].*\.json$/.test(f)) && res.apresBarre?.telechargements?.length === 0,
    'conservation refusée : la session en cours n’est pas retenue': res.apresBarre?.retenue === false,
    'Retirer : plus de dossier, la ligne redit à quoi il sert': res.clicRetirer === 'cliqué' && res.apresRetrait?.dossierRetenu === null && res.apresRetrait?.ligneDossier?.includes('sous-dossier « sessions »'),
    'après Retirer, Ctrl+S réécrit toujours la session en cours': res.apresRetraitCtrlS?.fichiers?.length === 2 && date('apresRetraitCtrlS', second) > date('apresBarre', second),
    'les deux fichiers, relus par lireSession, sans avertissement': reglages.ok && reglages.avertissements.length === 0 && nouvelle.ok && nouvelle.avertissements.length === 0,
    'le travail y est, bien qu’absent du disque': reglages.ok && reglages.cles.includes('swblacksmith-rta-v1') && reglages.cles.includes('swblacksmith-siege-defense-v1'),
    'le compte en mémoire y est': reglages.ok && reglages.compte?.invocateur === 'Testeur' && reglages.compte.monstres > 0,
    'la mémoire des écrans, sans les préférences d’interface': reglages.ok && reglages.memoire.includes('siege.checkTicks.defense') && !reglages.memoire.includes('sidebar.retractee'),
    // Le compte suit la liste du code : un champ ajouté à la session ne rend
    // pas ce contrôle périmé.
    [`la photo de l’Optimizer (${CHAMPS_OPTIMIZER_SESSION.length} champs, exemplaire compris)`]: reglages.ok && reglages.optimizer === CHAMPS_OPTIMIZER_SESSION.length,
    'Charger… : après un rechargement vide, Ctrl+O reprend la session la plus récente':
      /^[1-9]/.test(res.prepaAvantChargement ?? '') &&
      /^0 /.test(res.apresRechargementVide?.prepa ?? '') &&
      res.apresChargement?.prepa === res.prepaAvantChargement &&
      res.apresChargement?.compte === 'Testeur' &&
      (res.apresChargement?.notification ?? '').includes(`Session chargée · ${second}`),
    'Charger… : le fichier chargé devient la session en cours': res.apresChargement?.session?.infobulle === `Sauvegarder dans ${second} (Ctrl+S)`,
    'Charger… : conservation refusée, rien sur le disque': res.apresChargement?.disque?.conservation === '0' && res.apresChargement?.disque?.prepaRta === null,
    'aller-retour : les deux fichiers relus (référence, puis réécrite après chargement)': allerRetour !== null && allerRetour.clesStockage > 0 && allerRetour.clesMemoire > 0,
    'aller-retour : la référence porte les gestes (thème sombre, regemme différent, un monstre dans l’Optimizer)':
      res.etatRiche?.theme === 'cliqué' && res.etatRiche?.regemme === 'cliqué' && /^choisi/.test(res.etatRiche?.monstre ?? '') &&
      allerRetour?.theme === 'dark' && allerRetour?.regemme === true && allerRetour?.monstre !== null,
    'aller-retour : le travail et les réglages, identiques': allerRetour?.stockage.length === 0,
    'aller-retour : le compte, identique': allerRetour?.compte === true,
    'aller-retour : la mémoire des écrans, identique': allerRetour?.memoire.length === 0,
    'aller-retour : les critères de l’Optimizer, identiques': allerRetour?.optimizer.length === 0,
    'aucune erreur': !res.erreur,
  };
  for (const [quoi, bon] of Object.entries(verdicts)) console.log(`${bon ? 'ok' : 'KO'}  ${quoi}`);
  if (Object.values(verdicts).some((v) => !v)) process.exit(1);
} else if (swex) {
  // Un dossier SW Exporter de fixtures — deux invocateurs à la racine
  // (`Testeur-1.json`, `Autre-2.json`, tirés de compte-miniature.json) et un
  // sous-dossier `live` à ignorer.
  const dossier = resolve(args[0] ?? 'dist-bureau/preuve-swex');
  rmSync(dossier, { recursive: true, force: true });
  const fixtures = resolve(dossier, 'swex-fixtures');
  mkdirSync(resolve(fixtures, 'live'), { recursive: true });
  const source = resolve('tests/fixtures/compte-miniature.json');
  const compte = JSON.parse(readFileSync(source, 'utf8'));
  writeFileSync(resolve(fixtures, 'Testeur-1.json'), JSON.stringify(compte));
  writeFileSync(resolve(fixtures, 'Autre-2.json'), JSON.stringify({ ...compte, wizard_info: { ...compte.wizard_info, wizard_id: 2, wizard_name: 'Autre' } }));
  const r = lancerElectronEtAttendre(
    { SWBLACKSMITH_PREUVE: dossier, SWBLACKSMITH_PREUVE_SWEX: fixtures, SWBLACKSMITH_PREUVE_COMPTE: source },
    150_000,
    exe
  );
  if (r.error) throw r.error;
  const res = JSON.parse(readFileSync(resolve(dossier, 'resultats-swex.json'), 'utf8'));
  console.log(JSON.stringify(res, null, 2));
  // « 8 runes » → 8 ; illisible → NaN (jamais égal).
  const nombre = (texte) => Number(/^(\d+)/.exec(texte ?? '')?.[1] ?? NaN);
  const verdicts = {
    'import manuel : prépa RTA et siège remplis': res.travailRempli === true,
    'deux invocateurs proposés, live/ ignoré': JSON.stringify(res.options) === JSON.stringify(['Choisir…', 'Autre', 'Testeur']),
    'choix du dossier : la sauvegarde proposée d’abord': res.modaleDossier === true && res.changerSansSauvegarderDossier === 'cliqué',
    'carte du compte : menu des invocateurs, puis l’import': JSON.stringify(res.menuCompte) === JSON.stringify(['Autre', 'Testeur', 'Importer un fichier…']),
    'invocateur choisi au menu : la sauvegarde proposée d’abord': res.choisirInvocateur === 'cliqué' && res.modaleInvocateur === true,
    '« Annuler » : ni compte, ni réglage, ni travail changés':
      res.annuler === 'cliqué' && res.apresAnnuler?.modale === false && res.apresAnnuler?.compte === 'Testeur' && res.apresAnnuler?.selecteur === '' && res.apresAnnuler?.travailInchange === true,
    '« Changer sans sauvegarder » : tout importé, annoncé « chargé »':
      res.changerSansSauvegarder === 'cliqué' &&
      res.apresChoix?.compte === 'Autre' &&
      res.apresChoix?.notification === 'Compte de Autre chargé depuis SW Exporter' &&
      /^Import : .*monstres 6★.*monstres RTA/.test(res.apresChoix?.recapitulatif ?? ''),
    'les Réglages suivent le même choix': res.selecteurReglages === 'Autre-2.json',
    'export réécrit : « Mon compte » relu, annoncé « mis à jour »': res.apresReecriture?.compte === 'Autre-bis' && res.apresReecriture?.notification === 'Compte de Autre-bis mis à jour depuis SW Exporter',
    'invocateur déjà suivi, rechoisi : ni modale, ni import': res.memeInvocateur?.modale === false && res.memeInvocateur?.notification === 'aucune',
    'rechargement : rien de réannoncé, compte gardé': res.apresRechargement?.notification === 'aucune' && res.apresRechargement?.compte === 'Autre-bis',
    'écriture dans live/ : ignorée': res.apresLive?.notification === 'aucune',
    'après le choix, prépa RTA et siège INCHANGÉS par les exports suivants':
      res.apresReecriture?.travailInchange === true && res.memeInvocateur?.travailInchange === true && res.apresRechargement?.travailInchange === true,
    '« Sauvegarder et changer » : la session écrite, puis tout importé':
      res.modaleRetour === true &&
      res.sauvegarderEtChanger === 'cliqué' &&
      res.apresSauvegarde?.sessionsEcrites === 1 &&
      res.apresSauvegarde?.compte === 'Testeur' &&
      /^Import : /.test(res.apresSauvegarde?.recapitulatif ?? ''),
    'réglage retenu (dossier, invocateur, dernier lu)': res.reglageRetenu?.fichier === 'Testeur-1.json' && typeof res.reglageRetenu?.dernierLu === 'number',
    'direct : l’interrupteur dans « Mon compte », coupé par défaut': res.directAvant?.interrupteur?.presse === 'false',
    'direct activé : même compte (fichier live de la même connexion)': res.directActive?.interrupteur?.presse === 'true' && res.directActive?.runes === res.directAvant?.runes,
    'direct : une rune vendue pendant la partie disparaît, sans notification':
      nombre(res.directVente?.runes) === nombre(res.directAvant?.runes) - 1 && res.directVente?.notification === 'aucune',
    'page SW Exporter : plugin ancien signalé, session en direct':
      /version 1\.0\.0 · la version .+ est disponible/.test(res.cartePlugin ?? '') && /Télécharger la dernière version/.test(res.cartePlugin ?? '') && /Session en direct/.test(res.cartePlugin ?? ''),
    '« Mettre à jour mon compte » : fait, sans notification':
      res.mettreAJour !== 'absent' && /Compte mis à jour à/.test(res.apresMiseAJour?.carte ?? '') && res.apresMiseAJour?.notification === 'aucune',
    'direct coupé : le compte de l’app garde la mise à jour':
      res.directCoupe?.interrupteur?.presse === 'false' && nombre(res.directCoupe?.runes) === nombre(res.directAvant?.runes) - 1,
    'rien d’écrit dans le dossier de SWEX':
      res.dossierSwexIntact?.export === true && res.dossierSwexIntact?.racine === true && JSON.stringify(res.dossierSwexIntact?.dossierPlugin) === JSON.stringify(['compte.live.jsonl']),
    'interrupteur retenu (coupé à la fin)': res.reglageRetenu?.direct === false,
    'conservation refusée, relance : l’invocateur suivi importé en entier, prépa RTA comprise':
      res.sansInterrupteur === true && res.refus === 'posé' &&
      res.apresRelanceSansConservation?.conservation === '0' &&
      res.apresRelanceSansConservation?.compte === 'Testeur' &&
      /^[1-9]/.test(res.prepaAvantRefus ?? '') &&
      res.apresRelanceSansConservation?.prepa === res.prepaAvantRefus,
    'import manuel : l’invocateur lâché, le dossier gardé, aucun coché':
      res.remplacerManuel === 'cliqué' &&
      res.apresImportManuel?.compte === 'Manuel' &&
      JSON.stringify(res.apresImportManuel?.menu) === JSON.stringify(['Autre', 'Testeur', 'Importer un fichier…']) &&
      res.apresImportManuel?.selecteur === '' &&
      res.apresImportManuel?.reglage?.fichier === null &&
      typeof res.apresImportManuel?.reglage?.dossier === 'string',
    'après l’import manuel, l’export de l’ancien invocateur ne s’applique plus':
      res.apresAncienExport?.compte === 'Manuel' && res.apresAncienExport?.notification === 'aucune',
    'Tout supprimer : le compte suivi ne revient pas':
      res.avantToutSupprimer?.compte === 'Testeur-bis' &&
      res.avantToutSupprimer?.reglage?.fichier === 'Testeur-1.json' &&
      res.confirmer === 'cliqué' &&
      res.apresToutSupprimer?.compte !== 'Testeur-bis' &&
      res.apresToutSupprimer?.prepa !== res.avantToutSupprimer?.prepa &&
      res.apresToutSupprimer?.reglage?.fichier === null &&
      res.apresToutSupprimer?.reglage?.dossier === res.avantToutSupprimer?.reglage?.dossier,
    'aucune erreur': !res.erreur,
  };
  for (const [quoi, bon] of Object.entries(verdicts)) console.log(`${bon ? 'ok' : 'KO'}  ${quoi}`);
  if (Object.values(verdicts).some((v) => !v)) process.exit(1);
} else if (!conservation) {
  const dossier = resolve(args[0] ?? 'dist-bureau/preuve');
  const r = lancerElectronEtAttendre({ SWBLACKSMITH_PREUVE: dossier }, 120_000, exe);
  if (r.error) throw r.error;
  console.log(readFileSync(resolve(dossier, 'resultats.json'), 'utf8'));
} else {
  const dossier = resolve(args[0] ?? 'dist-bureau/preuve-conservation');
  rmSync(dossier, { recursive: true, force: true }); // données neuves
  const lire = (etape) => JSON.parse(readFileSync(resolve(dossier, `conservation-${etape}.json`), 'utf8'));
  for (const etape of ['ecrire', 'relire']) {
    const r = lancerElectronEtAttendre(
      {
        SWBLACKSMITH_PREUVE: dossier,
        SWBLACKSMITH_PREUVE_CONSERVATION: etape,
        SWBLACKSMITH_PREUVE_COMPTE: resolve('tests/fixtures/compte-miniature.json'),
      },
      60_000,
      exe
    );
    if (r.error) throw r.error;
  }
  const ecrit = lire('ecrire');
  const relu = lire('relire');
  console.log(JSON.stringify({ ecrit, relu }, null, 2));
  const verdicts = {
    'import, sans question sur la conservation': ecrit.import === 'déposé' && ecrit.question === false,
    'compte affiché après import': ecrit.etat?.compteAffiche === true,
    'compte affiché après réouverture': relu.etat?.compteAffiche === true,
    'conservation active par défaut, sans choix enregistré': ecrit.etat?.conservation === null && relu.etat?.conservation === null,
    'mêmes clés de stockage, même taille': JSON.stringify(ecrit.etat?.cles) === JSON.stringify(relu.etat?.cles) && (ecrit.etat?.cles?.length ?? 0) > 1,
    'mêmes bases IndexedDB': JSON.stringify(ecrit.etat?.bases) === JSON.stringify(relu.etat?.bases) && (relu.etat?.bases?.length ?? 0) > 0,
    // La session en cours, choisie avant la fermeture, conservation activée.
    'session en cours choisie, et retenue': ecrit.sauvegarde === 'cliqué' && ecrit.session?.fichiers?.length === 1 && ecrit.session?.retenue === true,
    'session en cours revenue après réouverture': relu.sessionAuLancement?.infobulle === `Sauvegarder dans ${ecrit.session?.fichiers?.[0]} (Ctrl+S)`,
    'Ctrl+S la réécrit, sans rien demander': relu.session?.fichiers?.length === 1 && relu.session?.dates?.[ecrit.session?.fichiers?.[0]] > ecrit.session?.dates?.[ecrit.session?.fichiers?.[0]],
  };
  for (const [quoi, bon] of Object.entries(verdicts)) console.log(`${bon ? 'ok' : 'KO'}  ${quoi}`);
  if (Object.values(verdicts).some((v) => !v)) process.exit(1);
}
