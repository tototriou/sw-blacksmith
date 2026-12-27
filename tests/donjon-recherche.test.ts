// L'Optimizer de donjon au-dessus du combat (src/lib/donjon/) : le jugement
// d'un scénario, le jeu de vitesses de l'équipe, la recherche des cinq builds
// et l'état gardé de l'écran.
//
// Ce qui serait GRAVE ET INVISIBLE :
//  - un objectif dit tenu alors qu'un ennemi a joué, ou que la vague finit
//    après son échéance ;
//  - une probabilité de réussite qui changerait d'une lecture à l'autre ;
//  - une recherche qui poserait la même rune sur deux monstres, ou rendrait
//    moins bien que l'équipement porté ;
//  - un état gardé mal formé qui ferait tomber la page, ou qu'une sauvegarde
//    de session laisserait derrière elle.

import { cleDuTour, hasardTire, jouerVague, preparerCombat, rechargesAuDepart, rechargesDeNouvelleVague, simulerCombat, type EntreeCombat, type IssueVague, type TourAllie } from '../src/lib/donjon/combat';
import { ETAT_DONJON_PAR_DEFAUT, entreeDeLEtat, lireEtatDonjon, membresDe, objectifsDe, signatureDeLEtat, viseesDe, type EtatDonjon } from '../src/lib/donjon/etat';
import {
  OPTIONS_RECHERCHE_PAR_DEFAUT,
  jugerEquipe,
  noteDeRecherche,
  ordreDePassage,
  rechercherEquipe,
  rechercherEquipeDUnBloc,
  vitesseMinimaleDuScenario,
  type EntreeRecherche,
  type EtapeRecherche,
} from '../src/lib/donjon/recherche';
import {
  MARGE_PLEINE, enumererIssues, evaluerScenario, issuesEstimees, jugerVague, noteDuCombat, objectifParDefaut, objectifPerdu,
  type JugementVague, type ObjectifVague, type Scenario,
} from '../src/lib/donjon/scenario';
import { planDeVitesses, seuilsDeVitesse, toursEnnemisInterdits } from '../src/lib/donjon/vitesses';
import { CLE_OPTIMIZER_DONJON } from '../src/hooks/useOptimizerDonjon';
import { composerSession, ecrireSession, lireSession, type CLES_SESSION } from '../src/lib/session';
import { speedForTick } from '../src/lib/speedTune';
import { loadBoxItemsForExclusion } from '../scripts/lib/loadMonster';
import { COMPTE_BANC, FRODO, MANNEQUIN, PRILEA, allieDe, alliesPortes, combatSur, donjonDeTest, ennemiComme, equipeDuBanc, scenarioDe } from './donjon-fixture';
import { egal, ok, titre } from './outils';

const issue = (champs: Partial<IssueVague>): IssueVague => ({ finie: true, ennemisAyantJoue: [], restes: [], ...champs });
const reste = (allie: string, tour: number, marge: number) => ({ allie, tour, reste: Math.max(0, 1 - marge), marge });
const drapeaux = (j: JugementVague) => [j.commencee, j.finie, j.dansLesTemps, j.sansTourEnnemi, j.atteint];

