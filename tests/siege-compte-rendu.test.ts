// Le compte rendu d'un siège (src/lib/compteRenduSiege.ts) : les notes d'un
// membre, gardées et relues. Données fabriquées.

import {
  attaquesDuCompteRendu,
  avecNote,
  avecPublication,
  compteRenduAPublier,
  fichierPortrait,
  avecSynthese,
  cleAttaque,
  compteRenduDe,
  lireComptesRendus,
  NOTE_MAX,
  SYNTHESE_MAX,
  type ComptesRendus,
} from '../src/lib/compteRenduSiege';
import type { AttaqueSiege, SiegeReleve } from '../src/lib/siegeStatistiques';
import { egal, ok, titre } from './outils';

const attaque = (t: number, attaquant: number, guildeAttaquante = 10): AttaqueSiege => ({
  t, attaquant, guildeAttaquante, defenseur: 3, guildeDefense: 20, victoire: true, base: null, monstres: null, points: null, tour: null,
});
const siege = (attaques: AttaqueSiege[]) => ({ matchId: 77, attaques }) as unknown as SiegeReleve;

export function testSiegeCompteRendu() {
  titre('siège — le compte rendu d’un membre');
  const s = siege([attaque(300, 1), attaque(100, 1), attaque(200, 2), attaque(400, 1, 30)]);
  egal(attaquesDuCompteRendu(s, 1, 10).map((x) => x.t), [100, 300], 'ses attaques pour la guilde, dans l’ordre où il les a jouées');
  egal(cleAttaque(attaque(100, 1)), '100-1-3', 'une attaque : son heure, l’attaquant, le défenseur');

  let c: ComptesRendus = {};
  c = avecSynthese(c, 77, 1, 'Bon siège');
  c = avecNote(c, 77, 1, '100-1-3', 'Tour 4★ ratée');
  egal(compteRenduDe(c, 77, 1), { synthese: 'Bon siège', notes: { '100-1-3': 'Tour 4★ ratée' } }, 'une synthèse et une note, par siège et par membre');
  egal(compteRenduDe(c, 77, 2), { synthese: '', notes: {} }, 'un autre membre : rien');
  const vide = avecNote(avecSynthese(c, 77, 1, ''), 77, 1, '100-1-3', '');
  egal(vide, {}, 'tout effacé : le membre et le siège disparaissent');
  egal(compteRenduDe(avecNote(c, 77, 1, '100-1-3', 'x'.repeat(NOTE_MAX + 5)), 77, 1).notes['100-1-3'].length, NOTE_MAX, `une note bornée à ${NOTE_MAX} caractères`);
  egal(compteRenduDe(avecSynthese(c, 77, 1, 'x'.repeat(SYNTHESE_MAX + 5)), 77, 1).synthese.length, SYNTHESE_MAX, `la synthèse à ${SYNTHESE_MAX}`);

  // Relu avec méfiance.
  egal(lireComptesRendus(JSON.stringify(c)), c, 'relu tel quel');
  egal(lireComptesRendus('pas du json'), {}, 'illisible : rien');
  egal(
    lireComptesRendus(JSON.stringify({ 77: { 1: { synthese: '  ok  ', notes: { '100-1-3': ' n ', faux: 'x', '200-2-3': 4 } }, x: {} }, y: {}, 78: { 2: { synthese: 3, notes: [] } } })),
    { 77: { 1: { synthese: 'ok', notes: { '100-1-3': 'n' } } } },
    'relus : les textes trimés ; écartés, une clé qui n’en est pas une, un texte qui n’en est pas un, un compte rendu vide'
  );
  ok(Object.keys(lireComptesRendus(null)).length === 0, 'rien de gardé : vide');

  // Ce que la page envoie au service : des noms de portraits SWARFARM, du texte.
  egal(
    [fichierPortrait('https://swarfarm.com/static/herders/images/monsters/unit_icon_0010_2_1.png'), fichierPortrait('https://ailleurs.example/unit_icon_0010_2_1.png'), fichierPortrait(null)],
    ['unit_icon_0010_2_1.png', null, null],
    'un portrait : son nom de fichier SWARFARM, sinon rien'
  );
  const connue = { ...attaque(100, 1), monstres: { attaque: [11, 12, 13], defense: [21, 22, 99] } };
  const envoye = compteRenduAPublier(siege([connue, attaque(300, 1)]), 1, 10, compteRenduDe(c, 77, 1), (id) => (id === 99 ? null : `https://swarfarm.com/static/herders/images/monsters/unit_icon_00${id}_1_1.png`), { joueur: 'Moi', siege: 'lun.' });
  egal(envoye.attaques.map((a) => [a.attaque, a.defense, a.note]), [
    [['unit_icon_0011_1_1.png', 'unit_icon_0012_1_1.png', 'unit_icon_0013_1_1.png'], ['unit_icon_0021_1_1.png', 'unit_icon_0022_1_1.png', null], 'Tour 4★ ratée'],
    [[null, null, null], [null, null, null], ''],
  ], 'chaque attaque : les deux équipes (un monstre hors des données, ou un journal jamais ouvert : inconnu) et sa note');
  egal([envoye.joueur, envoye.siege, envoye.synthese], ['Moi', 'lun.', 'Bon siège'], 'le joueur, le siège, la synthèse');

  // La dernière publication, retenue et relue.
  const publie = { date: 5, salon: 'general', lien: 'https://discord.com/channels/1/2/3' };
  const p = avecPublication({}, 77, 1, publie);
  egal(compteRenduDe(lireComptesRendus(JSON.stringify(p)), 77, 1).publie, publie, 'la publication retenue : où, quand, le lien');
  egal(compteRenduDe(lireComptesRendus(JSON.stringify(avecPublication({}, 77, 1, { ...publie, lien: 'https://ailleurs.example' }))), 77, 1).publie, undefined, 'un lien qui n’est pas un message Discord : écarté');
}
