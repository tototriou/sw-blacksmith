// L'ordre de tour et le tick d'un membre de l'Optimizer
// (docs/02-app/optimizer/feat-ordre-et-tick.md).
//
// ⚠️ Ce qui casserait sans bruit : une égalité de vitesse jugée sans la place
// des monstres, un tick relu dans un contenu où il ne vaut pas la même vitesse,
// une plage de VIT de fiche décalée d'un point sous Rapidité.

import { egal, ok, titre } from './outils';
import { monterListesOptimizer } from './optimizer-lists-harness';
import { runeEx } from './equipes-enregistrees.test';
import type { Monster, RuneDetail } from '../src/types';
import type { ExclusionSelector, ExclusionSourceData, OptimizerListMember } from '../src/lib/optimizerExclusion';
import { exclusionSelectorKey } from '../src/lib/optimizerExclusion';
import type { EquipeOptimizer } from '../src/lib/optimizerMemberStorage';
import { restreindreZone, enveloppeZone, type ZoneMembre } from '../src/lib/contrainteSpeedTune';
import {
  bonusDeRunes, contenuDuTick, lireReglageTour, normaliserRangs, numeroterEquipe, placeQuiResout, placerAvant, plageDeFicheCommune, plageDuTick,
  plagesDuMembre, poserRang, poserTick, problemesAjoutes, problemesDeLEquipe, tickActif, tickMisDeCote, ticksProposes, type MembreTour,
} from '../src/lib/ordreEtTick';
import { autresAvecTicks, decalageCombat, membresEnPlace, rangsDuPlan, toursDeLaListe, tourDe, type EntreesTours } from '../src/lib/toursOptimizer';
import type { DonneesKit } from '../src/lib/speedTuneAuto';
import type { PlanSpeedTune } from '../src/lib/planSpeedTune';
import { exigenceDuTour } from '../src/lib/exigenceTour';
import type { BuildRequirement } from '../src/lib/runeBuildOptim';
import { textesTour } from '../src/components/outils/optimizer/textesTour';
import { fr } from '../src/i18n/fr';
import { combatSpeed } from '../src/lib/speed';
import { simuler, tickDeVitesse } from '../src/lib/speedTune';

const m = (cle: string, rang: number | null, tick: number | null, combat: number | null = null): MembreTour => ({ cle, rang, tick, combat });
const commune = (membres: MembreTour[], cle: string) => { const p = plagesDuMembre(membres, cle, 'siege').commune; return [p.min, p.max]; };

