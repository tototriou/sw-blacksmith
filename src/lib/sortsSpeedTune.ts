// LES SORTS D'UNE ÉQUIPE, gardés avec elle : ce que l'on choisit dans « Voir le
// speed tune » (sort de chacun, allié visé, valeur au choix, tours ajoutés,
// ordre rangé) sert ensuite à « Vérifier mes speed » et revient à la réouverture.
//
// ⚠️ **Rangés par MONSTRE** (`monsterId`, suivi de `#2` pour un 2ᵉ tour), ni par
// place ni par ligne de l'outil : déplacer un monstre dans l'équipe n'y change
// rien, et l'outil comme la carte y mettent leurs propres identifiants
// (`choixDeLEquipe`).
//
// ⚠️ **Seulement ce que l'utilisateur a CHOISI.** L'analyse écrit aussi, dans
// l'outil, le sort qu'elle retient d'elle-même : le garder figerait un choix que
// personne n'a fait (`sortsAMemoriser` l'écarte).
//
// Spec : docs/02-app/siege/feat-speed-tick.md, « Les sorts et les cibles gardés ».

import type { SiegeSlot, SiegeTeam, SortsSpeedTune } from '../types';
import { ciblesDesignees, type ChoixSorts, type CibleDesignee } from './speedTuneAuto';
import { cleOccurrence, litOccurrence } from './speedTune';

const objet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === 'string';

// Les entrées d'un dictionnaire, clé et valeur traduites, dans un ordre stable ;
// `undefined` quand rien ne reste (un champ vide ne se garde pas).
function traduire<A, B>(
  m: Record<string, A> | undefined,
  cle: (c: string) => string | null,
  valeur: (v: A, cle: string) => B | null
): Record<string, B> | undefined {
  const paires = Object.entries(m ?? {}).flatMap(([c, v]) => {
    const k = cle(c);
    const x = k === null ? null : valeur(v, c);
    return k === null || x === null ? [] : [[k, x] as const];
  });
  return paires.length ? Object.fromEntries(paires.sort(([a], [b]) => (a < b ? -1 : 1))) : undefined;
}

// Une clé dont on change l'identifiant, son tour gardé ; `null` = monstre absent.
const cleTraduite = (id: (base: string) => string | null | undefined) => (cle: string) => {
  const o = litOccurrence(cle);
  const nouveau = id(o.id);
  return nouveau == null ? null : cleOccurrence(nouveau, o.n);
};

function traduireTout(s: SortsSpeedTune, id: (base: string) => string | null | undefined): SortsSpeedTune | undefined {
  const cle = cleTraduite(id);
  const cible = (v: CibleDesignee): CibleDesignee | null => {
    const vus = (ciblesDesignees(v, Infinity) ?? []).map(id).filter((x): x is string => x != null);
    return vus.length === 0 ? null : texte(v) ? vus[0] : vus;
  };
  const ordre = s.ordre?.map(cle).filter((x): x is string => x !== null);
  const parties: SortsSpeedTune = {
    sort: traduire(s.sort, cle, (v) => v),
    sort2: traduire(s.sort2, cle, (v) => v),
    cible: traduire(s.cible, cle, cible),
    atbChoisi: traduire(s.atbChoisi, cle, (v) => (v > 0 ? v : null)),
    ordre: ordre?.length ? ordre : undefined,
  };
  const pleines = Object.entries(parties).filter(([, v]) => v !== undefined);
  return pleines.length ? (Object.fromEntries(pleines) as SortsSpeedTune) : undefined;
}

// Lecture du stockage : un champ illisible est écarté, les autres restent.
export function lireSortsSpeedTune(v: unknown): SortsSpeedTune | undefined {
  if (!objet(v)) return undefined;
  const garder = <T>(x: unknown, valide: (y: unknown) => y is T) =>
    objet(x) ? (Object.fromEntries(Object.entries(x).filter(([, y]) => valide(y))) as Record<string, T>) : undefined;
  return traduireTout(
    {
      sort: garder(v.sort, texte),
      sort2: garder(v.sort2, texte),
      cible: garder(v.cible, (y): y is CibleDesignee => texte(y) || (Array.isArray(y) && y.every(texte))),
      atbChoisi: garder(v.atbChoisi, (y): y is number => typeof y === 'number' && Number.isFinite(y)),
      ordre: Array.isArray(v.ordre) ? v.ordre.filter(texte) : undefined,
    },
    (id) => id
  );
}

