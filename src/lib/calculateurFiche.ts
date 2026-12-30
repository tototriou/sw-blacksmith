// L'état de l'écran du Calculateur de dégâts : la fiche des deux monstres, le
// réglage de chacun et l'état du défenseur ; sa relecture depuis le stockage,
// et son passage au calcul (calculateurDegats.ts).
//
// ⚠️ **Une fiche, deux façons de la remplir.** Un build importé et une saisie
// à la main écrivent la MÊME fiche (`SaisieCombattant`) : l'import la remplit
// (`ficheDuBuild`), puis chaque valeur reste modifiable. Le calcul ne lit que
// la fiche, il ne sait pas d'où elle vient.
import {
  ARTIFACT_DAMAGE_NEUTRE,
  DEFAULT_DAMAGE_SETUP,
  artifactDamageProfile,
  champsDuCombat,
  monsterDamageSkills,
  resolveDamageSkill,
  resolvedLeaderSkill,
  statsDebutCombat,
  summonerSkillBonus,
  type DamageSetup,
  type LeaderSkillStat,
  type SetAura,
  type SkillDamageProfile,
} from './damage';
import {
  calculerAffrontement,
  combattantDeLaSaisie,
  combattantDuBuild,
  saisieDuCombattant,
  type Affrontement,
  type Combattant,
  type LigneArtefactSaisie,
  type SaisieCombattant,
} from './calculateurDegats';
import { contexteDegatsSansArtefacts, modificateursDuMonstre } from './contexteDegats';
import { damageSetupApresChangementMonstre } from './damageSetupTransition';
import { ARTIFACT_SUB_MAX } from './artifacts';
import { RELIC_UNIQUE, palierDeLaPropriete, relicUniqueAuNiveau, valeurArtefactPropre, type StatKey } from './effects';
import { formesJouables } from './monsterForms';
import type { DetailMonstre } from './monsterSkills';
import { damageSetupLu } from './optimizerRecipe';
import {
  CODES_LIGNES_DEFENSIVES,
  coupIgnoreLesReductions,
  coupVerrouilleLesPassifs,
  coupsQuiPassentLaSurvie,
  reductionPourSesAllies,
  reductionsDuMonstre,
  type PassifDeProtection,
  type ReductionPourAllies,
  type ReductionsDuMonstre,
  type VerrouDesPassifs,
} from './reductionsSubies';
import { STATS_AVEC_BASE, monsterBaseStats } from './stats';
import type { SummonerSkills } from './competencesInvocateur';
import type { BaseStats, GearSet, Monster, RelicUnique } from '../types';

export type RoleCalculateur = 'attaquant' | 'defenseur';

/** La fiche d'un des deux monstres. */
export interface FicheCalculateur {
  /** L'espèce (`Monster.id`) ; `null` : aucun monstre choisi. */
  monstreId: string | null;
  /**
   * Les stats de base du build importé : celles de l'exemplaire du compte, qui
   * diffèrent de celles du bestiaire tant qu'il n'est pas au niveau maximum.
   * `null` : celles du bestiaire (`monsterBaseStats`).
   */
  base: BaseStats | null;
  saisie: SaisieCombattant;
  /**
   * La source qui a rempli la saisie (`SourceEquipement.cle`, ou
   * `SOURCE_IMPORT` pour la fenêtre d'import) ; `null` : saisie à la main, ou
   * modifiée depuis l'import.
   */
  source: string | null;
}

/** La source d'une fiche remplie par la fenêtre d'import. */
export const SOURCE_IMPORT = 'import';

/** Un allié du défenseur qui porte des sets Shield. */
export interface AllieShield {
  monstreId: string;
  sets: number;
}

export interface EtatCalculateur {
  attaquant: FicheCalculateur;
  defenseur: FicheCalculateur;
  /** Le réglage « Dégâts réels » de l'attaquant : son sort, les effets du combat, ce que son équipe lui apporte. */
  reglageAttaquant: DamageSetup;
  /** Ce que l'équipe du défenseur lui apporte (lead, buffs, auras) et l'état de ses propres passifs. */
  reglageDefenseur: DamageSetup;
  /** Les PV restants du défenseur, en % de ses PV max. */
  pvRestantsPct: number;
  alliesShield: AllieShield[];
  /** Un bouclier venu d'ailleurs (un sort), en points. */
  bouclierEnPlus: number;
  /**
   * L'allié du défenseur dont le passif réduit les dégâts que reçoivent ses
   * alliés (`Monster.id` ; `reductionPourSesAllies`). `null` : aucun.
   */
  allieReducteur: string | null;
  /** Le défenseur porte le buff Renvoi de dégâts. */
  renvoiDeDegats: boolean;
  /**
   * Les passifs du défenseur sont verrouillés (Oubli, « Passive skills will be
   * locked ») : ni ses réductions et protections ni ses stats acquises en
   * combat ne comptent. Le passif de l'allié, lui, compte toujours.
   */
  passifDesactive: boolean;
}

