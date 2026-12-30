// Le calcul du Calculateur de dégâts : un monstre en frappe un autre.
//
// ⚠️ **Aucune formule de dégâts ici.** Les dégâts sont ceux de l'objectif
// « Dégâts réels » de l'Optimizer (`computeTotalDamage`, par
// `degatsDuContexte`), les stats de combat des deux monstres celles de
// `statsDeCombat`, l'apport de la relique celui d'`apportExclusive`. Ce
// fichier ne fait que les enchaîner : il range ce qu'un monstre apporte, d'un
// build importé ou d'une saisie, calcule le défenseur comme un monstre à part
// entière (et non comme trois totaux tapés), écrit dans le réglage de
// l'attaquant ce que ce défenseur oppose aux dégâts (lignes d'artéfact,
// Ténacité, passif de réduction, réductions multiplicatives :
// reductionsSubies.ts), puis fait encaisser au défenseur chaque coup du sort,
// l'un après l'autre (`encaisser`) : ses boucliers, ses PV, et ce que ses
// passifs font d'un coup.
import {
  ARTIFACT_DAMAGE_NEUTRE,
  artifactDamageProfile,
  aurasPropresDesRunes,
  autresBuffsPropresDepuisTotal,
  resolvedBuffsPropresCount,
  statsDeCombat,
  type AurasPropres,
  type CombatStatProfile,
  type DamageSetup,
  type StatsDeCombat,
} from './damage';
import { coupsDuContexte, degatsDuContexte, type CoupPorte } from './contexteDegats';
import { activeSets, type StatKey } from './effects';
import {
  critiqueInterditPar,
  lignesDefensives,
  passifDeReductionRetenu,
  reductionDeLaRegle,
  type HausseSubie,
  type PassifDeProtection,
  type PassifDeReduction,
  type RegleDeReduction,
  type SituationDuCoup,
} from './reductionsSubies';
import { apportExclusive, statsAvecApport } from './relicExclusive';
import type { RealDamageContext } from './runeBuildOptim';
import { computeStats, type StatRow } from './stats';
import type { ArtifactDetail, BaseStats, ElementKey, GearSet, RelicDetail, RelicUnique } from '../types';

/**
 * Un monstre prêt pour le calcul : ce que son équipement apporte, qu'il vienne
 * d'un build importé (`combattantDuBuild`) ou d'une saisie
 * (`combattantDeLaSaisie`). Les deux chemins rendent la même forme, et tout le
 * calcul ne lit qu'elle.
 */
export interface Combattant {
  element: ElementKey | null;
  /** Les stats hors combat, celles de la fiche du jeu (`computeStats`). */
  stats: StatRow[];
  /** Les sets d'aura que portent ses propres runes. */
  propres: AurasPropres;
  /** Le nombre de sets Shield qu'il porte. */
  setsShield: number;
  artefacts: ArtifactDetail[];
  relique?: RelicDetail;
}

/** Le combattant d'un build : les stats, les sets et les pièces de l'équipement. */
export function combattantDuBuild(gear: GearSet, element: ElementKey | null): Combattant {
  const actifs = activeSets(gear.runes.map((r) => r.set));
  return {
    element,
    stats: computeStats(gear),
    propres: aurasPropresDesRunes(gear.runes),
    setsShield: actifs.filter((set) => set === 'shield').length,
    artefacts: gear.artifacts,
    relique: gear.relic,
  };
}

/** Une ligne d'artéfact saisie : son code du jeu et sa valeur cumulée. */
export interface LigneArtefactSaisie {
  code: number;
  value: number;
}

/**
 * Ce qu'on saisit d'un monstre sans importer de build.
 *
 * `bonus` : ce que l'équipement ajoute à chaque stat de base, stats
 * principales des artéfacts et de la relique comprises (le « + » de la fiche
 * du jeu ; pour une stat affichée en total, le total moins la base). Une stat
 * absente vaut 0.
 */
export interface SaisieCombattant {
  bonus: Partial<Record<StatKey, number>>;
  setsAura?: Partial<AurasPropres>;
  setsShield?: number;
  lignesArtefacts?: readonly LigneArtefactSaisie[];
  relique?: RelicUnique;
}

/**
 * Le combattant d'une saisie. Les lignes d'artéfact et la propriété unique de
 * la relique sont portées par des pièces SYNTHÉTIQUES (identifiant 0, stat
 * principale nulle) : leurs stats principales sont déjà dans `bonus`, et le
 * calcul lit ces pièces par les mêmes fonctions que celles d'un build.
 */