export function testOrdreEtTickPlages() {
  titre('Ordre et tick — plages de vitesse de combat');
  egal([4, 5, 6, 7].map((n) => { const p = plageDuTick(n, 'siege'); return [p.min, p.max]; }), [[358, 476], [286, 357], [239, 285], [205, 238]],
    'siège : exactement ce tick, 286 à 357 pour le tick 5');
  for (const contenu of ['siege', 'raid', 'rta'] as const) {
    const faux = ticksProposes(contenu).filter((n) => { const p = plageDuTick(n, contenu);
      return tickDeVitesse(p.min!, contenu) !== n || tickDeVitesse(p.max!, contenu) !== n || tickDeVitesse(p.min! - 1, contenu) !== n + 1 || tickDeVitesse(p.max! + 1, contenu) !== n - 1; });
    egal(faux, [], `${contenu} : les bornes de chaque tick proposé sont celles du moteur`);
  }
  egal(['guilde', 'arene', 'rta', 'donjon', 'raid', 'autre', undefined].map((c) => contenuDuTick(c as never)), ['siege', 'siege', 'rta', 'siege', 'raid', 'siege', 'siege'],
    '4,5 % pour le seul raid des mondes, 1,5 % en RTA, 7 % ailleurs');

  // Les deux cas donnés par l'utilisateur.
  egal(commune([m('A', 1, 5, 287), m('B', 2, 5)], 'B'), [286, 287], 'premier placé et premier à jouer à 287 : le second peut être à 287 ou 286');
  const inverse = [m('X', 2, 5), m('Y', 1, 5, 286)];
  egal([commune(inverse, 'X'), plagesDuMembre(inverse, 'X', 'siege').vide], [[286, 285], true], 'placé avant un premier à 286, le deuxième ne peut plus être au tick 5');
  egal(problemesDeLEquipe(inverse, 'siege'), [{ type: 'impossible', cle: 'X', tick: 5 }], 'et c’est dit');
  egal(placeQuiResout(inverse, problemesDeLEquipe(inverse, 'siege')[0], 'siege'), { cle: 'Y', avant: 'X' }, 'placer Y avant X suffit');
  egal(placerAvant(['X', 'Z', 'Y'], 'Y', 'X'), ['Y', 'X', 'Z'], 'placer un membre juste avant un autre');
  // Le moteur du speed tuning départage pareil.
  egal(simuler([{ id: 'X', camp: 'allie', combat: 286 }, { id: 'Y', camp: 'allie', combat: 286 }]).actions.slice(0, 2).map((a) => a.id), ['X', 'Y'], 'le moteur joue d’abord le premier placé, à vitesse égale');

  egal(['a', 'b', 'c'].map((c) => commune([m('a', 1, 5), m('b', 2, 5), m('c', 3, 5)], c)), [[286, 357], [286, 357], [286, 357]], 'trois au tick 5, placés dans l’ordre des rangs : aucun point à garder');
  egal(['a', 'b', 'c'].map((c) => commune([m('c', 3, 5), m('b', 2, 5), m('a', 1, 5)], c)), [[288, 357], [287, 356], [286, 355]], 'placés à l’inverse : 288, 287, 286 au minimum');
  egal([commune([m('a', 1, null), m('b', 2, null, 240)], 'a'), commune([m('b', 2, null, 240), m('a', 1, null)], 'a')], [[240, null], [241, null]], 'l’ordre seul : au moins la vitesse du suivant');
  egal(commune([m('a', 1, null), m('b', 2, null), m('c', 3, null, 200)].reverse(), 'a'), [202, null], 'un membre sans tick ni build garde sa place entre les deux');
  egal(commune([m('a', 1, 5, 260), m('b', 2, null)], 'b'), [null, 357], 'un build validé hors de son tick ne borne pas les autres : son tick, si');
  egal(commune([m('a', 1, null), m('b', 2, null, 290), m('c', 3, null, 300)], 'a'), [300, null], 'deux builds déjà dans le mauvais ordre : le plus rapide borne');
  egal(commune([m('a', null, 5), m('b', 1, 6, 250)], 'a'), [286, 357], 'un membre libre ne suit que son tick');
}

export function testOrdreEtTickProblemes() {
  titre('Ordre et tick — ce qui ne tient pas');
  const p = (membres: MembreTour[]) => problemesDeLEquipe(membres, 'siege');
  egal(p([m('a', 1, 6), m('b', 2, 5)]), [{ type: 'reglages', cle: 'a', autre: 'b', tick: 6, tickAutre: 5 }], 'le premier sur un tick plus lent : contradiction, dite une fois');
  egal(p([m('a', null, 5, 281), m('b', null, 6, 291)]), [
    { type: 'tick', cle: 'a', combat: 281, tick: 5, tickReel: 6, manque: 5 }, { type: 'tick', cle: 'b', combat: 291, tick: 6, tickReel: 5, manque: -6 }],
  'hors du tick, en dessous comme au-dessus');
  egal(p([m('a', 1, null, 284), m('b', 2, null, 291)]), [{ type: 'ordre', cle: 'a', autre: 'b', combat: 284, combatAutre: 291 }], 'le second est plus rapide');
  egal([p([m('a', 1, null, 291), m('b', 2, null, 291)]).length, p([m('b', 2, null, 291), m('a', 1, null, 291)]).length], [0, 1], 'à vitesse égale, la place décide');
  const egaux = [m('b', 2, null, 291), m('a', 1, null, 291)];
  egal(placeQuiResout(egaux, p(egaux)[0], 'siege'), { cle: 'a', avant: 'b' }, 'et la place le règle');
  const plusRapide = [m('b', 2, null, 292), m('a', 1, null, 291)];
  egal(placeQuiResout(plusRapide, p(plusRapide)[0], 'siege'), null, 'une vraie différence de vitesse ne se règle pas par la place');
  egal(p([m('a', 1, 5, 300), m('b', 2, 5), m('c', null, null, 120)]), [], 'réglages tenus : rien');
  egal(problemesAjoutes([m('a', 1, null), m('b', 2, null, 291)], 'a', 284, 'siege').map((x) => x.type), ['ordre'], 'valider un build qui casse l’ordre');
  egal(problemesAjoutes([m('a', 1, null), m('b', 2, null, 291), m('c', null, 5, 200)], 'a', 300, 'siege'), [], 'un défaut déjà là chez un autre n’est pas imputé au build validé');
  egal(problemesAjoutes([m('a', 1, 5), m('b', 2, 5)].reverse(), 'a', 286, 'siege').map((x) => [x.type, x.cle]), [['impossible', 'b']], 'un build qui ne laisse plus de vitesse au suivant');
}