export const FICHE_VIDE: FicheCalculateur = { monstreId: null, base: null, saisie: { bonus: {} }, source: null };

export const ETAT_CALCULATEUR_INITIAL: EtatCalculateur = {
  attaquant: FICHE_VIDE,
  defenseur: FICHE_VIDE,
  reglageAttaquant: DEFAULT_DAMAGE_SETUP,
  reglageDefenseur: DEFAULT_DAMAGE_SETUP,
  pvRestantsPct: 100,
  alliesShield: [],
  bouclierEnPlus: 0,
  allieReducteur: null,
  renvoiDeDegats: false,
  passifDesactive: false,
};

/* --------------------------------------------------------------------------
 * Ce que la fiche montre
 * ----------------------------------------------------------------------- */

/**
 * Les stats que la fiche de chaque rôle saisit : celles que le calcul lit. Le
 * défenseur n'a ni Tx crit ni Dgts crit à opposer ; RES et Précision n'entrent
 * dans aucun calcul de dégâts.
 */
export const STATS_DE_LA_FICHE: Readonly<Record<RoleCalculateur, readonly StatKey[]>> = {
  attaquant: ['hp', 'atk', 'def', 'spd', 'cr', 'cd'],
  defenseur: ['hp', 'atk', 'def', 'spd'],
};

/** Les sets d'aura que la fiche saisit : ceux dont la stat entre dans un calcul de dégâts. */
export const SETS_AURA_DE_LA_FICHE: readonly SetAura[] = ['fight', 'determination', 'enhance'];

/**
 * Les sets que la fiche de ce rôle montre et garde : les sets d'aura, et
 * Shield pour le défenseur seul, dont le bouclier compte. La fiche ne garde
 * aucun autre set (import d'un build, relecture) : un set qu'elle ne montre
 * pas occuperait son compteur sans pouvoir être retiré.
 */
export function setsDeLaFiche(role: RoleCalculateur): readonly (SetAura | 'shield')[] {
  return role === 'defenseur' ? [...SETS_AURA_DE_LA_FICHE, 'shield'] : SETS_AURA_DE_LA_FICHE;
}

// Les sets de cette saisie que la fiche de ce rôle montre (`setsDeLaFiche`).
function setsMontres(saisie: SaisieCombattant, role: RoleCalculateur): Pick<SaisieCombattant, 'setsAura' | 'setsShield'> {
  const setsAura: Partial<Record<SetAura, number>> = {};
  for (const set of SETS_AURA_DE_LA_FICHE) if (saisie.setsAura?.[set]) setsAura[set] = saisie.setsAura[set];
  return { setsAura, setsShield: role === 'defenseur' ? (saisie.setsShield ?? 0) : 0 };
}

/** Six emplacements de rune : trois sets de deux runes au plus. */
export const SETS_MAX_PAR_MONSTRE = 3;

/** Les alliés du défenseur dont on compte les sets Shield, au plus. */
export const ALLIES_SHIELD_MAX = 5;

/** Les stats de base que la fiche emploie : celles de l'import, sinon celles du bestiaire. */
export function baseDeLaFiche(fiche: FicheCalculateur, monstre: Monster): BaseStats {
  return fiche.base ?? monsterBaseStats(monstre);
}

/**
 * La valeur que le champ d'une stat montre : le « + » de l'équipement pour PV,
 * ATQ, DEF et VIT, le total pour les autres (`STATS_AVEC_BASE`, comme partout
 * dans l'app).
 */
export function valeurSaisie(fiche: FicheCalculateur, base: BaseStats, stat: StatKey): number {
  const bonus = fiche.saisie.bonus[stat] ?? 0;
  return STATS_AVEC_BASE.has(stat) ? bonus : base[stat] + bonus;
}

