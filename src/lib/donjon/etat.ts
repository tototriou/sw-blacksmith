// L'état de l'écran de l'Optimizer de donjon, tel qu'il est gardé d'une visite
// à l'autre, et son passage à l'entrée de la recherche. Calcul pur.
import type { BoxItem } from '../applyAccount';
import { canAddSet, type StatKey } from '../effects';
import type { DetailMonstre } from '../monsterSkills';
import { RUNE_SETS, type ArtifactDetail, type RelicDetail, type RuneDetail } from '../../types';
import { ennemisDuCombat, type DecisionTour } from './combat';
import { CLES_DONJON, type CleDonjon, type Donjon } from './donjons';
import { detailAuxNiveaux, type NiveauxSorts } from './niveauxSorts';
import { OPTIONS_RECHERCHE_PAR_DEFAUT, type ContraintesMembre, type EntreeRecherche, type MembreEquipe } from './recherche';
import { objectifParDefaut, TIRAGES_PAR_DEFAUT, type ModeScenario, type ObjectifVague, type ToursEnnemisAdmis } from './scenario';

export const TAILLE_EQUIPE = 5;
/** Les stats sur lesquelles le joueur pose un minimum ou un maximum, dans l'ordre de la fiche. */
export const STATS_DE_CONDITION: readonly StatKey[] = ['hp', 'atk', 'def', 'spd', 'cr', 'cd', 'res', 'acc'];
/** Les temps de recherche proposés par monstre, en secondes. */
export const BUDGETS_S = [5, 10, 20] as const;

export interface EtatDonjon {
  donjon: CleDonjon;
  /** Les cinq places, dans l'ordre de jeu : la clé du monstre dans la box (`BoxItem.key`), `null` pour une place vide. */
  equipe: (string | null)[];
  mode: ModeScenario;
  /** Par donjon, un objectif par vague : changer de donjon ne perd pas ceux de l'autre. */
  objectifs: Partial<Record<CleDonjon, ObjectifVague[]>>;
  decisions: Partial<Record<CleDonjon, Record<string, DecisionTour>>>;
  /**
   * Par donjon et par vague (son rang, à partir de 0), l'ennemi que toute
   * l'équipe vise ; `null` : l'IA choisit. Une vague absente garde la cible
   * du jeu : son mini-boss ou son boss, sinon l'IA.
   */
  visees: Partial<Record<CleDonjon, Record<string, number | null>>>;
  /** Par clé de monstre, ses sets imposés et ses stats mini et maxi. */
  contraintes: Record<string, ContraintesMembre>;
  /** Par clé de monstre, les sorts que le joueur a baissés sous leur niveau maximal (niveauxSorts.ts). */
  niveaux: Record<string, NiveauxSorts>;
  /** Chercher aussi la paire d'artéfacts et la relique de chaque monstre. */
  artefacts: boolean;
  /** Essayer des sets Fight sur les soutiens si un objectif échoue. */
  auras: boolean;
  /** Écarter les runes que portent les monstres hors de l'équipe. */
  runesLibres: boolean;
  budgetS: number;
}

export const ETAT_DONJON_PAR_DEFAUT: EtatDonjon = {
  donjon: 'geant-abysses-hard',
  equipe: [null, null, null, null, null],
  mode: 'fige',
  objectifs: {},
  decisions: {},
  visees: {},
  contraintes: {},
  niveaux: {},
  artefacts: true,
  auras: true,
  runesLibres: false,
  budgetS: 10,
};

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ADMIS: readonly ToursEnnemisAdmis[] = ['libre', 'cible', 'tous'];

function lireObjectif(v: unknown): ObjectifVague | null {
  if (!estObjet(v) || !ADMIS.includes(v.sansTourEnnemi as ToursEnnemisAdmis)) return null;
  const e = v.auPlusTard;
  const echeance = estObjet(e) && typeof e.allie === 'string' && typeof e.tour === 'number' && e.tour >= 1 ? { allie: e.allie, tour: Math.floor(e.tour) } : undefined;
  return { sansTourEnnemi: v.sansTourEnnemi as ToursEnnemisAdmis, ...(echeance ? { auPlusTard: echeance } : {}) };
}

function lireDecision(v: unknown): DecisionTour | null {
  if (!estObjet(v)) return null;
  const d: DecisionTour = {};
  if (typeof v.sort === 'number') d.sort = v.sort;
  if (typeof v.cible === 'number') d.cible = v.cible;
  if (typeof v.effetsPoses === 'boolean') d.effetsPoses = v.effetsPoses;
  return Object.keys(d).length > 0 ? d : null;
}

const nombreOuRien = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