const sel = (id: number): ExclusionSelector => ({ source: 'unowned', monsterId: String(id) });
const cle = (id: number) => exclusionSelectorKey(sel(id));
const membre = (id: number, tour?: OptimizerListMember['tour']): OptimizerListMember => ({ listId: 'l', selector: sel(id), ...(tour ? { tour } : {}) });
const equipe = (ids: number[], plus: Partial<EquipeOptimizer> = {}): EquipeOptimizer => ({ id: 'e', listId: 'l', members: ids.map(sel), lead: null, ...plus });
const rangs = (ms: OptimizerListMember[]) => ms.map((x) => x.tour?.rang ?? null);

export function testOrdreEtTickReglages() {
  titre('Ordre et tick — réglages d’un membre');
  egal([lireReglageTour({ rang: 2, tick: { n: 5, contenu: 'siege' } }), lireReglageTour({ rang: 0, tick: { n: 5, contenu: 'siege' } }), lireReglageTour({ rang: 1, tick: { n: 99, contenu: 'siege' } }),
    lireReglageTour({ tick: { n: 5, contenu: 'toString' } }), lireReglageTour(null), lireReglageTour('x')],
  [{ rang: 2, tick: { n: 5, contenu: 'siege' } }, { tick: { n: 5, contenu: 'siege' } }, { rang: 1 }, undefined, undefined, undefined], 'relecture : chaque champ malformé se perd seul');
  const tour = { tick: { n: 5, contenu: 'siege' as const } };
  egal([tickActif(tour, 'siege'), tickActif(tour, 'raid'), tickMisDeCote(tour, 'raid')], [5, null, tour.tick], 'un tick ne vaut que pour la taille de tick où il a été choisi');

  const e = equipe([1, 2, 3]);
  const depart = [membre(1, { rang: 1 }), membre(2, { rang: 2, ...tour }), membre(3), membre(4, tour)];
  egal(rangs(poserRang(depart, e, cle(2), 1)), [2, 1, null, null], 'un rang déjà pris s’échange');
  egal(rangs(poserRang(depart, e, cle(3), 1)), [null, 2, 1, null], 'pris par un membre libre : l’autre devient libre');
  egal(poserRang(depart, e, cle(1), null)[0], membre(1), 'libre : aucun champ vide ne reste');
  egal(rangs(numeroterEquipe(depart, e, [cle(3), cle(1), cle(2)])), [2, 3, 1, null], 'numéroter dans l’ordre donné');
  egal(rangs(numeroterEquipe(depart, e, [])), [null, null, null, null], 'retirer tous les rangs');
  egal(poserTick(depart, 'l', [cle(1), cle(3)], tour.tick).map((x) => x.tour?.tick?.n ?? null), [5, 5, 5, 5], 'un tick pour plusieurs membres');
  egal(poserTick(depart, 'l', [cle(4)], null)[3], membre(4), 'tick retiré');

  egal(normaliserRangs(depart, [e]) === depart, true, 'rien à resserrer : le même tableau');
  egal(rangs(normaliserRangs([membre(1, { rang: 1 }), membre(2, { rang: 3 }), membre(3, { rang: 2 })], [equipe([1, 2])])), [1, 2, null], 'un membre retiré de l’équipe perd son rang, les autres se resserrent');
  egal(rangs(normaliserRangs([membre(1, { rang: 1 }), membre(2, { rang: 1 })], [equipe([1, 2])])), [1, 2], 'deux rangs identiques se séparent');
  egal(normaliserRangs([membre(1, { rang: 1, ...tour })], []), [membre(1, tour)], 'hors équipe, le tick reste');
}

