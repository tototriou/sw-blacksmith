// Le combat d'un donjon, simulé tour par tour : vague après vague, les barres
// d'attaque montent, un monstre joue, son sort entame les ennemis.
//
// Rien du calcul des dégâts ni de la barre d'attaque n'est réécrit ici :
// - un coup vaut ce que le Calculateur de dégâts en dit (`coupsDuCombattant`,
//   `reglageContreLeDefenseur`, `encaisser`, calculateurDegats.ts) : chaque
//   coup est calculé sur les PV que la cible a vraiment avant lui, passif de
//   réduction de la cible jugé à ce moment ;
// - une barre monte de 7 % de la vitesse par tick et un seul monstre joue par
//   tick, comme au speed tuning (`atbParTick`, départage de `simuler`,
//   speedTune.ts).
//
// ⚠️ **Ce que la simulation ne fait pas** (docs/02-app/optimizer-donjon/,
// « Limites ») : les sorts des ennemis. Leur barre monte et leur tour est
// relevé, pour dire qui joue avant qui, mais il ne porte rien. L'équipe reste
// donc à 100 % de PV et sans effet nocif : un tour d'ennemi relevé avant la
// fin d'une vague est un risque que le résultat ne chiffre pas.
//
// ⚠️ Les règles de combat ci-dessous sont DONNÉES PAR L'UTILISATEUR
// (2026-12-27) ou tirées de son récit, sans relevé en jeu : recharges qui
// baissent d'un tour à chaque vague, effets bénéfiques et nocifs remis à zéro
// à chaque vague, « IA parfaite » d'une Pierrette à 100 % de PV et de tout
// monstre quand un ennemi est à 30 % de PV ou moins, sort tiré à parts égales
// sinon, cible tirée selon l'avantage d'élément, mini-boss ou boss visé par
// toute l'équipe tant que le joueur ne désigne pas une autre cible. Deux
// hypothèses s'y ajoutent, jamais confirmées : barres remises à zéro à chaque
// vague, vague finie à la mort de son mini-boss ou de son boss.
import {
  attaquantAuCombat,
  combattantDeLaSaisie,
  coupsDuCombattant,
  encaisser,
  reglageContreLeDefenseur,
  VARIANCE_DEGATS_PCT,
  type Combattant,
  type DefenseOpposee,
} from '../calculateurDegats';
import { contexteDegatsSansArtefacts, type CoupPorte, type ModificateursDuMonstre } from '../contexteDegats';
import {
  ARTIFACT_DAMAGE_NEUTRE,
  artifactDamageProfile,
  maVitCombat,
  statsDebutCombat,
  tauxCritAuCombat,
  type DamageSetup,
  type StatsDeCombat,
} from '../damage';
import type { DetailMonstre } from '../monsterSkills';
import {
  critiqueInterditPar,
  passifDeReductionRetenu,
  reductionsDuMonstre,
  type HausseSubie,
  type PassifDeProtection,
  type PassifDeReduction,
  type SituationDuCoup,
} from '../reductionsSubies';
import type { RealDamageContext } from '../runeBuildOptim';
import { atbParTick } from '../speedTune';
import { RALENTI_SPD_JEU } from '../speedTuneKit';
import type { ElementKey } from '../../types';
import type { Donjon, EnnemiDonjon } from './donjons';
import type { EffetNocif, KitDuCombat, SortDuCombat } from './kit';

/** Un monstre de l'équipe, prêt pour le combat. */
export interface AllieDuCombat {
  /** Identifiant stable dans l'équipe : il nomme l'allié dans les décisions et les objectifs. */
  id: string;
  element: ElementKey | null;
  /** Son build : stats, sets d'aura, artéfacts, relique. */
  combattant: Combattant;
  modificateurs: ModificateursDuMonstre;
  kit: KitDuCombat;
  /**
   * Le réglage de dégâts commun à tous ses sorts : lead de l'équipe,
   * compétences d'invocateur, sets d'aura que portent ses alliés. La cible et
   * les effets du combat y sont écrits à chaque coup.
   */
  reglage: DamageSetup;
}

/** Un ennemi et ce que sa fiche de compétences oppose aux dégâts. */
export interface EnnemiDuCombat extends EnnemiDonjon {
  passifsDeReduction: readonly PassifDeReduction[];
  protections: readonly PassifDeProtection[];
  hausses: readonly HausseSubie[];
}

/** Les ennemis d'un donjon, vague par vague, avec leurs passifs lus dans leur fiche (`details`, par `com2usId`). */
export function ennemisDuCombat(
  donjon: Donjon,
  details: ReadonlyMap<number, DetailMonstre | null>
): EnnemiDuCombat[][] {
  return donjon.vagues.map((vague) =>
    vague.ennemis.map((e) => {
      const r = reductionsDuMonstre(e.com2usId != null ? (details.get(e.com2usId) ?? null) : null);
      return { ...e, passifsDeReduction: r.passifs, protections: r.protections, hausses: r.hausses };
    })
  );
}

/** Ce que le joueur impose à un tour. Tout champ absent laisse l'IA décider. */
export interface DecisionTour {
  /** L'emplacement du sort lancé. En recharge à ce tour, il est ignoré. */
  sort?: number;
  /** L'indice de l'ennemi visé dans la vague : il passe avant la cible de l'équipe. Mort, il est ignoré. */
  cible?: number;
  /** Scénario figé : les effets nocifs du tour passent (`true`) ou sont ratés (`false`, le défaut). */
  effetsPoses?: boolean;
}

/** La clé d'un tour : la vague (à partir de 0), l'allié, son n-ième tour dans la vague (à partir de 1). */
export const cleDuTour = (vague: number, allie: string, tour: number): string => `${vague}:${allie}:${tour}`;

