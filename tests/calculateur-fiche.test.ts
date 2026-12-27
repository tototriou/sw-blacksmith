// L'état de l'écran du Calculateur de dégâts (calculateurFiche.ts) et la
// fourchette de variance du calcul (calculateurDegats.ts).
//
// Ce qui serait GRAVE ET INVISIBLE :
//  - un verdict « tue » alors que le tirage le plus bas laisse le défenseur
//    en vie, ou « survit » alors que le plus haut le tue ;
//  - un build importé dont la fiche ne calculerait pas comme lui (base du
//    bestiaire à la place de celle de l'exemplaire, ligne perdue) ;
//  - une ligne d'artéfact ou une relique proposée à la saisie que le calcul
//    ne lit pas, ou une ligne lue qui ne serait pas proposée ;
//  - un état relu du stockage qui ferait planter l'écran, ou qui porterait
//    une valeur hors bornes jusqu'au calcul ;
//  - un sort de l'ancien monstre gardé après un changement d'espèce.
//
// ⚠️ La fourchette de variance (± 2,8 % sur le total) est CITÉE de swcalc et
// prise en ENVELOPPE : le test qui la porte le dit dans son libellé.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DetailMonstre } from '../src/lib/monsterSkills';
import type { ArtifactDetail, GearSet, Monster, RelicDetail } from '../src/types';
import {
  DEFAULT_DAMAGE_SETUP,
  estPrisEnCharge,
  monsterDamageSkills,
  type DamageSetup,
} from '../src/lib/damage';
import { contexteDegatsSansArtefacts, modificateursDuMonstre } from '../src/lib/contexteDegats';
import {
  VARIANCE_DEGATS_PCT,
  calculerAffrontement,
  combattantDeLaSaisie,
  combattantDuBuild,
  coupCalcule,
  defenseOpposee,
  defenseurAuCombat,
  fourchetteDesDegats,
  issueDuCoup,
} from '../src/lib/calculateurDegats';
import {
  ALLIES_SHIELD_MAX,
  ETAT_CALCULATEUR_INITIAL,
  FICHE_VIDE,
  SETS_AURA_DE_LA_FICHE,
  SOURCE_IMPORT,
  STATS_DE_LA_FICHE,
  avecContenu,
  avecFiche,
  avecSaisie,
  avecSets,
  avecStat,
  baseDeLaFiche,
  calculDeLEtat,
  combattantDeLaFiche,
  ficheDeLEspece,
  ficheDuBuild,
  ligneLueParLeCalcul,
  lireEtatCalculateur,
  reliqueChoisie,
  setsMaxPour,
  typesDeReliqueProposes,
  valeurSaisie,
  type EtatCalculateur,
} from '../src/lib/calculateurFiche';
import { ARTIFACT_SUB_MAX } from '../src/lib/artifacts';
import { RELIC_UNIQUE } from '../src/lib/effects';
import { reductionsDuMonstre } from '../src/lib/reductionsSubies';
import { monsterBaseStats } from '../src/lib/stats';
import { rune } from './relic-search.test';
import { egal, monstersJson, ok, titre } from './outils';

const racine = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

function fiche(com2usId: number): DetailMonstre {
  return JSON.parse(readFileSync(resolve(racine, 'public/data/skills', `${com2usId}.json`), 'utf8'));
}

// Lushen (vent) frappe, Xing Zhe (vent) encaisse.
const LUSHEN = 13413;
const XING_ZHE = 16813;
const FLYING_CARDS = 4703;
// Le Shamann des ténèbres au second éveil : il porte Dark Guardian (2565).
const SHAMANN_TENEBRES = 11535;

function espece(com2usId: number): Monster {
  const m = monstersJson().find((x) => x.com2usId === com2usId);
  if (!m) throw new Error(`${com2usId} absent de monsters.json`);
  return m as Monster;
}

function artefact(id: number, subs: [number, number][]): ArtifactDetail {
  return { id, kind: 'element', element: 'wind', level: 15, rarity: 5, main: { code: 100, value: 0 }, subs: subs.map(([code, value]) => ({ code, value })) };
}

