// Le runage d'une offense contre une défense visée
// (docs/02-app/siege/feat-recommandations/defenses-visees.md § « Un runage par défense ») :
// le deck garde son runage de base, chaque défense n'ajuste que ce qui change
// (décision de l'utilisateur : ni runages nommés, ni copie complète par défense).
//
// ⚠️ **On édite le runage fusionné, on garde la différence** : l'écran montre et
// édite le runage contre une défense comme un runage entier ; `ajustementDepuis`
// n'en retient que ce qui diffère de la base. Un ajustement égal à la base
// disparaît de lui-même.
// ⚠️ **Rattaché au monstre**, pas à sa place (`RecoAjustement.com2usId`).
// Calcul pur, testé (tests/reco-runage.test.ts).

import type { ArtifactKind, RecoAjustement, RecoCounter, RecoDeck, RecoSlot, RecoStatKey } from '../types';
import { toursUniques } from './recoOrdre';

const KINDS: ArtifactKind[] = ['element', 'archetype'];

const memesSets = (a: string[][], b: string[][]) => JSON.stringify(normaliserSets(a)) === JSON.stringify(normaliserSets(b));
// `[[]]` (aucun set exigé, forme du stockage) et `[]` disent la même chose.
const normaliserSets = (s: string[][]) => (s.length === 0 ? [[]] : s);
const memesCodes = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

// L'ajustement de ce monstre contre cette défense, s'il en a un.
export function ajustementDe(counter: RecoCounter | null | undefined, com2usId: number | null): RecoAjustement | null {
  if (!counter?.ajustements || com2usId === null) return null;
  return counter.ajustements.find((a) => a.com2usId === com2usId) ?? null;
}

// Un monstre, son runage de base et son ajustement fusionnés.
export function slotAjuste(base: RecoSlot, a: RecoAjustement | null | undefined): RecoSlot {
  if (!a || base.com2usId === null || a.com2usId !== base.com2usId) return base;
  const stats = { ...base.stats };
  for (const [k, v] of Object.entries(a.stats ?? {}) as [RecoStatKey, number | null][]) {
    if (v === null) delete stats[k];
    else stats[k] = v;
  }
  const artifacts = { ...base.artifacts };
  for (const kind of KINDS) if (a.artifacts?.[kind]) artifacts[kind] = [...a.artifacts[kind]!];
  const out: RecoSlot = { ...base, stats, artifacts, setOptions: a.setOptions ? a.setOptions.map((o) => [...o]) : base.setOptions };
  if (a.tour === null) delete out.tour;
  else if (a.tour !== undefined) out.tour = a.tour;
  return out;
}

// Le runage de l'offense contre cette défense (`null` : la base). L'ordre de tour
// fusionné reste sans doublon, comme celui de la base. ⚠️ **Un rang ajusté
// l'emporte sur un rang hérité** : « Loren premier contre cette défense » retire son
// rang à celui qui l'avait dans la base, jamais l'inverse.
export function runageContre(deck: Pick<RecoDeck, 'slots'>, counter: RecoCounter | null | undefined): RecoSlot[] {
  if (!counter?.ajustements?.length) return deck.slots;
  const fusionnes = deck.slots.map((s) => slotAjuste(s, ajustementDe(counter, s.com2usId)));
  const ajuste = deck.slots.map((s) => ajustementDe(counter, s.com2usId)?.tour !== undefined);
  const pris = new Set(fusionnes.flatMap((s, i) => (ajuste[i] && s.tour !== undefined ? [s.tour] : [])));
  const sansConflit = fusionnes.map((s, i) => (!ajuste[i] && s.tour !== undefined && pris.has(s.tour) ? { ...s, tour: undefined } : s));
  return toursUniques(sansConflit.map((s) => (s.tour === undefined ? (({ tour: _t, ...r }) => r)(s) : s)));
}

