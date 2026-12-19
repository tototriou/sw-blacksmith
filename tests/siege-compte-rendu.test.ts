// Le compte rendu d'un siège (src/lib/compteRenduSiege.ts) : les notes d'un
// membre, gardées et relues. Données fabriquées.

import type { MonstresConnus } from '../src/lib/recoDefenses';
import type { Monster, Reco, RecoDeck } from '../src/types';
import {
  attaquesDuCompteRendu,
  avecConseil,
  conseilsPossibles,
  avecNote,
  avecPublication,
  compteRenduAPublier,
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

  // Ce que la page envoie au service : les monstres par leur numéro, le résultat, du texte.
  const connue = { ...attaque(100, 1), monstres: { attaque: [11, 12, 13], defense: [21, 22, 23] } };
  const envoye = compteRenduAPublier(siege([connue, { ...attaque(300, 1), victoire: null }]), 1, 10, compteRenduDe(c, 77, 1), { joueur: 'Moi', siege: 'lun.' });
  egal(envoye.attaques.map((a) => [a.attaque, a.defense, a.victoire, a.note]), [
    [[11, 12, 13], [21, 22, 23], true, 'Tour 4★ ratée'],
    [[null, null, null], [null, null, null], null, ''],
  ], 'chaque attaque : les deux équipes (un journal jamais ouvert : inconnues), son résultat et sa note');
  egal([envoye.joueur, envoye.siege, envoye.synthese], ['Moi', 'lun.', 'Bon siège'], 'le joueur, le siège, la synthèse');

  // La dernière publication, retenue et relue.
  const publie = { date: 5, salon: 'general', lien: 'https://discord.com/channels/1/2/3' };
  const p = avecPublication({}, 77, 1, publie);
  egal(compteRenduDe(lireComptesRendus(JSON.stringify(p)), 77, 1).publie, publie, 'la publication retenue : où, quand, le lien');
  egal(compteRenduDe(lireComptesRendus(JSON.stringify(avecPublication({}, 77, 1, { ...publie, lien: 'https://ailleurs.example' }))), 77, 1).publie, undefined, 'un lien qui n’est pas un message Discord : écarté');

  // L'équipe conseillée d'une attaque : une seule, retirée par `null` ou trois places vides.
  let k = avecConseil({}, 77, 1, '100-1-3', [31, null, 33]);
  egal(compteRenduDe(k, 77, 1), { synthese: '', notes: {}, conseils: { '100-1-3': [31, null, 33] } }, 'un conseil seul fait un compte rendu');
  k = avecConseil(k, 77, 1, '100-1-3', [41, 42, 43]);
  egal(compteRenduDe(k, 77, 1).conseils, { '100-1-3': [41, 42, 43] }, 'un seul conseil par attaque : le nouveau remplace l’ancien');
  egal(avecConseil(k, 77, 1, '100-1-3', null), {}, 'le conseil retiré : le compte rendu vide disparaît');
  egal(avecConseil(k, 77, 1, '100-1-3', [null, null, null]), {}, 'trois places vides : pas un conseil');
  egal(lireComptesRendus(JSON.stringify(k)), k, 'le conseil relu tel quel');
  egal(
    compteRenduDe(
      lireComptesRendus(JSON.stringify({ 77: { 1: { synthese: 'ok', notes: {}, conseils: { '100-1-3': [1, null, 3], faux: [1, 2, 3], '200-1-3': [1, 2], '300-1-3': [null, null, null], '400-1-3': ['1', 2, 3], '500-1-3': [0, 2, 3] } } } })),
      77,
      1,
    ).conseils,
    { '100-1-3': [1, null, 3] },
    'relus avec méfiance : écartés, une clé qui n’en est pas une, deux places, trois places vides, un numéro qui n’en est pas un'
  );
  egal(compteRenduDe(lireComptesRendus(JSON.stringify(c)), 77, 1).conseils, undefined, 'un compte rendu gardé avant les conseils : relu sans');

  // Ce qui part : le conseil de l'attaque, rien sur une attaque sans conseil.
  const avecUnConseil = avecConseil(c, 77, 1, cleAttaque(connue), [31, null, 33]);
  const envoi = compteRenduAPublier(siege([connue, { ...attaque(300, 1), victoire: null }]), 1, 10, compteRenduDe(avecUnConseil, 77, 1), { joueur: 'Moi', siege: 'lun.' });
  egal(envoi.attaques.map((a) => a.conseil), [[31, null, 33], undefined], 'le conseil part avec son attaque ; sans conseil, rien');

  // Les offenses des recommandations contre la défense attaquée.
  const connus: MonstresConnus = new Map([
    // Un chef actif en siège : la défense se reconnaît par son chef.
    [21, { element: 'fire', leaderSkill: { stat: 'Attack Power', amount: 20, area: 'Guild', element: null }, jumeauCollab: null }],
  ] as unknown as [number, Monster][]);
  const slot = (com2usId: number | null) => ({ com2usId, name: '', stats: {}, setOptions: [], artifacts: { element: [], archetype: [] } });
  const deckContre = (offense: (number | null)[], defense: number[], fiabilite?: number, note = ''): RecoDeck => ({
    name: '', note: '', slots: offense.map(slot),
    counters: [{ monsters: defense.map((com2usId) => ({ com2usId, name: '' })), note, ...(fiabilite !== undefined ? { fiabilite } : {}) }],
  });
  const reco = (id: string, name: string, decks: RecoDeck[]): Reco => ({ id, origin: 'mine', name, author: '', note: '', decks });
  const recos = [
    reco('a', 'Siège GW', [deckContre([1, 2, 3], [21, 22, 23], 3), deckContre([4, 5, 6], [21, 23, 22], 5, 'si le chef est lent')]),
    reco('b', 'Guilde', [deckContre([1, 3, 2], [21, 22, 23]), deckContre([7, 8, 9], [22, 21, 23])]),
  ];
  egal(
    conseilsPossibles(recos, [21, 22, 23], connus),
    [
      { conseil: [4, 5, 6], recos: ['Siège GW'], fiabilite: 5, note: 'si le chef est lent' },
      { conseil: [1, 2, 3], recos: ['Siège GW', 'Guilde'], fiabilite: 3, note: '' },
    ],
    'les offenses qui battent la défense, la plus fiable d’abord ; une équipe donnée par deux recommandations, une seule fois ; une autre défense (autre chef) écartée'
  );
  egal(conseilsPossibles(recos, [21, 23, 22], connus).length, 2, 'la défense reconnue dans n’importe quel ordre derrière son chef');
  egal(conseilsPossibles(recos, undefined, connus), [], 'une défense inconnue (journal jamais ouvert) : aucune offense');
  egal(conseilsPossibles(recos, [31, 32, 33], connus), [], 'une défense qu’aucune recommandation ne vise : aucune offense');
  // Une place connue seulement par son nom part vide : dédoublonné sur ce qui sera publié.
  const nomme = (name: string) => ({ ...slot(null), name });
  const parNom = (slots: ReturnType<typeof slot>[]): RecoDeck => ({ ...deckContre([], [21, 22, 23]), slots });
  egal(
    conseilsPossibles([reco('c', 'Noms', [parNom([slot(1), slot(2), nomme('Inconnu')]), parNom([slot(1), slot(2), slot(null)]), parNom([nomme('A'), nomme('B'), nomme('C')])])], [21, 22, 23], connus),
    [{ conseil: [1, 2, null], recos: ['Noms'], note: '' }],
    'deux decks qui ne diffèrent que par une place sans monstre : un seul conseil ; un deck sans aucun monstre connu : aucun'
  );
}
