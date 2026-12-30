// Ce que le joueur attend d'un combat de donjon, et ce que la simulation en
// dit : un objectif par vague, jugé sur un combat figé, ou sur toutes les
// issues que le hasard permet (la probabilité de réussir la rotation).
//
// Calcul pur. Le combat lui-même est dans combat.ts.
import {
  hasardTire,
  jouerVague,
  preparerCombat,
  rechargesAuDepart,
  rechargesDeNouvelleVague,
  simulerCombat,
  type CombatPrepare,
  type DecisionTour,
  type EntreeCombat,
  type Hasard,
  type IssueCombat,
  type IssueVague,
  type TourJoue,
} from './combat';

/** Quels tours d'ennemis l'objectif d'une vague tolère avant sa fin. */
export type ToursEnnemisAdmis = 'libre' | 'cible' | 'tous';

/** Ce que le joueur attend d'une vague. */
export interface ObjectifVague {
  /**
   * La vague doit être finie au plus tard à ce tour : l'allié, et son n-ième
   * tour dans la vague (à partir de 1). Absent : aucune échéance.
   */
  auPlusTard?: { allie: string; tour: number };
  /**
   * `tous` : aucun ennemi ne joue avant la fin de la vague ; `cible` : la
   * cible d'office (mini-boss, boss) ne joue pas ; `libre` : peu importe.
   */
  sansTourEnnemi: ToursEnnemisAdmis;
}

/** `fige` : le joueur tranche chaque aléa ; `aleatoire` : toutes les issues comptent, chacune pour sa probabilité. */
export type ModeScenario = 'fige' | 'aleatoire';

export interface Scenario {
  mode: ModeScenario;
  /** Un objectif par vague, dans l'ordre. */
  objectifs: readonly ObjectifVague[];
  decisions: Readonly<Record<string, DecisionTour>>;
  /** Mode aléatoire : le nombre de combats tirés quand les issues sont trop nombreuses pour être énumérées. */
  tirages: number;
  /** Mode aléatoire : la graine du premier combat tiré ; chaque combat suivant prend la suivante. */
  graine: number;
}

export const TIRAGES_PAR_DEFAUT = 2000;
/** Mode aléatoire : au-delà de ce nombre d'issues, toutes vagues confondues, le combat n'est plus énuméré mais tiré. */
export const ISSUES_MAX = 6000;

/** L'objectif d'office d'une vague : tout tuer sans qu'un ennemi joue ; face au boss, le tuer avant qu'il joue. */
export function objectifParDefaut(cible: number | null, derniere: boolean): ObjectifVague {
  return { sansTourEnnemi: derniere && cible !== null ? 'cible' : 'tous' };
}

/** Ce qu'un combat dit d'une vague, face à son objectif. */
export interface JugementVague {
  /** La vague a été commencée : les vagues d'avant sont finies. */
  commencee: boolean;
  finie: boolean;
  /** Finie, et pas plus tard que l'échéance. */
  dansLesTemps: boolean;
  /** Les tours d'ennemis sont ceux que l'objectif tolère. */
  sansTourEnnemi: boolean;
  atteint: boolean;
  /**
   * La marge de kill au moment qui compte pour l'objectif : au tour
   * d'échéance ; sans échéance, juste avant le premier tour d'ennemi que
   * l'objectif interdit ; sinon à la fin de la vague. 1 ou plus : tout ce qui
   * devait mourir est mort ; 0,8 : il manquait un cinquième des PV de l'ennemi
   * le moins entamé.
   */
  marge: number;
}

const VAGUE_NON_COMMENCEE: JugementVague = { commencee: false, finie: false, dansLesTemps: false, sansTourEnnemi: false, atteint: false, marge: 0 };

/** Le premier tour d'ennemi que l'objectif interdit, s'il a eu lieu. */
function tourInterdit(issue: IssueVague, objectif: ObjectifVague, cible: number | null) {
  return objectif.sansTourEnnemi === 'libre' ? undefined
    : objectif.sansTourEnnemi === 'tous' ? issue.ennemisAyantJoue[0]
    : cible === null ? undefined
    : issue.ennemisAyantJoue.find((t) => t.ennemi === cible);
}

/**
 * Le rang, parmi les tours d'alliés de la vague (`issue.restes`), de celui où
 * se lit la marge de l'objectif : le tour d'échéance ; sans échéance, le
 * dernier avant le premier tour d'ennemi interdit ; sinon le dernier de la
 * vague. −1 : aucun allié n'a joué avant ce moment.
 *
 * Sans échéance, la vague devait finir avant le tour d'ennemi interdit : la
 * marge se lit sur l'état qu'il a trouvé, et monte avec les dégâts jusqu'à ce
 * qu'il ne joue plus. Lue à la fin de la vague, elle ne dirait que de combien
 * le dernier coup dépasse.
 */
