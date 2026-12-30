// Le tri des artéfacts (src/lib/triArtefacts.ts) : la valeur d'une pièce, les pièces proposées et les
// règles d'exclusion du jeu, sur des stocks fabriqués. Aucune donnée réelle.

import { ARTIFACT_SUB_MAX, artifactScore } from '../src/lib/artifacts';
import { aRetirer, artefactsPortes, filtreDeVente, jugerArtefacts, regleGarde, REGLES_MAX, RETRAITS_MAX, trierArtefacts } from '../src/lib/triArtefacts';
import type { ArtifactArchetype, ArtifactDetail, EffectLine, ElementKey } from '../src/types';
import { egal, ok, titre } from './outils';

const e = (code: number, value: number, rolls = 0): EffectLine => ({ code, value, rolls });
let n = 0;
const arte = (a: Partial<ArtifactDetail>): ArtifactDetail => ({ id: ++n, kind: 'element', element: 'water', level: 15, rarity: 5, main: { code: 100, value: 1500 }, subs: [], ...a });
const juge = (arts: ArtifactDetail[], art: ArtifactDetail) => jugerArtefacts(arts).find((j) => j.art === art)!;

// Un stock tiré au hasard, toujours le même.
function stock(taille: number): ArtifactDetail[] {
  let graine = 7;
  const alea = () => (graine = (graine * 48271) % 2147483647) / 2147483647;
  const un = <T,>(l: readonly T[]) => l[Math.floor(alea() * l.length)];
  const codes = Object.keys(ARTIFACT_SUB_MAX).map(Number);
  return Array.from({ length: taille }, () => {
    const attribut = alea() < 0.5;
    const possibles = codes.filter((c) => c < 300 || c < 400 === attribut);
    const choisis = new Set<number>();
    while (choisis.size < 4) choisis.add(un(possibles));
    const subs = [...choisis].map((c) => e(c, ARTIFACT_SUB_MAX[c] * 0.18));
    for (let i = 0; i < 4; i++) {
      const s = un(subs);
      s.value += ARTIFACT_SUB_MAX[s.code] * (0.14 + 0.06 * alea());
      s.rolls = (s.rolls ?? 0) + 1;
    }
    return arte({
      kind: attribut ? 'element' : 'archetype',
      element: attribut ? un<ElementKey>(['water', 'fire', 'wind', 'light', 'dark']) : undefined,
      archetype: attribut ? undefined : un<ArtifactArchetype>(['attack', 'defense', 'hp', 'support']),
      main: { code: un([100, 101, 102]), value: 100 },
      subs: subs.map((s) => ({ ...s, value: s.code === 218 ? Math.round(s.value * 10) / 10 : Math.round(s.value) })),
    });
  });
}

export function testTriArtefactsUsages() {
  titre('tri des artéfacts — le meilleur usage');
  const multi = arte({ subs: [e(218, 0.9, 2), e(219, 9, 1), e(221, 90, 1), e(210, 3)] });
  egal(juge([multi], multi).usage, { theme: 'multi' }, 'trois lignes de dégâts proportionnels : le multi-coups');
  const encaisse = arte({ subs: [e(305, 15, 2), e(306, 15, 2), e(214, 8, 1), e(210, 3)] });
  egal(juge([encaisse], encaisse).usage, { theme: 'encaisse' }, 'deux réductions et des dégâts crit reçus : encaisser');
  const support = arte({ kind: 'archetype', element: undefined, archetype: 'support', subs: [e(406, 18, 2), e(409, 15, 1), e(204, 4), e(210, 3)] });
  egal(juge([support], support).usage, { theme: 'supportS3' }, 'soins et précision de la même compétence : un support');
  const bombe = arte({ subs: [e(210, 18, 4), e(204, 4), e(209, 3), e(216, 5)] });
  egal(juge([bombe], bombe).usage, { code: 210 }, 'une seule belle ligne : la propriété elle-même');

  const faible = arte({ subs: [e(305, 12, 1), e(306, 12, 1), e(204, 4), e(209, 3)] });
  const mieux = Array.from({ length: 5 }, () => arte({ subs: [e(305, 20, 3), e(306, 12, 1), e(204, 5), e(209, 4)] }));
  const seule = juge([faible], faible);
  const battue = juge([faible, ...mieux], faible);
  ok(battue.valeur < seule.valeur && battue.rang === 6 && battue.sur === 6, `cinq pièces font mieux pour le même usage : elle vaut moins (${battue.valeur.toFixed(2)} contre ${seule.valeur.toFixed(2)})`);
  const ailleurs = mieux.map((a) => ({ ...a, main: { code: 101, value: 100 } }));
  egal(juge([faible, ...ailleurs], faible).valeur, seule.valeur, 'une autre principale, un autre groupe : sans effet sur elle');
  const jumelles = [arte({ subs: faible.subs }), arte({ subs: faible.subs })];
  const [a, b] = jumelles.map((x) => juge(jumelles, x).valeur);
  ok(a > b, 'de deux jumelles, une seule garde la bonne place');
  egal(juge([arte({ subs: [] })], arte({})), undefined, 'une pièce hors du stock n’est pas jugée');
  const vide = arte({ subs: [e(203, 10)] });
  egal([juge([vide], vide).usage, juge([vide], vide).valeur], [null, 0], 'aucune propriété au plafond connu : sans usage, valeur nulle');
}

