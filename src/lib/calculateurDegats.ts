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
// Ténacité, passif de réduction : reductionsSubies.ts), puis compare les
// dégâts à ses PV et à ses boucliers.
import {
  ARTIFACT_DAMAGE_NEUTRE,
  artifactDamageProfile,
  aurasPropresDesRunes,
  statsDeCombat,
  type AurasPropres,
  type CombatStatProfile,
  type DamageSetup,
  type StatsDeCombat,
} from './damage';
import { degatsDuContexte } from './contexteDegats';
import { activeSets, type StatKey } from './effects';
import { lignesDefensives, passifDeReductionRetenu, type PassifDeReduction } from './reductionsSubies';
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
   * Une réduction de dégâts saisie, en % : celle que pose un allié (Darion,
   * Dias, Kiel…) ou un passif que le calcul ne lit pas. Elle concourt avec le
   * passif du défenseur : seule la plus forte compte.
   */
  reductionSaisiePct?: number;
}

/** Ce que le calcul sait du coup, au-delà du contexte de dégâts de l'attaquant. */
export interface CoupDeLAttaquant {
  /** Le coup ignore les effets qui réduisent les dégâts reçus (`coupIgnoreLesReductions`). */
  ignoreLesReductions?: boolean;
}

/** Ce que le défenseur oppose aux dégâts au-delà de ses PV et de sa DEF, part par part. */
export interface DefenseOpposee {
  /** Lignes d'artéfact de dégâts reçus de l'élément de l'attaquant (305-309). */
  artefactsPct: number;
  /** Propriété Ténacité de la relique. */
  tenacitePct: number;
  /** Le passif retenu, ou la réduction saisie si elle est plus forte ; 0 quand le coup les ignore. */
  passifPct: number;
  /** Le passif qui donne `passifPct` ; `null` quand c'est la saisie, ou rien. */
  passif: PassifDeReduction | null;
  /** Le coup a ignoré un passif ou une réduction saisie qui auraient compté. */
  passifIgnore: boolean;
  /** La somme des trois : `DamageSetup.enemyReductionPct`. */
  reductionPct: number;
  /** Ligne d'artéfact « Dgts CRIT reçus » (214) : `DamageSetup.enemyCritDmgRecuPct`. */
  critRecuPct: number;
}

/**
 * Ce que le défenseur oppose à CE coup. Les trois parts s'additionnent dans le
 * terme Réductions (`Artefact + Passif`, swcalc ; Ténacité y est relevée avec
 * les lignes d'artéfact). Des passifs, seul le plus fort compte, et la
 * réduction saisie en est un : swcalc range parmi eux ceux que posent les
 * alliés (Darion, Dias).
 *
 * Un passif qui suit les PV du défenseur (seuil, proportion) est jugé sur ses
 * PV AVANT le sort, pour tous les coups du sort.
 *
 * ⚠️ **Hypothèse** : un coup qui « ignore les effets bénéfiques qui réduisent
 * les dégâts reçus » ignore le passif de réduction (et la réduction saisie,
 * qui en est un), et laisse les lignes d'artéfact et la relique. Le texte du
 * jeu ne dit pas ce que ces « effets » recouvrent, et rien n'est relevé. S'il
 * ignorait aussi l'équipement, `reductionPct` vaudrait 0 sur un tel coup.
 */
export function defenseOpposee(
  defenseur: Combattant,
  etat: EtatDuDefenseur,
  elementAttaquant: ElementKey | null,
  coup: CoupDeLAttaquant = {}
): DefenseOpposee {
  const lignes = lignesDefensives(defenseur.artefacts, elementAttaquant);
  const tenacitePct = apportExclusive(defenseur.relique, defenseur.stats, etat.reglage, defenseur.propres, defenseur.element)
    .reductionPct;
  const retenu = passifDeReductionRetenu(etat.passifsDeReduction ?? [], {
    elementAttaquant,
    pvRestantsPct: Math.min(100, Math.max(0, etat.pvRestantsPct)),
  });
  const saisie = etat.reductionSaisiePct ?? 0;
  const passifSeul = retenu?.pct ?? 0;
  const passifIgnore = coup.ignoreLesReductions === true && Math.max(passifSeul, saisie) > 0;
  const passifPct = coup.ignoreLesReductions ? 0 : Math.max(passifSeul, saisie);
  return {
    artefactsPct: lignes.reductionPct,
    tenacitePct,
    passifPct,
    passif: !coup.ignoreLesReductions && retenu !== null && passifSeul >= saisie ? retenu.passif : null,
    passifIgnore,
    reductionPct: lignes.reductionPct + tenacitePct + passifPct,
    critRecuPct: lignes.critRecuPct,
  };
}

/**
 * Le réglage de l'attaquant face à CE défenseur : ses totaux d'adversaire sont
 * ceux du défenseur au combat, et ce que le défenseur oppose aux dégâts y est
 * écrit. La saisie en parties de l'adversaire (`adversaire`) est retirée, pour
 * que rien ne réécrive ces totaux.
 */
export function reglageContreLeDefenseur(
  reglage: DamageSetup,
  defenseur: Combattant,
  combat: StatsDeCombat,
  pvRestantsPct: number,
  oppose: DefenseOpposee
): DamageSetup {
  return {
    ...reglage,
    adversaire: undefined,
    enemyHp: combat.hp,
    enemyDef: combat.def,
    enemyAtk: combat.atk,
    enemySpd: combat.spd,
    enemyElement: defenseur.element,
    enemyHpPct: pvRestantsPct,
    enemyReductionPct: oppose.reductionPct,
    enemyCritDmgRecuPct: oppose.critRecuPct,
  };
}

