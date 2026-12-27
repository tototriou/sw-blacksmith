// Le calcul du Calculateur de dégâts (calculateurDegats.ts) : un monstre en frappe
// un autre, et le coup tue ou non.
//
// Ce qui serait GRAVE ET INVISIBLE :
//  - des dégâts qui ne seraient pas ceux de l'objectif « Dégâts réels » de
//    l'Optimizer pour le même monstre et le même adversaire (deux modèles) ;
//  - un défenseur dont les PV ou la DEF ne compteraient pas son lead, ses
//    auras ou son buff comme ceux de l'attaquant ;
//  - un import qui ne calculerait pas comme la saisie des mêmes nombres ;
//  - un bouclier compté deux fois, ou oublié dans le verdict.
//
// ⚠️ La valeur d'un set Shield (15 % des PV de base du porteur, tout
// additionné) est une HYPOTHÈSE en attente de confirmation, pas un relevé : le
// test qui la porte le dit dans son libellé.

import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DetailMonstre } from '../src/lib/monsterSkills';
import type { ArtifactDetail, BaseStats, GearSet, RelicDetail } from '../src/types';
import {
  ARTIFACT_DAMAGE_NEUTRE,
  AUCUNE_AURA_PROPRE,
  DEFAULT_DAMAGE_SETUP,
  artifactDamageProfile,
  computeTotalDamage,
  estPrisEnCharge,
  monsterDamageSkills,
  statsDeCombat,
  type DamageSetup,
  type SkillDamageProfile,
} from '../src/lib/damage';
import { contexteDegatsReels, contexteDegatsSansArtefacts, degatsDuContexte, modificateursDuMonstre } from '../src/lib/contexteDegats';
import {
  SHIELD_PCT_PV_BASE,
  bouclierDesSets,
  calculerAffrontement,
  combattantDeLaSaisie,
  combattantDuBuild,
  defenseurAuCombat,
  degatsDuCombattant,
  issueDuCoup,
  reglageContreLeDefenseur,
  saisieDuCombattant,
} from '../src/lib/calculateurDegats';
import { objectiveScore, type BuildCandidate } from '../src/lib/runeBuildOptim';
import { apportExclusive } from '../src/lib/relicExclusive';
import { RELIC_UNIQUE } from '../src/lib/effects';
import { computeStats } from '../src/lib/stats';
import { rune } from './relic-search.test';
import { egal, ok, titre } from './outils';

const racine = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const dossier = resolve(racine, 'public/data/skills');

function fiche(com2usId: number): DetailMonstre {
  return JSON.parse(readFileSync(resolve(dossier, `${com2usId}.json`), 'utf8'));
}

// Lushen (vent) frappe, Xing Zhe (vent) encaisse : leurs bases 6★ niveau 40.
const LUSHEN = 13413;
const BASE_LUSHEN: BaseStats = { hp: 9225, atk: 900, def: 461, spd: 103, cr: 15, cd: 50, res: 15, acc: 0 };
const BASE_XING_ZHE: BaseStats = { hp: 11700, atk: 703, def: 659, spd: 117, cr: 15, cd: 50, res: 15, acc: 0 };

// Une base ronde, pour les valeurs calculées à la main.
const BASE: BaseStats = { hp: 10000, atk: 700, def: 600, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 };

function artefact(id: number, subs: [number, number][]): ArtifactDetail {
  return { id, kind: 'element', element: 'wind', level: 15, rarity: 5, main: { code: 100, value: 0 }, subs: subs.map(([code, value]) => ({ code, value })) };
}

// Les deux propriétés uniques des tests, par leur type du jeu.
const CONQUETE_SELON_ATQ = 1;
const ORIGINE_SELON_DEF = 15;

function reliqueUnique(type: number, tranche: number, percent: number): RelicDetail {
  return { id: 1, upgrade: 6, main: { code: 100, value: 0 }, unique: { type, tranche, percent } };
}

function sortDe(com2usId: number, skillCom2usId: number): SkillDamageProfile {
  const sort = monsterDamageSkills(fiche(com2usId)).filter(estPrisEnCharge).find((s) => s.skillCom2usId === skillCom2usId);
  if (!sort) throw new Error(`sort ${skillCom2usId} introuvable sur ${com2usId}`);
  return sort;
}

