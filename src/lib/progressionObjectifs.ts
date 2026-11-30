import { ArtifactDetail, RuneDetail } from '../types';
import { runeEfficiency } from './effects';
import {
  BlocProfondeur,
  FamilleObjectifs,
  LigneArtefact,
  ObjectifSet,
  Palier,
  RuneMesuree,
  TableauProfondeur,
  profondeurArtefacts,
  profondeurPalier,
  profondeurVitesse,
  scoreDesTableaux,
} from './objectifsCompte';
import { RecoFarm, recosFarm } from './farmObjectifs';
import donnees from './paliersProgression.json';

// LA PROGRESSION DES OBJECTIFS : un arbre de PALIERS fixés par l'app, pour
// tous les comptes, aux rangs de l'arène — chacun au FORMAT DES OBJECTIFS
// PERSO (des runes par set et par emplacement à une efficience, à une VIT en
// secondaire ; des artéfacts par élément ou style et par principale, à une
// secondaire). Chaque joueur y trouve son palier et, au suivant, ses objectifs
// d'amélioration, sans avoir à régler les siens. Voir
// docs/02-app/compte/feat-progression.md.
//
// Quatre BRANCHES — Efficience et Vitesse pour les runes, Attribut et Type pour
// les artéfacts — montent chacune les cinq RANGS à étoiles de l'arène
// (Challenger, Combattant, Conquérant, Justicier, Gardien), trois ÉTOILES par
// rang, puis Légende : seize NIVEAUX par branche. Débutant est la racine.
//
//  - ⚠️ Les paliers sont ÉCRITS À LA MAIN, niveau par niveau, dans
//    paliersProgression.json — par l'atelier des paliers
//    (scripts/atelier-paliers/), qui les mesure en direct sur un compte. Aucune
//    règle ne les déduit : un niveau demande ce qui y est écrit.
//  - Un niveau se mesure comme un palier des objectifs perso
//    (`profondeurPalier`, `profondeurVitesse`, `profondeurArtefacts`) : son
//    score est le rapport des totaux, case par case plafonnée ; il est ATTEINT
//    quand chaque case l'est (score ≥ 100 %).
//  - ⚠️ Le compte TEL QU'IL EST : aucun « si max ».
//  - ⚠️ Les niveaux se suivent : une branche en est au premier niveau qu'elle
//    n'a pas, même si un niveau plus loin se trouve atteint.

export type CleBranche = 'efficience' | 'vitesse' | 'attribut' | 'type';
export const BRANCHES: readonly CleBranche[] = ['efficience', 'vitesse', 'attribut', 'type'];
export type Domaine = 'runes' | 'artefacts';
export const DOMAINE: Record<CleBranche, Domaine> = { efficience: 'runes', vitesse: 'runes', attribut: 'artefacts', type: 'artefacts' };
export const DOMAINES: readonly Domaine[] = ['runes', 'artefacts'];

// Les rangs de l'arène : 0 Débutant (la racine), 1 Challenger, 2 Combattant,
// 3 Conquérant, 4 Justicier (Punisher, ajouté au jeu en v8.1.9 entre Conquérant
// et Gardien), 5 Gardien, 6 Légende.
export type Rang = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const RANGS: readonly Rang[] = [0, 1, 2, 3, 4, 5, 6];
export const RANGS_ETOILES: readonly Rang[] = [1, 2, 3, 4, 5];
export const RANG_LEGENDE: Rang = 6;

// Quinze niveaux à étoiles (Challenger ★ … Gardien ★★★), puis Légende.
export const NIVEAUX_ETOILES = RANGS_ETOILES.length * 3;
export const NIVEAUX_PAR_BRANCHE = NIVEAUX_ETOILES + 1;
export const NIVEAU_LEGENDE = NIVEAUX_ETOILES;

export interface PositionNiveau {
  rang: Rang;
  // 1 à 3 ; 0 pour Légende, qui n'a pas d'étoiles.
  etoiles: 0 | 1 | 2 | 3;
}