export interface EntreeCombat {
  /** L'équipe, dans l'ordre de ses places : à barre et vitesse égales, la première place joue avant. */
  allies: readonly AllieDuCombat[];
  /** Les ennemis de chaque vague (`ennemisDuCombat`). */
  vagues: readonly (readonly EnnemiDuCombat[])[];
  /** Par vague, l'indice de l'ennemi dont la mort finit la vague (mini-boss, boss) ; `null` sans lui. */
  cibles: readonly (number | null)[];
  /**
   * Par vague, l'ennemi que toute l'équipe vise avec ses sorts à une cible :
   * le réglage du joueur. `null` : l'IA choisit. Absent : l'ennemi de
   * `cibles`, le défaut du jeu face à un mini-boss ou à un boss.
   */
  visees?: readonly (number | null)[];
  decisions?: Readonly<Record<string, DecisionTour>>;
  /**
   * Une vitesse de combat imposée à chaque allié (dans l'ordre de `allies`,
   * `null` : celle de son build). Sert à essayer un jeu de vitesses avant de
   * chercher les builds qui le tiennent (vitesses.ts) ; jamais pour un verdict.
   */
  vitesses?: readonly (number | null)[];
}

/** Pourquoi ce sort est parti. */
export type RaisonDuSort = 'impose' | 'pleinsPv' | 'ennemiFaible' | 'tirage' | 'plusHaut' | 'seul';

export interface CibleTouchee {
  ennemi: number;
  /** Les dégâts du sort, sans les rogner aux PV qui restaient. */
  degats: number;
  /** Ce que la cible portait quand le sort est parti. */
  defBreak: boolean;
  marque: boolean;
  ralenti: boolean;
  pvAvant: number;
  pvApres: number;
  coups: number;
  critiques: number;
  tue: boolean;
}

export interface EffetTente {
  effet: EffetNocif | 'barre';
  ennemi: number;
  pose: boolean;
}

export interface TourAllie {
  camp: 'allie';
  vague: number;
  tick: number;
  allie: string;
  /** Son n-ième tour dans la vague. */
  tour: number;
  /** L'emplacement du sort lancé ; `null` quand il n'a aucun sort lançable. */
  sort: number | null;
  raison: RaisonDuSort;
  /** Le buff d'ATQ était actif sur lui. */
  buffAtq: boolean;
  buffVit: boolean;
  cibles: CibleTouchee[];
  effets: EffetTente[];
  /** Ce tour lui a été rendu par son sort précédent, sans qu'un tick passe. */
  rendu: boolean;
}

export interface TourEnnemi {
  camp: 'ennemi';
  vague: number;
  tick: number;
  ennemi: number;
  /** Il passe son tour (étourdi, gelé, endormi) : ce tour ne compte pas parmi ceux des ennemis. */
  neutralise: boolean;
}

export type TourJoue = TourAllie | TourEnnemi;

export interface ResteApresTour {
  allie: string;
  tour: number;
  /** La part des PV à abattre qui reste après ce tour, de 0 (vague finie) à 1. */
  reste: number;
  /**
   * La marge de kill après ce tour : pour chaque ennemi à abattre, les dégâts
   * reçus jusque-là (non rognés) rapportés à ses PV ; la plus faible des
   * marges. 1 ou plus : tous sont morts.
   */
  marge: number;
}

/** Un tour d'ennemi joué dans une vague. */
export interface TourEnnemiJoue {
  ennemi: number;
  /** Le nombre de tours d'alliés déjà joués dans la vague : `IssueVague.restes[apres - 1]` est l'état qu'il a trouvé. */
  apres: number;
}

export interface IssueVague {
  /** Tous ses ennemis sont morts, ou sa cible d'office l'est. */
  finie: boolean;
  /** Les tours d'ennemis joués avant la fin de la vague, dans l'ordre (tours passés exclus). */
  ennemisAyantJoue: TourEnnemiJoue[];
  /** L'état de la vague après chaque tour d'allié, dans l'ordre des tours. */
  restes: ResteApresTour[];
}

export interface IssueCombat {
  /** Une issue par vague commencée : le combat s'arrête à la première vague non finie. */
  vagues: IssueVague[];
  /** Le déroulé, tour par tour ; vide quand il n'est pas demandé. */
  tours: TourJoue[];
}

/**
 * Le hasard du combat : à chaque aléa, le combat demande une issue parmi
 * plusieurs, chacune avec sa probabilité (leur somme vaut 1). Sans hasard, le
 * scénario est figé. Deux hasards existent : celui qui tire (`hasardTire`), et
 * celui qui déroule toutes les issues l'une après l'autre pour en calculer la
 * probabilité (`enumererIssues`, scenario.ts).
 *
 * Le combat ne demande que les aléas qui changent quelque chose : ni celui
 * dont l'issue est certaine, ni l'effet nocif tenté sur un mort. Les coups
 * critiques d'un sort sur une cible sont demandés en une fois, entre les
 * seules issues qui diffèrent (`issuesDesCritiques`) : un sort qui tue de
 * toute façon n'en a qu'une. Le nombre d'issues à dérouler en dépend.
 */
export interface Hasard {
  /** L'indice de l'issue retenue, de 0 à `poids.length − 1`. */
  choisir(poids: readonly number[]): number;
}

