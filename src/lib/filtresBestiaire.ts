// Les filtres avancés du bestiaire — calcul pur.
//
// Cinq familles, toutes ADDITIVES (un monstre doit passer chacune) :
// - les formes : jouables uniquement, éveillées uniquement — COCHÉES par
//   défaut, appliquées par la page (`filtrerFormesBestiaire`, avant la
//   recherche), pas par `filtrerAvances` ;
// - le talent de meneur : sa stat et sa zone ;
// - les stats de base : un minimum et un maximum par stat, sur les valeurs que
//   montre la fiche (`Monster.stats`) ;
// - les effets des compétences, en logique ET (tous) ou OU (au moins un) ;
// - le détail des compétences : la stat qui fait les dégâts, une attaque de
//   zone, une compétence passive, un effet sur coup critique.
//   « Dégâts proportionnels » : à quoi ses dégâts sont proportionnels (ATQ, PV
//   max du monstre, PV max de la cible…), clés de `PROPORTION_DU_JETON`.
//
// Un filtre VIDE ne filtre rien : aucune stat de meneur cochée, c'est toutes.
//
// ⚠️ Les deux dernières familles lisent l'INDEX des compétences
// (`indexCompetences.ts`), chargé à la demande : tant qu'il manque, le filtre
// ne peut pas répondre (`null`), et l'écran le dit au lieu d'afficher « aucun
// monstre ».

import type { Monster, MonsterStats } from '../types';
import type { StatKey } from './effects';
import type { FiltresFormes } from './monsterForms';
import { profilCompetences, type IndexCompetences, type ProfilCompetences } from './indexCompetences';

// Les stats de leader skill, noms SWARFARM, dans l'ordre des stats du jeu.
export const STATS_LEAD = ['HP', 'Attack Power', 'Defense', 'Attack Speed', 'Critical Rate', 'Critical DMG', 'Resistance', 'Accuracy'] as const;
export const ZONES_LEAD = ['General', 'Element', 'Arena', 'Guild', 'Dungeon'] as const;

// Les stats de base filtrables, et leur champ dans `Monster.stats`.
export const STATS_DE_BASE: readonly StatKey[] = ['hp', 'atk', 'def', 'spd', 'cr', 'cd', 'res', 'acc'];
const CHAMP_STAT: Record<StatKey, keyof MonsterStats> = {
  hp: 'hp',
  atk: 'attack',
  def: 'defense',
  spd: 'speed',
  cr: 'critRate',
  cd: 'critDamage',
  res: 'resistance',
  acc: 'accuracy',
};

export interface BornesStat {
  min: number | null;
  max: number | null;
}

export type LogiqueEffets = 'et' | 'ou';

export interface FiltresAvances extends FiltresFormes {
  leadStats: string[];
  leadZones: string[];
  stats: Partial<Record<StatKey, BornesStat>>;
  effets: string[];
  logiqueEffets: LogiqueEffets;
  // Dégâts proportionnels à au moins une de ces grandeurs (OU) : des
  // `CleProportion` de l'index.
  proportions: string[];
  zone: boolean;
  passif: boolean;
  surCritique: boolean;
}

// Les réglages PAR DÉFAUT : formes de boss, anciens doublons et non éveillées
// ne s'affichent qu'à la demande ; aucun autre filtre.
export const FILTRES_AVANCES_VIDES: FiltresAvances = {
  jouablesSeulement: true,
  eveilleesSeulement: true,
  leadStats: [],
  leadZones: [],
  stats: {},
  effets: [],
  logiqueEffets: 'et',
  proportions: [],
  zone: false,
  passif: false,
  surCritique: false,
};

const borneActive = (b: BornesStat | undefined) => !!b && (b.min != null || b.max != null);

/**
 * Le nombre de choix qui s'écartent du défaut : le compteur du bouton
 * « Paramètres avancés ». Une forme DÉCOCHÉE compte (elle élargit la liste),
 * pas une forme cochée, qui est le défaut.
 */
export function nombreFiltresActifs(f: FiltresAvances): number {
  return (
    Number(!f.jouablesSeulement) +
    Number(!f.eveilleesSeulement) +
    f.leadStats.length +
    f.leadZones.length +
    STATS_DE_BASE.filter((s) => borneActive(f.stats[s])).length +
    f.effets.length +
    f.proportions.length +
    Number(f.zone) +
    Number(f.passif) +
    Number(f.surCritique)
  );
}