export function testDonjonScenario() {
  titre('Donjon · scénario — une vague jugée sur son objectif');
  egal([objectifParDefaut(null, false), objectifParDefaut(1, false), objectifParDefaut(0, true)],
    [{ sansTourEnnemi: 'tous' }, { sansTourEnnemi: 'tous' }, { sansTourEnnemi: 'cible' }],
    'd’office : aucun ennemi ne joue ; face au boss, lui seul ne doit pas jouer');
  egal(drapeaux(jugerVague(undefined, { sansTourEnnemi: 'tous' }, null)), [false, false, false, false, false], 'une vague jamais commencée n’atteint rien');
  const tuee = issue({ restes: [reste('a', 1, 0.4), reste('b', 1, 1.2)] });
  egal(drapeaux(jugerVague(tuee, { sansTourEnnemi: 'tous' }, null)), [true, true, true, true, true], 'finie sans tour d’ennemi : atteint');
  egal(jugerVague(tuee, { sansTourEnnemi: 'tous' }, null).marge, 1.2, '… avec la marge de kill de la fin');
  egal(drapeaux(jugerVague(tuee, { sansTourEnnemi: 'tous', auPlusTard: { allie: 'b', tour: 1 } }, null)), [true, true, true, true, true], 'finie au tour d’échéance : dans les temps');
  const tard = jugerVague(tuee, { sansTourEnnemi: 'tous', auPlusTard: { allie: 'a', tour: 1 } }, null);
  egal([drapeaux(tard), tard.marge], [[true, true, false, true, false], 0.4], 'finie après l’échéance : manqué, et la marge est celle de l’échéance');
  egal(drapeaux(jugerVague(issue({ restes: [reste('a', 1, 1)] }), { sansTourEnnemi: 'tous', auPlusTard: { allie: 'b', tour: 1 } }, null)), [true, true, true, true, true],
    'finie avant le tour d’échéance : dans les temps');
  const cut = issue({ ennemisAyantJoue: [{ ennemi: 0, apres: 1 }], restes: [reste('a', 1, 1)] });
  egal([jugerVague(cut, { sansTourEnnemi: 'tous' }, 1).atteint, jugerVague(cut, { sansTourEnnemi: 'cible' }, 1).atteint, jugerVague(cut, { sansTourEnnemi: 'libre' }, 1).atteint],
    [false, true, true], 'un ennemi qui joue manque « aucun ennemi ne joue », pas « la cible ne joue pas »');
  egal(jugerVague(issue({ ennemisAyantJoue: [{ ennemi: 1, apres: 1 }], restes: [reste('a', 1, 1)] }), { sansTourEnnemi: 'cible' }, 1).atteint, false, '… sauf si c’est la cible');
  egal(drapeaux(jugerVague(issue({ finie: false, restes: [reste('a', 1, 0.7)] }), { sansTourEnnemi: 'libre' }, null)), [true, false, false, true, false], 'une vague non finie');

  titre('Donjon · scénario — la marge de kill se lit au moment qui compte pour l’objectif');
  // Trois tours d'alliés (marges 0,4 puis 0,7 puis 1,2), un ennemi (le 0) joue après le premier, la cible (le 1) après le deuxième.
  const coupee = issue({ ennemisAyantJoue: [{ ennemi: 0, apres: 1 }, { ennemi: 1, apres: 2 }], restes: [reste('a', 1, 0.4), reste('b', 1, 0.7), reste('c', 1, 1.2)] });
  egal(jugerVague(coupee, { sansTourEnnemi: 'tous' }, 1).marge, 0.4, 'aucun ennemi ne devait jouer : l’état que le premier ennemi a trouvé, pas celui de la fin de la vague');
  egal(jugerVague(coupee, { sansTourEnnemi: 'cible' }, 1).marge, 0.7, 'la cible ne devait pas jouer : l’état que la cible a trouvé');
  egal(jugerVague(coupee, { sansTourEnnemi: 'libre' }, 1).marge, 1.2, 'peu importe : la fin de la vague');
  egal(jugerVague(coupee, { sansTourEnnemi: 'tous', auPlusTard: { allie: 'b', tour: 1 } }, 1).marge, 0.7, 'une échéance prime : la marge est celle de son tour');
  egal(jugerVague(coupee, { sansTourEnnemi: 'cible' }, null).marge, 1.2, 'sans cible dans la vague, « la cible ne joue pas » n’interdit rien');
  egal(jugerVague(issue({ finie: false, ennemisAyantJoue: [{ ennemi: 0, apres: 0 }], restes: [reste('a', 1, 0.9)] }), { sansTourEnnemi: 'tous' }, null).marge, 0,
    'un ennemi qui joue avant tout allié : rien n’était fait');
  const avant = noteDuCombat([jugerVague(issue({ ennemisAyantJoue: [{ ennemi: 0, apres: 1 }], restes: [reste('a', 1, 0.6), reste('a', 2, 1.3)] }), { sansTourEnnemi: 'tous' }, null)]);
  const mieux = noteDuCombat([jugerVague(issue({ ennemisAyantJoue: [{ ennemi: 0, apres: 1 }], restes: [reste('a', 1, 0.9), reste('a', 2, 1.3)] }), { sansTourEnnemi: 'tous' }, null)]);
  const tenu = noteDuCombat([jugerVague(issue({ restes: [reste('a', 1, 1.05)] }), { sansTourEnnemi: 'tous' }, null)]);
  ok(avant < mieux && mieux < tenu, 'la note monte avec les dégâts faits avant le tour de l’ennemi, puis encore quand il ne joue plus : la recherche sent le progrès sans échéance');

  titre('Donjon · scénario — la note qui classe deux équipes');
  const j = (champs: Partial<JugementVague>): JugementVague => ({ commencee: true, finie: true, dansLesTemps: true, sansTourEnnemi: true, atteint: true, marge: MARGE_PLEINE, ...champs });
  egal(noteDuCombat([j({}), j({})]), 2, 'une vague atteinte avec une marge pleine vaut 1');
  ok(noteDuCombat([j({ marge: 1 })]) < 1 && noteDuCombat([j({ marge: 1 })]) > noteDuCombat([j({ marge: 0.9, dansLesTemps: false, atteint: false })]), 'un kill juste vaut un peu moins, un kill manqué moins encore');
  ok(noteDuCombat([j({ marge: 0.8, dansLesTemps: false })]) > noteDuCombat([j({ marge: 0.5, dansLesTemps: false })]), 'avant le kill, plus de dégâts vaut plus : la recherche sent le progrès');
  egal(noteDuCombat([j({ sansTourEnnemi: false })]), 0.5, 'un tour d’ennemi de trop coûte la moitié de la vague');
  egal(noteDuCombat([j({ marge: 3 })]), 1, 'tuer plus large que la marge pleine ne rapporte rien');
  egal(noteDuCombat([{ commencee: false, finie: false, dansLesTemps: false, sansTourEnnemi: false, atteint: false, marge: 0 }]), 0, 'une vague non commencée ne vaut rien');

  titre('Donjon · scénario — figé et aléatoire sur l’équipe du banc');
  const d = donjonDeTest('geant-abysses-hard');
  const { equipe } = equipeDuBanc();
  const combat = { allies: alliesPortes(equipe), vagues: d.vagues, cibles: d.cibles };
  const fige = evaluerScenario(combat, scenarioDe(d));
  egal([fige.mode, fige.combats, fige.vagues.length], ['fige', 1, 4], 'figé : un seul combat, un verdict par vague');
  ok(fige.vagues.every((v) => [0, 1].includes(v.atteint)) && [0, 1].includes(fige.reussite), '… tout y est 0 ou 1');
  egal(fige.reussite, 0, 'l’équipement du banc laisse jouer des ennemis : la rotation échoue');
  const libre = evaluerScenario(combat, scenarioDe(d, {}, { 0: { sansTourEnnemi: 'libre' }, 1: { sansTourEnnemi: 'libre' }, 2: { sansTourEnnemi: 'libre' }, 3: { sansTourEnnemi: 'libre' } }));
  egal([libre.reussite, libre.vagues.map((v) => v.atteint)], [1, [1, 1, 1, 1]], 'sans exigence sur les tours d’ennemis, le donjon est fini : tous les objectifs sont tenus');
  const aleatoire = scenarioDe(d, { mode: 'aleatoire', tirages: 60 });
  const tire = evaluerScenario(combat, aleatoire);
  egal([tire.mode, tire.exact, tire.combats], ['aleatoire', false, 60], 'aléatoire, sur l’équipe du banc : trop d’issues pour les énumérer, autant de combats tirés que de tirages');
  egal(JSON.stringify(evaluerScenario(combat, aleatoire)), JSON.stringify(tire), 'la même graine redonne la même probabilité');
  ok(tire.vagues.every((v) => v.atteint >= 0 && v.atteint <= 1 && v.commencee >= v.finie && v.finie >= v.dansLesTemps && v.dansLesTemps >= v.atteint), 'des parts de 0 à 1, cohérentes entre elles');
  ok(tire.vagues.every((v, i) => i === 0 || Math.abs(v.commencee - tire.vagues[i - 1].atteint) < 1e-9), 'une vague n’est commencée que si les objectifs d’avant sont tenus');
  ok(Math.abs(tire.reussite - tire.vagues[tire.vagues.length - 1].atteint) < 1e-9, 'la réussite de la rotation est la part de la dernière vague');
  egal(evaluerScenario(combat, aleatoire, { tirages: 10 }).combats, 10, 'la recherche peut tirer moins de combats que l’écran');
  egal(tire.note, fige.note, 'la note qui classe les équipes reste celle du combat figé');
}

