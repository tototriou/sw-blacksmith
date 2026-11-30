// La progression des objectifs : les paliers de l'arbre, au format des
// objectifs perso, leur mesure sur le compte tel qu'il est, ce qu'elle apporte
// à « Où farmer », et les succès — voir src/lib/progressionObjectifs.ts,
// src/lib/succesProgression.ts et docs/02-app/compte/feat-progression.md.

import { ArtifactDetail, EffectLine, GearSet, RuneDetail } from '../src/types';
import { mesurerEfficiences } from '../src/lib/objectifsCompte';
import { donjonDuSet } from '../src/lib/farmObjectifs';
import {
  BRANCHES,
  NIVEAUX_PAR_BRANCHE,
  brancheMoinsAvancee,
  evaluerProgression,
  manquesNiveau,
  mesurerCompte,
  mesurerNiveau,
  niveauVise,
  objectifsNiveau,
  positionNiveau,
  quantiteEtoiles,
  rangAtteint,
  recosProgression,
} from '../src/lib/progressionObjectifs';
import { SUCCES, evaluerSucces, nieme } from '../src/lib/succesProgression';
import { egal, ok, titre } from './outils';

let id = 0;
function rune(set: string, slot: number, o: Partial<RuneDetail> & { subs?: EffectLine[] } = {}): RuneDetail {
  // Par défaut : 6★ légendaire +15, une bonne principale (ATQ% aux
  // emplacements pairs, fixe aux impairs comme le jeu l'impose).
  return {
    id: ++id,
    slot,
    set,
    rank: 6,
    rarity: 5,
    level: 15,
    main: { code: slot % 2 === 0 ? 4 : slot === 1 ? 3 : slot === 3 ? 1 : 5, value: 63 },
    subs: [{ code: 9, value: 6 }],
    ...o,
  };
}
const mesure = (r: RuneDetail) => mesurerEfficiences([r])[0];
const artefact = (o: Partial<ArtifactDetail>): ArtifactDetail => ({
  id: ++id,
  kind: 'element',
  element: 'fire',
  level: 15,
  rarity: 5,
  main: { code: 101, value: 100 },
  subs: [],
  ...o,
});
// Une rune à plus de 70 % d'efficience, quel que soit son emplacement.
const bonne = (set: string, slot: number) => rune(set, slot, { subs: [{ code: 9, value: 30 }, { code: 10, value: 35 }] });
const sixEmplacements = (set: string) => [1, 2, 3, 4, 5, 6].map((e) => bonne(set, e));

