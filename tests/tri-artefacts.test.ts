// Le tri des artéfacts (src/lib/triArtefacts.ts) : garder, regarder, vendre, sur des stocks
// fabriqués. Aucune donnée réelle.

import { ARTIFACT_SUB_MAX } from '../src/lib/artifacts';
import { AMELIORATIONS_QUAD, artefactsPortes, BATTU_PAR, coherence, MINIMUM_ECHELLE, PENALITE_PRINCIPALE, demandeParCible, trierArtefacts, type ArtefactsUtilises, type ContexteTri, type MonstreJouable } from '../src/lib/triArtefacts';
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
  titre('tri des artéfacts — un peu les monstres');
  const d = demandeParCible(MONSTRES);
  egal([d.water, d.attack], [1, 1], 'des monstres également répartis : chaque cible pèse 1');
  const penche = demandeParCible([...MONSTRES, ...Array.from({ length: 40 }, () => ({ element: 'fire' as const, archetype: 'attack' as const, naturalStars: 5 }))]);
  ok(penche.fire === 1.25 && penche.attack === 1.25 && penche.water >= 0.75 && penche.water < 1, 'une cible très fournie pèse plus, bornée ; les autres moins, jamais en dessous de 0,75');
  const box = [{ element: 'fire' as const, archetype: 'attack' as const, naturalStars: 3 }, { element: 'fire' as const, archetype: 'hp' as const, naturalStars: 4 }];
  const deLaBox = demandeParCible(MONSTRES, box);
  ok(deLaBox.fire === 1.25 && deLaBox.water === 0.75, 'la box du compte, quelles que soient les étoiles naturelles');
  egal(demandeParCible(MONSTRES, []), d, 'box vide : les 5★ naturels du jeu');
  egal(demandeParCible([{ element: 'fire', archetype: 'attack', naturalStars: 4 }, { element: 'fire', archetype: 'attack', naturalStars: 5, obtainable: false }]).fire, 1, 'ni 4★ naturel, ni monstre introuvable');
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
  const premiere = verdicts[0].raisons[0];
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
  // La profondeur se partage : 6 vols de vie par cible, dix porteurs sur onze en ATQ.
  egal(rp.echelles.find((x) => x.code === 215 && x.cible === 'wind' && x.principale === 101)?.garder, Math.round((6 * 10) / 11), 'la profondeur partagée selon la part de chaque principale');
  egal(rp.echelles.find((x) => x.code === 215 && x.cible === 'wind' && x.principale === 100)?.garder, MINIMUM_ECHELLE, '… et au moins trois places pour chacune');

  // ⚠️ Le cas relevé : quatre bombes à 13 % sur le type Support, une échelle de trois. Le départage
  // garde les plus cohérentes ; celle qui part le dit.
  const bombes = Array.from({ length: 4 }, (_, i) => arte({ kind: 'archetype', element: undefined, archetype: 'support', main: { code: 100, value: 1500 }, subs: [e(210, 13, 3), e(224, 2 + 4 * i), e(404, 4), { ...e(409, 4), enchant: true }] }));
  const moins = Array.from({ length: 6 }, () => arte({ kind: 'archetype', element: undefined, archetype: 'support', main: { code: 100, value: 1500 }, subs: [e(210, 9, 2), e(225, 2), e(216, 4), e(214, 3)] }));
  const rb = trierArtefacts([...bombes, ...moins], { monstres: MONSTRES });
  const jb4 = bombes.map((b) => rb.juges.find((j) => j.art === b)!);
  egal(jb4.map((j) => j.verdict), ['vendre', 'garder', 'garder', 'garder'], 'quatre bombes à 13 %, une échelle de trois : les trois plus cohérentes gardées');
  const perdue = jb4[0].raisons[0];
  egal(perdue.type === 'exAequo' && [perdue.code, perdue.valeur, perdue.nb], [210, 13, 4], 'la quatrième le dit : ex æquo à quatre sur la bombe à 13 %');
  egal(jb4.slice(1).map((j) => { const r = j.raisons.find((x) => x.type === 'echelle' && x.code === 210); return r?.type === 'echelle' && r.rang; }), [1, 1, 1], 'des ex æquo partagent leur rang');
  // Le meilleur de chaque propriété : toujours gardé, même faible ou contredit par sa principale.
  const seulFaible = arte({ element: 'fire', subs: [e(216, 5, 1), e(210, 3), e(225, 2), e(214, 3)] });
  egal(juge([seulFaible], seulFaible).raisons[0].type, 'echelle', 'le seul porteur d’une propriété, sous le plancher : gardé, c’est le meilleur');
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

  // Les trois meilleurs du compte sur une propriété, toutes cibles confondues : gardés, même quand
  // leur cible a déjà mieux.
  const ailleurs = [arte({ element: 'water', subs: [e(201, 20, 3), e(210, 3), e(225, 2), e(216, 4)] })];
  const troisieme = arte({ element: 'fire', subs: [e(201, 18.5, 2), e(210, 2), e(225, 1), e(216, 3)] });
  const devantLui = [arte({ element: 'fire', subs: [e(201, 19, 3), e(210, 3), e(225, 2), e(216, 4)] })];
  const jt = juge([...ailleurs, troisieme, ...devantLui], troisieme);
  ok(jt.verdict === 'garder' && jt.raisons.some((r) => (r.type === 'meilleurDuCompte' || r.type === 'echelle') && r.code === 201), `troisième du compte en DEF selon PV perdus, derrière d’autres de son élément : gardé (${jt.raisons[0].type})`);
  const quatrieme = arte({ element: 'fire', subs: [e(201, 18, 2), e(210, 2), e(225, 1), e(216, 3)] });
  ok(!juge([...ailleurs, troisieme, quatrieme, ...devantLui, ...couvrir(quatrieme)], quatrieme).raisons.some((r) => r.type === 'meilleurDuCompte'), 'au-delà du troisième du compte : plus pour cette raison');

  // Un intangible : toujours.
  const joker = arte({ intangible: true, subs: [e(210, 2)] });
  egal(juge([...stock, joker], joker).raisons[0].type, 'intangible', 'un intangible se garde toujours');

  // Multi-coups : deux lignes de dégâts proportionnels.
  const multi = arte({ element: 'fire', main: { code: 101, value: 100 }, subs: [e(219, 8, 1), e(221, 60, 1), e(210, 3), e(225, 2)] });
  const jm = juge([multi, ...couvrir(multi)], multi);
  egal([jm.verdict, jm.raisons[0].type], ['garder', 'multi'], 'deux lignes de dégâts proportionnels : gardé');
  const contreDit = arte({ element: 'fire', main: { code: 100, value: 1500 }, subs: [e(219, 8, 1), e(221, 60, 1), e(210, 3), e(225, 2)] });
  egal(juge([contreDit, ...couvrir(contreDit)], contreDit).raisons[0].type, 'multi', 'ATQ prop et VIT prop sur une principale PV : un multi-coups, la principale n’y change rien');
  const mieux = Array.from({ length: 12 }, () => arte({ element: 'fire', main: { code: 101, value: 100 }, subs: [e(219, 9, 1), e(221, 70, 1), e(225, 2), e(216, 4)] }));
  ok(juge([multi, ...mieux], multi).verdict !== 'garder' || juge([multi, ...mieux], multi).raisons[0].type === 'echelle', 'douze pièces font mieux sur les deux : plus gardé comme multi-coups');
  // La profondeur suit la box : quarante monstres de la cible qui frappent, quarante places.
  const grandeBox = Array.from({ length: 40 }, () => ({ element: 'fire' as const, archetype: 'attack' as const, naturalStars: 4 }));
  // Vingt devant : au-delà des échelles de chaque ligne, même gonflées par cette box.
  const vingt = [...mieux, ...Array.from({ length: 8 }, () => arte({ ...mieux[0], id: ++n })), ...couvrir(multi), ...couvrir(multi)];
  ok(juge([multi, ...vingt], multi).raisons[0].type !== 'multi', 'vingt meilleures, petite box : au-delà de la profondeur de base');
  console.log(JSON.stringify(juge([multi, ...vingt], multi, { box: grandeBox }).raisons));
