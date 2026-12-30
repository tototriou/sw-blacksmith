// Le TRI des artéfacts — Mon compte › Artéfacts › Tri
// (docs/02-app/compte/feat-tri-artefacts.md). Quels artéfacts garder, lesquels regarder, lesquels
// vendre : pour n'importe quel compte, d'après l'état du compte lui-même, sans aucun réglage.
//
// ⚠️ **Rien n'est réglé pour un compte.** Les seuils viennent du stock : une échelle garde les N
// meilleurs d'une propriété, et la valeur du N-ième EST le seuil (« ≥ 22 % » sur un gros compte,
// « ≥ 18 % » sur un petit). La profondeur dit combien de pièces un contenu demande : peu sur un
// élément, beaucoup en multi-coups, où elle suit la box. Ailleurs les monstres ne pèsent qu'un peu.
//
// Un artéfact est jugé, dans l'ordre :
//  1. un INTANGIBLE se garde toujours : c'est le joker du stock ;
//  2. une ÉCHELLE : il est parmi les meilleurs de son attribut ou de son type sur une propriété
//     (dégâts reçus du Feu, soins S2, dégâts proportionnels à la VIT…) — sa profondeur ; les dégâts
//     infligés à un élément ou reçus de lui, les 5 meilleurs, toutes principales confondues ;
//     un QUAD (quatre améliorations sur une ligne) aussi, même peu cohérent ;
//  3. MULTI-COUPS : au moins deux lignes de dégâts proportionnels (PV, ATQ, DEF, VIT), peu de pièces
//     du même groupe font mieux sur toutes à la fois — la RTA demande d'en équiper autant que la box
//     a de monstres qui frappent ;
//  4. sinon il est VENDABLE quand assez de pièces de son groupe le battent sur toutes ses lignes
//     améliorées à la fois, quand sa ligne la plus montée n'est pas parmi les meilleures et que ses
//     autres lignes ne font pas un ensemble, ou quand elles sont moins cohérentes que son groupe ;
//  5. le reste est À VOIR, classé par cohérence — à condition qu'un monstre puisse se servir d'au
//     moins deux de ses lignes solides ; sinon il est à vendre.
// Ce qui serait vendu est ensuite rattrapé, dans l'ordre :
//  a. jamais converti, avec une ligne proportionnelle montée : à garder, une autre ligne à
//     convertir ;
//  b. jamais converti, cohérent avec son groupe une fois une ligne convertie : à voir ;
//  c. pas encore au +15, deux lignes du même rôle : à voir, ses améliorations ne sont pas tombées.
// Viennent enfin les ex æquo (la raison le dit), puis les pièces utilisées.
//
// ⚠️ **Une pièce UTILISÉE n'est jamais à vendre** — portée par un monstre, ou dans un preset RTA :
// celle que le tri jetterait passe à voir, sa raison de vente gardée. Le joueur la remplace avant de
// la vendre.
//
// ⚠️ **On compare des valeurs brutes, propriété par propriété** : deux propriétés n'ont pas
// d'échelle commune (docs/02-app/compte/feat-calcul-artefacts.md). La COHÉRENCE seule les additionne,
// chacune rapportée à son plafond, et seulement entre lignes qui servent le même porteur.

import type { ArtifactArchetype, ArtifactDetail, ArtifactKind, ElementKey, EffectLine } from '../types';
import { ARTIFACT_EFF_DIVISOR, ARTIFACT_SUB_MAX, artifactFitsMonster, artifactRolls, artifactScore, maxRolls } from './artifacts';
import { isArtifactSub } from './effects';
import { profilCompetences, type IndexCompetences, type ProfilCompetences } from './indexCompetences';

/* ---- Les propriétés --------------------------------------------------------- */

// Le monstre qu'une ligne sert. ⚠️ **Des rôles précis, pas trois grandes familles** : soins,
// dégâts proportionnels, dégâts crit et effet de buff d'ATQ servent tous « un monstre », mais jamais
// le même — un artéfact qui les porte n'a aucune cohérence.
export type Role = 'multi' | 'nuker' | 'bruiser' | 'tank' | 'soigneur' | 'debuffeur' | 'buffeur' | 'bombeur';
export const ROLES: Role[] = ['multi', 'nuker', 'bruiser', 'tank', 'soigneur', 'debuffeur', 'buffeur', 'bombeur'];

// Dégâts supplémentaires proportionnels aux PV, à l'ATQ, à la DEF, à la VIT : ils s'ajoutent à
// CHAQUE coup, d'où leur prix sur les monstres qui frappent plusieurs fois.
export const CODES_PROPORTIONNELS = [218, 219, 220, 221];

// ⚠️ **Le MULTI-COUPS est un rôle à part entière.** Les quatre lignes proportionnelles vont dans le
// même accumulateur de dégâts bruts, ajoutés à CHAQUE coup, quelle que soit la principale
// (docs/02-app/degats-reels/feat-artefacts-et-degats-bruts.md, relevé Julie : 21 % de la DEF et
// 0,7 % des PV, à 1 % près). Deux lignes ou plus se cumulent : elles sont cohérentes entre elles.
const PRINCIPALE_DE_LA_LIGNE: Record<number, number> = { 218: 100, 219: 101, 220: 102 };
const lignesProportionnelles = (art: Pick<ArtifactDetail, 'subs'>) => art.subs.filter((s) => CODES_PROPORTIONNELS.includes(s.code));
// Une ligne proportionnelle SEULE que la principale contredit : des dégâts proportionnels à la DEF,
// seuls, sur une principale ATQ. ⚠️ **Elle compte dans la cohérence**, et coûte à l'artéfact
// `PENALITE_PRINCIPALE` points : la principale ne va pas avec le reste, la pièce sert quand même.
// À deux lignes ou plus, rien n'est contredit ; la VIT ne l'est jamais.
export const ligneContredite = (art: Pick<ArtifactDetail, 'main' | 'subs'>, code: number) =>
  PRINCIPALE_DE_LA_LIGNE[code] !== undefined && PRINCIPALE_DE_LA_LIGNE[code] !== art.main.code && lignesProportionnelles(art).length < 2;