export function combattantDeLaSaisie(base: BaseStats, element: ElementKey | null, saisie: SaisieCombattant): Combattant {
  const stats = computeStats({ base, runes: [], artifacts: [] }).map((row) => {
    const bonus = saisie.bonus[row.key] ?? 0;
    return bonus === 0 ? row : { ...row, bonus: row.bonus + bonus, total: row.total + bonus };
  });
  const lignes = saisie.lignesArtefacts ?? [];
  return {
    element,
    stats,
    propres: {
      fight: saisie.setsAura?.fight ?? 0,
      determination: saisie.setsAura?.determination ?? 0,
      enhance: saisie.setsAura?.enhance ?? 0,
      accuracy: saisie.setsAura?.accuracy ?? 0,
      tolerance: saisie.setsAura?.tolerance ?? 0,
    },
    setsShield: saisie.setsShield ?? 0,
    artefacts: lignes.length
      ? [{ id: 0, kind: 'element', level: 0, rarity: 0, main: { code: 100, value: 0 }, subs: lignes.map((l) => ({ code: l.code, value: l.value })) }]
      : [],
    relique: saisie.relique ? { id: 0, upgrade: 0, main: { code: 100, value: 0 }, unique: saisie.relique } : undefined,
  };
}

/**
 * La saisie qui décrit un combattant : l'inverse de `combattantDeLaSaisie`.
 * C'est elle qui fait d'un import le simple remplissage de la fiche de saisie :
 * la fiche qui en sort calcule exactement comme le build importé.
 */
export function saisieDuCombattant(combattant: Combattant): SaisieCombattant {
  const cumul = new Map<number, number>();
  for (const artefact of combattant.artefacts) {
    for (const ligne of artefact.subs) cumul.set(ligne.code, (cumul.get(ligne.code) ?? 0) + ligne.value);
  }
  const bonus: Partial<Record<StatKey, number>> = {};
  for (const row of combattant.stats) bonus[row.key] = row.bonus;
  return {
    bonus,
    setsAura: { ...combattant.propres },
    setsShield: combattant.setsShield,
    lignesArtefacts: [...cumul].map(([code, value]) => ({ code, value })),
    relique: combattant.relique?.unique,
  };
}

/**
 * Les stats de combat du défenseur, calculées comme celles de n'importe quel
 * monstre : `reglage` porte ce que SON équipe lui apporte (lead, compétences
 * d'invocateur, sets d'aura de ses alliés, buffs), `combatStats` les hausses
 * de stats de ses propres passifs (`modificateursDuMonstre`). Les points de PV
 * et de DEF de la propriété unique de sa relique y entrent comme dans une note
 * de l'Optimizer (`statsAvecApport`).
 */
export function defenseurAuCombat(
  defenseur: Combattant,
  reglage: DamageSetup,
  combatStats: CombatStatProfile[] = []
): StatsDeCombat {
  const apport = apportExclusive(defenseur.relique, defenseur.stats, reglage, defenseur.propres, defenseur.element);
  return statsDeCombat(
    statsAvecApport(defenseur.stats, apport),
    reglage,
    defenseur.propres,
    defenseur.element,
    defenseur.artefacts.length ? artifactDamageProfile(defenseur.artefacts) : ARTIFACT_DAMAGE_NEUTRE,
    { combatStats }
  );
}

/**
 * Le réglage du défenseur vu par un sort qui ignore son buff de DEF : le buff
 * ne hausse plus sa DEF, mais il reste posé sur lui. Un passif qui compte les
 * effets bénéfiques de son porteur (Crane au second éveil : +25 % de DEF par
 * effet) garde donc celui-là dans son compte.
 *
 * ⚠️ Choix par défaut accepté par l'utilisateur (2026-12-27), sans relevé en
 * jeu. L'autre lecture (le buff ignoré ne compte plus pour le passif) retire
 * à Crane 25 % de DEF de plus sous un tel sort.
 */
export function reglageSansLeBuffDeDef(reglage: DamageSetup, combatStats: readonly CombatStatProfile[]): DamageSetup {
  const sansBuff: DamageSetup = { ...reglage, defBuff: false };
  const comptes = { ...reglage.buffsPropresCount };
  for (const profil of combatStats) {
    if (profil.source !== 'buffsPropres') continue;
    // Le compte que le passif lisait avec le buff, reporté dans la saisie.
    comptes[profil.skillCom2usId] = autresBuffsPropresDepuisTotal(resolvedBuffsPropresCount(profil.skillCom2usId, reglage), sansBuff);
  }
  return { ...sansBuff, buffsPropresCount: comptes };
}

/** L'état du défenseur au moment du coup. */
export interface EtatDuDefenseur {
  /** Ce que son équipe lui apporte : lead, compétences d'invocateur, auras de ses alliés, buffs. */
  reglage: DamageSetup;
  /** Les hausses de stats de ses propres passifs (`modificateursDuMonstre(...).combatStats`). */
  combatStats?: CombatStatProfile[];
  /** Ses PV restants, en % de ses PV max. */
  pvRestantsPct: number;
  /** Les alliés qui portent des sets Shield ; les siens sont lus sur lui. */
  alliesShield?: readonly PorteurDeShield[];
  /** Un bouclier venu d'ailleurs (un sort), en points. */
  bouclierEnPlus?: number;
  /** Ses passifs de réduction de dégâts (`reductionsDuMonstre(...).passifs`). */
  passifsDeReduction?: readonly PassifDeReduction[];
  /**
   * Ses passifs de protection (`reductionsDuMonstre(...).protections`) : un
   * plafond par coup, un coup mortel annulé, un coup critique réduit ou
   * interdit.
   */
  protections?: readonly PassifDeProtection[];
  /**
   * Ses passifs qui augmentent les dégâts qu'il reçoit
   * (`reductionsDuMonstre(...).hausses` : Darion au second éveil).
   */
  haussesSubies?: readonly HausseSubie[];
  /**
   * La réduction qu'un allié pose sur lui par son passif
   * (`reductionPourSesAllies` : Darion, Dias, Kiel…). Elle concourt avec son
   * propre passif : seule la plus forte compte.
   */
  reductionDeLAllie?: RegleDeReduction;
  /** Il porte le buff Renvoi de dégâts (`RENVOI_REDUCTION_PCT`). */
  renvoiDeDegats?: boolean;
}

