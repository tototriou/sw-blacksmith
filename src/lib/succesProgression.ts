import { ArtifactDetail, GearSet } from '../types';
import { artifactScore } from './artifacts';
import { runeScore } from './effects';
import { RuneEfficience, vitesseSecondaire } from './objectifsCompte';
import { DC_COMPETENCES, INFLIGES, RECUS, SOINS_PRECISION } from './progressionObjectifs';
import { computeStats } from './stats';

// LES SUCCÈS de la progression : des badges à part de l'arbre, sous lui dans
// la vue Progression. Voir docs/02-app/compte/feat-progression.md § Les succès.
//
// ⚠️ Un succès mesure la QUALITÉ, jamais la quantité : ses paliers (bronze,
// argent, or) sont des seuils de qualité — efficience, score du jeu, VIT,
// secondaire d'artéfact — que doit atteindre un nombre FIXE de pièces (« dix
// runes Violent à 110 % », « une rune à 280 de score »). La valeur d'un succès
// est donc la qualité de sa `nombre`-ième meilleure pièce : entasser des pièces
// moyennes n'y change rien. Ils ne comptent pas pour les rangs.
//
// ⚠️ Les paliers sont PROVISOIRES, comme ceux de l'arbre. Calés comme lui : le
// compte de fin de jeu qui sert de point de calage (Justicier ★★) a l'argent
// presque partout, l'or sur ses meilleurs sets.

export type DomaineSucces = 'runes' | 'artefacts' | 'monstres';

export interface CompteSucces {
  runes: readonly RuneEfficience[];
  artefacts: readonly ArtifactDetail[];
  // L'équipement des monstres 6★ de la box (ceux qui en ont un).
  equipements: readonly GearSet[];
}

export type CleSucces =
  | 'set'
  | 'scoreRune'
  | 'efficience'
  | 'vitesse'
  | 'vitrine'
  | 'scoreArtefact'
  | 'bouclier'
  | 'infliges'
  | 'coupCritique'
  | 'soinsPrecision'
  | 'eclair'
  | 'escouade';

// Ce que mesure la qualité : un pourcentage (efficience, secondaire
// d'artéfact) ou un nombre (score, VIT).
export type UniteSucces = 'pourcent' | 'nombre';

export interface DefSucces {
  // Unique : la clé, ou le set pour un succès de set.
  id: string;
  cle: CleSucces;
  // Le set d'un succès de set.
  set?: string;
  domaine: DomaineSucces;
  // Les pièces qui doivent atteindre le palier : 1, la meilleure.
  nombre: number;
  // Trois seuils de qualité croissants : bronze, argent, or.
  paliers: readonly number[];
  unite: UniteSucces;
  // La qualité de chaque pièce mesurée.
  qualites: (c: CompteSucces) => number[];
}

// La qualité de la n-ième meilleure pièce ; 0 s'il en manque.
export function nieme(valeurs: readonly number[], n: number): number {
  return [...valeurs].sort((x, y) => y - x)[n - 1] ?? 0;
}

// La meilleure valeur, sur un artéfact de cette sorte, d'une de ces secondaires.
const secondaire = (arts: readonly ArtifactDetail[], kind: ArtifactDetail['kind'], codes: readonly number[]) =>
  arts.filter((a) => a.kind === kind).map((a) => a.subs.reduce((m, s) => (codes.includes(s.code) && s.value > m ? s.value : m), 0));

// La VIT d'un monstre équipé : base, runes, sets et artéfacts.
const vitesseMonstre = (g: GearSet) => {
  const vit = computeStats(g).find((s) => s.key === 'spd');
  return vit ? Math.floor(vit.base + vit.bonus) : 0;
};

// Le meilleur score de chacun des six emplacements d'un set, en somme : un
// set « en vitrine ». Le jeu en fait un objectif de sa Maîtrise d'invocateur.
function vitrines(runes: readonly RuneEfficience[]): number[] {
  const meilleur = new Map<string, number[]>();
  for (const { rune } of runes) {
    const parEmplacement = meilleur.get(rune.set) ?? [0, 0, 0, 0, 0, 0];
    parEmplacement[rune.slot - 1] = Math.max(parEmplacement[rune.slot - 1] ?? 0, runeScore(rune));
    meilleur.set(rune.set, parEmplacement);
  }
  return [...meilleur.values()].map((p) => p.reduce((s, v) => s + v, 0));
}