/**
 * La probabilité calculée sur toutes les issues, contre la même probabilité
 * estimée par un grand tirage : deux chemins de calcul qui ne partagent que le
 * combat.
 */
export function testDonjonProbabilites() {
  titre('Donjon · probabilités — toutes les issues d’un déroulement, chacune avec sa probabilité');
  const deuxAleas = enumererIssues((h) => [h.choisir([0.25, 0.75]), h.choisir([0.5, 0.3, 0.2])], 100)!;
  egal(deuxAleas.map((i) => i.issue), [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], 'deux aléas de 2 et 3 issues : les 6 chemins, une fois chacun');
  ok(Math.abs(deuxAleas.reduce((s, i) => s + i.p, 0) - 1) < 1e-12 && Math.abs(deuxAleas[4].p - 0.75 * 0.3) < 1e-12, 'chaque chemin pèse le produit de ses probabilités, et leur somme vaut 1');
  // Le second aléa n'existe que si le premier est sorti à 1 : l'arbre n'a pas la même profondeur partout.
  const arbre = enumererIssues((h) => (h.choisir([0.4, 0.6]) === 0 ? 'court' : `long${h.choisir([0.5, 0.5])}`), 100)!;
  egal(arbre.map((i) => [i.issue, Number(i.p.toFixed(3))]), [['court', 0.4], ['long0', 0.3], ['long1', 0.3]], 'un aléa qui dépend du précédent n’est demandé que sur son chemin');
  egal(enumererIssues(() => 'seule', 100), [{ p: 1, issue: 'seule' }], 'sans aléa : une issue certaine');
  egal(enumererIssues((h) => [h.choisir([0.5, 0.5]), h.choisir([0.5, 0.5])], 3), null, 'au-delà du plafond : pas d’énumération');
  egal(issuesEstimees((h) => [h.choisir([0.25, 0.75]), h.choisir([0.5, 0.3, 0.2])], 1), 6, 'l’estimation du nombre d’issues : le produit des choix d’un chemin');

  titre('Donjon · probabilités — l’objectif d’une vague déjà perdu');
  const issue = (champs: Partial<IssueVague>): IssueVague => ({ finie: false, ennemisAyantJoue: [], restes: [], ...champs });
  const reste = (allie: string, tour: number) => ({ allie, tour, reste: 0.5, marge: 0.5 });
  egal([
    objectifPerdu(issue({ ennemisAyantJoue: [{ ennemi: 2, apres: 0 }] }), { sansTourEnnemi: 'tous' }, null),
    objectifPerdu(issue({ ennemisAyantJoue: [{ ennemi: 2, apres: 0 }] }), { sansTourEnnemi: 'cible' }, 0),
    objectifPerdu(issue({ ennemisAyantJoue: [{ ennemi: 0, apres: 0 }] }), { sansTourEnnemi: 'cible' }, 0),
    objectifPerdu(issue({ ennemisAyantJoue: [{ ennemi: 0, apres: 0 }] }), { sansTourEnnemi: 'libre' }, 0),
    objectifPerdu(issue({ restes: [reste('a', 1)] }), { sansTourEnnemi: 'libre', auPlusTard: { allie: 'a', tour: 2 } }, null),
    objectifPerdu(issue({ restes: [reste('a', 1), reste('a', 2)] }), { sansTourEnnemi: 'libre', auPlusTard: { allie: 'a', tour: 2 } }, null),
  ], [true, false, true, false, false, true], 'un tour d’ennemi interdit, ou le tour d’échéance passé sans que la vague soit finie');

  const d = donjonDeTest('geant-abysses-hard');
  const { equipe } = equipeDuBanc();
  const portes = alliesPortes(equipe);
  const golem = { ...d.vagues[0][1], passifsDeReduction: [] };
  const sansCritique = <T extends { modificateurs: { critInterdit?: boolean } }>(a: T): T => ({ ...a, modificateurs: { ...a.modificateurs, critInterdit: true } });
  const scenario = (objectifs: ObjectifVague[], decisions: Scenario['decisions'] = {}): Scenario => ({ mode: 'aleatoire', objectifs, decisions, tirages: 4000, graine: 11 });
  // La même probabilité par tirage, écrite à part : des combats entiers, arrêtés à leur premier objectif perdu.
  const tiree = (entree: EntreeCombat, s: Scenario, combats: number): number => {
    const prepare = preparerCombat({ ...entree, decisions: s.decisions });
    let reussis = 0;
    for (let i = 0; i < combats; i++) {
      const hasard = hasardTire(90_000 + i);
      let recharges = rechargesAuDepart(prepare);
      let tenus = 0;
      for (let v = 0; v < s.objectifs.length; v++) {
        const cible = entree.cibles[v] ?? null;
        const vague = jouerVague(prepare, v, recharges, hasard, { arret: (x) => objectifPerdu(x, s.objectifs[v], cible) });
        if (!jugerVague(vague.issue, s.objectifs[v], cible).atteint) break;
        tenus++;
        recharges = rechargesDeNouvelleVague(vague.recharges);
      }
      if (tenus === s.objectifs.length) reussis++;
    }
    return reussis / combats;
  };
  const proche = (exacte: number, estimee: number, combats: number) => Math.abs(exacte - estimee) <= 4 * Math.sqrt((exacte * (1 - exacte)) / combats) + 1e-9;

  titre('Donjon · probabilités — un effet qui passe ou non');
  // Prilea seule, sans coup critique : son deuxième sort 1 ne tue que sous la baisse de DEF que le premier a pu poser.
  const prilea = sansCritique(allieDe(portes, equipe, PRILEA));
  const coups = (effetsPoses: boolean) => (simulerCombat(
    combatSur([prilea], [[ennemiComme(golem, MANNEQUIN)]], { decisions: { [cleDuTour(0, prilea.id, 1)]: { sort: 1, effetsPoses }, [cleDuTour(0, prilea.id, 2)]: { sort: 1 } } }),
    null, { journal: true }).tours.filter((t): t is TourAllie => t.camp === 'allie').slice(0, 2).map((t) => t.cibles[0].degats));
  const [premier, sousBaisse] = coups(true);
  const [, sansBaisse] = coups(false);
  const entreDeux = combatSur([prilea], [[ennemiComme(golem, { pv: premier + (sousBaisse + sansBaisse) / 2, vit: 1 })]]);
  const deuxCoups = scenario([{ sansTourEnnemi: 'libre', auPlusTard: { allie: prilea.id, tour: 2 } }], { [cleDuTour(0, prilea.id, 1)]: { sort: 1 }, [cleDuTour(0, prilea.id, 2)]: { sort: 1 } });
  const pose = evaluerScenario(entreDeux, deuxCoups);
  egal([pose.exact, pose.combats], [true, 3], 'trois issues : la baisse de DEF passe au premier tour ; sinon elle passe ou non au deuxième, trop tard');
  ok(pose.reussite > 0.1 && pose.reussite <= 0.85, `la probabilité de tuer au deuxième tour est celle de poser la baisse (${(pose.reussite * 100).toFixed(1)} %), que la résistance plafonne à 85 %`);
  ok(proche(pose.reussite, tiree(entreDeux, deuxCoups, 6000), 6000), '… et 6 000 combats tirés la retrouvent');
  egal(JSON.stringify(evaluerScenario(entreDeux, deuxCoups)), JSON.stringify(pose), 'le calcul rend toujours le même verdict');
  egal(evaluerScenario(entreDeux, { ...deuxCoups, mode: 'fige' }).reussite, 0, 'en scénario figé, l’effet est raté tant que le joueur ne dit rien : le même combat échoue');

  titre('Donjon · probabilités — un sort tiré à parts égales (règle donnée par l’utilisateur), et ce qui passe à la vague suivante');
  // Frodo seul, sans coup critique, devant deux ennemis qu'un seul de ses sorts touche ensemble.
  const frodo = sansCritique(allieDe(portes, equipe, FRODO));
  const aubaine = ennemiComme(golem, { pv: 1000, vit: 1 });
  const auPremierTour: ObjectifVague = { sansTourEnnemi: 'libre', auPlusTard: { allie: frodo.id, tour: 1 } };
  const uneVague = evaluerScenario(combatSur([frodo], [[aubaine, aubaine]]), scenario([auPremierTour]));
  egal([uneVague.exact, uneVague.reussite], [true, 0.5], 'deux sorts disponibles, un seul de zone : une chance sur deux de tuer les deux ennemis au premier tour');
  const deuxVagues = combatSur([frodo], [[aubaine, aubaine], [aubaine, aubaine]]);
  const suite = evaluerScenario(deuxVagues, scenario([auPremierTour, auPremierTour]));
  egal([suite.exact, suite.vagues.map((v) => [v.commencee, v.atteint]), suite.reussite], [true, [[1, 0.5], [0.5, 0]], 0],
    'le sort de zone lancé à la première vague est en recharge à la suivante : la deuxième n’est commencée qu’une fois sur deux, et jamais tenue');
  const sansEcheance = scenario([{ sansTourEnnemi: 'libre' }, auPremierTour]);
  const melange = evaluerScenario(deuxVagues, sansEcheance);
  ok(melange.exact && melange.reussite > 0 && melange.reussite < 1, `sans échéance sur la première vague, la deuxième part de plusieurs jeux de recharges (${(melange.reussite * 100).toFixed(1)} %)`);
  ok(proche(melange.reussite, tiree(deuxVagues, sansEcheance, 6000), 6000), '… et 6 000 combats tirés retrouvent la probabilité calculée');

  titre('Donjon · probabilités — des coups critiques tirés coup par coup');
  // Les mêmes combats avec le taux crit du build : chaque coup est critique ou non, et le calcul regroupe les répartitions.
  const avecCritiques = combatSur([allieDe(portes, equipe, FRODO), allieDe(portes, equipe, PRILEA)], [[ennemiComme(golem, { pv: 9000, vit: 1 }), ennemiComme(golem, { pv: 7000, vit: 1 })]]);
  const auDeuxiemeTour = scenario([{ sansTourEnnemi: 'libre', auPlusTard: { allie: allieDe(portes, equipe, FRODO).id, tour: 2 } }]);
  const critiques = evaluerScenario(avecCritiques, auDeuxiemeTour);
  ok(critiques.exact && critiques.combats > 2, `toutes les issues énumérées (${critiques.combats})`);
  ok(Math.abs(critiques.vagues[0].commencee - 1) < 1e-9, 'la somme de leurs probabilités vaut 1');
  ok(proche(critiques.reussite, tiree(avecCritiques, auDeuxiemeTour, 8000), 8000), `8 000 combats tirés retrouvent la probabilité calculée (${(critiques.reussite * 100).toFixed(2)} %)`);
  const plafonne = evaluerScenario(avecCritiques, auDeuxiemeTour, { issuesMax: 2, tirages: 50 });
  egal([plafonne.exact, plafonne.combats], [false, 50], 'au-delà du plafond d’issues, la probabilité est estimée sur des combats tirés, et le verdict le dit');
}