export function testCalculateurVariance() {
  titre('Calculateur — fourchette de variance et verdict (± 2,8 % cités de swcalc, en ENVELOPPE sur le total : hypothèse de bornes, sans relevé)');
  egal(VARIANCE_DEGATS_PCT, 2.8, 'la variance citée : ± 2,8 %');
  const f = fourchetteDesDegats(10000);
  ok(Math.abs(f.min - 9720) < 1e-6 && Math.abs(f.max - 10280) < 1e-6, '10 000 de dégâts : de 9 720 à 10 280');
  egal(fourchetteDesDegats(-5), { min: 0, max: 0 }, 'des dégâts négatifs : fourchette nulle');

  // PV 10 000, sans bouclier : le tirage bas tue à partir de 10 000 / 0,972.
  const seuilSur = 10000 / (1 - VARIANCE_DEGATS_PCT / 100);
  const seuilPossible = 10000 / (1 + VARIANCE_DEGATS_PCT / 100);
  egal(coupCalcule(seuilSur + 1, 10000, 0).verdict, 'tue', 'même le tirage le plus bas tue : « tue »');
  egal(coupCalcule(seuilSur - 1, 10000, 0).verdict, 'incertain', 'juste sous ce seuil, le tirage bas laisse en vie : « incertain »');
  egal(coupCalcule(10000, 10000, 0).verdict, 'incertain', 'la valeur centrale tue mais pas le tirage bas : « incertain », jamais « tue »');
  egal(coupCalcule(10000, 10000, 0).tue, true, '… alors que l’issue centrale, elle, dit « tue »');
  egal(coupCalcule(seuilPossible + 1, 10000, 0).verdict, 'incertain', 'le tirage haut tue, pas le centre : « incertain »');
  egal(coupCalcule(seuilPossible - 1, 10000, 0).verdict, 'survit', 'même le tirage le plus haut ne tue pas : « survit »');
  egal(coupCalcule(0, 10000, 0).verdict, 'survit', 'aucun dégât : « survit »');

  // Le bouclier entre dans le verdict comme dans l'issue.
  egal(coupCalcule(seuilSur + 1, 10000, 2000).verdict, 'survit', 'un bouclier de 2 000 fait survivre au coup qui tuait');
  egal(coupCalcule((12000 / (1 - VARIANCE_DEGATS_PCT / 100)) + 1, 10000, 2000).verdict, 'tue', '… et le verdict repasse à « tue » au-delà de PV + bouclier');

  const c = coupCalcule(6500, 5000, 1500);
  egal({ degats: c.degats, bouclierAbsorbe: c.bouclierAbsorbe, pvPerdus: c.pvPerdus, pvRestants: c.pvRestants, tue: c.tue }, issueDuCoup(6500, 5000, 1500),
    'le coup calculé garde l’issue centrale, inchangée');
  ok(c.degatsMin < c.degats && c.degats < c.degatsMax, 'la fourchette encadre la valeur centrale');
}

export function testCalculateurFicheSaisie() {
  titre('Calculateur — la fiche : stats saisies, sets portés, détachement de la source');
  const lushen = espece(LUSHEN);
  const base = monsterBaseStats(lushen);
  const vide = ficheDeLEspece(String(lushen.id));
  egal(vide, { ...FICHE_VIDE, monstreId: String(lushen.id) }, 'une espèce choisie : fiche sans équipement');
  egal(baseDeLaFiche(vide, lushen), base, 'sans import, la base est celle du bestiaire');

  egal(STATS_DE_LA_FICHE, { attaquant: ['hp', 'atk', 'def', 'spd', 'cr', 'cd'], defenseur: ['hp', 'atk', 'def', 'spd'] },
    'l’attaquant saisit six stats, le défenseur quatre : ni RES ni Précision, que le calcul ne lit pas');
  egal(SETS_AURA_DE_LA_FICHE, ['fight', 'determination', 'enhance'], 'trois sets d’aura : ATQ, DEF, PV');

  // PV, ATQ, DEF, VIT : le champ porte le « + » ; Tx crit et Dgts crit : le total.
  const avecAtk = avecStat(vide, base, 'atk', 1700);
  egal(avecAtk.saisie.bonus.atk, 1700, 'ATQ : la valeur du champ est le bonus');
  egal(valeurSaisie(avecAtk, base, 'atk'), 1700, '… et le champ la relit telle quelle');
  const avecCd = avecStat(vide, base, 'cd', 170);
  egal(avecCd.saisie.bonus.cd, 170 - base.cd, 'Dgts crit : la valeur du champ est le TOTAL, le bonus s’en déduit');
  egal(valeurSaisie(avecCd, base, 'cd'), 170, '… et le champ relit le total');
  egal(valeurSaisie(vide, base, 'cr'), base.cr, 'fiche vide : le Tx crit affiché est celui de la base');
  egal(combattantDeLaFiche(avecCd, lushen).stats.find((s) => s.key === 'cd')?.total, 170, 'le combattant porte ce total');

  // Sets : six emplacements, trois sets de deux runes au plus, Shield compris.
  let f = avecSets(vide, 'fight', 2);
  egal(f.saisie.setsAura?.fight, 2, 'deux sets Fight');
  egal(setsMaxPour(f.saisie, 'shield'), 1, 'il reste un emplacement de set : Shield plafonne à 1');
  f = avecSets(f, 'shield', 3);
  egal(f.saisie.setsShield, 1, '… et une saisie de 3 est ramenée à 1');
  egal(setsMaxPour(f.saisie, 'fight'), 2, 'Fight garde son plafond : ses deux sets + aucun emplacement libre');
  egal(avecSets(f, 'enhance', 1).saisie.setsAura?.enhance, 0, 'plus aucun emplacement : Enhance reste à 0');
  egal(avecSets(f, 'fight', -4).saisie.setsAura?.fight, 0, 'un nombre négatif vaut 0');

  // Une valeur changée à la main détache la fiche de sa source.
  const importee = { ...vide, source: 'box:42' };
  egal(avecSaisie(importee, { setsShield: 1 }).source, null, 'une saisie détache la fiche de sa source');
  egal(avecStat(importee, base, 'hp', 5000).source, null, 'une stat changée aussi');
  egal(avecSets(importee, 'fight', 1).source, null, 'un set changé aussi');
}

