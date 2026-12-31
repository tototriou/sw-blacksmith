// Le TRI des artéfacts — Mon compte › Artéfacts › Tri
// (docs/02-app/compte/feat-tri-artefacts.md). Quels artéfacts garder, lesquels regarder, lesquels
// vendre : pour n'importe quel compte, d'après l'état du compte lui-même, sans aucun réglage.
//
// ⚠️ **Rien n'est réglé pour un compte.** Les seuils viennent du stock : une échelle garde les N
// meilleurs d'une propriété, et la valeur du N-ième EST le seuil. La profondeur N vient de ce que
// le compte JOUE (pièces d'une équipe ou d'un preset RTA), autant et sans réserve ; un compte qui
// joue moins de `PIECES_JOUEES_MINIMUM` pièces suit une table de référence, à la taille de sa box.
//
// ⚠️ **Une pièce jamais convertie se compare sur ce qu'elle peut devenir** (son potentiel :
// cohérence, médiane du groupe, départage, multi-coups) ; à égalité, la pièce déjà convertie passe
// devant. ⚠️ Une conversion ne remplace qu'une ligne SANS amélioration, et n'apporte que ce qu'on
// cherche (`CODES_AU_ROLL`).
//
// Un artéfact est jugé, dans l'ordre :
//  1. un INTANGIBLE se garde toujours : c'est le joker du stock ;
//  2. une ÉCHELLE : les 3 meilleurs de chaque propriété dans chaque groupe (sorte, attribut ou type,
//     principale), ex æquo de la 3e valeur compris, si la ligne est améliorée ou convertie ; au-delà, autant que ce qui est joué (5
//     par attribut pour les élémentaires), à 75 % de la valeur du 3e au moins ;
//  3. un QUAD (quatre améliorations sur une ligne) ;
//  4. MULTI-COUPS : les premiers de son groupe à la somme des parts de plafond de ses lignes de
//     dégâts proportionnels ; au-delà, une pièce qui en a deux est vendable ;
//  5. sinon il est VENDABLE quand assez de pièces de son groupe le battent sur toutes ses lignes
//     améliorées, quand ses autres lignes ne font pas un ensemble, quand il est moins cohérent que
//     son groupe, ou quand aucun monstre ne s'en sert ;
//  6. le reste est À VOIR.
// Ce qui serait vendu est ensuite rattrapé (hors multi-coups dépassé) : jamais converti avec une
// ligne proportionnelle à mi-plafond, à garder ; pas au +15 avec deux lignes du même rôle, ou ex
// æquo au seuil d'une échelle sur une ligne forte, à voir.
//
// ⚠️ **Une pièce portée ou d'une équipe est jugée comme les autres** (l'équipement automatique en
// pose beaucoup) : `ou` dit seulement où elle est.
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

const plage = (de: number, a: number) => Array.from({ length: a - de + 1 }, (_, i) => de + i);
const R = (...roles: Role[]) => roles;

// ⚠️ **Dégâts infligés à un élément et reçus de lui** : une seule échelle par attribut et par
// propriété, toutes principales confondues, à profondeur fixe — un combat n'en demande que quelques-unes.
export const PROFONDEUR_ELEMENTAIRE = 5;
const CODES_ELEMENTAIRES = new Set(plage(300, 309));
// La « principale » d'une échelle commune à toutes (les élémentaires).
const TOUTES_PRINCIPALES = 0;

// Les rôles que sert chaque propriété.
const ROLES_DE: Record<number, Role[]> = {
  ...Object.fromEntries(plage(305, 309).map((c) => [c, R('bruiser', 'tank', 'soigneur', 'debuffeur', 'buffeur')])), // dégâts reçus d'un élément
  ...Object.fromEntries(plage(300, 304).map((c) => [c, R('nuker')])), // dégâts infligés à un élément
  218: R('multi', 'bruiser', 'tank'), // proportionnels aux PV
  219: R('multi', 'nuker', 'bruiser'), // … à l'ATQ
  220: R('multi', 'bruiser'), // … à la DEF
  221: R('multi', 'nuker', 'bruiser'), // … à la VIT
  // Dégâts crit d'une compétence (S2, S1, S3, S3 ou S4, 1re attaque).
  400: R('nuker', 'bruiser'), 401: R('nuker', 'bruiser'), 402: R('nuker', 'bruiser'), 403: R('nuker', 'bruiser'),
  410: R('nuker', 'bruiser'), 411: R('nuker', 'bruiser'),
  // ⚠️ Soins et précision d'une compétence vont ensemble : un support qui soigne et pose des effets.
  404: R('soigneur', 'debuffeur'), 405: R('soigneur', 'debuffeur'), 406: R('soigneur', 'debuffeur'), // soins S1, S2, S3
  // ⚠️ La bombe est un effet nuisible posé par la S2 ou la S3 — aucun monstre ne la pose en S1 : la
  // précision S2 et S3 servent le poseur de bombes, pas la précision S1.
  407: R('debuffeur', 'soigneur'), 408: R('debuffeur', 'soigneur', 'bombeur'), 409: R('debuffeur', 'soigneur', 'bombeur'), // précision S1, S2, S3
  // ⚠️ Les lignes de dégâts servent tout monstre qui frappe, bruiser compris.
  222: R('nuker', 'bruiser'), 223: R('nuker', 'bruiser'), 224: R('nuker', 'bruiser'), // dégâts crit selon les PV d'en face, mono-cible
  206: R('buffeur', 'soigneur', 'debuffeur'), // effet d'augmentation de VIT
  226: R('nuker', 'buffeur'), 204: R('nuker'), 205: R('tank', 'buffeur', 'soigneur'), // effets de renforcement ATQ/DEF, ATQ, DEF
  214: R('bruiser', 'tank', 'soigneur', 'debuffeur', 'buffeur'), // dégâts crit reçus
  215: R('bruiser', 'tank'), // vol de vie
  225: R('nuker', 'bruiser'), 208: R('nuker', 'bruiser'), 209: R('nuker'), 210: R('nuker', 'bombeur'), // contre-attaque et conjointe, contre-attaque, conjointe, bombe
  216: R('tank', 'soigneur'), 217: R('tank', 'soigneur'), // résurrection
  200: R('nuker'), 201: R('tank', 'bruiser'), 202: R('nuker', 'buffeur'), // selon les PV perdus
};
const rolesDe = (code: number): Role[] => ROLES_DE[code] ?? ROLES;
// « Dégâts infligés à X » et « reçus de X » (305-309 = 300-304 + 5) font ensemble un artéfact pour
// se battre contre X : la ligne reçue sert alors aussi le nuker.
const sertLeRole = (art: Pick<ArtifactDetail, 'subs'>, code: number, role: Role) =>
  rolesDe(code).includes(role) || (role === 'nuker' && code >= 305 && code <= 309 && art.subs.some((s) => s.code === code - 5));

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

