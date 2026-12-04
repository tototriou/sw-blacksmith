// Un runage par défense (src/lib/recoRunage.ts) : le deck garde sa base, chaque
// défense visée n'ajuste que ce qui change ; et l'aller-retour par le fichier
// partagé (src/lib/recoShare.ts). Données fabriquées.

import { decodeRecosJson, empreinteDeck, encodeRecosJson } from '../src/lib/recoShare';
import {
  ajustementDepuis, ajustementsUtiles, avecRunage, marquesAjustement, runageContre, runagesDuDeck, slotAjuste,
} from '../src/lib/recoRunage';
import { fr } from '../src/i18n/fr';
import type { Reco, RecoCounter, RecoDeck, RecoSlot } from '../src/types';
import { egal, ok, titre } from './outils';

const slot = (com2usId: number, o: Partial<RecoSlot> = {}): RecoSlot => ({
  com2usId, name: `M${com2usId}`, stats: {}, setOptions: [[]], artifacts: { element: [], archetype: [] }, ...o,
});
const TREVOR = slot(11, { stats: { spd: 200 }, setOptions: [['violent', 'will']], artifacts: { element: [300], archetype: [] }, tour: 2 });
const BELLA = slot(12, { stats: { spd: 220 }, setOptions: [['swift', 'will']], tour: 1 });
const LOREN = slot(13, { stats: { acc: 85 }, setOptions: [['despair']], tour: 3 });
const defense = (ids: number[], o: Partial<RecoCounter> = {}): RecoCounter => ({ monsters: ids.map((id) => ({ com2usId: id, name: `D${id}` })), note: '', ...o });
const deck = (counters: RecoCounter[]): RecoDeck => ({ name: '', note: '', slots: [TREVOR, BELLA, LOREN], counters });