export function testCalculateurFicheImport() {
  titre('Calculateur — un build importé remplit la fiche, qui calcule comme lui');
  const lushen = espece(LUSHEN);
  const xingZhe = espece(XING_ZHE);
  // Un exemplaire qui n'est pas au niveau maximum : sa base n'est pas celle du bestiaire.
  const baseExemplaire = { ...monsterBaseStats(lushen), hp: 8000, atk: 780 };
  const relique: RelicDetail = { id: 7, upgrade: 6, main: { code: 101, value: 6 }, unique: { type: 1, tranche: 500, percent: 1 } };
  const gear: GearSet = {
    base: baseExemplaire,
    runes: [
      rune(1, 1, [3, 160], [[4, 20], [9, 12], [8, 15]], 'fatal'),
      rune(2, 2, [4, 63], [[10, 20], [8, 10]], 'fatal'),
      rune(3, 3, [5, 160], [[4, 14], [10, 14]], 'fatal'),
      rune(4, 4, [10, 80], [[4, 16], [9, 6]], 'fatal'),
      rune(5, 5, [1, 2448], [[4, 12], [10, 13]], 'shield'),
      rune(6, 6, [4, 63], [[9, 11], [10, 7]], 'shield'),
    ],
    artifacts: [artefact(11, [[304, 9], [222, 14]]), { ...artefact(12, [[222, 6], [404, 5]]), kind: 'archetype' }],
    relic: relique,
  };
  const importee = ficheDuBuild(lushen, gear, SOURCE_IMPORT, 'attaquant');
  egal([importee.monstreId, importee.source], [String(lushen.id), SOURCE_IMPORT], 'la fiche porte l’espèce et sa source');
  egal(importee.base, baseExemplaire, 'elle garde la base de l’exemplaire, pas celle du bestiaire');
  egal(baseDeLaFiche(importee, lushen), baseExemplaire, '… et c’est elle que le calcul emploie');
  egal(importee.saisie.setsShield, 1, 'le set Shield des runes est compté');
  egal(importee.saisie.lignesArtefacts, [{ code: 304, value: 9 }, { code: 222, value: 20 }],
    'les lignes d’artéfact que l’attaque lit, cumulées sur les deux pièces (14 + 6) ; la ligne de soin (404) ne suit pas');
  egal(importee.saisie.relique, relique.unique, 'la propriété unique de la relique suit (Conquête, lue en attaque)');

  // Le même build posé en défense : ses lignes d'attaque et sa Conquête n'y font rien.
  const enDefense = ficheDuBuild(lushen, gear, SOURCE_IMPORT, 'defenseur');
  egal([enDefense.saisie.lignesArtefacts, enDefense.saisie.relique], [[], undefined],
    'en défense, la fiche ne garde ni les lignes d’attaque ni la Conquête');
  egal([enDefense.saisie.setsShield, enDefense.saisie.bonus.hp], [1, importee.saisie.bonus.hp], '… ses stats et son set Shield restent');
  const receveur: GearSet = { ...gear, artifacts: [artefact(13, [[214, 8], [304, 5], [308, 12]])], relic: { ...relique, unique: { type: 5, tranche: 500, percent: 1 } } };
  egal(ficheDuBuild(lushen, receveur, SOURCE_IMPORT, 'defenseur').saisie.lignesArtefacts, [{ code: 214, value: 8 }, { code: 308, value: 12 }],
    'en défense, les lignes de dégâts reçus suivent (critiques reçus, dégâts reçus de la Lumière)');
  egal(ficheDuBuild(lushen, receveur, SOURCE_IMPORT, 'defenseur').saisie.relique?.type, 5, '… et la Ténacité aussi');
  egal(ficheDuBuild(lushen, receveur, SOURCE_IMPORT, 'attaquant').saisie.relique, undefined, 'en attaque, la Ténacité ne suit pas');

  const sort = monsterDamageSkills(fiche(LUSHEN)).filter(estPrisEnCharge).find((s) => s.skillCom2usId === FLYING_CARDS)!;
  const reglage: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: FLYING_CARDS, atkBuff: true };
  const etat: EtatCalculateur = {
    ...ETAT_CALCULATEUR_INITIAL,
    attaquant: importee,
    defenseur: avecSaisie(ficheDeLEspece(String(xingZhe.id)), { bonus: { hp: 9000, def: 500 } }),
    reglageAttaquant: reglage,
  };
  const calcul = calculDeLEtat(etat, { monstre: lushen, detail: fiche(LUSHEN) }, { monstre: xingZhe, detail: fiche(XING_ZHE) }, () => null);
  ok(calcul.pret, 'précondition : le calcul est prêt');
  if (!calcul.pret) return;

  // Le même affrontement, l'attaquant pris sur le build lui-même.
  const direct = calculerAffrontement(
    combattantDuBuild(gear, 'wind'),
    contexteDegatsSansArtefacts(modificateursDuMonstre(fiche(LUSHEN)), sort, reglage, 'wind'),
    combattantDeLaSaisie(monsterBaseStats(xingZhe), 'wind', { bonus: { hp: 9000, def: 500 } }),
    { reglage: DEFAULT_DAMAGE_SETUP, pvRestantsPct: 100, passifsDeReduction: reductionsDuMonstre(fiche(XING_ZHE)).passifs, combatStats: modificateursDuMonstre(fiche(XING_ZHE)).combatStats },
  );
  egal(calcul.affrontement.normal.degats, direct.normal.degats, 'coup normal : la fiche importée frappe comme le build');
  egal(calcul.affrontement.critique.degats, direct.critique.degats, 'coup critique : de même');
  ok(direct.critique.degats > 0, 'précondition : des dégâts non nuls');

  // La base du bestiaire à la place de celle de l'exemplaire changerait le résultat.
  const surBestiaire = calculDeLEtat({ ...etat, attaquant: { ...importee, base: null } },
    { monstre: lushen, detail: fiche(LUSHEN) }, { monstre: xingZhe, detail: fiche(XING_ZHE) }, () => null);
  ok(surBestiaire.pret && surBestiaire.affrontement.critique.degats !== direct.critique.degats,
    'la base de l’exemplaire compte : celle du bestiaire donnerait d’autres dégâts');
}