interface Propriete {
  // La profondeur d'échelle de base : combien en garder par attribut ou par type.
  profondeur: number;
  roles: Role[];
}
const P = (profondeur: number, ...roles: Role[]): Propriete => ({ profondeur, roles });
const plage = (de: number, a: number) => Array.from({ length: a - de + 1 }, (_, i) => de + i);

// ⚠️ **Dégâts infligés à un élément et reçus de lui** : une seule échelle par attribut et par
// propriété, toutes principales confondues, à profondeur fixe — un combat n'en demande que quelques-unes.
export const PROFONDEUR_ELEMENTAIRE = 5;
const CODES_ELEMENTAIRES = new Set(plage(300, 309));
// La « principale » d'une échelle commune à toutes.
const TOUTES_PRINCIPALES = 0;
const principaleDeLEchelle = (code: number, principale: number) => (CODES_ELEMENTAIRES.has(code) ? TOUTES_PRINCIPALES : principale);

// ⚠️ **La profondeur est la même pour tous les comptes** (sauf le multi-coups) : combien de pièces de chaque propriété un
// compte doit pouvoir équiper à la fois, par attribut ou par type. Un compte qui débute remplit la
// même profondeur avec des pièces moins bonnes : c'est son seuil qui baisse, pas sa profondeur.
// Calibrée sur ce qu'un compte avancé joue (défenses et attaques de siège, presets RTA, Cairos :
// 335 artéfacts), par cible, arrondi au-dessus — docs/02-app/compte/feat-tri-artefacts.md. L'ordre :
// le multi-coups (dégâts proportionnels), puis le nuker (crit mono-cible, crit de compétence), puis
// l'élémentaire (dégâts infligés et reçus).
const PROPRIETES: Record<number, Propriete> = {
  ...Object.fromEntries(plage(305, 309).map((c) => [c, P(PROFONDEUR_ELEMENTAIRE, 'bruiser', 'tank', 'soigneur', 'debuffeur', 'buffeur')])), // dégâts reçus d'un élément
  ...Object.fromEntries(plage(300, 304).map((c) => [c, P(PROFONDEUR_ELEMENTAIRE, 'nuker')])), // dégâts infligés à un élément
  218: P(12, 'multi', 'bruiser', 'tank'), // proportionnels aux PV
  219: P(12, 'multi', 'nuker', 'bruiser'), // … à l'ATQ
  220: P(8, 'multi', 'bruiser'), // … à la DEF
  221: P(12, 'multi', 'nuker', 'bruiser'), // … à la VIT
  // Dégâts crit d'une compétence : la S2 d'abord.
  400: P(7, 'nuker', 'bruiser'), 401: P(9, 'nuker', 'bruiser'), 402: P(5, 'nuker', 'bruiser'), 403: P(3, 'nuker', 'bruiser'),
  410: P(6, 'nuker', 'bruiser'), 411: P(7, 'nuker', 'bruiser'), // … de la S3 ou S4, de la 1re attaque
  // ⚠️ Soins et précision d'une compétence vont ensemble : un support qui soigne et pose des effets
  // (Arella : soins S3 et précision S3) — un artéfact de support cohérent.
  404: P(6, 'soigneur', 'debuffeur'), 405: P(4, 'soigneur', 'debuffeur'), 406: P(6, 'soigneur', 'debuffeur'), // soins S1, S2, S3
  // La précision S2 est la propriété de type la plus jouée après les dégâts proportionnels.
  // ⚠️ La bombe est un effet nuisible posé par la S2 ou la S3 — aucun monstre ne la pose en S1 : la
  // précision S2 et S3 servent le poseur de bombes, pas la précision S1.
  407: P(6, 'debuffeur', 'soigneur'), 408: P(11, 'debuffeur', 'soigneur', 'bombeur'), 409: P(9, 'debuffeur', 'soigneur', 'bombeur'), // précision S1, S2, S3
  // ⚠️ Les lignes de dégâts servent tout monstre qui frappe, bruiser compris : crit de compétence,
  // crit mono-cible, dégâts proportionnels à l'ATQ forment un artéfact cohérent sur un bruiser.
  222: P(7, 'nuker', 'bruiser'), 223: P(7, 'nuker', 'bruiser'), 224: P(8, 'nuker', 'bruiser'), // dégâts crit selon les PV d'en face, mono-cible
  206: P(6, 'buffeur', 'soigneur', 'debuffeur'), // effet d'augmentation de VIT
  226: P(6, 'nuker', 'buffeur'), 204: P(2, 'nuker'), 205: P(2, 'tank', 'buffeur', 'soigneur'), // effets de renforcement ATQ/DEF, ATQ, DEF
  214: P(5, 'bruiser', 'tank', 'soigneur', 'debuffeur', 'buffeur'), // dégâts crit reçus
  215: P(6, 'bruiser', 'tank'), // vol de vie
  225: P(5, 'nuker', 'bruiser'), 208: P(2, 'nuker', 'bruiser'), 209: P(2, 'nuker'), 210: P(3, 'nuker', 'bombeur'), // contre-attaque et conjointe, contre-attaque, conjointe, bombe
  216: P(2, 'tank', 'soigneur'), 217: P(2, 'tank', 'soigneur'), // résurrection
  200: P(2, 'nuker'), 201: P(2, 'tank', 'bruiser'), 202: P(2, 'nuker', 'buffeur'), // selon les PV perdus
};
const proprieteDe = (code: number): Propriete => PROPRIETES[code] ?? P(2, ...ROLES);