export function testDonjonVitesses() {
  titre('Donjon · vitesses — les seuils et le jeu le moins cher');
  const d = donjonDeTest('geant-abysses-hard');
  const seuils = seuilsDeVitesse(d.vagues);
  egal(seuils, [...seuils].sort((a, b) => a - b), 'des seuils croissants');
  ok([170, 165, 120, 109].every((v) => seuils.includes(v)), 'un point de plus que chaque ennemi (169, 164, 119, 108)');
  ok([5, 6, 7, 8].every((n) => seuils.includes(speedForTick(n))), 'et la vitesse la plus basse de chaque tick');
  const { equipe } = equipeDuBanc();
  const allies = alliesPortes(equipe);
  const combat = { allies, vagues: d.vagues, cibles: d.cibles };
  const scenario = scenarioDe(d);
  const plan = planDeVitesses(combat, scenario, allies.map(() => 100), allies.map(() => 300));
  ok(plan !== null, 'un jeu de vitesses tient le scénario d’office');
  if (plan) {
    egal(plan.vitesses, [...plan.vitesses].sort((a, b) => b - a), 'jamais plus rapide que celui qui joue avant lui');
    ok(plan.vitesses.every((v) => v >= 170), 'tous plus rapides que les golems de la vague du mini-boss (169)');
    ok(plan.vitesses.every((v) => seuils.includes(v)), 'chaque vitesse est un seuil');
    egal(planDeVitesses(combat, scenario, allies.map(() => 100), allies.map(() => 300))?.vitesses, plan.vitesses, 'le même plan à chaque appel');
  }
  egal(planDeVitesses(combat, scenario, allies.map(() => 100), allies.map(() => 160)), null, 'plafonnés sous les golems : aucun jeu ne tient');
  egal(planDeVitesses(combat, scenario, allies.map(() => 180), allies.map(() => 300))?.vitesses, [205, 205, 205, 205, 205], 'des planchers qui suffisent : le jeu le plus lent, sans autre essai');
  // L'exemple donné par l'utilisateur : à la vague du mini-boss, Luna doit rejouer derrière son sort 3 sans être coupée.
  // Les golems (169) remplissent leur barre au tick 9 : les quatre premiers doivent avoir joué aux ticks 5, 6, 7 et 8.
  const rejeu = scenarioDe(d, {}, { 0: { sansTourEnnemi: 'tous', auPlusTard: { allie: '107', tour: 1 } }, 1: { sansTourEnnemi: 'tous', auPlusTard: { allie: '109', tour: 2 } } });
  egal(planDeVitesses(combat, rejeu, allies.map(() => 110), allies.map(() => 400))?.vitesses, [speedForTick(5), speedForTick(6), speedForTick(7), speedForTick(8), 120],
    'le rejeu de Luna : un tick chacun pour les quatre premiers (286, 239, 205, 179), et Déborah seulement plus rapide que les golems de la vague 3');
  const tours = [
    { camp: 'ennemi' as const, vague: 0, tick: 3, ennemi: 0, neutralise: false },
    { camp: 'ennemi' as const, vague: 0, tick: 4, ennemi: 1, neutralise: true },
  ];
  egal(toursEnnemisInterdits(tours, scenario, d.cibles, allies.map((a) => a.id)), 1, 'un tour d’ennemi joué compte, un tour passé (étourdi) non');
  egal(toursEnnemisInterdits(tours, { ...scenario, objectifs: scenario.objectifs.map(() => ({ sansTourEnnemi: 'libre' as const })) }, d.cibles, allies.map((a) => a.id)), 0, 'rien d’interdit quand peu importe');

  egal(ordreDePassage(equipe, scenario), [0, 1, 2, 3, 4], 'sans échéance : la recherche suit l’ordre de jeu');
  const avecEcheances = scenarioDe(d, {}, { 0: { sansTourEnnemi: 'tous', auPlusTard: { allie: '107', tour: 1 } }, 1: { sansTourEnnemi: 'tous', auPlusTard: { allie: '109', tour: 2 } } });
  egal(ordreDePassage(equipe, avecEcheances), [1, 3, 0, 2, 4], 'les porteurs d’échéance passent d’abord, dans l’ordre des vagues');
  const entree = { equipe, vagues: d.vagues, cibles: d.cibles, scenario: avecEcheances };
  egal([vitesseMinimaleDuScenario(entree, 0), vitesseMinimaleDuScenario(entree, 4)], [170, 120],
    'à défaut de plan : plus rapide que les ennemis des vagues où le monstre joue avant l’échéance');
}

