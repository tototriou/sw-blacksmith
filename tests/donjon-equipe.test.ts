// La recherche d'équipe de l'Optimizer de donjon (src/lib/donjon/recherche.ts),
// là où elle n'est plus la somme de cinq recherches : les coups qu'elle note,
// les reliques qu'elle essaie, les conditions du joueur, et les runes qui
// passent d'un monstre à l'autre pour tenir un objectif.
//
// Ce qui serait GRAVE ET INVISIBLE :
//  - un monstre noté sur son plus gros coup alors qu'un autre de ses coups
//    décide d'un objectif manqué : ses dégâts intermédiaires ne compteraient
//    pas ;
//  - une relique essayée qui ne sert pas les dégâts du monstre, ou une relique
//    utile jamais essayée ;
//  - un set imposé absent du build rendu, un minimum ou un maximum du joueur
//    dépassé sans que le bilan le dise ;
//  - un objectif tenable en répartissant autrement les runes entre deux
//    monstres, que la recherche dirait manqué ;
//  - une rune sur deux monstres après un échange ou un partage.

import { simulerCombat, vitesseDeCombat, type TourAllie } from '../src/lib/donjon/combat';
import {
  OPTIONS_RECHERCHE_PAR_DEFAUT,
  coupsClesDe,
  demandeursDEchange,
  equipeAuCombat,
  jugerEquipe,
  lireCombat,
  noteDeRecherche,
  rechercherEquipeDUnBloc,
  reliquesUtiles,
  setsTenus,
  statsDeReliqueDe,
  type EntreeRecherche,
  type LectureVague,
  type MembreEquipe,
} from '../src/lib/donjon/recherche';
import { evaluerScenario, type Scenario, type VerdictScenario } from '../src/lib/donjon/scenario';
import { activeSets } from '../src/lib/effects';
import { computeStats } from '../src/lib/stats';
import type { GearSet, RelicDetail, RuneDetail } from '../src/types';
import { alliesPortes, donjonDeTest, ennemiComme, equipeDuBanc, scenarioDe } from './donjon-fixture';
import { egal, ok, titre } from './outils';

const stat = (build: GearSet, cle: string): number => computeStats(build).find((r) => r.key === cle)?.total ?? 0;
const rune = (id: number, slot: number, set: string): RuneDetail => ({ id, slot, set } as RuneDetail);

/** Un tour d'allié écrit à la main : ce que la recherche en lit (qui, quand, sur qui, combien). */
function tourDe(allie: string, vague: number, tour: number, sort: number, cibles: [ennemi: number, degats: number, pvAvant: number][]): TourAllie {
  return {
    camp: 'allie', vague, tick: tour, allie, tour, sort, raison: 'plusHaut', buffAtq: false, buffVit: false, effets: [], rendu: false,
    cibles: cibles.map(([ennemi, degats, pvAvant]) => ({ ennemi, degats, pvAvant, pvApres: Math.max(0, pvAvant - degats), defBreak: false, marque: false, ralenti: false, coups: 1, critiques: 0, tue: degats >= pvAvant })),
  };
}
const coups = (cles: ReturnType<typeof coupsClesDe>) => cles.map((c) => [c.tour.vague, c.tour.tour, c.tour.sort, c.ennemi]);

