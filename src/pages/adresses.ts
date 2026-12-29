// Quelle page affiche une adresse, avant même que l'app soit là : src/main.tsx
// et le script que le build pose dans index.html (scripts/lib/prechargerApp.ts)
// s'en servent pour la demander d'avance. Un test tient cette table d'accord
// avec `parseHash` (src/pages/routes.ts), qui décide de ce qui s'affiche.
//
// ⚠️ Pur, sans import : la configuration de Vite le lit aussi.

export type ClePage =
  | 'accueil'
  | 'bestiaire'
  | 'rta'
  | 'siege'
  | 'arene'
  | 'compte'
  | 'objectifs'
  | 'equipes'
  | 'outils'
  | 'mecaniques'
  | 'nouveautes'
  | 'telecharger'
  | 'botDiscord'
  | 'swExporter'
  | 'parametres';

// Le début de l'adresse → sa page, le plus précis d'abord lu
// (`compte/objectifs`, puis `compte`). Tout le reste mène à l'accueil.
export const PAGE_PAR_DEBUT: Record<string, ClePage> = {
  bestiary: 'bestiaire',
  rta: 'rta',
  siege: 'siege',
  arene: 'arene',
  'arene-dimensionnelle': 'arene',
  compte: 'compte',
  'compte/objectifs': 'objectifs',
  'compte/equipes': 'equipes',
  outils: 'outils',
  mecaniques: 'mecaniques',
  releases: 'nouveautes',
  telecharger: 'telecharger',
  'bot-discord': 'botDiscord',
  'sw-exporter': 'swExporter',
  parametres: 'parametres',
};

export function pageDeLAdresse(hash: string): ClePage {
  const [segment, sous] = hash.replace(/^#\/?/, '').split('/');
  return PAGE_PAR_DEBUT[`${segment}/${sous}`] ?? PAGE_PAR_DEBUT[segment] ?? 'accueil';
}
