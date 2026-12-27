// Le jeu de vitesses d'une équipe de donjon : des vitesses de combat dont
// aucune ne peut baisser sans rendre le scénario impossible, c'est-à-dire sans
// laisser un tour d'ennemi interdit avant l'échéance de chaque vague. Il est
// cherché AVANT les builds, parce qu'aucun monstre ne peut le trouver seul :
// pour que le quatrième rejoue sans être coupé, ce sont les trois premiers
// qu'il faut accélérer.
//
// Calcul pur. Les vitesses sont essayées dans le combat simulé (combat.ts),
// avec les builds du moment : seul l'ordre des tours y est lu, pas les kills.
import { speedForTick } from '../speedTune';
import { simulerCombat, type EntreeCombat, type TourJoue } from './combat';
import type { Scenario } from './scenario';

/** Les ticks dont le seuil de vitesse est essayé : au-delà du 14e, le seuil passe sous toute vitesse de base. */
const TICKS_ESSAYES = { premier: 4, dernier: 14 } as const;

/**
 * Les vitesses de combat qui changent l'ordre des tours : la plus basse qui
 * remplit la barre à chaque tick, et un point de plus que chaque ennemi (un
 * monstre plus rapide qu'un autre garde toujours une barre plus haute).
 */
export function seuilsDeVitesse(vagues: readonly (readonly { vit: number }[])[]): number[] {
  const seuils = new Set<number>();
  for (let n = TICKS_ESSAYES.premier; n <= TICKS_ESSAYES.dernier; n++) seuils.add(speedForTick(n));
  for (const vague of vagues) for (const e of vague) seuils.add(e.vit + 1);
  return [...seuils].sort((a, b) => a - b);
}

/**
 * Les tours d'ennemis que le scénario interdit, comptés jusqu'à l'échéance de
 * chaque vague : son tour d'échéance s'il y en a un, sinon le premier tour de
 * chaque allié. Au-delà, un tour d'ennemi tient aux dégâts, pas aux vitesses.
 */
export function toursEnnemisInterdits(tours: readonly TourJoue[], scenario: Scenario, cibles: readonly (number | null)[], allies: readonly string[]): number {
  let interdits = 0;
  scenario.objectifs.forEach((objectif, v) => {
    if (objectif.sansTourEnnemi === 'libre') return;
    const cible = cibles[v] ?? null;
    const ontJoue = new Set<string>();
    for (const t of tours) {
      if (t.vague !== v) continue;
      if (t.camp === 'ennemi') {
        if (!t.neutralise && (objectif.sansTourEnnemi === 'tous' || t.ennemi === cible)) interdits++;
        continue;
      }
      ontJoue.add(t.allie);
      const echeance = objectif.auPlusTard;
      if (echeance ? t.allie === echeance.allie && t.tour === echeance.tour : ontJoue.size === allies.length) break;
    }
  });
  return interdits;
}

/**
 * Les tours d'un allié qui servent un objectif : dans chaque vague, ceux qu'il
 * joue jusqu'au tour d'échéance s'il y en a un, sinon avant le premier tour
 * d'ennemi interdit. Une vague sans échéance ni tour interdit n'en compte
 * aucun : rien n'y presse.
 */
export function toursUtiles(tours: readonly TourJoue[], scenario: Scenario, cibles: readonly (number | null)[], allie: string): number {
  let utiles = 0;
  scenario.objectifs.forEach((objectif, v) => {
    const echeance = objectif.auPlusTard;
    if (!echeance && objectif.sansTourEnnemi === 'libre') return;
    const cible = cibles[v] ?? null;
    for (const t of tours) {
      if (t.vague !== v) continue;
      if (t.camp === 'ennemi') {
        if (!echeance && !t.neutralise && (objectif.sansTourEnnemi === 'tous' || t.ennemi === cible)) break;
        continue;
      }
      if (t.allie === allie) utiles++;
      if (echeance && t.allie === echeance.allie && t.tour === echeance.tour) break;
    }
  });
  return utiles;
}

/**
 * Les seuils de vitesse, du plus bas au plus haut, où l'allié de ce rang gagne
 * un tour utile de plus (`toursUtiles`) : au-dessus de sa vitesse du moment,
 * jusqu'à `plafond`, les autres gardant la leur. Comme pour le jeu de
 * vitesses, seul l'ordre des tours est lu dans le combat simulé.
 */
export function paliersDeTours(
  combat: Omit<EntreeCombat, 'vitesses' | 'decisions'>,
  scenario: Scenario,
  vitesses: readonly number[],
  rang: number,
  plafond: number
): number[] {
  const allie = combat.allies[rang].id;
  const compter = (vitesse: number) => {
    const issue = simulerCombat({ ...combat, decisions: scenario.decisions, vitesses: vitesses.map((v, k) => (k === rang ? vitesse : v)) }, null, { journal: true });
    return toursUtiles(issue.tours, scenario, combat.cibles, allie);
  };
  let acquis = compter(vitesses[rang]);
  const paliers: number[] = [];
  for (const seuil of seuilsDeVitesse(combat.vagues)) {
    if (seuil <= vitesses[rang] || seuil > plafond) continue;
    const utiles = compter(seuil);
    if (utiles > acquis) {
      paliers.push(seuil);
      acquis = utiles;
    }
  }
  return paliers;
}