/** La fiche avec cette saisie ; une valeur changée à la main détache la fiche de sa source. */
export function avecSaisie(fiche: FicheCalculateur, patch: Partial<SaisieCombattant>): FicheCalculateur {
  return { ...fiche, saisie: { ...fiche.saisie, ...patch }, source: null };
}

// Le lead qui hausse chaque stat de la fiche.
const LEAD_DE_LA_STAT: Partial<Record<StatKey, LeaderSkillStat>> = {
  hp: 'HP',
  atk: 'Attack Power',
  def: 'Defense',
  spd: 'Attack Speed',
  cr: 'Critical Rate',
  cd: 'Critical DMG',
};

/**
 * Les leads que la fiche de ce rôle propose : ceux des stats qu'elle saisit,
 * donc que le calcul lit. Ni RES ni Précision, et ni Tx critiq. ni Dgts
 * critiq. pour le défenseur.
 */
export function leadsProposes(role: RoleCalculateur): LeaderSkillStat[] {
  return STATS_DE_LA_FICHE[role].flatMap((stat) => LEAD_DE_LA_STAT[stat] ?? []);
}

/** Une stat de la fiche en parties : les colonnes du tableau de la fiche. */
export interface DetailStatDeLaFiche {
  base: number;
  // Le « + » de l'équipement, tel que la fiche le porte.
  runes: number;
  lead: number;
  invocateur: number;
  total: number;
}

/**
 * Les stats de la fiche en parties, comme l'adversaire de la fenêtre « Dégâts
 * réels » : base, runes, part du lead, part des compétences d'invocateur et
 * total. `reglage` est celui de ce monstre : son lead et le contenu du combat.
 *
 * `total` est la stat **au début du combat** telle que le calcul la lit
 * (`statsDebutCombat`) : le lead, les compétences d'invocateur et les sets
 * d'aura, ceux de la fiche comme ceux des alliés, dans un seul arrondi. Les
 * buffs, les passifs et la propriété de la relique s'ajoutent ensuite, au
 * calcul. `lead` et `invocateur` en sont les parts, pour l'affichage : avec
 * la base et les runes, elles font le total à un point d'arrondi près, tant
 * qu'aucun set d'aura ne compte.
 *
 * Tx critiq. et Dgts critiq. se lisent en points : le lead et les compétences
 * d'invocateur s'ajoutent au total de la fiche, comme dans le calcul du coup.
 */
export function detailDesStats(
  role: RoleCalculateur,
  fiche: FicheCalculateur,
  monstre: Monster,
  reglage: DamageSetup
): Partial<Record<StatKey, DetailStatDeLaFiche>> {
  const base = baseDeLaFiche(fiche, monstre);
  const combattant = combattantDeLaFiche(fiche, monstre);
  const debut = statsDebutCombat(combattant.stats, reglage, combattant.propres, combattant.element);
  const invoc = summonerSkillBonus(reglage.summonerSkills, combattant.element);
  const leader = resolvedLeaderSkill(reglage);
  const sortie: Partial<Record<StatKey, DetailStatDeLaFiche>> = {};
  for (const stat of STATS_DE_LA_FICHE[role]) {
    const runes = fiche.saisie.bonus[stat] ?? 0;
    const pctLead = leader && leader.stat === LEAD_DE_LA_STAT[stat] ? leader.pct : 0;
    if (stat === 'hp' || stat === 'atk' || stat === 'def' || stat === 'spd') {
      sortie[stat] = {
        base: base[stat],
        runes,
        lead: (base[stat] * pctLead) / 100,
        invocateur: (base[stat] * invoc.pct[stat]) / 100,
        total: debut[stat],
      };
    } else {
      const invocateur = stat === 'cd' ? invoc.cdPoints : 0;
      sortie[stat] = { base: base[stat], runes, lead: pctLead, invocateur, total: base[stat] + runes + pctLead + invocateur };
    }
  }
  return sortie;
}

/** La fiche avec cette valeur dans le champ d'une stat (voir `valeurSaisie`). */
export function avecStat(fiche: FicheCalculateur, base: BaseStats, stat: StatKey, valeur: number): FicheCalculateur {
  const bonus = STATS_AVEC_BASE.has(stat) ? valeur : valeur - base[stat];
  return avecSaisie(fiche, { bonus: { ...fiche.saisie.bonus, [stat]: bonus } });
}