/** La recherche sur le compte du banc : une trentaine de runes, donc brève. */
function entreeDuBanc(champs: Partial<EntreeRecherche> = {}): EntreeRecherche {
  const d = donjonDeTest('geant-abysses-hard');
  const { equipe, runes, artefacts, reliques } = equipeDuBanc();
  return {
    equipe, vagues: d.vagues, cibles: d.cibles,
    scenario: scenarioDe(d, {}, { 0: { sansTourEnnemi: 'tous', auPlusTard: { allie: '107', tour: 1 } } }),
    contraintes: {}, runes, artefacts, reliques,
    options: { ...OPTIONS_RECHERCHE_PAR_DEFAUT, budgetMs: 4000 },
    ...champs,
  };
}

export function testDonjonRecherche() {
  titre('Donjon · recherche — cinq builds sur le compte du banc');
  const entree = entreeDuBanc();
  const etapes: EtapeRecherche[] = [];
  const gen = rechercherEquipe(entree);
  let pas = gen.next();
  while (!pas.done) {
    etapes.push(pas.value);
    pas = gen.next();
  }
  const r = pas.value;
  egal(etapes[0], { etape: 'vitesses' }, 'la recherche commence par le jeu de vitesses');
  egal(etapes[etapes.length - 1], { etape: 'verdict' }, '… et finit par le verdict');
  const runesCherchees = etapes.filter((e) => e.etape === 'runes');
  egal(runesCherchees.slice(0, 5).map((e) => (e.etape === 'runes' ? [e.membre, e.rang] : null)), [['107', 1], ['106', 2], ['108', 3], ['109', 4], ['110', 5]],
    'Julie, qui porte l’échéance, est cherchée la première ; les autres suivent l’ordre de jeu');
  egal(r.builds.length, 5, 'un build par membre');
  const prises = r.builds.flatMap((b) => b.runes.map((x) => x.id));
  egal(prises.length, new Set(prises).size, 'aucune rune sur deux monstres');
  const artefactsPris = r.builds.flatMap((b) => b.artifacts.map((x) => x.id));
  egal(artefactsPris.length, new Set(artefactsPris).size, 'aucun artéfact sur deux monstres');
  const connues = new Set(entree.runes.map((x) => x.id));
  ok(prises.every((id) => connues.has(id)), 'toutes les runes viennent de l’inventaire du compte');
  ok(r.builds.every((b) => new Set(b.runes.map((x) => x.slot)).size === b.runes.length), 'une rune par emplacement');
  ok(noteDeRecherche(r.verdict) >= noteDeRecherche(r.verdictPorte), 'jamais moins bien que l’équipement porté');
  egal(JSON.stringify(jugerEquipe(entree, r.builds).verdict), JSON.stringify(r.verdict), 'le verdict rendu est celui de ces builds, rejoués');
  egal(r.verdictPorte, jugerEquipe(entree).verdict, 'le verdict de l’équipement porté est donné pour comparer');
  egal(r.bilans.map((b) => b.membre).sort(), ['106', '107', '108', '109', '110'], 'un bilan par membre');
  const julie = r.bilans.find((b) => b.membre === '107');
  egal(julie?.coupCle, { sort: 3, vague: 0, ennemi: julie?.coupCle?.ennemi ?? -1 }, 'Julie est notée sur son sort 3 de la vague 1 : celui de son échéance');
  ok(!r.porteGarde || r.builds.every((b, i) => b === entree.equipe[i].fiche), 'équipement porté gardé : ce sont exactement les fiches');

  titre('Donjon · recherche — conditions du joueur et équipement porté');
  const porte = jugerEquipe(entree);
  egal([porte.builds.length, porte.vitesses, porte.tours.length > 0], [5, [265, 163, 252, 162, 217], true], 'l’équipement porté : ses builds, ses vitesses de combat, le déroulé du combat');
  // Une condition impossible à tenir tombe plutôt que de laisser le monstre sans build ou avec des runes déjà prises.
  const impossible = rechercherEquipeDUnBloc(entreeDuBanc({ contraintes: { '109': { min: { spd: 390 } } }, options: { ...OPTIONS_RECHERCHE_PAR_DEFAUT, budgetMs: 4000, aurasProactives: false, artefacts: false } }));
  const luna = impossible.bilans.find((b) => b.membre === '109');
  ok(impossible.porteGarde || (luna?.conditionsLevees === true && luna.sansBuild === false), 'une vitesse minimale hors d’atteinte est levée, et dite');
  const idsImpossible = impossible.builds.flatMap((b) => b.runes.map((x) => x.id));
  egal(idsImpossible.length, new Set(idsImpossible).size, '… toujours sans rune sur deux monstres');
  const sansArtefacts = rechercherEquipeDUnBloc(entreeDuBanc({ options: { ...OPTIONS_RECHERCHE_PAR_DEFAUT, budgetMs: 4000, artefacts: false, aurasProactives: false } }));
  ok(sansArtefacts.porteGarde || sansArtefacts.builds.every((b, i) => b.artifacts.every((a) => entree.equipe[i].fiche.artifacts.some((p) => p.id === a.id))),
    'sans recherche d’artéfacts, chacun garde les siens');
  egal(sansArtefacts.aurasPosees, false, 'sans l’essai des sets Fight, aucun n’est posé');
}

