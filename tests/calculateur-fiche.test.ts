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
  LEADER_SKILL_STATS,
  estPrisEnCharge,
  monsterDamageSkills,
  statsDebutCombat,
  summonerSkillBonus,
  type DamageSetup,
  type LeaderSkillStat,
} from '../src/lib/damage';
import { contexteDegatsSansArtefacts, modificateursDuMonstre } from '../src/lib/contexteDegats';
import {
  VARIANCE_DEGATS_PCT,
  calculerAffrontement,
  combattantDeLaSaisie,
  combattantDuBuild,
  defenseOpposee,
  defenseurAuCombat,
  issueDuCoup,
  sortCalcule,
  type Encaissement,
} from '../src/lib/calculateurDegats';
import {
  ALLIES_SHIELD_MAX,
  ETAT_CALCULATEUR_INITIAL,
  FICHE_VIDE,
  SETS_AURA_DE_LA_FICHE,
  SOURCE_IMPORT,
  STATS_DE_LA_FICHE,
  alliesReducteurs,
  avecAllieReducteur,
  avecContenu,
  avecFiche,
  avecSaisie,
  avecSets,
  avecStat,
  baseDeLaFiche,
  calculDeLEtat,
  combattantDeLaFiche,
  detailDesStats,
  ficheDeLEspece,
  ficheDuBuild,
  leadsProposes,
  ligneLueParLeCalcul,
  lireEtatCalculateur,
  reductionDeLAllieChoisi,
  reliqueChoisie,
  setsDeLaFiche,
  setsMaxPour,
  setsPortes,
  typesDeReliqueProposes,
  valeurSaisie,
  type DetailStatDeLaFiche,
  type EtatCalculateur,
} from '../src/lib/calculateurFiche';
import { CLE_CALCULATEUR_DEGATS } from '../src/hooks/useCalculateurDegats';
import { composerSession, ecrireSession, lireSession, type CLES_SESSION } from '../src/lib/session';
import { ARTIFACT_SUB_MAX } from '../src/lib/artifacts';
import { RELIC_UNIQUE, relicUniqueAuNiveau } from '../src/lib/effects';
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
// Varus (le griffon Ténèbres) au second éveil : il porte Dark Guardian (2565).
const VARUS_2A = 11535;
// Deux alliés dont le passif réduit les dégâts que reçoivent leurs alliés.
const DARION_2A = 15234;
const DIAS = 16215;
// Camilla porte First Aid (6011) ; la bombe de Seara, Fate of Destruction, ne peut pas être critique.
const CAMILLA = 13811;
const SEARA = 15713;
const FATE_OF_DESTRUCTION = 7108;
// Dragon's Might (S1 de Laika) ignore les effets bénéfiques qui réduisent les dégâts reçus.
const LAIKA = 16612;
const DRAGONS_MIGHT = 7817;
// Garo annule le premier coup mortel (Narrow Escape, 4812). Summary Conviction (Surtr) ignore les effets qui
// résistent à la mort ; le passif Soul Strike de Yuji Itadori Eau le dit de toutes ses attaques.
const GARO = 13512;
const SURTR = 18812;
const SUMMARY_CONVICTION = 9612;
const YUJI_ITADORI_EAU = 30411;
const TRIPLE_ASSAULT = 20101;
// Le passif Fiery Path de Jaara (3216) : ses attaques n'activent pas les passifs des ennemis. Final Touch de
// Hanwul le dit de lui seul.
const JAARA = 14515;
const ARCANE_BLAST = 3205;
// Kinki ne reçoit pas de coup critique (15014) ; Ciri Eau non plus, d'un attaquant plus lent qu'elle (19011).
const KINKI = 25114;
const CIRI_EAU = 29311;
// Trois passifs que le calcul ne lit pas : l'invincibilité de Halphas (7514), la survie de Miho au second éveil
// (6165), le bouclier de Rina (6711).
const HALPHAS = 16314;
const MIHO_2A = 15035;
const RINA = 15311;
const HANWUL = 23714;
const MARK_OF_BRUSH_TIP = 13704;
const FINAL_TOUCH = 13714;

function espece(com2usId: number): Monster {
  const m = monstersJson().find((x) => x.com2usId === com2usId);
  if (!m) throw new Error(`${com2usId} absent de monsters.json`);
  return m as Monster;
}

function artefact(id: number, subs: [number, number][]): ArtifactDetail {
  return { id, kind: 'element', element: 'wind', level: 15, rarity: 5, main: { code: 100, value: 0 }, subs: subs.map(([code, value]) => ({ code, value })) };
}

// Un sort aux coups fixés, sans passif ni protection, sur un défenseur à 10 000 PV max.
function sortFixe(coups: number[], pvActuels: number, bouclier: number, extra: Partial<Encaissement> = {}): Encaissement {
  return {
    pvMax: 10000, pvActuels, bouclier,
    coups: () => coups.map((degats) => ({ degats, critique: false, skillCom2usId: null })),
    passif: () => ({ passifPct: 0, passif: null, parLAllie: false }),
    facteurCritique: 1, plafondParCoup: null, coupMortelAnnule: false,
    ...extra,
  };
}

