// L'ORDRE DE TOUR ET LE TICK d'un membre de l'Optimizer, réglés sur sa carte :
// ce que chaque réglage exige de la vitesse de COMBAT, et ce que les builds
// validés en tiennent.
//
// Spec : docs/02-app/optimizer/feat-ordre-et-tick.md. Ce module est PUR : il
// reçoit des vitesses déjà calculées et rend des clés, jamais des phrases.
//
// ⚠️ **L'ordre est celui des VITESSES, sans sorts ni adversaire** : la vitesse
// de combat baisse d'un rang au suivant. Une équipe attachée à un speed tune
// suit le plan, qui joue les sorts : ses rangs n'entrent pas ici.
//
// ⚠️ **À vitesse égale, le monstre PLACÉ avant dans l'équipe joue avant** (règle
// du jeu donnée par l'utilisateur, celle du `placement` de `simuler`). Deux
// rangs qui se suivent admettent donc la même vitesse quand les places vont dans
// le sens des rangs, et un point d'écart sinon (`ecartRequis`).

import { speedForTick, tickDeVitesse, type ContenuSpeedTune } from './speedTune';
import { exclusionSelectorKey, type OptimizerListMember } from './optimizerExclusion';
import type { ContenuListeOptimizer, EquipeOptimizer } from './optimizerMemberStorage';

// ⚠️ Le tick se garde AVEC le contenu où il a été choisi : « tick 5 » vaut 286
// en siège et 445 en raid. Passé dans un contenu d'une autre taille de tick, il
// est mis de côté (`tickActif`) et revient avec son contenu.
export interface TickFixe {
  n: number;
  contenu: ContenuSpeedTune;
}

export interface ReglageTour {
  // Rang dans l'ordre de l'équipe, à partir de 1. Absent : libre.
  rang?: number;
  tick?: TickFixe;
}

export const RANG_MAX = 6;

// La taille du tick d'une liste. Le raid dimensionnel se range sous « Donjon » :
// 7 % (règle de l'utilisateur, 2026-12-22) ; seul le raid des mondes est à 4,5 %.
export function contenuDuTick(contenu: ContenuListeOptimizer | undefined): ContenuSpeedTune {
  return contenu === 'rta' ? 'rta' : contenu === 'raid' ? 'raid' : 'siege';
}

// Les ticks proposés : des vitesses de combat qu'un monstre peut avoir.
const TICKS: Readonly<Record<ContenuSpeedTune, readonly [number, number]>> = { siege: [4, 11], raid: [5, 13], rta: [17, 36] };
export function ticksProposes(contenu: ContenuSpeedTune): number[] {
  const [de, a] = TICKS[contenu];
  return Array.from({ length: a - de + 1 }, (_, i) => de + i);
}
// « Rapide » et « Lent », les mots des recommandations de siège.
export const TICK_RAPIDE = 5;
export const TICK_LENT = 6;

// ─── Lecture validée ────────────────────────────────────────────────────────

const entierEntre = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= a && v <= b;

// Un réglage lu du stockage ou d'un fichier ; `undefined` : rien d'exploitable.
// Un champ malformé se perd seul.
export function lireReglageTour(v: unknown): ReglageTour | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const { rang, tick } = v as Record<string, unknown>;
  const t = typeof tick === 'object' && tick !== null ? (tick as Record<string, unknown>) : null;
  const lu: ReglageTour = {
    ...(entierEntre(rang, 1, RANG_MAX) ? { rang } : {}),
    ...(t && typeof t.contenu === 'string' && Object.prototype.hasOwnProperty.call(TICKS, t.contenu)
      && entierEntre(t.n, ...TICKS[t.contenu as ContenuSpeedTune])
      ? { tick: { n: t.n, contenu: t.contenu as ContenuSpeedTune } } : {}),
  };
  return Object.keys(lu).length ? lu : undefined;
}

export const tickActif = (tour: ReglageTour | undefined, contenu: ContenuSpeedTune): number | null =>
  tour?.tick?.contenu === contenu ? tour.tick.n : null;
