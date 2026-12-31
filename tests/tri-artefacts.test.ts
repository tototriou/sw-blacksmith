// Le tri des artéfacts (src/lib/triArtefacts.ts) : garder, regarder, vendre, sur des stocks
// fabriqués. Aucune donnée réelle.

import { ARTIFACT_SUB_MAX } from '../src/lib/artifacts';
import { CLE_CHOIX_TRI, lireChoixTri } from '../src/hooks/useChoixTri';
import { CLES_SESSION } from '../src/lib/session';
import { AMELIORATIONS_QUAD, artefactsDesEquipes, CODES_AU_ROLL, artefactsPortes, BATTU_PAR, coherence, PENALITE_PRINCIPALE, PIECES_JOUEES_MINIMUM, PLACES_TOUJOURS, trierArtefacts, type ContexteTri, type MonstreJouable } from '../src/lib/triArtefacts';
import { garderEnPlace, SANS_VENTE, suivreVentes } from '../src/lib/ventesDirect';
import type { IndexCompetences } from '../src/lib/indexCompetences';
import type { ArtifactDetail, EffectLine } from '../src/types';
import { egal, ok, titre } from './outils';

const e = (code: number, value: number, rolls = 0): EffectLine => ({ code, value, rolls });
let n = 0;
const arte = (a: Partial<ArtifactDetail>): ArtifactDetail => ({ id: ++n, kind: 'element', element: 'water', level: 15, rarity: 5, main: { code: 100, value: 1500 }, subs: [], ...a });
// Des monstres également répartis : chaque attribut et chaque type pèse 1.
const MONSTRES: MonstreJouable[] = (['water', 'fire', 'wind', 'light', 'dark'] as const).flatMap((element) =>
  (['attack', 'defense', 'hp', 'support'] as const).map((archetype) => ({ element, archetype, naturalStars: 5 })));
// Pour chaque ligne de `art`, une pièce de son groupe qui la porte bien mieux : `art` n'est plus le
// meilleur de rien.
// Trois par ligne : ni le meilleur de son groupe, ni l'un des trois meilleurs du compte.
const couvrir = (art: ArtifactDetail): ArtifactDetail[] =>
  art.subs.flatMap((l) => [0, 1, 2].map(() => arte({ kind: art.kind, element: art.element, archetype: art.archetype, main: art.main, subs: [e(l.code, ARTIFACT_SUB_MAX[l.code] * 0.9, 3)] })));
const juge = (arts: ArtifactDetail[], art: ArtifactDetail, contexte: Partial<ContexteTri> = {}) =>
  trierArtefacts(arts, { monstres: MONSTRES, ...contexte }).juges.find((j) => j.art === art)!;

export function testTriArtefactsDemande() {
  titre('tri des artéfacts — les profondeurs, d’après ce qui est joué');
  const piece = (subs: EffectLine[], a: Partial<ArtifactDetail> = {}) => arte({ subs, ...a });
  const stock = Array.from({ length: 40 }, (_, i) => piece([e(215, 39 - i * 0.2, 2), e(214, 10, 1), e(210, 3), e(225, 2)]));
  const garder = (arts: ArtifactDetail[], contexte: Partial<ContexteTri>, code = 215) =>
    trierArtefacts(arts, { monstres: MONSTRES, ...contexte }).echelles.find((x) => x.code === code && x.cible === 'water' && x.principale === 100)?.garder;
  const ids = (arts: ArtifactDetail[]) => new Set(arts.map((a) => a.id));
  egal(garder(stock, { utilises: { equipe: ids(stock) } }), 40, 'quarante pièces jouées : autant de places, sans réserve');
  egal(garder(stock, { utilises: { equipe: ids(stock.slice(0, 20)), rta: ids(stock.slice(20, 30)) } }), 30, 'les équipes et la RTA ensemble');
  // L'équipement automatique : des lignes sans amélioration, ou une pièce sans deux lignes d'un rôle.
  const auto = [...Array.from({ length: 30 }, () => piece([e(215, 10), e(214, 4)])), ...Array.from({ length: 30 }, () => piece([e(215, 12, 2), e(210, 3)]))];
  egal(garder([...stock, ...auto], { utilises: { equipe: ids([...stock.slice(0, 30), ...auto]) } }), 30, 'l’équipement automatique ne compte pas');

  // Moins de PIECES_JOUEES_MINIMUM pièces jouées : la référence (vol de vie : 17 sur 9 cibles).
  egal(garder(stock, { utilises: { equipe: ids(stock.slice(0, PIECES_JOUEES_MINIMUM - 1)) } }), Math.max(PLACES_TOUJOURS, Math.ceil(17 / 9)), 'compte sans équipes, box vide : la référence entière');
  const vit = Array.from({ length: 40 }, (_, i) => piece([e(221, 190 - i, 2), e(214, 10, 1), e(210, 3), e(225, 2)]));
  egal(garder(vit, {}, 221), Math.ceil(99 / 9), '… en VIT prop : 99 sur 9 cibles');
  egal(garder(vit, { box: Array.from({ length: 250 }, () => MONSTRES[0]) }, 221), Math.ceil((99 / 9) * (250 / 751)), '… à la taille de la box');

  // Les trois meilleurs de chaque propriété dans leur groupe : gardés, joués ou non, si la ligne a
  // trois procs supplémentaires ou est convertie.
  const resu = (v: number, rolls: number, a: Partial<ArtifactDetail> = {}) => piece([e(216, v, rolls), e(214, 2), e(225, 2)], a);
  const quatre = [resu(20, 3), resu(19, 2), resu(18, 3), resu(17.5, 3)];
  const devant = couvrir(piece([e(214, 2), e(225, 2)]));
  const jugees = quatre.map((a) => juge([...quatre, ...devant], a));
  egal(jugees.map((j) => j.raisons.some((r) => r.type === 'echelle' && r.code === 216)), [true, false, true, false], 'top 3 : le 2e à deux procs et le 4e n’y sont pas');
  const exAequo = [resu(20, 3), resu(19, 3), resu(18, 3), resu(18, 3), resu(18, 2)];
  const jx = exAequo.map((a) => juge([...exAequo, ...devant], a));
  egal(jx.map((j) => j.raisons.some((r) => r.type === 'echelle' && r.code === 216)), [true, true, true, true, false], 'les ex æquo du 3e à trois procs en sont, pas celui à deux');
  egal(jx[4].raisons[0].type === 'exAequo', false, '… écarté pour ses procs, pas sur un départage');
  const enchantee = piece([{ ...e(216, 19), enchant: true }, e(214, 2), e(225, 2)]);
  egal(juge([enchantee, ...devant], enchantee).raisons[0].type, 'echelle', 'une ligne convertie compte, sans procs');
  const quad = resu(17, 4);
  egal(juge([...quatre, quad, ...devant], quad).raisons[0].type, 'quad', 'un quad se garde quel que soit son rang');
  // Au-delà du 3e : une place jouée, mais 75 % de la valeur du 3e au moins.
  const serie = [30, 29, 28, 22, 20].map((v) => piece([e(215, v, 2), e(214, 2), e(225, 2)]));
  const cinqJouees = Array.from({ length: 40 }, () => piece([e(215, 12, 1), e(214, 2, 1)]));
  const rs = trierArtefacts([...serie, ...cinqJouees], { monstres: MONSTRES, utilises: { equipe: ids(cinqJouees) } });
  egal(serie.map((a) => rs.juges.find((j) => j.art === a)!.raisons.some((r) => r.type === 'echelle' && r.code === 215)), [true, true, true, true, false], '22 passe (75 % de 28 : 21), 20 non');

  titre('tri des artéfacts — les pièces des équipes');
  const art = (id: number) => ({ id });
  const box = [{ key: '7', gear: { artifacts: [art(70)], runes: [] } }, { key: '8', gear: { artifacts: [art(80)], runes: [] } }];
  egal(
    [...artefactsDesEquipes([
      { unitId: 7, gear: { artifacts: [art(1), art(2)], runes: [] } },
      { unitId: 8, gear: { artifacts: [], runes: [] } },
      { unitId: null, equipement: { artifacts: [art(3)] } },
      { unitId: 7, equipement: null },
      null,
    ], box)],
    [1, 2, 80, 3, 70],
    'le preset de l’équipe ; sans preset, ce que porte le monstre',
  );
  egal([...artefactsDesEquipes([{ unitId: 7, gear: { artifacts: [], runes: [{}] } }], box)], [], 'un preset de runes sans artéfact : aucun');
}