/**
 * La recherche d'UN monstre contre l'énumération complète de ses builds, sur
 * le terrain qu'elle vise : une vague, et l'un des deux objectifs qu'elle sait
 * servir. La référence est naïve : chaque combinaison d'une rune par
 * emplacement, sans aucune condition, jugée par le combat figé.
 */
export function testDonjonRechercheDifferentiel() {
  titre('Donjon · recherche — différentiel : le meilleur build d’un monstre contre l’énumération complète');
  const d = donjonDeTest('geant-abysses-hard');
  const { equipe, runes } = equipeDuBanc();
  const deLEquipe = new Set(equipe.flatMap((m) => m.fiche.runes.map((r) => r.id)));
  const libres = runes.filter((r) => !deLEquipe.has(r.id));
  const membre = (nom: string) => equipe.find((m) => m.espece.name === nom)!;
  // Vague 1 (quatre ennemis, pas de cible) et vague 2 (le mini-boss visé d'office). `echeance` : tuer au premier
  // tour du monstre ; `avantEnnemi` : tuer avant qu'un ennemi joue.
  const cas: [nom: string, vague: number, objectif: 'echeance' | 'avantEnnemi'][] = [
    ['Julie', 0, 'echeance'], ['Julie', 0, 'avantEnnemi'], ['Frodo', 0, 'echeance'], ['Frodo', 0, 'avantEnnemi'],
    ['Deborah', 0, 'echeance'], ['Deborah', 0, 'avantEnnemi'], ['Julie', 1, 'echeance'], ['Luna', 1, 'avantEnnemi'],
  ];
  for (const [nom, vague, objectif] of cas) {
    const m = membre(nom);
    // Ses runes et celles qu'aucun membre ne porte : trois ou quatre par emplacement, 1 728 builds.
    const inventaire = [...m.fiche.runes, ...libres];
    const entree: EntreeRecherche = {
      equipe: [m], vagues: [d.vagues[vague]], cibles: [d.cibles[vague]],
      scenario: {
        mode: 'fige', decisions: {}, tirages: 1, graine: 1,
        objectifs: [objectif === 'echeance' ? { sansTourEnnemi: 'libre', auPlusTard: { allie: m.id, tour: 1 } } : { sansTourEnnemi: 'tous' }],
      },
      contraintes: {}, runes: inventaire, artefacts: [], reliques: [],
      options: { ...OPTIONS_RECHERCHE_PAR_DEFAUT, artefacts: false, reliques: false, aurasProactives: false },
    };
    const parEmplacement = [1, 2, 3, 4, 5, 6].map((slot) => inventaire.filter((r) => r.slot === slot));
    let reference = -Infinity;
    let builds = 0;
    const pile: typeof inventaire = [];
    const parcourir = (rang: number) => {
      if (rang === parEmplacement.length) {
        builds++;
        reference = Math.max(reference, noteDeRecherche(jugerEquipe(entree, [{ ...m.fiche, runes: [...pile] }]).verdict));
        return;
      }
      for (const rune of parEmplacement[rang]) {
        pile.push(rune);
        parcourir(rang + 1);
        pile.pop();
      }
    };
    parcourir(0);
    const trouve = rechercherEquipeDUnBloc(entree);
    const libelle = `${nom}, vague ${vague + 1}, ${objectif === 'echeance' ? 'tuer à son premier tour' : 'tuer avant qu’un ennemi joue'}`;
    ok(reference > 0 && builds === parEmplacement.reduce((n, e) => n * e.length, 1), `${libelle} : ${builds} builds énumérés, une note de référence non nulle`);
    ok(Math.abs(noteDeRecherche(trouve.verdict) - reference) < 1e-9, `${libelle} : la recherche rend la note du meilleur build de l’énumération`);
    ok(!trouve.bilans[0].tronquee, `${libelle} : sans être écourtée par son temps`);
  }
}

