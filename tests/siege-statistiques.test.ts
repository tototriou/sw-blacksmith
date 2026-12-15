// Les statistiques des sièges (src/lib/siegeStatistiques.ts), sur des
// événements FABRIQUÉS de la forme relevée sur un journal réel — aucun nom de
// joueur ni de guilde réel (le dépôt est public).
//
// ⚠️ Ce qui se joue ici : le sens des codes du jeu (`win_lose`, `log_type`,
// `view_battle_deck_info`), établi par recoupement sur un siège joué
// (docs/02-app/siege/statistiques.md). Un code mal lu inverse les victoires
// et les défaites, ou prête au défenseur les monstres de l'attaquant.

import type { EvenementGuilde } from '../plugin-swex/source/guilde';
import {
  anciensMembres,
  attaquesDuJoueur,
  bilanDeLaGuilde,
  defensesAdverses,
  defensesDeLaGuilde,
  defensesDuJoueur,
  bilanDesCombats,
  bilanParJoueur,
  combatsParSiege,
  carteDuSiege,
  combatsSansAttaquant,
  couleurDeGuilde,
  couleurDePosition,
  comparatifDesGuildes,
  guildeDe,
  guildesDesSieges,
  tourDeBase,
  COMBATS_PAR_PAGE,
  DEFENSES_PAR_PAGE,
  nomDuJoueur,
  pageDe,
  pagesDeCombats,
  courbesDuSiege,
  finDesCourbes,
  pointA,
  bornesWr,
  bornesDesValeurs,
  bilanDuMembre,
  defensesQuiBattentLeMembre,
  evolutionDuMembre,
  evolutionDeLaGuilde,
  offensesDuMembre,
  historiqueDesSieges,
  equipesJouees,
  equipesQuiNousBattent,
  FACE_A_FACE_PAR_PAGE,
  faceAFace,
  faceAFaceConnu,
  filtrerGroupes,
  estEvenementSiege,
  FILTRE_VIDE,
  filtreActif,
  filtrerCombats,
  filtrerDefenses,
  manquesDuSiege,
  monstresDuSiege,
  releverSieges,
  siegesCumules,
  tableauAttaques,
  tableauDefenses,
  TOUS_LES_SIEGES,
  wrGlissant,
  type AttaqueSiege,
  type DefenseSiege,
  type FiltreSiege,
  type RelevesSiege,
  type SiegeReleve,
} from '../src/lib/siegeStatistiques';
import { cheminsDeLaCarte, HAUTEUR_CARTE, LARGEUR_CARTE, pointDeTour } from '../src/lib/siegeCarte';
import { idCanoniqueCollab } from '../src/lib/monsterForms';
import { INCONNU } from '../src/lib/siegeDirect';
import { attaquesRestantes, heuresDesChangements, dernierChangement, avancerLecture, aUneCarte, bilansDesGuildes, combatDeLEvenement, combatsEnCours, defensesMarquees, enPause, etatA, evenementsDuSiege, filtrerEvenements, recapDesJoueurs, reculer, scoreALHeure, secondesHorsPause, territoiresEnDirect } from '../src/lib/siegeEnDirect';
import { dernierMontrable, pointsParMinute, siegeMontrable, VICTOIRES_POUR_PRENDRE } from '../src/lib/siegeReconstitue';
import { egal, ok, titre } from './outils';

const MOI = 1001;
const ALLIE = 1002;
const ENNEMI = 2001;
const ENNEMI2 = 2002;
const NOUS = 501;
const EUX = 502;

const vue = (commande: string, t: number, reponse: Record<string, unknown>, params: Record<string, unknown> = {}): EvenementGuilde => ({
  type: 'vue',
  t,
  commande,
  contenu: /Siege/i.test(commande) ? 'siege' : 'guilde',
  params,
  reponse: { command: commande, ret_code: 0, tvalue: t, ...reponse },
});

const joueurs = [
  { wizard_id: MOI, wizard_name: 'Moi', guild_id: NOUS },
  { wizard_id: ALLIE, wizard_name: 'Allié', guild_id: NOUS },
  { wizard_id: ENNEMI, wizard_name: 'Ennemi', guild_id: EUX },
  { wizard_id: ENNEMI2, wizard_name: 'Ennemi 2', guild_id: EUX },
];
const guildes = (siege: number, match: number, scores: [number, number]) => [
  { siege_id: siege, match_id: match, guild_id: EUX, guild_name: 'Eux', pos_id: 2, match_score: scores[1], match_rank: 1, play_member_count: 2, attack_count: 1, attack_unit_count: 3 },
  { siege_id: siege, match_id: match, guild_id: NOUS, guild_name: 'Nous', pos_id: 1, match_score: scores[0], match_rank: 2, play_member_count: 2, attack_count: 2, attack_unit_count: 6 },
];
const carte = (siege: number, match: number, t: number, defenses = true) =>
  vue(
    'GetGuildSiegeMatchupInfo',
    t,
    {
      match_info: { siege_id: siege, match_id: match, match_start_time: t - 100, match_finish_time: t + 1000 },
      guild_list: guildes(siege, match, [100, 50]),
      wizard_info_list: joueurs,
      defense_deck_list: defenses
        ? [
            { deck_id: 71, wizard_id: MOI, win_count: 1, draw_count: 0, lose_count: 2 },
            { deck_id: 72, wizard_id: ENNEMI, win_count: 3, draw_count: 1, lose_count: 0 },
          ]
        : [],
      defense_deck_assign_list: [
        { base_number: 12, deck_id: 72, status: 1 },
        { base_number: 4, deck_id: 71, status: 1 },
      ],
      // Le type de chaque base : 2 une tour 5★, 3 une tour 4★, 1 ni l'une ni
      // l'autre (relevé sur un siège joué).
      base_list: [
        { base_number: 12, base_type: 2 },
        { base_number: 4, base_type: 3 },
        { base_number: 1, base_type: 1 },
      ],
    },
    { siege_id: siege }
  );
// Une ligne du résumé : chaque combat deux fois, attaque (1) puis défense (2),
// au résultat inversé.
const combat = (att: number, gAtt: number, def: number, gDef: number, t: number, attaqueGagnee: boolean) => [
  { log_type: 1, guild_id: gAtt, wizard_id: att, opp_guild_id: gDef, opp_wizard_id: def, win_lose: attaqueGagnee ? 1 : 2, log_timestamp: t },
  { log_type: 2, guild_id: gDef, wizard_id: def, opp_guild_id: gAtt, opp_wizard_id: att, win_lose: attaqueGagnee ? 2 : 1, log_timestamp: t },
];
const resume = (siege: number, match: number, t: number) =>
  vue(
    'getGuildSiegeMatchBattleLogSummary_v2',
    t,
    {
      guild_list: guildes(siege, match, [120, 60]),
      wizard_info_list: joueurs,
      max_attack_unit_count: 30,
      used_unit_count_list: [
        { wizard_id: MOI, used_unit_count: 6 },
        { wizard_id: ENNEMI, used_unit_count: 3 },
      ],
      wizard_battle_log_list: [
        ...combat(MOI, NOUS, ENNEMI, EUX, t - 50, true),
        ...combat(ENNEMI, EUX, ALLIE, NOUS, t - 40, true),
        ...combat(MOI, NOUS, ENNEMI2, EUX, t - 30, false),
      ],
    },
    { siege_id: siege }
  );

export function testSiegeStatistiquesCodes() {
  titre('siège · statistiques — le sens des codes du jeu');
  const S = 2026110302;
  const M = 2026110302000049;
  const r = releverSieges(MOI, [carte(S, M, 10_000), resume(S, M, 10_100)]);
  egal(r.sieges.length, 1, 'un siège');
  const s = r.sieges[0];
  egal(r.maGuilde, NOUS, 'ma guilde : celle de l’invocateur dans la liste des joueurs');
  egal(s.attaques.length, 3, 'une attaque par ligne de type 1 : la ligne de défense (type 2) est le même combat');
  egal(
    s.attaques.map((x) => [x.attaquant, x.defenseur, x.victoire]),
    [
      [MOI, ENNEMI, true],
      [ENNEMI, ALLIE, true],
      [MOI, ENNEMI2, false],
    ],
    'win_lose 1 = victoire de l’attaquant, 2 = défaite (relevé : seul 1 rapporte des points)'
  );
  egal(s.guildes.map((g) => [g.id, g.position, g.mienne]), [[NOUS, 1, true], [EUX, 2, false]], 'les guildes, par place sur la carte, la mienne marquée');
  egal(s.guildes[0].score, 120, 'la vue la plus récente donne le score (ici le résumé)');
  egal(s.sources, { carte: true, resume: true, journaux: 0, defenses: true }, 'les sources : carte (avec ses défenses) et résumé, aucun journal détaillé');

  const inconnu = releverSieges(MOI, [
    vue('getGuildSiegeMatchBattleLogSummary_v2', 5, {
      guild_list: guildes(S, M, [1, 1]),
      wizard_info_list: joueurs,
      wizard_battle_log_list: [{ log_type: 1, guild_id: NOUS, wizard_id: MOI, opp_guild_id: EUX, opp_wizard_id: ENNEMI, win_lose: 3, log_timestamp: 4 }],
    }),
  ]);
  egal(inconnu.sieges[0].attaques[0].victoire, null, 'un code de résultat jamais relevé reste inconnu, ni victoire ni défaite');
}

export function testSiegeStatistiquesJournaux() {
  titre('siège · statistiques — les journaux de combat détaillés');
  const S = 2026110302;
  const M = 2026110302000049;
  const entree = (log_id: number, extra: Record<string, unknown>) => ({ log_id, siege_id: S, match_id: M, ...extra });
  const journaux = vue('GetGuildSiegeBattleLogByWizardId', 10_200, {
    log_list: [
      {
        battle_log_list: [
          // Mon attaque, vue de mon côté (type 1).
          entree(1, { log_type: 1, wizard_id: MOI, guild_id: NOUS, opp_wizard_id: ENNEMI, opp_guild_id: EUX, win_lose: 1, log_timestamp: 10_050, base_number: 12, view_battle_deck_info: [[101, 102, 103], [201, 202, 203]] }),
          // L'attaque d'un ennemi sur un allié, vue du DÉFENSEUR (type 2) :
          // wizard_id est l'allié, win_lose son résultat à lui.
          entree(2, { log_type: 2, wizard_id: ALLIE, guild_id: NOUS, opp_wizard_id: ENNEMI, opp_guild_id: EUX, win_lose: 2, log_timestamp: 10_060, base_number: 4, view_battle_deck_info: [[301, 302, 303], [401, 402, 403]] }),
        ],
      },
    ],
  });
  const r = releverSieges(MOI, [carte(S, M, 10_000), resume(S, M, 10_100), journaux]);
  const [a1, a2, a3] = r.sieges[0].attaques;
  egal([a1.base, a1.monstres], [12, { attaque: [101, 102, 103], defense: [201, 202, 203] }], 'le détail complète la ligne du résumé du même combat (même heure) : base, monstres [attaque, défense]');
  egal(
    [a2.attaquant, a2.defenseur, a2.victoire, a2.base, a2.monstres?.attaque],
    [ENNEMI, ALLIE, true, 4, [301, 302, 303]],
    'une entrée de défense (type 2) : l’attaquant est opp_wizard_id, le résultat s’inverse, les monstres restent [attaque, défense]'
  );
  egal([a3.base, a3.monstres], [null, null], 'un combat dont le journal n’a pas été ouvert : ni base ni monstres');
  egal(r.sieges[0].sources.journaux, 2, 'deux combats au journal détaillé');
  egal(
    [a1.tour, a2.tour, a3.tour],
    [5, 4, null],
    'la tour de chaque combat, d’après le type de sa base sur la carte (2 → 5★, 3 → 4★) ; base inconnue : tour inconnue'
  );
  const lignes = tableauAttaques(r.sieges[0], NOUS);
  egal(lignes.find((l) => l.joueur.id === MOI)?.parTour, {
    5: { victoires: 1, defaites: 0, total: 1, taux: 100 },
    4: { victoires: 0, defaites: 0, total: 0, taux: null },
  }, 'le tableau par tour : sa victoire sur une tour 5★ ; son attaque à base inconnue n’est dans aucune');

  const sansResume = releverSieges(MOI, [carte(S, M, 10_000), journaux, journaux]);
  egal(sansResume.sieges[0].attaques.length, 2, 'sans le résumé : les seuls combats des journaux, une fois chacun (une entrée revient à chaque ouverture)');
  egal(sansResume.sieges[0].sources.resume, false, 'et la source le dit');
}

export function testSiegeStatistiquesDebuts() {
  titre('siège · statistiques — mes attaques complétées par leur début');
  const S = 2026110302;
  const M = 2026110302000049;
  // Le début d'une attaque : mes monstres (unités entières), ceux de la défense
  // (dans `unit_info`, avec le joueur qui défend), la base dans la requête.
  const debut = (t: number, base: number, defenseur: number, mes: number[], siens: number[]): EvenementGuilde => ({
    type: 'debut',
    t,
    commande: 'BattleGuildSiegeStart_v2',
    contenu: 'siege',
    params: { base_number: base, deck_id: 9 },
    battle_key: t,
    reponse: {
      ret_code: 0,
      tvalue: t,
      guildsiege_my_unit_list: mes.map((m) => ({ unit_master_id: m, wizard_id: MOI })),
      guildsiege_opp_unit_list: siens.map((m, i) => ({ pos_id: i + 1, unit_info: { unit_master_id: m, wizard_id: defenseur } })),
    },
  });
  // Le résumé : MOI→ENNEMI à 10 050, ENNEMI→ALLIE à 10 060, MOI→ENNEMI2 à 10 070.
  const r = releverSieges(MOI, [
    carte(S, M, 10_000),
    debut(10_020, 7, ENNEMI2, [31, 32, 33], [41, 42, 43]),
    debut(10_010, 12, ENNEMI, [11, 12, 13], [21, 22, 23]),
    debut(10_090, 3, ENNEMI, [51, 52, 53], [61, 62, 63]),
    resume(S, M, 10_100),
  ]);
  const [a1, a2, a3] = r.sieges[0].attaques;
  egal([a1.base, a1.monstres], [12, { attaque: [11, 12, 13], defense: [21, 22, 23] }], 'un début se relie à la première de MES attaques qui le suit, contre le même défenseur (relevé : dix sur dix)');
  egal([a3.base, a3.monstres?.attaque], [7, [31, 32, 33]], 'le défenseur départage deux débuts proches : celui contre ENNEMI2 ne prend pas l’attaque contre ENNEMI');
  egal(a2.monstres, null, 'l’attaque d’un autre joueur n’est jamais complétée par mes débuts');
  ok(r.sieges[0].attaques.every((x) => x.monstres?.attaque[0] !== 51), 'un début sans attaque après lui (abandonné, ou pas encore fini) ne se relie à rien');
}

