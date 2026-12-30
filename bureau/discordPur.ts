// La connexion à Discord de l'application de bureau, ce qui se décide sans
// Electron (testé : tests/bureau-discord.test.ts). Le branchement :
// bureau/discord.ts. Spec : docs/02-app/bureau/README.md § « Discord ».
//
// L'app n'a ni cookie ni origine web : elle garde la session du service
// elle-même, et l'envoie en `Authorization: Bearer`. La page ne la voit
// jamais : elle demande une route, le processus principal l'appelle.

import { createHash, randomBytes } from 'node:crypto';
import { SERVICE_PAR_DEFAUT } from '../src/lib/discordConnexion';

// Partagé avec l'application Android : src/lib/discordConnexion.ts.
export {
  SERVICE_PAR_DEFAUT, ENTETE_SESSION, adresseConnexion, adresseInvitation, codeColle, routeAutorisee, CORPS_COMPTE_RENDU_MAX, CORPS_SIEGE_MAX, CORPS_PUBLICATION_MAX, corpsAutorise, corpsTropGros, creerAppelsSession,
} from '../src/lib/discordConnexion';

// L'adresse du service : la production, sauf une autre donnée par
// `SWBLACKSMITH_SERVICE_DISCORD` (`vercel dev` en développement, le faux
// service de la preuve). `https`, ou `http` sur la machine seulement.
export function adresseService(valeur: string | undefined): string {
  if (!valeur) return SERVICE_PAR_DEFAUT;
  try {
    const u = new URL(valeur);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol === 'https:' || (u.protocol === 'http:' && local)) return u.origin;
  } catch {
    /* illisible : la production */
  }
  return SERVICE_PAR_DEFAUT;
}

// Le secret de la connexion en cours (32 octets aléatoires) et son empreinte,
// le défi, seul envoyé au navigateur : le code que le site affichera ne
// s'échange que contre ce secret, qui ne quitte jamais le processus principal.
export function nouveauSecret(): { secret: string; defi: string } {
  const secret = randomBytes(32).toString('base64url');
  return { secret, defi: createHash('sha256').update(secret).digest('base64url') };
}

// Le système sait-il chiffrer la session ? Sous Linux sans trousseau,
// Electron se rabat sur une clé connue de tous (`basic_text`) : la session
// reste alors en mémoire, jamais écrite.
export function chiffrementSur(disponible: boolean, plateforme: string, stockage: string | null): boolean {
  return disponible && !(plateforme === 'linux' && (stockage === 'basic_text' || stockage === 'unknown'));
}

// `discord.json` : la session chiffrée par le système, en base64. Relu avec
// méfiance.
export function lireFichierSession(brut: unknown): string | null {
  const s = (brut as { session?: unknown } | null)?.session;
  return typeof s === 'string' && /^[A-Za-z0-9+/=]{1,8000}$/.test(s) ? s : null;
}