export function testCalculateurFicheLignes() {
  titre('Calculateur — les lignes d’artéfact et les reliques proposées sont celles que le calcul lit');
  const codes = Object.keys(ARTIFACT_SUB_MAX).map(Number).filter((c) => ARTIFACT_SUB_MAX[c] > 0);
  ok(codes.length > 40, `précondition : le catalogue des sous-propriétés (${codes.length})`);

  // Défense : une ligne est proposée si, et seulement si, elle change ce que
  // le défenseur oppose ou ses stats de combat — demandé au calcul, sous
  // chaque élément d'attaquant et tous buffs posés.
  const base = monsterBaseStats(espece(XING_ZHE));
  const buffs: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, atkBuff: true, defBuff: true, spdBuff: true };
  const mesure = (subs: [number, number][]) => {
    const defenseur = combattantDeLaSaisie(base, 'wind', { bonus: { hp: 9000, def: 500 }, lignesArtefacts: subs.map(([code, value]) => ({ code, value })) });
    return JSON.stringify([
      defenseurAuCombat(defenseur, buffs),
      ...(['fire', 'water', 'wind', 'light', 'dark'] as const).map((el) => defenseOpposee(defenseur, { reglage: buffs, pvRestantsPct: 100 }, el)),
    ]);
  };
  const neutre = mesure([]);
  const ecarts = codes.filter((code) => (mesure([[code, 5]]) !== neutre) !== ligneLueParLeCalcul(code, 'defenseur'));
  egal(ecarts, [], 'défenseur : proposée ⇔ la ligne change ses stats de combat ou ce qu’il oppose');
  egal(codes.filter((c) => ligneLueParLeCalcul(c, 'defenseur')).sort((a, b) => a - b),
    [204, 205, 206, 214, 226, 305, 306, 307, 308, 309],
    'défenseur : les lignes de dégâts reçus (305-309), Dgts CRIT reçus (214) et les amplifications de buff');

  // Attaque : les lignes défensives n'y sont jamais, les lignes de dégâts y sont.
  for (const code of [214, 305, 306, 307, 308, 309]) ok(!ligneLueParLeCalcul(code, 'attaquant'), `attaquant : la ligne défensive ${code} n’est pas proposée`);
  for (const code of [218, 219, 220, 221, 222, 224, 300, 304, 400, 410]) ok(ligneLueParLeCalcul(code, 'attaquant'), `attaquant : la ligne ${code} est proposée`);
  ok(!ligneLueParLeCalcul(999, 'attaquant') && !ligneLueParLeCalcul(999, 'defenseur'), 'un code inconnu n’est proposé à personne');

  // Reliques : par groupe d'effet.
  const groupes = (role: 'attaquant' | 'defenseur') => new Set(typesDeReliqueProposes(role).map((t) => RELIC_UNIQUE[t].groupe));
  egal([...groupes('attaquant')].sort(), ['bravoure', 'conquete', 'eternite', 'origine'], 'attaquant : Conquête et les trois hausses de stat, ni Ténacité ni Régénération');
  egal([...groupes('defenseur')].sort(), ['bravoure', 'eternite', 'origine', 'tenacite'], 'défenseur : Ténacité et les trois hausses de stat, ni Conquête ni Régénération');
  egal(typesDeReliqueProposes('attaquant').length + typesDeReliqueProposes('defenseur').length, 24, 'douze types de chaque côté');

  // Choisir un type pose une propriété que le calcul peut lire et que le stockage relit.
  for (const type of new Set([...typesDeReliqueProposes('attaquant'), ...typesDeReliqueProposes('defenseur')])) {
    const posee = reliqueChoisie(type);
    ok(posee.type === type && posee.tranche > 0 && posee.percent === 1, `type ${type} : une tranche et 1 % par tranche au départ`);
  }
  egal(reliqueChoisie(1).tranche, reliqueChoisie(5).tranche, 'ATQ et DEF partent de la même tranche (échelle officielle)');
  const saisie = { type: 2, tranche: 750, percent: 2 };
  egal(reliqueChoisie(8, saisie), { type: 8, tranche: 750, percent: 2 }, 'même stat (DEF) : la tranche et le pourcentage déjà saisis sont gardés');
  egal(reliqueChoisie(3, saisie), reliqueChoisie(3), 'autre stat (PV) : la saisie repart de la tranche de départ');
}