export function testCalculateurCombattants() {
  titre('Calculateur — le combattant d’un build porte ses stats, ses sets d’aura et ses sets Shield');
  const runes = [
    rune(1, 1, [3, 160], [], 'shield'), rune(2, 2, [4, 63], [], 'shield'),
    rune(3, 3, [5, 160], [], 'shield'), rune(4, 4, [2, 63], [], 'shield'),
    rune(5, 5, [1, 2448], [], 'determination'), rune(6, 6, [6, 63], [], 'determination'),
  ];
  const gear: GearSet = {
    base: BASE,
    runes,
    artifacts: [artefact(11, [[218, 0.3], [300, 5]]), artefact(12, [[218, 0.2], [222, 6]])],
    relic: reliqueUnique(CONQUETE_SELON_ATQ, 500, 1),
  };
  const combattant = combattantDuBuild(gear, 'wind');
  egal(combattant.stats, computeStats(gear), 'ses stats sont celles de la fiche (`computeStats`)');
  egal(combattant.setsShield, 2, 'quatre runes Shield : deux sets');
  egal(combattant.propres, { ...AUCUNE_AURA_PROPRE, determination: 1 }, 'deux runes Determination : une aura propre');
  egal(
    combattantDuBuild({ ...gear, runes: [rune(1, 1, [3, 160], [], 'shield'), rune(2, 2, [4, 63], [], 'intangible')] }, 'wind').setsShield,
    1,
    'une rune Intangible complète un set Shield',
  );
  egal(combattantDuBuild({ base: BASE, runes: [], artifacts: [] }, null).setsShield, 0, 'aucune rune : aucun set Shield');

  titre('Calculateur — la saisie tirée d’un build calcule comme ce build');
  const saisie = saisieDuCombattant(combattant);
  egal(saisie.bonus.hp, combattant.stats.find((s) => s.key === 'hp')!.bonus, 'le « + » de PV saisi est le bonus de la fiche');
  egal(
    [...(saisie.lignesArtefacts ?? [])].sort((a, b) => a.code - b.code),
    [{ code: 218, value: 0.5 }, { code: 222, value: 6 }, { code: 300, value: 5 }],
    'les lignes d’artéfact sont cumulées par code (deux lignes 218 : une seule, sommée)',
  );
  egal(saisie.relique, gear.relic!.unique, 'la propriété unique de la relique est reprise');
  const resaisi = combattantDeLaSaisie(BASE, 'wind', saisie);
  egal(
    resaisi.stats.map((s) => [s.key, s.base, s.bonus, s.total]),
    combattant.stats.map((s) => [s.key, s.base, s.bonus, s.total]),
    'mêmes stats, base et bonus',
  );
  egal([resaisi.propres, resaisi.setsShield], [combattant.propres, combattant.setsShield], 'mêmes sets d’aura et de Shield');
  egal(artifactDamageProfile(resaisi.artefacts), artifactDamageProfile(combattant.artefacts), 'même apport des artéfacts au calcul');
  const contexte = contexteDegatsSansArtefacts(modificateursDuMonstre(fiche(LUSHEN)), sortDe(LUSHEN, 4703), DEFAULT_DAMAGE_SETUP, 'wind');
  const degatsBuild = degatsDuCombattant(combattant, contexte);
  ok(degatsBuild > 0, `le build frappe (${Math.round(degatsBuild)})`);
  const apportConquete = apportExclusive(gear.relic, combattant.stats, DEFAULT_DAMAGE_SETUP, combattant.propres, 'wind');
  ok(apportConquete.dmgPct > 0, `sa relique Conquête lui donne +${apportConquete.dmgPct} % de dégâts`);
  ok(degatsBuild > degatsDuCombattant({ ...combattant, relique: undefined }, contexte), 'sans cette relique, il frappe moins fort');
  egal(
    degatsBuild,
    objectiveScore(
      { stats: combattant.stats } as BuildCandidate,
      'degats_reels',
      combattant.propres,
      { ...contexte, artefacts: artifactDamageProfile(combattant.artefacts) },
      apportConquete,
    ),
    'ce sont les dégâts que l’Optimizer note pour ce build, relique comprise',
  );
  egal(degatsDuCombattant(resaisi, contexte), degatsBuild, 'mêmes dégâts en attaque, relique Conquête et artéfacts compris');
  const etat: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, defBuff: true, leaderSkill: { stat: 'HP', pct: 33 } };
  egal(defenseurAuCombat(resaisi, etat), defenseurAuCombat(combattant, etat), 'mêmes stats de combat en défense');

  titre('Calculateur — une saisie vide est le monstre nu');
  const nu = combattantDeLaSaisie(BASE, null, { bonus: {} });
  egal(nu.stats, computeStats({ base: BASE, runes: [], artifacts: [] }), 'les stats de base, sans bonus');
  egal([nu.propres, nu.setsShield, nu.artefacts, nu.relique], [AUCUNE_AURA_PROPRE, 0, [], undefined], 'ni set, ni artéfact, ni relique');
}

