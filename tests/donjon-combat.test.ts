// La simulation du combat de l'Optimizer de donjon (src/lib/donjon/) : les
// vagues du dépôt, le kit des monstres, puis les règles du combat.
//
// Ce qui serait GRAVE ET INVISIBLE :
//  - un sort relancé avant la fin de sa recharge, ou une vague nouvelle qui ne
//    rendrait pas un tour de recharge : toute la rotation serait fausse ;
//  - une Pierrette à 100 % de PV qui ne lancerait pas son sort 3, ou un monstre
//    qui ignorerait un ennemi à 30 % de PV ou moins ;
//  - un golem dont la réduction sous 50 % de PV ne compterait pas : un build
//    dit « tue la vague » la laisserait en vie ;
//  - un coup calculé sur d'autres PV que ceux que la cible a avant lui : une
//    ligne d'artéfact qui lit ces PV serait comptée à tort ;
//  - un combat tiré qui ne se rejouerait pas à l'identique sur la même graine ;
//  - un buff ou une baisse qui passerait d'une vague à la suivante.
//
// ⚠️ Les règles de l'IA et des recharges sont DONNÉES PAR L'UTILISATEUR, sans
// relevé en jeu : les libellés le disent.

import {
  SEUIL_IA_PARFAITE_PCT,
  amplificationDeLEquipe,
  avantageElementaire,
  chanceDePose,
  cleDuTour,
  hasardTire,
  passifOppose,
  reglageDuCoup,
  simulerCombat,
  vitesseDeCombat,
  vitesseDeLEnnemi,
  type EtatDuCoup,
  type TourAllie,
  type TourJoue,
} from '../src/lib/donjon/combat';
import { CLES_DONJON, DONJONS_CONNUS, assemblerDonjon } from '../src/lib/donjon/donjons';
import { KIT_CURE, kitDuCombat } from '../src/lib/donjon/kit';
import { VARIANCE_DEGATS_PCT, coupsDuCombattant } from '../src/lib/calculateurDegats';
import { contexteDegatsSansArtefacts } from '../src/lib/contexteDegats';
import { DEBORAH_AMPLIFY, DEBORAH_AMPLIFY_BOSS, DEF_BREAK_FACTOR } from '../src/lib/damage';
import { loadMonsterSkills } from '../scripts/lib/skillsData';
import { NIVEAUX_SUIVIS, normaliserEnnemi, normaliserNiveau } from '../scripts/lib/vaguesDonjons.mjs';
import {
  DEBORAH, FRODO, JULIE, LUNA, MANNEQUIN, MONSTRES, PRILEA,
  allieDe, alliesPortes, combatSur, donjonDeTest, donneesDonjons, ennemiComme, equipeDuBanc,
} from './donjon-fixture';
import { egal, ok, titre } from './outils';

const allies = (tours: readonly TourJoue[]): TourAllie[] => tours.filter((t): t is TourAllie => t.camp === 'allie');
const AUCUN_EFFET: EtatDuCoup = { buffAtq: false, buffVit: false, defBreak: false, marque: false, ralenti: false, pvPct: 100 };

