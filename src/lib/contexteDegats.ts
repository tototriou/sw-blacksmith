// Ce que la FICHE d'un monstre apporte au calcul des dégâts réels, et le
// contexte de calcul qui en sort.
//
// ⚠️ **Producteur UNIQUE.** L'écran de l'Optimizer, la ligne de commande et le
// Calculateur de dégâts lisent tous la même vingtaine de passifs et de
// modificateurs dans la fiche de compétences. Assemblés à la main de chaque
// côté, un modificateur ajouté au moteur manquait à l'un d'eux sans que `tsc`
// le voie (un champ optionnel de `monsterWide` oublié reste un objet valide).
// Ils passent donc tous par `modificateursDuMonstre`, puis par
// `contexteDegatsReels` pour le contexte de note.
import {
  computeTotalDamage,
  monsterBonusDegatsConditionnel,
  monsterBonusDegatsSelonCr,
  monsterBonusDegatsSelonDef,
  monsterBonusDegatsSelonVit,
  monsterBonusDegatsStackable,
  monsterBonusEcartDef,
  monsterBonusFixeCiblePvMax,
  monsterBonusFixeMaxHpPropre,
  monsterBonusParEffetCible,
  monsterBonusParEffetPropre,
  monsterBonusSacrifice,
  monsterBonusSiAtqSeuil,
  monsterBonusStatFixe,
  monsterCombatStatProfiles,
  monsterConditionsCombat,
  monsterCritInterdit,
  monsterCritRateSelonVit,
  monsterCritSiPlusRapide,
  monsterOffensivePassives,
  ReleveDesCoups,
  type ArtifactDamageProfile,
  type AurasPropres,
  type BonusDegatsConditionnelProfile,
  type BonusDegatsStackableProfile,
  type BonusMonstreParEffetProfile,
  type BonusMonstreParEffetPropreProfile,
  type BonusSacrificeProfile,
  type CombatStatProfile,
  type ConditionMonstreProfile,
  type DamageSetup,
  type MonsterWideDamageModifiers,
  type PassifOffensifProfile,
  type SkillDamageProfile,
} from './damage';
import type { DetailMonstre } from './monsterSkills';
import type { RealDamageContext } from './runeBuildOptim';
import type { StatRow } from './stats';
import type { ElementKey } from '../types';

/**
 * Les passifs et modificateurs qu'un monstre porte, lus dans sa fiche de
 * compétences. Chaque profil est rendu ENTIER (`null` quand le monstre ne le
 * porte pas) : la carte « Dégâts réels » en affiche le nom et les réglages, le
 * calcul n'en lit qu'une partie, groupée dans `monsterWide`.
 */
export interface ModificateursDuMonstre {
  passifs: PassifOffensifProfile[];
  critSiPlusRapide: boolean;
  bonusDegatsSelonVit: { ecartMax: number; pctMax: number } | null;
  bonusDegatsStack: BonusDegatsStackableProfile | null;
  critRateSelonVit: { ptsParVit: number } | null;
  bonusStatFixe: { cr: number; cd: number } | null;
  bonusFixeCiblePvMax: { pct: number } | null;
  bonusEcartDef: { coeff: number } | null;
  bonusFixeMaxHpPropre: { pct: number } | null;
  bonusSacrifice: BonusSacrificeProfile | null;
  bonusParEffetCible: BonusMonstreParEffetProfile | null;
  bonusParEffetPropre: BonusMonstreParEffetPropreProfile | null;
  conditionsCombat: ConditionMonstreProfile[];
  combatStats: CombatStatProfile[];
  critInterdit: boolean;
  bonusDegatsConditionnel: BonusDegatsConditionnelProfile | null;
  bonusDegatsSelonCr: { ratio: number } | null;
  bonusDegatsSelonDef: { defMax: number; pctMax: number } | null;
  bonusSiAtqSeuil: { seuil: number; pct: number } | null;
  /** Les modificateurs que le calcul lit à chaque instance, groupés pour lui. */
  monsterWide: MonsterWideDamageModifiers;
}