export function testCalculateurDefenseur() {
  titre('Calculateur — le défenseur est calculé comme un monstre : lead, invocateur, auras et buff');
  const defenseur = combattantDeLaSaisie(BASE, 'fire', { bonus: { hp: 8000, def: 400 }, setsAura: { determination: 1 } });
  // Contenu normal : +20 % de PV et de DEF de base. Lead PV 33 %, une aura
  // Determination portée (+8 % de DEF de base), dans un seul arrondi par stat.
  const etat: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, leaderSkill: { stat: 'HP', pct: 33 } };
  const sansBuff = defenseurAuCombat(defenseur, etat);
  egal(sansBuff.hp, 18000 + Math.ceil((10000 * (20 + 33)) / 100), 'PV : total + ⌈base × (invocateur 20 + lead 33) %⌉ = 23 300');
  egal(sansBuff.def, 1000 + Math.ceil((600 * (20 + 8)) / 100), 'DEF : total + ⌈base × (invocateur 20 + aura 8) %⌉ = 1 168');
  const avecBuff = defenseurAuCombat(defenseur, { ...etat, defBuff: true });
  egal(avecBuff.def, 1168 * 1.7, 'buff de DEF : +70 % du total au début du combat');
  egal(avecBuff.hp, sansBuff.hp, 'le buff de DEF ne touche pas les PV');
  egal(
    defenseurAuCombat(defenseur, { ...etat, setsAuraExternes: [{ set: 'determination', nombre: 2 }] }).def,
    1000 + Math.ceil((600 * (20 + 8 * 3)) / 100),
    'les auras Determination des alliés s’ajoutent à la sienne',
  );
  egal(
    defenseurAuCombat(defenseur, etat),
    statsDeCombat(defenseur.stats, etat, defenseur.propres, 'fire', ARTIFACT_DAMAGE_NEUTRE, {}),
    'ce sont les stats de combat du modèle des dégâts réels (`statsDeCombat`)',
  );

  titre('Calculateur — la propriété unique de la relique du défenseur lui donne ses points de PV');
  // Origine selon la DEF : +1 % des PV de base par tranche de 250 DEF au début du combat.
  egal([RELIC_UNIQUE[ORIGINE_SELON_DEF].groupe, RELIC_UNIQUE[ORIGINE_SELON_DEF].stat.court], ['origine', 'DEF'], 'le type 15 est Origine, compté sur la DEF');
  const avecOrigine = { ...defenseur, relique: reliqueUnique(ORIGINE_SELON_DEF, 250, 1) };
  const apport = apportExclusive(avecOrigine.relique, avecOrigine.stats, etat, avecOrigine.propres, 'fire');
  egal(apport.hp, (10000 * Math.floor(1168 / 250)) / 100, 'quatre tranches de 250 sur 1 168 DEF : +4 % des PV de base, soit 400');
  egal(defenseurAuCombat(avecOrigine, etat).hp, sansBuff.hp + 400, 'ces points entrent dans ses PV de combat');

  titre('Calculateur — le réglage de l’attaquant reçoit les totaux du défenseur');
  const reglage: DamageSetup = {
    ...DEFAULT_DAMAGE_SETUP,
    brand: true,
    adversaire: { lead: null, base: { hp: 1, atk: 1, def: 1, spd: 1 }, runes: { hp: 0, atk: 0, def: 0, spd: 0 } } as DamageSetup['adversaire'],
  };
  const oppose = { artefactsPct: 6, tenacitePct: 2, passifPct: 35, passif: null, passifIgnore: false, reductionPct: 43, critRecuPct: 8 };
  const contre = reglageContreLeDefenseur({ ...reglage, enemyReductionPct: 99, enemyCritDmgRecuPct: 99 }, defenseur, avecBuff, 60, oppose);
  egal(
    [contre.enemyHp, contre.enemyDef, contre.enemyAtk, contre.enemySpd, contre.enemyElement, contre.enemyHpPct],
    [avecBuff.hp, avecBuff.def, avecBuff.atk, avecBuff.spd, 'fire', 60],
    'PV, DEF, ATQ, VIT, élément et PV restants du défenseur',
  );
  egal(
    [contre.enemyReductionPct, contre.enemyCritDmgRecuPct],
    [43, 8],
    'ce que le défenseur oppose aux dégâts remplace ce que le réglage portait',
  );
  ok(contre.adversaire === undefined, 'la saisie en parties de l’adversaire est retirée : rien ne réécrit ces totaux');
  ok(contre.brand === true && contre.summonerSkills === reglage.summonerSkills, 'le reste du réglage est gardé');
  ok(reglage.enemyHp === DEFAULT_DAMAGE_SETUP.enemyHp && reglage.adversaire !== undefined, 'le réglage reçu n’est pas modifié');
}