export function positionNiveau(index: number): PositionNiveau {
  if (index >= NIVEAU_LEGENDE) return { rang: RANG_LEGENDE, etoiles: 0 };
  return { rang: (1 + Math.floor(index / 3)) as Rang, etoiles: ((index % 3) + 1) as 1 | 2 | 3 };
}

// La quantité à `etoiles` sur les `q` d'un rang : un tiers, deux tiers, tout —
// arrondi au-dessus, pour qu'une case visée le reste. Légende : tout. Une aide
// de l'atelier pour décliner un rang en étoiles, pas une règle du moteur.
export function quantiteEtoiles(q: number, etoiles: number): number {
  if (q <= 0) return 0;
  return etoiles === 0 ? q : Math.ceil((q * etoiles) / 3);
}

// ─── Les paliers ────────────────────────────────────────────────────────────

// Les seize niveaux de chaque branche, au format des objectifs perso : des
// sets (Efficience sur 6 emplacements, Vitesse sur 5, sans le 2) ou des lignes
// de secondaires d'artéfact (colonnes par élément ou par style).
export interface PaliersProgression {
  efficience: ObjectifSet[][];
  vitesse: ObjectifSet[][];
  attribut: LigneArtefact[][];
  type: LigneArtefact[][];
}
export const PALIERS: PaliersProgression = donnees as PaliersProgression;

// Les secondaires d'artéfact (codes com2us, effects.ts) que lisent les succès.
export const RECUS = [305, 306, 307, 308, 309];
export const INFLIGES = [300, 301, 302, 303, 304];
export const DC_COMPETENCES = [400, 401, 402, 403];
export const SOINS_PRECISION = [404, 405, 406, 407, 408, 409];

// ─── Les objectifs d'un niveau ──────────────────────────────────────────────

// Un niveau, au format des objectifs perso de sa branche.
export type ObjectifsNiveau =
  | { branche: 'efficience'; palier: Palier }
  | { branche: 'vitesse'; sets: ObjectifSet[] }
  | { branche: 'attribut' | 'type'; lignes: LigneArtefact[] };

// `paliers` : ceux de l'app, ou le brouillon de l'atelier.
export function objectifsNiveau(branche: CleBranche, index: number, paliers: PaliersProgression = PALIERS): ObjectifsNiveau {
  switch (branche) {
    case 'efficience':
      return { branche, palier: { sets: paliers.efficience[index] ?? [] } };
    case 'vitesse':
      return { branche, sets: paliers.vitesse[index] ?? [] };
    case 'attribut':
    case 'type':
      return { branche, lignes: paliers[branche][index] ?? [] };
  }
}

// ─── La mesure ──────────────────────────────────────────────────────────────

// Le compte, mesuré UNE fois pour tous les niveaux. Sans « si max » : le
// potentiel d'une rune vaut son efficience actuelle.
export interface CompteMesure {
  runes: readonly RuneMesuree[];
  detail: readonly RuneDetail[];
  artefacts: readonly ArtifactDetail[];
}
export function mesurerCompte(runes: readonly RuneDetail[], artefacts: readonly ArtifactDetail[]): CompteMesure {
  return {
    runes: runes.map((rune) => {
      const eff = runeEfficiency(rune);
      return { rune, eff, effMax: { heroique: eff, legendaire: eff } };
    }),
    detail: runes,
    artefacts,
  };
}

// Un niveau mesuré : ses blocs (un pour les runes ; un par famille de
// secondaire pour les artéfacts) et son score.
export interface MesureNiveau {
  objectifs: ObjectifsNiveau;
  blocs: BlocProfondeur[];
  familles: FamilleObjectifs[];
  score: number | null;
}