export function testTriArtefactsCoherence() {
  titre('tri des artéfacts — la cohérence');
  const tank = coherence(arte({ subs: [e(306, 24, 3), e(218, 1.2, 2), e(214, 15, 2), e(305, 15, 2)] }));
  ok(['tank', 'bruiser'].includes(tank.role) && tank.lignesUtiles.length === 4, 'ses lignes qui encaissent font un même porteur');
  // ⚠️ Le multi-coups : deux lignes proportionnelles ou plus, de stats différentes, se cumulent.
  const multi = coherence(arte({ main: { code: 101, value: 100 }, subs: [e(220, 14, 2), e(218, 1, 2), e(214, 8, 1), e(305, 10, 1)] }));
  ok(['multi', 'bruiser'].includes(multi.role) && [218, 220].every((c) => multi.lignesUtiles.some((l) => l.code === c)), `DEF prop et PV prop sur une principale ATQ : les deux comptent (${multi.role})`);
  const seulementMulti = coherence(arte({ main: { code: 101, value: 100 }, subs: [e(220, 14, 2), e(218, 1, 2), e(400, 4), e(210, 3)] }));
  egal(seulementMulti.role, 'multi', 'deux lignes proportionnelles et rien d’autre qui serve : le rôle multi-coups');
  // ⚠️ Une principale qui ne va pas avec les lignes coûte PENALITE_PRINCIPALE points, la ligne compte.
  const lignesBruiser = [e(410, 6), e(220, 10, 3), e(400, 5), e(224, 4)];
  const contredit = coherence(arte({ main: { code: 101, value: 100 }, subs: lignesBruiser }));
  const accorde = coherence(arte({ main: { code: 102, value: 100 }, subs: lignesBruiser }));
  ok(contredit.lignesUtiles.some((l) => l.code === 220), 'DEF prop seule sur une principale ATQ : elle compte');
  ok(Math.abs(accorde.coherence - contredit.coherence - PENALITE_PRINCIPALE) < 1e-9, `… et la pièce perd ${PENALITE_PRINCIPALE} points face à la même en principale DEF`);
  // ⚠️ Le cas relevé : crit S3/4, ATQ prop à trois améliorations, crit S1, crit mono-cible — que des
  // lignes de dégâts, un artéfact de bruiser.
  const degats = [e(410, 6), e(219, 10, 3), e(400, 5), e(224, 4)];
  const bruiserPv = coherence(arte({ main: { code: 100, value: 1500 }, subs: degats }));
  const nukerAtq = coherence(arte({ main: { code: 101, value: 100 }, subs: degats }));
  ok(bruiserPv.lignesUtiles.length === 4 && nukerAtq.lignesUtiles.length === 4, `que des lignes de dégâts : les quatre comptent, en principale PV (${bruiserPv.role}) comme ATQ (${nukerAtq.role})`);
  ok(Math.abs(nukerAtq.coherence - bruiserPv.coherence - PENALITE_PRINCIPALE) < 1e-9, `en principale PV, ${PENALITE_PRINCIPALE} points de moins seulement (${Math.round(bruiserPv.coherence)} % contre ${Math.round(nukerAtq.coherence)} %)`);
  // ⚠️ Le cas relevé : soins, multi-coups, dégâts crit et effet de buff d'ATQ, procs bas.
  const melange = coherence(arte({ kind: 'archetype', element: undefined, archetype: 'support', subs: [e(406, 10, 1), e(221, 60, 1), e(401, 10, 1), e(204, 6, 1)] }));
  const ensemble = coherence(arte({ kind: 'archetype', element: undefined, archetype: 'support', subs: [e(406, 10, 1), e(405, 10, 1), e(206, 10, 1), e(214, 8, 1)] }));
  // ⚠️ Bombe et précision S2/S3 : un poseur de bombes. Aucun monstre ne pose de bombe en S1.
  const bombeS3 = coherence(arte({ main: { code: 101, value: 100 }, subs: [e(210, 13, 3), e(409, 10, 1), e(408, 8, 1), e(214, 2)] }));
  const bombeS1 = coherence(arte({ main: { code: 101, value: 100 }, subs: [e(210, 13, 3), e(407, 10, 1), e(214, 2), e(216, 2)] }));
  ok(bombeS3.role === 'bombeur' && [210, 408, 409].every((c) => bombeS3.lignesUtiles.some((l) => l.code === c)), `bombe, précision S2 et S3 : un poseur de bombes (${bombeS3.role})`);
  ok(!bombeS1.lignesUtiles.some((l) => l.code === 407 && bombeS1.role === 'bombeur') && bombeS1.coherence < bombeS3.coherence, 'la précision S1 ne sert pas le poseur de bombes');
  const soinsPrecision = coherence(arte({ kind: 'archetype', element: undefined, archetype: 'support', subs: [e(406, 20, 2), e(409, 10, 2), e(210, 3), e(225, 2)] }));
  ok(['soigneur', 'debuffeur'].includes(soinsPrecision.role) && [406, 409].every((c) => soinsPrecision.lignesUtiles.some((l) => l.code === c)), `soins S3 et précision S3 : les deux comptent pour un même support (${soinsPrecision.role})`);
  ok(melange.coherence < ensemble.coherence / 2, `soins + multi-coups + crit + buff d’ATQ sur un Support : cohérence ${Math.round(melange.coherence)} %, moins de la moitié d’un vrai soigneur (${Math.round(ensemble.coherence)} %)`);
  ok(coherence(arte({ kind: 'archetype', element: undefined, archetype: 'support', subs: [e(401, 20, 2)] })).coherence < coherence(arte({ kind: 'archetype', element: undefined, archetype: 'attack', main: { code: 101, value: 100 }, subs: [e(401, 20, 2)] })).coherence, 'un crit de compétence vaut moins sur un Support que sur une Attaque');
  ok(coherence(arte({ subs: [e(306, 20, 0)] })).coherence * 2 - coherence(arte({ subs: [e(306, 20, 1)] })).coherence < 1e-9, 'une ligne restée à son proc initial compte pour moitié');
  const tankAtq = coherence(arte({ main: { code: 101, value: 100 }, subs: [e(306, 24, 3), e(218, 1.2, 2), e(214, 15, 2), e(305, 15, 2)] }));
  ok(Math.abs(tank.coherence - tankAtq.coherence - PENALITE_PRINCIPALE) < 1e-9, `en ATQ principale, un tank perd ${PENALITE_PRINCIPALE} points`);
  ok(coherence(arte({ subs: [e(306, 30, 4), e(305, 30, 4), e(307, 30, 4), e(308, 30, 4)] })).coherence === 250, 'quatre lignes au plafond, toutes améliorées : 250 %');
}