export function testCalculateurVariance() {
  titre('Calculateur — fourchette de variance et verdict (± 2,8 % cités de swcalc, en ENVELOPPE sur tous les coups : hypothèse de bornes, sans relevé)');
  egal(VARIANCE_DEGATS_PCT, 2.8, 'la variance citée : ± 2,8 %');
  const coupCalcule = (degats: number, pvActuels: number, bouclier: number) => sortCalcule(sortFixe([degats], pvActuels, bouclier));
  const f = coupCalcule(10000, 0, 0);
  ok(Math.abs(f.degatsMin - 9720) < 1e-6 && Math.abs(f.degatsMax - 10280) < 1e-6, '10 000 de dégâts : de 9 720 à 10 280');
  egal([coupCalcule(-5, 10000, 0).degatsMin, coupCalcule(-5, 10000, 0).degatsMax], [0, 0], 'des dégâts négatifs : fourchette nulle');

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
    'le sort calculé garde l’issue centrale, inchangée');
  ok(c.degatsMin < c.degats && c.degats < c.degatsMax, 'la fourchette encadre la valeur centrale');

  titre('Calculateur — le verdict d’un sort à plusieurs coups : les trois tirages sont encaissés coup par coup');
  const deuxCoups = sortCalcule(sortFixe([5000, 5000], 10000, 0));
  egal([deuxCoups.tue, deuxCoups.verdict], [true, 'incertain'], 'deux coups de 5 000 sur 10 000 PV : le centre tue, pas le tirage bas');
  ok(Math.abs(deuxCoups.degatsMin - 9720) < 1e-6 && Math.abs(deuxCoups.degatsMax - 10280) < 1e-6, '… la fourchette porte sur la somme des coups');
  egal(sortCalcule(sortFixe([5200, 5200], 10000, 0)).verdict, 'tue', 'deux coups de 5 200 : même au plus bas, le second tue');
  egal(sortCalcule(sortFixe([4800, 4800], 10000, 0)).verdict, 'survit', 'deux coups de 4 800 : même au plus haut, il survit');

  // Un coup mortel annulé : le tirage le plus haut peut porter MOINS de dégâts que le centre.
  const annule = sortCalcule(sortFixe([9900], 10000, 0, { coupMortelAnnule: true }));
  egal([annule.verdict, annule.degats], ['survit', 9900], 'un coup de 9 900 sur un défenseur qui annule un coup mortel : il survit aux trois tirages');
  egal([annule.degatsMin, annule.degatsMax], [0, 9900], '… au tirage haut le coup tuait, donc il est annulé : la fourchette va de 0 à 9 900');
  egal(sortCalcule(sortFixe([5200, 5200, 5200], 10000, 0, { coupMortelAnnule: true })).verdict, 'tue',
    'trois coups de 5 200 : le second est annulé, le troisième tue à tous les tirages');

  titre('Calculateur — le verdict quand un coup plus faible en rend un autre plus fort (variance tirée coup par coup, citée de swcalc ; seuil jugé avant chaque coup, règle donnée) : les tirages en escalier');
  // 40 % retirés sous 50 % de PV, jugés avant chaque coup.
  const sousLeSeuil = (coups: number[]) => sortCalcule(sortFixe([], 10000, 0, {
    coups: (passifPct) => coups.map((d) => ({ degats: d * (1 - passifPct / 100), critique: false, skillCom2usId: null })),
    passif: (pvRestantsPct) => ({ passifPct: pvRestantsPct < 50 ? 40 : 0, passif: null, parLAllie: false }),
  }));
  // Tous les coups au même tirage : il survit (au plus bas de 86 PV, sinon le premier coup franchit le seuil).
  // Premier coup au plus bas, second au plus haut : 5 043 PV, encore au-dessus du seuil, puis 5 243 de dégâts entiers.
  const basPuisHaut = sousLeSeuil([5100, 5100]);
  egal([basPuisHaut.tue, basPuisHaut.verdict], [false, 'incertain'],
    'deux coups de 5 100 : un premier coup faible laisse le second entier, qui tue ; « incertain », jamais « survit »');
  ok(Math.abs(basPuisHaut.degatsMax - 10200) < 1e-6 && Math.abs(basPuisHaut.degatsMin - 8160) < 1e-6,
    '… et la fourchette suit : de 8 160 (le centre, seuil franchi) à 10 200 (bas puis haut)');
  // Tous les coups au même tirage : il meurt. Premier coup au plus haut, les suivants au plus bas :
  // le seuil est franchi après le deuxième coup, et le troisième, réduit et faible, ne tue plus.
  const hautPuisBas = sousLeSeuil([2540, 2540, 8300]);
  egal([hautPuisBas.tue, hautPuisBas.verdict], [true, 'incertain'],
    'coups de 2 540, 2 540 et 8 300 : un premier coup fort fait franchir le seuil, le dernier ne tue plus ; « incertain », jamais « tue »');
  egal(sousLeSeuil([3000, 3000, 3000]).verdict, 'survit', 'loin de tout cela : le verdict reste « survit »');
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

