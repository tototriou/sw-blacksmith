// Ce que l'écran du Calculateur de dégâts écrit du calcul : des parts et des
// phrases, tirées de ce que le calcul rend (calculateurDegats.ts,
// reductionsSubies.ts). Aucun dégât ne se calcule ici.
import type { Dictionnaire } from '../i18n/fr';
import { formatNombre } from '../i18n/format';
import { nomEffet } from '../i18n/jeu';
import type { CoupCalcule, DefenseOpposee, IssueDuSort } from './calculateurDegats';
import { artifactSubName } from './effects';
import type {
  PassifDeProtection,
  PassifDeReduction,
  ProtectionDuPorteur,
  ReductionHorsCalcul,
  ReductionsDuMonstre,
  RegleDeReduction,
  VerrouDesPassifs,
} from './reductionsSubies';

/** Le code de la ligne d'artéfact « Dgts CRIT reçus ». */
const LIGNE_CRIT_RECU = 214;

/** Le nom que la donnée du jeu donne au buff Renvoi de dégâts (clé du lexique des effets). */
export const EFFET_RENVOI = 'Reflect DMG';

/** Un nombre entier de l'écran (dégâts, PV, points de bouclier). */
export function entier(n: number, t: Dictionnaire): string {
  return formatNombre(Math.round(n), t.codeLangue);
}

/** Un pourcentage de l'écran, à une décimale au plus. */
export function pourcent(n: number, t: Dictionnaire): string {
  return formatNombre(n, t.codeLangue, { maximumFractionDigits: 1 });
}

/** Ce qu'une valeur représente des PV max, en %. 0 sans PV max. */
export function partDesPvMax(valeur: number, pvMax: number): number {
  return pvMax > 0 ? (valeur / pvMax) * 100 : 0;
}

/** La règle d'un passif de réduction, dite en une phrase. */
export function phraseDeLaRegle(regle: RegleDeReduction, t: Dictionnaire): string {
  const r = t.calculateur.defenseur.reductions.regles;
  switch (regle.quand) {
    case 'toujours':
      return r.toujours(regle.pct);
    case 'elementAttaquant':
      return r.elementAttaquant(regle.pct, regle.elements.map((e) => t.jeu.elements[e]).join(r.ou));
    case 'pvSousSeuil':
      return regle.seuilCompris ? r.pvAuSeuil(regle.pct, regle.seuilPct) : r.pvSousSeuil(regle.pct, regle.seuilPct);
    case 'selonPvRestants':
      return r.selonPvRestants(regle.pct);
    case 'statAttaquantPlusBasse':
      return r.statAttaquantPlusBasse(regle.pct, t.jeu.stats[regle.stat]);
  }
}

/** Ce que fait un passif de protection, dit en une phrase. */
export function phraseDeLaProtection(protection: ProtectionDuPorteur, t: Dictionnaire): string {
  const p = t.calculateur.defenseur.reductions.protections;
  switch (protection.genre) {
    case 'plafondParCoup':
      return p.plafondParCoup(protection.pctPvMax);
    case 'coupMortelAnnule':
      return p.coupMortelAnnule;
    case 'critiqueReduit':
      return p.critiqueReduit(pourcent(protection.facteur, t));
    case 'critiqueInterdit':
      return p.critiqueInterdit[protection.quand];
  }
}

/**
 * Ce que devient, sur ce sort, un passif du défenseur ou la réduction de son
 * allié : `coupe`, l'écran a verrouillé ses passifs ; `compte`, au moins un
 * coup l'a reçu ; `sansEffet`, sa condition n'est remplie pour aucun coup, ou
 * une réduction plus forte passe devant lui ; `ignore`, le sort passe ce qu'il
 * fait (un coup mortel annulé, face à un sort qui ignore les effets de survie ;
 * tout passif, face à une attaque qui n'active pas les passifs des ennemis).
 */
export type EtatSurLeSort = 'compte' | 'sansEffet' | 'ignore' | 'coupe';

export interface EtatDUneReduction {
  etat: EtatSurLeSort;
  /** Ce qu'elle a retiré, du coup où elle retire le moins à celui où elle retire le plus ; 0 quand elle ne compte pas. */
  pctMin: number;
  pctMax: number;
}