export function testDonjonEtat() {
  titre('Donjon · état — relu du stockage sans jamais tomber');
  egal(lireEtatDonjon(null), ETAT_DONJON_PAR_DEFAUT, 'rien de gardé : l’état d’office');
  egal(lireEtatDonjon('pas du JSON'), ETAT_DONJON_PAR_DEFAUT, 'un texte illisible : l’état d’office');
  egal(lireEtatDonjon('[1,2]'), ETAT_DONJON_PAR_DEFAUT, 'une autre forme : l’état d’office');
  egal([ETAT_DONJON_PAR_DEFAUT.donjon, ETAT_DONJON_PAR_DEFAUT.equipe, ETAT_DONJON_PAR_DEFAUT.mode, ETAT_DONJON_PAR_DEFAUT.budgetS],
    ['geant-abysses-hard', [null, null, null, null, null], 'fige', 10], 'd’office : le Géant, cinq places vides, scénario figé, 10 s par monstre');
  const garde: EtatDonjon = {
    ...ETAT_DONJON_PAR_DEFAUT,
    donjon: 'dragon-abysses-hard',
    equipe: ['106', '107', null, '109', '110'],
    mode: 'aleatoire',
    objectifs: { 'geant-abysses-hard': [{ sansTourEnnemi: 'tous', auPlusTard: { allie: '107', tour: 1 } }, { sansTourEnnemi: 'tous' }, { sansTourEnnemi: 'libre' }, { sansTourEnnemi: 'cible' }] },
    decisions: { 'geant-abysses-hard': { '0:106:1': { sort: 2, cible: 1, effetsPoses: true } } },
    visees: { 'geant-abysses-hard': { '0': 2, '3': null } },
    contraintes: { '107': { sets: ['rage', 'fight'], min: { cr: 100 } }, '106': { min: { spd: 230, acc: 45 }, max: { spd: 260 } } },
    artefacts: false, auras: false, runesLibres: true, budgetS: 20,
  };
  egal(lireEtatDonjon(JSON.stringify(garde)), garde, 'un état gardé revient tel quel');
  const abime = lireEtatDonjon(JSON.stringify({ ...garde, donjon: 'inconnu', equipe: ['106', 7], mode: 'x', budgetS: 3, objectifs: { 'geant-abysses-hard': [{ sansTourEnnemi: 'jamais' }] }, contraintes: { '107': { min: { cr: -4, spd: 'vite' } } } }));
  egal([abime.donjon, abime.equipe, abime.mode, abime.budgetS, abime.objectifs, abime.contraintes['107'] ?? {}],
    ['geant-abysses-hard', ['106', null, null, null, null], 'fige', 10, {}, {}], 'chaque champ mal formé reprend son défaut, les autres restent');
  egal(lireEtatDonjon(JSON.stringify({ ...garde, contraintes: { '107': { sets: ['inconnu', 'rage', 'fatal', 'will', 'shield'], min: { cr: 100, vie: 3 }, max: { atk: 0 } }, '108': { vitMin: 230 } } })).contraintes,
    { '107': { sets: ['rage', 'will'], min: { cr: 100 } } },
    'des conditions relues : un set inconnu ou qui ne tient plus sur six runes est écarté, une borne nulle ou d’une stat inconnue aussi, un monstre sans condition disparaît');

  // Une sauvegarde de session emporte l'état de l'outil, comme le reste du travail.
  const session = lireSession(ecrireSession(composerSession({
    maintenant: new Date('2026-12-27T10:00:00Z'),
    versionApp: '2.9.0',
    stockage: { [CLE_OPTIMIZER_DONJON]: JSON.stringify(garde) },
    compte: null,
    memoire: {},
    optimizer: null,
  })));
  ok(session.ok, 'la session qui porte l’état de l’Optimizer de donjon se relit');
  const voyage = session.ok ? session.session.stockage[CLE_OPTIMIZER_DONJON as (typeof CLES_SESSION)[number]] : undefined;
  egal(lireEtatDonjon(voyage ?? null), garde, 'l’état voyage dans une session et s’y relit à l’identique');

  titre('Donjon · état — de l’écran à la recherche');
  const d = donjonDeTest('geant-abysses-hard');
  const box = loadBoxItemsForExclusion(COMPTE_BANC);
  const { runes, artefacts, reliques } = equipeDuBanc();
  const details = new Map(d.details);
  for (const m of equipeDuBanc().equipe) details.set(m.espece.com2usId!, m.detail);
  const etat: EtatDonjon = { ...garde, donjon: 'geant-abysses-hard', equipe: ['106', '107', '108', '109', '110'], mode: 'fige' };
  egal(membresDe(etat, box, details).map((m) => [m.id, m.espece.name]), [['106', 'Frodo'], ['107', 'Julie'], ['108', 'Prilea'], ['109', 'Luna'], ['110', 'Deborah']], 'les membres, dans l’ordre des places');
  egal(membresDe({ ...etat, equipe: ['106', 'absent', null, '109', '110'] }, box, details).map((m) => m.id), ['106', '109', '110'], 'une place vide ou un monstre sorti du compte ne fait pas de membre');
  egal(objectifsDe({ ...etat, objectifs: {} }, d.donjon).map((o) => o.sansTourEnnemi), ['tous', 'tous', 'tous', 'cible'], 'sans objectif gardé : ceux d’office, un par vague');
  const entree = entreeDeLEtat(etat, { donjon: d.donjon, box, runes, artefacts, reliques, details });
  egal([entree.equipe.length, entree.vagues.length, entree.cibles, entree.scenario.mode, entree.options.budgetMs, entree.options.artefacts, entree.options.aurasProactives],
    [5, 4, [null, 1, null, 0], 'fige', 20000, false, false], 'l’entrée de la recherche reprend l’équipe, les vagues, le mode et les options');
  egal(entree.scenario.decisions, { '0:106:1': { sort: 2, cible: 1, effetsPoses: true } }, 'les tours imposés du donjon affiché');
  egal(viseesDe({ ...etat, visees: {} }, d.donjon), [null, 1, null, 0], 'sans réglage, la cible de l’équipe est celle du jeu : le mini-boss, le boss, sinon l’IA');
  egal(entree.visees, [2, 1, null, null], 'la cible de l’équipe réglée par le joueur : un ennemi de la vague 1, l’IA face au boss');
  egal(viseesDe({ ...etat, visees: { 'geant-abysses-hard': { '1': 7 } } }, d.donjon), [null, 1, null, 0], 'un ennemi qui n’est pas dans la vague : la cible du jeu');
  egal(lireEtatDonjon(JSON.stringify({ ...garde, visees: { 'geant-abysses-hard': { '0': 'x', '1': -1, '2': 1.5, '3': null }, inconnu: { '0': 1 } } })).visees, { 'geant-abysses-hard': { '3': null } },
    'une cible mal formée est écartée, les autres restent');
  ok(signatureDeLEtat(etat) !== signatureDeLEtat({ ...etat, visees: {} }), 'changer la cible de l’équipe périme le résultat affiché');
  egal(entree.scenario.objectifs[0], { sansTourEnnemi: 'tous', auPlusTard: { allie: '107', tour: 1 } }, 'ses objectifs');
  const sansJulie = entreeDeLEtat({ ...etat, equipe: ['106', '105', '108', '109', '110'] }, { donjon: d.donjon, box, runes, artefacts, reliques, details });
  egal(sansJulie.scenario.objectifs[0], { sansTourEnnemi: 'tous' }, 'une échéance qui nomme un monstre sorti de l’équipe tombe');
  const reservees = entreeDeLEtat({ ...etat, runesLibres: true }, { donjon: d.donjon, box, runes, artefacts, reliques, details }).runes.map((x) => x.id);
  const toutes = entreeDeLEtat({ ...etat, runesLibres: false }, { donjon: d.donjon, box, runes, artefacts, reliques, details }).runes.map((x) => x.id);
  ok(reservees.length < toutes.length && !reservees.includes(4001) && toutes.includes(4001), '« ne pas prendre les runes des autres monstres » retire celles de Vanessa (rune 4001), hors de l’équipe');
}