export const tickMisDeCote = (tour: ReglageTour | undefined, contenu: ContenuSpeedTune): TickFixe | null =>
  tour?.tick && tour.tick.contenu !== contenu ? tour.tick : null;

// ─── Écriture sur les membres ───────────────────────────────────────────────

const avecTour = (m: OptimizerListMember, tour: ReglageTour): OptimizerListMember => {
  const { tour: _ancien, ...reste } = m;
  const propre: ReglageTour = { ...(tour.rang !== undefined ? { rang: tour.rang } : {}), ...(tour.tick ? { tick: tour.tick } : {}) };
  return Object.keys(propre).length ? { ...reste, tour: propre } : reste;
};
const cleDe = (m: OptimizerListMember) => exclusionSelectorKey(m.selector);
const membresDe = (equipe: Pick<EquipeOptimizer, 'listId' | 'members'>) => {
  const cles = new Set(equipe.members.map(exclusionSelectorKey));
  return (m: OptimizerListMember) => m.listId === equipe.listId && cles.has(cleDe(m));
};

// Un rang déjà pris s'échange : l'autre membre prend l'ancien rang de celui-ci,
// ou redevient libre.
export function poserRang(
  members: readonly OptimizerListMember[], equipe: Pick<EquipeOptimizer, 'listId' | 'members'>, cle: string, rang: number | null
): OptimizerListMember[] {
  const dedans = membresDe(equipe);
  const ancien = members.find((m) => dedans(m) && cleDe(m) === cle)?.tour?.rang;
  return members.map((m) => {
    if (!dedans(m)) return m;
    if (cleDe(m) === cle) return avecTour(m, { ...m.tour, rang: rang ?? undefined });
    return rang !== null && m.tour?.rang === rang ? avecTour(m, { ...m.tour, rang: ancien }) : m;
  });
}

// « Numéroter dans l'ordre de la liste » (`cles` : l'ordre affiché) ; vide :
// tous les rangs de l'équipe sont retirés.
export function numeroterEquipe(
  members: readonly OptimizerListMember[], equipe: Pick<EquipeOptimizer, 'listId' | 'members'>, cles: readonly string[]
): OptimizerListMember[] {
  const dedans = membresDe(equipe);
  return members.map((m) => {
    if (!dedans(m)) return m;
    const i = cles.indexOf(cleDe(m));
    return avecTour(m, { ...m.tour, rang: i < 0 ? undefined : i + 1 });
  });
}

// Le tick de plusieurs membres d'une liste ; `null` le retire.
export function poserTick(members: readonly OptimizerListMember[], listId: string, cles: readonly string[], tick: TickFixe | null): OptimizerListMember[] {
  return members.map((m) => (m.listId === listId && cles.includes(cleDe(m)) ? avecTour(m, { ...m.tour, tick: tick ?? undefined }) : m));
}

// Les rangs après un changement d'équipe : hors équipe, un membre n'a plus de
// rang ; un rang en double ou plus haut que l'équipe n'est grande les resserre
// de 1 à n, dans le même ordre. Rend le même tableau quand rien ne change.
export function normaliserRangs(members: OptimizerListMember[], teams: readonly EquipeOptimizer[]): OptimizerListMember[] {
  const voulu = new Map<OptimizerListMember, number | undefined>();
  for (const m of members) if (m.tour?.rang !== undefined) voulu.set(m, undefined);
  if (!voulu.size) return members;
  for (const equipe of teams) {
    const ranges = members.filter(membresDe(equipe)).filter((m) => m.tour?.rang !== undefined).sort((a, b) => a.tour!.rang! - b.tour!.rang!);
    const resserrer = ranges.some((m, i) => m.tour!.rang! > equipe.members.length || m.tour!.rang === ranges[i - 1]?.tour!.rang);
    ranges.forEach((m, i) => voulu.set(m, resserrer ? i + 1 : m.tour!.rang));
  }
  if ([...voulu].every(([m, rang]) => m.tour!.rang === rang)) return members;
  return members.map((m) => (voulu.has(m) && voulu.get(m) !== m.tour!.rang ? avecTour(m, { ...m.tour, rang: voulu.get(m) }) : m));
}