/** Ce que le calcul sait du coup, au-delà du contexte de dégâts de l'attaquant. */
export interface CoupDeLAttaquant {
  /**
   * Le sort « ignore les effets bénéfiques qui réduisent les dégâts reçus »
   * (`coupIgnoreLesReductions`) : voir `calculerAffrontement` pour ce qu'il
   * ignore.
   */
  ignoreLesReductions?: boolean;
  /**
   * Le coup que porte cette compétence « ignore les effets qui résistent à la
   * mort » (`coupsQuiPassentLaSurvie`) : le coup mortel annulé ne l'arrête pas.
   */
  passeLaSurvie?: (skillCom2usId: number | null) => boolean;
}

/**
 * Ce que le buff Renvoi de dégâts retire aux dégâts que reçoit son porteur, en
 * % : une réduction MULTIPLICATIVE, à part de la somme. Cité de swcalc, non
 * mesuré : « Reflect Damage buff: acts as a separate DamageDecrease effect and
 * reduces incoming damage by 30% ».
 */
export const RENVOI_REDUCTION_PCT = 30;

/** La part du passif sur un coup : ce qu'elle retire, et qui la donne. */
export interface PartDuPassif {
  /** Le passif retenu, ou la réduction de l'allié si elle est plus forte, en %. */
  passifPct: number;
  /** Le passif du défenseur qui donne `passifPct` ; `null` quand c'est l'allié, ou rien. */
  passif: PassifDeReduction | null;
  /** `passifPct` vient de l'allié. */
  parLAllie: boolean;
}

/** Ce que le défenseur oppose aux dégâts au-delà de ses PV et de sa DEF, part par part. */
export interface DefenseOpposee extends PartDuPassif {
  /** Lignes d'artéfact de dégâts reçus de l'élément de l'attaquant (305-309). */
  artefactsPct: number;
  /** Propriété Ténacité de la relique. */
  tenacitePct: number;
  /** La somme des trois : `DamageSetup.enemyReductionPct`. */
  reductionPct: number;
  /** Ligne d'artéfact « Dgts CRIT reçus » (214) : `DamageSetup.enemyCritDmgRecuPct`. */
  critRecuPct: number;
  /**
   * Ce que ses propres passifs AJOUTENT aux dégâts qu'il reçoit, en % :
   * `DamageSetup.enemyDmgRecuEnPlusPct`.
   */
  haussePct: number;
  /** Les passifs qui donnent `haussePct`. */
  hausses: readonly HausseSubie[];
  /** Le facteur du buff Renvoi de dégâts, sur tout coup ; 1 sans lui. */
  facteurRenvoi: number;
  /** Le facteur d'un passif sur un coup CRITIQUE reçu (Camilla) ; 1 sans lui. */
  facteurCritique: number;
  /** Le passif qui donne `facteurCritique`. */
  passifCritique: PassifDeProtection | null;
}

// La part du passif : celui du défenseur qui retire le plus, ou la réduction
// de l'allié si elle est plus forte.
function partDuPassif(etat: EtatDuDefenseur, situation: SituationDuCoup): PartDuPassif {
  const retenu = passifDeReductionRetenu(etat.passifsDeReduction ?? [], situation);
  const propre = retenu?.pct ?? 0;
  const allie = etat.reductionDeLAllie ? reductionDeLaRegle(etat.reductionDeLAllie, situation) : 0;
  const parLAllie = allie > propre;
  return { passifPct: Math.max(propre, allie), passif: parLAllie ? null : (retenu?.passif ?? null), parLAllie };
}

/**
 * Ce que le défenseur oppose à un coup, dans cette situation (l'élément de
 * l'attaquant, ses PV avant le coup, les stats au combat des deux monstres).
 *
 * Les trois premières parts s'additionnent dans le terme Réductions
 * (`Artefact + Passif`, swcalc ; Ténacité y est relevée avec les lignes
 * d'artéfact). Des passifs, seul le plus fort compte, et la réduction qu'un
 * allié pose en est un : le texte du jeu dit de chacune qu'elle ne se cumule
 * pas avec les autres, et swcalc range Darion et Dias parmi eux.
 *
 * Les deux facteurs sont des réductions MULTIPLICATIVES, à part de cette
 * somme (swcalc, cité : buff Renvoi de dégâts, Camilla). Un sort qui ignore
 * les effets de réduction (`coup.ignoreLesReductions`) passe le buff Renvoi de
 * dégâts : son facteur vaut alors 1 (règle donnée par l'utilisateur,
 * 2026-12-27, sans relevé en jeu).
 *
 * `haussePct` va dans l'autre sens : ce qu'un passif du défenseur ajoute aux
 * dégâts qu'il reçoit (Darion au second éveil). Ce n'est pas un effet
 * bénéfique : un sort qui ignore les effets de réduction la subit toujours.
 */