export function testCalculateurParite() {
  titre('Calculateur — les dégâts sont la note « Dégâts réels » de l’Optimizer, sur tout le corpus');
  const stats = computeStats({
    base: { hp: 11000, atk: 800, def: 600, spd: 105, cr: 15, cd: 50, res: 15, acc: 0 },
    runes: [rune(1, 2, [4, 63]), rune(2, 4, [10, 80]), rune(3, 6, [4, 63]), rune(4, 1, [3, 160], [[8, 30], [9, 20]])],
    artifacts: [],
  });
  const reglages: DamageSetup[] = [
    DEFAULT_DAMAGE_SETUP,
    { ...DEFAULT_DAMAGE_SETUP, critMode: 'normal', enemyElement: 'fire', enemySpd: 90, enemyDef: 2400, atkBuff: true, defBreak: true, brand: true },
  ];
  const artefacts = { ...ARTIFACT_DAMAGE_NEUTRE, brutPctAtk: 0.3, cdPointsMonoCible: 4 };
  const propres = { ...AUCUNE_AURA_PROPRE, fight: 1 };
  const ecarts: string[] = [];
  let notes = 0;
  let positives = 0;
  for (const fichier of readdirSync(dossier).filter((f) => f.endsWith('.json'))) {
    const detail = JSON.parse(readFileSync(resolve(dossier, fichier), 'utf8')) as DetailMonstre;
    const monstre = modificateursDuMonstre(detail);
    for (const sort of monsterDamageSkills(detail).filter(estPrisEnCharge)) {
      for (const reglage of reglages) {
        const contexte = contexteDegatsReels(monstre, sort, reglage, 'wind', artefacts);
        const apport = { dmgPct: 6, reductionPct: 0, hp: 0, atk: 0, def: 0 };
        const attendu = objectiveScore({ stats } as BuildCandidate, 'degats_reels', propres, contexte, apport);
        const recu = degatsDuContexte(contexte, stats, propres, apport.dmgPct);
        notes++;
        if (recu > 0) positives++;
        if (recu !== attendu) ecarts.push(`${fichier} ${sort.nom} : ${recu} ≠ ${attendu}`);
      }
    }
  }
  ok(notes > 4000 && positives > notes / 2, `${notes} notes comparées, dont ${positives} non nulles`);
  egal(ecarts.slice(0, 5), [], 'aucun écart avec `objectiveScore`');
}