// ─── Plages de vitesse de combat ────────────────────────────────────────────

// Bornes incluses ; `null` : pas de borne de ce côté.
export interface Plage {
  min: number | null;
  max: number | null;
}

export function plageDuTick(n: number, contenu: ContenuSpeedTune): Plage {
  return { min: speedForTick(n, contenu), max: n > 1 ? speedForTick(n - 1, contenu) - 1 : null };
}
export const dansPlage = (v: number, p: Plage): boolean => (p.min === null || v >= p.min) && (p.max === null || v <= p.max);
export const plageVide = (p: Plage): boolean => p.min !== null && p.max !== null && p.min > p.max;
export const plageLibre = (p: Plage): boolean => p.min === null && p.max === null;
export function croiser(a: Plage, b: Plage): Plage {
  const garde = (x: number | null, y: number | null, f: (...v: number[]) => number) => (x === null ? y : y === null ? x : f(x, y));
  return { min: garde(a.min, b.min, Math.max), max: garde(a.max, b.max, Math.min) };
}

// Un membre vu par les règles : son rang, son tick dans ce contenu, et la
// vitesse de combat de son build validé (`null` : aucun build exploitable).
// ⚠️ Un tableau de `MembreTour` est dans l'ordre de PLACEMENT de l'équipe : c'est
// lui qui départage les égalités.
export interface MembreTour {
  cle: string;
  rang: number | null;
  tick: number | null;
  combat: number | null;
}

// D'où vient une borne de l'ordre : le build validé d'un membre, ou la place
// gardée pour ceux qui restent à chercher. `valeur` est la vitesse du voisin,
// `limite` celle qui en découle pour le membre cherché (la même quand la place
// le départage dans le bon sens).
export interface BorneOrdre {
  valeur: number;
  limite: number;
  cles: string[];
  valide: boolean;
}

export interface PlagesMembre {
  tick: Plage | null;
  // Ce que l'ordre exige : pas plus vite que `apres`, pas plus lent que `avant`.
  ordre: Plage | null;
  apres: BorneOrdre | null;
  avant: BorneOrdre | null;
  commune: Plage;
  vide: boolean;
}

const rangees = (membres: readonly MembreTour[]) =>
  membres.filter((m) => m.rang !== null).sort((a, b) => a.rang! - b.rang!);

// Les points de vitesse qu'il faut à `premier` de plus que `second` pour jouer
// avant : aucun s'il est placé avant lui.
const ecartRequis = (membres: readonly MembreTour[], premier: MembreTour, second: MembreTour): 0 | 1 =>
  membres.indexOf(premier) < membres.indexOf(second) ? 0 : 1;

// La vitesse la plus basse (`sens` 1, chez les suivants) ou la plus haute
// (`sens` -1, chez les précédents) que les membres `voisins` permettent à `m`,
// du plus éloigné au plus proche. ⚠️ Un build validé hors de SON tick ne borne
// personne : il est à refaire, son membre compte alors par son tick.
function borneDesVoisins(
  membres: readonly MembreTour[], m: MembreTour, voisins: readonly MembreTour[], sens: 1 | -1, contenu: ContenuSpeedTune
): BorneOrdre | null {
  const ecart = (proche: MembreTour, loin: MembreTour) => (sens === 1 ? ecartRequis(membres, proche, loin) : ecartRequis(membres, loin, proche));
  let borne: Omit<BorneOrdre, 'limite'> | null = null;
  voisins.forEach((v, i) => {
    const tick = v.tick === null ? null : plageDuTick(v.tick, contenu);
    const valide = v.combat !== null && (!tick || dansPlage(v.combat, tick));
    const propre = valide ? v.combat : tick && (sens === 1 ? tick.min : tick.max);
    const suite: number | null = borne && borne.valeur + sens * ecart(v, voisins[i - 1]);
    if (propre !== null && (suite === null || propre * sens >= suite * sens)) borne = { valeur: propre, cles: [v.cle], valide };
    else if (borne) borne = { valeur: suite!, cles: [v.cle, ...borne.cles], valide: false };
  });
  const fin = borne as Omit<BorneOrdre, 'limite'> | null;
  return fin && { ...fin, limite: fin.valeur + sens * ecart(m, voisins[voisins.length - 1]) };
}

