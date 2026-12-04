// Un siège publié sur Discord (src/lib/siegePublie.ts) : le fichier, sa
// relecture méfiante, la complétude et l'assemblage des relevés d'un salon.
// Événements FABRIQUÉS de la forme relevée — aucun nom réel.

import type { EvenementGuilde } from '../plugin-swex/source/guilde';
import { formatExport } from '../src/lib/formatsExport';
import { membreDeDepart, releverSieges, type AttaqueSiege, type RelevesSiege, type SiegeReleve } from '../src/lib/siegeStatistiques';
import {
  assemblerReleves, comparerCompletude, completude, etatDePublication, fichierDuSiege, lireFichierSiege, moiParNom, TAILLE_MAX_SIEGE, type FichierSiege,
} from '../src/lib/siegePublie';
import { egal, ok, titre } from './outils';

const MOI = 1001;
const ENNEMI = 2001;
const NOUS = 501;
const EUX = 502;

const vue = (commande: string, t: number, reponse: Record<string, unknown>): EvenementGuilde => ({
  type: 'vue',
  t,
  commande,
  contenu: 'siege',
  params: { siege_id: 7 },
  reponse: { command: commande, ret_code: 0, tvalue: t, ...reponse },
});
const joueurs = [
  { wizard_id: MOI, wizard_name: 'Moi', guild_id: NOUS },
  { wizard_id: ENNEMI, wizard_name: 'Ennemi', guild_id: EUX },
];
const guildes = [
  { siege_id: 7, match_id: 70, guild_id: EUX, guild_name: 'Eux', pos_id: 2, match_score: 50, match_rank: 2, play_member_count: 1, attack_count: 0, attack_unit_count: 0 },
  { siege_id: 7, match_id: 70, guild_id: NOUS, guild_name: 'Nous', pos_id: 1, match_score: 100, match_rank: 1, play_member_count: 1, attack_count: 1, attack_unit_count: 3 },
];
// Deux cartes suivies : de quoi remplir l'onglet « Carte » (direct, historique).
const carte = (t: number, perdus: number) =>
  vue('GetGuildSiegeMatchupInfo', t, {
    match_info: { siege_id: 7, match_id: 70, match_start_time: 1_000, match_finish_time: 90_000 },
    setup_values: { max_attack_unit_count: 30 },
    guild_list: guildes,
    wizard_info_list: joueurs,
    base_list: [
      { base_number: 1, base_type: 1, guild_id: NOUS },
      { base_number: 15, base_type: 2, guild_id: EUX },
    ],
    defense_deck_list: [{ deck_id: 72, wizard_id: ENNEMI, win_count: 0, lose_count: perdus, draw_count: 0 }],
    defense_deck_assign_list: [{ deck_id: 72, base_number: 15, status: 1 }],
    defense_deck_status_list: [],
    used_unit_count_list: [{ wizard_id: MOI, used_unit_count: 3 * perdus }],
  });
const resume = (t: number) =>
  vue('getGuildSiegeMatchBattleLogSummary_v2', t, {
    guild_list: guildes,
    wizard_info_list: joueurs,
    max_attack_unit_count: 30,
    used_unit_count_list: [],
    wizard_battle_log_list: [
      { log_type: 1, guild_id: NOUS, wizard_id: MOI, opp_guild_id: EUX, opp_wizard_id: ENNEMI, win_lose: 1, log_timestamp: t - 50 },
      { log_type: 2, guild_id: EUX, wizard_id: ENNEMI, opp_guild_id: NOUS, opp_wizard_id: MOI, win_lose: 2, log_timestamp: t - 50 },
    ],
  });