// ⚠️ Les meilleurs d'une propriété dans leur groupe (moins de `PLACES_TOUJOURS` pièces strictement
// meilleures) se gardent toujours, si la ligne a `PROCS_DU_TOP` procs supplémentaires ou est convertie :
// un bon rang sur une ligne peu montée ne prouve rien. Sinon, seules les places jouées la gardent.
export const PLACES_TOUJOURS = 3;
export const PROCS_DU_TOP = 3;
// Au-delà, l'écart de valeur compte, pas seulement le rang : cette part de la valeur du 3e au moins.
export const PART_DE_LA_TROISIEME = 0.75;
// Les multi-coups gardés par groupe : ce facteur fois ceux qui sont joués (le joueur en veut
// beaucoup pour la RTA), jamais moins de `MINIMUM_MULTI`.
export const FACTEUR_MULTI = 1.5;
export const MINIMUM_MULTI = 4;

// En dessous, ce que le compte joue ne dit rien : la référence prend le relais.
export const PIECES_JOUEES_MINIMUM = 30;
// Pièces jouées par propriété sur un compte de `REFERENCE_MONSTRES` monstres 6★, toutes cibles
// confondues ; une propriété absente vaut 0.
const REFERENCE_MONSTRES = 751;
const REFERENCE_JOUEES: Record<number, number> = {
  221: 99, 218: 82, 219: 70, 220: 43, 224: 42, 225: 37, 226: 36, 206: 36, 222: 35, 223: 39, 401: 33, 214: 27,
  408: 22, 410: 21, 404: 20, 407: 19, 409: 19, 215: 17, 400: 16, 406: 16, 405: 13, 411: 25, 210: 13,
};
const REFERENCE_MULTI = 137;
// 400 et plus : les 4 types. 200-299 : les 5 attributs et les 4 types.
const ciblesPossibles = (code: number) => (code >= 400 ? 4 : 9);

// Les principales d'un artéfact : PV, ATQ, DEF.
export const PRINCIPALES = [100, 101, 102];

// Combien de pièces doivent battre un artéfact sur toutes ses lignes pour qu'il soit vendable.
export const BATTU_PAR = 6;
// Les points de cohérence que coûte une principale qui ne va pas avec les lignes.
export const PENALITE_PRINCIPALE = 5;

// ⚠️ Un QUAD — les quatre améliorations d'un Légendaire sur la même ligne — se garde toujours, même
// peu cohérent : la pièce est rare.
export const AMELIORATIONS_QUAD = 4;

/* ---- Les monstres ------------------------------------------------------------- */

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

/* ---- Le jugement -------------------------------------------------------------- */

export type Verdict = 'garder' | 'voir' | 'vendre';

export type Raison =
  | { type: 'quad'; code: number }
  | { type: 'echelle'; code: number; rang: number; sur: number; seuil: number; cible: Cible; principale: number }
  // `rang` dans le classement des multi-coups de son groupe, dont les `garder` premiers restent.
  | { type: 'multi'; codes: number[]; rang: number; garder: number }
  | { type: 'multiDepasse'; rang: number; garder: number }
  | { type: 'battu'; battuPar: number; meilleur: ArtifactDetail }
  // `commune` : son rang est celui de l'échelle, toutes principales confondues.
  | { type: 'lignePrincipale'; ligne: RangLigne; commune: boolean; garder: number; seuil: number | null }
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
  // au départage (potentiel, puis déjà converti, puis score). À voir ; `raison` est ce qui resterait.
  | { type: 'exAequo'; code: number; valeur: number; nb: number; raison: Raison };

// Une ligne et sa place, comme dans le jeu, parmi les artéfacts de même sorte, même attribut ou
// type et même principale qui portent la propriété : `rang` 15 = quatorze font mieux. Un intangible
// se classe dans toute sa sorte.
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
  // La meilleure cohérence à sa portée : avec une ligne convertie, si elle ne l'a jamais été.
  potentiel: number;
  // La conversion qui donne ce potentiel : la propriété `ligne` remplacée par `code`.
  conversion?: { ligne: number; code: number };
  // Intangible : l'attribut ou le type où il est jugé, le plus favorable ; `rangs` est le sien.
  groupe?: Cible;
  // Pièce non gardée : une propriété où elle est dans le top 3 avec trop peu de procs.
  topSansProcs?: number;
  // Où la pièce est posée, la première qui vaut.
  ou?: 'equipe' | 'rta' | 'monstre';
  role: Role;
  // Les lignes de ce porteur, la plus forte d'abord.
  lignesUtiles: EffectLine[];
  score: number;
  // Chaque ligne, dans l'ordre de l'artéfact, avec son rang.
  rangs: RangLigne[];
  // La plus montée (le plus de procs, sans la valeur de départ ; à égalité, la mieux classée) : c'est elle qui fait la pièce.
  principale: RangLigne | null;
}

