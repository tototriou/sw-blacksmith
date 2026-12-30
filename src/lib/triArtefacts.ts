// Le TRI des artéfacts — Mon compte › Artéfacts › Tri
// (docs/02-app/compte/feat-tri-artefacts.md) : quels artéfacts vendre pour libérer N places, et les
// règles d'exclusion à recopier en jeu pour les vendre d'un coup.
//
// ⚠️ **Une pièce vaut ce que vaut son MEILLEUR USAGE, une fois comptées les pièces qui font mieux.**
// Pour chaque usage (encaisser, nuker, multi-coups, une propriété seule…), les pièces du même groupe
// (sorte, attribut ou type, principale) se classent ; la note d'une pièce décroît avec son rang,
// parce qu'un artéfact ne se porte que sur un monstre à la fois. On vend les valeurs les plus basses.
//
// ⚠️ Un INTANGIBLE (il se pose sur n'importe quel monstre) et une pièce UTILISÉE (portée, ou dans un
// preset RTA) ne sont jamais proposés. Une pièce utilisée compte dans les rangs, un intangible non :
// il n'appartient à aucun groupe.

import type { ArtifactArchetype, ArtifactDetail, ArtifactKind, ElementKey } from '../types';
import { ARTIFACT_SUB_MAX, artifactScore } from './artifacts';

/* ---- Les usages --------------------------------------------------------------- */

export type Theme = 'multi' | 'encaisse' | 'nuker' | 'nukeS1' | 'nukeS2' | 'nukeS3' | 'supportS1' | 'supportS2' | 'supportS3';
export type NomUsage = { theme: Theme } | { code: number };

interface Usage {
  nom: NomUsage;
  // La sorte qui peut porter ces lignes ; absente : les deux.
  sorte?: ArtifactKind;
  // Combien de pièces un compte équipe à la fois pour cet usage, par groupe : la vitesse à laquelle
  // la valeur décroît avec le rang.
  profondeur: number;
  // Ce que pèse chaque propriété, rapportée à son plafond (`ARTIFACT_SUB_MAX`).
  poids: Record<number, number>;
}

const plage = (de: number, a: number) => Array.from({ length: a - de + 1 }, (_, i) => de + i);
const chacun = (codes: number[], poids = 1): Record<number, number> => Object.fromEntries(codes.map((c) => [c, poids]));

export const CODES_PROPORTIONNELS = plage(218, 221);
const DEGATS_INFLIGES = plage(300, 304);
const DEGATS_RECUS = plage(305, 309);
const CODES = Object.keys(ARTIFACT_SUB_MAX).map(Number);
// La sorte d'une propriété : 300 à 399, les artéfacts d'attribut ; 400 et plus, ceux de type.
const sorteDuCode = (code: number): ArtifactKind | undefined => (code >= 400 ? 'archetype' : code >= 300 ? 'element' : undefined);
// Les propriétés que presque aucun monstre ne cherche pour elles-mêmes.
const RARES = new Set([200, 201, 202, 204, 205, 208, 209, 216, 217]);

const USAGES: Usage[] = [
  ...CODES.map((code): Usage => ({ nom: { code }, sorte: sorteDuCode(code), profondeur: RARES.has(code) ? 1 : 3, poids: { [code]: 1 } })),
  { nom: { theme: 'multi' }, profondeur: 6, poids: chacun(CODES_PROPORTIONNELS) },
  { nom: { theme: 'encaisse' }, sorte: 'element', profondeur: 6, poids: { ...chacun(DEGATS_RECUS), 214: 0.7, 218: 0.5 } },
  { nom: { theme: 'nuker' }, sorte: 'element', profondeur: 5, poids: { ...chacun(DEGATS_INFLIGES), 224: 0.8, 222: 0.8, 219: 0.6, 221: 0.5 } },
  ...([1, 2, 3] as const).flatMap((s): Usage[] => [
    // Dégâts crit de la compétence ; 410, « Compétence 3/4 », sert la troisième.
    { nom: { theme: `nukeS${s}` }, sorte: 'archetype', profondeur: 3, poids: { [399 + s]: 1, ...chacun(s === 3 ? [410] : []), 411: 0.6, 224: 0.8, 222: 0.8, 219: 0.6, 221: 0.5 } },
    // Soins et précision d'une même compétence : un support qui soigne et pose des effets.
    { nom: { theme: `supportS${s}` }, sorte: 'archetype', profondeur: 3, poids: { [403 + s]: 1, [406 + s]: 1, 206: 0.5, 214: 0.5 } },
  ]),
];

