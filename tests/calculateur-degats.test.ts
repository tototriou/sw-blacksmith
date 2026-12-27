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
// ⚠️ La valeur d'un set Shield (15 % des PV de base du porteur) est une règle
// donnée par l'utilisateur, et l'addition de plusieurs sets une HYPOTHÈSE :
// ni l'une ni l'autre n'est un relevé, et le test qui les porte le dit dans
// ses libellés.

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
import {
  contexteDegatsReels,
  contexteDegatsSansArtefacts,
  coupsDuContexte,
  degatsDuContexte,
  modificateursDuMonstre,
  type CoupPorte,
} from '../src/lib/contexteDegats';
import {
  SHIELD_PCT_PV_BASE,
  bouclierDesSets,
  calculerAffrontement,
  combattantDeLaSaisie,
  combattantDuBuild,
  defenseurAuCombat,
  degatsDuCombattant,
  encaisser,
  issueDuCoup,
  reglageContreLeDefenseur,
  saisieDuCombattant,
  type DefenseOpposee,
  type Encaissement,
  type PartDuPassif,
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
// Flying Cards (S1) : une carte. Amputation Magic (S3) : trois cartes, qui ignorent la DEF.
const FLYING_CARDS = 4703;
const AMPUTATION_MAGIC = 4713;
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
  const oppose: DefenseOpposee = {
    artefactsPct: 6, tenacitePct: 2, passifPct: 35, passif: null, parLAllie: false, reductionPct: 43, critRecuPct: 8,
    haussePct: 0, hausses: [], facteurRenvoi: 1, facteurCritique: 1, passifCritique: null,
  };
  const contre = reglageContreLeDefenseur(
    { ...reglage, critMode: 'crit', enemyReductionPct: 99, enemyCritDmgRecuPct: 99, enemyReductionFacteur: 0.1, enemyDmgRecuEnPlusPct: 99 },
    defenseur, avecBuff, 60, oppose,
  );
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
  egal(
    [contre.critMode, reglageContreLeDefenseur(reglage, defenseur, avecBuff, 60, oppose, true).critMode],
    ['normal', 'crit'],
    'le mode de critique est celui du coup demandé, pas celui que le réglage portait',
  );
  ok(!('enemyReductionFacteur' in contre) || contre.enemyReductionFacteur === undefined, 'sans facteur : le champ multiplicatif est retiré, pas laissé à ce que le réglage portait');
  egal(contre.enemyDmgRecuEnPlusPct, undefined, 'sans passif qui augmente les dégâts reçus : ce champ aussi est retiré');
  egal(
    reglageContreLeDefenseur(reglage, defenseur, avecBuff, 60, { ...oppose, haussePct: 15, hausses: [{ skillCom2usId: 6664, nom: 'Knighthood', pct: 15 }] })
      .enemyDmgRecuEnPlusPct,
    15,
    'un passif qui augmente les dégâts reçus : écrit dans le réglage, à part de la réduction',
  );

  titre('Calculateur — les réductions multiplicatives du défenseur : le réglage ne porte que le Renvoi de dégâts, le facteur du coup critique se pose à l’encaissement');
  const multiplie = { ...oppose, facteurRenvoi: 0.7, facteurCritique: 0.5 };
  const facteur = (critique: boolean) => reglageContreLeDefenseur(reglage, defenseur, avecBuff, 60, multiplie, critique).enemyReductionFacteur;
  egal(facteur(false), 0.7, 'mode normal : le Renvoi de dégâts, × 0,7');
  egal(facteur(true), 0.7, 'mode critique : le Renvoi de dégâts seul aussi (le mode ne dit pas quels coups sont critiques)');
  egal(
    reglageContreLeDefenseur(reglage, defenseur, avecBuff, 60, { ...oppose, facteurCritique: 0.5 }, true).enemyReductionFacteur,
    undefined,
    'sans Renvoi de dégâts : aucun facteur, même en mode critique',
  );
}

