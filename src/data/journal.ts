// Le journal des versions : sa forme, et son chargement À LA DEMANDE. Les
// textes sont dans releases.ts (français) et releases.en.ts (anglais), seuls
// téléchargés quand la page « Nouveautés » les demande.
//
// ⚠️ N'importer ces deux fichiers par leur valeur que d'ici, par `import()` :
// sinon le journal entier revient dans le premier chargement (test :
// `testChargementALaDemande`). L'accueil et « Télécharger » n'ont besoin que de
// `__DERNIERE_PUBLICATION__`, calculée au build (vite.config.ts).

import type { Langue } from '../i18n/langue';

export type ChangeKind = 'feat' | 'fix' | 'docs';

export interface ReleaseChange {
  kind: ChangeKind;
  scope: string; // « Siège », « Mon compte »… dans la langue du journal, comme l'interface
  text: string; // ce que ça change POUR LE JOUEUR, pas le détail technique
}

export interface Release {
  // ⚠️ `null` tant que le numéro n'est PAS DÉCIDÉ. Une version se développe
  // sans savoir si elle sortira en corrective ou en mineure — c'est ce qu'elle
  // contient à la fin qui tranche. Écrire un numéro d'avance oblige à le
  // corriger en route ; `null` dit simplement « pas encore fixé », et la page
  // affiche « En préparation ». Le numéro s'écrit ici au moment de publier.
  version: string | null; // « 1.1.0 »
  date: string; // ISO court, « 2026-08-09 »
  title: string; // résumé en une ligne
  highlights?: string[]; // 1 à 3 points mis en avant
  changes: ReleaseChange[];
  // ⚠️ `false` quand AUCUN tag Git ne correspond : le lien « GitHub ↗ » est
  // alors masqué au lieu de mener à un 404. C'est le cas de la 1.0.0, publiée
  // avant que le dépôt existe. Une version en préparation (`version: null`) n'a
  // pas de tag non plus : le lien est masqué sans avoir à le préciser.
  tag?: boolean;
}

// Libellé d'une version pour l'interface : « v1.4.0 », ou, tant que le numéro
// n'est pas tranché, `enPreparation` (« En préparation », du dictionnaire).
// ⚠️ Le « v » est porté ICI et non par l'appelant : préfixé en dur, il donnait
// « vEn préparation ».
export function libelleVersion(version: string | null, enPreparation: string): string {
  return version === null ? enPreparation : `v${version}`;
}

// La couleur de chaque sorte de changement ; son nom vient du dictionnaire
// (`nouveautes.sortes`).
export const CHANGE_META: Record<ChangeKind, { color: string }> = {
  feat: { color: 'text-good' },
  fix: { color: 'text-warn' },
  docs: { color: 'text-ink-dim' },
};

// La dernière version PUBLIÉE, pas la tête du journal : une version en
// préparation est en tête sans être en ligne.
export interface DernierePublication {
  version: string | null;
  titre: Record<Langue, string>;
}

export function dernierePublication(fr: readonly Release[], en: readonly Release[]): DernierePublication {
  const i = Math.max(0, fr.findIndex((r) => r.version !== null));
  return { version: fr[i].version, titre: { fr: fr[i].title, en: en[i].title } };
}

// ⚠️ **Un journal par langue**, de même forme : une version, une ligne ajoutée
// dans releases.ts s'ajoute aussi dans releases.en.ts, au même rang (test :
// `testJournalAligne`).
const CHARGEURS: Record<Langue, () => Promise<Release[]>> = {
  fr: () => import('./releases').then((m) => m.RELEASES),
  en: () => import('./releases.en').then((m) => m.RELEASES_EN),
};

const charges: Partial<Record<Langue, Release[]>> = {};

export const journalCharge = (l: Langue): Release[] | null => charges[l] ?? null;

// Range un journal déjà en main (les tests, qui les importent d'emblée).
export function enregistrerJournal(l: Langue, j: Release[]) {
  charges[l] = j;
}

export async function chargerJournal(l: Langue): Promise<Release[]> {
  return (charges[l] ??= await CHARGEURS[l]());
}