export function testTriArtefactsVendables() {
  titre('tri des artéfacts — les pièces proposées');
  const arts = stock(200);
  const intangible = arte({ intangible: true, subs: [e(204, 3)] });
  const [porte, preset, portePreset] = arts;
  const tri = trierArtefacts([...arts, intangible], { portes: new Set([porte.id, portePreset.id]), rta: new Set([preset.id, portePreset.id]) });
  const proposees = new Set(tri.vendables.map((j) => j.art));
  ok(![porte, preset, portePreset, intangible].some((a) => proposees.has(a)), 'ni portée, ni d’un preset RTA, ni intangible');
  egal([tri.vendables.length, tri.portes, tri.presetsRanges, tri.intangiblesRanges], [197, 2, [preset], [intangible]], 'chacune comptée une fois');
  ok(tri.vendables.every((j, i, l) => i === 0 || l[i - 1].valeur <= j.valeur), 'de la moins utile à la plus utile');
  const paire = [arte({ subs: [e(210, 18, 4)] }), arte({ subs: [e(210, 10, 2)] })];
  egal(trierArtefacts(paire, { portes: new Set([paire[0].id]) }).vendables[0].rang, 2, 'une pièce portée compte dans les rangs des autres');
  egal([...artefactsPortes([{ gear: { artifacts: [{ id: 5 }, { id: 0 }] } }, {}])], [5], 'les artéfacts portés : ceux de la box');
  egal(trierArtefacts([]).vendables, [], 'aucun artéfact : rien');
}

export function testTriArtefactsFiltre() {
  titre('tri des artéfacts — les huit règles du jeu');
  const { vendables } = trierArtefacts(stock(2000));
  const parScore = [...vendables].sort((a, b) => artifactScore(a.art) - artifactScore(b.art));
  const somme = (l: typeof vendables) => l.reduce((s, j) => s + j.valeur, 0);
  for (const places of [200, 300]) {
    const { regles, vendues } = filtreDeVente(vendables, places);
    ok(regles.length <= REGLES_MAX && regles.every((r) => r.cibles.length > 0 && r.nombre >= 1 && r.nombre <= r.lignes.length), `${places} places : ${regles.length} règles complètes`);
    ok(vendues.length <= places && vendues.length >= places * 0.95, `${places} places : ${vendues.length} pièces partent`);
    const gardees = vendables.filter((j) => regles.some((r) => regleGarde(r, j.art)));
    egal(gardees.length + vendues.length, vendables.length, 'les règles recopiées gardent exactement le reste');
    const [regle, score] = [somme(vendues), somme(parScore.slice(0, vendues.length))];
    ok(regle < score, `elles gardent l’utile : ${regle.toFixed(0)} de valeur vendue, ${score.toFixed(0)} en triant par score`);
    ok(regles.every((r) => r.lignes.every((l) => (l.code === 218 ? Number.isInteger(Math.round(l.minimum * 1e6) / 1e5) : Number.isInteger(l.minimum)))), 'des valeurs que le jeu fait saisir');
  }
  const peu = filtreDeVente(vendables, 1);
  ok(peu.vendues.length >= 1 && peu.regles.length === REGLES_MAX, `une place : huit règles en laissent partir ${peu.vendues.length}, au plus juste`);
  egal(filtreDeVente([], 10), { regles: [], vendues: [] }, 'aucune pièce : aucune règle');

  const regle = { sorte: 'element' as const, cibles: ['water' as const], nombre: 2, lignes: [{ code: 305, minimum: 10 }, { code: 306, minimum: 10 }] };
  const eau = (a: number, b: number) => arte({ subs: [e(305, a), e(306, b)] });
  egal([eau(10, 10), eau(10, 9), { ...eau(12, 12), element: 'fire' as const }].map((a) => regleGarde(regle, a)), [true, false, false], 'une règle : l’attribut, le nombre de propriétés, la valeur minimale comprise');
}

export function testTriArtefactsRetraits() {
  titre('tri des artéfacts — à retirer de la sélection');
  const arts = stock(600);
  const intangible = arte({ intangible: true, subs: [e(210, 18, 4)] });
  const presets = arts.slice(0, 40);
  const tri = trierArtefacts([...arts, intangible], { rta: new Set(presets.map((a) => a.id)) });
  const filtre = filtreDeVente(tri.vendables, 150);
  const r = aRetirer(tri, filtre, 150);
  egal(r.presets, presets.filter((a) => !filtre.regles.some((x) => regleGarde(x, a))), 'les pièces d’un preset RTA qu’aucune règle ne garde');
  egal(r.intangibles, [intangible], 'les intangibles rangés, toujours');
  const moinsUtiles = new Set(tri.vendables.slice(0, 150));
  ok(r.utiles.length <= RETRAITS_MAX && r.utiles.every((j) => !moinsUtiles.has(j) && filtre.vendues.includes(j)), `${r.utiles.length} pièces vendues à tort, jamais une des moins utiles`);
  ok(r.utiles.every((j, i, l) => i === 0 || l[i - 1].valeur >= j.valeur), 'la plus utile d’abord');
}