export function rangDeLaMarge(issue: IssueVague, objectif: ObjectifVague, cible: number | null): number {
  const echeance = objectif.auPlusTard;
  const rang = echeance ? issue.restes.findIndex((r) => r.allie === echeance.allie && r.tour === echeance.tour) : -1;
  if (rang >= 0) return rang;
  const interdit = tourInterdit(issue, objectif, cible);
  return interdit ? interdit.apres - 1 : issue.restes.length - 1;
}

/** Une vague d'un combat, jugée sur son objectif. `cible` : l'ennemi visé d'office, `null` sans lui. */
export function jugerVague(issue: IssueVague | undefined, objectif: ObjectifVague, cible: number | null): JugementVague {
  if (!issue) return VAGUE_NON_COMMENCEE;
  const echeance = objectif.auPlusTard;
  const rang = echeance ? issue.restes.findIndex((r) => r.allie === echeance.allie && r.tour === echeance.tour) : -1;
  // Sans tour d'échéance dans la vague : elle a fini avant lui, ou n'a pas d'échéance.
  const dansLesTemps = issue.finie && (rang < 0 || rang === issue.restes.length - 1);
  const interdit = tourInterdit(issue, objectif, cible);
  const aLaMarge = issue.restes[rangDeLaMarge(issue, objectif, cible)];
  return {
    commencee: true,
    finie: issue.finie,
    dansLesTemps,
    sansTourEnnemi: !interdit,
    atteint: dansLesTemps && !interdit,
    marge: aLaMarge ? aLaMarge.marge : 0,
  };
}

/**
 * Le verdict d'une vague : des probabilités, de 0 à 1 (0 ou 1 en scénario
 * figé). En mode aléatoire, une vague n'est commencée que si tous les
 * objectifs d'avant sont tenus : ses parts sont celles de la rotation jusqu'à
 * elle, et `atteint` ne monte jamais d'une vague à la suivante.
 */
export interface VerdictVague {
  commencee: number;
  finie: number;
  dansLesTemps: number;
  sansTourEnnemi: number;
  atteint: number;
  /** La marge de kill moyenne des cas où la vague a été commencée. */
  marge: number;
}

export interface VerdictScenario {
  mode: ModeScenario;
  /** Ce qui a été joué pour ce verdict : 1 combat en scénario figé, les issues énumérées ou les combats tirés en mode aléatoire. */
  combats: number;
  /**
   * Mode aléatoire : toutes les issues ont été énumérées, `reussite` est la
   * probabilité exacte du modèle. `false` : elles étaient trop nombreuses,
   * elle est estimée sur des combats tirés.
   */
  exact: boolean;
  vagues: VerdictVague[];
  /** La probabilité que tous les objectifs soient atteints : celle de réussir la rotation. */
  reussite: number;
  /**
   * La note qui classe deux équipes entre elles (`noteDuCombat`) : celle du
   * combat figé dans les deux modes, où la recherche lit un progrès même
   * quand la rotation échoue.
   */
  note: number;
}

/** Au-delà de cette marge, tuer plus large ne vaut plus rien pour la note. */
export const MARGE_PLEINE = 1.15;

/**
 * La note d'un combat, pour classer deux équipes : chaque vague compte pour
 * 1 quand son objectif est atteint avec une marge pleine. Elle monte avec les
 * dégâts tant qu'une vague n'est pas tuée largement, ce qui laisse la
 * recherche sentir un progrès avant le kill ; un tour d'ennemi de trop coûte
 * la moitié de la vague.
 */
export function noteDuCombat(jugements: readonly JugementVague[]): number {
  let note = 0;
  for (const j of jugements) {
    if (!j.commencee) continue;
    const kill = Math.min(j.marge, MARGE_PLEINE) / MARGE_PLEINE;
    note += (j.dansLesTemps ? kill : Math.min(kill, 1 / MARGE_PLEINE) * 0.9) * (j.sansTourEnnemi ? 1 : 0.5);
  }
  return note;
}

/** Les vagues d'un combat, jugées une à une. */
export function jugerCombat(issue: IssueCombat, objectifs: readonly ObjectifVague[], cibles: readonly (number | null)[]): JugementVague[] {
  return objectifs.map((objectif, v) => jugerVague(issue.vagues[v], objectif, cibles[v] ?? null));
}

/** L'objectif d'une vague en cours est déjà perdu : un tour d'ennemi interdit a eu lieu, ou le tour d'échéance est passé. */
export function objectifPerdu(issue: IssueVague, objectif: ObjectifVague, cible: number | null): boolean {
  const echeance = objectif.auPlusTard;
  if (echeance && issue.restes.some((r) => r.allie === echeance.allie && r.tour === echeance.tour)) return true;
  if (objectif.sansTourEnnemi === 'tous') return issue.ennemisAyantJoue.length > 0;
  if (objectif.sansTourEnnemi === 'cible') return cible !== null && issue.ennemisAyantJoue.some((t) => t.ennemi === cible);
  return false;
}