export default function testProgressionObjectifs() {
  titre('Progression des objectifs');

  // ── Les niveaux ──
  egal(
    [0, 2, 3, 9, 11, 14, 15].map(positionNiveau),
    [
      { rang: 1, etoiles: 1 },
      { rang: 1, etoiles: 3 },
      { rang: 2, etoiles: 1 },
      { rang: 4, etoiles: 1 },
      { rang: 4, etoiles: 3 },
      { rang: 5, etoiles: 3 },
      { rang: 6, etoiles: 0 },
    ],
    'seize niveaux : Challenger ★ … Justicier ★ … Gardien ★★★, puis Légende sans étoile'
  );
  egal(NIVEAUX_PAR_BRANCHE, 16, 'seize niveaux par branche');
  egal(
    [quantiteEtoiles(12, 1), quantiteEtoiles(12, 2), quantiteEtoiles(12, 3), quantiteEtoiles(1, 1), quantiteEtoiles(0, 2), quantiteEtoiles(3, 0)],
    [4, 8, 12, 1, 0, 3],
    'les étoiles : un tiers, deux tiers, tout, arrondi au-dessus ; Légende vise tout'
  );

  // ── Un palier au format des objectifs perso ──
  const premier = objectifsNiveau('efficience', 0);
  ok(premier.branche === 'efficience', 'l’Efficience : un palier d’efficience');
  if (premier.branche === 'efficience') {
    egal(premier.palier.sets.map((s) => s.set), ['swift', 'energy', 'fatal', 'blade', 'despair'], 'Challenger : les sets du Castel du Géant');
    egal(premier.palier.sets[0].cases, Array.from({ length: 6 }, () => ({ seuil: 50, quantite: 1 })), 'Challenger ★ : une rune à 50 % par emplacement');
  }
  const justicier = objectifsNiveau('efficience', 11);
  if (justicier.branche === 'efficience') {
    egal(justicier.palier.sets.find((s) => s.set === 'violent')!.cases[0], { seuil: 100, quantite: 12 }, 'Justicier ★★★ : douze Violente à 100 % par emplacement');
    egal(justicier.palier.sets.find((s) => s.set === 'energy')!.cases[0].seuil, 80, '⚠️ tous les sets, à des niveaux différents : le PvE un cran sous le PvP');
  }
  const vit = objectifsNiveau('vitesse', 6);
  ok(vit.branche === 'vitesse' && vit.sets.every((s) => s.cases.length === 5), 'la Vitesse : cinq emplacements, sans le 2');
  ok(
    BRANCHES.filter((b) => b === 'efficience' || b === 'vitesse').every((b) =>
      Array.from({ length: NIVEAUX_PAR_BRANCHE }, (_, i) => objectifsNiveau(b, i)).every(
        (o) => (o.branche === 'efficience' ? o.palier.sets : o.branche === 'vitesse' ? o.sets : []).every((s) => donjonDuSet(s.set) !== null)
      )
    ),
    '⚠️ chaque set visé tombe dans un donjon de Cairos : « Où farmer » sait où aller'
  );
  // Artéfacts : au début, seule la paire d'éléments qui compte.
  const attr = objectifsNiveau('attribut', 0);
  if (attr.branche === 'attribut') {
    const feu = attr.lignes.find((l) => l.effet === 305)!;
    egal(feu.quantites, [[0, 0, 0], [0, 0, 0], [1, 0, 0], [0, 0, 0], [0, 0, 0]], 'Challenger ★ : la réduction des dégâts reçus du Feu, sur une pièce PV de Vent');
  }
  // Artéfacts : les étoiles montent le SEUIL, pas la quantité.
  const seuils = [9, 10, 11].map((i) => {
    const o = objectifsNiveau('attribut', i);
    return o.branche === 'attribut' ? [o.lignes[0].seuil, o.lignes[0].quantites[0][0]] : [];
  });
  egal(seuils, [[14, 1], [16, 1], [18, 1]], 'Justicier ★, ★★, ★★★ en Attribut : 14, 16, 18 %, une pièce par case');

  // ── La mesure ──
  const vide = evaluerProgression(mesurerCompte([], []));
  ok(BRANCHES.every((b) => vide.branches[b].atteints === 0), 'sans rien : chaque branche au premier niveau');
  ok(!vide.legende, 'sans rien : pas de Légende');
  egal(rangAtteint(vide.branches.efficience), 0, 'sans niveau atteint : Débutant');

  // Un compte qui débute : une bonne rune par emplacement des cinq sets du Castel.
  const debut = ['swift', 'energy', 'fatal', 'blade', 'despair'].flatMap(sixEmplacements);
  const compteDebut = mesurerCompte(debut, []);
  const etatDebut = evaluerProgression(compteDebut);
  egal(etatDebut.branches.efficience.atteints, 1, 'une rune à 50 % par case : Efficience à Challenger ★');
  egal(etatDebut.branches.efficience.scores[1], 0.5, 'Challenger ★★ en vise deux par case : 50 %');
  egal(niveauVise(etatDebut.branches.efficience), 1, 'le niveau visé : Challenger ★★');
  egal(brancheMoinsAvancee(etatDebut, 'runes').branche, 'vitesse', 'le rang des runes : celui de la branche la moins avancée');
  egal(manquesNiveau(mesurerNiveau('efficience', 1, compteDebut)).map((t) => [t.compte, t.vise]), [[6, 12], [6, 12]], 'ce qui manque le plus : les sets les plus loin');

  // ⚠️ Les niveaux se suivent : une rune par case de tous les sets de
  // Combattant donne Combattant ★, mais pas Challenger ★★ (deux par case des
  // sets du Castel) : la branche en reste à Challenger ★.
  const combattant = ['violent', 'swift', 'despair', 'will', 'energy', 'blade', 'fatal', 'shield', 'nemesis', 'destroy', 'revenge', 'rage', 'vampire', 'focus', 'guard', 'endure'].flatMap(sixEmplacements);
  const eff = evaluerProgression(mesurerCompte(combattant, [])).branches.efficience;
  ok(eff.scores[3]! >= 1, 'Combattant ★ atteint…');
  egal(eff.atteints, 1, '… mais Challenger ★★ manque : la branche en reste à Challenger ★');

  // Le compte TEL QU'IL EST : une rune sous le seuil ne compte pas.
  const faibles = ['swift', 'energy', 'fatal', 'blade', 'despair'].flatMap((s) => [1, 2, 3, 4, 5, 6].map((e) => rune(s, e)));
  ok(faibles.every((r) => mesure(r).eff < 50), 'des runes sous 50 %…');
  egal(evaluerProgression(mesurerCompte(faibles, [])).branches.efficience.atteints, 0, '… ne comptent pas, même si la meule les y porterait');

  // ── « Où farmer » pour la progression ──
  const recos = recosProgression(etatDebut, compteDebut);
  ok(recos.every((r) => !('raid' in r.lieu)), 'sans « si max », pas de Raid des mondes');
  ok(recos.some((r) => 'donjon' in r.lieu && r.lieu.donjon === 'castel-geant'), 'le Castel du Géant pour les runes du début');
  ok(recos.some((r) => 'donjon' in r.lieu && r.lieu.donjon === 'forteresse-acier'), 'la Forteresse d’acier pour les artéfacts d’attribut');

  // ── Les succès ──
  const vite = rune('swift', 4, { subs: [{ code: 8, value: 26, grind: 0 }, { code: 9, value: 30 }, { code: 10, value: 35 }, { code: 4, value: 40 }] });
  const gear: GearSet = {
    base: { hp: 10000, atk: 700, def: 600, spd: 120, cr: 15, cd: 50, res: 15, acc: 0 },
    runes: [1, 2, 3, 4, 5, 6].map((e) =>
      rune('swift', e, { main: e === 2 ? { code: 8, value: 42 } : rune('swift', e).main, subs: e === 2 ? [] : [{ code: 8, value: 10, grind: 0 }] })
    ),
    artifacts: [artefact({}), artefact({ kind: 'archetype', archetype: 'attack', element: undefined })],
  };
  const succesDe = (c: Partial<Parameters<typeof evaluerSucces>[0]>) => {
    const etats = evaluerSucces({ runes: [], artefacts: [], equipements: [], ...c });
    return (id: string) => etats.find((s) => s.def.id === id)!;
  };
  const de = succesDe({ runes: mesurerEfficiences([vite, ...gear.runes]), artefacts: gear.artifacts, equipements: [gear] });
  egal([nieme([5, 1, 9, 3], 2), nieme([1], 3)], [5, 0], 'la n-ième meilleure qualité ; 0 s’il manque des pièces');
  ok(evaluerSucces({ runes: [], artefacts: [], equipements: [] }).every((s) => s.atteints === 0 && s.prochain === s.def.paliers[0]), 'sans rien : aucun palier');
  ok(SUCCES.every((s) => s.paliers.length === 3 && s.paliers[0] < s.paliers[1] && s.paliers[1] < s.paliers[2]), 'trois paliers de qualité croissants : bronze, argent, or');

  // ⚠️ La QUALITÉ, pas la quantité : dix runes Violent au même niveau donnent ce
  // niveau ; neuf, rien ; trente moyennes, pas plus que dix.
  const violente = (subs: EffectLine[]) => rune('violent', 2, { subs });
  const fortes = Array.from({ length: 10 }, () => violente([{ code: 9, value: 30 }, { code: 10, value: 35 }, { code: 8, value: 4, grind: 0 }]));
  const effForte = mesure(fortes[0]).eff;
  ok(effForte >= 110 && effForte < 115, `une Violent à ${effForte.toFixed(1)} % : entre l’argent et l’or`);
  egal(
    [succesDe({ runes: mesurerEfficiences(fortes) })('violent').valeur, succesDe({ runes: mesurerEfficiences(fortes) })('violent').atteints],
    [effForte, 2],
    'dix runes Violent à ce niveau : l’argent'
  );
  egal(succesDe({ runes: mesurerEfficiences(fortes.slice(1)) })('violent').valeur, 0, 'neuf seulement : rien, il en faut dix');
  const moyennes = Array.from({ length: 30 }, () => violente([{ code: 9, value: 10 }]));
  egal(succesDe({ runes: mesurerEfficiences(moyennes) })('violent').atteints, 0, 'trente runes moyennes : aucun palier');

  // Une pièce d'exception : la meilleure.
  egal([de('scoreRune').valeur, de('scoreRune').atteints, de('scoreRune').prochain], [387, 3, null], 'une rune à 387 de score (26/30 + 30/30 + 35/35 + 40/40) : l’or');
  egal([de('vitesse').valeur, de('vitesse').atteints, de('vitesse').prochain], [26, 1, 30], 'VIT en secondaire : 26, bronze, l’argent à 30');
  egal(de('vitrine').valeur, 387 + 4 * 33, 'Rapide : le meilleur score de chaque emplacement, en somme (l’emplacement 2 sans secondaire : 0)');
  const vitrine = [1, 2, 3, 4, 5, 6].map((e) => rune('violent', e, { subs: [{ code: 9, value: 30 }, { code: 10, value: 35 }, { code: 8, value: 9, grind: 0 }] }));
  egal(succesDe({ runes: mesurerEfficiences(vitrine) })('vitrine').valeur, 6 * 230, 'six emplacements Violent à 230 : 1 380, le bronze');
  const releve = artefact({ subs: [{ code: 303, value: 3 }, { code: 308, value: 11 }, { code: 302, value: 6 }, { code: 219, value: 9 }] });
  egal(succesDe({ artefacts: [releve] })('scoreArtefact').valeur, 147, 'un artéfact : le score du jeu (147 sur cet artéfact relevé)');
  const remparts = Array.from({ length: 10 }, (_, i) => artefact({ subs: [{ code: 305, value: 21 + (i % 2) }] }));
  egal(succesDe({ artefacts: remparts })('bouclier').valeur, 21, 'dix artéfacts d’attribut : la réduction de la dixième, 21 — le bronze');
  egal(de('eclair').valeur, 120 + 42 + 50 + 30, 'la VIT d’un monstre équipé : base, runes et bonus de Rapide');
  egal([de('eclair').atteints, de('eclair').prochain], [0, 250], '242 de VIT : le bronze à 250');
  egal(de('escouade').valeur, 0, 'un seul monstre équipé : pas d’escouade de dix');
}
