// Ce que les compétences d'un monstre font dans un combat de donjon : ses
// sorts lançables (dégâts, effets posés, barre d'attaque, recharge) et les
// passifs que la simulation lit. Calcul pur : la fiche de compétences arrive
// déjà chargée.
//
// Chaque part vient de la source qui la porte déjà dans l'app, jamais d'une
// seconde lecture : les dégâts de `monsterDamageSkills` (damage.ts), la barre
// d'attaque, le buff de vitesse et la recharge de `sortsVitesse`
// (speedTuneKit.ts), ce que l'attaque fait aux passifs et à la survie de sa
// cible du Calculateur de dégâts (reductionsSubies.ts). Ne sont lus ici que les
// effets qu'aucun ne porte : baisse de DEF, Marque, étourdissement, buff d'ATQ.
import { estPrisEnCharge, monsterDamageSkills, type SkillDamageProfile } from '../damage';
import type { Competence, DetailMonstre } from '../monsterSkills';
import { coupVerrouilleLesPassifs, coupsQuiPassentLaSurvie } from '../reductionsSubies';
import type { EffetSort } from '../speedTune';
import { sortsVitesse } from '../speedTuneKit';

/** Un effet nocif que la simulation suit sur un ennemi. */
export type EffetNocif = 'defBreak' | 'marque' | 'ralenti' | 'neutralise';

// Noms d'effets SWARFARM (non traduits dans les données).
const NOCIF_PAR_NOM: Readonly<Record<string, EffetNocif>> = {
  'Decrease DEF': 'defBreak',
  Brand: 'marque',
  'Decrease ATK SPD': 'ralenti',
  Stun: 'neutralise',
  Freeze: 'neutralise',
  Sleep: 'neutralise',
};
const EFFET_BUFF_ATQ = 'Increase ATK';

export interface PoseNocive {
  effet: EffetNocif;
  /** Taux d'activation du sort à son niveau, de 0 à 100 ; la résistance de la cible s'y ajoute. */
  taux: number;
  /** Durée, en tours de la cible. */
  tours: number;
}

export interface SortDuCombat {
  slot: number;
  com2usId: number;
  nom: string;
  icone: string | null;
  /** Recharge du sort à son niveau, en tours du lanceur ; 0 : aucune. */
  recharge: number;
  /** Son profil de dégâts, `null` pour un sort qui n'en inflige pas ou que le modèle ne calcule pas. */
  profil: SkillDamageProfile | null;
  /** Le sort inflige des dégâts que le modèle ne sait pas calculer : la simulation les compte pour zéro. */
  degatsNonCalcules: boolean;
  /** Le sort touche tous les ennemis. */
  zone: boolean;
  nocifs: PoseNocive[];
  /** Buff d'ATQ posé sur toute l'équipe, en tours ; `null` sans ce buff. */
  buffAtqEquipe: number | null;
  /** Barre d'attaque et vitesse : ce que le speed tuning lit du même sort. */
  barre: EffetSort;
  /** Taux d'activation de l'effet de barre posé sur l'ennemi, de 0 à 100. */
  tauxBarre: number;
  /** Le sort rend aussitôt un tour au lanceur. */
  rejoue: boolean;
  /**
   * Son attaque n'active pas les passifs des ennemis (`coupVerrouilleLesPassifs`,
   * reductionsSubies.ts) : ni leur réduction de dégâts, ni leurs protections,
   * ni une hausse des dégâts qu'ils reçoivent ne lui sont opposées.
   */
  sansPassifsEnnemis: boolean;
}

export interface PassifsDuCombat {
  /** Au début de chacun de ses tours, il pose le buff d'ATQ sur toute l'équipe pour ce nombre de tours. */
  buffAtqDebutDeTour: number | null;
  /** Il amplifie les baisses d'ATQ, de DEF et de VIT que reçoivent les ennemis, en % (boss à part). */
  amplifieBaisses: { pct: number; pctBoss: number } | null;
}