export function defenseOpposee(
  defenseur: Combattant,
  etat: EtatDuDefenseur,
  situation: SituationDuCoup,
  coup: CoupDeLAttaquant = {}
): DefenseOpposee {
  const lignes = lignesDefensives(defenseur.artefacts, situation.elementAttaquant);
  const tenacitePct = apportExclusive(defenseur.relique, defenseur.stats, etat.reglage, defenseur.propres, defenseur.element)
    .reductionPct;
  const passif = partDuPassif(etat, situation);
  const hausses = etat.haussesSubies ?? [];
  let passifCritique: PassifDeProtection | null = null;
  let facteurCritique = 1;
  for (const p of etat.protections ?? []) {
    if (p.protection.genre === 'critiqueReduit' && p.protection.facteur < facteurCritique) {
      facteurCritique = p.protection.facteur;
      passifCritique = p;
    }
  }
  return {
    artefactsPct: lignes.reductionPct,
    tenacitePct,
    ...passif,
    reductionPct: lignes.reductionPct + tenacitePct + passif.passifPct,
    critRecuPct: lignes.critRecuPct,
    haussePct: hausses.reduce((somme, h) => somme + h.pct, 0),
    hausses,
    facteurRenvoi: etat.renvoiDeDegats && !coup.ignoreLesReductions ? 1 - RENVOI_REDUCTION_PCT / 100 : 1,
    facteurCritique,
    passifCritique,
  };
}

/**
 * Le réglage de l'attaquant face à CE défenseur, pour un coup normal ou un
 * coup critique : ses totaux d'adversaire sont ceux du défenseur au combat, et
 * ce que le défenseur oppose aux dégâts y est écrit. La saisie en parties de
 * l'adversaire (`adversaire`) est retirée, pour que rien ne réécrive ces
 * totaux.
 *
 * ⚠️ Le facteur d'un passif sur un coup critique reçu (`facteurCritique`,
 * Camilla) n'y est PAS écrit : il dépend du coup, pas du mode. Un sort
 * toujours critique l'est aussi en mode normal, et un coup aux dégâts fixes ne
 * l'est jamais : `encaisser` l'applique aux coups que le modèle dit critiques.
 */
export function reglageContreLeDefenseur(
  reglage: DamageSetup,
  defenseur: Combattant,
  combat: StatsDeCombat,
  pvRestantsPct: number,
  oppose: DefenseOpposee,
  critique = false
): DamageSetup {
  const facteur = oppose.facteurRenvoi;
  return {
    ...reglage,
    critMode: critique ? 'crit' : 'normal',
    adversaire: undefined,
    enemyHp: combat.hp,
    enemyDef: combat.def,
    enemyAtk: combat.atk,
    enemySpd: combat.spd,
    enemyElement: defenseur.element,
    enemyHpPct: pvRestantsPct,
    enemyReductionPct: oppose.reductionPct,
    enemyCritDmgRecuPct: oppose.critRecuPct,
    // Absent quand rien ne multiplie : le réglage reste celui d'un adversaire tapé à la main.
    enemyReductionFacteur: facteur === 1 ? undefined : facteur,
    // De même, absent sans passif qui augmente les dégâts reçus.
    enemyDmgRecuEnPlusPct: oppose.haussePct > 0 ? oppose.haussePct : undefined,
  };
}

// Les stats et le contexte complet de l'attaquant : ce que le modèle reçoit.
function entreesDuModele(attaquant: Combattant, contexte: Omit<RealDamageContext, 'artefacts'>) {
  const apport = apportExclusive(attaquant.relique, attaquant.stats, contexte.setup, attaquant.propres, attaquant.element);
  return {
    contexte: { ...contexte, artefacts: attaquant.artefacts.length ? artifactDamageProfile(attaquant.artefacts) : ARTIFACT_DAMAGE_NEUTRE },
    stats: statsAvecApport(attaquant.stats, apport),
    dmgPct: apport.dmgPct,
  };
}

/** Les dégâts de l'attaquant dans un contexte donné, relique comprise : la note « Dégâts réels » de ce build. */
export function degatsDuCombattant(attaquant: Combattant, contexte: Omit<RealDamageContext, 'artefacts'>): number {
  const e = entreesDuModele(attaquant, contexte);
  return degatsDuContexte(e.contexte, e.stats, attaquant.propres, e.dmgPct);
}

/**
 * Les mêmes dégâts, coup par coup (`coupsDuContexte`). Sans `pvCible`, leur
 * somme est `degatsDuCombattant` ; avec eux, chaque coup est calculé sur les
 * PV que la cible avait vraiment avant lui.
 */