const monstre = (id: number, spd: number): Monster => ({ id, com2usId: 1000 + id, name: `M${id}`, element: 'fire', stars: 5, naturalStars: 5, secondAwaken: false, image: null,
  stats: { hp: 10000, attack: 700, defense: 600, speed: spd, critRate: 15, critDamage: 50, resistance: 15, accuracy: 0 }, leaderSkill: null }) as Monster;
const MONSTRES = [monstre(1, 101), monstre(2, 120), monstre(3, 103)];
const data: ExclusionSourceData = { box: [], rtaEntries: {}, siegeDefenseTeams: [], siegeOffenseTeams: [], monsterById: new Map(MONSTRES.map((x) => [String(x.id), x])) } as ExclusionSourceData;
const kits = (ids = [1, 2, 3], passifs: Record<number, unknown> = {}): DonneesKit => ({ kits: new Map(), sorts: new Map(ids.map((i) => [1000 + i, []])), passifs: new Map(ids.map((i) => [1000 + i, passifs[i] ?? []])) }) as unknown as DonneesKit;
// Six runes dont la VIT totale est `vit`, sans Rapidité.
const runes = (premier: number, vit: number): RuneDetail[] => [1, 2, 3, 4, 5, 6].map((s) => ({ ...runeEx(premier + s - 1, s), set: s <= 2 ? 'blade' : s <= 4 ? 'energy' : 'guard',
  main: s === 2 ? { code: 8, value: vit } : { code: 2, value: 10 }, subs: [] }));

function entrees(plus: Partial<EntreesTours> & { vit?: Record<number, number> } = {}): EntreesTours {
  const { vit = {}, ...reste } = plus;
  const parMembre = Object.entries(vit).map(([id, v]) => ({ id: Number(id), runes: runes(Number(id) * 10, v) }));
  return { listId: 'l', members: [membre(1, { rang: 1 }), membre(2, { rang: 2 }), membre(3)], teams: [equipe([1, 2, 3], { lead: { stat: 'Attack Speed', amount: 28, area: 'Guild', element: null } })],
    listContents: new Map([['l', 'guilde']]), validated: parMembre.map((x) => ({ listId: 'l', selector: sel(x.id), runeIds: x.runes.map((r) => r.id), artifactIds: [] })),
    memories: new Map(), data, runeById: new Map(parMembre.flatMap((x) => x.runes.map((r) => [r.id, r] as const))), artifactById: new Map(), donnees: kits(), affiche: null, ...reste };
}

