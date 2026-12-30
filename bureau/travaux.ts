// Le travail gardé de chaque compte : une session par identifiant, rangée quand
// on passe à un autre compte et reprise quand on y revient (bureau/session.ts).
// Spec : docs/02-app/transverse/feat-travail-par-compte.md.
//
// Sans Electron : testé par tests/travail-par-compte.test.ts.
//
// ⚠️ **« Garder mes données » refusé, rien ne s'écrit** : le travail rangé ne vit
// qu'en mémoire, jusqu'à la fermeture de l'app.

import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ecrireSansRisque, idCompteValide } from './sessionPur';

export interface Travaux {
  ranger: (id: string, texte: string) => Promise<void>;
  lire: (id: string) => string | null;
  conserver: (oui: boolean) => Promise<void>;
  oublier: () => void;
}

export function travauxParCompte(dossier: string): Travaux {
  const memoire = new Map<string, string>();
  // `null` : la page n'a pas encore dit si elle conserve.
  let conserve: boolean | null = null;
  const chemin = (id: string) => join(dossier, `${id}.json`);
  const effacer = () => rmSync(dossier, { recursive: true, force: true });

  const lireDisque = (id: string) => {
    try {
      return readFileSync(chemin(id), 'utf8');
    } catch {
      return null; // jamais rangé
    }
  };
  const surDisque = () => {
    try {
      return readdirSync(dossier).flatMap((f) => (f.endsWith('.json') && idCompteValide(f.slice(0, -5)) ? [f.slice(0, -5)] : []));
    } catch {
      return [];
    }
  };
  const ecrire = async (id: string, texte: string) => {
    mkdirSync(dossier, { recursive: true });
    await ecrireSansRisque(chemin(id), texte);
  };

  return {
    // Lève si l'écriture échoue : l'appelant ne change alors pas de compte.
    async ranger(id, texte) {
      if (!conserve) memoire.set(id, texte);
      else {
        await ecrire(id, texte);
        // Une copie restée là (disque refusé plus tôt) masquerait celle-ci.
        memoire.delete(id);
      }
    },
    // La mémoire d'abord : plus récente que le disque quand les deux existent.
    lire: (id) => memoire.get(id) ?? lireDisque(id),
    // Accepté : ce qui était en mémoire s'écrit. Refusé en cours d'usage : le
    // disque s'efface, et le travail reste en mémoire, comme celui de la page.
    // Refusé dès l'ouverture : l'app démarre vide.
    async conserver(oui) {
      const avant = conserve;
      conserve = oui;
      if (oui) {
        for (const [id, texte] of [...memoire]) {
          await ecrire(id, texte);
          // Rangé de nouveau pendant l'écriture : la version récente reste.
          if (memoire.get(id) === texte) memoire.delete(id);
        }
        return;
      }
      if (avant) {
        for (const id of surDisque()) {
          const texte = memoire.has(id) ? null : lireDisque(id);
          if (texte !== null) memoire.set(id, texte);
        }
      }
      effacer();
    },
    oublier() {
      memoire.clear();
      effacer();
    },
  };
}