/** Le nombre de sets portés par les runes de la fiche : sets d'aura et Shield. */
export function setsPortes(saisie: SaisieCombattant): number {
  const aura = saisie.setsAura ?? {};
  return (aura.fight ?? 0) + (aura.determination ?? 0) + (aura.enhance ?? 0) + (aura.accuracy ?? 0) + (aura.tolerance ?? 0) + (saisie.setsShield ?? 0);
}

/** Le plus grand nombre que ce set peut prendre, les autres restant ce qu'ils sont. */
export function setsMaxPour(saisie: SaisieCombattant, set: SetAura | 'shield'): number {
  const actuel = set === 'shield' ? (saisie.setsShield ?? 0) : (saisie.setsAura?.[set] ?? 0);
  return Math.max(0, SETS_MAX_PAR_MONSTRE - (setsPortes(saisie) - actuel));
}

/** La fiche avec ce nombre de sets, borné par les emplacements restants. */
export function avecSets(fiche: FicheCalculateur, set: SetAura | 'shield', nombre: number): FicheCalculateur {
  const borne = Math.min(setsMaxPour(fiche.saisie, set), Math.max(0, Math.round(nombre)));
  return set === 'shield'
    ? avecSaisie(fiche, { setsShield: borne })
    : avecSaisie(fiche, { setsAura: { ...fiche.saisie.setsAura, [set]: borne } });
}

// Une sous-propriété que le jeu peut encore donner : elle a un plafond.
const ligneConnue = (code: number): boolean => (ARTIFACT_SUB_MAX[code] ?? 0) > 0;

// Une pièce d'une seule ligne, pour demander au calcul s'il la lit.
const profilDUneLigne = (code: number) =>
  artifactDamageProfile([{ id: 0, kind: 'element', level: 0, rarity: 0, main: { code: 100, value: 0 }, subs: [{ code, value: 1 }] }]);
const PROFIL_NEUTRE = JSON.stringify(profilDUneLigne(0));

/**
 * Le calcul lit-il cette ligne d'artéfact pour ce rôle ? Demandé au calcul
 * lui-même, sans seconde table : en attaque, la ligne change le profil de
 * dégâts des artéfacts (`artifactDamageProfile`) ; en défense, elle est une
 * ligne de dégâts reçus (`CODES_LIGNES_DEFENSIVES`) ou amplifie un buff de
 * stat, que les stats de combat du défenseur lisent.
 */
export function ligneLueParLeCalcul(code: number, role: RoleCalculateur): boolean {
  const profil = profilDUneLigne(code);
  if (role === 'attaquant') return JSON.stringify(profil) !== PROFIL_NEUTRE;
  return (
    CODES_LIGNES_DEFENSIVES.includes(code) ||
    profil.ampliAtkPct !== ARTIFACT_DAMAGE_NEUTRE.ampliAtkPct ||
    profil.ampliDefPct !== ARTIFACT_DAMAGE_NEUTRE.ampliDefPct ||
    profil.ampliVitPct !== ARTIFACT_DAMAGE_NEUTRE.ampliVitPct
  );
}

/**
 * Les propriétés uniques de relique que la fiche de ce rôle propose : celles
 * que le calcul lit de ce côté. La Conquête ne sert qu'à qui frappe, la
 * Ténacité qu'à qui reçoit, la Régénération à aucun des deux.
 */
export function typesDeReliqueProposes(role: RoleCalculateur): number[] {
  const ecarte = role === 'attaquant' ? 'tenacite' : 'conquete';
  return Object.keys(RELIC_UNIQUE)
    .map(Number)
    .filter((type) => RELIC_UNIQUE[type].groupe !== ecarte && RELIC_UNIQUE[type].groupe !== 'regeneration');
}

/**
 * La propriété unique que la fiche pose quand on en choisit le type. Sa
 * tranche et son pourcentage ne se saisissent pas : ce sont ceux du jeu pour
 * ce type et pour le niveau de la relique (`relicUniqueAuNiveau`, règle donnée
 * par l'utilisateur). Changer de type garde le niveau de la relique décrite ;
 * la première propriété choisie, ou celle qui remplace une pièce hors de
 * l'échelle connue, part du niveau +0.
 */
export function reliqueChoisie(type: number, actuelle?: RelicUnique): RelicUnique | undefined {
  return relicUniqueAuNiveau(type, (actuelle && palierDeLaPropriete(actuelle)) ?? 0);
}