export function testOrdreEtTickRecherche() {
  titre('Ordre et tick — ce que la recherche reçoit');
  const base = (minStats = {}, maxStats = {}) => ({ sets: ['violent'], minStats: { hp: 9000, ...minStats }, maxStats, mainStats: {}, lockedRunes: {} }) as unknown as BuildRequirement;
  const seul = (tick: number | null, plus: MembreTour[] = [], rang: number | null = null) => ({ plages: plagesDuMembre([m('x', rang, tick), ...plus], 'x', 'siege'), decalage: { sansSwift: 40, swift: 40 } });
  const spd = (r: ReturnType<typeof exigenceDuTour>) => (r.etat === 'prete' ? [r.requirement.minStats.spd ?? null, r.requirement.maxStats?.spd ?? null, r.minimumSaisi, r.conflit] : r.etat);
  const saisie = base({ spd: 100 });
  egal([exigenceDuTour(null, saisie, [false]).etat, exigenceDuTour(seul(null), saisie, [false]).etat], ['libre', 'libre'], 'aucun réglage : la saisie n’est pas touchée');
  egal([exigenceDuTour({ ...seul(5), decalage: null }, saisie, [false]).etat, exigenceDuTour(seul(5, [m('y', 2, null, 400)], 1), saisie, [false]).etat], ['kits', 'vide'], 'kit absent : attendre ; aucune vitesse : bloquer');
  egal(spd(exigenceDuTour(seul(5), saisie, [false])), [246, 317, null, null], 'une VIT min saisie sous le tick est mise de côté');
  egal(spd(exigenceDuTour(seul(5), base({ spd: 260 }, { spd: 300 }), [false])), [260, 300, 260, null], 'dans la plage, elle relève le minimum et le maximum saisi resserre');
  egal(spd(exigenceDuTour(seul(5), base({ spd: 330 }), [false])), [246, 317, null, null], 'au-dessus de la plage, elle ne compte pas');
  egal(spd(exigenceDuTour(seul(5), base({}, { spd: 200 }), [false]))[3], { type: 'max', saisi: 200, limite: 246 }, 'maximum saisi sous le tick : conflit dit');
  const second = seul(null, [m('y', 1, null, 290)], 2);
  egal([spd(exigenceDuTour(second, saisie, [false])), (spd(exigenceDuTour(second, base({ spd: 260 }), [false])) as unknown[])[3]],
    [[100, 249, null, null], { type: 'min', saisi: 260, limite: 249 }], 'l’ordre seul, joué après : le minimum reste saisi, trop haut il se signale');
  egal(spd(exigenceDuTour({ ...seul(5), decalage: { sansSwift: 40, swift: 41 } }, base(), [false, true])), [246, 316, null, null], 'Rapidité facultative : la plage tient dans les deux états');

  // Toute vitesse de combat porte le bonus de runes de SON monstre.
  const t = toursDeLaListe(entrees({ members: [membre(1, { rang: 1, tick: { n: 5, contenu: 'siege' } }), membre(2, { rang: 2 }), membre(3)], vit: { 1: 140, 2: 130 } }));
  const d = textesTour(fr, 'fr', t.groupes[0], t.contenu);
  const nue = [...t.groupes[0].problemes.map(d.phrase), ...t.groupes[0].membres.flatMap((x) => [d.etat(x, true).texte, ...d.raisons(x)])]
    .filter((p) => /\d{3}/.test(p.replace(/\d{3}( à \d{3})? \([+−]\d+( à [+−]\d+)?\)/g, '')));
  egal(nue, [], 'aucune vitesse de combat sans son bonus de runes');
  egal(d.etat(tourDe(t, cle(1))!.membre, true).texte, fr.optimizer.tour.court.tickBas(`${combatSpeed(101, 140, 28)} (+140)`, 286 - combatSpeed(101, 140, 28)!, 5), 'le défaut de tick avant celui d’ordre, avec le bonus exact du build');
}

export function testOrdreEtTickListe() {
  titre('Ordre et tick — une liste de l’Optimizer');
  const t = toursDeLaListe(entrees({ vit: { 1: 140, 2: 130 } }));
  const un = tourDe(t, cle(1))!.membre, deux = tourDe(t, cle(2))!.membre;
  egal([un.combat, deux.combat], [combatSpeed(101, 140, 28), combatSpeed(120, 130, 28)], 'la vitesse de combat de l’app : totem et lead de l’équipe compris');
  egal(t.groupes[0].problemes.map((p) => p.type), ['ordre'], 'le deuxième est plus rapide que le premier');
  egal(toursDeLaListe(entrees({ listContents: new Map([['l', 'arene']]) })).groupes[0].membres[0].lead, 0, 'un lead de guilde ne compte pas en arène');
  egal(tourDe(toursDeLaListe(entrees({ vit: { 1: 140 }, donnees: kits([2, 3]) })), cle(1))!.membre.combat, null, 'kit pas encore chargé : aucune vitesse annoncée');
  egal([toursDeLaListe(entrees({ donnees: kits([2, 3]) })).pret, toursDeLaListe(entrees({ donnees: kits([1, 2]) })).pret], [false, true], 'la recherche attend les kits des seuls membres réglés');

  // De la plage de combat à la VIT de fiche, dans les deux états de Rapidité.
  const faux: string[] = [];
  for (const spd of [95, 100, 101, 103, 111, 120]) for (const lead of [0, 19, 24, 28, 33]) {
    const d = decalageCombat({ monster: monstre(1, spd), lead }, kits())!;
    for (const swift of [false, true]) for (const p of [plageDuTick(5, 'siege'), plageDuTick(6, 'siege')]) {
      const f = plageDeFicheCommune(p, d, [swift]);
      const combat = (fiche: number) => combatSpeed(spd, fiche - spd, lead, swift)!;
      if (combat(f.min!) !== p.min || combat(f.max!) !== p.max) faux.push(`${spd}/${lead}/${swift}`);
    }
    const c = plageDeFicheCommune(plageDuTick(5, 'siege'), d, [false, true]);
    if ([c.min!, c.max!].some((f) => [false, true].some((s) => { const v = combatSpeed(spd, f - spd, lead, s)!; return v < 286 || v > 357; }))) faux.push(`${spd}/${lead} libre`);
  }
  egal(faux, [], 'la VIT de fiche demandée donne exactement la plage de combat, avec ou sans Rapidité');
  const d = decalageCombat({ monster: MONSTRES[1], lead: 28 }, kits())!;
  egal(bonusDeRunes(plageDeFicheCommune(plageDuTick(5, 'siege'), d, [false]), 120), { min: 114, max: 185 }, 'Kroa (120), lead 28 : le tick 5 demande +114 à +185 de runes');

  const rta = toursDeLaListe(entrees({ members: [membre(1, { tick: { n: 5, contenu: 'siege' } })], teams: [], listContents: new Map([['l', 'rta']]) }));
  egal([rta.contenu, tourDe(rta, cle(1))!.membre.tick, tourDe(rta, cle(1))!.membre.tickDeCote?.n], ['rta', null, 5], 'liste passée en RTA : le tick est mis de côté, pas traduit');
}