export function testTriArtefactsVerdicts() {
  titre('tri des artéfacts — les verdicts');
  // Une échelle : douze réductions de l'Eau sur des artéfacts d'Eau, de 26 à 15, et une sous le plancher.
  const echelle = Array.from({ length: 12 }, (_, i) => arte({ subs: [e(306, 26 - i, 3), e(210, 3), e(225, 2), e(216, 4)] }));
  const faible = arte({ subs: [e(306, 12, 2), e(210, 3), e(225, 2), e(216, 4)] });
  const stock = [...echelle, faible];
  const r = trierArtefacts(stock, { monstres: MONSTRES });
  const verdicts = stock.map((a) => r.juges.find((j) => j.art === a)!);
  egal(verdicts.slice(0, 5).map((j) => j.verdict), Array(5).fill('garder'), 'les cinq meilleures réductions de l’Eau : gardées');
  const premiere = verdicts[0].raisons.find((x) => x.type === 'echelle' && x.code === 306)!;
  egal(premiere.type === 'echelle' && [premiere.code, premiere.rang, premiere.sur, premiere.seuil], [306, 1, 5, 22], 'la première, sur cinq, et le seuil du compte : la valeur de la cinquième');
  ok(verdicts.slice(5).every((j) => j.verdict !== 'garder'), 'au-delà, plus gardées par l’échelle');
  egal(r.echelles.find((x) => x.code === 306 && x.cible === 'water')?.porteurs, 12, 'une ligne sous la moitié du plafond n’entre pas dans l’échelle');

  // ⚠️ Une principale différente, ce sont d'autres artéfacts : elles ne se disputent pas les places.
  // Dix effets de vol de vie en principale ATQ, tous meilleurs, n'évincent pas le meilleur en PV.
  const enAtq = Array.from({ length: 10 }, (_, i) => arte({ element: 'wind', main: { code: 101, value: 100 }, subs: [e(215, 38 - i * 0.5, 3), e(210, 3), e(225, 2), e(216, 4)] }));
  const enPv = arte({ element: 'wind', main: { code: 100, value: 1500 }, subs: [e(215, 24, 3), e(210, 3), e(225, 2), e(216, 4)] });
  const rp = trierArtefacts([...enAtq, enPv], { monstres: MONSTRES });
  const jpv = rp.juges.find((j) => j.art === enPv)!;
  ok(jpv.verdict === 'garder' && jpv.raisons.some((x) => x.type === 'echelle' && x.code === 215 && x.principale === 100 && x.rang === 1), 'dix meilleures en ATQ : la meilleure en PV est gardée, première de son échelle');
  egal(jpv.rangs.find((x) => x.code === 215)?.rang, 1, 'son rang se compte parmi les PV');
  // Chaque principale a ses trois places.
  egal(rp.echelles.filter((x) => x.code === 215 && x.cible === 'wind').map((x) => [x.principale, x.garder]).sort(), [[100, 3], [101, 3]], 'trois places par principale au moins');

  // ⚠️ Quatre bombes à 13 % sur le type Support : ex æquo de la 3e valeur, les quatre sont du top 3.
  const bombes = Array.from({ length: 4 }, (_, i) => arte({ kind: 'archetype', element: undefined, archetype: 'support', main: { code: 100, value: 1500 }, subs: [e(210, 13, 3), e(224, 2 + 4 * i), e(404, 4), { ...e(409, 4), enchant: true }] }));
  const moins = Array.from({ length: 6 }, () => arte({ kind: 'archetype', element: undefined, archetype: 'support', main: { code: 100, value: 1500 }, subs: [e(210, 9, 2), e(225, 2), e(216, 4), e(214, 3)] }));
  const rb = trierArtefacts([...bombes, ...moins], { monstres: MONSTRES });
  const jb4 = bombes.map((x) => rb.juges.find((j) => j.art === x)!);
  egal(jb4.map((j) => j.verdict), ['garder', 'garder', 'garder', 'garder'], 'les ex æquo de la 3e valeur sont tous gardés');
  egal(jb4.map((j) => { const r = j.raisons.find((x) => x.type === 'echelle' && x.code === 210); return r?.type === 'echelle' && r.rang; }), [1, 1, 1, 1], 'des ex æquo partagent leur rang');
  // Le meilleur de chaque propriété : gardé même faible, à trois procs ; pas à deux.
  const seulFaible = arte({ element: 'fire', subs: [e(216, 5, 3), e(210, 3), e(225, 2), e(214, 3)] });
  egal(juge([seulFaible], seulFaible).raisons[0].type, 'echelle', 'le seul porteur d’une propriété, trois procs : gardé');
  const deuxProcs = arte({ element: 'fire', subs: [e(216, 5, 2), e(210, 3), e(225, 2), e(214, 3)] });
  ok(!juge([deuxProcs], deuxProcs).raisons.some((r) => r.type === 'echelle'), 'à deux procs, sans rien de joué : pas d’échelle');
  const defPv = arte({ kind: 'archetype', element: undefined, archetype: 'defense', main: { code: 100, value: 1500 }, subs: [e(220, 16, 3), e(210, 3), e(225, 2), e(216, 4)] });
  const moinsBons = Array.from({ length: 14 }, (_, i) => arte({ kind: 'archetype', element: undefined, archetype: 'defense', main: { code: 102, value: 100 }, subs: [e(220, 14 - (i % 3), 3), e(210, 3), e(225, 2), e(216, 4)] }));
  const jd = juge([defPv, ...moinsBons], defPv);
  ok(jd.verdict === 'garder' && jd.raisons[0].type === 'echelle' && jd.raisons[0].rang === 1, 'le meilleur DEF prop du compte, sur une principale PV : gardé, premier de son échelle');
  ok(coherence(defPv).lignesUtiles.some((l) => l.code === 220), '… sa ligne seule, contredite, compte dans la cohérence');

  // Un quad : toujours gardé, même hors des échelles et peu cohérent.
  const quad = arte({ element: 'light', subs: [e(308, 14, AMELIORATIONS_QUAD), e(219, 3), e(400, 4), e(222, 4)] });
  const devantQuad = Array.from({ length: 12 }, () => arte({ element: 'light', subs: [e(308, 28, 3), e(210, 3), e(225, 2), e(216, 4)] }));
  const jq = juge([quad, ...devantQuad, ...couvrir(quad)], quad);
  egal([jq.verdict, jq.raisons[0].type], ['garder', 'quad'], 'quatre améliorations sur une ligne, douze pièces devant : gardé, c’est un quad');

  // ⚠️ Un intangible se juge comme les autres, dans son groupe le plus favorable, sans prendre de place.
  const bonJoker = arte({ intangible: true, subs: [e(306, 27, 3), e(210, 3), e(225, 2), e(216, 4)] });
  const mauvaisJoker = arte({ intangible: true, subs: [e(210, 2), e(225, 2), e(216, 4), e(214, 2)] });
  const partout = ['water', 'fire', 'wind', 'light', 'dark'].flatMap((element) =>
    Array.from({ length: 12 }, () => arte({ element: element as ArtifactDetail['element'], subs: [e(210, 14, 3), e(225, 12, 3), e(216, 14, 3), e(214, 20, 3)] })));
  // Des pièces non gardées aussi : quelques lignes faibles et peu montées.
  const faibles = Array.from({ length: 4 }, () => arte({ subs: [e(214, 3), e(216, 2), e(225, 1), e(210, 2)] }));
  const sans = trierArtefacts([...partout, ...faibles], { monstres: MONSTRES });
  const avec = trierArtefacts([...partout, ...faibles, bonJoker, mauvaisJoker], { monstres: MONSTRES });
  const [jBon, jMauvais] = [bonJoker, mauvaisJoker].map((a) => avec.juges.find((j) => j.art === a)!);
  egal([jBon.verdict, jBon.raisons[0].type], ['garder', 'echelle'], 'un bon intangible se garde');
  egal(jMauvais.verdict, 'vendre', 'un mauvais intangible se vend');
  const r306 = jBon.raisons.find((x) => x.type === 'echelle' && x.code === 306);
  egal(r306?.type === 'echelle' && [r306.rang, r306.cible === jBon.groupe], [jBon.rangs.find((x) => x.code === 306)!.rang, true], 'le rang de la ligne est celui de la raison, dans le groupe jugé');
  const resume = (j: (typeof sans.juges)[number]) => [j.art.id, j.verdict, j.raisons];
  egal(avec.juges.filter((j) => !j.art.intangible).map(resume), sans.juges.map(resume), 'les autres pièces gardent le même verdict et les mêmes raisons');
  egal(avec.echelles, sans.echelles, '… et les échelles les mêmes places et les mêmes seuils');

  // Multi-coups : deux lignes de dégâts proportionnels.
  const multi = arte({ element: 'fire', main: { code: 101, value: 100 }, subs: [e(219, 8, 1), e(221, 60, 1), e(210, 3), e(225, 2)] });
  const jm = juge([multi, ...couvrir(multi)], multi);
  egal([jm.verdict, jm.raisons[0].type], ['garder', 'multi'], 'deux lignes de dégâts proportionnels : gardé');
  const contreDit = arte({ element: 'fire', main: { code: 100, value: 1500 }, subs: [e(219, 8, 1), e(221, 60, 1), e(210, 3), e(225, 2)] });
  egal(juge([contreDit, ...couvrir(contreDit)], contreDit).raisons[0].type, 'multi', 'ATQ prop et VIT prop sur une principale PV : un multi-coups, la principale n’y change rien');
  // Quatre pièces meilleures en somme : hors des échelles aussi (sous 75 % du 3e), le classement tranche.
  const mieux = [0, 1, 2, 3].map((i) => arte({ element: 'fire', main: { code: 101, value: 100 }, subs: [e(219, 18 - i, 2), e(221, 100, 1), e(225, 2), e(216, 4)] }));
  // Trente pièces jouées sans multi-coups : le minimum de 4 places.
  const sansMulti = Array.from({ length: PIECES_JOUEES_MINIMUM }, () => arte({ subs: [e(216, 1)] }));
  const jd4 = juge([multi, ...mieux, ...sansMulti], multi, { utilises: { equipe: new Set(sansMulti.map((a) => a.id)) } });
  egal([jd4.verdict, jd4.raisons[0]], ['vendre', { type: 'multiDepasse', rang: 5, garder: 4 }], 'cinquième à la somme des parts, quatre gardées : à vendre, sans passer par « à voir »');
  // La profondeur suit les multi-coups joués, une fois et demie.
  const joues = Array.from({ length: 31 }, () => arte({ element: 'fire', main: { code: 101, value: 100 }, subs: [e(219, 2, 1), e(221, 20, 1), e(225, 2), e(216, 4)] }));
  const jj = juge([multi, ...mieux, ...joues], multi, { utilises: { equipe: new Set(joues.map((a) => a.id)) } }).raisons[0];
  egal(jj.type === 'multi' && [jj.rang, jj.garder], [5, 47], '31 multi-coups joués : 47 places');

  // Battu sur toutes ses lignes améliorées.
  const moyen = arte({ element: 'wind', subs: [e(214, 8, 1), e(215, 12, 1), e(210, 3), e(225, 2)] });
  const battants = Array.from({ length: BATTU_PAR }, () => arte({ element: 'wind', subs: [e(214, 9, 1), e(215, 13, 1), e(210, 3), e(225, 2)] }));
  // Assez d'autres pièces pour que l'échelle de ces propriétés ne les retienne pas toutes.
  const forts = Array.from({ length: 12 }, () => arte({ element: 'wind', subs: [e(214, 18, 3), e(215, 30, 3), e(210, 3), e(225, 2)] }));
  const jb = juge([moyen, ...battants, ...forts], moyen);
  egal([jb.verdict, jb.raisons[0].type], ['vendre', 'battu'], `battu par ${BATTU_PAR} pièces du même groupe : à vendre`);
  ok(juge([moyen, ...battants.slice(1)], moyen).raisons[0].type !== 'battu', 'battu par moins : pas pour cette raison');

  // Une seule ligne utile.
  const seul = arte({ element: 'light', subs: [e(308, 8, 2), e(219, 3), e(400, 4), { ...e(210, 3), enchant: true }] });
  const autres = Array.from({ length: 12 }, () => arte({ element: 'light', subs: [e(309, 20, 3), e(210, 3), e(225, 2), e(216, 4)] }));
  const js = juge([seul, ...autres, ...couvrir(seul)], seul);
  egal([js.verdict, js.raisons[0].type, js.principale?.code], ['vendre', 'lignePrincipale', 308], 'sa ligne la plus montée hors des meilleures, sans ensemble : à vendre, et c’est elle qui est dite');

  // ⚠️ Posée sur un monstre ou dans une équipe : jugée comme les autres ; `ou` dit où elle est.
  const stockSeul = [seul, ...autres, ...couvrir(seul)];
  const posee = (utilises: ContexteTri['utilises']) => {
    const j = juge(stockSeul, seul, { utilises });
    return [j.verdict, j.ou];
  };
  const portes = artefactsPortes([{ gear: { artifacts: [seul] } }, {}]);
  egal(posee({ portes }), ['vendre', 'monstre'], 'portée : toujours vendable');
  egal(posee({ portes, rta: portes }), ['vendre', 'rta'], 'dans un preset RTA : c’est lui qui est dit');
  egal(posee({ portes, rta: portes, equipe: portes }), ['vendre', 'equipe'], 'dans une équipe : d’abord');

  // Le cas relevé : soins S3 à trois procs, un crit à deux, deux lignes proportionnelles restées à un.
  const soins = Array.from({ length: 20 }, (_, i) => arte({ kind: 'archetype', element: undefined, archetype: 'support', subs: [e(406, 25 - (i % 5), 3), e(210, 3), e(225, 2), e(216, 4)] }));
  const releve = arte({ kind: 'archetype', element: undefined, archetype: 'support', subs: [e(406, 15, 2), e(219, 2), e(222, 11, 1), e(221, 28)] });
  const jr = juge([releve, ...soins], releve);
  egal([jr.principale?.code, jr.principale?.procs, jr.principale?.rang, jr.principale?.sur], [406, 2, 21, 21], 'la ligne qui fait la pièce : les soins S3, deux procs (sans la valeur de départ), 21e sur 21');
  ok(jr.raisons[0].type !== 'lignePrincipale' || jr.raisons[0].ligne.code === 406, 'le verdict parle des soins, pas d’une autre ligne');
  egal(jr.rangs.map((r) => [r.code, r.rang]), [[406, 21], [219, 1], [222, 1], [221, 1]], 'chaque ligne a son rang : vingt font mieux en soins S3, aucune sur les trois autres');
  const ligneEnPv = arte({ subs: [e(306, 14, 2)] });
  const ligneEnAtq = arte({ main: { code: 101, value: 100 }, subs: [e(306, 27, 3)] });
  egal(juge([ligneEnPv, ligneEnAtq], ligneEnPv).rangs.map((r) => [r.rang, r.sur]), [[1, 1]], 'élémentaire comprise : le rang se compte parmi la même principale');

  // À voir : cohérent, au-dessus du milieu de son groupe, sans tenir d'échelle.
  const groupe = Array.from({ length: 14 }, (_, i) => arte({ element: 'dark', subs: [e(305, 20 + (i % 3), 3), e(214, 14, 2), e(210, 3), e(225, 2)] }));
  const coherent = arte({ element: 'dark', subs: [e(305, 14, 2), e(214, 12, 2), e(215, 6, 1), e(225, 2)] });
  const jv = juge([coherent, ...groupe, ...couvrir(coherent)], coherent);
  ok(['voir', 'vendre'].includes(jv.verdict) && ['coherent', 'peuCoherent'].includes(jv.raisons[0].type), `cohérent sans tenir d’échelle : à voir ou peu cohérent selon son groupe (${jv.verdict})`);
  const r2 = trierArtefacts([coherent, ...groupe], { monstres: MONSTRES });
  ok(r2.compte.garder + r2.compte.voir + r2.compte.vendre === 15, 'chaque artéfact a un verdict');
  egal(trierArtefacts([coherent, ...groupe], { monstres: MONSTRES }), r2, 'le même stock deux fois : le même tri');
}