egal(juge([multi, ...vingt], multi, { box: grandeBox }).raisons[0].type, 'multi', 'la même, avec 40 monstres de Feu dans la box : gardée');
  const sansDegats: IndexCompetences = { version: 2, effets: [], proportions: ['atk'], monstres: { 1: [[], [], 0] } };
  const soutiens = grandeBox.map((m) => ({ ...m, com2usId: 1 }));
  ok(juge([multi, ...vingt], multi, { box: soutiens, competences: sansDegats }).raisons[0].type !== 'multi', '… mais 40 monstres qui ne frappent pas ne demandent rien de plus');

  // Battu sur toutes ses lignes améliorées.
  const moyen = arte({ element: 'wind', subs: [e(214, 8, 1), e(215, 12, 1), e(210, 3), e(225, 2)] });
  const battants = Array.from({ length: BATTU_PAR }, () => arte({ element: 'wind', subs: [e(214, 9, 1), e(215, 13, 1), e(210, 3), e(225, 2)] }));
  // Assez d'autres pièces pour que l'échelle de ces propriétés ne les retienne pas toutes.
  const forts = Array.from({ length: 12 }, () => arte({ element: 'wind', subs: [e(214, 18, 3), e(215, 30, 3), e(210, 3), e(225, 2)] }));
  const jb = juge([moyen, ...battants, ...forts], moyen);
  egal([jb.verdict, jb.raisons[0].type], ['vendre', 'battu'], `battu par ${BATTU_PAR} pièces du même groupe : à vendre`);
  ok(juge([moyen, ...battants.slice(1)], moyen).raisons[0].type !== 'battu', 'battu par moins : pas pour cette raison');

  // Une seule ligne utile.
  const seul = arte({ element: 'light', subs: [e(308, 8, 2), e(219, 3), e(400, 4), e(222, 4)] });
  const autres = Array.from({ length: 12 }, () => arte({ element: 'light', subs: [e(309, 20, 3), e(210, 3), e(225, 2), e(216, 4)] }));
  const js = juge([seul, ...autres, ...couvrir(seul)], seul);
  egal([js.verdict, js.raisons[0].type, js.principale?.code], ['vendre', 'lignePrincipale', 308], 'sa ligne la plus montée hors des meilleures, sans ensemble : à vendre, et c’est elle qui est dite');

  // ⚠️ Utilisé — porté par un monstre, ou dans un preset RTA : jamais à vendre. À voir, avec sa
  // raison de vente.
  const stockSeul = [seul, ...autres, ...couvrir(seul)];
  const utilise = (u: ArtefactsUtilises, art = seul) => trierArtefacts(stockSeul, { monstres: MONSTRES, utilises: u }).juges.find((j) => j.art === art)!;
  const raisonDe = (j: ReturnType<typeof utilise>) => {
    const r = j.raisons[0];
    return [j.verdict, r.type, r.type === 'utilise' && r.ou, r.type === 'utilise' && r.raison.type];
  };
  egal(raisonDe(utilise({ portes: artefactsPortes([{ gear: { artifacts: [seul] } }, {}]) })), ['voir', 'utilise', 'monstre', 'lignePrincipale'], 'la même pièce, portée : à voir, et ce qui la ferait vendre');
  egal(raisonDe(utilise({ rta: new Set([seul.id]) })), ['voir', 'utilise', 'rta', 'lignePrincipale'], 'la même pièce, dans un preset RTA, rangée : à voir');
  egal(utilise({ portes: new Set([seul.id]), rta: new Set([seul.id]) }).raisons[0].type === 'utilise' && (utilise({ portes: new Set([seul.id]), rta: new Set([seul.id]) }).raisons[0] as { ou: string }).ou, 'monstre', 'portée et dans un preset : c’est le monstre qui est dit');
  const portee = autres[0];
  egal(utilise({ portes: new Set([portee.id]) }, portee).verdict, juge(stockSeul, portee).verdict, 'une pièce utilisée qui n’est pas à vendre garde son verdict');

  // Le cas relevé : soins S3 à trois procs, un crit à deux, deux lignes proportionnelles restées à un.
  const soins = Array.from({ length: 20 }, (_, i) => arte({ kind: 'archetype', element: undefined, archetype: 'support', subs: [e(406, 25 - (i % 5), 3), e(210, 3), e(225, 2), e(216, 4)] }));
  const releve = arte({ kind: 'archetype', element: undefined, archetype: 'support', subs: [e(406, 15, 2), e(219, 2), e(222, 11, 1), e(221, 28)] });
  const jr = juge([releve, ...soins], releve);
  egal([jr.principale?.code, jr.principale?.procs, jr.principale?.rang, jr.principale?.sur], [406, 3, 21, 21], 'la ligne qui fait la pièce : les soins S3, trois procs, 21e sur 21');
  ok(jr.raisons[0].type !== 'lignePrincipale' || jr.raisons[0].ligne.code === 406, 'le verdict parle des soins, pas d’une autre ligne');
  egal(jr.rangs.map((r) => [r.code, r.rang]), [[406, 21], [219, 1], [222, 1], [221, 1]], 'chaque ligne a son rang : vingt font mieux en soins S3, aucune sur les trois autres');

  // À voir : cohérent, au-dessus du milieu de son groupe, sans tenir d'échelle.
  const groupe = Array.from({ length: 14 }, (_, i) => arte({ element: 'dark', subs: [e(305, 20 + (i % 3), 3), e(214, 14, 2), e(210, 3), e(225, 2)] }));
  const coherent = arte({ element: 'dark', subs: [e(305, 14, 2), e(214, 12, 2), e(218, 0.6, 1), e(225, 2)] });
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
  const jv = juge([vit, ...vingtMeilleures(vit)], vit);
  egal([jv.verdict, jv.raisons[0]], ['garder', { type: 'aConvertir', code: 221, ligne: 225 }], 'VIT prop. montée, jamais convertie, vingt meilleures : gardée, la ligne la moins utile à remplacer');
  const convertie = arte({ main: vit.main, subs: [e(221, 123, 2), e(214, 6), e(216, 5), { ...e(225, 3), enchant: true }] });
  egal(juge([convertie, ...vingtMeilleures(convertie)], convertie).verdict, 'vendre', 'la même, déjà convertie : à vendre');
  const atq = arte({ main: vit.main, subs: [e(219, 11, 1), e(214, 6), e(216, 5), e(225, 3)] });
  egal(juge([atq, ...vingtMeilleures(atq)], atq).verdict, 'garder', 'ATQ prop. à 11 %, jamais convertie : gardée');

  const rien = arte({ subs: [e(216, 5), e(225, 3), e(210, 3), e(308, 5)] });
  egal(juge([rien, ...vingtMeilleures(rien)], rien).verdict, 'vendre', 'ni rôle commun ni potentiel : à vendre');
  const jeune = arte({ level: 9, subs: [e(305, 9, 1), e(306, 5), e(225, 3), e(216, 5)] });
  const jj = juge([jeune, ...vingtMeilleures(jeune)], jeune);
  egal([jj.verdict, jj.raisons[0]], ['voir', { type: 'pasMonte', reste: 3 }], 'pas au +15, deux lignes du même rôle : à voir');
  elementairesEtConversion();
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
  const porte = juge(stock, piece, { competences, utilises: { portes: new Set([piece.id]) } });
  egal([porte.verdict, porte.raisons[0].type], ['voir', 'utilise'], 'portée : jamais à vendre');
  egal(juge(stock, piece, { competences, utilises: { rta: new Set([piece.id]) } }).verdict, 'voir', 'dans un preset RTA : jamais à vendre');
  const joker = arte({ ...piece, id: 100000, intangible: true });
  egal(juge([joker, ...stock], joker, { competences }).verdict, 'garder', 'un intangible n’est jamais à vendre');
}