/** Vrai si un filtre a besoin de l'index des compétences. */
export function demandeIndex(f: FiltresAvances): boolean {
  return f.effets.length > 0 || f.proportions.length > 0 || f.zone || f.passif || f.surCritique;
}

function passeLead(m: Monster, f: FiltresAvances): boolean {
  if (f.leadStats.length === 0 && f.leadZones.length === 0) return true;
  const ls = m.leaderSkill;
  if (!ls) return false;
  if (f.leadStats.length > 0 && !f.leadStats.includes(ls.stat ?? '')) return false;
  if (f.leadZones.length > 0 && !f.leadZones.includes(ls.area)) return false;
  return true;
}

// ⚠️ Une stat INCONNUE (`null`) n'est écartée que si une borne la vise : on ne
// sait pas si le monstre la respecte, et l'afficher laisserait croire que oui.
function passeStats(m: Monster, f: FiltresAvances): boolean {
  for (const s of STATS_DE_BASE) {
    const b = f.stats[s];
    if (!borneActive(b)) continue;
    const v = m.stats[CHAMP_STAT[s]];
    if (v == null) return false;
    if (b!.min != null && v < b!.min) return false;
    if (b!.max != null && v > b!.max) return false;
  }
  return true;
}

// Le profil d'une CARTE : un monstre transformable (Bellenus…) vaut pour ses
// deux formes, aux compétences différentes — on réunit leurs profils, sinon la
// carte disparaîtrait alors que son autre forme a l'effet cherché.
function profilDeCarte(index: IndexCompetences, formes: readonly Monster[]): ProfilCompetences | null {
  const profils = formes.map((x) => profilCompetences(index, x.com2usId)).filter((p): p is ProfilCompetences => p != null);
  if (profils.length === 0) return null;
  if (profils.length === 1) return profils[0];
  return {
    effets: new Set(profils.flatMap((p) => [...p.effets])),
    proportions: new Set(profils.flatMap((p) => [...p.proportions])),
    zone: profils.some((p) => p.zone),
    passif: profils.some((p) => p.passif),
    surCritique: profils.some((p) => p.surCritique),
  };
}

function passeCompetences(p: ProfilCompetences | null, f: FiltresAvances): boolean {
  // Sans fiche de compétences (monstre perso, fiche absente) : rien à affirmer.
  if (!p) return false;
  if (f.effets.length > 0) {
    const ok = f.logiqueEffets === 'et' ? f.effets.every((e) => p.effets.has(e)) : f.effets.some((e) => p.effets.has(e));
    if (!ok) return false;
  }
  if (f.proportions.length > 0 && !f.proportions.some((k) => p.proportions.has(k))) return false;
  if (f.zone && !p.zone) return false;
  if (f.passif && !p.passif) return false;
  if (f.surCritique && !p.surCritique) return false;
  return true;
}

/**
 * Les monstres qui passent les filtres avancés, dans l'ordre reçu ; `null` si
 * un filtre de compétence est actif et que l'index n'est pas (encore) là.
 * `toutes` : la liste COMPLÈTE, où chercher l'autre forme d'un transformable.
 */
export function filtrerAvances(monsters: readonly Monster[], f: FiltresAvances, index: IndexCompetences | null, toutes: readonly Monster[]): Monster[] | null {
  // Les formes sont déjà appliquées par la page : seuls les autres filtres
  // comptent ici.
  if (nombreFiltresActifs({ ...f, jouablesSeulement: true, eveilleesSeulement: true }) === 0) return [...monsters];
  const competences = demandeIndex(f);
  if (competences && !index) return null;
  const parSwarfarm = new Map<number, Monster>();
  if (competences) for (const x of toutes) if (x.swarfarmId != null) parSwarfarm.set(x.swarfarmId, x);
  return monsters.filter((m) => {
    if (!passeLead(m, f) || !passeStats(m, f)) return false;
    if (!competences) return true;
    const autre = m.transformsTo != null ? parSwarfarm.get(m.transformsTo) : undefined;
    return passeCompetences(profilDeCarte(index!, autre && autre !== m ? [m, autre] : [m]), f);
  });
}