export function testCalculateurBoucliers() {
  titre('Calculateur — set Shield : HYPOTHÈSE, 15 % des PV de base du porteur par set, tout additionné');
  egal(SHIELD_PCT_PV_BASE, 15, 'la part des PV de base est celle du libellé du jeu, « Bouclier 3 tours (15% PV) »');
  egal(bouclierDesSets([{ pvBase: 10000, sets: 1 }]), 1500, 'un set sur 10 000 PV de base : 1 500');
  egal(bouclierDesSets([{ pvBase: 10000, sets: 3 }]), 4500, 'trois sets sur le même porteur : 4 500');
  egal(bouclierDesSets([{ pvBase: 10000, sets: 1 }, { pvBase: 12000, sets: 2 }]), 1500 + 3600, 'deux porteurs : leurs boucliers s’additionnent');
  egal(bouclierDesSets([{ pvBase: 10000, sets: 0 }]), 0, 'aucun set : aucun bouclier');
  egal(bouclierDesSets([]), 0, 'aucun porteur : aucun bouclier');

  titre('Calculateur — le bouclier encaisse d’abord, et le coup tue quand le reste atteint les PV');
  egal(issueDuCoup(1000, 5000, 1500), { degats: 1000, bouclierAbsorbe: 1000, pvPerdus: 0, pvRestants: 5000, tue: false }, 'sous le bouclier : aucun PV perdu');
  egal(issueDuCoup(4000, 5000, 1500), { degats: 4000, bouclierAbsorbe: 1500, pvPerdus: 2500, pvRestants: 2500, tue: false }, 'au-delà du bouclier : le reste entame les PV');
  egal(issueDuCoup(6499, 5000, 1500).tue, false, 'un point sous PV + bouclier : ne tue pas');
  egal(issueDuCoup(6500, 5000, 1500), { degats: 6500, bouclierAbsorbe: 1500, pvPerdus: 5000, pvRestants: 0, tue: true }, 'exactement PV + bouclier : tue');
  egal(issueDuCoup(9000, 5000, 1500), { degats: 9000, bouclierAbsorbe: 1500, pvPerdus: 5000, pvRestants: 0, tue: true }, 'au-delà : les PV perdus s’arrêtent aux PV actuels');
  egal(issueDuCoup(5000, 5000, 0).tue, true, 'sans bouclier, des dégâts égaux aux PV tuent');
  egal(issueDuCoup(-50, 5000, 0), { degats: 0, bouclierAbsorbe: 0, pvPerdus: 0, pvRestants: 5000, tue: false }, 'des dégâts négatifs ne soignent pas');
}

