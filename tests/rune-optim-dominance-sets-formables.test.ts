// La dominance face aux sets formables : un set qui peut se former n'est
// jamais remplacé par la rune d'un autre set, même quand son effet ne sert
// pas la recherche (décision de l'utilisateur, 2026-12-15 : un build
// Despair + Revenge ne doit pas disparaître parce qu'un Will aux stats un peu
// meilleures existe).
//
// Discipline `algo-verify` : un ORACLE exhaustif indépendant, sur le pool
// AVANT préparation, contre le vrai étage de dominance (`prepareSearch`,
// observateur `onStage`). L'oracle partage `computeStats` (fiche) et
// `activeSets` (sets complets, Intangible comprise), rien d'autre : il
// n'appelle ni `contexteDominance` ni `pruneDominated`.
//
// La garantie jugée : pour CHAQUE build valide du pool entier, un build
// valide du pool après dominance a les MÊMES sets complets et une fiche au
// moins égale sur les huit stats. C'est ce qui rend sûr un tri après coup
// sur n'importe quelle stat et un choix de build par ses sets. Elle ne
// dépend ni de l'objectif ni des sets demandés : chaque scénario en tire
// un, pour le montrer. Aucune condition maximum : sur une stat plafonnée, la
// dominance ne compare que par égalité (`rune-optim-auras-coupes.test.ts`).

import { egal, ok, titre } from './outils';
import { setsSatisfaits } from './rune-optim-auras-coupes.test';
import { activeSets } from '../src/lib/effects';
import type { StatKey } from '../src/lib/effects';
import { computeStats } from '../src/lib/stats';
import { prepareSearch } from '../src/lib/runeBuildOptim';
import type { Objective, SearchParams } from '../src/lib/runeBuildOptim';
import { mulberry32, randomPool, randomRune } from '../scripts/lib/randomPool';
import type { BaseStats, RuneDetail } from '../src/types';

const BASE: BaseStats = { hp: 10000, atk: 700, def: 600, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 };
const CLES: StatKey[] = ['hp', 'atk', 'def', 'spd', 'cr', 'cd', 'res', 'acc'];
// Des sets sans effet de fiche (Will, Despair, Revenge, Shield, Violent) et
// à bonus de fiche (Energy, Swift, Fatal), 2 et 4 pièces.
const SETS = ['violent', 'will', 'despair', 'revenge', 'shield', 'energy', 'swift', 'fatal'];
const COMBOS: string[][] = [[], ['will'], ['despair'], ['violent'], ['violent', 'will']];
const OBJECTIFS: [Objective, StatKey[] | undefined][] = [['efficience', undefined], ['vitesse', undefined], ['ehp', undefined], ['degats_reels', ['atk', 'cd']]];

interface Scenario {
  nom: string;
  params: SearchParams;
}

function scenario(seed: number): Scenario {
  const rng = mulberry32(seed);
  const joker = seed % 3 === 0;
  const pool = randomPool(rng, 3, SETS);
  // Un CLONE par emplacement, d'un autre set, identifiant plus grand : aux
  // mêmes stats une fois sur deux, sinon une sous-propriété affaiblie d'un
  // point. Sans lui, des sous-propriétés tirées au hasard ne se dominent
  // presque jamais d'un set à l'autre.
  for (let slot = 1; slot <= 6; slot++) {
    const source = pool.filter((r) => r.slot === slot)[Math.floor(rng() * 3)];
    const autres = SETS.filter((x) => x !== source.set);
    const affaiblie = rng() < 0.5;
    pool.push({
      ...source,
      id: 100 + slot,
      set: autres[Math.floor(rng() * autres.length)],
      subs: source.subs.map((x, i) => (affaiblie && i === 0 ? { ...x, value: x.value - 1 } : x)),
    });
  }
  if (joker) pool.push(randomRune(200, 1 + Math.floor(rng() * 6), rng, ['intangible']));
  const sets = COMBOS[Math.floor(rng() * COMBOS.length)];
  const [objective, objectiveStats] = OBJECTIFS[Math.floor(rng() * OBJECTIFS.length)];
  return {
    nom: `seed ${seed} sets=${JSON.stringify(sets)} ${objective}${joker ? ' +Intangible' : ''}`,
    params: {
      base: BASE, artifacts: [], pool, requirement: { sets, minStats: {} }, metric: 'eff', objective, objectiveStats,
      maxMs: 120000, maxCollected: 1_000_000, slotFilterCap: 200, bucketCap: 100000,
    },
  };
}