export interface Echelle {
  sorte: ArtifactKind;
  cible: Cible;
  // Le code de la principale : PV 100, ATQ 101, DEF 102 ; 0 pour l'échelle commune aux trois
  // (élémentaires).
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
// 60 % ; une ligne sans amélioration, pour moitié — des procs bas ne font pas une pièce.
const poids = (l: EffectLine) => part(l) * ((l.rolls ?? 0) >= 1 ? 1 : 0.5);
// La cohérence d'un rôle ; `null` quand le rôle ne se juge pas (multi-coups à moins de deux lignes).
function coherenceDuRole(art: ArtifactDetail, role: Role): { coherence: number; role: Role; lignesUtiles: EffectLine[] } | null {
  const lignes = art.subs
    .filter((l) => isArtifactSub(l.code) && sertLeRole(art, l.code, role))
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

// Ce que vaut une ligne convertie, en part du plafond (relevé sur 314 conversions réelles : médiane
// 25 %, sans amélioration).
export const PART_CONVERSION = 0.25;
// ⚠️ Ce qu'on cherche en convertissant, et rien d'autre ; à cohérence égale, dans cet ordre. Les
// propriétés `nuker` ne valent que pour ce rôle. Un rôle qu'aucune ne sert n'a pas de potentiel.
export const CODES_AU_ROLL = {
  tous: [...CODES_PROPORTIONNELS, 206],
  nuker: [224, 400, 401, 410, 411, 222, 223, ...plage(300, 304)],
};
const familleAuRoll = (code: number) => (CODES_PROPORTIONNELS.includes(code) ? 0 : code === 206 ? 1 : 2);
// ⚠️ On ne convertit JAMAIS une ligne qui a reçu une amélioration.
const remplacable = (l: EffectLine) => isArtifactSub(l.code) && !(l.rolls ?? 0);
// La part de son plafond qu'une ligne proportionnelle doit atteindre pour valoir une conversion.
export const PART_A_CONVERTIR = 0.5;

// Les propriétés qui existent sur cette sorte : 300-399 d'attribut, 400 et plus de type.
const existeSur = (code: number, sorte: ArtifactKind) => (code >= 400 ? sorte === 'archetype' : code >= 300 ? sorte === 'element' : true);
// Une seule conversion par pièce : une ligne marquée `enchant` l'a consommée.
const dejaConverti = (art: ArtifactDetail) => art.subs.some((l) => l.enchant);
const convertible = (art: ArtifactDetail) => !art.intangible && !dejaConverti(art);

interface Potentiel {
  potentiel: number;
  role: Role;
  // La pièce telle qu'elle serait ; elle-même sans conversion utile.
  art: ArtifactDetail;
  conversion?: { ligne: number; code: number };
}

const CODE_BOMBE = 210;

// La meilleure cohérence à portée, parmi `roles` : la pièce telle quelle, ou une ligne remplacée par
// une propriété du rôle, absente de la pièce et possible sur sa sorte. `exclues` : les lignes à ne
// pas remplacer ; `codes` : les propriétés qu'une conversion peut apporter.
// ⚠️ Une conversion ne change pas ce qu'est la pièce : hors multi-coups, sa ligne la plus montée (à
// égalité, l'une d'elles) doit servir le rôle. Une bombe montée ne fait pas ici un nuker.
function potentielDe(art: ArtifactDetail, codes: readonly number[], roles: readonly Role[] = ROLES, exclues: readonly number[] = []): Potentiel {
  const actuel = coherence(art);
  let meilleur: Potentiel = { potentiel: roles === ROLES ? actuel.coherence : -1, role: actuel.role, art };
  if (!convertible(art)) return meilleur;
  const montee = Math.max(0, ...art.subs.filter((l) => isArtifactSub(l.code)).map((l) => l.rolls ?? 0));
  const plusMontees = montee ? art.subs.filter((l) => isArtifactSub(l.code) && l.rolls === montee) : [];
  const gardeSaNature = (apres: ArtifactDetail, role: Role) =>
    role === 'multi' || !plusMontees.length || plusMontees.some((l) => (l.code === CODE_BOMBE ? role === 'bombeur' : sertLeRole(apres, l.code, role)));
  // La ligne qui sert le moins d'abord : à cohérence égale, c'est elle qui part.
  const cedables = art.subs
    .filter((l) => remplacable(l) && !exclues.includes(l.code))
    .sort((a, b) => Number(actuel.lignesUtiles.includes(a)) - Number(actuel.lignesUtiles.includes(b)) || part(a) - part(b));
  for (const code of codes) {
    if (!existeSur(code, art.kind) || !ARTIFACT_SUB_MAX[code] || art.subs.some((l) => l.code === code)) continue;
    const neuve: EffectLine = { code, value: ARTIFACT_SUB_MAX[code] * PART_CONVERSION, rolls: 0, enchant: true };
    const pour = CODES_AU_ROLL.nuker.includes(code) ? roles.filter((r) => r === 'nuker') : roles;
    for (const cede of cedables) {
      const apres = { ...art, subs: art.subs.map((l) => (l === cede ? neuve : l)) };
      for (const role of pour) {
        if (!sertLeRole(apres, code, role) || !gardeSaNature(apres, role)) continue;
        const c = coherenceDuRole(apres, role);
        if (c && c.coherence > meilleur.potentiel + 1e-9) meilleur = { potentiel: c.coherence, role, art: apres, conversion: { ligne: cede.code, code } };
      }
    }
  }
  return meilleur;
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
// Une ligne qui compte : améliorée au moins une fois, convertie, ou déjà à mi-plafond.
const ligneSolide = (l: EffectLine) => (l.rolls ?? 0) >= 1 || !!l.enchant || part(l) >= 0.5;
// ⚠️ Au-delà du 3e, une échelle ne garde que des lignes FORTES, à la moitié de leur plafond au moins
// (15 % de réduction, 12,5 % de dégâts élémentaires).
export const PLANCHER_ECHELLE = 0.5;
const ligneForte = (l: EffectLine) => part(l) >= PLANCHER_ECHELLE;

// `b` bat `a` sur `codes` : au moins aussi bien sur chacune, mieux sur l'une — ou à égalité, un
// meilleur départage (`rangDepartage`, unique : de deux jumeaux, un seul part).
function bat(b: ArtifactDetail, a: ArtifactDetail, codes: number[], lire: (x: ArtifactDetail, code: number) => number | undefined, departage: Map<ArtifactDetail, number>): boolean {
  let mieux = false;
  for (const code of codes) {
    const vb = lire(b, code) ?? -Infinity;
    const va = lire(a, code)!;
    if (vb < va) return false;
    if (vb > va) mieux = true;
  }
  return mieux || departage.get(b)! > departage.get(a)!;
}

// Les artéfacts posés : `equipe`, dans une équipe enregistrée ou une défense ; `rta`, dans un preset
// RTA ; `portes`, sur un monstre de la box. Les deux premiers sont les pièces JOUÉES.
export interface ArtefactsUtilises {
  equipe?: ReadonlySet<number>;
  rta?: ReadonlySet<number>;
  portes?: ReadonlySet<number>;
}

type AvecArtefacts = { artifacts: readonly Pick<ArtifactDetail, 'id'>[]; runes?: readonly unknown[] };

// Un monstre d'une équipe, quelle que soit sa source : deck de l'export et siège (`gear`), équipe
// enregistrée (`equipement`).
export interface MembreDEquipe {
  unitId?: number | null;
  gear?: AvecArtefacts | null;
  equipement?: AvecArtefacts | null;
}

// Les artéfacts des équipes. ⚠️ Sans preset d'équipement (ni runes ni artéfacts), un monstre joue ce
// qu'il porte : son exemplaire se retrouve dans la box par `unitId`.
export function artefactsDesEquipes(
  membres: readonly (MembreDEquipe | null)[],
  box: readonly { key: string; gear?: AvecArtefacts }[] = [],
): ReadonlySet<number> {
  const portes = new Map(box.map((b) => [b.key, b.gear]));
  const ids = new Set<number>();
  for (const m of membres) {
    if (!m) continue;
    const preset = m.equipement ?? m.gear;
    const gear = preset && (preset.artifacts.length || preset.runes?.length) ? preset : portes.get(String(m.unitId));
    for (const a of gear?.artifacts ?? []) if (a.id > 0) ids.add(a.id);
  }
  return ids;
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
  const scores = new Map(artifacts.map((a) => [a, artifactScore(a)]));
  const coherences = new Map(artifacts.map((a) => [a, coherence(a)]));

  // ── Ce que le compte joue. ⚠️ Une ligne jouée compte si elle est montée ou convertie, sur une
  // pièce à deux lignes d'un même rôle : l'équipement automatique pose n'importe quoi.
  const joues = artifacts.filter((a) => utilises.equipe?.has(a.id) || utilises.rta?.has(a.id));
  const lignesJouees = (a: ArtifactDetail) =>
    a.intangible || coherences.get(a)!.lignesUtiles.length < 2 ? [] : a.subs.filter((l) => isArtifactSub(l.code) && ((l.rolls ?? 0) >= 1 || l.enchant));
  const compter = (cles: string[]) => cles.reduce((m, c) => m.set(c, (m.get(c) ?? 0) + 1), new Map<string, number>());
  const joueesDuCompte = compter(joues.flatMap((a) => lignesJouees(a).map((l) => `${l.code}`)));
  const joueesPar = compter(joues.flatMap((a) => lignesJouees(a).map((l) => `${a.kind}|${cibleDe(a)}|${l.code}`)));
  const multisJoues = compter(
    joues.filter((a) => lignesProportionnelles(a).length >= 2 && lignesJouees(a).some((l) => CODES_PROPORTIONNELS.includes(l.code))).map((a) => `${a.kind}|${cibleDe(a)}|${a.main.code}`),
  );
  // Sans assez de pièces jouées, la référence, à la taille de la box.
  const reference = joues.length < PIECES_JOUEES_MINIMUM;
  const taille = box.length ? Math.min(1, box.length / REFERENCE_MONSTRES) : 1;
  const joueesDe = (code: number) => (reference ? REFERENCE_JOUEES[code] ?? 0 : joueesDuCompte.get(`${code}`) ?? 0);

  // ── Le potentiel, puis le départage des ex æquo : le potentiel (au point près), puis la pièce
  // déjà convertie, puis le score.
  // À famille égale, les plus jouées d'abord : à cohérence égale, c'est vers elles qu'une conversion
  // est proposée.
  const apportables = [...CODES_AU_ROLL.tous, ...CODES_AU_ROLL.nuker].sort((a, b) => familleAuRoll(a) - familleAuRoll(b) || joueesDe(b) - joueesDe(a));
  const potentiels = new Map(artifacts.map((a) => [a, potentielDe(a, apportables)]));
  const ordre = [...artifacts].sort(
    (a, b) =>
      Math.round(potentiels.get(a)!.potentiel) - Math.round(potentiels.get(b)!.potentiel) ||
      Number(dejaConverti(a)) - Number(dejaConverti(b)) ||
      scores.get(a)! - scores.get(b)! ||
      b.id - a.id,
  );
  const departage = new Map(ordre.map((a, i) => [a, i]));
  const parValeur = (code: number) => (a: ArtifactDetail, b: ArtifactDetail) => valeur(b, code)! - valeur(a, code)! || departage.get(b)! - departage.get(a)!;

  // ⚠️ Un intangible se pose sur n'importe quel monstre : il est jugé dans chaque attribut ou type de
  // sa sorte (une « vue » par cible), contre les autres pièces du groupe, sans jamais prendre une de
  // leurs places ni bouger leur seuil.
  const vues = new Map<ArtifactDetail, (readonly [Cible, ArtifactDetail])[]>();
  for (const art of artifacts) {
    if (!art.intangible) continue;
    vues.set(art, CIBLES[art.kind].map((c) => {
      const vue = { ...art, ...(art.kind === 'element' ? { element: c } : { archetype: c }) } as ArtifactDetail;
      scores.set(vue, scores.get(art)!);
      coherences.set(vue, coherences.get(art)!);
      potentiels.set(vue, { ...potentiels.get(art)!, art: vue });
      departage.set(vue, departage.get(art)!);
      return [c, vue] as const;
    }));
  }
  const vuesDe = (sorte: ArtifactKind, cible: Cible) =>
    [...vues].flatMap(([art, v]) => (art.kind === sorte ? v.filter(([c]) => c === cible).map(([, vue]) => vue) : []));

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

  // ── Les échelles : par sorte, cible, principale et propriété, les meilleurs du compte ; pour les
  // élémentaires, en plus, une commune aux trois principales.
  // ⚠️ **Une principale différente, ce sont d'autres artéfacts** : un ATQ et un PV ne vont pas au même
  // monstre, ils ne se disputent pas les mêmes places.
  const echelles: Echelle[] = [];
  const tenues = new Map<ArtifactDetail, Raison[]>();
  // Les propriétés où la pièce est dans le top 3 sans que ce rang la garde.
  const topSansProcs = new Map<ArtifactDetail, number[]>();
  const groupesEchelles = [...parCible].flatMap(([cle, deLaCible]) => [TOUTES_PRINCIPALES, ...PRINCIPALES].map((principale) => ({ cle, deLaCible: deLaCible.filter((a) => !a.intangible), principale })));
  for (const { cle, deLaCible, principale } of groupesEchelles) {
    const [sorte, cible] = cle.split('|') as [ArtifactKind, Cible];
    const commune = principale === TOUTES_PRINCIPALES;
    const liste = commune ? deLaCible : deLaCible.filter((a) => a.main.code === principale);
    const jokers = vuesDe(sorte, cible).filter((a) => commune || a.main.code === principale);
    const codes = new Set([...liste, ...jokers].flatMap((a) => a.subs.map((s) => s.code).filter((c) => isArtifactSub(c) && (!commune || CODES_ELEMENTAIRES.has(c)))));
    for (const code of codes) {
      const tous = liste.filter((a) => a.subs.some((s) => s.code === code));
      tous.sort(parValeur(code));
      const ligne = (a: ArtifactDetail) => a.subs.find((s) => s.code === code)!;
      // Les places de la règle ordinaire, sans le plancher du top 3.
      let places = commune ? PROFONDEUR_ELEMENTAIRE : 0;
      if (!CODES_ELEMENTAIRES.has(code)) {
        // Ce qui est joué dans la cible se PARTAGE entre les principales, selon leur part des porteurs.
        const compte = reference ? ((REFERENCE_JOUEES[code] ?? 0) / ciblesPossibles(code)) * taille : joueesPar.get(`${sorte}|${cible}|${code}`) ?? 0;
        const porteursDeLaCible = deLaCible.filter((a) => a.subs.some((s) => s.code === code));
        places = porteursDeLaCible.length ? Math.round((Math.ceil(compte) * tous.length) / porteursDeLaCible.length) : Math.ceil(compte);
      }
      const garder = Math.max(PLACES_TOUJOURS, places);
      const troisieme = tous.length ? ligne(tous[Math.min(PLACES_TOUJOURS, tous.length) - 1]).value : 0;
      const ordinaire = (a: ArtifactDetail, i: number) => i < places && ligneForte(ligne(a)) && ligne(a).value >= PART_DE_LA_TROISIEME * troisieme;
      const sure = (a: ArtifactDetail) => (ligne(a).rolls ?? 0) >= PROCS_DU_TOP || !!ligne(a).enchant;
      // Le top 3 se compte en valeurs : les ex æquo de la 3e en sont, sans départage.
      const dansLeTop = (a: ArtifactDetail) => tous.filter((x) => ligne(x).value > ligne(a).value).length < PLACES_TOUJOURS;
      const gardes = tous.filter((a, i) => (dansLeTop(a) && sure(a)) || ordinaire(a, i));
      if (!commune) for (const a of tous) if (dansLeTop(a) && !gardes.includes(a)) topSansProcs.set(a, [...(topSansProcs.get(a) ?? []), code]);
      const seuil = gardes.length ? ligne(gardes[gardes.length - 1]).value : null;
      // Les pièces à la valeur du seuil, gardées ou non : plus que la place restante, c'est un départage.
      // ⚠️ Seules les places ordinaires départagent : au top 3, ce sont les procs qui écartent.
      const departage = tous.some((a, i) => ligne(a).value === seuil && ordinaire(a, i));
      const auSeuil = departage ? tous.filter((a) => ligne(a).value === seuil).length : 0;
      if (tous.length) echelles.push({ sorte, cible, principale, code, garder, seuil, porteurs: tous.filter((a) => ligneForte(ligne(a))).length, auSeuil });
      const retenus = jokers.filter((a) => {
        if (!a.subs.some((s) => s.code === code)) return false;
        const gardee = (dansLeTop(a) && sure(a)) || ordinaire(a, tous.filter((x) => parValeur(code)(x, a) < 0).length);
        if (!commune && dansLeTop(a) && !gardee) topSansProcs.set(a, [...(topSansProcs.get(a) ?? []), code]);
        return gardee;
      });
      for (const a of [...gardes, ...retenus]) {
        if ((tenues.get(a) ?? []).some((r) => r.type === 'echelle' && r.code === code)) continue;
        // Le rang : combien font strictement mieux, plus un — des ex æquo partagent leur rang.
        const rang = 1 + tous.filter((x) => ligne(x).value > ligne(a).value).length;
        tenues.set(a, [...(tenues.get(a) ?? []), { type: 'echelle', code, rang, sur: garder, seuil: Math.min(seuil ?? ligne(a).value, ligne(a).value), cible, principale }]);
      }
    }
  }

  // ── Le rang de chaque ligne : combien de pièces du même groupe portent mieux la propriété.
  const valeursPar = new Map<string, number[]>();
  // Chaque valeur entre dans le groupe de sa principale et dans celui qui les confond.
  const cleRang = (a: ArtifactDetail, code: number, principale: number, cible: string | null = a.intangible ? '*' : cibleDe(a)) =>
    `${a.kind}|${cible}|${principale}|${code}`;
  for (const a of artifacts)
    for (const l of a.subs) {
      if (!isArtifactSub(l.code)) continue;
      // Un intangible concourt dans chaque groupe de sa sorte, comme dans les échelles.
      const cibles = a.intangible ? ['*', ...CIBLES[a.kind]] : [cibleDe(a), '*'];
      for (const cle of cibles.flatMap((c) => [a.main.code, TOUTES_PRINCIPALES].map((p) => cleRang(a, l.code, p, c))))
        valeursPar.set(cle, [...(valeursPar.get(cle) ?? []), l.value]);
    }
  for (const v of valeursPar.values()) v.sort((a, b) => b - a);
  // Le rang d'un intangible se compte dans le groupe où il est jugé, contre les seules pièces normales.
  const valeursContre = (a: ArtifactDetail, code: number, principale: number) => [
    valeur(a, code)!,
    ...(parCible.get(`${a.kind}|${cibleDe(a)}`) ?? []).flatMap((x) =>
      !x.intangible && (principale === TOUTES_PRINCIPALES || x.main.code === principale) ? x.subs.filter((s) => s.code === code).map((s) => s.value) : []),
  ];
  const rangDe = (a: ArtifactDetail, l: EffectLine, principale: number): RangLigne => {
    const v = a.intangible ? valeursContre(a, l.code, principale) : valeursPar.get(cleRang(a, l.code, principale)) ?? [];
    return { code: l.code, valeur: l.value, procs: l.rolls ?? 0, rang: 1 + v.filter((x) => x > l.value).length, sur: v.length };
  };
  const rangsDe = (a: ArtifactDetail): RangLigne[] => a.subs.filter((l) => isArtifactSub(l.code)).map((l) => rangDe(a, l, a.main.code));
  const echelleDe = new Map(echelles.map((e) => [`${e.sorte}|${e.cible}|${e.principale}|${e.code}`, e]));
  const echelleDeLaLigne = (a: ArtifactDetail, code: number, principale = CODES_ELEMENTAIRES.has(code) ? TOUTES_PRINCIPALES : a.main.code) =>
    echelleDe.get(`${a.kind}|${cibleDe(a)}|${principale}|${code}`);

  // La profondeur multi-coups d'un groupe (sorte, cible, principale) : d'après les multi-coups joués ;
  // en référence, la part de la principale parmi ceux de la cible.
  const profondeurMulti = (art: ArtifactDetail): number => {
    const cible = cibleDe(art);
    let compte = multisJoues.get(`${art.kind}|${cible}|${art.main.code}`) ?? 0;
    if (reference) {
      const multis = (parCible.get(`${art.kind}|${cible}`) ?? []).filter((a) => lignesProportionnelles(a).length >= 2);
      const partPrincipale = multis.length ? multis.filter((a) => a.main.code === art.main.code).length / multis.length : 0;
      compte = (REFERENCE_MULTI / 9) * taille * partPrincipale;
    }
    return Math.max(MINIMUM_MULTI, Math.ceil(FACTEUR_MULTI * compte));
  };

  // Le classement multi-coups de chaque groupe : la somme des parts de plafond des lignes
  // proportionnelles, avec celle qu'une conversion peut ajouter. Une seule ligne ne concourt que
  // jamais convertie et à `PART_A_CONVERTIR`.
  const multis = artifacts.flatMap((art) => {
    const props = lignesProportionnelles(art);
    if (art.intangible || !cibleDe(art) || !props.length || (props.length === 1 && !(convertible(art) && part(props[0]) >= PART_A_CONVERTIR))) return [];
    const codes = props.map((s) => s.code);
    const ajout = potentielDe(art, CODES_PROPORTIONNELS, ['multi'], codes).conversion;
    if (props.length === 1 && !ajout) return [];
    return [{
      art,
      somme: props.reduce((t, l) => t + part(l), ajout ? PART_CONVERSION : 0),
      codes: props.length === 1 ? [...codes, ajout!.code] : codes,
      conversion: props.length === 1 ? ajout : undefined,
    }];
  });
  multis.sort((a, b) => (Math.abs(b.somme - a.somme) > 1e-9 ? b.somme - a.somme : departage.get(b.art)! - departage.get(a.art)!));
  const dansSonGroupe = new Map<string, number>();
  const multiDe = new Map(
    multis.map((m) => {
      const cle = `${m.art.kind}|${cibleDe(m.art)}|${m.art.main.code}`;
      const rang = (dansSonGroupe.get(cle) ?? 0) + 1;
      dansSonGroupe.set(cle, rang);
      return [m.art, { ...m, rang }];
    }),
  );

  for (const [art, v] of vues) {
    const props = lignesProportionnelles(art);
    // Jamais converti : une seule ligne ne concourt pas.
    if (props.length < 2) continue;
    const somme = props.reduce((t, l) => t + part(l), 0);
    for (const [c, vue] of v) {
      const devant = multis.filter((m) => m.art.kind === art.kind && cibleDe(m.art) === c && m.art.main.code === art.main.code &&
        (Math.abs(m.somme - somme) > 1e-9 ? m.somme > somme : departage.get(m.art)! > departage.get(art)!));
      multiDe.set(vue, { art: vue, somme, codes: props.map((s) => s.code), conversion: undefined, rang: devant.length + 1 });
    }
  }

  // La cohérence médiane de chaque groupe (sorte, cible, principale).
  const parGroupe = new Map<string, number[]>();
  for (const a of artifacts) {
    if (a.intangible) continue;
    const cle = `${a.kind}|${cibleDe(a)}|${a.main.code}`;
    parGroupe.set(cle, [...(parGroupe.get(cle) ?? []), potentiels.get(a)!.potentiel]);
  }
  const medianeCoherence = new Map([...parGroupe].map(([cle, v]) => [cle, v.sort((a, b) => a - b)[Math.floor(v.length / 2)]]));

  // Les pièces du même groupe (sorte, cible, principale) ; puis celles qui battent sur `codes`.
  const groupeDe = (art: ArtifactDetail) => {
    const cible = cibleDe(art);
    return (cible ? parCible.get(`${art.kind}|${cible}`) ?? [] : []).filter((x) => x !== art && x.main.code === art.main.code && !(art.intangible && x.intangible));
  };
  const battantsDe = (art: ArtifactDetail) => {
    const lignes = lignesJugees(art).map((l) => l.code);
    return groupeDe(art).filter((x) => bat(x, art, lignes, valeur, departage));
  };
  const medianeDe = (art: ArtifactDetail) => medianeCoherence.get(`${art.kind}|${cibleDe(art)}|${art.main.code}`) ?? 0;

  const juger = (art: ArtifactDetail): ArtefactJuge => {
    const c = coherences.get(art)!;
    const p = potentiels.get(art)!;
    const rangs = rangsDe(art);
    const principale = [...rangs].sort((a, b) => b.procs - a.procs || a.rang / a.sur - b.rang / b.sur)[0] ?? null;
    const base = { art, ...c, potentiel: p.potentiel, conversion: p.conversion, score: scores.get(art)!, rangs, principale };
    // Le meilleur rang d'abord : c'est la raison la plus forte.
    const force = (r: Raison) => (r.type === 'echelle' ? r.rang / r.sur : 1);
    const echelle = (tenues.get(art) ?? []).sort((a, b) => force(a) - force(b));
    if (echelle.length) return { ...base, verdict: 'garder', raisons: echelle };
    const quad = art.subs.find((s) => isArtifactSub(s.code) && (s.rolls ?? 0) >= AMELIORATIONS_QUAD);
    if (quad) return { ...base, verdict: 'garder', raisons: [{ type: 'quad', code: quad.code }] };

    const m = multiDe.get(art);
    if (m) {
      const garder = profondeurMulti(art);
      if (m.rang <= garder) return { ...base, conversion: m.conversion ?? base.conversion, verdict: 'garder', raisons: [{ type: 'multi', codes: m.codes, rang: m.rang, garder }] };
      // Deux lignes déjà là : le classement tranche, rien ne la rattrape.
      if (lignesProportionnelles(art).length >= 2) return { ...base, verdict: 'vendre', raisons: [{ type: 'multiDepasse', rang: m.rang, garder }] };
    }

    const battants = battantsDe(art);
    if (battants.length >= BATTU_PAR) {
      const meilleur = battants.reduce((m, x) => (scores.get(x)! > scores.get(m)! ? x : m));
      return { ...base, verdict: 'vendre', raisons: [{ type: 'battu', battuPar: battants.length, meilleur }] };
    }
    // ⚠️ Sa ligne la plus montée n'est pas parmi les meilleures (sinon une échelle l'aurait
    // gardé) : sans autres lignes qui servent le même monstre, rien ne le retient.
    const lignesDuPotentiel = p.conversion ? p.art.subs.filter((l) => isArtifactSub(l.code) && sertLeRole(p.art, l.code, p.role)) : c.lignesUtiles;
    const utiles = lignesDuPotentiel.filter(ligneSolide);
    if (utiles.length <= 1 && principale) {
      const e = echelleDeLaLigne(art, principale.code);
      const commune = CODES_ELEMENTAIRES.has(principale.code);
      const ligne = commune ? rangDe(art, art.subs.find((l) => l.code === principale.code)!, TOUTES_PRINCIPALES) : principale;
      return { ...base, verdict: 'vendre', raisons: [{ type: 'lignePrincipale', ligne, commune, garder: e?.garder ?? 0, seuil: e?.seuil ?? null }] };
    }
    // ⚠️ Le seuil de cohérence est celui du compte : la médiane de son groupe.
    const mediane = medianeDe(art);
    if (p.potentiel < mediane) return { ...base, verdict: 'vendre', raisons: [{ type: 'peuCoherent', coherence: p.potentiel, mediane }] };
    const porteurs = competences ? porteursDe(p.art, box, monstres, competences) : [];
    if (competences && !porteurs.length) return { ...base, verdict: 'vendre', raisons: [{ type: 'aucunMonstre' }] };
    return { ...base, verdict: 'voir', raisons: [{ type: 'coherent', role: p.role, lignes: utiles.length, monstres: porteurs }] };
  };
  // Ce qui serait vendu, mais qu'une conversion ou la montée au +15 peut sauver.
  const rattraper = (j: ArtefactJuge): ArtefactJuge => {
    const { art } = j;
    if (j.verdict !== 'vendre' || j.raisons[0].type === 'multiDepasse') return j;
    const subs = art.subs.filter((l) => isArtifactSub(l.code));
    const sauve = (verdict: Verdict, raison: Raison): ArtefactJuge => ({ ...j, verdict, raisons: [raison] });
    if (convertible(art)) {
      const autres = subs
        .filter((l) => remplacable(l) && !CODES_PROPORTIONNELS.includes(l.code))
        .sort((a, b) => Number(j.lignesUtiles.includes(a)) - Number(j.lignesUtiles.includes(b)) || part(a) - part(b));
      const depart = lignesProportionnelles(art)
        .filter((l) => part(l) >= PART_A_CONVERTIR)
        .sort((a, b) => part(b) - part(a))[0];
      if (depart && autres.length) return sauve('garder', { type: 'aConvertir', code: depart.code, ligne: autres[0].code });
    }
    const reste = maxRolls(art.rarity) - artifactRolls(art);
    if (art.level < 15 && reste > 0 && ROLES.some((role) => subs.filter((l) => sertLeRole(art, l.code, role)).length >= 2))
      return sauve('voir', { type: 'pasMonte', reste });
    return j;
  };
  // ⚠️ Une pièce qui atteint le seuil d'une de ses échelles sans y avoir sa place a perdu un
  // départage : un cas limite, à voir, et la raison le dit.
  const exAequo = (j: ArtefactJuge): ArtefactJuge => {
    if (j.verdict === 'garder' || j.raisons[0].type === 'multiDepasse') return j;
    // Un intangible n'est pas compté au seuil : il s'y ajoute.
    const enPlus = j.art.intangible ? 1 : 0;
    const e = j.art.subs
      // Celle de sa principale, et la commune des élémentaires.
      .flatMap((l) => [j.art.main.code, TOUTES_PRINCIPALES].map((p) => ({ l, e: echelleDeLaLigne(j.art, l.code, p) })))
      // Sur une ligne forte seulement : sans amélioration, une valeur est partagée par des dizaines.
      .find(({ l, e }) => e && ligneForte(l) && e.seuil === l.value && e.auSeuil + enPlus > 1);
    return e ? { ...j, verdict: 'voir', raisons: [{ type: 'exAequo', code: e.l.code, valeur: e.l.value, nb: e.e!.auSeuil + enPlus, raison: j.raisons[0] }] } : j;
  };
  const finir = (art: ArtifactDetail): ArtefactJuge => {
    const j = exAequo(rattraper(juger(art)));
    // Un bon rang affiché sur une pièce non gardée doit s'expliquer : celui de sa ligne principale d'abord.
    const codes = j.verdict === 'garder' ? undefined : topSansProcs.get(art);
    return codes ? { ...j, topSansProcs: codes.includes(j.principale?.code ?? -1) ? j.principale!.code : codes[0] } : j;
  };
  // Le groupe le plus favorable à un intangible : le verdict, puis la raison, puis le rang.
  const FORCE: Record<Verdict, number> = { garder: 0, voir: 1, vendre: 2 };
  const RAISONS_DE_GARDE = ['echelle', 'quad', 'multi'];
  const placeDe = (r: RangLigne | null) => (r ? r.rang / r.sur : 1);
  const meilleurGroupe = (art: ArtifactDetail): ArtefactJuge => {
    const note = (j: ArtefactJuge) => {
      const [r] = j.raisons;
      return [FORCE[j.verdict], RAISONS_DE_GARDE.indexOf(r.type), r.type === 'echelle' ? r.rang / r.sur : placeDe(j.principale)];
    };
    const juges = vues.get(art)!.map(([c, vue]) => ({ ...finir(vue), art, groupe: c }));
    return juges.sort((a, b) => {
      const [x, y] = [note(a), note(b)];
      return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    })[0];
  };
  const juges = artifacts.map((art): ArtefactJuge => {
    const j = art.intangible ? meilleurGroupe(art) : finir(art);
    const ou = utilises.equipe?.has(art.id) ? 'equipe' : utilises.rta?.has(art.id) ? 'rta' : utilises.portes?.has(art.id) ? 'monstre' : undefined;
    return ou ? { ...j, ou } : j;
  });

  const compte: Record<Verdict, number> = { garder: 0, voir: 0, vendre: 0 };
  for (const j of juges) compte[j.verdict]++;
  return { juges, echelles, compte };
}