/** `detail` absent (fiche non chargée) : aucun passif, aucun modificateur. */
export function modificateursDuMonstre(detail: DetailMonstre | null): ModificateursDuMonstre {
  const critRateSelonVit = monsterCritRateSelonVit(detail);
  const bonusStatFixe = monsterBonusStatFixe(detail);
  const bonusFixeCiblePvMax = monsterBonusFixeCiblePvMax(detail);
  const bonusEcartDef = monsterBonusEcartDef(detail);
  const bonusFixeMaxHpPropre = monsterBonusFixeMaxHpPropre(detail);
  const bonusSacrifice = monsterBonusSacrifice(detail);
  const bonusParEffetCible = monsterBonusParEffetCible(detail);
  const bonusParEffetPropre = monsterBonusParEffetPropre(detail);
  const conditionsCombat = monsterConditionsCombat(detail);
  const combatStats = monsterCombatStatProfiles(detail);
  const critInterdit = monsterCritInterdit(detail);
  return {
    passifs: monsterOffensivePassives(detail),
    critSiPlusRapide: monsterCritSiPlusRapide(detail),
    bonusDegatsSelonVit: monsterBonusDegatsSelonVit(detail),
    bonusDegatsStack: monsterBonusDegatsStackable(detail),
    critRateSelonVit,
    bonusStatFixe,
    bonusFixeCiblePvMax,
    bonusEcartDef,
    bonusFixeMaxHpPropre,
    bonusSacrifice,
    bonusParEffetCible,
    bonusParEffetPropre,
    conditionsCombat,
    combatStats,
    critInterdit,
    bonusDegatsConditionnel: monsterBonusDegatsConditionnel(detail),
    bonusDegatsSelonCr: monsterBonusDegatsSelonCr(detail),
    bonusDegatsSelonDef: monsterBonusDegatsSelonDef(detail),
    bonusSiAtqSeuil: monsterBonusSiAtqSeuil(detail),
    monsterWide: {
      critRateSelonVit: critRateSelonVit ?? undefined,
      bonusStatFixe: bonusStatFixe ?? undefined,
      bonusFixeCiblePvMax: bonusFixeCiblePvMax ?? undefined,
      bonusEcartDef: bonusEcartDef ?? undefined,
      bonusFixeMaxHpPropre: bonusFixeMaxHpPropre ?? undefined,
      bonusSacrifice: bonusSacrifice ?? undefined,
      bonusParEffetCible: bonusParEffetCible ?? undefined,
      bonusParEffetPropre: bonusParEffetPropre ?? undefined,
      conditionsCombat,
      combatStats,
      critInterdit,
    },
  };
}

/**
 * Le contexte de note des dégâts réels, artéfacts à part : ce que le monstre
 * porte (`modificateursDuMonstre`), le sort retenu, le réglage du combat et
 * l'élément du monstre. Les artéfacts s'y ajoutent par `contexteDegatsReels`,
 * ou plus tard quand ils se choisissent par candidat.
 */
export function contexteDegatsSansArtefacts(
  monstre: ModificateursDuMonstre,
  profile: SkillDamageProfile,
  setup: DamageSetup,
  element: ElementKey | null
): Omit<RealDamageContext, 'artefacts'> {
  return {
    profile,
    setup,
    element,
    passifs: monstre.passifs,
    critSiPlusRapide: monstre.critSiPlusRapide,
    bonusDegatsSelonVit: monstre.bonusDegatsSelonVit,
    bonusDegatsStack: monstre.bonusDegatsStack,
    monsterWide: monstre.monsterWide,
    bonusDegatsConditionnel: monstre.bonusDegatsConditionnel,
    bonusDegatsSelonCr: monstre.bonusDegatsSelonCr,
    bonusDegatsSelonDef: monstre.bonusDegatsSelonDef,
    bonusSiAtqSeuil: monstre.bonusSiAtqSeuil,
  };
}

