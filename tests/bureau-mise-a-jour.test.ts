// La mise à jour de l'application de bureau, côté page
// (src/components/BlocApplication.tsx).
//
// ⚠️ Ce que le bloc « Application » des Réglages promet : la mise à jour
// remise à plus tard reste faisable ICI, le bouton ne disparaît jamais, et
// rien ne se télécharge sans un clic sur « Mettre à jour ».

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { actionPeriodique, DELAI_VERIFICATION_MS, PAS_CONTROLE_MS, type PhaseVerifiee } from '../bureau/miseAJourPur';
import { presentationMiseAJour } from '../src/components/BlocApplication';
import { TELECHARGEMENTS } from '../src/lib/bureau';
import { egal, ok, titre } from './outils';
import { fr } from '../src/i18n/fr';

export default function testBureauMiseAJour() {
  titre('bureau · mise à jour — le bloc « Application », phase par phase');
  const v = '2.0.1';
  const cas: [Parameters<typeof presentationMiseAJour>[0], string, boolean][] = [
    [null, 'Rechercher', true],
    [{ phase: 'aucune', version: '2.0.0' }, 'Rechercher', true],
    [{ phase: 'recherche', version: '2.0.0' }, 'Recherche…', false],
    [{ phase: 'a-jour', version: '2.0.0' }, 'Rechercher', true],
    [{ phase: 'injoignable', version: '2.0.0' }, 'Rechercher', true],
    [{ phase: 'disponible', version: v }, 'Mettre à jour', true],
    [{ phase: 'telechargement', version: v }, 'Téléchargement…', false],
    [{ phase: 'prete', version: v }, 'Redémarrer', true],
    [{ phase: 'echec', version: v }, 'Réessayer', true],
  ];
  for (const [etat, libelle, actif] of cas) {
    const p = presentationMiseAJour(etat, fr);
    const nom = etat?.phase ?? 'rien reçu';
    egal(p.libelle, libelle, `${nom} : « ${libelle} »`);
    egal(!!p.action, actif, `${nom} : bouton ${actif ? 'actif' : 'désactivé — mais affiché'}`);
    ok(p.texte.length > 0, `${nom} : une ligne d'explication (hauteur constante)`);
  }
  ok(presentationMiseAJour({ phase: 'disponible', version: v }, fr).texte.includes(v), 'disponible : la version est dite');
  ok(presentationMiseAJour({ phase: 'prete', version: v }, fr).texte.includes('fermeture'), 'prête : installée à la fermeture, dit');

  titre('bureau · mise à jour — rien sans un clic');
  // Aucune phase ne télécharge d'elle-même : seules « disponible » et
  // « echec » mènent à un téléchargement, et seulement par leur bouton.
  const versTelechargement = cas.filter(([e]) => {
    const p = presentationMiseAJour(e, fr);
    return p.libelle === 'Mettre à jour' || p.libelle === 'Réessayer';
  });
  egal(versTelechargement.map(([e]) => e?.phase), ['disponible', 'echec'], 'seuls « disponible » et « echec » proposent de télécharger');

  titre('bureau · mise à jour — la vérification quotidienne');
  egal(DELAI_VERIFICATION_MS, 24 * 3600 * 1000, 'délai : 24 h depuis la dernière recherche');
  ok(PAS_CONTROLE_MS > 0 && PAS_CONTROLE_MS <= 3600 * 1000, 'contrôle au moins toutes les heures : au plus 25 h entre deux recherches');
  const t = 1_000_000_000_000;
  const jour = DELAI_VERIFICATION_MS;
  const attendu: [PhaseVerifiee | null, string][] = [
    [null, 'chercher'],
    ['aucune', 'chercher'],
    ['a-jour', 'chercher'],
    ['injoignable', 'chercher'],
    ['disponible', 'rappeler'],
    ['echec', 'rappeler'],
    ['recherche', 'rien'],
    ['telechargement', 'rien'],
    ['prete', 'rien'],
  ];
  for (const [phase, action] of attendu) {
    const nom = phase ?? 'rien reçu';
    egal(actionPeriodique(phase, t, t + jour - 1), 'rien', `${nom} : rien avant 24 h`);
    egal(actionPeriodique(phase, t, t + jour), action, `${nom} : 24 h passées → ${action}`);
    egal(actionPeriodique(phase, t, t + 3 * jour), action, `${nom} : plusieurs jours (veille) → ${action}`);
  }
  egal(actionPeriodique('a-jour', t, t - 1000), 'chercher', 'horloge reculée : compte comme un délai écoulé');
  // Une version proposée n'est jamais recherchée à nouveau : une recherche
  // qui échouerait hors ligne effacerait l'offre.
  ok(attendu.every(([p, a]) => (p === 'disponible' || p === 'echec') === (a === 'rappeler')), 'seules les versions proposées sont rappelées');

  // L'accueil du site télécharge le fichier par une
  // adresse FIXE. Ses noms doivent être ceux qu'electron-builder produit.
  titre('bureau · téléchargements — l\'accueil vise les fichiers construits');
  const config = readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8');
  const nom = (cible: string) => {
    const bloc = config.split(/\n(?=\S)/).find((b) => b.startsWith(`${cible}:`)) ?? '';
    return bloc.match(/artifactName:\s*(\S+)/)?.[1];
  };
  egal(nom('nsis'), 'SW-Blacksmith-Setup.${ext}', 'installeur Windows : nom sans version');
  egal(nom('linux'), 'SW-Blacksmith.${ext}', 'paquets Linux : nom sans version');
  ok(TELECHARGEMENTS.windows.endsWith('/releases/latest/download/SW-Blacksmith-Setup.exe'), 'Windows : la dernière release, le fichier construit');
  ok(TELECHARGEMENTS.linux.endsWith('/releases/latest/download/SW-Blacksmith.deb'), 'Linux : le .deb de la dernière release');
  ok(TELECHARGEMENTS.linuxAppImage.endsWith('/releases/latest/download/SW-Blacksmith.AppImage'), 'Linux, autres distributions : l’AppImage de la dernière release');
  ok(TELECHARGEMENTS.android.endsWith('/releases/latest/download/SW-Blacksmith.apk'), 'Android : l’APK de la dernière release');

  // Les deux paquets Linux sont construits, et publiés. Sans l'AppImage, celles
  // déjà installées ne recevraient plus de mise à jour ; un `.deb` sans
  // mainteneur ne se construit pas.
  titre('bureau · paquets Linux — .deb et AppImage, construits et publiés');
  const blocLinux = config.split(/\n(?=\S)/).find((b) => b.startsWith('linux:')) ?? '';
  egal(blocLinux.match(/^\s+target:\s*\[([^\]]*)\]/m)?.[1].split(',').map((s) => s.trim()), ['deb', 'AppImage'], 'cibles Linux : le .deb, puis l’AppImage');
  ok(/^\s+maintainer:\s*\S.* <[^@\s>]+@[^@\s>]+>$/m.test(blocLinux), 'mainteneur du .deb : « Nom <adresse> »');
  const flux = readFileSync(join(process.cwd(), '.github', 'workflows', 'bureau.yml'), 'utf8').replace(/\r\n/g, '\n');
  const fichiersLinux = flux.match(/- os: ubuntu-latest\s*\n\s+fichiers: \|\n((?:\s+paquets\/\S+\n)+)/)?.[1].trim().split(/\s+/);
  egal(fichiersLinux, ['paquets/*.deb', 'paquets/*.AppImage', 'paquets/latest-linux.yml'], 'publication : le .deb, l’AppImage et `latest-linux.yml`');
  // L'APK : construit signé au tag, sous le nom que la page télécharge, et
  // attaché par le même job que l'app de bureau, qui part même sans lui.
  ok(/npm run mobile:publication/.test(flux) && /path: paquets\/SW-Blacksmith\.apk/.test(flux), 'publication : l’APK signé, `SW-Blacksmith.apk`');
  ok(/secrets\.ANDROID_CLE\b/.test(flux) && /secrets\.ANDROID_CLE_MOT_DE_PASSE/.test(flux), 'la clé de l’APK vient des secrets du dépôt');
  ok(/needs: \[construire, android\]/.test(flux) && /if: \$\{\{ !cancelled\(\) && needs\.construire\.result == 'success' \}\}/.test(flux), 'l’app de bureau est publiée même si l’APK manque');
  const scriptMobile = readFileSync(join(process.cwd(), 'scripts', 'construire-mobile.mjs'), 'utf8');
  ok(scriptMobile.includes("join('paquets', 'SW-Blacksmith.apk')") && scriptMobile.includes(':app:assembleRelease'), 'le script range l’APK de publication sous ce nom');
  const gradle = readFileSync(join(process.cwd(), 'mobile', 'android', 'app', 'build.gradle'), 'utf8');
  ok(gradle.includes("System.getenv('ANDROID_CLE_FICHIER')") && gradle.includes("keyAlias 'swblacksmith'"), 'Gradle signe avec la clé donnée par l’environnement, jamais une clé du dépôt');
  const publish = config.match(/publish:\s*\n\s+provider:\s*(\S+)\s*\n\s+owner:\s*(\S+)\s*\n\s+repo:\s*(\S+)/);
  ok(!!publish && TELECHARGEMENTS.windows.startsWith(`https://github.com/${publish[2]}/${publish[3]}/`), 'même dépôt que la mise à jour (`publish`)');
}