export function testDonjonRechercheObjectifs() {
  titre('Donjon · équipe — le combat lu pour la recherche, sur l’équipe du banc');
  const d = donjonDeTest('geant-abysses-hard');
  const { equipe } = equipeDuBanc();
  const scenario = scenarioDe(d, {}, { 0: { sansTourEnnemi: 'tous', auPlusTard: { allie: '107', tour: 1 } } });
  const entree = { vagues: d.vagues, cibles: d.cibles };
  const issue = simulerCombat({ allies: alliesPortes(equipe), vagues: d.vagues, cibles: d.cibles, decisions: {} }, null, { journal: true });
  const lectures = lireCombat(issue, scenario, entree);
  egal(lectures.map((l) => l.vague), issue.vagues.map((_, v) => v), 'une lecture par vague commencée');
  const verdict = evaluerScenario({ allies: alliesPortes(equipe), vagues: d.vagues, cibles: d.cibles }, scenario);
  egal(lectures.map((l) => [l.atteint, l.marge]), verdict.vagues.slice(0, lectures.length).map((v) => [v.atteint >= 1, v.marge]), 'chaque lecture porte le verdict et la marge de sa vague, ceux du scénario');
  const premiere = lectures[0];
  const dernier = premiere.tours[premiere.tours.length - 1];
  egal([dernier.allie, dernier.tour], ['107', 1], 'vague 1, échéance au premier tour de Julie : les tours qui comptent s’arrêtent à ce tour');
  ok(premiere.tours.every((t) => t.vague === 0 && t.camp === 'allie'), '… et ce sont des tours d’alliés de la vague');
  const recus = d.vagues[0].map((_, e) => premiere.tours.reduce((s, t) => s + (t.cibles.find((c) => c.ennemi === e)?.degats ?? 0), 0) / d.vagues[0][e].pv);
  egal(recus[premiere.limitant], Math.min(...recus), 'l’ennemi qui décide de la marge est le moins entamé à ce moment');
  const cibleDeVague2 = lectures[1];
  egal(cibleDeVague2?.limitant, d.cibles[1], 'sur la vague du mini-boss, seule la cible d’office est à abattre : c’est elle qui décide');

  titre('Donjon · équipe — les coups que le moteur note pour un monstre');
  // Deux vagues écrites à la main. Vague 0, tenue de justesse, échéance au tour 1 de B : A y frappe l'ennemi 0
  // (1 000) et l'ennemi 1 (400), B l'ennemi 1 (900). Vague 1, manquée : A frappe 300 puis 2 000, B 5 000, C 800.
  const a1 = tourDe('A', 0, 1, 2, [[0, 1000, 1000], [1, 400, 1300]]);
  const b1 = tourDe('B', 0, 1, 3, [[1, 900, 900]]);
  const a2 = tourDe('A', 1, 1, 1, [[0, 300, 9000]]);
  const b2 = tourDe('B', 1, 1, 1, [[0, 5000, 8700]]);
  const a3 = tourDe('A', 1, 2, 2, [[0, 2000, 3700]]);
  const c2 = tourDe('C', 1, 1, 3, [[0, 800, 1700]]);
  const tard = tourDe('D', 1, 1, 3, [[0, 9999, 900]]);
  const lues: LectureVague[] = [
    { vague: 0, atteint: true, marge: 1.02, tours: [a1, b1], limitant: 1 },
    { vague: 1, atteint: false, marge: 0.9, tours: [a2, b2, a3, c2], limitant: 0 },
  ];
  const tous = [a1, b1, a2, b2, a3, c2, tard];
  const objectifs: Scenario = { mode: 'fige', decisions: {}, tirages: 1, graine: 1, objectifs: [{ sansTourEnnemi: 'tous', auPlusTard: { allie: 'B', tour: 1 } }, { sansTourEnnemi: 'tous' }] };
  egal(coups(coupsClesDe(lues, tous, 'A', objectifs)), [[1, 2, 2, 0]],
    'A : son coup le plus fort sur l’ennemi qui décide de l’objectif manqué (vague 2), pas son plus gros coup du combat ni son premier');
  egal(coups(coupsClesDe(lues, tous, 'B', objectifs)), [[1, 1, 1, 0], [0, 1, 3, 1]],
    'B : le coup de l’objectif manqué d’abord, puis celui de l’échéance qu’il porte, qui reste à tenir');
  egal(coups(coupsClesDe(lues, tous, 'C', objectifs)), [[1, 1, 3, 0]], 'C : ses dégâts intermédiaires sur l’objectif manqué sont notés comme le coup final (règle donnée par l’utilisateur)');
  egal(coups(coupsClesDe(lues, tous, 'D', objectifs)), [[1, 1, 3, 0]], 'D ne frappe qu’après le moment où l’objectif se lit : à défaut, son plus gros coup du combat');
  egal(coupsClesDe(lues, tous, 'E', objectifs), [], 'un monstre qui n’inflige aucun dégât : aucun coup à noter');
  const tenues: LectureVague[] = [{ ...lues[0], marge: 1.3 }, { ...lues[1], atteint: true, marge: 1.05 }];
  egal(coups(coupsClesDe(tenues, tous, 'A', objectifs)), [[1, 2, 2, 0]], 'tous les objectifs tenus : la vague à la marge la plus courte passe d’abord');
  egal(coups(coupsClesDe([{ ...lues[0], marge: 1.01 }, { ...lues[1], atteint: true, marge: 1.05 }], tous, 'A', objectifs)), [[0, 1, 2, 1]],
    '… et c’est l’autre vague dès que sa marge devient la plus courte : A y est noté sur l’ennemi qui décide de la marge (400 sur le 1), pas sur son plus gros coup (1 000 sur le 0)');
  egal(coups(coupsClesDe([lues[0]], [a1, b1], 'B', objectifs)), [[0, 1, 3, 1]], 'le coup d’une échéance vise la cible la plus dure à tuer de ce tour');
  const multi = tourDe('B', 0, 1, 3, [[0, 500, 600], [1, 500, 2000], [2, 500, 900]]);
  egal(coups(coupsClesDe([{ vague: 0, atteint: false, marge: 0.25, tours: [multi], limitant: 1 }], [multi], 'B', objectifs)), [[0, 1, 3, 1]],
    '… celle dont le sort entame la plus petite part des PV (500 sur 2 000)');

  titre('Donjon · équipe — à qui un échange peut servir');
  const verdictDe = (atteints: number[]): VerdictScenario => ({
    mode: 'fige', combats: 1, exact: true, reussite: atteints.every((x) => x >= 1) ? 1 : 0, note: 0,
    vagues: atteints.map((atteint) => ({ commencee: 1, finie: 1, dansLesTemps: atteint, sansTourEnnemi: 1, atteint, marge: atteint })),
  });
  const membres = ['A', 'B', 'C', 'D'].map((id) => ({ id }) as MembreEquipe);
  egal(demandeursDEchange(lues, verdictDe([1, 0]), membres), [1, 0, 2],
    'ceux qui frappent à temps dans la vague manquée, du plus gros porteur de dégâts sur l’ennemi qui décide au plus petit (B 5 000, A 2 300, C 800) ; D, qui frappe trop tard, n’en est pas');
  egal(demandeursDEchange(lues, verdictDe([1, 1]), membres), [], 'aucun objectif manqué : personne');
  egal(demandeursDEchange(lues, verdictDe([0, 0]), membres), [1, 0, 2], 'deux vagues manquées : celle du début d’abord (sur l’ennemi 1 qui la décide, B pèse 900 et A 400), puis ceux de la suivante, chacun une seule fois');
  egal(demandeursDEchange(lues, { ...verdictDe([1, 0]), vagues: verdictDe([1, 0]).vagues.map((v, i) => (i === 1 ? { ...v, commencee: 0 } : v)) }, membres), [],
    'une vague jamais commencée ne demande rien');

  titre('Donjon · équipe — les sets demandés sont-ils actifs ?');
  const six = (sets: string[]) => sets.map((set, k) => rune(k + 1, k + 1, set));
  egal([
    setsTenus(six(['rage', 'rage', 'rage', 'rage', 'fight', 'fight']), ['rage', 'fight']),
    setsTenus(six(['rage', 'rage', 'rage', 'rage', 'fight', 'will']), ['rage', 'fight']),
    setsTenus(six(['fight', 'fight', 'fight', 'fight', 'will', 'will']), ['fight', 'fight']),
    setsTenus(six(['fight', 'fight', 'fight', 'will', 'will', 'blade']), ['fight', 'fight']),
    setsTenus(six(['rage', 'rage', 'rage', 'intangible', 'will', 'will']), ['rage']),
    setsTenus(six(['rage', 'rage', 'rage', 'intangible', 'will', 'blade']), ['rage']),
    setsTenus(six(['swift', 'swift', 'swift', 'blade', 'will', 'fight']), []),
  ], [true, false, true, false, true, false, true],
  'un set demandé deux fois doit être actif deux fois ; le joker Intangible ne complète un set que s’il est le seul incomplet (règle du jeu, `activeSets`)');
}