/**
 * Les dégâts d'un jeu de stats dans ce contexte : la note « Dégâts réels » de
 * l'Optimizer, pour qui n'a pas de candidat de recherche (le Damage
 * Calculator). `dmgPctRelique` est l'apport Conquête de la relique
 * (`apportExclusive(...).dmgPct`).
 *
 * ⚠️ `objectiveScore` (runeBuildOptim.ts) garde son propre appel à
 * `computeTotalDamage` : il note des millions de candidats et reçoit une
 * préparation du réglage que ce chemin n'a pas. Les deux doivent rendre le
 * même nombre ; tests/calculateur-degats.test.ts les compare sur le corpus.
 */
export function degatsDuContexte(
  contexte: RealDamageContext,
  stats: StatRow[],
  propres: AurasPropres,
  dmgPctRelique = 0
): number {
  return computeTotalDamage(
    contexte.profile,
    contexte.passifs,
    stats,
    contexte.setup,
    propres,
    contexte.element,
    contexte.artefacts,
    contexte.critSiPlusRapide,
    contexte.bonusDegatsSelonVit,
    contexte.bonusDegatsStack,
    contexte.monsterWide,
    contexte.bonusDegatsConditionnel,
    contexte.bonusDegatsSelonCr,
    contexte.bonusDegatsSelonDef,
    contexte.bonusSiAtqSeuil,
    dmgPctRelique
  );
}

/** Un coup tel que la cible le reçoit. */
export interface CoupPorte {
  /** Ses dégâts, la part d'un passif qui l'accompagne comprise (Feng Yan). */
  degats: number;
  /** Il est critique : ce qui ne joue que sur un coup critique reçu le concerne (Camilla). */
  critique: boolean;
  /** La compétence qui le porte : le sort, ou le passif offensif qui frappe à sa suite. */
  skillCom2usId: number | null;
}

/**
 * Les coups de ce jeu de stats dans ce contexte, dans l'ordre où la cible les
 * reçoit : ceux du sort, puis ceux des passifs qui comptent. C'est le calcul
 * de `degatsDuContexte`, relevé coup par coup, pour qui doit suivre la cible
 * d'un coup à l'autre.
 *
 * Sans `pvCible`, la somme de leurs dégâts est `degatsDuContexte`. Avec eux
 * (les PV de la cible avant chaque coup, par rang, en % de ses PV max ; le
 * dernier vaut pour les coups suivants), chaque coup est calculé sur ces PV-là
 * au lieu de ceux que le calcul aurait creusés lui-même : un coup n'est juste
 * que si les PV d'avant lui sont fournis (`ReleveDesCoups`).
 */
export function coupsDuContexte(
  contexte: RealDamageContext,
  stats: StatRow[],
  propres: AurasPropres,
  dmgPctRelique = 0,
  pvCible?: readonly number[]
): CoupPorte[] {
  const releve = new ReleveDesCoups(pvCible);
  computeTotalDamage(
    contexte.profile,
    contexte.passifs,
    stats,
    contexte.setup,
    propres,
    contexte.element,
    contexte.artefacts,
    contexte.critSiPlusRapide,
    contexte.bonusDegatsSelonVit,
    contexte.bonusDegatsStack,
    contexte.monsterWide,
    contexte.bonusDegatsConditionnel,
    contexte.bonusDegatsSelonCr,
    contexte.bonusDegatsSelonDef,
    contexte.bonusSiAtqSeuil,
    dmgPctRelique,
    undefined,
    releve
  );
  // Une entrée par coup reçu : la première part d'un rang est le coup lui-même
  // (elle dit s'il est critique et qui le porte), les suivantes s'y ajoutent.
  const coups: CoupPorte[] = [];
  for (const part of releve.coups) {
    const coup = coups[part.rang];
    if (coup) coup.degats += part.sort + part.brut;
    else coups[part.rang] = { degats: part.sort + part.brut, critique: part.critique, skillCom2usId: part.skillCom2usId };
  }
  return coups;
}

/** Le contexte complet, artéfacts compris. */
export function contexteDegatsReels(
  monstre: ModificateursDuMonstre,
  profile: SkillDamageProfile,
  setup: DamageSetup,
  element: ElementKey | null,
  artefacts: ArtifactDamageProfile
): RealDamageContext {
  return { ...contexteDegatsSansArtefacts(monstre, profile, setup, element), artefacts };
}