export function coupsDuCombattant(
  attaquant: Combattant,
  contexte: Omit<RealDamageContext, 'artefacts'>,
  pvCible?: readonly number[]
): CoupPorte[] {
  const e = entreesDuModele(attaquant, contexte);
  return coupsDuContexte(e.contexte, e.stats, attaquant.propres, e.dmgPct, pvCible);
}

/**
 * Les stats de combat de l'attaquant : celles que son sort lit (`statsDeCombat`,
 * avec ce que son réglage et ses passifs lui apportent). Un passif du défenseur
 * les compare aux siennes (Misty, Feng Yan, Mi Ying).
 */
export function attaquantAuCombat(attaquant: Combattant, contexte: Omit<RealDamageContext, 'artefacts'>): StatsDeCombat {
  const e = entreesDuModele(attaquant, contexte);
  return statsDeCombat(e.stats, contexte.setup, attaquant.propres, attaquant.element, e.contexte.artefacts, contexte.monsterWide ?? {});
}

/**
 * Part des PV de BASE du porteur que vaut un set Shield.
 *
 * Règle DONNÉE PAR L'UTILISATEUR (2026-12-26), sans relevé en jeu : un set
 * vaut 15 % des PV de base du monstre qui le porte ; le jeu écrit « Bouclier
 * 3 tours (15% PV) ».
 *
 * ⚠️ **Hypothèse**, ni relevée ni citée : les sets d'un même porteur et ceux
 * de plusieurs porteurs s'additionnent (`bouclierDesSets`). Si le jeu ne
 * gardait que le plus fort, deux porteurs à 10 000 PV de base poseraient
 * 1 500, et non 3 000.
 */
export const SHIELD_PCT_PV_BASE = 15;

/** Un monstre qui porte des sets Shield : ses PV de base et son nombre de sets. */
export interface PorteurDeShield {
  pvBase: number;
  sets: number;
}

/** Le bouclier que posent des sets Shield sur chaque allié (voir `SHIELD_PCT_PV_BASE`). */
export function bouclierDesSets(porteurs: readonly PorteurDeShield[]): number {
  let total = 0;
  for (const p of porteurs) total += (Math.max(0, p.pvBase) * SHIELD_PCT_PV_BASE * Math.max(0, p.sets)) / 100;
  return total;
}

/** Ce qu'un coup laisse du défenseur. */
export interface IssueDuCoup {
  degats: number;
  /** La part des dégâts que le bouclier a prise. */
  bouclierAbsorbe: number;
  pvPerdus: number;
  pvRestants: number;
  tue: boolean;
}

/** Le bouclier encaisse d'abord ; le coup tue quand le reste atteint les PV actuels. */
export function issueDuCoup(degats: number, pvActuels: number, bouclier: number): IssueDuCoup {
  const subis = Math.max(0, degats);
  const bouclierAbsorbe = Math.min(subis, Math.max(0, bouclier));
  const pvPerdus = Math.min(Math.max(0, pvActuels), subis - bouclierAbsorbe);
  const pvRestants = Math.max(0, pvActuels) - pvPerdus;
  return { degats: subis, bouclierAbsorbe, pvPerdus, pvRestants, tue: pvRestants <= 0 };
}

/** Un coup du sort, tel que le défenseur le reçoit, avec la part du passif qui l'a réduit. */
export interface CoupRecu extends PartDuPassif {
  /** Ses dégâts, réductions et plafond compris ; 0 pour le coup annulé. */
  degats: number;
  bouclierAbsorbe: number;
  pvPerdus: number;
  /** Le coup est critique : le facteur d'un passif sur un coup critique reçu y est compté. */
  critique: boolean;
  /** La compétence de l'attaquant qui le porte : son sort, ou le passif offensif qui frappe à sa suite. */
  skillCom2usId: number | null;
  /** Le coup ignore les effets qui résistent à la mort : il n'est pas annulé quand il tue. */
  passeLaSurvie: boolean;
  /** Le coup a buté sur le plafond par coup du défenseur. */
  plafonne: boolean;
  /** Le coup devait tuer, et le passif du défenseur l'a annulé. */
  annule: boolean;
}

/** Ce qu'un sort laisse du défenseur : le cumul de ses coups, et chacun d'eux. */
export interface IssueDuSort extends IssueDuCoup {
  coups: CoupRecu[];
}

/** Le facteur de variance d'un sort : le même pour tous ses coups, ou celui du coup de chaque rang. */
export type TirageDeVariance = number | ((rang: number) => number);

/** Ce qu'il faut pour faire encaisser un sort au défenseur, coup après coup. */
export interface Encaissement {
  pvMax: number;
  pvActuels: number;
  /** Les boucliers que le sort doit traverser (0 pour un sort qui les ignore). */
  bouclier: number;
  /**
   * Les coups du sort quand le passif retire `passifPct` % et que le défenseur
   * avait `pvAvant[i]` % de ses PV max avant le coup de rang `i` (le dernier
   * vaut pour les coups suivants). Le coup de rang `i` n'est juste que si
   * `pvAvant` va jusqu'à lui : `encaisser` redemande les coups après chacun.
   */
  coups: (passifPct: number, pvAvant: readonly number[]) => readonly CoupPorte[];
  /** La part du passif sur un coup, selon les PV du défenseur AVANT ce coup, en % de ses PV max. */
  passif: (pvRestantsPct: number) => PartDuPassif;
  /** Le facteur d'un passif sur un coup CRITIQUE reçu (Camilla) ; 1 sans lui. */
  facteurCritique: number;
  /** Les dégâts qu'un coup ne dépasse pas ; `null` : aucun plafond. */
  plafondParCoup: number | null;
  /** Le premier coup qui devait tuer le défenseur est annulé. */
  coupMortelAnnule: boolean;
  /** Le coup que porte cette compétence ignore les effets de survie : il n'est pas annulé. Absent : aucun. */
  passeLaSurvie?: (skillCom2usId: number | null) => boolean;
}

