// Les pages, chargées à la demande : chacune est un fichier à part du build,
// que le premier écran n'attend plus. App.tsx les affiche par
// `composantALaDemande` ; src/main.tsx demande celle de l'adresse en même temps
// que l'app, puis les autres une fois l'écran affiché.
// Voir docs/02-app/transverse/feat-navigation/chargement-des-pages.md.
//
// ⚠️ Rien d'autre que des `import()` ici : src/main.tsx l'importe avant d'avoir
// appliqué une session chargée, et une page importée d'emblée lirait les
// réglages trop tôt.

import { moduleALaDemande, type ModuleALaDemande } from '../lib/moduleALaDemande';

export const PAGES = {
  accueil: moduleALaDemande(() => import('./HomePage')),
  bestiaire: moduleALaDemande(() => import('./BestiaryPage')),
  rta: moduleALaDemande(() => import('./RtaPage')),
  siege: moduleALaDemande(() => import('./SiegePage')),
  arene: moduleALaDemande(() => import('./ArenePage')),
  compte: moduleALaDemande(() => import('./AccountPage')),
  objectifs: moduleALaDemande(() => import('../components/account/ObjectifsSection')),
  equipes: moduleALaDemande(() => import('../components/account/equipes/EquipesSection')),
  outils: moduleALaDemande(() => import('./OutilsPage')),
  mecaniques: moduleALaDemande(() => import('./MechanicsPage')),
  nouveautes: moduleALaDemande(() => import('./ReleasesPage')),
  telecharger: moduleALaDemande(() => import('./TelechargerPage')),
  botDiscord: moduleALaDemande(() => import('./BotDiscordPage')),
  swExporter: moduleALaDemande(() => import('./SwExporterPage')),
  parametres: moduleALaDemande(() => import('./SettingsPage')),
};

// Le speed tuning ouvert par la palette, au-dessus de n'importe quelle page.
export const DIALOGUES = {
  speedTune: moduleALaDemande(() => import('../components/outils/SpeedTuneModale')),
};

// Le premier segment de l'adresse → sa page. Une adresse inconnue mène à
// l'accueil, comme `parseHash` (App.tsx) ; un test garde les deux d'accord.
const PAR_SEGMENT: Record<string, keyof typeof PAGES> = {
  bestiary: 'bestiaire',
  rta: 'rta',
  siege: 'siege',
  arene: 'arene',
  'arene-dimensionnelle': 'arene',
  compte: 'compte',
  outils: 'outils',
  mecaniques: 'mecaniques',
  releases: 'nouveautes',
  telecharger: 'telecharger',
  'bot-discord': 'botDiscord',
  'sw-exporter': 'swExporter',
  parametres: 'parametres',
};

export function pageDeLAdresse(hash: string): keyof typeof PAGES {
  const [segment, sous] = hash.replace(/^#\/?/, '').split('/');
  if (segment === 'compte' && (sous === 'objectifs' || sous === 'equipes')) return sous;
  return PAR_SEGMENT[segment] ?? 'accueil';
}

// Toutes les pages, l'une après l'autre : ce qui est demandé par un clic ne
// partage pas le réseau avec quinze téléchargements. Un échec n'interrompt pas
// la suite : la page se redemandera à son ouverture.
export async function chargerToutesLesPages(): Promise<void> {
  for (const m of [...Object.values(PAGES), ...Object.values(DIALOGUES)] as ModuleALaDemande<unknown>[]) {
    await m.charger().catch(() => {});
  }
}

// Le reste de l'app, une fois le premier écran affiché et le navigateur au
// repos : ouvrir une page redevient immédiat, et possible même si le réseau est
// coupé entre-temps. Pas si l'utilisateur a demandé d'économiser ses données.
export function chargerLeResteAuRepos(): void {
  const connexion = (navigator as { connection?: { saveData?: boolean } }).connection;
  if (connexion?.saveData) return;
  const lancer = () => void chargerToutesLesPages();
  // Safari n'a pas `requestIdleCallback`.
  if (typeof requestIdleCallback === 'function') requestIdleCallback(lancer, { timeout: 5000 });
  else setTimeout(lancer, 2000);
}