export function testDonjonDonnees() {
  titre('Donjon · données — les vagues des deux donjons suivis');
  const donnees = donneesDonjons();
  egal(CLES_DONJON, ['geant-abysses-hard', 'dragon-abysses-hard'], 'deux donjons : Géant et Dragon, Abysses Hard');
  const geant = donjonDeTest('geant-abysses-hard').donjon;
  egal(geant.vagues.map((v) => v.ennemis.length), [4, 3, 5, 3], 'Géant : quatre vagues de 4, 3, 5 et 3 ennemis');
  egal(geant.vagues.map((v) => v.cible), [null, 1, null, 0], 'le mini-boss (vague 2) et le boss (vague 4) sont visés d’office');
  egal(geant.vagues[1].ennemis.map((e) => [e.nom, e.role, e.pv, e.vit]), [['Golem', 'normal', 42570, 169], ['Kuhn', 'miniBoss', 147195, 164], ['Golem', 'normal', 42570, 169]],
    'la vague du mini-boss : Kuhn entre deux golems plus rapides que lui');
  egal([geant.vagues[3].ennemis[0].nom, geant.vagues[3].ennemis[0].role, geant.vagues[3].ennemis[0].pv, geant.vagues[3].ennemis[0].vit],
    ['Abyssal Ancient Giant', 'boss', 359850, 90], 'le boss, ses PV et sa vitesse');
  const dragon = donjonDeTest('dragon-abysses-hard').donjon;
  egal(dragon.vagues.map((v) => v.ennemis.length), [4, 3, 5, 3], 'Dragon : la même forme');
  egal([dragon.vagues[3].ennemis[0].role, dragon.vagues[3].ennemis[0].element, dragon.vagues[3].ennemis[0].vit], ['boss', 'fire', 163], 'le dragon : boss de feu, 163 de vitesse');
  ok(geant.vagues.every((v) => v.ennemis.every((e) => e.com2usId != null && e.pv > 0 && e.vit > 0)), 'chaque ennemi a son espèce, des PV et une vitesse');
  egal(assemblerDonjon(null, 'geant-abysses-hard', MONSTRES), null, 'sans données : pas de donjon');
  egal(assemblerDonjon({ ...donnees, niveaux: [] }, 'geant-abysses-hard', MONSTRES), null, 'un niveau absent du fichier : pas de donjon');

  titre('Donjon · données — ce que le script garde de l’API SWARFARM');
  egal([...NIVEAUX_SUIVIS].sort(), DONJONS_CONNUS.map((d) => d.niveau).sort(), 'les niveaux téléchargés sont ceux des donjons que l’app connaît, ni plus ni moins');
  egal(donnees.niveaux.map((n) => n.niveau), NIVEAUX_SUIVIS, 'le fichier du dépôt porte ces niveaux, dans cet ordre');
  // La forme d'un ennemi dans la réponse de `/api/v2/levels/<n>/`, avec des champs que l'app ne lit pas.
  const ennemi = { id: 12, monster: 313, boss: false, stars: 6, level: 75, hp: 42570, attack: 4179, defense: 1619, speed: 169, resist: 50, accuracy_bonus: 25, crit_bonus: 15, crit_damage_reduction: 0 };
  egal(normaliserNiveau({ id: 799, dungeon: 9840, floor: 2, energy_cost: 9, waves: [{ enemies: [ennemi] }] }),
    { niveau: 799, donjon: 9840, etage: 2, vagues: [{ ennemis: [{ monstre: 313, niveau: 75, pv: 42570, atq: 4179, def: 1619, vit: 169, res: 50, pre: 25, tc: 15, reductionDc: 0 }] }] },
    'un niveau de l’API devient ses vagues, chaque ennemi réduit aux dix stats lues');
  egal(normaliserNiveau({ id: 799, dungeon: 9840, floor: 2, waves: [{ enemies: [ennemi] }] }).vagues[0].ennemis[0], donnees.niveaux[0].vagues[1].ennemis[0],
    '… la forme même du fichier du dépôt (un golem de la vague 2 du Géant)');
  egal([normaliserEnnemi({ ...ennemi, speed: undefined }), normaliserEnnemi({ ...ennemi, hp: '42570' })], [null, null], 'une stat absente ou qui n’est pas un nombre : ennemi illisible');
  const leve = (brut: Record<string, unknown>) => {
    try {
      normaliserNiveau(brut);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  };
  egal([leve({ id: 5, waves: [] }), leve({ id: 5, waves: [{ enemies: [] }] }), leve({ id: 5, waves: [{ enemies: [ennemi] }, { enemies: [{ ...ennemi, hp: null }] }] })],
    ['Niveau 5 : aucune vague', 'Niveau 5 : vague 1 illisible', 'Niveau 5 : vague 2 illisible'],
    'un schéma changé arrête le script au lieu d’écrire un donjon faux : le fichier en place est gardé');
}

export function testDonjonKit() {
  titre('Donjon · kit — ce que la simulation lit des fiches de compétences');
  const kit = (id: number) => kitDuCombat(loadMonsterSkills(id));
  const frodo = kit(FRODO);
  egal(frodo.sorts.map((s) => s.slot), [1, 2], 'Frodo : deux sorts lançables, le troisième est un passif');
  egal(frodo.passifs.buffAtqDebutDeTour, 2, '… son passif pose le buff d’ATQ au début de chacun de ses tours, pour 2 tours');
  egal(frodo.sorts[1].barre.atbEnnemi, 40, '… son sort 2 baisse la barre de tous les ennemis de 40 %');
  egal(frodo.sorts[0].nocifs, [{ effet: 'defBreak', taux: 70, tours: 2 }], '… son sort 1 pose la baisse de DEF à 70 % une fois amélioré (50 % + 5 % + 15 %)');
  // Silver Tail (34911) : le jumeau de collaboration de Frodo, même passif sous un autre identifiant.
  egal(kit(34911).passifs.buffAtqDebutDeTour, 2, '… comme celui de Silver Tail, son jumeau de collaboration');
  const julie = kit(JULIE);
  // Les cinq Pierrettes éveillées : eau, feu, vent, lumière, ténèbres.
  egal([13911, 13912, 13913, 13914, 13915].map((id) => kit(id).sortAPleinsPv), [3, 3, 3, 3, 3], 'les cinq Pierrettes lancent leur sort 3 à 100 % de PV (règle donnée par l’utilisateur)');
  egal(frodo.sortAPleinsPv, null, '… pas Frodo');
  egal([13911, 13912, 13913, 13914, 13915].map((id) => kit(id).sorts[2].recharge), [4, 4, 3, 0, 3],
    'leurs sorts 3 : celui d’Eva n’a pas de recharge à 100 % de PV, où la simulation laisse l’équipe (lu dans le texte du jeu, sans relevé)');
  egal(julie.sorts.map((s) => s.recharge), [0, 3, 4], 'Julie : recharges des sorts améliorés au maximum (4 et 5 tours écrits, un de moins chacun)');
  egal(julie.sorts[2].zone, true, '… son sort 3 touche toute la vague');
  const luna = kit(LUNA);
  egal(luna.sorts[2].barre.atbSoi, 100, 'Luna : son sort 3 lui rend 100 % de barre');
  egal(kit(DEBORAH).passifs.amplifieBaisses, { pct: 30, pctBoss: 15 }, 'Deborah : les baisses reçues par les ennemis amplifiées de 30 %, 15 % sur le boss');
  egal(kit(DEBORAH).sorts[1].nocifs, [{ effet: 'defBreak', taux: 85, tours: 2 }],
    '… son sort 2 pose la baisse de DEF à 85 % pour 2 tours : les 3 tours de la donnée sont ceux du coup « GREAT », que la simulation ne joue pas');
  egal(kit(PRILEA).sorts[2].nocifs.map((n) => n.effet), ['defBreak', 'neutralise'], 'Prilea : son sort 3 pose la baisse de DEF et l’étourdissement');
  egal(kitDuCombat(null), { sorts: [], passifs: { buffAtqDebutDeTour: null, amplifieBaisses: null }, sortAPleinsPv: null }, 'sans fiche : aucun sort, aucun passif');

  titre('Donjon · kit — chaque identifiant curé existe dans le corpus');
  const connus = new Set<number>();
  for (const m of MONSTRES) for (const c of loadMonsterSkills(m.com2usId ?? null)?.competences ?? []) if (c.com2usId != null) connus.add(c.com2usId);
  const cures = Object.values(KIT_CURE).flatMap((table) => [...table]);
  ok(cures.length >= 11, `${cures.length} identifiants curés`);

  // Hanwul (23714) et Jaara (14515) : lus par le Calculateur de dégâts (reductionsSubies.ts).
  egal([kit(23714).sorts.map((s) => s.sansPassifsEnnemis), kit(14515).sorts.map((s) => s.sansPassifsEnnemis), frodo.sorts.some((s) => s.sansPassifsEnnemis)],
    [[false, false, true], [true, true], false],
    'une attaque qui n’active pas les passifs des ennemis est relevée : le sort 3 de Hanwul, tous ceux de Jaara par son passif, aucun de Frodo');
  // Karl (20005) : son sort 3, Piercing Dagger (10815), ignore les effets qui résistent à la mort.
  egal([kit(20005).passeLaSurvie(10815), kit(20005).passeLaSurvie(null), julie.passeLaSurvie(5511)], [true, false, false],
    'un coup qui ignore les effets de survie est relevé par la compétence qui le porte');
  egal(cures.filter((id) => !connus.has(id)), [], 'aucun identifiant curé inconnu des fiches de compétences');
}

export function testDonjonCombatRecharges() {
  titre('Donjon · combat — ordre de jeu et recharges');
  const d = donjonDeTest('geant-abysses-hard');
  const { equipe } = equipeDuBanc();
  const equipes = alliesPortes(equipe);
  egal(equipes.map(vitesseDeCombat), [265, 163, 252, 162, 217], 'vitesses de combat : la fiche, plus la tour de vitesse (15 % de la base)');
  const combat = simulerCombat({ allies: equipes, vagues: d.vagues, cibles: d.cibles }, null, { journal: true });
  const vague1 = combat.tours.filter((t) => t.vague === 0);
  egal(allies(vague1).slice(0, 5).map((t) => [t.allie, t.tick]), [['106', 6], ['108', 7], ['110', 8], ['107', 9], ['109', 10]],
    'les plus rapides jouent d’abord, un monstre par tick (7 % de la vitesse par tick)');
  ok(allies(vague1).every((t) => t.buffAtq), 'Frodo joue en premier : toute l’équipe frappe sous son buff d’ATQ');
  egal(allies(vague1).filter((t) => t.tour === 1 && (t.allie === '107' || t.allie === '109')).map((t) => [t.sort, t.raison]), [[3, 'pleinsPv'], [3, 'pleinsPv']],
    'Julie et Luna ouvrent au sort 3 (IA parfaite à 100 % de PV)');
  const luna = allies(vague1).filter((t) => t.allie === '109');
  egal([luna[0].tick, luna[1].tick, luna[1].sort], [10, 11, 2], 'Luna rejoue au tick suivant son sort 3 (100 % de barre), au sort disponible le plus haut');

  const golem = d.vagues[0][1];
  const julie = allieDe(equipes, equipe, JULIE);
  const seule = allies(simulerCombat(combatSur([julie], [[ennemiComme(golem, MANNEQUIN)]]), null, { journal: true }).tours);
  egal(seule.slice(0, 9).map((t) => t.sort), [3, 2, 1, 1, 3, 2, 1, 1, 3], 'une recharge de 4 tours : le sort 3 revient au 5e tour, puis au 9e');
  const deuxVagues = allies(simulerCombat(combatSur([julie], [[ennemiComme(golem, { pv: 1, vit: 1 })], [ennemiComme(golem, MANNEQUIN)]]), null, { journal: true }).tours);
  egal(deuxVagues.slice(0, 5).map((t) => [t.vague, t.tour, t.sort]), [[0, 1, 3], [1, 1, 2], [1, 2, 1], [1, 3, 3], [1, 4, 2]],
    'chaque vague nouvelle rend un tour de recharge (règle donnée par l’utilisateur) : le sort 3 revient au 3e tour de la vague suivante, pas au 4e');
  const impose = allies(simulerCombat(combatSur([julie], [[ennemiComme(golem, MANNEQUIN)]], { decisions: { [cleDuTour(0, '107', 1)]: { sort: 1 }, [cleDuTour(0, '107', 2)]: { sort: 3 } } }), null, { journal: true }).tours);
  egal(impose.slice(0, 2).map((t) => [t.sort, t.raison]), [[1, 'impose'], [3, 'impose']], 'un sort imposé passe avant l’IA parfaite');
  const enRecharge = allies(simulerCombat(combatSur([julie], [[ennemiComme(golem, MANNEQUIN)]], { decisions: { [cleDuTour(0, '107', 2)]: { sort: 3 } } }), null, { journal: true }).tours);
  egal(enRecharge[1].sort, 2, '… sauf s’il est en recharge : la décision est ignorée');
}

export function testDonjonCombatIaParfaite() {
  titre('Donjon · combat — un ennemi à 30 % de PV ou moins (règle donnée par l’utilisateur)');
  const d = donjonDeTest('geant-abysses-hard');
  const { equipe } = equipeDuBanc();
  const equipes = alliesPortes(equipe);
  const prilea = allieDe(equipes, equipe, PRILEA);
  const frodo = allieDe(equipes, equipe, FRODO);
  const golem = d.vagues[0][1];
  egal(SEUIL_IA_PARFAITE_PCT, 30, 'le seuil : 30 % de PV');
  // Prilea ouvre au sort 1 sur l'ennemi 2 ; Frodo joue derrière.
  const scene = (pv: number) => simulerCombat(
    combatSur([prilea, frodo], [[ennemiComme(golem, MANNEQUIN), ennemiComme(golem, { pv, vit: 1 })]], {
      vitesses: [300, 200], decisions: { [cleDuTour(0, prilea.id, 1)]: { sort: 1, cible: 1 } },
    }), null, { journal: true });
  const degats = allies(scene(1e9).tours)[0].cibles[0].degats;
  ok(degats > 0, `le sort 1 de Prilea inflige ${Math.round(degats)} dégâts à un golem`);
  const faible = allies(scene(degats / 0.8).tours);
  egal([faible[0].allie, faible[0].cibles[0].ennemi, Math.round((faible[0].cibles[0].pvApres / (degats / 0.8)) * 100)], [prilea.id, 1, 20], 'après Prilea, l’ennemi 2 est à 20 % de PV');
  egal([faible[1].allie, faible[1].sort, faible[1].raison], [frodo.id, 2, 'ennemiFaible'], 'Frodo lance alors son sort le plus haut : le 2, son sort 3 est un passif');
  const prileaSuivante = allies(simulerCombat(
    combatSur([frodo, prilea], [[ennemiComme(golem, MANNEQUIN), ennemiComme(golem, { pv: allies(scene(1e9).tours)[1].cibles[1].degats / 0.8, vit: 1 })]], { vitesses: [300, 200] }),
    null, { journal: true }).tours);
  egal([prileaSuivante[1].sort, prileaSuivante[1].raison, prileaSuivante[1].cibles.map((c) => c.ennemi)], [3, 'ennemiFaible', [1]],
    'derrière le sort 2 de Frodo, Prilea lance son sort 3 sur l’ennemi le plus entamé');
  const entier = allies(scene(degats / 0.5).tours);
  ok(entier[1].raison !== 'ennemiFaible', 'un ennemi à 50 % de PV ne déclenche rien');

  titre('Donjon · combat — la cible d’office d’une vague, dont la mort finit la vague (règle donnée par l’utilisateur)');
  const cible = ennemiComme(d.vagues[1][1], { pv: 1000, vit: 1 });
  const vague = [ennemiComme(golem, MANNEQUIN), cible, ennemiComme(golem, MANNEQUIN)];
  const visee = simulerCombat(combatSur([prilea], [vague], { cibles: [1] }), null, { journal: true });
  egal([visee.vagues[0].finie, allies(visee.tours).length, allies(visee.tours)[0].cibles.map((c) => c.ennemi)], [true, 1, [1]],
    'la mort de la cible finit la vague, ses voisins encore en vie');
  egal(simulerCombat(combatSur([prilea], [vague]), null).vagues[0].finie, false, 'sans cible d’office, la vague n’est finie qu’une fois tous les ennemis morts');

  titre('Donjon · combat — la cible de l’équipe, réglée par le joueur (règle donnée par l’utilisateur)');
  // Trois mannequins : chaque tour dit seulement qui il vise. Le sort 1 de Prilea ne vise qu’un ennemi.
  const mannequins = [ennemiComme(golem, MANNEQUIN), ennemiComme(d.vagues[1][1], MANNEQUIN), ennemiComme(golem, MANNEQUIN)];
  const tourUn = { [cleDuTour(0, prilea.id, 1)]: { sort: 1 } };
  const viseDe = (champs: Parameters<typeof combatSur>[2]) => allies(simulerCombat(combatSur([prilea], [mannequins], champs), null, { journal: true }).tours)[0].cibles.map((c) => c.ennemi);
  egal(viseDe({ cibles: [1], decisions: tourUn }), [1], 'sans réglage, l’équipe vise l’ennemi dont la mort finit la vague : le mini-boss');
  egal(viseDe({ cibles: [1], visees: [2], decisions: tourUn }), [2], 'le joueur désigne un autre ennemi : toute l’équipe le vise');
  egal(viseDe({ cibles: [1], visees: [null], decisions: tourUn }), viseDe({ decisions: tourUn }), '« IA » : la cible est celle d’une vague sans mini-boss');
  egal(viseDe({ visees: [2], decisions: tourUn }), [2], 'une cible d’équipe se règle aussi sur une vague sans mini-boss');
  egal(viseDe({ cibles: [1], visees: [2], decisions: { [cleDuTour(0, prilea.id, 1)]: { sort: 1, cible: 0 } } }), [0], 'une cible imposée à un tour passe avant celle de l’équipe');
  const autre = simulerCombat(combatSur([prilea], [[ennemiComme(golem, { pv: 1000, vit: 1 }), cible, ennemiComme(golem, MANNEQUIN)]], {
    cibles: [1], visees: [0], decisions: { [cleDuTour(0, prilea.id, 1)]: { sort: 1 }, [cleDuTour(0, prilea.id, 2)]: { sort: 1, cible: 1 } },
  }), null, { journal: true });
  const toursAutre = allies(autre.tours);
  egal([toursAutre.length, toursAutre[0].cibles.map((c) => [c.ennemi, c.tue]), toursAutre[1].cibles.map((c) => [c.ennemi, c.tue]), autre.vagues[0].finie], [2, [[0, true]], [[1, true]], true],
    'la cible de l’équipe morte, la vague continue : elle ne finit qu’à la mort du mini-boss');
}

export function testDonjonCombatPassifs() {
  titre('Donjon · combat — la réduction du golem sous 50 % de PV');
  const d = donjonDeTest('geant-abysses-hard');
  const { equipe } = equipeDuBanc();
  const equipes = alliesPortes(equipe);
  const golem = d.vagues[0][1];
  const cristal = d.vagues[0][0];
  const julie = allieDe(equipes, equipe, JULIE);
  const sort3 = julie.kit.sorts[2];
  egal([passifOppose(golem, sort3, 'water', 100), passifOppose(golem, sort3, 'water', 50), passifOppose(golem, sort3, 'water', 49.9)], [0, 0, 40], 'rien à 50 % de PV et au-dessus, −40 % en dessous');
  egal(passifOppose(cristal, sort3, 'water', 10), 0, 'un cristal n’a pas ce passif');
  // Le sort 3 de Julie frappe six fois : un golem dont les PV valent les dégâts du sort passe sous 50 % en cours de sort.
  const plein = allies(simulerCombat(combatSur([julie], [[ennemiComme(golem, MANNEQUIN)]]), null, { journal: true }).tours)[0].cibles[0];
  const entame = allies(simulerCombat(combatSur([julie], [[ennemiComme(golem, { pv: plein.degats, vit: 1 })]]), null, { journal: true }).tours)[0].cibles[0];
  ok(plein.coups > 1, `le sort 3 de Julie frappe ${plein.coups} fois`);
  ok(entame.degats < plein.degats && !entame.tue, 'les coups portés sous 50 % de PV sont réduits : des PV égaux aux dégâts du sort ne meurent pas');
  const sansPassif = allies(simulerCombat(combatSur([julie], [[ennemiComme(golem, { pv: plein.degats, vit: 1, passifsDeReduction: [] })]]), null, { journal: true }).tours)[0].cibles[0];
  ok(sansPassif.tue && sansPassif.degats >= plein.degats, 'le même ennemi sans son passif meurt');
  // Une attaque qui n'active pas les passifs des ennemis : le golem ne lui oppose pas sa réduction.
  const sansActiver = { ...sort3, sansPassifsEnnemis: true };
  egal(passifOppose(golem, sansActiver, 'water', 10), 0, 'une attaque qui n’active pas les passifs des ennemis ne se voit pas opposer la réduction');
  const julieSansActiver = { ...julie, kit: { ...julie.kit, sorts: julie.kit.sorts.map((s) => (s.slot === sort3.slot ? sansActiver : s)) } };
  const passe = allies(simulerCombat(combatSur([julieSansActiver], [[ennemiComme(golem, { pv: plein.degats, vit: 1 })]]), null, { journal: true }).tours)[0].cibles[0];
  ok(passe.tue && passe.degats > entame.degats, '… et le golem qu’elle entame meurt');

  titre('Donjon · combat — chaque coup sur les PV que la cible a avant lui');
  // Référence naïve : le sort relu coup après coup, chaque coup demandé au modèle avec les PV que les
  // précédents ont laissés, au jet le plus bas. Une cible sans passif, que le sort mène bas sans la tuer.
  // Le hasard retient la dernière issue de chaque choix : pour les coups critiques, celle où tous le sont.
  const toutCritique = { choisir: (poids: readonly number[]) => poids.length - 1 };
  const pleinCritique = allies(simulerCombat(combatSur([julie], [[ennemiComme(golem, { ...MANNEQUIN, passifsDeReduction: [] })]]), toutCritique, { journal: true }).tours)[0].cibles[0];
  const cible = ennemiComme(golem, { pv: pleinCritique.degats * 1.2, vit: 1, passifsDeReduction: [] });
  const joue = allies(simulerCombat(combatSur([julie], [[cible]]), toutCritique, { journal: true }).tours)[0].cibles[0];
  const critique = joue.critiques > 0;
  const contexte = contexteDegatsSansArtefacts(julie.modificateurs, sort3.profil!, julie.reglage, julie.element);
  const reglage = reglageDuCoup(julie, sort3, cible, AUCUN_EFFET, null, critique, 0);
  const pvAvant: number[] = [];
  const portes: number[] = [];
  let pv = cible.pv;
  for (let i = 0; i < joue.coups; i++) {
    pvAvant.push((pv / cible.pv) * 100);
    const coup = coupsDuCombattant(julie.combattant, { ...contexte, setup: reglage }, pvAvant)[i];
    portes.push(coup.degats * (1 - VARIANCE_DEGATS_PCT / 100));
    pv -= portes[i];
  }
  egal([joue.critiques, Math.round(joue.degats), Math.round(joue.pvApres)], [joue.coups, Math.round(portes.reduce((s, d) => s + d, 0)), Math.round(pv)],
    'tous les coups critiques : les dégâts du sort et les PV laissés sont ceux du sort relu coup après coup');
  ok(portes[portes.length - 1] > portes[0], `le build du banc lit les PV de la cible sur un coup critique : le dernier coup (${Math.round(portes[portes.length - 1])}) dépasse le premier (${Math.round(portes[0])})`);
  const creuseSeul = coupsDuCombattant(julie.combattant, { ...contexte, setup: reglage }).reduce((s, c) => s + c.degats, 0) * (1 - VARIANCE_DEGATS_PCT / 100);
  ok(Math.round(creuseSeul) !== Math.round(joue.degats), 'le modèle laissé creuser la cible seul, à son jet central, ne rend pas ces dégâts : la simulation ne s’y fie pas');

  titre('Donjon · combat — Deborah, la baisse de DEF et le boss');
  egal(amplificationDeLEquipe(equipes), { pct: 30, pctBoss: 15 }, 'l’équipe porte l’amplification de Deborah');
  egal(amplificationDeLEquipe(equipes.filter((a) => a.id !== '110')), null, 'sans elle, aucune');
  const prilea = allieDe(equipes, equipe, PRILEA);
  const sort = prilea.kit.sorts[0];
  const boss = d.vagues[3][0];
  const ampli = amplificationDeLEquipe(equipes);
  const surBoss = reglageDuCoup(prilea, sort, boss, { ...AUCUN_EFFET, defBreak: true }, ampli, false, 0);
  const surGolem = reglageDuCoup(prilea, sort, golem, { ...AUCUN_EFFET, defBreak: true }, ampli, false, 0);
  egal([surBoss.cibleBoss, surBoss.deborahActif, surGolem.cibleBoss, surGolem.deborahActif], [true, true, false, true], 'le réglage du coup dit quand la cible est le boss');
  egal([Number((1 - (1 - DEF_BREAK_FACTOR) * DEBORAH_AMPLIFY).toFixed(3)), Number((1 - (1 - DEF_BREAK_FACTOR) * DEBORAH_AMPLIFY_BOSS).toFixed(3))], [0.09, 0.195],
    'DEF restante sous la baisse amplifiée : 9 % sur un ennemi, 19,5 % sur le boss');
  egal(reglageDuCoup(prilea, sort, golem, AUCUN_EFFET, null, false, 0).deborahActif, false, 'sans Deborah dans l’équipe, rien n’est amplifié');
  egal([vitesseDeLEnnemi(golem, false, ampli), Math.round(vitesseDeLEnnemi(golem, true, null)), Math.round(vitesseDeLEnnemi(golem, true, ampli)), Math.round(vitesseDeLEnnemi(boss, true, ampli))],
    [119, 83, 73, 59], 'un ralentissement retire 30 % de vitesse, 39 % sous Deborah, 34,5 % au boss');
}

export function testDonjonCombatAleatoire() {
  titre('Donjon · combat — scénario figé et combats tirés');
  const d = donjonDeTest('geant-abysses-hard');
  const { equipe } = equipeDuBanc();
  const equipes = alliesPortes(equipe);
  const entree = { allies: equipes, vagues: d.vagues, cibles: d.cibles };
  const fige = simulerCombat(entree, null, { journal: true });
  egal(JSON.stringify(simulerCombat(entree, null, { journal: true })), JSON.stringify(fige), 'le scénario figé se rejoue à l’identique');
  ok(allies(fige.tours).every((t) => t.effets.every((e) => !e.pose)), 'figé : aucun effet nocif ne passe sans que le joueur le dise');
  ok(allies(fige.tours).every((t) => t.raison !== 'tirage'), '… et aucun sort n’est tiré');
  const golem = d.vagues[0][1];
  const prilea = allieDe(equipes, equipe, PRILEA);
  const pose = (effetsPoses: boolean) => allies(simulerCombat(
    combatSur([prilea], [[ennemiComme(golem, MANNEQUIN)]], { decisions: { [cleDuTour(0, prilea.id, 1)]: { sort: 1, effetsPoses }, [cleDuTour(0, prilea.id, 2)]: { sort: 1 } } }),
    null, { journal: true }).tours);
  const avec = pose(true);
  const sans = pose(false);
  egal([avec[0].effets.map((e) => [e.effet, e.pose]), avec[1].cibles[0].defBreak, sans[1].cibles[0].defBreak], [[['defBreak', true]], true, false],
    'un effet dit posé l’est, et le coup suivant frappe sous la baisse de DEF');
  egal(Math.round(avec[0].cibles[0].degats), Math.round(sans[0].cibles[0].degats), 'l’effet se pose après les dégâts du sort qui le porte');
  ok(avec[1].cibles[0].degats > sans[1].cibles[0].degats * 1.5, 'la baisse de DEF augmente les dégâts du coup suivant');

  const a = simulerCombat(entree, hasardTire(7), { journal: true });
  egal(JSON.stringify(simulerCombat(entree, hasardTire(7), { journal: true })), JSON.stringify(a), 'la même graine redonne le même combat');
  ok(JSON.stringify(simulerCombat(entree, hasardTire(8), { journal: true })) !== JSON.stringify(a), 'une autre graine, un autre combat');
  ok(allies(a.tours).some((t) => t.effets.some((e) => e.pose)), 'tiré : des effets nocifs passent');
  egal(simulerCombat(entree, hasardTire(7)).tours, [], 'sans journal, le déroulé n’est pas gardé');
  const parts = [0, 0, 0];
  const tire = hasardTire(3);
  for (let i = 0; i < 6000; i++) parts[tire.choisir([0.5, 0.3, 0.2])]++;
  ok(Math.abs(parts[0] / 6000 - 0.5) < 0.03 && Math.abs(parts[1] / 6000 - 0.3) < 0.03 && Math.abs(parts[2] / 6000 - 0.2) < 0.03,
    'le hasard qui tire rend chaque issue à la fréquence de sa probabilité');

  titre('Donjon · combat — rien ne passe d’une vague à la suivante, sauf les recharges (règle donnée par l’utilisateur)');
  const frodo = allieDe(equipes, equipe, FRODO);
  const julie = allieDe(equipes, equipe, JULIE);
  const sansPassif = { passifsDeReduction: [] };
  // Julie joue avant Frodo : sur un mannequin, son premier coup se lit sans buff, le deuxième sous le buff que Frodo pose à son tour.
  const lente = { allies: [frodo, julie], vitesses: [100, 200] };
  const repere = allies(simulerCombat(combatSur(lente.allies, [[ennemiComme(golem, { ...MANNEQUIN, ...sansPassif })]], { vitesses: lente.vitesses }), null, { journal: true }).tours);
  egal(repere.slice(0, 3).map((t) => [t.allie, t.buffAtq]), [[julie.id, false], [frodo.id, true], [julie.id, true]], 'le buff d’ATQ vient du tour de Frodo : Julie frappe d’abord sans lui, puis sous lui');
  // Première vague : Julie laisse 1 PV, Frodo pose son buff et tue. Deuxième vague : Julie rejoue la première.
  const deux = allies(simulerCombat(
    combatSur(lente.allies, [[ennemiComme(golem, { pv: repere[0].cibles[0].degats + 1, vit: 1, ...sansPassif })], [ennemiComme(golem, { ...MANNEQUIN, ...sansPassif })]], { vitesses: lente.vitesses }),
    null, { journal: true }).tours);
  egal(deux.slice(0, 5).map((t) => [t.vague, t.allie, t.buffAtq]), [[0, julie.id, false], [0, frodo.id, true], [1, julie.id, false], [1, frodo.id, true], [1, julie.id, true]],
    'le buff posé à la fin de la première vague est tombé au début de la suivante : il ne revient que parce que Frodo le repose');
  // À la mort du premier ennemi, Julie a 98 % de barre et Frodo 0 : gardées, Julie jouerait deux fois avant lui.
  egal(deux.filter((t) => t.vague === 1).slice(0, 3).map((t) => t.allie), [julie.id, frodo.id, julie.id],
    'les barres d’attaque repartent de zéro à chaque vague : la deuxième se joue dans l’ordre de la première (règle donnée par l’utilisateur)');

  titre('Donjon · combat — chance de pose et avantage d’élément');
  egal([chanceDePose(100, 50, 0), chanceDePose(100, 50, 85), chanceDePose(50, 15, 0), chanceDePose(100, 0, 100)], [0.5, 0.85, 0.425, 0.85],
    'la résistance moins la précision repousse l’effet, jamais moins de 15 %');
  egal([avantageElementaire('water', 'fire'), avantageElementaire('fire', 'water'), avantageElementaire('water', 'water'), avantageElementaire('light', 'dark'), avantageElementaire('water', 'unknown')],
    [1, -1, 0, 1, 0], 'l’eau bat le feu, le feu perd contre l’eau, lumière et ténèbres se battent');
}