const SANS_EFFET: EtatDUneReduction = { etat: 'sansEffet', pctMin: 0, pctMax: 0 };
const COUPE: EtatDUneReduction = { etat: 'coupe', pctMin: 0, pctMax: 0 };
const IGNORE: EtatDUneReduction = { etat: 'ignore', pctMin: 0, pctMax: 0 };

// Un passif verrouillé : par l'écran, « verrouillé » ; par le sort, « ignoré par ce sort ».
const etatSousVerrou = (verrou: VerrouDesPassifs): EtatSurLeSort => (verrou === 'sort' ? 'ignore' : 'coupe');

// L'état d'une réduction d'après les coups qui l'ont reçue.
function etatDApresLesCoups(sorts: readonly IssueDuSort[], recu: (coup: IssueDuSort['coups'][number]) => boolean): EtatDUneReduction {
  const pcts = sorts.flatMap((s) => s.coups.filter(recu).map((coup) => coup.passifPct));
  return pcts.length === 0 ? SANS_EFFET : { etat: 'compte', pctMin: Math.min(...pcts), pctMax: Math.max(...pcts) };
}

/** Ce que devient un passif de réduction du défenseur sur ces sorts (le coup normal, et le critique s'il existe). */
export function etatDuPassif(passif: PassifDeReduction, sorts: readonly IssueDuSort[], verrou: VerrouDesPassifs | null): EtatDUneReduction {
  if (verrou) return verrou === 'sort' ? IGNORE : COUPE;
  return etatDApresLesCoups(sorts, (coup) => coup.passif?.skillCom2usId === passif.skillCom2usId);
}

/**
 * Ce que devient la réduction de l'allié sur ces sorts. Le verrou que pose
 * l'écran sur les passifs du défenseur ne la touche pas ; une attaque qui
 * n'active pas les passifs des ennemis l'ignore, elle aussi.
 */
export function etatDeLAllie(sorts: readonly IssueDuSort[], verrou: VerrouDesPassifs | null): EtatDUneReduction {
  if (verrou === 'sort') return IGNORE;
  return etatDApresLesCoups(sorts, (coup) => coup.parLAllie);
}

/**
 * Ce que devient un passif de protection sur ces sorts : un plafond compte
 * quand un coup y a buté, une annulation quand un coup a été annulé (elle est
 * ignorée quand tous les coups passent les effets de survie), un critique
 * réduit quand le sort peut être critique, un critique interdit quand c'est
 * ce passif qui retire au sort son coup critique (`critiqueInterditPar`, son
 * identifiant de compétence).
 */
export function etatDeLaProtection(
  passif: PassifDeProtection,
  sorts: readonly IssueDuSort[],
  coup: { verrou: VerrouDesPassifs | null; critPossible: boolean; critiqueInterditPar?: number | null }
): EtatSurLeSort {
  if (coup.verrou) return etatSousVerrou(coup.verrou);
  const unCoup = (test: (c: IssueDuSort['coups'][number]) => boolean) => sorts.some((s) => s.coups.some(test));
  switch (passif.protection.genre) {
    case 'plafondParCoup':
      return unCoup((c) => c.plafonne) ? 'compte' : 'sansEffet';
    case 'coupMortelAnnule':
      return unCoup((c) => c.annule) ? 'compte' : coupsPassantLaSurvie(sorts) === 'tous' ? 'ignore' : 'sansEffet';
    case 'critiqueReduit':
      return coup.critPossible ? 'compte' : 'sansEffet';
    case 'critiqueInterdit':
      return coup.critiqueInterditPar === passif.skillCom2usId ? 'compte' : 'sansEffet';
  }
}

/** L'état d'une réduction, dit en quelques mots : ce qu'elle retire, ou la fourchette d'un coup à l'autre. */
export function phraseDeLEtat(etat: EtatDUneReduction, t: Dictionnaire): string {
  const e = t.calculateur.defenseur.reductions.etats;
  if (etat.etat !== 'compte') return e[etat.etat];
  return etat.pctMin === etat.pctMax
    ? e.compte(pourcent(etat.pctMax, t))
    : e.compteEntre(pourcent(etat.pctMax, t), pourcent(etat.pctMin, t));
}