export function testCalculateurEtatRelu() {
  titre('Calculateur — l’état relu du stockage : aller-retour, méfiance, bornes');
  egal(lireEtatCalculateur(null), ETAT_CALCULATEUR_INITIAL, 'rien de conservé : l’état initial');
  egal(lireEtatCalculateur('{pas du json'), ETAT_CALCULATEUR_INITIAL, 'un texte illisible : l’état initial');
  egal(lireEtatCalculateur('[1,2]'), ETAT_CALCULATEUR_INITIAL, 'une liste : l’état initial');

  const etat: EtatCalculateur = {
    attaquant: {
      monstreId: '123',
      base: { hp: 9225, atk: 900, def: 461, spd: 103, cr: 15, cd: 50, res: 15, acc: 0 },
      saisie: { bonus: { atk: 1700, cd: 120 }, setsAura: { fight: 1 }, setsShield: 0, lignesArtefacts: [{ code: 222, value: 20 }], relique: { type: 1, tranche: 500, percent: 1 } },
      source: 'box:9',
    },
    defenseur: { monstreId: '456', base: null, saisie: { bonus: { hp: 9000 }, setsAura: {}, setsShield: 2, lignesArtefacts: [], relique: undefined }, source: null },
    reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: FLYING_CARDS, atkBuff: true, summonerSkills: 'guilde' },
    reglageDefenseur: { ...DEFAULT_DAMAGE_SETUP, leaderSkill: { stat: 'Defense', pct: 25 }, summonerSkills: 'guilde' },
    pvRestantsPct: 80,
    alliesShield: [{ monstreId: '789', sets: 2 }],
    bouclierEnPlus: 3000,
    reductionSaisiePct: 15,
    passifDesactive: true,
  };
  egal(lireEtatCalculateur(JSON.stringify(etat)), JSON.parse(JSON.stringify(etat)), 'aller-retour : l’état écrit se relit à l’identique');

  // Chaque partie illisible repart de son défaut, sans emporter les autres.
  const abime = {
    ...etat,
    attaquant: { monstreId: 12 },
    reglageAttaquant: { ...etat.reglageAttaquant, critMode: 'nimportequoi' },
    pvRestantsPct: 250,
    alliesShield: [{ monstreId: '1', sets: 9 }, { monstreId: '', sets: 1 }, 'x', ...Array.from({ length: 8 }, (_, i) => ({ monstreId: `a${i}`, sets: 1 }))],
    bouclierEnPlus: -40,
    reductionSaisiePct: 'beaucoup',
    passifDesactive: 'oui',
  };
  const relu = lireEtatCalculateur(JSON.stringify(abime));
  egal(relu.attaquant, FICHE_VIDE, 'une fiche sans espèce lisible : fiche vide');
  egal(relu.defenseur.monstreId, '456', '… sans emporter l’autre fiche');
  egal(relu.reglageAttaquant, DEFAULT_DAMAGE_SETUP, 'un réglage refusé par la validation d’une recette : le réglage par défaut');
  egal(relu.reglageDefenseur.leaderSkill, { stat: 'Defense', pct: 25 }, '… sans emporter l’autre réglage');
  egal(relu.pvRestantsPct, 100, 'PV restants au-delà de 100 : ramenés à 100');
  egal(relu.alliesShield.length, ALLIES_SHIELD_MAX, `au plus ${ALLIES_SHIELD_MAX} alliés porteurs de Shield`);
  egal(relu.alliesShield[0], { monstreId: '1', sets: 3 }, 'neuf sets : ramenés à trois');
  ok(relu.alliesShield.every((a) => a.monstreId !== ''), 'un allié sans espèce est écarté');
  egal([relu.bouclierEnPlus, relu.reductionSaisiePct, relu.passifDesactive], [0, 0, false], 'bouclier négatif, réduction illisible, interrupteur illisible : défauts');

  const saisie = lireEtatCalculateur(JSON.stringify({
    ...etat,
    attaquant: {
      monstreId: '123',
      base: { hp: 1, atk: 2 },
      saisie: {
        bonus: { atk: 'mille', cd: 120, vitesse: 3 },
        setsAura: { fight: 8, inconnu: 2 },
        setsShield: 2.6,
        lignesArtefacts: [{ code: 222, value: 20 }, { code: 222, value: 5 }, { code: 999, value: 5 }, { code: 224, value: -1 }, 'x'],
        relique: { type: 99, tranche: 500, percent: 1 },
      },
    },
  })).attaquant;
  egal(saisie.base, null, 'une base incomplète : celle du bestiaire');
  egal(saisie.saisie.bonus, { cd: 120 }, 'un bonus illisible ou d’une stat inconnue est écarté');
  egal(saisie.saisie.setsAura, { fight: 3 }, 'huit sets : ramenés à trois ; un set inconnu est écarté');
  egal(saisie.saisie.setsShield, 3, 'un nombre de sets à virgule est arrondi');
  egal(saisie.saisie.lignesArtefacts, [{ code: 222, value: 20 }], 'ligne en double, code inconnu, valeur négative : écartés');
  egal(saisie.saisie.relique, undefined, 'une propriété unique de type inconnu : aucune relique');
}

