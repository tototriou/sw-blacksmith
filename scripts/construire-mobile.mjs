// `npm run mobile:paquet` — construit l'APK de l'application Android depuis
// le projet synchronisé (le script npm refait le build et la synchronisation
// avant ce lancement), et le range dans le dossier `paquets` (non suivi), à côté des
// installeurs du bureau.
//
// Par défaut, un APK de DÉBOGAGE, signé par la clé de débogage de la machine :
// il s'installe pour un essai, mais ne se publie pas et ne met pas à jour un
// APK construit ailleurs. Il faut un JDK 21 et le SDK d'Android
// (`ANDROID_HOME`, ou `mobile/android/local.properties`) ; Gradle télécharge
// le reste.
//
// `--publication` (`npm run mobile:publication`, la CI du tag) : l'APK de
// publication (`:app:assembleRelease`, code réduit par R8), signé par la clé
// que désignent `ANDROID_CLE_FICHIER` et `ANDROID_CLE_MOT_DE_PASSE`, rangé
// sous `paquets/SW-Blacksmith.apk` — un nom SANS version, pour que le lien
// `releases/latest/download/SW-Blacksmith.apk` de la page « Télécharger »
// reste fixe. Sans la clé, il s'arrête au lieu de rendre un APK non signé.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const publication = process.argv.includes('--publication');
const projet = join('mobile', 'android');

if (publication && !(process.env.ANDROID_CLE_FICHIER && process.env.ANDROID_CLE_MOT_DE_PASSE)) {
  console.error('APK de publication : ANDROID_CLE_FICHIER et ANDROID_CLE_MOT_DE_PASSE sont requis (docs/02-app/mobile/).');
  process.exit(1);
}
if (publication && !existsSync(process.env.ANDROID_CLE_FICHIER)) {
  console.error(`APK de publication : la clé ${process.env.ANDROID_CLE_FICHIER} est introuvable.`);
  process.exit(1);
}

// `shell` sous Windows : `gradlew.bat` ne se lance pas sans lui.
const windows = process.platform === 'win32';
const tache = publication ? ':app:assembleRelease' : ':app:assembleDebug';
const gradle = spawnSync(windows ? 'gradlew.bat' : './gradlew', [tache], { cwd: projet, stdio: 'inherit', shell: windows });
if (gradle.status !== 0) process.exit(gradle.status ?? 1);

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const sorties = join(projet, 'app', 'build', 'outputs', 'apk');
const [source, sortie] = publication
  ? [join(sorties, 'release', 'app-release.apk'), join('paquets', 'SW-Blacksmith.apk')]
  : [join(sorties, 'debug', 'app-debug.apk'), join('paquets', `SW-Blacksmith-${version}-debug.apk`)];
// Signé, Gradle nomme l'APK `app-release.apk` ; non signé, `app-release-unsigned.apk`.
if (!existsSync(source)) {
  console.error(`APK introuvable : ${source}`);
  process.exit(1);
}
mkdirSync('paquets', { recursive: true });
copyFileSync(source, sortie);
console.log(`${publication ? `APK de publication (${version})` : 'APK de débogage'} : ${resolve(sortie)}`);
