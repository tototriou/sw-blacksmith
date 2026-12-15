// Les sections de la box : ce qui compte en tête, nat5 Lumière/Ténèbres de
// parchemin, nat5, nat4 Lumière/Ténèbres, nat4, puis le reste.

import { Monster } from '../src/types';
import { ORDRE_SECTIONS, enSections, estNat5LdGratuit, sectionDe } from '../src/lib/monsterSections';
import { egal, monstersJson, ok, titre } from './outils';

type M = Pick<Monster, 'name' | 'naturalStars' | 'element' | 'com2usId'>;
const mon = (name: string, naturalStars: number | null, element: Monster['element'], com2usId: number | null = null): M => ({ name, naturalStars, element, com2usId });

export default function testMonstreSections() {
  titre('box — les sections');
  egal(ORDRE_SECTIONS, ['nat5ld', 'nat5', 'nat4ld', 'nat4', 'reste'], 'l’ordre : nat5 LD, nat5, nat4 LD, nat4, le reste');
  egal(
    [mon('a', 5, 'light'), mon('b', 5, 'dark'), mon('c', 5, 'fire'), mon('d', 4, 'dark'), mon('e', 4, 'wind'), mon('f', 3, 'light'), mon('g', null, 'dark'), mon('h', 5, 'unknown')].map(sectionDe),
    ['nat5ld', 'nat5ld', 'nat5', 'nat4ld', 'nat4', 'reste', 'reste', 'reste'],
    'la rareté NATURELLE et l’élément ; une rareté ou un élément inconnus vont au reste',
  );
  // Une 2A garde la section de sa rareté naturelle.
  egal(sectionDe(mon('2A', 4, 'water')), 'nat4', 'une 2A d’un nat4 reste dans les nat4');

  // Les nat5 Lumière/Ténèbres GRATUITS vont dans les nat5 : la table curée,
  // vérifiée contre les données (chaque entrée désigne bien un nat5 LD jouable).
  const donnees = monstersJson() as Monster[];
  const parId = (id: number) => donnees.find((m) => m.com2usId === id)!;
  const gratuits = [
    [19215, 'Veromos'], [21814, 'Jeanne'], [28915, 'Gapsoo'], // fusions
    [19214, 'Elsharion'], [23015, 'Eirgar'], [27814, 'Frederic'], // pièces antiques
    [30215, 'Ryomen Sukuna'], // événement de la collab Jujutsu Kaisen
    [1000214, 'Homunculus(Support)'], [1000215, 'Homunculus(Support)'], // craft
  ] as const;
  for (const [id, nom] of gratuits) {
    const m = parId(id);
    ok(m?.name === nom && m.naturalStars === 5 && (m.element === 'light' || m.element === 'dark'), `témoin : ${id} est ${nom}, nat5 Lumière ou Ténèbres`);
    egal(sectionDe(m), 'nat5', `${nom} (${id}), gratuit : dans les nat5`);
  }
  ok(!estNat5LdGratuit({ com2usId: 28914 }), 'le Dokkaebi Lord Lumière n’est pas Gapsoo : la famille ET l’élément');
  egal(sectionDe(mon('Veromos 2A (supposée)', 5, 'dark', 19235)), 'nat5', 'une 2A d’un gratuit reste gratuite (même famille, même élément)');
  // Les deux faces d'une collab sont le même monstre : la box garde la plus
  // petite, Altaïr (27314), pour un Frederic acheté en pièces antiques.
  const altair = parId(27314);
  ok(altair?.name === 'Altaïr' && altair.jumeauCollab === 27814, 'témoin : Altaïr (27314) est le jumeau collab de Frederic (27814)');
  egal(sectionDe(altair), 'nat5', 'Altaïr, face collab de Frederic, gratuit : dans les nat5');
  const hayato = parId(30815);
  ok(hayato?.name === 'Hayato' && hayato.jumeauCollab === 30215, 'témoin : Hayato (30815) est le jumeau de Ryomen Sukuna (30215)');
  egal(sectionDe(hayato), 'nat5', 'Hayato, face SW de Sukuna (gratuit) : dans les nat5');
  const gojo = parId(30314);
  ok(gojo?.jumeauCollab === 30914 && sectionDe(gojo) === 'nat5ld', 'Satoru Gojo, collab d’un Werner de parchemin : dans les nat5 Lumière/Ténèbres');
  const artamiel =donnees.find((m) => m.name === 'Artamiel' && m.naturalStars === 5);
  ok(!!artamiel && sectionDe(artamiel) === 'nat5ld', 'Artamiel, de parchemin, reste dans les nat5 Lumière/Ténèbres');

  const liste = [mon('Feu5', 5, 'fire'), mon('Eau4', 4, 'water'), mon('Lum5', 5, 'light'), mon('Vent5', 5, 'wind'), mon('Ten5', 5, 'dark'), mon('Nat2', 2, 'fire')];
  const s = enSections(liste, (m) => m);
  egal(
    s.map((x) => [x.cle, x.items.map((m) => m.name)]),
    [
      ['nat5ld', ['Lum5', 'Ten5']],
      ['nat5', ['Feu5', 'Vent5']],
      ['nat4', ['Eau4']],
      ['reste', ['Nat2']],
    ],
    'les sections non vides, dans l’ordre ; chacune garde l’ordre reçu (le tri choisi)',
  );
  egal(enSections([], (m: M) => m), [], 'rien à ranger : aucune section');
}
