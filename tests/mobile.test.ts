// L'application Android (docs/02-app/mobile/) : ce que la page en sait
// (src/lib/mobile.ts, src/lib/pontMobile.ts), et le projet Android lui-même
// (capacitor.config.ts, mobile/android, scripts/lib/couleursMobile.mjs).
//
// ⚠️ Rien ne tourne ici sur un téléphone : le code natif est simulé à la
// frontière de Capacitor (`nativePromise`), et le projet Android est lu comme
// du texte. Ce qui ne se voit que sur un appareil (la boîte « Enregistrer
// sous », les barres, le bouton retour) n'est éprouvé que par l'app elle-même.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from '../capacitor.config';
import { couleursLancement, xmlCouleurs } from '../scripts/lib/couleursMobile.mjs';
import { TRACES_LOGO } from '../src/components/Logo';
import { selonSupport, TELECHARGEMENTS } from '../src/lib/bureau';
import { enregistrerSurMobile, estMobile, installerPontMobile, tripletSombre, type PontMobile } from '../src/lib/mobile';
import { telechargerTexte } from '../src/lib/telechargement';
import { CLE_SESSION_DISCORD_MOBILE } from '../src/lib/discordMobile';
import { egal, faussLocalStorage, ok, titre } from './outils';

const lire = (...chemin: string[]) => readFileSync(join(...chemin), 'utf8').replace(/\r\n/g, '\n');
const ANDROID = 'mobile/android';
const PRINCIPAL = 'mobile/android/app/src/main';
const JAVA = 'mobile/android/app/src/main/java/com/swblacksmith/app';
const RESSOURCES = 'mobile/android/app/src/main/res';

type Globales = { swblacksmithMobile?: PontMobile; swblacksmithBureau?: unknown; Capacitor?: unknown; androidBridge?: unknown };
const globales = globalThis as Globales;

// Un pont simulé, qui note ce qu'on lui demande.
function fauxPont(issue: 'enregistre' | 'annule' | Error = 'enregistre') {
  const appels: string[] = [];
  const pont: PontMobile = {
    mobile: true,
    fichiers: {
      enregistrer: async (nom, texte) => {
        appels.push(`enregistrer ${nom} ${texte}`);
        if (issue instanceof Error) throw issue;
        return issue;
      },
    },
    barres: { style: async (sombre) => void appels.push(`style ${sombre ? 'sombre' : 'clair'}`) },
    discord: {
      etat: async () => null, connecter: async () => true, inviter: async () => true, annuler: async () => null, code: async () => null,
      appeler: async () => null,
    },
    miseAJour: { telecharger: async () => {}, installer: async () => 'installation' as const },
  };
  return { pont, appels };
}