export function testCalculateurEtatTransitions() {
  titre('Calculateur — changer de monstre, changer de contenu');
  const reglage: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: FLYING_CARDS, atkBuff: true, brand: true, passifsOffensifs: { 1: true } };
  const depart: EtatCalculateur = {
    ...ETAT_CALCULATEUR_INITIAL,
    attaquant: ficheDeLEspece('1'),
    defenseur: ficheDeLEspece('2'),
    reglageAttaquant: reglage,
    reglageDefenseur: { ...DEFAULT_DAMAGE_SETUP, defBuff: true, statsCombatActives: { 5: true } },
  };

  const memeEspece = avecFiche(depart, 'attaquant', avecSaisie(depart.attaquant, { setsShield: 1 }));
  ok(memeEspece.reglageAttaquant === reglage, 'même espèce : le réglage de l’attaquant ne bouge pas');

  const autre = avecFiche(depart, 'attaquant', ficheDeLEspece('3'));
  egal(autre.attaquant.monstreId, '3', 'la fiche de l’attaquant change');
  egal(autre.reglageAttaquant.skillCom2usId, null, 'autre espèce : le sort de l’ancien monstre est oublié');
  egal(autre.reglageAttaquant.passifsOffensifs, {}, '… ses passifs aussi');
  egal([autre.reglageAttaquant.atkBuff, autre.reglageAttaquant.brand], [true, true], '… le contexte du combat (buff, marque) est gardé');
  ok(autre.reglageDefenseur === depart.reglageDefenseur && autre.defenseur === depart.defenseur, 'le défenseur n’est pas touché');

  const autreDefenseur = avecFiche(depart, 'defenseur', ficheDeLEspece('4'));
  egal(autreDefenseur.reglageDefenseur.statsCombatActives, {}, 'autre défenseur : l’état de ses passifs est oublié');
  egal(autreDefenseur.reglageDefenseur.defBuff, true, '… son buff de DEF est gardé');
  ok(autreDefenseur.reglageAttaquant === reglage, 'l’attaquant n’est pas touché');

  const guilde = avecContenu(depart, 'guilde');
  egal([guilde.reglageAttaquant.summonerSkills, guilde.reglageDefenseur.summonerSkills], ['guilde', 'guilde'], 'le contenu vaut pour les deux monstres');
}