function lireBornes(v: unknown): Partial<Record<StatKey, number>> | undefined {
  if (!estObjet(v)) return undefined;
  const bornes: Partial<Record<StatKey, number>> = {};
  for (const s of STATS_DE_CONDITION) {
    const n = nombreOuRien(v[s]);
    if (n !== undefined) bornes[s] = n;
  }
  return Object.keys(bornes).length > 0 ? bornes : undefined;
}

/** Les conditions d'un monstre relues : des sets connus qui tiennent sur six runes, des bornes positives. `null` : aucune. */
function lireContraintes(v: unknown): ContraintesMembre | null {
  if (!estObjet(v)) return null;
  const lue: ContraintesMembre = {};
  if (Array.isArray(v.sets)) {
    const sets: string[] = [];
    for (const s of v.sets) if (typeof s === 'string' && RUNE_SETS.some((x) => x.key === s) && canAddSet(sets, s)) sets.push(s);
    if (sets.length > 0) lue.sets = sets;
  }
  const min = lireBornes(v.min);
  const max = lireBornes(v.max);
  if (min) lue.min = min;
  if (max) lue.max = max;
  return Object.keys(lue).length > 0 ? lue : null;
}

/** Les niveaux d'un monstre relus : des niveaux entiers d'au moins 1, par identifiant de sort. `null` : aucun. */
function lireNiveaux(v: unknown): NiveauxSorts | null {
  if (!estObjet(v)) return null;
  const lus: Record<string, number> = {};
  for (const [sort, n] of Object.entries(v)) if (/^\d+$/.test(sort) && typeof n === 'number' && Number.isInteger(n) && n >= 1) lus[sort] = n;
  return Object.keys(lus).length > 0 ? lus : null;
}

/** L'état relu du stockage : tout champ absent ou mal formé reprend son défaut, jamais une exception. */
export function lireEtatDonjon(texte: string | null): EtatDonjon {
  let lu: unknown;
  try {
    lu = texte ? JSON.parse(texte) : null;
  } catch {
    lu = null;
  }
  if (!estObjet(lu)) return ETAT_DONJON_PAR_DEFAUT;
  const d = ETAT_DONJON_PAR_DEFAUT;
  const parDonjon = <T,>(v: unknown, lire: (x: unknown) => T | null): Partial<Record<CleDonjon, T>> => {
    const out: Partial<Record<CleDonjon, T>> = {};
    if (estObjet(v)) for (const cle of CLES_DONJON) { const x = lire(v[cle]); if (x !== null) out[cle] = x; }
    return out;
  };
  const equipe = Array.isArray(lu.equipe) ? lu.equipe.slice(0, TAILLE_EQUIPE).map((x) => (typeof x === 'string' ? x : null)) : [];
  while (equipe.length < TAILLE_EQUIPE) equipe.push(null);
  const contraintes: Record<string, ContraintesMembre> = {};
  if (estObjet(lu.contraintes)) {
    for (const [id, c] of Object.entries(lu.contraintes)) {
      const lue = lireContraintes(c);
      if (lue) contraintes[id] = lue;
    }
  }
  const niveaux: Record<string, NiveauxSorts> = {};
  if (estObjet(lu.niveaux)) {
    for (const [id, n] of Object.entries(lu.niveaux)) {
      const lus = lireNiveaux(n);
      if (lus) niveaux[id] = lus;
    }
  }
  return {
    donjon: CLES_DONJON.includes(lu.donjon as CleDonjon) ? (lu.donjon as CleDonjon) : d.donjon,
    equipe,
    mode: lu.mode === 'aleatoire' ? 'aleatoire' : 'fige',
    objectifs: parDonjon(lu.objectifs, (x) => {
      if (!Array.isArray(x)) return null;
      const objectifs = x.map(lireObjectif);
      return objectifs.every((o): o is ObjectifVague => o !== null) ? objectifs : null;
    }),
    decisions: parDonjon(lu.decisions, (x) => {
      if (!estObjet(x)) return null;
      const decisions: Record<string, DecisionTour> = {};
      for (const [cle, v] of Object.entries(x)) { const dec = lireDecision(v); if (dec) decisions[cle] = dec; }
      return decisions;
    }),
    visees: parDonjon(lu.visees, (x) => {
      if (!estObjet(x)) return null;
      const visees: Record<string, number | null> = {};
      for (const [vague, v] of Object.entries(x)) if (v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0)) visees[vague] = v;
      return visees;
    }),
    contraintes,
    niveaux,
    artefacts: typeof lu.artefacts === 'boolean' ? lu.artefacts : d.artefacts,
    auras: typeof lu.auras === 'boolean' ? lu.auras : d.auras,
    runesLibres: typeof lu.runesLibres === 'boolean' ? lu.runesLibres : d.runesLibres,
    budgetS: (BUDGETS_S as readonly number[]).includes(lu.budgetS as number) ? (lu.budgetS as number) : d.budgetS,
  };
}