// Les vitesses de combat où chercher le membre `cle`, son propre build validé
// laissé de côté. Chaque membre rangé garde une vitesse à ceux qui le suivent
// et le précèdent : trois membres au tick 5, placés à l'inverse de leurs rangs,
// donnent 288, 287 et 286 au minimum ; placés dans le même sens, 286 chacun.
export function plagesDuMembre(membres: readonly MembreTour[], cle: string, contenu: ContenuSpeedTune): PlagesMembre {
  const m = membres.find((x) => x.cle === cle);
  const tick = m && m.tick !== null ? plageDuTick(m.tick, contenu) : null;
  const r = rangees(membres);
  const i = r.findIndex((x) => x.cle === cle);
  const apres = i > 0 ? borneDesVoisins(membres, r[i], r.slice(0, i), -1, contenu) : null;
  const avant = i >= 0 ? borneDesVoisins(membres, r[i], r.slice(i + 1).reverse(), 1, contenu) : null;
  const ordre = apres || avant ? { min: avant?.limite ?? null, max: apres?.limite ?? null } : null;
  const libre: Plage = { min: null, max: null };
  const commune = croiser(tick ?? libre, ordre ?? libre);
  return { tick, ordre, apres, avant, commune, vide: plageVide(commune) };
}

// ─── Ce qui ne tient pas ────────────────────────────────────────────────────

export type ProblemeTour =
  // Deux réglages se contredisent : `cle` joue avant `autre` sur un tick plus lent.
  | { type: 'reglages'; cle: string; autre: string; tick: number; tickAutre: number }
  // Un build validé hors de son tick. `manque` : points à gagner, négatif au-delà.
  | { type: 'tick'; cle: string; combat: number; tick: number; manque: number; tickReel: number }
  // Deux builds validés dans le mauvais ordre : `cle` devait jouer avant `autre`.
  // À vitesses égales, c'est la place de `autre`, avant `cle`, qui le fait jouer.
  | { type: 'ordre'; cle: string; autre: string; combat: number; combatAutre: number }
  // Aucune vitesse ne convient au membre, qui n'a pas de build validé.
  | { type: 'impossible'; cle: string; tick: number | null };

export function problemesDeLEquipe(membres: readonly MembreTour[], contenu: ContenuSpeedTune): ProblemeTour[] {
  const out: ProblemeTour[] = [];
  const r = rangees(membres);
  const parPaires = (liste: MembreTour[], f: (a: MembreTour, b: MembreTour) => void) => {
    for (let i = 1; i < liste.length; i++) f(liste[i - 1], liste[i]);
  };
  parPaires(r.filter((m) => m.tick !== null), (a, b) => {
    if (a.tick! > b.tick!) out.push({ type: 'reglages', cle: a.cle, autre: b.cle, tick: a.tick!, tickAutre: b.tick! });
  });
  const contredits = out.length > 0;
  for (const m of membres) {
    if (m.combat === null || m.tick === null) continue;
    const p = plageDuTick(m.tick, contenu);
    if (dansPlage(m.combat, p)) continue;
    out.push({ type: 'tick', cle: m.cle, combat: m.combat, tick: m.tick, tickReel: tickDeVitesse(m.combat, contenu),
      manque: m.combat < p.min! ? p.min! - m.combat : p.max! - m.combat });
  }
  parPaires(r.filter((m) => m.combat !== null), (a, b) => {
    if (a.combat! < b.combat! + ecartRequis(membres, a, b)) out.push({ type: 'ordre', cle: a.cle, autre: b.cle, combat: a.combat!, combatAutre: b.combat! });
  });
  // Une contradiction de réglages vide la plage de toute l'équipe rangée : elle
  // est déjà dite, une seule fois.
  if (!contredits) for (const m of membres) {
    if (m.combat === null && plagesDuMembre(membres, m.cle, contenu).vide) out.push({ type: 'impossible', cle: m.cle, tick: m.tick });
  }
  return out;
}