/* --------------------------------------------------------------------------
 * Remplir une fiche
 * ----------------------------------------------------------------------- */

/** La fiche d'une espèce choisie, sans équipement. */
export function ficheDeLEspece(monstreId: string): FicheCalculateur {
  return { ...FICHE_VIDE, monstreId };
}

/**
 * La fiche qu'un build remplit : elle calcule comme lui (`saisieDuCombattant`).
 * Elle ne garde du build que ce que le calcul lit pour ce rôle, comme la saisie
 * à la main : une ligne d'artéfact, une propriété de relique ou un set sans
 * effet de ce côté n'occupe pas la fiche (`setsDeLaFiche`).
 */
export function ficheDuBuild(monstre: Monster, gear: GearSet, source: string, role: RoleCalculateur): FicheCalculateur {
  const saisie = saisieDuCombattant(combattantDuBuild(gear, monstre.element));
  const relique = saisie.relique && typesDeReliqueProposes(role).includes(saisie.relique.type) ? saisie.relique : undefined;
  return {
    monstreId: String(monstre.id),
    base: { ...gear.base },
    saisie: {
      ...saisie,
      ...setsMontres(saisie, role),
      // Le cumul se fait en virgule flottante : deux pièces à 0,3 et 0,6
      // donnent 0,8999999999999999. La fiche porte la valeur que le jeu
      // affiche (`valeurArtefactPropre`), à un bit du cumul du build.
      lignesArtefacts: (saisie.lignesArtefacts ?? [])
        .filter((ligne) => ligneLueParLeCalcul(ligne.code, role))
        .map((ligne) => ({ code: ligne.code, value: valeurArtefactPropre(ligne.value) })),
      relique,
    },
    source,
  };
}

/** Le monstre de la fiche, prêt pour le calcul. */
export function combattantDeLaFiche(fiche: FicheCalculateur, monstre: Monster): Combattant {
  return combattantDeLaSaisie(baseDeLaFiche(fiche, monstre), monstre.element, fiche.saisie);
}

/**
 * L'état après un changement de fiche. Quand l'espèce change, le réglage de ce
 * monstre perd ce qui désignait l'ancien (son sort, ses passifs, ses cumuls)
 * et garde le contexte du combat, comme dans l'Optimizer
 * (`damageSetupApresChangementMonstre`).
 */
export function avecFiche(etat: EtatCalculateur, role: RoleCalculateur, fiche: FicheCalculateur): EtatCalculateur {
  const cleReglage = role === 'attaquant' ? 'reglageAttaquant' : 'reglageDefenseur';
  const memeEspece = etat[role].monstreId === fiche.monstreId;
  return {
    ...etat,
    [role]: fiche,
    [cleReglage]: memeEspece ? etat[cleReglage] : damageSetupApresChangementMonstre(etat[cleReglage]),
  };
}

/** Le contenu du combat (compétences d'invocateur) vaut pour les deux monstres. */
export function avecContenu(etat: EtatCalculateur, contenu: SummonerSkills): EtatCalculateur {
  return {
    ...etat,
    reglageAttaquant: { ...etat.reglageAttaquant, summonerSkills: contenu },
    reglageDefenseur: { ...etat.reglageDefenseur, summonerSkills: contenu },
  };
}

/** L'état avec un allié de plus qui porte un set Shield ; inchangé une fois `ALLIES_SHIELD_MAX` atteint. */
export function avecAllieShield(etat: EtatCalculateur, monstreId: string): EtatCalculateur {
  if (etat.alliesShield.length >= ALLIES_SHIELD_MAX) return etat;
  return { ...etat, alliesShield: [...etat.alliesShield, { monstreId, sets: 1 }] };
}

/** L'état sans l'allié de ce rang. */
export function sansAllieShield(etat: EtatCalculateur, rang: number): EtatCalculateur {
  return { ...etat, alliesShield: etat.alliesShield.filter((_, i) => i !== rang) };
}

/** L'état avec ce nombre de sets Shield sur l'allié de ce rang : de 1 à `SETS_MAX_PAR_MONSTRE`, seul le retrait l'ôte. */
export function avecSetsDeLAllie(etat: EtatCalculateur, rang: number, sets: number): EtatCalculateur {
  const borne = Math.min(SETS_MAX_PAR_MONSTRE, Math.max(1, Math.round(sets)));
  return { ...etat, alliesShield: etat.alliesShield.map((a, i) => (i === rang ? { ...a, sets: borne } : a)) };
}

