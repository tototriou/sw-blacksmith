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
// dans le salon qui décide de qui diffuse. Le plafond des clés est plus strict
// (plafondBuild).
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

// Un message tel que Discord le rend, avec ce qui dit qui l'a posté.
export interface MessageDiffusion extends MessageDiscord {
  type: number;
  webhook_id?: string;
  application_id?: string;
  interaction_metadata?: unknown;
  flags?: number;
}

// Un message relayé d'un autre salon par un suivi de salon (drapeau IS_CROSSPOST).
const RELAYE = 1 << 1;

// Le message d'un webhook entrant, et de lui seul : ni un membre, ni le bot, ni
// une application (réponse ou suite d'une commande, application installée par un
// membre, webhook d'une application), ni un relais d'un autre salon.
export function deWebhookEntrant(m: MessageDiffusion): boolean {
  return !!m.webhook_id && m.type === 0 && !m.application_id && m.interaction_metadata == null && ((m.flags ?? 0) & RELAYE) === 0;
}

// Un nom qui finit exactement par `-build<N>.apk` : N de 1 à 9 chiffres, collés à
// `-build`, rien après.
const NOM_BUILD = /-build(\d{1,9})\.apk$/;

// Le plafond des clés : le plus grand numéro de build des fichiers qu'un webhook
// entrant a déposés, hébergés par Discord, lu sur le nom d'origine (jamais tronqué,
// ni borné à FICHIERS_MAX). `null` : aucun fichier qui compte.
// Fiche : service-discord.md § « Diffusion », la clé n'est rendue que jusqu'au
// dernier build déposé.
export function plafondBuild(messages: MessageDiffusion[]): number | null {
  let plafond: number | null = null;
  for (const m of messages) {
    if (!deWebhookEntrant(m)) continue;
    for (const pj of m.attachments) {
      if (!CDN_DISCORD.test(pj.url)) continue;
      const n = NOM_BUILD.exec(pj.filename);
      if (n && (plafond === null || Number(n[1]) > plafond)) plafond = Number(n[1]);
    }
  }
  return plafond;
}

// La clé est-elle due pour ce build ? Le build a la forme FORME_BUILD, et, lu
// comme un nombre, ne dépasse pas le plafond. (Le HMAC, lui, porte sur la chaîne
// reçue, sans normalisation.)
export function buildCouvert(build: string, plafond: number | null): boolean {
  return FORME_BUILD.test(build) && plafond !== null && Number(build) <= plafond;
}