export interface KitDuCombat {
  /** Les sorts lançables, par emplacement croissant. */
  sorts: SortDuCombat[];
  passifs: PassifsDuCombat;
  /** L'emplacement du sort que l'IA lance d'office à 100 % de PV, `null` sans cette règle. */
  sortAPleinsPv: number | null;
  /**
   * Le coup que porte cette compétence ignore-t-il les effets qui résistent à
   * la mort (`coupsQuiPassentLaSurvie`, reductionsSubies.ts) ? Un coup mortel
   * que la cible annule ne l'arrête pas.
   */
  passeLaSurvie: (skillCom2usId: number | null) => boolean;
}

// Will of The Shire (Frodon) et Will of the Deep Woods (Silver Tail, son
// jumeau de collaboration : le même texte sous un autre identifiant) :
// « Removes all harmful effects on yourself at the start of your turn. If no
// harmful effects were removed, increases the Attack Power of all allies for 2
// turns ». La simulation ne pose aucun effet nocif sur l'équipe : le buff part
// à chaque tour. Durée par identifiant de passif.
const BUFF_ATQ_DEBUT_DE_TOUR_CONNUS: ReadonlyMap<number, number> = new Map([[23611, 2], [24111, 2]]);

// Blacksmith's Discernment (Déborah) : « Increases the decreasing effects of
// Attack Power, Defense, and Attack Speed that enemies receive by 30% (15% if
// it's the boss) ».
const AMPLIFIE_BAISSES_CONNUS: ReadonlyMap<number, { pct: number; pctBoss: number }> = new Map([
  [15615, { pct: 30, pctBoss: 15 }],
]);

// ⚠️ Règle DONNÉE PAR L'UTILISATEUR (2026-12-27), sans relevé en jeu : à 100 %
// de PV, une Pierrette lance toujours son sort 3 (« IA parfaite », vrai pour
// les cinq éléments). Les identifiants sont ceux du sort 3 de la famille.
const SORT_IMPOSE_A_PLEINS_PV_CONNUS: ReadonlySet<number> = new Set([5511, 5512, 5513, 5514, 5515]);

// Rapid Fire (Eva) : « If you have full HP when using this attack, this attack
// will not go on cooldown ». L'équipe reste à 100 % de PV dans la simulation
// (les ennemis ne frappent pas) : le sort n'a jamais de recharge. Lu dans le
// texte du jeu, sans relevé.
const SANS_RECHARGE_A_PLEINS_PV_CONNUS: ReadonlySet<number> = new Set([5514]);

// ⚠️ La donnée porte une durée que le texte du jeu ne donne qu'à un cas
// particulier. Harmful Hammering (Deborah, Susan) : « decrease their Attack
// Power and Defense for 2 turns with an 85% chance each. Guaranteed […] for 3
// turns if GREAT is activated with a 30% chance » ; la donnée écrit 3 tours.
// Le coup « GREAT » n'est pas simulé : la durée est celle du cas courant.
const DUREE_NOCIVE_CONNUE: ReadonlyMap<number, number> = new Map([[15606, 2], [15610, 2]]);

/** Les identifiants curés, pour la vérification du corpus (tests/donjon-combat.test.ts). */
export const KIT_CURE = {
  buffAtqDebutDeTour: [...BUFF_ATQ_DEBUT_DE_TOUR_CONNUS.keys()],
  amplifieBaisses: [...AMPLIFIE_BAISSES_CONNUS.keys()],
  sortImposeAPleinsPv: [...SORT_IMPOSE_A_PLEINS_PV_CONNUS],
  sansRechargeAPleinsPv: [...SANS_RECHARGE_A_PLEINS_PV_CONNUS],
  dureeNocive: [...DUREE_NOCIVE_CONNUE.keys()],
} as const;

const AMELIORATION_TAUX = /^(?:Harmful )?Effect Rate \+(\d+)\s*%$/i;

/**
 * Le taux d'activation d'un effet, avec les améliorations que porte la fiche :
 * toutes d'office, les seules acquises quand le joueur a baissé le sort
 * (niveauxSorts.ts). La donnée porte le taux du niveau 1 ; les améliorations
 * « Effect Rate +N% » s'y ajoutent en points. Un taux absent, nul ou de 100
 * est un effet garanti : la donnée écrit 0 là où le texte du jeu ne donne
 * aucun taux (speedTuneKit.ts lit le champ de même).
 */