export function mesurerNiveau(branche: CleBranche, index: number, compte: CompteMesure, paliers: PaliersProgression = PALIERS): MesureNiveau {
  const objectifs = objectifsNiveau(branche, index, paliers);
  let familles: FamilleObjectifs[] = [];
  let blocs: BlocProfondeur[];
  if (objectifs.branche === 'efficience') blocs = [profondeurPalier(objectifs.palier, compte.runes)];
  else if (objectifs.branche === 'vitesse') blocs = [profondeurVitesse(objectifs.sets, compte.detail)];
  else {
    familles = profondeurArtefacts(objectifs.lignes, compte.artefacts, objectifs.branche);
    blocs = familles.map((f) => f.bloc);
  }
  return { objectifs, blocs, familles, score: scoreDesTableaux(blocs.flatMap((b) => b.tableaux)) };
}

const atteint = (score: number | null) => score !== null && score >= 1;

export interface EtatBranche {
  branche: CleBranche;
  // Les niveaux atteints d'affilée, de 0 à `NIVEAUX_PAR_BRANCHE`.
  atteints: number;
  // Le score de chaque niveau, dans l'ordre (même au-delà du premier manqué).
  scores: (number | null)[];
}

export interface EtatProgression {
  branches: Record<CleBranche, EtatBranche>;
  // Légende : les quatre branches au bout.
  legende: boolean;
}

export function evaluerBranche(branche: CleBranche, compte: CompteMesure, paliers: PaliersProgression = PALIERS): EtatBranche {
  const scores = Array.from({ length: NIVEAUX_PAR_BRANCHE }, (_, i) => mesurerNiveau(branche, i, compte, paliers).score);
  const manque = scores.findIndex((s) => !atteint(s));
  return { branche, atteints: manque === -1 ? NIVEAUX_PAR_BRANCHE : manque, scores };
}

export function evaluerProgression(compte: CompteMesure, paliers: PaliersProgression = PALIERS): EtatProgression {
  const branches = Object.fromEntries(BRANCHES.map((b) => [b, evaluerBranche(b, compte, paliers)])) as Record<CleBranche, EtatBranche>;
  return { branches, legende: BRANCHES.every((b) => branches[b].atteints === NIVEAUX_PAR_BRANCHE) };
}

// Le niveau visé d'une branche : le premier qu'elle n'a pas ; une branche au
// bout garde Légende.
export const niveauVise = (e: EtatBranche) => Math.min(e.atteints, NIVEAU_LEGENDE);

// Le rang ATTEINT d'une branche : celui de son dernier niveau atteint ;
// Débutant tant qu'elle n'en a aucun.
export function rangAtteint(e: { atteints: number }): Rang {
  return e.atteints === 0 ? 0 : positionNiveau(e.atteints - 1).rang;
}

// Le rang d'un domaine : celui de sa branche la moins avancée.
export function brancheMoinsAvancee(etat: EtatProgression, domaine: Domaine): EtatBranche {
  return BRANCHES.filter((b) => DOMAINE[b] === domaine)
    .map((b) => etat.branches[b])
    .reduce((x, y) => (y.atteints < x.atteints ? y : x));
}

// Ce qui manque le plus à un niveau : ses fiches (un set, une secondaire) les
// plus loin du compte, le plus grand écart d'abord.
export function manquesNiveau(m: MesureNiveau, n = 2): TableauProfondeur[] {
  return m.blocs
    .flatMap((b) => b.tableaux)
    .filter((t) => t.compte < t.vise)
    .sort((a, b) => b.vise - b.compte - (a.vise - a.compte))
    .slice(0, n);
}

// « Où farmer » pour la progression : le niveau VISÉ de chaque branche, son
// manque cumulé par donjon, classé comme pour les objectifs perso
// (`recosFarm`). Sans « si max » : pas de Raid des mondes — les runes passent
// en bloc sans palier.
export function recosProgression(etat: EtatProgression, compte: CompteMesure): RecoFarm[] {
  const vise = (b: CleBranche) => mesurerNiveau(b, niveauVise(etat.branches[b]), compte);
  const runes = [vise('efficience'), vise('vitesse')].flatMap((m) => m.blocs);
  return recosFarm([], { tableaux: runes.flatMap((b) => b.tableaux), parLigne: [], global: null }, {
    attribut: vise('attribut').familles,
    type: vise('type').familles,
  });
}
