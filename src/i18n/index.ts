// Point d'entrée des traductions : les dictionnaires par langue, chargés À LA
// DEMANDE (seule la langue affichée est téléchargée).
// Décision : docs/04-decisions/adr/traductions-par-dictionnaires.md.
//
// ⚠️ N'importer les deux dictionnaires que par `import type` : un import de valeur les
// remettrait dans le premier chargement (test : `testChargementALaDemande`).
//
// ⚠️ Une langue ajoutée = un fichier typé `Dictionnaire`, une entrée ici, une
// valeur de plus dans `LANGUES` (langue.ts) et son nom dans `NOM_LANGUE`.

import type { Dictionnaire } from './fr';
import type { Langue } from './langue';

export type { Dictionnaire } from './fr';
export * from './langue';

// Exporté pour les tests, qui en font échouer un.
export const CHARGEURS: Record<Langue, () => Promise<Dictionnaire>> = {
  fr: () => import('./fr').then((m) => m.fr),
  en: () => import('./en').then((m) => m.en),
};

const charges: Partial<Record<Langue, Dictionnaire>> = {};

export const dictionnaireCharge = (l: Langue): boolean => charges[l] !== undefined;

// Range un dictionnaire déjà en main (les tests, qui les importent d'emblée).
export function enregistrerDictionnaire(l: Langue, d: Dictionnaire) {
  charges[l] = d;
}

// Pour les tests du chargement : la langue redevient « pas encore chargée ».
export function oublierDictionnaire(l: Langue) {
  delete charges[l];
}

export async function chargerDictionnaire(l: Langue): Promise<void> {
  charges[l] ??= await CHARGEURS[l]();
}

export function dictionnaire(l: Langue): Dictionnaire {
  const d = charges[l];
  if (!d) throw new Error(`Dictionnaire « ${l} » demandé avant son chargement`);
  return d;
}

// Le nom de chaque langue DANS cette langue : on reconnaît la sienne même dans
// une interface qu'on ne lit pas.
export const NOM_LANGUE: Record<Langue, string> = { fr: 'Français', en: 'English' };