// Ce qui reste valable pour ces monstres : les choix d'un monstre parti s'en
// vont avec lui, comme les cibles qui le visaient.
export function sortsPourMonstres(s: SortsSpeedTune | undefined, monstres: Iterable<string | null>): SortsSpeedTune | undefined {
  if (!s) return undefined;
  const la = new Set(monstres);
  return traduireTout(s, (id) => (la.has(id) ? id : null));
}

// L'équipe avec ces sorts-là ; sans aucun, elle ne porte pas le champ.
export function avecSorts(t: SiegeTeam, sorts: SortsSpeedTune | undefined): SiegeTeam {
  const { sortsSpeedTune: _anciens, ...reste } = t;
  return sorts ? { ...reste, sortsSpeedTune: sorts } : reste;
}

// L'équipe avec ces places-là : elle ne garde que les choix de ses monstres.
export const avecPlaces = (t: SiegeTeam, slots: SiegeSlot[]): SiegeTeam =>
  avecSorts({ ...t, slots }, sortsPourMonstres(t.sortsSpeedTune, slots.map((s) => s.monsterId)));

// Les choix gardés, avec les identifiants de l'analyse (lignes de l'outil,
// places de la carte).
export function choixDeLEquipe(
  s: SortsSpeedTune | undefined,
  id: (monsterId: string) => string | null | undefined
): ChoixSorts & { ordre?: string[] } {
  return (s && traduireTout(s, id)) ?? {};
}

// Ce que l'outil a de CHOISI pour une équipe, à garder avec elle.
//   - `monstre` : le monstre d'une ligne de l'équipe, `null` pour toute autre ;
//   - `sortDuKit` : le sort que l'analyse retient sans choix, celui qu'on
//     n'écrit pas (`''` = aucun) ;
//   - `ordre` : l'ordre rangé à la main, `null` tant qu'il suit les vitesses.
export function sortsAMemoriser(
  choix: ChoixSorts,
  ordre: string[] | null,
  monstre: (uid: string) => string | null | undefined,
  sortDuKit: (uid: string) => string
): SortsSpeedTune | undefined {
  // ⚠️ Un tour supplémentaire n'existe que par sa ligne dans l'ordre : un choix
  // resté sans elle compterait dans le verdict sans se voir nulle part.
  const tours = new Set(ordre ?? []);
  const reel = <T>(m: Record<string, T> | undefined) =>
    Object.fromEntries(Object.entries(m ?? {}).filter(([cle]) => litOccurrence(cle).n <= 1 || tours.has(cle)));
  const sort = Object.fromEntries(
    Object.entries(reel(choix.sort)).filter(([cle, nom]) => litOccurrence(cle).n > 1 || nom !== sortDuKit(cle))
  );
  return traduireTout(
    { sort, sort2: choix.sort2, cible: reel(choix.cible), atbChoisi: reel(choix.atbChoisi), ordre: ordre ?? undefined },
    monstre
  );
}

// Les sorts que gardent les équipes d'un export réimporté EN BLOC : celles qui
// ont les mêmes monstres, dans n'importe quel ordre. À plusieurs équipes
// semblables, chacune reprend d'abord celle de son rang.
export function sortsApresReimport(
  avant: readonly SiegeTeam[],
  decks: readonly (readonly SiegeSlot[])[]
): (SortsSpeedTune | undefined)[] {
  const composition = (slots: readonly SiegeSlot[]) => slots.map((s) => s.monsterId ?? '').sort().join(',');
  const libres = new Map(avant.map((t, i) => [i, composition(t.slots)]));
  const cles = decks.map(composition);
  const source = cles.map((cle, i) => (libres.get(i) === cle ? (libres.delete(i), i) : -1));
  return cles.map((cle, i) => {
    let de = source[i];
    if (de < 0) {
      de = [...libres].find(([, c]) => c === cle)?.[0] ?? -1;
      libres.delete(de);
    }
    return avant[de]?.sortsSpeedTune;
  });
}