export function testSiegeStatistiquesParticipation() {
  titre('siège · statistiques — les défenses de ma guilde, après la fin du siège');
  const S = 2026110302;
  const M = 2026110302000049;
  // La carte vue APRÈS la fin : sans défenses (relevé réel).
  const sansDefenses = carte(S, M, 10_000, false);
  const r0 = releverSieges(MOI, [sansDefenses, resume(S, M, 10_100)]);
  egal(r0.sieges[0].sources.defenses, false, 'la carte sans défenses : aucune défense connue');
  egal(bilanParJoueur(r0.sieges[0], NOUS)[0].decks, null, 'le bilan dit « inconnu », jamais « 0 deck en défense »');
  egal(manquesDuSiege(r0.sieges[0], 10_500), [], 'mais rien ne « manque » : les défenses se reconstituent d’après les combats (defensesDuJoueur…)');

  // L'écran des défenses de la guilde : il dit de quel siège il parle.
  const participation = vue('GetGuildSiegeParticipationInfo', 10_200, {
    participation_info: { guild_id: NOUS, siege_id: S, match_id: M },
    defense_deck_list: [{ deck_id: 81, wizard_id: ALLIE, win_count: 2, draw_count: 1, lose_count: 0 }],
    defense_deck_assign_list: [{ base_number: 9, deck_id: 81 }],
    wizard_info_list: [{ wizard_id: ALLIE, wizard_name: 'Allié', guild_id: NOUS }],
  });
  const r = releverSieges(MOI, [sansDefenses, resume(S, M, 10_100), participation]);
  const s = r.sieges[0];
  egal(s.defenses.map((d) => [d.deck, d.joueur, d.guilde, d.bases, d.victoires, d.nuls, d.defaites]), [[81, ALLIE, NOUS, [9], 2, 1, 0]], 'les défenses de ma guilde, du même match, avec leurs bases');
  egal(manquesDuSiege(s, 10_500), [], 'plus rien ne manque');
  const ailleurs = vue('GetGuildSiegeParticipationInfo', 10_300, { participation_info: { guild_id: NOUS, siege_id: 1, match_id: 1 }, defense_deck_list: [{ deck_id: 99, wizard_id: MOI }] });
  egal(releverSieges(MOI, [sansDefenses, ailleurs]).sieges.find((x) => x.matchId === M)?.defenses, [], 'celles d’un autre match ne s’y mêlent pas');
}

// Une carte du siège : les compteurs [gagnés, perdus] de chaque deck, et les
// défenses abattues. Deux guildes, ou trois.
const TIERCE = 503;
const TIERS1 = 3001;
const carteDirecte = (
  t: number,
  decks: Record<number, { joueur: number; gagnes?: number; perdus?: number; base?: number }>,
  o: { abattues?: Record<string, unknown>[]; trois?: boolean; utilises?: Record<number, number>; tenue?: { guilde: number; bati: number }; type?: number } = {}
) =>
  vue('GetGuildSiegeMatchupInfo', t, {
    match_info: { siege_id: 7, match_id: 70, match_start_time: 1_000, match_finish_time: 90_000, ...(o.type ? { match_type: o.type } : {}) },
    setup_values: { max_attack_unit_count: 30 },
    guild_list: [...guildes(7, 70, [1, 1]), ...(o.trois ? [{ siege_id: 7, match_id: 70, guild_id: TIERCE, guild_name: 'Tiers', pos_id: 3 }] : [])],
    wizard_info_list: [...joueurs, ...(o.trois ? [{ wizard_id: TIERS1, wizard_name: 'Tiers 1', guild_id: TIERCE }] : [])],
    base_list: [{ base_number: 12, base_type: 2, ...(o.tenue ? { guild_id: o.tenue.guilde, construct_time: o.tenue.bati } : {}) }, { base_number: 16, base_type: 3 }],
    defense_deck_list: Object.entries(decks).map(([deck, d]) => ({ deck_id: Number(deck), wizard_id: d.joueur, win_count: d.gagnes ?? 0, lose_count: d.perdus ?? 0, draw_count: 0 })),
    defense_deck_assign_list: Object.entries(decks).flatMap(([deck, d]) => (d.base ? [{ deck_id: Number(deck), base_number: d.base, status: 1 }] : [])),
    defense_deck_status_list: o.abattues ?? [],
    used_unit_count_list: Object.entries(o.utilises ?? {}).map(([w, n]) => ({ wizard_id: Number(w), used_unit_count: n })),
  });
const resumeDirect = (t: number, ...lignes: Record<string, unknown>[][]) =>
  vue('getGuildSiegeMatchBattleLogSummary_v2', t, { guild_list: guildes(7, 70, [1, 1]), wizard_info_list: joueurs, wizard_battle_log_list: lignes.flat(), max_attack_unit_count: 30, used_unit_count_list: [] });
const abattue = (t: number, deck: number, base: number, attaquant: number, gAtt: number, gDef: number, status = 3) => ({
  base_number: base, deck_id: deck, status, attack_wizard_id: attaquant, attack_guild_id: gAtt, defense_guild_id: gDef, battle_start_time: t,
});
const unites = (t: number, deck: number, ids: number[]) =>
  vue('GetGuildSiegeBaseDefenseUnitList', t, { defense_unit_list: ids.map((m, i) => ({ deck_id: deck, pos_id: i + 1, unit_info: { unit_master_id: m } })) });

