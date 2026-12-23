// Le chargement de monsters.json (src/hooks/useMonsters.ts) : le fichier se
// revalide à chaque ouverture, il ne se retélécharge pas.

import { chargerMonstres } from '../src/hooks/useMonsters';
import { egal, ok, titre } from './outils';

export async function testChargerMonstres() {
  titre('Données — monsters.json revalidé, pas retéléchargé');
  const fetchReel = globalThis.fetch;
  const demandes: [string, RequestCache | undefined][] = [];
  let statut = 200;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    demandes.push([url, init?.cache]);
    return new Response(JSON.stringify({ meta: { source: 'live' }, monsters: [{ id: 1 }] }), { status: statut });
  }) as typeof fetch;
  try {
    const lu = await chargerMonstres();
    egal(demandes, [['/data/monsters.json', 'no-cache']], 'le cache du navigateur sert, après accord du serveur');
    egal(lu.monsters.length, 1, 'les monstres sont rendus');
    statut = 500;
    ok(await chargerMonstres().then(() => false, () => true), 'une réponse en erreur est un échec, pas une liste vide');
  } finally {
    globalThis.fetch = fetchReel;
  }
}