// La principale que chaque rôle cherche : ATQ pour qui frappe à l'ATQ, PV ou DEF pour les autres ;
// un débuffeur s'accommode de tout. Une principale qui ne va pas avec les lignes coûte
// `PENALITE_PRINCIPALE` points de cohérence.
const PRINCIPALE_DU_ROLE: Record<Role, number[]> = {
  multi: [100, 101, 102],
  nuker: [101], bruiser: [100, 102], tank: [100, 102], soigneur: [100, 102], debuffeur: [100, 101, 102], buffeur: [100, 102],
  // Les dégâts d'une bombe suivent l'ATQ de qui la pose.
  bombeur: [101],
};

// ⚠️ Un artéfact de TYPE ne va qu'aux monstres de ce type : un nuker porte un artéfact d'Attaque,
// presque jamais un de Support. Un rôle que le type exclut compte pour 60 %.
// Le multi-coups va sur tous les types : chacun a ses monstres qui frappent plusieurs fois.
const ROLES_DU_TYPE: Record<ArtifactArchetype, Role[]> = {
  // Le poseur de bombes, comme le multi-coups, se trouve dans chaque type.
  attack: ['multi', 'nuker', 'bruiser', 'bombeur'],
  hp: ['multi', 'bruiser', 'tank', 'soigneur', 'buffeur', 'bombeur'],
  defense: ['multi', 'bruiser', 'tank', 'bombeur'],
  support: ['multi', 'soigneur', 'debuffeur', 'buffeur', 'bombeur'],
};

// La part d'une ligne dans son plafond (0 sans plafond connu).
const part = (l: EffectLine) => (ARTIFACT_SUB_MAX[l.code] ? l.value / ARTIFACT_SUB_MAX[l.code] : 0);

/* ---- Les seuils ---------------------------------------------------------------- */

// ⚠️ Les meilleurs du COMPTE sur chaque propriété, toutes cibles confondues, se gardent toujours.
export const MEILLEURS_DU_COMPTE = 3;

// ⚠️ **Une échelle garde au moins trois pièces**, quelle que soit sa profondeur : le top 3 de
// chaque propriété, par attribut ou par type.
export const MINIMUM_ECHELLE = 3;

// ⚠️ **Des ex æquo se départagent par la cohérence, le score ne pesant qu'un peu** : de deux pièces à
// la même valeur, on garde celle dont les autres lignes servent le même monstre. Celle qui part le
// dit (raison `exAequo`).
export const POIDS_SCORE_DEPARTAGE = 0.1;

// Les principales d'un artéfact : PV, ATQ, DEF.
export const PRINCIPALES = [100, 101, 102];

// ⚠️ **La profondeur d'une propriété se PARTAGE entre les principales**, selon la part de chacune
// parmi les pièces de la cible qui portent la propriété : elle dit combien de monstres le compte
// équipe, toutes principales confondues. La donner entière à chaque principale la triplait (91 % du
// stock d'un compte réel gardé). Chaque principale garde au moins `MINIMUM_ECHELLE` pièces.
function profondeurDe(code: number, principale: number, deLaCible: readonly ArtifactDetail[]): number {
  const porteurs = deLaCible.filter((a) => a.subs.some((s) => s.code === code));
  const part = porteurs.length ? porteurs.filter((a) => a.main.code === principale).length / porteurs.length : 0;
  return proprieteDe(code).profondeur * part;
}

// Combien de pièces doivent battre un artéfact sur toutes ses lignes pour qu'il soit vendable.
export const BATTU_PAR = 6;
// ⚠️ **La profondeur d'un multi-coups suit la box** : la RTA demande d'équiper chaque monstre qui
// frappe, des dizaines par attribut ou par type sur un grand compte. Au moins 12, et au moins 4 par
// principale.
export const PROFONDEUR_MULTI_MINIMUM = 12;
export const PROFONDEUR_MULTI_PAR_PRINCIPALE = 4;

// Les points de cohérence que coûte une principale qui ne va pas avec les lignes.
export const PENALITE_PRINCIPALE = 5;

// ⚠️ Un QUAD — les quatre améliorations d'un Légendaire sur la même ligne — se garde toujours, même
// peu cohérent : la pièce est rare.
export const AMELIORATIONS_QUAD = 4;

/* ---- La demande : un peu les monstres ---------------------------------------- */

export interface MonstreJouable {
  element: ElementKey;
  archetype?: ArtifactArchetype | null;
  naturalStars: number | null;
  obtainable?: boolean;
  // Pour retrouver ses compétences, et le nommer.
  com2usId?: number | null;
  name?: string;
}
export type Cible = Exclude<ElementKey, 'unknown'> | ArtifactArchetype;
const ELEMENTS: Cible[] = ['water', 'fire', 'wind', 'light', 'dark'];
const TYPES: Cible[] = ['attack', 'defense', 'hp', 'support'];
const CIBLES: Record<ArtifactKind, Cible[]> = { element: ELEMENTS, archetype: TYPES };

// Le poids d'un attribut ou d'un type : ses monstres face à la moyenne de sa sorte, borné — un
// type peu fourni garde moins de pièces, jamais aucune. L'état du compte d'abord (toute la box) ;
// sans box, les 5★ naturels jouables du jeu.
export function demandeParCible(monstres: readonly MonstreJouable[], box: readonly MonstreJouable[] = []): Record<Cible, number> {
  const n = new Map<Cible, number>();
  for (const m of box.length ? box : monstres.filter((x) => x.naturalStars === 5 && x.obtainable !== false))
    for (const c of [m.element, m.archetype]) if (c && c !== 'unknown') n.set(c as Cible, (n.get(c as Cible) ?? 0) + 1);
  const out = {} as Record<Cible, number>;
  for (const sorte of Object.values(CIBLES)) {
    const moyenne = sorte.reduce((s, c) => s + (n.get(c) ?? 0), 0) / sorte.length;
    for (const c of sorte) out[c] = moyenne ? Math.min(1.25, Math.max(0.75, Math.sqrt((n.get(c) ?? 0) / moyenne))) : 1;
  }
  return out;
}

/* ---- Le jugement -------------------------------------------------------------- */