export function testDonjonRechercheReliques() {
  titre('Donjon · équipe — les reliques qui servent les dégâts d’un monstre (règle donnée par l’utilisateur)');
  const relique = (id: number, code: number, unique?: number, valeur = 10): RelicDetail => ({ id, upgrade: 0, main: { code, value: valeur }, ...(unique ? { unique: { type: unique, tranche: 1000, percent: 1 } } : {}) } as RelicDetail);
  // Principale : 100 PV, 101 ATQ, 102 DEF. Unique : 1 à 3 dégâts infligés, 4 à 6 dégâts reçus réduits, 7 à 9 hausse d'ATQ,
  // 10 à 12 hausse de DEF, 13 à 15 hausse de PV, 16 soins (RELIC_UNIQUE, effects.ts).
  const inventaire = [
    relique(1, 101), relique(2, 100, 3), relique(3, 102, 8), relique(4, 100, 5), relique(5, 102, 11), relique(6, 100), relique(7, 101, 16),
    relique(8, 100, 14), relique(9, 102),
  ];
  egal(reliquesUtiles(inventaire, new Set(['atk'])).map((r) => r.id), [1, 2, 3, 7],
    'un monstre qui frappe à l’ATQ : principale ATQ (1, 7), unique « dégâts infligés » (2), unique qui augmente l’ATQ (3) ; ni la réduction de dégâts reçus, ni la hausse de DEF, ni une principale PV seule');
  egal(reliquesUtiles(inventaire, new Set(['hp', 'def'])).map((r) => r.id), [2, 3, 4, 5, 6, 8, 9],
    'un monstre qui frappe aux PV et à la DEF : toute principale PV ou DEF, et la hausse de PV ; pas la principale ATQ');
  egal(reliquesUtiles(inventaire, new Set()).map((r) => r.id), [2], 'aucune stat lue : seule reste la relique qui augmente les dégâts infligés');
  egal(reliquesUtiles([relique(40, 101, 1, 12), relique(12, 101, 1, 12), relique(30, 101, 1, 9)], new Set(['atk'])).map((r) => r.id), [12, 30],
    'deux reliques de mêmes valeurs n’en font qu’une, la plus petite `id` ; une valeur différente reste');

  const { equipe, reliques } = equipeDuBanc();
  const allies = alliesPortes(equipe);
  egal(allies.map((a) => [...statsDeReliqueDe(a)].sort()), [['atk'], ['atk'], ['atk'], ['atk'], ['atk']], 'sur l’équipe du banc, les cinq monstres frappent à l’ATQ');
  egal(reliquesUtiles(reliques, statsDeReliqueDe(allies[1])).map((r) => r.id), [7002], '… donc seule la relique ATQ du compte du banc est à essayer pour Julie');

  titre('Donjon · équipe — la relique choisie par la recherche');
  const d = donjonDeTest('geant-abysses-hard');
  const banc = equipeDuBanc();
  const entree: EntreeRecherche = {
    equipe: banc.equipe, vagues: d.vagues, cibles: d.cibles,
    scenario: scenarioDe(d, {}, { 0: { sansTourEnnemi: 'tous', auPlusTard: { allie: '107', tour: 1 } } }),
    contraintes: {}, runes: banc.runes, artefacts: banc.artefacts, reliques: banc.reliques,
    options: { ...OPTIONS_RECHERCHE_PAR_DEFAUT, budgetMs: 3000, artefacts: false, aurasProactives: false, tempsRelancesMs: 0 },
  };
  const avec = rechercherEquipeDUnBloc(entree);
  const sans = rechercherEquipeDUnBloc({ ...entree, options: { ...entree.options, reliques: false } });
  const utiles = new Set(banc.equipe.flatMap((m, i) => [m.fiche.relic?.id, ...reliquesUtiles(banc.reliques, statsDeReliqueDe(equipeAuCombat(banc.equipe, banc.equipe.map((x) => x.fiche))[i])).map((r) => r.id)]));
  ok(avec.porteGarde || avec.builds.every((b, i) => b.relic === undefined || b.relic.id === banc.equipe[i].fiche.relic?.id || utiles.has(b.relic.id)),
    'la relique rendue est celle que le monstre portait, ou une relique utile à ses dégâts');
  ok(sans.porteGarde || sans.builds.every((b, i) => b.relic?.id === banc.equipe[i].fiche.relic?.id), 'sans recherche de relique, chacun garde la sienne');
  egal(banc.equipe.map((m) => m.fiche.relic?.id), [undefined, undefined, undefined, undefined, undefined], 'précondition : sur le compte du banc, aucun des cinq ne porte de relique');
  egal(avec.porteGarde ? null : avec.builds.map((b) => b.relic?.id), [7002, 7002, 7002, 7002, 7002],
    'la relique ATQ du compte est retenue pour les cinq : une relique n’est pas réservée à un seul monstre');
  ok(avec.verdict.vagues[0].marge >= sans.verdict.vagues[0].marge - 1e-9, 'vague 1, que seuls les dégâts décident : la marge avec la relique n’est pas plus courte que sans');
}

