// `npm run mobile:paquet` — construit l'APK de l'application Android depuis
// le projet synchronisé (le script npm refait le build et la synchronisation
// avant ce lancement), et le range dans le dossier `paquets` (non suivi), à côté des
// installeurs du bureau.
//
// ⚠️ Un APK de DÉBOGAGE, signé par la clé de débogage de la machine : il
// s'installe pour un essai, mais ne se publie pas et ne met pas à jour un APK
// construit ailleurs. Il faut un JDK 21 et le SDK d'Android (`ANDROID_HOME`,
// ou `mobile/android/local.properties`) ; Gradle télécharge le reste.

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const projet = join('mobile', 'android');
// `shell` sous Windows : `gradlew.bat` ne se lance pas sans lui.
const windows = process.platform === 'win32';
const gradle = spawnSync(windows ? 'gradlew.bat' : './gradlew', [':app:assembleDebug'], { cwd: projet, stdio: 'inherit', shell: windows });
if (gradle.status !== 0) process.exit(gradle.status ?? 1);

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const sortie = join('paquets', `SW-Blacksmith-${version}-debug.apk`);
mkdirSync('paquets', { recursive: true });
copyFileSync(join(projet, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'), sortie);
console.log(`APK de débogage : ${resolve(sortie)}`);