// Les sets du PvP : dix runes de chacun, à 105, 110, 115 % d'efficience.
export const SETS_SUCCES = ['violent', 'swift', 'despair', 'will', 'shield', 'destroy', 'nemesis', 'seal'];
const RUNES_PAR_SET = 10;

const deSet = (set: string): DefSucces => ({
  id: set,
  cle: 'set',
  set,
  domaine: 'runes',
  nombre: RUNES_PAR_SET,
  paliers: [105, 110, 115],
  unite: 'pourcent',
  qualites: (c) => c.runes.filter(({ rune }) => rune.set === set).map(({ eff }) => eff),
});

export const SUCCES: readonly DefSucces[] = [
  // Runes
  ...SETS_SUCCES.map(deSet),
  { id: 'scoreRune', cle: 'scoreRune', domaine: 'runes', nombre: 1, paliers: [260, 280, 300], unite: 'nombre', qualites: (c) => c.runes.map(({ rune }) => runeScore(rune)) },
  { id: 'efficience', cle: 'efficience', domaine: 'runes', nombre: 1, paliers: [125, 135, 145], unite: 'pourcent', qualites: (c) => c.runes.map(({ eff }) => eff) },
  { id: 'vitesse', cle: 'vitesse', domaine: 'runes', nombre: 1, paliers: [25, 30, 35], unite: 'nombre', qualites: (c) => c.runes.map(({ rune }) => vitesseSecondaire(rune)) },
  { id: 'vitrine', cle: 'vitrine', domaine: 'runes', nombre: 1, paliers: [1300, 1450, 1600], unite: 'nombre', qualites: (c) => vitrines(c.runes) },
  // Artéfacts
  { id: 'scoreArtefact', cle: 'scoreArtefact', domaine: 'artefacts', nombre: 1, paliers: [190, 210, 230], unite: 'nombre', qualites: (c) => c.artefacts.map(artifactScore) },
  { id: 'bouclier', cle: 'bouclier', domaine: 'artefacts', nombre: 10, paliers: [20, 23, 26], unite: 'pourcent', qualites: (c) => secondaire(c.artefacts, 'element', RECUS) },
  { id: 'infliges', cle: 'infliges', domaine: 'artefacts', nombre: 10, paliers: [16, 19, 22], unite: 'pourcent', qualites: (c) => secondaire(c.artefacts, 'element', INFLIGES) },
  { id: 'coupCritique', cle: 'coupCritique', domaine: 'artefacts', nombre: 10, paliers: [18, 22, 26], unite: 'pourcent', qualites: (c) => secondaire(c.artefacts, 'archetype', DC_COMPETENCES) },
  { id: 'soinsPrecision', cle: 'soinsPrecision', domaine: 'artefacts', nombre: 10, paliers: [18, 22, 26], unite: 'pourcent', qualites: (c) => secondaire(c.artefacts, 'archetype', SOINS_PRECISION) },
  // Monstres
  { id: 'eclair', cle: 'eclair', domaine: 'monstres', nombre: 1, paliers: [250, 300, 350], unite: 'nombre', qualites: (c) => c.equipements.map(vitesseMonstre) },
  { id: 'escouade', cle: 'escouade', domaine: 'monstres', nombre: 10, paliers: [220, 250, 280], unite: 'nombre', qualites: (c) => c.equipements.map(vitesseMonstre) },
];

export interface EtatSucces {
  def: DefSucces;
  // La qualité de la `nombre`-ième meilleure pièce.
  valeur: number;
  // Les paliers atteints : 0 (aucun) … 3.
  atteints: number;
  // Le palier suivant, s'il en reste un.
  prochain: number | null;
}

export function evaluerSucces(compte: CompteSucces): EtatSucces[] {
  return SUCCES.map((def) => {
    const valeur = nieme(def.qualites(compte), def.nombre);
    const atteints = def.paliers.filter((p) => valeur >= p).length;
    return { def, valeur, atteints, prochain: def.paliers[atteints] ?? null };
  });
}