export function testDonjonRechercheConditions() {
  titre('Donjon · équipe — sets imposés, minimums et maximums du joueur');
  const d = donjonDeTest('geant-abysses-hard');
  const banc = equipeDuBanc();
  const entreeDe = (contraintes: EntreeRecherche['contraintes'], options: Partial<EntreeRecherche['options']> = {}): EntreeRecherche => ({
    equipe: banc.equipe, vagues: d.vagues, cibles: d.cibles,
    scenario: scenarioDe(d, {}, { 0: { sansTourEnnemi: 'tous', auPlusTard: { allie: '107', tour: 1 } } }),
    contraintes, runes: banc.runes, artefacts: banc.artefacts, reliques: banc.reliques,
    options: { ...OPTIONS_RECHERCHE_PAR_DEFAUT, budgetMs: 3000, artefacts: false, reliques: false, aurasProactives: false, ...options },
  });
  const sansDoublon = (builds: readonly GearSet[]) => {
    const ids = builds.flatMap((b) => b.runes.map((r) => r.id));
    return ids.length === new Set(ids).size;
  };
  const libre = rechercherEquipeDUnBloc(entreeDe({}));
  egal(libre.porteGarde, false, 'précondition : sans condition, la recherche rend ses propres builds');
  const rang = (id: string) => banc.equipe.findIndex((m) => m.id === id);
  const julieLibre = libre.builds[rang('107')];

  // Un set que la recherche libre ne pose pas sur Julie, cherchée la première (toutes les runes du compte lui sont ouvertes) : le build rendu le porte.
  const setsLibres = activeSets(julieLibre.runes.map((r) => r.set));
  const impose = ['blade', 'fight', 'focus', 'energy'].find((s) => !setsLibres.includes(s))!;
  const avecSet = rechercherEquipeDUnBloc(entreeDe({ '107': { sets: [impose] } }));
  const bilanSet = avecSet.bilans.find((b) => b.membre === '107');
  ok(!avecSet.porteGarde && bilanSet !== undefined && !bilanSet.sansBuild, `précondition : un build existe pour Julie avec le set ${impose} imposé, que la recherche libre ne lui donne pas (${setsLibres.join(' + ') || 'aucun set'})`);
  ok(activeSets(avecSet.builds[rang('107')].runes.map((r) => r.set)).includes(impose), `le set imposé (${impose}) est actif sur le build rendu`);
  egal(bilanSet?.sets, [impose], '… et le bilan le compte parmi les sets demandés');
  ok(sansDoublon(avecSet.builds), '… sans rune sur deux monstres');

  // Un maximum de vitesse sur Julie, juste sous ce que la recherche libre lui donne : le build rendu le tient.
  const vitMax = stat(julieLibre, 'spd') - 1;
  const borne = rechercherEquipeDUnBloc(entreeDe({ '107': { max: { spd: vitMax } } }));
  const bilanBorne = borne.bilans.find((b) => b.membre === '107');
  if (bilanBorne && !bilanBorne.conditionsLevees && !bilanBorne.sansBuild && !borne.porteGarde) {
    ok(stat(borne.builds[rang('107')], 'spd') <= vitMax, `un maximum du joueur (VIT ≤ ${vitMax}, sous ce que la recherche libre donne) est tenu par le build rendu`);
    egal(bilanBorne.maximums.spd, vitMax, '… et le bilan le porte parmi les conditions envoyées au moteur');
  } else {
    ok(bilanBorne?.conditionsLevees === true || bilanBorne?.sansBuild === true || borne.porteGarde, 'un maximum intenable est levé, et dit');
  }

  // Un minimum hors d'atteinte : levé et dit, les sets restent.
  const intenable = rechercherEquipeDUnBloc(entreeDe({ '107': { sets: [impose], min: { atk: 99_999 } } }));
  const bilanIntenable = intenable.bilans.find((b) => b.membre === '107');
  ok(intenable.porteGarde || (bilanIntenable?.conditionsLevees === true && !bilanIntenable.sansBuild), 'un minimum hors d’atteinte (ATQ 99 999) est levé, et le bilan le dit');
  ok(intenable.porteGarde || activeSets(intenable.builds[rang('107')].runes.map((r) => r.set)).includes(impose), '… le set imposé, lui, reste sur le build');
  ok(sansDoublon(intenable.builds), '… toujours sans rune sur deux monstres');

  // Un set imposé impossible à former avec les runes du compte : pas de build, dit, et rien n'est pris deux fois.
  const sansRunesDuSet = rechercherEquipeDUnBloc(entreeDe({ '107': { sets: ['despair'] } }));
  const bilanSansSet = sansRunesDuSet.bilans.find((b) => b.membre === '107');
  ok(sansRunesDuSet.porteGarde || bilanSansSet?.sansBuild === true, 'un set qu’aucune rune du compte ne forme : le monstre reste sans build de la recherche, et le bilan le dit');
  ok(sansDoublon(sansRunesDuSet.builds), '… sans rune sur deux monstres');

  titre('Donjon · équipe — l’ordre de jeu, et ce que les relances ont déplacé');
  const vitesses = equipeAuCombat(banc.equipe, libre.builds).map(vitesseDeCombat);
  const bilanDe = (i: number) => libre.bilans.find((b) => b.membre === banc.equipe[i].id)!;
  ok(vitesses.every((v, i) => vitesses.slice(0, i).every((avant) => avant >= v) || bilanDe(i).vitesseLevee || bilanDe(i).sansBuild || bilanDe(i).conditionsLevees),
    `un monstre plus rapide qu’un monstre qui joue avant lui le dit sur son bilan : sa vitesse visée a été levée (vitesses de combat : ${vitesses.join(', ')})`);
  libre.builds.forEach((b, i) => {
    const bilan = bilanDe(i);
    if (bilan.sansBuild || bilan.conditionsLevees) return;
    const tient = (bornes: Partial<Record<string, number>>, sens: 1 | -1) => Object.entries(bornes).every(([cle, v]) => (cle === 'spd' && bilan.vitesseLevee) || sens * (stat(b, cle) - v!) >= 0);
    ok(tient(bilan.minimums, 1) && tient(bilan.maximums, -1), `${banc.equipe[i].espece.name} : son build tient les minimums et maximums de son bilan, après les échanges et les partages aussi`);
  });
  ok(libre.bilans.every((b) => b.prises >= 0 && b.prises <= 6), 'les runes prises à d’autres se comptent sur le build rendu : six au plus');
  const sequentielle = rechercherEquipeDUnBloc(entreeDe({}, { tempsRelancesMs: 0 }));
  egal([sequentielle.echanges, sequentielle.bilans.map((b) => b.prises), sequentielle.ecourtee], [0, [0, 0, 0, 0, 0], true],
    'sans temps pour les relances : aucun échange, aucune rune prise à un autre, et la recherche se dit écourtée');
  ok(noteDeRecherche(libre.verdict) >= noteDeRecherche(sequentielle.verdict) - 1e-9, 'les relances ne rendent jamais moins bien que la première passe : chacune n’est gardée que si la note de l’équipe monte');
}