const note = (art: ArtifactDetail, u: Usage) =>
  art.subs.reduce((s, l) => s + (u.poids[l.code] && ARTIFACT_SUB_MAX[l.code] ? (u.poids[l.code] * l.value) / ARTIFACT_SUB_MAX[l.code] : 0), 0);

/* ---- La valeur de chaque pièce -------------------------------------------------- */

export type Cible = Exclude<ElementKey, 'unknown'> | ArtifactArchetype;
export const cibleDe = (art: ArtifactDetail): Cible | null => (art.kind === 'element' ? (art.element as Cible) : art.archetype) ?? null;

export interface PieceJugee {
  art: ArtifactDetail;
  valeur: number;
  // Son meilleur usage, et sa place parmi les pièces du même groupe : `rang` 15, quatorze font mieux.
  // `null` : aucune ligne connue.
  usage: NomUsage | null;
  rang: number;
  sur: number;
}

export function jugerArtefacts(artifacts: readonly ArtifactDetail[]): PieceJugee[] {
  const groupes = new Map<string, ArtifactDetail[]>();
  for (const a of artifacts) {
    if (a.intangible) continue;
    const cle = `${a.kind}|${cibleDe(a)}|${a.main.code}`;
    const g = groupes.get(cle);
    if (g) g.push(a);
    else groupes.set(cle, [a]);
  }
  const juges: PieceJugee[] = [];
  for (const groupe of groupes.values()) {
    const parPiece = new Map(groupe.map((art) => [art, { art, valeur: 0, usage: null, rang: 0, sur: 0 } as PieceJugee]));
    for (const u of USAGES) {
      if (u.sorte && u.sorte !== groupe[0].kind) continue;
      const classe = groupe
        .map((art) => ({ art, n: note(art, u) }))
        .filter((x) => x.n > 0)
        // À égalité, le score puis l'identifiant : de deux jumeaux, un seul garde la bonne place.
        .sort((a, b) => b.n - a.n || artifactScore(b.art) - artifactScore(a.art) || a.art.id - b.art.id);
      classe.forEach(({ art, n }, i) => {
        const j = parPiece.get(art)!;
        const valeur = n * Math.exp(-i / u.profondeur);
        if (valeur > j.valeur) Object.assign(j, { valeur, usage: u.nom, rang: i + 1, sur: classe.length });
      });
    }
    juges.push(...parPiece.values());
  }
  return juges;
}

/* ---- Les pièces à vendre --------------------------------------------------------- */

// Les artéfacts dont le joueur se sert : `portes`, posés sur un monstre de la box ; `rta`, dans un
// preset RTA (une pièce d'un preset peut dormir dans l'inventaire).
export interface ArtefactsUtilises {
  portes?: ReadonlySet<number>;
  rta?: ReadonlySet<number>;
}

// Seul un 6★ porte un artéfact : la box importée (les 6★) les a tous.
export const artefactsPortes = (box: readonly { gear?: { artifacts: readonly Pick<ArtifactDetail, 'id'>[] } }[]): ReadonlySet<number> =>
  new Set(box.flatMap((b) => (b.gear?.artifacts ?? []).map((a) => a.id)).filter((id) => id > 0));

export interface Tri {
  // Les pièces qu'on peut proposer, de la moins utile à la plus utile.
  vendables: PieceJugee[];
  portes: number;
  // Rangées dans l'inventaire et jamais proposées : le jeu, lui, peut les sélectionner.
  presetsRanges: ArtifactDetail[];
  intangiblesRanges: ArtifactDetail[];
}

export function trierArtefacts(artifacts: readonly ArtifactDetail[], { portes, rta }: ArtefactsUtilises = {}): Tri {
  const ranges = artifacts.filter((a) => !portes?.has(a.id));
  return {
    vendables: jugerArtefacts(artifacts)
      .filter((j) => !portes?.has(j.art.id) && !rta?.has(j.art.id))
      .sort((a, b) => a.valeur - b.valeur || a.art.id - b.art.id),
    portes: artifacts.length - ranges.length,
    presetsRanges: ranges.filter((a) => !a.intangible && rta?.has(a.id)),
    intangiblesRanges: ranges.filter((a) => a.intangible),
  };
}

/* ---- Les règles d'exclusion du jeu ------------------------------------------------- */

// Les « Paramètres d'exclusion de la vente » du jeu : huit règles au plus, et une pièce qui en
// remplit UNE est gardée. Une règle dit les attributs ou les types, des propriétés avec une valeur
// minimale chacune, et combien doivent y être.
export const REGLES_MAX = 8;

