// Répartition de la suite en lots (tests/lots.ts). Le partage du registre réel
// se vérifie par le lanceur : run-selection.test.ts.
import { egal, ok, titre } from './outils';
import { lireLot, nomsDuLot } from './lots';
import { PREREQUIS } from './selection';

export function testLots(): void {
  titre('Lanceur — répartition de la suite en lots');
  egal(lireLot('2/4'), { numero: 2, total: 4 }, '« 2/4 » : deuxième lot sur quatre');
  egal(['0/4', '5/4', '4', '1/0', '1.5/4', '-1/4', '1/4/2', ''].map(lireLot), Array(8).fill(null), 'forme ou bornes fausses : refusées');

  const partage = (noms: string[], total: number, pre: Record<string, string[]>) =>
    Array.from({ length: total }, (_, i) => nomsDuLot(noms, { numero: i + 1, total }, pre));
  egal(partage(['a', 'b', 'c', 'd', 'e'], 2, {}), [['a', 'c', 'e'], ['b', 'd']], 'à tour de rôle, dans l’ordre reçu');
  egal(partage(['a', 'b', 'c', 'd', 'e'], 2, { e: ['d'], d: ['a'] }), [['a', 'c', 'd', 'e'], ['b']],
    'prérequis en chaîne : le même lot, dans l’ordre');
  egal(partage(['a', 'b', 'c'], 3, { c: ['a', 'b'] }), [['a', 'b', 'c'], [], []], 'deux prérequis : leurs groupes se réunissent');
  egal(partage(['b', 'c'], 2, { c: ['a'] }), [['b'], ['c']], 'un prérequis absent de la liste ne compte pas');

  const noms = [...Array.from({ length: 50 }, (_, i) => `x${i}`), 'testStockage', ...Object.keys(PREREQUIS)];
  const lots = partage(noms, 4, PREREQUIS);
  egal(lots.flat().sort(), [...noms].sort(), 'prérequis réels : une partition, sans perte ni doublon');
  const lotDe = (n: string) => lots.findIndex((l) => l.includes(n));
  ok(Object.entries(PREREQUIS).every(([n, avant]) => avant.every((p) => lotDe(p) === lotDe(n) && lots[lotDe(n)].indexOf(p) < lots[lotDe(n)].indexOf(n))),
    'prérequis réels : chaque entrée après les siens, dans le même lot');
}