function elementairesEtConversion() {
  titre('tri des artéfacts — les élémentaires et la conversion');
  // Cinq réductions de l'Eau meilleures, en principale ATQ ; les autres lignes de la pièce couvertes ;
  // un fond de stock peu cohérent, pour la médiane.
  const stockAutour = (art: ArtifactDetail) => [
    art,
    ...Array.from({ length: 5 }, () => arte({ main: { code: 101, value: 100 }, subs: [e(306, 27, 3)] })),
    ...art.subs.filter((l) => l.code !== 306).flatMap((l) => Array.from({ length: 12 }, () => arte({ subs: [e(l.code, ARTIFACT_SUB_MAX[l.code] * 0.9, 3)] }))),
    ...Array.from({ length: 40 }, () => arte({ subs: [e(216, 1)] })),
  ];
  const lignes = () => [e(306, 14, 2), e(210, 3), e(222, 4), e(216, 4)];
  const convertie = arte({ subs: lignes().map((l, i) => (i === 1 ? { ...l, enchant: true } : l)) });
  const jc = juge(stockAutour(convertie), convertie);
  egal(jc.verdict, 'vendre', 'la sixième réduction, toutes principales confondues, sans autre qualité, déjà convertie : à vendre');
  const libre = arte({ subs: lignes() });
  const jl = juge(stockAutour(libre), libre);
  egal([jl.verdict, jl.raisons[0].type], ['voir', 'aConvertir'], 'la même, jamais convertie, cohérente une fois une ligne remplacée : à voir');
}
