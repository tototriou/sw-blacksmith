// Les sièges d'un salon `blacksmith-siege…` : l'index tiré des messages du bot,
// et ce qu'une publication poste. Pur, testé (tests/discord-sieges.test.ts).
// Fiche : docs/02-app/siege/feat-recommandations/service-discord.md § « Sièges ».
//
// ⚠️ **Un seul message du bot par siège** (décision de l'utilisateur) : une
// version plus complète remplace l'ancienne, que le bot supprime. Les messages
// du bot d'un salon sont ainsi tout l'historique de ses sièges.
// ⚠️ **Seuls les messages du bot comptent** : un fichier déposé à la main n'est
// pas un siège. Ce que l'index sait d'un siège (son match, son début, sa
// complétude) est dans le NOM du fichier, écrit par le service à partir d'un
// fichier validé : l'index se dresse sans rien télécharger, et aucun texte d'un
// membre (pseudo, contenu) n'y entre.

import { comparerCompletude, type Completude } from '../../../src/lib/siegePublie';
import type { MessageDiscord } from './recoSalon';

export const PREFIXE_SALON_SIEGES = 'blacksmith-siege';
// Les messages lus pour dresser l'index : 100 par appel à Discord, 5 appels au
// plus. Un siège par message : des années de sièges.
export const PAGES_MAX = 5;
const CDN_DISCORD = /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//;
const FORME_NOM = /^siege-(\d{1,20})-(\d{1,15})-(\d{1,9})-(\d{1,9})-(\d{1,12})\.json$/;

export interface EntreeSiege {
  matchId: number;
  // Le début du siège (heure du jeu, en secondes ; 0 : inconnu).
  debut: number;
  completude: Completude;
  messageId: string;
  // L'heure de la publication (Discord).
  date: string;
}

export const nomFichierSiege = (matchId: number, debut: number | null, c: Completude) =>
  `siege-${matchId}-${Math.max(0, Math.floor(debut ?? 0))}-${c.combats}-${c.connus}-${Math.floor(c.suivi)}.json`;

export function lireNomFichierSiege(nom: string): Omit<EntreeSiege, 'messageId' | 'date'> | null {
  const m = FORME_NOM.exec(nom);
  if (!m) return null;
  const [matchId, debut, combats, connus, suivi] = m.slice(1).map(Number);
  return Number.isSafeInteger(matchId) ? { matchId, debut, completude: { combats, connus, suivi } } : null;
}

// Chaque siège publié par le bot, du plus récent publié au plus ancien (l'ordre
// des messages de Discord) ; un message qui n'en porte pas est ignoré.
export function entreesSieges(messages: MessageDiscord[], botId: string): EntreeSiege[] {
  return messages.flatMap((m) => {
    if (m.author.id !== botId) return [];
    for (const pj of m.attachments) {
      const lu = CDN_DISCORD.test(pj.url) ? lireNomFichierSiege(pj.filename) : null;
      if (lu) return [{ ...lu, messageId: m.id, date: m.timestamp }];
    }
    return [];
  });
}

// Le siège retenu de chaque match : le plus complet ; à égalité, le plus récent
// publié (le premier : les entrées vont du plus récent au plus ancien). Deux
// messages d'un même siège n'arrivent que si deux publications se sont croisées.
export function meilleursSieges(entrees: EntreeSiege[]): EntreeSiege[] {
  const parMatch = new Map<number, EntreeSiege>();
  for (const e of entrees) {
    const deja = parMatch.get(e.matchId);
    if (!deja || comparerCompletude(e.completude, deja.completude) > 0) parMatch.set(e.matchId, e);
  }
  return [...parMatch.values()].sort((a, b) => b.debut - a.debut);
}

// Le texte du message d'une publication : qui a publié, par une mention qui ne
// notifie personne. Dans la langue du serveur ; aucun texte venu du fichier.
export function messageSiege(membreId: string, miseAJour: boolean, langueServeur: string | undefined): string {
  const qui = `<@${membreId}>`;
  if ((langueServeur ?? '').startsWith('fr')) return miseAJour ? `Siège complété par ${qui}` : `Siège publié par ${qui}`;
  return miseAJour ? `Siege completed by ${qui}` : `Siege published by ${qui}`;
}