/* --------------------------------------------------------------------------
 * Relire l'état conservé
 * ----------------------------------------------------------------------- */

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const nombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const entre = (v: unknown, min: number, max: number, defaut: number): number => (nombre(v) ? Math.min(max, Math.max(min, v)) : defaut);

const STATS: readonly StatKey[] = ['hp', 'atk', 'def', 'spd', 'cr', 'cd', 'res', 'acc'];
const AURAS: readonly SetAura[] = ['fight', 'determination', 'enhance', 'accuracy', 'tolerance'];

function baseLue(v: unknown): BaseStats | null {
  if (!estObjet(v) || !STATS.every((s) => nombre(v[s]) && (v[s] as number) >= 0)) return null;
  return { hp: v.hp, atk: v.atk, def: v.def, spd: v.spd, cr: v.cr, cd: v.cd, res: v.res, acc: v.acc } as BaseStats;
}

function reliqueLue(v: unknown): RelicUnique | undefined {
  if (!estObjet(v) || !nombre(v.type) || !RELIC_UNIQUE[v.type] || !nombre(v.tranche) || v.tranche <= 0) return undefined;
  return { type: v.type, tranche: v.tranche, percent: nombre(v.percent) && v.percent >= 0 ? v.percent : 0 };
}

function saisieLue(v: unknown): SaisieCombattant {
  if (!estObjet(v)) return { bonus: {} };
  const bonus: Partial<Record<StatKey, number>> = {};
  if (estObjet(v.bonus)) for (const s of STATS) if (nombre(v.bonus[s])) bonus[s] = v.bonus[s] as number;
  const setsAura: Partial<Record<SetAura, number>> = {};
  if (estObjet(v.setsAura)) for (const a of AURAS) if (nombre(v.setsAura[a])) setsAura[a] = entre(Math.round(v.setsAura[a] as number), 0, SETS_MAX_PAR_MONSTRE, 0);
  const lignes: LigneArtefactSaisie[] = [];
  if (Array.isArray(v.lignesArtefacts)) {
    for (const l of v.lignesArtefacts) {
      if (estObjet(l) && nombre(l.code) && ligneConnue(l.code) && nombre(l.value) && l.value >= 0 && !lignes.some((x) => x.code === l.code))
        lignes.push({ code: l.code, value: l.value });
    }
  }
  return {
    bonus,
    setsAura,
    setsShield: entre(nombre(v.setsShield) ? Math.round(v.setsShield) : 0, 0, SETS_MAX_PAR_MONSTRE, 0),
    lignesArtefacts: lignes,
    relique: reliqueLue(v.relique),
  };
}

function ficheLue(v: unknown, role: RoleCalculateur): FicheCalculateur {
  if (!estObjet(v) || typeof v.monstreId !== 'string' || v.monstreId === '') return FICHE_VIDE;
  const saisie = saisieLue(v.saisie);
  return {
    monstreId: v.monstreId,
    base: baseLue(v.base),
    saisie: { ...saisie, ...setsMontres(saisie, role) },
    source: typeof v.source === 'string' ? v.source : null,
  };
}

function alliesLus(v: unknown): AllieShield[] {
  if (!Array.isArray(v)) return [];
  const allies: AllieShield[] = [];
  for (const a of v) {
    if (allies.length >= ALLIES_SHIELD_MAX) break;
    if (estObjet(a) && typeof a.monstreId === 'string' && a.monstreId !== '' && nombre(a.sets))
      allies.push({ monstreId: a.monstreId, sets: entre(Math.round(a.sets), 1, SETS_MAX_PAR_MONSTRE, 1) });
  }
  return allies;
}

const reglageLu = (v: unknown): DamageSetup => {
  const lu = damageSetupLu(v);
  return lu ? { ...DEFAULT_DAMAGE_SETUP, ...lu } : DEFAULT_DAMAGE_SETUP;
};

/**
 * L'état relu du stockage, avec méfiance : chaque partie illisible repart de
 * son défaut, sans emporter les autres. Les deux réglages passent par la
 * validation d'une recette de l'Optimizer (`damageSetupLu`).
 */