const ligne = (uid: string, id: number, runeSpeed: number, plus = {}) => ({ uid, camp: 'allie', monsterId: id, cumulsPassif: 0, lead: 28, atb: {}, speed: {}, runeSpeed, swift: false, sets: [], artefactBuff: 0, ...plus });
const plan = (lignes: unknown[], ordre: string[]): PlanSpeedTune => ({ version: 1, lignes, choix: { sort: {}, sort2: {}, cible: {}, atbChoisi: {} }, ordre, leads: { allie: null, ennemi: null }, origine: {}, referenceGains: {} }) as unknown as PlanSpeedTune;

export function testOrdreEtTickSpeedTune() {
  titre('Ordre et tick — cumulés avec le speed tune');
  const p = plan([ligne('u2', 2, 140), ligne('u3', 3, 137), ligne('u1', 1, 139), ligne('x', 9, 100, { camp: 'ennemi' })], ['u2', 'x', 'u2#2', 'u1', 'u3']);
  egal([...rangsDuPlan(p)], [['u2', 1], ['u1', 2], ['u3', 3]], 'les rangs du plan : le premier tour de chaque allié');
  const st = (attache: boolean) => ({ plan: p, membres: [1, 2, 3].map((i) => ({ uid: `u${i}`, selector: sel(i), attache: attache && i !== 3, repli: { vitesseMin: null, effet206: 0 } })) });
  egal(membresEnPlace(equipe([1, 2, 3], { speedTune: st(true) } as never)).map((s) => (s as { monsterId: string }).monsterId), ['2', '3', '1'], 'sous un plan, la place est celle de l’outil de speed tuning');
  const attache = toursDeLaListe(entrees({ teams: [equipe([1, 2, 3], { speedTune: st(true) } as never)] })).groupes[0];
  egal([attache.sousPlan, attache.membres.map((x) => x.rang), attache.regles.map((x) => x.rang)], [true, [1, null, 2], [null, null, null]], 'speed tune attaché : ses rangs se montrent, son verdict les juge seul ; un membre détaché est libre');
  egal(toursDeLaListe(entrees({ teams: [equipe([1, 2, 3], { speedTune: st(false) } as never)] })).groupes[0].membres.map((x) => x.rang), [2, null, 1], 'tous détachés : les rangs des membres reviennent');

  // Les autres lignes, ramenées à leur tick : 284 au plan, tick 5 voulu.
  const decalages = new Map(([['u1', 1], ['u2', 2], ['u3', 3]] as const).map(([u, i]) => { const x = MONSTRES[i - 1]; return [u, { base: x.stats.speed!, decalage: decalageCombat({ monster: x, lead: 28 }, kits())! }] as const; }));
  const combat = (u: 'u1' | 'u2' | 'u3', rune: number) => { const x = decalages.get(u)!; return x.base + rune + x.decalage.sansSwift; };
  const tick5 = plageDuTick(5, 'siege');
  egal([combat('u1', 139), combat('u2', 140), combat('u3', 137)], [284, 312, 285], 'le plan : 312, 285 et 284');
  const avec = autresAvecTicks(p, 'u2', new Map(), new Map([['u1', tick5], ['u3', tick5]]), decalages);
  egal((['u1', 'u3'] as const).map((u) => combat(u, avec.get(u)!.runeSpeed)), [286, 286], 'les deux remontent au tick 5 ; à égalité, u3 placé avant garde son avance');
  egal([...autresAvecTicks(p, 'u1', new Map(), new Map([['u1', tick5]]), decalages)], [], 'le tick du membre cherché ne change pas les autres');
  const build = { runeSpeed: 150, swift: false, artefactBuff: 0 };
  egal(autresAvecTicks(p, 'u2', new Map([['u1', build]]), new Map([['u1', tick5]]), decalages).get('u1'), build, 'un build validé reste ce qu’il est');

  const zone: ZoneMembre = { uid: 'u', base: 101, axeArtefact: false, parSwift: [{ swift: false, classes: [{ arteMin: 0, arteMax: 40, intervalles: [[230, 238], [240, 250], [260, 270]] }] }, { swift: true, classes: [{ arteMin: 0, arteMax: 40, intervalles: [[231, 251]] }] }] };
  const reste = restreindreZone(zone, (s) => (s ? { min: 243, max: 260 } : { min: 242, max: 259 }));
  egal(reste.parSwift.map((s) => s.classes[0].intervalles), [[[242, 250]], [[243, 251]]], 'la zone croise le tick, trous et états de Rapidité gardés');
  egal(enveloppeZone(restreindreZone(zone, () => ({ min: 300, max: null }))), null, 'aucune vitesse commune : zone vide');
}