export interface RegleExclusion {
  sorte: ArtifactKind;
  cibles: Cible[];
  lignes: { code: number; minimum: number }[];
  // Combien de ces propriétés la pièce doit avoir.
  nombre: number;
}

export interface FiltreDeVente {
  regles: RegleExclusion[];
  // Ce qu'elles laissent partir, de la pièce la plus utile à la moins utile.
  vendues: PieceJugee[];
}

// Combien de pièces à retirer de la sélection on montre : au-delà, le geste n'est plus « d'un coup ».
export const RETRAITS_MAX = 20;

// Ce que les règles laisseraient partir à tort : les pièces d'un preset RTA et les intangibles
// rangés, puis les plus utiles de celles qui ne sont pas parmi les `places` moins utiles.
// ⚠️ Un intangible n'est jamais supposé gardé : rien ne dit si une règle d'attribut ou de type le
// reconnaît.
export function aRetirer(tri: Tri, filtre: FiltreDeVente, places: number) {
  const moinsUtiles = new Set(tri.vendables.slice(0, places));
  return {
    presets: tri.presetsRanges.filter((a) => !filtre.regles.some((r) => regleGarde(r, a))),
    intangibles: tri.intangiblesRanges,
    utiles: filtre.vendues.filter((j) => !moinsUtiles.has(j)).slice(0, RETRAITS_MAX),
  };
}

// Les parts du plafond essayées comme valeur minimale.
const PARTS = [0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.65, 0.75];
const ESSAIS = 40;
// Les familles de propriétés d'une règle. ⚠️ Courtes : chacune se recopie à la main en jeu.
const FAMILLES: Record<ArtifactKind, number[][]> = {
  element: [CODES_PROPORTIONNELS, DEGATS_RECUS, [...DEGATS_RECUS, 214, 218], DEGATS_INFLIGES, [...DEGATS_INFLIGES, 222, 224, 219]],
  archetype: [CODES_PROPORTIONNELS, [400, 401, 402, 410, 411], [400, 401, 402, 410, 411, 222, 224, 219], plage(404, 409), [...plage(404, 409), 206, 214]],
};
// ⚠️ La valeur telle que le jeu l'affiche et la fait saisir : entière, sauf les dégâts selon les PV
// (0,3 % par amélioration), au dixième.
const minimumDe = (code: number, part: number) =>
  code === 218 ? Math.max(0.1, Math.round(ARTIFACT_SUB_MAX[code] * part * 10) / 10) : Math.max(1, Math.round(ARTIFACT_SUB_MAX[code] * part));

// La première valeur saisissable au-dessus de `valeur`.
const minimumAuDela = (code: number, valeur: number) => (code === 218 ? Math.floor(valeur * 10 + 1e-6 + 1) / 10 : Math.floor(valeur + 1e-6) + 1);

export function regleGarde(regle: RegleExclusion, art: ArtifactDetail): boolean {
  if (art.kind !== regle.sorte || !regle.cibles.includes(cibleDe(art)!)) return false;
  let n = 0;
  for (const l of art.subs) if (regle.lignes.some((r) => r.code === l.code && l.value >= r.minimum)) n++;
  return n >= regle.nombre;
}

