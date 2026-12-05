// Les équipes du jeu, tenues par le plugin SWEX dans le fichier live — ce que
// bureau/swex.ts en lit pour tenir les pages de l'app à jour pendant la partie
// (docs/02-app/bureau/feat-swex-direct.md). Sans Electron :
// tests/bureau-swex-direct.test.ts le lance sur un dossier temporaire.
//
// ⚠️ **Le compte entier ne se relit qu'à un changement d'équipe.** Une meule ou
// une vente ajoute une ligne au même fichier, plusieurs fois par minute : seules
// les lignes ajoutées se lisent, pour savoir si l'une touche les équipes.

import { promises } from 'node:fs';
import { changeLesEquipes, depuisLignesLive, versExport } from '../plugin-swex/source/etatDirect';
import { lireLive, type LectureLive } from './swexLive';
import { enteteLive } from './swexPur';

// Ce qu'on a lu du fichier live : l'heure serveur de sa connexion, et combien
// de ses lignes changent les équipes.
export interface SuiviEquipes {
  lecture: LectureLive;
  connexion: number | null;
  changements: number;
}

// Lève si le fichier n'est pas lisible.
export async function suivreEquipes(chemin: string, avant: SuiviEquipes | null): Promise<SuiviEquipes> {
  const { lecture, debut, lignes } = await lireLive(chemin, avant?.lecture ?? null);
  const suite = debut || !avant ? null : avant;
  return {
    lecture,
    connexion: suite ? suite.connexion : enteteLive((lignes[0] ?? '').slice(0, 512))?.t ?? null,
    // La première ligne du fichier est la connexion, de plusieurs Mo.
    changements: (suite?.changements ?? 0) + (suite ? lignes : lignes.slice(1)).filter(changeLesEquipes).length,
  };
}

// Ce qui distingue un changement du précédent, d'une session à l'autre — pas
// l'heure seule : deux changements tiennent dans une seconde. `null` : aucun
// changement depuis la connexion.
export function cleEquipes(s: SuiviEquipes): string | null {
  return s.changements > 0 ? `${s.connexion ?? ''}:${s.changements}` : null;
}

// Le compte du fichier live, sous la forme d'un export ; `null` s'il n'en est
// pas un.
export async function exportDuLive(chemin: string): Promise<{ texte: string; t: number | null } | null> {
  const compte = depuisLignesLive((await promises.readFile(chemin, 'utf8')).split('\n'));
  return compte ? { texte: JSON.stringify(versExport(compte)), t: compte.tvalue } : null;
}
