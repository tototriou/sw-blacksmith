// Un nouvel export du compte suivi sur une page PLEINE (src/lib/suiviExport.ts) : ce qui vient
// du jeu s'actualise, le travail de l'utilisateur reste.

import { actualiserEquipes, actualiserRta, cleDesPlaces, placesDuDeck, type EquipeImportee } from '../src/lib/suiviExport';
import { runeSpeedFromGear } from '../src/lib/gearSync';
import { RTA_OTHER, RTA_UNASSIGNED, type GearSet, type RtaState, type SiegeState } from '../src/types';
import { egal, ok, titre } from './outils';

// Un équipement dont les runes donnent `spd` de vitesse (une rune de pied).
const gear = (spd: number, id = 1): GearSet => ({
  base: { hp: 1, atk: 1, def: 1, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 },
  runes: [{ id, slot: 2, set: 'blade', rank: 6, rarity: 5, level: 15, main: { code: 8, value: spd }, subs: [] }],
  artifacts: [],
}) as unknown as GearSet;

export function testSuiviExportRta() {
  titre('export suivi — la prépa RTA');
  egal(runeSpeedFromGear(gear(42)), 42, 'l’équipement fabriqué donne sa vitesse');
  const item = (monsterId: string, spd: number, section = 'violent') => ({ monsterId, runeSpeed: spd, section, sets: ['violent'], gear: gear(spd), unitId: Number(monsterId) });
  const etat: RtaState = {
    sections: ['swift', RTA_OTHER],
    entries: {
      '1': { monsterId: '1', section: 'swift', runeSpeed: 42, sets: ['blade'], gear: gear(42), unitId: 1 },
      '2': { monsterId: '2', section: RTA_OTHER, runeSpeed: 99, sets: ['blade'], gear: gear(42), unitId: 2 },
      '3': { monsterId: '3', section: 'swift', runeSpeed: null },
      '9': { monsterId: '9', section: 'swift', runeSpeed: 42, gear: gear(42), unitId: 9 },
    },
    importes: ['1', '2', '5', '9'],
  };
  const avant = JSON.stringify(etat);
  const r = actualiserRta(etat, [item('1', 50), item('2', 50), item('3', 30), item('4', 60), item('5', 70)]);
  egal([r.entries['1'].section, r.entries['1'].runeSpeed, runeSpeedFromGear(r.entries['1'].gear!), r.entries['1'].sets], ['swift', 50, 50, ['violent']], 'ses nouvelles runes, son classement gardé');
  egal([r.entries['2'].runeSpeed, runeSpeedFromGear(r.entries['2'].gear!)], [99, 50], 'une vitesse saisie à la main reste, les runes suivent');
  egal([r.entries['3'].section, r.entries['3'].runeSpeed], ['swift', 30], 'un monstre ajouté à la main prend le build du jeu');
  egal([r.entries['4']?.section, r.sections], ['violent', ['swift', 'violent', RTA_OTHER]], 'un monstre nouveau en jeu arrive, classé par son set, avant « Autre »');
  ok(!r.entries['5'], 'un monstre retiré par l’utilisateur ne revient pas');
  egal(r.entries['9'], etat.entries['9'], 'un monstre absent de l’export reste tel quel');
  egal(r.importes, ['1', '2', '3', '4', '5'], 'le dernier import est retenu');
  egal(actualiserRta(r, [item('1', 50), item('2', 50), item('3', 30), item('4', 60), item('5', 70)]), r, 'le même export deux fois : rien ne bouge');
  ok(actualiserRta(r, [item('1', 50), item('2', 50), item('3', 30), item('4', 60), item('5', 70)]) === r, '… le même état : ni rendu ni enregistrement (« Direct » réapplique l’export à chaque action en jeu)');
  ok(!!actualiserRta({ ...etat, importes: undefined }, [item('5', 70)]).entries['5'], 'un état d’avant ce champ : ce qui manque s’ajoute');
  egal(actualiserRta(etat, [{ monsterId: '7', runeSpeed: 1 }]).entries['7'].section, RTA_UNASSIGNED, 'sans section : « Non classé »');
  egal([actualiserRta(etat, []), actualiserRta({ ...etat, importes: undefined }, []).importes], [etat, []], 'un export sans RTA : rien ne bouge, la page est dite suivie');
  egal(JSON.stringify(etat), avant, 'rien n’est modifié en place');
}

