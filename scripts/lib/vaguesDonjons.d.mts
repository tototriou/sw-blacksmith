// Types de vaguesDonjons.mjs (écrit en JavaScript : le script de données le charge par `node`).

import type { EnnemiBrut, NiveauBrut } from '../../src/lib/donjon/donjons';

export declare const NIVEAUX_SUIVIS: number[];
/** `null` si une stat manque ou n'est pas un nombre. */
export declare function normaliserEnnemi(brut: Record<string, unknown>): EnnemiBrut | null;
/** Lève si le niveau n'a pas de vague, ou si une vague est vide ou illisible. */
export declare function normaliserNiveau(brut: Record<string, unknown>): NiveauBrut;