export default function testRecoRunage() {
  titre('recos — un runage par défense : base et ajustements');
  // Contre Chloe : Trevor à 230 de VIT, plus de PRE exigée… et rien d'autre.
  const chloe = defense([21, 22, 23], { ajustements: [{ com2usId: 11, stats: { spd: 230 } }] });
  const fusionne = runageContre(deck([chloe]), chloe);
  egal(fusionne[0].stats, { spd: 230 }, 'la stat ajustée remplace celle de la base');
  egal([fusionne[0].setOptions, fusionne[0].artifacts, fusionne[1], fusionne[2]], [TREVOR.setOptions, TREVOR.artifacts, BELLA, LOREN], 'le reste est hérité de la base');
  egal(runageContre(deck([]), null), [TREVOR, BELLA, LOREN], 'sans défense : la base');
  egal(slotAjuste(LOREN, { com2usId: 13, stats: { acc: null } }).stats, {}, 'une stat à null : plus exigée contre cette défense');
  egal(slotAjuste(TREVOR, { com2usId: 13, stats: { spd: 1 } }), TREVOR, 'l’ajustement d’un autre monstre ne s’applique pas');

  // Le runage voulu (édité à l'écran) → seulement ce qui diffère.
  const voulu = { ...TREVOR, stats: { spd: 230, hp: 20000 }, setOptions: [['swift', 'will']], artifacts: { element: [300], archetype: [400] }, tour: undefined };
  egal(ajustementDepuis(TREVOR, voulu), { com2usId: 11, stats: { spd: 230, hp: 20000 }, setOptions: [['swift', 'will']], artifacts: { archetype: [400] }, tour: null },
    'l’ajustement : les stats changées, les sets, la seule sorte d’artéfact changée, le tour retiré');
  egal(ajustementDepuis(TREVOR, { ...TREVOR }), null, 'rien de changé : aucun ajustement');
  egal(ajustementDepuis(slot(11), { ...slot(11), setOptions: [] }), null, 'des sets vides, sous l’une ou l’autre forme : rien de changé');
  egal(ajustementDepuis(TREVOR, { ...TREVOR, stats: {} }), { com2usId: 11, stats: { spd: null } }, 'une stat effacée : plus exigée');

  // Une défense, ses ajustements recalculés.
  const recalculee = avecRunage(defense([21, 22, 23]), [TREVOR, BELLA, LOREN], [voulu, BELLA, LOREN]);
  egal(recalculee.ajustements?.map((a) => a.com2usId), [11], 'seul le monstre changé porte un ajustement');
  ok(!('ajustements' in avecRunage(chloe, [TREVOR, BELLA, LOREN], [TREVOR, BELLA, LOREN])), 'revenu à la base : le champ disparaît');

  // L'ordre de tour reste sans doublon.
  const tour = defense([31, 32, 33], { ajustements: [{ com2usId: 13, tour: 1 }] });
  egal(runageContre(deck([tour]), tour).map((s) => s.tour), [2, undefined, 1], 'Loren passe premier : Bella perd son rang plutôt que de le partager');

  // Un monstre retiré du deck emporte son ajustement.
  const parti = defense([21, 22, 23], { ajustements: [{ com2usId: 99, stats: { spd: 1 } }, { com2usId: 11, stats: { spd: 230 } }] });
  egal(ajustementsUtiles(parti, [TREVOR, BELLA, LOREN]).map((a) => a.com2usId), [11], 'l’ajustement d’un monstre absent du deck ne compte pas');

  // Les marques : ce qui diffère vraiment de la base.
  const m = marquesAjustement(TREVOR, defense([1, 2, 3], { ajustements: [{ com2usId: 11, stats: { spd: 230, hp: 200 }, setOptions: TREVOR.setOptions }] }));
  egal([[...m.stats].sort(), m.sets, [...m.artifacts], m.tour], [['hp', 'spd'], false, [], false], 'marqué : les stats changées ; pas des sets identiques à la base');

  // Les runages d'un deck, pour la confrontation : la base, puis chaque défense qui ajuste.
  const sansAjustement = defense([41, 42, 43]);
  egal(runagesDuDeck(deck([chloe, sansAjustement, tour])).map((r) => r.contre?.monsters[0].com2usId ?? 'base'), ['base', 21, 31],
    'la base, puis les défenses qui ajustent — une défense jouée avec la base n’en ajoute pas');

  titre('recos — un runage par défense : le fichier partagé');
  const reco = (counters: RecoCounter[]): Reco => ({ id: 'x', origin: 'mine', name: 'Offs', author: 'moi', note: '', decks: [deck(counters)] });
  const lu = (r: Reco) => decodeRecosJson(encodeRecosJson([r]), fr)![0].decks[0];
  const complet = defense([21, 22, 23], {
    ajustements: [{ com2usId: 11, stats: { spd: 230, acc: null }, setOptions: [['swift', 'will']], artifacts: { element: [] }, tour: 3 }, { com2usId: 13, stats: { acc: 100 } }],
  });
  const relu = lu(reco([complet, sansAjustement]));
  egal(relu.counters[0].ajustements, [
    { com2usId: 11, stats: { spd: 230 }, setOptions: [['swift', 'will']], artifacts: { element: [] }, tour: 3 },
    // Trevor prend le rang 3 : Loren le perd, et cela s'écrit.
    { com2usId: 13, stats: { acc: 100 }, tour: null },
  ], 'relus : les stats, les sets, une sorte d’artéfact vidée, le tour — une stat « plus exigée » qui ne l’était pas déjà disparaît');
  ok(!('ajustements' in relu.counters[1]), 'une défense jouée avec la base n’en porte pas');
  egal(runageContre(relu, relu.counters[0])[2].tour, undefined, 'Trevor prend le rang 3 contre cette défense : Loren le perd');

  const texte = encodeRecosJson([reco([parti, defense([21, 22, 23], { ajustements: [{ com2usId: 12, stats: { spd: 220 } }] })])]);
  ok(!texte.includes('"com2usId": 99'), 'l’ajustement d’un monstre absent du deck ne part pas');
  egal(decodeRecosJson(texte, fr)![0].decks[0].counters[1].ajustements, undefined, 'un ajustement égal à la base disparaît à la lecture');

  // Un fichier bricolé : lu sans planter, l'illisible écarté.
  const bricole = JSON.parse(encodeRecosJson([reco([sansAjustement])]));
  bricole.recommandations[0].decks[0].fort_contre[0].ajustements = [{ com2usId: 'x' }, 'texte', { com2usId: 12, stats: { spd: -3, xyz: 4 }, tour: 7 }, { com2usId: 12, stats: { spd: 999 } }];
  egal(decodeRecosJson(JSON.stringify(bricole), fr)![0].decks[0].counters[0].ajustements, undefined, 'un ajustement illisible ou hors bornes : écarté, sans bloquer la lecture');

  // L'empreinte du deck change avec ses ajustements : ils se publient.
  ok(empreinteDeck(deck([chloe])) !== empreinteDeck(deck([defense([21, 22, 23])])), 'un ajustement change l’empreinte du deck');
}