// Vingt pièces du même groupe, meilleures sur chaque ligne de `art`.
const vingtMeilleures = (art: ArtifactDetail) =>
  Array.from({ length: 20 }, () => arte({ kind: art.kind, element: art.element, archetype: art.archetype, main: art.main, subs: art.subs.map((l) => e(l.code, ARTIFACT_SUB_MAX[l.code] * 0.9, 3)) }));

export function testTriArtefactsConversion() {
  titre('tri des artéfacts — la conversion et la montée');
  const vit = arte({ main: { code: 101, value: 100 }, subs: [e(221, 123, 2), e(214, 6), e(216, 5), e(225, 3)] });
  // Trente multi-coups meilleurs : les places multi-coups du groupe sont prises.
  const multisPris = Array.from({ length: 30 }, () => arte({ main: vit.main, subs: [e(221, ARTIFACT_SUB_MAX[221] * 0.9, 3), e(219, ARTIFACT_SUB_MAX[219] * 0.9, 3)] }));
  const jv = juge([vit, ...multisPris, ...vingtMeilleures(vit)], vit);
  egal([jv.verdict, jv.raisons[0]], ['garder', { type: 'aConvertir', code: 221, ligne: 216 }], 'VIT prop. montée, jamais convertie, vingt meilleures : gardée, la ligne la moins utile à remplacer');
  const convertie = arte({ main: vit.main, subs: [e(221, 123, 2), e(214, 6), e(216, 5), { ...e(225, 3), enchant: true }] });
  egal(juge([convertie, ...vingtMeilleures(convertie)], convertie).verdict, 'vendre', 'la même, déjà convertie : à vendre');
  const atq = arte({ main: vit.main, subs: [e(219, 11, 1), e(214, 6), e(216, 5), e(225, 3)] });
  egal(juge([atq, ...vingtMeilleures(atq)], atq).verdict, 'garder', 'ATQ prop. à 11 %, jamais convertie : gardée');
  const courte = arte({ main: vit.main, subs: [e(221, 91, 2), e(214, 6), e(216, 5), e(225, 3)] });
  ok(!juge([courte, ...vingtMeilleures(courte)], courte).raisons.some((r) => r.type === 'aConvertir' || r.type === 'multi'), 'VIT prop. à 91 % (sous la moitié), deux améliorations : ni à convertir, ni multi-coups');

  const rien = arte({ subs: [e(216, 5), e(225, 3), e(210, 3), e(308, 5)] });
  egal(juge([rien, ...vingtMeilleures(rien)], rien).verdict, 'vendre', 'ni rôle commun ni potentiel : à vendre');
  // Le potentiel : jamais convertie, elle compte pour ce qu'elle peut devenir.
  const libre = arte({ element: 'wind', subs: [e(305, 15, 2), e(214, 12, 2), e(210, 3), e(225, 2)] });
  const faite = arte({ element: 'wind', subs: [e(305, 15, 2), e(214, 12, 2), e(210, 3), { ...e(225, 2), enchant: true }] });
  const [jl, jf] = [juge([libre, faite], libre), juge([libre, faite], faite)];
  ok(jl.potentiel > jl.coherence && !!jl.conversion && jl.potentiel > jf.potentiel && jf.potentiel === jf.coherence, `jamais convertie : ${Math.round(jl.coherence)} % aujourd’hui, ${Math.round(jl.potentiel)} % à sa portée, devant la convertie (${Math.round(jf.potentiel)} %)`);
  // À potentiel égal, la convertie passe devant : une place en échelle de dégâts, deux pièces.
  const egales = (enchant: boolean) => arte({ kind: 'archetype', element: undefined, archetype: 'hp', subs: [e(215, 20, 2), e(214, 16, 2), e(305, 9, 2), { ...e(218, 0.375), ...(enchant ? { enchant: true } : {}) }] });
  const sansElle = egales(false);
  const avecElle = egales(true);
  // Une quatrième place, ouverte par quatre pièces jouées : hors du top 3, c'est le départage.
  const pleines = Array.from({ length: 3 }, () => arte({ kind: 'archetype', element: undefined, archetype: 'hp', subs: [e(215, 26, 3), e(214, 2)] }));
  const jouees = Array.from({ length: 4 }, () => arte({ kind: 'archetype', element: undefined, archetype: 'hp', subs: [e(215, 5, 1), e(214, 2, 1)] }));
  const ailleurs = Array.from({ length: PIECES_JOUEES_MINIMUM }, () => arte({ subs: [e(216, 5, 1), e(214, 2, 1)] }));
  const re = trierArtefacts([sansElle, avecElle, ...pleines, ...jouees, ...ailleurs], { monstres: MONSTRES, utilises: { equipe: new Set([...jouees, ...ailleurs].map((x) => x.id)) } }).juges;
  const tient = (art: ArtifactDetail) => re.find((j) => j.art === art)!.raisons.some((r) => r.type === 'echelle' && r.code === 215);
  egal([Math.round(re[0].potentiel), tient(avecElle), tient(sansElle)], [Math.round(re[1].potentiel), true, false], 'à potentiel égal, la convertie prend la dernière place');
  // Une seule ligne proportionnelle, jamais convertie : elle concourt en multi-coups.
  const futur = arte({ element: 'fire', main: { code: 101, value: 100 }, subs: [e(219, 11, 1), e(214, 6), e(216, 5), e(225, 3)] });
  const jm = juge([futur, ...couvrir(futur)], futur);
  ok(jm.raisons[0].type === 'multi' && !!jm.conversion, 'une ligne proportionnelle, une seconde possible : un multi-coups');

  titre('tri des artéfacts — on ne roll jamais une ligne améliorée');
  const toutes = arte({ main: vit.main, subs: [e(221, 123, 2), e(214, 6, 1), e(216, 5, 1), e(225, 3, 1)] });
  const jt = juge([toutes, ...vingtMeilleures(toutes)], toutes);
  egal([jt.conversion, jt.potentiel === jt.coherence, jt.raisons.some((r) => r.type === 'aConvertir' || r.type === 'multi')], [undefined, true, false], 'toutes les lignes améliorées : aucun potentiel, rien à convertir');
  const uneLibre = arte({ main: vit.main, subs: [e(221, 123, 2), e(214, 6), e(216, 5, 1), e(225, 3, 1)] });
  const ju = juge([uneLibre, ...multisPris, ...vingtMeilleures(uneLibre)], uneLibre);
  egal(ju.raisons[0], { type: 'aConvertir', code: 221, ligne: 214 }, 'une seule ligne à 0 : c’est elle qui part, même si une autre sert moins');
  const conversionDe = (subs: EffectLine[], a: Partial<ArtifactDetail> = {}) => {
    const art = arte({ subs, ...a });
    return juge([art], art).conversion;
  };
  egal(conversionDe([e(401, 20, 2), e(224, 4, 1), e(216, 5), e(225, 3, 1)], { main: vit.main })?.ligne, 216, 'le potentiel ne remplace que la ligne à 0');

  titre('tri des artéfacts — ce qu’on cherche en roll');
  egal([CODES_AU_ROLL.tous, CODES_AU_ROLL.nuker], [[218, 219, 220, 221], [206, 224, 400, 401, 410, 411, 222, 223, 300, 301, 302, 303, 304]], 'les propriétés cherchées');
  // Soins et précision se complètent, mais ne se cherchent pas ; l'effet de VIT non plus hors nuker.
  egal(conversionDe([e(406, 15, 2), e(404, 10, 2), e(216, 5), e(225, 3)])?.code, undefined, 'un soigneur : jamais l’effet d’augmentation de VIT');
  egal(conversionDe([e(214, 12, 2), e(215, 10, 2), e(216, 5), e(225, 3)])?.code, 218, 'un tank : une proportionnelle aux PV, jamais l’effet d’augmentation de VIT');
  // Un nuker qui porte déjà les proportionnels : l'effet de VIT vient devant les autres lignes.
  egal(conversionDe([e(219, 20, 3), e(221, 100, 1), e(216, 2)], { main: vit.main })?.code, 218, 'un nuker : les proportionnels d’abord');
  ok(coherence(arte({ main: vit.main, subs: [e(224, 20, 3), e(206, 6, 1)] })).lignesUtiles.some((l) => l.code === 206), 'à côté d’une ligne de dégâts améliorée, l’effet de VIT sert le nuker');
  // La ligne la plus montée est l'effet de VIT, sans aucune ligne de dégâts : pas un nuker.
  const vitSeule = arte({ main: vit.main, subs: [e(206, 6, 3), e(216, 5), e(214, 2), e(215, 2)] });
  const jvs = juge([vitSeule], vitSeule);
  ok(jvs.role !== 'nuker' && coherence(vitSeule).role !== 'nuker' && jvs.conversion === undefined, `montée sur l’effet de VIT seul : pas un nuker (${jvs.role})`);
  const bombe = arte({ main: vit.main, subs: [e(210, 13, 3), e(409, 10, 1), e(216, 2), e(214, 2)] });
  const jbo = juge([bombe], bombe);
  ok(jbo.role === 'bombeur' && jbo.potentiel === jbo.coherence, 'un poseur de bombes : aucune propriété cherchée, aucun potentiel');
  egal(CODES_AU_ROLL.tous.includes(conversionDe([e(400, 15, 2), e(401, 10, 2), e(216, 5), e(225, 3, 1)], { main: vit.main })!.code), true, 'à cohérence égale, les dégâts proportionnels d’abord');

  const jeune = arte({ level: 9, subs: [e(305, 9, 1), e(306, 5), e(225, 3), e(216, 5)] });
  const jj = juge([jeune, ...vingtMeilleures(jeune)], jeune);
  egal([jj.verdict, jj.raisons[0]], ['voir', { type: 'pasMonte', reste: 3 }], 'pas au +15, deux lignes du même rôle : à voir');
  elementairesEtConversion();

  titre('tri des artéfacts — un roll ne change pas ce qu’est la pièce');
  const faibles = [e(305, 5), e(306, 5), e(301, 4)];
  const montee = arte({ main: vit.main, subs: [e(210, 13, 3), ...faibles] });
  const autreMontee = arte({ main: vit.main, subs: [e(224, 13, 3), ...faibles] });
  egal(juge([montee], montee).conversion, undefined, 'une bombe à trois améliorations ne devient pas un nuker par un roll');
  ok(!!juge([autreMontee], autreMontee).conversion, 'la ligne la plus montée sert le nuker : le roll compte');

  const main = { code: 101, value: 100 };
  const paire = coherence(arte({ main, subs: [e(304, 15, 2), e(309, 12, 1), e(210, 3), e(225, 2)] }));
  ok(paire.lignesUtiles.some((l) => l.code === 309), 'reçus des Ténèbres à côté d’infligés aux Ténèbres : utile au nuker');
  const autre = coherence(arte({ main, subs: [e(304, 15, 2), e(306, 12, 1), e(210, 3), e(225, 2)] }));
  ok(!(autre.role === 'nuker' && autre.lignesUtiles.some((l) => l.code === 306)) && paire.coherence > autre.coherence, 'un autre élément ne s’ajoute pas');
}