export function testSuiviExportEquipes() {
  titre('export suivi — les équipes de siège et d’arène');
  const deck = (ids: number[], spd = 42): EquipeImportee => ({ slots: ids.map((id) => ({ monsterId: String(id), runeSpeed: spd, sets: ['blade'], tick: 239, gear: gear(spd, id), unitId: id })) });
  let n = 0;
  const newId = () => `neuve${++n}`;
  const etat = (decks: EquipeImportee[]): SiegeState => ({
    teams: decks.map((d, i) => ({ id: `t${i}`, slots: placesDuDeck(d, 3), lead: 0, tickAlertDismissed: false })),
    importes: decks.map((d) => cleDesPlaces({ slots: placesDuDeck(d, 3) })),
  });
  const A = deck([1, 2, 3]), B = deck([4, 5, 6]), C = deck([7, 8, 9]);
  const vue = (s: SiegeState) => s.teams.map((t) => `${t.id}:${t.slots.map((x) => x.monsterId ?? '_').join('-')}`);
  const maj = (s: SiegeState, decks: EquipeImportee[]) => actualiserEquipes(s, decks, 3, newId);

  // Les runes suivent, le travail reste.
  const base = etat([A, B, C]);
  const travail: SiegeState = { ...base, teams: base.teams.map((t, i) => (i === 0 ? { ...t, lead: 24, tickAlertDismissed: true, slots: t.slots.map((x, j) => (j === 0 ? { ...x, tick: 286 } : j === 1 ? { ...x, runeSpeed: 150 } : x)) } : { ...t, tickAlertDismissed: true })) };
  const gele = JSON.stringify(travail);
  const r = maj(travail, [deck([1, 2, 3], 60), B, C]);
  egal(vue(r), ['t0:1-2-3', 't1:4-5-6', 't2:7-8-9'], 'les mêmes decks : les mêmes équipes, leur identité');
  egal([r.teams[0].lead, r.teams[0].slots.map((x) => x.tick), r.teams[0].slots.map((x) => x.runeSpeed), r.teams[0].slots.map((x) => runeSpeedFromGear(x.gear!))], [24, [286, 239, 239], [60, 150, 60], [60, 60, 60]], 'lead, ticks et vitesse saisie gardés ; runes et autres vitesses du jeu');
  egal(r.teams.map((t) => t.tickAlertDismissed), [false, true, true], 'une vitesse qui change redonne son alerte, les autres gardent leur validation');
  egal(maj(r, [deck([1, 2, 3], 60), B, C]), r, 'le même export deux fois : rien ne bouge');
  ok(maj(r, [deck([1, 2, 3], 60), B, C]) === r, '… le même état : ni rendu ni enregistrement (« Direct » réapplique l’export à chaque action en jeu)');
  egal(JSON.stringify(travail), gele, 'rien n’est modifié en place');

  // Les decks du jeu changent.
  egal(vue(maj(base, [A, deck([4, 5, 60]), C])), ['t0:1-2-3', 't1:4-5-60', 't2:7-8-9'], 'un monstre changé en jeu : la même équipe, son identité');
  egal(vue(maj(base, [A, B, C, deck([10, 11, 12])])), ['t0:1-2-3', 't1:4-5-6', 't2:7-8-9', 'neuve1:10-11-12'], 'un deck nouveau s’ajoute');
  egal(vue(maj(base, [deck([20, 21, 22]), A, B, C])), ['neuve2:20-21-22', 't0:1-2-3', 't1:4-5-6', 't2:7-8-9'], '… à son rang dans le jeu');
  egal(vue(maj(base, [A, C])), ['t0:1-2-3', 't2:7-8-9'], 'un deck retiré en jeu part, les autres gardent leur identité');
  egal(vue(maj(base, [C, A, B])), ['t2:7-8-9', 't0:1-2-3', 't1:4-5-6'], 'des decks réordonnés en jeu : l’ordre du jeu, chacun son identité');
  egal(vue(maj(base, [deck([2, 1, 3]), B, C])), ['t0:2-1-3', 't1:4-5-6', 't2:7-8-9'], 'le leader changé en jeu suit');

  // Le travail de l'utilisateur.
  const sansB: SiegeState = { ...base, teams: [base.teams[0], base.teams[2]] };
  egal(vue(maj(sansB, [A, B, C])), ['t0:1-2-3', 't2:7-8-9'], 'une équipe supprimée ne revient pas');
  egal(vue(maj(sansB, [A, B, deck([7, 8, 90])])), ['t0:1-2-3', 't2:7-8-90'], '… et n’empêche pas de suivre les autres decks');
  const permutee: SiegeState = { ...base, teams: base.teams.map((t, i) => (i === 0 ? { ...t, slots: [t.slots[1], t.slots[0], t.slots[2]] } : t)) };
  const p = maj(permutee, [deck([1, 2, 3], 60), B, C]);
  egal([vue(p)[0], p.teams[0].slots.map((x) => x.runeSpeed)], ['t0:2-1-3', [60, 60, 60]], 'des monstres déplacés par l’utilisateur le restent, leurs runes suivent');
  const { unitId: _u, ...sansExemplaire } = base.teams[1].slots[2];
  const changee: SiegeState = { ...base, teams: base.teams.map((t, i) => (i === 1 ? { ...t, slots: [t.slots[0], t.slots[1], { ...sansExemplaire, monsterId: '77' }] } : t)) };
  const c = maj(changee, [A, deck([4, 5, 6], 60), C]);
  egal([vue(c), c.teams[1].slots.map((x) => x.runeSpeed)], [['t0:1-2-3', 't1:4-5-77', 't2:7-8-9'], [60, 60, 42]], 'une équipe changée à la main reste, sans son double ; ses monstres du jeu prennent leurs runes');
  egal(vue(maj(changee, [A, C])), ['t0:1-2-3', 't1:4-5-77', 't2:7-8-9'], '… même si son deck disparaît en jeu');
  const recue: SiegeState = { ...base, teams: [...base.teams, { id: 'ami', slots: [1, 2, 3].map((id) => ({ monsterId: String(id), runeSpeed: 10, tick: 0, gearPartage: gear(10) })), lead: 0, tickAlertDismissed: false }] };
  egal(maj(recue, [deck([1, 2, 3], 60), B, C]).teams.find((t) => t.id === 'ami'), recue.teams[3], 'une équipe reçue d’un joueur n’est jamais touchée');
  const main: SiegeState = { ...base, teams: [...base.teams, { id: 'main', slots: [50, 51, 52].map((id) => ({ monsterId: String(id), runeSpeed: null, tick: 0, sets: [] })), lead: 0, tickAlertDismissed: false }] };
  egal(vue(maj(main, [A, B, C])).includes('main:50-51-52'), true, 'une équipe composée à la main reste');

  // Deux decks des mêmes monstres.
  const jumeaux = etat([A, A, B]);
  const j = maj(jumeaux, [deck([1, 2, 3], 50), deck([1, 2, 3], 60), B]);
  egal([vue(j), j.teams.map((t) => t.slots[0].runeSpeed)], [['t0:1-2-3', 't1:1-2-3', 't2:4-5-6'], [50, 60, 42]], 'deux decks semblables : chacun à sa place');
  egal(vue(maj({ ...jumeaux, teams: [jumeaux.teams[0], jumeaux.teams[2]] }, [A, A, B])), ['t0:1-2-3', 't2:4-5-6'], 'l’un des deux supprimé : il ne revient pas');

  // Une équipe de l'utilisateur garde sa place entre celles du jeu.
  const entre: SiegeState = { ...base, teams: [base.teams[0], main.teams[3], base.teams[1], base.teams[2]] };
  egal(vue(maj(entre, [C, A, B])), ['t2:7-8-9', 'main:50-51-52', 't0:1-2-3', 't1:4-5-6'], 'une équipe de l’utilisateur garde sa place');

  // Le cas vécu : un deck reruné, rien d'autre.
  const rerune = maj(base, [A, deck([4, 5, 6], 88), C]);
  egal([vue(rerune), rerune.teams[1].slots.map((x) => [x.runeSpeed, runeSpeedFromGear(x.gear!)])], [vue(base), [[88, 88], [88, 88], [88, 88]]], 'un deck reruné : le nouveau build, la même équipe');

  egal([maj(base, []), maj({ teams: base.teams }, []).importes], [base, []], 'un export sans deck : rien ne bouge, la page est dite suivie');

  // Un état d'avant `importes`.
  const ancien: SiegeState = { teams: base.teams };
  egal(vue(maj(ancien, [A, deck([4, 5, 60]), C])), ['t0:1-2-3', 't1:4-5-60', 't2:7-8-9'], 'état d’avant ce champ : le deck changé prend l’équipe du même rang');
  egal(maj(ancien, [A, B, C]).teams, ancien.teams, '… et le même export n’y change rien');
}
