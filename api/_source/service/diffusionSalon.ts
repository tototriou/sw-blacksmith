// Les fichiers d'un salon de diffusion : ce qu'une application distribuée par un
// salon Discord lit pour savoir quelle version est la dernière, et dans quel
// message elle se trouve. Pur, testé (tests/discord-diffusion.test.ts).
// Fiche : docs/02-app/siege/feat-recommandations/service-discord.md § « Diffusion ».
//
// ⚠️ **Rien n'est téléchargé ni interprété** : un nom, une taille, le message
// qui porte le fichier. Jamais l'adresse du fichier : le membre le télécharge
// dans Discord, avec ses propres droits, et l'application bâtit elle-même le
// lien du message à partir des identifiants.

import type { MessageDiscord } from './recoSalon';
import { signer, type Cle } from './session';

// Un numéro de build : des chiffres, comme le `versionCode` d'un APK.
export const FORME_BUILD = /^\d{1,9}$/;

// La clé qui déchiffre la page d'une application distribuée par ce salon, rendue
// au seul membre qui le lit : un HMAC du secret `CLE_PANNEAU`, lié au salon et
// au numéro de build. Le build de l'application la recalcule à l'identique pour
// chiffrer sa page ; sans accès au salon, personne ne l'obtient, et la page
// reste illisible. ⚠️ Changer `CLE_PANNEAU` rend illisible toute page déjà
// construite : il est donc distinct de `CLE_SESSION` (le coupe-circuit des
// sessions), qui peut tourner sans casser les applications installées.
export function clePanneau(cle: Cle, salonId: string, build: string): Promise<string> {
  return signer(`panneau:${salonId}:${build}`, cle);
}

// Les fichiers rendus par lecture : les plus récents des 100 derniers messages.
export const FICHIERS_MAX = 25;
// Discord borne déjà un nom de fichier ; la réponse ne porte pas plus.
const NOM_MAX = 200;
const CDN_DISCORD = /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//;

export interface FichierDiffuse {
  nom: string;
  taille: number;
  messageId: string;
  // L'heure du message (Discord).
  date: string;
}

// Les messages arrivent du plus récent au plus ancien : les fichiers aussi.
// Tout auteur compte (un webhook, le bot, un membre) : c'est le droit d'écrire
// dans le salon qui décide de qui diffuse.
export function fichiersDiffuses(messages: MessageDiscord[]): FichierDiffuse[] {
  const out: FichierDiffuse[] = [];
  for (const m of messages) {
    for (const pj of m.attachments) {
      if (!CDN_DISCORD.test(pj.url)) continue;
      out.push({ nom: pj.filename.slice(0, NOM_MAX), taille: pj.size, messageId: m.id, date: m.timestamp });
      if (out.length === FICHIERS_MAX) return out;
    }
  }
  return out;
}