export function testTriArtefactsAucunMonstre() {
  titre('tri des artéfacts — qui peut s’en servir');
  const competences: IndexCompetences = {
    version: 2,
    effets: [{ nom: 'Heal', type: 'Neutral', icone: '' }, { nom: 'Stun', type: 'Debuff', icone: '' }],
    proportions: ['atk'],
    monstres: { 1: [[0, 1], [0], 0], 2: [[], [0], 0] },
  };
  const piece = arte({ kind: 'archetype', element: undefined, archetype: 'support', subs: [e(406, 15, 2), e(409, 15, 2), e(216, 4), e(225, 2)] });
  // Douze meilleures par ligne, une à la fois : aucune échelle ne la garde, aucune ne la bat partout.
  const stock = [piece, ...Array.from({ length: 4 }, () => couvrir(piece)).flat()];
  const soigneur: MonstreJouable = { element: 'water', archetype: 'support', naturalStars: 4, com2usId: 1, name: 'Soigneur' };
  const frappeur: MonstreJouable = { ...soigneur, com2usId: 2, name: 'Frappeur' };
  const sans = juge(stock, piece, { competences, box: [frappeur] });
  egal([sans.verdict, sans.raisons[0].type], ['vendre', 'aucunMonstre'], 'soins et précision sans monstre capable : à vendre');
  const avec = juge(stock, piece, { competences, box: [frappeur, soigneur] });
  egal([avec.verdict, avec.raisons[0].type === 'coherent' && avec.raisons[0].monstres], ['voir', ['Soigneur']], 'un monstre capable dans la box : à voir, avec son nom');
  const duJeu = juge(stock, piece, { competences, monstres: [{ ...soigneur, naturalStars: 5 }] });
  egal(duJeu.raisons[0].type === 'coherent' && duJeu.raisons[0].monstres, ['Soigneur'], 'box vide : un monstre du jeu');
}