const releves = (): RelevesSiege => releverSieges(MOI, [carte(5_000, 0), carte(5_030, 1), resume(5_060)]);
// Un siège dont on choisit la complétude, pour l'assemblage.
const attaque = (connue: boolean): AttaqueSiege => ({
  t: 1, attaquant: MOI, guildeAttaquante: NOUS, defenseur: ENNEMI, guildeDefense: EUX, victoire: true, base: null,
  monstres: connue ? { attaque: [1, 2, 3], defense: [4, 5, 6] } : null, points: null, tour: null,
});
const avec = (f: FichierSiege, o: Partial<SiegeReleve>, plus: Partial<FichierSiege> = {}): FichierSiege => ({ ...f, ...plus, siege: { ...f.siege, ...o } });
// Le fichier d'un siège valide, de `combats` combats aux monstres connus : pour
// les tests du service (tests/discord-sieges.test.ts).
export function fichierDeTest(combats = 1, matchId = 70): FichierSiege {
  const r = releves();
  return avec(fichierDuSiege(r, r.sieges[0]), { matchId, attaques: [...Array(combats)].map(() => attaque(true)) });
}

export function testSiegePublie() {
  titre('siège — le fichier publié sur Discord');
  const r = releves();
  const s = r.sieges[0];
  ok(s.direct !== null && s.historique !== null, 'le siège fabriqué a sa carte : l’onglet « Carte » part avec lui');
  const f = fichierDuSiege(r, s);
  egal([f.format, f.version, f.maGuilde], [formatExport('siege'), 1, NOUS], 'le fichier : son format, sa version, ma guilde');
  ok(!('moi' in f), 'sans « moi » : le lecteur n’est pas le publieur');

  // Relu tel quel, par le texte ou par le JSON déjà lu.
  egal(lireFichierSiege(JSON.stringify(f)), f, 'relu tel quel depuis son texte');
  egal(lireFichierSiege(JSON.parse(JSON.stringify(f))), f, 'et depuis son JSON');

  // Relu avec méfiance : écarté en entier, jamais réparé.
  const casse = (v: unknown) => lireFichierSiege(JSON.stringify(v));
  egal(lireFichierSiege('pas du json'), null, 'illisible : écarté');
  egal(casse({ ...f, format: 'swblacksmith/reco' }), null, 'un autre format : écarté');
  egal(casse({ ...f, version: 2 }), null, 'une version inconnue : écartée');
  egal(casse(avec(f, { attaques: [{ ...s.attaques[0], victoire: 'oui' as unknown as boolean }] })), null, 'un champ de mauvais type, au fond d’une attaque : écarté');
  egal(casse(avec(f, { historique: { ...s.historique!, lues: [[1, 2, 3] as unknown as [number, number]] } })), null, 'jusque dans l’historique de la carte');
  const { sources: _sources, ...sansSources } = s;
  egal(casse({ ...f, siege: sansSources }), null, 'un champ manquant : écarté');
  egal(casse(avec(f, { joueurs: [{ id: 1, nom: 'x'.repeat(101), guilde: NOUS }] })), null, 'un nom trop long : écarté');
  egal(casse(avec(f, { guildes: [...s.guildes, ...s.guildes] })), null, 'plus de trois guildes : écarté');
  egal(casse(avec(f, { attaques: [{ ...s.attaques[0], tour: 3 as 4 }] })), null, 'une tour ni 4★ ni 5★ : écartée');
  egal(lireFichierSiege(' '.repeat(TAILLE_MAX_SIEGE + 1)), null, 'trop lourd : pas même lu');
  const enPlus = lireFichierSiege(JSON.stringify({ ...f, intrus: 1, siege: { ...s, intrus: 2 } }));
  ok(enPlus !== null && !('intrus' in enPlus) && !('intrus' in enPlus.siege), 'un champ inconnu : ignoré, jamais recopié');

  titre('siège — le plus complet l’emporte');
  const c = (combats: number, connus: number, lues: [number, number][] = []) =>
    completude({ ...s, attaques: [...Array(combats)].map((_, i) => attaque(i < connus)), historique: { ...s.historique!, lues } });
  egal(completude({ ...s, attaques: [attaque(true), attaque(false)], historique: { ...s.historique!, lues: [[0, 100], [200, 230]] } }), { combats: 2, connus: 1, suivi: 130 }, 'combats, combats aux monstres connus, temps de carte suivi');
  ok(comparerCompletude(c(3, 0), c(2, 2)) > 0, 'd’abord le plus de combats');
  ok(comparerCompletude(c(2, 1), c(2, 2)) < 0, 'puis le plus de monstres connus');
  ok(comparerCompletude(c(2, 2, [[0, 10]]), c(2, 2, [[0, 20]])) < 0, 'puis le plus de carte suivie');
  egal(comparerCompletude(c(2, 2), c(2, 2)), 0, 'à égalité : 0, l’appelant départage');
  egal(completude({ ...s, historique: null }).suivi, 0, 'sans carte : rien de suivi');

  titre('siège — les relevés d’un salon');
  const complet = avec(f, { attaques: [attaque(true), attaque(true)] });
  const partiel = avec(f, { attaques: [attaque(true)] });
  const ancien = avec(f, { matchId: 60, siegeId: 6, debut: 100 }, { saison: { t: 9_999, courante: null, precedente: null, meilleure: null }, membres: { t: 1, ids: [MOI] } });
  const a = assemblerReleves([partiel, ancien, complet], 42);
  egal(a.sieges.map((x) => [x.matchId, x.attaques.length]), [[70, 2], [60, 1]], 'un siège par match, le plus complet, du plus récent au plus ancien');
  egal(assemblerReleves([complet, avec(f, { attaques: [attaque(false), attaque(false)] })], 42).sieges[0].attaques[0].monstres !== null, true, 'à égalité de combats, le plus de monstres connus');
  const egaux = [avec(f, {}, { maGuilde: 1 }), avec(f, {}, { maGuilde: 2 })];
  egal(assemblerReleves(egaux, 42).maGuilde, 1, 'à égalité parfaite : le premier donné (le plus récent publié)');
  egal(a.moi, 42, '« moi » : le lecteur, choisi par l’appelant');
  egal([a.maGuilde, a.saison?.t, a.membres?.t], [NOUS, 9_999, r.membres?.t ?? 1], 'ma guilde du siège le plus récent ; la saison et les membres les plus récemment vus');
  egal(assemblerReleves([], 42), { moi: 42, maGuilde: null, sieges: [], saison: null, membres: null }, 'un salon vide : aucun siège');

  titre('siège — publier : ce que fera le clic, et qui lit');
  const deux = { ...s, attaques: [attaque(true), attaque(true)], historique: { ...s.historique!, lues: [] } };
  egal(
    [etatDePublication(deux, null), etatDePublication(deux, { completude: c(1, 1) }), etatDePublication(deux, { completude: c(2, 2) }), etatDePublication(deux, { completude: c(3, 0) })],
    ['nouveau', 'plus-complet', 'deja', 'deja'],
    'pas sur le salon : nouveau ; plus complet : il remplacera ; aussi complet ou moins : déjà'
  );
  egal([moiParNom([f], 'Moi'), moiParNom([f], ' Moi '), moiParNom([f], 'Ennemi'), moiParNom([f], null), moiParNom([f], 'Personne')], [MOI, MOI, 0, 0, 0],
    '« moi » : l’invocateur du compte importé, retrouvé par son nom dans MA guilde ; sinon personne');
  const avecAlbert: RelevesSiege = { ...r, sieges: [{ ...s, joueurs: [...s.joueurs, { id: 7, nom: 'Albert', guilde: NOUS }] }] };
  egal(membreDeDepart(avecAlbert), MOI, 'le membre ouvert d’abord : moi, si je suis de la guilde…');
  egal(membreDeDepart({ ...avecAlbert, moi: 0 }), 7, '… sinon le premier de la guilde par son nom');
}