export function testCalculateurCalculDeLEtat() {
  titre('Calculateur — de l’état de l’écran au calcul : Lushen (Flying Cards) sur Xing Zhe');
  const lushen = espece(LUSHEN);
  const xingZhe = espece(XING_ZHE);
  const attaquant = { monstre: lushen, detail: fiche(LUSHEN) };
  const defenseur = { monstre: xingZhe, detail: fiche(XING_ZHE) };
  const etat: EtatCalculateur = {
    ...ETAT_CALCULATEUR_INITIAL,
    attaquant: avecSaisie(ficheDeLEspece(String(lushen.id)), { bonus: { atk: 1700, spd: 60, cr: 70, cd: 120 } }),
    defenseur: avecSaisie(ficheDeLEspece(String(xingZhe.id)), { bonus: { hp: 9000, def: 500 }, setsShield: 1 }),
    reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: FLYING_CARDS },
  };

  egal(calculDeLEtat(etat, null, defenseur, () => null), { pret: false, manque: 'attaquant' }, 'sans attaquant : il manque');
  egal(calculDeLEtat(etat, attaquant, null, () => null), { pret: false, manque: 'defenseur' }, 'sans défenseur : il manque');
  egal(calculDeLEtat(etat, { monstre: lushen, detail: null }, defenseur, () => null), { pret: false, manque: 'sort' },
    'fiche de compétences absente : aucun sort à calculer');

  const calcul = calculDeLEtat(etat, attaquant, defenseur, () => null);
  ok(calcul.pret, 'précondition : le calcul est prêt');
  if (!calcul.pret) return;
  egal(calcul.sort.skillCom2usId, FLYING_CARDS, 'le sort retenu est celui du réglage');
  egal(calcul.critPossible, true, 'Flying Cards peut être critique');
  egal(calcul.ignoreLesReductions, false, 'Flying Cards n’ignore pas les réductions');
  egal(calcul.reductions.passifs.map((p) => p.skillCom2usId), [7913], 'le passif de Xing Zhe est lu sur sa fiche');
  egal(calcul.affrontement.oppose.passifPct, 35, '… et compté : 35 %');
  egal(calcul.affrontement.bouclier, (monsterBaseStats(xingZhe).hp * 15) / 100, 'son set Shield : 15 % de ses PV de base');

  // Sort non désigné : celui que `resolveDamageSkill` retient par défaut.
  const sansSort = calculDeLEtat({ ...etat, reglageAttaquant: DEFAULT_DAMAGE_SETUP }, attaquant, defenseur, () => null);
  ok(sansSort.pret && sansSort.sort.skillCom2usId !== undefined, 'sans sort désigné, un sort par défaut est retenu');

  // Passif coupé (Oubli) : plus de réduction, donc plus de dégâts.
  const coupe = calculDeLEtat({ ...etat, passifDesactive: true }, attaquant, defenseur, () => null);
  ok(coupe.pret && coupe.affrontement.oppose.passifPct === 0, 'passif désactivé : aucune réduction de passif');
  ok(coupe.pret && Math.abs(coupe.affrontement.critique.degats * 0.65 - calcul.affrontement.critique.degats) < 1e-6,
    '… et les dégâts sans le passif, × 0,65, sont ceux avec lui');
  egal(coupe.pret && coupe.reductions.passifs.length, 1, '… la fiche continue de le nommer');

  // Une réduction posée par un allié concourt avec le passif : la plus forte.
  const allie = calculDeLEtat({ ...etat, reductionSaisiePct: 50 }, attaquant, defenseur, () => null);
  egal(allie.pret && allie.affrontement.oppose.passifPct, 50, 'une réduction saisie de 50 % l’emporte sur le passif de 35 %');

  // Les sets Shield des alliés, par leurs PV de base ; une espèce inconnue ne compte pas.
  const pvBase = (id: string) => (id === 'allie' ? 10000 : null);
  const boucliers = calculDeLEtat({ ...etat, alliesShield: [{ monstreId: 'allie', sets: 2 }, { monstreId: 'inconnu', sets: 3 }], bouclierEnPlus: 500 }, attaquant, defenseur, pvBase);
  egal(boucliers.pret && boucliers.affrontement.bouclier, (monsterBaseStats(xingZhe).hp * 15) / 100 + (10000 * 15 * 2) / 100 + 500,
    'bouclier : le sien, deux sets d’un allié à 10 000 PV de base, 500 d’un sort ; l’allié inconnu ne compte pas');

  // Les hausses de stats des passifs du DÉFENSEUR comptent : Dark Guardian
  // (2565, DEF + 50 %, toujours actif) sur le Shamann des ténèbres.
  const gardien = espece(SHAMANN_TENEBRES);
  const ficheGardien = fiche(SHAMANN_TENEBRES);
  const profils = modificateursDuMonstre(ficheGardien).combatStats;
  ok(profils.some((p) => p.skillCom2usId === 2565 && p.source === 'toujours'), 'précondition : Dark Guardian est un passif de stats toujours actif');
  const etatGardien = { ...etat, defenseur: avecSaisie(ficheDeLEspece(String(gardien.id)), { bonus: { hp: 9000, def: 500 } }) };
  const contreGardien = calculDeLEtat(etatGardien, attaquant, { monstre: gardien, detail: ficheGardien }, () => null);
  const combattantGardien = combattantDeLaFiche(etatGardien.defenseur, gardien);
  egal(contreGardien.pret && contreGardien.affrontement.defenseur.def, defenseurAuCombat(combattantGardien, DEFAULT_DAMAGE_SETUP, profils).def,
    'la DEF du défenseur compte ses propres passifs de stats');
  ok(defenseurAuCombat(combattantGardien, DEFAULT_DAMAGE_SETUP, profils).def > defenseurAuCombat(combattantGardien, DEFAULT_DAMAGE_SETUP).def,
    '… et elle est plus haute que sans eux');

  // PV restants : les PV actuels suivent, le verdict aussi.
  const entame = calculDeLEtat({ ...etat, pvRestantsPct: 1, defenseur: avecSaisie(etat.defenseur, { setsShield: 0 }) }, attaquant, defenseur, () => null);
  ok(entame.pret && entame.affrontement.critique.verdict === 'tue', 'à 1 % de PV et sans bouclier, le coup critique tue');
  ok(calcul.affrontement.normal.verdict === 'survit', 'à 100 % de PV, le coup normal ne tue pas');
}