function elementairesEtConversion() {
  titre('tri des artéfacts — les élémentaires et la conversion');
  // Cinq réductions de l'Eau meilleures, en principale ATQ ; les autres lignes de la pièce couvertes ;
  // un fond de stock peu cohérent, pour la médiane.
  const stockAutour = (art: ArtifactDetail) => [
    art,
    ...Array.from({ length: 5 }, () => arte({ main: { code: 101, value: 100 }, subs: [e(306, 27, 3)] })),
    // … et trois dans sa principale : hors du top 3 de son groupe.
    ...Array.from({ length: 3 }, () => arte({ subs: [e(306, 27, 3)] })),
    ...art.subs.filter((l) => l.code !== 306).flatMap((l) => Array.from({ length: 12 }, () => arte({ subs: [e(l.code, ARTIFACT_SUB_MAX[l.code] * 0.9, 3)] }))),
    ...Array.from({ length: 40 }, () => arte({ subs: [e(216, 1)] })),
  ];
  const lignes = () => [e(306, 14, 2), e(210, 3), e(222, 4), e(216, 4)];
  const convertie = arte({ subs: lignes().map((l, i) => (i === 1 ? { ...l, enchant: true } : l)) });
  const jc = juge(stockAutour(convertie), convertie);
  egal(jc.verdict, 'vendre', 'la sixième réduction, toutes principales confondues, sans autre qualité, déjà convertie : à vendre');
  const libre = arte({ subs: lignes() });
  const jl = juge(stockAutour(libre), libre);
  egal([jl.verdict, jl.raisons[0].type], ['voir', 'coherent'], 'la même, jamais convertie, cohérente une fois une ligne remplacée : à voir');
}