/** Ce que devient, sur ce sort, un passif qui augmente les dégâts reçus : il compte, sauf verrouillé. */
export function etatDeLaHausse(verrou: VerrouDesPassifs | null): EtatSurLeSort {
  return verrou ? etatSousVerrou(verrou) : 'compte';
}

/** L'état d'une protection, dit en quelques mots. */
export function phraseDeLEtatDeProtection(etat: EtatSurLeSort, passif: PassifDeProtection, t: Dictionnaire): string {
  const e = t.calculateur.defenseur.reductions.etats;
  return etat === 'compte' ? e.protection[passif.protection.genre] : e[etat];
}

export interface PartOpposee {
  cle: 'artefacts' | 'tenacite' | 'passif' | 'critRecu' | 'renvoi' | 'critique' | 'hausse';
  texte: string;
}

/**
 * Ce que le défenseur oppose au premier coup du sort, part par part, sans les
 * parts nulles. La part du passif porte le nom du passif retenu, ou celui de
 * l'allié qui la pose (`nomDeLAllie`). « Dgts CRIT reçus » et le facteur d'un
 * passif sur un coup critique ne jouent que sur le coup critique. Un passif
 * qui AUGMENTE les dégâts qu'il reçoit vient en dernier, sous son nom.
 */
export function partsOpposees(oppose: DefenseOpposee, t: Dictionnaire, nomDeLAllie: string | null = null): PartOpposee[] {
  const o = t.calculateur.resultat.oppose;
  const parts: PartOpposee[] = [];
  const part = (cle: PartOpposee['cle'], libelle: string, pct: number) => {
    if (pct > 0) parts.push({ cle, texte: o.part(libelle, pourcent(pct, t)) });
  };
  part('artefacts', o.artefacts, oppose.artefactsPct);
  part('tenacite', o.tenacite, oppose.tenacitePct);
  part('passif', oppose.parLAllie ? (nomDeLAllie ?? o.allie) : (oppose.passif?.nom ?? o.allie), oppose.passifPct);
  part('critRecu', artifactSubName(LIGNE_CRIT_RECU, t.jeu), oppose.critRecuPct);
  part('renvoi', nomEffet(t.jeu, EFFET_RENVOI), (1 - oppose.facteurRenvoi) * 100);
  if (oppose.passifCritique) parts.push({ cle: 'critique', texte: o.critique(oppose.passifCritique.nom, pourcent(oppose.facteurCritique, t)) });
  for (const h of oppose.hausses) parts.push({ cle: 'hausse', texte: o.hausse(h.nom, pourcent(h.pct, t)) });
  return parts;
}

/** Ce qu'un sort a fait de ses coups : combien, combien d'annulés et de plafonnés, et la part du passif d'un coup à l'autre. */
export interface ResumeDesCoups {
  nombre: number;
  annules: number;
  plafonnes: number;
  /** La part du passif au premier et au dernier coup, en %. */
  passifPremierPct: number;
  passifDernierPct: number;
}

export function resumeDesCoups(sort: IssueDuSort): ResumeDesCoups {
  const coups = sort.coups;
  return {
    nombre: coups.length,
    annules: coups.filter((c) => c.annule).length,
    // Un coup annulé n'a pas porté : son plafond ne se compte pas.
    plafonnes: coups.filter((c) => c.plafonne && !c.annule).length,
    passifPremierPct: coups[0]?.passifPct ?? 0,
    passifDernierPct: coups[coups.length - 1]?.passifPct ?? 0,
  };
}

/** « 3 », « 3, dont 1 annulé », « 3, dont 2 plafonnés »… */
export function phraseDesCoups(resume: ResumeDesCoups, t: Dictionnaire): string {
  return t.calculateur.resultat.coupsDuSortValeur(resume.nombre, resume.annules, resume.plafonnes);
}

/** La part du passif sur ce sort : « aucune » sans passif, « 35 % », ou « de 30 % à 21,4 % » quand elle change d'un coup à l'autre. */
export function phraseDuPassifDuSort(resume: ResumeDesCoups, t: Dictionnaire): string {
  const r = t.calculateur.resultat;
  if (resume.passifPremierPct === 0 && resume.passifDernierPct === 0) return r.aucunPassif;
  return resume.passifPremierPct === resume.passifDernierPct
    ? r.passifConstant(pourcent(resume.passifPremierPct, t))
    : r.passifVariable(pourcent(resume.passifPremierPct, t), pourcent(resume.passifDernierPct, t));
}