/**
 * La recherche de DEUX monstres contre l'énumération complète des répartitions
 * de runes entre eux : la référence naïve essaie chaque façon de donner une
 * rune par emplacement à chacun, sans aucune condition, et juge par le combat
 * figé. Le terrain : un seul ennemi, à tuer au premier tour du second monstre,
 * ses PV posés juste sous ce que la meilleure répartition inflige. Les deux
 * monstres se disputent les mêmes runes : le meilleur build de l'un prive
 * l'autre.
 */
export function testDonjonRechercheConjointe() {
  titre('Donjon · équipe — différentiel : deux monstres contre l’énumération des répartitions de runes');
  const d = donjonDeTest('geant-abysses-hard');
  const { equipe, runes } = equipeDuBanc();
  const deLEquipe = new Set(equipe.flatMap((m) => m.fiche.runes.map((r) => r.id)));
  const libres = runes.filter((r) => !deLEquipe.has(r.id));
  const membre = (nom: string) => equipe.find((m) => m.espece.name === nom)!;
  const modele = { ...d.vagues[0][1], passifsDeReduction: [] };
  // Le premier joue avant le second, qui porte l'échéance. `libre` : laquelle des runes libres de l'emplacement entre dans le jeu.
  const cas: [premier: string, second: string, libre: number][] = [
    ['Julie', 'Deborah', 1], ['Deborah', 'Frodo', 0], ['Prilea', 'Deborah', 1], ['Deborah', 'Julie', 0], ['Julie', 'Frodo', 0], ['Frodo', 'Prilea', 0],
  ];
  let tenus = 0;
  let tenusSansRelance = 0;
  let essais = 0;
  for (const [nomA, nomB, quelleLibre] of cas) {
    const A = membre(nomA);
    const B = membre(nomB);
    // Les runes des deux monstres, plus une rune libre aux emplacements pairs : 2, 3, 2, 3, 2, 3 par emplacement, 1 728 répartitions.
    const jeu: RuneDetail[] = [1, 2, 3, 4, 5, 6].flatMap((slot) => {
      const duSlot = libres.filter((r) => r.slot === slot);
      const enPlus = slot % 2 === 0 ? [duSlot[Math.min(quelleLibre, duSlot.length - 1)]] : [];
      return [A.fiche.runes.find((r) => r.slot === slot)!, B.fiche.runes.find((r) => r.slot === slot)!, ...enPlus];
    });
    const parEmplacement = [1, 2, 3, 4, 5, 6].map((slot) => jeu.filter((r) => r.slot === slot));
    const entreeDe = (pv: number, relances: boolean): EntreeRecherche => ({
      equipe: [A, B], vagues: [[ennemiComme(modele, { pv, vit: 1 })]], cibles: [null],
      scenario: { mode: 'fige', decisions: {}, tirages: 1, graine: 1, objectifs: [{ sansTourEnnemi: 'libre', auPlusTard: { allie: B.id, tour: 1 } }] },
      contraintes: {}, runes: jeu, artefacts: [], reliques: [],
      options: { ...OPTIONS_RECHERCHE_PAR_DEFAUT, artefacts: false, reliques: false, aurasProactives: false, budgetMs: 2000, ...(relances ? {} : { tempsRelancesMs: 0 }) },
    });
    const enumerer = (pv: number) => {
      const entree = entreeDe(pv, true);
      let note = -Infinity;
      let marge = 0;
      let tenables = 0;
      let nombre = 0;
      const a: RuneDetail[] = [];
      const b: RuneDetail[] = [];
      const parcourir = (rang: number) => {
        if (rang === parEmplacement.length) {
          nombre++;
          const v = evaluerScenario({ allies: equipeAuCombat(entree.equipe, [{ ...A.fiche, runes: [...a] }, { ...B.fiche, runes: [...b] }]), vagues: entree.vagues, cibles: entree.cibles }, entree.scenario);
          note = Math.max(note, noteDeRecherche(v));
          marge = Math.max(marge, v.vagues[0].marge);
          if (v.reussite >= 1) tenables++;
          return;
        }
        for (const ra of parEmplacement[rang]) {
          for (const rb of parEmplacement[rang]) {
            if (ra.id === rb.id) continue;
            a.push(ra);
            b.push(rb);
            parcourir(rang + 1);
            a.pop();
            b.pop();
          }
        }
      };
      parcourir(0);
      return { note, marge, tenables, nombre };
    };
    // Un ennemi immense donne les dégâts de la meilleure répartition : les PV du cas en sont une part.
    const degatsMax = enumerer(1e9).marge * 1e9;
    for (const part of [0.995, 0.97]) {
      const pv = Math.round(degatsMax * part);
      const reference = enumerer(pv);
      const libelle = `${nomA} puis ${nomB}, PV à ${part} du maximum conjoint`;
      ok(reference.nombre === parEmplacement.reduce((n, e) => n * e.length * (e.length - 1), 1) && reference.tenables > 0,
        `${libelle} : ${reference.nombre} répartitions énumérées, ${reference.tenables} tiennent l’objectif`);
      const trouve = rechercherEquipeDUnBloc(entreeDe(pv, true));
      const ids = trouve.builds.flatMap((x) => x.runes.map((r) => r.id));
      ok(ids.length === new Set(ids).size && ids.every((id) => jeu.some((r) => r.id === id)), `${libelle} : aucune rune sur deux monstres, toutes du jeu`);
      ok(noteDeRecherche(trouve.verdict) <= reference.note + 1e-9, `${libelle} : la recherche ne rend jamais mieux que la meilleure répartition de l’énumération`);
      egal(JSON.stringify(jugerEquipe(entreeDe(pv, true), trouve.builds).verdict), JSON.stringify(trouve.verdict), `${libelle} : le verdict rendu est celui de ces builds, rejoués`);
      essais++;
      if (trouve.verdict.reussite >= 1) tenus++;
      if (rechercherEquipeDUnBloc(entreeDe(pv, false)).verdict.reussite >= 1) tenusSansRelance++;
    }
  }
  // ⚠️ Une mesure sur ces douze cas, pas une garantie : la recherche est une heuristique (recherche.ts).
  egal([essais, tenus], [12, 12], 'la recherche tient l’objectif dans les 12 cas où l’énumération le dit tenable (mesuré sur ces cas : une heuristique, sans garantie ailleurs)');
  ok(tenusSansRelance <= 6, `sans ses relances (échanges et partages de runes), la recherche monstre après monstre n’en tient que ${tenusSansRelance} : ce sont elles qui font la différence`);
}