/** Les objectifs du donjon affiché : ceux du joueur, sinon ceux d'office, toujours un par vague. */
export function objectifsDe(etat: EtatDonjon, donjon: Donjon): ObjectifVague[] {
  const gardes = etat.objectifs[donjon.cle];
  return donjon.vagues.map((v, i) => gardes?.[i] ?? objectifParDefaut(v.cible, i === donjon.vagues.length - 1));
}

/** La cible de l'équipe à chaque vague : celle du joueur si elle désigne un ennemi de la vague, sinon celle du jeu. */
export function viseesDe(etat: EtatDonjon, donjon: Donjon): (number | null)[] {
  const gardees = etat.visees[donjon.cle] ?? {};
  return donjon.vagues.map((v, i) => {
    const voulue = gardees[String(i)];
    return voulue === undefined || (voulue !== null && voulue >= v.ennemis.length) ? v.cible : voulue;
  });
}

/**
 * Ce qu'un résultat désigne : le donjon, l'équipe, le scénario, les
 * conditions et le niveau des sorts. Un résultat dont la signature n'est plus
 * celle de l'écran est dit périmé ; les options de la recherche n'y entrent
 * pas.
 */
export function signatureDeLEtat(etat: EtatDonjon): string {
  return JSON.stringify([etat.donjon, etat.equipe, etat.mode, etat.objectifs[etat.donjon], etat.decisions[etat.donjon], etat.visees[etat.donjon], etat.contraintes, etat.niveaux]);
}

/** Ce que le compte et les données chargées apportent à l'état pour lancer une recherche. */
export interface SourcesDonjon {
  donjon: Donjon;
  box: readonly BoxItem[];
  runes: readonly RuneDetail[];
  artefacts: readonly ArtifactDetail[];
  reliques: readonly RelicDetail[];
  /** Les fiches de compétences déjà chargées, par `com2usId` : ennemis et membres de l'équipe. */
  details: ReadonlyMap<number, DetailMonstre | null>;
}

/**
 * Les membres de l'équipe que l'état désigne et que la box connaît équipés,
 * dans l'ordre de jeu. Leur fiche de compétences est celle des niveaux du
 * joueur : le combat et la recherche n'en lisent pas d'autre.
 */
export function membresDe(etat: EtatDonjon, box: readonly BoxItem[], details: ReadonlyMap<number, DetailMonstre | null>): MembreEquipe[] {
  const membres: MembreEquipe[] = [];
  for (const cle of etat.equipe) {
    const item = cle ? box.find((b) => b.key === cle) : undefined;
    if (!item?.gear) continue;
    const detail = item.monster.com2usId != null ? (details.get(item.monster.com2usId) ?? null) : null;
    membres.push({ id: item.key, espece: item.monster, detail: detailAuxNiveaux(detail, etat.niveaux[item.key]), fiche: item.gear });
  }
  return membres;
}

/**
 * L'entrée de la recherche pour cet état. Les objectifs et les décisions qui
 * nomment un monstre sorti de l'équipe sont écartés : ils ne peuvent plus
 * être tenus.
 */
export function entreeDeLEtat(etat: EtatDonjon, sources: SourcesDonjon): EntreeRecherche {
  const equipe = membresDe(etat, sources.box, sources.details);
  const ids = new Set(equipe.map((m) => m.id));
  const objectifs = objectifsDe(etat, sources.donjon).map((o) => (o.auPlusTard && !ids.has(o.auPlusTard.allie) ? { sansTourEnnemi: o.sansTourEnnemi } : o));
  const decisions: Record<string, DecisionTour> = {};
  for (const [cle, d] of Object.entries(etat.decisions[sources.donjon.cle] ?? {})) if (ids.has(cle.split(':')[1])) decisions[cle] = d;
  // Les runes des monstres hors de l'équipe, quand le joueur ne veut pas les leur prendre.
  const prises = new Set<number>();
  if (etat.runesLibres) for (const b of sources.box) if (!ids.has(b.key)) for (const r of b.gear?.runes ?? []) prises.add(r.id);
  return {
    equipe,
    vagues: ennemisDuCombat(sources.donjon, sources.details),
    cibles: sources.donjon.vagues.map((v) => v.cible),
    visees: viseesDe(etat, sources.donjon),
    scenario: { mode: etat.mode, objectifs, decisions, tirages: TIRAGES_PAR_DEFAUT, graine: 1 },
    contraintes: etat.contraintes,
    runes: prises.size > 0 ? sources.runes.filter((r) => !prises.has(r.id)) : sources.runes,
    artefacts: sources.artefacts,
    reliques: sources.reliques,
    options: { ...OPTIONS_RECHERCHE_PAR_DEFAUT, budgetMs: etat.budgetS * 1000, artefacts: etat.artefacts, reliques: etat.artefacts, aurasProactives: etat.auras },
  };
}