export function tauxMaxe(c: Competence, chance: number | null): number {
  if (chance == null || chance <= 0 || chance >= 100) return 100;
  let bonus = 0;
  for (const a of c.ameliorations) {
    const m = AMELIORATION_TAUX.exec(a.trim());
    if (m) bonus += Number(m[1]);
  }
  return Math.min(100, chance + bonus);
}

/** Le kit d'un monstre. `detail` absent : aucun sort, aucun passif. */
export function kitDuCombat(detail: DetailMonstre | null): KitDuCombat {
  const lus = monsterDamageSkills(detail);
  const profils = new Map(lus.filter(estPrisEnCharge).map((p) => [p.skillCom2usId, p]));
  const nonCalcules = new Set(lus.filter((p) => !estPrisEnCharge(p)).map((p) => p.skillCom2usId));
  const vitesses = sortsVitesse(detail);
  const sorts: SortDuCombat[] = [];
  let sortAPleinsPv: number | null = null;
  let buffAtqDebutDeTour: number | null = null;
  let amplifieBaisses: PassifsDuCombat['amplifieBaisses'] = null;
  for (const c of detail?.competences ?? []) {
    if (c.com2usId == null || c.slot == null) continue;
    if (c.passif) {
      buffAtqDebutDeTour = BUFF_ATQ_DEBUT_DE_TOUR_CONNUS.get(c.com2usId) ?? buffAtqDebutDeTour;
      amplifieBaisses = AMPLIFIE_BAISSES_CONNUS.get(c.com2usId) ?? amplifieBaisses;
      continue;
    }
    // `sortsVitesse` rend les sorts lançables dans l'ordre de la fiche : le même emplacement, le même nom.
    const vitesse = vitesses.find((s) => s.slot === c.slot && s.nom === c.nom);
    const profil = profils.get(c.com2usId) ?? null;
    const nocifs: PoseNocive[] = [];
    let buffAtqEquipe: number | null = null;
    for (const e of c.effets) {
      const nocif = e.nom ? NOCIF_PAR_NOM[e.nom] : undefined;
      // Un effet nocif vise l'ennemi : `surSoi` désigne un contrecoup, hors simulation.
      if (nocif && !e.surSoi) nocifs.push({ effet: nocif, taux: tauxMaxe(c, e.chance), tours: DUREE_NOCIVE_CONNUE.get(c.com2usId) ?? Math.max(1, e.quantite ?? 1) });
      // Le buff d'ATQ de zone va sur toute l'équipe ; sur un seul allié, sa cible dépend du combat.
      if (e.nom === EFFET_BUFF_ATQ && e.aoe) buffAtqEquipe = Math.max(buffAtqEquipe ?? 0, e.quantite ?? 1);
    }
    if (SORT_IMPOSE_A_PLEINS_PV_CONNUS.has(c.com2usId)) sortAPleinsPv = c.slot;
    sorts.push({
      slot: c.slot,
      com2usId: c.com2usId,
      nom: c.nom,
      icone: c.icone,
      recharge: SANS_RECHARGE_A_PLEINS_PV_CONNUS.has(c.com2usId) ? 0 : (vitesse?.cooldown ?? 0),
      profil,
      degatsNonCalcules: nonCalcules.has(c.com2usId),
      zone: profil ? profil.aoe : c.aoe,
      nocifs,
      buffAtqEquipe,
      barre: vitesse?.effet ?? {},
      tauxBarre: vitesse?.chance ?? 100,
      rejoue: vitesse?.rejoue ?? false,
      sansPassifsEnnemis: coupVerrouilleLesPassifs(detail, c.com2usId),
    });
  }
  sorts.sort((a, b) => a.slot - b.slot);
  return { sorts, passifs: { buffAtqDebutDeTour, amplifieBaisses }, sortAPleinsPv, passeLaSurvie: coupsQuiPassentLaSurvie(detail) };
}
