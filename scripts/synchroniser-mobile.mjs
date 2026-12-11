// `npm run mobile:synchroniser` — prépare le projet Android (`mobile/android`)
// depuis le build du site, refait par le script npm avant ce lancement :
//
// 1. Capacitor y copie `dist/` et sa configuration (`cap sync android`) ;
// 2. les couleurs de l'écran de lancement y sont écrites depuis les jetons de
//    `src/index.css` (scripts/lib/couleursMobile.mjs).
//
// Rien de ce qui est écrit ici n'est suivi par Git (mobile/android/.gitignore).
// Ensuite : `npm run mobile:paquet`, ou Android Studio ouvert sur `mobile/android`.

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { couleursLancement, xmlCouleurs } from './lib/couleursMobile.mjs';

const capacitor = createRequire(import.meta.url).resolve('@capacitor/cli/bin/capacitor');
const sync = spawnSync(process.execPath, [capacitor, 'sync', 'android'], { stdio: 'inherit' });
if (sync.status !== 0) process.exit(sync.status ?? 1);

const ressources = join('mobile', 'android', 'app', 'src', 'main', 'res');
const { clair, sombre } = couleursLancement(readFileSync(join('src', 'index.css'), 'utf8'));
for (const [dossier, couleurs] of [['values', clair], ['values-night', sombre]]) {
  mkdirSync(join(ressources, dossier), { recursive: true });
  writeFileSync(join(ressources, dossier, 'couleurs_lancement.xml'), xmlCouleurs(couleurs));
}
console.log('Couleurs de l\'écran de lancement écrites depuis src/index.css.');