/**
 * Le défenseur encaisse le sort, un coup après l'autre.
 *
 * Les quatre règles sont données par l'utilisateur (2026-12-27), sans relevé
 * en jeu :
 *
 * - **Le passif se juge avant chaque coup**, sur les PV qui restent : la
 *   réduction de Byungchul baisse à mesure que le sort l'entame, et le seuil
 *   de PV de Kuhn, de Kugo et de Jin Kazama Eau (donc de Kai Eau, sa version
 *   Summoners War) franchi au milieu du sort compte pour les coups suivants.
 *   ⚠️ Étendu par HYPOTHÈSE au seuil d'Allen, que la règle ne nomme pas.
 * - **Le plafond borne les dégâts de chaque coup**, avant le bouclier : le
 *   coup y est pris en entier, sa part de dégâts supplémentaires comprise
 *   (Groggo, Laika).
 * - **Le bouclier encaisse d'abord** (`issueDuCoup`).
 * - **Le premier coup qui devait tuer est annulé** quand un passif le dit : il
 *   ne retire ni PV ni bouclier, et les coups suivants frappent (Garo seul :
 *   les autres survies à un coup mortel ne sont pas cette mécanique). Un coup
 *   qui « ignore les effets qui résistent à la mort » (`passeLaSurvie`) n'est
 *   pas annulé : il tue, et l'annulation reste à prendre (choix par défaut
 *   accepté par l'utilisateur, 2026-12-27, sans relevé en jeu).
 *
 * Deux choses tiennent au calcul lui-même, pas à une règle donnée :
 *
 * - **Chaque coup est calculé sur les PV que le défenseur a VRAIMENT avant
 *   lui** (`pvAvant`), bouclier, plafond et coup annulé compris, et non sur
 *   ceux que le modèle de dégâts aurait creusés seul : un sort dont la formule
 *   ou un bonus lit les PV de la cible frappe un défenseur que son bouclier a
 *   laissé intact comme s'il était intact.
 * - **Le facteur d'un passif sur un coup critique reçu** (Camilla) se pose sur
 *   les coups que le modèle dit critiques, en entier (règle donnée : la moitié
 *   porte sur tout le coup), quel que soit le mode demandé : un sort toujours
 *   critique l'est aussi en coup « normal ».
 *
 * Le sort va jusqu'à son dernier coup même si le défenseur tombe avant : les
 * dégâts rendus sont ceux du sort entier.
 *
 * `tirage` porte la variance (`VARIANCE_DEGATS_PCT`).
 */
export function encaisser(e: Encaissement, tirage: TirageDeVariance = 1): IssueDuSort {
  const facteurDuCoup = typeof tirage === 'number' ? () => tirage : tirage;
  let pv = Math.max(0, e.pvActuels);
  let bouclier = Math.max(0, e.bouclier);
  let annulation = e.coupMortelAnnule;
  const coups: CoupRecu[] = [];
  // Les PV du défenseur avant chaque coup, tels que les coups précédents les ont laissés.
  const pvAvant: number[] = [];
  for (let i = 0; ; i++) {
    pvAvant.push(e.pvMax > 0 ? (pv / e.pvMax) * 100 : 0);
    const passif = e.passif(pvAvant[i]!);
    // Le sort relu avec les PV connus jusqu'à ce coup : seul ce coup en est pris.
    const portes = e.coups(passif.passifPct, pvAvant);
    if (i >= portes.length) break;
    const { degats, critique, skillCom2usId } = portes[i]!;
    const porte = degats * (critique ? e.facteurCritique : 1) * facteurDuCoup(i);
    const plafonne = e.plafondParCoup !== null && porte > e.plafondParCoup;
    const issue = issueDuCoup(plafonne ? e.plafondParCoup! : porte, pv, bouclier);
    const passeLaSurvie = e.passeLaSurvie?.(skillCom2usId) ?? false;
    const recu = { ...passif, critique, skillCom2usId, passeLaSurvie, plafonne };
    if (annulation && pv > 0 && issue.tue && !passeLaSurvie) {
      annulation = false;
      coups.push({ ...recu, degats: 0, bouclierAbsorbe: 0, pvPerdus: 0, annule: true });
      continue;
    }
    bouclier -= issue.bouclierAbsorbe;
    pv = issue.pvRestants;
    coups.push({ ...recu, degats: issue.degats, bouclierAbsorbe: issue.bouclierAbsorbe, pvPerdus: issue.pvPerdus, annule: false });
  }
  const somme = (lire: (coup: CoupRecu) => number) => coups.reduce((s, coup) => s + lire(coup), 0);
  return {
    coups,
    degats: somme((c) => c.degats),
    bouclierAbsorbe: somme((c) => c.bouclierAbsorbe),
    pvPerdus: somme((c) => c.pvPerdus),
    pvRestants: pv,
    tue: pv <= 0,
  };
}

