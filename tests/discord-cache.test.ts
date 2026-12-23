// Le cache en mémoire du service Discord (api/_source/service/cache.ts) : une
// valeur le temps de sa durée, puis plus rien n'en reste ; un nombre d'entrées
// borné ; un échec jamais gardé.

import { Cache, ENTREES_MAX } from '../api/_source/service/cache';
import { egal, ok, titre } from './outils';

export async function testDiscordCache() {
  titre('Service Discord — cache en mémoire, borné');
  let temps = 0;
  let calculs = 0;
  const cache = new Cache<number>(() => temps, 100, 3);
  const lire = (cle: string) => cache.obtenir(cle, async () => ++calculs);

  egal([await lire('a'), await lire('a')], [1, 1], 'dans sa durée : la même valeur, calculée une fois');
  temps = 50;
  await lire('b');
  temps = 100;
  egal([await lire('c'), cache.taille], [3, 2], 'une entrée expirée que personne ne redemande est retirée à l\'écriture suivante');
  egal(await lire('a'), 4, 'expirée puis redemandée : recalculée');
  egal([await lire('d'), cache.taille], [5, 3], 'au nombre maximal : la plus ancienne sort, la taille ne monte plus');
  egal([await lire('c'), await lire('a')], [3, 4], 'les plus récentes sont restées');
  egal(await lire('b'), 6, 'la plus ancienne était bien celle sortie');

  // Réécrite, une entrée redevient la plus récente.
  const rang = new Cache<string>(() => temps, 100, 2);
  await rang.obtenir('x', async () => 'x1');
  temps += 60;
  await rang.obtenir('y', async () => 'y1');
  temps += 50;
  await rang.obtenir('x', async () => 'x2');
  await rang.obtenir('z', async () => 'z1');
  egal(await rang.obtenir('x', async () => 'x3'), 'x2', 'une entrée réécrite prend le rang de sa réécriture');

  let refuser = (_: Error) => {};
  const echecs = new Cache<string>(() => temps, 100);
  const premier = echecs.obtenir('k', () => new Promise((_, non) => { refuser = non; })).catch(() => 'échec');
  temps += 100;
  await echecs.obtenir('k', async () => 'bon');
  refuser(new Error('panne'));
  egal([await premier, await echecs.obtenir('k', async () => 'recalculé')], ['échec', 'bon'], 'un échec tardif ne retire pas la valeur qui l\'a remplacé');
  await echecs.obtenir('e', async () => { throw new Error('panne'); }).catch(() => {});
  egal(await echecs.obtenir('e', async () => 'repris'), 'repris', 'un échec ne reste pas en cache');

  const long = new Cache<number>(() => temps, 30_000);
  for (let i = 0; i < ENTREES_MAX * 4; i++) await long.obtenir(`membre-${i}`, async () => i);
  ok(long.taille === ENTREES_MAX, `des milliers de membres dans la même durée : ${ENTREES_MAX} entrées au plus`);
}