const SANS_PASSIF: PartDuPassif = { passifPct: 0, passif: null, parLAllie: false };

// Des coups aux dégâts fixés, tous critiques ou aucun.
const portes = (degats: number[], critique = false): CoupPorte[] => degats.map((d) => ({ degats: d, critique, skillCom2usId: null }));

// Un sort aux coups fixés, sur 10 000 PV max, sans passif ni protection.
function encaissement(coups: number[], extra: Partial<Encaissement> = {}): Encaissement {
  return {
    pvMax: 10000, pvActuels: 10000, bouclier: 0,
    coups: () => portes(coups), passif: () => SANS_PASSIF, facteurCritique: 1, plafondParCoup: null, coupMortelAnnule: false,
    ...extra,
  };
}

export function testCalculateurEncaissement() {
  titre('Calculateur — le défenseur encaisse le sort coup après coup : bouclier d’abord, jusqu’au dernier coup');
  const trois = encaisser(encaissement([2000, 2000, 2000], { bouclier: 2500 }));
  egal(
    trois.coups.map((c) => [c.degats, c.bouclierAbsorbe, c.pvPerdus]),
    [[2000, 2000, 0], [2000, 500, 1500], [2000, 0, 2000]],
    'trois coups de 2 000 sur un bouclier de 2 500 : le bouclier prend le premier et le début du second',
  );
  egal(
    { degats: trois.degats, bouclierAbsorbe: trois.bouclierAbsorbe, pvPerdus: trois.pvPerdus, pvRestants: trois.pvRestants, tue: trois.tue },
    { degats: 6000, bouclierAbsorbe: 2500, pvPerdus: 3500, pvRestants: 6500, tue: false },
    'le sort est la somme de ses coups',
  );
  const unSeul = encaisser(encaissement([6500], { pvActuels: 5000, bouclier: 1500 }));
  egal(
    { degats: unSeul.degats, bouclierAbsorbe: unSeul.bouclierAbsorbe, pvPerdus: unSeul.pvPerdus, pvRestants: unSeul.pvRestants, tue: unSeul.tue },
    issueDuCoup(6500, 5000, 1500),
    'un sort d’un seul coup : l’issue de ce coup',
  );
  const auDela = encaisser(encaissement([6000, 6000, 6000]));
  egal([auDela.degats, auDela.pvPerdus, auDela.tue], [18000, 10000, true], 'le défenseur tombe au second coup : les dégâts restent ceux du sort entier');
  egal(auDela.coups[2].pvPerdus, 0, '… le troisième coup ne retire plus de PV');
  egal(encaisser(encaissement([-50, 100])).degats, 100, 'un coup négatif ne soigne pas');
  egal(encaisser(encaissement([1000, 1000]), 1.028).degats, 2056, 'le facteur de variance porte tous les coups au même tirage');
  egal(encaisser(encaissement([1000, 1000, 1000]), (rang) => (rang < 2 ? 0.972 : 1.028)).coups.map((c) => c.degats), [972, 972, 1028],
    '… ou chaque coup au sien, selon son rang');

  titre('Calculateur — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : la réduction qui suit les PV se recalcule avant chaque coup');
  const suitLesPv: Partial<Encaissement> = {
    coups: (passifPct) => portes([3000, 3000].map((d) => d * (1 - passifPct / 100))),
    passif: (pvRestantsPct) => ({ ...SANS_PASSIF, passifPct: (30 * pvRestantsPct) / 100 }),
  };
  const byungchul = encaisser(encaissement([], suitLesPv));
  egal(byungchul.coups.map((c) => c.passifPct), [30, 23.7], '30 % à pleins PV, puis 23,7 % une fois tombé à 79 % de ses PV');
  ok(Math.abs(byungchul.coups[0].degats - 2100) < 1e-9 && Math.abs(byungchul.coups[1].degats - 3000 * 0.763) < 1e-9, 'le premier coup perd 30 %, le second 23,7 %');
  const entame = encaisser(encaissement([], { ...suitLesPv, pvActuels: 5000 }));
  egal(entame.coups[0].passifPct, 15, 'à la moitié de ses PV avant le sort : 15 % au premier coup');

  titre('Calculateur — RÈGLE DONNÉE PAR L’UTILISATEUR pour Kuhn, Kugo et Jin Kazama Eau (HYPOTHÈSE pour Allen) : un seuil de PV franchi au milieu du sort compte pour les coups suivants');
  const seuil = encaisser(encaissement([], {
    coups: (passifPct) => portes([3000, 3000, 3000].map((d) => d * (1 - passifPct / 100))),
    passif: (pvRestantsPct) => ({ ...SANS_PASSIF, passifPct: pvRestantsPct < 50 ? 40 : 0 }),
  }));
  egal(seuil.coups.map((c) => [c.passifPct, c.degats]), [[0, 3000], [0, 3000], [40, 1800]], 'à 100 % puis 70 % de PV : rien ; à 40 % : 40 % retirés au troisième coup');

  titre('Calculateur — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : le plafond par coup borne le coup entier, avant le bouclier');
  const plafonne = encaisser(encaissement([5000, 1000, 2500], { plafondParCoup: 2000 }));
  egal(plafonne.coups.map((c) => [c.degats, c.plafonne]), [[2000, true], [1000, false], [2000, true]], 'deux coups butent sur 2 000, le troisième passe sous le plafond');
  egal(plafonne.degats, 5000, 'le sort porte la somme des coups plafonnés');
  const plafondEtBouclier = encaisser(encaissement([5000], { plafondParCoup: 2000, bouclier: 500 }));
  egal([plafondEtBouclier.bouclierAbsorbe, plafondEtBouclier.pvPerdus], [500, 1500], 'le coup est plafonné à 2 000, puis le bouclier en prend 500');
  egal(encaisser(encaissement([2000], { plafondParCoup: 2000 })).coups[0].plafonne, false, 'un coup égal au plafond ne bute pas');

  titre('Calculateur — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : le premier coup qui devait tuer est annulé, un coup suivant peut tuer');
  const annule = encaisser(encaissement([4000, 7000, 3000], { coupMortelAnnule: true }));
  egal(annule.coups.map((c) => [c.degats, c.annule]), [[4000, false], [0, true], [3000, false]], 'le second coup devait tuer : il ne porte rien, le troisième frappe');
  egal([annule.degats, annule.pvRestants, annule.tue], [7000, 3000, false], 'le défenseur survit avec 3 000 PV');
  const tueQuandMeme = encaisser(encaissement([4000, 7000, 7000], { coupMortelAnnule: true }));
  egal(tueQuandMeme.coups.map((c) => c.annule), [false, true, false], 'une seule annulation par sort');
  egal(tueQuandMeme.tue, true, 'un coup de plus qui peut le tuer le tue');
  const unCoupMortel = encaisser(encaissement([12000], { coupMortelAnnule: true }));
  egal([unCoupMortel.degats, unCoupMortel.tue, unCoupMortel.coups[0].annule], [0, false, true], 'un sort d’un seul coup mortel : annulé, le défenseur survit');
  egal(encaisser(encaissement([12000])).tue, true, 'sans ce passif : le même coup tue');
  const bouclierIntact = encaisser(encaissement([12000, 500], { coupMortelAnnule: true, bouclier: 1000 }));
  egal(
    [bouclierIntact.coups[0].bouclierAbsorbe, bouclierIntact.coups[1].bouclierAbsorbe, bouclierIntact.pvPerdus],
    [0, 500, 0],
    'RÈGLE DONNÉE PAR L’UTILISATEUR : le coup annulé ne consomme pas le bouclier, qui prend le coup suivant',
  );
  egal(encaisser(encaissement([3000], { coupMortelAnnule: true, pvActuels: 0 })).coups[0].annule, false, 'un défenseur déjà à 0 PV : rien à annuler');
  const plafondPuisAnnulation = encaisser(encaissement([20000, 20000], { coupMortelAnnule: true, plafondParCoup: 6000 }));
  egal(plafondPuisAnnulation.coups.map((c) => [c.degats, c.annule]), [[6000, false], [0, true]], 'le plafond passe avant : c’est le coup plafonné qui tue ou non');

  titre('Calculateur — chaque coup est calculé sur les PV que le défenseur a VRAIMENT avant lui, bouclier, plafond et coup annulé compris');
  // Un sort de trois coups dont chacun porte `parPoint` dégâts par % de PV qu'il reste à la cible.
  const suites: number[][] = [];
  const litLesPv = (parPoint: number): Partial<Encaissement> => ({
    coups: (_passifPct, pvAvant) => {
      suites.push([...pvAvant]);
      return portes([0, 1, 2].map((i) => parPoint * pvAvant[Math.min(i, pvAvant.length - 1)]!));
    },
  });
  const sousBouclier = encaisser(encaissement([], { ...litLesPv(20), bouclier: 3000 }));
  egal(suites, [[100], [100, 100], [100, 100, 90], [100, 100, 90, 72]], 'le sort est relu avant chaque coup, avec les PV connus jusqu’à lui');
  egal(
    sousBouclier.coups.map((c) => [c.degats, c.bouclierAbsorbe, c.pvPerdus]),
    [[2000, 2000, 0], [2000, 1000, 1000], [1800, 0, 1800]],
    'sous un bouclier de 3 000 : le second coup frappe encore une cible à pleins PV (creusée par le sort seul, elle recevrait 2 000, 1 600, 1 280)',
  );
  egal(
    encaisser(encaissement([], { ...litLesPv(20), plafondParCoup: 1500 })).coups.map((c) => c.degats),
    [1500, 1500, 1400],
    'sous un plafond de 1 500 : le troisième coup lit les 70 % de PV que le plafond a laissés, pas les 64 % d’un sort non plafonné',
  );
  egal(
    encaisser(encaissement([], { ...litLesPv(120), coupMortelAnnule: true })).coups.map((c) => [c.degats, c.annule]),
    [[0, true], [12000, false], [0, false]],
    'après un coup annulé : le coup suivant frappe une cible restée à pleins PV, et le dernier une cible à 0 PV',
  );

  titre('Calculateur — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé (la moitié porte sur tout le coup critique) : le facteur du coup critique se pose sur les coups critiques, et sur eux seuls');
  const mixte: CoupPorte[] = [{ degats: 3000, critique: true, skillCom2usId: null }, { degats: 3000, critique: false, skillCom2usId: null }];
  const contreCamilla = encaisser(encaissement([], { coups: () => mixte, facteurCritique: 0.5 }));
  egal(contreCamilla.coups.map((c) => [c.degats, c.critique]), [[1500, true], [3000, false]], 'le coup critique est divisé par deux, le coup normal reste entier');
  egal(encaisser(encaissement([], { coups: () => mixte })).degats, 6000, 'sans ce passif : les deux coups entiers');
  egal(
    encaisser(encaissement([], { coups: () => portes([5000], true), facteurCritique: 0.5, plafondParCoup: 2000 })).coups.map((c) => [c.degats, c.plafonne]),
    [[2000, true]],
    'le facteur passe avant le plafond : 2 500 butent encore sur 2 000',
  );
  egal(encaisser(encaissement([], { coups: () => portes([1000], true), facteurCritique: 0.5 }), 1.028).degats, 514, 'la variance porte sur le coup déjà divisé');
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

export function testCalculateurCoupsCorpus() {
  titre('Calculateur — le relevé des coups : leur somme est le total du modèle, sur tout le corpus, et relever ne change pas le total');
  const stats = computeStats({
    base: { hp: 11000, atk: 800, def: 600, spd: 105, cr: 15, cd: 50, res: 15, acc: 0 },
    runes: [rune(1, 2, [4, 63]), rune(2, 4, [10, 80]), rune(3, 6, [4, 63]), rune(4, 1, [3, 160], [[8, 30], [9, 20]])],
    artifacts: [],
  });
  // Une ligne de dégâts bruts et des lignes de Dgts CRIT donnent à chaque coup
  // une part « Additionnel » et un premier coup différent des suivants.
  const artefacts = { ...ARTIFACT_DAMAGE_NEUTRE, brutPctAtk: 0.3, brutPctPv: 0.2, cdPointsMonoCible: 4, cdPointsPremiereAttaque: 6, degatsBombePct: 5 };
  const propres = { ...AUCUNE_AURA_PROPRE, fight: 1 };
  const proche = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  const ecarts: string[] = [];
  const changes: string[] = [];
  const invalides: string[] = [];
  const rangsMouvants: string[] = [];
  let contextes = 0;
  let plusieursCoups = 0;
  let avecPassifs = 0;
  let scenarios = 0;
  let sensiblesAuxPv = 0;
  // Des suites de PV de la cible avant chaque coup : intacte, presque morte, entamée coup après coup, tombée au premier coup.
  const suitesDePv = [[100], [1], [100, 60, 20], [100, 0]];
  for (const fichier of readdirSync(dossier).filter((f) => f.endsWith('.json'))) {
    const detail = JSON.parse(readFileSync(resolve(dossier, fichier), 'utf8')) as DetailMonstre;
    const monstre = modificateursDuMonstre(detail);
    for (const sort of monsterDamageSkills(detail).filter(estPrisEnCharge)) {
      const riche: DamageSetup = {
        ...DEFAULT_DAMAGE_SETUP,
        skillCom2usId: sort.skillCom2usId,
        atkBuff: true, defBuff: true, spdBuff: true, defBreak: true, brand: true, enemySpd: 40, enemyHpPct: 60, enemyReductionPct: 20,
        passifsOffensifs: Object.fromEntries(monstre.passifs.map((p) => [p.skillCom2usId, true])),
        ...(sort.effetsEntreCoups?.length
          ? { scenariosEffetsEntreCoups: { [sort.skillCom2usId]: { actif: true, apresCoup: Object.fromEntries(sort.effetsEntreCoups.map((e) => [e.id, 1])) } } }
          : {}),
      };
      const reglages: DamageSetup[] = [
        { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: sort.skillCom2usId },
        { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: sort.skillCom2usId, critMode: 'normal', enemyElement: 'fire', enemySpd: 150, enemyDef: 2400 },
        riche,
        { ...riche, critMode: 'normal' },
      ];
      for (const [rang, reglage] of reglages.entries()) {
        const contexte = contexteDegatsReels(monstre, sort, reglage, 'wind', artefacts);
        const total = degatsDuContexte(contexte, stats, propres, 6);
        const coups = coupsDuContexte(contexte, stats, propres, 6);
        contextes++;
        if (coups.length > 1) plusieursCoups++;
        if (rang >= 2 && monstre.passifs.length > 0) avecPassifs++;
        if (rang >= 2 && sort.effetsEntreCoups?.length) scenarios++;
        const somme = coups.reduce((s, c) => s + c.degats, 0);
        const ou = `${fichier} ${sort.nom} (réglage ${rang})`;
        if (!proche(somme, total)) ecarts.push(`${ou} : somme ${somme} ≠ total ${total}`);
        if (coups.some((c) => !Number.isFinite(c.degats) || c.degats < 0) || (total > 0 && coups.length === 0)) {
          invalides.push(`${ou} : ${coups.map((c) => c.degats).join(', ')}`);
        }
        // Avec les PV de la cible fournis coup par coup : le sort garde ses coups, à leur rang.
        let sensible = false;
        for (const pvCible of suitesDePv) {
          const relus = coupsDuContexte(contexte, stats, propres, 6, pvCible);
          if (relus.length !== coups.length) rangsMouvants.push(`${ou}, PV ${pvCible.join('/')} : ${relus.length} coups au lieu de ${coups.length}`);
          if (relus.some((c) => !Number.isFinite(c.degats) || c.degats < 0)) invalides.push(`${ou}, PV ${pvCible.join('/')}`);
          if (relus.some((c, i) => !proche(c.degats, coups[i]?.degats ?? 0))) sensible = true;
        }
        if (sensible) sensiblesAuxPv++;
        // Le total relu après les relevés : relever n'a rien modifié de partagé.
        if (degatsDuContexte(contexte, stats, propres, 6) !== total) changes.push(ou);
      }
    }
  }
  ok(contextes > 9000 && plusieursCoups > 2000, `${contextes} calculs relevés, dont ${plusieursCoups} à plusieurs coups`);
  ok(avecPassifs > 100 && scenarios > 20, `dont ${avecPassifs} avec des passifs offensifs actifs et ${scenarios} sous un scénario d’effets posés entre les coups`);
  egal(ecarts.slice(0, 8), [], 'la somme des coups est le total, à l’arrondi flottant près');
  egal(invalides.slice(0, 8), [], 'chaque coup est un nombre positif, et un sort qui frappe a au moins un coup');
  egal(changes.slice(0, 8), [], 'le total relu après le relevé est le même, au dernier bit');
  egal(rangsMouvants.slice(0, 8), [], 'quels que soient les PV fournis pour la cible, le sort a le même nombre de coups : un rang désigne toujours le même coup');
  ok(sensiblesAuxPv > 100, `${sensiblesAuxPv} calculs changent avec les PV fournis : ils sont bien lus`);

  titre('Calculateur — le relevé des coups : Lushen, une carte pour Flying Cards, trois cartes égales pour Amputation Magic');
  const lushen = modificateursDuMonstre(fiche(LUSHEN));
  const coupsDe = (skillCom2usId: number) =>
    coupsDuContexte(
      contexteDegatsReels(lushen, sortDe(LUSHEN, skillCom2usId), { ...DEFAULT_DAMAGE_SETUP, skillCom2usId }, 'wind', ARTIFACT_DAMAGE_NEUTRE),
      stats,
      AUCUNE_AURA_PROPRE,
    );
  egal(coupsDe(FLYING_CARDS).length, 1, 'Flying Cards : un coup');
  const cartes = coupsDe(AMPUTATION_MAGIC);
  egal(cartes.length, 3, 'Amputation Magic : trois coups');
  ok(
    cartes[0]!.degats > 0 && cartes[0]!.degats === cartes[1]!.degats && cartes[1]!.degats === cartes[2]!.degats,
    `égaux (${Math.round(cartes[0]!.degats)} chacun)`,
  );
  egal(cartes.map((c) => [c.critique, c.skillCom2usId]), [[true, AMPUTATION_MAGIC], [true, AMPUTATION_MAGIC], [true, AMPUTATION_MAGIC]], 'chacun dit qu’il est critique (mode par défaut) et quel sort le porte');
}

export function testCalculateurBoucliers() {
  titre('Calculateur — set Shield : RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé, 15 % des PV de base du porteur par set');
  egal(SHIELD_PCT_PV_BASE, 15, 'la part des PV de base est celle du libellé du jeu, « Bouclier 3 tours (15% PV) »');
  egal(bouclierDesSets([{ pvBase: 10000, sets: 1 }]), 1500, 'un set sur 10 000 PV de base : 1 500');
  egal(bouclierDesSets([{ pvBase: 10000, sets: 3 }]), 4500, 'HYPOTHÈSE, les sets s’additionnent : trois sets sur le même porteur, 4 500');
  egal(bouclierDesSets([{ pvBase: 10000, sets: 1 }, { pvBase: 12000, sets: 2 }]), 1500 + 3600, 'HYPOTHÈSE, les porteurs s’additionnent : deux porteurs, 5 100 ; le plus fort seul donnerait 3 600');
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