export type Verdict = 'garder' | 'voir' | 'vendre';

export type Raison =
  | { type: 'intangible' }
  | { type: 'quad'; code: number }
  | { type: 'echelle'; code: number; rang: number; sur: number; seuil: number; cible: Cible; principale: number }
  | { type: 'meilleurDuCompte'; code: number; rang: number }
  | { type: 'multi'; codes: number[]; battuPar: number }
  | { type: 'battu'; battuPar: number; meilleur: ArtifactDetail }
  | { type: 'lignePrincipale'; ligne: RangLigne; garder: number; seuil: number | null }
  | { type: 'peuCoherent'; coherence: number; mediane: number }
  // `monstres` : qui peut se servir de la pièce (3 noms au plus, la box d'abord) ; vide sans index
  // des compétences.
  | { type: 'coherent'; role: Role; lignes: number; monstres: string[] }
  // Aucun monstre ne se sert de deux de ses lignes.
  | { type: 'aucunMonstre' }
  // Jamais converti : remplacer `ligne` donnerait une seconde propriété à côté de `code`.
  | { type: 'aConvertir'; code: number; ligne: number }
  // Pas au +15 : `reste` améliorations à tomber.
  | { type: 'pasMonte'; reste: number }
  // Au seuil d'une échelle, à égalité avec `nb` pièces dont seules `garder` places restaient : perdu
  // au départage (cohérence, un peu le score). À vendre pour `raison`.
  | { type: 'exAequo'; code: number; valeur: number; nb: number; raison: Raison }
  // Portée par un monstre, ou dans un preset RTA : à vendre sinon, pour `raison`.
  | { type: 'utilise'; ou: 'monstre' | 'rta'; raison: Raison };

// Une ligne et sa place parmi les artéfacts de même sorte et même attribut ou type qui portent
// la propriété : `rang` 15 = quatorze font mieux. Un intangible se classe dans toute sa sorte.
export interface RangLigne {
  code: number;
  valeur: number;
  procs: number;
  rang: number;
  sur: number;
}

export interface ArtefactJuge {
  art: ArtifactDetail;
  verdict: Verdict;
  // La première raison décide ; les suivantes l'appuient (d'autres échelles tenues).
  raisons: Raison[];
  // Lignes qui servent le même porteur, rapportées chacune à son plafond, en % (100 : excellent).
  coherence: number;
  role: Role;
  // Les lignes de ce porteur, la plus forte d'abord.
  lignesUtiles: EffectLine[];
  score: number;
  // Chaque ligne, dans l'ordre de l'artéfact, avec son rang.
  rangs: RangLigne[];
  // La plus montée (le plus de procs ; à égalité, la mieux classée) : c'est elle qui fait la pièce.
  principale: RangLigne | null;
}

export interface Echelle {
  sorte: ArtifactKind;
  cible: Cible;
  // Le code de la principale : PV 100, ATQ 101, DEF 102 ; 0 pour une échelle élémentaire, commune aux trois.
  principale: number;
  code: number;
  // Combien on en garde, et la valeur de la dernière gardée : le seuil de ce compte.
  garder: number;
  seuil: number | null;
  porteurs: number;
  // Les pièces à la valeur du seuil, gardées ou non.
  auSeuil: number;
}

export interface ResultatTri {
  juges: ArtefactJuge[];
  echelles: Echelle[];
  compte: Record<Verdict, number>;
}

// Les lignes qui font la valeur d'une pièce : celles qui ont reçu au moins une amélioration. Sans
// aucune (une pièce pas montée), toutes ses lignes.
export function lignesJugees(art: ArtifactDetail): EffectLine[] {
  const subs = art.subs.filter((s) => isArtifactSub(s.code));
  const ameliorees = subs.filter((s) => (s.rolls ?? 0) >= 1);
  return ameliorees.length ? ameliorees : subs;
}

// La cohérence : le rôle que ses lignes servent le mieux, chacune rapportée à son plafond. Une
// principale qui ne va pas avec les lignes (ATQ sur un tank, ou qui contredit une ligne
// proportionnelle seule) coûte `PENALITE_PRINCIPALE` points ; un type qui exclut le rôle compte pour
// 60 % ; une ligne restée à son proc initial, pour moitié — des procs bas ne font pas une pièce.
const poids = (l: EffectLine) => part(l) * ((l.rolls ?? 0) >= 1 ? 1 : 0.5);
// La cohérence d'un rôle ; `null` quand le rôle ne se juge pas (multi-coups à moins de deux lignes).
function coherenceDuRole(art: ArtifactDetail, role: Role): { coherence: number; role: Role; lignesUtiles: EffectLine[] } | null {
  const lignes = art.subs
    .filter((l) => isArtifactSub(l.code) && proprieteDe(l.code).roles.includes(role))
    .sort((a, b) => poids(b) - poids(a));
  // Multi-coups : la principale va à tout, et nourrit en plus une ligne proportionnelle à sa stat.
  if (role === 'multi') {
    if (lignes.length < 2) return null;
    const nourrit = lignes.some((l) => PRINCIPALE_DE_LA_LIGNE[l.code] === art.main.code);
    const c = (lignes.reduce((s, l) => s + poids(l), 0) * (nourrit ? 1.1 : 1) * 100) / ARTIFACT_EFF_DIVISOR;
    return { coherence: c, role, lignesUtiles: lignes };
  }
  const accordType = art.kind === 'archetype' && !art.intangible && art.archetype && !ROLES_DU_TYPE[art.archetype].includes(role) ? 0.6 : 1;
  const discorde = !PRINCIPALE_DU_ROLE[role].includes(art.main.code) || lignes.some((l) => ligneContredite(art, l.code));
  const brute = (lignes.reduce((s, l) => s + poids(l), 0) * accordType * 100) / ARTIFACT_EFF_DIVISOR;
  return { coherence: Math.max(0, brute - (discorde ? PENALITE_PRINCIPALE : 0)), role, lignesUtiles: lignes };
}