export function testSiegeStatistiquesEnDirect() {
  titre('siège · statistiques — l’onglet « Carte » : l’état à la dernière carte');
  const t0 = 5_000;
  const carteLue = (t: number, plus: Record<string, unknown> = {}) =>
    vue('GetGuildSiegeMatchupInfo', t, {
      match_info: { siege_id: 7, match_id: 70, match_type: 1, match_start_time: 1_000, match_finish_time: 90_000 },
      setup_values: { max_match_score: 20_000, max_attack_unit_count: 30, war_rest_start_time: 8_000, war_rest_finish_time: 9_000 },
      guild_list: [
        { ...guildes(7, 70, [1, 1])[0], match_score: 600, match_score_increment: 12, match_score_last_update_time: 4_940 },
        { ...guildes(7, 70, [1, 1])[1], match_score: 19_999, match_score_increment: 30, match_score_last_update_time: 5_000 },
      ],
      wizard_info_list: joueurs,
      base_list: [
        { base_number: 1, base_type: 1, guild_id: NOUS, base_status: 0, battle_start_time: 1_000 },
        { base_number: 18, base_type: 2, guild_id: EUX, base_status: 2, battle_start_time: 1_000 },
        { base_number: 22, base_type: 3, guild_id: NOUS, base_status: 1, battle_start_time: 6_800 },
        { base_number: 14, base_type: 1, guild_id: EUX, base_status: 0, battle_start_time: 1_000 },
      ],
      visible_base_number_list: [18],
      defense_deck_list: [72, 73, 74].map((deck_id) => ({ deck_id, wizard_id: ENNEMI, win_count: 0, lose_count: 0 })),
      defense_deck_assign_list: [72, 73, 74].map((deck_id) => ({ deck_id, base_number: 18, status: 1 })),
      defense_deck_status_list: [abattue(4_800, 72, 18, MOI, NOUS, EUX), abattue(4_900, 73, 18, ALLIE, NOUS, EUX, 2)],
      defense_deck_mark_info: [72, 73, 74].map((deck_id) => ({ deck_id, mark_wizard_id_list: deck_id === 73 ? [] : [ALLIE] })),
      alert_ping_info_list: { ping: [14, 18], prohibit: [22] },
      alert_memo_list: { 18: { base_number: 18, wizard_id: ALLIE, memo: 'à finir  ', memo_id: 1 }, 22: { base_number: 22, wizard_id: ALLIE, memo: '  ', memo_id: 2 } },
      used_unit_count_list: [{ wizard_id: MOI, used_unit_count: 30 }, { wizard_id: ALLIE, used_unit_count: 7 }],
      ...plus,
    });
  const lus = releverSieges(MOI, [carteLue(t0), unites(5_001, 74, [21, 22, 23])]);
  const s = dernierMontrable(lus.sieges);
  ok(s !== null, 'un siège dont la carte a été vue : l’onglet s’ouvre');
  if (!s) return;
  const resumeSeul = dernierMontrable(releverSieges(MOI, [resumeDirect(t0, combat(MOI, NOUS, ENNEMI, EUX, 4_000, true))]).sieges);
  egal([resumeSeul?.reconstitution, resumeSeul?.historique.tours.length, resumeSeul && bilansDesGuildes(resumeSeul, resumeSeul.direct, 4_000).map((b) => [b.guilde, b.carte, b.victoires])], [{ entiere: true, sansCarte: true, sansTour: 3 }, 0, [[NOUS, null, 1], [EUX, null, 0]]], 'un seul combat connu, sans sa tour : le siège se montre, sans carte ni score inventé, et les deux attaques que le jeu compte en plus manquent');
  ok(!aUneCarte(releverSieges(MOI, [carteLue(95_000)]).sieges[0]), 'une carte vue seulement après la fin du siège ne le raconte pas');
  const etat = s.direct;
  egal(Math.round(scoreALHeure(etat.guildes[0], etat, 5_000)), 612, 'le score avance de ses points par minute : 12 en une minute');
  egal(scoreALHeure(etat.guildes[1], etat, 6_000), 20_000, 'jamais au-delà du maximum');
  egal(secondesHorsPause(7_900, 9_100, etat.pause), 200, 'la pause ne compte pas');
  egal([secondesHorsPause(8_100, 8_900, etat.pause), enPause(etat, 8_500), enPause(etat, 9_000)], [0, true, false], 'pendant la pause, rien n’avance');

  const territoires = territoiresEnDirect(s);
  egal(territoires.map((x) => [x.position, x.tours.map((y) => y.base)]), [[1, [1]], [2, [14, 18, 22]]], 'les tours par territoire, le mien d’abord, le QG en tête');
  const tour18 = territoires[1].tours.find((x) => x.base === 18)!;
  egal([tour18.debout, tour18.defenses.length, tour18.enCours, tour18.atteignable, tour18.tag, tour18.croix], [2, 3, 1, true, 2, false], 'une tour : ses défenses debout (celle en combat l’est encore), atteignable, son tag — SUPPOSÉ : son rang dans la liste');
  egal(tour18.defenses.map((x) => [x.statut, x.attaquant]), [['abattue', MOI], ['enCours', ALLIE], ['debout', null]], 'chaque défense : abattue, en combat ou debout, et par qui');
  const tour22 = territoires[1].tours.find((x) => x.base === 22)!;
  egal([tour22.ouvre, tour22.atteignable, tour22.tag, tour22.croix], [6_800, false, null, true], 'une tour prise : l’heure où elle s’ouvre ; sa croix, sans tag');
  egal([tour18.messages, tour22.messages], [[{ texte: 'à finir', auteur: ALLIE }], []], 'le message d’une tour (un objet rangé par base, relevé en jeu) et son auteur ; un message vide n’en est pas un');
  egal(releverSieges(MOI, [carteLue(t0, { alert_memo_list: [] })]).sieges[0].direct?.tours.flatMap((x) => x.messages), [], 'aucun message : le jeu envoie un tableau vide');
  egal(combatsEnCours(territoires).map((x) => x.deck), [73], 'nos combats en cours');
  egal(defensesMarquees(territoires).map((x) => [x.deck, x.marques, x.monstres]), [[74, [ALLIE], [21, 22, 23]]], 'les défenses marquées : celles encore debout seulement, avec leurs monstres');
  const restantes = attaquesRestantes(s, NOUS)!;
  egal(restantes.membres.find((x) => x.joueur.id === ALLIE)?.n, 7, 'un allié à 7 monstres utilisés : trois attaques entamées, sept restantes');
  ok(!restantes.membres.some((x) => x.joueur.id === MOI) && restantes.finis >= 1, 'qui a tout joué ne figure pas parmi les restants');

  // Les deux cartes : chaque tour a sa place, chaque chemin relie deux tours.
  const clePoint = (p: { x: number; y: number }) => `${p.x}/${p.y}`;
  for (const [carte, couleurs, nChemins] of [['saison', ['bleue', 'rouge', 'jaune'], 3 * 24 + 12], ['tournoi', ['bleue', 'rouge'], 2 * 25 + 8]] as const) {
    const points = couleurs.flatMap((c) => (['QG', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const).map((n) => pointDeTour(carte, c, n)));
    ok(points.every((p) => p !== null && p.x > 0 && p.x < LARGEUR_CARTE && p.y > 0 && p.y < HAUTEUR_CARTE), `${carte} : chaque tour a une place, dans la carte`);
    egal(new Set(points.map((p) => clePoint(p!))).size, 13 * couleurs.length, `${carte} : et chacune la sienne`);
    const chemins = cheminsDeLaCarte(carte);
    egal([chemins.length, new Set(chemins.map(([x, y]) => [clePoint(x), clePoint(y)].sort().join(' '))).size], [nChemins, nChemins], `${carte} : ses chemins, aucun en double`);
    egal(couleurs.map((c) => chemins.filter((b) => b.some((p) => clePoint(p) === clePoint(pointDeTour(carte, c, 'QG')!))).length), couleurs.map(() => 3), `${carte} : trois chemins partent de chaque QG`);
  }
  ok(pointDeTour('saison', 'bleue', null) === null && pointDeTour('tournoi', 'jaune', 1) === null, 'un numéro inconnu, ou un territoire que la carte n’a pas, n’a pas de place');

  // La carte d'après la fin n'a plus de défenses : elle n'efface pas la dernière.
  const apres = releverSieges(MOI, [carteLue(t0), carteLue(t0 + 30, { defense_deck_assign_list: [], defense_deck_list: [] })]);
  egal(apres.sieges[0].direct?.t, t0, 'une carte sans défenses ne remplace pas la dernière carte du siège');

  // L'HISTOIRE : la carte revue à une heure passée. La tour 18 (à eux) perd la défense
  // 72 à 5 020, puis est prise à 5 050 ; les nouvelles défenses sont intactes.
  const bases = (g18: number, ouvre18: number) => [
    { base_number: 1, base_type: 1, guild_id: NOUS, base_status: 0, battle_start_time: 1_000 },
    { base_number: 18, base_type: 2, guild_id: g18, base_status: g18 === NOUS ? 1 : 2, battle_start_time: ouvre18, construct_time: ouvre18 },
  ];
  const scoresA = (t: number, score: number, inc: number) => [{ ...guildes(7, 70, [1, 1])[1], match_score: score, match_score_increment: inc, match_score_last_update_time: t }];
  const etape = (t: number, plus: Record<string, unknown>) => carteLue(t, { defense_deck_mark_info: [], alert_ping_info_list: [], ...plus });
  const film = releverSieges(MOI, [
    etape(5_000, { base_list: bases(EUX, 1_000), defense_deck_status_list: [], guild_list: scoresA(5_000, 100, 10) }),
    etape(5_030, { base_list: bases(EUX, 1_000), defense_deck_status_list: [abattue(5_020, 72, 18, MOI, NOUS, EUX)], guild_list: scoresA(5_020, 120, 10) }),
    etape(5_060, {
      base_list: bases(NOUS, 5_050 + 3_600),
      defense_deck_assign_list: [{ deck_id: 90, base_number: 18, status: 1 }],
      defense_deck_list: [{ deck_id: 90, wizard_id: ALLIE, win_count: 0, lose_count: 0 }],
      defense_deck_status_list: [],
      guild_list: scoresA(5_050, 140, 12),
    }),
  ]).sieges[0];
  ok(aUneCarte(film), 'le siège raconté');
  if (!aUneCarte(film)) return;
  const tour = (t: number) => etatA(film, t).tours.find((x) => x.base === 18)!;
  egal([tour(5_010).guilde, tour(5_040).guilde, tour(5_061).guilde], [EUX, EUX, NOUS], 'une tour revue : à eux, puis prise');
  egal([etatA(film, 5_010).combats.length, etatA(film, 5_040).combats.map((x) => x.deck)], [0, [72]], 'une défense abattue ne l’est qu’à partir de son heure');
  egal(etatA(film, 5_061).combats, [], 'la tour prise : ses nouvelles défenses sont intactes');
  egal([etatA(film, 4_000).tours.length, tour(4_000).guilde], [2, EUX], 'avant la première carte : celle-ci');
  egal(Math.round(bilansDesGuildes(film, etatA(film, 5_018), 5_018)[0].carte!.score), 103, 'le score à une heure passée : le dernier lu avant, et ses points par minute');
  egal(film.historique.prises.map((p) => [p.t, p.base, p.guilde, p.de]), [[5_050, 18, NOUS, EUX]], 'la prise, à son heure exacte');
  egal([tour(5_049).guilde, tour(5_050).guilde], [EUX, NOUS], 'et la tour change de mains à cette heure, pas à la carte suivante');
  ok(JSON.stringify(film.historique.tours.find((x) => x.base === 1)).split('"t"').length === 2, 'une tour qui ne change pas ne s’écrit qu’une fois');

  // Le REJEU : ce que ma guilde voyait et posait, carte après carte.
  const rejeu = releverSieges(MOI, [
    etape(5_000, { visible_base_number_list: [18], defense_deck_status_list: [abattue(4_990, 73, 18, ALLIE, NOUS, EUX, 2)], alert_ping_info_list: { ping: [18], prohibit: [] }, alert_memo_list: [] }),
    etape(5_030, {
      visible_base_number_list: [18, 22],
      defense_deck_status_list: [abattue(5_012, 74, 18, MOI, NOUS, EUX, 2)],
      defense_deck_mark_info: [{ deck_id: 72, mark_wizard_id_list: [ALLIE] }],
      alert_ping_info_list: { ping: [], prohibit: [22] },
      alert_memo_list: [],
    }),
    etape(5_060, { visible_base_number_list: [18, 22], defense_deck_status_list: [], alert_memo_list: [] }),
    etape(5_090, { visible_base_number_list: [18, 22], defense_deck_status_list: [abattue(5_040, 72, 18, ALLIE, NOUS, EUX, 2)], alert_memo_list: [] }),
    etape(5_120, { visible_base_number_list: [], defense_deck_status_list: [], alert_memo_list: [] }),
  ]).sieges[0];
  ok(aUneCarte(rejeu), 'le siège à rejouer');
  if (!aUneCarte(rejeu)) return;
  const enCoursA = (t: number) => etatA(rejeu, t).combats.filter((x) => x.enCours).map((x) => x.deck);
  egal([enCoursA(4_980), enCoursA(5_005), enCoursA(5_030), enCoursA(5_060)], [[], [73], [74], []], 'un combat en cours : de son début à la carte qui ne le montre plus');
  egal([enCoursA(5_020), enCoursA(5_070), enCoursA(5_095)], [[73, 74], [], [72]], 'commencé avant une carte qui ne le portait pas : montré à la carte qui le porte');
  const vueA = (t: number) => etatA(rejeu, t).tours.filter((x) => x.base !== 1).map((x) => [x.base, x.atteignable, x.tag, x.croix]);
  egal(vueA(5_010).find((x) => x[0] === 18), [18, true, 1, false], 'le tag d’alors, la tour atteignable');
  egal([vueA(5_040).find((x) => x[0] === 22), vueA(5_070).find((x) => x[0] === 22)], [[22, true, null, true], [22, true, null, false]], 'une croix posée puis retirée');
  egal([etatA(rejeu, 5_010).marques, etatA(rejeu, 5_040).marques, etatA(rejeu, 5_070).marques], [[], [{ deck: 72, joueurs: [ALLIE] }], []], 'une marque posée puis retirée');
  egal(rejeu.historique.vues.length, 4, 'une carte qui n’y change rien ne s’écrit pas');
  const finVue = releverSieges(MOI, [
    etape(5_000, { defense_deck_status_list: [abattue(4_990, 73, 18, ALLIE, NOUS, EUX, 2)] }),
    resumeDirect(5_020, combat(ALLIE, NOUS, ENNEMI, EUX, 5_010, false)),
    etape(5_040, { defense_deck_status_list: [] }),
  ]).sieges[0];
  ok(aUneCarte(finVue), 'le siège à rejouer, journal ouvert');
  if (!aUneCarte(finVue)) return;
  egal([etatA(finVue, 5_009), etatA(finVue, 5_010)].map((e) => e.combats.filter((x) => x.enCours).length), [1, 0], 'un combat au journal finit à son heure, pas à la carte suivante');
  const avantFin = attaquesRestantes(finVue, NOUS, { t: 5_005, enCours: [ALLIE] })!;
  const apresFin = attaquesRestantes(finVue, NOUS, { t: 5_015, enCours: [] })!;
  const reste = (r: typeof avantFin) => r.membres.find((x) => x.joueur.id === ALLIE)?.n;
  egal([reste(avantFin), reste(apresFin)], [9, 9], 'les attaques restantes d’alors : entamée, puis finie, la même attaque ne compte qu’une fois');

  // Entre deux changements, la carte est la même : la lecture ne la recalcule pas.
  const heures = heuresDesChangements(rejeu);
  ok(heures.every((h, i) => i === 0 || h > heures[i - 1]), 'les heures des changements, rangées, sans double');
  for (const t of [5_000, 5_011, 5_012, 5_029, 5_059, 5_100, 5_119]) {
    const sansHeure = (e: ReturnType<typeof etatA>) => ({ ...e, t: 0, guildes: e.guildes.map((g) => [g.guilde, g.score]) });
    egal(sansHeure(etatA(rejeu, dernierChangement(heures, t))), sansHeure(etatA(rejeu, t)), `à ${t} : la carte de son dernier changement`);
  }
  egal(dernierChangement(heures, 10), 10, 'avant le premier changement : l’heure elle-même');

  // La lecture : la vitesse, et la pause sautée.
  const nuit = { debut: 8_000, fin: 9_000 };
  egal(avancerLecture(5_000, 2, 120, nuit), 5_240, 'deux secondes de lecture à ×120 : quatre minutes de siège');
  egal([avancerLecture(7_990, 1, 30, nuit), avancerLecture(8_500, 1, 30, nuit), avancerLecture(9_000, 1, 30, nuit), avancerLecture(8_500, 1, 30, null)], [9_020, 9_000, 9_030, 8_530], 'la pause du siège se saute');

  const evts = evenementsDuSiege(film);
  egal(evts.map((e) => [e.genre, e.t]), [['combat', 5_020], ['prise', 5_050]], 'le journal : les combats et les prises, dans l’ordre');
  egal([filtrerEvenements(evts, 'prises').length, filtrerEvenements(evts, 'gagnes').length, filtrerEvenements(evts, 'perdus').length], [1, 1, 0], 'ses filtres');
  const recap = recapDesJoueurs(film);
  egal(recap.find((l) => l.joueur.id === MOI), { joueur: recap.find((l) => l.joueur.id === MOI)!.joueur, faites: 1, victoires: 1, defaites: 0, taux: 100, defVictoires: 0, defDefaites: 0 }, 'le récapitulatif d’un joueur');
  egal(recap.find((l) => l.joueur.id === ENNEMI)?.defDefaites, 1, 'et de celui qu’il a battu, en défense');
  egal(bilansDesGuildes(film, etatA(film, 5_061), 5_061)[0].carte!.tours, 1, 'les tours tenues, sans le QG');
}

// Un siège de tournoi (deux guildes) que sa carte ne raconte pas, ou pas tout.
export function testSiegeStatistiquesReconstitue() {
  titre('siège · statistiques — l’onglet « Carte » : un siège reconstitué d’après ses combats');
  egal([pointsParMinute('saison', 12), pointsParMinute('saison', 13), pointsParMinute('saison', 14), pointsParMinute('saison', 34)], [12, 18, 24, 44], 'saison : un point par tour reliée, et le bonus à 13 puis 14');
  egal([pointsParMinute('tournoi', 12), pointsParMinute('tournoi', 13), pointsParMinute('tournoi', 17)], [24, 46, 54], 'tournoi : deux points par tour reliée, et le bonus à 13');

  const DEBUT = 100_000;
  const attaque = (t: number, base: number, victoire: boolean, plus: Partial<AttaqueSiege> = {}): AttaqueSiege => ({
    t: DEBUT + t, attaquant: MOI, guildeAttaquante: NOUS, defenseur: ENNEMI, guildeDefense: EUX, victoire, base, monstres: { attaque: [], defense: [t, t + 1, t + 2] }, points: null, tour: null, ...plus,
  });
  const socle = releverSieges(MOI, [resumeDirect(5_000, combat(MOI, NOUS, ENNEMI, EUX, 4_000, true))]).sieges[0];
  const siege = (attaques: AttaqueSiege[], plus: Partial<SiegeReleve> = {}): SiegeReleve => ({ ...socle, debut: DEBUT, fin: DEBUT + 20_000, vu: DEBUT + 15_000, attaques, ...plus });
  // La tour 25 (rang 11 du territoire 2) : cinq victoires, une défaite entre elles.
  const cinq = [60, 120, 240, 300, 360].map((t) => attaque(t, 25, true));
  const s = siegeMontrable(siege([...cinq, attaque(180, 25, false)]))!;
  const tour = (x: typeof s, t: number, base = 25) => etatA(x, DEBUT + t).tours.find((y) => y.base === base)!;
  egal(VICTOIRES_POUR_PRENDRE, 5, 'cinq victoires prennent une tour');
  egal([tour(s, 359).guilde, tour(s, 360).guilde, tour(s, 360).ouvre], [EUX, NOUS, DEBUT + 360 + 1_800], 'à la cinquième : elle change de mains, protégée une demi-heure en tournoi');
  egal(s.historique.prises, [{ t: DEBUT + 360, base: 25, guilde: NOUS, de: EUX }], 'la prise est au journal');
  egal([tour(s, 0).decks.length, tour(s, 0, 1).decks.length], [6, 0], 'ses défenses : celles qu’on y a affrontées ; le QG n’en a pas');
  egal(tour(s, 0, 24).decks.length, 5, 'une tour jamais attaquée : cinq défenses inconnues');
  egal(etatA(s, DEBUT + 250).combats.map((x) => x.attaquant), [MOI, MOI, MOI], 'les défenses abattues à cette heure, une défaite n’en abat pas');
  const score = (t: number, guilde: number) => Math.round(bilansDesGuildes(s, etatA(s, DEBUT + t), DEBUT + t).find((b) => b.guilde === guilde)!.carte!.score);
  egal([score(60, NOUS), score(60, EUX), score(180, EUX)], [24 + 15, 24, 72 + 5], 'les scores : les tours à la minute, 15 par attaque gagnée, 5 par défense gagnée');
  egal(etatA(s, DEBUT + 360).guildes.find((g) => g.guilde === EUX)?.parMinute, 22, 'une tour de moins : deux points par minute de moins');
  egal(s.reconstitution, { entiere: true, sansCarte: false, sansTour: 0 }, 'tout le siège est reconstitué');
  egal([s.direct.combats.filter((x) => x.enCours), s.historique.marques, s.historique.enCours], [[], [], []], 'ni combats en cours ni marques inventés');

  const avantPrise = territoiresEnDirect(s, etatA(s, reculer(s.historique.prises[0].t, DEBUT))).flatMap((x) => x.tours).find((x) => x.base === 25)!;
  egal([avantPrise.guilde, avantPrise.defenses.length, avantPrise.debout], [EUX, 6, 2], 'reculer de 10 s depuis une prise : la tour d’avant, ses défenses, ce qui restait debout');
  egal(reculer(DEBUT + 4, DEBUT), DEBUT, 'jamais avant le début du siège');

  const prise = { genre: 'prise', ...s.historique.prises[0] } as const;
  egal(combatDeLEvenement(s, prise), cinq[4], 'le combat d’une prise : sa dernière victoire');
  egal([combatDeLEvenement(s, { ...prise, t: prise.t + 2 }), combatDeLEvenement(s, { ...prise, t: prise.t + 3 }), combatDeLEvenement(s, { ...prise, guilde: EUX })], [cinq[4], null, null], 'à deux secondes près, de la guilde qui prend ; sinon aucun');

  // Deux guildes attaquent : chacune compte ses propres victoires.
  const partage = siegeMontrable(siege([...[1, 2, 3, 4].map((t) => attaque(t, 25, true)), ...[5, 6].map((t) => attaque(t, 25, true, { guildeAttaquante: 999 }))]))!;
  egal(partage.historique.prises, [], 'quatre victoires de l’une, deux de l’autre : la tour tient');

  // Le défenseur d'un combat dit qui tient la tour.
  const reprise = [...cinq, attaque(5_000, 25, true)];
  const sansCombat = siegeMontrable(siege(reprise))!;
  egal(sansCombat.historique.prises.map((p) => [p.t - DEBUT, p.guilde]), [[360, NOUS], [360 + 1_800, EUX]], 'reprise sans combat : la tour, laissée sans défense, tombe à la fin de sa protection');
  egal([tour(sansCombat, 2_159).guilde, tour(sansCombat, 2_160).guilde], [NOUS, EUX], 'et la carte la montre à cette heure');
  const inexpliquee = siegeMontrable(siege([attaque(500, 25, true, { attaquant: ENNEMI, guildeAttaquante: EUX, defenseur: MOI, guildeDefense: NOUS })]))!;
  egal(inexpliquee.historique.prises.map((p) => [p.t - DEBUT, p.guilde]), [[500, NOUS]], 'une prise que rien ne date : au combat qui la montre');

  // Une tour inconnue, le score final, la carte d'après la fin.
  const trou = siegeMontrable(siege([...cinq, { ...attaque(400, 25, true), base: null }], { fin: DEBUT + 1_000, vu: DEBUT + 2_000, guildes: socle.guildes.map((g) => ({ ...g, score: g.mienne ? 777 : 333 })) }))!;
  egal([trou.reconstitution?.sansTour, trou.direct.guildes.map((g) => [g.guilde, g.score])], [1, [[NOUS, 777], [EUX, 333]]], 'les combats sans tour sont comptés, et le score final est celui du jeu');
  egal(siegeMontrable(siege(cinq, { guildes: [] })), null, 'sans guildes connues (« Tous les sièges ») : rien');

  // Une carte vue PAR MOMENTS : elle fait foi quand elle est vue, les combats disent le
  // reste.
  const carteVue = (t: number, g25: number) =>
    vue('GetGuildSiegeMatchupInfo', DEBUT + t, {
      match_info: { siege_id: 7, match_id: 70, match_type: 4, match_start_time: DEBUT, match_finish_time: DEBUT + 20_000 },
      setup_values: { max_match_score: 20_000, max_attack_unit_count: 30 },
      guild_list: guildes(7, 70, [500, 600]).map((g) => ({ ...g, match_score_increment: 24, match_score_last_update_time: DEBUT + t })),
      wizard_info_list: joueurs,
      base_list: Array.from({ length: 26 }, (_, i) => ({ base_number: i + 1, base_type: i % 13 ? 2 : 1, guild_id: i + 1 === 25 ? g25 : i < 13 ? NOUS : EUX, base_status: 2, battle_start_time: DEBUT, construct_time: DEBUT })),
      visible_base_number_list: [25],
      defense_deck_list: [],
      defense_deck_assign_list: [{ deck_id: 90, base_number: 24, status: 1 }],
      defense_deck_status_list: [],
    });
  const suivi = releverSieges(MOI, [carteVue(1_000, EUX), carteVue(1_030, EUX), carteVue(9_000, EUX), carteVue(9_030, EUX)]).sieges[0];
  egal(suivi.historique?.lues, [[DEBUT + 1_000, DEBUT + 1_030], [DEBUT + 9_000, DEBUT + 9_030]], 'quand la carte a été suivie');
  egal(siegeMontrable(suivi)?.reconstitution, null, 'aucun combat hors de la carte : rien à reconstituer');
  const apres = (xs: number[], plus: Partial<AttaqueSiege> = {}) => xs.map((t) => attaque(t, 25, true, plus));
  const comble = siegeMontrable({
    ...suivi,
    attaques: [...apres([2_000, 2_010, 2_020, 2_030, 2_040]), ...apres([5_000, 5_010, 5_020, 5_030, 5_040], { attaquant: ENNEMI, guildeAttaquante: EUX, defenseur: MOI, guildeDefense: NOUS })],
  })!;
  egal([1_020, 2_039, 2_040, 5_040, 9_010].map((t) => tour(comble, t).guilde), [EUX, EUX, NOUS, EUX, EUX], 'écran fermé : prise puis reprise, que la carte n’a jamais montrées');
  egal([comble.reconstitution?.entiere, comble.historique.prises.length], [false, 2], 'en partie seulement ; les deux prises sont au journal');
  egal(tour(comble, 9_010, 24).decks, [90], 'la carte revue fait foi');
  egal(comble.direct, suivi.direct, 'au bout, la dernière carte');
  const ensuite = siegeMontrable({ ...suivi, attaques: apres([12_000, 12_010, 12_020, 12_030, 12_040]) })!;
  egal([ensuite.direct.t - DEBUT, tour(ensuite, 12_040).guilde], [12_040, NOUS], 'après la dernière carte : les combats continuent le siège');
}

export function testSiegeStatistiquesDirect() {
  titre('siège · statistiques — le direct : les combats vus par la suite des cartes');
  const lire = (evs: EvenementGuilde[]) => releverSieges(MOI, evs).sieges[0];
  const court = (s: ReturnType<typeof lire>) => s.attaques.map((x) => [x.t, x.attaquant, x.guildeAttaquante, x.defenseur, x.victoire, x.base]);
  const deck = { 72: { joueur: ENNEMI, base: 12 }, 73: { joueur: ENNEMI2, base: 16 } };

  // La valeur d'un compteur ne compte pas, sa variation oui.
  egal(lire([carteDirecte(2_000, { 72: { joueur: ENNEMI, gagnes: 5, perdus: 9 } })]).attaques, [], 'la première carte n’est pas une liste de combats : les compteurs d’un deck ne partent pas de zéro (tournoi relevé : 170 decks)');
  const perdue = lire([carteDirecte(2_000, deck), carteDirecte(2_030, { ...deck, 72: { ...deck[72], gagnes: 1 } })]);
  egal(court(perdue), [[2_030, 0, NOUS, ENNEMI, false, 12]], 'un compteur « gagné » qui monte : une attaque perdue contre cette défense, sa base, l’attaquant inconnu — à deux guildes, il est de l’autre');
  egal(combatsSansAttaquant(perdue), 1, 'compté parmi les combats sans attaquant');
  egal(perdue.attaques[0].tour, 5, 'sa tour, d’après le type de la base');
  egal(lire([carteDirecte(2_000, { 72: { joueur: ENNEMI, gagnes: 3 } }), carteDirecte(2_030, { 72: { joueur: ENNEMI, perdus: 1 } })]).attaques, [], 'des compteurs remis à zéro par leur joueur ne sont pas des combats');
  egal(court(lire([carteDirecte(2_000, deck, { trois: true }), carteDirecte(2_030, { ...deck, 72: { ...deck[72], gagnes: 1 } }, { trois: true })])), [[2_030, 0, 0, ENNEMI, false, 12]], 'à trois guildes, la guilde de l’attaquant est inconnue aussi : rien ne la dit');

  // Une défense abattue : l'attaquant, la base et l'heure exacte.
  const prise = [abattue(2_011, 72, 12, MOI, NOUS, EUX)];
  const gagnee = [carteDirecte(2_000, deck), unites(2_005, 72, [21, 22, 23]), carteDirecte(2_030, { ...deck, 72: { ...deck[72], perdus: 1 } }, { abattues: prise })];
  const sGagnee = lire(gagnee);
  egal(court(sGagnee), [[2_011, MOI, NOUS, ENNEMI, true, 12]], 'une défense abattue (statut 3) et sa variation : UN combat, à son heure exacte, son attaquant nommé');
  egal(sGagnee.attaques[0].monstres, { attaque: [], defense: [21, 22, 23] }, 'les monstres de la défense, connus par son deck ; ceux de l’attaque restent inconnus');
  egal(lire([carteDirecte(2_000, deck), carteDirecte(2_030, deck, { abattues: [abattue(2_011, 72, 12, MOI, NOUS, EUX, 2)] })]).attaques, [], 'un combat en cours (statut 2) n’est pas encore un combat');
  egal(court(lire([...gagnee, carteDirecte(2_060, { 73: deck[73] })])).length, 1, 'une défense qui quitte la carte (tour prise) : son combat reste');

  // Un combat vu EN COURS (statut 2) puis fini : son attaquant est connu.
  const statut2 = [abattue(2_003, 72, 12, ALLIE, NOUS, EUX, 2)];
  const defaite = [carteDirecte(2_000, deck, { trois: true, abattues: statut2 }), carteDirecte(2_030, { ...deck, 72: { ...deck[72], gagnes: 1 } }, { trois: true })];
  egal(court(lire(defaite)), [[2_030, ALLIE, NOUS, ENNEMI, false, 12]], 'une défaite vue en cours : son attaquant et sa guilde, même à trois guildes');
  egal(court(lire([...defaite, resumeDirect(2_040, combat(ALLIE, NOUS, ENNEMI, EUX, 2_022, false))])), [[2_022, ALLIE, NOUS, ENNEMI, false, 12]], 'le résumé ouvert ensuite : le même combat, à son heure exacte');
  egal(
    lire([carteDirecte(2_000, deck, { trois: true, abattues: statut2 }), carteDirecte(2_030, { ...deck, 72: { ...deck[72], gagnes: 1, perdus: 1 } }, { trois: true })]).attaques.map((x) => x.attaquant),
    [0, 0],
    'deux combats finis sur la même défense : on ne sait pas lequel était en cours'
  );
  egal(
    court(lire([carteDirecte(2_000, deck, { trois: true, abattues: statut2 }), carteDirecte(2_030, deck, { trois: true }), carteDirecte(2_060, { ...deck, 72: { ...deck[72], gagnes: 1 } }, { trois: true })])).map((x) => x[1]),
    [0],
    'un combat qui n’est plus en cours sur la carte d’avant ne nomme pas le suivant'
  );

  // ⚠️ La victoire qui PREND une tour : ses défenses quittent la carte, jamais en
  // statut 3 (relevé : 40 victoires sur 241).
  const tour = (guilde: number, bati: number) => ({ trois: true, type: 1, tenue: { guilde, bati } });
  const sansBase = { 72: { joueur: ENNEMI, perdus: 1 }, 73: deck[73] };
  const tourPrise = [carteDirecte(2_000, deck, { ...tour(EUX, 1_000), abattues: statut2 }), carteDirecte(2_030, sansBase, tour(NOUS, 2_029 + 3_600))];
  egal(court(lire(tourPrise)), [[2_029, ALLIE, NOUS, ENNEMI, true, 12]], 'une tour prise : l’attaquant vu en cours, la base d’avant, et l’heure exacte (la protection d’une heure en moins)');
  egal(court(lire([...tourPrise, resumeDirect(2_040, combat(ALLIE, NOUS, ENNEMI, EUX, 2_029, true))])).length, 1, 'le résumé ouvert ensuite ne la double pas');
  egal(
    court(lire([carteDirecte(2_000, deck, tour(EUX, 1_000)), carteDirecte(2_030, sansBase, tour(TIERCE, 2_029 + 3_600))])),
    [[2_029, 0, TIERCE, ENNEMI, true, 12]],
    'une tour prise sans combat vu en cours : l’attaquant inconnu, sa guilde est celle qui tient la tour'
  );

  // Le journal, ouvert après : le même combat, jamais deux.
  const apres = lire([...gagnee, resumeDirect(2_040, combat(MOI, NOUS, ENNEMI, EUX, 2_011, true))]);
  egal(court(apres), [[2_011, MOI, NOUS, ENNEMI, true, 12]], 'le résumé ouvert ensuite : le même combat, complété par la carte (base)');
  egal(apres.attaques[0].monstres?.defense, [21, 22, 23], 'et par les monstres de sa défense');
  const nomme = lire([carteDirecte(2_000, deck), carteDirecte(2_030, { ...deck, 72: { ...deck[72], gagnes: 1 } }), resumeDirect(2_040, combat(ALLIE, NOUS, ENNEMI, EUX, 2_022, false))]);
  egal([court(nomme), combatsSansAttaquant(nomme)], [[[2_022, ALLIE, NOUS, ENNEMI, false, 12]], 0], 'une défaite anonyme, nommée par le résumé ouvert ensuite, à son heure exacte');
  const suite = lire([carteDirecte(2_000, deck), resumeDirect(2_040, combat(ALLIE, NOUS, ENNEMI, EUX, 2_022, false)), carteDirecte(2_050, { ...deck, 72: { ...deck[72], gagnes: 2 } })]);
  egal(court(suite).map((x) => x[1]), [ALLIE, 0], 'un résumé entre deux cartes : le combat qu’il donne, et le seul qu’il n’a pas');
  egal(court(lire([resumeDirect(2_040, combat(ALLIE, NOUS, ENNEMI, EUX, 1_500, false)), carteDirecte(2_030, deck, { abattues: [abattue(1_800, 72, 12, MOI, NOUS, EUX)] })])).length, 1, 'avant le résumé, il dit TOUT : la carte n’y ajoute aucun combat');
  const deux = lire([
    carteDirecte(2_000, deck),
    carteDirecte(2_030, { ...deck, 72: { ...deck[72], gagnes: 1 }, 74: { joueur: ENNEMI, base: 16 } }),
    carteDirecte(2_060, { ...deck, 72: { ...deck[72], gagnes: 2 }, 74: { joueur: ENNEMI, base: 16, gagnes: 1 } }),
    resumeDirect(2_070, combat(ALLIE, NOUS, ENNEMI, EUX, 2_020, false), combat(ALLIE, NOUS, ENNEMI, EUX, 2_040, false), combat(MOI, NOUS, ENNEMI, EUX, 2_050, false)),
  ]);
  egal(deux.attaques.map((x) => [x.t, x.base === null]), [[2_020, false], [2_040, true], [2_050, false]], 'deux défenses du même joueur attaquées entre deux cartes : le premier combat ne prend la base d’aucune (on ne sait pas laquelle) ; le dernier, seul restant, la sienne');

  // Un journal détaillé ouvert après le résumé.
  const detail = vue('GetGuildSiegeBattleLogByWizardId', 2_300, {
    log_list: [{ battle_log_list: [{ log_id: 5, siege_id: 7, match_id: 70, log_type: 1, wizard_id: MOI, guild_id: NOUS, opp_wizard_id: ENNEMI, opp_guild_id: EUX, win_lose: 1, log_timestamp: 2_200, base_number: 12, view_battle_deck_info: [[1, 2, 3], [4, 5, 6]] }] }],
  });
  egal(court(lire([carteDirecte(2_000, deck), resumeDirect(2_040, combat(ALLIE, NOUS, ENNEMI, EUX, 1_500, false)), detail])).map((x) => x[0]), [1_500, 2_200], 'un combat du journal détaillé que le résumé, plus ancien, n’a pas : compté');

  // Un combat regardé en cours.
  const regarde = (t: number) =>
    ({ ...vue('GetGuildSiegeAttackUnitListInBattle', t, { guildsiege_attack_unit_list: [{ wizard_id: ALLIE, unit_list: [{ pos_id: 2, unit_master_id: 12 }, { pos_id: 1, unit_master_id: 11 }, { pos_id: 3, unit_master_id: 13 }] }] }, { base_number: 12, deck_id: 72 }) });
  const enCours = lire([carteDirecte(2_000, deck), regarde(2_005), regarde(2_008), carteDirecte(2_030, { ...deck, 72: { ...deck[72], gagnes: 1 } })]);
  egal([court(enCours), enCours.attaques[0].monstres?.attaque], [[[2_030, ALLIE, NOUS, ENNEMI, false, 12]], [11, 12, 13]], 'un allié regardé en plein combat : la défaite vue par la carte est la sienne, avec ses monstres (leader en tête)');
  const tard = lire([carteDirecte(2_000, deck), regarde(2_005), carteDirecte(3_500, { ...deck, 72: { ...deck[72], gagnes: 1 } })]);
  egal(court(tard)[0][1], 0, 'trop tard pour être ce combat : l’attaquant reste inconnu');

  // Les attaques qui restent à chacun.
  const restant = lire([carteDirecte(2_000, deck, { utilises: { [MOI]: 6, [ALLIE]: 3 } })]);
  egal(restant.attendues.find((x) => x.joueur === MOI)?.n, 10, 'les attaques attendues, d’après la carte, sans résumé');
  egal(
    tableauAttaques(restant, NOUS).map((l) => [l.joueur.id, l.faites, l.manquees]).sort((x, y) => x[0]! - y[0]!),
    [[MOI, 0, 8], [ALLIE, 0, 9]],
    'ce qui reste compte les monstres déjà utilisés : une attaque en cours, ou pas encore nommée, est faite'
  );
}

export function testSiegeStatistiquesFiltres() {
  titre('siège · statistiques — les filtres : résultat, monstres, côté');
  const combat = (t: number, victoire: boolean | null, monstres: AttaqueSiege['monstres']): AttaqueSiege => ({
    t, attaquant: MOI, guildeAttaquante: NOUS, defenseur: ENNEMI, guildeDefense: EUX, victoire, base: null, monstres, points: null, tour: null,
  });
  const A = combat(1, true, { attaque: [1, 2, 3], defense: [7, 8, 9] });
  const B = combat(2, false, { attaque: [1, 4, 5], defense: [2, 8, 6] });
  const C = combat(3, true, null);
  const D = combat(4, null, { attaque: [9, 2, 1], defense: [3, 4, 5] });
  const tous = [A, B, C, D];
  const f = (x: Partial<FiltreSiege>): FiltreSiege => ({ ...FILTRE_VIDE, ...x });

  egal(filtrerCombats(tous, FILTRE_VIDE), tous, 'sans filtre : tout');
  egal(filtrerCombats(tous, f({ resultat: 'victoires' })), [A, C], 'victoires : les combats gagnés, monstres connus ou non');
  egal(filtrerCombats(tous, f({ resultat: 'defaites' })), [B], 'défaites : un résultat inconnu n’en est pas une');
  egal(filtrerCombats(tous, f({ monstres: [1] })), [A, B, D], 'un monstre : les combats où il est, d’un côté ou de l’autre');
  egal(filtrerCombats(tous, f({ monstres: [1, 2] })), [A, D], 'deux monstres : ils doivent être TOUS les deux dans la même équipe');
  egal(filtrerCombats(tous, f({ monstres: [2], cote: 'defense' })), [B], 'côté défense : seulement dans l’équipe qui défend');
  egal(filtrerCombats(tous, f({ monstres: [2], cote: 'attaque', resultat: 'victoires' })), [A], 'les filtres se cumulent');
  ok(!filtrerCombats(tous, f({ monstres: [1] })).includes(C), 'un combat aux monstres inconnus ne passe jamais un filtre de monstres');

  egal(bilanDesCombats([A, B, C, D]), { n: 4, victoires: 2, defaites: 1, taux: (100 * 2) / 3 }, 'le bilan : le taux sur les seuls résultats connus');
  egal(bilanDesCombats([]).taux, null, 'aucun combat : pas de taux');

  const def = (deck: number, monstres: number[] | null): DefenseSiege => ({ deck, joueur: ENNEMI, guilde: EUX, bases: [], victoires: 0, nuls: 0, defaites: 0, monstres });
  const defenses = [def(1, [7, 8, 9]), def(2, null), def(3, [8, 1, 2])];
  egal(filtrerDefenses(defenses, f({ monstres: [8] })).map((d) => d.deck), [1, 3], 'les défenses qui ont le monstre (inconnues exclues)');
  egal(filtrerDefenses(defenses, f({ monstres: [8], cote: 'attaque' })).map((d) => d.deck), [1, 2, 3], 'chercher « en attaque » ne filtre pas les défenses');
  egal(filtrerDefenses(defenses, f({ resultat: 'defaites' })).length, 3, 'le résultat ne filtre pas les défenses');

  const s = releverSieges(MOI, [carte(2026110302, 2026110302000049, 10_000), resume(2026110302, 2026110302000049, 10_100)]).sieges[0];
  egal(monstresDuSiege({ ...s, attaques: [A, B], defenses: [def(5, [8, 6, 10])] }), [8, 1, 2, 6, 3, 4, 5, 7, 9, 10], 'les monstres du siège : les plus fréquents d’abord');
  ok(!filtreActif(FILTRE_VIDE) && filtreActif(f({ monstres: [1] })) && filtreActif(f({ resultat: 'victoires' })), 'un filtre est actif dès qu’il retient quelque chose');

  // Siège par siège, et par pages.
  const s1 = { ...s, matchId: 1, attaques: [A, B] };
  const s2 = { ...s, matchId: 2, attaques: [C] };
  const s3 = { ...s, matchId: 3, attaques: [D] };
  egal(
    combatsParSiege([s1, s2, s3], (x) => x.attaques, FILTRE_VIDE).map((g) => [g.siege.matchId, g.attaques]),
    [[1, [A, B]], [2, [C]], [3, [D]]],
    'les combats siège par siège, dans l’ordre des sièges'
  );
  egal(
    combatsParSiege([s1, s2, s3], (x) => x.attaques, f({ resultat: 'defaites' })).map((g) => g.siege.matchId),
    [1],
    'le filtre s’applique dans chaque siège ; un siège sans combat retenu n’a pas de groupe'
  );
  egal(pageDe([1, 2, 3, 4, 5, 6, 7], 0, 3), { page: 0, pages: 3, elements: [1, 2, 3] }, 'une page de trois');
  egal(pageDe([1, 2, 3, 4, 5, 6, 7], 2, 3), { page: 2, pages: 3, elements: [7] }, 'la dernière page, incomplète');
  egal(pageDe([1, 2], 5, 3), { page: 0, pages: 1, elements: [1, 2] }, 'une page qui n’existe plus (filtre) : ramenée dans les bornes');
  egal(pageDe([], 0, 3), { page: 0, pages: 1, elements: [] }, 'rien : une page vide, pas zéro page');

  // Des pages d'au plus N combats, jamais d'un nombre de sièges : un siège coupé reprend à la suivante.
  const groupes = combatsParSiege([s1, s2, s3], (x) => x.attaques, FILTRE_VIDE);
  egal(
    pagesDeCombats(groupes, 2).map((p) => p.map((m) => [m.groupe.siege.matchId, m.attaques.length, m.suite])),
    [[[1, 2, false]], [[2, 1, false], [3, 1, false]]],
    'deux combats par page : le premier siège remplit la page, les deux suivants partagent la seconde'
  );
  egal(
    pagesDeCombats(groupes, 1).map((p) => p.map((m) => [m.groupe.siege.matchId, m.suite])),
    [[[1, false]], [[1, true]], [[2, false]], [[3, false]]],
    'un siège plus long qu’une page reprend à la suivante, marqué « suite » ; son groupe reste entier (son bilan)'
  );
  ok(pagesDeCombats(groupes, 1)[1][0].groupe.attaques.length === 2, 'la suite garde le siège entier pour son bilan');
  egal(pagesDeCombats([]), [], 'aucun combat : aucune page');
  ok(COMBATS_PAR_PAGE <= 30 && DEFENSES_PAR_PAGE <= 30, 'des pages bornées : un siège relevé compte 204 combats aux monstres connus');

  // La carte : la couleur d'une guilde par sa place, le numéro d'une tour par sa base.
  const g = (position: number | null, mienne = false) => ({ id: 1, nom: '', position, rang: null, score: null, membres: null, attaques: null, monstresUtilises: null, mienne });
  egal([[1, 2, 3], [1, 2], []].map((l) => carteDuSiege({ guildes: l })), ['saison', 'tournoi', null], 'trois guildes : la carte de saison ; deux : celle du tournoi ; sinon on ne sait pas');
  egal(
    [couleurDeGuilde(g(3, true), 2, 3, 'saison'), couleurDeGuilde(g(2), 1, 3, 'saison'), couleurDeGuilde(g(1), 0, 3, 'saison')],
    ['bleue', 'rouge', 'jaune'],
    'en saison, ma guilde en place 3 : elle en bleu, la 2 en rouge, la 1 en jaune — comme sur la carte du jeu (relevé)'
  );
  egal(
    [couleurDeGuilde(g(2, true), 0, 2, 'saison'), couleurDeGuilde(g(1), 1, 2, 'saison'), couleurDeGuilde(g(3), 2, 2, 'saison')],
    ['bleue', 'rouge', 'jaune'],
    'ma guilde TOUJOURS en bleu, quelle que soit sa place ; la précédente en rouge (SUPPOSÉ : la carte tourne ainsi)'
  );
  egal([couleurDeGuilde(g(1, true), 0, 1, 'tournoi'), couleurDeGuilde(g(2), 1, 1, 'tournoi')], ['bleue', 'rouge'], 'en tournoi, ma guilde en place 1, l’autre en rouge (relevé)');
  egal([couleurDeGuilde(g(2, true), 1, 2, 'tournoi'), couleurDeGuilde(g(1), 0, 2, 'tournoi')], ['bleue', 'rouge'], 'SUPPOSÉ : en place 2 en tournoi, l’autre reste rouge — jamais jaune');
  egal([1, 2, 3].map((p) => couleurDePosition(p, 3, 'saison')), ['jaune', 'rouge', 'bleue'], 'les territoires des tours aussi : le mien en bleu');
  egal([couleurDeGuilde(g(null, true), 2), couleurDeGuilde(g(null), 1)], ['bleue', 'rouge'], 'place inconnue : ma guilde en bleu, les autres dans l’ordre de la carte');
  // Saison : la carte du jeu comparée à l'état des bases au même instant.
  const numeros = (bases: number[], mienne = 3) => bases.map((b) => tourDeBase(b, 'saison', mienne)?.numero);
  egal(numeros([33, 35, 34, 29, 38]), [6, 7, 8, 9, 12], 'relevé en jeu : mon territoire (place 3), par les minuteries des tours en construction');
  egal(numeros([16, 20, 17, 19, 22, 24, 26, 25]), [9, 6, 3, 5, 7, 10, 11, 12], 'relevé en jeu : le territoire rouge (place 2)');
  egal(numeros([3, 13, 12, 11, 7, 9, 8, 2, 5]), [9, 11, 12, 10, 6, 7, 8, 3, 4], 'relevé en jeu : le territoire jaune (place 1) — le rang 1 y est la tour 3');
  egal(numeros([28, 30]), [1, 3], 'le territoire bleu (place 3) : 1 et 3 dans l’ordre des rangs');
  // Un second siège, ma guilde en place 2 : le jaune est la place 3, le rouge la place 1.
  egal(numeros([28, 30], 2), [3, 1], 'relevé en jeu (ma guilde en place 2) : la base 28, prise, est la tour jaune 3 — l’échange suit le jaune, pas la place 1');
  egal(numeros([2, 4], 2), [1, 3], 'ma guilde en place 2 : le territoire rouge (place 1) n’échange pas');
  for (const mienne of [1, 2, 3])
    for (const bloc of [0, 1, 2])
      egal(
        numeros(
          Array.from({ length: 12 }, (_, i) => bloc * 13 + i + 2),
          mienne
        ).sort((a, b) => Number(a) - Number(b)),
        [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        `saison, ma place ${mienne}, territoire ${bloc + 1} : les douze numéros, chacun une fois`
      );
  egal(numeros([4, 17, 30]), [1, 3, 3], 'le territoire jaune porte 1 au rang 3, les autres 3');
  // Tournoi : le journal des combats du siège relevé, comparé aux bases relevées.
  egal(
    [18, 23, 25, 9, 10, 13].map((b) => tourDeBase(b, 'tournoi', 1)),
    [
      { position: 2, numero: 4 },
      { position: 2, numero: 9 },
      { position: 2, numero: 12 },
      { position: 1, numero: 5 },
      { position: 1, numero: 9 },
      { position: 1, numero: 10 },
    ],
    'relevé en jeu, en tournoi : bases 18, 23, 25 = tours rouges 4, 9, 12 ; bases 9, 10, 13 = tours bleues 5, 9, 10 — le numéro n’est PAS le rang de la base'
  );
  egal(
    [1, 14, 27].map((b) => tourDeBase(b, 'saison', 3)),
    [
      { position: 1, numero: 'QG' },
      { position: 2, numero: 'QG' },
      { position: 3, numero: 'QG' },
    ],
    'les bases par blocs de 13, un par position, QG en tête (établi sur les sièges relevés)'
  );
  egal([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((r) => tourDeBase(14 + r, 'tournoi', 1)?.numero), [1, 2, 3, 4, 6, 7, 8, 5, 9, 11, 12, 10], 'le tournoi : les douze numéros, dans l’ordre des bases');
  egal([tourDeBase(5, null, 1), tourDeBase(1, null, 1)], [{ position: 1, numero: null }, { position: 1, numero: 'QG' }], 'carte inconnue : pas de numéro, sauf le QG');
  egal([tourDeBase(0, 'saison', 3), tourDeBase(1.5, 'saison', 3)], [null, null], 'une base invalide n’a pas de tour');
  egal([couleurDePosition(2), couleurDePosition(4)], ['rouge', null], 'la couleur d’un territoire ; au-delà de trois, aucune');

  // Les guildes nommées à côté des joueurs : la place dans CE siège d'abord.
  const ancien = { ...s, guildes: [{ ...g(2), id: 7, nom: 'Avant' }] };
  const recent = { ...s, guildes: [{ ...g(3), id: 7, nom: 'Après' }] };
  const connues = guildesDesSieges([recent, ancien]);
  egal(connues.get(7), { nom: 'Après', couleur: 'jaune', mienne: false }, 'une guilde vue dans plusieurs sièges : sa version la plus récente');
  egal(guildeDe(ancien, 7, connues), { nom: 'Avant', couleur: 'rouge', mienne: false }, 'dans un siège, sa place dans ce siège');
  egal(guildeDe({ ...s, guildes: [] }, 7, connues), { nom: 'Après', couleur: 'jaune', mienne: false }, 'le cumul (sans guildes) : le repli');
  egal(guildeDe({ ...s, guildes: [] }, 8, connues), null, 'une guilde inconnue : rien');

  const doublon = { ...s, joueurs: [{ id: 7, nom: 'Premier', guilde: NOUS }, { id: 7, nom: 'Second', guilde: EUX }] };
  egal([nomDuJoueur(doublon, 7), nomDuJoueur(doublon, 7), nomDuJoueur(doublon, 8)], ['Premier', 'Premier', null], 'les noms indexés : le premier joueur d’un identifiant l’emporte, un inconnu reste inconnu');
}

export function testSiegeStatistiquesEnsemble() {
  titre('siège · statistiques — la vue d’ensemble : bilan, courbe, monstres, historique');
  const S = 2026110302;
  const M = 2026110302000049;
  const r = releverSieges(MOI, [carte(S, M, 10_000), resume(S, M, 10_100)]);
  const s = r.sieges[0];

  // Le résumé : MOI gagne contre ENNEMI (10 050), ENNEMI gagne contre ALLIE
  // (10 060), MOI perd contre ENNEMI2 (10 070). Défenses de NOUS : deck 71
  // (1 V, 0 N, 2 D).
  const b = bilanDeLaGuilde(s, NOUS);
  egal([b.attaques.n, b.attaques.victoires, b.attaques.defaites, b.attaques.taux], [2, 1, 1, 50], 'le bilan en attaque de ma guilde');
  egal(
    b.defenses,
    { n: 1, tenus: 0, perdus: 1, tenue: 0 },
    'ses défenses d’après les COMBATS du siège (ENNEMI a battu ALLIE), jamais d’après les compteurs des decks (1 V, 2 D), qui ne sont pas ceux du siège'
  );
  egal(bilanDeLaGuilde({ ...s, sources: { ...s.sources, resume: false } }, NOUS).defenses, null, 'sans le résumé des combats : pas de taux inventé');

  egal(
    courbesDuSiege(s).map((c) => [c.guilde, c.points.map((p) => [p.t, p.attaques, p.victoires, p.wr])]),
    [
      [NOUS, [[9_900, 0, 0, null], [10_050, 1, 1, 100], [10_070, 2, 1, 50]]],
      [EUX, [[9_900, 0, 0, null], [10_060, 1, 1, 100]]],
    ],
    'les courbes : un départ à zéro au début du siège, puis un point par attaque — faites, gagnées, WR cumulés ; pas de WR avant la première'
  );
  const pts = courbesDuSiege(s)[0].points;
  egal([pointA(pts, 10_000).attaques, pointA(pts, 10_060).attaques, pointA(pts, 99_999).wr], [0, 1, 50], 'le point à une heure : le dernier atteint');
  const bornes = { ...s, debut: 10_000, attaques: [] };
  egal(
    [finDesCourbes({ ...bornes, fin: 50_000, vu: 20_000 }), finDesCourbes({ ...bornes, fin: 50_000, vu: 60_000 }), finDesCourbes({ ...bornes, fin: 50_000, vu: null }), finDesCourbes({ ...bornes, fin: null, vu: 20_000 })],
    [20_000, 50_000, 10_000, 20_000],
    'les courbes s’arrêtent au dernier écran vu, ou à la fin du siège'
  );
  egal(finDesCourbes({ ...s, debut: 1, fin: 2, vu: 2 }), Math.max(...s.attaques.map((x) => x.t)), 'jamais avant la dernière attaque');
  const avecWr = (...wr: (number | null)[]) => [{ points: wr.map((w, i) => ({ t: i, attaques: i, victoires: 0, defaites: 0, wr: w })) }];
  egal(bornesWr(courbesDuSiege(s)), { bas: 50, haut: 100 }, 'l’échelle du WR, centrée sur ses valeurs : de la dizaine sous le plus bas à celle au-dessus du plus haut');
  egal(bornesWr(avecWr(null, 66.7, 86.1)), { bas: 60, haut: 90 }, 'arrondie aux dizaines');
  egal(bornesWr(avecWr(83, 85)), { bas: 80, haut: 100 }, 'au moins 20 points d’écart, sans dépasser 100');
  egal(bornesWr(avecWr(2, 5)), { bas: 0, haut: 20 }, 'ni descendre sous 0');
  egal(bornesWr(avecWr(null)), { bas: 0, haut: 100 }, 'sans aucun WR : 0 à 100');

  const combat = (victoire: boolean, attaque: number[], defense: number[]): AttaqueSiege => ({
    t: 1, attaquant: MOI, guildeAttaquante: NOUS, defenseur: ENNEMI, guildeDefense: EUX, victoire, base: null, monstres: { attaque, defense }, points: null, tour: null,
  });
  const avecMonstres = {
    ...s,
    attaques: [
      combat(true, [1, 2, 3], [7, 8, 9]),
      combat(false, [2, 3, 1], [7, 8, 9]),
      combat(true, [3, 1, 2], [4, 5, 6]),
      combat(false, [1, 2, 4], [9, 7, 8]),
      combat(false, [1, 2, 4], [4, 5, 6]),
      combat(true, [1, 2, 4], [5, 6, 10]),
      { ...combat(true, [9, 9, 9], [1, 2, 3]), guildeAttaquante: EUX },
    ],
  };
  egal(
    equipesJouees(avecMonstres, NOUS).map((e) => [e.equipe, e.combats, e.victoires]),
    [
      [[1, 2, 3], 3, 2],
      [[1, 2, 4], 3, 1],
    ],
    'les équipes jouées par MA guilde, les plus jouées d’abord : une équipe = ses trois monstres, quel que soit leur ordre, montrée dans l’ordre le plus vu'
  );
  egal(
    equipesQuiNousBattent(avecMonstres, NOUS).map((e) => [e.equipe, e.combats - e.victoires, e.combats]),
    [
      [[7, 8, 9], 2, 3],
      [[4, 5, 6], 1, 2],
    ],
    'les équipes en défense qui nous ont le plus battus — à égalité, la plus affrontée d’abord ; une défense jamais vainqueur n’y est pas'
  );
  ok(!equipesJouees(avecMonstres, NOUS).some((e) => e.equipe.includes(9)), 'les équipes de l’autre guilde n’y sont pas');

  const deux = releverSieges(MOI, [carte(S, M, 10_000), carte(2026110301, 2026110301000001, 1_000)]);
  egal(historiqueDesSieges(deux).map((h) => h.matchId), [2026110301000001, M], 'l’historique : du plus ancien au plus récent');
}

export function testSiegeStatistiquesTableaux() {
  titre('siège · statistiques — les tableaux par membre : attaques et défenses');
  const S = 2026110302;
  const M = 2026110302000049;
  // Le résumé donne `max_attack_unit_count` 30 : 10 attaques attendues.
  // MOI : 1 gagnée (contre ENNEMI), 1 perdue ; ALLIE : défenseur une fois, battu.
  const sansJournal = releverSieges(MOI, [carte(S, M, 10_000), resume(S, M, 10_100)]).sieges[0];
  egal(
    tableauAttaques(sansJournal, NOUS).map((l) => [l.joueur.id, l.victoires, l.defaites, l.faites, l.attendues, l.manquees, l.taux, l.performance, l.points]),
    [
      [ALLIE, 0, 0, 0, 10, 10, null, 0, 0],
      [MOI, 1, 1, 2, 10, 8, 50, 10, null],
    ],
    'attaques, par ordre alphabétique (l’ordre de base du tableau) : manquées = attendues − faites ; WR sur les jouées, performance sur les attendues ; points inconnus sans le journal de la victoire, 0 sans victoire'
  );
  const journal = vue('GetGuildSiegeBattleLogByWizardId', 10_200, {
    log_list: [
      {
        battle_log_list: [
          { log_id: 1, siege_id: S, match_id: M, log_type: 1, wizard_id: MOI, guild_id: NOUS, opp_wizard_id: ENNEMI, opp_guild_id: EUX, win_lose: 1, log_timestamp: 10_050, match_score_var: 15 },
          // Le même combat vu du défenseur : SON gain, pas celui de l'attaquant.
          { log_id: 2, siege_id: S, match_id: M, log_type: 2, wizard_id: ENNEMI, guild_id: EUX, opp_wizard_id: MOI, opp_guild_id: NOUS, win_lose: 2, log_timestamp: 10_050, match_score_var: 0 },
        ],
      },
    ],
  });
  const avecJournal = releverSieges(MOI, [carte(S, M, 10_000), resume(S, M, 10_100), journal]).sieges[0];
  egal(tableauAttaques(avecJournal, NOUS).find((x) => x.joueur.id === MOI)?.points, 15, 'les points de la victoire, lus dans l’entrée de l’attaquant — même vue aussi du côté du défenseur');
  egal(
    tableauDefenses(sansJournal, NOUS).map((l) => [l.joueur.id, l.decks, l.subis, l.tenus, l.perdus, l.tenue]),
    [
      [ALLIE, 0, 1, 0, 1, 0],
      [MOI, 1, 0, 0, 0, null],
    ],
    'défenses : combats subis, tenus, perdus, d’après les combats du siège ; les decks à côté'
  );
  const sansResume = releverSieges(MOI, [carte(S, M, 10_000)]).sieges[0];
  egal([sansResume.attendues, tableauDefenses(sansResume, NOUS)], [[], []], 'sans le résumé : ni attaques attendues, ni tableau des défenses');
}

export function testSiegeStatistiquesDefensesCombats() {
  titre('siège · statistiques — les défenses reconstituées d’après les combats');
  const S = 2026110302;
  const M = 2026110302000049;
  const s0 = releverSieges(MOI, [carte(S, M, 10_000)]).sieges[0];
  const combat = (t: number, attaquant: number, defenseur: number, guildeDefense: number, victoire: boolean | null, base: number | null, defense: number[] | null): AttaqueSiege => ({
    t, attaquant, guildeAttaquante: guildeDefense === NOUS ? EUX : NOUS, defenseur, guildeDefense, victoire, base,
    monstres: defense ? { attaque: [1, 2, 3], defense } : null, points: null, tour: null,
  });
  const s = {
    ...s0,
    attaques: [
      combat(1, MOI, ENNEMI, EUX, true, 12, [7, 8, 9]),
      combat(2, ALLIE, ENNEMI, EUX, false, 12, [9, 7, 8]),
      combat(3, MOI, ENNEMI, EUX, true, 3, [7, 8, 9]),
      combat(4, MOI, ENNEMI, EUX, false, null, null),
      combat(5, MOI, ENNEMI2, EUX, true, 5, [4, 5, 6]),
      combat(6, ENNEMI, ALLIE, NOUS, false, 4, [1, 1, 1]),
    ],
  };
  egal(
    defensesDuJoueur(s, ENNEMI).map((d) => [d.monstres, d.combats, d.tenus, d.perdus, d.wr]),
    [
      [[7, 8, 9], 3, 1, 2, 100 / 3],
      [null, 1, 1, 0, 100],
    ],
    'une défense = un défenseur et une équipe (quel que soit l’ordre, montrée dans le plus vu) ; ses combats subis, tenus quand l’attaquant perd ; les combats sans journal à part, monstres inconnus'
  );
  egal(defensesAdverses(s, NOUS).map((d) => d.joueur).sort(), [ENNEMI, ENNEMI, ENNEMI2].sort(), 'les défenses adverses : celles des autres guildes');
  egal(defensesDeLaGuilde(s, NOUS).map((d) => [d.joueur, d.tenus, d.combats]), [[ALLIE, 1, 1]], 'les défenses de ma guilde');
  egal(defensesDuJoueur(s, MOI), [], 'un joueur jamais attaqué : aucune défense');

  // Le journal des défenses de la guilde ne donne qu'UNE équipe, en objet
  // `{"1": [...]}` : la défense (relevé : 132 combats sur 150 portent un deck
  // connu du défenseur). L'attaque y reste inconnue.
  const journalDefense = vue('GetGuildSiegeBattleLog', 10_200, {
    log_list: [
      {
        battle_log_list: [
          { log_id: 9, siege_id: S, match_id: M, log_type: 2, wizard_id: ALLIE, guild_id: NOUS, opp_wizard_id: ENNEMI, opp_guild_id: EUX, win_lose: 2, log_timestamp: 10_060, base_number: 4, view_battle_deck_info: { 1: [41, 42, 43] } },
        ],
      },
    ],
  }, { log_type: 2 });
  const r = releverSieges(MOI, [carte(S, M, 10_000), resume(S, M, 10_100), journalDefense]).sieges[0];
  egal(r.attaques.find((x) => x.defenseur === ALLIE)?.monstres, { attaque: [], defense: [41, 42, 43] }, 'l’équipe unique est la défense ; l’attaque, inconnue, reste vide');
  egal(defensesDeLaGuilde(r, NOUS).map((d) => [d.joueur, d.monstres]), [[ALLIE, [41, 42, 43]]], 'la défense de l’allié, reconstituée avec ses monstres');
  egal(equipesJouees(r, EUX), [], 'une attaque aux monstres inconnus ne compte dans aucune équipe jouée');
}

export function testSiegeStatistiquesCumul() {
  titre('siège · statistiques — tous les sièges confondus');
  const A = { s: 2026110301, m: 2026110301000001 };
  const B = { s: 2026110302, m: 2026110302000002 };
  const r = releverSieges(MOI, [carte(A.s, A.m, 1_000), resume(A.s, A.m, 1_100), carte(B.s, B.m, 5_000), resume(B.s, B.m, 5_100)]);
  const tous = siegesCumules(r)!;
  egal([tous.matchId, tous.guildes, tous.resultat], [TOUS_LES_SIEGES, [], null], 'un siège cumulé : sans guildes (les adversaires changent) ni résultat');
  egal(tous.attaques.length, r.sieges[0].attaques.length + r.sieges[1].attaques.length, 'les combats de tous les sièges');
  egal(tous.monstresUtilises.find((u) => u.joueur === MOI)?.n, 12, 'les monstres utilisés s’additionnent (6 + 6)');
  egal(tous.defenses.map((d) => d.deck).sort(), [71, 72], 'chaque deck une fois, dans sa dernière version');
  egal([tous.debut, tous.fin], [900, 6_000], 'du début du premier siège à la fin du dernier');
  const b = bilanParJoueur(tous, NOUS).find((x) => x.joueur.id === MOI)!;
  egal([b.attaques, b.victoires, b.defaites], [4, 2, 2], 'le bilan d’un joueur sur tous les sièges');
  egal(bilanDeLaGuilde(tous, NOUS).attaques.n, 4, 'le bilan de la guilde aussi');
  const sansResume = releverSieges(MOI, [carte(A.s, A.m, 1_000), resume(A.s, A.m, 1_100), carte(B.s, B.m, 5_000)]);
  egal(siegesCumules(sansResume)!.sources.resume, false, 'un siège sans le résumé des combats : le cumul le dit incomplet');
  egal(siegesCumules({ ...r, sieges: [] }), null, 'aucun siège : pas de cumul');
}

export function testSiegeStatistiquesCarte() {
  titre('siège · statistiques — la carte, les défenses, le résultat, la saison');
  const S = 2026110302;
  const M = 2026110302000049;
  const fin = vue(
    'GetGuildSiegeMatchupInfoForFinished',
    11_500,
    {
      match_info: { siege_id: S, match_id: M, match_start_time: 9_900, match_finish_time: 11_000 },
      guild_list: guildes(S, M, [130, 70]),
      wizard_info_list: joueurs,
      defense_deck_list: [],
      defense_deck_assign_list: [{ base_number: 4, deck_id: 71, status: 1 }],
    },
    { siege_id: S }
  );
  const defUnites = vue('GetGuildSiegeBaseDefenseUnitList', 10_300, {
    defense_unit_list: [
      { deck_id: 72, pos_id: 2, unit_info: { unit_master_id: 502 } },
      { deck_id: 72, pos_id: 1, unit_info: { unit_master_id: 501 } },
      { deck_id: 72, pos_id: 3, unit_info: { unit_master_id: 503 } },
    ],
  });
  const r = releverSieges(MOI, [
    carte(S, M, 10_000),
    defUnites,
    fin,
    vue('getGuildSiegeMatchResult', 9_000, {}),
    vue('getGuildSiegeMatchResult', 12_000, { match_rank: 2, guild_count: 2, guildsiege_score_curr: 1461, guildsiege_score_var: -12 }),
    vue('GetGuildSiegeRankingInfo', 12_100, {
      guildsiege_stat_info: { curr: { season_number: 22, rank: 96, total_guild_count: 20402, score: 1461, win_count: 11, draw_count: 11, lose_count: 6, winning_rate: 39.3 }, prev: null, best: null },
    }),
  ]);
  const s = r.sieges[0];
  egal(
    s.defenses.map((d) => [d.deck, d.joueur, d.guilde, d.bases, d.victoires, d.nuls, d.defaites]),
    [
      [71, MOI, NOUS, [4], 1, 0, 2],
      [72, ENNEMI, EUX, [], 3, 1, 0],
    ],
    'la carte de fin de siège arrive SANS défenses : celles de la carte d’avant restent ; ses bases (non vides) remplacent'
  );
  egal(s.defenses[1].monstres, [501, 502, 503], 'les monstres d’une défense vue (base ouverte), dans l’ordre des places');
  egal(s.defenses[0].monstres, null, 'une défense jamais vue : monstres inconnus');
  egal(s.guildes[0].score, 130, 'les guildes, elles, viennent de la carte la plus récente');
  egal(s.resultat, { rang: 2, nbGuildes: 2, score: 1461, variation: -12 }, 'le résultat : relevé après la fin du siège ; un relevé sans rang ne compte pas');
  egal(r.saison?.courante?.classement, 96, 'la saison : le dernier classement relevé');
  egal(r.saison?.precedente, null, 'une saison précédente absente reste absente');

  ok(estEvenementSiege({ contenu: 'siege', commande: 'GetGuildSiegeMatchupInfo' }), 'un écran de siège est lu');
  ok(estEvenementSiege({ contenu: 'guilde', commande: 'GetGuildInfo' }), 'les informations de la guilde aussi (la saison de siège)');
  ok(!estEvenementSiege({ contenu: 'labyrinthe', commande: 'GetGuildMazeStatusInfo' }), 'pas le labyrinthe');
}

export function testSiegeStatistiquesPlusieurs() {
  titre('siège · statistiques — plusieurs sièges, et le bilan par joueur');
  const A = { s: 2026110301, m: 2026110301000001 };
  const B = { s: 2026110302, m: 2026110302000002 };
  const r = releverSieges(MOI, [
    carte(A.s, A.m, 1_000),
    vue('getGuildSiegeMatchResult', 2_500, { match_rank: 1, guild_count: 3, guildsiege_score_curr: 1500 }),
    carte(B.s, B.m, 5_000),
    resume(B.s, B.m, 5_100),
  ]);
  egal(r.sieges.map((s) => s.siegeId), [B.s, A.s], 'du plus récent au plus ancien');
  egal(r.sieges[1].resultat?.rang, 1, 'le résultat va au siège fini avant lui');
  egal(r.sieges[0].resultat, null, 'pas au siège suivant, pas encore fini');

  const bilan = bilanParJoueur(r.sieges[0], NOUS);
  egal(
    bilan.map((b) => [b.joueur.id, b.attaques, b.victoires, b.defaites, b.monstresUtilises, b.decks, b.enDefense?.n, b.enDefense?.tenus]),
    [
      [MOI, 2, 1, 1, 6, 1, 0, 0],
      [ALLIE, 0, 0, 0, 0, 0, 1, 0],
    ],
    'le bilan de ma guilde : attaques, victoires, défaites, monstres utilisés, decks en défense — du plus actif au moins actif'
  );
  egal(bilanParJoueur(r.sieges[1], NOUS)[0].monstresUtilises, null, 'sans le résumé du match : monstres utilisés inconnus, pas zéro');
}

// ⚠️ Un siège de SAISON oppose trois guildes ; un siège de tournoi, deux.
// Les fixtures ci-dessus n'en ont que deux : celle-ci en pose une troisième,
// qui attaque les deux autres.
const TIERS = 503;
const ENNEMI3 = 3001;
function siegeATroisGuildes() {
  const s0 = releverSieges(MOI, [carte(2026110302, 2026110302000049, 10_000)]).sieges[0];
  const c = (t: number, attaquant: number, gAtt: number, defenseur: number, gDef: number, victoire: boolean, tour: 4 | 5, attaque: number[], defense: number[]): AttaqueSiege => ({
    t, attaquant, guildeAttaquante: gAtt, defenseur, guildeDefense: gDef, victoire, base: null, monstres: { attaque, defense }, points: null, tour,
  });
  return {
    ...s0,
    sources: { ...s0.sources, resume: true },
    guildes: [...s0.guildes, { ...s0.guildes.find((g) => g.id === EUX)!, id: TIERS, nom: 'Tiers', mienne: false }],
    joueurs: [...s0.joueurs, { id: ENNEMI3, nom: 'Ennemi 3', guilde: TIERS }],
    attaques: [
      c(10_001, MOI, NOUS, ENNEMI, EUX, true, 5, [1, 2, 3], [7, 8, 9]),
      c(10_002, MOI, NOUS, ENNEMI3, TIERS, false, 4, [4, 5, 6], [17, 18, 19]),
      c(10_003, ENNEMI3, TIERS, ENNEMI, EUX, true, 5, [21, 22, 23], [7, 8, 9]),
      c(10_004, ENNEMI, EUX, MOI, NOUS, false, 5, [31, 32, 33], [41, 42, 43]),
      c(10_005, ENNEMI3, TIERS, MOI, NOUS, true, 5, [21, 22, 23], [41, 42, 43]),
      c(10_006, MOI, NOUS, ENNEMI, EUX, true, 5, [3, 1, 2], [9, 8, 7]),
    ],
  };
}

export function testSiegeStatistiquesTroisGuildes() {
  titre('siège · statistiques — trois guildes par siège (saison)');
  const s = siegeATroisGuildes();
  egal(courbesDuSiege(s).map((c) => [c.guilde, c.points[c.points.length - 1].attaques]), [[NOUS, 3], [EUX, 1], [TIERS, 2]], 'une courbe par guilde, les trois ; chacune ne compte que SES attaques');
  const b = bilanDeLaGuilde(s, NOUS);
  egal([b.attaques.n, b.attaques.victoires, b.defenses?.n, b.defenses?.tenus], [3, 2, 2, 1], 'ma guilde : ses attaques contre les deux autres, ses défenses contre les attaques des deux autres');
  egal(
    defensesAdverses(s, NOUS).map((d) => [d.joueur, d.guilde, d.combats]),
    [[ENNEMI, EUX, 3], [ENNEMI3, TIERS, 1]],
    'les défenses adverses : celles des DEUX autres guildes'
  );
  egal(equipesQuiNousBattent(s, NOUS).map((e) => e.equipe), [[17, 18, 19]], 'les défenses qui nous battent : nos attaques seulement, pas celles d’une autre guilde contre la troisième');
  egal(equipesJouees(s, NOUS).map((e) => [e.equipe, e.combats]), [[[1, 2, 3], 2], [[4, 5, 6], 1]], 'nos équipes jouées, pas celles des deux autres guildes');

  // Le comparatif : une colonne par guilde, ma guilde d'abord puis l'ordre de la carte.
  const s3 = { ...s, guildes: s.guildes.map((g) => ({ ...g, position: g.id === NOUS ? 1 : g.id === EUX ? 2 : 3 })) };
  egal(
    comparatifDesGuildes(s3, NOUS, false).map((k) => [k.guilde.id, k.couleur, k.contreNous, k.nosAttaques, k.nosVictoires, k.nosDefaites, k.combats, k.victoires, k.defaites, k.rang]),
    [
      [NOUS, 'bleue', null, null, null, null, 3, 2, 1, null],
      [EUX, 'jaune', 1, 2, 2, 0, 1, 0, 1, null],
      [TIERS, 'rouge', 1, 1, 0, 1, 1, 1, 0, null],
    ],
    'comparatif : ma guilde sur tous ses combats ; une autre sur ses combats CONTRE NOUS (pas contre la troisième), et le face-à-face — nos attaques sur elle et leurs résultats ; pas de rang avant la fin'
  );
}

export function testSiegeStatistiquesMembre() {
  titre('siège · statistiques — la vue d’ensemble d’un membre');
  const s = siegeATroisGuildes();
  egal(offensesDuMembre(s, NOUS, MOI, 5).map((e) => [e.equipe, e.combats, e.victoires]), [[[1, 2, 3], 2, 2]], 'ses offenses sur les tours 5★ (un même trio, quel que soit l’ordre)');
  egal(offensesDuMembre(s, NOUS, MOI, 4).map((e) => [e.equipe, e.combats, e.victoires]), [[[4, 5, 6], 1, 0]], 'ses offenses sur les tours 4★');
  egal(defensesQuiBattentLeMembre(s, NOUS, MOI).map((e) => [e.equipe, e.combats - e.victoires]), [[[17, 18, 19], 1]], 'les défenses contre lesquelles il a perdu');
  egal(defensesQuiBattentLeMembre(s, NOUS, ALLIE), [], 'un membre sans défaite : aucune');
  const b = bilanDuMembre(s, NOUS, MOI);
  egal([b.attaques.n, b.attaques.taux, b.defenses?.n, b.defenses?.tenue], [3, 200 / 3, 2, 50], 'son bilan : WR en attaque, défenses tenues');

  // Au fil des sièges : un point par siège où il était de ma guilde.
  const A = { s: 2026110301, m: 2026110301000001 };
  const B = { s: 2026110302, m: 2026110302000002 };
  const r = releverSieges(MOI, [carte(A.s, A.m, 1_000), carte(B.s, B.m, 5_000), resume(B.s, B.m, 5_100)]);
  egal(
    evolutionDuMembre(r, MOI).map((p) => [p.matchId, p.attaques, p.wrAttaque, p.defenses, p.wrDefense]),
    [
      [A.m, 0, null, 0, null],
      [B.m, 2, 50, 0, null],
    ],
    'du plus ancien au plus récent ; sans combat au résultat connu, un WR inconnu (pas zéro)'
  );
  egal(evolutionDuMembre(r, ALLIE).map((p) => [p.defenses, p.wrDefense]), [[0, null], [1, 0]], 'en défense : ses combats subis, tenus sur subis');
  egal(evolutionDuMembre(r, ENNEMI), [], 'un joueur d’une autre guilde : aucun point');
  egal(
    evolutionDeLaGuilde(r).map((p) => [p.matchId, p.attaques, p.wrAttaque, p.defenses, p.wrDefense]),
    [
      [A.m, 0, null, 0, null],
      [B.m, 2, 50, 1, 0],
    ],
    'le WR de ma guilde, siège par siège : sans résumé des combats, une défense inconnue'
  );
  egal(evolutionDeLaGuilde(r).map((p) => p.adversaires), [['Eux'], ['Eux']], 'chaque point nomme ses adversaires, sans ma guilde');
  egal(
    evolutionDeLaGuilde({ ...r, sieges: [siegeATroisGuildes()] }).map((p) => p.adversaires),
    [['Eux', 'Tiers']],
    'en saison : les deux autres guildes, dans l’ordre de la carte'
  );
  egal(bornesDesValeurs([55, null, 72]), { bas: 50, haut: 80 }, 'l’échelle de sa courbe, centrée sur ses WR');
}

export function testSiegeStatistiquesFaceAFace() {
  titre('siège · statistiques — le face-à-face d’un combat : même offense, même défense');
  const combat = (t: number, attaquant: number, gAtt: number, victoire: boolean | null, monstres: AttaqueSiege['monstres']): AttaqueSiege => ({
    t, attaquant, guildeAttaquante: gAtt, defenseur: gAtt === NOUS ? ENNEMI : MOI, guildeDefense: gAtt === NOUS ? EUX : NOUS, victoire, base: null, monstres, points: null, tour: null,
  });
  const A = combat(10, MOI, NOUS, true, { attaque: [1, 2, 3], defense: [7, 8, 9] });
  const B = combat(20, ALLIE, NOUS, false, { attaque: [3, 1, 2], defense: [9, 7, 8] });
  const C = combat(30, MOI, NOUS, true, { attaque: [1, 2, 3], defense: [7, 8, 10] });
  const D = combat(40, ENNEMI, EUX, true, { attaque: [1, 2, 3], defense: [7, 8, 9] });
  const E = combat(50, MOI, NOUS, true, null);
  const G = combat(60, MOI, NOUS, true, { attaque: [], defense: [7, 8, 9] });
  const F = combat(5, MOI, NOUS, null, { attaque: [2, 3, 1], defense: [7, 8, 9] });
  const base = releverSieges(MOI, [carte(2026110302, 2026110302000049, 10_000), resume(2026110302, 2026110302000049, 10_100)]).sieges[0];
  const s1 = { ...base, matchId: 1, attaques: [A, B, C, D, E, G] };
  const s2 = { ...base, matchId: 2, attaques: [F] };

  const ff = faceAFace([s1, s2], A, NOUS);
  egal(
    ff?.combats.map((g) => [g.siege.matchId, g.attaques]),
    [[1, [B, A]], [2, [F]]],
    'les combats identiques, siège par siège, du plus récent au plus ancien : les trois monstres dans n’importe quel ordre, quel que soit le défenseur'
  );
  egal(ff?.guilde, { n: 3, victoires: 1, defaites: 1, taux: 50 }, 'la guilde : le taux sur les seuls résultats connus');
  egal(ff?.joueur, { n: 2, victoires: 1, defaites: 0, taux: 100 }, 'le joueur : les combats de l’attaquant du combat ouvert');
  ok(!ff?.combats.some((g) => g.attaques.includes(C)), 'une autre défense n’est pas le même face-à-face');
  ok(!ff?.combats.some((g) => g.attaques.includes(D)), 'les attaques des autres guildes n’y entrent pas');
  egal(faceAFace([s1], A, NOUS)?.guilde.n, 2, '« Ce siège » : ses combats seulement');
  egal(faceAFace([s1, s2], B, NOUS)?.joueur, { n: 1, victoires: 0, defaites: 1, taux: 0 }, 'ouvert depuis le combat d’un autre membre : ses chiffres à lui');
  egal(faceAFace([s1, s2], E, NOUS), null, 'un combat aux monstres inconnus : rien à comparer');
  ok(!faceAFaceConnu(G) && !faceAFaceConnu(E) && faceAFaceConnu(A), 'une équipe inconnue (le journal ne donne que la défense) : pas de face-à-face');
  ok(FACE_A_FACE_PAR_PAGE < COMBATS_PAR_PAGE, 'la fenêtre se lit par pages plus courtes que le détail');

  // Une collaboration et sa version SW sont le même monstre : 11 est la collab
  // de 1 en attaque, 17 celle de 7 en défense.
  const H = combat(70, ALLIE, NOUS, true, { attaque: [11, 2, 3], defense: [17, 8, 9] });
  const s3 = { ...base, matchId: 3, attaques: [H] };
  const jumeaux = new Map([[1, 11], [11, 1], [7, 17], [17, 7]]);
  const canonique = (id: number) => idCanoniqueCollab(id, jumeaux.get(id));
  egal(faceAFace([s1, s3], A, NOUS, canonique)?.combats.map((g) => g.attaques), [[B, A], [H]], 'une collaboration jouée à la place de sa version SW, des deux côtés : le même face-à-face');
  egal(faceAFace([s3], H, NOUS, canonique)?.guilde.n, 1, 'ouvert depuis le combat de la collaboration : il se retrouve');
  egal(faceAFace([s1, s3], A, NOUS)?.guilde.n, 2, 'sans la règle des collaborations : deux monstres distincts');

  // Les deux autres onglets : la même offense contre toute défense, toute
  // offense contre la même défense.
  const id = (x: number) => x;
  const offense = faceAFace([s1, s2], A, NOUS, id, 'offense');
  egal(offense?.combats.map((g) => g.attaques), [[C, B, A], [F]], 'cette offense : contre toute défense (C), jamais celles des autres guildes (D)');
  egal([offense?.guilde, offense?.joueur], [{ n: 4, victoires: 2, defaites: 1, taux: (100 * 2) / 3 }, { n: 3, victoires: 2, defaites: 0, taux: 100 }], 'cette offense : la guilde et le joueur');
  const defense = faceAFace([s1, s2], A, NOUS, id, 'defense');
  egal(defense?.combats.map((g) => g.attaques), [[G, B, A], [F]], 'cette défense : avec toute offense, même jamais vue (G), jamais une autre défense (C)');
  egal(defense?.guilde, { n: 4, victoires: 2, defaites: 1, taux: (100 * 2) / 3 }, 'cette défense : le bilan de la guilde');
  egal(faceAFace([s1, s3], A, NOUS, canonique, 'defense')?.combats.map((g) => g.attaques), [[G, B, A], [H]], 'cette défense : sa collaboration en défense est la même défense');
  egal(faceAFace([s1, s2], A, NOUS, id, 'duel')?.guilde.n, 3, 'le face-à-face lui-même reste l’angle par défaut');

  // Le filtre gagnés / perdus de la fenêtre, sur des combats rangés par siège.
  const groupes = faceAFace([s1, s2], A, NOUS)!.combats;
  egal(filtrerGroupes(groupes, { ...FILTRE_VIDE, resultat: 'defaites' }).map((g) => [g.siege.matchId, g.attaques]), [[1, [B]]], 'les défaites seules ; un siège sans aucune n’a plus de groupe');
  egal(filtrerGroupes(groupes, FILTRE_VIDE), groupes, 'sans filtre : tous les groupes');
  egal(filtrerGroupes(groupes, FILTRE_VIDE, MOI).map((g) => [g.siege.matchId, g.attaques]), [[1, [A]], [2, [F]]], 'le membre : ses combats seulement');
  egal(filtrerGroupes(groupes, { ...FILTRE_VIDE, resultat: 'defaites' }, ALLIE).map((g) => [g.siege.matchId, g.attaques]), [[1, [B]]], 'le membre et le résultat se cumulent ; un siège sans aucun de ses combats n’a plus de groupe');
  egal(filtrerGroupes(groupes, { ...FILTRE_VIDE, resultat: 'defaites' }, MOI), [], 'aucun combat ne passe : aucun groupe');

  // Un combat dont l'attaquant est inconnu : pas de chiffres « joueur » — ils
  // mêleraient tous les attaquants inconnus.
  const sansAttaquant = combat(80, INCONNU, NOUS, false, { attaque: [1, 2, 3], defense: [7, 8, 9] });
  const avecInconnu = faceAFace([{ ...s1, attaques: [...s1.attaques, sansAttaquant] }], sansAttaquant, NOUS);
  egal([avecInconnu?.guilde.n, avecInconnu?.joueur], [3, null], 'attaquant inconnu : la guilde le compte, le joueur n’a pas de chiffres');
}

// Deux sièges entre lesquels deux joueurs ont changé de camp : l'allié est
// passé chez eux, ENNEMI2 chez nous.
function sieges2Camps(membres: RelevesSiege['membres']): RelevesSiege {
  const base = releverSieges(MOI, [carte(2026110301, 2026110301000001, 10_000)]).sieges[0];
  const c = (t: number, attaquant: number, gAtt: number, defenseur: number, gDef: number): AttaqueSiege => ({
    t, attaquant, guildeAttaquante: gAtt, defenseur, guildeDefense: gDef, victoire: true, base: null, monstres: null, points: null, tour: 5,
  });
  const siege = (matchId: number, debut: number, allie: number, ennemi2: number, attaques: AttaqueSiege[]): SiegeReleve => ({
    ...base,
    matchId,
    debut,
    sources: { ...base.sources, resume: true },
    joueurs: [
      { id: MOI, nom: 'Moi', guilde: NOUS },
      { id: ALLIE, nom: 'Allié', guilde: allie },
      { id: ENNEMI, nom: 'Ennemi', guilde: EUX },
      { id: ENNEMI2, nom: 'Ennemi 2', guilde: ennemi2 },
    ],
    attaques,
    monstresUtilises: [ALLIE, ENNEMI2].map((joueur) => ({ joueur, n: 3 })),
    attendues: [ALLIE, ENNEMI2].map((joueur) => ({ joueur, n: 10 })),
  });
  const A = siege(1, 1_000, NOUS, EUX, [c(1_010, ALLIE, NOUS, ENNEMI, EUX), c(1_020, ENNEMI2, EUX, MOI, NOUS)]);
  const B = siege(2, 5_000, EUX, NOUS, [c(5_010, ALLIE, EUX, MOI, NOUS), c(5_020, ENNEMI2, NOUS, ENNEMI, EUX)]);
  return { moi: MOI, maGuilde: NOUS, sieges: [B, A], saison: null, membres };
}

export function testSiegeStatistiquesAnciensMembres() {
  titre('siège · statistiques — les joueurs qui changent de guilde, les anciens membres');
  const r = sieges2Camps({ t: 9_000, ids: [MOI, ENNEMI2] });
  const tous = siegesCumules(r)!;
  egal(
    bilanParJoueur(tous, NOUS).map((b) => [b.joueur.id, b.attaques, b.monstresUtilises]).sort((x, y) => x[0]! - y[0]!),
    [[MOI, 0, 0], [ALLIE, 1, 3], [ENNEMI2, 1, 3]],
    'tous les sièges : chacun ne compte que ses attaques et ses monstres POUR nous — l’allié parti reste, ENNEMI2 arrivé compte'
  );
  egal(tableauAttaques(tous, NOUS).find((l) => l.joueur.id === ALLIE)?.attendues, 10, 'ses attaques attendues : celles des sièges où il était chez nous');
  egal(bilanDuMembre(tous, NOUS, MOI).defenses?.n, 2, 'mes défenses : les combats subis pour nous, quel que soit l’attaquant');
  egal(bilanDuMembre(tous, NOUS, ENNEMI2).attaques.n, 1, 'la vue d’un membre arrivé : ses attaques contre nous ne sont pas les siennes de membre');
  egal([attaquesDuJoueur(tous, ALLIE, NOUS).length, attaquesDuJoueur(tous, ALLIE).length], [1, 2], 'le détail d’un membre : ses combats pour nous ; sans guilde, tous');
  egal(bilanDeLaGuilde(tous, NOUS).attaques.n, 2, 'le bilan de la guilde : la somme des lignes de ses membres');

  egal([...anciensMembres(r)], [ALLIE], 'un ancien membre : vu chez nous, absent de la liste relevée après');
  egal(
    [...anciensMembres({ ...r, membres: { t: 3_000, ids: [MOI] } })],
    [ALLIE],
    'une liste relevée AVANT le siège où ENNEMI2 nous a rejoints : lui n’est pas un ancien membre'
  );
  egal(anciensMembres({ ...r, membres: null }).size, 0, 'sans liste des membres : aucun ancien membre supposé');

  const lu = releverSieges(MOI, [
    carte(2026110302, 2026110302000049, 10_000),
    vue('GetGuildInfo', 20_000, { guild: { guild_info: { guild_id: NOUS }, guild_members: { [MOI]: { wizard_id: MOI }, [ALLIE]: { wizard_id: ALLIE } } } }),
    vue('GetGuildInfo', 30_000, { guild: { guild_info: { guild_id: EUX }, guild_members: { [ENNEMI]: { wizard_id: ENNEMI } } } }),
  ]);
  egal(lu.membres, { t: 20_000, ids: [MOI, ALLIE] }, 'la liste des membres : celle de MA guilde, à la dernière ouverture de sa fiche');
}

// Trois sièges : le mois en cours (finissant au dernier combat), le mois
// d'avant, et un siège plus vieux que les deux, hors compte.
export function testSiegeStatistiquesWrGlissant() {
  titre('siège · statistiques — le WR glissant sur un mois');
  const base = releverSieges(MOI, [carte(2026110301, 2026110301000001, 10_000)]).sieges[0];
  const J = 86_400;
  const FIN = 1_000 * J;
  const c = (t: number, attaquant: number, gAtt: number, defenseur: number, gDef: number, victoire: boolean | null): AttaqueSiege => ({
    t, attaquant, guildeAttaquante: gAtt, defenseur, guildeDefense: gDef, victoire, base: null, monstres: null, points: null, tour: 5,
  });
  const siege = (matchId: number, attaques: AttaqueSiege[], resume = true): SiegeReleve => ({
    ...base,
    matchId,
    debut: attaques[attaques.length - 1].t,
    sources: { ...base.sources, resume },
    attaques,
  });
  const releves = (decalage: number, resume = true): RelevesSiege => {
    const d = (t: number) => t - decalage;
    const recent = siege(3, [
      c(d(FIN), MOI, NOUS, ENNEMI, EUX, true),
      c(d(FIN - J), ALLIE, NOUS, ENNEMI, EUX, true),
      c(d(FIN - 2 * J), ALLIE, NOUS, ENNEMI, EUX, false),
      c(d(FIN - 3 * J), ALLIE, NOUS, ENNEMI, EUX, null),
      c(d(FIN - 4 * J), ENNEMI, EUX, MOI, NOUS, false),
      c(d(FIN - 5 * J), ENNEMI, EUX, ALLIE, NOUS, true),
    ], resume);
    const avant = siege(2, [
      c(d(FIN - 31 * J), MOI, NOUS, ENNEMI, EUX, false),
      c(d(FIN - 40 * J), ALLIE, NOUS, ENNEMI, EUX, true),
      c(d(FIN - 45 * J), ENNEMI, EUX, MOI, NOUS, false),
    ], resume);
    const vieux = siege(1, [c(d(FIN - 61 * J), MOI, NOUS, ENNEMI, EUX, false), c(d(FIN - 62 * J), ENNEMI, EUX, MOI, NOUS, true)], resume);
    return { moi: MOI, maGuilde: NOUS, sieges: [recent, avant, vieux], saison: null, membres: null };
  };
  const arrondi = (x: number | null | undefined) => (x == null ? x : Math.round(x * 10) / 10);
  const lire = (g: ReturnType<typeof wrGlissant>) =>
    g && [g.attaque.n, arrondi(g.attaque.taux), arrondi(g.attaque.ecart), g.defense?.n, arrondi(g.defense?.taux), arrondi(g.defense?.ecart)];
  egal(
    lire(wrGlissant(releves(0))),
    [3, 66.7, 16.7, 2, 50, -50],
    'la guilde : 2 attaques gagnées sur 3 au résultat connu ce mois-ci contre 1 sur 2 le mois d’avant (+16,7 points) ; en défense 1 sur 2 contre 1 sur 1 (−50) ; le siège de plus de 60 jours ne compte pas'
  );
  egal(lire(wrGlissant(releves(0), ALLIE)), [2, 50, -50, 1, 0, null], 'un membre : ses combats seulement ; rien en défense le mois d’avant, pas d’écart');
  egal(lire(wrGlissant(releves(0), MOI)), [1, 100, 100, 1, 100, 0], 'un autre membre : un écart nul reste un écart (0), pas une absence');
  egal(lire(wrGlissant(releves(400 * J))), lire(wrGlissant(releves(0))), '« aujourd’hui », c’est le dernier combat relevé : des relevés vieux d’un an donnent le même mois');
  egal(wrGlissant(releves(0, false))?.defense, null, 'sans résumé des combats : pas de WR en défense');
  egal(wrGlissant({ ...releves(0), maGuilde: null }), null, 'sans ma guilde : rien');
  egal(wrGlissant({ ...releves(0), sieges: [] }), null, 'sans combat : rien');
}