// Le changement de PLACE qui règle un problème à lui seul : `cle` placé juste
// avant `avant`. `null` : la place n'y est pour rien.
export function placeQuiResout(membres: readonly MembreTour[], p: ProblemeTour, contenu: ContenuSpeedTune): { cle: string; avant: string } | null {
  const paires: [string, string][] = [];
  if (p.type === 'ordre' && p.combat === p.combatAutre) paires.push([p.cle, p.autre]);
  if (p.type === 'impossible') {
    const r = rangees(membres);
    for (let i = 1; i < r.length; i++) if (ecartRequis(membres, r[i - 1], r[i])) paires.push([r[i - 1].cle, r[i].cle]);
  }
  for (const [cle, avant] of paires) {
    const cles = placerAvant(membres.map((m) => m.cle), cle, avant);
    const apres = problemesDeLEquipe(cles.map((c) => membres.find((m) => m.cle === c)!), contenu);
    if (!apres.some((q) => identiteProbleme(q) === identiteProbleme(p)) && apres.length < problemesDeLEquipe(membres, contenu).length) return { cle, avant };
  }
  return null;
}
export function placerAvant(cles: readonly string[], cle: string, avant: string): string[] {
  return cles.filter((c) => c !== cle).flatMap((c) => (c === avant ? [cle, c] : [c]));
}

export const concerne = (p: ProblemeTour, cle: string): boolean => p.cle === cle || ('autre' in p && p.autre === cle);
// L'identité d'un problème, sans ses valeurs : un build validé qui en change le
// chiffre ne l'a pas créé.
export const identiteProbleme = (p: ProblemeTour): string => `${p.type}|${p.cle}|${'autre' in p ? p.autre : ''}`;

// Ce que valider un build de vitesse `combat` pour `cle` casserait : son tick,
// un ordre avec un autre build validé, ou la place d'un membre à chercher.
export function problemesAjoutes(membres: readonly MembreTour[], cle: string, combat: number, contenu: ContenuSpeedTune): ProblemeTour[] {
  const deja = new Set(problemesDeLEquipe(membres, contenu).map(identiteProbleme));
  return problemesDeLEquipe(membres.map((m) => (m.cle === cle ? { ...m, combat } : m)), contenu)
    .filter((p) => (p.type === 'tick' || p.type === 'ordre' ? concerne(p, cle) : p.type === 'impossible' && !deja.has(identiteProbleme(p))));
}

// ─── De la vitesse de combat à la VIT de fiche ──────────────────────────────

// Ce que le combat ajoute à la VIT de fiche (totem, lead, passif permanent), par
// état de Rapidité : l'arrondi commun peut différer d'un point entre les deux.
export interface DecalageCombat {
  sansSwift: number;
  swift: number;
}

export function plageDeFiche(p: Plage, d: DecalageCombat, swift: boolean): Plage {
  const x = swift ? d.swift : d.sansSwift;
  return { min: p.min === null ? null : p.min - x, max: p.max === null ? null : p.max - x };
}

// La plage de fiche valable pour TOUS les états de Rapidité que la recherche
// peut former. ⚠️ Elle resserre d'un point au plus quand Rapidité est libre :
// jamais un build hors réglage, au prix d'un éventuel build pile à la limite.
export function plageDeFicheCommune(p: Plage, d: DecalageCombat, etatsSwift: readonly boolean[]): Plage {
  return etatsSwift.map((s) => plageDeFiche(p, d, s)).reduce(croiser, { min: null, max: null });
}

// ⚠️ Toute vitesse de combat affichée est suivie du BONUS DE RUNES du monstre,
// celui de sa fiche en jeu (décision de l'utilisateur) : `fiche − base`.
export function bonusDeRunes(p: Plage, base: number): Plage {
  return { min: p.min === null ? null : p.min - base, max: p.max === null ? null : p.max - base };
}
