// Les marqueurs de runes changés en jeu depuis la connexion — ce que
// bureau/swex.ts en lit dans le fichier live pour « Mon compte », interrupteur
// « Direct » coupé ou non (docs/02-app/bureau/feat-swex-direct.md). Sans
// Electron : tests/bureau-swex-direct.test.ts le lance sur un dossier temporaire.
//
// ⚠️ **Seuls les CHANGEMENTS partent**, jamais la liste entière : ceux de la
// connexion sont dans l'export, et la page ne touche que les runes nommées.

import { marqueursDeLaLigne, type MarqueursChanges } from '../plugin-swex/source/etatDirect';
import { lireLive, type LectureLive } from './swexLive';

export interface SuiviMarqueurs {
  lecture: LectureLive;
  // Le MÊME objet tant qu'aucune ligne ne touche un marqueur.
  changes: MarqueursChanges;
}

// Lève si le fichier n'est pas lisible.
export async function suivreMarqueurs(chemin: string, avant: SuiviMarqueurs | null): Promise<SuiviMarqueurs> {
  const { lecture, debut, lignes } = await lireLive(chemin, avant?.lecture ?? null);
  const suite = debut ? null : avant;
  let changes = suite?.changes ?? { runes: {}, noms: {} };
  // La première ligne du fichier est la connexion, de plusieurs Mo.
  for (const ligne of suite ? lignes : lignes.slice(1)) {
    const c = marqueursDeLaLigne(ligne);
    if (c) changes = { runes: { ...changes.runes, ...c.runes }, noms: { ...changes.noms, ...c.noms } };
  }
  return { lecture, changes };
}