export function lireEtatCalculateur(brut: string | null): EtatCalculateur {
  let v: unknown;
  try {
    v = brut === null ? null : JSON.parse(brut);
  } catch {
    return ETAT_CALCULATEUR_INITIAL;
  }
  if (!estObjet(v)) return ETAT_CALCULATEUR_INITIAL;
  return {
    attaquant: ficheLue(v.attaquant, 'attaquant'),
    defenseur: ficheLue(v.defenseur, 'defenseur'),
    reglageAttaquant: reglageLu(v.reglageAttaquant),
    reglageDefenseur: reglageLu(v.reglageDefenseur),
    pvRestantsPct: entre(v.pvRestantsPct, 0, 100, 100),
    alliesShield: alliesLus(v.alliesShield),
    bouclierEnPlus: entre(v.bouclierEnPlus, 0, Number.MAX_SAFE_INTEGER, 0),
    allieReducteur: typeof v.allieReducteur === 'string' && v.allieReducteur !== '' ? v.allieReducteur : null,
    renvoiDeDegats: v.renvoiDeDegats === true,
    passifDesactive: v.passifDesactive === true,
  };
}

/* --------------------------------------------------------------------------
 * De l'état au calcul
 * ----------------------------------------------------------------------- */

/** Un monstre et sa fiche de compétences. */
export interface MonstreDuCalcul {
  monstre: Monster;
  /** `null` : la fiche se charge (`chargement`), ou ce monstre n'en a pas (monstre perso, fiche indisponible). */
  detail: DetailMonstre | null;
  /** Sa fiche est demandée et n'est pas encore là : le calcul l'attend. */
  chargement?: boolean;
}

export type CalculDeLEtat =
  | {
      pret: false;
      /**
       * Ce qui manque pour calculer : un monstre, un sort que le calcul sait
       * lire, ou une fiche de compétences encore en route (`chargement`).
       */
      manque: RoleCalculateur | 'sort' | 'chargement';
    }
  | {
      pret: true;
      /**
       * Le défenseur n'a pas de fiche de compétences : aucun de ses passifs
       * n'est lu (réductions, protections, stats acquises en combat), et
       * l'écran le dit.
       */
      ficheDefenseurAbsente: boolean;
      affrontement: Affrontement;
      /** Le sort retenu (`resolveDamageSkill`). */
      sort: SkillDamageProfile;
      /** Ce sort peut-il être critique sur ce défenseur ? Sinon les deux coups sont le même. */
      critPossible: boolean;
      /**
       * Le passif du défenseur qui retire au sort son coup critique, `null`
       * quand aucun ne le fait : le sort n'en avait pas, le défenseur n'en
       * porte pas, ou sa condition n'est pas remplie.
       */
      critiqueInterdit: PassifDeProtection | null;
      /** Le sort ignore les effets bénéfiques qui réduisent les dégâts reçus : les boucliers et le buff de DEF. */
      ignoreLesReductions: boolean;
      /**
       * Ce qui verrouille les passifs du défenseur, `null` s'ils comptent :
       * l'attaque elle-même (`sort` : elle n'active pas les passifs des
       * ennemis, celui de l'allié choisi compris) ou l'interrupteur de l'écran
       * (`ecran` : l'effet Oubli, qui ne touche pas l'allié). Le sort prime.
       */
      verrouDesPassifs: VerrouDesPassifs | null;
      /** Ce que porte la fiche du défenseur : passifs lus, protections, et réductions hors calcul. */
      reductions: ReductionsDuMonstre;
      /** La réduction que l'allié choisi pose sur le défenseur ; `null` : aucun allié, ou il n'en pose pas. */
      reductionDeLAllie: ReductionPourAllies | null;
    };

/**
 * Le calcul de l'écran. Tout ce que le coup lit vient des mêmes producteurs
 * que l'Optimizer : le sort retenu, les passifs de l'attaquant
 * (`modificateursDuMonstre`), son contexte de dégâts, puis l'affrontement.
 * `monstreDe` rend un monstre du bestiaire par son `Monster.id` (`null` :
 * espèce inconnue) : un allié porteur de sets Shield y prend ses PV de base,
 * l'allié qui réduit les dégâts son passif ; un allié inconnu ne compte pas.
 */