export function testCalculateurFicheStatsEnParties() {
  titre('Calculateur — la fiche : les stats en parties (base, runes, lead, invocateur, total) et les leads proposés');
  const lushen = espece(LUSHEN);
  const xingZhe = espece(XING_ZHE);
  const base = monsterBaseStats(lushen);
  const invoc = summonerSkillBonus(DEFAULT_DAMAGE_SETUP.summonerSkills, lushen.element);
  const saisie = avecSaisie(ficheDeLEspece(String(lushen.id)), { bonus: { hp: 12345, atk: 1900, spd: 62, cr: 70, cd: 140 } });
  const lead = (stat: LeaderSkillStat, pct: number): DamageSetup => ({ ...DEFAULT_DAMAGE_SETUP, leaderSkill: { stat, pct } });
  const somme = (d: DetailStatDeLaFiche | undefined) => (d ? d.base + d.runes + d.lead + d.invocateur : NaN);

  // Les leads proposés : ceux des stats que la fiche saisit, donc que le calcul lit.
  egal(leadsProposes('attaquant'), ['HP', 'Attack Power', 'Defense', 'Attack Speed', 'Critical Rate', 'Critical DMG'],
    'l’attaquant : six leads, dans l’ordre des lignes du tableau');
  egal(leadsProposes('defenseur'), ['HP', 'Attack Power', 'Defense', 'Attack Speed'],
    'le défenseur : ni Tx critiq. ni Dgts critiq., que sa fiche ne saisit pas');
  ok(leadsProposes('attaquant').every((l) => (LEADER_SKILL_STATS as readonly string[]).includes(l)),
    'chaque lead proposé est un lead du réglage « Dégâts réels »');

  // Sans lead : la colonne Lead est vide, l'invocateur porte sur la base.
  const sansLead = detailDesStats('attaquant', saisie, lushen, DEFAULT_DAMAGE_SETUP);
  egal(Object.keys(sansLead), ['hp', 'atk', 'def', 'spd', 'cr', 'cd'], 'l’attaquant : six lignes');
  egal(Object.keys(detailDesStats('defenseur', saisie, lushen, DEFAULT_DAMAGE_SETUP)), ['hp', 'atk', 'def', 'spd'], 'le défenseur : quatre');
  egal([sansLead.atk?.base, sansLead.atk?.runes, sansLead.atk?.lead], [base.atk, 1900, 0], 'ATQ : la base du bestiaire, les runes saisies, aucun lead');
  egal(sansLead.atk?.invocateur, (base.atk * invoc.pct.atk) / 100, 'ATQ : la part des compétences d’invocateur, en % de la base (élément compris)');
  egal(sansLead.def?.runes, 0, 'une stat jamais saisie : 0 de runes');

  // Le lead : sur sa stat seulement, en % de la base.
  const leadAtq = detailDesStats('attaquant', saisie, lushen, lead('Attack Power', 33));
  egal(leadAtq.atk?.lead, (base.atk * 33) / 100, 'lead ATQ 33 % : 33 % de la base dans la colonne Lead de l’ATQ');
  egal([leadAtq.hp?.lead, leadAtq.def?.lead, leadAtq.spd?.lead, leadAtq.cr?.lead, leadAtq.cd?.lead], [0, 0, 0, 0, 0], '… et rien sur les autres lignes');
  egal(leadAtq.atk?.total, base.atk + 1900 + Math.ceil((base.atk * (33 + invoc.pct.atk)) / 100),
    'le total : base + runes + UN arrondi au supérieur de la somme lead + invocateur');
  egal((leadAtq.atk?.total ?? 0) - (sansLead.atk?.total ?? 0), Math.ceil((base.atk * (33 + invoc.pct.atk)) / 100) - Math.ceil((base.atk * invoc.pct.atk) / 100),
    '… donc choisir le lead change le total');

  // Le total est celui que le calcul lit, pas une somme refaite pour l'écran.
  for (const reglage of [DEFAULT_DAMAGE_SETUP, lead('HP', 44), lead('Attack Speed', 24), lead('Defense', 25)]) {
    const d = detailDesStats('attaquant', saisie, lushen, reglage);
    const c = combattantDeLaFiche(saisie, lushen);
    const debut = statsDebutCombat(c.stats, reglage, c.propres, c.element);
    const nom = reglage.leaderSkill ? `${reglage.leaderSkill.stat} ${reglage.leaderSkill.pct} %` : 'sans lead';
    egal([d.hp?.total, d.atk?.total, d.def?.total, d.spd?.total], [debut.hp, debut.atk, debut.def, debut.spd], `${nom} : les quatre totaux sont ceux de statsDebutCombat`);
    ok((['hp', 'atk', 'def', 'spd'] as const).every((s) => { const ecart = (d[s]?.total ?? NaN) - somme(d[s]); return ecart >= 0 && ecart < 1; }),
      `${nom} : base + runes + lead + invocateur font le total, à moins d’un point (l’arrondi)`);
  }

  // Un set d'aura de la fiche entre dans le total, dans aucune colonne.
  const avecFight = avecSets(saisie, 'fight', 1);
  const fight = detailDesStats('attaquant', avecFight, lushen, DEFAULT_DAMAGE_SETUP);
  egal(fight.atk?.total, base.atk + 1900 + Math.ceil((base.atk * (invoc.pct.atk + 8)) / 100), 'un set Fight sur la fiche : + 8 % de la base dans le total de l’ATQ');
  egal([fight.atk?.lead, fight.atk?.invocateur], [sansLead.atk?.lead, sansLead.atk?.invocateur], '… ni dans la colonne Lead ni dans la colonne Invoc.');
  egal(fight.hp?.total, sansLead.hp?.total, '… et rien sur les PV');

  // Tx critiq. et Dgts critiq. : en points, ajoutés au total de la fiche.
  egal([sansLead.cr?.base, sansLead.cr?.runes, sansLead.cr?.lead, sansLead.cr?.invocateur, sansLead.cr?.total], [base.cr, 70, 0, 0, base.cr + 70],
    'Tx critiq. sans lead : la base et les runes, rien d’autre');
  egal([sansLead.cd?.invocateur, sansLead.cd?.total], [invoc.cdPoints, base.cd + 140 + invoc.cdPoints], 'Dgts critiq. : les points des compétences d’invocateur s’ajoutent');
  const leadCr = detailDesStats('attaquant', saisie, lushen, lead('Critical Rate', 24));
  egal([leadCr.cr?.lead, leadCr.cr?.total, leadCr.cd?.lead], [24, base.cr + 70 + 24, 0], 'lead Tx critiq. 24 % : 24 points sur le Tx critiq. seul');
  const leadCd = detailDesStats('attaquant', saisie, lushen, lead('Critical DMG', 25));
  egal([leadCd.cd?.lead, leadCd.cd?.total], [25, base.cd + 140 + 25 + invoc.cdPoints], 'lead Dgts critiq. 25 % : 25 points sur les Dgts critiq.');
  egal(detailDesStats('defenseur', saisie, lushen, lead('Critical Rate', 24)), detailDesStats('defenseur', saisie, lushen, DEFAULT_DAMAGE_SETUP),
    'un lead que le défenseur ne propose pas ne change aucune de ses lignes');
  egal(detailDesStats('attaquant', saisie, lushen, lead('Resistance', 41)), sansLead, 'un lead Résistance, hors de la liste : aucune ligne ne change');

  // Ce que le tableau affiche est ce que le coup lit : le même sort, calculé avec le lead ou avec ses points saisis.
  const attaquant = { monstre: lushen, detail: fiche(LUSHEN) };
  const defenseur = { monstre: xingZhe, detail: fiche(XING_ZHE) };
  const etat = (bonusCd: number, reglage: DamageSetup, reglageDefenseur: DamageSetup = DEFAULT_DAMAGE_SETUP): EtatCalculateur => ({
    ...ETAT_CALCULATEUR_INITIAL,
    attaquant: avecSaisie(ficheDeLEspece(String(lushen.id)), { bonus: { atk: 1900, cr: 70, cd: bonusCd } }),
    defenseur: avecSaisie(ficheDeLEspece(String(xingZhe.id)), { bonus: { hp: 9000, def: 500 } }),
    reglageAttaquant: { ...reglage, skillCom2usId: FLYING_CARDS },
    reglageDefenseur,
  });
  const critique = (e: EtatCalculateur) => { const c = calculDeLEtat(e, attaquant, defenseur, () => null); return c.pret ? c.affrontement.critique.degats : NaN; };
  ok(critique(etat(140, DEFAULT_DAMAGE_SETUP)) > 0, 'précondition : Flying Cards inflige des dégâts critiques');
  ok(Math.abs(critique(etat(140, lead('Critical DMG', 25))) - critique(etat(165, DEFAULT_DAMAGE_SETUP))) < 1e-6,
    'un lead Dgts critiq. 25 % frappe comme 25 points de plus saisis : il s’ajoute au total de la fiche');
  ok(critique(etat(140, lead('Critical DMG', 25))) > critique(etat(140, DEFAULT_DAMAGE_SETUP)), '… et frappe plus fort que sans lead');

  // Le lead du défenseur : ses PV max au combat sont le total de sa ligne.
  const leadPv = lead('HP', 44);
  const calcul = calculDeLEtat(etat(140, DEFAULT_DAMAGE_SETUP, leadPv), attaquant, defenseur, () => null);
  const lignesDefenseur = detailDesStats('defenseur', etat(140, DEFAULT_DAMAGE_SETUP, leadPv).defenseur, xingZhe, leadPv);
  egal(calcul.pret && calcul.affrontement.pvMax, lignesDefenseur.hp?.total, 'lead PV 44 % du défenseur : ses PV max au combat sont le total de sa ligne PV');
  const sansLeadPv = calculDeLEtat(etat(140, DEFAULT_DAMAGE_SETUP), attaquant, defenseur, () => null);
  ok(calcul.pret && sansLeadPv.pret && calcul.affrontement.pvMax > sansLeadPv.affrontement.pvMax, '… et dépassent ceux du défenseur sans lead');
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
  egal([importee.saisie.setsShield, setsPortes(importee.saisie)], [0, 0],
    'en attaque, le set Shield des runes ne suit pas : la fiche ne le montre pas, il n’occupe pas son compteur');
  egal(importee.saisie.lignesArtefacts, [{ code: 304, value: 9 }, { code: 222, value: 20 }],
    'les lignes d’artéfact que l’attaque lit, cumulées sur les deux pièces (14 + 6) ; la ligne de soin (404) ne suit pas');
  egal(importee.saisie.relique, relique.unique, 'la propriété unique de la relique suit (Conquête, lue en attaque)');

  // Le même build posé en défense : ses lignes d'attaque et sa Conquête n'y font rien.
  const enDefense = ficheDuBuild(lushen, gear, SOURCE_IMPORT, 'defenseur');
  egal([enDefense.saisie.lignesArtefacts, enDefense.saisie.relique], [[], undefined],
    'en défense, la fiche ne garde ni les lignes d’attaque ni la Conquête');
  egal([enDefense.saisie.setsShield, enDefense.saisie.bonus.hp], [1, importee.saisie.bonus.hp], '… ses stats restent, et son set Shield est compté');
  // Un set d'aura que la fiche ne montre pas (Accuracy, Tolerance) ne suit pas : le compteur dit ce que la fiche montre.
  const troisSets: GearSet = {
    ...gear,
    runes: [
      rune(1, 1, [3, 160], [[4, 20]], 'fight'),
      rune(2, 2, [4, 63], [[10, 20]], 'fight'),
      rune(3, 3, [5, 160], [[4, 14]], 'accuracy'),
      rune(4, 4, [10, 80], [[4, 16]], 'accuracy'),
      rune(5, 5, [1, 2448], [[4, 12]], 'tolerance'),
      rune(6, 6, [4, 63], [[9, 11]], 'tolerance'),
    ],
  };
  for (const role of ['attaquant', 'defenseur'] as const) {
    const f = ficheDuBuild(lushen, troisSets, SOURCE_IMPORT, role);
    egal([f.saisie.setsAura, setsPortes(f.saisie), setsMaxPour(f.saisie, 'enhance')], [{ fight: 1 }, 1, 2],
      `${role} · Fight, Accuracy et Tolerance importés : la fiche garde Fight, compte 1 set et en laisse 2 à saisir`);
  }
  // Le jeu accumule les rolls en virgule flottante : la fiche porte la valeur qu'il affiche.
  const dixiemes: GearSet = { ...gear, artifacts: [artefact(11, [[218, 0.3]]), { ...artefact(12, [[218, 0.6]]), kind: 'archetype' }] };
  egal(0.3 + 0.6, 0.8999999999999999, 'précondition : 0,3 + 0,6 ne font pas 0,9 en virgule flottante');
  egal(ficheDuBuild(lushen, dixiemes, SOURCE_IMPORT, 'attaquant').saisie.lignesArtefacts, [{ code: 218, value: 0.9 }],
    'deux lignes à 0,3 et 0,6 : la fiche importée porte 0,9, pas 0,8999999999999999');
  egal(setsDeLaFiche('attaquant').includes('shield'), false, 'la fiche de l’attaquant ne montre pas Shield');
  egal(setsDeLaFiche('defenseur').includes('shield'), true, '… celle du défenseur si');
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
      ...(['fire', 'water', 'wind', 'light', 'dark'] as const).map((el) =>
        defenseOpposee(defenseur, { reglage: buffs, pvRestantsPct: 100 }, { elementAttaquant: el, pvRestantsPct: 100 })),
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

  // Choisir un type pose la propriété du jeu pour ce type : ni tranche ni pourcentage à saisir.
  for (const type of new Set([...typesDeReliqueProposes('attaquant'), ...typesDeReliqueProposes('defenseur')]))
    egal(reliqueChoisie(type), relicUniqueAuNiveau(type, 0), `type ${type} : la première propriété choisie est celle d’une relique +0`);
  egal(reliqueChoisie(1), { type: 1, tranche: 2500, percent: 1 }, 'Conquête · ATQ : 1 % par tranche de 2 500 à +0');
  egal(reliqueChoisie(8), { type: 8, tranche: 2500, percent: 2 }, 'Bravoure · DEF : 2 % par tranche de 2 500 à +0 (règle donnée par l’utilisateur : le pourcentage suit la propriété)');
  // Changer de type garde le niveau de la relique décrite, pas ses nombres.
  const aPlus9 = relicUniqueAuNiveau(2, 9)!;
  egal(reliqueChoisie(8, aPlus9), { type: 8, tranche: 1000, percent: 2 }, 'de Conquête · DEF à Bravoure · DEF, relique +9 : même niveau, le pourcentage devient celui de Bravoure');
  egal(reliqueChoisie(3, aPlus9), { type: 3, tranche: 18000, percent: 1 }, 'de la DEF aux PV, relique +9 : même niveau, la tranche devient celle des PV');
  egal(reliqueChoisie(1, { type: 2, tranche: 1234, percent: 1 }), relicUniqueAuNiveau(1, 0), 'une pièce hors de l’échelle connue : le nouveau type repart du niveau +0');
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
    allieReducteur: '987',
    renvoiDeDegats: true,
    passifDesactive: true,
  };
  egal(lireEtatCalculateur(JSON.stringify(etat)), JSON.parse(JSON.stringify(etat)), 'aller-retour : l’état écrit se relit à l’identique');

  // Un état gardé avec des sets que la fiche ne montre pas : ils ne se relisent pas, le compteur reste celui de l'écran.
  const setsCaches = lireEtatCalculateur(JSON.stringify({
    ...etat,
    attaquant: { ...etat.attaquant, saisie: { ...etat.attaquant.saisie, setsAura: { fight: 1, accuracy: 1 }, setsShield: 1 } },
    defenseur: { ...etat.defenseur, saisie: { ...etat.defenseur.saisie, setsAura: { tolerance: 1 }, setsShield: 2 } },
  }));
  egal(
    [setsCaches.attaquant.saisie.setsAura, setsCaches.attaquant.saisie.setsShield, setsPortes(setsCaches.attaquant.saisie)],
    [{ fight: 1 }, 0, 1],
    'en attaque : ni Accuracy ni Shield ne se relisent, la fiche compte 1 set',
  );
  egal(
    [setsCaches.defenseur.saisie.setsAura, setsCaches.defenseur.saisie.setsShield, setsPortes(setsCaches.defenseur.saisie)],
    [{}, 2, 2],
    'en défense : Tolerance ne se relit pas, Shield si, la fiche compte 2 sets',
  );

  // Chaque partie illisible repart de son défaut, sans emporter les autres.
  const abime = {
    ...etat,
    attaquant: { monstreId: 12 },
    reglageAttaquant: { ...etat.reglageAttaquant, critMode: 'nimportequoi' },
    pvRestantsPct: 250,
    alliesShield: [{ monstreId: '1', sets: 9 }, { monstreId: '', sets: 1 }, 'x', ...Array.from({ length: 8 }, (_, i) => ({ monstreId: `a${i}`, sets: 1 }))],
    bouclierEnPlus: -40,
    allieReducteur: 12,
    renvoiDeDegats: 'oui',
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
  egal(
    [relu.bouclierEnPlus, relu.allieReducteur, relu.renvoiDeDegats, relu.passifDesactive],
    [0, null, false, false],
    'bouclier négatif, allié illisible, interrupteurs illisibles : défauts',
  );
  egal(lireEtatCalculateur(JSON.stringify({ ...etat, allieReducteur: '' })).allieReducteur, null, 'un allié sans espèce : aucun allié');
  // Un état gardé avant le choix de l'allié portait une réduction en % : elle n'est plus lue.
  const ancien = lireEtatCalculateur(JSON.stringify({ ...etat, allieReducteur: undefined, renvoiDeDegats: undefined, reductionSaisiePct: 20 }));
  egal([ancien.allieReducteur, ancien.renvoiDeDegats, 'reductionSaisiePct' in ancien], [null, false, false], 'un état d’avant ces champs : ni allié ni buff, et l’ancien pourcentage saisi est écarté');

  const ficheAbimee = {
    monstreId: '123',
    base: { hp: 1, atk: 2 },
    saisie: {
      bonus: { atk: 'mille', cd: 120, vitesse: 3 },
      setsAura: { fight: 8, inconnu: 2 },
      setsShield: 2.6,
      lignesArtefacts: [{ code: 222, value: 20 }, { code: 222, value: 5 }, { code: 999, value: 5 }, { code: 224, value: -1 }, 'x'],
      relique: { type: 99, tranche: 500, percent: 1 },
    },
  };
  const fichesRelues = lireEtatCalculateur(JSON.stringify({ ...etat, attaquant: ficheAbimee, defenseur: ficheAbimee }));
  const saisie = fichesRelues.attaquant;
  egal(saisie.base, null, 'une base incomplète : celle du bestiaire');
  egal(saisie.saisie.bonus, { cd: 120 }, 'un bonus illisible ou d’une stat inconnue est écarté');
  egal(saisie.saisie.setsAura, { fight: 3 }, 'huit sets : ramenés à trois ; un set inconnu est écarté');
  egal(fichesRelues.defenseur.saisie.setsShield, 3, 'un nombre de sets à virgule est arrondi (Shield, en défense)');
  egal(saisie.saisie.lignesArtefacts, [{ code: 222, value: 20 }], 'ligne en double, code inconnu, valeur négative : écartés');
  egal(saisie.saisie.relique, undefined, 'une propriété unique de type inconnu : aucune relique');

  // Une sauvegarde de session emporte l'état du calculateur, comme le reste du travail.
  const session = lireSession(ecrireSession(composerSession({
    maintenant: new Date('2026-12-27T10:00:00Z'),
    versionApp: '2.9.0',
    stockage: { [CLE_CALCULATEUR_DEGATS]: JSON.stringify(etat) },
    compte: null,
    memoire: {},
    optimizer: null,
  })));
  ok(session.ok, 'la session qui porte l’état du calculateur se relit');
  const voyage = session.ok ? session.session.stockage[CLE_CALCULATEUR_DEGATS as (typeof CLES_SESSION)[number]] : undefined;
  egal(lireEtatCalculateur(voyage ?? null), JSON.parse(JSON.stringify(etat)), 'l’état du calculateur voyage dans une session et s’y relit à l’identique');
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

  const avecAllie = avecAllieReducteur(depart, '7');
  egal(avecAllie.allieReducteur, '7', 'choisir un allié qui réduit les dégâts');
  egal(avecAllieReducteur(avecAllie, null).allieReducteur, null, '… puis « Aucun »');
  egal(avecFiche(avecAllie, 'defenseur', ficheDeLEspece('4')).allieReducteur, '7', 'changer de défenseur garde l’allié : il vaut pour toute son équipe');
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

  // L'allié qui réduit les dégâts : son passif concourt avec celui du défenseur, le plus fort seul.
  const darion = espece(DARION_2A);
  const dias = espece(DIAS);
  const bestiaire = (id: string) => [darion, dias, lushen, xingZhe].find((m) => String(m.id) === id) ?? null;
  const avecDarion = calculDeLEtat(avecAllieReducteur(etat, String(darion.id)), attaquant, defenseur, bestiaire);
  egal(avecDarion.pret && [avecDarion.reductionDeLAllie?.skillCom2usId, avecDarion.reductionDeLAllie?.regle.pct], [6664, 30],
    'Darion (second éveil) choisi comme allié : Knighthood, 30 %');
  egal(avecDarion.pret && [avecDarion.affrontement.oppose.passifPct, avecDarion.affrontement.oppose.parLAllie], [35, false],
    '30 % de l’allié sous 35 % de passif : le passif de Xing Zhe reste, sans cumul');
  const darionSeul = calculDeLEtat({ ...avecAllieReducteur(etat, String(darion.id)), passifDesactive: true }, attaquant, defenseur, bestiaire);
  egal(darionSeul.pret && [darionSeul.affrontement.oppose.passifPct, darionSeul.affrontement.oppose.parLAllie], [30, true],
    'passifs du défenseur verrouillés : le passif de l’allié compte toujours, 30 %');
  ok(darionSeul.pret && coupe.pret && Math.abs(darionSeul.affrontement.critique.degats - coupe.affrontement.critique.degats * 0.7) < 1e-6,
    '… et les dégâts perdent 30 %');
  const avecDias = calculDeLEtat({ ...avecAllieReducteur(etat, String(dias.id)), passifDesactive: true }, attaquant, defenseur, bestiaire);
  egal(avecDias.pret && avecDias.affrontement.oppose.passifPct, 15, 'Dias comme allié : 15 % (sa réduction face à la Lumière ne vaut que pour lui)');
  const sansPassifPourAllies = calculDeLEtat(avecAllieReducteur(etat, String(lushen.id)), attaquant, defenseur, bestiaire);
  egal(sansPassifPourAllies.pret && sansPassifPourAllies.reductionDeLAllie, null, 'un allié dont le passif ne protège pas ses alliés : aucune réduction');
  egal(reductionDeLAllieChoisi(avecAllieReducteur(etat, 'inconnu'), bestiaire), null, 'un allié inconnu du bestiaire : aucune réduction');
  egal(reductionDeLAllieChoisi(etat, bestiaire), null, 'aucun allié choisi : aucune réduction');
  egal(
    alliesReducteurs(monstersJson() as Monster[]).map((m) => m.com2usId).sort((a, b) => (a ?? 0) - (b ?? 0)),
    [10814, DARION_2A, DIAS, 35611, 35814, 36211, 36414],
    'les alliés proposés : Priz, Darion (le second éveil seul : l’éveil simple n’est pas proposé, choix donné par l’utilisateur), Dias, Himmel, Fern, Kiel et Ruhe',
  );

  // Le buff Renvoi de dégâts : une réduction à part, qui multiplie.
  const renvoi = calculDeLEtat({ ...etat, renvoiDeDegats: true }, attaquant, defenseur, bestiaire);
  egal(renvoi.pret && renvoi.affrontement.oppose.facteurRenvoi, 0.7, 'buff Renvoi de dégâts posé : un facteur de 0,7');
  ok(renvoi.pret && Math.abs(renvoi.affrontement.critique.degats - calcul.affrontement.critique.degats * 0.7) < 1e-6,
    'CITÉ de swcalc, non mesuré : les dégâts perdent encore 30 %, en plus des 35 % du passif');
  egal(calcul.affrontement.oppose.facteurRenvoi, 1, 'sans le buff : aucun facteur');

  // Les sets Shield des alliés, par leurs PV de base ; une espèce inconnue ne compte pas.
  const pvDarion = monsterBaseStats(darion).hp;
  const boucliers = calculDeLEtat(
    { ...etat, alliesShield: [{ monstreId: String(darion.id), sets: 2 }, { monstreId: 'inconnu', sets: 3 }], bouclierEnPlus: 500 },
    attaquant, defenseur, bestiaire,
  );
  egal(boucliers.pret && boucliers.affrontement.bouclier, (monsterBaseStats(xingZhe).hp * 15) / 100 + (pvDarion * 15 * 2) / 100 + 500,
    'bouclier : le sien, deux sets d’un allié (15 % de ses PV de base chacun), 500 d’un sort ; l’allié inconnu ne compte pas');

  // Les hausses de stats des passifs du DÉFENSEUR comptent : Dark Guardian
  // (2565, DEF + 50 %, toujours actif) sur Varus au second éveil.
  const gardien = espece(VARUS_2A);
  const ficheGardien = fiche(VARUS_2A);
  const profils = modificateursDuMonstre(ficheGardien).combatStats;
  ok(profils.some((p) => p.skillCom2usId === 2565 && p.source === 'toujours'), 'précondition : Dark Guardian est un passif de stats toujours actif');
  const etatGardien = { ...etat, defenseur: avecSaisie(ficheDeLEspece(String(gardien.id)), { bonus: { hp: 9000, def: 500 } }) };
  const contreGardien = calculDeLEtat(etatGardien, attaquant, { monstre: gardien, detail: ficheGardien }, () => null);
  const combattantGardien = combattantDeLaFiche(etatGardien.defenseur, gardien);
  egal(contreGardien.pret && contreGardien.affrontement.defenseur.def, defenseurAuCombat(combattantGardien, DEFAULT_DAMAGE_SETUP, profils).def,
    'la DEF du défenseur compte ses propres passifs de stats');
  ok(defenseurAuCombat(combattantGardien, DEFAULT_DAMAGE_SETUP, profils).def > defenseurAuCombat(combattantGardien, DEFAULT_DAMAGE_SETUP).def,
    '… et elle est plus haute que sans eux');
  // Oubli verrouille TOUS les passifs (« Passive skills will be locked ») : ses stats de passif tombent aussi.
  const gardienVerrouille = calculDeLEtat({ ...etatGardien, passifDesactive: true }, attaquant, { monstre: gardien, detail: ficheGardien }, () => null);
  egal(gardienVerrouille.pret && gardienVerrouille.affrontement.defenseur.def, defenseurAuCombat(combattantGardien, DEFAULT_DAMAGE_SETUP).def,
    'passifs verrouillés : la DEF du défenseur ne compte plus ses passifs de stats');

  // Les protections du défenseur : First Aid de Camilla divise le coup critique reçu, sauf passifs verrouillés.
  const camilla = espece(CAMILLA);
  const cibleCamilla = { monstre: camilla, detail: fiche(CAMILLA) };
  const etatCamilla = { ...etat, defenseur: avecSaisie(ficheDeLEspece(String(camilla.id)), { bonus: { hp: 9000, def: 500 } }) };
  const contreCamilla = calculDeLEtat(etatCamilla, attaquant, cibleCamilla, () => null);
  const camillaVerrouillee = calculDeLEtat({ ...etatCamilla, passifDesactive: true }, attaquant, cibleCamilla, () => null);
  egal(
    contreCamilla.pret && [contreCamilla.reductions.protections.map((p) => p.skillCom2usId), contreCamilla.affrontement.oppose.facteurCritique],
    [[6011], 0.5],
    'la protection de Camilla est lue sur sa fiche, et comptée : coup critique × 0,5',
  );
  egal(camillaVerrouillee.pret && camillaVerrouillee.affrontement.oppose.facteurCritique, 1, 'passifs verrouillés : sa protection ne compte plus');
  ok(
    contreCamilla.pret && camillaVerrouillee.pret &&
      Math.abs(contreCamilla.affrontement.critique.degats - camillaVerrouillee.affrontement.critique.degats * 0.5) < 1e-6,
    '… et le coup critique retrouve le double',
  );
  // Un sort qui ne peut pas être critique (la bombe de Seara) : First Aid ne joue sur aucun des deux coups.
  const seara = espece(SEARA);
  const bombe = calculDeLEtat(
    { ...etatCamilla, attaquant: avecSaisie(ficheDeLEspece(String(seara.id)), { bonus: { atk: 1700 } }), reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: FATE_OF_DESTRUCTION } },
    { monstre: seara, detail: fiche(SEARA) }, cibleCamilla, () => null,
  );
  egal(
    bombe.pret && [bombe.sort.skillCom2usId, bombe.critPossible, bombe.affrontement.normal.degats > 0, bombe.affrontement.critique.degats === bombe.affrontement.normal.degats],
    [FATE_OF_DESTRUCTION, false, true, true],
    'Fate of Destruction ne peut pas être critique : le « coup critique » calculé est le coup normal, First Aid n’y touche pas',
  );

  // Un sort qui ignore les effets bénéfiques qui réduisent les dégâts : Dragon's Might de Laika passe le bouclier.
  const laika = espece(LAIKA);
  const quiIgnore = calculDeLEtat(
    { ...etat, attaquant: avecSaisie(ficheDeLEspece(String(laika.id)), { bonus: { atk: 1700, cd: 120 } }), reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: DRAGONS_MIGHT } },
    { monstre: laika, detail: fiche(LAIKA) }, defenseur, () => null,
  );
  egal(
    quiIgnore.pret && [quiIgnore.ignoreLesReductions, quiIgnore.affrontement.bouclier > 0, quiIgnore.affrontement.critique.bouclierAbsorbe, quiIgnore.affrontement.oppose.passifPct],
    [true, true, 0, 35],
    'RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : le set Shield de Xing Zhe est posé mais n’absorbe rien, son passif compte toujours',
  );
  ok(calcul.affrontement.critique.bouclierAbsorbe > 0, '… alors que Flying Cards, lui, entame ce bouclier');

  // Les coups qui ignorent les effets de survie se lisent sur la FICHE de l'attaquant : un sort le dit de lui-même,
  // ou un passif le dit de toutes les attaques de son porteur.
  const garo = espece(GARO);
  const etatGaro = { ...etat, pvRestantsPct: 1, defenseur: avecSaisie(ficheDeLEspece(String(garo.id)), { bonus: { hp: 9000, def: 500 } }) };
  const surGaro = (com2usId: number, skillCom2usId: number) => {
    const monstre = espece(com2usId);
    const lu = calculDeLEtat(
      { ...etatGaro, attaquant: avecSaisie(ficheDeLEspece(String(monstre.id)), { bonus: { atk: 1700, cd: 120 } }), reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId } },
      { monstre, detail: fiche(com2usId) }, { monstre: garo, detail: fiche(GARO) }, () => null,
    );
    const coups = lu.pret ? lu.affrontement.critique.coups : [];
    return lu.pret && [coups.map((c) => c.annule), coups.every((c) => c.passeLaSurvie), lu.affrontement.critique.verdict];
  };
  egal(surGaro(LUSHEN, FLYING_CARDS), [[true], false, 'survit'], 'Flying Cards sur Garo à 1 % de PV : le coup mortel est annulé');
  egal(
    surGaro(SURTR, SUMMARY_CONVICTION),
    [[false], true, 'tue'],
    'CHOIX PAR DÉFAUT ACCEPTÉ PAR L’UTILISATEUR, sans relevé : Summary Conviction (Surtr), qui ignore les effets résistant à la mort, n’est pas annulé',
  );
  egal(
    surGaro(YUJI_ITADORI_EAU, TRIPLE_ASSAULT),
    [[false, false, false], true, 'tue'],
    '… Triple Assault (Yuji Itadori Eau) non plus : son passif Soul Strike, lu sur sa fiche, le dit de toutes ses attaques',
  );

  // Une attaque qui n'active pas les passifs des ennemis les verrouille d'elle-même : Fiery Path de Jaara le dit de
  // toutes ses attaques, Final Touch de Hanwul de la sienne.
  const jaara = espece(JAARA);
  const parJaara = { monstre: jaara, detail: fiche(JAARA) };
  const etatJaara: EtatCalculateur = {
    ...etat,
    attaquant: avecSaisie(ficheDeLEspece(String(jaara.id)), { bonus: { atk: 1700, cd: 120 } }),
    reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: ARCANE_BLAST },
  };
  const jaaraSurXingZhe = calculDeLEtat(etatJaara, parJaara, defenseur, () => null);
  const jaaraSousOubli = calculDeLEtat({ ...etatJaara, passifDesactive: true }, parJaara, defenseur, () => null);
  egal([calcul.verrouDesPassifs, coupe.pret && coupe.verrouDesPassifs], [null, 'ecran'], 'Flying Cards (Lushen) : aucun verrou, ou celui de l’écran');
  egal(
    jaaraSurXingZhe.pret && [jaaraSurXingZhe.verrouDesPassifs, jaaraSurXingZhe.affrontement.oppose.passifPct, jaaraSurXingZhe.reductions.passifs.length],
    ['sort', 0, 1],
    'RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : l’attaque de Jaara coupe la réduction permanente de Xing Zhe (35 % sinon), que la fiche continue de nommer',
  );
  egal(
    jaaraSurXingZhe.pret && jaaraSousOubli.pret &&
      [jaaraSousOubli.verrouDesPassifs, jaaraSurXingZhe.affrontement.critique.degats === jaaraSousOubli.affrontement.critique.degats],
    ['sort', true],
    '… ses dégâts sont ceux qu’elle fait sur un Xing Zhe aux passifs verrouillés, et le verrou du sort prime sur celui de l’écran',
  );
  ok(
    jaaraSurXingZhe.pret && jaaraSurXingZhe.affrontement.bouclier > 0 && jaaraSurXingZhe.affrontement.critique.bouclierAbsorbe > 0,
    '… le set Shield de Xing Zhe, qui n’est pas un passif, absorbe toujours',
  );
  const jaaraEtDarion = calculDeLEtat(avecAllieReducteur(etatJaara, String(darion.id)), parJaara, defenseur, bestiaire);
  egal(
    jaaraEtDarion.pret && [jaaraEtDarion.reductionDeLAllie?.skillCom2usId, jaaraEtDarion.affrontement.oppose.passifPct, jaaraEtDarion.affrontement.oppose.parLAllie],
    [6664, 0, false],
    'HYPOTHÈSE lue dans le texte (« passive effects of all enemies ») : le passif de l’allié Darion n’est pas activé non plus (30 % sinon), il reste nommé',
  );
  egal(
    surGaro(JAARA, ARCANE_BLAST),
    [[false], false, 'tue'],
    'HYPOTHÈSE, même lecture : le coup mortel annulé de Garo ne joue pas sous son attaque',
  );
  const jaaraSurGardien = calculDeLEtat({ ...etatGardien, attaquant: etatJaara.attaquant, reglageAttaquant: etatJaara.reglageAttaquant }, parJaara, { monstre: gardien, detail: ficheGardien }, () => null);
  egal(
    jaaraSurGardien.pret && jaaraSurGardien.affrontement.defenseur.def,
    defenseurAuCombat(combattantGardien, DEFAULT_DAMAGE_SETUP).def,
    'HYPOTHÈSE, même lecture : la DEF du défenseur ne compte plus ses passifs de stats',
  );
  const hanwul = espece(HANWUL);
  const parHanwul = (skillCom2usId: number) => {
    const lu = calculDeLEtat(
      { ...etat, attaquant: avecSaisie(ficheDeLEspece(String(hanwul.id)), { bonus: { atk: 1700, cd: 120 } }), reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId } },
      { monstre: hanwul, detail: fiche(HANWUL) }, defenseur, () => null,
    );
    return lu.pret && [lu.sort.skillCom2usId, lu.verrouDesPassifs, lu.affrontement.oppose.passifPct];
  };
  egal(
    [parHanwul(FINAL_TOUCH), parHanwul(MARK_OF_BRUSH_TIP)],
    [[FINAL_TOUCH, 'sort', 0], [MARK_OF_BRUSH_TIP, null, 35]],
    'HYPOTHÈSE (la règle donnée ne nomme que Jaara) : Final Touch de Hanwul, dont le texte dit la même chose, verrouille de même ; son S1 non',
  );

  // Un défenseur qui ne reçoit pas de coup critique : Kinki toujours, Ciri d'un attaquant plus lent au combat.
  const kinki = espece(KINKI);
  const cibleKinki = { monstre: kinki, detail: fiche(KINKI) };
  const etatKinki = { ...etat, defenseur: avecSaisie(ficheDeLEspece(String(kinki.id)), { bonus: { hp: 9000, def: 500 } }) };
  const surKinki = calculDeLEtat(etatKinki, attaquant, cibleKinki, () => null);
  egal(
    surKinki.pret && [surKinki.critPossible, surKinki.critiqueInterdit?.skillCom2usId, surKinki.affrontement.critique === surKinki.affrontement.normal],
    [false, 15014, true],
    'Flying Cards sur Kinki : pas de coup critique, le calcul nomme le passif qui l’interdit, et le sort n’a qu’une issue',
  );
  const kinkiSousOubli = calculDeLEtat({ ...etatKinki, passifDesactive: true }, attaquant, cibleKinki, () => null);
  egal(
    kinkiSousOubli.pret && [kinkiSousOubli.critPossible, kinkiSousOubli.critiqueInterdit, kinkiSousOubli.affrontement.critique.degats > kinkiSousOubli.affrontement.normal.degats],
    [true, null, true],
    'passifs de Kinki verrouillés : le coup critique revient',
  );
  const jaaraSurKinki = calculDeLEtat({ ...etatKinki, attaquant: etatJaara.attaquant, reglageAttaquant: etatJaara.reglageAttaquant }, parJaara, cibleKinki, () => null);
  egal(
    jaaraSurKinki.pret && [jaaraSurKinki.verrouDesPassifs, jaaraSurKinki.critPossible, jaaraSurKinki.critiqueInterdit],
    ['sort', true, null],
    'HYPOTHÈSE, même lecture que pour ses autres passifs : sous l’attaque de Jaara, le passif de Kinki n’interdit rien',
  );
  const bombeSurKinki = calculDeLEtat(
    { ...etatKinki, attaquant: avecSaisie(ficheDeLEspece(String(seara.id)), { bonus: { atk: 1700 } }), reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: FATE_OF_DESTRUCTION } },
    { monstre: seara, detail: fiche(SEARA) }, cibleKinki, () => null,
  );
  egal(
    bombeSurKinki.pret && [bombeSurKinki.critPossible, bombeSurKinki.critiqueInterdit],
    [false, null],
    'un sort sans coup critique (la bombe de Seara) : Kinki ne lui retire rien, aucun passif n’est nommé',
  );
  const ciri = espece(CIRI_EAU);
  const surCiri = (vitEnPlus: number) => {
    const lu = calculDeLEtat(
      { ...etat, defenseur: avecSaisie(ficheDeLEspece(String(ciri.id)), { bonus: { hp: 9000, def: 500, spd: vitEnPlus } }) },
      attaquant, { monstre: ciri, detail: fiche(CIRI_EAU) }, () => null,
    );
    return lu.pret && [lu.affrontement.attaquant.spd > lu.affrontement.defenseur.spd, lu.critPossible, lu.critiqueInterdit?.skillCom2usId ?? null];
  };
  egal(
    [surCiri(0), surCiri(150)],
    [[true, true, null], [false, false, 19011]],
    'HYPOTHÈSE sur les vitesses comparées (celles du combat) : Ciri plus lente que Lushen reçoit son coup critique, plus rapide elle ne le reçoit pas',
  );

  // Ce que la fiche du défenseur porte et que le calcul ne lit pas reste nommé, avec sa raison.
  const horsCalculDe = (com2usId: number) => {
    const monstre = espece(com2usId);
    const lu = calculDeLEtat(
      { ...etat, defenseur: avecSaisie(ficheDeLEspece(String(monstre.id)), { bonus: { hp: 9000, def: 500 } }) },
      attaquant, { monstre, detail: fiche(com2usId) }, () => null,
    );
    return lu.pret && lu.reductions.horsCalcul.map((h) => [h.skillCom2usId, h.raison]);
  };
  egal(
    [horsCalculDe(HALPHAS), horsCalculDe(MIHO_2A), horsCalculDe(RINA)],
    [[[7514, 'invincible']], [[6165, 'coupMortel']], [[6711, 'bouclier']]],
    'Halphas (invincible sous 50 % de PV), Miho au second éveil (pas de mort sur coup critique) et Rina (bouclier de son passif) : dits hors calcul, chacun avec sa raison',
  );

  // PV restants : les PV actuels suivent, le verdict aussi.
  const entame = calculDeLEtat({ ...etat, pvRestantsPct: 1, defenseur: avecSaisie(etat.defenseur, { setsShield: 0 }) }, attaquant, defenseur, () => null);
  ok(entame.pret && entame.affrontement.critique.verdict === 'tue', 'à 1 % de PV et sans bouclier, le coup critique tue');
  ok(calcul.affrontement.normal.verdict === 'survit', 'à 100 % de PV, le coup normal ne tue pas');
}