export interface PlanDeVitesses {
  /** La vitesse de combat visée par allié, dans l'ordre de l'équipe. */
  vitesses: number[];
  /** Le nombre de jeux de vitesses essayés. */
  essais: number;
}

/**
 * Le jeu de vitesses le plus bas qui ne laisse aucun tour d'ennemi interdit,
 * parmi les seuils de `seuilsDeVitesse`, chaque allié entre son plancher et
 * son plafond, jamais plus rapide que celui qui joue avant lui. `null` :
 * aucun jeu trouvé.
 *
 * Trois temps, du moins cher au plus cher en combats simulés :
 *  1. le jeu le plus lent, s'il tient déjà ;
 *  2. sinon la descente depuis le jeu le plus rapide : chaque allié, du
 *     dernier au premier, baisse d'un seuil tant que le scénario tient. Le
 *     jeu rendu est celui dont aucune vitesse ne peut baisser d'un seuil ;
 *  3. si même le jeu le plus rapide ne tient pas (un allié trop rapide peut
 *     en couper un autre), le parcours par coût croissant depuis le plus
 *     lent, borné par `essaisMax`.
 */
export function planDeVitesses(
  combat: Omit<EntreeCombat, 'vitesses' | 'decisions'>,
  scenario: Scenario,
  planchers: readonly number[],
  plafonds: readonly number[],
  essaisMax = 600
): PlanDeVitesses | null {
  const n = combat.allies.length;
  const valeurs = seuilsDeVitesse(combat.vagues);
  const ids = combat.allies.map((a) => a.id);
  const bas = planchers.map((p) => valeurs.findIndex((v) => v >= p));
  // Le dernier seuil sous le plafond : −1 quand tous le dépassent.
  const haut = plafonds.map((p) => valeurs.filter((v) => v <= p).length - 1);
  if (bas.some((b, k) => b < 0 || b > haut[k])) return null;
  const depart = [...bas];
  for (let k = n - 2; k >= 0; k--) depart[k] = Math.max(depart[k], depart[k + 1]);
  if (depart.some((d, k) => d > haut[k])) return null;
  const sommet = [...haut];
  for (let k = 1; k < n; k++) sommet[k] = Math.min(sommet[k], sommet[k - 1]);

  let essais = 0;
  const juges = new Map<string, boolean>();
  const tient = (etat: readonly number[]): boolean => {
    const cle = etat.join(',');
    const connu = juges.get(cle);
    if (connu !== undefined) return connu;
    essais++;
    const issue = simulerCombat({ ...combat, decisions: scenario.decisions, vitesses: etat.map((i) => valeurs[i]) }, null, { journal: true });
    const verdict = toursEnnemisInterdits(issue.tours, scenario, combat.cibles, ids) === 0;
    juges.set(cle, verdict);
    return verdict;
  };
  const rendu = (etat: readonly number[]): PlanDeVitesses => ({ vitesses: etat.map((i) => valeurs[i]), essais });

  if (tient(depart)) return rendu(depart);

  if (tient(sommet)) {
    const etat = [...sommet];
    // Une baisse peut en permettre une autre (un allié ralenti n'en coupe plus un autre) : on repasse tant qu'une vitesse a bougé.
    let aBaisse = true;
    while (aBaisse) {
      aBaisse = false;
      for (let k = n - 1; k >= 0; k--) {
        const sol = Math.max(bas[k], k < n - 1 ? etat[k + 1] : 0);
        while (etat[k] > sol) {
          etat[k]--;
          if (!tient(etat)) {
            etat[k]++;
            break;
          }
          aBaisse = true;
        }
      }
    }
    return rendu(etat);
  }

  const cout = (etat: readonly number[]) => etat.reduce((s, i) => s + valeurs[i], 0);
  const file: { etat: number[]; cout: number }[] = [{ etat: depart, cout: cout(depart) }];
  const vus = new Set<string>([depart.join(',')]);
  while (file.length > 0 && essais < essaisMax) {
    // La file reste courte (quelques centaines d'états au plus) : le minimum se cherche à la main.
    let rang = 0;
    for (let i = 1; i < file.length; i++) if (file[i].cout < file[rang].cout) rang = i;
    const [{ etat }] = file.splice(rang, 1);
    if (tient(etat)) return rendu(etat);
    for (let k = 0; k < n; k++) {
      const plus = etat[k] + 1;
      if (plus > haut[k] || (k > 0 && plus > etat[k - 1])) continue;
      const suivant = etat.map((i, j) => (j === k ? plus : i));
      const cle = suivant.join(',');
      if (vus.has(cle)) continue;
      vus.add(cle);
      file.push({ etat: suivant, cout: cout(suivant) });
    }
  }
  return null;
}