export function calculDeLEtat(
  etat: EtatCalculateur,
  attaquant: MonstreDuCalcul | null,
  defenseur: MonstreDuCalcul | null,
  monstreDe: (monstreId: string) => Monster | null
): CalculDeLEtat {
  if (!attaquant) return { pret: false, manque: 'attaquant' };
  if (!defenseur) return { pret: false, manque: 'defenseur' };
  // ⚠️ Une fiche en route n'est pas une fiche absente : calculer sans elle
  // montrerait, le temps du chargement, un résultat sans les passifs du monstre.
  if (attaquant.chargement || defenseur.chargement) return { pret: false, manque: 'chargement' };
  const sort = resolveDamageSkill(monsterDamageSkills(attaquant.detail), etat.reglageAttaquant.skillCom2usId);
  if (!sort) return { pret: false, manque: 'sort' };
  const modificateurs = modificateursDuMonstre(attaquant.detail);
  const contexte = contexteDegatsSansArtefacts(modificateurs, sort, etat.reglageAttaquant, attaquant.monstre.element);
  const reductions = reductionsDuMonstre(defenseur.detail);
  const ignoreLesReductions = coupIgnoreLesReductions(attaquant.detail, sort.skillCom2usId);
  const critDuSort = champsDuCombat(sort).crit && !modificateurs.critInterdit;
  const reductionDeLAllie = reductionDeLAllieChoisi(etat, monstreDe);
  const verrou: VerrouDesPassifs | null = coupVerrouilleLesPassifs(attaquant.detail, sort.skillCom2usId)
    ? 'sort'
    : etat.passifDesactive
      ? 'ecran'
      : null;
  const affrontement = calculerAffrontement(
    combattantDeLaFiche(etat.attaquant, attaquant.monstre),
    contexte,
    combattantDeLaFiche(etat.defenseur, defenseur.monstre),
    {
      reglage: etat.reglageDefenseur,
      combatStats: verrou ? [] : modificateursDuMonstre(defenseur.detail).combatStats,
      pvRestantsPct: etat.pvRestantsPct,
      alliesShield: etat.alliesShield.flatMap((a) => {
        const porteur = monstreDe(a.monstreId);
        return porteur ? [{ pvBase: monsterBaseStats(porteur).hp, sets: a.sets }] : [];
      }),
      bouclierEnPlus: etat.bouclierEnPlus,
      passifsDeReduction: verrou ? [] : reductions.passifs,
      protections: verrou ? [] : reductions.protections,
      haussesSubies: verrou ? [] : reductions.hausses,
      // L'Oubli posé sur le défenseur ne touche pas son allié ; une attaque
      // qui n'active pas les passifs des ennemis n'active pas le sien non plus.
      reductionDeLAllie: verrou === 'sort' ? undefined : reductionDeLAllie?.regle,
      renvoiDeDegats: etat.renvoiDeDegats,
    },
    { ignoreLesReductions, passeLaSurvie: coupsQuiPassentLaSurvie(attaquant.detail) }
  );
  // Le défenseur peut retirer au sort un critique qu'il avait ; il ne lui en donne pas.
  const critiqueInterdit = critDuSort ? affrontement.critiqueInterdit : null;
  return {
    pret: true,
    ficheDefenseurAbsente: defenseur.detail === null,
    affrontement,
    sort,
    critPossible: critDuSort && critiqueInterdit === null,
    critiqueInterdit,
    ignoreLesReductions,
    verrouDesPassifs: verrou,
    reductions,
    reductionDeLAllie,
  };
}

/** La réduction que l'allié choisi pose sur le défenseur ; `null` sans allié, ou s'il n'en pose pas. */
export function reductionDeLAllieChoisi(
  etat: EtatCalculateur,
  monstreDe: (monstreId: string) => Monster | null
): ReductionPourAllies | null {
  const allie = etat.allieReducteur === null ? null : monstreDe(etat.allieReducteur);
  return reductionPourSesAllies(allie?.com2usId ?? null);
}

/**
 * Les monstres que l'écran propose comme « allié qui réduit les dégâts » :
 * parmi les formes jouables (celles de toute recherche de monstre), ceux dont
 * le passif protège leurs alliés.
 */
export function alliesReducteurs(monstres: Monster[]): Monster[] {
  return formesJouables(monstres).filter((m) => reductionPourSesAllies(m.com2usId) !== null);
}

/** L'état avec cet allié qui réduit les dégâts ; `null` : aucun. */
export function avecAllieReducteur(etat: EtatCalculateur, monstreId: string | null): EtatCalculateur {
  return { ...etat, allieReducteur: monstreId };
}