/**
 * Les compétences du défenseur qui peuvent le faire survivre à un coup mortel
 * et que le calcul ne lit pas, quand un des deux coups peut le tuer : le
 * verdict n'en tient pas compte, et l'écran le dit. Vide quand aucun coup ne
 * tue, que le coup qui tue ignore les effets de survie, ou que les passifs du
 * défenseur sont verrouillés : il n'y a alors rien dont le verdict ne tienne
 * pas compte.
 *
 * Le passif qui rend invincible sous un seuil de PV (`invincible`) en est,
 * quand un sort qui peut tuer porte plusieurs coups : l'invincibilité ne
 * sauve que d'un coup SUIVANT. Un sort qui ignore les effets de réduction la
 * passe (`ignoreLesReductions` ; règle donnée par l'utilisateur, 2026-12-27).
 */
export function survieAuCoupMortel(
  reductions: ReductionsDuMonstre,
  coups: readonly CoupCalcule[],
  verrou: VerrouDesPassifs | null,
  ignoreLesReductions = false
): ReductionHorsCalcul[] {
  if (verrou) return [];
  const peuventTuer = coups.filter((c) => c.verdict !== 'survit');
  const coupMortel = peuventTuer.some((c) => !tueEnPassantLaSurvie(c));
  const invincible = !ignoreLesReductions && peuventTuer.some((c) => c.coups.length > 1);
  return reductions.horsCalcul.filter((r) => (r.raison === 'coupMortel' && coupMortel) || (r.raison === 'invincible' && invincible));
}

// Le sort tue-t-il par un coup qui ignore les effets de survie ? Au tirage
// central, le coup qui tue est le dernier à retirer des PV ; quand seule la
// variance tue (verdict incertain), il faut que tous les coups les ignorent.
function tueEnPassantLaSurvie(sort: CoupCalcule): boolean {
  if (!sort.tue) return sort.coups.length > 0 && sort.coups.every((c) => c.passeLaSurvie);
  for (let i = sort.coups.length - 1; i >= 0; i--) {
    if (sort.coups[i]!.pvPerdus > 0) return sort.coups[i]!.passeLaSurvie;
  }
  return false;
}

/**
 * Ce que disent de la survie les coups des sorts montrés : `tous` ignorent
 * les effets qui résistent à la mort, `certains` seulement, ou `aucun`.
 */
export function coupsPassantLaSurvie(sorts: readonly IssueDuSort[]): 'tous' | 'certains' | 'aucun' {
  const coups = sorts.flatMap((s) => s.coups);
  const passent = coups.filter((c) => c.passeLaSurvie).length;
  return passent === 0 ? 'aucun' : passent === coups.length ? 'tous' : 'certains';
}

/** Les passifs de survie du défenseur qu'un coup au moins de ces sorts ignore, et si tous les coups les ignorent. */
export interface SurvieIgnoree {
  noms: string[];
  tousLesCoups: boolean;
}

/**
 * Ce que le sort ignore de la survie du défenseur, pour le dire : le passif
 * qui annule un coup mortel (Garo) et ceux, hors du calcul, qui font survivre
 * à un coup mortel. `null` quand aucun coup ne les ignore, que le défenseur
 * n'en porte pas, ou que ses passifs sont verrouillés (ils ne jouent déjà
 * plus).
 */
export function survieIgnoree(
  reductions: ReductionsDuMonstre,
  sorts: readonly IssueDuSort[],
  verrou: VerrouDesPassifs | null
): SurvieIgnoree | null {
  const portee = coupsPassantLaSurvie(sorts);
  if (verrou || portee === 'aucun') return null;
  const noms = [
    ...reductions.protections.filter((p) => p.protection.genre === 'coupMortelAnnule').map((p) => p.nom),
    ...reductions.horsCalcul.filter((r) => r.raison === 'coupMortel').map((r) => r.nom),
  ];
  return noms.length === 0 ? null : { noms, tousLesCoups: portee === 'tous' };
}