export interface IssuePesee<T> {
  /** La probabilité de cette issue, de 0 à 1. */
  p: number;
  issue: T;
}

/**
 * Toutes les issues d'un déroulement soumis au hasard, chacune avec sa
 * probabilité : il est rejoué autant de fois qu'il a d'issues, le hasard
 * suivant à chaque fois un chemin qu'il n'a pas encore pris. `jouer` doit
 * poser les mêmes questions au hasard quand il reçoit les mêmes réponses.
 * `null` au-delà de `max` issues : trop nombreuses pour être énumérées.
 */
export function enumererIssues<T>(jouer: (hasard: Hasard) => T, max: number): IssuePesee<T>[] | null {
  const issues: IssuePesee<T>[] = [];
  let chemin: number[] = [];
  for (;;) {
    if (issues.length >= max) return null;
    const choix: number[] = [];
    const nombres: number[] = [];
    let p = 1;
    const issue = jouer({
      choisir(poids) {
        const rang = choix.length;
        const i = rang < chemin.length ? chemin[rang] : 0;
        choix.push(i);
        nombres.push(poids.length);
        p *= poids[i];
        return i;
      },
    });
    issues.push({ p, issue });
    // Le dernier aléa qui a encore une issue à essayer ; ceux d'après repartent de leur première.
    let k = choix.length - 1;
    while (k >= 0 && choix[k] + 1 >= nombres[k]) k--;
    if (k < 0) return issues;
    chemin = [...choix.slice(0, k), choix[k] + 1];
  }
}

/**
 * Une estimation du nombre d'issues d'un déroulement, sans les énumérer : le
 * produit du nombre de choix rencontrés le long d'un chemin pris au hasard
 * (estimateur de Knuth), au plus bas de quelques chemins. Elle sert à ne pas
 * commencer une énumération qui n'aboutira pas.
 */
export function issuesEstimees<T>(jouer: (hasard: Hasard) => T, graine: number, chemins = 3): number {
  let estimation = Infinity;
  for (let c = 0; c < chemins; c++) {
    const tire = hasardTire(graine + c);
    let produit = 1;
    jouer({
      choisir(poids) {
        produit *= poids.length;
        return tire.choisir(poids);
      },
    });
    estimation = Math.min(estimation, produit);
  }
  return estimation;
}

/** Ce que l'appelant qui cherche réduit, pas celui qui affiche un résultat. */
export interface LimitesDuVerdict {
  /** Mode aléatoire : le nombre d'issues au-delà duquel le combat est tiré (`ISSUES_MAX` par défaut). */
  issuesMax?: number;
  /** Mode aléatoire : le nombre de combats tirés quand les issues sont trop nombreuses (`scenario.tirages` par défaut). */
  tirages?: number;
}

const zero = (): VerdictVague => ({ commencee: 0, finie: 0, dansLesTemps: 0, sansTourEnnemi: 0, atteint: 0, marge: 0 });
const compter = (total: VerdictVague, j: JugementVague, p: number) => {
  if (!j.commencee) return;
  total.commencee += p;
  if (j.finie) total.finie += p;
  if (j.dansLesTemps) total.dansLesTemps += p;
  if (j.sansTourEnnemi) total.sansTourEnnemi += p;
  if (j.atteint) total.atteint += p;
  total.marge += p * j.marge;
};

interface Probabilites {
  vagues: VerdictVague[];
  reussite: number;
  combats: number;
}

/**
 * La probabilité de tenir tous les objectifs, calculée vague par vague. D'une
 * vague à la suivante il ne passe que les recharges de l'équipe (combat.ts) :
 * pour chaque jeu de recharges avec lequel une vague peut commencer, ses
 * issues sont énumérées, chacune pesée par sa probabilité, et celles qui
 * tiennent l'objectif mènent à la vague suivante. `null` : plus de `max`
 * issues en tout.
 */