export function testTriArtefactsChoix() {
  titre('tri des artéfacts — les choix du joueur, relus avec méfiance');
  egal(lireChoixTri('{"1":"garder","2":"vendre","3":"autre"}'), { 1: 'garder', 2: 'vendre' }, 'seuls « garder » et « vendre » se relisent');
  for (const brut of [null, 'x', '[1]', 'null']) egal(lireChoixTri(brut), {}, `rien à relire : ${brut}`);
  ok((CLES_SESSION as readonly string[]).includes(CLE_CHOIX_TRI), 'les choix entrent dans une session');
}

export function testVentesDirect() {
  titre('tri des artéfacts — les ventes en direct');
  const [a, b, c] = [arte({}), arte({}), arte({})];
  const compte = (artifacts: ArtifactDetail[], wizardId = 1) => ({ wizardId, artifacts });
  const activation = suivreVentes(SANS_VENTE, compte([a, b, c]), true);
  egal(activation.vendus, [], 'activation : rien n’est vendu');
  const une = suivreVentes(activation, compte([a, c]), false);
  egal(une.vendus, [b], 'disparue entre deux états : vendue');
  const deux = suivreVentes(une, compte([c]), false);
  egal(deux.vendus, [a, b], 'la dernière vente d’abord');
  egal(suivreVentes(deux, compte([b, c]), false).vendus, [a], 'rachetée : plus vendue');
  const coupe = suivreVentes(deux, null, true);
  egal(coupe.vendus, [a, b], 'coupure : rien de plus, les ventes restent');
  egal(suivreVentes(coupe, compte([]), true).vendus, [a, b], 'réactivation ou nouvelle connexion : rien de plus');
  egal(suivreVentes(activation, compte([a]), true).vendus, [], 'lecture entière : pas une vente');
  egal(suivreVentes(deux, compte([a], 2), false).vendus, [], 'un autre compte : ni vente, ni ventes du précédent');
  ok(suivreVentes(deux, compte(deux.repere as ArtifactDetail[]), false) === deux, 'rien de changé : le même suivi');

  const j = (art: ArtifactDetail, v = 0) => ({ art, v });
  egal(garderEnPlace([j(a), j(b), j(c)], [j(c, 1), j(a, 1)], [b]).map((x) => [x.art.id, x.v]), [[a.id, 1], [b.id, 0], [c.id, 1]], 'après une vente : chacun à sa place');
  egal(garderEnPlace([j(a), j(b)], [j(a)], []).length, 1, 'disparue sans vente : retirée');
}
