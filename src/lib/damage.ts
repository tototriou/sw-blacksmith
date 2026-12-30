// Dégâts RÉELS d'un sort — la formule de la page Mécaniques (voir
// docs/02-app/mecaniques/) appliquée à un sort précis d'un monstre précis, contre
// un adversaire configuré.
//
// ⚠️ **Tout ce qui peut être DÉDUIT du sort ne se redemande jamais à
// l'utilisateur.** Les données SWARFARM (public/data/skills/<com2usId>.json,
// voir monsterSkills.ts) portent déjà le coefficient (`formule`), le nombre
// de coups (`coups`), la portée (`aoe`), l'ignore défense (un effet nommé
// « Ignore DEF ») et le gain de dégâts des améliorations de compétence
// (« Damage +10% »). L'écran ne demande donc QUE ce qu'aucune donnée ne peut
// savoir : l'adversaire et les effets de combat actifs. Corollaire côté UI —
// `SkillDamageProfile.variables` dit quelles entrées le sort consomme
// RÉELLEMENT, ce qui permet de n'afficher que celles-là (un sort qui ignore
// la défense ne montre ni la DEF ennemie ni la réduction de défense).
//
// ⚠️ **Modèle communautaire PRÉDICTIF**, comme la page Mécaniques — pas le
// code du jeu. Volontairement HORS modèle en v1 (et donc absent du résultat,
// jamais approximé en silence) : variance (±2,8 %), avantage élémentaire et
// glancing, lignes de dégâts d'artéfact, réductions autres que la marque,
// et les mécaniques propres à certains monstres (Deborah, Herteit…).

import type { Competence, DetailMonstre } from './monsterSkills';
import type { SummonerSkills } from './competencesInvocateur';
import type { SaisieAdversaire } from './saisieAdversaire';
import type { Dictionnaire } from '../i18n/fr';
import { phraseDegats } from '../i18n/phrasesDegats';
export type { SummonerSkills } from './competencesInvocateur';
import type { ArtifactDetail, ElementKey } from '../types';
import { StatRow } from './stats';
import { StatKey, activeSets } from './effects';

// ── Facteur de défense ───────────────────────────────────────────────────
// ⚠️ **Source unique** de la mitigation par la défense pour toute l'app —
// `objectiveScore('ehp')` (runeBuildOptim.ts) lit ces mêmes constantes plutôt
// que d'en garder une copie.
//
// ⚠️ **Alignées sur swcalc.cz** (`1000 / (1142 + 3,572 × DEF)`), et non plus
// sur les valeurs arrondies du wiki fandom (1140 / 3,5). L'écart avait été
// jugé négligeable de longue date — il l'est en valeur absolue (~0,3 % à
// 3 000 de DEF), mais rien ne justifiait de garder un arrondi quand la source
// de référence donne les vraies constantes. Décision explicite de
// l'utilisateur.
export const DEF_FACTOR_CONST = 1142;
export const DEF_FACTOR_COEF = 3.572;

// ⚠️ Ne vaut JAMAIS 1, même à DEF = 0 : le plancher est 1000/1142 ≈ 0,876 —
// une cible sans la moindre défense mitige quand même un peu.
export function defenseFactor(def: number): number {
  return 1000 / (DEF_FACTOR_CONST + DEF_FACTOR_COEF * Math.max(0, def));
}

// ── Effets de combat modélisés ───────────────────────────────────────────
// Potences de base des buffs, tronquées vers le bas selon le bonus d'effet
// (`⌊base × (1 + effet/100)⌋`, voir docs/02-app/mecaniques/). v1 n'expose PAS de
// bonus d'effet : la potence de base s'applique telle quelle.
//
// ⚠️ Chaque effet porte ici son ICÔNE de jeu (même hébergement SWARFARM que
// `EffetCompetence.icone`, voir monsterSkills.ts — pas de fichier local,
// affichée telle quelle en `<img>` comme partout ailleurs dans l'app) : ce
// sont ces icônes qui SERVENT DE CONTRÔLE dans DamageSetupCard.tsx (une
// vignette cliquable, pas une case à cocher séparée) — les garder à côté de
// la constante qu'elles illustrent évite qu'elles divergent silencieusement
// si une constante change un jour.
export const ATK_BUFF_PCT = 50;
export const ATK_BUFF_ICON = 'https://swarfarm.com/static/herders/images/buffs/buff_attack_up.png';
export const DEF_BUFF_PCT = 70;
export const DEF_BUFF_ICON = 'https://swarfarm.com/static/herders/images/buffs/buff_defence_up.png';
export const SPD_BUFF_PCT = 30;
// Ralentissement posé sur la cible : −30 % de sa VIT de combat saisie, le
// pendant exact du buff de VIT (utilisateur, 2026-11-02).
export const RALENTISSEMENT_PCT = 30;
export const SPD_BUFF_ICON = 'https://swarfarm.com/static/herders/images/buffs/buff_speed.png';
// Réduction de défense (« def break ») : la DEF de la cible est multipliée
// par ce facteur.
export const DEF_BREAK_FACTOR = 0.3;
export const DEF_BREAK_ICON = 'https://swarfarm.com/static/herders/images/buffs/debuff_defence_down.png';
// Marque (« Branding ») : +25 % de dégâts subis. Additif dans le terme
// « Réductions » de l'équation finale, pas un multiplicateur du DMG%.
export const BRAND_BONUS_PCT = 25;
export const BRAND_ICON = 'https://swarfarm.com/static/herders/images/buffs/debuff_brand.png';
// Attaque conjointe (interrupteur « Attaque conjointe ») : l'effet SWARFARM
// `Ally Attack` n'a pas d'icône (`icone: null`) ; à défaut, l'icône de
// compétence de « Team Up » de Raoq éveillé (fiche 11012, compétence 2007),
// un sort coopératif (choix de l'utilisateur, 2026-10-16).
export const ATTAQUE_CONJOINTE_ICON = 'https://swarfarm.com/static/herders/images/skills/skill_icon_0001_6_3.png';
// Seconde vignette « Pendant le tour d'un allié » (S1 des familles Chakram
// Dancer et Boomerang Warrior) : l'icône de compétence de « Crescent Moon
// Slash », le S1 de Shaina (fiche 21912, compétence 12602), dont la prose
// place l'attaque commune « during Boomerang Warrior's turn » (choix de
// l'utilisateur, 2026-10-16).
export const PENDANT_TOUR_ALLIE_ICON = 'https://swarfarm.com/static/herders/images/skills/skill_icon_0016_4_3.png';

// ── Effets d'ÉQUIPE (portés par un AUTRE monstre que celui optimisé) ────
// Contrairement à `PASSIFS_OFFENSIFS_CONNUS`/aux modificateurs monstre-wide
// plus haut, ceux-ci ne dépendent PAS du monstre optimisé — n'importe quel
// monstre peut en bénéficier si l'un de ces quatre est dans son équipe.
// Demande explicite de l'utilisateur : sélectionnables dans « Effets actifs »
// comme un buff ATQ, avec le PORTRAIT du monstre en icône plutôt qu'une
// icône de buff générique — d'où des URLs de PORTRAIT (`Monster.image`,
// swarfarm.com/.../monsters/…), pas `buffs/…` comme les icônes ci-dessus.
//
// Euldong — « Triumph Over Evil (Passive) » : « Increases the Critical
// Damage by 100% when an ally attacks the enemy ». Confirmé par
// l'utilisateur : ajoute 100 POINTS à la stat Dgts Crit (130 % → 230 %),
// comme les points plats des compétences d'invocateur (`cdPoints`) — pas un
// facteur ×2. ⚠️ Le texte du jeu précise que cet effet ne cumule pas avec
// un AUTRE effet d'augmentation de Dgts Crit — aucun de modélisé ici pour
// l'instant, donc sans conséquence actuellement.
export const EULDONG_CD_POINTS = 100;
export const EULDONG_ICON = 'https://swarfarm.com/static/herders/images/monsters/unit_icon_0133_1_4.png';

// Mirinae — S3 « Cursed Music » : « increases the damage of all allies and
// enemies by 30% until your next turn starts ». Même famille que la Marque
// (+25 %, additif dans le terme « Réductions ») — confirmé par
// l'utilisateur : « stacks additively with -DMG% artifacts ».
export const MIRINAE_BONUS_PCT = 30;
export const MIRINAE_ICON = 'https://swarfarm.com/static/herders/images/monsters/unit_icon_0057_1_5.png';

// Deborah — S3 « Blacksmith's Discernment (Passive) » : « Increases the
// decreasing effects of Attack Power, Defense, and Attack Speed that
// enemies receive by 30% ». Amplifie la RÉDUCTION de DEF d'une réduction de
// défense déjà active (`setup.defBreak`), jamais une réduction à elle
// seule — confirmé par l'utilisateur : « Effective DEF break is 91% with
// deborah passive and a defense break », soit
// `1 − (1 − DEF_BREAK_FACTOR) × 1,30 = 1 − 0,7×1,30 = 1 − 0,91 = 0,09`.
// ⚠️ Le texte précise « 15% if it's the boss » : `DEBORAH_AMPLIFY_BOSS`, lu
// quand le réglage dit que la cible est un boss (`DamageSetup.cibleBoss`).
// Seul l'Optimizer de donjon le pose : partout ailleurs la cible n'est pas un
// boss, et le cas à 30 % reste le seul calculé.
export const DEBORAH_AMPLIFY = 1.3;
export const DEBORAH_AMPLIFY_BOSS = 1.15;
export const DEBORAH_ICON = 'https://swarfarm.com/static/herders/images/monsters/unit_icon_0081_1_5.png';

// Miriam — S3 « Blacksmith's Technique (Passive) » : « Increases the
// increasing effects of Attack Power, Defense and Attack Speed that allies
// receive by 35% » — amplifie la MAGNITUDE des trois buffs (ATQ/DEF/VIT)
// déjà actifs, jamais leur simple présence. Généralise à ATQ/DEF le
// mécanisme déjà en place pour la VIT via un artéfact « Effet aug. VIT »
// (`speedBuffAmpliPct`) — mais Miriam, elle, est un TOGGLE (un monstre dans
// l'équipe ou non), pas une somme de lignes d'artéfact.
export const MIRIAM_AMPLIFY_PCT = 35;
export const MIRIAM_ICON = 'https://swarfarm.com/static/herders/images/monsters/unit_icon_0081_1_2.png';

// Dr. Matteo — S3 « Transmission (Passive) » : « increases the damage that
// allies deal to enemies by 20% while you are under an inability effect ».
// ⚠️ Formulation IDENTIQUE à Mirinae (« increases the damage… by X% »),
// jamais confirmée séparément comme additive avec la Marque — traitée par
// ANALOGIE de formulation, même terme « Réductions ». Condition (« pendant
// que Dr. Matteo est sous incapacité ») non déductible : toggle, désactivé
// par défaut.
export const TRANSMISSION_BONUS_PCT = 20;
export const TRANSMISSION_ICON = 'https://swarfarm.com/static/herders/images/monsters/unit_icon_0214_1_2.png';

// Velaska — S3 « Price of Pain (Passive) » : « When an ally with reduced
// HP attacks the enemy, the damage dealt increases in proportion to the
// amount of HP lost. » Confirmé par l'utilisateur : scaling LINÉAIRE,
// +0,5 % de dégâts par point de % de PV perdu. ⚠️ Contrairement aux quatre
// autres effets d'équipe (un simple toggle), l'app ne peut pas savoir de
// COMBIEN de PV le monstre optimisé a effectivement écopé — un second
// réglage (`velaskaPvPerduPct`, 0 par défaut) porte la valeur, à côté du
// toggle « Velaska dans l'équipe ».
export const VELASKA_PCT_PAR_PV_PERDU = 0.5;
export const VELASKA_ICON = 'https://swarfarm.com/static/herders/images/monsters/unit_icon_0175_1_5.png';

// ── Leader skill d'ÉQUIPE (choisi par l'utilisateur) ─────────────────────
// Généralise l'ancien `leaderSpeedPct` (un seul pourcentage de VIT nu) à
// TOUTE stat de lead — demande explicite : « choisir un leader skill…
// implémenter les leader skill de PV, d'ATQ, de DEF, de VIT, de Taux Crit
// et de dégâts crit ». Un CHOIX de l'utilisateur (comme les quatre effets
// d'équipe plus haut), jamais déduit d'un monstre — le lead vient d'un
// AUTRE monstre de l'équipe, potentiellement pas encore modélisé ici.
//
// ⚠️ **Vocabulaire SWARFARM, pas un vocabulaire maison** (`'Attack Power'`,
// pas `'atk'`) : ce sont EXACTEMENT les clés de `LeaderSkill.stat`
// (types.ts) et de `STAT_LABEL`/`leadIconUrl` (siege/LeadPill.tsx, déjà
// utilisées pour l'icône OFFICIELLE d'un lead ET son libellé court) —
// réutilisées telles quelles plutôt que dupliquées, exactement la mise en
// garde déjà écrite dans LeadPill.tsx (« deux tables de libellés
// auraient divergé »). `leadIconUrl` exige `area`/`element` (portée d'un
// VRAI lead de monstre) que ce choix utilisateur n'a pas : un lead choisi
// ici est toujours traité comme portée `'General'`, sans élément — direct
// dans `STAT_LABEL` mais pas dans `leadIconUrl`, il faut lui fournir un
// objet `LeaderSkill` minimal côté écran (voir DamageSetupCard.tsx).
export const LEADER_SKILL_STATS = ['HP', 'Attack Power', 'Defense', 'Attack Speed', 'Critical Rate', 'Critical DMG', 'Resistance', 'Accuracy'] as const;
export type LeaderSkillStat = (typeof LEADER_SKILL_STATS)[number];

// Valeurs de palier du corpus local public/data/monsters.json — jamais une
// formule générique : ces paliers ne suivent aucune progression régulière, et
// le maximum diffère d'une statistique à l'autre (33 % en VIT contre 50 % en
// ATQ).
//
// ⚠️ **La PORTÉE n'entre pas dans cette table, délibérément.** En jeu, une
// valeur de lead dépend de sa portée (33 % réservés à un contenu — guilde,
// arène —, 24 % universels, 30 % élémentaires…), du monstre qui la porte et
// de son nombre d'étoiles naturel. Sans importance ici : c'est l'utilisateur
// qui choisit le lead posé sur son équipe, même après son initialisation par
// le leader désigné. Une seule dimension — une liste de valeurs par statistique.
//
// ⚠️ **Un seul palier en Dégâts Crit est CORRECT**, pas un trou de la table :
// un seul monstre du jeu porte ce leader skill.
//
// ⚠️ **Les leads de RES et de Précision n'ont aucun effet sur les dégâts** :
// le combat et le score ne les lisent pas. Ils sont proposés pour la seule
// « Efficience plafonnée » de l'Optimizer (`plafondEfficienceDe`,
// efficiencePlafonnee.ts), qui compte le lead dans le total jugé (règle
// de l'utilisateur).
// La couverture des valeurs du corpus est vérifiée par
// tests/leader-skill-paliers.test.ts ; une valeur enregistrée hors liste
// reste acceptée par le modèle et affichée par l'écran.
// N'y ajouter une valeur qu'avec une source, jamais « au cas où ».
//
// ⚠️ **PV, ATQ et DEF ne partagent PLUS la même liste.** L'ancienne table les
// traitait comme identiques (`28, 33, 38, 40, 44, 50`) ; c'était le résultat
// d'un relevé partiel. ATQ monte à 50 avec un 35 que PV n'a pas, PV a un 17 et
// un 18 que DEF n'a pas, DEF ne descend pas sous 20. Ne pas les refactoriser
// en une seule ligne « parce qu'elles se ressemblent ».
export const LEADER_SKILL_VALEURS: Record<LeaderSkillStat, number[]> = {
  HP: [15, 17, 18, 21, 22, 25, 28, 30, 33, 38, 40, 44, 45, 50],
  'Attack Power': [15, 18, 20, 21, 22, 25, 28, 30, 33, 35, 38, 40, 44, 45, 50],
  Defense: [20, 21, 22, 25, 28, 30, 33, 38, 40, 44, 50],
  'Attack Speed': [10, 15, 16, 17, 19, 20, 21, 23, 24, 28, 30, 33],
  'Critical Rate': [10, 15, 16, 17, 19, 21, 23, 24, 28, 30, 33, 38],
  'Critical DMG': [25],
  Resistance: [15, 20, 25, 26, 28, 30, 33, 35, 38, 40, 41, 48, 50, 55],
  Accuracy: [15, 21, 26, 30, 35, 40, 41, 48, 50, 55],
};

// ── Compétences d'invocateur ─────────────────────────────────────────────
// Remplacent les anciens TOTEMS de guilde (onglet « Combat ») et DRAPEAUX de
// Guerre de Guilde (onglet « Guilde ») — le jeu a fusionné les deux systèmes
// dans « Comp. d'invocateur ».
//
// ⚠️ **Toujours supposées MAXÉES**, comme les améliorations de compétence
// (voir `skillupDamagePct`) et le rechargement (`paliersRechargement`) : même
// parti pris dans toute l'app. Ce sont les valeurs Lv.20 des captures du jeu.
//
// ⚠️ **Deux états, pas deux interrupteurs indépendants** : les compétences de
// Combat s'appliquent toujours ; l'onglet Guilde ne s'ajoute qu'en contenu de
// guilde, où Combat compte AUSSI. « Guilde » implique donc toujours « Combat ».
// Il n'existe volontairement aucun état « aucune » : il ne correspond à aucune
// situation du jeu et sous-estimerait silencieusement toutes les statistiques.

// Les deux valeurs, dans l'ordre d'affichage ; leurs libellés sont sous
// `degats.contenusInvocateur` du dictionnaire.
export const SUMMONER_SKILLS: SummonerSkills[] = ['normal', 'guilde'];

// Onglet « Combat » — s'applique partout.
const COMBAT_PCT = { atk: 20, def: 20, hp: 20, spd: 15 } as const;
// ⚠️ Les Dgts Crit sont en POINTS de pourcentage ajoutés à la stat (comme une
// sous-stat de rune), pas un pourcentage de la base : un monstre à 150 % passe
// à 175 %, il ne gagne pas 25 % de 150.
const COMBAT_CD_POINTS = 25;
// « Puis. d'att. de <élément> » — ne bénéficie qu'aux monstres de CET élément.
// ⚠️ Déduit de l'élément du monstre optimisé, jamais demandé à l'utilisateur
// (même principe que le reste de ce module).
const COMBAT_ELEMENT_ATK_PCT = 21;

// Onglet « Guilde » — EN PLUS de Combat, uniquement en contenu de guilde.
const GUILDE_PCT = { atk: 20, def: 20, hp: 20 } as const;
const GUILDE_CD_POINTS = 25;

// Bonus total apporté par les compétences d'invocateur, séparé en un
// pourcentage (appliqué à la stat de BASE, comme le totem de vitesse l'était
// déjà — voir `pctSpeedBonus` dans speed.ts et docs/02-app/mecaniques/) et des
// points plats (Dgts Crit).
export function summonerSkillBonus(
  choix: SummonerSkills,
  element: ElementKey | null
): { pct: Record<'atk' | 'def' | 'hp' | 'spd', number>; cdPoints: number } {
  const pct = { atk: 0, def: 0, hp: 0, spd: 0 };
  let cdPoints = 0;

  pct.atk += COMBAT_PCT.atk;
  pct.def += COMBAT_PCT.def;
  pct.hp += COMBAT_PCT.hp;
  pct.spd += COMBAT_PCT.spd;
  cdPoints += COMBAT_CD_POINTS;
  // ⚠️ `'unknown'` (élément inconnu/monstre perso) ne reçoit RIEN : aucune des
  // cinq compétences élémentaires ne le couvre en jeu.
  if (element && element !== 'unknown') pct.atk += COMBAT_ELEMENT_ATK_PCT;

  if (choix === 'guilde') {
    pct.atk += GUILDE_PCT.atk;
    pct.def += GUILDE_PCT.def;
    pct.hp += GUILDE_PCT.hp;
    cdPoints += GUILDE_CD_POINTS;
  }
  return { pct, cdPoints };
}

// ── Formules de compétence ───────────────────────────────────────────────
// Les variables que ce module sait évaluer. Toute autre variable rencontrée
// (`{Relative SPD}`, `{Attacker's Level}`, `ABSORPTION_TOT_CNT`…) rend le
// sort NON PRIS EN CHARGE — mieux vaut le dire que produire un nombre
// plausible mais faux.
// ⚠️ `Relative SPD` — `(Ta VIT totale − VIT totale de la cible) / VIT totale
// de la cible`, confirmée par l'utilisateur. Dépend de la VIT de
// l'ADVERSAIRE (`DamageSetup.enemySpd`, saisie manuelle comme `enemyDef`),
// pas seulement de la sienne — d'où sa présence ici plutôt qu'un simple
// alias de `SPD`.
export type DamageVariable =
  | 'ATK'
  | 'DEF'
  | 'SPD'
  | 'MAX HP'
  | 'Current HP %'
  | 'Current HP'
  | 'Missing HP'
  | 'Living Ally %'
  | 'Alive Enemies'
  | 'Sacrifice Reserve %'
  | 'Target MAX HP'
  | 'Target Current HP %'
  | 'Target SPD'
  | 'Relative SPD';

const SUPPORTED_VARIABLES: DamageVariable[] = [
  'ATK',
  'DEF',
  'SPD',
  'MAX HP',
  'Current HP %',
  'Current HP',
  'Missing HP',
  'Living Ally %',
  'Alive Enemies',
  'Sacrifice Reserve %',
  'Target MAX HP',
  'Target Current HP %',
  'Target SPD',
  'Relative SPD',
];

// Stat de l'attaquant derrière chaque variable qui en est une — sert à savoir
// quelles stats du build la recherche doit privilégier (voir
// `damageRelevantStats`). Les variables de CIBLE n'y figurent pas : elles ne
// dépendent pas des runes. `Relative SPD` dépend de SA PROPRE vitesse (plus
// elle est haute, plus le ratio monte) — 'spd', comme `SPD`.
const VARIABLE_STAT: Partial<Record<DamageVariable, StatKey>> = {
  ATK: 'atk',
  DEF: 'def',
  SPD: 'spd',
  'MAX HP': 'hp',
  'Current HP %': 'hp',
  'Current HP': 'hp',
  'Missing HP': 'hp',
  'Relative SPD': 'spd',
};

// ── Contribution des ARTÉFACTS au calcul de dégâts ───────────────────────
//
// Codes de substat d'artéfact (voir `ARTIFACT_SUB`, effects.ts) qui
// amplifient la MAGNITUDE d'un buff déjà actif, jamais la stat plate
// elle-même. Additionnés sur tous les artéfacts pris en compte : plusieurs
// lignes identiques sur des artéfacts différents se cumulent, comme en jeu.
//
// ⚠️ 226 alimente ATQ **et** DEF — c'est une seule ligne du jeu qui porte sur
// les deux, pas deux lignes distinctes.
const CODE_AMPLI_ATK = 204;
const CODE_AMPLI_DEF = 205;
/**
 * Quels BUFFS chaque ligne d'amplification renforce.
 *
 * ⚠️ **Source unique** : cette table alimente le calcul lui-même
 * (`artifactDamageProfile`), la liste des codes à protéger de la dominance
 * (`codesAmplificationActifs`) ET l'avertissement de verrouillage
 * (`codesEquivalentsAuVerrou`).
 *
 * ⚠️ **226 couvre ATQ ET DEF** : c'est une seule ligne du jeu qui renforce
 * les deux buffs, exactement comme 410 couvre deux compétences côté Dgts
 * CRIT. Même conséquence, donc : au CALCUL, un 226 vaut un 204 quand seul le
 * buff d'ATQ est actif ; au VERROUILLAGE, les deux codes sont étrangers.
 */
const CODE_AMPLI_PAR_BUFF: Record<number, ('atk' | 'def' | 'spd')[]> = {
  204: ['atk'],
  205: ['def'],
  206: ['spd'],
  226: ['atk', 'def'],
};
// ⚠️ Exporté : `ampliVitMaxAtteignable` (artifactOptim.ts) en a besoin pour
// lire l'amplification d'un artéfact. Une seconde constante « 206 » là-bas
// serait un nombre magique de plus à tenir à jour.
export const CODE_AMPLI_VIT = 206;
const CODE_AMPLI_ATK_DEF = 226;

/**
 * Les codes d'amplification de buff qui augmentent RÉELLEMENT les dégâts,
 * compte tenu des buffs actifs sur le monstre.
 *
 * ⚠️ **Existe parce qu'une sonde ligne-par-ligne ne peut pas les voir.**
 * `analyserPertinence` (artifactOptim.ts) mesure l'effet de CHAQUE
 * sous-propriété **seule** sur un artéfact synthétique. Or une amplification
 * de buff n'agit qu'en **combinaison** : le code 206 augmente les dégâts
 * bruts « en prop. de VIT » parce que `statsDeCombat` renvoie
 * `spd: maVitCombat(…, ampliVitPct)` — mais sondé seul, sans aucune ligne
 * 218-221, il donne des dégâts nuls avec comme sans. Delta zéro, donc classé
 * non pertinent, donc **éliminable par dominance** alors qu'il vaut des
 * dégâts. Signalé par l'utilisateur.
 *
 * ⚠️ **Indépendant du scaling du sort.** Les dégâts bruts ne passent pas par
 * la formule du sort : un monstre qui ne scale pas sur la DEF gagne quand
 * même d'un code 205 s'il a un buff de DEF et une ligne « Dgts supp. en prop.
 * de DEF ».
 *
 * ⚠️ **226 compte pour les DEUX** : c'est une seule ligne du jeu qui
 * amplifie le buff d'ATQ et celui de DEF, d'où sa présence dès que l'un ou
 * l'autre est actif.
 */
export function codesAmplificationActifs(setup: DamageSetup): number[] {
  const actif = { atk: setup.atkBuff, def: setup.defBuff, spd: setup.spdBuff };
  // Dérivé de `CODE_AMPLI_PAR_BUFF` : un code compte dès qu'AU MOINS un des
  // buffs qu'il renforce est levé — d'où 226 présent avec l'ATQ seule.
  return Object.entries(CODE_AMPLI_PAR_BUFF)
    .filter(([, buffs]) => buffs.some((b) => actif[b]))
    .map(([code]) => Number(code));
}

// « Dgts supp. en prop. de <stat> » — des dégâts BRUTS ajoutés À CHAQUE COUP,
// proportionnels à une stat de l'attaquant. Ni critiques, ni mitigés par la
// défense adverse (confirmé par l'utilisateur).
//
// ⚠️ Les échelles n'ont RIEN à voir entre elles, et c'est normal : le
// plafond du 218 est 1,5 (% des PV) quand celui du 221 est 200 (% de la
// VIT) — parce que 1,5 % de 40 000 PV et 200 % de 200 VIT donnent des
// ordres de grandeur comparables. Ne jamais « normaliser » ces valeurs entre
// elles. Voir docs/02-app/compte/.
const CODE_BRUT_PV = 218;
const CODE_BRUT_ATK = 219;
const CODE_BRUT_DEF = 220;
const CODE_BRUT_VIT = 221;

// « Aug. des dgts infl. au <élément> » — un artéfact d'ATTRIBUT majore les
// dégâts infligés à UN élément précis. Ne compte donc que si l'utilisateur a
// dit contre quel élément il optimise (`DamageSetup.enemyElement`).
//
// ⚠️ Un multiplicateur UNIFORME : contrairement aux lignes conditionnelles,
// il majore tous les builds à l'identique et ne peut donc jamais changer le
// classement d'une recherche. C'est la seule famille dont on soit certain
// qu'elle est sans effet sur le choix des runes.
const CODE_DEGATS_ELEMENT: Record<number, ElementKey> = {
  300: 'fire',
  301: 'water',
  302: 'wind',
  303: 'light',
  304: 'dark',
};

// « [Comp.N] Aug. Dgts CRIT » — des POINTS de Dgts Crit, mais SEULEMENT quand
// le sort calculé est celui visé. `profile.slot` donne le numéro.
//
// ⚠️ 410 (« Dgts CRIT [compétence 3/4] ») porte sur DEUX sorts à la fois :
// c'est la ligne que le jeu propose réellement dans sa recherche détaillée,
// là où 402/403 (Comp.3 et Comp.4 séparées) tombent sous « Autres
// sous-propriétés » — voir `SUB_ORDER`, effects.ts. Les deux formes sont
// gérées : un inventaire ancien peut porter les secondes.
const CODE_CD_PAR_SLOT: Record<number, number[]> = {
  400: [1],
  401: [2],
  402: [3],
  403: [4],
  410: [3, 4],
};

/**
 * Les autres lignes de « Dgts CRIT par compétence » qui couvrent au moins un
 * sort en COMMUN avec celle-ci.
 *
 * ⚠️ **Sert à AVERTIR au verrouillage, jamais à cumuler.** Au calcul des
 * dégâts, 402 (« [Comp.3] ») et 410 (« [compétence 3/4] ») font exactement la
 * même chose sur un S3. Mais un verrou somme **strictement par code**
 * (`valeurLigne`, artifactOptim.ts) : exiger 410 ignore un artéfact qui porte
 * 402, et réciproquement. Sur un inventaire mixte — les anciennes pièces
 * portent 402/403, les récentes 410 — le verrou écarte donc la moitié de
 * l'inventaire sans le dire. Signalé par l'utilisateur.
 *
 * ⚠️ **Dérivé de `CODE_CD_PAR_SLOT`**, jamais d'une seconde table : deux
 * codes sont voisins si leurs listes de sorts se croisent. 400 et 401
 * (Comp.1 et Comp.2) n'ont donc aucun voisin, ce qui est juste — aucune
 * ligne moderne ne les recouvre.
 */
export function codesEquivalentsAuVerrou(code: number): number[] {
  // ⚠️ DEUX familles à ce jour, même piège : les Dgts CRIT par compétence
  // (410 recouvre 402 et 403) et les amplifications de buff (226 recouvre 204
  // et 205). Une troisième n'aurait qu'à ajouter sa table ici.
  for (const table of [CODE_CD_PAR_SLOT, CODE_AMPLI_PAR_BUFF] as Record<number, readonly unknown[]>[]) {
    const miens = table[code];
    if (!miens) continue;
    return Object.entries(table)
      .filter(([autre, couvre]) => Number(autre) !== code && couvre.some((c) => miens.includes(c)))
      .map(([autre]) => Number(autre));
  }
  return [];
}

// « D.CRIT+ comp cib uniq pdt tour » — ne vaut que pour un coup MONO-CIBLE.
// La portée vient des données (`aoe`) ou, pour un sort à séquence curée
// (Blade Surge), de celle de chaque groupe de coups (`sequenceDeCoups`) —
// jamais d'une saisie.
const CODE_CD_MONO_CIBLE = 224;

// « Dgts CRIT 1re attaque » — SEULEMENT le premier coup du sort. Sur un S3 de
// Lushen (3 coups), les deux suivants n'en profitent pas.
const CODE_CD_PREMIERE_ATTAQUE = 411;

// « D.CRIT+ selon bon / mauvais état des PV ennemis » — des POINTS de Dgts
// Crit modulés LINÉAIREMENT par les PV restants de la cible : 222 vaut plein
// à 100 % de PV et rien à 0 %, 223 l'inverse. Aucun palier.
const CODE_CD_PV_CIBLE_HAUTS = 222;
const CODE_CD_PV_CIBLE_BAS = 223;

// « Dgts de bombe » — ne vaut que pour un sort de bombe.
const CODE_DEGATS_BOMBE = 210;

// « Dgts d'attaque conjointe » (209) et « Dgts de contre-attaque/attaque
// conjointe » (225) — des dégâts infligés en plus, dans le terme DMG%, sur
// une attaque conjointe seulement (`contexteAttaqueConjointe`).
// ⚠️ 208 (« Dgts de contre-attaque ») n'y entre JAMAIS : aucune contre-attaque
// n'est modélisée, et 225 ne compte que pour sa part d'attaque conjointe.
const CODES_DEGATS_ATTAQUE_CONJOINTE: ReadonlySet<number> = new Set([209, 225]);

// Ce qu'une paire d'artéfacts apporte au calcul de dégâts.
//
// ⚠️ **Un OBJET plutôt qu'un nombre**, là où le code ne portait que
// `ampliVitPct` : les artéfacts contribuent par plusieurs canaux
// indépendants, et les ajouter un à un comme paramètres positionnels aurait
// multiplié les signatures à rallonge dans les six emplacements qui
// traversent cette donnée (moteur, écran, deux scripts CLI). Un champ ajouté
// ici n'oblige plus à toucher aucune signature.
export interface ArtifactDamageProfile {
  ampliAtkPct: number;
  ampliDefPct: number;
  ampliVitPct: number;
  // Dégâts bruts par coup, en % de la stat correspondante (codes 218-221).
  brutPctPv: number;
  brutPctAtk: number;
  brutPctDef: number;
  brutPctVit: number;
  // Majoration des dégâts infligés, PAR ÉLÉMENT de cible (codes 300-304).
  // ⚠️ La table entière est portée ici, pas un seul nombre déjà résolu : le
  // profil reste une fonction PURE des artéfacts, et le choix de la cible
  // (`DamageSetup.enemyElement`) peut changer sans le recalculer.
  degatsElementPct: Partial<Record<ElementKey, number>>;
  // POINTS de Dgts Crit accordés à un slot de sort précis (codes 400-403, 410).
  cdPointsParSlot: Partial<Record<number, number>>;
  // POINTS de Dgts Crit, sorts MONO-CIBLE seulement (code 224).
  cdPointsMonoCible: number;
  // POINTS de Dgts Crit sur le PREMIER COUP seulement (code 411).
  cdPointsPremiereAttaque: number;
  // POINTS de Dgts Crit modulés par les PV restants de la cible (222/223).
  // ⚠️ Ces trois-là sont les SEULES lignes d'artéfact qui varient d'un coup à
  // l'autre — voir `coefCdParCoup` dans `computeSkillDamageDetail`.
  cdPointsPvCibleHauts: number;
  cdPointsPvCibleBas: number;
  // Majoration des dégâts de bombe (code 210).
  degatsBombePct: number;
  // Dégâts infligés en plus sur une ATTAQUE CONJOINTE (codes 209 et 225,
  // sommés ; jamais 208). Le profil reste une fonction pure des artéfacts :
  // c'est l'appelant du calcul qui le remet à 0 quand l'attaque calculée
  // n'est pas conjointe (`artefactsSelonContexteConjoint`).
  degatsAttaqueConjointePct: number;
}

// Aucun artéfact pris en compte — comportement strictement inchangé.
export const ARTIFACT_DAMAGE_NEUTRE: ArtifactDamageProfile = {
  ampliAtkPct: 0,
  ampliDefPct: 0,
  ampliVitPct: 0,
  brutPctPv: 0,
  brutPctAtk: 0,
  brutPctDef: 0,
  brutPctVit: 0,
  degatsElementPct: {},
  cdPointsParSlot: {},
  cdPointsMonoCible: 0,
  cdPointsPremiereAttaque: 0,
  cdPointsPvCibleHauts: 0,
  cdPointsPvCibleBas: 0,
  degatsBombePct: 0,
  degatsAttaqueConjointePct: 0,
};

// Majoration à appliquer contre CETTE cible — 0 si l'utilisateur a choisi
// d'ignorer l'élément, ou si aucun artéfact ne porte la ligne voulue.
export function artifactElementBonusPct(p: ArtifactDamageProfile, enemyElement: ElementKey | null | undefined): number {
  return enemyElement ? (p.degatsElementPct[enemyElement] ?? 0) : 0;
}

// POINTS de Dgts Crit apportés par les artéfacts POUR CE SORT précis —
// somme des lignes par compétence et, si le sort est mono-cible, de la ligne
// 224. Tout est déduit du profil du sort, rien n'est saisi. Pour un sort à
// séquence curée, `computeSkillDamageDetail` passe ici le profil de CHAQUE
// groupe de coups, dont `aoe` est la portée du groupe : 224 suit le coup.
// La ligne par compétence suit le slot de la compétence qui FRAPPE
// (`competenceQuiFrappe`, S1 appelé par un sort coopératif : 400, jamais 402
// ni 410 du déclencheur).
export function artifactCritDamagePoints(p: ArtifactDamageProfile, profile: SkillDamageProfile): number {
  const slot = profile.competenceQuiFrappe?.slot ?? profile.slot;
  return (p.cdPointsParSlot[slot] ?? 0) + (profile.aoe ? 0 : p.cdPointsMonoCible);
}

export function artifactDamageProfile(artifacts: ArtifactDetail[]): ArtifactDamageProfile {
  // ⚠️ `degatsElementPct` est un objet : le spread de la constante neutre le
  // partagerait entre tous les profils. Réinitialisé explicitement.
  const p: ArtifactDamageProfile = { ...ARTIFACT_DAMAGE_NEUTRE, degatsElementPct: {}, cdPointsParSlot: {} };
  for (const a of artifacts) {
    for (const s of a.subs) {
      // ⚠️ Via `CODE_AMPLI_PAR_BUFF` et non quatre `if` : la même table dit au
      // verrouillage quelles formes se recouvrent (voir
      // `codesEquivalentsAuVerrou`). Deux écritures de la même règle auraient
      // divergé — c'est déjà arrivé sur les libellés.
      const buffs = CODE_AMPLI_PAR_BUFF[s.code];
      if (buffs) {
        for (const b of buffs) {
          if (b === 'atk') p.ampliAtkPct += s.value;
          else if (b === 'def') p.ampliDefPct += s.value;
          else p.ampliVitPct += s.value;
        }
      } else if (s.code === CODE_BRUT_PV) p.brutPctPv += s.value;
      else if (s.code === CODE_BRUT_ATK) p.brutPctAtk += s.value;
      else if (s.code === CODE_BRUT_DEF) p.brutPctDef += s.value;
      else if (s.code === CODE_BRUT_VIT) p.brutPctVit += s.value;
      else if (s.code === CODE_CD_MONO_CIBLE) p.cdPointsMonoCible += s.value;
      else if (s.code === CODE_CD_PREMIERE_ATTAQUE) p.cdPointsPremiereAttaque += s.value;
      else if (s.code === CODE_CD_PV_CIBLE_HAUTS) p.cdPointsPvCibleHauts += s.value;
      else if (s.code === CODE_CD_PV_CIBLE_BAS) p.cdPointsPvCibleBas += s.value;
      else if (s.code === CODE_DEGATS_BOMBE) p.degatsBombePct += s.value;
      else if (CODES_DEGATS_ATTAQUE_CONJOINTE.has(s.code)) p.degatsAttaqueConjointePct += s.value;
      else {
        const el = CODE_DEGATS_ELEMENT[s.code];
        if (el) p.degatsElementPct[el] = (p.degatsElementPct[el] ?? 0) + s.value;
        // ⚠️ Une même ligne peut alimenter PLUSIEURS slots (410 → 3 et 4) :
        // elle compte en entier pour chacun, ce n'est pas un partage — même
        // logique que le code 226 pour ATQ/DEF.
        for (const slot of CODE_CD_PAR_SLOT[s.code] ?? []) {
          p.cdPointsParSlot[slot] = (p.cdPointsParSlot[slot] ?? 0) + s.value;
        }
      }
    }
  }
  return p;
}

// Les stats de combat que lisent les lignes 218-221 d'un profil — exactement
// celles d'`ajoutArtefactBrut` (`computeSkillDamageDetail`), lues sur ces
// mêmes champs : aucune seconde table code → stat. Consommée par la dominance
// des runes, qui doit protéger un bonus de set
// dont la stat nourrit ces lignes, alors que `damageRelevantStats` les exclut
// volontairement (décision de rétention, voir son en-tête).
export function statsDesLignesBrutes(p: ArtifactDamageProfile): StatKey[] {
  const stats: StatKey[] = [];
  if (p.brutPctPv !== 0) stats.push('hp');
  if (p.brutPctAtk !== 0) stats.push('atk');
  if (p.brutPctDef !== 0) stats.push('def');
  if (p.brutPctVit !== 0) stats.push('spd');
  return stats;
}

// Amplification du seul buff de VIT — `maVitCombat` n'a besoin que de
// celle-là, et la vitesse de combat se calcule dans des contextes qui
// n'ont rien à voir avec les dégâts.
export function speedBuffAmpliPct(artifacts: ArtifactDetail[]): number {
  return artifactDamageProfile(artifacts).ampliVitPct;
}

// Passifs qui forcent le coup CRITIQUE quand le monstre est plus rapide que
// sa cible — Ciri (Eau), Rigna/Magic Order Swordsinger (Eau). ⚠️ Ces passifs
// n'ont NI formule NI coups (`Competence.formule` vide) : ce ne sont PAS des
// `PASSIFS_OFFENSIFS_CONNUS` (aucune contribution de dégâts propre), mais un
// MODIFICATEUR sur l'ENSEMBLE des dégâts du monstre — confirmé par
// l'utilisateur : « le passif en lui-même ne fait pas de dégâts... c'est lui
// qui force le Crit ». Table séparée, même discipline de curation par nom
// exact.
const CRIT_SI_PLUS_RAPIDE_CONNUS = new Set(['Lady of Space and Time (Passive)', 'Speed Difference (Passive)']);

export function monsterCritSiPlusRapide(detail: DetailMonstre | null): boolean {
  if (!detail) return false;
  return detail.competences.some((c) => c.passif && CRIT_SI_PLUS_RAPIDE_CONNUS.has(c.nom));
}

// Brita (« Might of the Mercenary ») / Eivor Eau (« Might of the Clan »).
// La branche ATQ accorde +100 % de dégâts une fois un seuil TOTAL atteint.
// Dernier relevé utilisateur : Eivor exige 1 520 ATQ en combat. Brita garde
// son relevé indépendant à 1 671 ; les deux habillages ne sont donc plus
// supposés identiques sur cette valeur.
const BONUS_SI_ATQ_SEUIL_CONNUS: Record<string, { seuil: number; pct: number }> = {
  'Might of the Mercenary (Passive)': { seuil: 1671, pct: 100 }, // Mercenary Queen, Brita
  'Might of the Clan (Passive)': { seuil: 1520, pct: 100 }, // Eivor (Eau)
};

export function monsterBonusSiAtqSeuil(detail: DetailMonstre | null): { seuil: number; pct: number } | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    const trouve = c.passif && BONUS_SI_ATQ_SEUIL_CONNUS[c.nom];
    if (trouve) return trouve;
  }
  return null;
}

// Passifs qui majorent TOUS les dégâts du monstre proportionnellement à
// l'écart de VIT avec la cible, plafonné à `pctMax` à `ecartMax` points
// d'écart ou plus — Sonia/Battle Angel (« Evasion (Passive) », sans formule
// ni dégâts propres : encore un MODIFICATEUR, pas un
// `PASSIFS_OFFENSIFS_CONNUS`). Linéaire, confirmé par l'utilisateur : 50
// points d'écart = +50 %, 3 points = +3 %, 42 points = +42 %.
const BONUS_DEGATS_SELON_VIT_CONNUS: Record<string, { ecartMax: number; pctMax: number }> = {
  'Evasion (Passive)': { ecartMax: 50, pctMax: 50 }, // Sonia, Battle Angel
  // Confirmé par l'utilisateur : scaling linéaire, maximum de 200 % atteint
  // à +150 points d'écart de VIT — même mécanisme que Sonia, seuls les
  // paliers changent. Vérifié sur les données réelles : `formule: ""` sur
  // les deux (aucune contribution propre), texte SWARFARM identique mot
  // pour mot (« The damage increases up to 200% as your Attack Speed is
  // faster than the enemy's Attack Speed »). ⚠️ Heavenly Kicks n'existe que
  // sur Chun-Li (Lumière) — ses 4 autres formes élémentaires portent un
  // passif différent (Rankyaku).
  'Heavenly Kicks (Passive)': { ecartMax: 150, pctMax: 200 }, // Chun-Li (Lumière)
  'Turn Out (Passive)': { ecartMax: 150, pctMax: 200 }, // Leah (Lumière)
};

// Passifs qui augmentent le Taux Crit en proportion de la VIT de combat —
// Ciri (Feu, « Wolf School Training ») et Magic Order Swordsinger (Feu) /
// Reyka (« Quick Execution ») : « Your Critical Rate increases in
// proportion to your Attack Speed. Additionally, if your Critical Rate
// exceeds 100%, your Critical Damage increases by the exceeded amount. »
// `formule: ""` sur les trois — encore un MODIFICATEUR, pas un
// `PASSIFS_OFFENSIFS_CONNUS`. Confirmé par l'utilisateur : 1 point de Taux
// Crit tous les 12 points de VIT (arrondi vers le bas), et le SURPLUS
// au-delà de 100 % de Taux Crit se reverse en points de Dgts Crit, 1 pour 1
// (y compris le surplus apporté par ce même passif).
const CRIT_RATE_SELON_VIT_CONNUS: Record<string, { ptsParVit: number }> = {
  'Wolf School Training (Passive)': { ptsParVit: 12 }, // Ciri (Feu)
  'Quick Execution (Passive)': { ptsParVit: 12 }, // Magic Order Swordsinger (Feu), Reyka
};

export function monsterCritRateSelonVit(detail: DetailMonstre | null): { ptsParVit: number } | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    const trouve = c.passif && CRIT_RATE_SELON_VIT_CONNUS[c.nom];
    if (trouve) return trouve;
  }
  return null;
}

// Passifs qui ajoutent des POINTS FLATS, inconditionnels, au Taux Crit ET
// aux Dgts Crit — Lizardman/Glinodon (« Detect Weakspot ») : « Increases
// your Critical Rate by 20% and the damage of your Critical Hits by 20%. »
// `formule: ""` — encore un MODIFICATEUR pur, `[Automatic Effect]` sans la
// moindre condition (contrairement à tout ce qui suit) : toujours actif,
// aucun bouton.
const BONUS_STAT_FIXE_CONNUS: Record<string, { cr: number; cd: number }> = {
  'Detect Weakspot (Passive)': { cr: 20, cd: 20 }, // Lizardman, Glinodon
  'Deathblow (Passive)': { cr: 0, cd: 50 }, // Bremis
  'Elaborate Plan (Passive)': { cr: 0, cd: 100 }, // Guillaume
};

// Par IDENTIFIANT, pour un nom qui déborderait sur un homonyme : « Charge
// (Passive) » est aussi porté par 1880 (Warbear 2A générique, 47305, forme non
// jouable) avec la même prose — l'effet y serait juste, mais la forme est
// ignorée (valeurs-de-jeu-curees.md, « Formes génériques et non
// éveillées »), et une clé par nom l'y attacherait sans que personne l'ait
// décidé. Prioritaire sur la table par nom.
const BONUS_STAT_FIXE_PAR_ID_CONNUS: Record<number, { cr: number; cd: number }> = {
  1865: { cr: 20, cd: 0 }, // Charge (Passive), Gorgo
};

function bonusStatFixeDe(c: Competence): { cr: number; cd: number } | undefined {
  return (c.com2usId != null ? BONUS_STAT_FIXE_PAR_ID_CONNUS[c.com2usId] : undefined) ?? BONUS_STAT_FIXE_CONNUS[c.nom];
}

export function monsterBonusStatFixe(detail: DetailMonstre | null): { cr: number; cd: number } | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    const trouve = c.passif && bonusStatFixeDe(c);
    if (trouve) return trouve;
  }
  return null;
}

// Info d'AFFICHAGE seule des deux modificateurs ci-dessus (nom, description,
// icône SWARFARM du passif) — jamais utilisée par le calcul, qui reste sur
// `monsterCritSiPlusRapide`/`monsterBonusDegatsSelonVit`. Sert à les montrer
// dans « Passifs offensifs » exactement comme un `PassifOffensifProfile`
// (Feng Yan, Dominic…), corrigeant un oubli signalé par l'utilisateur : ces
// deux-là étaient calculés mais jamais AFFICHÉS, contrairement aux passifs à
// formule.
export interface ModificateurVitAffichage {
  skillCom2usId: number;
  nom: string;
  description: string | null;
  icone: string | null;
  detail: string;
}

export function monsterModificateursVit(detail: DetailMonstre | null, t: Dictionnaire): ModificateurVitAffichage[] {
  if (!detail) return [];
  const m = t.degats.modificateurs;
  const out: ModificateurVitAffichage[] = [];
  for (const c of detail.competences) {
    if (!c.passif || c.com2usId == null) continue;
    if (CRIT_SI_PLUS_RAPIDE_CONNUS.has(c.nom)) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        detail: m.critiqueSiPlusRapide,
      });
    }
    const atqSeuil = BONUS_SI_ATQ_SEUIL_CONNUS[c.nom];
    if (atqSeuil) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        detail: m.atqSeuil(atqSeuil.pct, atqSeuil.seuil),
      });
    }
    const bonus = BONUS_DEGATS_SELON_VIT_CONNUS[c.nom];
    if (bonus) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        detail: m.selonVit(bonus.pctMax, bonus.ecartMax),
      });
    }
    const critVit = CRIT_RATE_SELON_VIT_CONNUS[c.nom];
    if (critVit) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        detail: m.critSelonVit(critVit.ptsParVit),
      });
    }
    const statFixe = bonusStatFixeDe(c);
    if (statFixe) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        detail: m.statFixe(statFixe.cr, statFixe.cd),
      });
    }
    const selonCr = BONUS_DEGATS_SELON_CR_CONNUS[c.nom];
    if (selonCr) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        detail: m.selonCr(selonCr.ratio),
      });
    }
    const selonDef = BONUS_DEGATS_SELON_DEF_CONNUS[c.nom];
    if (selonDef) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        detail: m.selonDef(selonDef.pctMax, selonDef.defMax),
      });
    }
    // ⚠️ Malgré son nom, cette fonction affiche tout modificateur MONSTRE-WIDE
    // TOUJOURS ACTIF (aucun bouton, rien à saisir) — voir `BONUS_STAT_FIXE_CONNUS`
    // juste au-dessus, déjà hors VIT. Les trois ci-dessous (Spear of
    // Tenacity/Martial Arts Specialist/Sickle Blade/Sand Blade) suivent le
    // même principe.
    const ciblePvMax = BONUS_FIXE_CIBLE_PVMAX_CONNUS[c.nom];
    if (ciblePvMax) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        detail: m.ciblePvMax(ciblePvMax.pct),
      });
    }
    const ecartDef = BONUS_ECART_DEF_CONNUS[c.nom];
    if (ecartDef) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        detail: m.ecartDef(ecartDef.coeff * 100),
      });
    }
    const maxHpPropre = BONUS_FIXE_MAXHP_PROPRE_CONNUS[c.nom];
    if (maxHpPropre) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        detail: m.maxHpPropre(maxHpPropre.pct),
      });
    }
  }
  return out;
}

export function monsterBonusDegatsSelonVit(detail: DetailMonstre | null): { ecartMax: number; pctMax: number } | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    const trouve = c.passif && BONUS_DEGATS_SELON_VIT_CONNUS[c.nom];
    if (trouve) return trouve;
  }
  return null;
}

// « Additionally, increases the damage dealt according to your Critical
// Rate. » `quantite: 0`/`null` dans les données SWARFARM — confirmé par
// l'utilisateur : « 1% de Taux critique = 0,8% de dégâts supplémentaire »,
// linéaire, sans plafond annoncé. Même famille que `BONUS_DEGATS_SELON_VIT_CONNUS`
// (multiplicatif sur le TOTAL, toujours actif, aucun bouton), mais la
// source est le Taux Crit BRUT (`crBrutEffectif`, AVANT plafond à 100 % —
// cohérent avec Wolf School Training, qui traite déjà ce même nombre comme
// significatif au-delà de 100 %) plutôt que l'écart de VIT.
const BONUS_DEGATS_SELON_CR_CONNUS: Record<string, { ratio: number }> = {
  'Hidden Sense of Justice (Passive)': { ratio: 0.8 }, // Zenitsu Agatsuma (Ténèbres)
  'Lethal Intent (Passive)': { ratio: 0.8 }, // Qilin Slasher (Ténèbres)
};

export function monsterBonusDegatsSelonCr(detail: DetailMonstre | null): { ratio: number } | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    const trouve = c.passif && BONUS_DEGATS_SELON_CR_CONNUS[c.nom];
    if (trouve) return trouve;
  }
  return null;
}

// « Increases the damage you deal to enemies by up to 100% in proportion to
// your Defense. » `quantite: 100` confirmé en données — confirmé par
// l'utilisateur : 100 % à 5000 DEF (« y compris lead, buff DEF... »).
// ⚠️ Distinct de `bonusEcartDef` (Martial Arts Specialist) : ici c'est TA
// PROPRE DEF, sans comparaison avec la cible — même famille que
// `BONUS_DEGATS_SELON_VIT_CONNUS`/`BONUS_DEGATS_SELON_CR_CONNUS`
// (multiplicatif sur le TOTAL, linéaire, plafonné, toujours actif).
const BONUS_DEGATS_SELON_DEF_CONNUS: Record<string, { defMax: number; pctMax: number }> = {
  'Aegis Shell (Passive)': { defMax: 5000, pctMax: 100 }, // Beetle Guardian, Gideon
};

export function monsterBonusDegatsSelonDef(detail: DetailMonstre | null): { defMax: number; pctMax: number } | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    const trouve = c.passif && BONUS_DEGATS_SELON_DEF_CONNUS[c.nom];
    if (trouve) return trouve;
  }
  return null;
}

// Passifs qui majorent TOUS les dégâts du monstre d'un pourcentage qui
// S'ACCUMULE en combat (Momo/Mage — « Secret Book (Passive) » : « increases
// the damage by 10% each, up to 200%, whenever an ally attacks » — encore un
// MODIFICATEUR sans formule ni dégâts propres, PAS un
// `PASSIFS_OFFENSIFS_CONNUS`). ⚠️ Contrairement à `critSiPlusRapide`/
// `BONUS_DEGATS_SELON_VIT_CONNUS`, RIEN ici ne se déduit d'un état déjà
// connu de l'app (le nombre d'attaques alliées déjà portées dans le combat
// n'est pas simulé) : l'utilisateur choisit lui-même le niveau du
// DÉCLENCHEUR actuel, via `DamageSetup.stackPersonnalise`.
//
// ⚠️ **Le DÉCLENCHEUR et le BONUS DE DÉGÂTS sont DEUX NOMBRES DIFFÉRENTS,
// jamais confondus** : le champ demande le déclencheur RÉEL (ex. Borgnine :
// les PV cible détruits, 0 à 60 %, par pas de 1) et l'application calcule le
// bonus (`ratio`) — l'utilisateur ne fait pas la conversion. Le libellé du
// champ (« PV cible détruits (%) ») correspond à la plage affichée.
// `triggerMax`/`triggerStep` décrivent la plage du DÉCLENCHEUR saisi ; `ratio` (dégâts % par unité de déclencheur)
// et `pctMax` (plafond de dégâts, `= triggerMax × ratio`, gardé explicite
// par sécurité) décrivent le BONUS qui en résulte — jamais mélangés.
// `label`/`aide` décrivent le DÉCLENCHEUR (ce que l'utilisateur saisit),
// PAS le bonus — chaque entrée compte une chose réellement différente
// (attaques alliées, alliés morts, résultat d'un dé, buffs volés, PV
// détruits sur la cible, PV perdus sur SOI…), jamais un texte générique
// partagé (déjà signalé une première fois sur le texte, ici sur les
// PLAGES elles-mêmes).
// ⚠️ `offset` (0 par défaut, ABSENT pour toutes les entrées sauf Ludo) —
// certains déclencheurs ont un minimum RÉEL supérieur à 0 (un dé ne peut
// pas tomber sur 0, seulement 1 à 6) : `pct = max(0, trigger − offset) ×
// ratio`. Signalé par l'utilisateur sur Ludo : le résultat 1 (le minimum
// RÉEL du dé) doit donner 0 % de bonus, pas 20 % — `offset: 1` décale la
// PENTE (pas la plage saisie, qui reste 0-6 : 0 reste le défaut « rien
// saisi », distinct du vrai minimum du dé mais traité pareil, 0 %).
const BONUS_DEGATS_STACKABLE_CONNUS: Record<
  string,
  {
    triggerMax: number;
    triggerStep: number;
    ratio: number;
    pctMax: number;
    label: string;
    aide: string;
    suffix: string;
    offset?: number;
  }
> = {
  'Secret Book (Passive)': {
    triggerMax: 20,
    triggerStep: 1,
    ratio: 10,
    pctMax: 200,
    label: 'Attaques alliées',
    aide: "le nombre d'attaques alliées déjà portées ce combat",
    suffix: '',
  }, // Momo, Mage — « +10 % par attaque, jusqu'à +200 % » = 20 attaques
  // « the damage you inflict increases as more allies die » — `quantite`
  // ABSENT des données SWARFARM (`null` sur les deux effets), confirmé par
  // l'utilisateur : +10 % par allié mort, jusqu'à +30 % (3 morts). Même
  // état non simulé que Momo (le nombre d'alliés morts ce combat) — même
  // champ NUMÉRIQUE plutôt qu'un état déduit.
  'Dominator (Passive)': {
    triggerMax: 3,
    triggerStep: 1,
    ratio: 10,
    pctMax: 30,
    label: 'Alliés morts',
    aide: "le nombre d'alliés morts ce combat",
    suffix: '',
  }, // Archangel, Fermion
  // « The damage you inflict to the enemy increases by up to 100% the
  // larger the number on the dice » — un jet de dé (1 à 6) au début du
  // combat puis à chaque tour, confirmé par l'utilisateur : le dé va de 1 à
  // 6, le bonus de 0 à 100 %. ⚠️ Un dé ne tombe JAMAIS sur 0 — signalé par
  // l'utilisateur : le résultat 1 (le VRAI minimum du dé) doit donner 0 %
  // de bonus, pas 20 %. `offset: 1` décale la pente
  // (`max(0, trigger − 1) × 20`) : 1→0 %, 2→20 %, …, 6→100 % (5 points
  // d'écart réel entre le minimum et le maximum du dé, pas 6). Jamais un
  // état simulé (aucun RNG in-app). ⚠️ Le texte porte AUSSI une réduction
  // des dégâts SUBIS (« the smaller the number ») — hors modèle comme
  // partout ailleurs (jamais les effets défensifs).
  'Roll Again (Passive)': {
    triggerMax: 6,
    triggerStep: 1,
    ratio: 20,
    pctMax: 100,
    offset: 1,
    label: 'Résultat du dé',
    aide: 'le résultat du dé (1 à 6, 0 = rien saisi) — un jet in-app, aucun RNG simulé ici',
    suffix: '',
  }, // Dice Magician, Ludo
  // « Steals 1 of the beneficial effects granted on the enemy with every
  // attack. The damage will be increased by 10% each up to 15 times
  // whenever this effect occurs. » — effet SWARFARM « Steal Buff », PAS un
  // vol de PV (corrigé après un signalement de l'utilisateur : « ce n'est
  // pas un vol de PV mais un vol de buff »). +10 %/vol, jusqu'à +150 %.
  'Absorb Shadow (Passive)': {
    triggerMax: 15,
    triggerStep: 1,
    ratio: 10,
    pctMax: 150,
    label: 'Buffs volés',
    aide: 'le nombre de buffs déjà volés sur la cible ce combat',
    suffix: '',
  }, // Boomerang Warrior (Ténèbres), Martina
  // « Increases damage by 100% while sleeping... increases the damage by
  // 200% on the next turn » (au réveil suite à des dégâts) — DEUX états
  // distincts, confirmé par l'utilisateur : « toggle entre 0 %, 100 % et
  // 200 % ». Ici, contrairement aux autres entrées, le déclencheur EST
  // directement le bonus (`ratio: 1`) — aucun état intermédiaire à
  // convertir, juste un choix parmi 3 paliers (`triggerStep: 100`).
  'Sleep Talk (Passive)': {
    triggerMax: 200,
    triggerStep: 100,
    ratio: 1,
    pctMax: 200,
    label: 'État',
    aide: 'si tu es endormi (100 %) ou viens de te réveiller sous dégâts ce tour (200 %)',
    suffix: '%',
  }, // Hypnomeow, Birman, Manx, Bombay
  // « Destroys the enemy's MAX HP... Allies... deal more damage
  // proportionate to the enemy target's destroyed HP. » `quantite: 0` en
  // données (comme Covenant) — confirmé par l'utilisateur : le déclencheur
  // (PV cible DÉTRUITS, pas perdus par les dégâts normaux) va de 0 à 60 %
  // par pas de 1 %, le bonus de dégâts qui en résulte de 0 à 30 % par pas
  // de 0,5 % (`ratio: 0.5`) — DEUX plages différentes, jamais confondues
  // (bug corrigé, voir la note en tête de table).
  'Destroyer of Battlefield (Passive)': {
    triggerMax: 60,
    triggerStep: 1,
    ratio: 0.5,
    pctMax: 30,
    label: 'PV cible détruits',
    aide: 'le pourcentage de PV max de la cible déjà DÉTRUITS par ce passif (pas perdus par les dégâts normaux)',
    suffix: '%',
  }, // Slayer, Borgnine
  // Même mécanisme texte pour texte (« Destroy HP »/« Increase Damage »,
  // `quantite: 0`), confirmé par l'utilisateur avec un ratio DIFFÉRENT :
  // Moogwang +1 %/point de PV cible détruit (0-60 %), jusqu'à +60 %.
  'Fire Bead (Passive)': {
    triggerMax: 60,
    triggerStep: 1,
    ratio: 1,
    pctMax: 60,
    label: 'PV cible détruits',
    aide: 'le pourcentage de PV max de la cible déjà DÉTRUITS par ce passif (pas perdus par les dégâts normaux)',
    suffix: '%',
  }, // Dokkaebi Lord (Feu), Moogwang
  // « Inflicts additional damage proportionate to your HP as it decreases »
  // (`quantite: null`) — confirmé par l'utilisateur, puis CORRIGÉ : le
  // déclencheur (PV PERSONNELS perdus) est CAPÉ à 100 % (pas 200), le bonus
  // de dégâts qui en résulte va bien jusqu'à 200 % (`ratio: 2` — 100 % de
  // PV perdus × 2 = 200 %). Même mécanisme de saisie manuelle que
  // ci-dessus, source différente (ses propres PV perdus, pas ceux détruits
  // sur la cible).
  "Brawler's Will (Passive)": {
    triggerMax: 100,
    triggerStep: 1,
    ratio: 2,
    pctMax: 200,
    label: 'PV perdus',
    aide: 'le pourcentage de TES PROPRES PV max déjà perdus (pas ceux détruits sur la cible)',
    suffix: '%',
  }, // Neostone Fighter, Trevor
  'Demonic Being (Passive)': {
    triggerMax: 60,
    triggerStep: 1,
    ratio: 0.5,
    pctMax: 30,
    label: 'PV cible détruits',
    aide: 'le pourcentage de PV max de la cible déjà DÉTRUITS par ce passif',
    suffix: '%',
  }, // M. BISON Eau — alias exact de Borgnine
  'Coy Revenge (Passive)': {
    triggerMax: 5,
    triggerStep: 1,
    ratio: 15,
    pctMax: 75,
    label: 'Alliés attaqués',
    aide: 'le nombre de charges obtenues quand un allié a été attaqué',
    suffix: '',
  }, // Christina
  'Soul Stealer (Passive)': {
    triggerMax: 5,
    triggerStep: 1,
    ratio: 20,
    pctMax: 100,
    label: 'Morts sur le terrain',
    aide: 'le nombre d’alliés ou ennemis déjà morts',
    suffix: '',
  }, // Mephisto
  'Overcharge (Passive)': {
    triggerMax: 5,
    triggerStep: 1,
    ratio: 10,
    pctMax: 50,
    label: 'Coups reçus',
    aide: 'le nombre de charges obtenues en recevant des dégâts',
    suffix: '',
  }, // Devaraja
};

export interface BonusDegatsStackableProfile {
  skillCom2usId: number;
  nom: string;
  description: string | null;
  icone: string | null;
  triggerMax: number;
  triggerStep: number;
  ratio: number;
  pctMax: number;
  label: string;
  aide: string;
  suffix: string;
  // Voir `BONUS_DEGATS_STACKABLE_CONNUS` — absent/0 pour toutes les
  // entrées SAUF Ludo (le dé ne tombe jamais sur 0, seulement 1 à 6).
  offset?: number;
}

export function monsterBonusDegatsStackable(detail: DetailMonstre | null): BonusDegatsStackableProfile | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    if (!c.passif || c.com2usId == null) continue;
    const config = BONUS_DEGATS_STACKABLE_CONNUS[c.nom];
    if (config) return { skillCom2usId: c.com2usId, nom: c.nom, description: c.description, icone: c.icone, ...config };
  }
  return null;
}

// La valeur BRUTE du DÉCLENCHEUR actuellement saisie pour `p` (attaques
// alliées, PV cible détruits, résultat du dé…) — 0 par défaut, jamais
// deviné, bornée à `triggerMax` — même discipline défensive que
// `resolvedHits` (une recette écrite avant une régénération des données,
// ou une saisie puis un monstre différent chargé, ne doivent jamais
// produire une valeur hors plage). C'est CE nombre que `DamageSetupCard.tsx`
// affiche/fait saisir, PAS `resolvedStackPct` (le bonus qui en résulte).
export function resolvedStackTrigger(p: BonusDegatsStackableProfile, setup: DamageSetup): number {
  return Math.min(p.triggerMax, Math.max(0, setup.stackPersonnalise?.[p.skillCom2usId] ?? 0));
}

// Le pourcentage de dégâts qui RÉSULTE du déclencheur ci-dessus
// (`resolvedStackTrigger(...) × p.ratio`, borné à `pctMax` par sécurité) —
// c'est CE nombre que `computeTotalDamage` applique au TOTAL, jamais le
// déclencheur brut directement. ⚠️ Ne pas les confondre : le
// déclencheur n'est pas un pourcentage de dégâts (cas Borgnine/Trevor) — deux
// fonctions séparées.
export function resolvedStackPct(p: BonusDegatsStackableProfile, setup: DamageSetup): number {
  const ecart = resolvedStackTrigger(p, setup) - (p.offset ?? 0);
  return Math.min(p.pctMax, Math.max(0, ecart) * p.ratio);
}

// Le nombre d'effets sur la cible ACTUELLEMENT saisi pour `profile` — 0 si
// rien de saisi. Les buffs n'ont pas de plafond universel ici ; les débuffs
// sont bornés à 10 et tiennent compte de Brise DEF/Marque ci-dessous.
export function resolvedEffetsCibleCount(profile: SkillDamageProfile, setup: DamageSetup): number {
  switch (profile.bonusParEffetCible?.source) {
    case 'buffs': return Math.max(0, setup.effetsCibleCount?.[profile.skillCom2usId] ?? 0);
    case 'buffsEtDebuffs': return resolvedEffetsMixtesCibleCount(profile.skillCom2usId, setup);
    // Les dégâts continus seuls : la saisie et les poses, ni Brise DEF ni Marque.
    case 'degatsContinus': return Math.min(10, Math.max(0, setup.effetsCibleCount?.[profile.skillCom2usId] ?? 0));
    default: return resolvedDebuffsCibleCount(profile.skillCom2usId, setup);
  }
}

export interface SeuilsPassifEivor {
  atk: number;
  def: number;
  spd: number;
  bonusCombat: { atk: number; def: number; spd: number };
  bonusGuilde: { atk: number; def: number; spd: number };
}

// Affichage demandé pour les trois branches de Might of the Clan. Les
// équivalents « +stat » viennent du relevé en jeu et ne sont pas recalculés à
// partir des constantes d'invocateur : ce sont précisément les valeurs que le
// joueur doit comparer à la fiche verte affichée par le jeu.
export function monsterSeuilsPassifEivor(detail: DetailMonstre | null): SeuilsPassifEivor | null {
  if (!detail?.competences.some((c) => c.com2usId === 17511 && c.nom === 'Might of the Clan (Passive)')) return null;
  return {
    atk: 1520,
    def: 1520,
    spd: 213,
    bonusCombat: { atk: 628, def: 720, spd: 111 },
    bonusGuilde: { atk: 501, def: 634, spd: 111 },
  };
}

/**
 * Nombre total de débuffs ennemis utilisé par les mécaniques de dégâts.
 * La saisie porte sur les AUTRES débuffs : Brise DEF et Marque, déjà décrites
 * par des champs dédiés, s'ajoutent automatiquement. Le jeu borne à dix les
 * effets néfastes simultanés ; une recette éditée à la main ne peut donc pas
 * fabriquer un onzième stack.
 */
export function resolvedDebuffsCibleCount(skillCom2usId: number, setup: DamageSetup): number {
  const saisi = Math.max(0, setup.effetsCibleCount?.[skillCom2usId] ?? 0);
  const explicites = Number(!!setup.defBreak) + Number(!!setup.brand);
  // Les recettes d'avant la partie 2 stockaient le TOTAL, y compris les
  // statuts explicites. Leur champ `effetsCibleCountAutres` est absent : on
  // conserve ce total sans le doubler, tout en assurant que les deux statuts
  // visibles comptent au moins une fois. Les nouvelles recettes portent true.
  return Math.min(10, setup.effetsCibleCountAutres === true ? saisi + explicites : Math.max(saisi, explicites));
}

/** Buffs propres réellement présents, avec la même compatibilité que les débuffs ennemis. */
export function resolvedBuffsPropresCount(skillCom2usId: number, setup: DamageSetup): number {
  const saisi = Math.max(0, setup.buffsPropresCount?.[skillCom2usId] ?? 0);
  const explicites = buffsPropresExplicites(setup);
  return Math.min(10, setup.buffsPropresCountAutres === true ? saisi + explicites : Math.max(saisi, explicites));
}

function buffsPropresExplicites(setup: DamageSetup): number {
  return Number(!!setup.atkBuff) + Number(!!setup.defBuff) + Number(!!setup.spdBuff);
}

/** Convertit le total affiché en valeur à stocker, y compris pour une ancienne recette. */
export function autresBuffsPropresDepuisTotal(total: number, setup: DamageSetup): number {
  return Math.max(0, total - (setup.buffsPropresCountAutres === true ? buffsPropresExplicites(setup) : 0));
}

// Melissa/Brandia comptent AUSSI les buffs : le plafond 10 est celui des
// débuffs seuls, jamais un plafond universel du total d'effets mixtes.
function resolvedEffetsMixtesCibleCount(skillCom2usId: number, setup: DamageSetup): number {
  const saisi = Math.max(0, setup.effetsCibleCount?.[skillCom2usId] ?? 0);
  const explicites = Number(!!setup.defBreak) + Number(!!setup.brand);
  return setup.effetsCibleCountAutres === true ? saisi + explicites : Math.max(saisi, explicites);
}

/**
 * Condition binaire « au moins un effet néfaste ». Le bouton utilisateur
 * couvre les débuffs non détaillés ; Brise DEF, Marque et le compteur brut
 * l'activent automatiquement.
 */
export function resolvedDebuffCiblePresent(skillCom2usId: number, setup: DamageSetup): boolean {
  return (setup.passifsOffensifs?.[skillCom2usId] ?? false) || resolvedDebuffsCibleCount(skillCom2usId, setup) > 0;
}

// Les clauses « au moins un buff » et « aucun buff » ne lisent qu'une
// présence. Les anciennes recettes peuvent encore contenir un compte > 1.
export function resolvedBuffCiblePresent(skillCom2usId: number, setup: DamageSetup): boolean {
  return (setup.buffsCibleCount?.[skillCom2usId] ?? 0) > 0;
}

// Le compteur ACTUELLEMENT saisi pour `profile` (Crawler/Frankenstein —
// nombre d'attaques reçues) — 0 si rien de saisi. Borné à 9999, la plage
// confirmée par l'utilisateur, au cas où une saisie hors plage viendrait
// d'une recette écrite pour une autre règle.
export function resolvedCompteurPersonnalise(profile: SkillDamageProfile, setup: DamageSetup): number {
  return Math.min(9999, Math.max(0, setup.compteurPersonnalise?.[profile.skillCom2usId] ?? 0));
}

// Même discipline que `resolvedEffetsCibleCount`, mais côté alliés (Blessing
// of Curse : débuffs sur les alliés, soi compris) — stockage séparé (`DamageSetup.effetsPropresCount`), jamais
// confondu avec les effets sur la cible. Prend directement le
// `skillCom2usId` (celui du PASSIF détecteur, `monsterBonusParEffetPropre`)
// plutôt qu'un `SkillDamageProfile` — ce modificateur est MONSTRE-WIDE, pas
// rattaché à un sort actif précis (voir plus bas dans ce fichier).
export function resolvedEffetsPropresCount(skillCom2usId: number, setup: DamageSetup): number {
  return Math.max(0, setup.effetsPropresCount?.[skillCom2usId] ?? 0);
}

function resolvedBonusEffetCount(profile: BonusParEffetProfile, brut: number): number {
  return Math.min(profile.maxCount ?? Number.POSITIVE_INFINITY, Math.max(0, brut));
}

function bonusPctParEffet(profile: BonusParEffetProfile, brut: number): number {
  const count = resolvedBonusEffetCount(profile, brut);
  if (count === 1 && profile.exactementUnPct != null) return profile.exactementUnPct;
  return profile.pct * count;
}

function countEffetsCiblePourProfile(profile: SkillDamageProfile, setup: DamageSetup): number {
  if (profile.bonusParEffetCible?.source !== 'buffs' && profile.bonusParEffetCible?.maxCount === 1) {
    return resolvedDebuffCiblePresent(profile.skillCom2usId, setup) ? 1 : 0;
  }
  return resolvedEffetsCibleCount(profile, setup);
}

function countEffetsCiblePourMonstre(
  profile: Pick<BonusMonstreParEffetProfile, 'skillCom2usId' | 'source' | 'maxCount'>,
  setup: DamageSetup
): number {
  if (profile.source !== 'buffs' && profile.maxCount === 1) {
    return resolvedDebuffCiblePresent(profile.skillCom2usId, setup) ? 1 : 0;
  }
  return profile.source === 'buffs'
    ? Math.max(0, setup.effetsCibleCount?.[profile.skillCom2usId] ?? 0)
    : profile.source === 'buffsEtDebuffs'
      ? resolvedEffetsMixtesCibleCount(profile.skillCom2usId, setup)
      : profile.source === 'degatsContinus'
        ? Math.min(10, Math.max(0, setup.effetsCibleCount?.[profile.skillCom2usId] ?? 0))
        : resolvedDebuffsCibleCount(profile.skillCom2usId, setup);
}

/**
 * Le nombre d'effets nocifs que compte une règle de dégâts bruts
 * (`BrutParEffetCibleProfile`), plafonné : la présence seule pour `maxCount: 1`
 * (interrupteur, Brise DEF et Marque comprises), les seuls dégâts continus
 * saisis ou posés pour `'degatsContinus'`, sinon tous les effets nocifs.
 */
export function resolvedBrutParEffetCount(brut: BrutParEffetCibleProfile, setup: DamageSetup): number {
  const plafond = brut.maxCount ?? 10;
  if (brut.source === 'degatsContinus') return Math.min(plafond, Math.max(0, setup.effetsCibleCount?.[brut.cle] ?? 0));
  if (plafond === 1) return resolvedDebuffCiblePresent(brut.cle, setup) ? 1 : 0;
  return Math.min(plafond, resolvedDebuffsCibleCount(brut.cle, setup));
}

function conditionCombatActive(
  condition: ConditionCombatProfile,
  setup: DamageSetup,
  key: number,
  elementAttaquant: ElementKey | null,
  pvCiblePct: number,
  combat?: { atk: number; def: number; hp: number; spd: number }
): boolean {
  switch (condition.type) {
    case 'buffCiblePresent':
      return resolvedBuffCiblePresent(key, setup);
    case 'aucunBuffCible':
      return !resolvedBuffCiblePresent(key, setup);
    case 'aucunDebuffPropre':
      return (setup.effetsPropresCount?.[key] ?? 0) === 0;
    case 'debuffsPropresMax':
      return Math.max(0, setup.effetsPropresCount?.[key] ?? 0) <= condition.max;
    case 'elementCible':
      return setup.enemyElement === condition.element;
    case 'elementCibleOppose': {
      const oppose: Partial<Record<ElementKey, ElementKey>> = { light: 'dark', dark: 'light' };
      return !!elementAttaquant && setup.enemyElement === oppose[elementAttaquant];
    }
    case 'pvCibleMax':
      return pvCiblePct <= condition.seuilPct;
    case 'pvPropreSous':
      return Math.min(100, Math.max(0, setup.ownHpPct ?? 100)) < condition.seuilPct;
    case 'pvCibleSuperieursPvPropre':
      return !!combat && Math.max(0, setup.enemyHp) * (pvCiblePct / 100) >
        combat.hp * (Math.min(100, Math.max(0, setup.ownHpPct ?? 100)) / 100) * condition.ratio;
    case 'atkCibleSousAtkPropre': {
      if (!combat) return false;
      const seuil = combat.atk * condition.ratio;
      // Une recette sans `enemyAtk` (ancienne recette) prend la valeur que
      // l'écran affiche (`DEFAULT_DAMAGE_SETUP.enemyAtk`, 1 000), comme
      // `enemySpd` plus bas ; 0 allumerait la condition à tort.
      const atqCible = setup.enemyAtk ?? DEFAULT_DAMAGE_SETUP.enemyAtk!;
      return condition.inclusif ? atqCible <= seuil : atqCible < seuil;
    }
    case 'atkParTranche':
      // Un compte de coups, pas un oui/non : lu par `coupsEnPlusActifs` seulement.
      return false;
    case 'defCibleSousDefPropre':
    case 'defCibleSousAtkPropre': {
      if (!combat) return false;
      const seuil = (condition.type === 'defCibleSousDefPropre' ? combat.def : combat.atk) * condition.ratio;
      const defCible = Math.max(0, setup.enemyDef);
      return condition.inclusif ? defCible <= seuil : defCible < seuil;
    }
    case 'vitPropreSuperieure':
      return !!combat && combat.spd > Math.max(1, setup.enemySpd ?? DEFAULT_DAMAGE_SETUP.enemySpd!);
    case 'aucunPvCibleDetruit':
      return setup.enemyHpNotDestroyed ?? false;
    case 'debuffCiblePresent':
      return resolvedDebuffCiblePresent(key, setup);
    case 'defBreakPresent':
      return setup.defBreak;
    case 'manuel':
      return setup.passifsOffensifs?.[key] ?? false;
    case 'ignoreDefParStack':
      return true;
    case 'compteurMin':
      return Math.min(condition.max, Math.max(0, setup.compteurPersonnalise?.[key] ?? 0)) >= condition.min;
  }
}

function bonusPctConditions(
  conditions: ConditionCombatProfile[] | undefined,
  setup: DamageSetup,
  key: number,
  elementAttaquant: ElementKey | null,
  pvCiblePct: number,
  combat?: { atk: number; def: number; hp: number; spd: number }
): number {
  let pct = 0;
  for (const condition of conditions ?? []) {
    if (conditionCombatActive(condition, setup, key, elementAttaquant, pvCiblePct, combat)) pct += condition.pct ?? 0;
  }
  return pct;
}

function conditionForceCrit(
  conditions: ConditionCombatProfile[] | undefined,
  setup: DamageSetup,
  key: number,
  elementAttaquant: ElementKey | null,
  pvCiblePct: number,
  combat?: { atk: number; def: number; hp: number; spd: number }
): boolean {
  return !!conditions?.some(
    (condition) =>
      'critiqueGaranti' in condition &&
      condition.critiqueGaranti &&
      conditionCombatActive(condition, setup, key, elementAttaquant, pvCiblePct, combat)
  );
}

function conditionCrPoints(
  conditions: ConditionCombatProfile[] | undefined,
  setup: DamageSetup,
  key: number,
  elementAttaquant: ElementKey | null,
  pvCiblePct: number,
  combat?: { atk: number; def: number; hp: number; spd: number }
): number {
  let points = 0;
  for (const condition of conditions ?? []) {
    if (
      'crPoints' in condition &&
      conditionCombatActive(condition, setup, key, elementAttaquant, pvCiblePct, combat)
    ) {
      points += condition.crPoints ?? 0;
    }
  }
  return points;
}

// Ce prédicat ne tente pas de deviner une comparaison qui dépend du build
// candidat (ATQ/DEF/VIT). Il couvre les états entièrement portés par le
// réglage — toggle, élément, buffs/débuffs, PV cible — afin que l'écran puisse
// neutraliser le mode « Non critique » quand il n'a plus aucun sens.
export function conditionCritiqueGarantiParReglage(
  condition: ConditionCombatProfile,
  key: number,
  setup: DamageSetup,
  elementAttaquant: ElementKey | null = null
): boolean {
  return condition.critiqueGaranti === true &&
    conditionCombatActive(condition, setup, key, elementAttaquant, setup.enemyHpPct);
}

export function critiqueGarantiParReglage(
  profile: SkillDamageProfile,
  setup: DamageSetup,
  elementAttaquant: ElementKey | null = null
): boolean {
  return profile.critiqueGaranti === true ||
    conditionForceCrit(profile.conditionsCombat, setup, profile.skillCom2usId, elementAttaquant, setup.enemyHpPct) ||
    (profile.bonusParEffetCible?.critiqueGarantiSiPresent === true && countEffetsCiblePourProfile(profile, setup) > 0) ||
    (profile.bonusStackPropre?.critiqueGarantiAuMax === true &&
      (setup.stackPersonnalise?.[profile.skillCom2usId] ?? 0) >= profile.bonusStackPropre.triggerMax);
}

function conditionIgnoreDefPct(
  conditions: ConditionCombatProfile[] | undefined,
  setup: DamageSetup,
  key: number,
  elementAttaquant: ElementKey | null,
  pvCiblePct: number,
  combat: { atk: number; def: number; hp: number; spd: number }
): number {
  let pct = 0;
  for (const condition of conditions ?? []) {
    if (condition.type === 'ignoreDefParStack') {
      const count = Math.min(condition.max, Math.max(0, setup.stackPersonnalise?.[key] ?? 0));
      pct = Math.max(pct, count >= condition.max ? condition.pctAuMax : count * condition.pctParStack);
    } else if (conditionCombatActive(condition, setup, key, elementAttaquant, pvCiblePct, combat)) {
      pct = Math.max(pct, condition.ignoreDefPct ?? 0);
    }
  }
  return Math.min(100, Math.max(0, pct));
}

// Le bouton de `bonusConditionnelPropre` est-il activé ? Même stockage que
// `passifsOffensifs`/`bonusDegatsConditionnelActif`, mais la clé est celle
// DU SORT lui-même (pas d'un passif à part) — Emergency Drive n'a pas
// d'entrée `PASSIFS_OFFENSIFS_CONNUS`/`BONUS_DEGATS_CONDITIONNEL_CONNUS` à
// elle, le bouton vit directement sur le sort qu'il concerne.
export function bonusConditionnelPropreActif(profile: SkillDamageProfile, setup: DamageSetup): boolean {
  return setup.passifsOffensifs?.[profile.skillCom2usId] ?? false;
}

// Même table, PAR IDENTIFIANT de compétence, prioritaire sur celle par nom.
// « While in the mechanical frame state... deal 70% increased damage. »
// (Emergency Drive, un PASSIF sans formule) — mais l'état ne s'obtient
// qu'en usant automatiquement de [Rending Claw] (« Uses [Rending Claw] on
// all enemies when you gain a turn » pendant l'état), qui porte donc CE
// bonus, pas le TOTAL du monstre (un autre sort choisi dans l'écran
// n'aurait aucun sens pendant cet état). `quantite: 70` confirmé en
// données (note « While in Mechanical Frame State »). Le nom « Rending Claw » est partagé par trois identifiants
// (23306 Cecilia, 23307 Cynthia, 23310 Elise) mais SEULE la fiche de
// Cynthia porte Emergency Drive :
// le bouton n'est affiché que sur 23307.
const BONUS_CONDITIONNEL_PROPRE_PAR_ID_CONNUS: Record<number, { pct: number; condition: string }> = {
  23307: { pct: 70, condition: 'tu es en Mechanical Frame State (Emergency Drive)' }, // Rending Claw de Cynthia (34012)
};

// Bonus à bouton RESTREINT À CE SORT — voir `SkillDamageProfile.
// bonusConditionnelPropre`. Clé = `Competence.nom` DU SORT ACTIF (pas d'un
// passif séparé), contrairement à `BONUS_DEGATS_CONDITIONNEL_CONNUS`.
const BONUS_CONDITIONNEL_PROPRE_CONNUS: Record<string, { pct: number; condition: string }> = {
  // Brandia (« Touch of Mercy ») — SECONDE clause de ce sort, distincte du
  // `bonusParEffetCible` (+40 %/effet) déjà curé : « Targets that have
  // immunity against sleep will be inflicted with 50% more damage. »
  // Aucun `effet` SWARFARM dédié (seuls « Sleep » et « Debuff Bonus Damage »
  // sont listés) — signalé par l'utilisateur, `pct` confirmé directement
  // par lui (50 %). Condition (« la cible est immunisée au sommeil ») que
  // l'app ne peut pas déduire — bouton, comme demandé. Restreint à CE SORT
  // (pas monstre-wide) : le texte ne décrit que l'attaque qui vient de
  // poser Sleep elle-même, pas un bonus général du monstre.
  'Touch of Mercy': { pct: 50, condition: "la cible est immunisée au sommeil" }, // Brandia, Polar Queen
};

// ── Modificateurs MONSTRE-WIDE additifs (passif sans formule, TOUJOURS
// actif, s'ajoutent au MULTIPLICATEUR du sort actif choisi — quel qu'il
// soit) ────────────────────────────────────────────────────────────────
// Même esprit que `BONUS_DEGATS_SELON_VIT_CONNUS`/`monsterBonusDegatsSelonVit`
// (détecté par scan des passifs, jamais un bouton — inconditionnel), mais
// ADDITIF au multiplicateur (comme `ajoutCompteur`/Crawler) plutôt que
// MULTIPLICATIF sur le total.

const BONUS_FIXE_CIBLE_PVMAX_CONNUS: Record<string, { pct: number }> = {
  // « Increases the damage dealt in proportion to the enemy's MAX HP. »
  // `quantite: null` en données — confirmé par l'utilisateur : 2 %. ⚠️ Une
  // SECONDE clause du texte (« +50% dans les combats de boss ») est hors
  // modèle, aucune notion de « combat de boss » dans cet outil — même limite
  // que Comeuppance (Onmyouji/Giou, `PASSIFS_OFFENSIFS_CONNUS`, plus haut :
  // sa propre SECONDE clause, +50 % en combat de boss, hors modèle pour la
  // même raison).
  'Spear of Tenacity (Passive)': { pct: 2 }, // Centaur Knight, Pholus
};

export function monsterBonusFixeCiblePvMax(detail: DetailMonstre | null): { pct: number } | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    const trouve = c.passif && BONUS_FIXE_CIBLE_PVMAX_CONNUS[c.nom];
    if (trouve) return trouve;
  }
  return null;
}

const BONUS_ECART_DEF_CONNUS: Record<string, { coeff: number }> = {
  // « Inflicts additional damage proportionate to your Defense if your
  // Defense is higher than the opponent. » `quantite: 0` en données —
  // confirmé par l'utilisateur : 50 % de l'écart, à chaque coup.
  'Martial Arts Specialist (Passive)': { coeff: 0.5 }, // Martial Artist, Sin
};

export function monsterBonusEcartDef(detail: DetailMonstre | null): { coeff: number } | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    const trouve = c.passif && BONUS_ECART_DEF_CONNUS[c.nom];
    if (trouve) return trouve;
  }
  return null;
}

// Celui-ci s'ajoute UNE SEULE FOIS par sort (pas `×coups`) — voir
// `computeSkillDamageDetail`.
const BONUS_FIXE_MAXHP_PROPRE_CONNUS: Record<string, { pct: number }> = {
  // « Inflicts additional damage that's 7% of your MAX HP when you attack
  // on your turn. » `quantite: 7` confirmé en données, texte identique mot
  // pour mot sur les deux — noms DIFFÉRENTS (pas de partage cross-monstre
  // automatique ici, contrairement à « Destroyer of Battlefield »).
  'Sickle Blade (Passive)': { pct: 7 }, // Bayek (Vent)
  'Sand Blade (Passive)': { pct: 7 }, // Desert Warrior (Vent), Shahat
};

export function monsterBonusFixeMaxHpPropre(detail: DetailMonstre | null): { pct: number } | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    const trouve = c.passif && BONUS_FIXE_MAXHP_PROPRE_CONNUS[c.nom];
    if (trouve) return trouve;
  }
  return null;
}

// Ajout FIXE, UNE FOIS par sort, dérivé d'une saisie manuelle (contrairement
// aux trois précédents, entièrement déduits) — porte son PROPRE
// `skillCom2usId` (celui du PASSIF) pour clé de `DamageSetup.
// pvActuelsAvantSacrificePct`, l'entrée n'étant rattachée à aucun sort actif
// en particulier.
export interface BonusSacrificeProfile {
  skillCom2usId: number;
  nom: string;
  description: string | null;
  icone: string | null;
  pctPerte: number;
  pctSurPerte: number;
}

const BONUS_SACRIFICE_CONNUS: Record<string, { pctPerte: number; pctSurPerte: number }> = {
  // « Decreases your current HP by 20% at the start of each turn and
  // inflicts additional damage by 15% of the lost HP when you attack on
  // your turn. Critical Hits won't occur when attacking the enemy. »
  // `quantite: 20` (Self-Harm) / `15` (Increase Damage, note « Based on
  // Self-Harm ») confirmés en données. ⚠️ « Cannot Critical Hit » n'est PAS
  // appliqué automatiquement ici (aucun mécanisme monstre-wide de blocage du
  // critique dans ce fichier) — documenté, à sélectionner manuellement via
  // `DamageSetup.critMode = 'normal'` (jamais critique) pour ce monstre.
  'Calculated Sacrifice (Passive)': { pctPerte: 20, pctSurPerte: 15 }, // Onimusha, Fuuki
};

export function monsterBonusSacrifice(detail: DetailMonstre | null): BonusSacrificeProfile | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    if (!c.passif || c.com2usId == null) continue;
    const config = BONUS_SACRIFICE_CONNUS[c.nom];
    if (config) return { skillCom2usId: c.com2usId, nom: c.nom, description: c.description, icone: c.icone, ...config };
  }
  return null;
}

// PV ACTUELS (%) juste avant le déclenchement d'un sacrifice — défaut 100
// (premier tour, PLEINE vie) : contrairement aux autres résolveurs de ce
// fichier (0 par défaut, jamais deviné), 0 serait FAUX pour un premier tour
// normal — même logique que `defaut: 6` de Julie (`COUPS_VARIABLES_CONNUS`).
// Prend directement le `skillCom2usId` (celui du PASSIF détecteur,
// `monsterBonusSacrifice`) plutôt qu'un profil complet — ce modificateur est
// MONSTRE-WIDE, jamais rattaché à un sort actif précis.
export function resolvedPvActuelsAvantSacrificePctMonstre(skillCom2usId: number, setup: DamageSetup): number {
  const v = setup.pvActuelsAvantSacrificePct?.[skillCom2usId];
  return Math.min(100, Math.max(0, v ?? 100));
}

// ── Modificateurs MONSTRE-WIDE MULTIPLICATIFS selon un compte d'effets —
// même esprit que `BONUS_PAR_EFFET_CIBLE_CONNUS`/`bonusParEffetCible`, mais
// la source est un PASSIF sans formule (`formule: ""`) qui majore N'IMPORTE
// QUEL sort choisi, pas un sort actif précis. ─────────────────────────────

export interface BonusMonstreParEffetProfile {
  skillCom2usId: number;
  nom: string;
  description: string | null;
  icone: string | null;
  pct: number;
  source: SourceEffetCible;
  maxCount?: number;
  exactementUnPct?: number;
  critiqueGarantiSiPresent?: boolean;
}

// Les cinq Onimusha ne peuvent jamais critiquer. On détecte leur passif
// propre (noms exacts du corpus), pas le nom traduit du monstre ni un flag
// `fixed` : leurs attaques restent des dégâts ordinaires soumis à la DEF.
const CRIT_INTERDIT_PASSIFS_CONNUS = new Set([
  'Undergo Hardship (Passive)',
  'Forestall (Passive)',
  'Calculated Sacrifice (Passive)',
  'Banging Head Against A Brick Wall (Passive)',
  'Indomitable (Passive)',
]);

export function monsterCritInterdit(detail: DetailMonstre | null): boolean {
  return !!detail?.competences.some((c) => c.passif && CRIT_INTERDIT_PASSIFS_CONNUS.has(c.nom));
}

const BONUS_MONSTRE_PAR_EFFET_CIBLE_CONNUS: Record<string, BonusParEffetProfile> = {
  // « damage increases by 20% for each harmful effect granted on target
  // whenever you attack the enemy. » `quantite: 20` confirmé en données.
  // Passif sans formule (`Backup Code (Passive)`) — majore le sort ACTIF
  // choisi, quel qu'il soit, contrairement à Touch of Mercy/Brandia
  // (`BONUS_PAR_EFFET_CIBLE_CONNUS`, un sort actif précis).
  'Backup Code (Passive)': { pct: 20, source: 'debuffs' }, // Hacker, 570RM
  "Spirit's Wrath (Passive)": { pct: 30, source: 'debuffs' }, // Aeilene
  'Ancient Power (Passive)': { pct: 30, source: 'debuffs', maxCount: 1 }, // Tesarion
  'King of the Ruins(Passive)': { pct: 100, source: 'debuffs', maxCount: 1 }, // Manannan
};

// Par IDENTIFIANT, pour un nom qui déborderait sur un homonyme.
// « Tiger's Appearance (Passive) » est
// porté par trois identifiants : 6163 (Naomi 2A, jouable) et 6178 (Martial Cat
// 2A générique, non jouable) disent « the critical rate will be at 100% if the
// enemy has harmful effects … increased by 20% for each harmful effect » ;
// 6113 (Naomi 1A, non jouable) dit « Gains 25% Critical Chance and deals 20%
// more damage for every harmful effect » — pas une garantie de critique. Seul
// 6163 est porté par une forme jouable. Prioritaire sur la table par nom.
const BONUS_MONSTRE_PAR_EFFET_CIBLE_PAR_ID_CONNUS: Record<number, BonusParEffetProfile> = {
  6163: { pct: 20, source: 'debuffs', critiqueGarantiSiPresent: true }, // Tiger's Appearance (Passive), Naomi
};

export function monsterBonusParEffetCible(detail: DetailMonstre | null): BonusMonstreParEffetProfile | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    if (!c.passif || c.com2usId == null) continue;
    const config = BONUS_MONSTRE_PAR_EFFET_CIBLE_PAR_ID_CONNUS[c.com2usId] ?? BONUS_MONSTRE_PAR_EFFET_CIBLE_CONNUS[c.nom];
    if (config) return { skillCom2usId: c.com2usId, nom: c.nom, description: c.description, icone: c.icone, ...config };
  }
  return null;
}

const BONUS_MONSTRE_PAR_EFFET_PROPRE_CONNUS: Record<string, { pct: number; plafondPct: number }> = {
  // « For each harmful effect granted on allies (including yourself),
  // increases the damage dealt by 20%, up to 200%... » `quantite: 20`
  // confirmé en données (note « Per harmful effect granted on all allies, up
  // to 200% »). Le compte porte sur TOUS les alliés, soi compris, et le bonus
  // s'arrête à `plafondPct`. Le texte porte AUSSI une réduction des dégâts
  // SUBIS (5 %/débuff, jusqu'à 50 %) — hors modèle comme partout ailleurs
  // (jamais les effets défensifs). Toujours des DÉBUFFS uniquement.
  'Blessing of Curse (Passive)': { pct: 20, plafondPct: 200 }, // Devil Maiden, Jessica
};

export interface BonusMonstreParEffetPropreProfile {
  skillCom2usId: number;
  nom: string;
  description: string | null;
  icone: string | null;
  pct: number;
  // Le bonus total ne dépasse pas ce pourcentage, quel que soit le compte.
  plafondPct: number;
}

// Le bonus de dégâts (en %) de Blessing of Curse pour le nombre de débuffs
// saisi sur les alliés (soi compris) : `pct` par débuff, plafonné.
export function pctBonusParEffetPropreMonstre(
  profil: Pick<BonusMonstreParEffetPropreProfile, 'skillCom2usId' | 'pct' | 'plafondPct'>,
  setup: DamageSetup
): number {
  return Math.min(profil.plafondPct, profil.pct * resolvedEffetsPropresCount(profil.skillCom2usId, setup));
}

export function monsterBonusParEffetPropre(detail: DetailMonstre | null): BonusMonstreParEffetPropreProfile | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    if (!c.passif || c.com2usId == null) continue;
    const config = BONUS_MONSTRE_PAR_EFFET_PROPRE_CONNUS[c.nom];
    if (config) return { skillCom2usId: c.com2usId, nom: c.nom, description: c.description, icone: c.icone, ...config };
  }
  return null;
}

export interface ConditionMonstreProfile {
  skillCom2usId: number;
  nom: string;
  description: string | null;
  icone: string | null;
  condition: ConditionCombatProfile;
}

export type CombatStatSource =
  | 'stacks'
  | 'buffsPropres'
  | 'buffsAllies'
  | 'debuffsPropres'
  | 'toggle'
  | 'toujours'
  | 'debuffsInverses';

export interface CombatStatProfile {
  skillCom2usId: number;
  nom: string;
  description: string | null;
  icone: string | null;
  source: CombatStatSource;
  label: string;
  max?: number;
  atkPct?: number;
  /** Pourcentage ajouté depuis l'ATQ de base, distinct d'un multiplicateur sur l'ATQ totale. */
  atkBasePct?: number;
  defPct?: number;
  /**
   * Pourcentage des PV de BASE ajouté aux PV max — depuis le patch de novembre
   * 2026, une hausse de PV max d'un passif ou d'un état se calcule sur les PV
   * de base, plus sur les PV totaux (relevé de l'utilisateur, 2026-11-27).
   */
  hpBasePct?: number;
  spdPct?: number;
  spdFlat?: number;
  /**
   * Pourcentage ajouté depuis la VIT de BASE — distinct de `spdPct` (un
   * multiplicateur de la VIT de combat) et de `spdFlat` (des points). Ajouté
   * tel quel, SANS arrondi (Gold Headband).
   */
  spdBasePct?: number;
  atkFlat?: number;
  atkDepuisSpd?: number;
  crPoints?: number;
  /** Le même interrupteur pilote aussi une condition de dégâts du passif. */
  togglePartageCondition?: boolean;
}

type CombatStatConfig = Omit<CombatStatProfile, 'skillCom2usId' | 'nom' | 'description' | 'icone'>;

const STATS_COMBAT_PAR_ID_CONNUS: Record<number, CombatStatConfig[]> = {
  // Gold Headband (Mei Hou Wang / Monkey King) : chaque cumul ajoute 20 % de
  // l'ATQ de BASE et 12 % de la VIT de BASE, au plus 10 cumuls — curation de
  // l'utilisateur du 2026-09-24 (valeurs-de-jeu-curees.md, « Gold Headband »). VIT sans
  // arrondi, comme l'ATQ : 13,92 par cumul pour une base 116.
  // Les assiettes sont les bases : ni un % de l'ATQ de combat, ni des points
  // de VIT plats.
  7912: [{ source: 'stacks', label: 'Charges de Gold Headband', max: 10, atkBasePct: 20, spdBasePct: 12 }],
  2314: [{ source: 'stacks', label: 'Charges de Punish', max: 10, atkPct: 20, defPct: 20 }],
  6314: [{ source: 'stacks', label: 'Déclenchements de Judge', max: 10, defPct: 10 }],
  7814: [{ source: 'stacks', label: "Charges de King's Rage", max: 5, atkPct: 50 }],
  7515: [{ source: 'stacks', label: 'Morts avant ce tour', max: 3, atkPct: 100 }],
  11213: [{ source: 'stacks', label: 'Résurrections déjà effectuées', max: 3, atkPct: 100 }],
  15011: [{ source: 'stacks', label: 'Tours déjà joués', max: 25, atkPct: 10 }],
  10014: [
    { source: 'buffsPropres', label: 'Buffs sur Elsharion', max: 10, atkPct: 30 },
    { source: 'buffsAllies', label: 'Buffs sur les alliés', max: 20, spdFlat: 5 },
  ],
  18915: [{ source: 'buffsPropres', label: 'Buffs sur Geralt', max: 3, atkPct: 100 }],
  19315: [{ source: 'buffsPropres', label: 'Buffs sur Valdemar', max: 3, atkPct: 100 }],
  11663: [
    { source: 'buffsPropres', label: 'Buffs sur Crane', max: 10, defPct: 25 },
    { source: 'debuffsPropres', label: 'Débuffs sur Crane', max: 10, spdFlat: 25 },
  ],
  18311: [{ source: 'stacks', label: 'Attaques déjà effectuées', max: 10, atkFlat: 100 }],
  23914: [{ source: 'stacks', label: 'Charges de Quick Steps', max: 15, atkPct: 10, defPct: 10 }],
  24414: [{ source: 'stacks', label: 'Charges de Deer Steps', max: 15, atkPct: 10, defPct: 10 }],
  2214: [{ source: 'stacks', label: 'Cumuls de Reincarnate', max: 5, atkPct: 50, defPct: 50 }],
  1856: [{ source: 'stacks', label: 'Cumuls de Crouch', max: 5, hpBasePct: 20 }],
  // Squash (Volcaris) : « increases your MAX HP by 70%, up to 350%, each time
  // this skill is used », depuis le patch de novembre 2026 (+20 % jusqu'à
  // +100 % avant, non modélisé).
  25812: [{ source: 'stacks', label: 'Utilisations de Squash', max: 5, hpBasePct: 70 }],
  13501: [{ source: 'stacks', label: 'Cumuls de Stone Claws', max: 5, defPct: 30 }],
  13502: [{ source: 'stacks', label: 'Cumuls de Stone Claws', max: 5, defPct: 30 }],
  13503: [{ source: 'stacks', label: 'Cumuls de Stone Claws', max: 5, defPct: 30 }],
  13504: [{ source: 'stacks', label: 'Cumuls de Stone Claws', max: 5, defPct: 30 }],
  13505: [{ source: 'stacks', label: 'Cumuls de Stone Claws', max: 5, defPct: 30 }],
  // Flash Step (Ciri lumière) et Turning Slash (Birgitta lumière, Magic Order
  // Swordsinger) : « attacks 2 more times […] and increases your Attack Speed
  // by 50 each, up to 250 ». Des POINTS de VIT (`spdFlat`), jamais un % : la
  // donnée porte 50 (`Accumulate SPD` chez Ciri, `Increase ATK SPD` [Buff]
  // chez Birgitta), `note` « Up to 250 », d'où 5 cumuls au plus. Le compteur
  // saisit les cumuls DÉJÀ acquis avant le sort : ceux du tour en cours
  // tombent après lui. ⚠️ Qu'un artéfact « Effet
  // aug. VIT » amplifie le cumul typé « Buff » de Birgitta n'est pas établi :
  // lu ici comme un gain propre, comme le Speed
  // tune (speedTunePassif.ts).
  19014: [{ source: 'stacks', label: 'Cumuls de Flash Step', max: 5, spdFlat: 50 }],
  19414: [{ source: 'stacks', label: 'Cumuls de Turning Slash', max: 5, spdFlat: 50 }],
  21515: [{ source: 'toujours', label: 'Fierce Attack!', atkPct: 30, crPoints: 20 }],
  22115: [{ source: 'toujours', label: 'Attack Instinct', atkPct: 30, crPoints: 20 }],
  2565: [{ source: 'toujours', label: 'Dark Guardian', defPct: 50 }],
  14313: [{ source: 'toujours', label: 'Rankyaku', atkDepuisSpd: 5 }],
  14813: [{ source: 'toujours', label: 'Accelerando', atkDepuisSpd: 5 }],
  19814: [{ source: 'debuffsInverses', label: 'Malus inversés par Inverted Output' }],
  10612: [{ source: 'toggle', label: 'Astar a déjà subi des dégâts', atkBasePct: 150 }],
  9611: [{ source: 'toggle', label: 'Berserk déjà actif', defPct: -30, spdPct: 20, togglePartageCondition: true }],
  9612: [{ source: 'toggle', label: 'Berserk déjà actif', defPct: -30, spdPct: 20, togglePartageCondition: true }],
  9613: [{ source: 'toggle', label: 'Berserk déjà actif', defPct: -30, spdPct: 20, togglePartageCondition: true }],
  9614: [{ source: 'toggle', label: 'Berserk déjà actif', defPct: -30, spdPct: 20, togglePartageCondition: true }],
  9615: [{ source: 'toggle', label: 'Berserk déjà actif', defPct: -30, spdPct: 20, togglePartageCondition: true }],
  18136: [{ source: 'toggle', label: 'État Thunderer', defPct: 100 }],
  18137: [{ source: 'toggle', label: 'État Thunderer', atkPct: 100 }],
  18138: [{ source: 'toggle', label: 'État Thunderer', spdPct: 100 }],
  18139: [{ source: 'toggle', label: 'État Thunderer', togglePartageCondition: true }],
  // PV max +100 % des PV de base depuis le patch de novembre 2026 (+30 % des
  // PV totaux avant).
  18140: [{ source: 'toggle', label: 'État Thunderer', hpBasePct: 100 }],
};

// Les identifiants de `STATS_COMBAT_PAR_ID_CONNUS`, en lecture seule : la table
// n'est pas exportée, et son test de garde (chaque clé est
// un identifiant du corpus porté par une forme jouable) ne doit pas passer par
// une fiche pour la lire.
export function idsStatsCombatConnus(): number[] {
  return Object.keys(STATS_COMBAT_PAR_ID_CONNUS).map(Number);
}

export function monsterCombatStatProfiles(detail: DetailMonstre | null): CombatStatProfile[] {
  if (!detail) return [];
  const out: CombatStatProfile[] = [];
  for (const c of detail.competences) {
    if (c.com2usId == null) continue;
    for (const config of STATS_COMBAT_PAR_ID_CONNUS[c.com2usId] ?? []) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        ...config,
      });
    }
  }
  return out;
}

const CONDITIONS_MONSTRE_CONNUS: Record<string, ConditionCombatProfile[]> = {
  'King of the Mountain (Passive)': [{ type: 'manuel', libelle: 'Inosuke a 0 ou 1 effet néfaste', pct: 30 }],
  'Mountain Lord (Passive)': [{ type: 'manuel', libelle: 'le Qilin Slasher a 0 ou 1 effet néfaste', pct: 30 }],
  'Guardian Angel (Passive)': [{ type: 'elementCible', element: 'dark', pct: 100 }],
  'Cruel Whip (Passive)': [{ type: 'pvCibleMax', seuilPct: 50, pct: 30 }],
};

const CONDITIONS_MONSTRE_PAR_ID_CONNUS: Record<number, ConditionCombatProfile[]> = {
  // Bornes STRICTES (pas d'`inclusif`) : « with Defense lower than your Attack
  // Power » (Jaara, `note` « lower defense than your attack power ») et
  // « who has lower Defense than yours » (Varus, `note` « If self DEF greater
  // than target ») — à égalité, aucune garantie.
  3216: [{ type: 'defCibleSousAtkPropre', ratio: 1, critiqueGaranti: true }], // Jaara
  2565: [{ type: 'defCibleSousDefPropre', ratio: 1, critiqueGaranti: true }], // Varus 2A
  9312: [{
    type: 'manuel', libelle: "l'ignore DEF de Hawk's Eye s'est déclenché", ignoreDefPct: 100,
    chanceBase: 20, chanceParDebuffCible: 15, chanceMax: 50,
  }],
  10712: [{ type: 'compteurMin', min: 5, max: 5, label: 'Soins reçus par les ennemis', ignoreDefPct: 100 }],
  13113: [{ type: 'ignoreDefParStack', max: 5, pctParStack: 15, pctAuMax: 100, label: 'Connaissances' }],
  // « ignores its Defense and attacks with a 50% Critical Rate bonus » — le
  // taux critique depuis le patch de novembre 2026.
  15714: [{ type: 'manuel', libelle: 'la cible est liée à Infinity Shadow', ignoreDefPct: 100, crPoints: 50 }],
  15815: [{ type: 'manuel', libelle: 'Bombay et la cible sont tous deux endormis', ignoreDefPct: 100 }],
  18139: [{ type: 'manuel', libelle: 'Dyeus est en état Thunderer', critiqueGaranti: true }],
  9611: [{ type: 'manuel', libelle: 'Berserk est déjà actif avant le coup', pct: 100 }],
  9612: [{ type: 'manuel', libelle: 'Berserk est déjà actif avant le coup', pct: 100 }],
  9613: [{ type: 'manuel', libelle: 'Berserk est déjà actif avant le coup', pct: 100 }],
  9614: [{ type: 'manuel', libelle: 'Berserk est déjà actif avant le coup', pct: 100 }],
  9615: [{ type: 'manuel', libelle: 'Berserk est déjà actif avant le coup', pct: 100 }],
};

export function monsterConditionsCombat(detail: DetailMonstre | null): ConditionMonstreProfile[] {
  if (!detail) return [];
  const out: ConditionMonstreProfile[] = [];
  for (const c of detail.competences) {
    if (c.com2usId == null) continue;
    for (const condition of CONDITIONS_MONSTRE_PAR_ID_CONNUS[c.com2usId] ?? CONDITIONS_MONSTRE_CONNUS[c.nom] ?? []) {
      out.push({
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        condition,
      });
    }
  }
  return out;
}

// Passifs qui majorent TOUS les dégâts du monstre d'un pourcentage FIXE
// sous une condition que l'app ne peut PAS déduire (état de PV propre au
// monstre, comparaison avec la cible, état d'un allié, tour précédent…) —
// encore des MODIFICATEURS sans formule propre (`formule: ""` sur les
// douze), donc PAS des `PASSIFS_OFFENSIFS_CONNUS`. Même famille que
// `BONUS_DEGATS_SELON_VIT_CONNUS`/`BONUS_DEGATS_STACKABLE_CONNUS`
// (multiplicatif sur le TOTAL, après coup), mais la condition est binaire
// et purement DÉCLARATIVE — un bouton, désactivé par défaut, jamais deviné
// (même discipline que `passifsOffensifs`, dont la Record est d'ailleurs
// RÉUTILISÉE comme stockage : ces modificateurs n'ont pas de `formule`
// propre à additionner, mais ils ont bien un `skillCom2usId` de compétence
// à eux, la même clé que `PassifOffensifConnu.categorie: 'bonus'/
// 'conditionnel'` utilise déjà).
//
// ⚠️ Texte du jeu vérifié un par un (pas la paraphrase d'une recherche
// automatisée) avant d'ajouter chaque entrée ci-dessous :
const BONUS_DEGATS_CONDITIONNEL_CONNUS: Record<string, { pct: number; condition: string; exclutLeSortDetecteur?: boolean }> = {
  // « Decreases the damage taken by 50% and increases the damage dealt by
  // 100% when your HP is at 23.5% or below. » — seule la partie DÉGÂTS est
  // modélisée (la réduction de dégâts subis est hors du modèle, comme
  // partout ailleurs dans ce fichier).
  'Indomitable Will (Passive)': { pct: 100, condition: 'tes PV sont à 23,5 % ou moins' }, // Jin Kazama
  "Martial Artist's Will (Passive)": { pct: 100, condition: 'tes PV sont à 23,5 % ou moins' }, // Kai
  // « Increases the damage by up to 100% according to your HP condition if
  // you attack the enemy while having more than 50% HP. » ⚠️ Simplifié en
  // BINAIRE (0 % / 100 %) — le « up to… according to your HP condition »
  // suggère un scaling continu entre 50 % et 100 % de PV, mais aucune pente
  // n'est confirmée ; l'utilisateur a lui-même comparé ce cas à Dominic
  // (binaire), retenu tel quel plutôt que d'inventer une courbe.
  'Self Repair (Passive)': { pct: 100, condition: 'tes PV dépassent 50 %' }, // Cyborg, Eliza
  // « Increases the damage by 100% if your HP condition is worse than the
  // enemy's HP condition. » / « if the enemy has more HP than you » /
  // « if the enemy's HP is higher than your HP » — trois formulations du
  // MÊME sens (tes PV % < ceux de la cible), non déduit : l'app ne connaît
  // pas les PV du monstre optimisé lui-même (seulement ceux de la cible).
  'Small Grudge (Passive)': { pct: 100, condition: 'tes PV (en %) sont inférieurs à ceux de la cible' }, // Brownie Magician, Gemini
  'Vengeful Fire(Passive)': { pct: 100, condition: 'la cible a plus de PV (en %) que toi' }, // Astar
  'Quality of Phantom (Passive)': { pct: 100, condition: 'la cible a plus de PV (en %) que toi' }, // Jean
  // « Increases the damage you deal by 100% if you get a turn without
  // getting attacked for 1 turn. » — état du TOUR PRÉCÉDENT, jamais
  // trackable par un calcul instantané.
  'Strategic Advantage (Passive)': { pct: 100, condition: "tu n'as pas été attaqué depuis ton dernier tour" }, // Kyle
  'Infinity (Passive)': { pct: 100, condition: "tu n'as pas été attaqué depuis ton dernier tour" }, // Satoru Gojo
  'Magic Resistance (Passive)': { pct: 100, condition: "tu n'as pas été attaqué depuis ton dernier tour" }, // Werner
  // « Increases the damage by 50% if there is an ally under an inability
  // effect when you attack on your turn. » — état d'ÉQUIPE, hors de portée
  // d'un optimiseur mono-monstre sans le déclarer manuellement.
  'Protective Power (Passive)': { pct: 50, condition: 'un allié est sous un effet d’incapacité' }, // Zenitsu Agatsuma (Feu)
  'Retributive Power (Passive)': { pct: 50, condition: 'un allié est sous un effet d’incapacité' }, // Qilin Slasher
  // « increases the damage dealt by 50% if the enemy's Attack Power is
  // lower than yours. » — l'ATQ de l'adversaire existe pourtant (`enemyAtk`,
  // saisie de l'écran, lue par la condition `atkCibleSousAtkPropre` de
  // Kassandra, Eleni, Theonia et Zaiross) : cette entrée reste un
  // interrupteur manuel, jamais branché sur ce champ.
  'Almighty Strength (Passive)': { pct: 50, condition: 'ton ATQ dépasse celui de l’adversaire' }, // Panda Warrior (Ténèbres), Mi Ying
  // Carcano — « Strikes the [Hidden Aim] pose. Increases the damage dealing
  // to an enemy by 200% while in this pose... The [Hidden Aim] pose
  // disables after you attack on your turn. » ⚠️ Ce n'est PAS un passif
  // (`c.passif: false` dans les données SWARFARM, formule vide « » — c'est
  // le S2, une pose auto-buff, pas une compétence qui inflige elle-même des
  // dégâts) : demandé explicitement par l'utilisateur comme interrupteur
  // malgré ça, cf. `monsterBonusDegatsConditionnel` qui ne filtre plus sur
  // `c.passif`. Nom vérifié exclusif à Carcano (toutes ses formes
  // élémentaires) dans tout le corpus.
  'Hidden Aim': { pct: 200, condition: 'tu es dans la pose Hidden Aim (activée par ce sort, désactivée après ta prochaine attaque)' }, // Carcano
  // « Recovers your HP by 20% each turn and if you have taken less than 20%
  // of your MAX HP as damage during the previous turn, increases the damage
  // dealt this turn by 100%. » — état du TOUR PRÉCÉDENT (dégâts subis),
  // jamais trackable. Nom RÉEL vérifié dans le corpus : « Idunn's Heart »
  // n'est PAS sur la forme Eau d'Eivor (contrairement à ce que le catalogue
  // laissait supposer) mais sur sa forme FEU (`27712`) — confirmé par un
  // grep exhaustif du corpus avant de curer, pas une supposition d'élément.
  "Idunn's Heart (Passive)": { pct: 100, condition: 'tu as pris moins de 20 % de tes PV max en dégâts au tour précédent' }, // Eivor (Feu)
  'Innate Physical (Passive)': { pct: 100, condition: 'tu as pris moins de 20 % de tes PV max en dégâts au tour précédent' }, // Solveig — texte identique mot pour mot
  // « When you receive HP recovery... increases the damage dealt to the
  // enemy, up to 200%, on the next turn. » ⚠️ Simplifié en BINAIRE (0 %/200 %)
  // comme Self Repair/Dominic — le « up to » suggère un scaling selon les PV
  // soignés, non chiffré : demande explicite de l'utilisateur (« activable
  // via toggle comme Dominic »).
  'Path of the Brave Warrior (Passive)': { pct: 200, condition: 'tu as reçu un soin au tour précédent' }, // Drakan Warrior, Deragron
  // « Inflicts 20% more damage on enemies with no beneficial effects. »
  // `quantite: 20` confirmé en données — inverse conceptuel de Julie/Small
  // Grudge (bonus si la cible N'A PAS d'effet bénéfique, pas selon son
  // nombre). ⚠️ La réponse de l'utilisateur (« jusqu'à 200 % ») ne
  // correspond PAS à cette entrée : les données SWARFARM sont formelles
  // (`quantite: 20`, texte fixe, aucun scaling) — retenu tel quel, écart
  // signalé plutôt que suivi à l'aveugle (le 200 % vient très probablement
  // d'une confusion avec Cold Brew/Iced Tea, juste en dessous, répondues
  // dans le même lot).
  'Female Warrior (Passive)': { pct: 20, condition: "la cible n'a aucun effet bénéfique" }, // Boomerang Warrior (Eau), Sabrina
  // « If you attack the frozen enemy on your turn, the damage dealt will be
  // increased by 200%. » `quantite: 200` confirmé en données. Nom RÉEL :
  // « Cold Brew » est sur la forme EAU d'Espresso Cookie (`26511`), pas la
  // forme Feu — même correction de méthode qu'Idunn's Heart ci-dessus.
  'Cold Brew (Passive)': { pct: 200, condition: 'la cible est gelée' }, // Espresso Cookie (Eau)
  'Iced Tea (Passive)': { pct: 200, condition: 'la cible est gelée' }, // Black Tea Bunny (Eau), Rosemary — texte identique mot pour mot
  Cover: { pct: 100, condition: 'tu es sous Dissimulation' }, // Gollum — état posé par le S2, bonus sur les attaques
  Permeate: { pct: 100, condition: 'tu es sous Dissimulation' }, // Lob Ear — collaboration équivalente
  "The Night's Comfort (Passive)": { pct: 50, condition: 'tu as un bouclier actif' }, // Dusky
  // Internal Force (12515, Paladin 21805 et Leona 21815 — nom porté par ce
  // seul identifiant dans tout le corpus) : « Creates a Shield equal to your
  // Defense for 2 turns when you are attacked. Increases the damage dealt by
  // 50% when you have a Shield. » Effet `Increase Damage`, `quantite: 50`,
  // note « When you have a Shield. » : la valeur est dans la donnée.
  // ⚠️ Lecture RENVERSÉE d'un `PASSIFS_OFFENSIFS_CONNUS` `conditionnel`
  // (catalogue-des-passifs.md, « Internal Force ») : le Bouclier (`2.0*{DEF}`)
  // n'est pas ajouté aux dégâts, et le +50 % ne porte pas sur les dégâts
  // absorbés. Le Bouclier se crée « when you are attacked » : ce n'est
  // pas une attaque (catalogue-des-passifs.md, « Une attaque se lit dans la prose »), il ne
  // compte pas. Le +50 % « damage dealt » est compté ici, sous le bouton
  // « bouclier actif », désactivé par défaut (clé de stockage
  // `passifsOffensifs[12515]`).
  // Non mesuré en jeu : qu'il majore le total comme les autres entrées de
  // cette table (multiplicatif, hors bucket Additionnel) reste l'hypothèse
  // de la famille. L'égalisation ATQ/DEF du début de combat reste hors
  // modèle (mécanisme neuf, non modélisé).
  'Internal Force (Passive)': { pct: 50, condition: 'tu as un bouclier actif' }, // Paladin, Leona
  'Indomitable (Passive)': { pct: 50, condition: 'tes incapacités ont été dissipées au début de ce tour' }, // Ongyouki
  'Magic Power Explosion (Passive)': { pct: 30, condition: 'tu es en état Magic Power Explosion' }, // Homunculus Attaque
  'Anatman (Passive)': { pct: 100, condition: "tu n'as pas été attaqué depuis ton dernier tour" }, // DHALSIM Eau
  'Endless Death': {
    pct: 50,
    condition: 'Endless Death (S3) est en recharge',
    exclutLeSortDetecteur: true,
  }, // Isabelle — jamais sur S3 elle-même
};

export interface BonusDegatsConditionnelProfile {
  skillCom2usId: number;
  nom: string;
  description: string | null;
  icone: string | null;
  pct: number;
  condition: string;
  excludeSkillCom2usId?: number;
}

export function monsterBonusDegatsConditionnel(detail: DetailMonstre | null): BonusDegatsConditionnelProfile | null {
  if (!detail) return null;
  for (const c of detail.competences) {
    // ⚠️ Pas de filtre sur `c.passif` : la quasi-totalité des entrées de
    // `BONUS_DEGATS_CONDITIONNEL_CONNUS` sont des passifs, mais « Hidden
    // Aim » (Carcano) est un S2 actif à formule vide — le mécanisme
    // lui-même (un bouton qui multiplie le TOTAL) ne dépend en rien de la
    // nature passive/active de la compétence source, seulement de son nom
    // curé et de son `skillCom2usId` pour l'affichage/le stockage.
    if (c.com2usId == null) continue;
    const config = BONUS_DEGATS_CONDITIONNEL_CONNUS[c.nom];
    if (config) {
      const { exclutLeSortDetecteur, ...rest } = config;
      return {
        skillCom2usId: c.com2usId,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        ...rest,
        ...(exclutLeSortDetecteur ? { excludeSkillCom2usId: c.com2usId } : {}),
      };
    }
  }
  return null;
}

// Le bouton de `p` est-il activé ? Même stockage que
// `passifsOffensifs`/`PassifOffensifCategorie` (clé = `skillCom2usId`) —
// ce modificateur N'A PAS de formule propre à additionner, mais il a bien
// un `skillCom2usId` de compétence, la même nature de clé.
export function bonusDegatsConditionnelActif(p: BonusDegatsConditionnelProfile, setup: DamageSetup): boolean {
  return setup.passifsOffensifs?.[p.skillCom2usId] ?? false;
}

type Noeud =
  | { type: 'nombre'; valeur: number }
  | { type: 'variable'; nom: DamageVariable }
  | { type: 'binaire'; op: '+' | '-' | '*' | '/'; gauche: Noeud; droite: Noeud };

// `'degatsContinus'` : les seuls dégâts continus de la cible (Yoga Sunburst,
// Chemical Gas Spray, les deux « Havoc ») — ni Brise DEF, ni Marque, ni
// aucun autre effet nocif n'y entre.
export type SourceEffetCible = 'buffs' | 'debuffs' | 'buffsEtDebuffs' | 'degatsContinus';

/**
 * Dégâts BRUTS par coup selon les effets nocifs de la cible : `pct` % de la base
 * par effet compté, au plus `maxCount` effets (`maxCount: 1` = la seule
 * présence d'un effet). Ni critiques, ni mitigés par la DEF, ni majorés par
 * les artéfacts de dégâts élémentaires : le seau Additionnel, Marque comprise
 * (`computeSkillDamageDetail`). La cible est supposée hors boss (l'écran ne la
 * décrit pas comme telle). `cle` porte le compteur (`effetsCibleCount`) : le
 * sort lui-même, ou le passif qui porte la règle pour tout le monstre.
 */
export interface BrutParEffetCibleProfile {
  cle: number;
  nom: string;
  pct: number;
  base: 'pvMaxPropre' | 'pvMaxCible';
  source: 'debuffs' | 'degatsContinus';
  maxCount?: number;
}

export interface BonusParEffetProfile {
  pct: number;
  source: SourceEffetCible;
  /** Un bonus binaire « si la cible a un débuff » compte au plus un effet. */
  maxCount?: number;
  /** Exception d'Akhamamir : un seul débuff vaut +50 %, sinon +30 % par débuff. */
  exactementUnPct?: number;
  /** Naomi : la présence d'au moins un débuff force aussi le critique. */
  critiqueGarantiSiPresent?: boolean;
}

export type ConditionCombatProfile = (
  | { type: 'buffCiblePresent' }
  | { type: 'aucunBuffCible' }
  | { type: 'aucunDebuffPropre' }
  | { type: 'debuffsPropresMax'; max: number }
  | { type: 'elementCible'; element: ElementKey }
  | { type: 'elementCibleOppose' }
  | { type: 'pvCibleMax'; seuilPct: number }
  | { type: 'pvPropreSous'; seuilPct: number }
  | { type: 'pvCibleSuperieursPvPropre'; ratio: number }
  | { type: 'atkCibleSousAtkPropre'; ratio: number; inclusif?: boolean }
  // Coups en plus par TRANCHE d'ATQ (Stormfist) : +1 coup par tranche
  // de `tranchePct` % de l'ATQ de base contenue dans l'ATQ de combat, jusqu'à
  // `coupsEnPlus`. Jamais une condition booléenne (`conditionCombatActive` rend
  // faux) : seul `coupsEnPlusActifs` la lit, avec `atkBase`.
  | { type: 'atkParTranche'; tranchePct: number }
  // Les trois comparaisons de stat sont STRICTES par défaut ; `inclusif`
  // s'écrit entrée par entrée, seulement quand la prose du sort dit « or
  // lower » / « or less » (Copper 7763, Guard Crush 15907-15910). Jaara 3216
  // et Varus 2565 : prose et `note` strictes.
  | { type: 'defCibleSousDefPropre'; ratio: number; inclusif?: boolean }
  | { type: 'defCibleSousAtkPropre'; ratio: number; inclusif?: boolean }
  | { type: 'vitPropreSuperieure' }
  | { type: 'aucunPvCibleDetruit' }
  | { type: 'debuffCiblePresent' }
  | { type: 'defBreakPresent' }
  | { type: 'ignoreDefParStack'; max: number; pctParStack: number; pctAuMax: number; label: string }
  | { type: 'compteurMin'; min: number; max: number; label: string }
  | {
      type: 'manuel';
      libelle: string;
      chanceBase?: number;
      chanceParBuffPropre?: number;
      chanceParDebuffCible?: number;
      chanceMax?: number;
    }
) & {
  pct?: number;
  crPoints?: number;
  critiqueGaranti?: boolean;
  ignoreDefPct?: number;
  // Coups en plus quand la condition est remplie : ajoutés au minimum
  // `hits` par `resolvedHits`. Même interrupteur que les autres effets d'une
  // condition (`debuffCiblePresent`, `manuel`) ; `atkCibleSousAtkPropre` le
  // déduit du champ « ATQ adverse », sans réglage neuf (Brutal Fists, comme Theonia).
  coupsEnPlus?: number;
};

/**
 * Stats de combat que lit le nombre de coups (`resolvedHits`). `atkBase` = l'ATQ
 * de BASE du monstre (ligne `atk` de `StatRow`, `base`), seulement pour les coups
 * par tranche d'ATQ (Stormfist) ; absent, ce sort compte pour son minimum.
 */
export type StatsCombatPourCoups = { atk: number; def: number; hp: number; spd: number; atkBase?: number };

/** Un coup en plus déduit des stats du build (Brutal Fists, Stormfist) : ni réglage ni interrupteur. */
function coupsEnPlusDeduitDuBuild(c: ConditionCombatProfile): boolean {
  return !!c.coupsEnPlus && (c.type === 'atkCibleSousAtkPropre' || c.type === 'atkParTranche');
}

/**
 * Coups en plus de Stormfist : `⌊(ATQ de combat / ATQ de base − 1) / (tranchePct / 100)⌋`,
 * borné à `[0, coupsMax]`. ⚠️ Précision flottante : un rapport de 2,2 doit donner
 * exactement 2 tranches ; la division `(atk − base) / (0,6 × base)` peut rendre
 * 1,999999… — un écart de 1e-9 tranche est ajouté avant le plancher (sans effet
 * sur un rapport qui n'est pas pile au palier).
 */
function coupsParTranche(atk: number, atkBase: number | undefined, tranchePct: number, coupsMax: number): number {
  if (!atkBase || atkBase <= 0 || tranchePct <= 0) return 0;
  const tranches = Math.floor((atk - atkBase) / ((tranchePct / 100) * atkBase) + 1e-9);
  return Math.min(coupsMax, Math.max(0, tranches));
}

// Une condition de pose, en code : ses mots sont sous
// `degats.entreCoups.precisions` du dictionnaire. Un nom (sort, passif,
// monstre) reste celui de SWARFARM, dans toutes les langues.
export type PrecisionPose =
  | {
      cle:
        | 'surCritique'
        | 'unParEffetConverti'
        | 'unSeulAuHasard'
        | 'etatThunderer'
        | 'ennemisPlusTouches'
        | 'alliesPlusTouches'
        | 'allumeIncapacite'
        | 'surUnCinq'
        | 'auHasardDuCombat';
    }
  | { cle: 'pourEnchaine'; sort: string }
  | { cle: 'parPassif'; passif: string }
  | { cle: 'siPorteur'; monstre: string };

export interface EffetEntreCoupsProfile {
  id: string;
  label: string;
  cumulable: boolean;
  effetCombat?: 'brand' | 'defBreak';
  // Rangs des coups (à partir de 1) qui PEUVENT poser l'effet, tous avant le
  // dernier ; absent = chaque coup. Un seul rang se règle par un interrupteur,
  // plusieurs par un sélecteur limité à eux ; une pose à un autre rang est
  // ignorée par le calcul (`calculerChronologie`).
  coups?: readonly number[];
  // Effets nocifs qu'une pose ajoute au compte (Meteor Strike : deux dégâts
  // continus par coup) ; absent = 1. Seul un effet cumulable en porte plus.
  nombre?: number;
  // La pose baisse la VIT de la cible pour les coups suivants
  // (`RALENTISSEMENT_PCT`) : proposée quand la VIT adverse est lue.
  ralentit?: true;
  // Le nombre d'effets que la pose ajoute se saisit (`ScenarioEffetsEntreCoups.
  // nombres`) : Critical Link, un dégât continu par effet bénéfique converti.
  nombreChoisi?: true;
  // Posé au DERNIER coup, pour l'attaque que le sort enchaîne (Shoryuken, Iron
  // Uppercut : la Marque avant leur S1 enchaîné) : rien dans le sort lui-même,
  // la contribution qui suit lit l'état après lui (`etatCibleApresSort`).
  pourLaSuite?: true;
  // La pose allume, pour les coups suivants, l'interrupteur propre au sort
  // (`passifsOffensifs[sort]`) : Arrow of Water et Dark Storm, « +50 % si la
  // cible est sous un effet d'incapacité », après un Étourdissement posé.
  allumeLeBoutonDuSort?: true;
  // Conditions de la pose écrites par la donnée ou la prose (« sur coup
  // critique », « en état Thunderer »), affichées après le libellé : une par
  // source de l'effet, chacune en plusieurs parties. Des codes, que l'écran
  // dit dans sa langue (`libelleEffetEntreCoups`).
  precision?: readonly (readonly PrecisionPose[])[];
  // L'effet sort d'un TIRAGE qui ne pose qu'un effet par coup — au hasard
  // (Virus, Ghost Appearance, Roll Dice, Empathy, Dimensional Memory, Blessing
  // of Curse) ou selon la branche d'une condition (Divine Judgment) : les
  // effets d'un même tirage se règlent coup par coup, un seul par coup
  // (utilisateur, 2026-11-02), et `calculerChronologie` n'en pose qu'un après
  // un même coup.
  // Clé du tirage ; absente dès qu'une source pose l'effet hors tirage.
  tirage?: string;
}

export interface ScenarioEffetsEntreCoups {
  actif?: boolean;
  /** Effets non cumulables déjà présents ; ils font déjà partie du compteur saisi. */
  presentsInitialement?: string[];
  /** Numéro du coup APRÈS lequel la pose réussit ; absent/null = aucune réussite. */
  apresCoup?: Record<string, number | null>;
  /** Effets qu'ajoute la pose d'un effet à `nombreChoisi` ; absent = 0. */
  nombres?: Record<string, number>;
}

export interface MonsterWideDamageModifiers {
  critRateSelonVit?: { ptsParVit: number };
  bonusStatFixe?: { cr: number; cd: number };
  bonusFixeCiblePvMax?: { pct: number };
  bonusEcartDef?: { coeff: number };
  bonusFixeMaxHpPropre?: { pct: number };
  bonusSacrifice?: { skillCom2usId: number; pctPerte: number; pctSurPerte: number };
  bonusParEffetCible?: Pick<
    BonusMonstreParEffetProfile,
    'skillCom2usId' | 'pct' | 'source' | 'maxCount' | 'exactementUnPct' | 'critiqueGarantiSiPresent'
  >;
  bonusParEffetPropre?: { skillCom2usId: number; pct: number; plafondPct: number };
  conditionsCombat?: ConditionMonstreProfile[];
  combatStats?: CombatStatProfile[];
  critInterdit?: boolean;
}

// Analyse descendante récursive sur une grammaire minuscule :
//   expr   := terme (('+'|'-') terme)*
//   terme  := facteur (('*'|'/') facteur)*
//   facteur:= nombre | '{' nom '}' | '(' expr ')'
//
// ⚠️ **Aucune tolérance** : le moindre jeton inattendu renvoie `null` plutôt
// que d'ignorer la partie incomprise. Une formule à moitié lue donnerait des
// dégâts silencieusement faux, ce qui est pire que « sort non pris en
// charge » — et le corpus contient réellement des formules hors grammaire
// (`1.5*1.5**(1*TARGET_{DEF})+1`).
function analyser(formule: string): { noeud: Noeud; variables: DamageVariable[] } | null {
  const variables = new Set<DamageVariable>();
  let i = 0;
  const s = formule;

  const passerEspaces = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };

  function facteur(): Noeud | null {
    passerEspaces();
    if (i >= s.length) return null;
    if (s[i] === '(') {
      i++;
      const n = expr();
      if (!n) return null;
      passerEspaces();
      if (s[i] !== ')') return null;
      i++;
      return n;
    }
    if (s[i] === '{') {
      const fin = s.indexOf('}', i);
      if (fin === -1) return null;
      const nom = s.slice(i + 1, fin).trim();
      i = fin + 1;
      if (!(SUPPORTED_VARIABLES as string[]).includes(nom)) return null;
      variables.add(nom as DamageVariable);
      return { type: 'variable', nom: nom as DamageVariable };
    }
    const m = /^[0-9]+(\.[0-9]+)?/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return { type: 'nombre', valeur: Number(m[0]) };
  }

  function terme(): Noeud | null {
    let gauche = facteur();
    if (!gauche) return null;
    for (;;) {
      passerEspaces();
      const op = s[i];
      if (op !== '*' && op !== '/') return gauche;
      // ⚠️ `**` (rencontré dans le corpus) n'est PAS l'exponentiation ici :
      // on refuse plutôt que de deviner. Le second `*` ne peut pas démarrer
      // un facteur valide, donc `facteur()` renverra `null` — mais le dire
      // explicitement évite d'en dépendre par accident.
      if (s[i + 1] === '*' || s[i + 1] === '/') return null;
      i++;
      const droite = facteur();
      if (!droite) return null;
      gauche = { type: 'binaire', op, gauche, droite };
    }
  }

  function expr(): Noeud | null {
    let gauche = terme();
    if (!gauche) return null;
    for (;;) {
      passerEspaces();
      const op = s[i];
      if (op !== '+' && op !== '-') return gauche;
      i++;
      const droite = terme();
      if (!droite) return null;
      gauche = { type: 'binaire', op, gauche, droite };
    }
  }

  const noeud = expr();
  if (!noeud) return null;
  passerEspaces();
  // Reste du texte non consommé → formule hors grammaire, on refuse.
  if (i !== s.length) return null;
  return { noeud, variables: SUPPORTED_VARIABLES.filter((v) => variables.has(v)) };
}

function evaluer(n: Noeud, valeurs: Record<DamageVariable, number>): number {
  if (n.type === 'nombre') return n.valeur;
  if (n.type === 'variable') return valeurs[n.nom];
  const g = evaluer(n.gauche, valeurs);
  const d = evaluer(n.droite, valeurs);
  if (n.op === '+') return g + d;
  if (n.op === '-') return g - d;
  if (n.op === '*') return g * d;
  // Division : le corpus n'a que des diviseurs constants (`/30`), jamais 0.
  return d === 0 ? 0 : g / d;
}

// ── Profil de dégâts d'un sort ───────────────────────────────────────────

// Un groupe de coups consécutifs d'une séquence curée (voir
// `SkillDamageProfile.sequenceDeCoups`) : même formule, même portée.
export interface GroupeDeCoups {
  coups: number;
  // Portée de CES coups : `true` = tous les ennemis, la cible visée comprise.
  zone: boolean;
  formule: string;
  variables: DamageVariable[];
  noeud: Noeud;
  // Ces coups ne lisent PAS les effets de la cible que le sort compte (bonus
  // par effet, dégâts bruts par effet, condition « la cible porte un effet
  // nocif ») : seul le groupe suivant les lit (Fatal Mortar Bullet, sa phase de
  // zone ; Critical Link, le coup du cavalier ; Hairpin: Black Flash, le coup 2 ;
  // Bullet Assassination, le dernier coup).
  horsLecteurs?: true;
}

export interface SkillDamageProfile {
  // ⚠️ `com2usId` du SORT (`Competence.com2usId`), pas du monstre — c'est lui
  // qui est stocké dans le réglage et dans la recette exportée : l'index dans
  // la liste changerait si les données SWARFARM étaient régénérées.
  skillCom2usId: number;
  slot: number;
  // Vrai = profil d'un PASSIF offensif, construit par `monsterOffensivePassives`
  // (absent = sort actif, construit par `skillDamageProfile`). Un passif n'entre
  // dans la liste des sorts que s'il est curé `selectionnableCommeSort`
  // (Tempest) ; choisi, il n'est jamais le sort par défaut
  // (`defaultDamageSkill`), jamais le premier coup du tour (411,
  // `computeTotalDamage`) et jamais ajouté à lui-même (`passifPeutSuivre`).
  // Une attaque appelée ACTIVE que `monsterOffensivePassives` reprend
  // garde le profil de `skillDamageProfile`, donc ce champ
  // absent : une S1 n'est pas un passif.
  // Donnée pure : traverse le Worker de résolution avec le profil.
  passif?: boolean;
  // Vrai = sort COOPÉRATIF du monstre, toujours une attaque conjointe — posé
  // par `skillDamageProfile` selon `estSortCooperatif` (effet `Ally Attack`
  // et tables par identifiant). Absent = sort ordinaire. Donnée pure, lue par
  // la seule `contexteAttaqueConjointe`.
  sortCooperatif?: true;
  // Vrai = attaque des familles Chakram Dancer et Boomerang Warrior, conjointe
  // si un monstre de l'autre famille est au combat : interrupteur « Attaque
  // conjointe », allumé par défaut. Posé par `skillDamageProfile` selon
  // `estSortDesFamillesCooperatives`, jamais avec `sortCooperatif`. Donnée
  // pure, lue par la seule `contexteAttaqueConjointe` (et, pour le motif de
  // l'interrupteur, par `interrupteurAttaqueConjointe`).
  sortDesFamillesCooperatives?: true;
  // Vrai = ce profil est celui d'un S1 APPELÉ par un sort coopératif sans
  // dégâts propres (le déclencheur ne frappe pas) : attaque conjointe pendant
  // le tour du monstre. Posé par `sortsCooperatifsQuiAppellentDeLaFiche`
  // (entrées `sortCooperatifSansDegats` de `ATTAQUES_APPELEES_PAR_DECLENCHEUR`),
  // jamais par `skillDamageProfile`. Donnée pure, lue par la seule
  // `contexteAttaqueConjointe` (et par `defaultDamageSkill`, qui l'écarte).
  appeleParSortCooperatif?: true;
  // Présent = la compétence qui FRAPPE n'est pas celle que le profil nomme :
  // le profil porte l'identité du déclencheur (identifiant, slot, nom, prose,
  // icône : ce que « Compétence utilisée » montre et que la recette garde),
  // et le calcul celui de la compétence appelée (formule, coups, portée,
  // améliorations). Seules les lignes d'artéfact « [Comp.N] Aug. Dgts CRIT »
  // (400-403, 410) lisent ce slot plutôt que `slot` : la compétence appelée
  // reçoit la ligne de SON slot, jamais celle du déclencheur. Posé avec
  // `appeleParSortCooperatif`. Donnée pure.
  competenceQuiFrappe?: { skillCom2usId: number; slot: number; nom: string };
  nom: string;
  description: string | null;
  icone: string | null;
  formule: string;
  // Nombre de coups RETENU pour le calcul — le minimum de `hitsRange` s'il
  // est présent (jamais une surestimation par défaut), sinon `Competence.coups`.
  hits: number;
  // Présent = ce sort/passif inflige un nombre de coups qui VARIE en jeu
  // (« 2 à 3 fois », voir `COUPS_VARIABLES_CONNUS`) — l'écran propose alors un
  // champ pour choisir la valeur réellement utilisée dans le calcul
  // (`DamageSetup.coupsPersonnalises`, voir `resolvedHits`).
  hitsRange?: { min: number; max: number };
  aoe: boolean;
  ignoreDef: boolean;
  // Ce sort pose LUI-MÊME une réduction de Défense sur la cible (effet
  // `Decrease DEF`) — déduit des données, jamais saisi. Ne change RIEN aux
  // dégâts du sort lui-même (la réduction atterrit après son propre coup),
  // mais décide de l'affichage du réglage `defBreakParLeSort`, qui lui
  // change les passifs déclenchés APRÈS (voir `PassifOffensifCategorie`,
  // variante `defBreak`).
  appliqueDefBreak: boolean;
  // Dégâts FIXES (marqueur `(Fixed)` de SWARFARM) : ne peuvent pas être
  // critiques et ne passent PAS par le facteur de défense (voir
  // docs/02-app/mecaniques/, terme « Additionnel »).
  fixed: boolean;
  // Composante fixe distincte d'une attaque ordinaire (Lamiella) : elle ne
  // critique pas, ignore la DEF et ne reçoit que la Marque.
  composanteFixeAdditionnelle?: { formule: string; variables: DamageVariable[]; noeud: Noeud };
  // `false` uniquement pour les dégâts fixes dont les artéfacts élémentaires
  // sont confirmés sans effet (Velaska). Absent/vrai conserve Atlas Stone et
  // Reckless Assault.
  bonusElementaireSurFixe?: boolean;
  // Tous les coups du sort critiquent sans condition.
  critiqueGaranti?: boolean;
  // Ce sort EST une bombe (voir `estBombeSansCoupDirect`).
  //
  // ⚠️ **Distinct de `fixed`**, même si toute bombe est fixe : `fixed` est
  // aussi vrai pour un sort ordinaire marqué `(Fixed)`, qui ne profite PAS de
  // la ligne d'artéfact « Dgts de bombe ». Les confondre majorerait des sorts
  // qui n'ont rien d'une bombe.
  bombe: boolean;
  // Ignore une FRACTION de la DEF adverse, proportionnelle à l'écart de VIT
  // avec elle — distinct d'`ignoreDef` (tout ou rien). `ecartMax` = l'écart
  // de VIT (points) au-delà duquel l'ignore atteint 100 % ; 0 % si la cible
  // est aussi rapide ou plus. Curé à la main (`IGNORE_DEF_SELON_VIT_CONNUS`),
  // même discipline que les autres tables de ce fichier — confirmé par
  // l'utilisateur sur Rigna (126 points, donnée communautaire SWGT).
  ignoreDefSelonVit?: { ecartMax: number };
  // Ignore une fraction de la DEF proportionnelle aux PV que la cible a
  // perdus : 0 % à pleine vie, 100 % quand elle a perdu `pvPerdusPourTout` %
  // de ses PV ou plus. Recalculée à chaque coup sur les PV que les coups
  // précédents laissent, depuis les « PV restants » saisis. Seul porteur : le
  // mode « 3 ennemis ou moins » d'Unlimited Power (`MODES_PAR_AUXILIAIRE`).
  ignoreDefSelonPvCiblePerdus?: { pvPerdusPourTout: number };
  // Vrai = second mode d'un sort, chiffré par sa compétence auxiliaire
  // (`sortsEnModeAuxiliaire`) : jamais le sort par défaut.
  modeAuxiliaire?: true;
  // Ignore la DEF COUP PAR COUP, à partir d'un rang que l'utilisateur choisit
  // — les six sorts des Blade Dancers, curés par identifiant
  // (`IGNORE_DEF_A_PARTIR_DU_COUP_PAR_ID`). Distinct d'`ignoreDef` (tout ou
  // rien, alors FAUX pour ces sorts) et d'`ignoreDefSelonVit` (une fraction) :
  // chaque coup ignore 0 ou 100 % de la DEF selon son rang. Le rang retenu se
  // lit par `resolvedPremierCoupIgnoreDef` (`DamageSetup.premierCoupIgnoreDefParSort`).
  // Donnée pure : traverse le Worker et `RealDamageContext` avec le profil.
  ignoreDefAPartirDuCoup?: IgnoreDefAPartirDuCoupProfile;
  // Chaque coup ignore la DEF s'il est coché (`DamageSetup.
  // coupsIgnorantDefParSort`), aucun par défaut (Fei, `IGNORE_DEF_PAR_COUP_CHOISI_PAR_ID`).
  ignoreDefParCoupChoisi?: true;
  // Dégâts bruts par coup selon les effets nocifs de la cible (Havoc, Bullet
  // Assassination ; Start of Pain de Kiki et Nano Vision d'Amber, posés sur
  // chaque sort du monstre par `monsterDamageSkills`). Voir `BrutParEffetCibleProfile`.
  brutParEffetCible?: BrutParEffetCibleProfile;
  // Somme des « Damage +X% » des améliorations de compétence, en points de
  // pourcentage — la compétence est supposée MAXÉE, comme partout ailleurs
  // dans l'app (voir `paliersRechargement`, même parti pris).
  skillupDamagePct: number;
  // +`pct` % de dégâts par effet présent sur la CIBLE au moment de
  // l'attaque — Julie (« Thousand Shots »)/Melissa (« Massacre Dance »).
  // `source` distingue CE QUI compte : `'buffs'` (Julie/Covenant — le texte
  // ne parle que d'effets bénéfiques), `'buffsEtDebuffs'` (Melissa/Brandia —
  // « beneficial AND/OR harmful », un SEUL compte combiné), `'debuffs'`
  // (aucun sort ACTIF connu à ce jour, mais le modificateur MONSTRE-WIDE
  // équivalent — Backup Code, voir plus bas — en a besoin ; généralisation
  // ajoutée pour ce cas, `inclutDebuffs: boolean` d'origine ne pouvait pas
  // exprimer « débuffs SEULS »). Curé
  // (`BONUS_PAR_EFFET_CIBLE_CONNUS`) : le TEXTE dit « per beneficial/harmful
  // effect », jamais un chiffre déductible d'ailleurs, et l'app ne simule
  // aucun effet réel sur l'adversaire — `DamageSetup.effetsCibleCount` porte
  // le compte saisi par l'utilisateur, même famille que
  // `coupsPersonnalises`/`stackPersonnalise` (0 par défaut, jamais deviné).
  bonusParEffetCible?: BonusParEffetProfile;
  // Même famille, mais effets présents sur l'ATTAQUANT. Les buffs et les
  // débuffs ont deux compteurs séparés dans `DamageSetup`. Les interrupteurs
  // ATQ/DEF/VIT comptent chacun un buff connu ; les autres buffs sont saisis.
  bonusParEffetPropre?: { pct: number; source: 'buffs' | 'debuffs' };
  // Conditions entièrement déductibles du contexte saisi. Les états que
  // l'app ne connaît pas restent dans `bonusConditionnelPropre` (bouton).
  conditionsCombat?: ConditionCombatProfile[];
  // Points propres à CE sort, distincts des bonus monstre-wide.
  critRatePoints?: number;
  critDamagePoints?: number;
  // Stack propre à CE sort (Bella S4, Altaïr/Frederic S3).
  bonusStackPropre?: {
    triggerMax: number;
    triggerStep: number;
    ratio: number;
    pctMax: number;
    label: string;
    aide: string;
    suffix: string;
    critiqueGarantiAuMax?: boolean;
  };
  // Débuffs que ce sort multi-coups peut poser entre ses coups. Leur réussite
  // n'est jamais supposée : `DamageSetup.scenariosEffetsEntreCoups` doit
  // l'activer et choisir l'instant de chaque pose.
  effetsEntreCoups?: EffetEntreCoupsProfile[];
  // Bonus à bouton comme `BONUS_DEGATS_CONDITIONNEL_CONNUS`, mais restreint
  // à CE SORT plutôt qu'au TOTAL — Emergency Drive (Cynthia/Arcane Weapon) :
  // « deal 70% increased damage » UNIQUEMENT « While in the mechanical frame
  // state », un état qui force l'usage de [Rending Claw] (le sort qui porte
  // ce champ) — appliquer le bonus au TOTAL quel que soit le sort choisi
  // aurait été faux dès qu'un autre sort est sélectionné. Stockage : même
  // Record que `passifsOffensifs` (clé = `skillCom2usId` DE CE SORT, pas
  // d'un passif à part).
  //
  // ⚠️ Blessing of Curse (par débuff sur les alliés, soi compris), Backup Code (par effet sur la
  // cible, débuffs seuls) et les quatre autres candidats initialement prévus
  // ici (Spear of Tenacity, Martial Arts Specialist, Sickle Blade/Sand
  // Blade, Calculated Sacrifice) ont TOUS `passif: true` avec `formule: ""`
  // dans les données réelles — CE fichier ne construit un `SkillDamageProfile`
  // QUE pour un sort actif à formule (`skillDamageProfile` retourne `null`
  // dès `c.passif`, voir plus bas) : une entrée keyée sur leur nom ici
  // n'aurait jamais été lue. Déplacés en modificateurs MONSTRE-WIDE (comme
  // `BONUS_DEGATS_CONDITIONNEL_CONNUS`/`BONUS_DEGATS_SELON_VIT_CONNUS`),
  // détectés par un scan des PASSIFS et appliqués via le paramètre
  // `monsterWide` de `computeSkillDamageDetail`/`computeTotalDamage` — voir
  // plus bas dans ce fichier.
  bonusConditionnelPropre?: { pct: number; condition: string };
  // Ajoute `coeffParPoint × {variable} × compteur` au MULTIPLICATEUR déjà
  // évalué de la formule — Crawler/Frankenstein (« Rage Charge (Passive) »
  // sur « Hammer Punch » S1) : « Your damage is increased according to the
  // number of attacks you have received. » Curé (`BONUS_COEFFICIENT_PAR_
  // COMPTEUR_CONNUS`), pas un pourcentage MULTIPLICATIF comme
  // `bonusParEffetCible` : le texte du jeu confirmé donne un terme ADDITIF
  // à la formule elle-même (`2,04×DEF` devient `2,04×DEF + N×0,20×DEF`),
  // jamais une réécriture de `formule` (interdit, voir plus haut) —
  // recalculé à partir de la même variable déjà évaluée dans `valeurs`.
  // `DamageSetup.compteurPersonnalise` porte le compte SAISI (0 par
  // défaut, aucun état de combat simulé).
  bonusCoefficientParCompteur?: { coeffParPoint: number; variable: DamageVariable; label: string };
  // Présent = les coups de ce sort n'ont pas tous la même formule ni la même
  // portée (Blade Surge) : la séquence curée, groupe par groupe, dans l'ordre
  // où les coups tombent (`SEQUENCES_DE_COUPS_PAR_ID_CONNUS`). Le calcul passe
  // alors CHAQUE groupe par le chemin ordinaire, avec sa formule et sa portée,
  // pour la cible choisie (`cibleDegatsRetenue`) ; `formule`, `hits`, `aoe` et
  // `noeud` gardent la donnée SWARFARM (celle que vérifie l'empreinte de la
  // séquence, qui ne décrit pas toujours le seul premier groupe) mais ne
  // servent plus au calcul de ce sort. Donnée pure : le profil traverse le
  // Worker de résolution.
  sequenceDeCoups?: GroupeDeCoups[];
  variables: DamageVariable[];
  noeud: Noeud;
}

// « Deals increased damage per positive effect on target monster »/
// « per debuff on the target » — un pourcentage de dégâts par effet PRÉSENT
// sur la cible (pas un état simulé, saisi par l'utilisateur). Les chiffres
// Julie/Melissa sont directement dans les données SWARFARM (`quantite` des
// effets `Buff Bonus Damage`/`Debuff Bonus Damage`), pas seulement dans la
// prose libre — vérifiés avant d'être curés ici.
const BONUS_PAR_EFFET_CIBLE_CONNUS: Record<string, BonusParEffetProfile> = {
  'Thousand Shots': { pct: 50, source: 'buffs' }, // Julie, Pierrette — « for each beneficial effect »
  'Massacre Dance': { pct: 10, source: 'buffsEtDebuffs' }, // Melissa, Chakram Dancer — « beneficial AND harmful »
  // « Removes all beneficial effects granted on the enemy target with a
  // 70% chance, and deals damage that increases according [to] the number
  // of beneficial effects removed. » `quantite: 0` dans les données
  // SWARFARM (contrairement à Julie/Melissa) — la valeur ne vient donc pas
  // de la donnée. Confirmé par l'utilisateur : « chaque buff sur
  // l'ennemi rajoute 100% au ratio du sort » — comme Julie, BUFFS
  // uniquement (le texte du jeu ne parle que de « beneficial effects »).
  // ⚠️ Le compteur saisi représente les effets RETIRÉS (70 % de chance
  // chacun), pas nécessairement tous ceux présents — à l'utilisateur de
  // renseigner le nombre RÉELLEMENT retiré, l'app ne simule pas ce tirage.
  'Suppressive Fire': { pct: 100, source: 'buffs' }, // Covenant, Sniper Mk.I
  // Brandia (« augmente ses dégâts selon le nombre d'effets néfastes sur
  // l'ennemi ») porte le flag « Debuff Bonus Damage », hors des flags
  // « Increase Damage »/« Increase Critical Damage »/« Buff Bonus Damage »
  // du catalogue. « The inflicted
  // damage is increased by 40% for each harmful effect OR beneficial effect
  // of the enemy. » `quantite: 40` confirmé en données — BUFFS ET DEBUFFS
  // comptés ensemble comme Melissa, PAS « débuffs seuls » (le texte réel du
  // jeu compte les deux).
  // ⚠️ ~24 AUTRES sorts/passifs portent ce même flag « Debuff Bonus Damage » :
  // PAS implémentés à l'aveugle (catalogue séparé).
  'Touch of Mercy': { pct: 40, source: 'buffsEtDebuffs' }, // Brandia
  // Audit exhaustif — bonus propres au sort, noms exacts du
  // corpus. Les clauses binaires réutilisent le même compteur avec
  // `maxCount: 1`; Akhamamir garde son exception à exactement un débuff.
  Scar: { pct: 50, source: 'debuffs' },
  'Magic Arrow': { pct: 15, source: 'debuffs' },
  'Fire Bolt': { pct: 10, source: 'debuffs' },
  'Aim Head': { pct: 15, source: 'debuffs' },
  'Poisonous Whirlwind': { pct: 30, source: 'debuffs' },
  'Death Blow': { pct: 25, source: 'debuffs' },
  'Water Dragon Attack': { pct: 15, source: 'debuffs' },
  Shinryuken: { pct: 15, source: 'debuffs' },
  'Shadow Blade': { pct: 15, source: 'debuffs' },
  'Burning Swing': { pct: 15, source: 'debuffs' },
  'Panda Supremacy': { pct: 20, source: 'debuffs' },
  'Full Burst': { pct: 10, source: 'debuffs' },
  'Magic Power Burst': { pct: 20, source: 'debuffs' },
  'Arcane Burst': { pct: 15, source: 'debuffs' },
  'Dragonfire Blast': { pct: 15, source: 'debuffs' },
  'Tempest Demon God Fist': { pct: 15, source: 'debuffs' },
  'Sweet Talk': { pct: 50, source: 'debuffs', maxCount: 1 },
  'Light Slash': { pct: 25, source: 'debuffs', maxCount: 1 },
  'Dark Slash': { pct: 25, source: 'debuffs', maxCount: 1 },
  Gouge: { pct: 50, source: 'debuffs', maxCount: 1 },
  'Rain of Stones': { pct: 50, source: 'debuffs', maxCount: 1 },
  '1080º Spinning Kick': { pct: 50, source: 'debuffs', maxCount: 1 },
  'Power Charge': { pct: 15, source: 'debuffs' },
  'Flying Strike': { pct: 15, source: 'debuffs' },
};

// Certains noms ci-dessus ne sont PAS des discriminants fiables : une autre
// compétence du corpus porte le même nom avec une mécanique différente.
// Ces entrées restent donc attachées à l'identifiant Com2us exact du sort.
const BONUS_PAR_EFFET_CIBLE_PAR_ID_CONNUS: Record<number, BonusParEffetProfile> = {
  // Lecteurs codés à la demande de l'utilisateur (2026-11-02), la prose de
  // chaque sort citée.
  // Yoga Sunburst (DHALSIM vent) et Chemical Gas Spray (Jarrett) : « The damage
  // increases by 50% per Continuous Damage granted on the enemy » (note « Continuous
  // Damage debuff only »).
  14213: { pct: 50, source: 'degatsContinus' }, // DHALSIM vent
  14728: { pct: 50, source: 'degatsContinus' }, // Jarrett
  // Fatal Mortar Bullet (Scarlett) : « attacks all enemies to inflict damage that
  // increases by 25% for every beneficial effect or harmful effect granted on the
  // enemy » — la phase de zone seule (groupe `horsLecteurs` avant elle).
  13312: { pct: 25, source: 'buffsEtDebuffs' },
  // Critical Link (Savannah, Narsha) : « the rider's attack inflicts damage that
  // increases by 15% for each harmful effect granted on the target » — le coup du
  // cavalier seul (séquence curée).
  13608: { pct: 15, source: 'debuffs' }, // Savannah
  13609: { pct: 15, source: 'debuffs' }, // Narsha
  2060: { pct: 20, source: 'debuffs' }, // Kro 2A — Team Up
  10013: { pct: 30, source: 'debuffs', exactementUnPct: 50 }, // Akhamamir 2A — Mach Crush
  2561: { pct: 15, source: 'debuffs' }, // Kahn 2A — Pursuit
  1556: { pct: 30, source: 'debuffs' }, // Tarq 2A — Ambush
  // (2075, 2576 et 1571, même prose, ne sont portés que par des formes de boss
  // non obtenables — Inugami 2A `47405`, Griffon 2A `47701`, Tarq `610101` :
  // hors curation.)
};

const BONUS_PAR_EFFET_PROPRE_CONNUS: Record<string, { pct: number; source: 'buffs' | 'debuffs' }> = {
  'Hero Strike': { pct: 5, source: 'buffs' },
  'Strike of Fighter': { pct: 5, source: 'buffs' },
  'Power Charge': { pct: 15, source: 'buffs' },
  'Flying Strike': { pct: 15, source: 'buffs' },
};

const CONDITIONS_COMBAT_CONNUS: Record<string, ConditionCombatProfile[]> = {
  // ── Un coup en plus qui ne dépend que d'une
  // CONDITION se règle par un interrupteur, éteint par défaut = le minimum
  // (`hits`) ; les bornes restent celles de `COUPS_VARIABLES_CONNUS`.
  // Chaque entrée cite la prose de la fiche.
  // « If the target is not suffering any harmful effects, 1 additional attack
  // is added » — Tractor, Bulldozer, Crane, Driller, Crawler.
  'Hammer Punch': [{ type: 'manuel', libelle: 'La cible ne porte aucun effet nocif', coupsEnPlus: 1 }],
  // « Deals additional damage 2 more times to targets with harmful effects » ;
  // `coups: 1`. Nom unique (21911) ; le Whirlpool de Tanjiro est par identifiant.
  'Water Dragon Surge': [{ type: 'debuffCiblePresent', coupsEnPlus: 2 }],
  // « Rapidly fires 2 shots, and may fire an additional shot by chance » : la
  // probabilité n'est jamais tirée, un interrupteur inclut ou exclut le tir
  // (valeurs-de-jeu-curees.md, « Attaques supplémentaires conditionnelles »).
  Strafe: [{ type: 'manuel', libelle: 'Le tir en plus part', coupsEnPlus: 1 }],
  // « Attacks all enemies 2 to 3 times » : même règle, le coup en plus par chance.
  "God's Weapon": [{ type: 'manuel', libelle: 'Le coup en plus part', coupsEnPlus: 1 }],
  // « you attack the enemy one more time if your Attack Power is higher than the
  // enemy target » : ATQ du build > ATQ adverse (`enemyAtk`), STRICT — la même
  // condition que Theonia (`atkCibleSousAtkPropre`, ratio 1), aucun réglage neuf.
  'Brutal Fists': [{ type: 'atkCibleSousAtkPropre', ratio: 1, coupsEnPlus: 1 }],
  Airbender: [{ type: 'aucunBuffCible', pct: 30 }],
  'Magic Surge': [{ type: 'aucunBuffCible', pct: 30 }],
  'Power Surge': [{ type: 'manuel', libelle: 'tu n’as aucun effet néfaste à transférer', pct: 15 }],
  'Raptor Combo': [{ type: 'buffCiblePresent', pct: 50 }],
  'Flying Kick Combo': [{ type: 'buffCiblePresent', pct: 50 }],
  'Chow Down': [{ type: 'pvCibleMax', seuilPct: 30, pct: 100 }],
  'Deadly Dance': [{ type: 'pvCibleMax', seuilPct: 50, pct: 50 }],
  'Fire Strike': [{ type: 'elementCible', element: 'wind', pct: 100, critiqueGaranti: true }],
  'Flame Strike': [{ type: 'elementCible', element: 'wind', pct: 100, critiqueGaranti: true }],
  'Storm of Midnight': [{ type: 'aucunBuffCible', critiqueGaranti: true }],
  'Light Slash': [{ type: 'elementCible', element: 'dark', pct: 30 }],
  'Dark Slash': [{ type: 'elementCible', element: 'light', pct: 30 }],
};

const CONDITIONS_COMBAT_PAR_ID_CONNUS: Record<number, ConditionCombatProfile[]> = {
  // Whirlpool (Tanjiro Kamado, 21311) : « Deals additional damage 2 more times
  // to targets with harmful effects ». Par identifiant : le Whirlpool de Seal 2A
  // (3463) n'a aucun coup en plus (voir `COUPS_VARIABLES_PAR_ID_CONNUS`).
  21311: [{ type: 'debuffCiblePresent', coupsEnPlus: 2 }],
  // Pound (Driller, 11664) : « 2 additional attacks are added if the enemy's HP
  // condition is worse than yours or if the target is suffering a harmful effect ».
  // Les deux clauses se règlent ensemble : jamais devinées à partir des PV.
  11664: [{ type: 'manuel', libelle: 'L’état des PV de la cible est pire que le tien, ou elle porte un effet nocif', coupsEnPlus: 2 }],
  // Stormfist (Mayasura, 18306) : +1 coup par tranche de 60 % de l'ATQ de base
  // contenue dans l'ATQ de combat, 3 coups en plus au plus (6 coups à 280 % de
  // la base) — valeur de l'utilisateur du 2026-10-04.
  18306: [{ type: 'atkParTranche', tranchePct: 60, coupsEnPlus: 3 }],
  // Varuna (18307) et Danu (18309) : même prose, même règle (utilisateur,
  // 2026-10-04) ; la tranche se compte sur l'ATQ de base
  // DE CHAQUE MONSTRE (`StatRow.base` de son propre build), jamais une valeur
  // commune. Une entrée par identifiant, comme 18306.
  18307: [{ type: 'atkParTranche', tranchePct: 60, coupsEnPlus: 3 }],
  18309: [{ type: 'atkParTranche', tranchePct: 60, coupsEnPlus: 3 }],
  2759: [{ type: 'aucunBuffCible', pct: 50 }], // Eludain — le Flash Pierce 2709 n'a pas cette clause
  5812: [{ type: 'pvCibleSuperieursPvPropre', ratio: 2, pct: 50 }], // Ceres — Last Shot
  17413: [{ type: 'atkCibleSousAtkPropre', ratio: 1, pct: 30 }], // Kassandra vent
  17913: [{ type: 'atkCibleSousAtkPropre', ratio: 1, pct: 30 }], // Eleni vent
  // Summary Justice (Theonia, Justice) : « For enemies with Attack Power lower
  // than yours, the damage dealt increases by 100% » — borne STRICTE, valeur
  // de la donnée (`Increase Damage` 100, `note` « For enemies with Attack
  // Power lower than yours »), ATQ ennemie saisie (`enemyAtk`). La clause sœur « Attack Speed lower than
  // yours » n'a pas de valeur dans la donnée (`quantite: null`) : NON
  // modélisée, en attente d'un relevé.
  23515: [{ type: 'atkCibleSousAtkPropre', ratio: 1, pct: 100 }], // Theonia
  20112: [{ type: 'aucunPvCibleDetruit', pct: 50 }], // Yuji feu — le critique, lui, est inconditionnel
  20712: [{ type: 'aucunPvCibleDetruit', pct: 50 }], // Rick feu — le critique, lui, est inconditionnel
  // Divergent Fist (Yuji) et Shockwave Fist (Rick), S2 : « the Critical Rate
  // increases to 100% when attacking an enemy with harmful effects ». Le
  // critique du coup 2 après la réduction de DEF posée par le coup 1 passe
  // par le scénario des poses entre les coups (`effetsEntreCoupsDuSort`, note
  // « 1st hit » de la donnée), jamais par défaut.
  20107: [{ type: 'debuffCiblePresent', critiqueGaranti: true }], // Yuji feu
  20108: [{ type: 'debuffCiblePresent', critiqueGaranti: true }], // Yuji vent
  20110: [{ type: 'debuffCiblePresent', critiqueGaranti: true }], // Yuji ténèbres
  20707: [{ type: 'debuffCiblePresent', critiqueGaranti: true }], // Rick feu
  20708: [{ type: 'debuffCiblePresent', critiqueGaranti: true }], // Rick vent
  20710: [{ type: 'debuffCiblePresent', critiqueGaranti: true }], // Rick ténèbres
  7808: [{ type: 'manuel', libelle: 'tes PV actuels sont inférieurs à 30 %', ignoreDefPct: 100 }], // Leo — Torrent
  7810: [{ type: 'manuel', libelle: 'tes PV actuels sont inférieurs à 30 %', ignoreDefPct: 100 }], // Ragdoll — Torrent
  // Bornes inclusives écrites par la prose : « if it is half or lower than
  // your Defense » (Copper ; la `note`, « lower than 50% », est stricte, la
  // prose fait foi), « 60% or less than your Attack Power » (Guard Crush).
  7763: [{ type: 'defCibleSousDefPropre', ratio: 0.5, inclusif: true, ignoreDefPct: 100 }], // Copper 2A
  15907: [{ type: 'defCibleSousAtkPropre', ratio: 0.6, inclusif: true, ignoreDefPct: 100 }],
  15908: [{ type: 'defCibleSousAtkPropre', ratio: 0.6, inclusif: true, ignoreDefPct: 100 }],
  15910: [{ type: 'defCibleSousAtkPropre', ratio: 0.6, inclusif: true, ignoreDefPct: 100 }],
  19215: [{ type: 'debuffCiblePresent', ignoreDefPct: 100 }], // Triss ténèbres
  19615: [{ type: 'debuffCiblePresent', ignoreDefPct: 100 }], // Celestara ténèbres
  5315: [{ type: 'manuel', libelle: 'la cible est endormie', ignoreDefPct: 50 }], // Isael
  2912: [{ type: 'atkCibleSousAtkPropre', ratio: 0.5, inclusif: true, pct: 50, critiqueGaranti: true }], // Zaiross
  9511: [{ type: 'defBreakPresent', critiqueGaranti: true }], // Toma
  4206: [{ type: 'vitPropreSuperieure', critiqueGaranti: true }],
  4208: [{ type: 'vitPropreSuperieure', critiqueGaranti: true }],
  4209: [{ type: 'vitPropreSuperieure', critiqueGaranti: true }],
  6511: [{ type: 'elementCible', element: 'fire', critiqueGaranti: true }], // Liesel
  2215: [{ type: 'manuel', libelle: 'la cible est endormie', critiqueGaranti: true }], // Kamiya
  6258: [{ type: 'pvCibleMax', seuilPct: 30, critiqueGaranti: true }], // Hiva 2A
  // Scénarios explicites : la probabilité est affichée dans la documentation
  // du profil mais n'est jamais convertie en garantie automatique.
  7001: [{ type: 'manuel', libelle: "l'ignore DEF s'est déclenché", ignoreDefPct: 100, chanceBase: 25 }],
  7002: [{ type: 'manuel', libelle: "l'ignore DEF s'est déclenché", ignoreDefPct: 100, chanceBase: 25 }],
  7003: [{ type: 'manuel', libelle: "l'ignore DEF s'est déclenché", ignoreDefPct: 100, chanceBase: 25 }],
  7004: [{ type: 'manuel', libelle: "l'ignore DEF s'est déclenché", ignoreDefPct: 100, chanceBase: 25 }],
  7005: [{ type: 'manuel', libelle: "l'ignore DEF s'est déclenché", ignoreDefPct: 100, chanceBase: 25 }],
  3311: [{ type: 'manuel', libelle: "l'ignore DEF s'est déclenché", ignoreDefPct: 100, chanceBase: 25 }],
  // (8215, Dark Dragon Attack de Fei : l'ignore DEF à 25 % se choisit COUP PAR
  // COUP, `IGNORE_DEF_PAR_COUP_CHOISI_PAR_ID`.)
  6815: [{
    type: 'manuel', libelle: "l'ignore DEF de Shadow Arrow s'est déclenché", ignoreDefPct: 100,
    chanceBase: 30, chanceParBuffPropre: 20, chanceMax: 100,
  }],
  // Sword of Discharge (Katarina) : « The enemy's Defense is ignored when used
  // in invincible state » — tous ses coups ignorent la DEF sous Invincibilité,
  // aucun sinon (utilisateur, 2026-11-02).
  6013: [{ type: 'manuel', libelle: 'Katarina est sous Invincibilité', ignoreDefPct: 100 }],
  // Hairpin: Black Flash (Nobara ténèbres) et Exorcist Shuriken Formation (Aya
  // ténèbres) : « the second hit deals damage that increases by 100% if the
  // target has a harmful effect » — le coup 2 seul (séquence curée, coup 1
  // `horsLecteurs`) ; la Réduction de DEF du coup 1 le déclenche.
  20315: [{ type: 'debuffCiblePresent', pct: 100 }],
  20915: [{ type: 'debuffCiblePresent', pct: 100 }],
};

const BONUS_CONDITIONNEL_AUDIT_CONNUS: Record<string, { pct: number; condition: string }> = {
  'Arrow of Water': { pct: 50, condition: 'la cible est sous un effet d’incapacité' },
  'Steady Shot': { pct: 50, condition: 'la cible est sous un effet d’incapacité' },
  'Strike of Rejection': { pct: 50, condition: 'la cible est endormie' },
  'Phantom Crush': { pct: 30, condition: 'la cible est immunisée à l’étourdissement' },
  Dance: { pct: 50, condition: 'tous tes autres sorts sont en recharge' },
  'Dragon Slash': { pct: 50, condition: 'tous tes autres sorts sont en recharge' },
};

const BONUS_CONDITIONNEL_AUDIT_PAR_ID_CONNUS: Record<number, { pct: number; condition: string }> = {
  2910: { pct: 50, condition: 'la cible est sous un effet d’incapacité' }, // Grogen uniquement
  7752: { pct: 50, condition: 'la cible est immunisée à l’étourdissement' }, // Iron
  // (7767, même prose, n'est porté que par une forme de boss non obtenable,
  // `48102` : hors curation.)
};

const CRIT_RATE_PROPRE_CONNUS: Record<string, number> = {
  'Flash Pierce': 50,
  'Ice Pierce': 50,
};

const CRIT_DAMAGE_PROPRE_PAR_ID_CONNUS: Record<number, number> = {
  2756: 50, // Purian — le Ice Pierce 2706 n'ajoute que du Taux Critique
};

const CRIT_DAMAGE_PROPRE_CONNUS: Record<string, number> = {
  "Devil's Bullet": 50,
  'Dark Bolt': 20,
  Decimate: 150,
  'Fire Wall': 100,
  'Flame Eruption': 100,
};

const BONUS_STACK_PROPRE_CONNUS: Record<string, NonNullable<SkillDamageProfile['bonusStackPropre']>> = {
  'Burst Cannon': {
    triggerMax: 10,
    triggerStep: 1,
    ratio: 10,
    pctMax: 100,
    label: 'Charges de Burst Cannon',
    aide: 'le nombre d’attaques déjà portées sur tes tours avant ce S4',
    suffix: '',
    critiqueGarantiAuMax: true,
  },
  'Hidden Blade': {
    triggerMax: 4,
    triggerStep: 1,
    ratio: 25,
    pctMax: 100,
    label: 'Tours sans utiliser ce sort',
    aide: 'le nombre de tours écoulés sans utiliser ce S3',
    suffix: '',
  },
  'Cross Cutter': {
    triggerMax: 4,
    triggerStep: 1,
    ratio: 25,
    pctMax: 100,
    label: 'Tours sans utiliser ce sort',
    aide: 'le nombre de tours écoulés sans utiliser ce S3',
    suffix: '',
  },
  // Fern et Ruhe, depuis le patch de novembre 2026 : « Increases the damage
  // of [ce sort] by 50%, up to 200%, each time this skill is used ».
  'Zoltraak・Snipe': {
    triggerMax: 4,
    triggerStep: 1,
    ratio: 50,
    pctMax: 200,
    label: 'Utilisations précédentes de ce sort',
    aide: 'le nombre de fois où ce S3 a déjà été utilisé dans le combat',
    suffix: '',
  },
  'Mana Particle Cannon・Snipe': {
    triggerMax: 4,
    triggerStep: 1,
    ratio: 50,
    pctMax: 200,
    label: 'Utilisations précédentes de ce sort',
    aide: 'le nombre de fois où ce S3 a déjà été utilisé dans le combat',
    suffix: '',
  },
};

// ── Effets néfastes posés ENTRE les coups d'un sort ─────────────────────────
// Règle DÉRIVÉE de la donnée de chaque identifiant, plus une table
// d'exceptions lues dans la prose (`EFFETS_ENTRE_COUPS_EXCEPTIONS_PAR_ID`).
// Jamais par nom : « Blackout Kick » compte quinze homonymes au texte
// différent, et Chain Attack 6106 (Mina) ne pose rien quand 6158 (Naomi)
// pose une Marque — chaque identifiant lit SA donnée.
//
// Règle (`effetsEntreCoupsDuSort`) : un sort ACTIF calculé, à plusieurs coups
// (au moins deux, plage de coups et groupes d'une séquence curée comptés),
// propose chaque effet néfaste de sa donnée posé sur l'ennemi (`type:
// 'Debuff'`, `surSoi: false`), plus ceux qu'un passif du monstre pose à
// chaque attaque (`EFFETS_ENTRE_COUPS_PAR_PASSIF_PAR_ID`) :
// - toujours la Réduction de DEF (`Decrease DEF`) et la Marque (`Brand`), qui
//   changent la DEF ou les dégâts subis des coups suivants ;
// - un autre effet seulement quand il change un chiffre (`LecteursDeLaCible`) :
//   compte ou présence des effets nocifs LU par le sort (bonus par effet nocif,
//   condition « la cible porte un effet nocif », dégâts bruts par effet) ou
//   par le monstre (passif ou modificateur monstre-wide, `monsterDamageSkills`)
//   — `tous` ; compte des seuls dégâts continus — `dot` ; VIT de la cible lue
//   coup par coup, pour un ralentissement — `vit` ; interrupteur du sort qu'il
//   allume (`allumeLeBouton`). Sans lecteur, il n'est pas proposé. Un effet du
//   dernier coup ne l'est que pour l'attaque enchaînée (`pourLaSuite`).
// Coups qui posent : le rang que la `note` de l'effet nomme (`RANGS_PAR_NOTE`),
// sinon celui que la prose donne (exceptions), sinon CHAQUE coup — règle de
// l'utilisateur : une prose qui ne précise pas le coup pose à chacun, et le
// joueur choisit après lequel la pose réussit. Un effet posé au seul DERNIER
// coup ne change rien au sort : il n'est pas proposé.
//
// Rien n'est jamais supposé posé : sans scénario actif (`DamageSetup.
// scenariosEffetsEntreCoups`), le total ne change pas.
//
// Liste des sorts couverts, sort par sort : docs/02-app/degats-reels/
// inventaire-effets-entre-coups.md, figée par `testInventaireEffetsEntreCoups`.

// Ce qu'une pose de l'effet SWARFARM fait dans le calcul. ⚠️ Toute la liste
// des effets `type: 'Debuff'` du corpus, pour qu'un effet ne soit jamais
// perdu faute de libellé (`testEffetsPosablesConnus`). Seuls la Réduction de
// DEF et la Marque changent l'état de combat (`effetCombat`) ; les autres ne
// comptent que comme un effet nocif de plus. Cumulables : les dégâts continus
// (chaque pose en ajoute un). Bombe, Sceau et les autres restent non cumulables :
// non établi, et aucun sort qui en pose n'a de lecteur du compte à ce jour.
const EFFETS_POSABLES_PAR_NOM: Readonly<Record<string, Omit<EffetEntreCoupsProfile, 'coups' | 'nombre' | 'precision'>>> = {
  'Decrease DEF': { id: 'decrease-def', label: 'Réduction de DEF', cumulable: false, effetCombat: 'defBreak' },
  Brand: { id: 'brand', label: 'Marque', cumulable: false, effetCombat: 'brand' },
  'Continuous DMG': { id: 'continuous-damage', label: 'Dégâts continus', cumulable: true },
  Stun: { id: 'stun', label: 'Étourdissement', cumulable: false },
  Freeze: { id: 'freeze', label: 'Gel', cumulable: false },
  Sleep: { id: 'sleep', label: 'Sommeil', cumulable: false },
  'Decrease ATK': { id: 'decrease-atk', label: 'Réduction d’ATQ', cumulable: false },
  'Decrease ATK SPD': { id: 'decrease-spd', label: 'Réduction de VIT', cumulable: false, ralentit: true },
  Unrecoverable: { id: 'unrecoverable', label: 'Irrécupérable', cumulable: false },
  'Increase Glancing Hit Chance': { id: 'increase-glancing', label: 'Chances de coup glancing augmentées', cumulable: false },
  'Beneficial Effects Blocked': { id: 'beneficial-effects-blocked', label: 'Blocage des effets bénéfiques', cumulable: false },
  'Harmful Effect Removal Blocked': { id: 'harmful-effect-removal-blocked', label: 'Blocage du retrait des effets nocifs', cumulable: false },
  Silence: { id: 'silence', label: 'Silence', cumulable: false },
  Provoke: { id: 'provoke', label: 'Provocation', cumulable: false },
  Oblivion: { id: 'oblivion', label: 'Oubli', cumulable: false },
  Unrevivable: { id: 'unrevivable', label: 'Résurrection impossible', cumulable: false },
  Irresistible: { id: 'irresistible', label: 'Irrésistible', cumulable: false },
  Suppression: { id: 'suppression', label: 'Suppression', cumulable: false },
  Seal: { id: 'seal', label: 'Sceau', cumulable: false },
  'Scroll Seal': { id: 'scroll-seal', label: 'Sceau du parchemin', cumulable: false },
  Bomb: { id: 'bomb', label: 'Bombe', cumulable: false },
  Mark: { id: 'mark', label: 'Marque de la cible', cumulable: false },
  'Curse of Death': { id: 'curse-of-death', label: 'Malédiction de mort', cumulable: false },
  'Demon Bag': { id: 'demon-bag', label: 'Sac du démon', cumulable: false },
};

// Le coup qu'une `note` d'effet désigne, chaîne EXACTE de la donnée (jamais
// une expression régulière) ; `'dernier'` = le dernier coup, qui ne change rien
// au sort. Une note absente d'ici et de `PRECISION_PAR_NOTE` sur un effet
// proposé fait échouer `testInventaireEffetsEntreCoups` : à lire, puis classer.
const RANGS_PAR_NOTE: Readonly<Record<string, readonly number[] | 'dernier'>> = {
  '1st hit': [1],
  'First hit': [1],
  'First hit only': [1],
  'First attack': [1],
  'First attack only': [1],
  'The first attack': [1],
  '2nd hit': [2],
  'Second hit': [2],
  'Second hit only': [2],
  'The second attack': [2],
  '3rd hit': [3],
  '2nd and 3rd hit': [2, 3],
  'First 3 hits': [1, 2, 3],
  '4th hit only': [4],
  // PPK Combo / Chain Combo Attack : « the 5th hit removes 1 beneficial effect
  // … and decreases Defense for 1 turn each ». La condition de la note n'est
  // pas dans la prose, qui fait foi : le rang seul.
  '5th hit if removed buff': [5],
  'Only first hit': [1],
  '6th hit': [6],
  'Last hit': 'dernier',
  'Final hit': 'dernier',
};

// Une `note` qui pose une CONDITION, pas un rang : affichée à côté du libellé.
const PRECISION_PAR_NOTE: Readonly<Record<string, PrecisionPose>> = {
  '1 per buff removed': { cle: 'unParEffetConverti' },
  // Note de tirage (`NOTES_DE_TIRAGE`) : un seul des effets ainsi notés par coup.
  'one random per hit': { cle: 'unSeulAuHasard' },
  'When used during the Thunderer state': { cle: 'etatThunderer' },
  'If enemies have received more damage than allies': { cle: 'ennemisPlusTouches' },
  'If allies have received more damage than enemies': { cle: 'alliesPlusTouches' },
};

// Notes dont les effets forment un tirage : un seul d'entre eux par coup. Un
// effet tiré au hasard (Virus), ou les deux branches d'une condition (Divine
// Judgment d'Arella : « each hit decreases their Defense … Otherwise, each hit
// leaves a Branding effect ») : un coup pose l'une OU l'autre. ⚠️ Un tirage
// exclut deux EFFETS au même coup : juste tant que chaque branche n'a qu'un
// effet proposé (la Réduction de DEF, la Marque ; la Réduction de VIT et le
// Silence, sans lecteur chez Arella, ne le sont pas). Le test le garde.
const NOTES_DE_TIRAGE: ReadonlySet<string> = new Set([
  'one random per hit',
  'If enemies have received more damage than allies',
  'If allies have received more damage than enemies',
]);

interface ExceptionEffetsEntreCoups {
  // Rangs lus dans la PROSE (la donnée n'a pas de note), par identifiant d'effet.
  coups?: Readonly<Record<string, readonly number[]>>;
  // Identifiants d'effet que la prose dément ou qui ne peuvent rien changer.
  retirer?: readonly string[];
  // Effets que seule la prose porte : nom d'effet SWARFARM, rangs.
  ajouter?: readonly { effet: string; coups?: readonly number[] }[];
  // Condition que seule la prose écrit, par identifiant d'effet.
  precision?: Readonly<Record<string, readonly PrecisionPose[]>>;
  // Effets qui allument l'interrupteur propre au sort pour les coups suivants
  // (`EffetEntreCoupsProfile.allumeLeBoutonDuSort`) : proposés même sans
  // lecteur du compte des effets nocifs.
  allumeLeBouton?: readonly string[];
  // Effets dont le joueur saisit le nombre posé (`EffetEntreCoupsProfile.nombreChoisi`).
  nombreChoisi?: readonly string[];
  // Effets posés au DERNIER coup, proposés quand même : ils valent pour
  // l'attaque que le sort enchaîne (`EffetEntreCoupsProfile.pourLaSuite`).
  pourLaSuite?: readonly string[];
  // Effets d'un tirage que seule la prose dit (un effet par coup, au hasard) :
  // le tirage du sort (`EffetEntreCoupsProfile.tirage`).
  tirage?: readonly string[];
}

// Exceptions à la règle, chacune avec la prose qui la fonde. ⚠️ Rôle : corriger
// la donnée d'UN identifiant, jamais compléter la règle (un effet de la donnée
// est déjà pris sans entrée ici).
const EFFETS_ENTRE_COUPS_EXCEPTIONS_PAR_ID: Readonly<Record<number, ExceptionEffetsEntreCoups>> = {
  // Shoryuken (RYU) et Iron Uppercut (Striker) : « Uses an uppercut to inflict
  // damage and leaves a Branding effect for 2 turns. [Hadoken] (ou [Mach Punch])
  // will be activated in succession » — la Marque est posée (ou non) AVANT que le
  // S1 enchaîné frappe : interrupteur « Marque posée » (utilisateur, 2026-10-03,
  // valeurs-de-jeu-curees.md, « Marque de la S2, puis S1 enchaîné »).
  13907: { pourLaSuite: ['brand'], precision: { brand: [{ cle: 'pourEnchaine', sort: 'Hadoken' }] } }, // RYU feu
  13908: { pourLaSuite: ['brand'], precision: { brand: [{ cle: 'pourEnchaine', sort: 'Hadoken' }] } }, // RYU vent
  13910: { pourLaSuite: ['brand'], precision: { brand: [{ cle: 'pourEnchaine', sort: 'Hadoken' }] } }, // RYU ténèbres
  14407: { pourLaSuite: ['brand'], precision: { brand: [{ cle: 'pourEnchaine', sort: 'Mach Punch' }] } }, // Douglas
  14408: { pourLaSuite: ['brand'], precision: { brand: [{ cle: 'pourEnchaine', sort: 'Mach Punch' }] } }, // Kashmir
  14410: { pourLaSuite: ['brand'], precision: { brand: [{ cle: 'pourEnchaine', sort: 'Mach Punch' }] } }, // Vancliffe
  // Critical Link (Savannah, Narsha) : « The beast's attack changes all
  // beneficial effects granted on the target to Continuous Damage » (note « 1
  // per buff removed ») — au coup 1, autant de dégâts continus que d'effets
  // bénéfiques convertis, que le joueur saisit ; le coup du cavalier les compte.
  13608: { coups: { 'continuous-damage': [1] }, nombreChoisi: ['continuous-damage'] }, // Savannah
  13609: { coups: { 'continuous-damage': [1] }, nombreChoisi: ['continuous-damage'] }, // Narsha
  // Arrow of Water (Sharron) et Dark Storm (Grogen) : « each having a 25% chance
  // to stun the enemy. The damage increases by 50% if the target is under
  // inability effects » — l'Étourdissement d'un coup allume le +50 %
  // (`BONUS_CONDITIONNEL_AUDIT_*`, interrupteur du sort) des coups suivants.
  6811: { allumeLeBouton: ['stun'], precision: { stun: [{ cle: 'allumeIncapacite' }] } }, // Arrow of Water — Sharron
  2910: { allumeLeBouton: ['stun'], precision: { stun: [{ cle: 'allumeIncapacite' }] } }, // Dark Storm — Grogen
  // Undefeated Warrior (Kuna, séquence) : « You sequentially attack all enemies
  // and decrease their Defense » — la Réduction de DEF est posée par la phase
  // de zone, la dernière : rien entre les coups.
  9515: { retirer: ['decrease-def'] },
  // Ghost Appearance (Smokey, Misty) : « Each hit has a 50% chance to cast one
  // random effect among weaken the Defense, weaken the Attack Power or disturb
  // recovery », comme Virus — la note qui le dit manque.
  11507: { precision: { 'decrease-def': [{ cle: 'unSeulAuHasard' }] }, tirage: ['decrease-def'] },
  11509: { precision: { 'decrease-def': [{ cle: 'unSeulAuHasard' }] }, tirage: ['decrease-def'] },
  // Roll Dice (Reno, Ludo, Morris, Tablo, Monte) : « grants an effect according
  // to each number you get … 5: Decrease DEF » — un dé par coup.
  12101: { precision: { 'decrease-def': [{ cle: 'surUnCinq' }] }, tirage: ['decrease-def'] },
  12102: { precision: { 'decrease-def': [{ cle: 'surUnCinq' }] }, tirage: ['decrease-def'] },
  12103: { precision: { 'decrease-def': [{ cle: 'surUnCinq' }] }, tirage: ['decrease-def'] },
  12104: { precision: { 'decrease-def': [{ cle: 'surUnCinq' }] }, tirage: ['decrease-def'] },
  12105: { precision: { 'decrease-def': [{ cle: 'surUnCinq' }] }, tirage: ['decrease-def'] },
  // Fatal Mortar Bullet (Scarlett, séquence) : « Attacks the enemy with a cannon
  // gun and weakens the Defense and leaves a Branding effect … Afterwards,
  // attacks all enemies » — Réduction de DEF et Marque au coup 1, comme la note
  // « Only first hit » de la Marque (le calcul est le même, le libellé le dit).
  13312: { coups: { 'decrease-def': [1] } },
  // Soul Summoning (Rigel, Fuco) : la donnée porte `Decrease DEF`, la prose dit
  // « Each attack has a 40% chance to decrease the enemy's Attack Speed » — la
  // prose fait foi : aucune Réduction de DEF.
  7501: { retirer: ['decrease-def'], ajouter: [{ effet: 'Decrease ATK SPD' }] },
  7503: { retirer: ['decrease-def'], ajouter: [{ effet: 'Decrease ATK SPD' }] },
  // Crushed Hopes (Cichlid) : « the second attack decreases the Defense for
  // 2 turns with an 80% chance » (coup 2, sans note).
  10413: { coups: { 'decrease-def': [2] } },
  // Fast Link (Barbara, Masha, Xiana) : « The beast's attack decreases the
  // enemy's Defense for 1 turn » ; la bête attaque en premier, au coup 1, et la
  // réduction ne vaut que pour le coup 2 (utilisateur, 2026-11-02).
  13606: { coups: { 'decrease-def': [1] } }, // Barbara
  13607: { coups: { 'decrease-def': [1] } }, // Masha
  13610: { coups: { 'decrease-def': [1] } }, // Xiana
  // Weakness Shot (Carlos, Dominic, Benedict) : « Attacks the enemy to leave a
  // Branding effect for 2 turns and attacks 3 more times » (coup 1).
  15507: { coups: { brand: [1] } }, // Carlos
  15508: { coups: { brand: [1] } }, // Dominic
  15509: { coups: { brand: [1] } }, // Benedict
  // Axe Technique of the Mercenary Queen (Solveig, Berghild) : la donnée n'a
  // pas l'effet `Brand`, la prose le pose au coup 1 : « The first attack leaves
  // a Branding effect for 1 turn with a 100% chance and stuns for 1 turn ».
  18007: { ajouter: [{ effet: 'Brand', coups: [1] }], coups: { stun: [1] } }, // Solveig
  18009: { ajouter: [{ effet: 'Brand', coups: [1] }], coups: { stun: [1] } }, // Berghild
  // Wild Bolt (Vendhan, Dyeus) : « When used during the Thunderer state, leaves
  // a Branding effect » — la note qui le dit ne figure que sur Chakra (18128).
  18127: { precision: { brand: [{ cle: 'etatThunderer' }] } }, // Vendhan
  18129: { precision: { brand: [{ cle: 'etatThunderer' }] } }, // Dyeus
  // Whirlpool / Water Dragon Surge (Tanjiro, Azure Dragon Swordsman) : « Attacks
  // all enemies to Freeze them for 1 turn. Deals additional damage 2 more
  // times to targets with harmful effects » — le Gel du coup 1 donne les deux
  // coups en plus (`coupsEnPlusActifs`). Les dégâts continus sont posés PAR
  // ces coups en plus, qui n'existent que contre une cible déjà affligée : ils
  // ne changent rien.
  21311: { coups: { freeze: [1] }, retirer: ['continuous-damage'] }, // Tanjiro
  21911: { coups: { freeze: [1] }, retirer: ['continuous-damage'] }, // Azure Dragon Swordsman
};

// Dégâts bruts par effet nocif de la cible, propres à UN sort (valeurs de
// l'utilisateur, 2026-11-02) :
// - Reelseiden・Havoc (Übel feu) et Dimension Slash・Havoc (Irren feu) : « deals
//   fixed damage equal to 5% of its MAX HP for each Continuous Damage granted on
//   the target » — à chaque coup, les dégâts continus déjà posés comptés ;
// - Bullet Assassination (Nina lumière) et Shining Butterfly (Shasha lumière) :
//   « the last hit deals additional damage by 25% of their MAX HP … if the target
//   is granted with a harmful effect » — la présence, au dernier coup seul
//   (séquence curée).
const BRUT_PAR_EFFET_CIBLE_PAR_ID: Readonly<Record<number, Omit<BrutParEffetCibleProfile, 'cle' | 'nom'>>> = {
  25212: { pct: 5, base: 'pvMaxCible', source: 'degatsContinus' },
  25712: { pct: 5, base: 'pvMaxCible', source: 'degatsContinus' },
  22714: { pct: 25, base: 'pvMaxCible', source: 'debuffs', maxCount: 1 },
  23214: { pct: 25, base: 'pvMaxCible', source: 'debuffs', maxCount: 1 },
};

// La même règle portée par un PASSIF, pour CHAQUE coup de chaque sort du
// monstre (`monsterDamageSkills`), le compteur partagé sous la clé du passif :
// - Start of Pain (Kiki) : 4 % des PV max de Kiki par effet nocif de la cible, 8 %
//   au plus (deux effets) ;
// - Nano Vision (Amber) : « deals additional damage by 4% of the target's MAX HP
//   per harmful effect on the enemy target (up to 12%) » (trois effets).
const BRUT_PAR_EFFET_CIBLE_PAR_PASSIF_PAR_ID: Readonly<Record<number, Omit<BrutParEffetCibleProfile, 'cle' | 'nom'>>> = {
  15115: { pct: 4, base: 'pvMaxPropre', source: 'debuffs', maxCount: 2 }, // Kiki
  15911: { pct: 4, base: 'pvMaxCible', source: 'debuffs', maxCount: 3 }, // Amber
};

// La règle brute qu'un passif de la fiche pose sur tous les sorts, ou `null`.
function brutParEffetDesPassifs(detail: DetailMonstre): BrutParEffetCibleProfile | null {
  for (const c of detail.competences) {
    const r = c.passif && c.com2usId != null ? BRUT_PAR_EFFET_CIBLE_PAR_PASSIF_PAR_ID[c.com2usId] : undefined;
    if (r && c.com2usId != null) return { ...r, cle: c.com2usId, nom: c.nom.replace(/\s*\(Passive\)\s*$/i, '') };
  }
  return null;
}

// Passifs qui posent un effet à CHAQUE attaque du monstre : pendant un sort à
// plusieurs coups, l'effet du coup 1 vaut pour les suivants, comme si le sort le
// posait à chaque coup. Lus dans la prose du passif, par identifiant ; nom
// d'effet SWARFARM et condition éventuelle. Un effet qui ne fait que compter
// reste soumis à un lecteur du compte (Unrecoverable de Nano Vision : un sort ou
// un passif du monstre le lit).
// ⚠️ Écartés : Eagle Deception (Bayek ténèbres, 17315) et Eye of the Desert
// (Salah, 17815), dont la bête frappe « a random enemy … when you attack on
// your turn » — ni la cible ni l'instant (avant le coup 2 ?) ne sont dits ;
// Severing Edge et Dimension Shatter (Übel vent, Irren vent) : les coups en plus
// sont ceux du passif, après un sort à un coup.
// `tirage` : le passif tire UN effet au hasard par attaque, parmi ceux de son
// entrée (un seul par coup, `EffetEntreCoupsProfile.tirage`).
interface EffetPoseParUnPassif {
  effet: string;
  precision?: readonly PrecisionPose[];
  tirage?: true;
}
const EFFETS_ENTRE_COUPS_PAR_PASSIF_PAR_ID: Readonly<Record<number, readonly EffetPoseParUnPassif[]>> = {
  // Chaser (Loren) : « weakens the enemy's defense for 1 turn with a 75% chance » avec chaque attaque.
  10134: [{ effet: 'Decrease DEF', precision: [{ cle: 'parPassif', passif: 'Chaser' }] }],
  // Feast of Blood (Cadiz) : « Leaves a Branding Effect for 2 turns when you attack ».
  6515: [{ effet: 'Brand', precision: [{ cle: 'parPassif', passif: 'Feast of Blood' }] }],
  // Precision (Shaina) : « Weakens the enemy's Defense for 1 turn with every attack ».
  12612: [{ effet: 'Decrease DEF', precision: [{ cle: 'parPassif', passif: 'Precision' }] }],
  // Contaminated Blood (Jultan) : « inflicts Continuous Damage for 1 turn with a
  // 50% chance and decreases the Defense for 1 turn with every attack ».
  5665: [{ effet: 'Decrease DEF', precision: [{ cle: 'parPassif', passif: 'Contaminated Blood' }] }, { effet: 'Continuous DMG', precision: [{ cle: 'parPassif', passif: 'Contaminated Blood' }] }],
  // Wild Chase (Narsha) : « decreases the enemy's Defense for 1 turn with each attack ».
  13614: [{ effet: 'Decrease DEF', precision: [{ cle: 'parPassif', passif: 'Wild Chase' }] }],
  // Might · Thunder (Dyeus) : « Stuns the enemy … whenever you attack the enemy.
  // While under the Thunderer state, decreases the enemy's Defense ».
  18134: [
    { effet: 'Decrease DEF', precision: [{ cle: 'parPassif', passif: 'Might · Thunder' }, { cle: 'etatThunderer' }] },
    { effet: 'Stun', precision: [{ cle: 'parPassif', passif: 'Might · Thunder' }] },
  ],
  // Blood Talon (Hwoarang) et Heaven's Might (Taebaek) : « Leaves a Branding
  // effect for 2 turns with a 30% chance on each attack ».
  22512: [{ effet: 'Brand', precision: [{ cle: 'parPassif', passif: 'Blood Talon' }] }],
  23012: [{ effet: 'Brand', precision: [{ cle: 'parPassif', passif: 'Heaven’s Might' }] }],
  // Nano Vision (Amber) : « Each attack disturbs the enemy's HP recovery for 1
  // turn » — compté par sa propre règle brute (4 % des PV max de la cible par
  // effet nocif).
  15911: [{ effet: 'Unrecoverable', precision: [{ cle: 'parPassif', passif: 'Nano Vision' }] }],
  // Empathy (Übel ténèbres) et Dimensional Memory (Irren ténèbres) : « Grants 1
  // random harmful effect that was applied in the current battle on the enemy
  // … whenever you attack » — le joueur choisit si c'est une Marque ou une
  // Réduction de DEF (utilisateur, 2026-11-02).
  25215: [
    { effet: 'Brand', precision: [{ cle: 'parPassif', passif: 'Empathy' }, { cle: 'auHasardDuCombat' }], tirage: true },
    { effet: 'Decrease DEF', precision: [{ cle: 'parPassif', passif: 'Empathy' }, { cle: 'auHasardDuCombat' }], tirage: true },
  ],
  25715: [
    { effet: 'Brand', precision: [{ cle: 'parPassif', passif: 'Dimensional Memory' }, { cle: 'auHasardDuCombat' }], tirage: true },
    { effet: 'Decrease DEF', precision: [{ cle: 'parPassif', passif: 'Dimensional Memory' }, { cle: 'auHasardDuCombat' }], tirage: true },
  ],
  // Blessing of Curse (Jessica lumière) : « Grants 1 of the harmful effects
  // granted on yourself to the target when you attack » — traité comme Empathy
  // (utilisateur, 2026-11-02) : Marque ou Réduction de DEF, si Jessica la porte.
  18434: [
    { effet: 'Brand', precision: [{ cle: 'parPassif', passif: 'Blessing of Curse' }, { cle: 'siPorteur', monstre: 'Jessica' }], tirage: true },
    { effet: 'Decrease DEF', precision: [{ cle: 'parPassif', passif: 'Blessing of Curse' }, { cle: 'siPorteur', monstre: 'Jessica' }], tirage: true },
  ],
  // ⚠️ Ancient Power (Tesarion, 10011) n'est PAS ici : son Oubli (« Grants
  // Oblivion for 2 turns when you attack the enemy ») est posé à la fin de
  // l'attaque, pas entre les coups (utilisateur, 2026-11-02).
  // ⚠️ King of the Ruins (Manannan, 10515) n'est PAS ici : « decreases the HP of
  // all enemies except the target by 40% of the damage dealt and inflicts
  // Continuous Damage for 1 turn after each hit », effet `aoe: true` — les
  // dégâts continus visent les ennemis autres que la cible (utilisateur,
  // 2026-11-02).
};

// Les effets que les passifs de la fiche posent à chaque attaque ; `tirage`
// porte la clé du tirage (le passif).
function effetsPosesParLesPassifs(detail: DetailMonstre): EffetPoseParLesPassifs[] {
  const out: EffetPoseParLesPassifs[] = [];
  for (const c of detail.competences) {
    if (!c.passif || c.com2usId == null) continue;
    for (const e of EFFETS_ENTRE_COUPS_PAR_PASSIF_PAR_ID[c.com2usId] ?? []) {
      out.push({ effet: e.effet, ...(e.precision ? { precision: e.precision } : {}), ...(e.tirage ? { tirage: `passif:${c.com2usId}` } : {}) });
    }
  }
  return out;
}
interface EffetPoseParLesPassifs {
  effet: string;
  precision?: readonly PrecisionPose[];
  tirage?: string;
}

/**
 * Les effets qu'un coup de `c` peut poser pour les coups suivants (voir la
 * règle plus haut). `coupsMax` : le plus grand nombre de coups du sort (plage
 * et séquence comprises) ; `lecteurs` : ce que le sort et le monstre lisent
 * de la cible ; `parLesPassifs` : effets que les passifs du monstre posent à
 * chaque attaque. `undefined` quand rien n'est proposable.
 */
function effetsEntreCoupsDuSort(
  c: Competence,
  coupsMax: number,
  lecteurs: LecteursDeLaCible,
  parLesPassifs: readonly EffetPoseParLesPassifs[] = []
): EffetEntreCoupsProfile[] | undefined {
  if (c.com2usId == null) return undefined;
  const exception = EFFETS_ENTRE_COUPS_EXCEPTIONS_PAR_ID[c.com2usId];
  if (coupsMax < 2 && !exception?.pourLaSuite?.length) return undefined;
  const sources: { nom: string; coups: readonly number[] | null; precision?: readonly PrecisionPose[]; passif?: true; tirage?: string }[] = [];
  for (const e of c.effets) {
    if (e.type !== 'Debuff' || e.surSoi || !e.nom) continue;
    const rang = e.note ? RANGS_PAR_NOTE[e.note] : undefined;
    if (rang === 'dernier') continue;
    const precision = [e.surCritique ? ({ cle: 'surCritique' } as const) : null, e.note ? PRECISION_PAR_NOTE[e.note] : null]
      .filter((p): p is PrecisionPose => !!p);
    // « one random per hit » (Virus) : les effets ainsi notés forment le tirage du sort.
    const tirage = e.note && NOTES_DE_TIRAGE.has(e.note) ? `sort:${c.com2usId}` : undefined;
    sources.push({ nom: e.nom, coups: rang ?? null, ...(precision.length > 0 ? { precision } : {}), ...(tirage ? { tirage } : {}) });
  }
  for (const a of exception?.ajouter ?? []) sources.push({ nom: a.effet, coups: a.coups ?? null });
  for (const p of parLesPassifs) {
    sources.push({ nom: p.effet, coups: null, ...(p.precision ? { precision: p.precision } : {}), passif: true, ...(p.tirage ? { tirage: p.tirage } : {}) });
  }

  // Plusieurs entrées du même effet : des rangs différents s'unissent (Triple
  // Combo de RYU : coup 1 et coup 2) ; des entrées identiques d'un effet
  // cumulable posent chacune le leur (Meteor Strike : deux dégâts continus
  // par coup).
  const parId = new Map<string, { base: (typeof EFFETS_POSABLES_PAR_NOM)[string]; entrees: typeof sources }>();
  for (const s of sources) {
    const base = EFFETS_POSABLES_PAR_NOM[s.nom];
    if (!base) continue;
    if (exception?.retirer?.includes(base.id)) continue;
    // Proposé seulement s'il change un chiffre : état de combat (DEF, Marque),
    // compte lu des effets nocifs, compte lu des dégâts continus, VIT lue
    // (ralentissement), ou interrupteur du sort qu'il allume.
    const utile = !!base.effetCombat || lecteurs.tous ||
      (lecteurs.dot && base.id === 'continuous-damage') ||
      (lecteurs.vit && !!base.ralentit) ||
      !!exception?.allumeLeBouton?.includes(base.id);
    if (!utile) continue;
    const vu = parId.get(base.id);
    if (vu) vu.entrees.push(s);
    else parId.set(base.id, { base, entrees: [s] });
  }
  const out: EffetEntreCoupsProfile[] = [];
  for (const [id, { base, entrees }] of parId) {
    const cle = (x: (typeof entrees)[number]) => (x.coups ? x.coups.join(',') : '*');
    const memes = entrees.every((x) => cle(x) === cle(entrees[0]));
    // Les rangs du SORT (la note, ou la prose qui la remplace) ; un passif qui
    // pose l'effet à chaque attaque le rend posable à chaque coup.
    const duSort = entrees.filter((x) => !x.passif);
    const rangsDuSort = duSort.length === 0 || duSort.some((x) => !x.coups)
      ? null
      : Array.from(new Set(duSort.flatMap((x) => x.coups ?? []))).sort((a, b) => a - b);
    // Posé au dernier coup pour l'attaque enchaînée : ce seul rang.
    const pourLaSuite = !!exception?.pourLaSuite?.includes(id);
    const coups = pourLaSuite
      ? [coupsMax]
      : entrees.some((x) => x.passif) ? null : exception?.coups?.[id] ?? rangsDuSort;
    // Un rang au-delà du DERNIER coup possible, ou le dernier lui-même, ne
    // change rien au sort.
    const utiles = pourLaSuite ? coups : coups?.filter((n) => n >= 1 && n < coupsMax);
    if (utiles && utiles.length === 0) continue;
    if (!utiles && coupsMax < 2) continue;
    const nombre = base.cumulable && memes ? entrees.length : 1;
    // Une condition ne s'affiche que si TOUTES les sources de l'effet en ont
    // une : une seule pose sans condition rend l'effet posable sans elle.
    // Deux sources de même condition n'en font qu'une (comparées par leur code).
    const conditions = Array.from(new Map(entrees.map((x) => [JSON.stringify(x.precision ?? null), x.precision])).values());
    const exceptionPrecision = exception?.precision?.[id];
    const precision = exceptionPrecision
      ? [exceptionPrecision]
      : conditions.every((p): p is readonly PrecisionPose[] => !!p) ? conditions : undefined;
    // Un tirage seulement si TOUTES les sources de l'effet sont le même tirage :
    // posé aussi hors tirage (le sort lui-même), l'effet se règle seul.
    const tirage = exception?.tirage?.includes(id)
      ? `sort:${c.com2usId}`
      : entrees.every((x) => !!x.tirage && x.tirage === entrees[0].tirage) ? entrees[0].tirage : undefined;
    out.push({
      ...base,
      ...(utiles ? { coups: utiles } : {}),
      ...(nombre > 1 ? { nombre } : {}),
      ...(precision ? { precision } : {}),
      ...(tirage ? { tirage } : {}),
      ...(exception?.allumeLeBouton?.includes(id) ? { allumeLeBoutonDuSort: true as const } : {}),
      ...(exception?.nombreChoisi?.includes(id) ? { nombreChoisi: true as const } : {}),
      ...(pourLaSuite ? { pourLaSuite: true as const } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

// Le plus grand nombre de coups du sort : la somme des groupes d'une séquence
// curée, sinon le maximum de la plage, sinon ses coups.
function coupsMaxDuProfil(p: Pick<SkillDamageProfile, 'hits' | 'hitsRange' | 'sequenceDeCoups'>): number {
  if (p.sequenceDeCoups) return p.sequenceDeCoups.reduce((s, g) => s + g.coups, 0);
  return p.hitsRange?.max ?? p.hits;
}

/**
 * Le nombre de coups que le scénario des poses parcourt : tous les coups d'une
 * séquence curée (ses groupes), sinon les coups que le réglage retient.
 */
export function coupsDuScenario(profile: SkillDamageProfile, setup: DamageSetup): number {
  return profile.sequenceDeCoups ? coupsMaxDuProfil(profile) : resolvedHits(profile, setup);
}

/**
 * Ce que le calcul lit de la cible, et qu'une pose entre les coups peut donc
 * changer : `tous` = le compte ou la présence des effets nocifs (bonus par
 * effet hors buffs seuls, condition « la cible porte un effet nocif », dégâts
 * bruts par effet nocif) ; `dot` = le compte des seuls dégâts continus ; `vit`
 * = la VIT de la cible (formule à VIT relative ou de la cible, ignore DEF selon
 * l'écart de VIT, critique si plus rapide, bonus selon l'écart de VIT).
 */
interface LecteursDeLaCible {
  tous: boolean;
  dot: boolean;
  vit: boolean;
}

function lecteursDuProfil(
  p: Pick<SkillDamageProfile, 'bonusParEffetCible' | 'conditionsCombat' | 'brutParEffetCible' | 'variables' | 'ignoreDefSelonVit'>
): LecteursDeLaCible {
  const source = p.bonusParEffetCible?.source;
  return {
    tous: (!!source && source !== 'buffs' && source !== 'degatsContinus') ||
      !!p.conditionsCombat?.some((c) => c.type === 'debuffCiblePresent') ||
      p.brutParEffetCible?.source === 'debuffs',
    dot: source === 'degatsContinus' || p.brutParEffetCible?.source === 'degatsContinus',
    vit: p.variables.includes('Relative SPD') || p.variables.includes('Target SPD') || !!p.ignoreDefSelonVit ||
      !!p.conditionsCombat?.some((c) => c.type === 'vitPropreSuperieure'),
  };
}

function unionDesLecteurs(a: LecteursDeLaCible, b: LecteursDeLaCible): LecteursDeLaCible {
  return { tous: a.tous || b.tous, dot: a.dot || b.dot, vit: a.vit || b.vit };
}

// Ce que le monstre lit de la cible, quel que soit le sort : modificateur
// monstre-wide, passif offensif, règle brute d'un passif.
function lecteursDuMonstre(detail: DetailMonstre): LecteursDeLaCible {
  const mw = monsterBonusParEffetCible(detail);
  let l: LecteursDeLaCible = {
    tous: (!!mw && mw.source !== 'buffs' && mw.source !== 'degatsContinus') ||
      monsterConditionsCombat(detail).some((p) => p.condition.type === 'debuffCiblePresent') ||
      brutParEffetDesPassifs(detail)?.source === 'debuffs',
    dot: mw?.source === 'degatsContinus',
    // Le critique « si plus rapide » (`monsterCritSiPlusRapide`) n'y est pas :
    // `computeTotalDamage` le juge sur la VIT adverse du réglage, jamais sur
    // celle d'un coup ralenti — un ralentissement n'y changerait rien.
    vit: !!monsterBonusDegatsSelonVit(detail),
  };
  for (const p of monsterOffensivePassives(detail)) l = unionDesLecteurs(l, lecteursDuProfil(p.profile));
  return l;
}

/** Identifiants des exceptions (test qui exige une forme jouable par entrée). */
export function idsExceptionsEffetsEntreCoups(): number[] {
  return Object.keys(EFFETS_ENTRE_COUPS_EXCEPTIONS_PAR_ID).map(Number);
}

/** Noms d'effet SWARFARM que la règle sait poser (test du corpus). */
export function nomsEffetsPosables(): string[] {
  return Object.keys(EFFETS_POSABLES_PAR_NOM);
}

/** Identifiant d'effet entre les coups d'un nom d'effet SWARFARM, ou `null`. */
export function idEffetPosable(nom: string): string | null {
  return EFFETS_POSABLES_PAR_NOM[nom]?.id ?? null;
}

/** Notes d'effet reconnues, rang ou condition (test du corpus). */
export function notesEffetsEntreCoupsConnues(): string[] {
  return Array.from(new Set([...Object.keys(RANGS_PAR_NOTE), ...Object.keys(PRECISION_PAR_NOTE)]));
}

// La VIT adverse que lit un réglage, bornée à 1 comme partout.
function vitEnnemieDe(setup: DamageSetup): number {
  return Math.max(1, setup.enemySpd ?? DEFAULT_DAMAGE_SETUP.enemySpd!);
}

/**
 * Note la part majorable d'une part de sort et la VIT adverse qu'elle lit (voir
 * `partsVit` de `computeSkillDamageDetail`). Le tableau ne naît qu'à la
 * première part dont la VIT diffère du réglage : les parts d'avant, à la VIT du
 * réglage, se retrouvent par différence avec le total (`computeTotalDamage`).
 * Une pose ne fait que ralentir : une fois changée, la VIT ne revient pas.
 */
function noterPartVit(
  parts: { vit: number; part: number }[] | undefined,
  setup: DamageSetup,
  setupPart: DamageSetup,
  detail: { total: number; additionnel: number; fixeProtege: number }
): { vit: number; part: number }[] | undefined {
  const vit = vitEnnemieDe(setupPart);
  if (!parts && vit === vitEnnemieDe(setup)) return undefined;
  const out = parts ?? [];
  out.push({ vit, part: detail.total - detail.additionnel - detail.fixeProtege });
  return out;
}

/**
 * Les rangs proposés pour poser `effet` dans le sort `profile` : ceux qu'il
 * porte (`coups`), sinon chaque coup, toujours AVANT le dernier coup que le
 * réglage retient. Pour un sort dont les coups en plus viennent d'une
 * condition (Tanjiro : le Gel du coup 1 donne deux coups de plus), le plafond
 * est la plage entière : la pose crée elle-même les coups qui suivent.
 */
export function rangsDePoseProposes(
  profile: SkillDamageProfile,
  effet: EffetEntreCoupsProfile,
  setup: DamageSetup
): number[] {
  const plafond = coupsEnPlusDeCondition(profile) && profile.hitsRange
    ? profile.hitsRange.max
    : coupsDuScenario(profile, setup);
  // Pose pour l'attaque enchaînée : au dernier coup, le seul rang.
  if (effet.pourLaSuite) return [plafond];
  const tous = Array.from({ length: Math.max(0, plafond - 1) }, (_, i) => i + 1);
  const rangs = effet.coups ? effet.coups.filter((n) => n < plafond) : tous;
  // Cible secondaire d'une séquence : seule une pose d'un coup de zone l'atteint
  // (PPK Combo : le coup 5, pas le coup 4).
  if (profile.sequenceDeCoups && cibleDegatsRetenue(profile, setup) === 'secondaire') {
    const zone = rangsDeZone(profile);
    return rangs.filter((n) => zone.has(n));
  }
  return rangs;
}

/** Un effet proposé et les coups qui peuvent le poser. */
export interface EffetPropose {
  effet: EffetEntreCoupsProfile;
  rangs: number[];
}

/**
 * Ce que l'écran règle pour les poses d'un sort, dans l'ordre du profil : un
 * effet seul (coup de pose au choix), ou un TIRAGE d'au moins deux effets,
 * réglé coup par coup, un seul effet par coup (`EffetEntreCoupsProfile.tirage`).
 * Un effet sans rang possible (sort ramené à un coup) disparaît.
 */
export type ReglageDesPoses =
  | { type: 'effet'; propose: EffetPropose }
  | { type: 'tirage'; cle: string; effets: EffetPropose[]; rangs: number[] };

export function reglagesDesPoses(profile: SkillDamageProfile, setup: DamageSetup): ReglageDesPoses[] {
  const proposes = (profile.effetsEntreCoups ?? [])
    .map((effet) => ({ effet, rangs: rangsDePoseProposes(profile, effet, setup) }))
    .filter((x) => x.rangs.length > 0);
  const parTirage = new Map<string, EffetPropose[]>();
  for (const p of proposes) {
    if (p.effet.tirage) parTirage.set(p.effet.tirage, [...(parTirage.get(p.effet.tirage) ?? []), p]);
  }
  const out: ReglageDesPoses[] = [];
  const vus = new Set<string>();
  for (const p of proposes) {
    const groupe = p.effet.tirage ? parTirage.get(p.effet.tirage)! : null;
    if (!groupe || groupe.length < 2) {
      out.push({ type: 'effet', propose: p });
      continue;
    }
    if (vus.has(p.effet.tirage!)) continue;
    vus.add(p.effet.tirage!);
    const rangs = Array.from(new Set(groupe.flatMap((x) => x.rangs))).sort((a, b) => a - b);
    out.push({ type: 'tirage', cle: p.effet.tirage!, effets: groupe, rangs });
  }
  return out;
}

/** L'effet du tirage posé après le coup `coup`, ou `null` (aucun). */
export function effetDuTirageAuCoup(
  scenario: ScenarioEffetsEntreCoups,
  effets: readonly EffetPropose[],
  coup: number
): string | null {
  return effets.find((x) => scenario.apresCoup?.[x.effet.id] === coup && x.rangs.includes(coup))?.effet.id ?? null;
}

/**
 * Les effets du tirage proposés après le coup `coup` : ceux que ce coup peut
 * poser et qui ne le sont pas déjà par un coup plus tôt (une seconde pose d'un
 * effet non cumulable ne change rien).
 */
export function effetsDuTirageProposables(
  scenario: ScenarioEffetsEntreCoups,
  effets: readonly EffetPropose[],
  coup: number
): EffetEntreCoupsProfile[] {
  return effets
    .filter((x) => x.rangs.includes(coup))
    .filter((x) => {
      const rang = scenario.apresCoup?.[x.effet.id];
      return rang == null || !x.rangs.includes(rang) || rang >= coup;
    })
    .map((x) => x.effet);
}

/**
 * Le nouveau `apresCoup` quand le joueur choisit l'effet `id` (ou aucun) après
 * le coup `coup` d'un tirage : l'effet qu'occupait ce coup n'est plus posé, et
 * l'effet choisi l'est à ce coup.
 */
export function choisirAuCoupDuTirage(
  scenario: ScenarioEffetsEntreCoups,
  effets: readonly EffetPropose[],
  coup: number,
  id: string | null
): Record<string, number | null> {
  const apresCoup: Record<string, number | null> = { ...(scenario.apresCoup ?? {}) };
  for (const x of effets) if (apresCoup[x.effet.id] === coup) apresCoup[x.effet.id] = null;
  if (id != null) apresCoup[id] = coup;
  return apresCoup;
}

/**
 * Nom affiché d'un effet posable, sans sa condition : le libellé de l'app en
 * français, le nom SWARFARM en anglais (`phrasesDegats.ts` ; décision de
 * l'utilisateur, 2026-11-03).
 */
export function nomEffetEntreCoups(effet: Pick<EffetEntreCoupsProfile, 'label'>, t: Dictionnaire): string {
  return phraseDegats(effet.label, t.codeLangue);
}

function direPrecisionPose(p: PrecisionPose, t: Dictionnaire): string {
  const d = t.degats.entreCoups.precisions;
  switch (p.cle) {
    case 'pourEnchaine':
      return d.pourEnchaine(p.sort);
    case 'parPassif':
      return d.parPassif(p.passif);
    case 'siPorteur':
      return d.siPorteur(p.monstre);
    default:
      return d[p.cle];
  }
}

/** Libellé affiché d'un effet posable : son nom, puis ses conditions. */
export function libelleEffetEntreCoups(effet: EffetEntreCoupsProfile, t: Dictionnaire): string {
  const nom = nomEffetEntreCoups(effet, t);
  if (!effet.precision) return nom;
  const d = t.degats.entreCoups;
  return d.avecPrecision(nom, effet.precision.map((c) => c.map((p) => direPrecisionPose(p, t)).join(d.entreParties)).join(d.entreConditions));
}

// Formule exacte confirmée par l'utilisateur, avec démonstration algébrique :
// « Si Crawler subit N attaques avant de lancer son S1 (qui frappe
// normalement 2 fois à 2,04×Défense par coup), les dégâts par coup
// s'expriment ainsi : (2,04×Défense) + (N×0,20×Défense). Compteur
// configurable de 0 à 9999. » Vérifié : « Hammer Punch » (S1 de
// Frankenstein/Crawler, EXCLUSIF à cette famille dans tout le corpus,
// 20 fiches) porte `2.04*{DEF}` sur les formes Crawler (`20831-20835`,
// `48201-48205`) et `1.8*{DEF}` sur les formes Frankenstein classiques
// (`20801-20815`) — les DEUX portent « Rage Charge (Passive) » avec le
// MÊME texte, donc le MÊME terme additif `+0,20×DEF` par attaque reçue,
// appliqué aux deux (l'utilisateur n'a chiffré que le cas Crawler, mais le
// mécanisme — comme sa description — est partagé).
const BONUS_COEFFICIENT_PAR_COMPTEUR_CONNUS: Record<
  string,
  { coeffParPoint: number; variable: DamageVariable; label: string }
> = {
  'Hammer Punch': { coeffParPoint: 0.2, variable: 'DEF', label: 'Attaques reçues avant ce sort' }, // Frankenstein, Crawler
};

// Sorts où le pourcentage de DEF ignorée dépend de l'écart de VIT avec la
// cible — jamais déduit du texte libre (« up to 100% according to the
// difference… » ne dit pas le seuil), curé depuis une donnée communautaire
// confirmée par l'utilisateur.
const IGNORE_DEF_SELON_VIT_CONNUS: Record<string, { ecartMax: number }> = {
  'Concentrated Stab': { ecartMax: 126 }, // Rigna, Birgitta, Magic Order Swordsinger
  'Charge Attack': { ecartMax: 126 }, // Ciri
};

// Un sort qu'on sait afficher mais pas calculer — l'écran le montre grisé
// avec sa raison, plutôt que de le faire disparaître sans explication.
export interface SkillDamageUnsupported {
  skillCom2usId: number;
  slot: number;
  nom: string;
  description: string | null;
  raison: string;
}

const RE_DAMAGE_UP = /^Damage \+(\d+)%$/i;
// ⚠️ `(Fixed)` colle au dernier terme (`1500(Fixed)`, `0.3*{MAX HP}(Fixed)`).
const RE_FIXED = /\(Fixed\)\s*$/i;

// Nom de l'effet com2us qui marque une BOMBE.
//
// ⚠️ Une bombe **ne peut pas être critique** et **ignore la défense adverse**
// — c'est-à-dire exactement `fixed`. Mais les DEUX détections habituelles
// passent à côté : la formule ne porte aucun marqueur `(Fixed)`
// (`"5.0*{ATK}"` pour Seara), et l'ignore-défense n'est écrit que dans la
// PROSE de l'effet (« the bomb explodes to deal damage that ignores
// Defense »), jamais dans son NOM — que `ignoreDef` compare pourtant à
// `'Ignore DEF'`. D'où cette troisième porte.
const EFFET_BOMBE = 'Bomb';

// ⚠️ **`Competence.coups` n'est pas fidèle au texte du jeu pour tous les
// sorts de bombe** — même piège que `COUPS_VARIABLES_CONNUS`. `Cursed Apple`
// porte `coups: 1` alors que sa prose ne décrit AUCUNE attaque : « Installs a
// bomb that detonates after 2 turns on the enemy target and stuns the enemy
// for 1 turn ». Confirmé par l'utilisateur : ce sort ne fait que POSER, sa
// formule est celle de l'explosion — le `1` compte l'application de son SECOND
// effet (l'étourdissement), pas un coup porté.
//
// ⚠️ Ce n'est PAS une règle généralisable (« d'autres effets ⇒ coups gonflé »)
// : `Fate of Destruction` porte lui aussi deux autres effets — dégâts continus
// et tour supplémentaire — et reste pourtant à `coups: 0`. La donnée est
// incohérente d'un sort à l'autre, donc irréductible à un critère ; d'où une
// curation par nom exact, même discipline que les autres tables de ce fichier.
//
// ⚠️ La prose non plus ne fait pas un discriminant fiable : `Time Bomb`
// contient « Attack Bar » sans frapper, et `Bombardment` frappe sans jamais
// commencer par « Attacks ». Une expression régulière naïve se tromperait
// dans les deux sens (même parti pris que `artifactSubName`, effects.ts).
const BOMBES_SANS_COUP_DIRECT_CONNUS = new Set(['Cursed Apple']);

// Corrections de formule curées. Torrent ne varie pas linéairement avec les
// PV : le palier de 30 % ne fait qu'activer l'ignore-DÉF. Velaska remplace sa
// formule ATQ importée par la réserve fixe ; Lamiella conserve au contraire
// son `1,2 × ATQ` et reçoit cette réserve comme composante SÉPARÉE plus bas.
//
// ⚠️ **Lue pour un sort actif (`skillDamageProfile`) ET pour un passif
// (`monsterOffensivePassives`)**, avec la même priorité sur `Competence.formule`,
// la même garde « formule vide » portée sur la formule RETENUE (une ligne de
// cette table suffit donc pour une fiche à `formule: ""`, sort actif comme
// passif) et la même analyse tout-ou-rien. Un
// passif n'y entre que s'il figure AUSSI dans `PASSIFS_OFFENSIFS_CONNUS`
// (catégorie de déclenchement) : la table ne fait que fournir la formule
// absente ou fausse des données.
//
// ⚠️ Une entrée dont les grandeurs (`{…}`) ne sont pas celles que déclare
// SWARFARM (`scales_with`) va AUSSI dans `ECARTS_CONNUS`
// (`tests/index-competences.test.ts`), avec sa raison : c'est ce qui fait
// ressortir la curation quand un patch change la donnée.
const FORMULES_CUREES_PAR_ID: Record<number, string> = {
  7808: '5.5*{ATK}',
  7810: '5.5*{ATK}',
  // Wheel of Fire (Clara, Pierrette) : depuis le patch de novembre 2026,
  // SWARFARM écrit `ATK5` en formule, alors que sa formule brute
  // (`multiplier_formula_raw`) dit `[["ATK", "*", 1.05]]` — 4 coups au lieu de
  // 3 × 1,4. On retient la formule brute.
  5512: '1.05*{ATK}',
  // « damage equal to 90% of your MAX HP » depuis le patch de novembre 2026
  // (la prose d'avant ne chiffrait pas : 100 % supposés).
  21010: '0.9*{MAX HP}*{Sacrifice Reserve %}/{Alive Enemies} (Fixed)',
};

// La formule d'une fiche à `formule: ""` que porte sa compétence auxiliaire :
// celle de l'unique auxiliaire `versCeSort` à formule, sinon rien.
//
// ⚠️ **Règle générale, pas une liste** : SWARFARM range le ratio de certains
// sorts dans une compétence auxiliaire (`other_skill`) et laisse la fiche
// vide. La valeur de l'API vaut par défaut, sauf si la prose la contredit
// (valeurs-de-jeu-curees.md). Sont concernés, parmi les formes jouables :
// - Tempest (Passive) — Teshar et Phoenix vent, 3213 → 3218 `3.7*{ATK}`, ratio
//   confirmé aussi par l'utilisateur (2026-09-23) ; les trois « Damage +10% »
//   de la fiche s'y appliquent ;
// - Cursed Tombstone — Ramon, 21114 → 21116 `2.7*{ATK} + 0.29*{MAX HP}` ; la
//   portée de la donnée est contredite par la prose (`PORTEE_CORRIGEE_PAR_ID`) ;
// - Purification, Cooperation! — Nezuko, et Rite of Ashes — Vermilion Bird
//   Dancer, 21415 → 21416 et 22015 → 22016 `4.5*{ATK}` : l'attaque du monstre
//   seule, celles des alliés sont des dégâts d'autres monstres ; `coups: 0` de
//   la fiche vaut un coup, comme tout sort qui frappe ;
// - Whispers of Mirkwood — Legolas, et Echo of the Shadow Forest — Elder Horn,
//   23915 → 23916 et 24415 → 24416 `4.2*{ATK}` : l'attaque de l'état, une fois ;
// - les passifs Rageful Return (Psamathe), Parrying (Hollyberry Cookie) et Fat
//   Macaron (Manon), qui n'en profitent que s'ils sont curés offensifs
//   (`PASSIFS_OFFENSIFS_CONNUS`).
// Un lien `mutuel` (les « Horn of… » des anges jumeaux et les tirs de leur
// forme archer) désigne un AUTRE sort, jamais la formule de celui-ci. Deux
// auxiliaires à formule : aucune n'est choisie.
function formuleAuxiliaire(c: Competence): string {
  const aFormule = (c.auxiliaires ?? []).filter((a) => a.sens === 'versCeSort' && (a.competence.formule ?? '').trim());
  return aFormule.length === 1 ? (aFormule[0].competence.formule ?? '').trim() : '';
}

// La formule que retient le calcul : celle de `FORMULES_CUREES_PAR_ID` pour
// l'identifiant, sinon celle de la fiche, sinon celle de sa compétence
// auxiliaire (`formuleAuxiliaire`). Une seule expression pour le sort actif
// (`skillDamageProfile`), le passif (`monsterOffensivePassives`) et la règle
// des attaques conjointes (`estSortCooperatif`).
function formuleRetenue(c: Competence): string {
  return formuleRetenueAvecOrigine(c).formule;
}

/** D'où vient la formule retenue : table curée, fiche, ou compétence auxiliaire. */
export type OrigineFormuleRetenue = 'curee' | 'fiche' | 'auxiliaire';

/**
 * La formule que retient le calcul (`formuleRetenue`) et sa provenance ;
 * `origine: null` quand aucune ne l'est (`formule: ''`). Exportée pour les
 * scripts qui balaient le corpus : ils lisent la formule de l'application,
 * jamais `Competence.formule` seule.
 */
export function formuleRetenueAvecOrigine(c: Competence): { formule: string; origine: OrigineFormuleRetenue | null } {
  const curee = FORMULES_CUREES_PAR_ID[c.com2usId ?? -1];
  if (curee) return { formule: curee.trim(), origine: 'curee' };
  const fiche = (c.formule ?? '').trim();
  if (fiche) return { formule: fiche, origine: 'fiche' };
  const auxiliaire = formuleAuxiliaire(c);
  return auxiliaire ? { formule: auxiliaire, origine: 'auxiliaire' } : { formule: '', origine: null };
}

// Portée corrigée par identifiant, quand la prose du sort contredit le champ
// `aoe` de la donnée (la prose l'emporte). Lue par
// `skillDamageProfile` seulement ; la valeur remplace `Competence.aoe` dans le
// profil (portée du sort, 224 compris). Un test par entrée
// (`tests/degats-valeurs-api.test.ts`). Les sept sorts que la donnée
// dit « une cible » (`aoe: false`) et que la prose dit « all enemies » ; la
// ligne d'artéfact 224 (« D.CRIT+ comp cib uniq pdt tour ») ne s'y applique
// plus. Crush (4211, l'inverse) est HORS de la table : un relevé en jeu dira si
// la 224 porte sur son coup principal.
const PORTEE_CORRIGEE_PAR_ID: Record<number, boolean> = {
  21114: false, // Cursed Tombstone (Ramon) : « Attacks the enemy » contre `aoe: true`
  // Hollow Purple (Satoru Gojo) et Explosion and Blaze (Werner) : « Removes all
  // harmful effects on all allies and attacks all enemies to deal damage
  // proportionate to your Defense. »
  20014: true,
  20614: true,
  // God's Weapon (Usha, Vritra) : « Attacks all enemies 2 to 3 times and
  // inflicts Continuous Damage for 2 turns with a 50% chance each. »
  18308: true,
  18310: true,
  // Bullet Assassination (Nina Williams) et Shining Butterfly (Shasha) :
  // « Attacks all enemies 4 times. The first hit grants the Seal effect … »
  22714: true,
  23214: true,
  // Incinerate (Tatu 2A) : « Attacks all enemies to inflict damage. In addition,
  // blows up the Continuous Damage granted on each target … »
  1362: true,
};

/**
 * La portée que retient le profil d'un sort : `PORTEE_CORRIGEE_PAR_ID`, sinon
 * `Competence.aoe`. Exportée pour les scripts qui balaient le corpus.
 */
export function porteeRetenue(c: Competence): boolean {
  return PORTEE_CORRIGEE_PAR_ID[c.com2usId ?? -1] ?? c.aoe;
}

const COMPOSANTES_FIXES_ADDITIONNELLES_PAR_ID: Record<number, string> = {
  // 90 % des PV max, comme Velaska (`FORMULES_CUREES_PAR_ID`).
  21006: '0.9*{MAX HP}*{Sacrifice Reserve %}/{Alive Enemies}',
};

const DEGATS_FIXES_SANS_BONUS_ELEMENTAIRE = new Set([21010]);
const DEGATS_FIXES_SANS_STAT_PROPRE_PRIS_EN_CHARGE = new Set([12011]);

// Relevé exhaustif du corpus des effets `Guaranteed Critical Hit`, puis
// validation compétence par compétence : la présence de l'effet seule ne
// suffit pas (Dice Madness et Nightmare sont conditionnels).
//
// ⚠️ **18603 et 18608 (Byungchul) : la garantie vient du PASSIF, pas du sort.**
// « Full of Spirit (Passive) » (18613) : « Your attacks will always land as a
// Critical Hit whenever you attack the enemy », sans condition. La prose de
// ses deux sorts actifs n'en dit rien, et l'effet `Guaranteed Critical Hit`
// porté par 18608 manque sur 18603 : le champ est infidèle, la prose du
// passif fait foi. Le même passif dit aussi « the damage dealt increases as
// your HP status worsens », sans échelle : cette part n'est pas comptée, et
// ses deux sorts le disent (`CALCUL_PARTIEL_PAR_ID`).
// Limite nommée : un passif bloqué (Oblivion) n'est pas modélisé.
const CRITIQUES_GARANTIS_INCONDITIONNELS = new Set([
  1611, 2713, 2763, 3113, 4211,
  8301, 8302, 8303, 8304, 8305, 8316, 8317, 8318, 8319, 8320,
  9118, 9407, 9408, 9410, 10811, 10813, 10815, 12410, 12516,
  18603, 18608, // Byungchul S1, S2 — source : passif 18613
  20112, 20113, 20115, 20712, 20713, 20715, 23515,
]);

const BONUS_STACK_PROPRE_PAR_ID_CONNUS: Record<number, NonNullable<SkillDamageProfile['bonusStackPropre']>> = {
  // Trasar uniquement : Skogul porte l'autre identifiant d'Atlas Stone.
  13010: {
    triggerMax: 2,
    triggerStep: 1,
    ratio: 15,
    pctMax: 30,
    label: 'Ennemis ou alliés morts',
    aide: 'le nombre de morts avant l’impact d’Atlas Stone (Trasar uniquement)',
    suffix: '',
  },
};

// Ce sort EST la bombe (il la pose sans frapper), plutôt que de frapper ET
// d'en poser une ? Dans ce cas seulement sa formule décrit l'explosion, donc
// des dégâts fixes.
//
// ⚠️ **Vérifié sur le corpus complet** (8 434 compétences, 48 portant
// l'effet), prose du jeu relue une à une, et pas sur le seul cas Seara.
// Les huit sorts de bombe qui portent une formule se répartissent ainsi :
//   - **pose seule** → fixe : `Fate of Destruction` (Seara, Oracle, Giana),
//     `Surprise Bomb` (Joker, Sian, Jojo, Liebli), `Time Bomb` (Kobold
//     Bomber, Malaka, Taurus, Dover), `Cursed Apple` (Puppeteer, Zima,
//     Smicer, Zenisek — le cas curé ci-dessus) ;
//   - **frappe ET pose** → PAS fixe : `Firecracker` (Kobold Bomber…),
//     `Bombardment` (Frigate, Pirate Captain, Carrack), `Dancing Star`
//     (Geralt), `Star of Explosion` (Valdemar, Henrik, Magic Order
//     Guardian).
// (`Camouflage (Passive)` et `Plasma Bomb` portent l'effet sans formule :
// aucun profil n'est construit pour eux, ils ne passent jamais ici.)
//
// ⚠️ Les marquer TOUS fixes aurait faussé les quatre familles qui frappent :
// leur formule décrit le COUP DIRECT, qui crite et se fait mitiger
// normalement. Les dégâts de leur explosion différée, eux, ne sont **nulle
// part dans les données** — hors modèle, comme le reste de ce qui ne se
// calcule pas.
//
// ⚠️ La règle générale reste `coups === 0` plutôt qu'une liste blanche de
// noms : c'est elle qui classe correctement un sort de bombe NOUVEAU sans
// qu'on ait à le curer. La table ci-dessus ne rattrape que les données
// infidèles, elle ne remplace pas le discriminant.
//
// ⚠️ `skillupDamagePct` continue de s'appliquer, et c'est vérifié : c'est ce
// qui fait tomber le relevé Seara sur ~27 000 (`5,0 × 4 150 × 1,30`).
function estBombeSansCoupDirect(c: Competence): boolean {
  if (!c.effets.some((e) => e.nom === EFFET_BOMBE)) return false;
  return BOMBES_SANS_COUP_DIRECT_CONNUS.has(c.nom) || !(c.coups && c.coups > 0);
}

// Une formule peut chiffrer un SOIN, et non des dégâts. Sur le corpus actuel,
// les sorts avec `coups: 0` et effet `Heal` ne frappent pas. Quelques soins
// portent pourtant `coups: 1` (ou omettent l'effet Heal) : curation par nom
// exact après lecture de toutes leurs variantes, jamais par regex sur la
// description. One More Drink peut lancer Rolling Punch ensuite, mais sa
// propre formule chiffre le soin, pas cette attaque supplémentaire.
const SOINS_SANS_DEGATS_CONNUS = new Set([
  'Amuse',
  "Fairy's Blessing",
  'Heal!',
  'Love & Peace',
  'Medical Support',
  'Mystical Blood Transfusion',
  'One More Drink',
  'Operation Support',
  'Soft Pudding',
  'Synergy',
]);

function estSoinSansDegats(c: Competence): boolean {
  return SOINS_SANS_DEGATS_CONNUS.has(c.nom)
    || (c.coups === 0 && c.effets.some((e) => e.nom === 'Heal'));
}

// Sorts qui portent une `formule` mais N'ATTAQUENT PAS : bouclier, échange ou
// redistribution de PV, perte de PV sans coup ; soin,
// résurrection, gain de buff ou de tour, sceau (huit sorts « confirmé
// par l'utilisateur »). Règle
// (catalogue-des-passifs.md, « Une attaque se lit
// dans la prose ») : un ratio et un nombre de
// `coups` SWARFARM ne prouvent pas qu'un sort attaque ; sans la notion
// d'attaque ou de dégâts infligés dans sa prose, ce n'est pas une attaque. Et
// un tel sort est MASQUÉ de « Compétence utilisée » — ni proposé, ni
// affiché refusé. Un passif de cette table n'est jamais un passif offensif
// (aucun aujourd'hui : les passifs candidats 16113 et 16613 infligent des
// dégâts en riposte, leur prose le dit — laissés hors table).
//
// ⚠️ Curation par IDENTIFIANT, prose lue une par une,
// jamais une détection automatique de la prose : des
// sorts qui frappent ne disent ni « attack » ni « damage » (« Freezes the
// enemy for 1 turn », Ice Ball). Ce n'est PAS non plus une liste blanche
// de ce qui attaque : la règle générale reste « une formule est un sort
// offensif », la table ne retire que les données qui la contredisent. Ne
// pas la « compléter » par ressemblance : chaque ligne cite sa prose.
// Le mot « damage » de certaines proses désigne les dégâts que le bouclier
// ABSORBE ou que le buff RENVOIE, jamais des dégâts infligés par le sort.
export const SORTS_SANS_ATTAQUE_PAR_ID: ReadonlySet<number> = new Set([
  1412, // Ancestors' Blessing (Tantra) : « Creates a shield that's 50% of your MAX HP … and recovers 15% of HP at every turn. »
  2113, // Regenerate (Lukan) : « Removes the harmful effects on itself and recovers HP accordingly to the number of effects removed. » (soin ; confirmé par l'utilisateur)
  2611, // Revive (Mikene) : « Revives a dead ally with 40% HP and grants immunity for 1 turn. Grants Soul Protection for 3 turns if this skill is used on an alive ally. … » (résurrection ; confirmé par l'utilisateur)
  2615, // Dark Return (Tilasha) : « Revives a dead ally with little HP and grants a turn instantly. If it's used on a living ally, decreases the current HP by 70%, grants Life Drain for 1 turn, and grants a turn instantly. » (résurrection ; confirmé par l'utilisateur)
  2818, // Force Field (Acasis) : « Creates a shield that's proportionate to 30% of your HP on all allies … »
  4210, // Unleashed Fury (Zeratu) : « Gains increased Attack Power and Immunity against harmful effects for 3 turns. Instantly recovers a turn when used. » (buffs et tour ; confirmé par l'utilisateur)
  6713, // Soul Revival (Michelle) : « Revives a dead ally and balances the target's HP ratio to half of your HP ratio and recovers the target's HP by 15% each turn for 2 turns. » (résurrection ; confirmé par l'utilisateur)
  6714, // Light of Revival (Iona) : « Recovers the target ally's HP by 60% and increases the Defense for 3 turns. When used on a dead ally, revives the ally with 60% HP … » (soin et résurrection ; confirmé par l'utilisateur)
  7414, // Trade (Conrad) : « Changes the HP ratio and harmful effects with the enemy target … and increases the Attack Bar of all allies by 20%. »
  10406, // Air Shield (Tetra) : « Removes all harmful effects on the ally target and casts a shield that's proportionate to 25% of your MAX HP … »
  10408, // Air Shield (Cichlid) : même prose que 10406.
  10409, // Air Shield (Molly) : même prose que 10406.
  10914, // Neostone Field (Illianna) : « Grants immunity on all allies … invincible … a shield that's proportionate to your level … »
  11311, // Oasis's Blessing (Bastet) : « Increases the Attack Bar of all allies by 30%, increases their Attack Power … and creates a Shield … »
  11813, // Deer's Song (Raviti) : « Removes all harmful effects on all allies … creates a shield that's proportionate to your Defense … »
  12115, // Destiny Dice (Monte) : « Rolls 2 dice to redistribute the HP ratio of the enemy according to the smaller number … »
  12512, // Cry of Threat (Ophilia) : « Grants immunity on all allies …, creates a shield … and goes under Threat state … » (seuls les ennemis y attaquent)
  13111, // Forbidden Galdr (Bolverk) : « Decreases the current HP of the enemy target … by 10% for every Knowledge … heals all allies … » (effet de PV sans coup)
  13707, // Scroll Trap (Jeogun) : « Seals the enemy in the scroll, leaving the enemy out of the battle for a designated period of time. The duration of the seal increases according to your Attack Speed. … Gains a turn instantly after using the skill. » (sceau, la formule est une durée ; confirmé par l'utilisateur)
  13709, // Scroll Trap (Hanwul) : même prose que 13707 (confirmé par l'utilisateur).
  15607, // Beneficial Hammering (Miriam) : « Increases Attack Power and Defense of all allies … creates a shield that absorbs damage … proportionate to your level. »
  15608, // Beneficial Hammering (Celine) : même prose que 15607.
  15609, // Beneficial Hammering (Madeleine) : même prose que 15607.
  16213, // Cries of Unity (Hollyberry Cookie) : « Creates a shield that's proportionate to your Defense on all allies … increases their Defense … »
  16713, // Sweet Shout (Jade) : même prose que 16213.
  21111, // Lamplight in Darkness (Mork) : « Grants Immunity, creates a shield that's proportionate to 20% of your MAX HP, and increases the Attack Power of all allies … »
  23706, // Guardian's Barrier (Gandalf eau) : « Creates a Shield equal to 20% of your MAX HP on all allies … and grants them Reflect Damage … »
  23708, // Guardian's Barrier (Gandalf vent) : même prose que 23706.
  23709, // Guardian's Barrier (Gandalf lumière) : même prose que 23706.
  24206, // Floral Barrier (Old Wood eau) : même prose que 23706.
  24208, // Floral Barrier (Old Wood vent) : même prose que 23706.
  24209, // Floral Barrier (Old Wood lumière) : même prose que 23706.
  24909, // Spell to Create a Field of Flowers (Frieren) : « Grants Immunity on all allies for 1 turn and creates a Shield … proportionate to your Attack Power. »
  10243000, // Protection Field (Homunculus support lumière) : « Creates a shield that absorbs damage proportionate to your level on all allies and increases their Defense … »
  10253000, // Protection Field (Homunculus support ténèbres) : même prose que 10243000.
]);

// ── Calcul partiel — l'étiquette par identifiant ──────
//
// Sorts CALCULÉS dont le total omet une part connue du jeu : l'écran pose une
// étiquette « Calcul partiel » à côté du nom du sort dans « Compétence
// utilisée », et son « ? » affiche la phrase ci-dessous (aucune mention
// sur les cartes de résultats).
// ⚠️ **Affichage seul : aucun calcul ne lit cette table.** Le total reste
// celui d'avant ; la table dit seulement ce qu'il ne contient pas.
//
// Quatre sources, et rien d'autre :
//   1. les quatre ignore DEF permanents :
//      l'effet `Ignore DEF` est compté sur tout le sort alors que le jeu le
//      conditionne — trop favorable, gardé avec la mention ;
//   2. les lignes à profil « calculé » encore incomplètes au code actuel :
//      perte de PV, bonus selon les PV détruits ou retirés, détonation de
//      bombes déjà posées — décidées « comptées », pas encore codées : « pas
//      encore comptée » ;
//   3. les parts « non calculées, dites à l'écran » (Lavender,
//      Jasmine, Daniel, Espresso Cookie feu et ténèbres ; Hibiscus et
//      Espresso Cookie lumière par la règle des jumeaux collab) :
//      « n'est pas calculée », sans « encore » ;
//   4. les parts connues du jeu, non modélisées, à marquer :
//      l'équilibrage ATQ/DEF
//      d'Internal Force sur les deux sorts de dégâts de Leona, le bonus
//      de VIT de Summary Justice (Theonia), le bonus « in proportion to your
//      Attack Power if your Attack Power is higher than the target's » de
//      Hellfire Trespass Slayer et Thunderous Killer Strike (Jin Kazama et Kai
//      vent, sans formule : utilisateur, 2026-11-02), le surplus « 25% of
//      the target's remaining HP » de l'attaque en plus d'Exploding Hands
//      (Jackie), et le bonus « the damage dealt increases as your HP status
//      worsens » du passif Full of Spirit sur les deux sorts de Byungchul
//      (sans échelle écrite ; à mentionner comme non pris en compte :
//      utilisateur, 2026-12-27) : « pas encore compté ».
// Écartées, parce que le total est complet par décision : Devil's Bargain
// (la prose se trompe), Incinerate, Rage of Helheim, Stormy Axe (détonations
// de DoT hors total), Firecracker et Bombardment (bombes à retardement hors
// total).
// ⚠️ Une part livrée par un lot ultérieur SORT de la table dans le même
// commit (le test l'exige : la liste attendue y est écrite à part). Ne pas
// « compléter » la table par ressemblance : chaque ligne cite sa source.
const CALCUL_PARTIEL_PAR_ID: Readonly<Record<number, string>> = {
  // ── Ignore DEF compté en permanence ──
  13406: 'L’ignore DEF est compté en entier, en permanence ; la part du jeu, qui grandit quand tes PV baissent, n’est pas encore modélisée.', // Madness Judgement (Belial)
  13410: 'L’ignore DEF est compté en entier, en permanence ; la part du jeu, qui grandit quand tes PV baissent, n’est pas encore modélisée.', // Madness Judgement (Beelzebub)
  13611: 'L’ignore DEF est compté en entier, en permanence ; la condition du jeu (35 % par effet bénéfique retiré par la bête) n’est pas encore modélisée.', // Start of Attacking (Barbara)
  7713: 'L’ignore DEF est compté en permanence ; la condition du jeu (DEF de la cible sous 50 % de la tienne) n’est pas encore modélisée.', // Thunder Strike (Copper éveillé, sans second éveil)
  // ── Part décidée « comptée », pas encore codée ──
  11912: 'La perte de 40 % des PV de la cible (15 % pour un boss) avant le coup n’est pas encore comptée.', // Hellfire (Daphnis)
  6015: 'La perte de 15 % des PV de tous les ennemis avant le coup n’est pas encore comptée.', // Ragnarok (Trinity)
  15114: 'Le bonus de dégâts selon les PV détruits de la cible (15 à 60 %) n’est pas encore compté.', // Time of Destruction (Dorothy)
  20413: 'La perte de PV des ennemis dont un effet bénéfique est retiré n’est pas encore comptée.', // Dragon Bombardment (Ereshion)
  13401: 'La part proportionnelle aux PV retirés à l’ennemi le plus en forme (10 % de ses PV actuels) n’est pas encore comptée.', // Sword of Destruction (Belial)
  13402: 'La part proportionnelle aux PV retirés à l’ennemi le plus en forme (10 % de ses PV actuels) n’est pas encore comptée.', // Sword of Destruction (Bael)
  13403: 'La part proportionnelle aux PV retirés à l’ennemi le plus en forme (10 % de ses PV actuels) n’est pas encore comptée.', // Sword of Destruction (Mephisto)
  13404: 'La part proportionnelle aux PV retirés à l’ennemi le plus en forme (10 % de ses PV actuels) n’est pas encore comptée.', // Sword of Destruction (Lucifer)
  13405: 'La part proportionnelle aux PV retirés à l’ennemi le plus en forme (10 % de ses PV actuels) n’est pas encore comptée.', // Sword of Destruction (Beelzebub)
  12615: 'La perte de 5 % des PV par dégât continu posé sur la cible n’est pas encore comptée.', // Moonlight Blow (Belita)
  15437: 'La perte de 5 % des PV par effet nocif posé n’est pas encore comptée.', // Volcanic Tribe Totem (Nora)
  15440: 'La perte de 20 % des PV des ennemis sous effet nocif n’est pas encore comptée.', // Half Moon Tribe Totem (Maya)
  8912: 'L’explosion des bombes déjà posées sur la cible n’est pas encore comptée.', // Meteor Bomb (Zibrolta)
  7113: 'L’explosion des bombes déjà posées sur la cible n’est pas encore comptée.', // Promised Time (Seara)
  10222: 'L’explosion des bombes déjà posées sur la cible n’est pas encore comptée.', // Detonation Shot (Carrack)
  // ── Part non calculée, dite à l'écran ──
  15214: 'La perte de PV selon la jauge d’attaque qui reste à retirer, après les dégâts, n’est pas calculée.', // Quantum Explosion (Daniel)
  16307: 'La perte de PV selon la jauge d’attaque retirée (jusqu’à 40 %), après les dégâts, n’est pas calculée.', // Extraction (Espresso Cookie feu)
  16309: 'La perte de PV selon la jauge d’attaque retirée (jusqu’à 40 %), après les dégâts, n’est pas calculée.', // Extraction (Espresso Cookie lumière, jumeau de Jasmine)
  16807: 'La perte de PV selon la jauge d’attaque retirée (jusqu’à 40 %), après les dégâts, n’est pas calculée.', // Dancing Teacup (Hibiscus, jumeau d'Espresso Cookie feu)
  16809: 'La perte de PV selon la jauge d’attaque retirée (jusqu’à 40 %), après les dégâts, n’est pas calculée.', // Dancing Teacup (Jasmine)
  16315: 'L’égalisation des ratios de PV des ennemis, avant les coups, n’est pas calculée.', // Blending (Espresso Cookie ténèbres)
  16815: 'L’égalisation des ratios de PV des ennemis, avant les coups, n’est pas calculée.', // Midnight Teatime (Lavender)
  // ── Part non modélisée, reportée ──
  12520: 'L’équilibrage d’Internal Force (en début de combat, la plus basse de l’ATQ et de la DEF monte au niveau de la plus haute) n’est pas encore compté.', // Justice Strike (Leona, S1)
  12510: 'L’équilibrage d’Internal Force (en début de combat, la plus basse de l’ATQ et de la DEF monte au niveau de la plus haute) n’est pas encore compté.', // Fury of Punishment (Leona, S2)
  23515: 'Le bonus de dégâts selon ta VIT, contre les ennemis plus lents que toi, n’est pas encore compté.', // Summary Justice (Theonia, S3)
  // « Deals additional damage in proportion to your Attack Power if your
  // Attack Power is higher than the target's » (effet `Increase Damage`) :
  // seuls les 5 coups à 1,6 × ATQ sont comptés.
  22413: 'Le bonus de dégâts proportionnel à ton ATQ, contre une cible dont l’ATQ est plus basse que la tienne, n’est pas encore compté.', // Hellfire Trespass Slayer (Jin Kazama vent, S3)
  22913: 'Le bonus de dégâts proportionnel à ton ATQ, contre une cible dont l’ATQ est plus basse que la tienne, n’est pas encore compté.', // Thunderous Killer Strike (Kai vent, S3)
  // L'auxiliaire 11016 « will deal 25% of the target's remaining HP as
  // additional damage » si la cible est sous incapacité — toujours le cas,
  // puisque l'attaque en plus n'a lieu que sur une cible étourdie. La clé est
  // le sort déclencheur : l'attaque en plus n'est pas une case de « Compétence
  // utilisée » (`ATTAQUES_AUXILIAIRES_PAR_DECLENCHEUR`), et l'étiquette ne
  // suit pas son interrupteur.
  11015: 'Le surplus de l’attaque en plus, 25 % des PV restants de la cible étourdie, n’est pas encore compté.', // Exploding Hands (Jackie, S3)
  // Full of Spirit (passif 18613) : « the damage dealt increases as your HP
  // status worsens ». Le jeu n'en écrit pas l'échelle : rien n'est ajouté.
  18603: 'Le bonus de dégâts du passif Full of Spirit, qui grandit quand tes PV baissent et dont le jeu ne donne pas l’échelle, n’est pas encore compté.', // Violent Swing (Byungchul, S1)
  18608: 'Le bonus de dégâts du passif Full of Spirit, qui grandit quand tes PV baissent et dont le jeu ne donne pas l’échelle, n’est pas encore compté.', // Summon Heavenly Kings Gate (Byungchul, S2)
};

// Identifiants de la table (tests et preuve).
export function idsCalculPartiel(): number[] {
  return Object.keys(CALCUL_PARTIEL_PAR_ID).map(Number);
}

// Les clés de TOUTES les tables curées par identifiant, table par table —
// pour le test qui exige que chacune soit portée par une forme obtenable et
// éveillée (`tests/curation-formes-jouables.test.ts`). ⚠️ Une table par
// identifiant ajoutée ici se déclare aussi dans cette liste, sinon elle échappe
// à la garde. Seule exception : `CALCUL_PARTIEL_PAR_ID`, qui n'est lue que pour
// l'affichage et que le test relit par `idsCalculPartiel`.
export function clesDesTablesParId(): Record<string, number[]> {
  const cles = (t: object) => Object.keys(t).map(Number);
  return {
    BONUS_STAT_FIXE_PAR_ID_CONNUS: cles(BONUS_STAT_FIXE_PAR_ID_CONNUS),
    BONUS_CONDITIONNEL_PROPRE_PAR_ID_CONNUS: cles(BONUS_CONDITIONNEL_PROPRE_PAR_ID_CONNUS),
    BONUS_MONSTRE_PAR_EFFET_CIBLE_PAR_ID_CONNUS: cles(BONUS_MONSTRE_PAR_EFFET_CIBLE_PAR_ID_CONNUS),
    STATS_COMBAT_PAR_ID_CONNUS: cles(STATS_COMBAT_PAR_ID_CONNUS),
    CONDITIONS_MONSTRE_PAR_ID_CONNUS: cles(CONDITIONS_MONSTRE_PAR_ID_CONNUS),
    BONUS_PAR_EFFET_CIBLE_PAR_ID_CONNUS: cles(BONUS_PAR_EFFET_CIBLE_PAR_ID_CONNUS),
    CONDITIONS_COMBAT_PAR_ID_CONNUS: cles(CONDITIONS_COMBAT_PAR_ID_CONNUS),
    BONUS_CONDITIONNEL_AUDIT_PAR_ID_CONNUS: cles(BONUS_CONDITIONNEL_AUDIT_PAR_ID_CONNUS),
    CRIT_DAMAGE_PROPRE_PAR_ID_CONNUS: cles(CRIT_DAMAGE_PROPRE_PAR_ID_CONNUS),
    EFFETS_ENTRE_COUPS_EXCEPTIONS_PAR_ID: cles(EFFETS_ENTRE_COUPS_EXCEPTIONS_PAR_ID),
    EFFETS_ENTRE_COUPS_PAR_PASSIF_PAR_ID: cles(EFFETS_ENTRE_COUPS_PAR_PASSIF_PAR_ID),
    FORMULES_CUREES_PAR_ID: cles(FORMULES_CUREES_PAR_ID),
    PORTEE_CORRIGEE_PAR_ID: cles(PORTEE_CORRIGEE_PAR_ID),
    COMPOSANTES_FIXES_ADDITIONNELLES_PAR_ID: cles(COMPOSANTES_FIXES_ADDITIONNELLES_PAR_ID),
    BONUS_STACK_PROPRE_PAR_ID_CONNUS: cles(BONUS_STACK_PROPRE_PAR_ID_CONNUS),
    SORTS_SANS_ATTAQUE_PAR_ID: [...SORTS_SANS_ATTAQUE_PAR_ID],
    COUPS_VARIABLES_PAR_ID_CONNUS: cles(COUPS_VARIABLES_PAR_ID_CONNUS),
    COUPS_AU_HASARD_PAR_ID: cles(COUPS_AU_HASARD_PAR_ID),
    IGNORE_DEF_PAR_COUP_CHOISI_PAR_ID: [...IGNORE_DEF_PAR_COUP_CHOISI_PAR_ID],
    BRUT_PAR_EFFET_CIBLE_PAR_ID: cles(BRUT_PAR_EFFET_CIBLE_PAR_ID),
    BRUT_PAR_EFFET_CIBLE_PAR_PASSIF_PAR_ID: cles(BRUT_PAR_EFFET_CIBLE_PAR_PASSIF_PAR_ID),
    IGNORE_DEF_CONDITIONNEL_PAR_ID: [...IGNORE_DEF_CONDITIONNEL_PAR_ID],
    IGNORE_DEF_A_PARTIR_DU_COUP_PAR_ID: cles(IGNORE_DEF_A_PARTIR_DU_COUP_PAR_ID),
    COUPS_FIXES_CORRIGES_PAR_ID: cles(COUPS_FIXES_CORRIGES_PAR_ID),
    SEQUENCES_DE_COUPS_PAR_ID_CONNUS: cles(SEQUENCES_DE_COUPS_PAR_ID_CONNUS),
    SORTS_COOPERATIFS_SANS_EFFET_PAR_ID: [...SORTS_COOPERATIFS_SANS_EFFET_PAR_ID],
    SORTS_DES_FAMILLES_COOPERATIVES_PAR_ID: [...SORTS_DES_FAMILLES_COOPERATIVES_PAR_ID],
    ALLY_ATTACK_SANS_ATTAQUE_DU_MONSTRE_PAR_ID: [...ALLY_ATTACK_SANS_ATTAQUE_DU_MONSTRE_PAR_ID],
    ATTAQUES_AUXILIAIRES_PAR_DECLENCHEUR: cles(ATTAQUES_AUXILIAIRES_PAR_DECLENCHEUR),
    MODES_PAR_AUXILIAIRE: cles(MODES_PAR_AUXILIAIRE),
    COUPS_DU_MODE_DE_LA_FICHE_PAR_ID: cles(COUPS_DU_MODE_DE_LA_FICHE_PAR_ID),
  };
}

// Ce que le total d'un sort ne compte pas, ou `null` : seul un sort PRIS EN
// CHARGE porte l'étiquette — un sort refusé n'a pas de total, il garde son
// motif. L'étiquette suit la compétence qui FRAPPE (`competenceQuiFrappe`,
// S1 appelé par un sort coopératif) : c'est son total que le sort affiche.
export function calculPartielDuSort(p: SkillDamageProfile | SkillDamageUnsupported): string | null {
  if (!estPrisEnCharge(p)) return null;
  return CALCUL_PARTIEL_PAR_ID[p.competenceQuiFrappe?.skillCom2usId ?? p.skillCom2usId] ?? null;
}

// Sorts/passifs dont le nombre de coups VARIE en jeu (« 2 à 3 fois », « 3 à
// 5 fois »…) — `Competence.coups` ne porte qu'UN SEUL nombre, pas toujours
// cohérent avec le texte (ex. Rain of Fire : `coups=6` en donnée, « 3 à 5
// fois » dans le texte — ni l'un ni l'autre). Curation à la main, exactement
// comme `PASSIFS_OFFENSIFS_CONNUS` : jamais une extraction automatique du
// texte anglais libre. Sert AUSSI bien un sort actif (`skillDamageProfile`)
// qu'un passif (`monsterOffensivePassives`), même table, même clé
// (`Competence.nom` exact).
// ⚠️ `defaut` : la valeur RETENUE par défaut avant tout choix de
// l'utilisateur — `min` si absent (discipline générale, « jamais une
// surestimation »). Julie fait exception sur demande EXPLICITE de
// l'utilisateur : le cas pleine vie (6, le maximum de sa plage) est le
// défaut le plus représentatif d'un début de combat, pas le minimum.
const COUPS_VARIABLES_CONNUS: Record<string, { min: number; max: number; defaut?: number }> = {
  'Great Friends (Passive)': { min: 2, max: 3 }, // Sia — confirmé par l'utilisateur
  'Rain of Stones': { min: 3, max: 5 }, // Okeanos S3
  // Confirmé partagé par l'utilisateur — vérifié sur les données : « Ray
  // Spears » (S2) est EXACTEMENT le même sort sur les quatre fiches
  // com2usId 26101/26104 (Battle Angel) et 26111/26114 (Amber/Veronica),
  // même formule (`1.68*{ATK}`) partout. La curation par NOM couvre déjà
  // les quatre sans code supplémentaire.
  'Ray Spears': { min: 2, max: 3 }, // Amber, Veronica, Battle Angel (S2)
  // « Attacks 6 times when this attack is used with full HP » — confirmé
  // par l'utilisateur : 4 à 6 coups si Julie N'EST PAS à pleine vie, 6
  // pile sinon. `Competence.coups` (6) ne porte QUE le cas pleine vie,
  // exactement le piège que cette table existe pour corriger. `defaut: 6`
  // (le MAXIMUM, pas le minimum) : demande explicite de l'utilisateur.
  'Thousand Shots': { min: 4, max: 6, defaut: 6 }, // Julie, Pierrette
  'Rain of Fire': { min: 3, max: 5 },
  'Soul Summoning': { min: 2, max: 3 },
  'Fire Storm': { min: 2, max: 4 },
  'Spiritual Thunder': { min: 2, max: 4 },
  'Cursed Technique Lapse: Blue': { min: 2, max: 3 },
  'Explosive Power': { min: 2, max: 3 },
  'Comet Summoning': { min: 3, max: 4 },
  Vollzanbel: { min: 2, max: 3 },
  'Arrow Attack': { min: 4, max: 6 },
  // ── Le nombre de coups est SAISI, défaut au
  // minimum ; un coup supplémentaire vaut les autres. Bornes citées de la prose
  // de la fiche ; chaque entrée a son test (`degats-coups-saisis.test.ts`) qui
  // nomme les homonymes couverts par le nom.
  // « Rapidly fires 2 shots, and may fire an additional shot by chance » —
  // Elven Rangers, Eluin, Adrian, Erwin, Lucien, Isillen ; mêmes mots sur
  // 11701/11702/11705 (Elven Ranger non éveillé, non jouable).
  Strafe: { min: 2, max: 3 },
  // « Attacks the enemy 4 times … The number of attacks increases up to 8 times
  // according to the difference between the target and your Attack Power »
  // (Varuna). Seuils d'ATQ absents : jamais dérivé.
  "Sura's Seal": { min: 4, max: 8 },
  // « Attacks all enemies 2 to 3 times » (Usha, Vritra). ⚠️ La donnée dit
  // `aoe: false` contre « all enemies » : portée corrigée par
  // `PORTEE_CORRIGEE_PAR_ID`.
  "God's Weapon": { min: 2, max: 3 },
  // « Attacks all enemies 3 to 5 times … The more harmful effects granted on
  // the target, the higher the chance » (Usha). Probabilité jamais tirée.
  'Barrage of Madness': { min: 3, max: 5 },
  // « Attacks the enemy 2 times … If the target is not suffering any harmful
  // effects, 1 additional attack is added » — Tractor, Bulldozer, Crane, Driller,
  // Crawler ; mêmes mots sur 11601-11605 (1A) et 11673-11677 (boss), non jouables.
  'Hammer Punch': { min: 2, max: 3 },
  // « Attacks the enemy 4 times … 2 additional attacks are added if the enemy's
  // HP condition is worse than yours or if the target is suffering a harmful
  // effect » (Driller). Homonymes 11614 (Driller 1A) et 11686 (boss), non jouables :
  // même plage, condition différente.
  Pound: { min: 4, max: 6 },
  // « Deals additional damage 2 more times to targets with harmful effects » ;
  // `coups: 1` (Azure Dragon Swordsman). Nom unique dans le corpus.
  'Water Dragon Surge': { min: 1, max: 3 },
  // « Attacks the enemy 3 times … In addition, you attack the enemy one more
  // time if your Attack Power is higher than the enemy target » — S1 des cinq
  // Asuras (Mayasura, Varuna, Usha, Danu, Vritra : 18301-18305). `coups: 4` en
  // donnée = le MAXIMUM ; l'app comptait 4 coups toujours, elle retombe sur 3
  // (la condition ATQ > ATQ de la cible n'est jamais devinée : saisie). Nom
  // exclusif à ces cinq sorts dans le corpus (balayage du corpus).
  'Brutal Fists': { min: 3, max: 4 },
};
// (Stormfist, 18306 : par identifiant, `COUPS_VARIABLES_PAR_ID_CONNUS` plus bas.)

// Même table, clée par IDENTIFIANT de compétence : pour un nom dont un
// homonyme JOUABLE n'a pas la même mécanique. L'identifiant l'emporte sur le
// nom (`plageDeCoupsDe`). ⚠️ Rôle : exception curée à la règle « par nom »,
// jamais un second chemin général — un nom sans homonyme jouable à autre
// mécanique reste dans `COUPS_VARIABLES_CONNUS`.
const COUPS_VARIABLES_PAR_ID_CONNUS: Record<number, { min: number; max: number; defaut?: number }> = {
  // Whirlpool (Tanjiro Kamado, 21311) : « Attacks all enemies to Freeze them
  // for 1 turn. Deals additional damage 2 more times to targets with harmful
  // effects » — `coups: 1` + « 2 more times » (effet `Additional Attack`,
  // `quantite: 2`) : 1 à 3 coups. Homonyme JOUABLE à autre mécanique : le
  // Whirlpool de Seal 2A (3463, Seal 12133) « Attacks all enemies … inflicts
  // Continuous Damage » n'a AUCUN coup supplémentaire ; 3413 et 3478 (Seal,
  // non jouables) non plus. Clé par identifiant OBLIGATOIRE.
  21311: { min: 1, max: 3 },
  // Stormfist (Mayasura, 18306) : « Attacks the enemy 3 times … The number of
  // attacks increases up to 6 times according to your Attack Power » ; +1 coup
  // par tranche de 60 % de l'ATQ de base dans l'ATQ de combat (valeur de
  // l'utilisateur, 2026-10-04, `CONDITIONS_COMBAT_PAR_ID_CONNUS`). Par
  // identifiant ; les homonymes Varuna (18307) et Danu (18309) ont la même règle,
  // chacun sur sa propre ATQ de base. Le passif de Mayasura
  // (Constant Training, 18311 : +100 ATQ par attaque) compte dans l'ATQ de combat.
  18306: { min: 3, max: 6 },
  18307: { min: 3, max: 6 },
  18309: { min: 3, max: 6 },
  // Scratch (Raoq, 2052) : « weaken the enemy's defense for 2 turns with a 70%
  // chance and attacks consecutively with a 30% chance » — répétition sans
  // plafond connu : nombre total de coups saisi de 1 à 10, et le joueur choisit
  // après quel coup la réduction de DEF réussit (décision de l'utilisateur du
  // 2026-09-23, valeurs-de-jeu-curees.md, « Répétitions sans plafond connu »).
  // Par identifiant : d'autres « Scratch » n'ont pas cette prose.
  2052: { min: 1, max: 10 },
};

// Sorts dont des coups frappent des ennemis AU HASARD : le joueur choisit
// combien de coups touchent la cible calculée (champ « Coups qui touchent la
// cible », `coupsPersonnalises`). `min` = les coups garantis sur la cible (au
// moins 1) ; `max` = tous les coups ; `defaut` = TOUS les coups que le sort
// porte (décision de l'utilisateur, 2026-11-02 : le total par défaut ne change
// pas, sauf Splash, 1 → 2 coups, et Splash Splash, 1 → 3, dont les coups au
// hasard n'étaient pas comptés). Katarina et Splash Splash frappent « 2 to 3 times » au hasard : par
// défaut 1 + 2 coups sur la cible, 4 au plus. Lu par identifiant, prose de
// chaque sort relue (« randomly », « random enemies »). Ne sont pas ici les
// sorts dont seul l'EFFET est tiré au hasard (Ghost Appearance, Surprise Box,
// Dice Trick, Tatsumaki Senpukyaku), ni les attaques appelées au hasard
// (Rolling Punch, Giant's Punch), ni les tirs qui choisissent leur cible
// (Magic Shot, Full Burst).
const COUPS_AU_HASARD_PAR_ID: Record<number, { min: number; max: number; defaut: number }> = {
  1612: { min: 1, max: 6, defaut: 6 }, // Wolf Hunt — Lucasha : « Attacks randomly … 6 times »
  1157: { min: 1, max: 2, defaut: 2 }, // Double Arrow — Iselia : « a target enemy and a random enemy »
  1160: { min: 1, max: 2, defaut: 2 }, // Double Arrow — Sorin
  1361: { min: 1, max: 4, defaut: 4 }, // Shooting Star — Kacey : « attack enemies randomly »
  3315: { min: 1, max: 5, defaut: 5 }, // Spear Shower — Loque : « Attacks random enemies 5 times »
  5313: { min: 1, max: 5, defaut: 5 }, // Blooming Nightmare — Selena : « Attacks random targets 5 times »
  5413: { min: 1, max: 5, defaut: 5 }, // Firing Axe — Walter : « Throws 5 axes randomly »
  5813: { min: 1, max: 5, defaut: 5 }, // Wind Shot — Hina : « Attacks random enemies with arrows »
  6013: { min: 1, max: 4, defaut: 3 }, // Sword of Discharge — Katarina : « the enemy target … and randomly attacks the enemies 2 to 3 times »
  7013: { min: 1, max: 4, defaut: 4 }, // Trigger Happy — Roger : « on random enemies (4 hits total) »
  8211: { min: 1, max: 4, defaut: 4 }, // Water Dragon Attack — Xiao Lin : « the enemy target and randomly attacks 3 more times »
  8212: { min: 1, max: 4, defaut: 4 }, // Fire Dragon Attack — Hong Hua
  8213: { min: 1, max: 4, defaut: 4 }, // Wind Dragon Attack — Ling Ling
  8214: { min: 1, max: 4, defaut: 4 }, // Light Dragon Attack — Liu Mei
  8215: { min: 1, max: 4, defaut: 4 }, // Dark Dragon Attack — Fei
  8912: { min: 1, max: 4, defaut: 4 }, // Meteor Bomb — Zibrolta : « randomly attack the enemies 4 times »
  9112: { min: 1, max: 5, defaut: 5 }, // Pride Will Fall — Hwahee : « attack the enemies randomly »
  10217: { min: 1, max: 3, defaut: 3 }, // Bombardment — Carrack : « 3 rounds to attack random targets »
  10220: { min: 1, max: 3, defaut: 3 }, // Bombardment — Frigate
  11707: { min: 1, max: 4, defaut: 4 }, // Arrow Storm — Adrian : « Attacks random enemies for 4 times »
  11708: { min: 1, max: 4, defaut: 4 }, // Arrow Storm — Erwin
  11710: { min: 1, max: 4, defaut: 4 }, // Arrow Storm — Isillen
  20307: { min: 1, max: 4, defaut: 4 }, // Hairpin: 4 Nails — Nobara feu : « the enemy target and 3 random enemies »
  20308: { min: 1, max: 4, defaut: 4 }, // Hairpin: 4 Nails — Nobara vent
  20309: { min: 1, max: 4, defaut: 4 }, // Hairpin: 4 Nails — Nobara lumière
  20907: { min: 1, max: 4, defaut: 4 }, // Multi Shuriken — Aya feu
  20908: { min: 1, max: 4, defaut: 4 }, // Multi Shuriken — Aya vent
  20909: { min: 1, max: 4, defaut: 4 }, // Multi Shuriken — Aya lumière
  21606: { min: 1, max: 6, defaut: 6 }, // Thunderclap and Flash Sixfold — Zenitsu eau : « the target once and random enemies 5 times »
  21608: { min: 1, max: 6, defaut: 6 }, // Thunderclap and Flash Sixfold — Zenitsu vent
  21610: { min: 1, max: 6, defaut: 6 }, // Thunderclap and Flash Sixfold — Zenitsu ténèbres
  22206: { min: 1, max: 6, defaut: 6 }, // Divine Slash Sixfold — Qilin Slasher eau
  22208: { min: 1, max: 6, defaut: 6 }, // Divine Slash Sixfold — Qilin Slasher vent
  22210: { min: 1, max: 6, defaut: 6 }, // Divine Slash Sixfold — Qilin Slasher ténèbres
  // Splash (Maris, Noctaris) : « Attacks the enemy … Afterwards, attacks a
  // random enemy » — `coups: 1` en donnée, deux coups dont un au hasard.
  25806: { min: 1, max: 2, defaut: 2 },
  25810: { min: 1, max: 2, defaut: 2 },
  // Splash Splash (Noctaris) : « Attacks the enemy to stun … and leave a Branding
  // effect. Afterwards, attacks random enemies 2 to 3 times » — 1 coup sur la
  // cible, puis 0 à 3 au hasard sur elle (utilisateur, 2026-11-02).
  25815: { min: 1, max: 4, defaut: 3 },
};

/** Ce sort a-t-il des coups sur des cibles au hasard (`COUPS_AU_HASARD_PAR_ID`) ? */
export function coupsAuHasard(skillCom2usId: number): boolean {
  return skillCom2usId in COUPS_AU_HASARD_PAR_ID;
}

// Nombre de coups d'un sort ou passif : l'identifiant, puis le nom.
function plageDeCoupsDe(c: { com2usId: number | null; nom: string }): { min: number; max: number; defaut?: number } | undefined {
  if (c.com2usId != null && COUPS_AU_HASARD_PAR_ID[c.com2usId]) return COUPS_AU_HASARD_PAR_ID[c.com2usId];
  return (c.com2usId == null ? undefined : COUPS_VARIABLES_PAR_ID_CONNUS[c.com2usId]) ?? COUPS_VARIABLES_CONNUS[c.nom];
}

const IGNORE_DEF_COMPLET_CONNUS = new Set(['Hero Strike', 'Strike of Fighter']);
// Sorts dont CHAQUE coup peut ignorer la DEF par sa propre chance : le joueur
// coche les coups qui l'ignorent (`DamageSetup.coupsIgnorantDefParSort`), aucun
// par défaut. Dark Dragon Attack (Fei) : « Attacks the enemy target and randomly
// attacks 3 more times to deal damage that ignores Defense with a 25% chance
// each » — les quatre coups, un interrupteur par coup (utilisateur, 2026-11-02).
const IGNORE_DEF_PAR_COUP_CHOISI_PAR_ID: ReadonlySet<number> = new Set([8215]);

/** Ce sort coche ses coups qui ignorent la DEF (recette, écran) ? */
export function ignoreDefParCoupChoisi(skillCom2usId: number): boolean {
  return IGNORE_DEF_PAR_COUP_CHOISI_PAR_ID.has(skillCom2usId);
}

const IGNORE_DEF_CONDITIONNEL_PAR_ID = new Set([
  7001, 7002, 7003, 7004, 7005, 3311, 8215, 6815,
  7808, 7810, 7763, 15907, 15908, 15910, 19215, 19615, 5315,
  6013, // Sword of Discharge (Katarina) : sous Invincibilité seulement

  // Unlimited Power (Liam) : l'ignore DEF n'appartient qu'au mode « 3 ennemis
  // ou moins », proposé à part (`MODES_PAR_AUXILIAIRE`) ; le sort de la fiche
  // (4 ennemis ou plus) n'en a pas.
  15511,
]);

// Coups du sort tel que la fiche le décrit quand son `coups` appartient à un
// autre mode : Unlimited Power (Liam) frappe tous les ennemis une fois avec 4
// ennemis ou plus ; ses 6 coups sont ceux du mode « 3 ennemis ou moins »
// (`MODES_PAR_AUXILIAIRE`).
const COUPS_DU_MODE_DE_LA_FICHE_PAR_ID: Record<number, number> = { 15511: 1 };

// ── Ignore DEF à partir d'un coup choisi — les Blade Dancers ──
//
// Six sorts portent l'effet `Ignore DEF` avec la note « If enemy ATB at 0 »
// (variante A, 3 coups, −50 % d'ATB par coup) ou « If enemy ATB at 0 or 7th
// hit » (variante B, 7 coups, −40 % par coup) : la DEF n'est ignorée que
// lorsque la jauge d'attaque de la cible est tombée à 0.
//
// ⚠️ **La jauge d'ATB adverse n'est pas modélisée** : l'app ne sait pas où elle
// en est au lancement du sort. Le premier coup qui ignore la DEF est donc un
// CHOIX de l'utilisateur, jamais déduit d'une ATB initiale ni d'un nombre de
// réductions réussies (un `⌈100/50⌉` supposerait arbitrairement une jauge
// pleine).
//
// Règle fournie par l'utilisateur (valeurs-de-jeu-curees.md) : le coup 1
// n'ignore JAMAIS la DEF ; une fois qu'un coup ignore, tous les suivants
// ignorent. Le choix se réduit donc à UN nombre, le rang du premier coup qui
// ignore. Par défaut, seul le coup inconditionnel ignore — le 7ᵉ en variante B,
// aucun en variante A : jamais une réussite supposée.
//
// ⚠️ À ne pas confondre avec `IGNORE_DEF_CONDITIONNEL_PAR_ID` ci-dessus, qui
// NEUTRALISE l'ignore d'un sort dont la condition passe par un bouton à part —
// les Blade Dancers n'y figurent pas —, ni avec `ignoreDefSelonVit` (une
// fraction selon la VIT), `ignoreDefParStack`, `compteurMin` ou l'`ignoreDefPct`
// des conditions de combat (tout le sort, sous condition) : ici, coup par coup.
//
// Rôle : curation par identifiant d'une famille close sur le corpus
// (6 identifiants, 12 formes), protégée par
// `tests/blade-dancers.test.ts`, qui vérifie aussi qu'aucun autre sort ne porte
// une note d'ignore DEF liée à l'ATB.
export interface IgnoreDefAPartirDuCoupProfile {
  // Nombre de coups que la curation suppose. Un sort dont les données en
  // annoncent un autre est REFUSÉ (`skillDamageProfile`), jamais calculé avec
  // des rangs qui ne correspondraient plus à ses coups.
  coups: number;
  // Rangs proposés pour le premier coup qui ignore la DEF. Jamais 1.
  rangsPermis: readonly number[];
  // Coup qui ignore TOUJOURS la DEF, quel que soit le rang choisi (variante B :
  // le 7ᵉ) ; `null` = aucun. Sans lui, « aucun ignore DEF » est permis et c'est
  // le défaut ; avec lui, « aucun » n'existe pas et le défaut est ce coup seul.
  dernierCoupInconditionnel: number | null;
  source: string;
}

const IGNORE_DEF_VARIANTE_A: IgnoreDefAPartirDuCoupProfile = {
  coups: 3,
  rangsPermis: [2, 3],
  dernierCoupInconditionnel: null,
  source: 'utilisateur, 2026-09-23 (valeurs-de-jeu-curees.md, « Ignore DEF des Blade Dancers ») ; note SWARFARM « If enemy ATB at 0 »',
};
const IGNORE_DEF_VARIANTE_B: IgnoreDefAPartirDuCoupProfile = {
  coups: 7,
  rangsPermis: [2, 3, 4, 5, 6, 7],
  dernierCoupInconditionnel: 7,
  source: 'utilisateur, 2026-09-23, confirmation de revue (valeurs-de-jeu-curees.md, « Défauts d\'ignore DEF ») ; note SWARFARM « If enemy ATB at 0 or 7th hit »',
};
export const IGNORE_DEF_A_PARTIR_DU_COUP_PAR_ID: Readonly<Record<number, IgnoreDefAPartirDuCoupProfile>> = {
  14308: IGNORE_DEF_VARIANTE_A, // Hyakuretsukyaku — CHUN-LI vent (24403, 24413)
  14310: IGNORE_DEF_VARIANTE_A, // Hyakuretsukyaku — CHUN-LI ténèbres (24405, 24415)
  14808: IGNORE_DEF_VARIANTE_A, // Blade Dance of Night — Cordelia, vent (24903, 24913)
  14810: IGNORE_DEF_VARIANTE_A, // Blade Dance of Night — Vereesa, ténèbres (24905, 24915)
  14311: IGNORE_DEF_VARIANTE_B, // Hoyokusen — CHUN-LI eau (24401, 24411)
  14811: IGNORE_DEF_VARIANTE_B, // Moonlight Dance — Lariel, eau (24901, 24911)
};

// Le champ `coups` du corpus vaut 1 alors que le texte propre au sort en
// annonce quatre. Ce n'est pas une plage : pas de commande utilisateur.
const COUPS_FIXES_CORRIGES: Record<string, number> = {
  'Pitch-Black Chain Attack': 4,
  // `coups: 3` en donnée ; la prose en annonce 4 :
  // « Attacks all enemies 3 times … and attacks them once more to freeze them
  // (stun them) for 1 turn with a 50% chance ». Noms exclusifs aux Espresso
  // Cookie (16306, 16308, 16310) et Tea Bunny (16806, 16808, 16810), balayage du
  // corpus. L'hypothèse « le coup en plus vaut les autres » vaut ici.
  Grinding: 4,
  'Spinning Tea Spoon': 4,
};

// Même table, clée par IDENTIFIANT (homonyme jouable à `coups` différent, voir
// `COUPS_VARIABLES_PAR_ID_CONNUS`). Valeurs de l'utilisateur (2026-11-02).
const COUPS_FIXES_CORRIGES_PAR_ID: Record<number, number> = {
  // Crow Hunt de Prilea : « attack the enemy target 2 times » pour `coups: 1` ;
  // les deux coups peuvent poser la Réduction de DEF. Ses homonymes jouables
  // 1607 et 1609 (« attack multiple enemies at once ») gardent `coups: 4`.
  1618: 2,
  // Lightning Storm de Yennefer : un seul coup, comme le dit la prose
  // (« Attacks all enemies … and leaves a Branding effect »), pour `coups: 2`.
  19113: 1,
};

function coupsFixesCorrigesDe(c: { com2usId: number | null; nom: string }): number | undefined {
  return (c.com2usId == null ? undefined : COUPS_FIXES_CORRIGES_PAR_ID[c.com2usId] ?? COUPS_DU_MODE_DE_LA_FICHE_PAR_ID[c.com2usId]) ??
    COUPS_FIXES_CORRIGES[c.nom];
}

// Sorts dont les coups n'ont PAS tous la même formule ni la même portée.
// `SkillDamageProfile.aoe` est un booléen DU SORT, et `formule`/`coups` ne
// décrivent qu'un seul groupe de coups : la donnée SWARFARM de Blade Surge
// (`0.5*{ATK}`, `coups: 2`, `aoe: false`) ne porte que ses deux coups
// mono-cible ; son troisième coup, en zone, est ABSENT de l'API (« attacks
// all enemies with even more powerful attack on the 3rd attack »).
//
// Curation par IDENTIFIANT du sort, jamais par nom ni par un cas codé en dur
// dans le calcul : la séquence complète, groupe par groupe, dans l'ordre où
// les coups tombent.
//
// Chaque entrée porte en plus l'EMPREINTE de la donnée sur laquelle elle a été
// curée (`formule`, `coups`, `aoe` de la fiche, tels quels) : `skillDamageProfile`
// refuse le sort si la fiche ne la porte plus (données régénérées), plutôt que
// de calculer une séquence périmée. L'empreinte est distincte des groupes :
// d'une fiche à l'autre, la donnée décrit le premier groupe (Blade Surge), toutes les phases en `coups`,
// ou la portée de la seule phase de zone — aucune règle ne relie ces champs
// aux groupes, seule une
// empreinte par entrée tient.
//
// Valeurs fournies par l'utilisateur (valeurs-de-jeu-curees.md) :
// coups 1 et 2 à `0.5 × ATQ` mono-cible (donnée + confirmation), coup 3 à
// `3.0 × ATQ` en zone, cible visée comprise ; même séquence et mêmes skillups,
// troisième coup inclus, pour les cinq identifiants des formes jouables
// (Astar, Iris, Lapis, Lupinus, Lanett) ; `10602` et `10604` couvrent aussi le
// Magic Knight non éveillé qui les partage. `10601`, `10603` et `10605`, portés
// par les seuls non éveillés et l'Imperfect Magic Knight non obtenable, sont
// hors curation. Les lignes d'artéfact suivent la portée de CHAQUE groupe (voir
// `computeSkillDamageDetail`) : 224 sur les coups 1 et 2, 400 sur les trois,
// 411 sur le premier coup du tour seulement (confirmation du 2026-10-02).
//
// ⚠️ Une séquence n'admet pas de coups variables (`hitsRange`), et ses
// porteurs n'ont aucun passif offensif : rien de cela n'est modélisé pour une
// séquence, et `tests/degats-blade-surge.test.ts` (Blade Surge) et
// `tests/degats-valeurs-api.test.ts` (séquences à valeur de l'API) vérifient
// sur le corpus qu'aucun porteur n'en a besoin. Ses effets entre les coups
// sont découpés coup par coup (`decoupeDuSort`).
type SequenceCuree = {
  // La donnée de la fiche sur laquelle la séquence a été curée, telle quelle.
  empreinte: { formule: string; coups: number | null; aoe: boolean };
  // `formule: AUXILIAIRE` : le ratio du groupe est celui de la compétence
  // auxiliaire du sort (`formuleAuxiliaire`), jamais recopié ici. Absent de la
  // donnée, le sort est refusé avec sa raison.
  groupes: readonly { formule: string | typeof AUXILIAIRE; coups: number; zone: boolean; horsLecteurs?: true }[];
};
const AUXILIAIRE = Symbol('formule de la compétence auxiliaire');
const SEQUENCE_BLADE_SURGE: SequenceCuree = {
  empreinte: { formule: '0.5*{ATK}', coups: 2, aoe: false },
  groupes: [
    { formule: '0.5*{ATK}', coups: 2, zone: false },
    { formule: '3.0*{ATK}', coups: 1, zone: true },
  ],
};
const SEQUENCE_PPK_COMBO: SequenceCuree = {
  empreinte: { formule: '1.1*{ATK}', coups: 6, aoe: false },
  groupes: [
    { formule: '1.1*{ATK}', coups: 4, zone: false },
    { formule: '1.1*{ATK}', coups: 2, zone: true },
  ],
};
const SEQUENCE_CRITICAL_LINK: SequenceCuree = {
  empreinte: { formule: '{ATK}*({SPD} + 120)/100', coups: 2, aoe: false },
  groupes: [
    { formule: '{ATK}*({SPD} + 120)/100', coups: 1, zone: false, horsLecteurs: true },
    { formule: '{ATK}*({SPD} + 120)/100', coups: 1, zone: false },
  ],
};
const SEQUENCE_HAIRPIN: SequenceCuree = {
  empreinte: { formule: '3.6*{ATK}', coups: 2, aoe: false },
  groupes: [
    { formule: '3.6*{ATK}', coups: 1, zone: false, horsLecteurs: true },
    { formule: '3.6*{ATK}', coups: 1, zone: false },
  ],
};
const SEQUENCE_BULLET_ASSASSINATION: SequenceCuree = {
  empreinte: { formule: '1.1*{ATK}', coups: 4, aoe: false },
  groupes: [
    { formule: '1.1*{ATK}', coups: 3, zone: true, horsLecteurs: true },
    { formule: '1.1*{ATK}', coups: 1, zone: true },
  ],
};
const SEQUENCES_DE_COUPS_PAR_ID_CONNUS: Record<number, SequenceCuree> = {
  10602: SEQUENCE_BLADE_SURGE, // Astar (19812), Magic Knight feu (19802)
  10604: SEQUENCE_BLADE_SURGE, // Iris (19814), Magic Knight lumière (19804)
  10616: SEQUENCE_BLADE_SURGE, // Lapis (19811)
  10618: SEQUENCE_BLADE_SURGE, // Lupinus (19813)
  10620: SEQUENCE_BLADE_SURGE, // Lanett (19815)

  // Séquences dont la phase de zone n'est chiffrée que par la compétence
  // auxiliaire du sort (`formuleAuxiliaire`) : la fiche ne porte que la
  // phase 1. Règle : la valeur de l'API par défaut, sauf si la prose du sort
  // la contredit — aucune de ces proses ne la contredit. Les phases et leur
  // portée viennent de la prose (« Attacks the enemy … Afterwards, … all
  // enemies ») ; « all enemies » compte la cible visée parmi les ennemis
  // touchés.
  // ⚠️ Non établi, nommé : les skillups de la fiche s'appliquent ici aux deux
  // phases, parce que le calcul recopie le profil sur chaque groupe ; rien ne
  // l'a confirmé pour ces sorts (contrairement à Blade Surge). Sur la phase 1
  // seule, Abigail et Emily vaudraient `3,5 × 1,25 + 4,5` au lieu de
  // `(3,5 + 4,5) × 1,25` (8,875 contre 10, −11 %), M. BISON et Sagar
  // `4,0 × 1,15 + 5,2` au lieu de `(4,0 + 5,2) × 1,15` (9,8 contre 10,58,
  // −7 %) ; relevés R1/R2 du contrôle
  // 13b-sequences-zone.
  // Fatal Extinctive Bullet — Abigail (22911). Donnée : la phase 1 seule ;
  // auxiliaire 13316 `4.5*{ATK}`.
  13311: {
    empreinte: { formule: '3.5*{ATK}', coups: 1, aoe: false },
    groupes: [
      { formule: '3.5*{ATK}', coups: 1, zone: false },
      { formule: AUXILIAIRE, coups: 1, zone: true },
    ],
  },
  // Fatal Mortar Bullet — Scarlett (22912). Même forme que ses sœurs ;
  // auxiliaire 13317 `4.5*{ATK}`. Le +25 % par effet sur la cible de la phase
  // de zone est compté (`BONUS_PAR_EFFET_CIBLE_PAR_ID_CONNUS[13312]`).
  13312: {
    empreinte: { formule: '3.5*{ATK}', coups: 1, aoe: false },
    groupes: [
      // Le +25 % par effet de la cible ne vaut que pour la phase de zone
      // (`BONUS_PAR_EFFET_CIBLE_PAR_ID_CONNUS[13312]`).
      { formule: '3.5*{ATK}', coups: 1, zone: false, horsLecteurs: true },
      { formule: AUXILIAIRE, coups: 1, zone: true },
    ],
  },
  // Fatal Armor Bullet — Emily (22914). Donnée : la phase 1 seule ;
  // auxiliaire 13319 `4.5*{ATK}`.
  13314: {
    empreinte: { formule: '3.5*{ATK}', coups: 1, aoe: false },
    groupes: [
      { formule: '3.5*{ATK}', coups: 1, zone: false },
      { formule: AUXILIAIRE, coups: 1, zone: true },
    ],
  },
  // Head Press — M. BISON (24213 ; 24203 non éveillé). Donnée : `coups: 2`
  // compte les deux phases, `aoe: false` est la portée de la phase 1 ; la
  // prose décrit une attaque sur l'ennemi, puis une sur tous les ennemis.
  // Auxiliaire 14116 `5.2*{ATK}`.
  14113: {
    empreinte: { formule: '4.0*{ATK}', coups: 2, aoe: false },
    groupes: [
      { formule: '4.0*{ATK}', coups: 1, zone: false },
      { formule: AUXILIAIRE, coups: 1, zone: true },
    ],
  },
  // Great Sword of the End — Sagar (24713 ; 24703 non éveillé). Donnée :
  // `coups: 2` compte les deux phases, `aoe: true` est la portée de la phase
  // de zone ; même prose que Head Press. Auxiliaire 14616 `5.2*{ATK}`.
  14613: {
    empreinte: { formule: '4.0*{ATK}', coups: 2, aoe: true },
    groupes: [
      { formule: '4.0*{ATK}', coups: 1, zone: false },
      { formule: AUXILIAIRE, coups: 1, zone: true },
    ],
  },
  // Undefeated Warrior — Kuna (18715). Donnée : `3.8*{ATK}`, un coup, `aoe:
  // true` ; auxiliaire 9516 `3.0*{ATK}`. Le premier coup frappe une cible à
  // 3,8 × ATQ, le second tous les ennemis à 3,0 × ATQ (utilisateur,
  // 2026-10-17, valeurs-de-jeu-curees.md).
  9515: {
    empreinte: { formule: '3.8*{ATK}', coups: 1, aoe: true },
    groupes: [
      { formule: '3.8*{ATK}', coups: 1, zone: false },
      { formule: AUXILIAIRE, coups: 1, zone: true },
    ],
  },

  // ── Séquences de l'utilisateur (2026-11-02) : la portée des coups, ou le seul
  // coup qui lit les effets de la cible. Même ratio pour tous les coups. ──
  // PPK Combo (RYU ténèbres) et Chain Combo Attack (Vancliffe) : « Attacks 6
  // times … the 4th hit stuns and decreases Defense … Afterwards, attacks all
  // enemies 2 more times, where the 5th hit … decreases Defense » — 4 coups sur
  // la cible, puis 2 en zone ; les autres ennemis ne reçoivent que les coups 5 et 6.
  13915: SEQUENCE_PPK_COMBO,
  14415: SEQUENCE_PPK_COMBO,
  // Tempest Sword (Lupinus) : « Attacks the enemy target 2 times … Afterwards,
  // attacks all enemies » — le 3ᵉ coup, en zone, au ratio des deux premiers
  // (valeurs-de-jeu-curees.md, « Tempest Sword de Lupinus ») ; la donnée
  // `aoe: true` est la portée de ce coup.
  10613: {
    empreinte: { formule: '{ATK} + 0.06*{Target MAX HP}', coups: 2, aoe: true },
    groupes: [
      { formule: '{ATK} + 0.06*{Target MAX HP}', coups: 2, zone: false },
      { formule: '{ATK} + 0.06*{Target MAX HP}', coups: 1, zone: true },
    ],
  },
  // Critical Link (Savannah, Narsha) : « Attacks the enemy with the beast 2
  // times. The beast's attack changes all beneficial effects … to Continuous
  // Damage, and the rider's attack inflicts damage that increases by 15% for
  // each harmful effect » — le coup 1 (la bête) ne lit pas les effets, le coup
  // 2 (le cavalier) oui.
  13608: SEQUENCE_CRITICAL_LINK,
  13609: SEQUENCE_CRITICAL_LINK,
  // Hairpin: Black Flash (Nobara ténèbres) et Exorcist Shuriken Formation (Aya
  // ténèbres) : « the second hit deals damage that increases by 100% if the
  // target has a harmful effect » — le coup 2 seul.
  20315: SEQUENCE_HAIRPIN,
  20915: SEQUENCE_HAIRPIN,
  // Bullet Assassination (Nina lumière) et Shining Butterfly (Shasha lumière) :
  // « Attacks all enemies 4 times … the last hit deals additional damage by 25%
  // of their MAX HP … if the target is granted with a harmful effect » — le
  // dernier coup seul ; tous en zone.
  22714: SEQUENCE_BULLET_ASSASSINATION,
  23214: SEQUENCE_BULLET_ASSASSINATION,
};

/**
 * Ce sort peut-il être calculé sur la cible secondaire (« Dégâts sur les
 * autres ennemis », `DamageSetup.cibleDegatsParSort`) ? Seulement si sa
 * séquence curée porte au moins un coup de zone. Table de capacité lue par
 * l'identifiant seul, sans monstre chargé.
 */
export function cibleSecondairePriseEnCharge(skillCom2usId: number): boolean {
  // Une séquence TOUTE de zone (Bullet Assassination) frappe la cible visée et
  // les autres ennemis des mêmes coups : rien à distinguer.
  const groupes = SEQUENCES_DE_COUPS_PAR_ID_CONNUS[skillCom2usId]?.groupes;
  return !!groupes && groupes.some((g) => g.zone) && groupes.some((g) => !g.zone);
}

/**
 * Ce qu'une séquence curée dit d'elle-même, en une ligne : « 2 coups · Cible
 * unique, puis 1 coup · Zone ». Une seule expression pour le résumé du sort à
 * l'écran (`resumeSort`, DamageSetupCard.tsx) et la ligne du sort du CLI
 * (optimizer-search.ts), pour qu'ils ne puissent pas se contredire. Ne dépend
 * que de la donnée, jamais de la cible choisie.
 */
export function resumeSequenceDeCoups(sequence: readonly Pick<GroupeDeCoups, 'coups' | 'zone'>[], t: Dictionnaire): string {
  const r = t.degats.resume;
  return sequence.map((g) => `${r.coups(g.coups, false)} · ${g.zone ? r.zone : r.cibleUnique}`).join(r.puisSequence);
}

// ── Attaques conjointes ──────────────────────────────────────────────────
//
// Règle générale : une compétence ACTIVE à formule portant l'effet SWARFARM
// `Ally Attack` est un sort coopératif du monstre, toujours une attaque
// conjointe (décision de l'utilisateur, 2026-10-16). Les deux tables
// ci-dessous en sont les EXCEPTIONS curées, jamais une liste blanche : un sort
// coopératif nouveau à effet `Ally Attack` est reconnu sans curation.
// Spec : docs/02-app/degats-reels/feat-attaques-conjointes.md.
//
// ⚠️ Les familles Chakram Dancer et Boomerang Warrior SORTENT de cette règle
// (`SORTS_DES_FAMILLES_COOPERATIVES_PAR_ID`, plus bas) : leurs attaques ne
// sont conjointes que si un monstre de l'autre famille est au combat, ce que
// dit l'interrupteur « Attaque conjointe », allumé par défaut.
//
// « À formule » = la formule que RETIENT le calcul (`formuleRetenue` : celle de
// `FORMULES_CUREES_PAR_ID`, sinon celle de la fiche, sinon celle de sa
// compétence auxiliaire), décision de l'utilisateur (2026-10-16).
// Purification, Cooperation! (21415) et Rite of Ashes (22015) portent `Ally
// Attack` sans formule dans leur fiche : le ratio de leur auxiliaire (4,5 ×
// ATQ, l'attaque du monstre seule) les rend conjoints.

// INCLUSION — sorts coopératifs à formule dont la donnée ne porte pas
// `Ally Attack`, rangés parmi les attaques conjointes par l'utilisateur
// (2026-10-16). Un identifiant, jamais un nom : Cutting Magic de Lisa et
// Neostone Agent feu (10907, même nom, même ratio) n'en est pas.
const SORTS_COOPERATIFS_SANS_EFFET_PAR_ID: ReadonlySet<number> = new Set([
  10910, // Cutting Magic — Sylvia, Neostone Agent ténèbres
]);

// FAMILLES COOPÉRATIVES — Chakram Dancer (skillGroupId 21900) et Boomerang
// Warrior (22000) : TOUS leurs sorts offensifs sont des attaques conjointes
// seulement si un monstre de l'autre famille est au combat (décision de
// l'utilisateur, 2026-10-16). Le réglage ne voit pas l'équipe : c'est
// l'interrupteur « Attaque conjointe », proposé sur chacun de ces sorts et
// allumé quand le champ est absent (`setup.attaqueConjointe !== false`).
// Relevé sur les 21 fiches des deux familles : les 22 compétences actives à
// formule (les quatre Spirit Focus, sans formule, ne frappent pas ; les quatre
// passifs ne sont pas des sorts). Liste fermée, par identifiant, faute de
// discriminant dans la compétence (la famille est celle du monstre) : l'effet
// `Ally Attack` en prendrait 18 et manquerait les 4 qui ne le portent pas. Un
// sort nouveau de ces familles n'y entre que par curation. Aucune fiche hors
// des deux familles ne porte ces identifiants.
const SORTS_DES_FAMILLES_COOPERATIVES_PAR_ID: ReadonlySet<number> = new Set([
  12601, 12602, 12603, 12604, 12605, // Crescent Moon Slash (S1) — Chakram Dancer
  12607, 12609, // Chakram Crush (S2) — Chakram Dancer feu, lumière
  12608, // Double Strike (S2) — Chakram Dancer vent (sans `Ally Attack`)
  12611, // Deadly Dance (S3) — Chakram Dancer eau
  12613, // Massacre Dance (S3) — Chakram Dancer vent
  12615, // Moonlight Blow (S3) — Chakram Dancer ténèbres (sans `Ally Attack`)
  12701, 12702, 12703, 12704, 12705, // Returning Boomerang (S1) — Boomerang Warrior
  12706, 12710, // Triple Strike (S2) — Boomerang Warrior eau, ténèbres
  12707, // Boomerang Crush (S2) — Boomerang Warrior feu
  12712, // Flame Drive (S3) — Boomerang Warrior feu (sans `Ally Attack`)
  12713, // Vacuum Boomerang (S3) — Boomerang Warrior vent (sans `Ally Attack`)
  12714, // Lightning Flash (S3) — Boomerang Warrior lumière
]);

/** Le sort est-il une attaque des familles Chakram Dancer et Boomerang Warrior ? */
export function estSortDesFamillesCooperatives(c: Competence): boolean {
  return c.com2usId != null && !c.passif && SORTS_DES_FAMILLES_COOPERATIVES_PAR_ID.has(c.com2usId);
}

// EXCLUSION — compétences dont l'effet `Ally Attack` ne désigne pas une
// attaque du monstre lui-même. Toutes deux sont des passifs sans formule, que
// la règle écarte déjà : la table les garde si une donnée régénérée leur
// prêtait une formule.
const ALLY_ATTACK_SANS_ATTAQUE_DU_MONSTRE_PAR_ID: ReadonlySet<number> = new Set([
  10915, // Best Partner (Passive) — Sylvia : « A randomly selected ally also attacks »
  12711, // Female Warrior (Passive) — Sabrina : l'effet partagé avec Chakram Dancer
]);

/**
 * Le sort est-il un sort coopératif du monstre, toujours conjoint ? Règle et
 * exceptions ci-dessus ; jamais un sort des familles coopératives, dont le
 * caractère conjoint dépend de l'interrupteur.
 */
export function estSortCooperatif(c: Competence): boolean {
  if (c.com2usId == null || ALLY_ATTACK_SANS_ATTAQUE_DU_MONSTRE_PAR_ID.has(c.com2usId)) return false;
  if (c.passif || estSortDesFamillesCooperatives(c)) return false;
  if (SORTS_COOPERATIFS_SANS_EFFET_PAR_ID.has(c.com2usId)) return true;
  return formuleRetenue(c) !== '' && c.effets.some((e) => e.nom === 'Ally Attack');
}

// Le contexte d'une attaque conjointe — chacun avec ses lignes d'artéfact
// (spec, « Ce que change une attaque conjointe »).
export type ContexteAttaqueConjointe = 'propre' | 'appelee-par-allie' | 'appelee-par-sort';

// D'où vient l'attaque calculée : le sort choisi lui-même, ou une contribution
// qui le SUIT dans le même calcul (passif offensif, attaque appelée de
// `ATTAQUES_APPELEES_PAR_DECLENCHEUR`).
export type CheminDeLAttaque = 'sort-choisi' | 'suite-du-sort';

/**
 * LA porte des attaques conjointes : l'attaque calculée est-elle conjointe, et
 * dans quel contexte ? `null` = non. Seule expression de la règle : le calcul
 * la lit, l'écran, le CLI et le Worker aussi, jamais une seconde copie.
 *
 * - `propre` : sort coopératif du monstre (`sortCooperatif`), quel que soit le
 *   chemin. 224 suit la portée, 411 le premier coup du tour. Aussi : un sort
 *   des familles Chakram Dancer et Boomerang Warrior
 *   (`sortDesFamillesCooperatives`), interrupteur allumé ou ABSENT
 *   (`setup.attaqueConjointe !== false`) ; éteint, il n'est pas conjoint.
 *   Pour leurs S1 seulement, la seconde vignette « Pendant le tour d'un
 *   allié » allumée (`setup.pendantTourAllie === true`) les range dans
 *   `appelee-par-allie` (décision de l'utilisateur, 2026-10-16) ; sans effet
 *   quand l'interrupteur des familles est éteint, ni sur leurs S2/S3.
 * - `appelee-par-sort` : S1 appelé par un sort coopératif sans dégâts propres
 *   (`appeleParSortCooperatif`, posé par `sortsCooperatifsQuiAppellentDeLaFiche`),
 *   pendant le tour du monstre. 224 suit la portée du S1 ; 411 s'applique, le
 *   déclencheur ne frappant pas ; le S1 reçoit la ligne de SON slot
 *   (`competenceQuiFrappe`, lu par `artifactCritDamagePoints`).
 * - `appelee-par-allie` : le S1 CHOISI, non coopératif, interrupteur
 *   « Attaque conjointe » allumé (`setup.attaqueConjointe === true`) : appelé
 *   par un allié, hors du tour du monstre. 224 ne s'applique pas, 411 si.
 *   Sans effet sur tout autre sort, ni sur un S1 qui suit le sort choisi.
 *
 * Un passif n'est jamais une attaque conjointe. 209 et 225 comptent dans les
 * trois contextes, 208 dans aucun.
 */
export function contexteAttaqueConjointe(
  profile: ProfilPourLaPorte,
  setup: ReglagePourLaPorte,
  chemin: CheminDeLAttaque
): ContexteAttaqueConjointe | null {
  if (profile.passif) return null;
  if (profile.appeleParSortCooperatif) return 'appelee-par-sort';
  if (profile.sortCooperatif) return 'propre';
  if (profile.sortDesFamillesCooperatives) {
    if (setup.attaqueConjointe === false) return null;
    // Allumée, l'attaque a lieu pendant le tour du monstre (224 selon la
    // portée, 411), sauf un S1 que l'utilisateur place pendant le tour d'un
    // allié : hors du tour du monstre, sans 224 (décision de l'utilisateur,
    // 2026-10-16). Les S1 des deux familles sont les seuls sorts de slot 1 de
    // leur table (`12601`-`12605`, `12701`-`12705`, vérifié sur le corpus).
    return profile.slot === 1 && setup.pendantTourAllie === true ? 'appelee-par-allie' : 'propre';
  }
  if (chemin === 'sort-choisi' && profile.slot === 1 && setup.attaqueConjointe === true) return 'appelee-par-allie';
  return null;
}

type ProfilPourLaPorte = Pick<
  SkillDamageProfile,
  'passif' | 'slot' | 'sortCooperatif' | 'sortDesFamillesCooperatives' | 'appeleParSortCooperatif'
>;

// Les seuls champs du réglage que lit la porte.
type ReglagePourLaPorte = Pick<DamageSetup, 'attaqueConjointe' | 'pendantTourAllie'>;

/**
 * L'interrupteur « Attaque conjointe » du sort choisi : `null` s'il n'est pas
 * proposé (l'allumer ou l'éteindre ne change rien), sinon son état et son
 * défaut. Dérivé de la porte, jamais une copie de la règle : proposé quand la
 * porte rend deux contextes différents selon l'interrupteur ; allumé par
 * défaut quand la porte, champ absent, rend le contexte de l'interrupteur
 * allumé. Lu par l'écran et par la ligne du CLI.
 *
 * - `cas` : pourquoi il est proposé — `familles-cooperatives` (un monstre de
 *   l'autre famille est au combat ; allumé par défaut) ou `appele-par-un-allie`
 *   (S1 ordinaire appelé hors du tour du monstre ; éteint par défaut) ;
 * - `allume` : son état pour ce réglage, défaut compris ;
 * - `allumeParDefaut` : son état quand le champ est absent.
 *
 * Le reste du réglage est tenu tel quel (la seconde vignette, plus bas) : sur
 * un S1 des familles placé pendant le tour d'un allié, l'interrupteur allumé
 * rend `appelee-par-allie`, pas `propre`, et reste allumé.
 */
export interface InterrupteurAttaqueConjointe {
  cas: 'familles-cooperatives' | 'appele-par-un-allie';
  allume: boolean;
  allumeParDefaut: boolean;
}

export function interrupteurAttaqueConjointe(
  profile: ProfilPourLaPorte,
  setup: ReglagePourLaPorte
): InterrupteurAttaqueConjointe | null {
  const siAllume = contexteAttaqueConjointe(profile, { ...setup, attaqueConjointe: true }, 'sort-choisi');
  if (siAllume === contexteAttaqueConjointe(profile, { ...setup, attaqueConjointe: false }, 'sort-choisi')) return null;
  return {
    cas: profile.sortDesFamillesCooperatives ? 'familles-cooperatives' : 'appele-par-un-allie',
    allume: contexteAttaqueConjointe(profile, setup, 'sort-choisi') === siAllume,
    allumeParDefaut: contexteAttaqueConjointe(profile, { ...setup, attaqueConjointe: undefined }, 'sort-choisi') === siAllume,
  };
}

/**
 * La seconde vignette « Pendant le tour d'un allié » du sort choisi : `null`
 * si elle n'est pas proposée, sinon son état et son défaut. Dérivée de la
 * porte comme `interrupteurAttaqueConjointe`, jamais une copie de la règle :
 * proposée quand, le reste du réglage tenu, l'allumer et l'éteindre donnent
 * deux contextes différents. C'est le cas d'un S1 des familles Chakram Dancer
 * et Boomerang Warrior dont l'interrupteur « Attaque conjointe » est allumé
 * (défaut compris), et de lui seul : interrupteur éteint, ou S2/S3, ou S1
 * ordinaire, le champ est sans effet. Lue par l'écran et par la ligne du CLI.
 */
export interface VignettePendantTourAllie {
  allume: boolean;
  allumeParDefaut: boolean;
}

export function vignettePendantTourAllie(profile: ProfilPourLaPorte, setup: ReglagePourLaPorte): VignettePendantTourAllie | null {
  const siAllume = contexteAttaqueConjointe(profile, { ...setup, pendantTourAllie: true }, 'sort-choisi');
  if (siAllume === contexteAttaqueConjointe(profile, { ...setup, pendantTourAllie: false }, 'sort-choisi')) return null;
  return {
    allume: contexteAttaqueConjointe(profile, setup, 'sort-choisi') === siAllume,
    allumeParDefaut: contexteAttaqueConjointe(profile, { ...setup, pendantTourAllie: undefined }, 'sort-choisi') === siAllume,
  };
}

/**
 * Ce que la ligne du sort du CLI dit de l'attaque conjointe, sans le tiret :
 * `null` quand le sort choisi n'a pas d'interrupteur ou qu'il est éteint. Lit
 * la seule `interrupteurAttaqueConjointe`, et `vignettePendantTourAllie` pour
 * un S1 des familles placé pendant le tour d'un allié.
 */
export function mentionAttaqueConjointe(profile: ProfilPourLaPorte, setup: ReglagePourLaPorte, t: Dictionnaire): string | null {
  const interrupteur = interrupteurAttaqueConjointe(profile, setup);
  if (!interrupteur?.allume) return null;
  const c = t.degats.conjointe;
  if (interrupteur.cas === 'appele-par-un-allie') return c.appelee;
  return vignettePendantTourAllie(profile, setup)?.allume ? c.familleTourAllie : c.famille;
}

/**
 * Les artéfacts tels qu'ils comptent pour l'attaque calculée, selon son
 * contexte (`contexteAttaqueConjointe`) : 209 et 225 remis à 0 hors d'une
 * attaque conjointe ; 224 remis à 0 pour un S1 appelé par un allié, hors du
 * tour du monstre. Rend l'objet reçu quand rien ne change : aucune allocation
 * dans la boucle de l'optimiseur pour une paire sans ces lignes.
 */
export function artefactsSelonContexteConjoint(
  artefacts: ArtifactDamageProfile,
  contexte: ContexteAttaqueConjointe | null
): ArtifactDamageProfile {
  if (contexte === null) {
    return artefacts.degatsAttaqueConjointePct === 0 ? artefacts : { ...artefacts, degatsAttaqueConjointePct: 0 };
  }
  if (contexte === 'appelee-par-allie' && artefacts.cdPointsMonoCible !== 0) return { ...artefacts, cdPointsMonoCible: 0 };
  return artefacts;
}

/**
 * Profil de dégâts d'une compétence, ou `null` si elle n'inflige pas de
 * dégâts calculables. Ne lève jamais.
 */
export function skillDamageProfile(c: Competence): SkillDamageProfile | SkillDamageUnsupported | null {
  if (c.passif || c.com2usId == null || estSoinSansDegats(c)) return null;
  // Un sort sans attaque (`SORTS_SANS_ATTAQUE_PAR_ID`) est masqué, comme un
  // soin : `null`, jamais un refus avec raison.
  if (SORTS_SANS_ATTAQUE_PAR_ID.has(c.com2usId)) return null;
  // Garde « formule vide » sur la formule RETENUE (même forme que
  // `monsterOffensivePassives`) : une fiche à `formule: ""` reste sans profil,
  // sauf si `FORMULES_CUREES_PAR_ID` ou sa compétence auxiliaire lui en
  // donne une.
  const brut = formuleRetenue(c);
  if (!brut) return null;
  const entete = { skillCom2usId: c.com2usId, slot: c.slot ?? 0, nom: c.nom, description: c.description };
  const fixed = RE_FIXED.test(brut) || estBombeSansCoupDirect(c);
  const analyse = analyser(brut.replace(RE_FIXED, '').trim());
  if (!analyse) {
    return { ...entete, raison: 'Formule non prise en charge par le calcul de dégâts.' };
  }
  const formuleFixeAdditionnelle = COMPOSANTES_FIXES_ADDITIONNELLES_PAR_ID[c.com2usId];
  const analyseFixeAdditionnelle = formuleFixeAdditionnelle ? analyser(formuleFixeAdditionnelle) : null;
  if (formuleFixeAdditionnelle && !analyseFixeAdditionnelle) {
    return { ...entete, raison: 'La composante fixe de ces dégâts n’est pas prise en charge.' };
  }
  // Une formule qui ne dépend d'AUCUNE stat de l'attaquant (dégâts purement
  // fixes, ou fonction de la seule cible) reste calculable, mais optimiser
  // les runes dessus n'a aucun sens : toutes les combinaisons donneraient le
  // même nombre. On le dit plutôt que de laisser chercher pour rien.
  if (!analyse.variables.some((v) => VARIABLE_STAT[v]) && !DEGATS_FIXES_SANS_STAT_PROPRE_PRIS_EN_CHARGE.has(c.com2usId)) {
    return { ...entete, raison: 'Ces dégâts ne dépendent d’aucune statistique du monstre.' };
  }
  // Séquence curée (voir `SEQUENCES_DE_COUPS_PAR_ID_CONNUS`) : la fiche doit
  // porter l'empreinte telle quelle (formule de la DONNÉE, avant toute formule
  // curée ; coups ; portée), sinon la curation est périmée — refus explicite,
  // jamais un calcul sur une séquence fausse.
  const sequenceCuree = SEQUENCES_DE_COUPS_PAR_ID_CONNUS[c.com2usId];
  let sequenceDeCoups: GroupeDeCoups[] | undefined;
  if (sequenceCuree) {
    const { empreinte, groupes } = sequenceCuree;
    if (
      groupes.length === 0 ||
      empreinte.formule !== (c.formule ?? '').trim() ||
      empreinte.coups !== c.coups ||
      empreinte.aoe !== c.aoe
    ) {
      return { ...entete, raison: 'La séquence de coups curée pour ce sort ne correspond plus à ses données.' };
    }
    sequenceDeCoups = [];
    for (const groupe of groupes) {
      const formule = groupe.formule === AUXILIAIRE ? formuleAuxiliaire(c) : groupe.formule;
      if (!formule) return { ...entete, raison: 'La compétence auxiliaire qui chiffre une phase de ce sort manque à ses données.' };
      const analyseGroupe = analyser(formule);
      if (!analyseGroupe) return { ...entete, raison: 'La séquence de coups curée pour ce sort n’est pas prise en charge.' };
      sequenceDeCoups.push({ ...groupe, formule, ...analyseGroupe });
    }
  }

  let skillupDamagePct = 0;
  for (const a of c.ameliorations) {
    // ⚠️ `trim()` : des lignes du corpus traînent un `\r` (même piège que
    // `paliersRechargement`), sans quoi la reconnaissance échoue en silence.
    const m = RE_DAMAGE_UP.exec(a.trim());
    if (m) skillupDamagePct += Number(m[1]);
  }

  const coupsVariables = plageDeCoupsDe(c);
  const ignoreDefSelonVit = IGNORE_DEF_SELON_VIT_CONNUS[c.nom];
  // La VIT du monstre optimisé pèse sur ce sort MÊME si sa formule ne lit
  // aucune variable de VIT (`4.7*{ATK}` seul) — l'ignore-DEF, lui, en
  // dépend. `Relative SPD` ajoutée à `variables` fait suivre ça partout
  // (champ « VIT adversaire » à l'écran, `damageRelevantStats`) sans
  // dupliquer la logique.
  const variablesBase = ignoreDefSelonVit
    ? Array.from(new Set([...analyse.variables, 'Relative SPD' as const]))
    : analyse.variables;
  // Les variables de TOUS les groupes d'une séquence : l'écran et
  // `damageRelevantStats` lisent ce que le sort consomme en entier.
  const variables = Array.from(new Set([
    ...variablesBase,
    ...(analyseFixeAdditionnelle?.variables ?? []),
    ...(sequenceDeCoups ?? []).flatMap((g) => g.variables),
  ]));
  // `coups` vaut `null` sur quelques fiches : un sort qui inflige des
  // dégâts en frappe au moins une fois. Un sort à coups VARIABLES connu
  // retombe sur son minimum — jamais une surestimation par défaut, comme
  // partout ailleurs dans ce module — SAUF `defaut` explicitement curé
  // (Julie : voir `COUPS_VARIABLES_CONNUS`).
  const hits = coupsVariables
    ? coupsVariables.defaut ?? coupsVariables.min
    : coupsFixesCorrigesDe(c) ?? (c.coups && c.coups > 0 ? c.coups : 1);
  // Les rangs curés ne valent que pour le nombre de coups qu'ils supposent :
  // des données régénérées qui en annonceraient un autre (ou une plage) font
  // refuser le sort, avec sa raison, plutôt qu'appliquer des rangs faux.
  const bonusParEffetCible = BONUS_PAR_EFFET_CIBLE_PAR_ID_CONNUS[c.com2usId] ?? BONUS_PAR_EFFET_CIBLE_CONNUS[c.nom];
  const brutDuSort = BRUT_PAR_EFFET_CIBLE_PAR_ID[c.com2usId];
  const brutParEffetCible: BrutParEffetCibleProfile | undefined = brutDuSort
    ? { ...brutDuSort, cle: c.com2usId, nom: c.nom }
    : undefined;
  const conditionsCombat = CONDITIONS_COMBAT_PAR_ID_CONNUS[c.com2usId] ?? CONDITIONS_COMBAT_CONNUS[c.nom];
  const ignoreDefAPartirDuCoup = IGNORE_DEF_A_PARTIR_DU_COUP_PAR_ID[c.com2usId];
  if (ignoreDefAPartirDuCoup && (coupsVariables || hits !== ignoreDefAPartirDuCoup.coups)) {
    return { ...entete, raison: 'Le nombre de coups ne correspond plus à la règle d’ignore DEF curée pour ce sort.' };
  }
  return {
    ...entete,
    ...(estSortCooperatif(c) ? { sortCooperatif: true as const } : {}),
    ...(estSortDesFamillesCooperatives(c) ? { sortDesFamillesCooperatives: true as const } : {}),
    icone: c.icone,
    formule: brut,
    hits,
    hitsRange: coupsVariables,
    aoe: porteeRetenue(c),
    // ⚠️ `ignoreDefSelonVit` prévaut : SWARFARM tague Concentrated Stab d'un
    // effet « Ignore DEF » PLEIN (`quantite: 100`), la nuance « selon l'écart
    // de VIT » vivant uniquement dans son champ `note` en texte libre, jamais
    // lu ailleurs. Sans ce garde-fou, ce booléen aurait fait ignorer 100 % de
    // la DEF EN PERMANENCE, y compris face à une cible plus rapide.
    // ⚠️ `ignoreDefAPartirDuCoup` prévaut de même : les Blade Dancers portent
    // l'effet « Ignore DEF », mais leur condition (« If enemy ATB at 0 ») ne
    // vaut qu'à partir d'un coup choisi — le calcul coup par coup s'en charge.
    ignoreDef:
      !ignoreDefSelonVit &&
      !ignoreDefAPartirDuCoup &&
      !IGNORE_DEF_CONDITIONNEL_PAR_ID.has(c.com2usId) &&
      (c.effets.some((e) => e.nom === 'Ignore DEF') || IGNORE_DEF_COMPLET_CONNUS.has(c.nom)),
    ignoreDefSelonVit,
    ignoreDefAPartirDuCoup,
    ...(IGNORE_DEF_PAR_COUP_CHOISI_PAR_ID.has(c.com2usId) ? { ignoreDefParCoupChoisi: true as const } : {}),
    appliqueDefBreak: c.effets.some((e) => e.nom === 'Decrease DEF' && !e.surSoi),
    fixed,
    composanteFixeAdditionnelle: analyseFixeAdditionnelle
      ? { formule: formuleFixeAdditionnelle, ...analyseFixeAdditionnelle }
      : undefined,
    bonusElementaireSurFixe: !DEGATS_FIXES_SANS_BONUS_ELEMENTAIRE.has(c.com2usId),
    critiqueGaranti: CRITIQUES_GARANTIS_INCONDITIONNELS.has(c.com2usId),
    bombe: estBombeSansCoupDirect(c),
    skillupDamagePct,
    bonusParEffetCible,
    bonusParEffetPropre: BONUS_PAR_EFFET_PROPRE_CONNUS[c.nom],
    conditionsCombat,
    critRatePoints: CRIT_RATE_PROPRE_CONNUS[c.nom],
    critDamagePoints: CRIT_DAMAGE_PROPRE_PAR_ID_CONNUS[c.com2usId] ?? CRIT_DAMAGE_PROPRE_CONNUS[c.nom],
    bonusStackPropre: BONUS_STACK_PROPRE_PAR_ID_CONNUS[c.com2usId] ?? BONUS_STACK_PROPRE_CONNUS[c.nom],
    brutParEffetCible,
    // Le lecteur monstre-wide et les passifs poseurs s'ajoutent dans
    // `monsterDamageSkills`.
    effetsEntreCoups: effetsEntreCoupsDuSort(
      c,
      coupsMaxDuProfil({ hits, hitsRange: coupsVariables, sequenceDeCoups }),
      lecteursDuProfil({ bonusParEffetCible, conditionsCombat, brutParEffetCible, variables, ignoreDefSelonVit })
    ),
    bonusConditionnelPropre:
      BONUS_CONDITIONNEL_PROPRE_PAR_ID_CONNUS[c.com2usId] ??
      BONUS_CONDITIONNEL_PROPRE_CONNUS[c.nom] ??
      BONUS_CONDITIONNEL_AUDIT_PAR_ID_CONNUS[c.com2usId] ??
      BONUS_CONDITIONNEL_AUDIT_CONNUS[c.nom],
    bonusCoefficientParCompteur: BONUS_COEFFICIENT_PAR_COMPTEUR_CONNUS[c.nom],
    sequenceDeCoups,
    variables,
    noeud: analyse.noeud,
  };
}

export function estPrisEnCharge(p: SkillDamageProfile | SkillDamageUnsupported): p is SkillDamageProfile {
  return 'noeud' in p;
}

// ── Passifs offensifs (dégâts supplémentaires hors des 3 sorts actifs) ───
// ⚠️ **Beaucoup de monstres infligent des dégâts par un PASSIF** (Feng Yan,
// Sia, Roid…), non comptés comme un sort : `skillDamageProfile` exclut
// explicitement `c.passif`. Le champ `formule` de SWARFARM porte bien le
// coefficient de certains d'entre eux (`analyser` sait les lire, exactement
// comme un sort actif) — ce qu'il NE PORTE JAMAIS, c'est la CONDITION de
// déclenchement, toujours en prose libre dans `description`
// (« whenever you attack », « if the enemy is under Defense reduction… »).
// Cette section CURE donc, à la main, PAR NOM DE SORT (jamais par monstre —
// plusieurs monstres partagent le même passif), quels passifs à formule ont
// été vérifiés utilisables et COMMENT — voir docs/02-app/degats-reels/
// pour la liste complète, la méthode (script jetable rejouant `analyser`
// sur les ~2984 fiches du corpus) et le répertoire des sorts écartés.
//
// ⚠️ **La formule elle-même n'est JAMAIS recopiée ici** : elle continue de
// venir de `Competence.formule`, relue et validée par le même `analyser`
// que les sorts actifs à chaque appel de `monsterOffensivePassives` — si
// SWARFARM corrige un coefficient demain, la valeur suit sans toucher cette
// liste. Seule la CATÉGORISATION (qui ne peut PAS être déduite du champ
// `formule`) est curée. **Exception, et pas dans cette liste** : quand la
// fiche ne porte AUCUNE formule (ou une fausse), elle vient de sa compétence
// auxiliaire, ou de `FORMULES_CUREES_PAR_ID` par identifiant et avec sa
// source — la même lecture que pour un sort actif (`formuleRetenue`) : Tempest
// (`3213`, `formule: ""`) prend celle de son auxiliaire. Sans l'une ni
// l'autre, un passif sans formule reste ignoré.
//
// ⚠️ **Trois catégories, jamais une case « actif » à deviner** :
// - `toujours` : le texte ne pose AUCUNE condition de combat (« whenever you
//   attack », « when using a skill on your turn ») — compté d'office, pas de
//   bouton, comme le sort actif choisi lui-même.
// - `bonus` : la formule de base est TOUJOURS acquise, mais le texte ajoute
//   un pourcentage de dégâts FIXE sous condition (« +100% si cible
//   Lumière ») — un bouton bascule CE bonus précis, désactivé par défaut.
//   ⚠️ **`dejaInclus`** : sur certains passifs, `Competence.formule` porte
//   directement le cas MAJORÉ (le bonus déjà appliqué), pas le cas de base —
//   Dominic/Weapon Master (« Improvisation ») : `2.2*{ATK} (Fixed)` = 100 %
//   de base × (1 + 120 % si PV > 50 %), aucune formule séparée pour le cas de
//   base. Décoché par défaut (même discipline pessimiste que les autres
//   `bonus`), la contribution est alors DIVISÉE par `1 + pct/100` plutôt que
//   MULTIPLIÉE — l'inverse de l'opération habituelle, jamais une réécriture
//   de `formule` (qui reste, comme toujours, EXACTEMENT ce que SWARFARM
//   donne — voir plus haut).
// - `conditionnel` : le texte pose une condition sur le DÉCLENCHEMENT
//   lui-même, pas seulement sa magnitude — un bouton pour le passif entier,
//   désactivé par défaut, quand la condition ne se modélise PAS (attribut de
//   la cible, PV de l'attaquant…).
// - `defBreak` : cas particulier ENTIÈREMENT modélisable de `conditionnel`.
//   La condition porte sur la présence d'une réduction de Défense, et la
//   difficulté signalée à l'origine (le sort du monstre pose LUI-MÊME cette
//   réduction, donc « avant » ≠ « après » dans le même tour) se résout avec
//   UN seul réglage supplémentaire (`defBreakParLeSort`) plutôt qu'un bouton
//   par passif : `moment` dit à quel instant le texte du jeu évalue la
//   condition, `exige` dit dans quel sens.
//     - Roid / Slash Waves — « if you attack the enemy WITH decreased
//       Defense » → `moment: 'avant'`, `exige: true`.
//     - Roid / Slash Wind — « with NO decreased Defense » → `'avant'`, `false`.
//     - Silver / Ruins — « if the enemy is under Defense reduction effects
//       AFTER you attack » → `moment: 'apres'`, `exige: true`.
//   ⚠️ Les DÉGÂTS du passif, eux, utilisent TOUJOURS l'état « après » : un
//   passif se déclenche après le sort, donc il bénéficie d'une réduction que
//   ce sort vient de poser — c'est exactement le cas « S1 sans réduction puis
//   passif AVEC réduction » décrit par l'utilisateur.
export type PassifOffensifCategorie =
  | { type: 'toujours' }
  | { type: 'bonus'; pct: number; condition: string; dejaInclus?: boolean }
  | { type: 'conditionnel'; condition: string }
  | { type: 'defBreak'; moment: 'avant' | 'apres'; exige: boolean; condition: string };

// Comment CE composant traite le coup critique — ni SWARFARM ni la formule
// ne portent l'information, aucun marqueur automatique possible : confirmé
// au cas par cas par l'utilisateur (joueur), jamais déduit d'un texte.
//  - `'suit'`     : comme un sort normal, suit `DamageSetup.critMode` (défaut).
//  - `'jamais'`   : ne critique JAMAIS (Winds and Clouds, Jet Engine).
//  - `'toujours'` : critique TOUJOURS, même si l'écran est en « Non critique »
//                   (Hidden Gun / Meticulous Attack — « always lands as a
//                   Critical Hit » dans le texte du jeu).
export type PassifCritique = 'suit' | 'jamais' | 'toujours';

interface PassifOffensifConnu {
  // `Competence.nom` EXACT (SWARFARM) — la seule clé fiable : le
  // `com2usId` d'un passif change d'un monstre à l'autre même pour un sort
  // identique (chaque fiche a ses propres identifiants de compétence).
  nom: string;
  // Le texte dit explicitement « ignore la Défense »/« ignores Defense »
  // SANS porter le marqueur `(Fixed)` que `skillDamageProfile` sait détecter
  // seul dans `formule` — à préciser à la main pour ces deux-là.
  ignoreDef?: boolean;
  critique?: PassifCritique; // défaut `'suit'`
  // Nombre d'instances de dégâts, quand le TEXTE l'annonce en prose (« attacks
  // 2 more times ») — défaut 1. ⚠️ Jamais `Competence.coups`, pas fiable pour
  // un passif : Turning Slash porte `coups=1` en donnée pour un texte qui dit
  // « 2 more times », Slash Waves porte `2` sur une fiche et `1` sur l'autre
  // pour le MÊME passif. Exclusif de `COUPS_VARIABLES_CONNUS` (une plage
  // ANNONCÉE comme variable en jeu, qui donne un champ de réglage).
  coups?: number;
  // Slots des sorts ACTIFS après lesquels ce passif peut se déclencher, quand
  // une valeur curée le restreint (Tempest : après S1 ou S2,
  // valeurs-de-jeu-curees.md). Absent = après n'importe quel sort, comme tous
  // les autres passifs. Comparé au `slot` du sort RETENU, dans `passifCompte`.
  slotsDeclencheurs?: readonly number[];
  // Le passif est-il AUSSI un choix de « Compétence utilisée », calculé seul ?
  // Décision produit, jamais déduite (Tempest : valeurs-de-jeu-curees.md).
  // Choisi, il est calculé avec le profil de cette liste, inchangé : une seule
  // source pour les deux usages, donc une seule valeur. Réservé à un passif
  // `conditionnel` sans ajustement propre à la boucle des passifs (`critique`
  // `'suit'`, ni `bonusPvCible` ni `coupsDuSortActif`) : choisi seul, il est
  // calculé comme un sort, où ces ajustements n'existent pas —
  // `tests/degats-tempest.test.ts` le vérifie sur tout le corpus.
  selectionnableCommeSort?: boolean;
  // Le nombre d'instances suit-il les COUPS DU SORT ACTIF (`true`), ou
  // reste-t-il fixe quel que soit le sort choisi (`false`/absent) ? Confirmé
  // au cas par cas — ne PAS généraliser, voir Winds and Clouds.
  coupsDuSortActif?: boolean;
  // Majoration acquise quand les PV de la cible sont TOMBÉS à `seuilPct` % ou
  // moins AU MOMENT où le passif frappe — c'est-à-dire APRÈS le sort actif,
  // dont les coups viennent de creuser la cible (voir
  // `computeSkillDamageDetail`, simulation coup par coup). Entièrement
  // déduite, aucun bouton : contrairement à un attribut de cible, l'app
  // connaît exactement les PV restants qu'elle vient de calculer.
  bonusPvCible?: { seuilPct: number; pct: number };
  categorie: PassifOffensifCategorie;
}

const PASSIFS_OFFENSIFS_CONNUS: PassifOffensifConnu[] = [
  // — Toujours actifs —
  // ⚠️ Confirmé par l'utilisateur (joueur, pas une déduction de texte) : le
  // bonus proportionnel à la DEF s'ajoute à CHAQUE hit du sort utilisé — pas
  // une seule fois par tour — et cette partie ne peut JAMAIS critiquer,
  // quel que soit le mode choisi.
  {
    nom: 'Winds and Clouds (Passive)',
    critique: 'jamais',
    coupsDuSortActif: true,
    categorie: { type: 'toujours' },
  }, // Feng Yan, Panda Warrior
  // Coups VARIABLES (2 à 3), voir `COUPS_VARIABLES_CONNUS` — critique
  // normalement (confirmé).
  { nom: 'Great Friends (Passive)', categorie: { type: 'toujours' } }, // Sia
  // ⚠️ Confirmé : l'attaque supplémentaire ignore la DEF **et** peut
  // critiquer normalement — les deux ne vont pas ensemble d'office.
  // « deals 20 % increased damage if [the enemy's HP] is 30 % or below » :
  // évalué sur les PV RESTANTS après le sort actif, que la simulation coup
  // par coup vient justement de calculer — rien à cocher.
  {
    nom: 'Final Strike (Passive)',
    ignoreDef: true,
    bonusPvCible: { seuilPct: 30, pct: 20 },
    categorie: { type: 'toujours' },
  }, // Weapon Master, Benedict
  { nom: 'Jet Engine (Passive)', ignoreDef: true, critique: 'jamais', categorie: { type: 'toujours' } }, // Sky Surfer, Miles
  // ⚠️ Le texte dit « a random enemy » : confirmé qu'on le compte sur la
  // SEULE cible configurée (l'écran n'a qu'un adversaire), pas une moyenne.
  // Confirmé sur Salah (Eye of the Desert) ET étendu à Bayek (Eagle
  // Deception) — même monstre, même passif : Bayek est la version
  // collaboration, Salah sa version SW native, « exactement la même
  // logique » (utilisateur).
  { nom: 'Eagle Deception (Passive)', categorie: { type: 'toujours' } }, // Bayek
  { nom: 'Eye of the Desert (Passive)', categorie: { type: 'toujours' } }, // Desert Warrior, Salah
  // ⚠️ Ces deux-là ont une magnitude qui CROÎT quand les PV de la cible
  // baissent, jamais chiffrée par SWARFARM (la formule `1.3*{ATK}` ne porte
  // AUCUNE variable de PV, contrairement à Weakness Shot) — la formule reste
  // donc un PLANCHER, jamais le vrai total. Les 2 coups, eux, sont confirmés
  // (annoncés en prose, `Competence.coups` vaut 1 à tort).
  { nom: 'Turning Slash (Passive)', coups: 2, categorie: { type: 'toujours' } }, // Magic Order Swordsinger, Birgitta
  { nom: 'Flash Step (Passive)', coups: 2, categorie: { type: 'toujours' } }, // Ciri (Lumière)
  // ⚠️ `bonus` avec `dejaInclus: true` : la formule `2.0*{ATK} (Fixed)`
  // correspond au cas MAJORÉ (« 100 % de l'ATQ », « +100 % si tes PV dépassent
  // 50 % »), un bouton `bonus` naïf par-dessus la doublerait une seconde fois,
  // et `toujours` compterait d'office la condition de PV de l'attaquant ;
  // l'utilisateur peut activer ou non l'augmentation, comme le passif de Ezio —
  // voir `PassifOffensifCategorie` plus haut : la MÊME formule majorée reste
  // la SOURCE, mais décoché (par défaut, jamais deviné), la contribution est
  // DIVISÉE par 2 plutôt que multipliée, retrouvant le cas de base (100 %
  // de l'ATQ) sans jamais réécrire `formule`. `(Fixed)` : ni critique ni
  // facteur DEF.
  { nom: 'Improvisation (Passive)', categorie: { type: 'bonus', pct: 120, condition: 'tes PV dépassent 50 %', dejaInclus: true } }, // Weapon Master, Dominic
  // — Bonus conditionnel à pourcentage fixe —
  // ⚠️ `critique: 'toujours'` : « The additional attack ALWAYS LANDS AS A
  // CRITICAL HIT » — l'inverse de Winds and Clouds, et indépendant du mode
  // choisi à l'écran pour le sort actif.
  {
    nom: 'Hidden Gun (Passive)',
    critique: 'toujours',
    categorie: { type: 'bonus', pct: 100, condition: "la cible est de l'attribut Lumière" },
  }, // Ezio
  {
    nom: 'Meticulous Attack (Passive)',
    critique: 'toujours',
    categorie: { type: 'bonus', pct: 100, condition: "la cible est de l'attribut Lumière" },
  }, // Steel Commander, Evan
  // — Déclenchement entièrement conditionnel —
  // 3 coups annoncés en prose (`Competence.coups` vaut 3 ici, cohérent) ;
  // critique normalement (confirmé).
  {
    nom: 'Ruins (Passive)',
    coups: 3,
    categorie: {
      type: 'defBreak',
      moment: 'apres',
      exige: true,
      condition: 'la cible a une réduction de Défense APRÈS ce sort (déjà présente, ou posée par le sort lui-même)',
    },
  }, // Silver
  // ⚠️ Roid porte les DEUX — branches mutuellement exclusives d'un même
  // passif, dont EXACTEMENT UNE se déclenche toujours. Plus aucun bouton par
  // passif : le couple (« réduction de DEF » déjà active, « le sort en pose
  // une ») les départage entièrement, voir `passifActif`.
  {
    nom: 'Slash Waves (Passive)',
    coups: 2,
    categorie: {
      type: 'defBreak',
      moment: 'avant',
      exige: true,
      condition: 'la cible avait déjà une réduction de Défense AVANT ce sort',
    },
  }, // Roid
  {
    nom: 'Slash Wind (Passive)',
    categorie: {
      type: 'defBreak',
      moment: 'avant',
      exige: false,
      condition: "la cible N'AVAIT PAS de réduction de Défense avant ce sort",
    },
  }, // Roid
  // — Conditionnel, formule PROPRE (compte à 100 % activé, 0 % éteint) —
  // ⚠️ Internal Force (Paladin, Leona, 12515) n'est PLUS ici : son
  // `2.0*{DEF}` est un Bouclier, pas une attaque
  // — il vit dans `BONUS_DEGATS_CONDITIONNEL_CONNUS` (voir là-bas).
  // « Deals additional damage that's proportional to the enemy's MAX HP...
  // when attacking the suppressed Monster. » `formule: 0.2*{Target MAX HP}`
  // confirmé (capture du panneau de compétence, bestiaire) — ne dépend QUE
  // de la cible, AUCUNE stat de l'attaquant. ⚠️ À ne pas exclure de
  // cette table par analogie avec `skillDamageProfile` (qui rejette un sort
  // ACTIF stat-indépendant, car inutile comme RÉFÉRENCE DE CLASSEMENT des
  // builds) — mais `monsterOffensivePassives` sert un rôle différent
  // (sommer une contribution RÉELLE au total affiché, pas classer des
  // builds) : le filtre correspondant n'y est pas appliqué (voir
  // `monsterOffensivePassives`, plus bas). Jamais critique, condition
  // "Suppressed" non précisée par le texte — bouton, comme demandé.
  { nom: 'Comeuppance (Passive)', critique: 'jamais', categorie: { type: 'conditionnel', condition: 'tu attaques la cible « Suppressed » (texte du jeu, condition non davantage précisée)' } }, // Onmyouji, Giou
  // « Attacks all enemies with a violent storm once more … after you attack
  // the enemy on your turn » — `formule: ""` dans SWARFARM : son `3.7 × ATQ`
  // vient de sa compétence auxiliaire (`formuleAuxiliaire`, 3218). Le nom
  // n'est porté que par 3213, sur Teshar vent `14513` et Phoenix vent `14503`
  // (balayage du corpus). `conditionnel` : l'Optimizer ne
  // simule ni sa recharge ni sa remise à zéro sur une élimination, un
  // interrupteur l'inclut ou l'exclut (valeurs-de-jeu-curees.md),
  // désactivé par défaut. Une seule
  // instance (« once more »). `critique` reste `'suit'` : les lignes
  // d'artéfact 402/410 (Dgts CRIT) s'appliquent à Tempest (utilisateur,
  // 2026-09-23), ce qui suppose qu'il critique.
  // `slotsDeclencheurs` : « after you attack the enemy on your turn » ne dit
  // pas quels sorts ; la valeur retenue est « après S1 ou S2 » (utilisateur,
  // 2026-09-23, valeurs-de-jeu-curees.md). Le slot 3 est Tempest lui-même.
  // `selectionnableCommeSort` : Tempest est aussi un choix de « Compétence
  // utilisée » — sa seule
  // contribution, une fois, sans 411 (valeurs-de-jeu-curees.md : « jamais sur Tempest, même
  // sélectionné seul » ; « une seule contribution, jamais un second
  // déclenchement de lui-même »), 402/410 une fois.
  // Jamais le sort par défaut : Teshar reste sur S2. À l'écran, l'interrupteur dit « Tempest (S3) se
  // déclenche après ce sort » au lieu de la phrase de condition, sans
  // survol ; il est masqué quand Tempest est le sort choisi.
  {
    nom: 'Tempest (Passive)',
    slotsDeclencheurs: [1, 2],
    selectionnableCommeSort: true,
    categorie: { type: 'conditionnel', condition: 'sa recharge est terminée au moment où ton S1 ou ton S2 frappe (recharge non simulée)' },
  }, // Teshar, Phoenix (Vent)
  // Passifs qui frappent HORS du tour du monstre, chiffrés par leur
  // compétence auxiliaire (`formuleAuxiliaire`) : ils ne suivent aucun sort
  // (`slotsDeclencheurs: []`, jamais d'interrupteur après un sort) et ne se
  // calculent que choisis seuls dans « Compétence utilisée », comme Tempest.
  // Une contribution, une fois. Noms portés par leurs seules formes (balayage
  // du corpus, 2026-10-17).
  // « If an ally excluding yourself takes damage from an enemy during the
  // enemy's turn, you have a 15% chance to offset that damage, attack the enemy
  // instantly to deal damage proportionate to your Defense » — auxiliaire
  // `3.5*{DEF}` (16216, 16716).
  {
    nom: 'Parrying (Passive)',
    slotsDeclencheurs: [],
    selectionnableCommeSort: true,
    categorie: { type: 'conditionnel', condition: 'un allié est frappé pendant le tour ennemi et la riposte part (15 %, probabilité du jeu non tirée)' },
  }, // Hollyberry Cookie (eau)
  {
    nom: 'Fat Macaron (Passive)',
    slotsDeclencheurs: [],
    selectionnableCommeSort: true,
    categorie: { type: 'conditionnel', condition: 'un allié est frappé pendant le tour ennemi et la riposte part (15 %, probabilité du jeu non tirée)' },
  }, // Manon (eau)
  // « The activation of [Rageful Return] deals significant damage to all
  // enemies » — à sa résurrection ; auxiliaire `7.2*{ATK}` (11916, `6.0` avant le patch de novembre 2026). Zone : la
  // prose dit « all enemies », comme la fiche (`aoe: true`) ; l'auxiliaire dit
  // `aoe: false`, la prose l'emporte.
  {
    nom: 'Rageful Return (Passive)',
    slotsDeclencheurs: [],
    selectionnableCommeSort: true,
    categorie: { type: 'conditionnel', condition: 'tu meurs et reviens au combat (une fois par combat)' },
  }, // Psamathe (eau)
];

// Attaque appelée ACTIVE : un sort qui enchaîne une AUTRE
// compétence active de la même fiche — la S2 de RYU (Shoryuken) appelle sa S1
// (Hadoken), « [Hadoken] will be activated in succession ». Même architecture
// que Tempest (une compétence à profil propre, après ce seul sort, sur
// interrupteur), mais l'attaque n'est PAS un passif : `PASSIFS_OFFENSIFS_CONNUS`
// ne peut pas la porter, faute de `c.passif`, et sa clé par nom serait fausse.
export interface AttaqueAppeleeConnue {
  // Slot de la compétence ACTIVE appelée, cherchée dans la MÊME fiche que le
  // déclencheur : son identifiant change d'une forme à l'autre (Hadoken 13902,
  // 13903, 13905), son slot non.
  slotAppele: number;
  // D'où viennent le déclencheur et le slot appelé (prose du sort, valeur fournie par l'utilisateur).
  source: string;
  // ⚠️ **Le discriminant des deux genres d'entrée.**
  // - Absent : attaque CONDITIONNELLE après un sort qui frappe (Hadoken après
  //   Shoryuken) — chemin des passifs (`attaquesAppeleesDeLaFiche`),
  //   interrupteur éteint par défaut, `passifCompte`.
  // - Présent : le déclencheur est un sort COOPÉRATIF SANS DÉGÂTS PROPRES (ni
  //   formule dans sa donnée, ni profil calculable) dont la prose dit qu'il
  //   fait frapper la compétence du slot appelé. L'appel est certain : aucun
  //   interrupteur. Le déclencheur devient choisissable dans « Compétence
  //   utilisée » (`sortsCooperatifsQuiAppellentDeLaFiche`), et son total est
  //   celui de la compétence appelée, UNE fois, comptée comme attaque
  //   conjointe pendant le tour du monstre (`appeleParSortCooperatif`) —
  //   décision de l'utilisateur, valeurs-de-jeu-curees.md, « Sort coopératif
  //   sans ratio ». Jamais lue par le chemin des passifs.
  sortCooperatifSansDegats?: {
    // Tous les coups de la compétence appelée critiquent, quel que soit le
    // réglage critique : écrit dans la prose du DÉCLENCHEUR, que le profil de
    // la compétence appelée, seule, ne porte pas.
    critiqueGaranti?: true;
  };
}

// Clé = `com2usId` du SORT DÉCLENCHEUR, jamais un nom : « Hadoken » est porté
// par 12 formes du corpus, dont 6 sans Shoryuken pour le déclencher, et
// « Energy Punch » par 20. Une entrée sans `sortCooperatifSansDegats` est lue
// par `attaquesAppeleesDeLaFiche`, qui rend le même `PassifOffensifProfile`
// que le chemin des passifs : le calcul ne change pas (`passifCompte`,
// `computeTotalDamage`, `damageRelevantStats`). Une entrée qui le porte est
// lue par `sortsCooperatifsQuiAppellentDeLaFiche` seule.
//
// ⚠️ **Six attaques conditionnelles seulement sont codées en production** :
// le S1 enchaîné de Shoryuken et d'Iron Uppercut (demande de l'utilisateur,
// 2026-11-02). Les onze autres amorces examinées (cinq acceptables par une
// entrée chacune, six classées avec leur raison :
// `tests/degats-attaque-appelee.test.ts`, qui injecte ses entrées et les
// retire) restent hors de la table. Ce qu'il faut fournir pour en ajouter
// une : docs/02-app/degats-reels/.
//
// Les entrées de production sont les deux sorts coopératifs sans ratio dont
// la prose appelle le S1 (inventaire du corpus des effets `Ally Attack`) ; un
// appel du S1 chacun, seuls les dégâts du monstre comptent, jamais ceux des
// alliés (valeurs-de-jeu-curees.md).
export const ATTAQUES_APPELEES_PAR_DECLENCHEUR: Readonly<Record<number, AttaqueAppeleeConnue>> = {
  // Shoryuken (RYU) et Iron Uppercut (Striker) : « [Hadoken] (ou [Mach Punch])
  // will be activated in succession with a 50% chance » — le S1 de la même
  // fiche, sous son interrupteur éteint par défaut ; la Marque que pose la S2,
  // avant lui, se règle par « Marque posée » (`EFFETS_ENTRE_COUPS_EXCEPTIONS_PAR_ID`,
  // `pourLaSuite`). Codé à la demande de l'utilisateur (2026-11-02).
  13907: { slotAppele: 1, source: 'prose de Shoryuken (RYU feu) : [Hadoken], son S1, en succession' },
  13908: { slotAppele: 1, source: 'prose de Shoryuken (RYU vent) : [Hadoken], son S1, en succession' },
  13910: { slotAppele: 1, source: 'prose de Shoryuken (RYU ténèbres) : [Hadoken], son S1, en succession' },
  14407: { slotAppele: 1, source: 'prose d’Iron Uppercut (Douglas) : [Mach Punch], son S1, en succession' },
  14408: { slotAppele: 1, source: 'prose d’Iron Uppercut (Kashmir) : [Mach Punch], son S1, en succession' },
  14410: { slotAppele: 1, source: 'prose d’Iron Uppercut (Vancliffe) : [Mach Punch], son S1, en succession' },
  // Attack Command — Lisa et Neostone Agent feu (S1 Preemptive Strike, 10902) :
  // « Removes all harmful effects on all allies, and attacks the enemy target
  // with 2 other allies. » La prose ne nomme pas le S1 : l'appel du S1, une
  // fois, est la décision de l'utilisateur. Le `coups: 3` de la donnée compte
  // Lisa et ses deux alliés, il n'est pas lu.
  10912: {
    slotAppele: 1,
    source: 'prose d’Attack Command ; appel du S1, une fois : décision de l’utilisateur (2026-10-16)',
    sortCooperatifSansDegats: {},
  },
  // Concentrated Attack — Moria 2e éveil (S1 Cross Attack, 3153), et sa copie
  // « boss » 48003 (S1 3168, trouvé par le slot) : « Attacks the enemy with an
  // ally at the same time with [Cross Attack]. You and the ally's attack will
  // always land as a Critical Hit » (effet `Guaranteed Critical Hit` dans la
  // donnée). Un appel : « You and the ally's attack ».
  3163: {
    slotAppele: 1,
    source: 'prose de Concentrated Attack, qui nomme [Cross Attack] (S1) et son critique garanti ; sort coopératif sans ratio : décision de l’utilisateur (2026-10-16)',
    sortCooperatifSansDegats: { critiqueGaranti: true },
  },
};

// Profil de dégâts d'un passif offensif CONNU (voir la liste ci-dessus),
// prêt à passer par `computeSkillDamage` comme n'importe quel sort actif.
export interface PassifOffensifProfile {
  // `Competence.com2usId` du PASSIF (pas du sort actif choisi) — clé de
  // `DamageSetup.passifsOffensifs`, stable pour CE monstre. Pour une attaque
  // appelée active (`ATTAQUES_APPELEES_PAR_DECLENCHEUR`),
  // celui de la compétence APPELÉE : l'exclusion par identifiant de
  // `passifPeutSuivre` l'écarte quand elle est elle-même le sort choisi.
  skillCom2usId: number;
  nom: string;
  // Texte SWARFARM brut du passif (`Competence.description`), affiché tel
  // quel à côté de la condition CURÉE ci-dessus — au joueur de confronter
  // les deux, jamais reformulé.
  description: string | null;
  // Voir `PassifOffensifConnu` — résolus depuis la liste curée, jamais
  // déduits de la formule.
  critique: PassifCritique;
  coupsDuSortActif: boolean;
  bonusPvCible?: { seuilPct: number; pct: number };
  // Donnée pure (traverse le Worker de résolution avec `RealDamageContext`) :
  // absent = déclenché après n'importe quel sort. Voir `passifCompte`.
  slotsDeclencheurs?: readonly number[];
  // Donnée pure : vrai = l'attaque frappe AVANT le sort choisi (l'attaque en
  // Menace de Shadow of Right Arm) : elle lit l'état de la cible d'avant le
  // sort, sans la réduction de Défense qu'il pose, et l'écran dit « avant ».
  avantLeSort?: true;
  // Donnée pure : vrai = cette attaque d'avant le sort pose une Marque (sans
  // probabilité) que le sort choisi, puis les passifs qui le suivent, lisent
  // (Protection de l'ombre). L'attaque elle-même frappe sans elle.
  poseMarqueAvantLeSort?: true;
  // Donnée pure : vrai = `profile` est AUSSI proposé comme sort par
  // `monsterDamageSkills` (voir `PassifOffensifConnu`).
  selectionnableCommeSort?: boolean;
  categorie: PassifOffensifCategorie;
  profile: SkillDamageProfile;
}

/**
 * Les passifs offensifs de CE monstre reconnus dans `PASSIFS_OFFENSIFS_CONNUS`
 * et dont la formule — `formuleRetenue`, comme `skillDamageProfile` —
 * reste analysable (une formule qui a changé de forme depuis la
 * catégorisation ci-dessus est silencieusement ignorée, jamais un plantage
 * ni un nombre inventé). Liste vide si la fiche est absente.
 *
 * ⚠️ **Plus les attaques appelées actives** curées par déclencheur
 * (`attaquesAppeleesDeLaFiche`), en fin de liste : un seul
 * chemin pour l'écran, le CLI et le Worker, donc une seule porte de calcul.
 */
export function monsterOffensivePassives(detail: DetailMonstre | null): PassifOffensifProfile[] {
  if (!detail) return [];
  const out: PassifOffensifProfile[] = [];
  for (const c of detail.competences) {
    if (!c.passif || c.com2usId == null) continue;
    // Un passif sans attaque n'est jamais offensif, même homonyme d'une
    // entrée curée par nom (`SORTS_SANS_ATTAQUE_PAR_ID`).
    if (SORTS_SANS_ATTAQUE_PAR_ID.has(c.com2usId)) continue;
    const connu = PASSIFS_OFFENSIFS_CONNUS.find((p) => p.nom === c.nom);
    if (!connu) continue;
    // ⚠️ La garde porte sur la formule RETENUE, jamais sur `c.formule` seule :
    // Tempest (3213) porte `formule: ""` et n'existe que par son auxiliaire.
    // Garder `!c.formule` ici l'écarterait en silence.
    const brut = formuleRetenue(c);
    if (!brut) continue;
    const fixed = RE_FIXED.test(brut);
    const analyse = analyser(brut.replace(RE_FIXED, '').trim());
    // ⚠️ Contrairement à `skillDamageProfile` (le sort ACTIF choisi comme
    // référence de classement des builds), un passif dont la formule ne
    // dépend QUE de la cible (Comeuppance/Giou, `0.2*{Target MAX HP}`)
    // N'EST PAS exclu ici : il reste une contribution RÉELLE et calculable
    // au total affiché (juste invariable d'un build de runes à l'autre,
    // comme le confirme le bestiaire — signalé par l'utilisateur, capture
    // du panneau de compétence à l'appui). Seule une formule VRAIMENT
    // illisible (`!analyse`) est rejetée.
    if (!analyse) continue;
    // ⚠️ Un passif PEUT porter des améliorations « Damage +X% » — vu sur
    // Winds and Clouds (Feng Yan : 5+5+10+15 = 35 %, confirmé par
    // l'utilisateur), contrairement à une hypothèse antérieure fausse. Même
    // lecture que `skillDamageProfile` pour un sort actif, jamais une valeur
    // à part pour les passifs.
    let skillupDamagePct = 0;
    for (const a of c.ameliorations) {
      const m = RE_DAMAGE_UP.exec(a.trim());
      if (m) skillupDamagePct += Number(m[1]);
    }
    out.push({
      skillCom2usId: c.com2usId,
      nom: c.nom,
      description: c.description,
      critique: connu.critique ?? 'suit',
      coupsDuSortActif: connu.coupsDuSortActif ?? false,
      bonusPvCible: connu.bonusPvCible,
      slotsDeclencheurs: connu.slotsDeclencheurs,
      selectionnableCommeSort: connu.selectionnableCommeSort,
      categorie: connu.categorie,
      profile: {
        skillCom2usId: c.com2usId,
        slot: c.slot ?? 0,
        passif: true,
        nom: c.nom,
        description: c.description,
        icone: c.icone,
        formule: brut,
        // ⚠️ **Jamais `c.coups`**, qui ne représente rien de fiable pour un
        // passif : Great Friends porte `0` ou `1` selon la fiche pour un texte
        // qui dit « 2 à 3 fois de plus », Turning Slash porte `1` pour un
        // texte qui dit « 2 more times », Slash Waves porte `2` sur une fiche
        // et `1` sur l'autre pour le MÊME passif. Trois sources, dans
        // l'ordre : plage VARIABLE connue (donne un champ de réglage), puis
        // nombre FIXE curé depuis la prose, puis 1 par défaut — jamais un
        // nombre deviné.
        hits: plageDeCoupsDe(c)?.defaut ?? plageDeCoupsDe(c)?.min ?? coupsFixesCorrigesDe(c) ?? connu.coups ?? 1,
        hitsRange: plageDeCoupsDe(c),
        aoe: c.aoe,
        ignoreDef: connu.ignoreDef ?? c.effets.some((e) => e.nom === 'Ignore DEF'),
        // Ce drapeau ne décide que de l'affichage du réglage `defBreakParLeSort`,
        // qui porte sur le sort CHOISI. Un passif ne l'est que s'il est
        // `selectionnableCommeSort` : Tempest, seul cas, ne
        // pose aucune réduction de Défense (`Reduce Cooltime`, `Stun`), `false`
        // reste donc exact. Un futur passif sélectionnable qui en poserait une
        // devra lire ses effets ici, comme `skillDamageProfile`.
        appliqueDefBreak: false,
        fixed,
        // ⚠️ Aucun passif du corpus ne pose de bombe AVEC une formule (le
        // seul, « Camouflage », n'en a pas) : jamais vrai ici en pratique.
        // Calculé de la même façon plutôt que figé à `false` par hypothèse —
        // le jour où le jeu en ajoute un, il sera traité correctement.
        bombe: estBombeSansCoupDirect(c),
        skillupDamagePct,
        variables: analyse.variables,
        noeud: analyse.noeud,
      },
    });
  }
  out.push(...attaquesAppeleesDeLaFiche(detail));
  out.push(...attaquesAuxiliairesDeLaFiche(detail));
  return out;
}

/**
 * Les attaques appelées ACTIVES de cette fiche (`ATTAQUES_APPELEES_PAR_DECLENCHEUR`),
 * au format du chemin des passifs : la compétence active
 * du slot appelé, dans la MÊME fiche, déclenchée après le seul sort
 * déclencheur, sur interrupteur (catégorie `conditionnel`, désactivé par
 * défaut, valeurs-de-jeu-curees.md, « Attaques supplémentaires conditionnelles »).
 *
 * - **Le profil est celui du sort actif**, construit par `skillDamageProfile`
 *   comme dans « Compétence utilisée » — jamais celui du déclencheur (ni ratio
 *   ni améliorations transférés). Son marqueur `passif` reste donc absent (une
 *   S1 n'est pas un passif) : le sort par défaut, la neutralisation de 411
 *   (toute la boucle des passifs) et l'exclusion par identifiant de
 *   `passifPeutSuivre` n'en dépendent pas.
 * - **Après ce seul sort** : `slotsDeclencheurs` vaut le slot du déclencheur,
 *   et l'entrée n'est retenue que si aucune autre compétence de la fiche
 *   n'occupe ce slot — le slot désigne alors le déclencheur et lui seul.
 * - **Une attaque par compétence appelée** : deux déclencheurs qui appellent
 *   le même slot (la S2 et la S3 d'un même Maître ivre) donnent un seul
 *   profil, un seul interrupteur, aux slots déclencheurs réunis.
 * - Toute garde non tenue (déclencheur passif, slot appelé vide, occupé par
 *   un passif ou par plusieurs compétences, sort non calculable) écarte
 *   l'entrée en silence, comme une formule devenue illisible plus haut :
 *   `tests/degats-attaque-appelee.test.ts` le vérifie.
 */
function attaquesAppeleesDeLaFiche(detail: DetailMonstre): PassifOffensifProfile[] {
  const parAppelee = new Map<number, { profil: SkillDamageProfile; slots: number[] }>();
  for (const declencheur of detail.competences) {
    if (declencheur.passif || declencheur.com2usId == null || declencheur.slot == null) continue;
    const connue = ATTAQUES_APPELEES_PAR_DECLENCHEUR[declencheur.com2usId];
    // Un sort coopératif sans dégâts propres n'est pas une attaque
    // conditionnelle : `sortsCooperatifsQuiAppellentDeLaFiche`.
    if (!connue || connue.sortCooperatifSansDegats) continue;
    const memeSlot = detail.competences.filter((k) => k.slot === declencheur.slot);
    const auSlotAppele = detail.competences.filter((k) => k.slot === connue.slotAppele);
    if (memeSlot.length !== 1 || auSlotAppele.length !== 1) continue;
    const appelee = auSlotAppele[0];
    if (appelee.passif || appelee === declencheur) continue;
    const profil = skillDamageProfile(appelee);
    if (!profil || !estPrisEnCharge(profil)) continue;
    const deja = parAppelee.get(profil.skillCom2usId);
    if (deja) {
      if (!deja.slots.includes(declencheur.slot)) deja.slots.push(declencheur.slot);
    } else {
      parAppelee.set(profil.skillCom2usId, { profil, slots: [declencheur.slot] });
    }
  }
  return [...parAppelee.values()].map(({ profil, slots }) => ({
    skillCom2usId: profil.skillCom2usId,
    nom: profil.nom,
    description: profil.description,
    critique: 'suit',
    coupsDuSortActif: false,
    slotsDeclencheurs: [...slots].sort((a, b) => a - b),
    categorie: {
      type: 'conditionnel',
      condition: `${profil.nom} se déclenche à la suite de ce sort (probabilité du jeu non tirée)`,
    },
    profile: profil,
  }));
}

// Attaque supplémentaire CONDITIONNELLE chiffrée par la compétence auxiliaire
// du sort déclencheur : le coup en plus que la prose annonce sous condition,
// dont la fiche ne porte pas le ratio. Même chemin que les attaques appelées
// (`attaquesAppeleesDeLaFiche`) : un interrupteur éteint par défaut, après ce
// seul sort, la probabilité du jeu jamais tirée (valeurs-de-jeu-curees.md,
// « Attaques supplémentaires conditionnelles »).
//
// Clé = `com2usId` du SORT DÉCLENCHEUR. `libelle` nomme l'attaque à l'écran :
// l'auxiliaire n'a souvent pas de nom de jeu (« skill_11016 »). `condition`
// est la phrase de l'interrupteur.
interface AttaqueAuxiliaireConnue {
  libelle: string;
  condition: string;
  source: string;
  // Slots des sorts que l'attaque accompagne ; absent = le seul slot du
  // déclencheur.
  slots?: readonly number[];
  // L'attaque frappe AVANT le sort choisi (voir `PassifOffensifProfile.avantLeSort`).
  avantLeSort?: true;
  // …et pose une Marque que le sort lit (voir `PassifOffensifProfile.poseMarqueAvantLeSort`).
  poseMarqueAvantLeSort?: true;
  // Pour un déclencheur SANS auxiliaire dans l'API : celle d'un homonyme,
  // empruntée sur décision de l'utilisateur, jamais par ressemblance. Le
  // profil prend son identifiant et sa formule, un coup, sur une cible, et
  // les améliorations du déclencheur.
  auxiliaireEmpruntee?: { com2usId: number; formule: string };
}
export const ATTAQUES_AUXILIAIRES_PAR_DECLENCHEUR: Readonly<Record<number, AttaqueAuxiliaireConnue>> = {
  // Exploding Hands — Jackie (20215) : « Attacks once more if the target is
  // stunned by your attack ». Auxiliaire 11016 `7.4*{ATK}`.
  11015: {
    libelle: 'Exploding Hands — attaque en plus',
    condition: 'l’étourdissement de ce sort réussit (probabilité du jeu non tirée)',
    source: 'prose et auxiliaire 11016 ; une répétition à 7,4 × ATQ, sans nouvel étourdissement : utilisateur, 2026-09-23',
  },
  // Shadow of Right Arm — Minato (25911), Ren (25912), Ritsu (25915) : « you
  // receive {shadow_pt} for 1 turn ». Auxiliaires 15716, 15717, 15720
  // `4.5*{ATK}` : l'attaque activable qui frappe AVANT le sort choisi, S1 ou
  // S2, et aussi S3 pour Ren (utilisateur, 2026-10-17). Depuis le patch de
  // novembre 2026, l'effet Shadow's Protection (Protection de l'ombre) la
  // décrit : « On your next turn, using a skill will perform an additional
  // pre-attack on the target before the main attack to leave a Branding
  // effect for 2 turns » — la Marque compte pour le sort (utilisateur,
  // 2026-11-27).
  15706: {
    libelle: 'Shadow of Right Arm — attaque avant le sort',
    condition: 'Protection de l’ombre est encore sur toi à ton tour : l’attaque pose une Marque avant le sort',
    source: 'auxiliaire 15716 ; utilisateur, 2026-10-17',
    slots: [1, 2],
    avantLeSort: true,
    poseMarqueAvantLeSort: true,
  },
  15707: {
    libelle: 'Shadow of Right Arm — attaque avant le sort',
    condition: 'Protection de l’ombre est encore sur toi à ton tour : l’attaque pose une Marque avant le sort',
    source: 'auxiliaire 15717 ; utilisateur, 2026-10-17',
    slots: [1, 2, 3],
    avantLeSort: true,
    poseMarqueAvantLeSort: true,
  },
  15710: {
    libelle: 'Shadow of Right Arm — attaque avant le sort',
    condition: 'Protection de l’ombre est encore sur toi à ton tour : l’attaque pose une Marque avant le sort',
    source: 'auxiliaire 15720 ; utilisateur, 2026-10-17',
    slots: [1, 2],
    avantLeSort: true,
    poseMarqueAvantLeSort: true,
  },
  // Guilty Sentence — Theonia (34215) : « Attacks all enemies … In addition,
  // attacks the enemy with the lowest Defense ». Auxiliaire 23517
  // `3.3*{ATK}`. Agrenia (34212) et Driana (34213), même prose et mêmes
  // améliorations, n'ont pas d'auxiliaire dans l'API : celle de Theonia vaut
  // pour elles (utilisateur, 2026-10-17).
  23510: {
    libelle: 'Guilty Sentence — attaque sur la DEF la plus faible',
    condition: 'ta cible est l’ennemi à la plus faible DEF',
    source: 'prose et auxiliaire 23517 (valeur de l’API par défaut)',
  },
  23507: {
    libelle: 'Guilty Sentence — attaque sur la DEF la plus faible',
    condition: 'ta cible est l’ennemi à la plus faible DEF',
    source: 'auxiliaire 23517 de Theonia : utilisateur, 2026-10-17',
    auxiliaireEmpruntee: { com2usId: 23517, formule: '3.3*{ATK}' },
  },
  23508: {
    libelle: 'Guilty Sentence — attaque sur la DEF la plus faible',
    condition: 'ta cible est l’ennemi à la plus faible DEF',
    source: 'auxiliaire 23517 de Theonia : utilisateur, 2026-10-17',
    auxiliaireEmpruntee: { com2usId: 23517, formule: '3.3*{ATK}' },
  },
};

/**
 * Les attaques auxiliaires conditionnelles de cette fiche
 * (`ATTAQUES_AUXILIAIRES_PAR_DECLENCHEUR`), au format du chemin des passifs :
 * le profil de l'unique auxiliaire `versCeSort` à formule du déclencheur
 * (`skillDamageProfile`, ses propres améliorations), nommé par `libelle` et
 * décrit par la prose du déclencheur ; après ce seul sort, ou avant les sorts
 * de `slots` quand l'entrée le dit.
 *
 * Gardes, chacune écarte l'entrée en silence : déclencheur passif ou sans
 * slot, slot partagé par une autre compétence, auxiliaire absente, ambiguë ou
 * sans profil calculable.
 */
function attaquesAuxiliairesDeLaFiche(detail: DetailMonstre): PassifOffensifProfile[] {
  const out: PassifOffensifProfile[] = [];
  for (const declencheur of detail.competences) {
    if (declencheur.passif || declencheur.com2usId == null || declencheur.slot == null) continue;
    const connue = ATTAQUES_AUXILIAIRES_PAR_DECLENCHEUR[declencheur.com2usId];
    if (!connue) continue;
    if (detail.competences.filter((k) => k.slot === declencheur.slot).length !== 1) continue;
    const aFormule = (declencheur.auxiliaires ?? []).filter((a) => a.sens === 'versCeSort' && (a.competence.formule ?? '').trim());
    const emprunt = connue.auxiliaireEmpruntee;
    const attaque: Competence | undefined =
      aFormule.length === 1
        ? aFormule[0].competence
        : aFormule.length === 0 && emprunt
          ? { ...declencheur, com2usId: emprunt.com2usId, formule: emprunt.formule, coups: 1, aoe: false, effets: [], auxiliaires: undefined }
          : undefined;
    if (!attaque || attaque.passif) continue;
    const profil = skillDamageProfile(attaque);
    if (!profil || !estPrisEnCharge(profil)) continue;
    const nomme = { ...profil, nom: connue.libelle, description: declencheur.description, icone: declencheur.icone };
    out.push({
      skillCom2usId: profil.skillCom2usId,
      nom: connue.libelle,
      description: declencheur.description,
      critique: 'suit',
      coupsDuSortActif: false,
      slotsDeclencheurs: connue.slots ?? [declencheur.slot],
      ...(connue.avantLeSort ? { avantLeSort: true as const } : {}),
      ...(connue.poseMarqueAvantLeSort ? { poseMarqueAvantLeSort: true as const } : {}),
      categorie: { type: 'conditionnel', condition: connue.condition },
      profile: nomme,
    });
  }
  return out;
}

/**
 * Les sorts coopératifs SANS DÉGÂTS PROPRES de cette fiche qui appellent une
 * compétence active (`ATTAQUES_APPELEES_PAR_DECLENCHEUR`, entrées
 * `sortCooperatifSansDegats`), chacun rendu comme un sort de « Compétence
 * utilisée » :
 *
 * - **identité du déclencheur** : identifiant (la recette le garde), slot (le
 *   « S3 » affiché, l'ordre de la liste), nom, prose et icône ;
 * - **calcul de la compétence appelée** : son profil `skillDamageProfile`
 *   (formule, coups, portée, améliorations, effets), UNE fois — jamais le
 *   `coups` de la donnée du déclencheur, qui compte les alliés ;
 * - `appeleParSortCooperatif` : attaque conjointe pendant le tour du monstre
 *   (porte `contexteAttaqueConjointe`) — 224 par la portée de la compétence
 *   appelée, 411 (le déclencheur ne frappe pas), sans interrupteur ;
 * - `competenceQuiFrappe` : la ligne de SON slot (400 pour un S1), jamais
 *   celle du déclencheur ;
 * - `critiqueGaranti` si l'entrée le porte (prose du déclencheur).
 *
 * Gardes, chacune écarte l'entrée en silence, jamais un nombre inventé :
 * déclencheur passif ou doté d'un profil propre (une donnée régénérée qui lui
 * donnerait une formule le ferait calculer deux fois) ; slot du déclencheur ou
 * slot appelé vide, occupé par un passif ou par plusieurs compétences ;
 * compétence appelée non calculable. L'étiquette « Calcul partiel » de la
 * compétence appelée, s'il y en a une, suit le profil (`calculPartielDuSort`
 * lit `competenceQuiFrappe`).
 *
 * ⚠️ Limite nommée : un passif offensif ou une attaque appelée qui suivrait ce
 * sort voit le slot du DÉCLENCHEUR (`passifPeutSuivre`). Aucune fiche portant
 * ces entrées n'a de passif ni d'attaque appelée (test) ; un futur cas se
 * cure, il ne se déduit pas.
 */
function sortsCooperatifsQuiAppellentDeLaFiche(detail: DetailMonstre): SkillDamageProfile[] {
  const out: SkillDamageProfile[] = [];
  for (const declencheur of detail.competences) {
    if (declencheur.passif || declencheur.com2usId == null || declencheur.slot == null) continue;
    const connue = ATTAQUES_APPELEES_PAR_DECLENCHEUR[declencheur.com2usId];
    if (!connue?.sortCooperatifSansDegats) continue;
    if (skillDamageProfile(declencheur) !== null) continue;
    const memeSlot = detail.competences.filter((k) => k.slot === declencheur.slot);
    const auSlotAppele = detail.competences.filter((k) => k.slot === connue.slotAppele);
    if (memeSlot.length !== 1 || auSlotAppele.length !== 1) continue;
    const appelee = auSlotAppele[0];
    if (appelee.passif || appelee === declencheur) continue;
    const profil = skillDamageProfile(appelee);
    if (!profil || !estPrisEnCharge(profil)) continue;
    out.push({
      ...profil,
      skillCom2usId: declencheur.com2usId,
      slot: declencheur.slot,
      nom: declencheur.nom,
      description: declencheur.description,
      icone: declencheur.icone,
      appeleParSortCooperatif: true,
      competenceQuiFrappe: { skillCom2usId: profil.skillCom2usId, slot: profil.slot, nom: profil.nom },
      ...(connue.sortCooperatifSansDegats.critiqueGaranti ? { critiqueGaranti: true } : {}),
    });
  }
  return out;
}

// Le second MODE d'un sort, chiffré par sa compétence auxiliaire : le sort
// change de forme selon une situation que l'utilisateur choisit, et la fiche
// ne décrit que l'un des deux. Le mode est proposé comme un sort de plus dans
// « Compétence utilisée », sous le libellé `libelle` ; son profil est celui de
// l'auxiliaire (formule, améliorations), avec les coups, la portée et l'ignore
// DEF du mode, qu'elle ne porte pas.
//
// Unlimited Power — Liam (25711) : « Attacks all enemies … if there are 4 or
// more enemies … Attacks the selected target 6 times if there are 3 or fewer
// enemies and deals damage that ignores Defense up to 100% the lower the
// target's current HP. » Avec 3 ennemis ou moins : 6 coups à 1,5 × ATQ
// (auxiliaire 15516), ignore DEF linéaire de 0 % (PV pleins) à 100 % (70 % de
// PV perdus) — utilisateur, 2026-10-17 (valeurs-de-jeu-curees.md).
interface ModeAuxiliaire {
  libelle: string;
  coups: number;
  zone: boolean;
  ignoreDefSelonPvCiblePerdus?: { pvPerdusPourTout: number };
}
const MODES_PAR_AUXILIAIRE: Readonly<Record<number, ModeAuxiliaire>> = {
  15511: { libelle: 'Unlimited Power — 3 ennemis ou moins', coups: 6, zone: false, ignoreDefSelonPvCiblePerdus: { pvPerdusPourTout: 70 } },
};

/**
 * Les modes à auxiliaire de cette fiche (`MODES_PAR_AUXILIAIRE`), chacun rendu
 * comme un sort de « Compétence utilisée » sous l'identifiant de l'auxiliaire
 * (la recette le garde), au slot du sort, avec sa prose et son icône. Gardes,
 * chacune écarte le mode en silence : sort passif, auxiliaire absente, ambiguë
 * ou sans profil calculable.
 */
function sortsEnModeAuxiliaire(detail: DetailMonstre): SkillDamageProfile[] {
  const out: SkillDamageProfile[] = [];
  for (const c of detail.competences) {
    const mode = c.com2usId == null ? undefined : MODES_PAR_AUXILIAIRE[c.com2usId];
    if (!mode || c.passif) continue;
    const aFormule = (c.auxiliaires ?? []).filter((a) => a.sens === 'versCeSort' && (a.competence.formule ?? '').trim());
    if (aFormule.length !== 1 || aFormule[0].competence.passif) continue;
    const profil = skillDamageProfile(aFormule[0].competence);
    if (!profil || !estPrisEnCharge(profil)) continue;
    out.push({
      ...profil,
      slot: c.slot ?? profil.slot,
      nom: mode.libelle,
      description: c.description,
      icone: c.icone,
      hits: mode.coups,
      aoe: mode.zone,
      ignoreDef: false,
      ...(mode.ignoreDefSelonPvCiblePerdus ? { ignoreDefSelonPvCiblePerdus: mode.ignoreDefSelonPvCiblePerdus } : {}),
      modeAuxiliaire: true,
    });
  }
  return out;
}

/**
 * Les sorts de l'AUTRE FORME d'un monstre à deux formes, que la fiche ne liste
 * pas : la compétence auxiliaire liée en `mutuel` à un sort sans dégâts.
 *
 * Les anges jumeaux (Ramael et Judiah, Karuel et Lanoah…) n'ont dans leur fiche
 * que les « Horn of… » de leur forme de soutien, sans dégât ; chacun est lié en
 * `mutuel` au tir de la forme archer du même slot (Aim Shot, Focus Shot…).
 * Décision de l'utilisateur (valeurs-de-jeu-curees.md, « Anges jumeaux ») :
 * le sort de l'archer est choisi seul, sans tenir compte du Horn lancé avant.
 * Son profil est celui de sa propre compétence (`skillDamageProfile`) :
 * identifiant, slot, formule, coups, portée, améliorations.
 *
 * Gardes, chacune écarte le sort en silence : le sort de la fiche a déjà un
 * profil (un sort qui frappe n'est pas remplacé), ou il est passif ; la
 * compétence liée est passive ou sans profil.
 */
function sortsDeLAutreForme(detail: DetailMonstre): (SkillDamageProfile | SkillDamageUnsupported)[] {
  const out: (SkillDamageProfile | SkillDamageUnsupported)[] = [];
  for (const c of detail.competences) {
    if (c.passif || skillDamageProfile(c) !== null) continue;
    for (const aux of c.auxiliaires ?? []) {
      if (aux.sens !== 'mutuel' || aux.competence.passif) continue;
      const p = skillDamageProfile(aux.competence);
      if (p) out.push(p);
    }
  }
  return out;
}

/**
 * Les sorts offensifs d'un monstre, dans l'ordre des slots — pris en charge
 * ou non. Liste vide si la fiche du monstre est absente (monstre perso,
 * données non générées) : l'objectif « Dégâts réels » est alors indisponible,
 * pas en erreur.
 *
 * ⚠️ **Plus les passifs curés `selectionnableCommeSort`** (Tempest),
 * avec le profil EXACT que `monsterOffensivePassives` construit pour le
 * chemin passif (`passif: true`) — jamais par `skillDamageProfile`, qui écarte
 * toujours les passifs. Une seule source : Tempest choisi seul vaut ce qu'il
 * ajoute après S1 ou S2, à l'état de la cible près (PV et réduction de
 * Défense saisis, au lieu de ceux que le sort laisse) — sans 411 dans les
 * deux cas (voir `computeTotalDamage`).
 *
 * ⚠️ **Plus les sorts de l'autre forme** des monstres à deux formes (les tirs
 * de la forme archer des anges jumeaux) : `sortsDeLAutreForme`.
 *
 * ⚠️ **Plus les sorts coopératifs sans dégâts propres qui appellent le S1**
 * (Attack Command de Lisa, Concentrated Attack de Moria), au slot du
 * déclencheur : `sortsCooperatifsQuiAppellentDeLaFiche`. Sans eux, ces sorts
 * n'ont aucun profil (pas de formule) et restent hors de la liste.
 */
export function monsterDamageSkills(detail: DetailMonstre | null): (SkillDamageProfile | SkillDamageUnsupported)[] {
  if (!detail) return [];
  const out: (SkillDamageProfile | SkillDamageUnsupported)[] = [];
  // Un passif ou un modificateur monstre-wide qui lit le compte des effets
  // nocifs de la cible rend proposables, entre les coups de CHAQUE sort, les
  // effets qui ne font que compter (voir `effetsEntreCoupsDuSort`).
  // Un passif qui pose un effet à chaque attaque le rend posable entre les
  // coups de chaque sort (`EFFETS_ENTRE_COUPS_PAR_PASSIF_PAR_ID`).
  // Une règle brute d'un passif (Start of Pain, Nano Vision) vaut pour chaque
  // sort du monstre : posée ici, sur chaque profil actif calculé.
  const lecteursMonstre = lecteursDuMonstre(detail);
  const lecteurMonstre = lecteursMonstre.tous || lecteursMonstre.dot || lecteursMonstre.vit;
  const parLesPassifs = effetsPosesParLesPassifs(detail);
  const brutDuPassif = brutParEffetDesPassifs(detail);
  for (const c of detail.competences) {
    const brut = skillDamageProfile(c);
    if (!brut) continue;
    const p = brutDuPassif && estPrisEnCharge(brut) && !brut.passif && !brut.brutParEffetCible
      ? { ...brut, brutParEffetCible: brutDuPassif }
      : brut;
    if ((lecteurMonstre || parLesPassifs.length > 0 || brutDuPassif) && estPrisEnCharge(p)) {
      const lecteurs = unionDesLecteurs(lecteursMonstre, lecteursDuProfil(p));
      out.push({ ...p, effetsEntreCoups: effetsEntreCoupsDuSort(c, coupsMaxDuProfil(p), lecteurs, parLesPassifs) });
    } else out.push(p);
  }
  out.push(...sortsDeLAutreForme(detail));
  out.push(...sortsEnModeAuxiliaire(detail));
  out.push(...sortsCooperatifsQuiAppellentDeLaFiche(detail));
  for (const p of monsterOffensivePassives(detail)) {
    if (p.selectionnableCommeSort) out.push(p.profile);
  }
  return out.sort((a, b) => a.slot - b.slot);
}

/**
 * Le sort proposé par défaut : le dernier slot pris en charge (S3 avant S2
 * avant S1). C'est presque toujours le sort de dégâts principal, et c'est
 * celui pour lequel on optimise en pratique.
 *
 * ⚠️ **Parmi les sorts ACTIFS seulement** : un passif sélectionnable comme sort
 * (`passif: true`, Tempest au slot 3) ne l'est jamais par défaut — Teshar
 * reste sur S2.
 * Sans sort actif calculable, `null` : un passif ne devient pas
 * le défaut faute de mieux.
 *
 * ⚠️ **Ni un sort coopératif qui appelle le S1** (`appeleParSortCooperatif`,
 * Attack Command de Lisa au slot 3) : le défaut reste celui d'avant son
 * entrée dans la liste (S2 pour Lisa et Moria). Le changer est une décision
 * de l'utilisateur, jamais un effet de bord de l'ordre des slots.
 *
 * ⚠️ **Ni le second mode d'un sort** (`modeAuxiliaire`, Unlimited Power à 3
 * ennemis ou moins) : le défaut reste le sort tel que la fiche le décrit.
 */
export function defaultDamageSkill(skills: (SkillDamageProfile | SkillDamageUnsupported)[]): SkillDamageProfile | null {
  const ok = skills.filter((s): s is SkillDamageProfile =>
    estPrisEnCharge(s) && !s.passif && !s.appeleParSortCooperatif && !s.modeAuxiliaire);
  return ok.length > 0 ? ok[ok.length - 1] : null;
}

/**
 * Le sort effectivement retenu pour le calcul : celui demandé s'il existe et
 * qu'il est calculable, sinon le sort par défaut.
 *
 * ⚠️ **Source UNIQUE de cette résolution**, appelée par l'écran ET par la
 * relecture d'une recette en ligne de commande. Un sort introuvable (recette
 * reçue d'un autre joueur, donc écrite pour un autre monstre) retombe
 * silencieusement sur le défaut plutôt que d'échouer — même tolérance que le
 * `monsterCom2usId` d'une recette, qui se re-résout lui aussi contre la box
 * de qui l'importe. Un passif sélectionnable (Tempest, `3213`) se résout
 * comme un sort quand il est demandé : la recette porte alors l'identifiant
 * d'un passif.
 */
/**
 * Quels réglages de combat le sort retenu CONSOMME réellement.
 *
 * ⚠️ **Source unique**, comme `resolveDamageSkill` pour la résolution du sort.
 * Ces deux prédicats vivaient en variables locales de `DamageSetupCard`, qui
 * les appliquait correctement ; la ligne de résumé qui rouvre la fenêtre, elle,
 * affichait la DEF adverse EN DUR — donc « DEF 1000 » sur un sort qui ignore
 * la défense, signalé à l'usage. C'est le défaut que le commentaire d'en-tête
 * de cette carte proscrit : « un champ visible mais sans effet est pire qu'un
 * champ absent — il fait croire à une action ».
 *
 * `null` (aucun sort calculable) : rien n'est consommé.
 */
export function champsDuCombat(resolved: SkillDamageProfile | null): {
  defEnnemie: boolean;
  crit: boolean;
} {
  if (!resolved) return { defEnnemie: false, crit: false };
  return { defEnnemie: !resolved.ignoreDef && !resolved.fixed, crit: !resolved.fixed };
}

export function resolveDamageSkill(
  skills: (SkillDamageProfile | SkillDamageUnsupported)[],
  skillCom2usId: number | null
): SkillDamageProfile | null {
  if (skillCom2usId != null) {
    const voulu = skills.find((s) => s.skillCom2usId === skillCom2usId);
    if (voulu && estPrisEnCharge(voulu)) return voulu;
  }
  return defaultDamageSkill(skills);
}

// ── Réglage de combat (saisi par l'utilisateur) ──────────────────────────

// Comment traiter le coup critique dans le score : `'crit'` / `'normal'`, le
// plafond haut / le plancher d'un coup unique.
// ⚠️ L'ancien mode `'moyenne'` (espérance pondérée par le Taux Crit) est
// SUPPRIMÉ :
// une recette qui le porte encore est convertie en `'crit'` à l'import, avec
// un avertissement (`parseOptimizerRecipe`, optimizerRecipe.ts) — jamais
// refusée, jamais changée en silence.
export type CritMode = 'crit' | 'normal';

// Ordre d'AFFICHAGE : le défaut d'abord (voir `DEFAULT_DAMAGE_SETUP.critMode`,
// ci-dessous : `'crit'`). N'affecte QUE `Segmented`, pas le type `CritMode`.
// Libellés : `degats.critModes` du dictionnaire.
export const CRIT_MODES: CritMode[] = ['crit', 'normal'];

// ⚠️ Sérialisable et STABLE : ce réglage part dans `OptimizerRecipe` (fichier
// partagé entre joueurs) et traverse le Web Worker. Aucune valeur dérivée
// d'un monstre chargé ici — seulement ce que l'utilisateur a saisi.
export type SetAura = 'fight' | 'determination' | 'enhance' | 'accuracy' | 'tolerance';

// La statistique que chaque aura augmente (valeurs-de-jeu-curees.md, « Sets d'aura, les cinq stats » :
// Fight → ATQ, Determination → DEF, Enhance → PV, Accuracy → PRE,
// Tolerance → RES), la même que `statsDebutCombat` applique.
export const STAT_DE_L_AURA: Readonly<Record<SetAura, 'atk' | 'def' | 'hp' | 'acc' | 'res'>> = {
  fight: 'atk',
  determination: 'def',
  enhance: 'hp',
  accuracy: 'acc',
  tolerance: 'res',
};

// Cible calculée d'un sort à séquence curée (voir `DamageSetup.cibleDegatsParSort`) :
// la cible visée, qui reçoit toute la séquence, ou UN autre ennemi, qui ne
// reçoit que ses coups de zone.
export type CibleDegats = 'visee' | 'secondaire';

// Les deux crans, libellés retenus par l'utilisateur : la cible visée d'abord, le défaut. Partagés par le
// `Segmented` de « Compétence utilisée » (DamageSetupCard.tsx) et la ligne du
// sort du CLI (optimizer-search.ts) : une seule écriture des libellés.
// Libellés : `degats.cibles` du dictionnaire ; le résumé sous l'objectif dit
// la cible secondaire par `degats.cibleSecondaireResume`.
export const CIBLES_DEGATS: CibleDegats[] = ['visee', 'secondaire'];

export interface DamageSetup {
  // `null` = « le sort par défaut » (voir `defaultDamageSkill`) : une recette
  // partagée reste valable même si son auteur et son lecteur n'optimisent pas
  // le même monstre.
  skillCom2usId: number | null;
  enemyDef: number;
  enemyHp: number;
  enemyHpPct: number;
  // PV actuels de l'ATTAQUANT, en pourcentage de ses PV max de combat.
  // Optionnel pour préserver les recettes antérieures ; absent = pleine vie.
  ownHpPct?: number;
  // Pourcentage d'alliés encore vivants lu par Justice. Absent = 100 %.
  livingAlliesPct?: number;
  // Ennemis vivants à l'impact des dégâts répartis. Entier de 1 à 4 ; absent
  // = un ennemi, ce qui préserve les anciennes recettes.
  aliveEnemies?: number;
  // Réserve de Sacrifice de Lamiella/Velaska, linéaire de 0 à 100.
  sacrificeReservePct?: number;
  // ATQ totale adverse pour les comparaisons. Absent = 0, donc aucune cible
  // artificiellement forte dans les anciennes recettes.
  enemyAtk?: number;
  // La cible de Yuji/Rick n'a encore subi aucune destruction de PV. C'est une
  // condition binaire : absent/faux = bonus inactif, jamais deviné.
  enemyHpNotDestroyed?: boolean;
  /** @deprecated Ancien pourcentage, accepté à la lecture mais ignoré. */
  enemyDestroyedHpPct?: number;
  // VIT totale de l'adversaire (buffs compris) — saisie manuelle, comme
  // `enemyDef`. Ne sert QUE si le sort/passif lit `{Relative SPD}`. Optionnel
  // : une recette exportée avant ce champ n'en a aucun, `resolvedEnemySpd`
  // retombe alors sur `DEFAULT_DAMAGE_SETUP.enemySpd`.
  enemySpd?: number;
  // Saisie en parties de l'adversaire (lead, base, runes) qui PRODUIT les
  // quatre totaux ci-dessus — le calcul ne lit jamais ce champ, seulement
  // `enemyHp`/`enemyDef`/`enemyAtk`/`enemySpd`, que `avecTotauxAdversaire`
  // (saisieAdversaire.ts) tient à jour. Absent (ancienne recette, défaut) :
  // les totaux sont ceux qui ont été écrits.
  adversaire?: SaisieAdversaire;
  // ÉLÉMENT de l'adversaire visé — sert aux lignes d'artéfact
  // « Aug. des dgts infl. au <élément> » (codes 300-304, voir
  // `ArtifactDamageProfile`) et, quand l'adversaire est saisi en parties, à
  // l'ATQ élémentaire de SES compétences d'invocateur (`detailAdversaire`).
  //
  // ⚠️ **`null`/absent = « ignorer l'élément »**, et c'est le défaut : ces
  // lignes comptent alors **0**, et l'artéfact d'attribut se juge sur ses
  // autres propriétés. C'est un choix EXPLICITE de l'utilisateur, pas un
  // repli dégradé — optimiser « contre n'importe qui » est un cas d'usage à
  // part entière, aussi légitime que « contre du Feu ».
  //
  // ⚠️ Optionnel : une recette exportée AVANT ce champ n'en a aucun, et
  // retombe donc sur « ignorer l'élément » — soit exactement le comportement
  // qu'elle avait quand elle a été exportée.
  //
  // ⚠️ À NE PAS confondre avec le paramètre `element` de
  // `computeSkillDamageDetail`, qui est celui de l'ATTAQUANT (il décide des
  // compétences d'invocateur). Celui-ci décrit la CIBLE.
  enemyElement?: ElementKey | null;
  // Ce que la CIBLE oppose aux dégâts au-delà de ses PV et de sa DEF. Écrits
  // par le Calculateur de dégâts (`reglageContreLeDefenseur`,
  // calculateurDegats.ts) depuis la fiche du défenseur ; l'écran de
  // l'Optimizer ne les saisit pas. Absents = 0, calcul inchangé.
  //
  // `enemyReductionPct` — % de dégâts reçus en moins, ADDITIF dans le terme
  // Réductions avec la Marque et Mirinae (`Artefact + Passif − Mirinae/Marque`,
  // swcalc) : lignes d'artéfact 305-309, propriété Ténacité de la relique,
  // passif de réduction. Voir `termesDuReglage` pour ce qu'il touche.
  enemyReductionPct?: number;
  // `enemyCritDmgRecuPct` — points de Dgts CRIT reçus en moins (ligne
  // d'artéfact 214), retranchés dans le terme Crit (`− CDtaken`, swcalc) :
  // sans effet sur un coup non critique.
  enemyCritDmgRecuPct?: number;
  // `enemyReductionFacteur` — le produit des réductions MULTIPLICATIVES de la
  // cible, entre 0 et 1 : chacune est un facteur à part du terme Réductions
  // (`Réductions = Σ Additif × Multiplicatif₁ × Multiplicatif₂ …`, swcalc :
  // « Apply each DamageDecrease effect one by one »). Le buff Renvoi de dégâts
  // (× 0,7) et le passif de Camilla sur un coup critique (× 0,5) en sont.
  // Absent = 1.
  enemyReductionFacteur?: number;
  // `enemyDmgRecuEnPlusPct` — % de dégâts reçus EN PLUS par un passif de la
  // cible (Darion, second éveil : 15 %). ADDITIF dans le terme Réductions, du
  // côté de la Marque : règle donnée par l'utilisateur (2026-12-27), sans
  // relevé en jeu. Voir `termesDuReglage`. Absent = 0.
  enemyDmgRecuEnPlusPct?: number;
  // Leader skill d'ÉQUIPE (pas le sien, qui n'agit jamais sur lui-même) —
  // choisi dans « Effets actifs », voir `LeaderSkillStat`/
  // `LEADER_SKILL_PRESETS` plus haut. Absent = aucun. ⚠️ Généralise
  // l'ancien `leaderSpeedPct` (un pourcentage de VIT nu, sans type) — une
  // recette exportée avant cette généralisation n'a QUE ce champ legacy,
  // jamais `leaderSkill` ; `resolvedLeaderSkill` traduit explicitement
  // l'un vers l'autre (lead VIT), jamais un défaut générique qui perdrait
  // l'information déjà saisie.
  leaderSkill?: { stat: LeaderSkillStat; pct: number };
  // Auras des AUTRES monstres de l'équipe seulement : au plus cinq monstres à
  // trois sets, donc 15 au total. Les activations propres du build viennent
  // de ses six runes (`AurasPropres`, résolues par `activeSets`) et ne sont
  // jamais saisies ici. Le combat, le score et, toggle actif, les conditions
  // RES/PRE (`avecAurasConditions`) lisent les deux parts. Remplace l'ancien `setsAura`
  // (total d'équipe, monstre optimisé inclus) : une recette qui le porte non
  // vide est refusée à l'import, jamais réinterprétée (`optimizerRecipe.ts`).
  setsAuraExternes?: { set: SetAura; nombre: number }[];
  /** @deprecated Remplacé par `leaderSkill` (lead VIT). Conservé UNIQUEMENT
   * pour la lecture d'une recette exportée avant la généralisation — voir
   * `resolvedLeaderSkill`. Ne jamais écrire ce champ depuis l'écran. */
  leaderSpeedPct?: number;
  atkBuff: boolean;
  defBuff: boolean;
  spdBuff: boolean;
  // ⚠️ Réduction de Défense **déjà active AVANT** le sort — c'est le sens
  // qu'a toujours eu ce réglage, rendu explicite depuis l'ajout de
  // `defBreakParLeSort`.
  defBreak: boolean;
  // Le sort choisi pose LUI-MÊME une réduction de Défense (Roid S1, Silver
  // S2…). Sans effet sur les dégâts du sort lui-même — la réduction atterrit
  // après son propre coup — mais décide du passif déclenché et de la
  // mitigation appliquée à CE passif (voir `PassifOffensifCategorie`,
  // variante `defBreak`). N'a de sens que si `profile.appliqueDefBreak` :
  // l'écran ne l'affiche que dans ce cas. Optionnel (compatibilité arrière).
  defBreakParLeSort?: boolean;
  // Interrupteur « Attaque conjointe », lu par la seule
  // `contexteAttaqueConjointe` (état et défaut pour l'écran :
  // `interrupteurAttaqueConjointe`). Deux sens selon le sort choisi :
  // - S1 ordinaire : appelé par un allié, hors du tour du monstre (209 et 225
  //   comptent, 224 non). Absent = ÉTEINT, ce qui préserve les recettes
  //   antérieures ;
  // - attaque des familles Chakram Dancer et Boomerang Warrior : un monstre
  //   de l'autre famille est au combat. Absent = ALLUMÉ (décision de
  //   l'utilisateur, 2026-10-16) ; seul `false` l'éteint.
  // Sans effet sur tout autre sort.
  attaqueConjointe?: boolean;
  // Seconde vignette « Pendant le tour d'un allié », lue par la seule
  // `contexteAttaqueConjointe` (état pour l'écran : `vignettePendantTourAllie`).
  // Sur un S1 des familles Chakram Dancer et Boomerang Warrior, interrupteur
  // « Attaque conjointe » allumé : l'attaque commune a lieu pendant le tour de
  // l'allié, hors du tour du monstre (224 non, 411 oui ; décision de
  // l'utilisateur, 2026-10-16). Absent = ÉTEINT. Sans effet sur tout autre
  // sort, ni quand l'interrupteur des familles est éteint.
  pendantTourAllie?: boolean;
  brand: boolean;
  // Effets d'ÉQUIPE (un autre monstre que celui optimisé) — voir les
  // constantes `EULDONG_CD_POINTS`/`MIRINAE_BONUS_PCT`/`DEBORAH_AMPLIFY`/
  // `MIRIAM_AMPLIFY_PCT`/`TRANSMISSION_BONUS_PCT`/`VELASKA_PCT_PAR_PV_PERDU`
  // plus haut. Optionnels : absents/`false` sur une recette exportée avant
  // ces champs, comportement strictement inchangé.
  euldongActif?: boolean;
  mirinaeActif?: boolean;
  deborahActif?: boolean;
  // La cible est un boss de donjon : Deborah n'amplifie alors la baisse de DEF
  // que de 15 % (`DEBORAH_AMPLIFY_BOSS`). Posé par l'Optimizer de donjon seul
  // (src/lib/donjon/combat.ts) ; absent partout ailleurs, sans effet.
  cibleBoss?: boolean;
  miriamActif?: boolean;
  transmissionActif?: boolean;
  velaskaActif?: boolean;
  // % de PV PERDUS du monstre optimisé, saisi par l'utilisateur — l'app ne
  // simule pas les PV du monstre en combat (voir `bonusDegatsConditionnel`,
  // même limite pour Indomitable Will/Self Repair). Sans effet si
  // `velaskaActif` est faux. 0 par défaut = aucun bonus, jamais deviné.
  velaskaPvPerduPct?: number;
  critMode: CritMode;
  // Compétences d'invocateur prises en compte (ex-totems/drapeaux) — voir
  // `SummonerSkills`. ⚠️ Ne porte QUE le choix : l'élément du monstre, dont
  // dépend la compétence « Puis. d'att. de <élément> », se redéduit du monstre
  // optimisé chez qui relit la recette, jamais stocké ici.
  summonerSkills: SummonerSkills;
  // Passifs offensifs « bonus »/« conditionnel » activés par l'utilisateur —
  // voir `PassifOffensifCategorie`. Clé = `Competence.com2usId` DU PASSIF
  // (pas du sort actif choisi), valeur = la condition est remplie. Absent de
  // la map = désactivé, le comportement par défaut (jamais un bonus deviné
  // actif). Ne porte QUE les passifs « bonus »/« conditionnel » : un passif
  // `toujours` n'a pas de bouton, il n'y figure jamais.
  // Optionnel : une recette exportée AVANT ce champ a un `damageSetup`
  // complet par ailleurs mais sans cette clé — jamais supposé présent en
  // lecture (`?.`), voir `passifActif`.
  passifsOffensifs?: Record<number, boolean>;
  // États qui ne pilotent que les statistiques de combat. Séparés des
  // conditions de dégâts afin qu'un passif à deux clauses indépendantes
  // (Astar : cible plus haute en PV / Astar déjà touchée) expose bien deux
  // interrupteurs distincts.
  statsCombatActives?: Record<number, boolean>;
  // Nombre de coups choisi par l'utilisateur pour un sort/passif à coups
  // VARIABLES (`SkillDamageProfile.hitsRange`) — clé = `skillCom2usId` DU
  // SORT/PASSIF concerné (sort actif ou passif, même espace de clés que
  // `passifsOffensifs`). Absent = repli sur `hitsRange.min`, voir
  // `resolvedHits`. Sans effet sur un sort dont `hitsRange` est absent.
  coupsPersonnalises?: Record<number, number>;
  // Cible calculée pour un sort à séquence curée qui porte un coup de zone
  // (Blade Surge, voir `cibleSecondairePriseEnCharge`), clé = `skillCom2usId`
  // DU SORT, même espace de clés que `coupsPersonnalises`. Clé absente =
  // `'visee'` (défaut). `'secondaire'` calcule UN autre ennemi, jamais la
  // somme sur tous : les champs de la cible (DEF, PV, élément…) le décrivent
  // alors. Sans effet sur un sort sans cette capacité. Voir `cibleDegatsRetenue`.
  cibleDegatsParSort?: Record<number, CibleDegats>;
  // Pourcentage de stack CHOISI par l'utilisateur pour un passif à bonus
  // ACCUMULABLE en combat (Momo/Mage — « Secret Book »), clé =
  // `skillCom2usId` du passif, même espace de clés que `passifsOffensifs`.
  // Absent = 0 % (rien à supposer, comme partout ailleurs — voir
  // `resolvedStackPct`).
  stackPersonnalise?: Record<number, number>;
  // Nombre d'effets (bénéfiques, et néfastes selon le sort — voir
  // `BONUS_PAR_EFFET_CIBLE_CONNUS`) actuellement présents sur la CIBLE, clé
  // = `skillCom2usId` DU SORT concerné (même espace de clés que
  // `coupsPersonnalises`/`stackPersonnalise`). L'app ne simule aucun effet
  // réel sur l'adversaire (contrairement à ses PV) : absent = 0, jamais
  // deviné.
  effetsCibleCount?: Record<number, number>;
  // true : les valeurs de débuffs ci-dessus sont les AUTRES débuffs,
  // Brise DEF/Marque s'ajoutent. Absent : ancienne recette qui stockait
  // le total, statuts explicites inclus. Les buffs ne sont pas concernés.
  effetsCibleCountAutres?: boolean;
  // Ancien compte des buffs adverses pour les conditions binaires. L'écran
  // écrit 0 ou 1 ; une recette historique > 0 signifie « présent ».
  // Distinct des vrais bonus PAR buff (`effetsCibleCount`).
  buffsCibleCount?: Record<number, number>;
  // Nouvelle recette : AUTRES buffs propres, hors ATQ/DEF/VIT explicites.
  // Ancienne recette (marqueur absent) : total historique inclusif.
  buffsPropresCount?: Record<number, number>;
  buffsPropresCountAutres?: boolean;
  // Buffs présents sur l'ensemble des alliés (Elsharion), compteur distinct
  // des buffs propres. Absent = 0.
  buffsAlliesCount?: Record<number, number>;
  // Malus actuellement portés par Alesia et convertis par Inverted Output.
  // Trois états distincts : leur coefficient n'est pas interchangeable.
  atkDebuff?: boolean;
  defDebuff?: boolean;
  spdDebuff?: boolean;
  // Compteur saisi par l'utilisateur pour un sort à `bonusCoefficientParCompteur`
  // (Crawler/Frankenstein — nombre d'attaques reçues avant de lancer ce
  // sort), clé = `skillCom2usId` DU SORT, même espace de clés que
  // `coupsPersonnalises`/`effetsCibleCount`. Aucun état de combat simulé :
  // absent = 0, jamais deviné.
  compteurPersonnalise?: Record<number, number>;
  // Nombre de débuffs actuellement présents : sur SOI pour le bonus d'un sort
  // (`SkillDamageProfile.bonusParEffetPropre`, clé = ce sort) ; sur les
  // alliés, soi compris, pour Blessing of Curse (clé = son passif). Même
  // espace de clés que les autres compteurs. Absent = 0, jamais deviné.
  effetsPropresCount?: Record<number, number>;
  // Scénario explicite de poses réussies entre les coups. Absent/inactif =
  // ancien comportement, aucune réussite implicite.
  scenariosEffetsEntreCoups?: Record<number, ScenarioEffetsEntreCoups>;
  // Rang du PREMIER coup qui ignore la DEF, choisi pour un sort à
  // `ignoreDefAPartirDuCoup` (les Blade Dancers), clé = `skillCom2usId` DU
  // SORT ; les coups suivants ignorent aussi. `null` = aucun coup n'ignore,
  // permis seulement sans coup inconditionnel. Clé absente = le défaut du sort
  // (son seul coup inconditionnel, ou aucun), jamais une réussite supposée ;
  // une valeur hors des rangs permis retombe sur ce même défaut. Lu par
  // `resolvedPremierCoupIgnoreDef`, sans effet sur tout autre sort.
  premierCoupIgnoreDefParSort?: Record<number, number | null>;
  // Coups (rangs à partir de 1) qui ignorent la DEF, cochés un par un pour un
  // sort à `ignoreDefParCoupChoisi` (Fei), clé = `skillCom2usId` DU SORT. Clé
  // absente = aucun coup n'ignore, jamais une réussite supposée ; un rang au-delà
  // des coups retenus n'a pas lieu. Sans effet sur tout autre sort.
  coupsIgnorantDefParSort?: Record<number, number[]>;
  // PV ACTUELS (%) juste avant le déclenchement d'un sacrifice (Calculated
  // Sacrifice — `bonusSacrifice`), clé = `skillCom2usId` DU SORT. Absent =
  // 100 (premier tour) — voir `resolvedPvActuelsAvantSacrificePct`, SEUL
  // compteur de ce fichier dont le défaut n'est pas 0 (même exception que
  // `defaut: 6` de Julie, un point de départ représentatif).
  pvActuelsAvantSacrificePct?: Record<number, number>;
}

// Adversaire de référence : ni un boss ni une cible nue. 1500 DEF et 40 000
// PV correspondent à une cible d'arène/siège ordinaire — le point de
// comparaison le plus courant (valeurs choisies par l'utilisateur).
export const DEFAULT_DAMAGE_SETUP: DamageSetup = {
  setsAuraExternes: [],
  skillCom2usId: null,
  enemyDef: 1500,
  enemyHp: 40000,
  enemyHpPct: 100,
  ownHpPct: 100,
  livingAlliesPct: 100,
  aliveEnemies: 1,
  sacrificeReservePct: 0,
  enemyAtk: 1000,
  enemyHpNotDestroyed: false,
  // ⚠️ Contrairement à `enemyDef`/`enemyHp`, PAS recoupé avec un outil de
  // référence de la communauté — une VIT de base plate, à ajuster au cas par
  // cas (les 20 sorts qui en dépendent ciblent presque tous une AUTRE cible
  // que « arène/siège ordinaire »).
  enemySpd: 100,
  atkBuff: false,
  defBuff: false,
  spdBuff: false,
  defBreak: false,
  defBreakParLeSort: false,
  brand: false,
  euldongActif: false,
  mirinaeActif: false,
  deborahActif: false,
  miriamActif: false,
  transmissionActif: false,
  velaskaActif: false,
  // ⚠️ Demande explicite de l'utilisateur : « critique » comme valeur par
  // défaut — le plafond d'un coup isolé. C'est aussi la valeur vers laquelle
  // une recette portant l'ancien mode « Moyenne » est convertie.
  critMode: 'crit',
  // ⚠️ « Combat » est le seul défaut possible : ces compétences s'appliquent
  // en permanence en jeu. « Guilde » ne s'ajoute que lorsque l'utilisateur
  // décrit explicitement un contenu de guilde.
  summonerSkills: 'normal',
  passifsOffensifs: {},
  effetsCibleCountAutres: true,
  buffsPropresCountAutres: true,
  statsCombatActives: {},
  coupsPersonnalises: {},
  scenariosEffetsEntreCoups: {},
  buffsAlliesCount: {},
  atkDebuff: false,
  defDebuff: false,
  spdDebuff: false,
};

// ── Le calcul ────────────────────────────────────────────────────────────

function total(stats: StatRow[], key: StatKey): number {
  return stats.find((s) => s.key === key)?.total ?? 0;
}

/**
 * Le leader skill RÉELLEMENT retenu — `setup.leaderSkill` si présent,
 * sinon traduit l'ancien `leaderSpeedPct` (nu, sans type) en lead VIT
 * plutôt qu'un défaut générique qui perdrait la valeur déjà saisie par
 * l'utilisateur avant la généralisation. `null` = aucun lead choisi.
 */
export function resolvedLeaderSkill(setup: DamageSetup): { stat: LeaderSkillStat; pct: number } | null {
  if (setup.leaderSkill) return setup.leaderSkill;
  const legacy = setup.leaderSpeedPct;
  return legacy ? { stat: 'Attack Speed', pct: legacy } : null;
}

// Part EXTERNE seule (voir `DamageSetup.setsAuraExternes`). Le combat et le
// score y ajoutent les activations propres du build (`nombreAuraEffectif`).
export function nombreAura(setup: DamageSetup, set: SetAura): number {
  return setup.setsAuraExternes?.find((entree) => entree.set === set)?.nombre ?? 0;
}

/**
 * Les activations d'aura PROPRES à un build : ce que ses runes activent
 * réellement, résolu par `activeSets` — répétitions comprises, Intangible
 * compris quand il complète un set, set demandé ou non. `requirement.sets`
 * n'est qu'un minimum de recherche, jamais ce compteur.
 *
 * ⚠️ **Jamais stocké dans `DamageSetup`** (qui voyage dans la recette) et
 * **jamais déduit des `StatRow`** : c'est un argument OBLIGATOIRE de chaque
 * calcul de combat et de score, pour que `tsc` signale tout appel qui
 * l'oublierait. `AUCUNE_AURA_PROPRE` se passe explicitement quand il n'y a
 * réellement aucun équipement (stats synthétiques, monstre sans rune).
 */
export type AurasPropres = Readonly<Record<SetAura, number>>;

export const AUCUNE_AURA_PROPRE: AurasPropres = Object.freeze({
  fight: 0,
  determination: 0,
  enhance: 0,
  accuracy: 0,
  tolerance: 0,
});

export function aurasPropresDesRunes(runes: readonly { set: string }[]): AurasPropres {
  return aurasPropresDesSetsActifs(activeSets(runes.map((r) => r.set)));
}

// Même vecteur depuis un résultat d'`activeSets` déjà calculé sur les six
// runes, pour ne pas le recalculer dans la boucle d'appariement.
export function aurasPropresDesSetsActifs(actifs: readonly string[]): AurasPropres {
  const out = { fight: 0, determination: 0, enhance: 0, accuracy: 0, tolerance: 0 };
  for (const set of actifs) {
    if (set in out) out[set as SetAura]++;
  }
  return out;
}

// Le total EFFECTIF d'un set d'aura pour ce build : part externe saisie +
// activations propres. Lecture du combat et du score ; les conditions
// RES/PRE combinent `pointsAuraResPre` et `pointsAuraResPrePropres`.
export function nombreAuraEffectif(setup: DamageSetup, propres: AurasPropres, set: SetAura): number {
  return nombreAura(setup, set) + propres[set];
}

// Ce qu'une activation de Tolerance ou d'Accuracy ajoute, en points de RES ou
// de Précision (règle de l'utilisateur, `valeurs-de-jeu-curees.md`). ⚠️ Pas la
// valeur de Fight, Determination et Enhance, qui donnent 8 % de la stat de base.
export const POINTS_RES_PRE_PAR_AURA = 10;

// Points RES/PRE de la part EXTERNE, constante sur toute la recherche, pour
// les conditions min/max (`avecAurasConditions`). Le combat ne passe pas ici.
export function pointsAuraResPre(setup: DamageSetup, compter = true): { res: number; acc: number } {
  return compter
    ? {
        res: POINTS_RES_PRE_PAR_AURA * nombreAura(setup, 'tolerance'),
        acc: POINTS_RES_PRE_PAR_AURA * nombreAura(setup, 'accuracy'),
      }
    : { res: 0, acc: 0 };
}

// Points RES/PRE de la part PROPRE à un build, pour les conditions : la
// même règle (`POINTS_RES_PRE_PAR_AURA` par activation), sur Tolerance et
// Accuracy seules.
export function pointsAuraResPrePropres(propres: AurasPropres): { res: number; acc: number } {
  return { res: POINTS_RES_PRE_PAR_AURA * propres.tolerance, acc: POINTS_RES_PRE_PAR_AURA * propres.accuracy };
}

/**
 * Le nombre de coups RÉELLEMENT retenu pour `profile` : la valeur choisie
 * par l'utilisateur (`setup.coupsPersonnalises`) si `profile.hitsRange`
 * l'autorise, sinon `profile.hits` (déjà le minimum de la plage quand elle
 * existe — jamais une surestimation par défaut). Bornée à `hitsRange` par
 * sécurité, au cas où la clé viendrait d'une recette écrite pour une autre
 * plage (régénération des données SWARFARM, par exemple).
 */
export function resolvedHits(
  profile: SkillDamageProfile,
  setup: DamageSetup,
  // ATQ du build, seulement pour un coup en plus déduit du champ « ATQ adverse »
  // (Brutal Fists) ou des tranches d'ATQ (Stormfist, avec `atkBase`) ; sans lui,
  // cette condition compte pour éteinte.
  combat?: StatsCombatPourCoups
): number {
  if (!profile.hitsRange) return profile.hits;
  if (coupsEnPlusDeCondition(profile)) {
    const deConditions = profile.hits + coupsEnPlusActifs(profile, setup, combat);
    const ancien = coupsEnPlusSaisiAncienneRecette(profile, setup);
    return Math.min(profile.hitsRange.max, Math.max(deConditions, ancien ?? 0));
  }
  const choisi = setup.coupsPersonnalises?.[profile.skillCom2usId];
  if (choisi == null) return profile.hits;
  return Math.min(profile.hitsRange.max, Math.max(profile.hitsRange.min, choisi));
}

/**
 * Le nombre de coups que l'AFFICHAGE annonce (résumé de l'écran, ligne du CLI).
 * Une seule règle : celle de `resolvedHits`, jamais une seconde copie.
 *
 * - Avec `combat` (stats de combat d'un build) : le nombre exact que compte le
 *   calcul, `hits === max`.
 * - Sans build (le résumé décrit le réglage, pas un build) : si un coup en plus
 *   dépend de l'ATQ du build (`atkCibleSousAtkPropre`, Brutal Fists), il n'est
 *   ni acquis ni éteint — l'affichage annonce la plage (`dependDuBuild`) au lieu
 *   d'un minimum qui passerait pour le nombre du calcul. Affichage seulement :
 *   jamais appelée dans la boucle de l'optimiseur.
 */
export function coupsAffichesDuSort(
  profile: SkillDamageProfile,
  setup: DamageSetup,
  combat?: StatsCombatPourCoups
): { hits: number; max: number; dependDuBuild: boolean } {
  const hits = resolvedHits(profile, setup, combat);
  const dependDuBuild =
    !combat && !!profile.hitsRange && !!profile.conditionsCombat?.some(coupsEnPlusDeduitDuBuild);
  if (!dependDuBuild || !profile.hitsRange) return { hits, max: hits, dependDuBuild: false };
  const enPlus = (profile.conditionsCombat ?? [])
    .filter(coupsEnPlusDeduitDuBuild)
    .reduce((somme, c) => somme + (c.coupsEnPlus ?? 0), 0);
  return { hits, max: Math.min(profile.hitsRange.max, hits + enPlus), dependDuBuild: true };
}

/** Ce sort règle un coup en plus par une condition, pas par un champ de coups ? */
export function coupsEnPlusDeCondition(profile: SkillDamageProfile): boolean {
  return !!profile.conditionsCombat?.some((c) => c.coupsEnPlus);
}

function coupsEnPlusActifs(
  profile: SkillDamageProfile,
  setup: DamageSetup,
  combat?: StatsCombatPourCoups
): number {
  let extra = 0;
  for (const c of profile.conditionsCombat ?? []) {
    if (c.type === 'atkParTranche') {
      // Sans build : aucune tranche acquise (le minimum), jamais devinée.
      if (combat) extra += coupsParTranche(combat.atk, combat.atkBase, c.tranchePct, c.coupsEnPlus ?? 0);
      continue;
    }
    if (
      c.coupsEnPlus &&
      (conditionCombatActive(c, setup, profile.skillCom2usId, null, setup.enemyHpPct, combat) ||
        (c.type === 'debuffCiblePresent' && poseAvantLesCoupsEnPlus(profile, setup)))
    ) {
      extra += c.coupsEnPlus;
    }
  }
  return extra;
}

/**
 * Le scénario des poses entre les coups pose-t-il un effet nocif pendant les
 * coups de BASE du sort (au plus tard après son dernier coup de base) ? Alors
 * la cible en porte un quand viennent les coups en plus « contre une cible
 * affligée » (Whirlpool de Tanjiro : le Gel du coup 1 donne deux coups de
 * plus). Sans scénario actif : non, rien n'est supposé posé.
 */
function poseAvantLesCoupsEnPlus(profile: SkillDamageProfile, setup: DamageSetup): boolean {
  const scenario = setup.scenariosEffetsEntreCoups?.[profile.skillCom2usId];
  if (!scenario?.actif || !profile.effetsEntreCoups?.length) return false;
  return profile.effetsEntreCoups.some((effet) => {
    const rang = scenario.apresCoup?.[effet.id];
    return rang != null && rang >= 1 && rang <= profile.hits && (!effet.coups || effet.coups.includes(rang));
  });
}

/**
 * Lecture d'une ANCIENNE recette : ces sorts portaient un
 * nombre de coups saisi (`coupsPersonnalises`). Il reste lu, borné à la plage,
 * tant que l'interrupteur du sort n'a pas été touché (clé absente de
 * `passifsOffensifs`) ; toucher l'interrupteur, dans un sens ou l'autre, rend la
 * main aux conditions. Réservé aux interrupteurs : un coup déduit de l'ATQ adverse
 * (Brutal Fists) n'a plus aucune saisie qui le corrigerait, la déduction prévaut.
 */
function coupsEnPlusSaisiAncienneRecette(profile: SkillDamageProfile, setup: DamageSetup): number | null {
  if (!profile.hitsRange) return null;
  if (!profile.conditionsCombat?.some((c) => c.coupsEnPlus && !coupsEnPlusDeduitDuBuild(c))) return null;
  const choisi = setup.coupsPersonnalises?.[profile.skillCom2usId];
  if (choisi == null || setup.passifsOffensifs?.[profile.skillCom2usId] !== undefined) return null;
  return Math.min(profile.hitsRange.max, Math.max(profile.hitsRange.min, choisi));
}

/**
 * Un interrupteur de coups en plus s'affiche-t-il allumé ? Le réglage de la
 * condition, ou une ancienne recette qui portait déjà plus que le minimum.
 */
export function coupsEnPlusAncienneRecetteActif(profile: SkillDamageProfile, setup: DamageSetup): boolean {
  const ancien = coupsEnPlusSaisiAncienneRecette(profile, setup);
  return ancien != null && ancien > profile.hits;
}
/**
 * La cible RÉELLEMENT calculée pour `profile` : `'secondaire'` seulement si
 * le réglage le demande ET que la séquence curée du sort porte un coup de
 * zone ; sinon `'visee'` — clé absente, valeur inconnue ou sort sans cette
 * capacité, jamais un cran secondaire appliqué à un sort qui ne l'a pas.
 */
export function cibleDegatsRetenue(profile: SkillDamageProfile, setup: DamageSetup): CibleDegats {
  const capable = profile.sequenceDeCoups?.some((g) => g.zone) ?? false;
  return capable && setup.cibleDegatsParSort?.[profile.skillCom2usId] === 'secondaire' ? 'secondaire' : 'visee';
}

/**
 * Ce que le résumé sous l'objectif (`resumeCombat`, OptimizerSection.tsx) dit
 * de la cible calculée, juste après le sort : « autres ennemis » quand la
 * cible RETENUE par le calcul (`cibleDegatsRetenue`, qui porte déjà la
 * capacité du sort) est un autre ennemi ; `null` pour la cible visée, le
 * défaut, et pour tout sort sans coup de zone curé. `profile` est le sort
 * RÉSOLU, jamais celui que désigne l'identifiant stocké.
 */
export function resumeCibleDegatsRetenue(profile: SkillDamageProfile, setup: DamageSetup, t: Dictionnaire): string | null {
  return cibleDegatsRetenue(profile, setup) === 'secondaire' ? t.degats.cibleSecondaireResume : null;
}

/**
 * Rang du premier coup qui ignore la DEF RÉELLEMENT retenu pour `profile`
 * (les coups suivants l'ignorent aussi), ou `null` quand aucun coup ne
 * l'ignore par ce mécanisme : sort sans `ignoreDefAPartirDuCoup`, ou variante
 * sans coup inconditionnel réglée sur « aucun ». Le choix de
 * `setup.premierCoupIgnoreDefParSort` s'il est permis, sinon le défaut du
 * sort : son coup inconditionnel, ou aucun — jamais une ATB supposée à 0.
 *
 * ⚠️ Une valeur hors des rangs permis (recette éditée à la main, sort d'un
 * autre monstre, données régénérées) retombe sur ce défaut, comme
 * `resolvedHits` borne la sienne : jamais un coup 1 qui ignore, jamais
 * « aucun » quand un coup est inconditionnel.
 */
export function resolvedPremierCoupIgnoreDef(profile: SkillDamageProfile, setup: DamageSetup): number | null {
  const regle = profile.ignoreDefAPartirDuCoup;
  if (!regle) return null;
  const choisi = setup.premierCoupIgnoreDefParSort?.[profile.skillCom2usId];
  if (choisi === null && regle.dernierCoupInconditionnel === null) return null;
  if (typeof choisi === 'number' && regle.rangsPermis.includes(choisi)) return choisi;
  return regle.dernierCoupInconditionnel;
}

/**
 * Un cran du réglage « Ignore la DEF (jauge de la cible à 0) » : le rang du
 * premier coup qui ignore la DEF (`null` = aucun) et son libellé d'écran.
 */
export interface CranIgnoreDef {
  rang: number | null;
  libelle: string;
}

/**
 * Les crans proposés pour un sort à `ignoreDefAPartirDuCoup` (les Blade
 * Dancers), dans l'ordre du sélecteur — ou `null` pour tout autre sort, et
 * c'est ce `null` qui décide que le sélecteur n'apparaît pas. DÉRIVÉS de la
 * règle curée du sort, jamais d'une liste par sort : sans coup inconditionnel,
 * « Aucun » (le défaut) puis « Dès le Nᵉ coup » pour chaque rang permis ; avec,
 * « Dès le Nᵉ coup » pour les rangs qui le précèdent, puis « Nᵉ coup seul »
 * (le défaut) — « aucun » n'y existe pas. Libellés retenus par l'utilisateur.
 *
 * ⚠️ Source UNIQUE de ces libellés : le sélecteur de l'écran, le résumé du
 * sort et la ligne du CLI les lisent ici (`resumeIgnoreDefRetenu`).
 */
export function cransIgnoreDefAPartirDuCoup(profile: SkillDamageProfile, t: Dictionnaire): CranIgnoreDef[] | null {
  const regle = profile.ignoreDefAPartirDuCoup;
  return regle ? cransDeLaRegleIgnoreDef(regle, t) : null;
}

/**
 * Les crans d'une règle curée de `IGNORE_DEF_A_PARTIR_DU_COUP_PAR_ID` — les
 * SEULES valeurs permises du réglage pour ce sort. Le sélecteur de l'écran
 * (`cransIgnoreDefAPartirDuCoup`) et la validation de la recette
 * (`validerDamageSetup`, optimizerRecipe.ts) les dérivent d'ici : une valeur
 * que l'écran ne peut pas écrire, la recette ne l'accepte pas.
 */
export function cransDeLaRegleIgnoreDef(regle: IgnoreDefAPartirDuCoupProfile, t: Dictionnaire): CranIgnoreDef[] {
  const c = t.degats.crans;
  return rangsDeLaRegleIgnoreDef(regle).map((rang) => ({
    rang,
    libelle: rang === null ? c.aucun : rang === regle.dernierCoupInconditionnel ? c.seul(rang) : c.desLe(rang),
  }));
}

// Les rangs seuls, dans l'ordre des crans : `null` (« aucun ») d'abord quand la
// règle n'a pas de coup inconditionnel. Ce que la recette accepte.
export function rangsDeLaRegleIgnoreDef(regle: IgnoreDefAPartirDuCoupProfile): (number | null)[] {
  return [...(regle.dernierCoupInconditionnel === null ? [null] : []), ...regle.rangsPermis];
}

/**
 * Le cran RÉELLEMENT retenu pour `profile` — celui de
 * `resolvedPremierCoupIgnoreDef`, donc du calcul : une valeur stockée hors des
 * crans y retombe sur le défaut du sort —, ou `null` pour un sort sans cette
 * règle. L'écran montre ce que le calcul applique, jamais la valeur stockée.
 */
export function cranIgnoreDefRetenu(profile: SkillDamageProfile, setup: DamageSetup, t: Dictionnaire): CranIgnoreDef | null {
  const rang = resolvedPremierCoupIgnoreDef(profile, setup);
  return cransIgnoreDefAPartirDuCoup(profile, t)?.find((c) => c.rang === rang) ?? null;
}

/**
 * La phrase qui dit le cran retenu — « Ignore la DEF : dès le 2ᵉ coup »,
 * « … : aucun », « … : 7ᵉ coup seul » —, ou `null` pour un sort sans cette
 * règle. UNE phrase pour le résumé du sort à l'écran et la ligne du CLI.
 */
export function resumeIgnoreDefRetenu(profile: SkillDamageProfile, setup: DamageSetup, t: Dictionnaire): string | null {
  const cran = cranIgnoreDefRetenu(profile, setup, t);
  if (!cran) return null;
  return t.degats.ignoreDefRetenu(`${cran.libelle.charAt(0).toLowerCase()}${cran.libelle.slice(1)}`);
}

/**
 * Dégâts totaux du sort (tous coups confondus) pour un build donné, ET les PV
 * restants de la cible une fois le sort encaissé.
 *
 * Suit l'équation de docs/02-app/mecaniques/ :
 *   `(Mult × Crit × FacteurDéf + Additionnel) × Réductions`
 * — `DMG%` et `Variance` valent 1 en v1 (voir l'en-tête du fichier), et un
 * sort à dégâts FIXES passe par la branche « Additionnel » : ni critique, ni
 * facteur de défense.
 *
 * ⚠️ **Les coups sont simulés UN PAR UN quand la formule lit les PV courants
 * de la cible** (`{Target Current HP %}`, ex. Benedict/Dominic — Weakness
 * Shot, `{ATK}*(3.1 - 1.2*{Target Current HP %})`, 4 coups) : chaque coup
 * creuse les PV, donc le coup suivant frappe une cible plus basse et son
 * ratio monte. Multiplier un seul coup par `hits` sous-estimait sévèrement
 * ces sorts — le 4ᵉ coup de Weakness Shot vaut bien plus que le 1ᵉʳ.
 * Les sorts qui n'en dépendent pas gardent le chemin court (une seule
 * évaluation × `hits`), au coût identique à avant.
 */
/**
 * VIT de combat effectivement utilisée pour `{Relative SPD}`, l'ignore-DEF
 * par écart de VIT et le crit garanti si plus rapide (`monsterCritSiPlusRapide`)
 * — confirmé par l'utilisateur : runes + totem (compris dans le pourcentage
 * de compétence d'invocateur, comme les autres stats), buff de VIT
 * (éventuellement AMPLIFIÉ par un artéfact « Effet aug. VIT », voir
 * `speedBuffAmpliPct`), et un bonus de leader skill d'ÉQUIPE saisi à la main
 * (`setup.leaderSkill` — le sien n'agit jamais sur lui-même). Les deux
 * derniers pourcentages sont SOMMÉS puis appliqués en une seule fois, comme
 * les autres buffs de ce module (`buff()` plus bas) — pas composés en
 * plusieurs étapes multiplicatives.
 */
export function maVitCombat(stats: StatRow[], setup: DamageSetup, element: ElementKey | null = null, ampliVitPct = 0): number {
  const bonus = summonerSkillBonus(setup.summonerSkills, element);
  const row = stats.find((s) => s.key === 'spd');
  // ⚠️ Un leader skill de VIT porte sur la VIT de BASE, pas sur le total
  // runé — EXACTEMENT `pctSpeedBonus`/`combatSpeed` (speed.ts, page RTA) :
  // `base + rune + ceil(base × (totem+lead+swift)/100)`, jamais un
  // pourcentage appliqué au total. Sommé avec la compétence d'invocateur
  // (même nature : un pourcentage de la BASE) AVANT le seul `ceil`, comme
  // `pctSpeedBonus` le fait pour totem+lead+swift — « ne jamais arrondir
  // bonus par bonus », l'écart d'un point déjà documenté et corrigé une
  // fois dans speed.ts ne doit pas resurgir ici.
  const leader = resolvedLeaderSkill(setup);
  const pctLeaderBase = leader?.stat === 'Attack Speed' ? leader.pct : 0;
  const base = row ? row.total + Math.ceil((row.base * (bonus.pct.spd + pctLeaderBase)) / 100) : 0;
  // Miriam (« Blacksmith's Technique ») amplifie AUSSI le buff de VIT, en
  // plus d'un éventuel artéfact « Effet aug. VIT » (`ampliVitPct`) — les
  // deux sources se SOMMENT avant d'amplifier, comme plusieurs lignes
  // d'artéfact identiques le font déjà (voir `speedBuffAmpliPct`). Un buff
  // de combat, LUI, porte sur le TOTAL (base+rune+lead déjà posés), pas sur
  // la seule base — mécanique différente du lead, jamais la même formule.
  const ampliMiriam = setup.miriamActif ? MIRIAM_AMPLIFY_PCT : 0;
  const pctBuff = setup.spdBuff ? SPD_BUFF_PCT * (1 + (ampliVitPct + ampliMiriam) / 100) : 0;
  return (base * (100 + pctBuff)) / 100;
}

/**
 * L'INVERSE de `maVitCombat` : la VIT totale (base + runes + bonus de set)
 * nécessaire pour atteindre une vitesse FINALE visée.
 *
 * ⚠️ **Vocabulaire.** « Vitesse de combat » = base + runes + lead +
 * invocateur (`combatSpeed`, speed.ts) ; « vitesse FINALE » = celle-là **plus
 * le buff de vitesse et son amplification par les artéfacts**, ce que calcule
 * `maVitCombat` — dont le nom est donc trompeur, hérité d'avant que la
 * distinction soit posée.
 *
 * ⚠️ **Écrit ICI, collé à `maVitCombat`**, et pas ailleurs : c'est son
 * inverse exact, terme pour terme. Toute correction de l'une doit sauter aux
 * yeux sur l'autre.
 *
 * ⚠️ **NE PAS confondre avec `runeSpeedForTarget`** (speed.ts), qui inverse
 * `combatSpeed` — donc SANS buff ni amplification — et dont les entrées
 * suivent une autre convention : son paramètre `rune` EXCLUT le bonus de set
 * et traite le Swift à part (`swiftFlat`), là où la VIT totale d'ici l'inclut
 * déjà (`computeStats` applique les bonus de set). Deux fonctions qui se
 * ressemblent sans être interchangeables — sur du speed tuning, où un point
 * décide d'un tick, la confusion serait invisible et grave.
 *
 * @param cible vitesse FINALE visée
 * @param spdBase VIT de base du monstre (jamais la runée)
 * @param ampliVitPct amplification du buff supposée — pour le pré-filtrage,
 *   le MAXIMUM atteignable sur le compte (`ampliVitMaxAtteignable`,
 *   artifactOptim.ts) : une borne optimiste, donc admissible, qui n'écarte
 *   aucun build réalisable.
 */
export function vitTotalePourVitesseFinale(
  cible: number,
  spdBase: number,
  setup: DamageSetup,
  element: ElementKey | null = null,
  ampliVitPct = 0
): number {
  // Mêmes termes que `maVitCombat`, dans le même ordre — toute divergence
  // ici est un bug.
  const bonus = summonerSkillBonus(setup.summonerSkills, element);
  const leader = resolvedLeaderSkill(setup);
  const pctLeaderBase = leader?.stat === 'Attack Speed' ? leader.pct : 0;
  const apportBase = Math.ceil((spdBase * (bonus.pct.spd + pctLeaderBase)) / 100);
  const ampliMiriam = setup.miriamActif ? MIRIAM_AMPLIFY_PCT : 0;
  const pctBuff = setup.spdBuff ? SPD_BUFF_PCT * (1 + (ampliVitPct + ampliMiriam) / 100) : 0;
  // ⚠️ `ceil` : on cherche le SEUIL à atteindre, pas une valeur moyenne. Un
  // `round` laisserait passer un build un demi-point sous la cible.
  const baseEffMin = Math.ceil((cible * 100) / (100 + pctBuff));
  // ⚠️ Jamais négatif : une cible déjà atteinte par la base seule ne doit pas
  // produire un minimum négatif, qui se lirait comme une contrainte absurde.
  return Math.max(0, baseEffMin - apportBase);
}

// DEF de combat (base + rune + lead + invocateur + auras, PUIS le buff de
// combat sur le total) — même structure que `maVitCombat`, pour DEF plutôt
// que VIT, pour `monsterBonusDegatsSelonDef` (Gideon — « selon TA Défense »,
// pas un écart avec la cible comme `bonusEcartDef`).
// ⚠️ Le préfixe vient de `statsDebutCombat` : c'est le même `ceil`
// unique invocateur + lead + auras Determination, jamais une réplique qui
// oublierait l'aura (elle l'oubliait). Aura nulle → valeur
// strictement identique à l'ancienne réplique. Pas d'amplification
// artéfact du buff ici, comme avant (hors périmètre des auras).
function defCombat(stats: StatRow[], setup: DamageSetup, propres: AurasPropres, element: ElementKey | null = null, memo?: MemoCombat): number {
  const defAvecLead = (memo ? memo.debutCombat(stats, setup, propres, element) : statsDebutCombat(stats, setup, propres, element)).def;
  const ampliMiriam = setup.miriamActif ? MIRIAM_AMPLIFY_PCT : 0;
  const pctDefBuff = setup.defBuff ? DEF_BUFF_PCT * (1 + ampliMiriam / 100) : 0;
  return (defAvecLead * (100 + pctDefBuff)) / 100;
}

// L'interrupteur d'état d'un profil `toggle` vit dans le champ de la condition
// de dégâts quand le passif la partage (`togglePartageCondition` : Berserk),
// sinon dans le sien. ⚠️ L'écran qui le pose et le calcul qui le lit passent
// tous deux par ces deux fonctions : écrit dans un champ et lu dans l'autre,
// l'interrupteur d'un défenseur ne faisait rien.
const champDeLInterrupteurDEtat = (profile: Pick<CombatStatProfile, 'togglePartageCondition'>) =>
  profile.togglePartageCondition ? 'passifsOffensifs' : 'statsCombatActives';

/** L'interrupteur d'état de ce profil (`source: 'toggle'`) est-il allumé dans ce réglage ? */
export function interrupteurDEtatActif(
  profile: Pick<CombatStatProfile, 'skillCom2usId' | 'togglePartageCondition'>,
  setup: DamageSetup,
): boolean {
  return setup[champDeLInterrupteurDEtat(profile)]?.[profile.skillCom2usId] ?? false;
}

/** Ce qu'il faut écrire dans le réglage pour allumer ou éteindre l'interrupteur d'état de ce profil. */
export function majInterrupteurDEtat(
  profile: Pick<CombatStatProfile, 'skillCom2usId' | 'togglePartageCondition'>,
  setup: DamageSetup,
  actif: boolean,
): Partial<DamageSetup> {
  const champ = champDeLInterrupteurDEtat(profile);
  const valeur = { ...(setup[champ] ?? {}), [profile.skillCom2usId]: actif };
  return champ === 'passifsOffensifs' ? { passifsOffensifs: valeur } : { statsCombatActives: valeur };
}

function combatStatCount(profile: CombatStatProfile, setup: DamageSetup): number {
  const max = profile.max ?? Number.POSITIVE_INFINITY;
  let count = 0;
  switch (profile.source) {
    case 'toujours':
      count = 1;
      break;
    case 'toggle':
      count = interrupteurDEtatActif(profile, setup) ? 1 : 0;
      break;
    case 'stacks':
      count = setup.stackPersonnalise?.[profile.skillCom2usId] ?? 0;
      break;
    case 'buffsPropres':
      count = resolvedBuffsPropresCount(profile.skillCom2usId, setup);
      break;
    case 'buffsAllies':
      count = setup.buffsAlliesCount?.[profile.skillCom2usId] ?? 0;
      break;
    case 'debuffsPropres':
      count = setup.effetsPropresCount?.[profile.skillCom2usId] ?? 0;
      break;
    case 'debuffsInverses':
      count = 1;
      break;
  }
  return Math.min(max, Math.max(0, count));
}

function resolvedCombatStatBonuses(profiles: CombatStatProfile[], setup: DamageSetup) {
  const out = { atkPct: 0, atkBasePct: 0, defPct: 0, hpBasePct: 0, spdPct: 0, spdFlat: 0, spdBasePct: 0, atkFlat: 0, atkDepuisSpd: 0, crPoints: 0 };
  for (const profile of profiles) {
    if (profile.source === 'debuffsInverses') {
      if (setup.atkDebuff) out.atkPct += 50;
      if (setup.defDebuff) out.defPct += 70;
      if (setup.spdDebuff) out.spdPct += 30;
      continue;
    }
    const count = combatStatCount(profile, setup);
    out.atkPct += (profile.atkPct ?? 0) * count;
    out.atkBasePct += (profile.atkBasePct ?? 0) * count;
    out.defPct += (profile.defPct ?? 0) * count;
    out.hpBasePct += (profile.hpBasePct ?? 0) * count;
    out.spdPct += (profile.spdPct ?? 0) * count;
    out.spdFlat += (profile.spdFlat ?? 0) * count;
    out.spdBasePct += (profile.spdBasePct ?? 0) * count;
    out.atkFlat += (profile.atkFlat ?? 0) * count;
    out.atkDepuisSpd += (profile.atkDepuisSpd ?? 0) * count;
    out.crPoints += (profile.crPoints ?? 0) * count;
  }
  return out;
}

// ATQ de combat COMPLÈTE (base + rune + lead + compétence d'invocateur) —
// Brita/Eivor (Eau), voir `monsterBonusSiAtqSeuil` : confirmé par
// l'utilisateur, « toute source confondue (ATQ de base + rune + lead +
// compétence d'invocateur) ». Pas de buff ATQ (`atkBuff`) ni de Miriam : la
// stat du DÉBUT du combat, pas un instantané de tour.
// ⚠️ Les auras Fight (externes + propres) en font partie :
// « toute source confondue », les seuils sont « des totaux de combat »
// (catalogue-des-passifs.md), et effets-equipe-et-leaders.md (« Sets d'aura
// d'équipe — modèle ») fait entrer les auras dans les passifs. C'est exactement l'ATQ de `statsDebutCombat`, même
// `ceil` unique ; aura nulle → valeur strictement identique à l'ancienne
// réplique locale.
function atkCombatComplet(stats: StatRow[], setup: DamageSetup, propres: AurasPropres, element: ElementKey | null = null, memo?: MemoCombat): number {
  return (memo ? memo.debutCombat(stats, setup, propres, element) : statsDebutCombat(stats, setup, propres, element)).atk;
}

// Taux Crit BRUT (avant plafond à 100 %) — leader Taux Crit + les deux
// modificateurs `monsterWide` qui le touchent directement (`bonusStatFixe`/
// `critRateSelonVit`, voir Lizardman/Glinodon et Ciri Feu/MOS Feu/Reyka) +
// la stat elle-même. Factorisé pour que `monsterBonusDegatsSelonCr`
// (Zenitsu Ténèbres/Qilin Slasher Ténèbres — « selon ton Taux Critique »,
// voir plus bas) et `computeSkillDamageDetail` lisent EXACTEMENT le même
// nombre, jamais deux formules qui pourraient diverger silencieusement.
function crBrutEffectif(
  stats: StatRow[],
  setup: DamageSetup,
  maVit: number,
  monsterWide: Pick<MonsterWideDamageModifiers, 'critRateSelonVit' | 'bonusStatFixe' | 'combatStats'>
): number {
  const leader = resolvedLeaderSkill(setup);
  const pctLeaderCr = leader?.stat === 'Critical Rate' ? leader.pct : 0;
  const crCombat = resolvedCombatStatBonuses(monsterWide.combatStats ?? [], setup).crPoints;
  return crBrutAvec(stats, maVit, monsterWide, pctLeaderCr, crCombat);
}

// Le corps de `crBrutEffectif`, ses deux termes du réglage seul (lead Taux
// Crit, stats de combat) reçus tout faits — préparés (`TermesDuReglage`).
function crBrutAvec(
  stats: StatRow[],
  maVit: number,
  monsterWide: Pick<MonsterWideDamageModifiers, 'critRateSelonVit' | 'bonusStatFixe'>,
  pctLeaderCr: number,
  crCombat: number
): number {
  const crDepuisVit = monsterWide.critRateSelonVit ? Math.floor(maVit / monsterWide.critRateSelonVit.ptsParVit) : 0;
  return total(stats, 'cr') + (monsterWide.bonusStatFixe?.cr ?? 0) + pctLeaderCr + crDepuisVit + crCombat;
}

/**
 * Le Taux Crit au combat, plafonné à 100 % : celui que le jeu tire à chaque
 * coup. C'est `crBrutEffectif`, lu avec la vitesse de combat du réglage, pour
 * qui doit tirer le critique au lieu de le supposer (l'Optimizer de donjon).
 */
export function tauxCritAuCombat(
  stats: StatRow[],
  setup: DamageSetup,
  element: ElementKey | null,
  monsterWide: Pick<MonsterWideDamageModifiers, 'critRateSelonVit' | 'bonusStatFixe' | 'combatStats'>
): number {
  return Math.min(100, Math.max(0, crBrutEffectif(stats, setup, maVitCombat(stats, setup, element), monsterWide)));
}

/** Les stats au début du combat (`statsDebutCombat`). */
export type StatsDebutCombat = { atk: number; def: number; hp: number; spd: number; res: number; acc: number };

/**
 * Ce qu'un calcul de dégâts relit à l'identique d'une paire d'artéfacts à
 * l'autre, calculé UNE fois : le facultatif `memo` de `computeTotalDamage`.
 * Le choix des artéfacts note des milliers de paires pour un même build et
 * une même relique ; deux calculs y dépendent peu de la paire, et tout ce qui
 * ne dépend que du réglage (chronologie des poses entre les coups, termes du
 * réglage) vit dans sa `PreparationReglage` (`reglage`), qui peut servir à
 * toute une file :
 *
 * - les **stats au début du combat** (`statsDebutCombat`) ne lisent que le
 *   tableau de stats, le réglage, les auras propres et l'élément ; or les
 *   paires de mêmes principales reçoivent le MÊME tableau (`statsParPaire`,
 *   puis l'apport de l'effet unique par tableau, `evaluerPourRegime`) ;
 * - les **stats de combat** (`statsDeCombat`) lisent en plus, de la paire, ses
 *   seules amplifications de buff (`ampliAtkPct`, `ampliDefPct`,
 *   `ampliVitPct`), et les stats de combat du monstre (`monsterWide`).
 *
 * ⚠️ **Exact par construction** : chaque valeur est celle de la fonction
 * appelée sur les mêmes entrées, reconnues à leur IDENTITÉ (les nombres par
 * `Object.is`) — aucune formule n'est réécrite, aucun résultat ne change d'un
 * bit. Précondition : ces entrées ne sont pas modifiées pendant la vie du
 * memo (les réglages, profils et tableaux de stats se lisent sans jamais
 * s'écrire ; damage.ts n'en modifie aucun). Ce qu'il rend est partagé : à
 * lire, jamais à modifier.
 *
 * Ce qui ne peut pas être relu ne se retient pas. Les stats ne se retiennent
 * que pour un réglage CONNU de sa préparation (`PreparationReglage`) : celui
 * de `computeTotalDamage` et ceux qu'elle a construits ou retenus elle-même ;
 * un réglage recopié par un appel (coups déduits du build) se calcule sans
 * mémoire : il ne la remplirait que de clés jamais relues ; de même pour
 * d'autres auras propres ou un autre élément que ceux du memo (un élément
 * `undefined` vaut `null`, comme dans `computeTotalDamage`). Bornes :
 * `BORNE_STATS_PAR_REGLAGE` tableaux par réglage, `BORNE_COMBATS_PAR_STATS`
 * jeux d'amplifications par tableau ; atteinte, la mémoire concernée se vide
 * d'un coup.
 *
 * Durée de vie : celle d'un `evaluer` (`evaluerPourRegime`, un par build et
 * par relique essayée), jamais un état du module ; celle de sa préparation,
 * reçue de l'appelant (une file : `CachesResolution.reglage`) ou, à défaut,
 * créée avec lui.
 */
export class MemoCombat {
  // Par réglage connu de la préparation, puis par tableau de stats.
  private parReglage = new Map<DamageSetup, Map<StatRow[], StatsRetenues>>();
  private readonly element: ElementKey | null;
  readonly reglage: PreparationReglage;

  constructor(
    private readonly propres: AurasPropres,
    element: ElementKey | null,
    reglage?: PreparationReglage
  ) {
    // `computeTotalDamage` reçoit un élément `undefined` comme `null`
    // (paramètre par défaut) et le passe ainsi à tout ce qu'il appelle.
    this.element = element ?? null;
    this.reglage = reglage ?? new PreparationReglage();
  }

  // Ce que le memo retient, pour les tests (aucun effet sur un résultat).
  get compte(): { chronologies: number; reglages: number; tableaux: number; combats: number } {
    let tableaux = 0;
    let combats = 0;
    for (const parStats of this.parReglage.values()) {
      tableaux += parStats.size;
      for (const r of parStats.values()) combats += r.combats.length;
    }
    return { chronologies: this.reglage.nombreChronologies, reglages: this.parReglage.size, tableaux, combats };
  }

  // Le réglage et le sort de `computeTotalDamage` : connus de la préparation,
  // leurs stats se retiennent ; leurs chronologies aussi.
  connaitre(setup: DamageSetup, profile?: SkillDamageProfile): void {
    this.reglage.connaitre(setup, profile);
  }

  // Voir `PreparationReglage.chronologie`.
  chronologie(
    profile: SkillDamageProfile,
    setup: DamageSetup,
    monsterWide: Pick<MonsterWideDamageModifiers, 'bonusParEffetCible' | 'conditionsCombat'>,
    supplementaires: SkillDamageProfile[],
    calculer: () => { avant: DamageSetup[]; apres: DamageSetup } | null
  ): { avant: DamageSetup[]; apres: DamageSetup } | null {
    return this.reglage.chronologie(profile, setup, monsterWide, supplementaires, calculer);
  }

  // Les stats retenues pour ce tableau et ce réglage ; `null` si rien ne se retient.
  private retenues(stats: StatRow[], setup: DamageSetup, propres: AurasPropres, element: ElementKey | null): StatsRetenues | null {
    if (propres !== this.propres || element !== this.element) return null;
    let parStats = this.parReglage.get(setup);
    if (!parStats) {
      if (!this.reglage.reglageConnu(setup)) return null;
      if (this.parReglage.size >= BORNE_CONNUS) this.parReglage.clear();
      parStats = new Map();
      this.parReglage.set(setup, parStats);
    }
    let r = parStats.get(stats);
    if (!r) {
      if (parStats.size >= BORNE_STATS_PAR_REGLAGE) parStats.clear();
      r = { debut: null, combats: [] };
      parStats.set(stats, r);
    }
    return r;
  }

  debutCombat(stats: StatRow[], setup: DamageSetup, propres: AurasPropres, element: ElementKey | null): StatsDebutCombat {
    const r = this.retenues(stats, setup, propres, element);
    if (!r) return statsDebutCombat(stats, setup, propres, element);
    if (!r.debut) r.debut = statsDebutCombat(stats, setup, propres, element);
    return r.debut;
  }

  combat(
    stats: StatRow[],
    setup: DamageSetup,
    propres: AurasPropres,
    element: ElementKey | null,
    artefacts: ArtifactDamageProfile,
    monsterWide: Pick<MonsterWideDamageModifiers, 'combatStats'>,
    calculer: () => StatsDeCombat
  ): StatsDeCombat {
    const r = this.retenues(stats, setup, propres, element);
    if (!r) return calculer();
    for (const c of r.combats) {
      if (
        c.monsterWide === monsterWide && Object.is(c.ampliAtkPct, artefacts.ampliAtkPct) &&
        Object.is(c.ampliDefPct, artefacts.ampliDefPct) && Object.is(c.ampliVitPct, artefacts.ampliVitPct)
      ) {
        return c.valeur;
      }
    }
    const valeur = calculer();
    if (r.combats.length >= BORNE_COMBATS_PAR_STATS) r.combats = [];
    r.combats.push({
      monsterWide, ampliAtkPct: artefacts.ampliAtkPct, ampliDefPct: artefacts.ampliDefPct, ampliVitPct: artefacts.ampliVitPct, valeur,
    });
    return valeur;
  }
}

// Ce qu'un `MemoCombat` retient pour un réglage et un tableau de stats.
interface StatsRetenues {
  debut: StatsDebutCombat | null;
  combats: {
    monsterWide: Pick<MonsterWideDamageModifiers, 'combatStats'>;
    ampliAtkPct: number;
    ampliDefPct: number;
    ampliVitPct: number;
    valeur: StatsDeCombat;
  }[];
}

// Au plus tant de chronologies dans une `PreparationReglage` : une pour le
// sort (sous son réglage et sous le critique forcé), une par passif qui
// accompagne chaque coup, une pour l'état après le sort.
export const BORNE_CHRONOLOGIES = 16;
// Au plus tant de tableaux de stats par réglage connu d'un `MemoCombat` : une
// poignée de sommes de principales par build et par relique.
export const BORNE_STATS_PAR_REGLAGE = 64;
// Au plus tant de jeux d'amplifications de buff par tableau de stats : la
// plupart des paires n'en portent aucune.
export const BORNE_COMBATS_PAR_STATS = 16;
// Au plus tant de sorts préparés (`PreparationReglage.sort`) : un par réglage
// d'une file.
export const BORNE_SORTS_PREPARES = 16;
// Au plus tant de découpes et de jeux de termes retenus : un par profil et
// par réglage — le sort, ses tronçons de coups et ses passifs, sous le réglage
// et ceux qui en dérivent (état avant chaque coup, critique forcé).
export const BORNE_DECOUPES = 64;
export const BORNE_TERMES = 256;
// Au plus tant de réglages, de profils connus d'une `PreparationReglage`, et
// de réglages retenus par un `MemoCombat`.
export const BORNE_CONNUS = 64;

// Les modificateurs monstre-wide de `computeSkillDamageDetail`.
type ModificateursMonstre = NonNullable<Parameters<typeof computeSkillDamageDetail>[7]>;

/**
 * Ce qui, dans le calcul des dégâts réels, ne dépend QUE du réglage — le
 * sort, ses passifs, le réglage de combat, les modificateurs monstre-wide et
 * l'élément —, préparé UNE fois au lieu d'une fois par paire d'artéfacts, par
 * build et par relique : le `reglage` d'un `MemoCombat`.
 *
 * - les **chronologies des poses entre les coups** (`chronologieEffetsEntreCoups`) ;
 * - la **préparation du sort** de `computeTotalDamage` (`SortPrepare`) :
 *   contexte d'attaque conjointe du sort, réglage à critique forcé, état de la
 *   cible après le sort, et pour chaque passif qui compte (`passifCompte`) son
 *   contexte conjoint, son bonus acquis (`bonusPassifActif`), son profil et
 *   ses réglages (mode critique, réduction de DEF après le sort, état avant
 *   chaque coup) ; les facteurs de fin de chaîne qui ne lisent que le réglage
 *   (stack saisi, bonus conditionnel, Velaska) ;
 * - la **découpe d'un sort** (`DecoupeDuSort`) : séquence curée en groupes,
 *   ou tronçons de coups (poses entre les coups, ignore DEF à partir d'un
 *   rang) ;
 * - les **termes du réglage** d'un calcul de sort (`TermesDuReglage`).
 *
 * ⚠️ **Exact par construction**, comme `MemoCombat` : chaque valeur est
 * l'expression même du calcul, sur les mêmes entrées reconnues à leur
 * IDENTITÉ ; aucune somme ni aucun produit n'est réassocié (un terme préparé
 * prend sa place dans l'expression ; un préfixe seulement quand l'expression
 * se lit de gauche à droite). Précondition : réglage, sort, passifs et
 * modificateurs ne sont pas modifiés pendant la vie de la préparation. Ce
 * qu'elle rend est partagé : à lire, jamais à modifier.
 *
 * Ce qui ne peut pas être relu ne se retient pas. Sont connus : le réglage et
 * le sort de `computeTotalDamage` (`connaitre`), les réglages que rend une
 * chronologie retenue, les profils et réglages que la préparation construit
 * elle-même (critique forcé, passifs, tronçons) ; une chronologie ne se
 * retient que pour un réglage connu ET un sort de `computeTotalDamage`, une
 * découpe ou des termes que pour un profil et un réglage connus. Un objet
 * recopié par un appel (coups déduits du build) se calcule sans mémoire.
 * Bornes `BORNE_CHRONOLOGIES`, `BORNE_SORTS_PREPARES`, `BORNE_DECOUPES`,
 * `BORNE_TERMES`, `BORNE_CONNUS` ; atteinte, la mémoire concernée se vide d'un
 * coup — à celle des chronologies, tout ce qui est connu est oublié, l'appel
 * courant compris.
 *
 * Durée de vie : celle d'une file de résolution (`CachesResolution.reglage`,
 * `nouveauxCachesResolution`), partagée par tous ses builds et reliques ;
 * sans elle, celle de l'évaluateur (`MemoCombat` en crée une). Jamais un état
 * du module.
 */
export class PreparationReglage {
  private chronologies: {
    profile: SkillDamageProfile;
    setup: DamageSetup;
    monsterWide: Pick<MonsterWideDamageModifiers, 'bonusParEffetCible' | 'conditionsCombat'>;
    supplementaires: SkillDamageProfile[];
    valeur: { avant: DamageSetup[]; apres: DamageSetup } | null;
  }[] = [];
  private reglagesConnus = new Set<DamageSetup>();
  // Les sorts de `computeTotalDamage` : seules leurs chronologies se relisent.
  private sortsConnus = new Set<SkillDamageProfile>();
  // Les profils dont découpe et termes se relisent : ces sorts, et les profils
  // que la préparation construit (passifs, tronçons, groupes d'une séquence).
  private profilsConnus = new Set<SkillDamageProfile>();
  private sorts: {
    profile: SkillDamageProfile;
    passifs: PassifOffensifProfile[];
    setup: DamageSetup;
    monsterWide: ModificateursMonstre;
    stack: BonusDegatsStackableProfile | null;
    conditionnel: BonusDegatsConditionnelProfile | null;
    valeur: SortPrepare;
  }[] = [];
  private decoupes = new Map<SkillDamageProfile, { setup: DamageSetup; monsterWide: ModificateursMonstre; valeur: DecoupeDuSort | null }[]>();
  private nbDecoupes = 0;
  private termesRetenus = new Map<DamageSetup, Map<SkillDamageProfile, { element: ElementKey | null; monsterWide: ModificateursMonstre; valeur: TermesDuReglage }[]>>();
  private nbTermes = 0;
  // Calculs faits, relectures et calculs hors mémoire (objet inconnu) : le
  // compte de travail des tests et des diagnostics, sans effet sur un résultat.
  private readonly calculs = {
    chronologies: 0, sorts: 0, sortsLus: 0, decoupes: 0, decoupesLues: 0, decoupesHorsMemoire: 0,
    termes: 0, termesLus: 0, termesHorsMemoire: 0,
  };

  get nombreChronologies(): number {
    return this.chronologies.length;
  }

  get compte(): {
    retenus: { chronologies: number; sorts: number; decoupes: number; termes: number };
    calculs: PreparationReglage['calculs'];
  } {
    return {
      retenus: { chronologies: this.chronologies.length, sorts: this.sorts.length, decoupes: this.nbDecoupes, termes: this.nbTermes },
      calculs: { ...this.calculs },
    };
  }

  // Le réglage de `computeTotalDamage` et, avec lui, son sort.
  connaitre(setup: DamageSetup, profile?: SkillDamageProfile): void {
    this.ajouterReglage(setup);
    if (profile && !this.sortsConnus.has(profile)) {
      if (this.sortsConnus.size >= BORNE_CONNUS) this.sortsConnus.clear();
      this.sortsConnus.add(profile);
      this.ajouterProfil(profile);
    }
  }

  reglageConnu(setup: DamageSetup): boolean {
    return this.reglagesConnus.has(setup);
  }

  private ajouterReglage(setup: DamageSetup): void {
    if (this.reglagesConnus.has(setup)) return;
    if (this.reglagesConnus.size >= BORNE_CONNUS) this.reglagesConnus.clear();
    this.reglagesConnus.add(setup);
  }

  private ajouterProfil(profile: SkillDamageProfile): void {
    if (this.profilsConnus.has(profile)) return;
    if (this.profilsConnus.size >= BORNE_CONNUS) this.profilsConnus.clear();
    this.profilsConnus.add(profile);
  }

  chronologie(
    profile: SkillDamageProfile,
    setup: DamageSetup,
    monsterWide: Pick<MonsterWideDamageModifiers, 'bonusParEffetCible' | 'conditionsCombat'>,
    supplementaires: SkillDamageProfile[],
    calculer: () => { avant: DamageSetup[]; apres: DamageSetup } | null
  ): { avant: DamageSetup[]; apres: DamageSetup } | null {
    for (const c of this.chronologies) {
      if (
        c.profile === profile && c.setup === setup && c.monsterWide === monsterWide &&
        c.supplementaires.length === supplementaires.length &&
        c.supplementaires.every((p, i) => p === supplementaires[i])
      ) {
        return c.valeur;
      }
    }
    this.calculs.chronologies++;
    const valeur = calculer();
    // Un réglage ou un sort inconnu est un objet recopié par cet appel : aucun
    // appel ne redemandera cette chronologie, ni les réglages qu'elle rend.
    if (!this.reglagesConnus.has(setup) || !this.sortsConnus.has(profile)) return valeur;
    if (this.chronologies.length >= BORNE_CHRONOLOGIES) {
      // Tout ce qui est connu est oublié, l'appel courant compris : il ne
      // revient qu'au prochain computeTotalDamage. La chronologie courante est
      // retenue et ses réglages dérivés réinscrits ci-dessous ; le calcul déjà
      // fait reste utilisable pendant cet appel.
      this.chronologies = [];
      this.reglagesConnus.clear();
      this.sortsConnus.clear();
      this.profilsConnus.clear();
    }
    this.chronologies.push({ profile, setup, monsterWide, supplementaires: [...supplementaires], valeur });
    if (valeur) {
      for (const s of valeur.avant) this.ajouterReglage(s);
      this.ajouterReglage(valeur.apres);
    }
    return valeur;
  }

  // La préparation du sort de `computeTotalDamage` : ses entrées sont celles
  // de l'appel (`connaitre`), toujours retenue.
  sort(
    profile: SkillDamageProfile,
    passifs: PassifOffensifProfile[],
    setup: DamageSetup,
    monsterWide: ModificateursMonstre,
    stack: BonusDegatsStackableProfile | null,
    conditionnel: BonusDegatsConditionnelProfile | null
  ): SortPrepare {
    for (const s of this.sorts) {
      if (
        s.profile === profile && s.passifs === passifs && s.setup === setup && s.monsterWide === monsterWide &&
        s.stack === stack && s.conditionnel === conditionnel
      ) {
        this.calculs.sortsLus++;
        return s.valeur;
      }
    }
    this.calculs.sorts++;
    const valeur = preparerSort(profile, passifs, setup, monsterWide, stack, conditionnel, this);
    if (this.sorts.length >= BORNE_SORTS_PREPARES) this.sorts = [];
    this.sorts.push({ profile, passifs, setup, monsterWide, stack, conditionnel, valeur });
    // Les objets construits une fois pour toutes sont désormais connus.
    if (valeur.setupSort && valeur.setupSort !== setup) this.ajouterReglage(valeur.setupSort);
    if (valeur.setupCritForce) this.ajouterReglage(valeur.setupCritForce);
    for (const pp of valeur.passifs) {
      this.ajouterProfil(pp.profil);
      for (const variante of pp.setups ?? []) for (const s of variante) this.ajouterReglage(s);
    }
    return valeur;
  }

  // La découpe d'un appel de `computeSkillDamageDetail` (`null` : un calcul
  // simple).
  decoupe(profile: SkillDamageProfile, setup: DamageSetup, monsterWide: ModificateursMonstre): DecoupeDuSort | null {
    const parProfil = this.decoupes.get(profile);
    if (parProfil) {
      for (const d of parProfil) {
        if (d.setup === setup && d.monsterWide === monsterWide) {
          this.calculs.decoupesLues++;
          return d.valeur;
        }
      }
    }
    if (!this.profilsConnus.has(profile) || !this.reglagesConnus.has(setup)) {
      this.calculs.decoupesHorsMemoire++;
      return decoupeDuSort(profile, setup, monsterWide, this);
    }
    this.calculs.decoupes++;
    const valeur = decoupeDuSort(profile, setup, monsterWide, this);
    if (this.nbDecoupes >= BORNE_DECOUPES) {
      this.decoupes.clear();
      this.nbDecoupes = 0;
    }
    const liste = this.decoupes.get(profile);
    if (liste) liste.push({ setup, monsterWide, valeur });
    else this.decoupes.set(profile, [{ setup, monsterWide, valeur }]);
    this.nbDecoupes++;
    for (const g of valeur?.groupes ?? []) {
      this.ajouterProfil(g.profil);
      if (g.setup) this.ajouterReglage(g.setup);
    }
    for (const t of valeur?.troncons ?? []) {
      this.ajouterProfil(t.profil);
      this.ajouterReglage(t.setup);
    }
    return valeur;
  }

  // Les termes du réglage d'un calcul de sort.
  termes(profile: SkillDamageProfile, setup: DamageSetup, element: ElementKey | null, monsterWide: ModificateursMonstre): TermesDuReglage {
    const parProfil = this.termesRetenus.get(setup)?.get(profile);
    if (parProfil) {
      for (const t of parProfil) {
        if (t.element === element && t.monsterWide === monsterWide) {
          this.calculs.termesLus++;
          return t.valeur;
        }
      }
    }
    if (!this.profilsConnus.has(profile) || !this.reglagesConnus.has(setup)) {
      this.calculs.termesHorsMemoire++;
      return termesDuReglage(profile, setup, element, monsterWide);
    }
    this.calculs.termes++;
    const valeur = termesDuReglage(profile, setup, element, monsterWide);
    if (this.nbTermes >= BORNE_TERMES) {
      this.termesRetenus.clear();
      this.nbTermes = 0;
    }
    let parReglage = this.termesRetenus.get(setup);
    if (!parReglage) {
      parReglage = new Map();
      this.termesRetenus.set(setup, parReglage);
    }
    const liste = parReglage.get(profile);
    if (liste) liste.push({ element, monsterWide, valeur });
    else parReglage.set(profile, [{ element, monsterWide, valeur }]);
    this.nbTermes++;
    return valeur;
  }
}

/** Un passif qui compte après le sort, préparé (`SortPrepare`). */
export interface PassifPrepare {
  p: PassifOffensifProfile;
  contexte: ContexteAttaqueConjointe | null;
  // `bonusPassifActif` : le surplus d'un passif `bonus` est-il acquis ?
  bonusActif: boolean;
  // Le profil calculé : celui du passif, ses coups résolus sur ceux du sort
  // (`coupsDuSortActif`), ou, coup par coup, un coup (`avant` non nul).
  profil: SkillDamageProfile;
  // L'état de la cible qu'il lit (après le sort, ou le réglage pour une
  // attaque qui le précède), réduction de DEF comprise, avant son mode
  // critique ; `null` coup par coup.
  base: DamageSetup | null;
  // Coup par coup (Feng Yan) : l'état avant chaque coup du sort.
  avant: DamageSetup[] | null;
  // Les réglages avec son mode critique, construits une fois quand la
  // préparation est retenue, sans puis avec le critique forcé (un par coup
  // coup par coup) ; `null` sinon : construits à chaque appel.
  setups: [DamageSetup[], DamageSetup[]] | null;
}

/** Ce que `computeTotalDamage` lit du seul réglage (`PreparationReglage.sort`). */
export interface SortPrepare {
  vitEnnemie: number;
  contexteSort: ContexteAttaqueConjointe | null;
  // Le réglage du sort choisi : celui de l'appel, Marque comprise quand une
  // attaque d'avant le sort la pose (`poseMarqueAvantLeSort`).
  setupSort: DamageSetup | null;
  // Le réglage du sort sous critique forcé, construit une fois quand la
  // préparation est retenue ; `null` sinon.
  setupCritForce: DamageSetup | null;
  passifs: readonly PassifPrepare[];
  facteurStack: number;
  conditionnelActif: boolean;
  facteurVelaska: number;
}

// Le réglage d'un passif avec son mode critique — `'jamais'`/`'toujours'`
// propres au passif, sinon le critique forcé du sort pour un passif `'suit'`.
function avecModeCritique(base: DamageSetup, p: PassifOffensifProfile, forceCrit: boolean): DamageSetup {
  return {
    ...base,
    ...(forceCrit && p.critique === 'suit' ? { critMode: 'crit' as const } : {}),
    ...(p.critique === 'jamais' ? { critMode: 'normal' as const } : {}),
    ...(p.critique === 'toujours' ? { critMode: 'crit' as const } : {}),
  };
}

// Aucun passif qui compte : la liste vide partagée, sans allocation.
const AUCUN_PASSIF: readonly PassifPrepare[] = Object.freeze([]);

// ⚠️ Le brouillon du sort préparé d'un `computeTotalDamage` SANS préparation :
// réécrit en entier à chaque appel, lu par lui seul (`computeTotalDamage`
// n'appelle aucun autre `computeTotalDamage`). Jamais une mémoire.
const SORT_SANS_MEMOIRE: SortPrepare = {
  vitEnnemie: 0, contexteSort: null, setupSort: null, setupCritForce: null, passifs: AUCUN_PASSIF,
  facteurStack: 0, conditionnelActif: false, facteurVelaska: 0,
};

// Le corps de `PreparationReglage.sort` (`reglage` présent : un objet neuf,
// retenu), ou sa version sans mémoire (`reglage` absent : écrit dans le
// brouillon `SORT_SANS_MEMOIRE` ; les réglages à mode critique ne sont pas
// construits d'avance, `computeTotalDamage` les recopie à chaque appel comme
// avant).
function preparerSort(
  profile: SkillDamageProfile,
  passifs: PassifOffensifProfile[],
  setup: DamageSetup,
  monsterWide: ModificateursMonstre,
  stack: BonusDegatsStackableProfile | null,
  conditionnel: BonusDegatsConditionnelProfile | null,
  reglage?: PreparationReglage
): SortPrepare {
  // État de la cible après le dernier coup du sort, poses du scénario
  // comprises, pour les contributions qui SUIVENT le sort ; `null` sans
  // scénario actif (voir `etatCibleApresSort`).
  const setupApresSort = etatCibleApresSort(profile, passifs, setup, monsterWide, reglage);
  // Protection de l'ombre : l'attaque d'avant le sort pose une Marque, que le
  // sort et les passifs qui le suivent lisent ; l'attaque elle-même non.
  const marqueAvant = !setup.brand && passifs.some((p) => p.poseMarqueAvantLeSort && passifCompte(p, profile, setup));
  const setupDuSort = marqueAvant ? { ...setup, brand: true } : setup;
  let prepares: PassifPrepare[] | null = null;
  for (const p of passifs) {
    if (!passifCompte(p, profile, setup)) continue;
    prepares ??= [];
    const avant = p.coupsDuSortActif ? setupsAvantChaqueCoup(profile, setup, monsterWide, [p.profile], reglage) : null;
    const contexte = contexteAttaqueConjointe(p.profile, setup, 'suite-du-sort');
    const bonusActif = bonusPassifActif(p, setup);
    if (avant) {
      // Feng Yan : chaque instance de Winds and Clouds accompagne le coup
      // actif correspondant. Elle lit donc le Brise DEF/la Marque AVANT ce
      // coup, et non l'état final après les trois coups.
      prepares.push({
        p, contexte, bonusActif, profil: { ...p.profile, hits: 1, hitsRange: undefined }, base: null, avant,
        setups: reglage ? [avant.map((s) => avecModeCritique(s, p, false)), avant.map((s) => avecModeCritique(s, p, true))] : null,
      });
      continue;
    }
    // `hitsRange: undefined` : `hits` est déjà la valeur RÉSOLUE du sort
    // actif, `resolvedHits` ne doit pas la re-résoudre une seconde fois via
    // un éventuel `coupsPersonnalises[p.skillCom2usId]` sans rapport.
    const profil = p.coupsDuSortActif ? { ...p.profile, hits: resolvedHits(profile, setup), hitsRange: undefined } : p.profile;
    // Une contribution qui SUIT le sort lit l'état de la cible après son
    // dernier coup : sous scénario, les poses entre les coups comprises ;
    // sinon le réglage, avec la réduction que le sort pose lui-même. Une
    // attaque qui le PRÉCÈDE (`avantLeSort`) lit le réglage tel quel.
    const etatApres = setupApresSort ?? setup;
    const etatCible = p.avantLeSort ? setup : marqueAvant ? { ...etatApres, brand: true } : etatApres;
    const base = { ...etatCible, defBreak: p.avantLeSort ? setup.defBreak : defBreakApres(etatCible) };
    prepares.push({
      p, contexte, bonusActif, profil, base, avant: null,
      setups: reglage ? [[avecModeCritique(base, p, false)], [avecModeCritique(base, p, true)]] : null,
    });
  }
  const r: SortPrepare = reglage
    ? { vitEnnemie: 0, contexteSort: null, setupSort: null, setupCritForce: null, passifs: AUCUN_PASSIF, facteurStack: 0, conditionnelActif: false, facteurVelaska: 0 }
    : SORT_SANS_MEMOIRE;
  // ⚠️ Bornée à 1, comme dans `computeSkillDamageDetail`.
  r.vitEnnemie = Math.max(1, setup.enemySpd ?? DEFAULT_DAMAGE_SETUP.enemySpd!);
  r.contexteSort = contexteAttaqueConjointe(profile, setup, 'sort-choisi');
  r.setupSort = setupDuSort;
  r.setupCritForce = reglage ? { ...setupDuSort, critMode: 'crit' as const } : null;
  r.passifs = prepares ?? AUCUN_PASSIF;
  r.facteurStack = stack ? 1 + resolvedStackPct(stack, setup) / 100 : 1;
  r.conditionnelActif = !!(
    conditionnel &&
    conditionnel.excludeSkillCom2usId !== profile.skillCom2usId &&
    bonusDegatsConditionnelActif(conditionnel, setup)
  );
  r.facteurVelaska = setup.velaskaActif ? 1 + (VELASKA_PCT_PAR_PV_PERDU * (setup.velaskaPvPerduPct ?? 0)) / 100 : 1;
  return r;
}

/**
 * La découpe d'un calcul de sort en appels (`computeSkillDamageDetail`) : les
 * groupes d'une séquence curée (`groupes`, avec le rang de leur premier coup),
 * ou les tronçons de coups consécutifs qui lisent le même réglage et le même
 * état de DEF (`troncons`) ; `null` pour un calcul simple.
 */
export type DecoupeDuSort =
  | { groupes: { profil: SkillDamageProfile; rang: number; setup?: DamageSetup }[]; troncons: null }
  | { groupes: null; troncons: { profil: SkillDamageProfile; setup: DamageSetup; premier: number }[] };

function decoupeDuSort(
  profile: SkillDamageProfile,
  setup: DamageSetup,
  monsterWide: ModificateursMonstre,
  reglage?: PreparationReglage
): DecoupeDuSort | null {
  // ── Séquence curée (Blade Surge) : un appel ordinaire par groupe de coups ──
  // (voir `computeSkillDamageDetail`) : la cible secondaire ne reçoit que les
  // groupes de zone ; le rang compte tous les coups, reçus ou non.
  const sequence = profile.sequenceDeCoups;
  if (sequence) {
    const secondaire = cibleDegatsRetenue(profile, setup) === 'secondaire';
    // Sous scénario de poses, chaque coup lit l'état qui le précède : un groupe
    // de plusieurs coups se découpe coup par coup. ⚠️ La cible secondaire ne
    // reçoit que les poses d'un coup de ZONE (PPK Combo : la Réduction de DEF
    // du coup 5, jamais celle du coup 4 ; Fatal Mortar Bullet : rien du coup 1) —
    // `scenarioPourLaCibleSecondaire` retire les autres.
    const setupScenario = secondaire ? scenarioPourLaCibleSecondaire(profile, setup) : setup;
    const setupsScenario = setupsAvantChaqueCoup(profile, setupScenario, monsterWide, [], reglage);
    const groupes: { profil: SkillDamageProfile; rang: number; setup?: DamageSetup }[] = [];
    let rang = 0;
    for (const groupe of sequence) {
      if (!secondaire || groupe.zone) {
        const profilGroupe = (coups: number): SkillDamageProfile => ({
          ...profile,
          formule: groupe.formule,
          noeud: groupe.noeud,
          variables: groupe.variables,
          hits: coups,
          hitsRange: undefined,
          aoe: groupe.zone,
          effetsEntreCoups: undefined,
          sequenceDeCoups: undefined,
          // Un groupe `horsLecteurs` ne lit pas les effets de la cible.
          ...(groupe.horsLecteurs
            ? {
              bonusParEffetCible: undefined,
              brutParEffetCible: undefined,
              conditionsCombat: profile.conditionsCombat?.filter((c) => c.type !== 'debuffCiblePresent'),
            }
            : {}),
        });
        if (setupsScenario) {
          for (let k = 0; k < groupe.coups; k++) groupes.push({ profil: profilGroupe(1), rang: rang + k, setup: setupsScenario[rang + k] });
        } else groupes.push({ profil: profilGroupe(groupe.coups), rang });
      }
      rang += groupe.coups;
    }
    return { groupes, troncons: null };
  }
  // Découpe COUP PAR COUP, en tronçons de coups consécutifs qui lisent le même
  // réglage et le même état de DEF : un tronçon par coup sous un scénario de
  // poses entre les coups (chaque coup lit l'état qui le précède), sinon au plus
  // deux pour un ignore DEF à partir d'un rang (Blade Dancers) — les coups
  // avant le rang, mitigés par la DEF, puis ceux à partir de lui, qui
  // l'ignorent. Le coup 1 n'ignore jamais par ce mécanisme : le rang retenu
  // vaut au moins 2 (`rangsPermis`). Aucune ATB n'est déduite.
  const setupsScenario = setupsAvantChaqueCoup(profile, setup, monsterWide, [], reglage);
  const rangIgnoreDef = resolvedPremierCoupIgnoreDef(profile, setup);
  // Coups cochés un par un (Fei) : seulement pour un sort qui le permet.
  const coupsCoches = profile.ignoreDefParCoupChoisi ? setup.coupsIgnorantDefParSort?.[profile.skillCom2usId] : undefined;
  const avecCoches = !!coupsCoches && coupsCoches.length > 0;
  if (!setupsScenario && rangIgnoreDef === null && !avecCoches) return null;
  const coups = setupsScenario ? setupsScenario.length : resolvedHits(profile, setup);
  const coupInconditionnel = profile.ignoreDefAPartirDuCoup?.dernierCoupInconditionnel ?? null;
  const ignoreAuCoup = (n: number) =>
    profile.ignoreDef || n === coupInconditionnel || (rangIgnoreDef !== null && n >= rangIgnoreDef) ||
    (avecCoches && coupsCoches!.includes(n));
  const troncons: { profil: SkillDamageProfile; setup: DamageSetup; premier: number }[] = [];
  for (let premier = 1; premier <= coups; ) {
    let dernier = premier;
    if (!setupsScenario) {
      while (dernier < coups && ignoreAuCoup(dernier + 1) === ignoreAuCoup(premier)) dernier++;
    }
    troncons.push({
      profil: {
        ...profile,
        hits: dernier - premier + 1,
        hitsRange: undefined,
        effetsEntreCoups: undefined,
        ignoreDefAPartirDuCoup: undefined,
        ignoreDefParCoupChoisi: undefined,
        ignoreDef: ignoreAuCoup(premier),
      },
      setup: setupsScenario ? setupsScenario[premier - 1] : setup,
      premier,
    });
    premier = dernier + 1;
  }
  return { groupes: null, troncons };
}

/**
 * Les termes d'un calcul de sort (`computeSkillDamageDetail`, hors séquence et
 * tronçons) qui ne lisent que le profil, le réglage, l'élément et les
 * modificateurs monstre-wide — chacun l'expression même de ce calcul, qui les
 * lit à leur place (voir `PreparationReglage`).
 */
export interface TermesDuReglage {
  // Points de Dgts CRIT des compétences d'invocateur, d'Euldong et d'un lead
  // Dgts CRIT ; points de Taux Crit d'un lead et des stats de combat.
  cdPointsInvocateur: number;
  cdEuldong: number;
  // Points de Dgts CRIT que la cible retranche (`enemyCritDmgRecuPct`).
  cdRecuCible: number;
  pctLeaderCd: number;
  pctLeaderCr: number;
  crCombat: number;
  pvMax: number;
  vitEnnemie: number;
  pvPropresPct: number;
  // `pvPropresPct / 100`.
  fractionPvPropres: number;
  alliesVivants: number;
  ennemisVivants: number;
  reserveSacrifice: number;
  compteEffetsDirect: number;
  compteEffetsMonstre: number;
  stackPropre: number;
  // `1 + skillupDamagePct / 100`, le début du terme de critique.
  critTermBase: number;
  facteurDefBreak: number;
  // La mitigation quand aucune fraction de DEF n'est ignorée.
  mitigationSansIgnore: number;
  reductionsUniverselles: number;
  reductions: number;
  facteurEffetCible: number;
  facteurEffetCibleMonstre: number;
  facteurEffetPropre: number;
  facteurConditionnelPropre: number;
  facteurStackPropre: number;
  coups: number;
  // `coeffParPoint × compteur` (Rage Charge), avant la variable lue.
  prefixeCompteur: number;
  ajoutCiblePvMax: number;
  // Les trois pourcentages de Calculated Sacrifice, avant les PV max.
  prefixeSacrifice: number;
  formuleLitPvCible: boolean;
  ignoreDefParCoup: boolean;
}

export function termesDuReglage(
  profile: SkillDamageProfile,
  setup: DamageSetup,
  element: ElementKey | null,
  monsterWide: ModificateursMonstre,
  cible?: TermesDuReglage
): TermesDuReglage {
  const leader = resolvedLeaderSkill(setup);
  const pvPropresPct = Math.min(100, Math.max(0, setup.ownHpPct ?? 100));
  const compteEffetsDirect = profile.bonusParEffetCible ? countEffetsCiblePourProfile(profile, setup) : 0;
  const compteEffetsMonstre = monsterWide.bonusParEffetCible
    ? countEffetsCiblePourMonstre(monsterWide.bonusParEffetCible, setup)
    : 0;
  const stackPropre = profile.bonusStackPropre
    ? Math.min(profile.bonusStackPropre.triggerMax, Math.max(0, setup.stackPersonnalise?.[profile.skillCom2usId] ?? 0))
    : 0;
  const facteurDefBreak = setup.defBreak
    ? 1 - (1 - DEF_BREAK_FACTOR) * (setup.deborahActif ? (setup.cibleBoss ? DEBORAH_AMPLIFY_BOSS : DEBORAH_AMPLIFY) : 1)
    : 1;
  // La DEF effective du calcul, sa fraction ignorée nulle.
  const fractionIgnoree = 0;
  const defEff = profile.ignoreDef ? 0 : Math.max(0, setup.enemyDef) * facteurDefBreak * (1 - fractionIgnoree);
  // La réduction de la cible (`enemyReductionPct`) entre dans le même sac
  // additif que la Marque : `Réductions = 1 − Artefact − Passif + Marque`
  // (swcalc), jamais un second facteur. Marque 25 % contre un passif de 35 % :
  // × 0,90, et non × 1,25 × 0,65 = × 0,8125.
  //
  // ⚠️ **Cité, pas mesuré** — et c'est le cas partout où ce terme agit. Elle
  // est posée ici, dans la part que lisent aussi les bombes et le bucket
  // Additionnel, parce que l'équation de référence multiplie
  // `(… + Additionnel)` par Réductions. Aucun relevé en jeu ne dit si un
  // passif de réduction touche une bombe ou des dégâts bruts : Mirinae, du
  // même terme, a été mesurée sans effet sur les deux. Si la réduction ne les
  // touchait pas non plus, ces deux parts sortiraient sans elle (une bombe
  // sur un passif de 35 % : × 1 au lieu de × 0,65).
  //
  // Le terme ne descend pas sous zéro : des réductions cumulées au-delà de
  // 100 % annulent les dégâts, elles ne soignent pas. Le plancher se pose sur
  // chaque somme entière (avec et sans Mirinae), pas sur une part.
  const reductionCible = Math.max(0, setup.enemyReductionPct ?? 0) / 100;
  // Ce qu'un passif de la cible AJOUTE aux dégâts qu'elle reçoit
  // (`enemyDmgRecuEnPlusPct`) s'ajoute dans la somme, comme la Marque, que
  // swcalc y range (« Artifact + Passive − Mirinae/Branding ») : règle DONNÉE
  // PAR L'UTILISATEUR (2026-12-27, « ça s'ajoute »), sans relevé en jeu. Un
  // facteur à part donnerait, pour 15 % en plus sur un passif d'allié de
  // 20 %, × 0,92 (0,80 × 1,15) au lieu de × 0,95 : c'est ce qu'un relevé
  // aurait à départager.
  const hausseCible = Math.max(0, setup.enemyDmgRecuEnPlusPct ?? 0) / 100;
  const sommeUniverselle = 1 + (setup.brand ? BRAND_BONUS_PCT / 100 : 0) + hausseCible - reductionCible;
  // Les réductions multiplicatives de la cible (`enemyReductionFacteur`)
  // multiplient le terme entier, donc ses deux formes : la somme additive
  // d'abord, plancher compris, puis chaque facteur (swcalc, cité). Comme la
  // réduction additive, elles touchent aussi les bombes et le bucket
  // Additionnel, sans relevé en jeu qui le confirme pour ces deux parts.
  const facteurCible = Math.min(1, Math.max(0, setup.enemyReductionFacteur ?? 1));
  const reductionsUniverselles = Math.max(0, sommeUniverselle) * facteurCible;
  const horsPorteeMirinae = profile.bombe || profile.fixed;
  const pctEffetsCible = profile.bonusParEffetCible
    ? bonusPctParEffet(profile.bonusParEffetCible, compteEffetsDirect)
    : 0;
  const pctEffetsPropres = profile.bonusParEffetPropre
    ? profile.bonusParEffetPropre.pct *
      Math.max(
        0,
        profile.bonusParEffetPropre.source === 'buffs'
          ? resolvedBuffsPropresCount(profile.skillCom2usId, setup)
          : setup.effetsPropresCount?.[profile.skillCom2usId] ?? 0
      )
    : 0;
  const bonusCompteur = profile.bonusCoefficientParCompteur;
  // Écrits dans `cible` (le brouillon du calcul sans préparation), sinon dans
  // un objet neuf, retenu par la préparation.
  const r = cible ?? termesVides();
  r.cdPointsInvocateur = summonerSkillBonus(setup.summonerSkills, element).cdPoints;
  r.cdEuldong = setup.euldongActif ? EULDONG_CD_POINTS : 0;
  r.cdRecuCible = Math.max(0, setup.enemyCritDmgRecuPct ?? 0);
  r.pctLeaderCd = leader?.stat === 'Critical DMG' ? leader.pct : 0;
  r.pctLeaderCr = leader?.stat === 'Critical Rate' ? leader.pct : 0;
  r.crCombat = resolvedCombatStatBonuses(monsterWide.combatStats ?? [], setup).crPoints;
  r.pvMax = Math.max(0, setup.enemyHp);
  r.vitEnnemie = Math.max(1, setup.enemySpd ?? DEFAULT_DAMAGE_SETUP.enemySpd!);
  r.pvPropresPct = pvPropresPct;
  r.fractionPvPropres = pvPropresPct / 100;
  r.alliesVivants = Math.min(100, Math.max(0, setup.livingAlliesPct ?? 100)) / 100;
  r.ennemisVivants = Math.min(4, Math.max(1, Math.floor(setup.aliveEnemies ?? 1)));
  r.reserveSacrifice = Math.min(100, Math.max(0, setup.sacrificeReservePct ?? 0)) / 100;
  r.compteEffetsDirect = compteEffetsDirect;
  r.compteEffetsMonstre = compteEffetsMonstre;
  r.stackPropre = stackPropre;
  r.critTermBase = 1 + profile.skillupDamagePct / 100;
  r.facteurDefBreak = facteurDefBreak;
  r.mitigationSansIgnore = profile.fixed ? 1 : defenseFactor(defEff);
  r.reductionsUniverselles = reductionsUniverselles;
  r.reductions = Math.max(
    0,
    sommeUniverselle +
      (horsPorteeMirinae
        ? 0
        : (setup.mirinaeActif ? MIRINAE_BONUS_PCT / 100 : 0) +
          (setup.transmissionActif ? TRANSMISSION_BONUS_PCT / 100 : 0))
  ) * facteurCible;
  r.facteurEffetCible = 1 + (pctEffetsCible + pctEffetsPropres) / 100;
  r.facteurEffetCibleMonstre = monsterWide.bonusParEffetCible
    ? 1 + bonusPctParEffet(monsterWide.bonusParEffetCible, compteEffetsMonstre) / 100
    : 1;
  r.facteurEffetPropre = monsterWide.bonusParEffetPropre
    ? 1 + pctBonusParEffetPropreMonstre(monsterWide.bonusParEffetPropre, setup) / 100
    : 1;
  r.facteurConditionnelPropre = profile.bonusConditionnelPropre && bonusConditionnelPropreActif(profile, setup)
    ? 1 + profile.bonusConditionnelPropre.pct / 100
    : 1;
  r.facteurStackPropre = profile.bonusStackPropre
    ? 1 + Math.min(profile.bonusStackPropre.pctMax, stackPropre * profile.bonusStackPropre.ratio) / 100
    : 1;
  r.coups = resolvedHits(profile, setup);
  r.prefixeCompteur = bonusCompteur ? bonusCompteur.coeffParPoint * resolvedCompteurPersonnalise(profile, setup) : 0;
  r.ajoutCiblePvMax = monsterWide.bonusFixeCiblePvMax ? (monsterWide.bonusFixeCiblePvMax.pct / 100) * Math.max(0, setup.enemyHp) : 0;
  r.prefixeSacrifice = monsterWide.bonusSacrifice
    ? (monsterWide.bonusSacrifice.pctSurPerte / 100) *
      (monsterWide.bonusSacrifice.pctPerte / 100) *
      (resolvedPvActuelsAvantSacrificePctMonstre(monsterWide.bonusSacrifice.skillCom2usId, setup) / 100)
    : 0;
  r.formuleLitPvCible = profile.variables.includes('Target Current HP %');
  r.ignoreDefParCoup = !!profile.ignoreDefSelonPvCiblePerdus && !profile.ignoreDef && !profile.fixed;
  return r;
}

// Des termes à remplir, de forme fixe (mêmes champs, même ordre).
function termesVides(): TermesDuReglage {
  return {
    cdPointsInvocateur: 0, cdEuldong: 0, cdRecuCible: 0, pctLeaderCd: 0, pctLeaderCr: 0, crCombat: 0, pvMax: 0,
    vitEnnemie: 0,
    pvPropresPct: 0, fractionPvPropres: 0, alliesVivants: 0, ennemisVivants: 0, reserveSacrifice: 0,
    compteEffetsDirect: 0, compteEffetsMonstre: 0, stackPropre: 0, critTermBase: 0, facteurDefBreak: 0,
    mitigationSansIgnore: 0, reductionsUniverselles: 0, reductions: 0, facteurEffetCible: 0,
    facteurEffetCibleMonstre: 0, facteurEffetPropre: 0, facteurConditionnelPropre: 0, facteurStackPropre: 0,
    coups: 0, prefixeCompteur: 0, ajoutCiblePvMax: 0, prefixeSacrifice: 0, formuleLitPvCible: false,
    ignoreDefParCoup: false,
  };
}

// ⚠️ Le brouillon des termes d'un calcul de sort SANS préparation
// (`computeSkillDamageDetail` sans memo) : réécrit en entier à chaque calcul
// simple, lu par lui seul avant qu'il rende la main — il n'appelle aucun autre
// calcul de sort après l'avoir rempli. Jamais une mémoire : aucune valeur n'y
// survit d'un appel à l'autre.
const TERMES_SANS_MEMOIRE: TermesDuReglage = termesVides();

// Le lead et l'aura de chaque stat à pourcentage de la base.
const LEAD_ET_AURA = {
  atk: { lead: 'Attack Power', aura: 'fight' },
  def: { lead: 'Defense', aura: 'determination' },
  hp: { lead: 'HP', aura: 'enhance' },
} as const satisfies Record<string, { lead: LeaderSkillStat; aura: SetAura }>;

/**
 * Le pourcentage de la stat de BASE gagné au début du combat : compétences
 * d'invocateur, lead et auras (externes et `propres`), à poser dans UN seul
 * `ceil` (`statsDebutCombat`). `bonus` et `leader` : ceux de `setup`, résolus
 * une fois par l'appelant.
 */
function pctDeLaBase(
  key: 'atk' | 'def' | 'hp',
  setup: DamageSetup,
  propres: AurasPropres,
  bonus: ReturnType<typeof summonerSkillBonus>,
  leader: ReturnType<typeof resolvedLeaderSkill>
): number {
  const { lead, aura } = LEAD_ET_AURA[key];
  return bonus.pct[key] + ((leader?.stat === lead ? leader.pct : 0) + 8 * nombreAuraEffectif(setup, propres, aura));
}

/**
 * Ce même pourcentage pour les PV et la DEF, les deux stats des PV effectifs
 * (`pvEffectifs`, runeBuildOptim.ts) et de leur borne (`bornesPvEffectifs`,
 * validationRapide.ts). L'élément du monstre n'y entre pas : sa compétence
 * d'invocateur ne donne que de l'ATQ.
 */
export function pctPvEtDefDebutCombat(setup: DamageSetup, propres: AurasPropres): { hp: number; def: number } {
  const bonus = summonerSkillBonus(setup.summonerSkills, null);
  const leader = resolvedLeaderSkill(setup);
  return { hp: pctDeLaBase('hp', setup, propres, bonus, leader), def: pctDeLaBase('def', setup, propres, bonus, leader) };
}

/**
 * Les stats **au DÉBUT DU COMBAT** — base + runes + artéfacts + principale de
 * relique + effets de set (tout ce que `computeStats` a déjà posé), puis les
 * compétences d'invocateur et le leader skill, **sans aucun buff** ATQ/DEF/VIT
 * ni bonus de passif.
 *
 * ⚠️ **C'est la définition de l'assiette `Y` des propriétés uniques de
 * relique** (« tous les X pts de DEF au début du combat ») — voir
 * docs/03-developpeur/optimizer/, « L'effet unique — score de la
 * propriété exclusive », la définition qui fait foi, et
 * `relicExclusive.ts` qui la consomme.
 *
 * ⚠️ **Extraite de `statsDeCombat`, pas recopiée** : celle-ci n'est que ce
 * préfixe suivi des buffs. Les deux règles qui s'y jouent (un `ceil` UNIQUE
 * sur la somme invocateur+lead, le lead qui porte sur la BASE) vivent donc à
 * un seul endroit. `spd` réplique en revanche le préfixe de `maVitCombat`,
 * laissée intacte (chemin chaud) — `tests/relic-exclusive.test.ts` verrouille
 * l'égalité des deux, buff de VIT éteint.
 *
 * Les auras PV/ATQ/DEF rejoignent le même ceil que l'invocateur et le lead.
 * RES/PRE gagnent des points directs, y compris depuis une base nulle.
 * Chaque aura compte sa part externe saisie PLUS les activations `propres`
 * des runes du build (`AurasPropres`), dans UN seul terme : jamais deux
 * `ceil` séparés, jamais un set du candidat compté deux fois.
 */
export function statsDebutCombat(
  stats: StatRow[],
  setup: DamageSetup,
  propres: AurasPropres,
  element: ElementKey | null = null
): StatsDebutCombat {
  const bonus = summonerSkillBonus(setup.summonerSkills, element);
  const leader = resolvedLeaderSkill(setup);
  const auraResPre = (set: 'tolerance' | 'accuracy') => POINTS_RES_PRE_PAR_AURA * nombreAuraEffectif(setup, propres, set);
  const avecPctDeBase = (key: 'atk' | 'def' | 'hp' | 'spd', pct: number) => {
    const row = stats.find((s) => s.key === key);
    if (!row) return 0;
    return row.total + Math.ceil((row.base * pct) / 100);
  };
  return {
    atk: avecPctDeBase('atk', pctDeLaBase('atk', setup, propres, bonus, leader)),
    def: avecPctDeBase('def', pctDeLaBase('def', setup, propres, bonus, leader)),
    hp: avecPctDeBase('hp', pctDeLaBase('hp', setup, propres, bonus, leader)),
    spd: avecPctDeBase('spd', bonus.pct.spd + (leader?.stat === 'Attack Speed' ? leader.pct : 0)),
    res: (stats.find((s) => s.key === 'res')?.total ?? 0) + auraResPre('tolerance'),
    acc: (stats.find((s) => s.key === 'acc')?.total ?? 0) + auraResPre('accuracy'),
  };
}

/**
 * Les stats de COMBAT — celles qu'un sort lit vraiment : base + runes +
 * artéfacts, puis compétences d'invocateur, leader skill, et enfin les buffs
 * ATQ/DEF/VIT avec leur amplification par artéfact.
 *
 * ⚠️ **Extraite de `computeSkillDamageDetail`, pas recopiée.** Cette
 * arithmétique porte plusieurs règles qu'un second chemin trahirait à coup
 * sûr : un `ceil` UNIQUE sur la somme invocateur+lead (jamais deux arrondis
 * séparés, l'écart d'un point avait déjà été corrigé une fois dans
 * `pctSpeedBonus`), le lead qui porte sur la BASE quand le buff porte sur le
 * TOTAL, et l'amplification artéfact+Miriam qui s'ADDITIONNE avant de
 * multiplier la potence.
 *
 * ⚠️ Ne dépend NI du sort, NI de l'adversaire, NI du taux critique — d'où son
 * intérêt : elle suffit à chiffrer les dégâts BRUTS des artéfacts (218-221),
 * qui ne critent pas et ignorent la défense.
 */
export function statsDeCombat(
  stats: StatRow[],
  setup: DamageSetup,
  propres: AurasPropres,
  element: ElementKey | null = null,
  artefacts: ArtifactDamageProfile = ARTIFACT_DAMAGE_NEUTRE,
  monsterWide: Pick<MonsterWideDamageModifiers, 'combatStats'> = {},
  // Voir `MemoCombat` : le même calcul, retenu par tableau de stats et par
  // amplifications de buff des artéfacts.
  memo?: MemoCombat
): StatsDeCombat {
  return memo
    ? memo.combat(stats, setup, propres, element, artefacts, monsterWide, () =>
        calculerStatsDeCombat(stats, setup, propres, element, artefacts, monsterWide, memo)
      )
    : calculerStatsDeCombat(stats, setup, propres, element, artefacts, monsterWide);
}

/** Les stats de combat (`statsDeCombat`). */
export type StatsDeCombat = { atk: number; def: number; hp: number; spd: number };

// Le corps de `statsDeCombat`.
function calculerStatsDeCombat(
  stats: StatRow[],
  setup: DamageSetup,
  propres: AurasPropres,
  element: ElementKey | null,
  artefacts: ArtifactDamageProfile,
  monsterWide: Pick<MonsterWideDamageModifiers, 'combatStats'>,
  memo?: MemoCombat
): StatsDeCombat {
  // ⚠️ Le préfixe « début de combat » (invocateur + lead + auras, sans buff)
  // vient de `statsDebutCombat` — une seule écriture du `ceil` unique et du
  // lead sur la base, partagée avec l'assiette `Y` des exclusives de relique.
  const debut = memo ? memo.debutCombat(stats, setup, propres, element) : statsDebutCombat(stats, setup, propres, element);
  const ampliMiriam = setup.miriamActif ? MIRIAM_AMPLIFY_PCT : 0;
  const pctAtkBuff = setup.atkBuff ? ATK_BUFF_PCT * (1 + (artefacts.ampliAtkPct + ampliMiriam) / 100) : 0;
  const pctDefBuff = setup.defBuff ? DEF_BUFF_PCT * (1 + (artefacts.ampliDefPct + ampliMiriam) / 100) : 0;
  const baseCombat = {
    atk: (debut.atk * (100 + pctAtkBuff)) / 100,
    def: (debut.def * (100 + pctDefBuff)) / 100,
    hp: debut.hp,
    spd: maVitCombat(stats, setup, element, artefacts.ampliVitPct),
  };
  const bonusCombat = resolvedCombatStatBonuses(monsterWide.combatStats ?? [], setup);
  return {
    atk:
      (baseCombat.atk * (100 + bonusCombat.atkPct)) / 100 +
      ((stats.find((s) => s.key === 'atk')?.base ?? 0) * bonusCombat.atkBasePct) / 100 +
      bonusCombat.atkFlat +
      bonusCombat.atkDepuisSpd * baseCombat.spd,
    def: (baseCombat.def * (100 + bonusCombat.defPct)) / 100,
    // `hpBasePct` : un pourcentage des PV de BASE ajouté tel quel, comme
    // `atkBasePct` pour l'ATQ.
    hp: baseCombat.hp + ((stats.find((s) => s.key === 'hp')?.base ?? 0) * bonusCombat.hpBasePct) / 100,
    // `spdBasePct` (Gold Headband) : un pourcentage de la VIT de BASE ajouté
    // tel quel, comme `atkBasePct` pour l'ATQ — SANS arrondi (13,92 par cumul
    // pour une base 116). ⚠️ Le Speed tune
    // (`pointsDeGain`, speedTunePassif.ts) arrondit chaque cumul au
    // supérieur : écart à trancher, consigné dans la spec.
    spd:
      (baseCombat.spd * (100 + bonusCombat.spdPct)) / 100 +
      bonusCombat.spdFlat +
      ((stats.find((s) => s.key === 'spd')?.base ?? 0) * bonusCombat.spdBasePct) / 100,
  };
}

/**
 * Les dégâts BRUTS que les artéfacts ajoutent **par coup** (lignes 218-221).
 *
 * ⚠️ **Ne dépend ni du sort, ni de l'adversaire, ni du taux critique.** Ces
 * dégâts ne critent pas et ignorent la défense adverse (mesuré en jeu ;
 * swcalc, terme « Additional »). Ils se calculent donc entièrement à partir des
 * stats du build et des buffs — sans qu'il faille choisir une compétence ni
 * décrire une cible.
 *
 * C'est ce qui permet de classer des paires d'artéfacts pour un monstre dont
 * l'objectif de recherche n'est PAS les dégâts : on ne lui invente ni sort ni
 * adversaire, on chiffre ce que les artéfacts ajoutent, point.
 *
 * ⚠️ Le nombre de COUPS n'entre pas : il multiplie tout le monde pareil et ne
 * change donc aucun classement. C'est aussi ce qui rend le chiffre utilisable
 * sans connaître le sort.
 */
export function degatsBrutsArtefactsParCoup(
  stats: StatRow[],
  setup: DamageSetup,
  propres: AurasPropres,
  element: ElementKey | null,
  artefacts: ArtifactDamageProfile,
  monsterWide: Pick<MonsterWideDamageModifiers, 'combatStats'> = {}
): number {
  const v = statsDeCombat(stats, setup, propres, element, artefacts, monsterWide);
  return (
    (artefacts.brutPctPv / 100) * v.hp +
    (artefacts.brutPctAtk / 100) * v.atk +
    (artefacts.brutPctDef / 100) * v.def +
    (artefacts.brutPctVit / 100) * v.spd
  );
}

/**
 * État de la cible AVANT chacun des coups d'un sort qui peut poser un effet.
 * La même chronologie sert au sort actif et aux dommages passifs liés à
 * chaque coup (Feng Yan) : le coup qui pose l'effet ne peut jamais en profiter,
 * les suivants oui.
 */
function setupsAvantChaqueCoup(
  profile: SkillDamageProfile,
  setup: DamageSetup,
  monsterWide: Pick<MonsterWideDamageModifiers, 'bonusParEffetCible' | 'conditionsCombat'>,
  profilsSupplementaires: SkillDamageProfile[] = [],
  reglage?: PreparationReglage
): DamageSetup[] | null {
  return chronologieEffetsEntreCoups(profile, setup, monsterWide, profilsSupplementaires, reglage)?.avant ?? null;
}

/**
 * État de la cible APRÈS le dernier coup du sort, poses du scénario comprises
 * (Brise DEF, Marque, débuffs comptés) : celui que lit une contribution qui
 * SUIT le sort — passif qui frappe après lui (Great Friends de Sia), attaque
 * appelée, Tempest. Un passif qui ACCOMPAGNE chaque coup
 * (`coupsDuSortActif`, Feng Yan) garde la lecture coup par coup de
 * `setupsAvantChaqueCoup`.
 *
 * `null` sans scénario actif sur un sort à effets posables : l'appelant garde
 * alors son réglage, inchangé. ⚠️ Le test du scénario précède toute
 * allocation — `computeTotalDamage` est dans la boucle interne de
 * l'optimiseur, et le cas normal (aucun scénario) ne doit rien coûter de plus.
 * Les profils des contributions qui suivent entrent dans le compte des
 * débuffs (`profilsSupplementaires`), comme celui de Feng Yan pour ses coups.
 */
function etatCibleApresSort(
  profile: SkillDamageProfile,
  passifs: PassifOffensifProfile[],
  setup: DamageSetup,
  monsterWide: Pick<MonsterWideDamageModifiers, 'bonusParEffetCible' | 'conditionsCombat'>,
  reglage?: PreparationReglage
): DamageSetup | null {
  if (!setup.scenariosEffetsEntreCoups?.[profile.skillCom2usId]?.actif || !profile.effetsEntreCoups?.length) return null;
  const suivent: SkillDamageProfile[] = [];
  for (const p of passifs) {
    if (!p.coupsDuSortActif && passifCompte(p, profile, setup)) suivent.push(p.profile);
  }
  return chronologieEffetsEntreCoups(profile, setup, monsterWide, suivent, reglage)?.apres ?? null;
}

/**
 * Chronologie d'un scénario de poses entre les coups : l'état AVANT chaque
 * coup (`avant`, un par coup) et l'état APRÈS le dernier (`apres`). `null`
 * sans scénario actif, sans effet posable, ou pour un sort à un seul coup.
 */
function chronologieEffetsEntreCoups(
  profile: SkillDamageProfile,
  setup: DamageSetup,
  monsterWide: Pick<MonsterWideDamageModifiers, 'bonusParEffetCible' | 'conditionsCombat'>,
  profilsSupplementaires: SkillDamageProfile[],
  // Voir `PreparationReglage` : la même chronologie, calculée une fois pour ces entrées.
  reglage?: PreparationReglage
): { avant: DamageSetup[]; apres: DamageSetup } | null {
  const scenario = setup.scenariosEffetsEntreCoups?.[profile.skillCom2usId];
  if (!scenario?.actif || !profile.effetsEntreCoups?.length) return null;
  const coups = coupsDuScenario(profile, setup);
  // Un sort d'un coup n'a de chronologie que pour une pose destinée à ce qui
  // le suit (`pourLaSuite`, Shoryuken).
  if (coups < 1 || (coups === 1 && !profile.effetsEntreCoups.some((e) => e.pourLaSuite))) return null;
  const effetsEntreCoups = profile.effetsEntreCoups;
  const calculer = () => calculerChronologie(profile, setup, monsterWide, profilsSupplementaires, scenario, coups, effetsEntreCoups);
  return reglage ? reglage.chronologie(profile, setup, monsterWide, profilsSupplementaires, calculer) : calculer();
}

// Les rangs des coups d'une séquence curée qui frappent en ZONE, donc aussi les
// autres ennemis.
function rangsDeZone(profile: SkillDamageProfile): Set<number> {
  const out = new Set<number>();
  let rang = 1;
  for (const g of profile.sequenceDeCoups ?? []) {
    for (let k = 0; k < g.coups; k++, rang++) if (g.zone) out.add(rang);
  }
  return out;
}

/**
 * Le réglage vu de la cible SECONDAIRE d'une séquence : seules restent les
 * poses faites par un coup de zone, les seules qui l'atteignent. Le réglage
 * reçu tel quel quand rien n'est à retirer.
 */
function scenarioPourLaCibleSecondaire(profile: SkillDamageProfile, setup: DamageSetup): DamageSetup {
  const scenario = setup.scenariosEffetsEntreCoups?.[profile.skillCom2usId];
  if (!scenario?.actif || !scenario.apresCoup) return setup;
  const zone = rangsDeZone(profile);
  const apresCoup: Record<string, number | null> = {};
  let change = false;
  for (const [id, rang] of Object.entries(scenario.apresCoup)) {
    const garde = rang != null && zone.has(rang);
    apresCoup[id] = garde ? rang : null;
    if (!garde && rang != null) change = true;
  }
  if (!change) return setup;
  return {
    ...setup,
    scenariosEffetsEntreCoups: { ...setup.scenariosEffetsEntreCoups, [profile.skillCom2usId]: { ...scenario, apresCoup } },
  };
}

/**
 * Les compteurs d'effets de la cible que lisent ces profils et le monstre,
 * avec leur nature : `'tous'` (tout effet nocif : bonus par effet, condition
 * « la cible porte un effet nocif », dégâts bruts par effet nocif) ou `'dot'`
 * (les seuls dégâts continus). Clé = celle du compteur (`effetsCibleCount`).
 */
function clesDesCompteursDeLaCible(
  profils: readonly SkillDamageProfile[],
  monsterWide: Pick<MonsterWideDamageModifiers, 'bonusParEffetCible' | 'conditionsCombat'>
): Map<number, 'tous' | 'dot'> {
  const cles = new Map<number, 'tous' | 'dot'>();
  const ajouter = (cle: number, nature: 'tous' | 'dot') => {
    if (cles.get(cle) !== 'tous') cles.set(cle, nature);
  };
  for (const p of profils) {
    const b = p.bonusParEffetCible;
    if (b && b.source !== 'buffs') ajouter(p.skillCom2usId, b.source === 'degatsContinus' ? 'dot' : 'tous');
    if (p.conditionsCombat?.some((c) => c.type === 'debuffCiblePresent')) ajouter(p.skillCom2usId, 'tous');
    if (p.brutParEffetCible) ajouter(p.brutParEffetCible.cle, p.brutParEffetCible.source === 'degatsContinus' ? 'dot' : 'tous');
  }
  if (monsterWide.bonusParEffetCible && monsterWide.bonusParEffetCible.source !== 'buffs') {
    ajouter(monsterWide.bonusParEffetCible.skillCom2usId, monsterWide.bonusParEffetCible.source === 'degatsContinus' ? 'dot' : 'tous');
  }
  for (const c of monsterWide.conditionsCombat ?? []) {
    if (c.condition.type === 'debuffCiblePresent') ajouter(c.skillCom2usId, 'tous');
  }
  return cles;
}

// Le corps de `chronologieEffetsEntreCoups`, une fois ses gardes passées.
function calculerChronologie(
  profile: SkillDamageProfile,
  setup: DamageSetup,
  monsterWide: Pick<MonsterWideDamageModifiers, 'bonusParEffetCible' | 'conditionsCombat'>,
  profilsSupplementaires: SkillDamageProfile[],
  scenario: ScenarioEffetsEntreCoups,
  coups: number,
  effetsEntreCoups: NonNullable<SkillDamageProfile['effetsEntreCoups']>
): { avant: DamageSetup[]; apres: DamageSetup } {
  const presents = new Set(scenario.presentsInitialement ?? []);
  if (setup.brand) presents.add('brand');
  if (setup.defBreak) presents.add('decrease-def');

  let setupCoup: DamageSetup = { ...setup };
  const profils = [profile, ...profilsSupplementaires];
  // Les compteurs que les poses font monter : `'tous'` compte tout effet nocif,
  // `'dot'` les seuls dégâts continus (`SourceEffetCible` `'degatsContinus'`).
  const cles = clesDesCompteursDeLaCible(profils, monsterWide);
  const clesDebuffs = [...cles.keys()];
  const clesTous = clesDebuffs.filter((k) => cles.get(k) === 'tous');
  const clesMixtes = new Set([
    ...profils.flatMap((p) => p.bonusParEffetCible?.source === 'buffsEtDebuffs' ? [p.skillCom2usId] : []),
    ...(monsterWide.bonusParEffetCible?.source === 'buffsEtDebuffs'
      ? [monsterWide.bonusParEffetCible.skillCom2usId] : []),
  ]);
  const plafondCompte = (key: number) => clesMixtes.has(key) ? Number.POSITIVE_INFINITY : 10;
  if (setupCoup.effetsCibleCountAutres !== true) {
    // Un scénario importé d'une recette ancienne doit pouvoir ajouter une
    // nouvelle Marque/Brise DEF sans perdre le compte préexistant. On
    // convertit sa valeur inclusive en « autres débuffs » uniquement dans
    // la copie de travail ; la recette source reste inchangée. Un compte de
    // dégâts continus n'a jamais inclus Brise DEF ni Marque.
    const comptes = { ...(setupCoup.effetsCibleCount ?? {}) };
    const explicitesInitiaux = Number(!!setup.brand) + Number(!!setup.defBreak);
    for (const key of clesTous) comptes[key] = Math.max(0, (comptes[key] ?? 0) - explicitesInitiaux);
    setupCoup = { ...setupCoup, effetsCibleCount: comptes, effetsCibleCountAutres: true };
  }
  const effetsManuelsInitiaux = scenario.presentsInitialement?.length ?? 0;
  if (clesTous.length > 0 && effetsManuelsInitiaux > 0) {
    const comptes = { ...(setupCoup.effetsCibleCount ?? {}) };
    for (const key of clesTous) comptes[key] = Math.min(plafondCompte(key), Math.max(comptes[key] ?? 0, effetsManuelsInitiaux));
    setupCoup = { ...setupCoup, effetsCibleCount: comptes };
  }

  const resultats: DamageSetup[] = [];
  for (let i = 1; i <= coups; i++) {
    resultats.push(setupCoup);
    // Un tirage ne pose qu'un effet par coup : deux effets du même tirage
    // réglés après le même coup (recette importée), seul le premier est posé.
    const tiragesDuCoup = new Set<string>();
    for (const effet of effetsEntreCoups) {
      // Une pose à un rang que le sort n'a pas (recette importée, données
      // régénérées) n'a pas lieu.
      if (scenario.apresCoup?.[effet.id] !== i || (effet.coups && !effet.coups.includes(i))) continue;
      if (effet.tirage) {
        if (tiragesDuCoup.has(effet.tirage)) continue;
        tiragesDuCoup.add(effet.tirage);
      }
      const dejaPresent = presents.has(effet.id);
      if ((effet.cumulable || !dejaPresent) && !effet.effetCombat) {
        const comptes = { ...(setupCoup.effetsCibleCount ?? {}) };
        // Le nombre que la pose ajoute : celui que le joueur saisit (Critical
        // Link : un dégât continu par effet bénéfique converti), sinon celui
        // du profil pour un effet cumulable, sinon un.
        const ajout = effet.nombreChoisi
          ? Math.max(0, Math.floor(scenario.nombres?.[effet.id] ?? 0))
          : effet.cumulable ? effet.nombre ?? 1 : 1;
        for (const [key, nature] of cles) {
          if (nature === 'dot' && effet.id !== 'continuous-damage') continue;
          comptes[key] = Math.min(plafondCompte(key), Math.max(0, comptes[key] ?? 0) + ajout);
        }
        setupCoup = { ...setupCoup, effetsCibleCount: comptes };
      }
      // Ralentissement : −30 % de la VIT saisie de la cible, comme un buff de
      // VIT l'augmente de 30 % (utilisateur, 2026-11-02), une fois seulement.
      if (effet.ralentit && !dejaPresent) {
        const vit = setupCoup.enemySpd ?? DEFAULT_DAMAGE_SETUP.enemySpd!;
        setupCoup = { ...setupCoup, enemySpd: vit * (1 - RALENTISSEMENT_PCT / 100) };
      }
      presents.add(effet.id);
      if (effet.allumeLeBoutonDuSort) {
        setupCoup = { ...setupCoup, passifsOffensifs: { ...(setupCoup.passifsOffensifs ?? {}), [profile.skillCom2usId]: true } };
      }
      if (effet.effetCombat === 'brand') setupCoup = { ...setupCoup, brand: true };
      if (effet.effetCombat === 'defBreak') setupCoup = { ...setupCoup, defBreak: true };
    }
  }
  return { avant: resultats, apres: setupCoup };
}

export function computeSkillDamageDetail(
  profile: SkillDamageProfile,
  stats: StatRow[],
  setup: DamageSetup,
  // Activations d'aura propres aux runes de CE build (voir `AurasPropres`),
  // obligatoires : elles entrent dans les stats de combat avec la part externe.
  propres: AurasPropres,
  // Élément du monstre optimisé — décide de la compétence « Puis. d'att. de
  // <élément> ». `null`/omis = aucune compétence élémentaire comptée (monstre
  // perso, élément inconnu).
  element: ElementKey | null = null,
  // PV de la cible AU DÉBUT de ce sort, en % de son maximum. Omis = ceux du
  // réglage. Sert à enchaîner un passif APRÈS le sort actif, sur une cible
  // déjà entamée (voir `computeTotalDamage`).
  pvCiblePctDepart?: number,
  // Ce que les artéfacts apportent (voir `artifactDamageProfile`) — fixe pour
  // toute une recherche, calculé UNE fois par l'appelant. Le neutre laisse le
  // comportement strictement inchangé.
  // ⚠️ Pris tel quel pour CETTE attaque, comme 411 : son contexte conjoint
  // (209/225, 224) est appliqué AVANT par `artefactsSelonContexteConjoint` —
  // `computeTotalDamage` le fait ; un appel direct passe un profil déjà résolu.
  artefacts: ArtifactDamageProfile = ARTIFACT_DAMAGE_NEUTRE,
  // Modificateurs monstre-wide qui touchent directement le Taux Crit/Dgts
  // Crit — DÉDUITS de la fiche (`monsterCritRateSelonVit`/
  // `monsterBonusStatFixe`, plus haut), jamais saisis. Regroupés en UN seul
  // paramètre plutôt que deux de plus : cette fonction n'est appelée que
  // depuis `damage.ts` (jamais directement par l'écran/les scripts), le
  // risque d'oubli à un site d'appel externe est nul.
  monsterWide: {
    critRateSelonVit?: { ptsParVit: number };
    bonusStatFixe?: { cr: number; cd: number };
    // Voir « Modificateurs MONSTRE-WIDE additifs » plus haut — `skillCom2usId`
    // porté par `bonusSacrifice`/`bonusParEffetCible`/`bonusParEffetPropre`
    // (pas par `bonusFixeCiblePvMax`/`bonusEcartDef`, entièrement déduits,
    // aucune saisie à retrouver) sert de clé pour lire la saisie manuelle
    // correspondante dans `setup`.
    bonusFixeCiblePvMax?: { pct: number };
    bonusEcartDef?: { coeff: number };
    bonusFixeMaxHpPropre?: { pct: number };
    bonusSacrifice?: { skillCom2usId: number; pctPerte: number; pctSurPerte: number };
    bonusParEffetCible?: MonsterWideDamageModifiers['bonusParEffetCible'];
    bonusParEffetPropre?: { skillCom2usId: number; pct: number; plafondPct: number };
    conditionsCombat?: ConditionMonstreProfile[];
    combatStats?: CombatStatProfile[];
    critInterdit?: boolean;
  } = {},
  // Propriété unique de relique du groupe **Conquête** — un pourcentage
  // ADDITIF dans le bracket `DMG%` (voir son usage plus bas, et
  // `relicExclusive.ts` pour le calcul du gain). `0` = inchangé.
  reliqueDmgPct = 0,
  // Voir `MemoCombat` (transmis par `computeTotalDamage`) : stats de combat
  // calculées une fois par tableau de stats, et sa préparation du réglage ;
  // ou la seule préparation (`PreparationReglage`, notes des candidats).
  // Absent = tout recalculé.
  memo?: MemoCombat | PreparationReglage,
  // Le relevé des coups (`ReleveDesCoups`) : chaque coup porté y est versé,
  // dans l'ordre. Absent = rien n'est relevé, le calcul est celui d'avant.
  // ⚠️ Avec ses `pvCible`, les PV de la cible avant chaque coup viennent de
  // lui (départ du sort et de chaque part comprises), plus de ce calcul.
  releve?: ReleveDesCoups
): {
  total: number;
  // Part du total qui vient du bucket ADDITIONNEL (dégâts bruts par coup :
  // artéfacts 218-221, Sickle Blade / Sand Blade, Calculated Sacrifice).
  //
  // ⚠️ **Remontée pour que l'appelant puisse l'EXCLURE** de la chaîne de
  // modificateurs de type DMG% appliquée dans `computeTotalDamage` (Sonia,
  // Momo, Zenitsu, Gideon, Brita, Velaska…). Sans elle, ces bonus majoraient
  // aussi les dégâts bruts — mesuré comme faux en jeu.
  additionnel: number;
  // Part de formule fixe déjà majorée par ses seuls effets compatibles, à
  // soustraire elle aussi des bonus monstre-wide appliqués après le sort.
  fixeProtege: number;
  pvRestantsPct: number;
  // Sort calculé par parts (tronçons, groupes d'une séquence) dont la VIT
  // adverse change d'une part à l'autre (ralentissement posé entre les coups) :
  // la part majorable de chacune (`total − additionnel − fixeProtege`) et la VIT
  // qu'elle lit. Le bonus selon l'écart de VIT (`computeTotalDamage`) s'applique
  // alors part par part. Absent quand la VIT ne change pas.
  partsVit?: { vit: number; part: number }[];
} {
  const reglage = memo instanceof PreparationReglage ? memo : memo?.reglage;
  const memoStats = memo instanceof MemoCombat ? memo : undefined;
  // Coup en plus DÉDUIT de l'ATQ du build (Brutal Fists) : le nombre de
  // coups se règle ICI, une fois les stats de combat connues, puis le sort suit le
  // chemin ordinaire avec `hits` résolu et sans plage. Même `statsDeCombat` (mêmes
  // arguments) que plus bas : aucune seconde lecture de l'ATQ. Les interrupteurs,
  // eux, ne lisent que le réglage (`resolvedHits`).
  if (profile.hitsRange && profile.conditionsCombat?.some(coupsEnPlusDeduitDuBuild)) {
    const combatPourCoups: StatsCombatPourCoups = {
      ...statsDeCombat(stats, setup, propres, element, artefacts, monsterWide, memoStats),
      // ATQ de base du monstre : la tranche de Stormfist se compte sur elle.
      atkBase: stats.find((s) => s.key === 'atk')?.base ?? 0,
    };
    profile = { ...profile, hits: resolvedHits(profile, setup, combatPourCoups), hitsRange: undefined };
  }
  // ── Séquence curée (Blade Surge) : un appel ordinaire par groupe de coups ──
  //
  // La cible calculée (`cibleDegatsRetenue`) décide des groupes reçus :
  //   - « visée » (défaut) : tous, dans l'ordre, ses PV creusés d'un groupe au
  //     suivant (222/223 et formules à PV lisent l'état réel de chaque coup) ;
  //   - « secondaire » : UN autre ennemi, qui ne reçoit que les coups de zone
  //     — jamais une somme sur tous les ennemis. Ses PV de départ sont ceux
  //     saisis (les champs de la cible le décrivent), jamais creusés par les
  //     coups mono-cible portés à la cible visée : son résultat n'est pas une
  //     soustraction du premier cran.
  // Chaque groupe passe par le chemin ordinaire avec SA formule et SA portée :
  //   - 224 suit la portée du groupe (`artifactCritDamagePoints` lit `aoe`) ;
  //   - 400-403/410 (le slot du sort) et `skillupDamagePct` valent pour tous
  //     les coups, coup de zone compris ;
  //   - 411 ne vaut que pour le premier coup DU TOUR (`rang === 0`) : la cible
  //     secondaire ne le reçoit que si ce premier coup est lui-même en zone —
  //     jamais pour Blade Surge, dont le premier coup est mono-cible. La
  //     première attaque sur une nouvelle cible n'est pas un nouveau premier
  //     coup du tour (correction de l'utilisateur en revue).
  // Les autres sorts n'ont pas de séquence : leur chemin reste celui d'avant.
  // La découpe ne lit que le profil et le réglage (`decoupeDuSort`) : préparée
  // une fois avec le memo (`PreparationReglage.decoupe`), ses groupes et ses
  // tronçons sont alors les mêmes objets d'un appel à l'autre.
  const decoupe = reglage ? reglage.decoupe(profile, setup, monsterWide) : decoupeDuSort(profile, setup, monsterWide);
  // Parts dont la VIT adverse diffère du réglage (ralentissement posé) :
  // remontées pour le bonus selon l'écart de VIT, seulement s'il y en a une.
  let partsVit: { vit: number; part: number }[] | undefined;
  if (decoupe?.groupes) {
    let totalSequence = 0;
    let additionnelSequence = 0;
    let fixeProtegeSequence = 0;
    let pvSequence = Math.min(100, Math.max(0, pvCiblePctDepart ?? setup.enemyHpPct));
    for (const { profil, rang, setup: setupGroupe } of decoupe.groupes) {
      const artefactsGroupe =
        rang === 0 || artefacts.cdPointsPremiereAttaque === 0
          ? artefacts
          : { ...artefacts, cdPointsPremiereAttaque: 0 };
      // Sous scénario de poses : l'état avant ce coup (`decoupeDuSort`).
      const setupPart = setupGroupe ?? setup;
      const detail = computeSkillDamageDetail(profil, stats, setupPart, propres, element, pvSequence, artefactsGroupe, monsterWide, reliqueDmgPct, memo, releve);
      totalSequence += detail.total;
      additionnelSequence += detail.additionnel;
      fixeProtegeSequence += detail.fixeProtege;
      pvSequence = detail.pvRestantsPct;
      partsVit = noterPartVit(partsVit, setup, setupPart, detail);
    }
    return {
      total: totalSequence, additionnel: additionnelSequence, fixeProtege: fixeProtegeSequence, pvRestantsPct: pvSequence,
      ...(partsVit ? { partsVit } : {}),
    };
  }

  // Découpe COUP PAR COUP, en tronçons de coups consécutifs qui lisent le même
  // réglage et le même état de DEF (`decoupeDuSort`).
  if (decoupe?.troncons) {
    let totalScenario = 0;
    let additionnelScenario = 0;
    let fixeProtegeScenario = 0;
    let pvScenario = Math.min(100, Math.max(0, pvCiblePctDepart ?? setup.enemyHpPct));
    for (const troncon of decoupe.troncons) {
      // 411 (« Dgts CRIT 1re attaque ») : le premier tronçon seulement, dont
      // l'appel imbriqué ne l'applique qu'au premier coup — celui du sort.
      const artefactsTroncon =
        troncon.premier === 1 || artefacts.cdPointsPremiereAttaque === 0
          ? artefacts
          : { ...artefacts, cdPointsPremiereAttaque: 0 };
      const detail = computeSkillDamageDetail(troncon.profil, stats, troncon.setup, propres, element, pvScenario, artefactsTroncon, monsterWide, reliqueDmgPct, memo, releve);
      totalScenario += detail.total;
      additionnelScenario += detail.additionnel;
      fixeProtegeScenario += detail.fixeProtege;
      pvScenario = detail.pvRestantsPct;
      partsVit = noterPartVit(partsVit, setup, troncon.setup, detail);
    }
    return {
      total: totalScenario, additionnel: additionnelScenario, fixeProtege: fixeProtegeScenario, pvRestantsPct: pvScenario,
      ...(partsVit ? { partsVit } : {}),
    };
  }

  // Ce que le calcul lit du seul réglage (`termesDuReglage`) : préparé une
  // fois avec le memo (`PreparationReglage.termes`), chaque terme prend sa
  // place dans les expressions ci-dessous, aucune n'est réassociée.
  // Sans préparation, les termes s'écrivent dans un brouillon réutilisé
  // (`TERMES_SANS_MEMOIRE`) : aucun objet de plus par appel qu'avant leur
  // préparation. Sûr parce que ce calcul simple n'appelle plus aucun calcul de
  // sort une fois `t` lu, et qu'il le lit en entier avant de rendre la main.
  const t = reglage
    ? reglage.termes(profile, setup, element, monsterWide)
    : termesDuReglage(profile, setup, element, monsterWide, TERMES_SANS_MEMOIRE);
  // Compétences d'invocateur et lead sur PV/ATQ/DEF/VIT : un pourcentage de la
  // BASE, dans un `ceil` unique, posé par `statsDeCombat` (source unique, plus
  // bas) ; ici ne comptent que leurs points de Dgts CRIT (`t.cdPointsInvocateur`).

  const pvMax = t.pvMax;
  // Les PV de la cible sont ceux du relevé quand il les fournit (`pvCible`) :
  // le calcul ne les creuse alors plus lui-même.
  const pvDuReleve = releve !== undefined && releve.pvCible !== undefined;
  const pctDepartCalcule = Math.min(100, Math.max(0, pvCiblePctDepart ?? setup.enemyHpPct));
  const pctDepart = pvDuReleve ? releve.pvAvantLeCoup(pctDepartCalcule) : pctDepartCalcule;

  const combat = statsDeCombat(stats, setup, propres, element, artefacts, monsterWide, memoStats);
  const maVit = combat.spd;
  // ⚠️ Bornée à 1 : une VIT adverse ≤ 0 ferait diverger le ratio (division
  // par zéro ou par un nombre négatif), un réglage vidé ne doit jamais casser
  // le calcul plutôt que produire `Infinity`/`NaN`.
  const vitEnnemie = t.vitEnnemie;

  // ⚠️ Leader skill d'ÉQUIPE choisi par l'utilisateur (voir `LeaderSkillStat`
  // plus haut) : un lead PV/ATQ/DEF/VIT porte sur la BASE, dans `statsDeCombat` ;
  // un lead Dgts CRIT, des points (plus bas).
  // ⚠️ Artéfact et Miriam s'ADDITIONNENT avant de multiplier la potence de
  // base — exactement comme pour la VIT (`maVitCombat`, seul précédent).
  // Les deux « augmentent l'effet d'augmentation » : les traiter
  // multiplicativement l'un envers l'autre inventerait un empilement que le
  // jeu ne fait pas.
  // ⚠️ SOURCE UNIQUE — `statsDeCombat` porte toute l'arithmétique des buffs, du
  // leader skill et des compétences d'invocateur, y compris le `ceil` unique et
  // l'addition artéfact+Miriam. La recopier ici en ferait un second chemin, qui
  // divergerait au premier ajustement.
  const pvPropresActuels = combat.hp * t.fractionPvPropres;
  const valeurs: Record<DamageVariable, number> = {
    ATK: combat.atk,
    DEF: combat.def,
    SPD: maVit,
    'MAX HP': combat.hp,
    // Les trois grandeurs propres partent toutes du PV max DU CANDIDAT :
    // jamais de valeur figée depuis le build équipé avant la recherche.
    'Current HP %': t.fractionPvPropres,
    'Current HP': pvPropresActuels,
    'Missing HP': Math.max(0, combat.hp - pvPropresActuels),
    'Living Ally %': t.alliesVivants,
    'Alive Enemies': t.ennemisVivants,
    'Sacrifice Reserve %': t.reserveSacrifice,
    'Target MAX HP': pvMax,
    'Target SPD': vitEnnemie,
    // `(Ta VIT − VIT cible) / VIT cible` — confirmé par l'utilisateur.
    'Relative SPD': (maVit - vitEnnemie) / vitEnnemie,
    // Exprimé en FRACTION (0-1) : le corpus l'écrit toujours multiplié par un
    // coefficient (`{ATK}*(2-1*{Target Current HP %})`), jamais en points.
    // Réécrit à CHAQUE coup dans la boucle ci-dessous quand le sort en dépend.
    'Target Current HP %': pctDepart / 100,
  };

  // Terme de dégâts critiques. Les améliorations de compétence s'y ajoutent
  // (elles s'appliquent que le coup soit critique ou non) — voir
  // docs/02-app/mecaniques/, terme « Crit ». Les Dgts Crit d'invocateur sont des
  // POINTS ajoutés à la stat, pas un pourcentage de celle-ci.
  // Euldong (« Triumph Over Evil ») ajoute 100 POINTS à la stat, comme les
  // points plats des compétences d'invocateur.
  // Un lead Dégâts Crit ajoute lui aussi des POINTS, exactement comme les
  // compétences d'invocateur et Euldong — c'est ainsi que le jeu affiche un
  // lead Taux Crit/Dégâts Crit dans la fiche stats (contrairement à un lead
  // PV/ATQ/DEF/VIT, un pourcentage MULTIPLICATIF de la stat de base).
  const pctLeaderCd = t.pctLeaderCd;
  // ⚠️ Taux Crit PLAFONNÉ à 100 % : `computeStats` renvoie volontairement le
  // total BRUT (un dépassement reste une marge légitime contre la résistance
  // adverse), mais au-delà de 100 % il ne rapporte plus aucun dégât en jeu.
  // Detect Weakspot (Lizardman/Glinodon) ajoute des points FLATS aux DEUX
  // stats, inconditionnellement — voir `monsterBonusStatFixe`. Wolf School
  // Training/Quick Execution (Ciri Feu, MOS Feu, Reyka) : 1 point de Taux
  // Crit tous les `ptsParVit` points de VIT de combat (arrondi vers le bas),
  // calculé sur LE TAUX CRIT BRUT (avant plafond à 100 %) — c'est le SURPLUS
  // au-delà de 100 % qui se reverse en Dgts Crit, 1 pour 1, y compris le
  // surplus apporté par ce même passif. Voir `monsterCritRateSelonVit`.
  // ⚠️ Le renversement du surplus en Dgts Crit est un mécanisme PROPRE à ce
  // passif — jamais universel. Un monstre SANS lui qui dépasse 100 % de
  // Taux Crit (runes très généreuses) est plafonné, un point c'est tout,
  // exactement comme avant cette fonctionnalité. Voir `crBrutEffectif`
  // (factorisée, réutilisée aussi par `monsterBonusDegatsSelonCr`).
  const crConditionsMonstre = (monsterWide.conditionsCombat ?? []).reduce(
    (somme, p) =>
      somme + conditionCrPoints([p.condition], setup, p.skillCom2usId, element, pctDepart, combat),
    0
  );
  const crBrut =
    crBrutAvec(stats, maVit, monsterWide, t.pctLeaderCr, t.crCombat) +
    (profile.critRatePoints ?? 0) +
    conditionCrPoints(profile.conditionsCombat, setup, profile.skillCom2usId, element, pctDepart, combat) +
    crConditionsMonstre;
  const overflowVersCd = monsterWide.critRateSelonVit ? Math.max(0, crBrut - 100) : 0;
  const cd =
    (total(stats, 'cd') +
      t.cdPointsInvocateur +
      t.cdEuldong +
      pctLeaderCd +
      (monsterWide.bonusStatFixe?.cd ?? 0) +
      (profile.critDamagePoints ?? 0) +
      overflowVersCd +
      // Artéfacts de type : « [Comp.N] Aug. Dgts CRIT » (400-403, 410) et
      // « D.CRIT+ comp cib uniq pdt tour » (224). Des POINTS ajoutés à la
      // stat, comme les compétences d'invocateur et Euldong — pas un
      // pourcentage de celle-ci.
      //
      // ⚠️ Le SORT décide : la ligne par compétence ne compte que pour son
      // slot, celle mono-cible que si `aoe` est faux. Tout est déduit du
      // profil, rien n'est saisi.
      artifactCritDamagePoints(artefacts, profile) -
      // « Dgts CRIT reçus » de la cible (ligne d'artéfact 214) : des points
      // retranchés de la même somme (`− CDtaken`, swcalc ; cité, pas mesuré).
      // Deux artéfacts en portent 40 au plus, sous les 50 points de Dgts CRIT
      // de base de tout monstre : la somme reste positive.
      t.cdRecuCible) /
    100;
  const compteEffetsDirect = t.compteEffetsDirect;
  const compteEffetsMonstre = t.compteEffetsMonstre;
  const stackPropre = t.stackPropre;
  const critiqueConditionnel =
    conditionForceCrit(profile.conditionsCombat, setup, profile.skillCom2usId, element, pctDepart, combat) ||
    (profile.bonusParEffetCible?.critiqueGarantiSiPresent === true && compteEffetsDirect > 0) ||
    (monsterWide.bonusParEffetCible?.critiqueGarantiSiPresent === true && compteEffetsMonstre > 0) ||
    (profile.bonusStackPropre?.critiqueGarantiAuMax === true && stackPropre >= profile.bonusStackPropre.triggerMax) ||
    (monsterWide.conditionsCombat ?? []).some((p) =>
      conditionForceCrit([p.condition], setup, p.skillCom2usId, element, pctDepart, combat)
    );
  // Deux modes seulement : la part critique vaut 1 ou 0, jamais le
  // Taux Crit — qui ne pèse plus sur ce terme que par le surplus reversé en
  // Dgts Crit (`overflowVersCd`, plus haut). Toute valeur autre que
  // `'normal'` vaut « Critique », le défaut.
  const partCrit =
    profile.fixed || monsterWide.critInterdit
      ? 0
      : profile.critiqueGaranti || critiqueConditionnel || setup.critMode !== 'normal'
        ? 1
        : 0;
  // `t.critTermBase` = `1 + skillupDamagePct / 100`, le début de la somme.
  const critTerm = t.critTermBase + partCrit * cd;

  // Ignore une fraction de la DEF, proportionnelle à l'écart de VIT — 0 % si
  // la cible est aussi rapide ou plus, 100 % à `ecartMax` points d'écart ou
  // plus. Multiplicative avec la réduction de Défense (`defBreak`), jamais
  // substituée à elle : les deux réduisent la même DEF effective.
  const fractionIgnoreeSelonVit = profile.ignoreDefSelonVit
    ? Math.min(1, Math.max(0, (maVit - vitEnnemie) / profile.ignoreDefSelonVit.ecartMax))
    : 0;
  const fractionIgnoreeConditionnelle = Math.max(
    conditionIgnoreDefPct(profile.conditionsCombat, setup, profile.skillCom2usId, element, pctDepart, combat),
    ...(monsterWide.conditionsCombat ?? []).map((p) =>
      conditionIgnoreDefPct([p.condition], setup, p.skillCom2usId, element, pctDepart, combat)
    )
  ) / 100;
  // Selon les PV perdus par la cible (Unlimited Power à 3 ennemis ou moins) :
  // recalculée à CHAQUE coup sur les PV que les coups précédents ont laissés
  // (chemin séquentiel, plus bas) ; ici, la valeur du premier coup.
  const fractionSelonPvPerdus = (pvPct: number) =>
    profile.ignoreDefSelonPvCiblePerdus
      ? Math.min(1, Math.max(0, (100 - pvPct) / profile.ignoreDefSelonPvCiblePerdus.pvPerdusPourTout))
      : 0;
  const fractionIgnoree = Math.max(fractionIgnoreeSelonVit, fractionIgnoreeConditionnelle, fractionSelonPvPerdus(pctDepart));
  // Deborah (« Blacksmith's Discernment ») amplifie la RÉDUCTION d'une
  // réduction de DEF déjà active — jamais une réduction à elle seule (sans
  // `defBreak`, rien à amplifier). `1 − (1 − DEF_BREAK_FACTOR) × 1,30`,
  // confirmé par l'utilisateur : 91 % de DEF effective en moins avec les
  // deux actifs (0,7 × 1,30 = 0,91), contre 70 % (`DEF_BREAK_FACTOR` seul).
  // Le facteur, du réglage seul, est préparé (`termesDuReglage`).
  const facteurDefBreak = t.facteurDefBreak;
  // Sans fraction ignorée (±0 : `1 − f` vaut alors exactement 1), la mitigation
  // est celle du réglage seul, préparée sur la même expression.
  const mitigation =
    fractionIgnoree === 0
      ? t.mitigationSansIgnore
      : profile.fixed
        ? 1
        : defenseFactor(profile.ignoreDef ? 0 : Math.max(0, setup.enemyDef) * facteurDefBreak * (1 - fractionIgnoree));

  // Mirinae (S3 « Cursed Music ») et Dr. Matteo (« Transmission ») : même
  // famille, additifs avec la Marque DANS le terme Réductions — mais tous deux
  // sans effet sur les bombes et sur le bucket Additionnel, là où la Marque, si
  // (voir `horsPorteeMirinae` et `reductionsUniverselles` plus bas). Les deux
  // sont mesurés en jeu, aucun n'est déduit de l'autre.
  //
  // ⚠️ **Déduit, pas confirmé directement.** L'utilisateur a établi que
  // Mirinae « stacks additively with -DMG% artifacts » : les lignes de DMG%
  // d'artéfact vivent donc bien dans ce même sac additif. Le raisonnement
  // s'étend par symétrie à la famille +DMG% infligés (300-304), sans que ce
  // cas précis ait été relevé en jeu. À reprendre si une mesure le contredit
  // — un multiplicateur séparé changerait le résultat dès qu'une Marque ou
  // Mirinae est active en même temps.
  // ── Termes « DMG% » et « Réductions » — DEUX BRACKETS DISTINCTS ─────────
  //
  // ⚠️ **Ils ne s'additionnent pas entre eux, ils se MULTIPLIENT.** La formule
  // de référence (swcalc.cz/game-mechanics) est :
  //
  //   Dégâts = (Mult × Crit × DMG% × FacteurDéf × Variance + Additionnel) × Réductions
  //
  // avec `DMG% = 1 + ArtifactOnElement + …` et `Réductions = Artefact + Passif
  // − Mirinae/Marque`. Chaque bracket est additif EN INTERNE, jamais avec
  // l'autre.
  //
  // ⚠️ **Correctif** : les lignes élémentaires étaient comptées ici, dans
  // Réductions — donc additives avec la Marque. C'était une déduction, faite
  // « par symétrie » avec les artéfacts −DMG% (codes 305-309) qui, eux, sont
  // bien dans Réductions. La symétrie n'existait pas : +dégâts infligés et
  // −dégâts subis sont deux termes différents. Avec une Marque active,
  // l'écart est réel (×1,40 contre ×1,37).
  const bonusElement = artifactElementBonusPct(artefacts, setup.enemyElement);

  // ⚠️ **La Marque et Mirinae ne sont PAS de la même famille**, malgré des
  // descriptions quasi identiques. Mesuré en jeu par l'utilisateur :
  //   - la Marque s'applique aux bombes ET au passif de Shahat ;
  //   - Mirinae ne s'applique NI aux bombes, NI au passif de Shahat.
  // Les traiter ensemble — ce que faisait ce terme — majorait donc à tort les
  // bombes et tout le bucket Additionnel.
  //
  // ⚠️ **Dr. Matteo suit Mirinae, et c'est MESURÉ** — pas une analogie. Relevé
  // en jeu : son passif ne change ni les dégâts des bombes, ni ceux du passif
  // de Shahat. Les deux analogies précédentes de ce fichier s'étant révélées
  // fausses (les −DMG% et le placement des lignes élémentaires), celle-ci a
  // été vérifiée plutôt que reconduite.
  // `TRANSMISSION_BONUS_PCT` (Dr. Matteo) suit Mirinae : même formulation dans
  // le jeu, jamais mesuré séparément — l'analogie est assumée et signalée.
  // Les deux termes, du réglage seul, sont préparés (`termesDuReglage` :
  // Marque seule pour `reductionsUniverselles`, Mirinae et Dr. Matteo en plus
  // hors bombe et hors sort fixe pour `reductions`).
  const reductionsUniverselles = t.reductionsUniverselles;
  const reductions = t.reductions;

  // Terme DMG%, propre au sort. ⚠️ **Jamais sur une bombe** (mesuré). Un sort
  // ordinaire marqué `(Fixed)` en profite en principe (swcalc : « skill-based
  // fixed damage … is still multiplied by (1 + DMG%) »), sauf exception curée
  // comme la réserve de Velaska. `bombe` et `bonusElementaireSurFixe`
  // expriment séparément ces deux exclusions.
  // ⚠️ `reliqueDmgPct` — la propriété unique de groupe **Conquête** (types 1-3,
  // « DGTS infligés +p % tous les t pts de X au début du combat »), relevée en
  // jeu comme **additive dans ce bracket**. Elle partage donc exactement le sort des lignes élémentaires :
  // jamais sur une bombe, jamais sur le bucket Additionnel — ce n'est pas un
  // choix pris ici, c'est ce que le bracket fait déjà. Le gain se calcule dans
  // `relicExclusive.ts` ; `0` = comportement strictement inchangé.
  // ⚠️ 209 et 225 (`degatsAttaqueConjointePct`) s'additionnent ici aux lignes
  // élémentaires, et en suivent donc les exclusions — ni bombe, ni bucket
  // Additionnel (décision de l'utilisateur). Le profil reçu est déjà celui de
  // CETTE attaque : 0 hors d'une attaque conjointe
  // (`artefactsSelonContexteConjoint`, appliqué par `computeTotalDamage`).
  const dmgPct = profile.bombe || (profile.fixed && profile.bonusElementaireSurFixe === false)
    ? 1
    : 1 + (bonusElement + artefacts.degatsAttaqueConjointePct + reliqueDmgPct) / 100;
  // « Dgts de bombe » (210) — sa propre majoration, réservée aux bombes. Elle
  // ne peut pas vivre dans DMG%, dont les bombes sont justement exclues.
  const facteurBombe = profile.bombe ? 1 + artefacts.degatsBombePct / 100 : 1;

  // Julie (« Thousand Shots »)/Melissa (« Massacre Dance ») : +pct % par
  // effet SAISI sur la cible — propre à CE sort (`profile.
  // bonusParEffetCible`), pas un modificateur monstre-wide comme les
  // termes ci-dessus. Nina/Shasha additionnent les deux comptes (cible et
  // effets propres) dans une même clause : un seul facteur, pas deux
  // multiplicateurs qui créeraient un terme croisé.
  // Backup Code (« Increase Damage », débuffs sur la CIBLE) — MONSTRE-WIDE,
  // majore le sort ACTIF choisi quel qu'il soit (voir `monsterBonusParEffetCible`,
  // distinct de `bonusParEffetCible`, propre à un sort précis type Julie).
  // Blessing of Curse (« Increase Damage », débuffs sur les alliés, soi
  // compris, plafonné) — même famille, stockage séparé (`effetsPropresCount`).
  // Emergency Drive (Cynthia/Arcane Weapon) : bouton restreint à CE SORT
  // (« Rending Claw »), voir `SkillDamageProfile.bonusConditionnelPropre` —
  // même stockage/logique que `bonusPassifActif` mais propre au sort choisi,
  // pas à un passif séparé.
  // Les quatre, du réglage seul, sont préparés (`termesDuReglage`).
  const facteurEffetCible = t.facteurEffetCible;
  const facteurEffetCibleMonstre = t.facteurEffetCibleMonstre;
  const facteurEffetPropre = t.facteurEffetPropre;
  const facteurConditionnelPropre = t.facteurConditionnelPropre;
  const facteurConditionsCombat =
    1 + bonusPctConditions(profile.conditionsCombat, setup, profile.skillCom2usId, element, pctDepart, combat) / 100;
  const facteurConditionsMonstre = (monsterWide.conditionsCombat ?? []).reduce(
    (facteur, p) =>
      facteur * (1 + bonusPctConditions([p.condition], setup, p.skillCom2usId, element, pctDepart, combat) / 100),
    1
  );
  const facteurStackPropre = t.facteurStackPropre;

  const horsCoup =
    critTerm *
    mitigation *
    dmgPct *
    facteurBombe *
    reductions *
    facteurEffetCible *
    facteurEffetCibleMonstre *
    facteurEffetPropre *
    facteurConditionnelPropre *
    facteurConditionsCombat *
    facteurConditionsMonstre *
    facteurStackPropre;
  // ⚠️ Variante pour le bucket ADDITIONNEL (voir `ajoutBrutParCoup` plus bas) —
  // les dégâts bruts par coup : lignes d'artéfact 218-221, Sickle Blade / Sand
  // Blade, Calculated Sacrifice.
  //
  // Ce que ce terme EXCLUT, et pourquoi :
  //   - `critTerm` et `mitigation` : ces dégâts ne critent pas et ignorent la
  //     défense (mesuré ; swcalc, terme « Additional » : « cannot crit,
  //     bypasses DefenseFactor »).
  //   - `dmgPct` : swcalc est explicite — « does not benefit from DMG dealt on
  //     Element ». Confirmé en jeu : les artéfacts élémentaires ne marchent pas
  //     sur le passif de Shahat.
  //   - **Mirinae** : mesuré en jeu, sans effet sur le passif de Shahat non
  //     plus. D'où `reductionsUniverselles` et non `reductions`.
  //   - `facteurBombe` : réservé aux bombes, sans objet ici.
  //   - **les quatre `facteur*`** (Julie, Backup Code, Blessing of Curse,
  //     Emergency Drive) : swcalc les classe « Other » DANS le terme DMG%,
  //     dont ce bucket est exclu. **MESURÉ** — voir ci-dessous.
  //
  // Ce qu'il CONSERVE : la **Marque** seule, mesurée comme agissant sur le
  // passif de Shahat — c'est précisément ce qui la sépare de Mirinae.
  //
  // ⚠️ **Relevé Julie, qui tranche le cas `facteurEffetCible`.** S3 « Thousand
  // Shots » : +50 % par effet BÉNÉFIQUE sur la cible. Julie montée en DEF/PV
  // (2 139 DEF, 26 545 PV) avec deux lignes d'artéfact (21 % de la DEF, 0,7 %
  // des PV), contre un Feng Yan très défensif :
  //   - sans Will (0 buff) : ~700 par coup ;
  //   - avec Will (1 buff, donc +50 %) : ~730 par coup.
  // Si le +50 % touchait tout, on lirait 1 050. En le réservant à la part du
  // SORT, le système donne part du sort = 60 et additionnel = 640 — à comparer
  // aux **635** que prédit le modèle (0,21 × 2 139 + 0,007 × 26 545). Moins de
  // 1 % d'écart : le bucket Additionnel est confirmé quantitativement en même
  // temps que son isolement.
  //
  // ⚠️ `critTerm` porte AUSSI `skillupDamagePct` — l'exclure est délibéré :
  // les améliorations du sort ACTIF n'ont aucune raison de majorer le bonus
  // plat d'un PASSIF, qui n'appartient pas à sa formule.
  //
  // `computeSkillDamageDetail` fait remonter ce bucket jusqu'à
  // `computeTotalDamage`, qui le met de côté pendant les modificateurs
  // monstre-wide (Sonia, Momo, Velaska…). Il est réinjecté à la fin, comme les
  // autres dégâts fixes protégés.
  const horsCoupBrut = reductionsUniverselles;
  // ── Lignes d'artéfact qui VARIENT d'un coup à l'autre (411, 222, 223) ──
  //
  // ⚠️ **Rien à recalculer, malgré les apparences.** On pourrait croire qu'il
  // faut refaire tout `horsCoup` à chaque coup, puisque ces lignes changent
  // les Dgts Crit et que les PV de la cible baissent en cours de sort. Non :
  // `cd` et `partCrit` sont calculés UNE fois, seul `pvFrac` varie. Le
  // terme est donc AFFINE en `pvFrac` :
  //
  //   horsCoup(coup i) = horsCoup + coefCdParCoup × deltaCdPoints(i, pvFrac)
  //
  // avec `coefCdParCoup = partCrit × K / 100` (K = tout ce qui multiplie
  // `critTerm`, invariant). Deux constantes précalculées, puis une
  // multiplication-addition par coup — pas un recalcul.
  // ⚠️ **Doit rester EXACTEMENT `horsCoup / critTerm`** — tout ce qui multiplie
  // le terme de critique, `dmgPct` et `facteurBombe` compris. En oublier un
  // ferait mal doser la correction affine par coup, d'un facteur silencieux.
  const kHorsCrit =
    mitigation *
    dmgPct *
    facteurBombe *
    reductions *
    facteurEffetCible *
    facteurEffetCibleMonstre *
    facteurEffetPropre *
    facteurConditionnelPropre *
    facteurConditionsCombat *
    facteurConditionsMonstre *
    facteurStackPropre;
  const coefCdParCoup = (partCrit * kHorsCrit) / 100;
  const deltaCdPoints = (premierCoup: boolean, pvFrac: number) =>
    (premierCoup ? artefacts.cdPointsPremiereAttaque : 0) +
    artefacts.cdPointsPvCibleHauts * pvFrac +
    artefacts.cdPointsPvCibleBas * (1 - pvFrac);

  // ⚠️ **Garde-fou de coût** : `partCrit === 0` (sort `fixed`, ou mode « jamais
  // critique ») rend `coefCdParCoup` nul — ces lignes ne peuvent alors RIEN
  // changer, et il n'y a aucune raison de payer la boucle séquentielle. Un
  // build non-critique ne subit donc pas le coût de lignes qui ne le
  // concernent pas.
  const artefactsVarientParCoup =
    coefCdParCoup > 0 &&
    (artefacts.cdPointsPremiereAttaque > 0 || artefacts.cdPointsPvCibleHauts > 0 || artefacts.cdPointsPvCibleBas > 0);

  const coups = t.coups;
  // Crawler/Frankenstein (« Rage Charge ») : `+coeffParPoint × {variable} ×
  // compteur` s'ajoute au MULTIPLICATEUR de la formule (jamais une
  // réécriture de `formule` elle-même) — recalculé à partir de la MÊME
  // variable déjà évaluée dans `valeurs`, jamais une seconde lecture des
  // stats. Constant sur toute la durée du sort (la variable concernée,
  // DEF, ne varie jamais coup par coup, contrairement aux PV de la cible).
  // `t.prefixeCompteur` = `coeffParPoint × compteur`, le produit se lisant de
  // gauche à droite.
  const bonusCompteur = profile.bonusCoefficientParCompteur;
  const ajoutCompteur = bonusCompteur
    ? t.prefixeCompteur * (valeurs[bonusCompteur.variable] ?? 0)
    : 0;
  // Spear of Tenacity — `pct/100 × {Target MAX HP}`, toujours actif, ajouté
  // au même titre qu'`ajoutCompteur` (MONSTRE-WIDE plutôt que propre à un
  // sort, mais même traitement : soumis au critique/à la défense). Du réglage
  // seul, préparé.
  const ajoutCiblePvMax = t.ajoutCiblePvMax;
  // Martial Arts Specialist — `coeff × max(0, DEF_propre − DEF_cible)`,
  // toujours actif, à CHAQUE coup (confirmé par l'utilisateur), donc dans ce
  // même terme PAR-COUP plutôt que hors du `×coups` plus bas. La DEF de la
  // cible est sa DEF RÉDUITE sous Réduction de DEF (`t.facteurDefBreak`,
  // Deborah comprise), que la Brise DEF soit du réglage ou posée entre les
  // coups (utilisateur, 2026-11-02). Les autres comparaisons de DEF
  // (`defCibleSousDefPropre`…) lisent toujours la DEF saisie : la règle ne
  // s'y étend pas par ressemblance.
  const ajoutEcartDef = monsterWide.bonusEcartDef
    ? monsterWide.bonusEcartDef.coeff * Math.max(0, valeurs.DEF - Math.max(0, setup.enemyDef) * t.facteurDefBreak)
    : 0;
  const ajoutParCoup = ajoutCompteur + ajoutCiblePvMax + ajoutEcartDef;
  // Sickle Blade/Sand Blade — `pct/100 × {MAX HP}` propre.
  const ajoutMaxHpPropre = monsterWide.bonusFixeMaxHpPropre ? (monsterWide.bonusFixeMaxHpPropre.pct / 100) * valeurs['MAX HP'] : 0;
  // Calculated Sacrifice — dérivé d'une saisie manuelle (`pvActuelsAvantSacrificePct`,
  // défaut 100 = premier tour), même famille que Sickle Blade. Ses trois
  // pourcentages, du réglage seul, sont le préfixe préparé du produit.
  const ajoutSacrifice = monsterWide.bonusSacrifice
    ? t.prefixeSacrifice * valeurs['MAX HP']
    : 0;
  // ⚠️ **Dégâts BRUTS, À CHAQUE COUP** — Sickle Blade (Bayek Vent), Sand
  // Blade (Desert Warrior Vent, Shahat), Calculated Sacrifice (Onimusha,
  // Fuuki). Ni critiques, ni mitigés par la défense adverse : ils passent
  // donc par `horsCoupBrut`, jamais par `horsCoup`.
  //
  // ⚠️ **Ce terme s'appelait `ajoutUneFois` et était faux sur DEUX axes** :
  // multiplié par `horsCoup` (donc critique et mitigé) ET compté une seule
  // fois par sort. L'ancien commentaire invoquait un « confirmé par
  // l'utilisateur » pour le « une fois par sort » — c'était une ERREUR, levée
  // par un relevé EN JEU : Shahat ~50 000 PV, S2 sur une cible à ~3 000 DEF,
  // ~4 500 dégâts par coup relevés contre 770 à 1 760 prédits par l'ancien
  // calcul. Voir docs/02-app/degats-reels/,
  // « Dégâts BRUTS d'un passif — ni critiques, ni mitigés, à chaque coup ».
  //
  // ⚠️ Les deux familles vont EXACTEMENT au même endroit — ne pas rescinder
  // l'accumulateur « au cas où » : c'est ce partage qui avait été pris à tort
  // pour un obstacle.
  // Artéfacts « Dgts supp. en prop. de <stat> » (218-221) — MÊME nature que
  // les deux termes ci-dessus : bruts, par coup. Ils rejoignent donc le même
  // accumulateur, ils n'en méritent pas un second.
  //
  // ⚠️ Les stats lues sont celles de `valeurs`, donc **buffées** (buff d'ATQ,
  // lead, invocateur déjà appliqués) — pas les stats nues. C'est la même
  // source que le reste de la formule ; faire lire des stats nues à ces
  // seules lignes créerait deux notions d'« ATQ » dans le même calcul.
  const ajoutArtefactBrut =
    (artefacts.brutPctPv / 100) * valeurs['MAX HP'] +
    (artefacts.brutPctAtk / 100) * valeurs.ATK +
    (artefacts.brutPctDef / 100) * valeurs.DEF +
    (artefacts.brutPctVit / 100) * valeurs.SPD;
  const ajoutFixeDuSort = profile.composanteFixeAdditionnelle
    ? Math.max(0, evaluer(profile.composanteFixeAdditionnelle.noeud, valeurs))
    : 0;
  // Dégâts bruts selon les effets nocifs de la cible (Start of Pain, Nano
  // Vision, Havoc, Bullet Assassination) : même seau, ni critiques, ni mitigés,
  // ni élémentaires (utilisateur, 2026-11-02). Le compte lit le réglage de CE
  // coup : sous scénario, les poses des coups précédents comprises.
  const brut = profile.brutParEffetCible;
  const ajoutBrutParEffet = brut
    ? (brut.pct / 100) * resolvedBrutParEffetCount(brut, setup) *
      (brut.base === 'pvMaxPropre' ? valeurs['MAX HP'] : Math.max(0, setup.enemyHp))
    : 0;
  const ajoutBrutParCoup = ajoutMaxHpPropre + ajoutSacrifice + ajoutArtefactBrut + ajoutFixeDuSort + ajoutBrutParEffet;
  // Ce que ce terme vaut par coup, amplificateurs de cible compris.
  const degatsBrutParCoup = ajoutBrutParCoup * horsCoupBrut;
  // Les PV ne peuvent pas descendre sous zéro, et une cible à 0 PV max (cas
  // dégénéré d'un réglage vidé) ne se creuse pas : on renvoie alors le
  // pourcentage de départ inchangé plutôt que de diviser par zéro.
  const creuse = (degats: number, pvCourant: number) => (pvMax > 0 ? Math.max(0, pvCourant - degats) : pvCourant);

  // Chemin COURT — le ratio ne dépend pas des PV de la cible : une seule
  // évaluation, exactement comme avant l'ajout de la simulation.
  const formuleLitPvCible = t.formuleLitPvCible;
  // L'ignore DEF selon les PV perdus change d'un coup à l'autre : il force le
  // chemin séquentiel, et chaque coup y refait sa mitigation.
  const ignoreDefParCoup = t.ignoreDefParCoup;

  if (!formuleLitPvCible && !artefactsVarientParCoup && !ignoreDefParCoup) {
    const mult = evaluer(profile.noeud, valeurs) + ajoutParCoup;
    if (mult <= 0 && degatsBrutParCoup <= 0) return { total: 0, additionnel: 0, fixeProtege: 0, pvRestantsPct: pctDepart };
    // ⚠️ Le terme brut est DANS le `×coups`, plus ajouté à côté : les deux
    // parts frappent le même nombre de fois, seule leur mitigation diffère.
    const totalDegats = (Math.max(0, mult) * horsCoup + degatsBrutParCoup) * coups;
    if (releve) releve.verserCoupsEgaux(coups, Math.max(0, mult) * horsCoup, degatsBrutParCoup, !!profile.fixed, partCrit === 1, profile.skillCom2usId);
    const pvApres = creuse(totalDegats, (pctDepart / 100) * pvMax);
    return {
      total: totalDegats,
      additionnel: degatsBrutParCoup * coups,
      fixeProtege: profile.fixed ? Math.max(0, mult) * horsCoup * coups : 0,
      pvRestantsPct: pvDuReleve ? releve.pvAvantLeCoup(pctDepart) : pvMax > 0 ? (pvApres / pvMax) * 100 : pctDepart,
    };
  }

  // Chemin SÉQUENTIEL — chaque coup frappe une cible plus basse que le
  // précédent, donc avec un ratio plus élevé.
  let pvCourant = (pctDepart / 100) * pvMax;
  let totalDegats = 0;
  // Part ADDITIONNELLE réellement portée — comptée coup par coup, car un coup
  // dont le total tombe à zéro est sauté et ne la porte donc pas.
  let totalAdditionnel = 0;
  let totalFixeProtege = 0;
  // ⚠️ Si la FORMULE ne lit pas les PV de la cible, son multiplicateur est
  // constant : on l'évalue UNE fois plutôt qu'à chaque tour de boucle. Sans
  // ça, un sort poussé ici par les seules lignes d'artéfact paierait
  // `coups` évaluations d'arbre pour rien.
  const multFixe = formuleLitPvCible ? 0 : evaluer(profile.noeud, valeurs);
  for (let i = 0; i < coups; i++) {
    // Les PV avant CE coup : ceux du relevé quand il les fournit, sinon ceux
    // que les coups précédents ont creusés.
    if (pvDuReleve) pvCourant = (releve.pvAvantLeCoup(pctDepart) / 100) * pvMax;
    const pvFrac = pvMax > 0 ? pvCourant / pvMax : pctDepart / 100;
    if (formuleLitPvCible) valeurs['Target Current HP %'] = pvFrac;
    const mult = (formuleLitPvCible ? evaluer(profile.noeud, valeurs) : multFixe) + ajoutParCoup;
    // Les deux parts variables de `horsCoup` : les Dgts Crit du coup (voir
    // `coefCdParCoup`) et, pour un ignore DEF selon les PV perdus, la
    // mitigation du coup — `horsCoup` et `coefCdParCoup` lui sont tous deux
    // proportionnels, le rapport suffit.
    const facteurMitigationIci = ignoreDefParCoup
      ? defenseFactor(
          Math.max(0, setup.enemyDef) * facteurDefBreak *
            (1 - Math.max(fractionIgnoreeSelonVit, fractionIgnoreeConditionnelle, fractionSelonPvPerdus(pvFrac * 100)))
        ) / mitigation
      : 1;
    const horsCoupIci = (horsCoup + coefCdParCoup * deltaCdPoints(i === 0, pvFrac)) * facteurMitigationIci;
    // ⚠️ `Math.max(0, mult)` et non un `continue` sur `mult <= 0` : un
    // multiplicateur nul n'annule PAS le terme brut, qui ne dépend pas de la
    // formule du sort. Le coup n'est sauté que s'il ne porte réellement rien.
    const degatsCoup = Math.max(0, mult) * horsCoupIci + degatsBrutParCoup;
    // ⚠️ Un coup sauté ne prend pas de rang au relevé. Aucun sort du corpus
    // n'en saute un selon les PV de la cible (`testCalculateurCoupsCorpus` le
    // vérifie) : un rang désigne donc le même coup quels que soient les
    // `pvCible` fournis. Le jour où ce test échoue, le coup nul doit être
    // versé pour garder son rang.
    if (degatsCoup <= 0) continue;
    if (releve) releve.verser(Math.max(0, mult) * horsCoupIci, degatsBrutParCoup, !!profile.fixed, partCrit === 1, profile.skillCom2usId);
    totalDegats += degatsCoup;
    totalAdditionnel += degatsBrutParCoup;
    if (profile.fixed) totalFixeProtege += Math.max(0, mult) * horsCoupIci;
    // ⚠️ Le terme brut est creusé DANS la boucle, avec le coup qui le porte —
    // c'est ce qui garde `pvRestantsPct` exact pour les passifs à seuil qui
    // s'évaluent ensuite (un creusement en bloc après la boucle le fausserait).
    pvCourant = creuse(degatsCoup, pvCourant);
  }
  // ⚠️ Plus RIEN à ajouter après la boucle : un terme appliqué ici en bloc
  // surestimerait `pvRestantsPct` (un seuil de passif « bonus si PV restants
  // ≤ X % », Final Strike/Benedict, pourrait manquer sa cible). Le terme est
  // PAR COUP, creusé dans la boucle avec le coup qui le porte.
  return {
    total: totalDegats,
    additionnel: totalAdditionnel,
    fixeProtege: totalFixeProtege,
    pvRestantsPct: pvDuReleve ? releve.pvAvantLeCoup(pctDepart) : pvMax > 0 ? (pvCourant / pvMax) * 100 : pctDepart,
  };
}

/**
 * Une part de coup du relevé que `computeTotalDamage` remplit à la demande :
 * `sort`, la part de la formule (critique, mitigée) ; `brut`, celle du bucket
 * Additionnel ; `fixe`, la part de sort échappe aux bonus monstre-wide
 * appliqués après le sort (formule fixe). Ses dégâts sont `sort + brut`, et
 * leur somme sur le relevé est le total rendu.
 */
export interface CoupReleve {
  sort: number;
  brut: number;
  fixe: boolean;
  /** Elle est critique : sa part de formule porte les Dgts CRIT. */
  critique: boolean;
  /** La compétence qui la porte : le sort, ou le passif offensif qui frappe. */
  skillCom2usId: number | null;
  /**
   * Le rang du coup que la cible REÇOIT, à partir de 0. Les coups se suivent ;
   * la part d'un passif qui accompagne un coup du sort (Feng Yan) porte le
   * rang de ce coup : elle en fait partie.
   */
  rang: number;
}

/**
 * Le relevé des coups d'un calcul (`computeTotalDamage`), pour qui doit suivre
 * la cible coup après coup (le Calculateur de dégâts, par `coupsDuContexte`).
 *
 * `pvCible` : les PV de la cible AVANT chaque coup reçu, par rang, en % de ses
 * PV max ; au-delà du dernier connu, le dernier vaut. Fournis, le calcul ne
 * creuse plus lui-même la cible d'un coup à l'autre : il lit ces PV-là, ceux
 * d'un défenseur dont le bouclier, le plafond par coup ou un coup annulé ont
 * changé la suite. Sans eux, il creuse comme sans relevé.
 */
export class ReleveDesCoups {
  readonly coups: CoupReleve[] = [];
  readonly pvCible: readonly number[] | undefined;
  private prochainRang = 0;
  private rangAccompagne: number | null = null;

  constructor(pvCible?: readonly number[]) {
    this.pvCible = pvCible;
  }

  /**
   * Les parts versées ensuite accompagnent les coups déjà reçus, une par coup
   * à partir de ce rang ; `null` : elles redeviennent des coups à la suite.
   */
  accompagner(rang: number | null): void {
    this.rangAccompagne = rang;
  }

  /** Les PV de la cible avant le prochain coup versé, en % ; `defaut` sans `pvCible`. */
  pvAvantLeCoup(defaut: number): number {
    const pv = this.pvCible;
    if (!pv || pv.length === 0) return defaut;
    const rang = this.rangAccompagne ?? this.prochainRang;
    return Math.min(100, Math.max(0, pv[Math.min(rang, pv.length - 1)]!));
  }

  verser(sort: number, brut: number, fixe: boolean, critique: boolean, skillCom2usId: number | null): void {
    const rang = this.rangAccompagne ?? this.prochainRang;
    if (this.rangAccompagne !== null) this.rangAccompagne++;
    // Une part qui accompagne un coup que le sort n'a pas versé en devient un.
    if (rang >= this.prochainRang) this.prochainRang = rang + 1;
    this.coups.push({ sort, brut, fixe, critique, skillCom2usId, rang });
  }

  // `coups` coups égaux. Un nombre de coups non entier laisse un dernier coup
  // partiel : la somme du relevé reste le total.
  verserCoupsEgaux(coups: number, sort: number, brut: number, fixe: boolean, critique: boolean, skillCom2usId: number | null): void {
    const entiers = Math.floor(coups);
    for (let i = 0; i < entiers; i++) this.verser(sort, brut, fixe, critique, skillCom2usId);
    const reste = coups - entiers;
    if (reste > 0) this.verser(sort * reste, brut * reste, fixe, critique, skillCom2usId);
  }
}

/** Dégâts seuls — voir `computeSkillDamageDetail` pour les PV restants. */
export function computeSkillDamage(
  profile: SkillDamageProfile,
  stats: StatRow[],
  setup: DamageSetup,
  propres: AurasPropres,
  element: ElementKey | null = null
): number {
  return computeSkillDamageDetail(profile, stats, setup, propres, element).total;
}

// Un passif de `passifs` doit-il compter dans le total, selon l'état des
// boutons de `setup` ? `toujours` ne dépend d'aucun bouton (il n'en a pas) ;
// les deux autres catégories suivent `setup.passifsOffensifs`, absent =
// désactivé. Factorisé — `computeTotalDamage` et `damageRelevantStats`
// doivent s'accorder EXACTEMENT sur ce qui compte, sinon le pré-filtrage
// privilégierait des stats qu'un score différent ignore (ou l'inverse). Les
// deux l'appellent à travers `passifCompte`, qui ajoute le slot du sort.
export function passifActif(p: PassifOffensifProfile, setup: DamageSetup): boolean {
  const c = p.categorie;
  if (c.type === 'toujours' || c.type === 'bonus') return true;
  // Entièrement DÉDUIT, aucun bouton : le texte du jeu dit à quel instant la
  // condition s'évalue (`moment`), et les deux réglages de réduction de
  // Défense suffisent à trancher. Pour Roid, dont les deux branches sont
  // mutuellement exclusives, exactement UNE des deux ressort toujours vraie.
  if (c.type === 'defBreak') {
    const avant = setup.defBreak;
    const etat = c.moment === 'avant' ? avant : defBreakApres(setup);
    return etat === c.exige;
  }
  // `?.` : une recette exportée AVANT ce champ a un `damageSetup` complet
  // par ailleurs mais sans `passifsOffensifs` du tout, pas seulement la clé.
  return setup.passifsOffensifs?.[p.skillCom2usId] ?? false;
}

// Ce passif peut-il frapper APRÈS ce sort, quels que soient les boutons ?
// Deux exclusions, lues sur le sort RETENU :
// - le passif est LUI-MÊME le sort choisi (passif `selectionnableCommeSort`,
//   Tempest seul) : jamais ajouté à lui-même, même interrupteur resté allumé
//   — une seule contribution (valeurs-de-jeu-curees.md, « Tempest
//   seul »). Comparé par identifiant, jamais par identité
//   d'objet : l'écran et les Workers reçoivent des copies ;
// - l'entrée curée restreint ses déclencheurs (`slotsDeclencheurs`) et le slot
//   du sort n'en est pas — jamais `setup.skillCom2usId`, qui peut valoir
//   `null` (« le sort par défaut »). Tempest : après S1 ou S2.
// L'écran n'affiche le passif (et son interrupteur) que s'il peut suivre le
// sort choisi : un bouton sans effet possible n'est jamais montré.
export function passifPeutSuivre(p: PassifOffensifProfile, sort: SkillDamageProfile): boolean {
  if (p.skillCom2usId === sort.skillCom2usId) return false;
  return !p.slotsDeclencheurs || p.slotsDeclencheurs.includes(sort.slot);
}

// Le passif compte-t-il dans le total APRÈS CE SORT précis ? `passifPeutSuivre`
// (lui-même, slots déclencheurs) ET `passifActif` (boutons, réduction de
// Défense), que `setup` seul ne permet pas de trancher. ⚠️ **Source unique**
// de `computeTotalDamage` ET de `damageRelevantStats` : les deux doivent
// s'accorder exactement (voir `passifActif`).
export function passifCompte(p: PassifOffensifProfile, sort: SkillDamageProfile, setup: DamageSetup): boolean {
  return passifPeutSuivre(p, sort) && passifActif(p, setup);
}

// Réduction de Défense active APRÈS le sort choisi — celle qui était déjà là,
// ou celle que le sort vient de poser. C'est l'état que subissent les
// passifs qui SUIVENT le sort ; sous scénario de poses entre les coups, il se
// lit sur l'état après son dernier coup (`etatCibleApresSort`).
function defBreakApres(setup: DamageSetup): boolean {
  return setup.defBreak || (setup.defBreakParLeSort ?? false);
}

// Le SURPLUS d'un passif `bonus` est-il acquis ? ⚠️ Distinct de
// `passifActif` : la formule de base d'un passif `bonus` est TOUJOURS
// comptée (« Attacks additionally … when you attack the enemy on your
// turn » — inconditionnel), seul le pourcentage supplémentaire dépend du
// bouton. Les confondre mettait toute la contribution à zéro quand le
// bouton était éteint, alors que l'attaque a bien lieu en jeu.
export function bonusPassifActif(p: PassifOffensifProfile, setup: DamageSetup): boolean {
  return p.categorie.type === 'bonus' && (setup.passifsOffensifs?.[p.skillCom2usId] ?? false);
}

/**
 * Dégâts totaux réellement infligés : le sort actif choisi PLUS les passifs
 * offensifs de ce monstre actuellement retenus après ce sort (voir
 * `passifCompte`). Le sort choisi peut être un passif sélectionnable (Tempest
 * seul) : sa seule contribution, sans 411, jamais ajoutée
 * une seconde fois par la boucle des passifs.
 *
 * ⚠️ **Chaque passif recalculé par `computeSkillDamage`, jamais une formule
 * séparée** — même équation de docs/02-app/mecaniques/, même adversaire : un
 * passif reste « une attaque de plus », pas un mécanisme à part. TROIS
 * ajustements, résolus au cas par cas dans `PASSIFS_OFFENSIFS_CONNUS`
 * (jamais un défaut générique) :
 * - `critique` — `'jamais'` force « Non critique » pour CE composant,
 *   `'toujours'` force le critique même si l'écran est en « Non critique »
 *   (Hidden Gun), quel que soit le mode choisi pour le sort actif. Aucune
 *   de ces deux informations n'existe dans SWARFARM ni dans la formule.
 * - `coupsDuSortActif: true` — le nombre d'instances suit celui RÉELLEMENT
 *   retenu pour le sort ACTIF (`resolvedHits(profile, setup)`, qui respecte
 *   lui-même un éventuel réglage manuel de coups variables), pas le nombre
 *   fixe du passif.
 * - `defBreak` (catégorie) — la réduction de Défense que le SORT vient de
 *   poser s'applique au passif, qui frappe après lui : d'où
 *   `defBreak: defBreakApres(setup)` sur le réglage transmis, jamais le
 *   `setup.defBreak` brut (qui, lui, décrit l'état AVANT le sort). Sous
 *   scénario de poses entre les coups, ce réglage est l'état après le
 *   dernier coup (`etatCibleApresSort`) ; un passif `coupsDuSortActif`
 *   lit, lui, l'état avant chaque coup.
 *
 * ⚠️ **Le bonus `bonus` s'applique SEULEMENT à la contribution du passif
 * concerné**, jamais au total : « +100 % si cible Lumière » double les
 * dégâts DE CE PASSIF précis, pas ceux du sort actif à côté. Et il ne
 * conditionne QUE le surplus — la formule de base d'un passif `bonus` est
 * comptée même bouton éteint (voir `bonusPassifActif`). ⚠️ **Sauf
 * `dejaInclus`** (Dominic — « Improvisation ») : `formule` porte déjà le cas
 * majoré, donc c'est l'INVERSE — bouton éteint, la contribution est DIVISÉE
 * par `1 + pct/100` pour retomber au cas de base, jamais multipliée.
 *
 * ⚠️ **`critSiPlusRapide`** (Ciri Eau, Rigna, Magic Order Swordsinger — voir
 * `monsterCritSiPlusRapide`) : contrairement aux `PASSIFS_OFFENSIFS_CONNUS`,
 * ce n'est PAS un passif qui inflige des dégâts propres — confirmé par
 * l'utilisateur (« le passif en lui-même ne fait pas de dégâts... c'est lui
 * qui force le Crit »). Un MODIFICATEUR sur l'ensemble des dégâts du
 * monstre : quand `maVitCombat(...) > VIT adverse`, force le critique sur le
 * sort actif ET sur chaque passif dont `critique === 'suit'` — un passif
 * avec son propre `'jamais'`/`'toujours'` (fait plus précis sur CETTE
 * contribution précise) garde la priorité.
 *
 * ⚠️ **`bonusDegatsSelonVit`** (Sonia, Battle Angel — « Evasion (Passive) »,
 * voir `monsterBonusDegatsSelonVit`) : même famille de modificateur que
 * `critSiPlusRapide` (pas un `PASSIFS_OFFENSIFS_CONNUS`, aucune contribution
 * propre), mais un bonus CONTINU au lieu d'un binaire — `pctMax` % à
 * `ecartMax` points d'écart de VIT ou plus, linéaire en-dessous (confirmé
 * par l'utilisateur : 50 pts = +50 %, 3 pts = +3 %). Multiplicatif sur le
 * TOTAL (sort + tous les passifs), après coup — pas une contribution isolée
 * comme `bonusPvCible`.
 *
 * ⚠️ **`bonusDegatsStack`** (Momo, Mage — « Secret Book (Passive) », voir
 * `monsterBonusDegatsStackable`) : même famille encore (multiplicatif sur le
 * TOTAL, après coup), mais la source du pourcentage n'est NI une formule NI
 * la VIT — un état de combat (nombre d'attaques alliées déjà portées) que
 * l'app ne simule pas. L'utilisateur choisit lui-même le stack actuel
 * (`setup.stackPersonnalise`, voir `resolvedStackPct`) ; défaut 0 % —
 * jamais un stack deviné actif.
 */
export function computeTotalDamage(
  profile: SkillDamageProfile,
  passifs: PassifOffensifProfile[],
  stats: StatRow[],
  setup: DamageSetup,
  // Activations d'aura propres aux runes de CE build (voir `AurasPropres`) —
  // obligatoires, transmises telles quelles au sort, à chaque passif, aux
  // parts additionnelles et aux bonus monstre-wide lus sur l'ATQ/la DEF.
  propres: AurasPropres,
  element: ElementKey | null = null,
  // Ce que les artéfacts apportent — voir `artifactDamageProfile`, fixe pour
  // toute une recherche.
  artefacts: ArtifactDamageProfile = ARTIFACT_DAMAGE_NEUTRE,
  critSiPlusRapide = false,
  // Sonia/Battle Angel (« Evasion (Passive) ») — voir
  // `monsterBonusDegatsSelonVit`. `null` = comportement inchangé.
  bonusDegatsSelonVit: { ecartMax: number; pctMax: number } | null = null,
  // Momo/Mage (« Secret Book (Passive) ») — voir `monsterBonusDegatsStackable`.
  // Le pourcentage EFFECTIF est lu directement dans `setup.stackPersonnalise`
  // (`resolvedStackPct`), pas passé ici : `null` = comportement inchangé.
  bonusDegatsStack: BonusDegatsStackableProfile | null = null,
  // Ciri (Feu)/MOS (Feu)/Reyka (« Wolf School Training »/« Quick Execution »)
  // et Lizardman/Glinodon (« Detect Weakspot ») — voir
  // `monsterCritRateSelonVit`/`monsterBonusStatFixe`. Touchent directement
  // le Taux Crit/Dgts Crit à CHAQUE instance (sort ET passifs), donc
  // transmis tels quels à `computeSkillDamageDetail`. `{}` = comportement
  // inchangé.
  monsterWide: {
    critRateSelonVit?: { ptsParVit: number };
    bonusStatFixe?: { cr: number; cd: number };
    bonusFixeCiblePvMax?: { pct: number };
    bonusEcartDef?: { coeff: number };
    bonusFixeMaxHpPropre?: { pct: number };
    bonusSacrifice?: { skillCom2usId: number; pctPerte: number; pctSurPerte: number };
    bonusParEffetCible?: MonsterWideDamageModifiers['bonusParEffetCible'];
    bonusParEffetPropre?: { skillCom2usId: number; pct: number; plafondPct: number };
    conditionsCombat?: ConditionMonstreProfile[];
    combatStats?: CombatStatProfile[];
    critInterdit?: boolean;
  } = {},
  // Bonus conditionnel à bouton (Jin Kazama, Cyborg, Brownie Magician,
  // Astar, Jean, Kyle, Satoru Gojo, Werner, Zenitsu, Qilin Slasher, Panda
  // Warrior, Mi Ying…) — voir `monsterBonusDegatsConditionnel`. `null` =
  // comportement inchangé.
  bonusDegatsConditionnel: BonusDegatsConditionnelProfile | null = null,
  // Zenitsu Agatsuma (Ténèbres)/Qilin Slasher (Ténèbres) — voir
  // `monsterBonusDegatsSelonCr`. Même famille que `bonusDegatsSelonVit`
  // (multiplicatif sur le TOTAL), mais selon le Taux Crit BRUT plutôt que
  // l'écart de VIT. `null` = comportement inchangé.
  bonusDegatsSelonCr: { ratio: number } | null = null,
  // Gideon (« Aegis Shell ») — voir `monsterBonusDegatsSelonDef`. Même
  // famille ENCORE, mais selon TA PROPRE DEF (pas un écart avec la cible).
  // `null` = comportement inchangé.
  bonusDegatsSelonDef: { defMax: number; pctMax: number } | null = null,
  // Brita/Eivor (Eau) — voir `monsterBonusSiAtqSeuil`. Entièrement DÉDUIT
  // (comme `critSiPlusRapide`), aucun bouton. `null` = comportement
  // inchangé.
  bonusSiAtqSeuil: { seuil: number; pct: number } | null = null,
  // Propriété unique de relique du groupe **Conquête** — pourcentage ADDITIF
  // dans le bracket `DMG%`, propagé tel quel au sort actif ET à chaque passif
  // offensif (c'est un bonus de dégâts infligés général, exactement comme les
  // lignes élémentaires d'artéfact qui vivent dans le même bracket). Calculé
  // par `relicExclusive.ts` ; `0` = comportement strictement inchangé.
  reliqueDmgPct = 0,
  // Ce qui ne dépend pas de la paire d'artéfacts, calculé une fois pour toutes
  // les paires d'un build et d'une relique (`MemoCombat`, créé par
  // `evaluerPourRegime`), et ce qui ne dépend que du réglage, une fois pour
  // toute une file (sa `PreparationReglage`) ; ou la seule préparation, pour
  // des notes de candidats qui ne partagent aucun tableau de stats (le
  // classement, `optionsDeClassement`). Absent = tout recalculé ; même
  // résultat, au bit près.
  memo?: MemoCombat | PreparationReglage,
  // Le relevé des coups, pour qui doit suivre la cible coup après coup (le
  // Calculateur de dégâts, par `coupsDuContexte`) : les coups du sort, puis
  // ceux de chaque passif qui compte, chacun déjà porté à sa valeur finale. La
  // somme de leurs dégâts est le total rendu (sans `pvCible` : avec eux, la
  // cible n'a plus les PV que ce calcul lui aurait laissés). Absent = rien
  // n'est relevé.
  //
  // Les parts d'un passif qui ACCOMPAGNE chaque coup du sort (Feng Yan,
  // `coupsDuSortActif`) sont versées après celles du sort, sous le RANG du
  // coup qu'elles accompagnent : elles en font partie (choix par défaut
  // accepté par l'utilisateur, 2026-12-27, sans relevé en jeu ; comptées comme
  // des coups à part, un plafond par coup ou un coup mortel annulé les
  // jugerait seules). ⚠️ Un écart à l'ordre du jeu, sans effet sur le
  // total : le bonus selon l'écart de VIT, quand un ralentissement posé entre
  // les coups le fait varier d'une part à l'autre, est réparti sur tous les
  // coups au même taux.
  releve?: ReleveDesCoups
): number {
  memo?.connaitre(setup, profile);
  const reglage = memo instanceof PreparationReglage ? memo : memo?.reglage;
  const memoStats = memo instanceof MemoCombat ? memo : undefined;
  // Ce que le total lit du seul réglage (`preparerSort`) : préparé une fois
  // avec la préparation, recalculé à chaque appel sans elle.
  const prepare = reglage
    ? reglage.sort(profile, passifs, setup, monsterWide, bonusDegatsStack, bonusDegatsConditionnel)
    : preparerSort(profile, passifs, setup, monsterWide, bonusDegatsStack, bonusDegatsConditionnel);
  const maVit = maVitCombat(stats, setup, element, artefacts.ampliVitPct);
  const ecartVit = maVit - prepare.vitEnnemie;
  const forceCrit = critSiPlusRapide && ecartVit > 0;
  const setupDuSort = prepare.setupSort ?? setup;
  const setupSort = forceCrit ? prepare.setupCritForce ?? { ...setupDuSort, critMode: 'crit' as const } : setupDuSort;
  // Un PASSIF choisi lui-même comme sort (Tempest seul, `passif: true`) n'a pas
  // la place du premier coup du tour : ce cran isole sa contribution, mais il
  // frappe toujours après le S1 ou le S2 qui le déclenche — 411 (« Dgts CRIT
  // 1re attaque ») neutralisé comme pour tout passif, plus bas
  // (valeurs-de-jeu-curees.md : « jamais sur Tempest, même sélectionné seul »).
  // Hors de la boucle des passifs : un objet par appel au
  // plus, et seulement dans ce cas.
  // Puis le contexte d'attaque conjointe du sort choisi, par la porte
  // (`contexteAttaqueConjointe`) : 209/225 hors d'une attaque conjointe, 224
  // pour un S1 appelé par un allié.
  const artefactsSort: ArtifactDamageProfile = artefactsSelonContexteConjoint(
    profile.passif && artefacts.cdPointsPremiereAttaque > 0 ? { ...artefacts, cdPointsPremiereAttaque: 0 } : artefacts,
    prepare.contexteSort
  );
  // ⚠️ Les PV de la cible sont ENCHAÎNÉS du sort actif vers les passifs :
  // ceux-ci frappent après lui, sur une cible déjà entamée. C'est ce qui
  // permet à un bonus « si les PV sont tombés sous X % » (Final Strike) de
  // se déduire tout seul, sans rien demander à l'utilisateur.
  const sort = computeSkillDamageDetail(profile, stats, setupSort, propres, element, undefined, artefactsSort, monsterWide, reliqueDmgPct, memo, releve);
  let total = sort.total;
  // ⚠️ **Part ADDITIONNELLE mise de côté** — elle traverse la chaîne de
  // multiplicateurs ci-dessous sans en subir un seul, et n'est rendue qu'à la
  // fin. Ces modificateurs (Sonia, Momo, Zenitsu, Gideon, Brita, Velaska…)
  // sont des bonus de type DMG%, dont le bucket Additionnel est exclu.
  //
  // **Mesuré en jeu — Momo.** 53 545 PV, ligne « Dgts supp. en prop. des PV »
  // à 2,3 % (cumul des DEUX artéfacts), sans critique, contre un Feng Yan
  // très défensif : ~1 300 par coup sans stack, ~1 700 stack plein (+200 %,
  // donc ×3 sur ce qu'il majore). Si le stack touchait tout, on lirait
  // **3 900**. En le réservant à la part du sort : part du sort ≈ 200,
  // additionnel ≈ 1 100 — le modèle en prédit 1 232.
  //
  // ⚠️ Accumulée AUSSI sur les passifs offensifs : chacun porte sa propre
  // part brute, et elle doit échapper à la même chaîne.
  let totalAdditionnel = sort.additionnel;
  let totalFixeProtege = sort.fixeProtege;
  let pvCiblePct = sort.pvRestantsPct;
  // ⚠️ « Dgts CRIT 1re attaque » (411) vaut pour la PREMIÈRE attaque du tour,
  // pas pour le premier coup de chaque contribution : le sort actif l'a déjà
  // consommée ci-dessus. Sans cette neutralisation, chaque passif offensif se
  // verrait accorder le bonus à son tour — un monstre à trois passifs
  // l'encaisserait quatre fois. Vrai aussi quand le sort n'est calculé que sur
  // la cible secondaire (`cibleDegatsRetenue`) : la première attaque du tour a
  // eu lieu sur la cible visée, aucune contribution ne rouvre ce compteur.
  //
  // ⚠️ Construit UNE fois hors de la boucle : dans la boucle interne de
  // l'optimiseur, un objet par passif et par candidat serait de la pression
  // GC pure. Le reste du profil est partagé tel quel.
  const artefactsPassif: ArtifactDamageProfile =
    artefacts.cdPointsPremiereAttaque > 0 ? { ...artefacts, cdPointsPremiereAttaque: 0 } : artefacts;
  // Une contribution qui suit le sort a son propre contexte conjoint (porte,
  // chemin `'suite-du-sort'`) — `null` pour tout passif : construit une fois,
  // le cas courant ne coûte aucune allocation par passif.
  const artefactsSuiteNonConjointe = artefactsSelonContexteConjoint(artefactsPassif, null);
  // Les passifs qui comptent après ce sort (`passifCompte`), dans l'ordre,
  // avec ce qu'ils lisent du seul réglage (`preparerSort`) : état de la cible
  // après le dernier coup du sort (poses du scénario comprises) pour une
  // contribution qui SUIT le sort, état avant chaque coup pour un passif qui
  // l'accompagne (Feng Yan), contexte conjoint, profil et mode critique.
  for (const pp of prepare.passifs) {
    const p = pp.p;
    // Le seuil se juge sur les PV AVANT que ce passif ne frappe — c'est bien
    // l'état de la cible au moment où le jeu évalue la condition.
    const seuilAtteint = p.bonusPvCible != null && pvCiblePct <= p.bonusPvCible.seuilPct;
    const contextePassif = pp.contexte;
    const artefactsDuPassif =
      contextePassif === null ? artefactsSuiteNonConjointe : artefactsSelonContexteConjoint(artefactsPassif, contextePassif);
    // Les réglages avec son mode critique : construits une fois par la
    // préparation retenue, sinon à chaque appel, comme avant.
    const setupsCritiques = pp.setups?.[forceCrit ? 1 : 0] ?? null;
    // Où commencent, dans le relevé, les coups de ce passif.
    const debutReleve = releve ? releve.coups.length : 0;
    // Au relevé, un passif qui frappe à chaque coup du sort (`coupsDuSortActif`,
    // Feng Yan) y joint ses parts : chacune porte le rang du coup qu'elle
    // accompagne, au lieu de faire un coup de plus après le sort.
    const jointe = releve !== undefined && p.coupsDuSortActif;
    if (jointe) releve.accompagner(0);
    let detail: ReturnType<typeof computeSkillDamageDetail>;
    if (pp.avant) {
      // Feng Yan : chaque instance de Winds and Clouds accompagne le coup
      // actif correspondant. Elle lit donc le Brise DEF/la Marque AVANT ce
      // coup, et non l'état final après les trois coups.
      let totalPassif = 0;
      let additionnelPassif = 0;
      let pvPassif = pvCiblePct;
      for (let i = 0; i < pp.avant.length; i++) {
        if (jointe) releve.accompagner(i);
        const detailCoup = computeSkillDamageDetail(
          pp.profil,
          stats,
          setupsCritiques ? setupsCritiques[i]! : avecModeCritique(pp.avant[i]!, p, forceCrit),
          propres,
          element,
          pvPassif,
          artefactsDuPassif,
          monsterWide,
          reliqueDmgPct,
          memo,
          releve
        );
        totalPassif += detailCoup.total;
        additionnelPassif += detailCoup.additionnel;
        pvPassif = detailCoup.pvRestantsPct;
      }
      detail = {
        total: totalPassif,
        additionnel: additionnelPassif,
        fixeProtege: p.profile.fixed ? totalPassif - additionnelPassif : 0,
        pvRestantsPct: pvPassif,
      };
    } else {
      const setupPassif = setupsCritiques ? setupsCritiques[0]! : avecModeCritique(pp.base!, p, forceCrit);
      detail = computeSkillDamageDetail(pp.profil, stats, setupPassif, propres, element, pvCiblePct, artefactsDuPassif, monsterWide, reliqueDmgPct, memo, releve);
    }
    pvCiblePct = detail.pvRestantsPct;
    if (jointe) {
      releve.accompagner(null);
      // Ce qui suit frappe après le dernier coup du sort : ses PV sont ceux-là.
      if (releve.pvCible) pvCiblePct = releve.pvAvantLeCoup(pvCiblePct);
    }
    let contribution = detail.total;
    // ⚠️ Les majorations propres à CE passif sont elles aussi de type DMG% :
    // on les applique à sa seule part de SORT, jamais à sa part brute. D'où le
    // retrait puis la remise, plutôt qu'un `contribution *= …` global.
    const additionnelPassif = detail.additionnel;
    contribution -= additionnelPassif;
    if (seuilAtteint && p.bonusPvCible) contribution *= 1 + p.bonusPvCible.pct / 100;
    if (p.categorie.type === 'bonus') {
      const actif = pp.bonusActif;
      // ⚠️ `dejaInclus` (Dominic — voir `PassifOffensifCategorie`) : `formule`
      // porte déjà le cas MAJORÉ, donc l'opération s'inverse — décoché, on
      // DIVISE pour retrouver le cas de base, jamais l'inverse.
      if (p.categorie.dejaInclus) {
        if (!actif) contribution /= 1 + p.categorie.pct / 100;
      } else if (actif) {
        contribution *= 1 + p.categorie.pct / 100;
      }
    }
    if (p.profile.fixed) totalFixeProtege += contribution;
    if (releve) {
      // Les majorations propres à ce passif portent ses coups à leur part de
      // sort finale ; sa formule fixe les protège de la chaîne qui suit.
      const partDeSort = detail.total - additionnelPassif;
      const majoration = partDeSort > 0 ? contribution / partDeSort : 1;
      for (let i = debutReleve; i < releve.coups.length; i++) {
        const coup = releve.coups[i]!;
        coup.sort *= majoration;
        coup.fixe = !!p.profile.fixed;
      }
    }
    total += contribution + additionnelPassif;
    totalAdditionnel += additionnelPassif;
  }
  // ⚠️ À partir d'ici, la chaîne de modificateurs ne doit voir QUE la part de
  // sort. On la met de côté et on la rend à la toute fin.
  total -= totalAdditionnel + totalFixeProtege;
  const majorableAvantLaChaine = total;
  // ⚠️ Multiplicatif sur le TOTAL (sort actif + tous les passifs), APRÈS
  // coup — « the damage dealt increases », un modificateur sur l'ensemble de
  // ce que le monstre inflige, pas une contribution à part (contrairement à
  // `bonusPvCible`/`bonus`, propres à UN passif précis).
  if (bonusDegatsSelonVit) {
    // ⚠️ RÉGRESSION CORRIGÉE (trouvée en implémentant Gideon, pas signalée
    // par l'utilisateur) : le plafond doit porter sur L'ÉCART (`ecartMax`,
    // en points de VIT), PAS sur `pctMax` (en points de %) — les deux
    // n'étaient identiques QUE pour Sonia (50/50), jamais vérifié au-delà
    // pour Chun-Li/Leah (150 pts d'écart, 200 % de plafond) : un écart de
    // 200+ points y donnait ~267 % au lieu de rester plafonné à 200 %.
    const facteurVit = (ecart: number) =>
      1 + (Math.min(bonusDegatsSelonVit.ecartMax, Math.max(0, ecart)) * (bonusDegatsSelonVit.pctMax / bonusDegatsSelonVit.ecartMax)) / 100;
    if (sort.partsVit) {
      // Ralentissement posé entre les coups : les parts du sort qui le suivent
      // lisent la VIT adverse baissée, le reste du total celle du réglage.
      const ralenties = sort.partsVit.reduce((s, p) => s + p.part, 0);
      total = (total - ralenties) * facteurVit(ecartVit) +
        sort.partsVit.reduce((s, p) => s + p.part * facteurVit(maVit - p.vit), 0);
    } else total *= facteurVit(ecartVit);
  }
  // Même famille, source différente ENCORE : le Taux Crit BRUT plutôt que
  // l'écart de VIT — même helper `crBrutEffectif` que `computeSkillDamageDetail`,
  // aucune divergence possible entre les deux.
  if (bonusDegatsSelonCr) {
    const crBrut = crBrutEffectif(stats, setup, maVit, monsterWide);
    total *= 1 + (crBrut * bonusDegatsSelonCr.ratio) / 100;
  }
  // Gideon (« Aegis Shell ») — linéaire, plafonné, même forme que
  // `bonusDegatsSelonVit`/`bonusDegatsSelonCr`, source = TA PROPRE DEF.
  if (bonusDegatsSelonDef) {
    const def = defCombat(stats, setup, propres, element, memoStats);
    const pct = Math.min(bonusDegatsSelonDef.defMax, Math.max(0, def)) * (bonusDegatsSelonDef.pctMax / bonusDegatsSelonDef.defMax);
    total *= 1 + pct / 100;
  }
  // Brita/Eivor (Eau) — SEUIL absolu (pas linéaire) : +pct % dès que l'ATQ
  // totale (avec lead, compétence d'invocateur) atteint `seuil`, rien
  // avant. Entièrement déduit.
  if (bonusSiAtqSeuil && atkCombatComplet(stats, setup, propres, element, memoStats) >= bonusSiAtqSeuil.seuil) {
    total *= 1 + bonusSiAtqSeuil.pct / 100;
  }
  // Même famille que `bonusDegatsSelonVit` (multiplicatif sur le TOTAL,
  // après coup) — seule la SOURCE du pourcentage change : saisie par
  // l'utilisateur (`resolvedStackPct`) plutôt que déduite de la VIT.
  // Les trois facteurs suivants ne lisent que le réglage : préparés
  // (`preparerSort`), chacun sur l'expression qu'il remplace.
  if (bonusDegatsStack) total *= prepare.facteurStack;
  // Encore la même famille — seule la source change ENCORE : un bouton
  // (`bonusDegatsConditionnelActif`) plutôt qu'une valeur saisie ou déduite
  // de la VIT, pour une condition que l'app ne peut pas connaître (PV
  // propres, état d'un allié, tour précédent…), hors du sort qu'il exclut.
  if (bonusDegatsConditionnel && prepare.conditionnelActif) {
    total *= 1 + bonusDegatsConditionnel.pct / 100;
  }
  // Velaska (« Price of Pain ») — effet d'ÉQUIPE, encore la même famille :
  // +0,5 % de dégâts par point de % de PV perdu SAISI (l'app ne simule pas
  // les PV du monstre optimisé en combat). Sans effet si `velaskaActif` est
  // faux, ou si `velaskaPvPerduPct` est absent/nul.
  if (setup.velaskaActif) {
    total *= prepare.facteurVelaska;
  }
  if (releve && majorableAvantLaChaine > 0) {
    // La chaîne a porté la part majorable de `majorableAvantLaChaine` à
    // `total` : chaque coup non fixe la suit au même taux.
    const chaine = total / majorableAvantLaChaine;
    for (const coup of releve.coups) if (!coup.fixe) coup.sort *= chaine;
  }
  // La part brute rejoint le total, sans avoir subi un seul de ces facteurs.
  return total + totalAdditionnel + totalFixeProtege;
}

// Les stats PROPRES qu'une condition de combat lit (`conditionCombatActive` :
// seuils sur l'ATQ, la DEF, les PV ou la VIT du lanceur ; `coupsEnPlusActifs` :
// tranches d'ATQ), ajoutées à `keys` sans doublon. Source unique de
// `damageRelevantStats` et de `statsDuLanceurLuesParLaNote`.
function ajouterStatsPropresDesConditions(conditions: readonly ConditionCombatProfile[], keys: StatKey[]): void {
  for (const condition of conditions) {
    if (condition.type === 'atkCibleSousAtkPropre' || condition.type === 'defCibleSousAtkPropre' || condition.type === 'atkParTranche') {
      if (!keys.includes('atk')) keys.push('atk');
    }
    if (condition.type === 'defCibleSousDefPropre' && !keys.includes('def')) keys.push('def');
    if (
      (condition.type === 'pvPropreSous' || condition.type === 'pvCibleSuperieursPvPropre') &&
      !keys.includes('hp')
    ) keys.push('hp');
    if (condition.type === 'vitPropreSuperieure' && !keys.includes('spd')) keys.push('spd');
  }
}

/** Ce que lit `statsDuLanceurLuesParLaNote` : les champs du contexte de « Dégâts réels » que `computeTotalDamage` reçoit. */
export interface ContexteLecteursDegats {
  profile: SkillDamageProfile;
  passifs: PassifOffensifProfile[];
  setup: DamageSetup;
  critSiPlusRapide: boolean;
  bonusDegatsSelonVit: { ecartMax: number; pctMax: number } | null;
  monsterWide: MonsterWideDamageModifiers;
  bonusDegatsSelonCr: { ratio: number } | null;
  bonusDegatsSelonDef: { defMax: number; pctMax: number } | null;
  bonusSiAtqSeuil: { seuil: number; pct: number } | null;
}

/**
 * La TABLE DES LECTEURS de la note de « Dégâts réels » : parmi les PV, l'ATQ
 * et la DEF du lanceur, celles que `computeTotalDamage` lit pour ce contexte,
 * HORS des lignes d'artéfact 218-220 de la paire notée (`statsDesLignesBrutes`,
 * à joindre paire par paire). Une stat absente est INERTE : l'augmenter seule
 * ne change pas la note. La dominance des reliques par classe de paires
 * (`resolutionRapide.ts`) n'y compare pas les reliques.
 *
 * Lecteurs, lus du code : les variables de la formule retenue du sort et des
 * passifs comptés (`VARIABLE_STAT`, composante fixe et séquence de coups
 * comprises dans `variables`), les modificateurs du monstre qui lisent une
 * stat (Martial Arts Specialist, PV propres, Gideon, seuil d'ATQ, stats de
 * combat) et les conditions de combat sur une stat propre — tout ce que
 * `damageRelevantStats` retient —, plus les conditions des passifs comptés et
 * la variable d'un compteur de coefficient (Hammer Punch), que celle-ci ne lit
 * pas. Les effets entre les coups ne lisent aucune stat du lanceur.
 *
 * ⚠️ Repose sur des règles de jeu confirmées par l'utilisateur le 2026-10-27
 * (non relevées en jeu) : seules les lignes 218-220 d'un artéfact lisent ces
 * totaux ; un modificateur du monstre qui lit une stat est écrit dans ses
 * passifs. ⚠️ Un modificateur que le code ne modélise pas n'y est pas
 * (l'équilibrage d'ATQ et de DEF d'Internal Force, Leona ; la conversion des
 * PV en ATQ de Diana) : le modéliser demande d'y ajouter sa stat, ce que
 * `tests/dominance-lecteurs-corpus.test.ts` vérifie sur tout le corpus.
 * Superset sûr : une stat retenue à tort coûte des notes, jamais un résultat.
 */
export function statsDuLanceurLuesParLaNote(ctx: ContexteLecteursDegats): ('hp' | 'atk' | 'def')[] {
  const keys = damageRelevantStats(
    ctx.profile,
    ctx.passifs,
    ctx.setup,
    ctx.critSiPlusRapide,
    ctx.bonusDegatsSelonVit,
    ctx.monsterWide.critRateSelonVit ?? null,
    ctx.monsterWide.bonusEcartDef ?? null,
    ctx.monsterWide.bonusFixeMaxHpPropre != null || ctx.monsterWide.bonusSacrifice != null,
    ctx.bonusDegatsSelonCr,
    ctx.bonusDegatsSelonDef,
    ctx.bonusSiAtqSeuil,
    ctx.monsterWide
  );
  const ajouterVariable = (v: DamageVariable | undefined) => {
    const k = v ? VARIABLE_STAT[v] : undefined;
    if (k && !keys.includes(k)) keys.push(k);
  };
  ajouterVariable(ctx.profile.bonusCoefficientParCompteur?.variable);
  for (const p of ctx.passifs) {
    if (!passifCompte(p, ctx.profile, ctx.setup)) continue;
    ajouterStatsPropresDesConditions(p.profile.conditionsCombat ?? [], keys);
    ajouterVariable(p.profile.bonusCoefficientParCompteur?.variable);
  }
  return (['hp', 'atk', 'def'] as const).filter((k) => keys.includes(k));
}

/**
 * Les stats du build que ce sort — ET les passifs offensifs actuellement
 * retenus — font RÉELLEMENT travailler — ce que la recherche doit privilégier
 * dès le pré-filtrage (voir `OBJECTIVE_RELEVANT_STATS` dans runeBuildOptim.ts).
 *
 * ⚠️ **Source UNIQUE**, appelée à la fois par l'écran et par la relecture
 * d'une recette en ligne de commande (`recipeToSearchParams.ts`) : deux
 * calculs séparés divergeraient en silence, sans que `tsc` puisse le voir.
 *
 * ⚠️ **Le Taux Crit n'y figure jamais** (sauf Zenitsu/Qilin Slasher, voir
 * `bonusDegatsSelonCr`) — même raison que l'objectif « Dégâts » : il est
 * plafonné à 100 % en jeu, et ni « Critique » ni « Non critique » ne le
 * lisent dans le terme Crit (l'ancien mode « Moyenne », le seul qui le
 * lisait, est supprimé) ; donc
 * c'est une CONDITION à atteindre (via un minimum posé), pas une cible à
 * maximiser indéfiniment. L'y mettre pousserait la rétention à garder des
 * demi-builds pour un potentiel de crit qui ne sert plus à rien.
 *
 * ⚠️ **`passifs`/`setup` optionnels** : `damageRelevantStats(profile)` seul
 * reste valide (comportement strictement inchangé) pour tout appelant qui
 * n'a pas encore ces deux valeurs sous la main.
 *
 * ⚠️ **Les ARTÉFACTS n'entrent volontairement PAS ici**, alors qu'ils
 * ajoutent bel et bien des dégâts proportionnels aux PV/DEF/VIT (codes
 * 218-221, voir `ArtifactDamageProfile`). Un artéfact **amplifie** un build,
 * il n'en déplace pas la cible : un Lushen qui cherche des dégâts vise
 * toujours ATQ et Dgts CRIT, qu'il porte ou non une ligne proportionnelle à
 * la DEF. Ces lignes RÉCOLTENT les stats que le build possède déjà, elles ne
 * justifient jamais d'en chercher d'autres — tranché avec l'utilisateur, voir
 * docs/02-app/degats-reels/.
 *
 * Les y mettre ferait travailler la rétention (`retentionKeys`,
 * runeBuildOptim.ts) sur des stats hors-sujet, et sortirait des builds que
 * personne ne veut.
 */
export function damageRelevantStats(
  profile: SkillDamageProfile | null,
  passifs: PassifOffensifProfile[] = [],
  setup: DamageSetup = DEFAULT_DAMAGE_SETUP,
  // Modificateurs monstre-wide qui font travailler la VIT même quand AUCUN
  // sort/passif compté n'en lit une variable — Sonia (`Evasion`) n'a par
  // exemple aucun sort dont la formule dépend de la VIT, mais son bonus de
  // dégâts continu en dépend quand même. Voir `computeTotalDamage`.
  critSiPlusRapide = false,
  bonusDegatsSelonVit: { ecartMax: number; pctMax: number } | null = null,
  // Ciri (Feu)/MOS (Feu)/Reyka — voir `monsterCritRateSelonVit`. Même
  // raison que les deux précédents : le Taux Crit dépend de la VIT même si
  // aucun sort/passif compté n'en lit une variable.
  critRateSelonVit: { ptsParVit: number } | null = null,
  // Martial Arts Specialist (Sin) — voir `monsterBonusEcartDef`. Fait
  // travailler la DEF même pour un sort dont la formule ne la lit pas
  // (Roundhouse Kick, `3.9*{ATK}` seul) : le bonus, lui, en dépend.
  bonusEcartDef: { coeff: number } | null = null,
  // Sickle Blade/Sand Blade/Calculated Sacrifice — voir
  // `monsterBonusFixeMaxHpPropre`/`monsterBonusSacrifice`. Même raison,
  // pour les PV MAX propres.
  bonusHpPropre = false,
  // Zenitsu Agatsuma (Ténèbres)/Qilin Slasher (Ténèbres) — voir
  // `monsterBonusDegatsSelonCr`. ⚠️ SEUL cas de ce fichier où le Taux Crit
  // devient une stat à privilégier : partout ailleurs il est plafonné à
  // 100 % en jeu (une CONDITION, pas une cible à maximiser), mais ce
  // passif-ci en fait directement une source de dégâts.
  bonusDegatsSelonCr: { ratio: number } | null = null,
  // Gideon (« Aegis Shell ») — voir `monsterBonusDegatsSelonDef`. Fait
  // travailler la DEF même pour un sort qui ne la lit pas.
  bonusDegatsSelonDef: { defMax: number; pctMax: number } | null = null,
  // Brita/Eivor (Eau) — voir `monsterBonusSiAtqSeuil`. Fait travailler
  // l'ATQ même pour un sort qui ne la lit pas directement (rare : la
  // plupart des sorts en dépendent déjà, mais un sort à `{DEF}` seul ne la
  // privilégierait pas sinon).
  bonusSiAtqSeuil: { seuil: number; pct: number } | null = null,
  monsterWide: MonsterWideDamageModifiers = {}
): StatKey[] {
  // Sans sort résolu (fiche absente, sort non pris en charge), on retombe sur
  // ATQ + Dgts Crit (même repli que l'ancien objectif « Dégâts », retiré —
  // reste la meilleure approximation générique quand aucun sort n'est
  // calculable) — le cas de très loin le plus fréquent.
  if (!profile) return ['atk', 'cd'];
  const keys: StatKey[] = [];
  const ajouter = (variables: DamageVariable[]) => {
    for (const v of variables) {
      const k = VARIABLE_STAT[v];
      if (k && !keys.includes(k)) keys.push(k);
    }
  };
  ajouter(profile.variables);
  // Les dégâts fixes ne critent pas : les Dgts Crit n'y changent rien —
  // mais si UN SEUL des composants comptés (sort ou passif actif) peut
  // criter, les Dgts Crit restent pertinents pour le TOTAL.
  let peutCriter = !profile.fixed;
  const critGarantiParSort = profile.critiqueGaranti === true;
  // ⚠️ Un passif `'toujours'` critique QUOI QU'IL ARRIVE : `computeTotalDamage`
  // lui impose `critMode: 'crit'` pour sa propre contribution, sans regarder le
  // mode choisi. Il faut le savoir plus bas, pour ne pas lui retirer les Dgts
  // Crit en mode « Non critique ».
  let critGarantiParPassif = false;
  for (const p of passifs) {
    if (!passifCompte(p, profile, setup)) continue;
    ajouter(p.profile.variables);
    // `'toujours'` compte AUSSI : ce composant critique à coup sûr, donc les
    // Dgts Crit pèsent sur lui plus encore que sur un sort ordinaire.
    if (!p.profile.fixed && p.critique !== 'jamais') peutCriter = true;
    if (!p.profile.fixed && p.critique === 'toujours') critGarantiParPassif = true;
  }
  if (critSiPlusRapide || bonusDegatsSelonVit || critRateSelonVit) {
    if (!keys.includes('spd')) keys.push('spd');
  }
  if (bonusEcartDef && !keys.includes('def')) keys.push('def');
  if (bonusHpPropre && !keys.includes('hp')) keys.push('hp');
  // Start of Pain (Kiki) : des dégâts bruts proportionnels à SES PV max, lus
  // dès qu'un effet nocif est compté — pour tout sort qui porte la règle.
  if (profile.brutParEffetCible?.base === 'pvMaxPropre' && !keys.includes('hp')) keys.push('hp');
  if (bonusDegatsSelonCr && !keys.includes('cr')) keys.push('cr');
  if (bonusDegatsSelonDef && !keys.includes('def')) keys.push('def');
  if (bonusSiAtqSeuil && !keys.includes('atk')) keys.push('atk');
  for (const p of monsterWide.combatStats ?? []) {
    if ((p.atkPct || p.atkBasePct || p.atkFlat) && !keys.includes('atk')) keys.push('atk');
    if (p.atkDepuisSpd) {
      if (!keys.includes('atk')) keys.push('atk');
      if (!keys.includes('spd')) keys.push('spd');
    }
    if (p.defPct && !keys.includes('def')) keys.push('def');
    if (p.hpBasePct && !keys.includes('hp')) keys.push('hp');
    // `spdBasePct` à parité avec `atkBasePct` ci-dessus : sans lui, la VIT
    // sortait des stats pertinentes de Mei Hou Wang.
    if ((p.spdPct || p.spdFlat || p.spdBasePct) && !keys.includes('spd')) keys.push('spd');
  }
  const toutesConditions = [
    ...(profile.conditionsCombat ?? []),
    ...(monsterWide.conditionsCombat ?? []).map((p) => p.condition),
  ];
  ajouterStatsPropresDesConditions(toutesConditions, keys);
  // Le critique forcé change la donne — mais SEULEMENT lui : le bonus continu
  // de Sonia multiplie le total quel que soit son mode de critique, il ne le
  // FORCE pas.
  const critGarantiParConditionPotentielle = toutesConditions.some((condition) => condition.critiqueGaranti === true);
  const critGarantiParCondition =
    conditionForceCrit(profile.conditionsCombat, setup, profile.skillCom2usId, null, setup.enemyHpPct) ||
    (profile.bonusParEffetCible?.critiqueGarantiSiPresent === true &&
      countEffetsCiblePourProfile(profile, setup) > 0) ||
    (profile.bonusStackPropre?.critiqueGarantiAuMax === true &&
      (setup.stackPersonnalise?.[profile.skillCom2usId] ?? 0) >= profile.bonusStackPropre.triggerMax) ||
    (monsterWide.bonusParEffetCible?.critiqueGarantiSiPresent === true &&
      countEffetsCiblePourMonstre(monsterWide.bonusParEffetCible, setup) > 0) ||
    (monsterWide.conditionsCombat ?? []).some((p) =>
      conditionForceCrit([p.condition], setup, p.skillCom2usId, null, setup.enemyHpPct)
    );
  if (critSiPlusRapide || critGarantiParCondition || critGarantiParConditionPotentielle) peutCriter = true;
  // ⚠️ **BUG CORRIGÉ** (revue de code externe, perf) : le mode « Non
  // critique » (`setup.critMode === 'normal'`) annule TOUJOURS la part
  // critique dans `computeSkillDamageDetail` (`partCrit` vaut 0, quel que
  // soit `profile.fixed` — voir sa définition) — SAUF `critSiPlusRapide`,
  // qui force un critique garanti et passe outre ce mode (voir
  // `computeTotalDamage`, `forceCrit`). Sans cette garde, Dégâts Crit
  // restait retenu au pré-filtrage même en « Non critique », où il ne pèse
  // pourtant sur AUCUN dégât — gaspillant du budget de rétention sur des
  // runes bonnes en Dgts Crit au détriment de stats qui comptent réellement
  // pour ce mode.
  //
  // ⚠️⚠️ **DEUX exceptions, pas une.** `critSiPlusRapide` force un critique
  // garanti — mais un passif `critique: 'toujours'` aussi (Hidden Gun,
  // Meticulous Attack) : `computeTotalDamage` lui impose `critMode: 'crit'`
  // pour sa propre contribution, quel que soit le mode choisi. N'excepter que
  // le premier retirait les Dgts Crit à un monstre dont un composant crit
  // pourtant à coup sûr — le remède devenait pire que le mal qu'il corrige.
  if (
    setup.critMode === 'normal' &&
    !critGarantiParSort &&
    !critSiPlusRapide &&
    !critGarantiParPassif &&
    !critGarantiParCondition &&
    !critGarantiParConditionPotentielle
  ) peutCriter = false;
  if (monsterWide.critInterdit) peutCriter = false;
  if (peutCriter) keys.push('cd');
  return keys;
}