// Ce qu'un runage voulu change à la base d'un monstre : seulement ce qui diffère.
// `null` : rien — le runage de base tel quel.
export function ajustementDepuis(base: RecoSlot, voulu: RecoSlot): RecoAjustement | null {
  if (base.com2usId === null || voulu.com2usId !== base.com2usId) return null;
  const a: RecoAjustement = { com2usId: base.com2usId };
  const stats: Partial<Record<RecoStatKey, number | null>> = {};
  for (const k of new Set([...Object.keys(base.stats), ...Object.keys(voulu.stats)]) as Set<RecoStatKey>) {
    if (base.stats[k] !== voulu.stats[k]) stats[k] = voulu.stats[k] ?? null;
  }
  if (Object.keys(stats).length) a.stats = stats;
  if (!memesSets(base.setOptions, voulu.setOptions)) a.setOptions = voulu.setOptions.map((o) => [...o]);
  const artifacts: Partial<Record<ArtifactKind, number[]>> = {};
  for (const kind of KINDS) if (!memesCodes(base.artifacts[kind], voulu.artifacts[kind])) artifacts[kind] = [...voulu.artifacts[kind]];
  if (Object.keys(artifacts).length) a.artifacts = artifacts;
  if (base.tour !== voulu.tour) a.tour = voulu.tour ?? null;
  return Object.keys(a).length > 1 ? a : null;
}

// La défense, ses ajustements recalculés depuis le runage voulu contre elle (le
// runage fusionné, édité à l'écran). Un monstre dont rien ne diffère n'en porte
// pas ; aucun : le champ disparaît.
export function avecRunage(counter: RecoCounter, base: readonly RecoSlot[], voulu: readonly RecoSlot[]): RecoCounter {
  const ajustements = base.flatMap((b, i) => {
    const a = voulu[i] ? ajustementDepuis(b, voulu[i]) : null;
    return a ? [a] : [];
  });
  const { ajustements: _ancien, ...sans } = counter;
  return ajustements.length ? { ...sans, ajustements } : sans;
}

// Les ajustements d'une défense qui portent encore sur un monstre du deck : un
// monstre retiré emporte le sien (à l'écriture du fichier, à la fusion).
export function ajustementsUtiles(counter: RecoCounter, slots: readonly RecoSlot[]): RecoAjustement[] {
  const ids = new Set(slots.map((s) => s.com2usId).filter((id): id is number => id !== null));
  return (counter.ajustements ?? []).filter((a) => ids.has(a.com2usId));
}

// Ce qui est ajusté pour un monstre contre une défense : de quoi le marquer à
// l'écran. Seul ce qui diffère réellement de la base compte.
export interface MarquesAjustement {
  stats: Set<RecoStatKey>;
  sets: boolean;
  artifacts: Set<ArtifactKind>;
  tour: boolean;
}
export function marquesAjustement(base: RecoSlot, counter: RecoCounter | null | undefined): MarquesAjustement {
  const a = ajustementDepuis(base, slotAjuste(base, ajustementDe(counter, base.com2usId)));
  return {
    stats: new Set(Object.keys(a?.stats ?? {}) as RecoStatKey[]),
    sets: a?.setOptions !== undefined,
    artifacts: new Set(Object.keys(a?.artifacts ?? {}) as ArtifactKind[]),
    tour: a?.tour !== undefined,
  };
}

// Les runages d'un deck : la base, puis celui de chaque défense qui l'ajuste
// (une défense sans ajustement joue la base). Pour la confrontation au compte :
// le deck est bon si au moins UN de ses runages est respecté (décision de
// l'utilisateur).
export interface Runage {
  // `null` : le runage de base.
  contre: RecoCounter | null;
  slots: RecoSlot[];
}
export function runagesDuDeck(deck: Pick<RecoDeck, 'slots' | 'counters'>): Runage[] {
  return [
    { contre: null, slots: deck.slots },
    ...deck.counters.filter((c) => ajustementsUtiles(c, deck.slots).length > 0).map((c) => ({ contre: c, slots: runageContre(deck, c) })),
  ];
}