export function testCalculateurAffrontement() {
  titre('Calculateur — Lushen (Flying Cards) sur Xing Zhe : le calcul de bout en bout');
  const attaquant = combattantDeLaSaisie(BASE_LUSHEN, 'wind', { bonus: { atk: 1700, spd: 60, cr: 70, cd: 120 } });
  const defenseur = combattantDeLaSaisie(BASE_XING_ZHE, 'wind', { bonus: { hp: 9000, def: 500 }, setsShield: 1 });
  const sort = sortDe(LUSHEN, 4703);
  const reglageAttaquant: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, atkBuff: true };
  const contexte = contexteDegatsSansArtefacts(modificateursDuMonstre(fiche(LUSHEN)), sort, reglageAttaquant, 'wind');
  const etatDefenseur: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, leaderSkill: { stat: 'Defense', pct: 25 } };
  const resultat = calculerAffrontement(attaquant, contexte, defenseur, { reglage: etatDefenseur, pvRestantsPct: 100 });

  const pvAttendus = 20700 + Math.ceil((11700 * 20) / 100);
  const defAttendue = 1159 + Math.ceil((659 * (20 + 25)) / 100);
  egal([resultat.pvMax, resultat.pvActuels], [pvAttendus, pvAttendus], 'PV du défenseur : total + invocateur, à 100 %');
  egal(resultat.defenseur.def, defAttendue, 'DEF du défenseur : total + ⌈base × (invocateur 20 + lead 25) %⌉');
  egal(resultat.bouclier, (11700 * 15) / 100, 'son set Shield : 15 % de ses PV de base');

  // Les mêmes dégâts par l'appel direct au modèle, adversaire tapé à la main.
  const aLaMain = (critMode: DamageSetup['critMode']) =>
    computeTotalDamage(
      sort,
      contexte.passifs,
      attaquant.stats,
      { ...reglageAttaquant, critMode, enemyHp: pvAttendus, enemyDef: defAttendue, enemyAtk: resultat.defenseur.atk, enemySpd: resultat.defenseur.spd, enemyElement: 'wind', enemyHpPct: 100 },
      attaquant.propres,
      'wind',
      ARTIFACT_DAMAGE_NEUTRE,
      contexte.critSiPlusRapide,
      contexte.bonusDegatsSelonVit,
      contexte.bonusDegatsStack,
      contexte.monsterWide,
      contexte.bonusDegatsConditionnel,
      contexte.bonusDegatsSelonCr,
      contexte.bonusDegatsSelonDef,
      contexte.bonusSiAtqSeuil,
    );
  egal(resultat.normal.degats, aLaMain('normal'), 'coup normal : les dégâts réels du modèle contre ces totaux');
  egal(resultat.critique.degats, aLaMain('crit'), 'coup critique : de même');
  ok(resultat.critique.degats > resultat.normal.degats && resultat.normal.degats > 0, 'le critique frappe plus fort que le coup normal');
  egal(resultat.normal.bouclierAbsorbe, Math.min(resultat.normal.degats, resultat.bouclier), 'le bouclier encaisse d’abord');
  egal(resultat.normal.tue, false, 'un Flying Cards ne tue pas un Xing Zhe à 22 000 PV');

  titre('Calculateur — ce que change l’état du défenseur');
  const plusDeDef = calculerAffrontement(attaquant, contexte, defenseur, { reglage: { ...etatDefenseur, defBuff: true }, pvRestantsPct: 100 });
  ok(plusDeDef.critique.degats < resultat.critique.degats, 'son buff de DEF réduit les dégâts');
  const entame = calculerAffrontement(attaquant, contexte, defenseur, { reglage: etatDefenseur, pvRestantsPct: 40 });
  egal(entame.pvActuels, (pvAttendus * 40) / 100, 'à 40 % de PV restants, ses PV actuels');
  egal(entame.pvMax, pvAttendus, 'ses PV max ne changent pas');
  const allies = calculerAffrontement(attaquant, contexte, defenseur, {
    reglage: etatDefenseur, pvRestantsPct: 100, alliesShield: [{ pvBase: 10000, sets: 2 }], bouclierEnPlus: 700,
  });
  egal(allies.bouclier, 1755 + 3000 + 700, 'les sets Shield d’un allié et un bouclier de sort s’ajoutent au sien');

  titre('Calculateur — le verdict bascule au seuil');
  // Les PV restants juste au-dessus, puis juste au-dessous, de ce que le coup
  // critique laisse passer derrière le bouclier.
  const passe = resultat.critique.degats - resultat.bouclier;
  ok(passe > 0, 'le critique traverse le bouclier');
  const pctQuiTue = Math.floor((passe / pvAttendus) * 100);
  const tue = calculerAffrontement(attaquant, contexte, defenseur, { reglage: etatDefenseur, pvRestantsPct: pctQuiTue });
  const survit = calculerAffrontement(attaquant, contexte, defenseur, { reglage: etatDefenseur, pvRestantsPct: pctQuiTue + 2 });
  ok(tue.critique.tue && tue.critique.pvRestants === 0, `à ${pctQuiTue} % de PV restants, le critique tue`);
  ok(!survit.critique.tue && survit.critique.pvRestants > 0, `à ${pctQuiTue + 2} %, il ne tue pas`);
  ok(!tue.normal.tue, 'le coup normal, lui, ne tue pas');
  egal(calculerAffrontement(attaquant, contexte, defenseur, { reglage: etatDefenseur, pvRestantsPct: 250 }).pvActuels, pvAttendus, 'des PV restants au-delà de 100 % sont ramenés à 100 %');
}