// Les huit règles qui gardent le plus de valeur en laissant partir `places` pièces au plus — un peu
// davantage quand huit règles ne suffisent pas à garder tout le reste.
//
// Chaque pièce gardée rapporte sa valeur et coûte `prix`, une place : on prend une règle après
// l'autre, celle qui rapporte le plus sur ce qui n'est pas encore gardé, avec les seuls attributs ou
// types où elle rapporte.
export function filtreDeVente(vendables: readonly PieceJugee[], places: number): FiltreDeVente {
  const n = vendables.length;
  const cibles = [...new Set(vendables.map((j) => cibleDe(j.art)!))];
  const cibleDeLaPiece = vendables.map((j) => cibles.indexOf(cibleDe(j.art)!));

  // Chaque règle possible, tous attributs ou types confondus, et les pièces qui la remplissent.
  const candidates: { regle: RegleExclusion; pieces: number[] }[] = [];
  for (const sorte of ['element', 'archetype'] as const) {
    const seules = CODES.filter((c) => (sorteDuCode(c) ?? sorte) === sorte).map((c) => [c]);
    const toutes = cibles.filter((_, i) => vendables.some((j, k) => cibleDeLaPiece[k] === i && j.art.kind === sorte));
    for (const codes of [...seules, ...FAMILLES[sorte]])
      for (const part of PARTS)
        for (let nombre = 1; nombre <= Math.min(3, codes.length); nombre++) {
          const regle: RegleExclusion = { sorte, cibles: toutes, nombre, lignes: codes.map((code) => ({ code, minimum: minimumDe(code, part) })) };
          const pieces: number[] = [];
          vendables.forEach((j, i) => regleGarde(regle, j.art) && pieces.push(i));
          if (pieces.length) candidates.push({ regle, pieces });
        }
  }

  // Une règle et les pièces qu'elle garde.
  type Retenue = { regle: RegleExclusion; pieces: number[] };
  const essayer = (prix: number): Retenue[] => {
    const gardee = new Uint8Array(n);
    const retenues: Retenue[] = [];
    while (retenues.length < REGLES_MAX) {
      let meilleur = { gain: 0, candidate: null as Retenue | null, gains: [] as number[] };
      for (const candidate of candidates) {
        const gains = new Array<number>(cibles.length).fill(0);
        for (const i of candidate.pieces) if (!gardee[i]) gains[cibleDeLaPiece[i]] += vendables[i].valeur - prix;
        const gain = gains.reduce((s, x) => s + Math.max(0, x), 0);
        if (gain > meilleur.gain) meilleur = { gain, candidate, gains };
      }
      if (!meilleur.candidate) break;
      const { candidate, gains } = meilleur;
      const pieces = candidate.pieces.filter((i) => gains[cibleDeLaPiece[i]] > 0);
      for (const i of pieces) gardee[i] = 1;
      retenues.push({ regle: { ...candidate.regle, cibles: cibles.filter((_, c) => gains[c] > 0) }, pieces });
    }
    return retenues;
  };

  // Combien de règles gardent chaque pièce.
  const couverture = (retenues: Retenue[]) => {
    const k = new Uint8Array(n);
    for (const r of retenues) for (const i of r.pieces) k[i]++;
    return k;
  };
  const partent = (k: Uint8Array) => k.reduce((s, x) => s + (x ? 0 : 1), 0);

  // ⚠️ Des prix répartis sur le stock, pas une dichotomie : le nombre de pièces vendues ne monte pas
  // toujours avec le prix. On retient l'essai qui en vend le plus sans dépasser `places`.
  let retenues = essayer(0);
  let vendu = partent(couverture(retenues));
  for (let e = 1; e <= ESSAIS; e++) {
    // `vendables` est trié : la valeur de la pièce à cette place du stock.
    const essai = essayer(vendables[Math.floor(((n - 1) * e) / ESSAIS)]?.valeur ?? 0);
    const v = partent(couverture(essai));
    if (v <= places ? v > vendu || vendu > places : v < vendu) [retenues, vendu] = [essai, v];
  }

  // ⚠️ Une même part du plafond pour toutes les lignes tient par paliers : on finit en resserrant,
  // une règle à la fois, la valeur minimale d'une ligne ou la liste des attributs ou types — ce qui
  // lâche les pièces de moindre valeur, tant que `places` n'est pas dépassé.
  for (;;) {
    const k = couverture(retenues);
    let moindre = { moyenne: Infinity, r: -1, suite: null as Retenue | null, lachees: 0 };
    retenues.forEach(({ regle, pieces }, r) => {
      const seules = pieces.filter((i) => k[i] === 1);
      const essais: RegleExclusion[] = regle.cibles.map((c) => ({ ...regle, cibles: regle.cibles.filter((x) => x !== c) }));
      regle.lignes.forEach(({ code, minimum }, l) => {
        const valeurs = seules.flatMap((i) => vendables[i].art.subs.filter((s) => s.code === code && s.value >= minimum).map((s) => s.value));
        if (!valeurs.length) return;
        const releve = minimumAuDela(code, Math.min(...valeurs));
        essais.push({ ...regle, lignes: regle.lignes.map((x, i) => (i === l ? { code, minimum: releve } : x)) });
      });
      for (const essai of essais) {
        const lachees = seules.filter((i) => !regleGarde(essai, vendables[i].art));
        if (!lachees.length || vendu + lachees.length > places) continue;
        const moyenne = lachees.reduce((s, i) => s + vendables[i].valeur, 0) / lachees.length;
        if (moyenne < moindre.moyenne)
          moindre = { moyenne, r, lachees: lachees.length, suite: { regle: essai, pieces: pieces.filter((i) => regleGarde(essai, vendables[i].art)) } };
      }
    });
    const { suite, r, lachees } = moindre;
    if (!suite) break;
    vendu += lachees;
    retenues = retenues.map((x, i) => (i === r ? suite : x)).filter((x) => x.pieces.length);
  }
  const k = couverture(retenues);
  return { regles: retenues.map((r) => r.regle), vendues: vendables.filter((_, i) => !k[i]).reverse() };
}