/** Les dégâts de l'attaquant dans un contexte donné, relique comprise : la note « Dégâts réels » de ce build. */
export function degatsDuCombattant(attaquant: Combattant, contexte: Omit<RealDamageContext, 'artefacts'>): number {
  const apport = apportExclusive(attaquant.relique, attaquant.stats, contexte.setup, attaquant.propres, attaquant.element);
  return degatsDuContexte(
    { ...contexte, artefacts: attaquant.artefacts.length ? artifactDamageProfile(attaquant.artefacts) : ARTIFACT_DAMAGE_NEUTRE },
    statsAvecApport(attaquant.stats, apport),
    attaquant.propres,
    apport.dmgPct
  );
}

/**
 * Part des PV de BASE du porteur que vaut un set Shield.
 *
 * ⚠️ **Hypothèse à confirmer.** Le jeu écrit « Bouclier 3 tours (15% PV) » et
 * la règle donnée est que la valeur se compte sur les PV de base du monstre
 * qui porte le set. Que plusieurs sets et plusieurs porteurs s'additionnent
 * n'est ni relevé ni cité.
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

/**
 * La variance des dégâts, en % : le jeu tire pour chaque coup un facteur entre
 * `1 − 2,8 %` et `1 + 2,8 %` (cité de swcalc, « Random Variance » ; ± 2,35 %
 * pour la part proportionnelle aux PV max de la cible). Le calcul des dégâts
 * rend la valeur CENTRALE.
 *
 * ⚠️ La fourchette (`fourchetteDesDegats`) est une ENVELOPPE : ± 2,8 % sur le
 * total, comme si tous les coups tiraient le même extrême et que rien
 * n'échappait à la variance. La part ajoutée après elle (dégâts fixes, bombes,
 * lignes d'artéfact de dégâts supplémentaires) n'y est pas soumise et la part
 * aux PV max de la cible varie moins : la fourchette du jeu tient DANS
 * celle-ci. Un verdict « tue » ou « survit » est donc sûr ; « incertain » peut
 * couvrir un coup que le jeu a déjà tranché.
 */
export const VARIANCE_DEGATS_PCT = 2.8;

/** Les dégâts au plus bas et au plus haut de la variance (voir `VARIANCE_DEGATS_PCT`). */
export function fourchetteDesDegats(degats: number): { min: number; max: number } {
  const centre = Math.max(0, degats);
  return { min: centre * (1 - VARIANCE_DEGATS_PCT / 100), max: centre * (1 + VARIANCE_DEGATS_PCT / 100) };
}

/**
 * Ce que le coup décide : `tue` quand même le tirage le plus bas tue,
 * `survit` quand même le plus haut ne tue pas, `incertain` entre les deux.
 */
export type Verdict = 'tue' | 'incertain' | 'survit';

/** Un coup calculé : son issue à la valeur centrale, sa fourchette et son verdict. */
export interface CoupCalcule extends IssueDuCoup {
  degatsMin: number;
  degatsMax: number;
  verdict: Verdict;
}

/** Le coup à sa valeur centrale, encadré par la variance. */
export function coupCalcule(degats: number, pvActuels: number, bouclier: number): CoupCalcule {
  const { min, max } = fourchetteDesDegats(degats);
  const verdict: Verdict = issueDuCoup(min, pvActuels, bouclier).tue
    ? 'tue'
    : issueDuCoup(max, pvActuels, bouclier).tue
      ? 'incertain'
      : 'survit';
  return { ...issueDuCoup(degats, pvActuels, bouclier), degatsMin: min, degatsMax: max, verdict };
}

export interface Affrontement {
  defenseur: StatsDeCombat;
  /** Ce que le défenseur a opposé aux dégâts, pour le montrer part par part. */
  oppose: DefenseOpposee;
  pvMax: number;
  pvActuels: number;
  bouclier: number;
  normal: CoupCalcule;
  critique: CoupCalcule;
}

/**
 * Le coup de l'attaquant sur le défenseur, en coup normal et en coup critique.
 *
 * `contexte` est celui de l'attaquant (`contexteDegatsSansArtefacts`) : son
 * sort, ses passifs et son réglage. Ses totaux d'adversaire, ce que le
 * défenseur oppose aux dégâts et son mode de critique sont remplacés ici ; le
 * reste du réglage est lu tel quel.
 */
export function calculerAffrontement(
  attaquant: Combattant,
  contexte: Omit<RealDamageContext, 'artefacts'>,
  defenseur: Combattant,
  etat: EtatDuDefenseur,
  coup: CoupDeLAttaquant = {}
): Affrontement {
  const combat = defenseurAuCombat(defenseur, etat.reglage, etat.combatStats);
  const pvRestantsPct = Math.min(100, Math.max(0, etat.pvRestantsPct));
  const oppose = defenseOpposee(defenseur, etat, attaquant.element, coup);
  const reglage = reglageContreLeDefenseur(contexte.setup, defenseur, combat, pvRestantsPct, oppose);
  const pvMax = combat.hp;
  const pvActuels = (pvMax * pvRestantsPct) / 100;
  const pvBase = defenseur.stats.find((s) => s.key === 'hp')?.base ?? 0;
  const bouclier =
    bouclierDesSets([{ pvBase, sets: defenseur.setsShield }, ...(etat.alliesShield ?? [])]) + Math.max(0, etat.bouclierEnPlus ?? 0);
  const degats = (critMode: DamageSetup['critMode']) =>
    degatsDuCombattant(attaquant, { ...contexte, setup: { ...reglage, critMode } });
  return {
    defenseur: combat,
    oppose,
    pvMax,
    pvActuels,
    bouclier,
    normal: coupCalcule(degats('normal'), pvActuels, bouclier),
    critique: coupCalcule(degats('crit'), pvActuels, bouclier),
  };
}