export function coherence(art: ArtifactDetail): { coherence: number; role: Role; lignesUtiles: EffectLine[] } {
  let meilleur = { coherence: -1, role: 'nuker' as Role, lignesUtiles: [] as EffectLine[] };
  for (const role of ROLES) {
    const c = coherenceDuRole(art, role);
    if (c && c.coherence > meilleur.coherence) meilleur = c;
  }
  return meilleur;
}

/* ---- La conversion ------------------------------------------------------------- */

// Un proc moyen, en part du plafond (cinq procs au maximum) : ce qu'apporte une ligne convertie.
export const PART_PROC_MOYEN = 0.16;
// Les améliorations qui font d'une ligne le point de départ d'une conversion.
export const AMELIORATIONS_A_CONVERTIR = 2;

// Les propriétés qui existent sur cette sorte : 300-399 d'attribut, 400 et plus de type.
const existeSur = (code: number, sorte: ArtifactKind) => (code >= 400 ? sorte === 'archetype' : code >= 300 ? sorte === 'element' : true);

// La pièce dont une ligne est convertie au profit de `role` : la moins utile à ce rôle cède sa
// place à une propriété du rôle, absente de la pièce, à un proc moyen. La meilleure des possibles.
function apresConversion(art: ArtifactDetail, role: Role): { coherence: number; ligne: number } | null {
  const sert = (l: EffectLine) => (proprieteDe(l.code).roles.includes(role) ? 1 : 0);
  const cede = art.subs.filter((l) => isArtifactSub(l.code)).sort((a, b) => sert(a) - sert(b) || part(a) - part(b))[0];
  if (!cede) return null;
  let meilleur: number | null = null;
  for (const code of Object.keys(PROPRIETES).map(Number)) {
    if (!PROPRIETES[code].roles.includes(role) || !existeSur(code, art.kind) || !ARTIFACT_SUB_MAX[code]) continue;
    if (art.subs.some((l) => l.code === code)) continue;
    const neuve: EffectLine = { code, value: ARTIFACT_SUB_MAX[code] * PART_PROC_MOYEN, rolls: 0, enchant: true };
    const c = coherenceDuRole({ ...art, subs: art.subs.map((l) => (l === cede ? neuve : l)) }, role);
    if (c && (meilleur === null || c.coherence > meilleur)) meilleur = c.coherence;
  }
  return meilleur === null ? null : { coherence: meilleur, ligne: cede.code };
}

/* ---- Qui peut s'en servir ------------------------------------------------------ */

const CODES_DEGATS = new Set([208, 209, ...CODES_PROPORTIONNELS, 222, 223, 224, 225, ...plage(300, 304), ...plage(400, 403), 410, 411]);

// Ce monstre se sert-il de la ligne ? Sans fiche de compétences, seulement de celles qui servent
// tout monstre (défense, buffs).
function seSertDe(code: number, profil: ProfilCompetences | null, debuffs: ReadonlySet<string>): boolean {
  if (CODES_DEGATS.has(code)) return !!profil && profil.proportions.size > 0;
  if (code >= 404 && code <= 406) return !!profil?.effets.has('Heal');
  if (code >= 407 && code <= 409) return !!profil && [...profil.effets].some((n) => debuffs.has(n));
  if (code === 210) return !!profil?.effets.has('Bomb');
  return true;
}

// Les monstres qui se servent d'au moins deux lignes solides de la pièce : la box d'abord, puis le
// jeu. Trois noms au plus.
function porteursDe(art: ArtifactDetail, box: readonly MonstreJouable[], monstres: readonly MonstreJouable[], competences: IndexCompetences): string[] {
  const debuffs = new Set(competences.effets.filter((e) => e.type === 'Debuff').map((e) => e.nom));
  const solides = art.subs.filter((l) => isArtifactSub(l.code) && ligneSolide(l));
  const noms = new Set<string>();
  for (const m of [...box, ...monstres.filter((x) => x.obtainable !== false)]) {
    if (!m.name || !artifactFitsMonster(art, { element: m.element, archetype: m.archetype ?? undefined })) continue;
    const profil = profilCompetences(competences, m.com2usId ?? null);
    if (solides.filter((l) => seSertDe(l.code, profil, debuffs)).length >= 2) noms.add(m.name);
    if (noms.size === 3) break;
  }
  return [...noms];
}

const cibleDe = (art: ArtifactDetail): Cible | null => (art.kind === 'element' ? (art.element as Cible) ?? null : art.archetype ?? null);
const valeur = (art: ArtifactDetail, code: number) => art.subs.find((s) => s.code === code)?.value;
// Une ligne qui compte : améliorée au moins une fois, ou déjà à mi-plafond.
const ligneSolide = (l: EffectLine) => (l.rolls ?? 0) >= 1 || part(l) >= 0.5;
// ⚠️ Une échelle ne garde que des lignes FORTES, à la moitié de leur plafond au moins (15 % de
// réduction, 12,5 % de dégâts élémentaires) : sur une propriété peu portée, garder les dix
// meilleurs gardait sinon presque tous ses porteurs, même à deux procs.
export const PLANCHER_ECHELLE = 0.5;
const ligneForte = (l: EffectLine) => part(l) >= PLANCHER_ECHELLE;

// `b` bat `a` sur `codes` : au moins aussi bien sur chacune, mieux sur l'une — ou à égalité, un
// meilleur départage, puis un plus petit identifiant (de deux jumeaux, un seul part).
function bat(b: ArtifactDetail, a: ArtifactDetail, codes: number[], departage: Map<ArtifactDetail, number>): boolean {
  let mieux = false;
  for (const code of codes) {
    const vb = valeur(b, code) ?? -Infinity;
    const va = valeur(a, code)!;
    if (vb < va) return false;
    if (vb > va) mieux = true;
  }
  if (mieux) return true;
  const [db, da] = [departage.get(b)!, departage.get(a)!];
  return db > da || (db === da && b.id < a.id);
}