/** Un générateur déterministe (mulberry32) : la même graine redonne le même combat. */
export function generateur(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Le hasard qui tire : la même graine redonne le même combat. */
export function hasardTire(graine: number): Hasard {
  const suivant = generateur(graine);
  return {
    choisir(poids) {
      let u = suivant();
      for (let i = 0; i < poids.length; i++) {
        u -= poids[i];
        if (u < 0) return i;
      }
      return poids.length - 1;
    },
  };
}

const PARTS_EGALES = new Map<number, readonly number[]>();
/** `n` issues de même probabilité. */
function partsEgales(n: number): readonly number[] {
  let parts = PARTS_EGALES.get(n);
  if (!parts) {
    parts = Array.from({ length: n }, () => 1 / n);
    PARTS_EGALES.set(n, parts);
  }
  return parts;
}

/** Un ennemi à ce seuil de PV ou en dessous rend l'IA « parfaite » pour les monstres qui jouent ensuite, en %. */
export const SEUIL_IA_PARFAITE_PCT = 30;
/** La résistance ne descend jamais sous cette chance de repousser un effet nocif, en %. */
export const RESISTANCE_MIN_PCT = 15;
/** Garde-fou : une vague qui dure plus longtemps est dite non finie. */
export const TICKS_MAX_PAR_VAGUE = 150;

// Cycle des avantages d'élément : le feu bat le vent, le vent bat l'eau, l'eau
// bat le feu ; la lumière et les ténèbres se battent l'une l'autre.
const BAT: Readonly<Partial<Record<ElementKey, ElementKey>>> = { fire: 'wind', wind: 'water', water: 'fire', light: 'dark', dark: 'light' };

/** 1 : l'attaquant a l'avantage d'élément sur la cible ; −1 : le désavantage ; 0 sinon. */
export function avantageElementaire(attaquant: ElementKey | null, cible: ElementKey | null): -1 | 0 | 1 {
  if (!attaquant || !cible) return 0;
  if (BAT[attaquant] === cible) return 1;
  if (BAT[cible] === attaquant) return -1;
  return 0;
}

/** La chance qu'un effet nocif passe, de 0 à 1 : le taux du sort, puis la résistance de la cible. */
export function chanceDePose(taux: number, resistance: number, precision: number): number {
  const resiste = Math.max(RESISTANCE_MIN_PCT, resistance - precision);
  return (Math.min(100, Math.max(0, taux)) / 100) * (1 - Math.min(100, resiste) / 100);
}

/** Ce que le combat pose sur un coup : les effets du lanceur et de la cible à cet instant. */
export interface EtatDuCoup {
  buffAtq: boolean;
  buffVit: boolean;
  defBreak: boolean;
  marque: boolean;
  ralenti: boolean;
  /** Les PV de la cible quand le sort part, en % de son maximum. */
  pvPct: number;
}

/** L'amplification des baisses posées sur les ennemis qu'apporte l'équipe (la plus forte), `null` sans elle. */
export function amplificationDeLEquipe(allies: readonly AllieDuCombat[]): { pct: number; pctBoss: number } | null {
  return allies.reduce<{ pct: number; pctBoss: number } | null>((max, a) => {
    const p = a.kit.passifs.amplifieBaisses;
    return p && (!max || p.pct > max.pct) ? p : max;
  }, null);
}

/** La vitesse d'un ennemi, ralenti ou non. */
export function vitesseDeLEnnemi(ennemi: EnnemiDonjon, ralenti: boolean, amplifie: { pct: number; pctBoss: number } | null): number {
  if (!ralenti) return ennemi.vit;
  const ampli = amplifie ? (ennemi.role === 'boss' ? amplifie.pctBoss : amplifie.pct) : 0;
  return (ennemi.vit * (100 - (RALENTI_SPD_JEU * (100 + ampli)) / 100)) / 100;
}

/** L'ennemi sous sa forme de défenseur : seul son élément est lu par le réglage du coup. */
function defenseurDe(e: EnnemiDonjon): Combattant {
  return combattantDeLaSaisie(
    { hp: e.pv, atk: e.atq, def: e.def, spd: e.vit, cr: e.tc, cd: 50, res: e.res, acc: e.pre },
    e.element,
    { bonus: {} }
  );
}

/**
 * Le réglage de dégâts d'un sort de l'allié sur cet ennemi, à cet instant du
 * combat. Le seul producteur : la simulation frappe avec lui, et la recherche
 * le donne au moteur de l'Optimizer pour noter le même coup.
 *
 * Les stats de l'ennemi sont celles du donjon, déjà au combat : rien ne s'y
 * ajoute (ni compétences d'invocateur, ni lead). `passifPct` est la part de
 * son passif de réduction à cet instant (`passifOppose`).
 *
 * Le facteur d'un passif sur un coup critique reçu n'y est pas écrit : il
 * dépend du coup, `encaisser` le pose (`facteurCritiqueOppose`).
 */
export function reglageDuCoup(
  allie: AllieDuCombat,
  sort: SortDuCombat,
  ennemi: EnnemiDuCombat,
  etat: EtatDuCoup,
  amplifie: { pct: number; pctBoss: number } | null,
  critique: boolean,
  passifPct: number
): DamageSetup {
  const reglage: DamageSetup = {
    ...allie.reglage,
    skillCom2usId: sort.com2usId,
    atkBuff: etat.buffAtq,
    spdBuff: etat.buffVit,
    defBreak: etat.defBreak,
    brand: etat.marque,
    deborahActif: amplifie !== null,
    cibleBoss: ennemi.role === 'boss',
  };
  const hausses = sort.sansPassifsEnnemis ? [] : ennemi.hausses;
  const oppose: DefenseOpposee = {
    artefactsPct: 0,
    tenacitePct: 0,
    passifPct,
    passif: null,
    parLAllie: false,
    reductionPct: passifPct,
    critRecuPct: ennemi.reductionDc,
    haussePct: hausses.reduce((t, h) => t + h.pct, 0),
    hausses,
    facteurRenvoi: 1,
    facteurCritique: facteurCritiqueOppose(ennemi, sort),
    passifCritique: null,
  };
  return reglageContreLeDefenseur(reglage, defenseurDe(ennemi), ennemiAuCombat(ennemi, etat.ralenti, amplifie), etat.pvPct, oppose, critique);
}

const AUCUNE_PROTECTION: readonly PassifDeProtection[] = [];

/** Les protections que l'ennemi oppose à ce sort : aucune si son attaque n'active pas les passifs des ennemis. */
export function protectionsOpposees(ennemi: EnnemiDuCombat, sort: SortDuCombat): readonly PassifDeProtection[] {
  return sort.sansPassifsEnnemis ? AUCUNE_PROTECTION : ennemi.protections;
}

/** Le facteur que l'ennemi pose sur un coup critique qu'il reçoit de ce sort ; 1 sans passif qui le réduit. */
export function facteurCritiqueOppose(ennemi: EnnemiDuCombat, sort: SortDuCombat): number {
  return protectionsOpposees(ennemi, sort).reduce((f, p) => (p.protection.genre === 'critiqueReduit' ? Math.min(f, p.protection.facteur) : f), 1);
}

/** Les stats de l'ennemi au combat : celles du donjon, sa vitesse ralentie ou non. */
function ennemiAuCombat(ennemi: EnnemiDonjon, ralenti: boolean, amplifie: { pct: number; pctBoss: number } | null): StatsDeCombat {
  return { hp: ennemi.pv, atk: ennemi.atq, def: ennemi.def, spd: vitesseDeLEnnemi(ennemi, ralenti, amplifie) };
}

/**
 * La réduction que le passif de l'ennemi oppose à ce sort, à ce niveau de PV,
 * en % ; 0 si l'attaque du sort n'active pas les passifs des ennemis.
 *
 * Un passif qui compare les stats de combat de l'attaquant aux siennes ne joue
 * pas ici : aucun ennemi des donjons connus n'en porte.
 */
export function passifOppose(ennemi: EnnemiDuCombat, sort: SortDuCombat, elementAttaquant: ElementKey | null, pvPct: number): number {
  if (sort.sansPassifsEnnemis) return 0;
  const situation: SituationDuCoup = { elementAttaquant, pvRestantsPct: pvPct };
  return passifDeReductionRetenu(ennemi.passifsDeReduction, situation)?.pct ?? 0;
}

/** Un allié et ce qui se lit une fois sur son build. */
export interface AlliePret {
  source: AllieDuCombat;
  place: number;
  vit: number;
  vitBuffee: number;
  tauxCrit: number;
  precision: number;
  contextes: Map<number, Omit<RealDamageContext, 'artefacts'>>;
}

interface EtatAllie {
  pret: AlliePret;
  barre: number;
  /** Tours de recharge restants de chaque sort, dans l'ordre de `kit.sorts`. */
  recharges: number[];
  buffAtq: number;
  buffVit: number;
  /** Ses tours joués dans la vague en cours. */
  tours: number;
}

interface EtatEnnemi {
  source: EnnemiDuCombat;
  indice: number;
  pv: number;
  /** Les dégâts reçus depuis le début de la vague, non rognés à ses PV. */
  recus: number;
  barre: number;
  durees: Record<EffetNocif, number>;
}

const ECART = VARIANCE_DEGATS_PCT / 100;

function preparer(allie: AllieDuCombat, place: number, imposee: number | null = null): AlliePret {
  const c = allie.combattant;
  const artefacts = c.artefacts.length ? artifactDamageProfile(c.artefacts) : ARTIFACT_DAMAGE_NEUTRE;
  const sansBuff = { ...allie.reglage, spdBuff: false };
  const vit = maVitCombat(c.stats, sansBuff, allie.element, artefacts.ampliVitPct);
  const vitBuffee = maVitCombat(c.stats, { ...sansBuff, spdBuff: true }, allie.element, artefacts.ampliVitPct);
  return {
    source: allie,
    place,
    vit: imposee ?? vit,
    // Sous une vitesse imposée, le buff garde la part qu'il ajoute au build.
    vitBuffee: imposee === null ? vitBuffee : imposee * (vit > 0 ? vitBuffee / vit : 1),
    tauxCrit: tauxCritAuCombat(c.stats, sansBuff, allie.element, allie.modificateurs.monsterWide),
    precision: statsDebutCombat(c.stats, sansBuff, c.propres, allie.element).acc,
    contextes: new Map(),
  };
}

/** La vitesse de combat d'un allié, sans buff : celle qui fait monter sa barre. */
export function vitesseDeCombat(allie: AllieDuCombat): number {
  return preparer(allie, 0).vit;
}

/** Un combat prêt à être joué : ce qui ne dépend que de l'équipe et des ennemis, gardé d'une vague et d'un combat à l'autre. */
export interface CombatPrepare {
  entree: EntreeCombat;
  prets: readonly AlliePret[];
  amplifie: { pct: number; pctBoss: number } | null;
  /** Les coups d'un sort ne dépendent que de ce que porte la clé (`coupsDuSort`). */
  memoire: Map<string, readonly CoupPorte[]>;
  /** Les issues des coups critiques d'un sort sur une cible, par la même clé et les PV de la cible. */
  critiques: Map<string, readonly IssueDesCritiques[]>;
}

/** Une issue des coups critiques d'un sort sur une cible : toutes les répartitions qui laissent les mêmes PV. */
interface IssueDesCritiques {
  /** La probabilité de l'issue, de 0 à 1. */
  p: number;
  /** La répartition qui la représente : parmi celles qui tuent, celle qui fait le moins de dégâts. */
  critiques: boolean[];
  degats: number;
}

/** Au-delà de ce nombre de coups, les répartitions (2 puissance n) ne sont plus regroupées : chaque coup est demandé au hasard. */
const COUPS_REGROUPES_MAX = 10;

/**
 * Au-delà de ce nombre de passes gardées, la mémoire des coups est vidée :
 * sous un tirage, chaque combat creuse ses cibles autrement et la clé d'une
 * passe porte ces PV. Une passe oubliée est recalculée, à l'identique.
 */
const PASSES_GARDEES_MAX = 20_000;

const COUP_NUL: CoupPorte = { degats: 0, critique: false, skillCom2usId: null };

export function preparerCombat(entree: EntreeCombat): CombatPrepare {
  return {
    entree,
    prets: entree.allies.map((a, place) => preparer(a, place, entree.vitesses?.[place] ?? null)),
    amplifie: amplificationDeLEquipe(entree.allies),
    memoire: new Map(),
    critiques: new Map(),
  };
}

/** Les recharges de l'équipe à l'entrée du donjon, par allié et dans l'ordre de `kit.sorts` : tout est prêt. */
export function rechargesAuDepart(combat: CombatPrepare): number[][] {
  return combat.entree.allies.map((a) => a.kit.sorts.map(() => 0));
}

/** Une nouvelle vague rend un tour de recharge à chaque sort. */
export function rechargesDeNouvelleVague(recharges: readonly (readonly number[])[]): number[][] {
  return recharges.map((r) => r.map((t) => Math.max(0, t - 1)));
}

export interface VagueJouee {
  issue: IssueVague;
  /** Le déroulé de la vague ; vide quand il n'est pas demandé. */
  tours: TourJoue[];
  /** Les recharges de l'équipe à la fin de la vague. */
  recharges: number[][];
}

/**
 * Une vague, jouée depuis ces recharges. Rien d'autre ne passe d'une vague à
 * la suivante : les barres repartent de zéro et les effets, bénéfiques comme
 * nocifs, tombent.
 *
 * Sans `hasard`, le scénario est figé et rien n'est tiré : le sort disponible
 * le plus haut, la première cible de plus haute priorité, un effet nocif raté
 * sauf décision contraire, un coup critique à 100 % de taux crit seulement.
 * Avec un hasard, le sort, la cible, la pose des effets et chaque coup
 * critique en viennent. Le jet de dégâts n'est jamais tiré : chaque coup vaut
 * son jet le plus bas, pour qu'un ennemi compté mort le soit à coup sûr.
 *
 * `arret` : appelé après chaque tour tant que la vague n'est pas finie ;
 * `true` l'arrête là (son objectif est déjà perdu, la suite ne dirait rien).
 */
export function jouerVague(
  combat: CombatPrepare,
  v: number,
  rechargesEntree: readonly (readonly number[])[],
  hasard: Hasard | null = null,
  options: { journal?: boolean; arret?: (issue: IssueVague) => boolean } = {}
): VagueJouee {
  const { entree, amplifie, memoire } = combat;
  const journal = options.journal ?? false;
  const tours: TourJoue[] = [];
  const allies: EtatAllie[] = combat.prets.map((pret, place) => ({ pret, barre: 0, recharges: [...rechargesEntree[place]], buffAtq: 0, buffVit: 0, tours: 0 }));
  const cibleDOffice = entree.cibles[v] ?? null;
  const cibleDEquipe = entree.visees ? (entree.visees[v] ?? null) : cibleDOffice;
  const ennemis: EtatEnnemi[] = entree.vagues[v].map((source, indice) => ({
    source,
    indice,
    pv: source.pv,
    recus: 0,
    barre: 0,
    durees: { defBreak: 0, marque: 0, ralenti: 0, neutralise: 0 },
  }));
  const issue: IssueVague = { finie: false, ennemisAyantJoue: [], restes: [] };
  const vivants = () => ennemis.filter((e) => e.pv > 0);
  const aAbattre = cibleDOffice !== null ? [ennemis[cibleDOffice]] : ennemis;
  const pvAAbattre = aAbattre.reduce((s, e) => s + e.source.pv, 0);
  const reste = () => (pvAAbattre > 0 ? aAbattre.reduce((s, e) => s + e.pv, 0) / pvAAbattre : 0);
  // Un ennemi mort vaut au moins 1 : un coup annulé ou plafonné peut le laisser en vie sous des dégâts supérieurs à ses PV.
  const marge = () => Math.min(...aAbattre.map((e) => (e.pv <= 0 ? Math.max(1, e.recus / e.source.pv) : Math.min(e.recus / e.source.pv, 1 - 1e-9))));

  // Ce dont dépendent les coups d'un sort sur une cible, hors critique et passif de la cible.
  const cleDuCoup = (a: EtatAllie, sort: SortDuCombat, e: EtatEnnemi): string =>
    [a.pret.place, sort.slot, v, e.indice, a.buffAtq > 0 ? 1 : 0, a.buffVit > 0 ? 1 : 0, e.durees.defBreak > 0 ? 1 : 0, e.durees.marque > 0 ? 1 : 0, e.durees.ralenti > 0 ? 1 : 0].join('|');

  // Le contexte de dégâts du sort, et le réglage de ce coup sur cette cible.
  const contexteDuCoup = (a: EtatAllie, sort: SortDuCombat, e: EtatEnnemi, critique: boolean, passifPct: number, pvPct: number): Omit<RealDamageContext, 'artefacts'> => {
    const allie = a.pret.source;
    let contexte = a.pret.contextes.get(sort.slot);
    if (!contexte) {
      contexte = contexteDegatsSansArtefacts(allie.modificateurs, sort.profil!, allie.reglage, allie.element);
      a.pret.contextes.set(sort.slot, contexte);
    }
    const etat: EtatDuCoup = {
      buffAtq: a.buffAtq > 0, buffVit: a.buffVit > 0,
      defBreak: e.durees.defBreak > 0, marque: e.durees.marque > 0, ralenti: e.durees.ralenti > 0, pvPct,
    };
    return { ...contexte, setup: reglageDuCoup(allie, sort, e.source, etat, amplifie, critique, passifPct) };
  };

  /**
   * Les coups du sort en coup normal ou critique, quand le passif de la cible
   * retire `passifPct` %, qu'elle avait `pvPct` % de ses PV au départ du sort
   * et `pvAvant[i]` % avant le coup de rang `i` : le coup de rang `i` n'est
   * juste que si `pvAvant` va jusqu'à lui (`coupsDuCombattant`).
   * `sansCritique` : la cible ne reçoit pas de coup critique de ce lanceur.
   */
  const coupsDuSort = (
    a: EtatAllie, sort: SortDuCombat, e: EtatEnnemi, critique: boolean, passifPct: number, pvPct: number,
    pvAvant: readonly number[], sansCritique: boolean
  ): readonly CoupPorte[] => {
    // `sansCritique` ne dépend que de ce que la clé porte déjà (les deux monstres, leurs vitesses).
    const cle = `${cleDuCoup(a, sort, e)}|${critique ? 1 : 0}|${passifPct}|${pvPct}|${pvAvant.join(',')}`;
    const connus = memoire.get(cle);
    if (connus) return connus;
    const contexte = contexteDuCoup(a, sort, e, critique, passifPct, pvPct);
    // Comme le Calculateur : l'interrupteur du modèle, qui éteint aussi un critique que le sort force.
    const lu = sansCritique ? { ...contexte, monsterWide: { ...contexte.monsterWide, critInterdit: true } } : contexte;
    const coups = coupsDuCombattant(a.pret.source.combattant, lu, pvAvant);
    if (memoire.size >= PASSES_GARDEES_MAX) memoire.clear();
    memoire.set(cle, coups);
    return coups;
  };

  const vitesseEnnemie = (e: EtatEnnemi) => vitesseDeLEnnemi(e.source, e.durees.ralenti > 0, amplifie);

  const frapper = (a: EtatAllie, sort: SortDuCombat, e: EtatEnnemi): CibleTouchee => {
    const pvAvant = e.pv;
    const pvMax = e.source.pv;
    const pvPct = (pvAvant / pvMax) * 100;
    const partDuPassif = (pct: number) => ({ passifPct: passifOppose(e.source, sort, a.pret.source.element, pct), passif: null, parLAllie: false });
    const porte = { defBreak: e.durees.defBreak > 0, marque: e.durees.marque > 0, ralenti: e.durees.ralenti > 0 };
    const profil = sort.profil!;
    const protections = protectionsOpposees(e.source, sort);
    let plafondPct: number | null = null;
    for (const p of protections) {
      if (p.protection.genre === 'plafondParCoup' && (plafondPct === null || p.protection.pctPvMax < plafondPct)) plafondPct = p.protection.pctPvMax;
    }
    const annuleLeCoupMortel = protections.some((p) => p.protection.genre === 'coupMortelAnnule');
    // La cible qui ne reçoit pas de coup critique : « d'un attaquant plus lent » se juge sur les vitesses au combat.
    const sansCritique =
      protections.some((p) => p.protection.genre === 'critiqueInterdit') &&
      critiqueInterditPar(protections, {
        statsAuCombat: {
          attaquant: attaquantAuCombat(a.pret.source.combattant, contexteDuCoup(a, sort, e, false, 0, pvPct)),
          defenseur: ennemiAuCombat(e.source, porte.ralenti, amplifie),
        },
      }) !== null;
    const nombre = coupsDuSort(a, sort, e, false, partDuPassif(pvPct).passifPct, pvPct, [pvPct], sansCritique).length;
    const encaisserAvec = (critiques: readonly boolean[]) =>
      encaisser(
        {
          pvMax,
          pvActuels: pvAvant,
          bouclier: 0,
          coups: (passifPct, pvAvantChaqueCoup) => {
            // `encaisser` ne lit que le coup du dernier rang connu ; passé le dernier coup, que leur nombre.
            const rang = Math.min(pvAvantChaqueCoup.length, nombre) - 1;
            const connus = rang + 1 < pvAvantChaqueCoup.length ? pvAvantChaqueCoup.slice(0, rang + 1) : pvAvantChaqueCoup;
            const coups = coupsDuSort(a, sort, e, critiques[rang] ?? false, passifPct, pvPct, connus, sansCritique);
            return coups.length === nombre ? coups : Array.from({ length: nombre }, (_, i) => coups[i] ?? COUP_NUL);
          },
          passif: partDuPassif,
          facteurCritique: facteurCritiqueOppose(e.source, sort),
          plafondParCoup: plafondPct === null ? null : (pvMax * plafondPct) / 100,
          coupMortelAnnule: annuleLeCoupMortel,
          passeLaSurvie: a.pret.source.kit.passeLaSurvie,
        },
        // Le jet de dégâts le plus bas, à chaque coup.
        1 - ECART
      );
    const tauxCrit = a.pret.source.modificateurs.critInterdit || sansCritique ? 0 : profil.critiqueGaranti ? 100 : a.pret.tauxCrit;
    const aucun = Array.from({ length: nombre }, () => false);
    let critiques: boolean[];
    if (tauxCrit >= 100) critiques = aucun.map(() => true);
    else if (tauxCrit <= 0 || hasard === null) critiques = aucun;
    else if (nombre > COUPS_REGROUPES_MAX) critiques = aucun.map(() => hasard.choisir([tauxCrit / 100, 1 - tauxCrit / 100]) === 0);
    else {
      // Chaque coup critique ou non, indépendamment : les répartitions sont toutes jouées ici, et le hasard ne
      // choisit qu'entre les issues qui laissent des PV différents.
      const cle = `${cleDuCoup(a, sort, e)}|${pvAvant}`;
      let issues = combat.critiques.get(cle);
      if (!issues) {
        const parPv = new Map<number, IssueDesCritiques>();
        const p = tauxCrit / 100;
        for (let masque = 0; masque < 1 << nombre; masque++) {
          const repartition = aucun.map((_, i) => ((masque >> i) & 1) === 1);
          const forts = repartition.filter(Boolean).length;
          const proba = p ** forts * (1 - p) ** (nombre - forts);
          const issue = encaisserAvec(repartition);
          const connue = parPv.get(issue.pvRestants);
          if (!connue) parPv.set(issue.pvRestants, { p: proba, critiques: repartition, degats: issue.degats });
          else {
            connue.p += proba;
            if (issue.degats < connue.degats) {
              connue.degats = issue.degats;
              connue.critiques = repartition;
            }
          }
        }
        issues = [...parPv.values()];
        combat.critiques.set(cle, issues);
      }
      critiques = (issues.length === 1 ? issues[0] : issues[hasard.choisir(issues.map((i) => i.p))]).critiques;
    }
    const issueDuSort = encaisserAvec(critiques);
    e.pv = issueDuSort.pvRestants;
    e.recus += issueDuSort.degats;
    return {
      ennemi: e.indice,
      degats: issueDuSort.degats,
      ...porte,
      pvAvant,
      pvApres: e.pv,
      coups: nombre,
      critiques: critiques.filter(Boolean).length,
      tue: e.pv <= 0,
    };
  };

  const finie = () => (cibleDOffice !== null ? ennemis[cibleDOffice].pv <= 0 : ennemis.every((e) => e.pv <= 0));

  const jouerAllie = (a: EtatAllie, tick: number, rendu: boolean): boolean => {
    const { kit } = a.pret.source;
    a.tours++;
    // Début du tour : le buff d'ATQ du passif, puis les recharges.
    const poseParLui = kit.passifs.buffAtqDebutDeTour;
    if (poseParLui) for (const b of allies) b.buffAtq = Math.max(b.buffAtq, poseParLui);
    a.recharges = a.recharges.map((r) => Math.max(0, r - 1));
    const disponibles = kit.sorts.filter((_, i) => a.recharges[i] === 0);
    const decision = entree.decisions?.[cleDuTour(v, a.pret.source.id, a.tours)];
    const enVie = vivants();
    const faibles = enVie.filter((e) => (e.pv / e.source.pv) * 100 <= SEUIL_IA_PARFAITE_PCT);

    let sort: SortDuCombat | null = null;
    let raison: RaisonDuSort = 'seul';
    const impose = decision?.sort != null ? disponibles.find((s) => s.slot === decision.sort) : undefined;
    // L'équipe reste à 100 % de PV (les ennemis ne frappent pas) : la règle des pleins PV vaut à chaque tour.
    const aPleinsPv = kit.sortAPleinsPv != null ? disponibles.find((s) => s.slot === kit.sortAPleinsPv) : undefined;
    if (impose) {
      sort = impose;
      raison = 'impose';
    } else if (aPleinsPv) {
      sort = aPleinsPv;
      raison = 'pleinsPv';
    } else if (disponibles.length === 1) {
      sort = disponibles[0];
    } else if (disponibles.length > 1) {
      if (faibles.length > 0 || hasard === null) {
        sort = disponibles[disponibles.length - 1];
        raison = faibles.length > 0 ? 'ennemiFaible' : 'plusHaut';
      } else {
        sort = disponibles[hasard.choisir(partsEgales(disponibles.length))];
        raison = 'tirage';
      }
    }

    const touchees: CibleTouchee[] = [];
    const effets: EffetTente[] = [];
    const buffAtq = a.buffAtq > 0;
    const buffVit = a.buffVit > 0;
    if (sort && enVie.length > 0) {
      // La cible d'un sort qui en vise un : celle que le joueur impose à ce tour, sinon celle de l'équipe
      // dans cette vague, sinon celle de l'IA.
      let visee: EtatEnnemi;
      const dEquipe = cibleDEquipe !== null ? enVie.find((e) => e.indice === cibleDEquipe) : undefined;
      const voulue = decision?.cible != null ? enVie.find((e) => e.indice === decision.cible) : undefined;
      if (voulue) visee = voulue;
      else if (dEquipe) visee = dEquipe;
      else if (faibles.length > 0) visee = faibles.reduce((m, e) => (e.pv / e.source.pv < m.pv / m.source.pv ? e : m));
      else {
        const rang = (e: EtatEnnemi) => avantageElementaire(a.pret.source.element, e.source.element);
        const meilleur = Math.max(...enVie.map(rang));
        const choix = enVie.filter((e) => rang(e) === meilleur);
        // Un sort de zone touche tout le monde : sa cible n'est pas demandée au hasard.
        const sansCible = sort.zone && !(sort.barre.atbEnnemi && !sort.barre.atbEnnemiTous);
        visee = hasard === null || choix.length === 1 || sansCible ? choix[0] : choix[hasard.choisir(partsEgales(choix.length))];
      }
      const cibles = sort.zone ? enVie : [visee];
      if (sort.profil) for (const e of cibles) touchees.push(frapper(a, sort, e));

      // Les effets partent après les dégâts : le sort qui pose une baisse de DEF n'en profite pas lui-même.
      const passe = (taux: number, e: EtatEnnemi): boolean => {
        if (hasard === null) return decision?.effetsPoses ?? false;
        const chance = chanceDePose(taux, e.source.res, a.pret.precision);
        return chance >= 1 || (chance > 0 && hasard.choisir([chance, 1 - chance]) === 0);
      };
      for (const e of cibles) {
        // Sur un mort, rien n'est tenté.
        if (e.pv <= 0) continue;
        for (const n of sort.nocifs) {
          const pose = passe(n.taux, e);
          if (pose) e.durees[n.effet] = Math.max(e.durees[n.effet], n.tours);
          if (journal) effets.push({ effet: n.effet, ennemi: e.indice, pose });
        }
      }
      if (sort.barre.atbEnnemi) {
        for (const e of sort.barre.atbEnnemiTous ? enVie : [visee]) {
          if (e.pv <= 0) continue;
          const pose = passe(sort.tauxBarre, e);
          if (pose) e.barre = Math.max(0, e.barre - sort.barre.atbEnnemi);
          if (journal) effets.push({ effet: 'barre', ennemi: e.indice, pose });
        }
      }
      if (sort.buffAtqEquipe) for (const b of allies) b.buffAtq = Math.max(b.buffAtq, sort.buffAtqEquipe);
      if (sort.barre.buffEquipe) for (const b of allies) if (!(sort.barre.buffEquipeSansSoi && b === a)) b.buffVit = Math.max(b.buffVit, DUREE_BUFF_VIT);
      if (sort.barre.buffSoi) a.buffVit = Math.max(a.buffVit, DUREE_BUFF_VIT);
      a.recharges[kit.sorts.indexOf(sort)] = sort.recharge;
    }

    // Fin du tour : ses buffs perdent un tour, sauf celui qu'il vient de poser lui-même.
    const vientDePoser = (poseParLui ?? 0) > 0 || (sort?.buffAtqEquipe ?? 0) > 0;
    if (a.buffAtq > 0 && !vientDePoser) a.buffAtq--;
    const vitPosee = !!sort && (!!sort.barre.buffSoi || (!!sort.barre.buffEquipe && !sort.barre.buffEquipeSansSoi));
    if (a.buffVit > 0 && !vitPosee) a.buffVit--;
    // La barre repart de zéro, puis reçoit ce que le sort lui rend.
    a.barre = 0;
    if (sort) {
      if (sort.barre.atbEquipe) for (const b of allies) b.barre += sort.barre.atbEquipe;
      if (sort.barre.atbSoi) a.barre += sort.barre.atbSoi;
      if (sort.barre.atbAllie) {
        // Sur un seul allié : celui dont la barre est la plus basse, lanceur exclu (le défaut du speed tuning).
        const autres = allies.filter((b) => b !== a);
        if (autres.length > 0) autres.reduce((m, b) => (b.barre < m.barre ? b : m)).barre += sort.barre.atbAllie;
      }
    }
    issue.restes.push({ allie: a.pret.source.id, tour: a.tours, reste: reste(), marge: marge() });
    if (journal) {
      tours.push({ camp: 'allie', vague: v, tick, allie: a.pret.source.id, tour: a.tours, sort: sort?.slot ?? null, raison, buffAtq, buffVit, cibles: touchees, effets, rendu });
    }
    return !!sort && sort.rejoue;
  };

  for (let tick = 1; tick <= TICKS_MAX_PAR_VAGUE && !issue.finie; tick++) {
    for (const a of allies) a.barre += atbParTick(a.buffVit > 0 ? a.pret.vitBuffee : a.pret.vit);
    for (const e of ennemis) if (e.pv > 0) e.barre += atbParTick(vitesseEnnemie(e));
    // Un seul monstre joue par tick : la barre la plus haute, puis la vitesse, l'équipe avant les ennemis, la place.
    let allie: EtatAllie | null = null;
    for (const a of allies) {
      if (a.barre >= 100 && (!allie || a.barre > allie.barre || (a.barre === allie.barre && a.pret.vit > allie.pret.vit))) allie = a;
    }
    let ennemi: EtatEnnemi | null = null;
    for (const e of ennemis) {
      if (e.pv > 0 && e.barre >= 100 && (!ennemi || e.barre > ennemi.barre || (e.barre === ennemi.barre && e.source.vit > ennemi.source.vit))) ennemi = e;
    }
    const ennemiDabord =
      ennemi !== null && (allie === null || ennemi.barre > allie.barre || (ennemi.barre === allie.barre && ennemi.source.vit > allie.pret.vit));
    if (ennemiDabord && ennemi) {
      const neutralise = ennemi.durees.neutralise > 0;
      if (!neutralise) issue.ennemisAyantJoue.push({ ennemi: ennemi.indice, apres: issue.restes.length });
      if (journal) tours.push({ camp: 'ennemi', vague: v, tick, ennemi: ennemi.indice, neutralise });
      for (const cle of Object.keys(ennemi.durees) as EffetNocif[]) ennemi.durees[cle] = Math.max(0, ennemi.durees[cle] - 1);
      ennemi.barre = 0;
    } else if (allie) {
      // Un tour rendu se joue aussitôt, sans qu'un tick passe.
      let rendu = false;
      for (let garde = 0; garde < 4; garde++) {
        const rejoue = jouerAllie(allie, tick, rendu);
        if (finie() || !rejoue) break;
        rendu = true;
      }
      issue.finie = finie();
    } else continue;
    if (!issue.finie && options.arret?.(issue)) break;
  }
  return { issue, tours, recharges: allies.map((a) => [...a.recharges]) };
}

/** Le combat entier, vague après vague : il s'arrête à la première vague non finie. */
export function simulerCombat(entree: EntreeCombat, hasard: Hasard | null = null, options: { journal?: boolean } = {}): IssueCombat {
  const combat = preparerCombat(entree);
  const vagues: IssueVague[] = [];
  const tours: TourJoue[] = [];
  let recharges = rechargesAuDepart(combat);
  for (let v = 0; v < entree.vagues.length; v++) {
    const vague = jouerVague(combat, v, v > 0 ? rechargesDeNouvelleVague(recharges) : recharges, hasard, options);
    vagues.push(vague.issue);
    for (const t of vague.tours) tours.push(t);
    recharges = vague.recharges;
    if (!vague.issue.finie) break;
  }
  return { vagues, tours };
}

// Le buff de vitesse dure 2 tours dans presque tout le jeu ; la donnée du speed
// tuning (`EffetSort`) n'en porte que la valeur, pas la durée.
const DUREE_BUFF_VIT = 2;
