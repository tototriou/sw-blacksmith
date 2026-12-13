// Point d'entrée du service Discord, empaqueté par scripts/construire-api.mjs
// vers api/_paquet/discord.mjs, que charge la fonction api/discord.mjs.
// Les secrets viennent des variables d'environnement de Vercel, jamais du dépôt.

import { fr } from '../../src/i18n/fr';
import type { Monster } from '../../src/types';
import donneesMonstres from '../../public/data/monsters.json';
import { creerRouteur, lireSalonsDiffusion } from './service/routeur';
import { lireCle, lireClePanneauEnv } from './service/session';
import { creerEmojis } from './speedtune/emojis';

// Les monstres par `com2usId`, pour le compte rendu de siège : leur nom et leur
// portrait, d'où le bot tire ses émojis (comme `/speedtune`).
const parCom2us = new Map<number, Monster>();
for (const m of (donneesMonstres as unknown as { monsters: Monster[] }).monsters) if (m.com2usId != null && !parCom2us.has(m.com2usId)) parCom2us.set(m.com2usId, m);

// Créé une fois par instance : les caches en mémoire (droits, rôles, salons,
// 30 s) servent aux requêtes suivantes de la même instance.
let routeur: ReturnType<typeof creerRouteur> | null = null;

function obtenirRouteur() {
  if (!routeur) {
    const env = process.env;
    if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !env.DISCORD_BOT_TOKEN) throw new Error('variables Discord manquantes');
    routeur = creerRouteur({
      env: {
        clientId: env.DISCORD_CLIENT_ID,
        clientSecret: env.DISCORD_CLIENT_SECRET,
        jetonBot: env.DISCORD_BOT_TOKEN,
        cle: lireCle(env.CLE_SESSION),
        contournement: env.VERCEL_AUTOMATION_BYPASS_SECRET,
        salonsDiffusion: lireSalonsDiffusion(env.SALONS_DIFFUSION),
        clePanneau: lireClePanneauEnv(env.CLE_PANNEAU),
      },
      recuperer: (url, init) => fetch(url, init),
      maintenant: () => Date.now(),
      attendre: (ms) => new Promise((r) => setTimeout(r, ms)),
      t: fr,
      lectureEnCache: true,
      monstre: (id) => parCom2us.get(id) ?? null,
      emojis: creerEmojis((url, init) => fetch(url, init), env.DISCORD_CLIENT_ID.trim(), env.DISCORD_BOT_TOKEN.trim()),
    });
  }
  return routeur;
}

export default {
  async fetch(requete: Request): Promise<Response> {
    try {
      return await obtenirRouteur().traiter(requete);
    } catch (e) {
      // Le détail reste dans le journal de la fonction, jamais dans la réponse.
      console.error(e);
      return Response.json({ erreur: 'service' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};