/**
 * La variance des dégâts, en % : le jeu tire pour chaque coup un facteur entre
 * `1 − 2,8 %` et `1 + 2,8 %` (cité de swcalc, « Random Variance » ; ± 2,35 %
 * pour la part proportionnelle aux PV max de la cible). Le calcul des dégâts
 * rend la valeur CENTRALE.
 *
 * ⚠️ `sortCalcule` en tire une ENVELOPPE : le sort est encaissé tous ses coups
 * au plus bas, au centre, puis au plus haut, comme si rien n'échappait à la
 * variance. La part ajoutée après elle (dégâts fixes, bombes, lignes
 * d'artéfact de dégâts supplémentaires) n'y est pas soumise et la part aux PV
 * max de la cible varie moins : « incertain » peut couvrir un sort que le jeu
 * a déjà tranché.
 *
 * ⚠️ Ces trois tirages ne bornent le sort que si un coup plus fort ne rend
 * jamais un autre coup plus faible. Deux règles le font : un seuil de PV
 * franchi plus tôt réduit les coups suivants (Kugo, Kuhn, Jin Kazama Eau,
 * Allen), un coup qui tue est annulé (Garo). Le sort est donc encaissé aussi
 * EN ESCALIER : les coups d'avant un rang à un extrême, les suivants à
 * l'autre, pour chaque rang et dans les deux sens. C'est un échantillon de
 * plus, pas une preuve : le pire tirage peut tomber entre deux extrêmes
 * (mesure et limite : docs/02-app/calculateur-degats/README.md, « Variance
 * et verdict »).
 */
export const VARIANCE_DEGATS_PCT = 2.8;

/**
 * Ce que le sort décide : `tue` quand il tue à tous les tirages essayés,
 * `survit` quand il ne tue à aucun, `incertain` sinon.
 */
export type Verdict = 'tue' | 'incertain' | 'survit';

/** Un sort calculé : son issue à la valeur centrale, sa fourchette et son verdict. */
export interface CoupCalcule extends IssueDuSort {
  degatsMin: number;
  degatsMax: number;
  verdict: Verdict;
}

/**
 * Le sort encaissé à sa valeur centrale, encadré par la variance
 * (`VARIANCE_DEGATS_PCT`) : tous ses coups au même tirage, puis en escalier.
 */
export function sortCalcule(encaissement: Encaissement): CoupCalcule {
  const ecart = VARIANCE_DEGATS_PCT / 100;
  const [bas, haut] = [1 - ecart, 1 + ecart];
  const centre = encaisser(encaissement);
  const tirages = [encaisser(encaissement, bas), centre, encaisser(encaissement, haut)];
  for (let rang = 1; rang < centre.coups.length; rang++) {
    tirages.push(
      encaisser(encaissement, (i) => (i < rang ? bas : haut)),
      encaisser(encaissement, (i) => (i < rang ? haut : bas)),
    );
  }
  const tues = tirages.filter((t) => t.tue).length;
  return {
    ...centre,
    // Des coups plus forts peuvent porter moins de dégâts au total (coup annulé,
    // seuil franchi plus tôt) : la fourchette est celle de tous les tirages, pas « bas, haut ».
    degatsMin: Math.min(...tirages.map((t) => t.degats)),
    degatsMax: Math.max(...tirages.map((t) => t.degats)),
    verdict: tues === tirages.length ? 'tue' : tues === 0 ? 'survit' : 'incertain',
  };
}

export interface Affrontement {
  defenseur: StatsDeCombat;
  /** Les stats de combat de l'attaquant, qu'un passif du défenseur peut comparer aux siennes. */
  attaquant: StatsDeCombat;
  /** Ce que le défenseur oppose au PREMIER coup, pour le montrer part par part. */
  oppose: DefenseOpposee;
  pvMax: number;
  pvActuels: number;
  /** Les boucliers posés sur lui, que le sort les traverse ou les ignore. */
  bouclier: number;
  /**
   * Le passif du défenseur qui lui épargne tout coup critique de cet
   * attaquant (`critiqueInterditPar`), `null` si aucun. Le sort n'a alors
   * qu'une issue : `critique` est `normal`.
   */
  critiqueInterdit: PassifDeProtection | null;
  normal: CoupCalcule;
  critique: CoupCalcule;
}