export default async function testMobile() {
  titre('mobile · sur le site, tout est inerte');
  ok(!estMobile(), 'pas de pont : `estMobile()` est faux');
  await installerPontMobile();
  ok(!estMobile(), 'sans Capacitor sur la page, `installerPontMobile` ne pose rien');
  ok(!enregistrerSurMobile('prepa.json', '{}'), 'un fichier exporté reste à télécharger par le navigateur');
  egal(selonSupport('site', 'app', 'mobile'), 'site', 'textes : ceux du site');

  titre('mobile · dans l\'application (pont simulé)');
  {
    const { pont, appels } = fauxPont();
    globales.swblacksmithMobile = pont;
    try {
      ok(estMobile(), '`estMobile()` est vrai');
      egal(selonSupport('site', 'app', 'mobile'), 'mobile', 'textes : la variante de l\'app Android');
      egal(selonSupport('site', 'app'), 'app', 'textes : sans variante, celui de l\'application');
      // Sans navigateur ici (`document` n'existe pas) : le chemin du site lèverait.
      telechargerTexte('swblacksmith-prepa.json', '{"a":1}');
      egal(appels, ['enregistrer swblacksmith-prepa.json {"a":1}'], 'un fichier exporté part à la boîte « Enregistrer sous », nom et texte intacts');
      globales.swblacksmithBureau = { bureau: true, plateforme: 'win32' };
      egal(selonSupport('site', 'app', 'mobile'), 'app', 'le bureau garde ses textes');
    } finally {
      delete globales.swblacksmithBureau;
      delete globales.swblacksmithMobile;
    }
  }
  {
    // Une écriture refusée (fichier inaccessible) ne lève pas dans la page.
    const { pont, appels } = fauxPont(new Error('écriture impossible'));
    globales.swblacksmithMobile = pont;
    const journal = console.error;
    const erreurs: unknown[] = [];
    console.error = (e: unknown) => void erreurs.push(e);
    try {
      ok(enregistrerSurMobile('equipes.json', '[]'), 'l\'application s\'en charge');
      await new Promise((r) => setTimeout(r, 0));
      egal(appels.length, 1, 'la boîte est demandée une fois');
      egal(erreurs.length, 1, 'un échec d\'écriture est journalisé, sans lever');
    } finally {
      console.error = journal;
      delete globales.swblacksmithMobile;
    }
  }

  titre('mobile · thème sombre ou clair, lu sur le jeton du fond');
  egal(tripletSombre('22 21 20'), true, 'Forge : sombre');
  egal(tripletSombre(' 244 242 238 '), false, 'Cendre : clair');
  egal(tripletSombre('246, 240, 228'), false, 'Atelier (virgules) : clair');
  for (const illisible of ['', '12 12', '300 0 0', 'rgb(0 0 0)', '1.5 2 3'])
    egal(tripletSombre(illisible), null, `illisible : ${JSON.stringify(illisible)} → null`);

  titre('mobile · le vrai pont, jusqu\'à la frontière du code natif');
  {
    // Ce que Capacitor pose sur la page dans l'application : la plateforme,
    // les plugins natifs déclarés, et l'appel au code natif (ici noté).
    const natifs: [string, string, unknown][] = [];
    let reponse: unknown = { enregistre: true };
    globales.androidBridge = {};
    globales.Capacitor = {
      isNativePlatform: () => true,
      PluginHeaders: [
        { name: 'Fichiers', methods: [{ name: 'enregistrer', rtype: 'promise' }] },
        { name: 'SystemBars', methods: [{ name: 'setStyle', rtype: 'promise' }] },
        { name: 'CapacitorHttp', methods: [{ name: 'request', rtype: 'promise' }] },
        { name: 'MiseAJour', methods: [{ name: 'telecharger', rtype: 'promise' }, { name: 'installer', rtype: 'promise' }] },
      ],
      nativePromise: async (plugin: string, methode: string, options: unknown) => {
        natifs.push([plugin, methode, options]);
        return reponse;
      },
    };
    try {
      await installerPontMobile();
      ok(estMobile(), 'Capacitor sur la page : le pont est posé');
      const pont = globales.swblacksmithMobile!;
      egal(await pont.fichiers.enregistrer('reco.json', '{}'), 'enregistre', 'fichier écrit : « enregistre »');
      reponse = { enregistre: false };
      egal(await pont.fichiers.enregistrer('reco.json', '{}'), 'annule', 'boîte fermée sans choisir : « annule »');
      await pont.barres.style(true);
      await pont.barres.style(false);
      egal(
        natifs,
        [
          ['Fichiers', 'enregistrer', { nom: 'reco.json', texte: '{}' }],
          ['Fichiers', 'enregistrer', { nom: 'reco.json', texte: '{}' }],
          ['SystemBars', 'setStyle', { style: 'DARK' }],
          ['SystemBars', 'setStyle', { style: 'LIGHT' }],
        ],
        'les appels natifs : plugin, méthode et options attendus par le code Java'
      );

      // Discord : par le réseau natif (le service ne répond pas à l'origine de
      // la page), corps JSON déjà lu par Capacitor rendu en texte.
      natifs.length = 0;
      faussLocalStorage({ [CLE_SESSION_DISCORD_MOBILE]: 'SESSION' });
      const discord = (await import('../src/lib/pontMobile')).creerPontMobile().discord;
      reponse = { status: 200, data: { utilisateur: null }, headers: {} };
      egal(await discord.appeler('tout', 'GET'), { statut: 200, corps: '{"utilisateur":null}' }, 'Discord : le statut, et le corps JSON en texte');
      reponse = { status: 204, data: '', headers: {} };
      egal(await discord.appeler('publier', 'POST', '{"a":1}'), { statut: 204, corps: '' }, 'Discord : un corps vide');
      egal(
        natifs.map(([plugin, methode, options]) => [plugin, methode, JSON.stringify(options)]),
        [
          ['CapacitorHttp', 'request', JSON.stringify({ url: 'https://sw-blacksmith.vercel.app/api/discord/tout', method: 'GET', headers: { Authorization: 'Bearer SESSION' }, responseType: 'text' })],
          ['CapacitorHttp', 'request', JSON.stringify({ url: 'https://sw-blacksmith.vercel.app/api/discord/publier', method: 'POST', headers: { Authorization: 'Bearer SESSION', 'Content-Type': 'application/json' }, data: '{"a":1}', responseType: 'text' })],
        ],
        'Discord : CapacitorHttp, vers le service de production, la session en Bearer'
      );

      // La mise à jour : les deux méthodes du plugin, sans adresse venue de la page.
      natifs.length = 0;
      const maj = (await import('../src/lib/pontMobile')).creerPontMobile().miseAJour;
      reponse = {};
      await maj.telecharger();
      reponse = { issue: 'autorisation' };
      egal(await maj.installer(), 'autorisation', 'installer : l\'issue rendue par le code natif');
      egal(natifs.map(([plugin, methode, options]) => [plugin, methode, JSON.stringify(options ?? {})]), [['MiseAJour', 'telecharger', '{}'], ['MiseAJour', 'installer', '{}']], 'mise à jour : MiseAJour.telecharger puis MiseAJour.installer, sans options');
    } finally {
      delete globales.swblacksmithMobile;
      delete globales.Capacitor;
      delete globales.androidBridge;
    }
  }

  titre('mobile · le code natif répond aux noms que la page appelle');
  const plugin = lire(JAVA, 'FichiersPlugin.java');
  ok(plugin.includes('@CapacitorPlugin(name = "Fichiers")'), 'plugin « Fichiers »');
  ok(/@PluginMethod\s+public void enregistrer\(PluginCall call\)/.test(plugin), 'méthode « enregistrer »');
  ok(plugin.includes('call.getString("nom")') && plugin.includes('call.getString("texte"'), 'options « nom » et « texte »');
  egal((plugin.match(/reponse\.put\("enregistre", (true|false)\)/g) ?? []).length, 2, 'réponse « enregistre », vraie ou fausse');
  ok(plugin.includes('Intent.ACTION_CREATE_DOCUMENT'), 'par la boîte « Enregistrer sous » du système : aucune permission de stockage');
  ok(/protected Bundle saveInstanceState\(\) \{\s+return null;/.test(plugin), 'le texte du fichier ne part jamais dans l\'état gardé par Android');
  const activite = lire(JAVA, 'MainActivity.java');
  const declaration = activite.indexOf('registerPlugin(FichiersPlugin.class);');
  ok(declaration >= 0 && declaration < activite.indexOf('super.onCreate(savedInstanceState);'), 'plugin déclaré avant la construction du pont');
  ok(activite.includes('canGoBack()') && activite.includes('moveTaskToBack(true)'), 'retour : la page précédente, sinon l\'arrière-plan');

  titre('mobile · identité de l\'app');
  const gradle = lire(ANDROID, 'app', 'build.gradle');
  const identifiantBureau = lire('electron-builder.yml').match(/^appId: (\S+)$/m)?.[1];
  egal(config.appId, 'com.swblacksmith.app', 'nom de paquet');
  egal(identifiantBureau, config.appId, 'le même identifiant que l\'application de bureau');
  ok(gradle.includes(`applicationId "${config.appId}"`) && gradle.includes(`namespace = "${config.appId}"`), 'le projet Android porte ce nom de paquet');
  egal(config.appName, 'SW Blacksmith', 'nom affiché');
  ok(lire(RESSOURCES, 'values', 'strings.xml').includes(`<string name="app_name">${config.appName}</string>`), 'le même nom dans les ressources Android');
  egal([config.webDir, config.android?.path], ['dist', 'mobile/android'], 'le build du site, dans mobile/android');
  ok(gradle.includes("file('../../../package.json')") && gradle.includes('versionName versionDepot'), 'version : celle de package.json');

  titre('mobile · rien ne quitte l\'appareil, une seule permission');
  const manifeste = lire(PRINCIPAL, 'AndroidManifest.xml');
  ok(manifeste.includes('android:allowBackup="false"'), 'pas de sauvegarde Google');
  ok(manifeste.includes('android:dataExtractionRules="@xml/regles_extraction"'), 'règles d\'extraction déclarées');
  const regles = lire(RESSOURCES, 'xml', 'regles_extraction.xml');
  for (const bloc of ['cloud-backup', 'device-transfer']) {
    const contenu = regles.match(new RegExp(`<${bloc}>([\\s\\S]*?)</${bloc}>`))?.[1] ?? '';
    egal((contenu.match(/<exclude /g) ?? []).length, 5, `${bloc} : les cinq domaines exclus`);
    ok(!contenu.includes('<include'), `${bloc} : rien d'inclus`);
  }
  egal(manifeste.match(/<uses-permission[^>]*>/g), [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
  ], 'permissions : le réseau et l\'installation de la mise à jour, rien d\'autre');

  titre('mobile · la mise à jour, côté natif');
  const majJava = lire(JAVA, 'MiseAJourPlugin.java');
  ok(majJava.includes('@CapacitorPlugin(name = "MiseAJour")'), 'plugin « MiseAJour »');
  ok(/@PluginMethod\s+public void telecharger\(PluginCall call\)/.test(majJava) && /@PluginMethod\s+public void installer\(PluginCall call\)/.test(majJava), 'méthodes « telecharger » et « installer »');
  egal(majJava.match(/ADRESSE_APK = "([^"]+)"/)?.[1], TELECHARGEMENTS.android, 'une seule adresse, écrite dans le code natif : l\'APK de la page « Télécharger »');
  ok(!/call\.getString\(/.test(majJava), 'aucune adresse ni option reçue de la page');
  for (const issue of ['installation', 'autorisation', 'absent']) ok(majJava.includes(`reponse.put("issue", "${issue}")`), `issue « ${issue} »`);
  ok(majJava.includes('canRequestPackageInstalls()') && majJava.includes('ACTION_MANAGE_UNKNOWN_APP_SOURCES'), 'sans autorisation : le réglage d\'Android, pas d\'installation forcée');
  ok(majJava.includes('.fileprovider"') && manifeste.includes('android:authorities="${applicationId}.fileprovider"') && lire(RESSOURCES, 'xml', 'file_paths.xml').includes('<cache-path'), 'l\'APK passe à l\'installateur par le FileProvider déclaré, depuis le cache');
  ok(majJava.includes('partiel.renameTo(cible)'), 'jamais un APK tronqué à installer');
  const activiteMaj = lire(JAVA, 'MainActivity.java');
  ok(activiteMaj.indexOf('registerPlugin(MiseAJourPlugin.class);') >= 0 && activiteMaj.indexOf('registerPlugin(MiseAJourPlugin.class);') < activiteMaj.indexOf('super.onCreate(savedInstanceState);'), 'plugin déclaré avant la construction du pont');

  titre('mobile · icône et écran de lancement');
  const icone = lire(RESSOURCES, 'drawable', 'ic_lanceur_avant.xml');
  const lancement = lire(RESSOURCES, 'drawable', 'ic_lancement.xml');
  for (const [nom, trace] of Object.entries(TRACES_LOGO)) {
    ok(icone.includes(`android:pathData="${trace}"`), `icône : le tracé « ${nom} » du logo`);
    ok(lancement.includes(`android:pathData="${trace}"`), `écran de lancement : le tracé « ${nom} » du logo`);
  }
  // Le favicon : fond, enclume et éclats (une couleur), les deux facettes du cristal.
  const favicon = lire('public', 'favicon.svg');
  const [fond, ...symbole] = [...favicon.matchAll(/fill="#([0-9A-Fa-f]{6})"/g)].map((m) => `#FF${m[1].toUpperCase()}`);
  egal(symbole.length, 5, 'favicon : cinq tracés');
  egal([...icone.matchAll(/android:fillColor="([^"]+)"/g)].map((m) => m[1]), symbole, 'icône : les couleurs du favicon, tracé par tracé');
  ok(lire(RESSOURCES, 'values', 'colors.xml').includes(`<color name="lanceur_fond">${fond}</color>`), 'icône : le fond du favicon');

  // Les jetons RÉELS : un jeton renommé dans index.css échoue ici, pas au build de l'APK.
  const { clair, sombre } = couleursLancement(lire('src/index.css'));
  const sombreHex = (hex: string) => tripletSombre([1, 3, 5].map((i) => parseInt(hex.slice(i + 2, i + 4), 16)).join(' '));
  for (const [theme, couleurs] of [['clair', clair], ['sombre', sombre]] as const)
    ok(Object.values(couleurs).every((c) => /^#FF[0-9A-F]{6}$/.test(c)), `${theme} : quatre couleurs opaques, au format d'Android`);
  egal([sombreHex(clair.lancement_fond), sombreHex(clair.lancement_encre)], [false, true], 'clair (Cendre) : fond clair, symbole foncé');
  egal([sombreHex(sombre.lancement_fond), sombreHex(sombre.lancement_encre)], [true, false], 'sombre (Forge) : fond sombre, symbole clair');
  const references = new Set([...(lancement + lire(RESSOURCES, 'values', 'styles.xml')).matchAll(/@color\/(lancement_\w+)/g)].map((m) => m[1]));
  egal([...references].sort(), Object.keys(clair).sort(), 'chaque couleur de lancement citée par le projet Android est écrite, et inversement');
  const xml = xmlCouleurs(clair);
  ok(Object.entries(clair).every(([nom, hex]) => xml.includes(`<color name="${nom}">${hex}</color>`)), 'fichier de ressources : une ligne par couleur');
  let refus = '';
  try {
    couleursLancement(':root { --bg: 1 2 3; }');
  } catch (e) {
    refus = String(e);
  }
  ok(refus.includes('--ink'), 'un jeton absent arrête la synchronisation en le nommant');
  const ignores = lire(ANDROID, '.gitignore');
  ok(['values', 'values-night'].every((d) => ignores.includes(`app/src/main/res/${d}/couleurs_lancement.xml`)), 'les couleurs écrites à la synchronisation ne sont pas suivies');
}