export function testOrdreEtTickStockage() {
  titre('Ordre et tick — gardés avec la liste');
  const banc = monterListesOptimizer();
  let l = banc.render();
  const id = l.createList('Siège', 'guilde');
  l = banc.render();
  for (const i of [1, 2, 3]) l.addMember(id, sel(i), 1000 + i);
  l = banc.render();
  l.setTeams([{ id: 'e', listId: id, members: [sel(1), sel(2), sel(3)], lead: null }]);
  l = banc.render();
  l.reglerTours((ms) => numeroterEquipe(ms, l.teams[0], [cle(1), cle(2), cle(3)]));
  l = banc.render();
  egal(rangs(l.members), [1, 2, 3], 'les rangs s’écrivent');
  l.removeMember(id, sel(1));
  l = banc.render();
  egal(rangs(l.members), [1, 2], 'un membre retiré : les rangs se resserrent dans le même geste');
  l.reglerTours((ms) => poserTick(ms, id, [cle(2)], { n: 5, contenu: 'siege' }));
  l = banc.render();
  egal(rangs(monterListesOptimizer().render().members.filter((x) => x.listId === id)), [1, 2], 'relus après un rechargement');
  l.setTeams([]);
  l = banc.render();
  egal(l.members.map((x) => x.tour), [{ tick: { n: 5, contenu: 'siege' } }, undefined], 'équipe dissoute : plus de rang, le tick reste');
  ok(l.members.length === 2, 'les membres restent dans la liste');
}

export const verificationsOrdreEtTick: [string, () => void][] = [
  ['testOrdreEtTickPlages', testOrdreEtTickPlages],
  ['testOrdreEtTickProblemes', testOrdreEtTickProblemes],
  ['testOrdreEtTickReglages', testOrdreEtTickReglages],
  ['testOrdreEtTickRecherche', testOrdreEtTickRecherche],
  ['testOrdreEtTickListe', testOrdreEtTickListe],
  ['testOrdreEtTickSpeedTune', testOrdreEtTickSpeedTune],
  ['testOrdreEtTickStockage', testOrdreEtTickStockage],
];