/**
 * Le sort de l'attaquant sur le défenseur, en coup normal et en coup critique.
 *
 * `contexte` est celui de l'attaquant (`contexteDegatsSansArtefacts`) : son
 * sort, ses passifs et son réglage. Ses totaux d'adversaire, ce que le
 * défenseur oppose aux dégâts et son mode de critique sont remplacés ici ; le
 * reste du réglage est lu tel quel. Les dégâts de chaque coup sont ceux du
 * modèle (`coupsDuCombattant`), relus avant chaque coup avec la part du passif
 * et les PV que le défenseur a alors (`encaisser`).
 *
 * Un sort qui « ignore les effets bénéfiques qui réduisent les dégâts reçus »
 * (`coup.ignoreLesReductions`) passe les boucliers, ne lit pas le buff de DEF
 * du défenseur (`reglageSansLeBuffDeDef` : le buff reste compté par un passif
 * qui compte ses effets) et passe son buff Renvoi de dégâts ; les passifs de
 * réduction, les lignes d'artéfact et la Ténacité comptent toujours (règles
 * données par l'utilisateur, 2026-12-27, qui y range aussi l'Invincibilité,
 * hors de ce calcul).
 *
 * Un défenseur qui ne reçoit pas de coup critique (`critiqueInterditPar`)
 * éteint le critique par l'interrupteur du modèle (`critInterdit`, celui d'un
 * attaquant qui ne critique jamais) : il éteint donc aussi un critique que
 * l'attaquant force, ce qui reste une hypothèse (reductionsSubies.ts).
 */
export function calculerAffrontement(
  attaquant: Combattant,
  contexte: Omit<RealDamageContext, 'artefacts'>,
  defenseur: Combattant,
  etat: EtatDuDefenseur,
  coup: CoupDeLAttaquant = {}
): Affrontement {
  const combat = defenseurAuCombat(defenseur, etat.reglage, etat.combatStats);
  // La DEF que le sort traverse : sans le buff de DEF pour un sort qui l'ignore.
  const combatLu =
    coup.ignoreLesReductions && etat.reglage.defBuff
      ? { ...combat, def: defenseurAuCombat(defenseur, reglageSansLeBuffDeDef(etat.reglage, etat.combatStats ?? []), etat.combatStats).def }
      : combat;
  const auCombat = attaquantAuCombat(attaquant, contexte);
  const pvRestantsPct = Math.min(100, Math.max(0, etat.pvRestantsPct));
  const situation = (pvPct: number): SituationDuCoup => ({
    elementAttaquant: attaquant.element,
    pvRestantsPct: pvPct,
    statsAuCombat: { attaquant: auCombat, defenseur: combat },
  });
  const oppose = defenseOpposee(defenseur, etat, situation(pvRestantsPct), coup);
  const pvMax = combat.hp;
  const pvActuels = (pvMax * pvRestantsPct) / 100;
  const pvBase = defenseur.stats.find((s) => s.key === 'hp')?.base ?? 0;
  const bouclier =
    bouclierDesSets([{ pvBase, sets: defenseur.setsShield }, ...(etat.alliesShield ?? [])]) + Math.max(0, etat.bouclierEnPlus ?? 0);
  const protections = etat.protections ?? [];
  let plafondPct: number | null = null;
  for (const p of protections) {
    if (p.protection.genre === 'plafondParCoup' && (plafondPct === null || p.protection.pctPvMax < plafondPct)) plafondPct = p.protection.pctPvMax;
  }
  const critiqueInterdit = critiqueInterditPar(protections, situation(pvRestantsPct));
  const contexteLu = critiqueInterdit ? { ...contexte, monsterWide: { ...contexte.monsterWide, critInterdit: true } } : contexte;
  const sort = (critique: boolean): CoupCalcule => {
    // Une passe du modèle par part du passif et par suite de PV : les trois
    // tirages de la variance partagent celles qu'ils ont en commun.
    const passes = new Map<string, readonly CoupPorte[]>();
    return sortCalcule({
      pvMax,
      pvActuels,
      bouclier: coup.ignoreLesReductions ? 0 : bouclier,
      coups: (passifPct, pvAvant) => {
        const cle = `${passifPct}|${pvAvant.join('|')}`;
        let coups = passes.get(cle);
        if (!coups) {
          const opposeIci = { ...oppose, passifPct, reductionPct: oppose.artefactsPct + oppose.tenacitePct + passifPct };
          // `enemyHpPct` reste les PV au début du sort : ce que le réglage en
          // lit se juge là ; les PV de chaque coup viennent de `pvAvant`.
          const reglage = reglageContreLeDefenseur(contexte.setup, defenseur, combatLu, pvRestantsPct, opposeIci, critique);
          coups = coupsDuCombattant(attaquant, { ...contexteLu, setup: reglage }, pvAvant);
          passes.set(cle, coups);
        }
        return coups;
      },
      passif: (pvPct) => partDuPassif(etat, situation(pvPct)),
      facteurCritique: oppose.facteurCritique,
      plafondParCoup: plafondPct === null ? null : (pvMax * plafondPct) / 100,
      coupMortelAnnule: protections.some((p) => p.protection.genre === 'coupMortelAnnule'),
      passeLaSurvie: coup.passeLaSurvie,
    });
  };
  const normal = sort(false);
  return {
    defenseur: combat,
    attaquant: auCombat,
    oppose,
    pvMax,
    pvActuels,
    bouclier,
    critiqueInterdit,
    normal,
    critique: critiqueInterdit ? normal : sort(true),
  };
}