// Les artéfacts dont le joueur se sert : `portes`, posés sur un monstre de la box ; `rta`, dans un
// preset RTA (une pièce d'un preset peut dormir dans l'inventaire).
export interface ArtefactsUtilises {
  portes?: ReadonlySet<number>;
  rta?: ReadonlySet<number>;
}

// Les artéfacts posés sur un monstre de la box. Seul un 6★ en porte : la box importée (les 6★)
// les a tous.
export const artefactsPortes = (box: readonly { gear?: { artifacts: readonly Pick<ArtifactDetail, 'id'>[] } }[]): ReadonlySet<number> =>
  new Set(box.flatMap((b) => (b.gear?.artifacts ?? []).map((a) => a.id)).filter((id) => id > 0));

export interface ContexteTri {
  // Tous les monstres du jeu.
  monstres: readonly MonstreJouable[];
  // Ceux du compte.
  box?: readonly MonstreJouable[];
  competences?: IndexCompetences | null;
  utilises?: ArtefactsUtilises;
}

export function trierArtefacts(artifacts: readonly ArtifactDetail[], { monstres, box = [], competences = null, utilises = {} }: ContexteTri): ResultatTri {
  const demande = demandeParCible(monstres, box);
  const scores = new Map(artifacts.map((a) => [a, artifactScore(a)]));
  const coherences = new Map(artifacts.map((a) => [a, coherence(a)]));
  // Le départage des ex æquo : la cohérence, et un peu le score, ramené à la même échelle (le meilleur
  // score du compte vaut 100).
  const scoreMax = Math.max(1, ...scores.values());
  const departage = new Map(artifacts.map((a) => [a, (1 - POIDS_SCORE_DEPARTAGE) * coherences.get(a)!.coherence + POIDS_SCORE_DEPARTAGE * ((100 * scores.get(a)!) / scoreMax)]));
  const parValeur = (code: number) => (a: ArtifactDetail, b: ArtifactDetail) => valeur(b, code)! - valeur(a, code)! || departage.get(b)! - departage.get(a)! || a.id - b.id;

  // Les concurrents d'un groupe : même sorte, même attribut ou type ; un intangible concourt
  // partout dans sa sorte (il se pose sur n'importe quel monstre).
  const parCible = new Map<string, ArtifactDetail[]>();
  for (const art of artifacts) {
    const cibles = art.intangible ? CIBLES[art.kind] : [cibleDe(art)].filter((c): c is Cible => !!c);
    for (const c of cibles) {
      const cle = `${art.kind}|${c}`;
      parCible.set(cle, [...(parCible.get(cle) ?? []), art]);
    }
  }

  // ── Les échelles : par sorte, cible, principale et propriété, les meilleurs du compte.
  // ⚠️ **Une principale différente, ce sont d'autres artéfacts** : un ATQ et un PV ne vont pas au même
  // monstre, ils ne se disputent pas les mêmes places.
  const echelles: Echelle[] = [];
  const tenues = new Map<ArtifactDetail, Raison[]>();
  const groupesEchelles = [...parCible].flatMap(([cle, deLaCible]) => [TOUTES_PRINCIPALES, ...PRINCIPALES].map((principale) => ({ cle, deLaCible, principale })));
  for (const { cle, deLaCible, principale } of groupesEchelles) {
    const [sorte, cible] = cle.split('|') as [ArtifactKind, Cible];
    const commune = principale === TOUTES_PRINCIPALES;
    const liste = commune ? deLaCible : deLaCible.filter((a) => a.main.code === principale);
    const codes = new Set(liste.flatMap((a) => a.subs.map((s) => s.code).filter((c) => isArtifactSub(c) && CODES_ELEMENTAIRES.has(c) === commune)));
    for (const code of codes) {
      const tous = liste.filter((a) => a.subs.some((s) => s.code === code));
      tous.sort(parValeur(code));
      const porteurs = tous.filter((a) => a.subs.some((s) => s.code === code && ligneForte(s)));
      const garder = commune ? PROFONDEUR_ELEMENTAIRE : Math.max(MINIMUM_ECHELLE, Math.round(profondeurDe(code, principale, deLaCible) * demande[cible]));
      // ⚠️ **Le top 3 de chaque propriété se garde toujours**, même sous le plancher : ce sont les
      // pièces du compte qui la portent le mieux.
      const candidats = porteurs.length ? porteurs : tous;
      const gardes = candidats.slice(0, porteurs.length ? garder : MINIMUM_ECHELLE);
      const seuil = gardes.length ? valeur(gardes[gardes.length - 1], code)! : null;
      // Les pièces à la valeur du seuil, gardées ou non : plus que la place restante, c'est un départage.
      const auSeuil = seuil === null ? 0 : candidats.filter((a) => valeur(a, code) === seuil).length;
      echelles.push({ sorte, cible, principale, code, garder, seuil, porteurs: porteurs.length, auSeuil });
      for (const a of gardes) {
        if (a.intangible) continue;
        // Le rang : combien font strictement mieux, plus un — des ex æquo partagent leur rang.
        const rang = 1 + gardes.filter((x) => valeur(x, code)! > valeur(a, code)!).length;
        tenues.set(a, [...(tenues.get(a) ?? []), { type: 'echelle', code, rang, sur: garder, seuil: seuil!, cible, principale: a.main.code }]);
      }
    }
  }

  // ── Le rang de chaque ligne : combien de pièces du même groupe portent mieux la propriété.
  const valeursPar = new Map<string, number[]>();
  // Les lignes élémentaires se classent comme leur échelle : toutes principales confondues.
  const cleRang = (a: ArtifactDetail, code: number, cible: string | null = a.intangible ? '*' : cibleDe(a)) =>
    `${a.kind}|${cible}|${principaleDeLEchelle(code, a.main.code)}|${code}`;
  for (const a of artifacts)
    for (const l of a.subs) {
      if (!isArtifactSub(l.code)) continue;
      // Un intangible concourt dans chaque groupe de sa sorte, comme dans les échelles.
      const cles = a.intangible
        ? [cleRang(a, l.code), ...CIBLES[a.kind].map((c) => cleRang(a, l.code, c))]
        : [cleRang(a, l.code), cleRang(a, l.code, '*')];
      for (const cle of cles) valeursPar.set(cle, [...(valeursPar.get(cle) ?? []), l.value]);
    }
  for (const v of valeursPar.values()) v.sort((a, b) => b - a);
  const rangsDe = (a: ArtifactDetail): RangLigne[] =>
    a.subs.filter((l) => isArtifactSub(l.code)).map((l) => {
      const v = valeursPar.get(cleRang(a, l.code)) ?? [];
      return { code: l.code, valeur: l.value, procs: (l.rolls ?? 0) + 1, rang: 1 + v.filter((x) => x > l.value).length, sur: v.length };
    });
  const echelleDe = new Map(echelles.map((e) => [`${e.sorte}|${e.cible}|${e.principale}|${e.code}`, e]));
  const echelleDeLaLigne = (a: ArtifactDetail, code: number) => echelleDe.get(`${a.kind}|${cibleDe(a)}|${principaleDeLEchelle(code, a.main.code)}|${code}`);

  // ── Les meilleurs du compte sur chaque propriété et chaque principale, toutes sortes et cibles
  // confondues.
  const codesDuCompte = new Set(artifacts.flatMap((a) => a.subs.map((s) => s.code).filter(isArtifactSub)));
  for (const code of codesDuCompte) for (const principale of PRINCIPALES) {
    if (CODES_ELEMENTAIRES.has(code)) continue;
    const porteurs = artifacts.filter((a) => !a.intangible && a.main.code === principale && a.subs.some((s) => s.code === code));
    porteurs.sort(parValeur(code));
    const meilleurs = porteurs.slice(0, MEILLEURS_DU_COMPTE);
    for (const a of meilleurs) {
      const rang = 1 + meilleurs.filter((x) => valeur(x, code)! > valeur(a, code)!).length;
      if (!(tenues.get(a) ?? []).some((r) => r.type === 'echelle' && r.code === code)) tenues.set(a, [...(tenues.get(a) ?? []), { type: 'meilleurDuCompte', code, rang }]);
    }
  }

  // La profondeur multi-coups d'une cible : ses monstres de la box qui infligent des dégâts (sans
  // fiche de compétences, tous comptent).
  const frappeurs = box.filter((m) => {
    const profil = competences ? profilCompetences(competences, m.com2usId ?? null) : null;
    return !profil || profil.proportions.size > 0;
  });
  // … partagée entre les principales, selon leur part parmi les multi-coups de la cible.
  const profondeurMulti = (art: ArtifactDetail): number => {
    const cible = cibleDe(art);
    const duType = frappeurs.filter((m) => m.element === cible || m.archetype === cible).length;
    const multis = (parCible.get(`${art.kind}|${cible}`) ?? []).filter((a) => lignesProportionnelles(a).length >= 2);
    const partPrincipale = multis.length ? multis.filter((a) => a.main.code === art.main.code).length / multis.length : 0;
    return Math.max(PROFONDEUR_MULTI_PAR_PRINCIPALE, Math.round(Math.max(PROFONDEUR_MULTI_MINIMUM, duType) * partPrincipale));
  };

  // La cohérence médiane de chaque groupe (sorte, cible, principale).
  const parGroupe = new Map<string, number[]>();
  for (const a of artifacts) {
    if (a.intangible) continue;
    const cle = `${a.kind}|${cibleDe(a)}|${a.main.code}`;
    parGroupe.set(cle, [...(parGroupe.get(cle) ?? []), coherences.get(a)!.coherence]);
  }
  const medianeCoherence = new Map([...parGroupe].map(([cle, v]) => [cle, v.sort((a, b) => a - b)[Math.floor(v.length / 2)]]));

  // Les pièces du même groupe (sorte, cible, principale) ; puis celles qui battent sur `codes`.
  const groupeDe = (art: ArtifactDetail) => {
    const cible = cibleDe(art);
    return (cible ? parCible.get(`${art.kind}|${cible}`) ?? [] : []).filter((x) => x !== art && x.main.code === art.main.code);
  };
  const battantsDe = (art: ArtifactDetail) => {
    const lignes = lignesJugees(art).map((l) => l.code);
    return groupeDe(art).filter((x) => bat(x, art, lignes, departage));
  };
  const medianeDe = (art: ArtifactDetail) => medianeCoherence.get(`${art.kind}|${cibleDe(art)}|${art.main.code}`) ?? 0;

  const juger = (art: ArtifactDetail): ArtefactJuge => {
    const c = coherences.get(art)!;
    const rangs = rangsDe(art);
    const principale = [...rangs].sort((a, b) => b.procs - a.procs || a.rang / a.sur - b.rang / b.sur)[0] ?? null;
    const base = { art, ...c, score: scores.get(art)!, rangs, principale };
    if (art.intangible) return { ...base, verdict: 'garder', raisons: [{ type: 'intangible' }] };
    // Le meilleur rang d'abord : c'est la raison la plus forte.
    const force = (r: Raison) => (r.type === 'meilleurDuCompte' ? r.rang / 100 : r.type === 'echelle' ? r.rang / r.sur : 1);
    const echelle = (tenues.get(art) ?? []).sort((a, b) => force(a) - force(b));
    if (echelle.length) return { ...base, verdict: 'garder', raisons: echelle };
    const quad = art.subs.find((s) => isArtifactSub(s.code) && (s.rolls ?? 0) >= AMELIORATIONS_QUAD);
    if (quad) return { ...base, verdict: 'garder', raisons: [{ type: 'quad', code: quad.code }] };

    const groupe = groupeDe(art);
    // Une ligne que la principale contredit ne fait pas un multi-coups.
    const props = lignesProportionnelles(art).map((s) => s.code);
    if (props.length >= 2) {
      const battuPar = groupe.filter((x) => bat(x, art, props, departage)).length;
      if (battuPar < profondeurMulti(art)) return { ...base, verdict: 'garder', raisons: [{ type: 'multi', codes: props, battuPar }] };
    }

    const battants = battantsDe(art);
    if (battants.length >= BATTU_PAR) {
      const meilleur = battants.reduce((m, x) => (scores.get(x)! > scores.get(m)! ? x : m));
      return { ...base, verdict: 'vendre', raisons: [{ type: 'battu', battuPar: battants.length, meilleur }] };
    }
    // ⚠️ Sa ligne la plus montée n'est pas parmi les meilleures (sinon une échelle l'aurait
    // gardé) : sans autres lignes qui servent le même monstre, rien ne le retient.
    const utiles = c.lignesUtiles.filter(ligneSolide);
    if (utiles.length <= 1 && principale) {
      const e = echelleDeLaLigne(art, principale.code);
      return { ...base, verdict: 'vendre', raisons: [{ type: 'lignePrincipale', ligne: principale, garder: e?.garder ?? 0, seuil: e?.seuil ?? null }] };
    }
    // ⚠️ Le seuil de cohérence est celui du compte : la médiane de son groupe.
    const mediane = medianeDe(art);
    if (c.coherence < mediane) return { ...base, verdict: 'vendre', raisons: [{ type: 'peuCoherent', coherence: c.coherence, mediane }] };
    const porteurs = competences ? porteursDe(art, box, monstres, competences) : [];
    if (competences && !porteurs.length) return { ...base, verdict: 'vendre', raisons: [{ type: 'aucunMonstre' }] };
    return { ...base, verdict: 'voir', raisons: [{ type: 'coherent', role: c.role, lignes: utiles.length, monstres: porteurs }] };
  };
  // Ce qui serait vendu, mais qu'une conversion ou la montée au +15 peut sauver.
  const rattraper = (j: ArtefactJuge): ArtefactJuge => {
    const { art } = j;
    if (j.verdict !== 'vendre') return j;
    const subs = art.subs.filter((l) => isArtifactSub(l.code));
    // Une seule conversion par pièce : une ligne marquée `enchant` l'a consommée.
    const convertible = !art.intangible && !art.subs.some((l) => l.enchant);
    const sauve = (verdict: Verdict, raison: Raison): ArtefactJuge => ({ ...j, verdict, raisons: [raison] });
    if (convertible) {
      const autres = subs.filter((l) => !CODES_PROPORTIONNELS.includes(l.code)).sort((a, b) => part(a) - part(b));
      const depart = lignesProportionnelles(art)
        .filter((l) => (l.rolls ?? 0) >= AMELIORATIONS_A_CONVERTIR || part(l) >= 0.5)
        .sort((a, b) => part(b) - part(a))[0];
      if (depart && autres.length) return sauve('garder', { type: 'aConvertir', code: depart.code, ligne: autres[0].code });
    }
    // ⚠️ Une conversion ne rend pas une ligne solide : elle ne trouve pas de monstre à la pièce.
    if (convertible && j.raisons[0].type !== 'aucunMonstre' && battantsDe(art).length < BATTU_PAR) {
      let meilleur: { coherence: number; code: number; ligne: number } | null = null;
      for (const role of ROLES) {
        const depart = subs
          .filter((l) => proprieteDe(l.code).roles.includes(role) && (l.rolls ?? 0) >= AMELIORATIONS_A_CONVERTIR)
          .sort((a, b) => part(b) - part(a))[0];
        const apres = depart && apresConversion(art, role);
        if (apres && apres.ligne !== depart.code && apres.coherence >= medianeDe(art) && (!meilleur || apres.coherence > meilleur.coherence))
          meilleur = { ...apres, code: depart.code };
      }
      if (meilleur) return sauve('voir', { type: 'aConvertir', code: meilleur.code, ligne: meilleur.ligne });
    }
    const reste = maxRolls(art.rarity) - artifactRolls(art);
    if (art.level < 15 && reste > 0 && ROLES.some((role) => subs.filter((l) => proprieteDe(l.code).roles.includes(role)).length >= 2))
      return sauve('voir', { type: 'pasMonte', reste });
    return j;
  };
  // ⚠️ Une pièce à vendre qui atteint le seuil d'une de ses échelles a perdu un départage : la
  // raison le dit, plutôt qu'un « pas parmi les meilleures » qui la contredit.
  const exAequo = (j: ArtefactJuge): ArtefactJuge => {
    if (j.verdict !== 'vendre' || j.art.intangible) return j;
    const e = j.art.subs
      .map((l) => ({ l, e: echelleDeLaLigne(j.art, l.code) }))
      // Sur une ligne forte seulement : à son proc de départ, une valeur est partagée par des dizaines.
      .find(({ l, e }) => e && ligneForte(l) && e.seuil === l.value && e.auSeuil > 1);
    return e ? { ...j, raisons: [{ type: 'exAequo', code: e.l.code, valeur: e.l.value, nb: e.e!.auSeuil, raison: j.raisons[0] }] } : j;
  };
  const juges = artifacts.map((art) => {
    const j = exAequo(rattraper(juger(art)));
    // Portée d'abord : c'est ce qui se voit en jeu.
    const ou: 'monstre' | 'rta' | null = utilises.portes?.has(art.id) ? 'monstre' : utilises.rta?.has(art.id) ? 'rta' : null;
    return j.verdict === 'vendre' && ou ? { ...j, verdict: 'voir' as const, raisons: [{ type: 'utilise' as const, ou, raison: j.raisons[0] }] } : j;
  });

  const compte: Record<Verdict, number> = { garder: 0, voir: 0, vendre: 0 };
  for (const j of juges) compte[j.verdict]++;
  return { juges, echelles, compte };
}