function probabilitesEnumerees(prepare: CombatPrepare, scenario: Scenario, cibles: readonly (number | null)[], max: number): Probabilites | null {
  const vagues = scenario.objectifs.map(zero);
  let etats = new Map<string, { p: number; recharges: number[][] }>();
  const depart = rechargesAuDepart(prepare);
  etats.set(JSON.stringify(depart), { p: 1, recharges: depart });
  let combats = 0;
  for (let v = 0; v < scenario.objectifs.length; v++) {
    const objectif = scenario.objectifs[v];
    const cible = cibles[v] ?? null;
    const suivants = new Map<string, { p: number; recharges: number[][] }>();
    for (const etat of etats.values()) {
      const jouer = (hasard: Hasard) => jouerVague(prepare, v, etat.recharges, hasard, { arret: (issue) => objectifPerdu(issue, objectif, cible) });
      const reste = max - combats;
      if (issuesEstimees(jouer, scenario.graine) > reste) return null;
      const issues = enumererIssues(jouer, reste);
      if (!issues) return null;
      combats += issues.length;
      for (const { p, issue } of issues) {
        const jugement = jugerVague(issue.issue, objectif, cible);
        compter(vagues[v], jugement, etat.p * p);
        if (!jugement.atteint) continue;
        const recharges = rechargesDeNouvelleVague(issue.recharges);
        const cle = JSON.stringify(recharges);
        const connu = suivants.get(cle);
        if (connu) connu.p += etat.p * p;
        else suivants.set(cle, { p: etat.p * p, recharges });
      }
    }
    etats = suivants;
  }
  let reussite = 0;
  for (const etat of etats.values()) reussite += etat.p;
  return { vagues, reussite: Math.min(1, reussite), combats };
}

/** La même probabilité, estimée sur des combats tirés : chacun s'arrête à son premier objectif perdu. */
function probabilitesTirees(prepare: CombatPrepare, scenario: Scenario, cibles: readonly (number | null)[], tirages: number): Probabilites {
  const vagues = scenario.objectifs.map(zero);
  let reussis = 0;
  for (let i = 0; i < tirages; i++) {
    const hasard = hasardTire(scenario.graine + i);
    let recharges = rechargesAuDepart(prepare);
    let tenus = 0;
    for (let v = 0; v < scenario.objectifs.length; v++) {
      const objectif = scenario.objectifs[v];
      const cible = cibles[v] ?? null;
      const vague = jouerVague(prepare, v, recharges, hasard, { arret: (issue) => objectifPerdu(issue, objectif, cible) });
      const jugement = jugerVague(vague.issue, objectif, cible);
      compter(vagues[v], jugement, 1 / tirages);
      if (!jugement.atteint) break;
      tenus++;
      recharges = rechargesDeNouvelleVague(vague.recharges);
    }
    if (tenus === scenario.objectifs.length) reussis++;
  }
  return { vagues, reussite: reussis / tirages, combats: tirages };
}

/**
 * Le scénario jugé.
 *
 * Figé : un combat, dont le joueur a tranché chaque aléa.
 *
 * Aléatoire : la probabilité de tenir tous les objectifs. Elle est calculée
 * sur toutes les issues du combat (`probabilitesEnumerees`), chacune
 * abandonnée dès que son objectif est perdu ; quand elles sont plus de
 * `issuesMax`, elle est estimée sur `tirages` combats tirés, et le verdict
 * n'est plus `exact`.
 */
export function evaluerScenario(
  combat: Omit<EntreeCombat, 'decisions'>,
  scenario: Scenario,
  limites: LimitesDuVerdict = {}
): VerdictScenario {
  const entree: EntreeCombat = { ...combat, decisions: scenario.decisions };
  const fige = jugerCombat(simulerCombat(entree), scenario.objectifs, combat.cibles);
  const note = noteDuCombat(fige);
  if (scenario.mode === 'fige') {
    const vagues = scenario.objectifs.map(zero);
    fige.forEach((j, v) => compter(vagues[v], j, 1));
    return { mode: 'fige', combats: 1, exact: true, vagues, reussite: fige.every((j) => j.atteint) ? 1 : 0, note };
  }
  const prepare = preparerCombat(entree);
  const enumerees = probabilitesEnumerees(prepare, scenario, combat.cibles, limites.issuesMax ?? ISSUES_MAX);
  const p = enumerees ?? probabilitesTirees(prepare, scenario, combat.cibles, Math.max(1, limites.tirages ?? scenario.tirages));
  for (const total of p.vagues) total.marge = total.commencee > 0 ? total.marge / total.commencee : 0;
  return { mode: 'aleatoire', combats: p.combats, exact: enumerees !== null, vagues: p.vagues, reussite: p.reussite, note };
}

/**
 * Le déroulé à montrer : le combat figé, ou, en mode aléatoire, un combat tiré
 * (un exemple parmi toutes les issues, dit tel à l'écran).
 */
export function derouleDuScenario(combat: Omit<EntreeCombat, 'decisions'>, scenario: Scenario): { tours: TourJoue[]; jugements: JugementVague[] } {
  const issue = simulerCombat(
    { ...combat, decisions: scenario.decisions },
    scenario.mode === 'fige' ? null : hasardTire(scenario.graine),
    { journal: true }
  );
  return { tours: issue.tours, jugements: jugerCombat(issue, scenario.objectifs, combat.cibles) };
}
