// Recommandations — l'ordre de tour d'un deck : qui joue premier, deuxième, troisième. Une
// consigne de l'auteur, transportée dans l'export, jamais confrontée au compte.

import { poserTour, ordreDeTour, toursUniques, tourValide } from '../src/lib/recoOrdre';
import { decodeRecosJson, empreinteDeck, encodeRecosJson } from '../src/lib/recoShare';
import { contexteConfrontationReco, matchDeck } from '../src/lib/recoMatch';
import { emptyRecoSlot, type Reco, type RecoDeck, type RecoSlot } from '../src/types';
import { fr } from '../src/i18n/fr';
import { egal, ok, titre } from './outils';

const slot = (id: number | null, tour?: number): RecoSlot => ({ ...emptyRecoSlot(), com2usId: id, name: id ? `M${id}` : '', ...(tour !== undefined ? { tour } : {}) });
const deck = (...slots: RecoSlot[]): RecoDeck => ({ name: '', note: '', slots, counters: [] });
const reco = (d: RecoDeck): Reco => ({ id: 'r', origin: 'mine', name: 'R', author: '', note: '', decks: [d] });
const tours = (slots: readonly RecoSlot[]) => slots.map((s) => s.tour ?? 0);

export default function testRecoOrdre() {
  titre('Recommandations — l’ordre de tour d’un deck');
  egal([1, 2, 3, 0, 4, 1.5, '1', null, undefined].map(tourValide), [1, 2, 3, undefined, undefined, undefined, undefined, undefined, undefined], 'un tour : 1, 2 ou 3, rien d’autre');

  // Poser, échanger, retirer.
  const vides = [slot(1), slot(2), slot(3)];
  const un = poserTour(vides, 2, 1);
  egal(tours(un), [0, 0, 1], 'un rang posé, les autres restent libres : un ordre partiel se dit');
  egal(tours(poserTour(un, 0, 1)), [1, 0, 0], 'un rang déjà pris, par un monstre qui n’en a pas : il lui passe');
  const trois = [slot(1, 1), slot(2, 2), slot(3, 3)];
  egal(tours(poserTour(trois, 0, 3)), [3, 2, 1], 'un rang déjà pris s’échange');
  const retire = poserTour(trois, 1, null);
  egal(tours(retire), [1, 0, 3], 'un rang se retire, les autres ne bougent pas');
  ok(!('tour' in retire[1]), 'et ne laisse aucune clé derrière lui');
  egal(tours(poserTour(vides, 0, 7)), [0, 0, 0], 'un rang inconnu : aucun');
  egal(trois.map((s) => s.tour), [1, 2, 3], 'rien n’est modifié en place');

  egal(ordreDeTour([slot(1, 3), slot(2), slot(3, 1)]), [{ idx: 2, tour: 1 }, { idx: 0, tour: 3 }], 'l’ordre, du premier à jouer au dernier');
  egal(tours(toursUniques([slot(1, 2), slot(2, 2), slot(null, 1)])), [2, 0, 0], 'relu : un rang ne vaut qu’une fois, et pas pour un emplacement vide');

  // L'export.
  const d = deck(slot(1, 2), slot(2), slot(3, 1));
  const texte = encodeRecosJson([reco(d)]);
  const monstres = JSON.parse(texte).recommandations[0].decks[0].monstres;
  egal(monstres.map((m: { tour?: number }) => m.tour), [2, undefined, 1], 'l’export porte l’ordre');
  ok(!('tour' in monstres[1]), 'un monstre sans rang n’écrit rien');
  egal(tours(decodeRecosJson(texte, fr)![0].decks[0].slots), [2, 0, 1], 'et se relit');
  const lire = (a: unknown, b: unknown) => {
    const ctx = { errors: [], warnings: [] };
    const brut = JSON.stringify({ format: 'swblacksmith/recommandations', version: 5, recommandations: [{ nom: 'R', decks: [{ monstres: [{ com2usId: 1, tour: a }, { com2usId: 2, tour: b }, null] }] }] });
    return [tours(decodeRecosJson(brut, fr, ctx)![0].decks[0].slots), ctx.warnings.length];
  };
  egal(lire('1', 9), [[0, 0, 0], 0], 'un rang qui n’en est pas un : ignoré sans bruit, le monstre reste');
  egal(lire(1, 1), [[1, 0, 0], 0], 'deux fois le même rang : le premier le garde');

  // « Modifiés », la publication et la fusion comparent les empreintes.
  ok(empreinteDeck(d) !== empreinteDeck(deck(slot(1), slot(2), slot(3))), 'changer l’ordre modifie le deck');
  egal(empreinteDeck(deck(slot(1), slot(2), slot(3))), empreinteDeck(deck(...retire.map((s) => ({ ...s, tour: undefined })))), 'sans ordre, l’empreinte est celle d’avant la fonctionnalité');

  const ctx = contexteConfrontationReco([], [], new Map());
  egal(matchDeck(d, ctx), matchDeck(deck(slot(1), slot(2), slot(3)), ctx), 'l’ordre ne change aucun verdict');
}