function apresDominance(p: SearchParams): Set<number> {
  let ids = new Set<number>();
  prepareSearch(p, (etage, listes) => { if (etage === 'dominance') ids = new Set(listes.flat().map((r) => r.id)); });
  return ids;
}

// Chaque build valide (sets demandés complets) du produit des six
// emplacements, avec la signature de ses sets complets.
function buildsValides(pool: RuneDetail[], demandes: string[]): { runes: RuneDetail[]; signature: string }[] {
  const parSlot: RuneDetail[][] = [[], [], [], [], [], []];
  for (const r of pool) parSlot[r.slot - 1].push(r);
  const out: { runes: RuneDetail[]; signature: string }[] = [];
  const courant: RuneDetail[] = [];
  const parcourir = (i: number) => {
    if (i === 6) {
      const actifs = activeSets(courant.map((r) => r.set));
      if (setsSatisfaits(demandes, actifs)) out.push({ runes: [...courant], signature: [...actifs].sort().join('+') });
      return;
    }
    for (const r of parSlot[i]) {
      courant.push(r);
      parcourir(i + 1);
      courant.pop();
    }
  };
  parcourir(0);
  return out;
}

function fiche(runes: RuneDetail[]): number[] {
  const stats = computeStats({ base: BASE, runes, artifacts: [], relic: undefined });
  return CLES.map((k) => stats.find((x) => x.key === k)?.total ?? 0);
}

export function testDominanceSetsFormables() {
  titre('Dominance · sets formables jamais remplacés — oracle exhaustif (seeds 7100..7159)');
  let scenarios = 0;
  let retirees = 0;
  let touches = 0;
  const pertes: string[] = [];
  for (let s = 0; s < 60; s++) {
    const { nom, params } = scenario(7100 + s);
    const gardees = apresDominance(params);
    retirees += params.pool.length - gardees.size;
    const valides = buildsValides(params.pool, params.requirement.sets);
    if (valides.length === 0) continue;
    scenarios++;
    // Les builds valides du pool après dominance, par signature de sets.
    const restants = new Map<string, RuneDetail[][]>();
    for (const b of valides) {
      if (!b.runes.every((r) => gardees.has(r.id))) continue;
      const liste = restants.get(b.signature) ?? [];
      liste.push(b.runes);
      restants.set(b.signature, liste);
    }
    const memo = new Map<RuneDetail[], number[]>();
    const ficheDe = (runes: RuneDetail[]) => {
      let f = memo.get(runes);
      if (!f) memo.set(runes, (f = fiche(runes)));
      return f;
    };
    for (const b of valides) {
      if (b.runes.every((r) => gardees.has(r.id))) continue;
      touches++;
      const cible = fiche(b.runes);
      const couvert = (restants.get(b.signature) ?? []).some((runes) => ficheDe(runes).every((v, i) => v >= cible[i]));
      if (!couvert) pertes.push(`${nom} : build ${b.runes.map((r) => r.id).join(',')} (${b.signature || 'aucun set'})`);
    }
  }
  ok(scenarios >= 25, `${scenarios} scénarios avec au moins un build valide, sur 60 seeds`);
  ok(retirees > 0 && touches > 0, `la dominance agit : ${retirees} rune(s) retirée(s), ${touches} build(s) valide(s) qui en utilisent une`);
  egal(pertes.slice(0, 5), [], `chaque build valide touché garde un remplaçant valide aux mêmes sets complets et à la fiche au moins égale (${pertes.length} perte(s))`);
}
