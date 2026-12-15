// « Est-ce que je peux le faire MAINTENANT ? » — confrontation d'un plan
// d'optimisation à la réserve de meules et de gemmes du compte.
//
// Un potentiel de +20 d'efficience n'a aucune valeur si la meule qui l'apporte
// n'est pas dans le sac. Ce module répond à la seule question qui décide de
// l'action du jour. Calcul pur — aucune dépendance React.

import { CraftKind, CraftLine, RuneDetail } from '../types';
import { libelleEffetRune } from './effects';
// Texte rédigé en français : les libellés du jeu qu'il cite viennent du
// lexique français (`jeuFr`), pour que la phrase reste d'une seule langue.
import { jeuFr } from '../i18n/jeu/fr';
import {
  GemmeChoix,
  RunePlan,
  OptimMetric,
  Plafonds,
  PlafondsReserve,
  STATS_TRAVAILLABLES,
  gemmeAmeliore,
  gemmeMax,
  meuleMax,
} from './runeOptim';

// Un consommable qu'un plan réclame. Pas de quantité : un plan ne demande
// jamais deux fois le même (une gemme par rune, une meule par substat).
export interface CraftNeed {
  kind: CraftKind;
  stat: number;
}

// Réserve indexée pour la question « me reste-t-il un X ? ».
//
// ⚠️ Les **quantités** sont suivies, pas seulement le meilleur grade possédé.
// Tant que la réserve venait uniquement de l'export elle était figée, et
// connaître le meilleur grade suffisait ; depuis qu'on peut **déclarer ce qu'on
// a dépensé** (voir `useCraftLedger`), un lot peut tomber à zéro et il faut
// alors se rabattre sur le grade au-dessus — ou constater qu'il n'y a plus rien.
export interface CraftStock {
  // `kind|set|stat|ancient` → lots restants, **par grade croissant**.
  lots: Map<string, { grade: number; reste: number }[]>;
  lignes: CraftLine[]; // la réserve telle qu'importée, avant dépenses
  total: number; // consommables restants, tous types confondus
}

const cle = (kind: CraftKind, setKey: string | null, stat: number, ancient: boolean) =>
  `${kind}|${setKey ?? '*'}|${stat}|${ancient ? 'a' : 'n'}`;

// `depenses` : quantités déjà utilisées en jeu, indexées par
// `kind|set|stat|grade|ancient` (voir `ledgerKey`). Une dépense qui dépasse le
// stock connu est simplement bornée à zéro — mieux vaut annoncer « plus rien »
// qu'un reste négatif.
export function buildCraftStock(
  lignes: CraftLine[],
  depenses: Record<string, number> = {}
): CraftStock {
  const lots = new Map<string, { grade: number; reste: number }[]>();
  let total = 0;
  for (const l of lignes) {
    const dep = depenses[`${l.kind}|${l.setKey ?? '*'}|${l.stat}|${l.grade}|${l.ancient ? 'a' : 'n'}`] ?? 0;
    const reste = Math.max(0, l.amount - dep);
    if (reste === 0) continue;
    total += reste;
    const k = cle(l.kind, l.setKey, l.stat, l.ancient);
    if (!lots.has(k)) lots.set(k, []);
    lots.get(k)!.push({ grade: l.grade, reste });
  }
  // ⚠️ Grades croissants : on sert un besoin héroïque avec un consommable
  // héroïque avant d'y brûler un légendaire.
  for (const v of lots.values()) v.sort((a, b) => a.grade - b.grade);
  return { lots, lignes, total };
}

export const EMPTY_STOCK: CraftStock = { lots: new Map(), lignes: [], total: 0 };

// Possède-t-on de quoi appliquer ce consommable sur cette rune, au grade
// demandé ou mieux ?
//
// ⚠️ Deux réserves à consulter, pas une : celle du set de la rune **et** les
// **immémoriaux**, qui vont sur n'importe quel set. Les oublier ferait passer
// pour infaisable un plan que le joueur peut lancer tout de suite.
//
// ⚠️ Les consommables antiques et normaux ne se mélangent pas : une rune
// antique n'accepte que de l'antique, et une rune normale n'accepte pas de
// l'antique. Aucun immémorial antique n'existe dans les données observées, donc
// une rune antique ne peut compter que sur les consommables de son set.
export function ownsCraft(
  stock: CraftStock,
  q: { kind: CraftKind; setKey: string; stat: number; grade: number; ancient: boolean }
): boolean {
  return pickCraft(stock, q) !== null;
}

// Le lot qui SERAIT utilisé pour ce besoin : le grade suffisant le plus bas, du
// stock propre au set d'abord, des immémoriaux ensuite. `null` = rien de
// disponible.
//
// ⚠️ C'est la MÊME règle qui décide de la faisabilité et de ce qu'on décompte
// quand l'utilisateur déclare avoir appliqué un plan. Deux règles distinctes
// finiraient par diverger : l'app annoncerait faisable en s'appuyant sur un lot,
// puis en retirerait un autre.
export function pickCraft(
  stock: CraftStock,
  q: { kind: CraftKind; setKey: string; stat: number; grade: number; ancient: boolean }
): { setKey: string | null; grade: number } | null {
  const dans = (setKey: string | null) => {
    for (const lot of stock.lots.get(cle(q.kind, setKey, q.stat, q.ancient)) ?? []) {
      if (lot.grade >= q.grade && lot.reste > 0) return { setKey, grade: lot.grade };
    }
    return null;
  };
  return dans(q.setKey) ?? (q.ancient ? null : dans(null));
}

// Ce qui manque pour appliquer le plan, dans l'ordre où le plan le demande.
// Liste vide = réalisable dès maintenant.
//
// ⚠️ Vérification **rune par rune, sans réserver le stock** : deux runes qui
// réclament la même unique meule VIT sont toutes deux annoncées faisables, ce
// qui est vrai de chacune. C'est en déclarant la première appliquée que la
// seconde disparaît.
export function missingCrafts(
  needs: CraftNeed[],
  rune: { set: string; rank: number },
  grade: number,
  stock: CraftStock
): CraftNeed[] {
  const ancient = rune.rank > 10;
  return needs.filter(
    (n) => !ownsCraft(stock, { kind: n.kind, setKey: rune.set, stat: n.stat, grade, ancient })
  );
}

// Grade de consommable exigé par un scénario : héroïque → 4, légendaire → 5.
export const GRADE_SCENARIO: Record<RunePlan['scenario'], number> = { hero: 4, legend: 5 };

// Les grades qu'on coche sous « Faisable avec ma réserve » : de quoi se servir
// dans le sac — meules ET gemmes, héroïques et/ou légendaires.
export const GRADES_RESERVE = [4, 5] as const;

// La réserve restreinte aux grades cochés. ⚠️ **Un filtre de la RÉSERVE, pas
// du calcul**, comme « Sans les immémoriaux » : une réserve sans ses
// légendaires EST une réserve, la même règle de choix s'y applique
// (`pickCraft`). Ainsi « Héroïque » seul n'utilise QUE des héroïques — un
// scénario héroïque ne puise plus dans les légendaires, retirés du sac.
// Tous cochés : rien n'est retiré.
export function reserveDesGrades(lignes: CraftLine[], grades: ReadonlySet<number>): CraftLine[] {
  if (GRADES_RESERVE.every((g) => grades.has(g))) return lignes;
  return lignes.filter((l) => grades.has(l.grade));
}

// Le scénario du filtre et du plan. Un SEUL grade coché l'impose : sinon,
// « Héroïque » seul trié par potentiel légendaire chercherait des légendaires
// absents, et la liste serait toujours vide. Les deux (ou aucun) : le tri.
export function scenarioDeLaReserve(
  grades: ReadonlySet<number>,
  scenarioTri: RunePlan['scenario']
): RunePlan['scenario'] {
  const hero = grades.has(GRADE_SCENARIO.hero);
  const legend = grades.has(GRADE_SCENARIO.legend);
  if (hero && !legend) return 'hero';
  if (legend && !hero) return 'legend';
  return scenarioTri;
}

// Ce que la réserve permet sur UNE ligne du plan :
//  - `grade` : le consommable du grade du scénario (ou mieux) est en réserve ;
//  - `heroique` : plan légendaire, seul un héroïque est en réserve, et il
//    améliore déjà la ligne (meule) ou la rune (gemme) ;
//  - `manque` : rien d'utilisable ;
//  - `null` : rien à poser sur cette ligne.
export type EtatReserve = 'grade' | 'heroique' | 'manque';

// L'état de chaque ligne du plan (aligné sur `plan.subs`), face à la réserve.
//
// ⚠️ **La réserve ne touche JAMAIS au plan.** Le plan reçu est celui d'une
// réserve sans limite, au max de son grade : c'est lui que la tuile chiffre.
// La réserve ne dit que ce qu'on peut en poser ce soir. Le tailler au sac
// changeait le potentiel et la gemme proposée selon ce qu'on possède.
//
// ⚠️ **Une gemme héroïque compte pour un plan légendaire** si elle améliore la
// rune, rejouée avec la meule de la réserve (légendaire, sinon héroïque) ; une
// meule héroïque, si son max dépasse la meule déjà posée. Le plan reste au max
// légendaire : l'héroïque est un pas dans sa direction, pas un autre plan.
//
// La ligne gemmée se juge sur sa GEMME : sa meule suit la nouvelle stat, sans
// la gemme elle ne s'applique à rien.
export function etatsReserve(
  plan: RunePlan,
  rune: RuneDetail,
  stock: CraftStock,
  metric: OptimMetric
): (EtatReserve | null)[] {
  const ancient = rune.rank > 10;
  const grade = GRADE_SCENARIO[plan.scenario];
  const legendaire = plan.scenario === 'legend';
  const possede = (kind: CraftKind, stat: number, g: number) =>
    ownsCraft(stock, { kind, setKey: rune.set, stat, grade: g, ancient });
  return plan.subs.map((s, i) => {
    if (s.isGem) {
      if (possede('gem', s.code, grade)) return 'grade';
      if (!legendaire || !possede('gem', s.code, GRADE_SCENARIO.hero)) return 'manque';
      const meule = possede('grind', s.code, GRADE_SCENARIO.legend)
        ? 'legend'
        : possede('grind', s.code, GRADE_SCENARIO.hero)
          ? 'hero'
          : null;
      return gemmeAmeliore(rune, i, s.code, 'hero', meule, metric) ? 'heroique' : 'manque';
    }
    if (!s.grindable || s.grind <= s.curGrind) return null;
    if (possede('grind', s.code, grade)) return 'grade';
    const heroique = legendaire && possede('grind', s.code, GRADE_SCENARIO.hero);
    return heroique && (meuleMax(s.code, ancient, 'hero') ?? 0) > s.curGrind ? 'heroique' : 'manque';
  });
}

// « Faisable avec ma réserve » : le plan apporte quelque chose, et AU MOINS une
// de ses lignes peut se poser avec la réserve (`etatsReserve`). Une meule VIT
// manquante n'efface pas une rune dont trois autres lignes sont à portée.
export function planFaisable(plan: RunePlan, rune: RuneDetail, stock: CraftStock, metric: OptimMetric): boolean {
  return plan.targetEff > plan.eff && etatsReserve(plan, rune, stock, metric).some(posable);
}

const posable = (e: EtatReserve | null) => e === 'grade' || e === 'heroique';

// « Gain calculé avec ma réserve » : les tables de max d'UNE rune, réduites à ce que la
// réserve permet de lui poser maintenant (`runePotential`, `runePlan`).
//
// Par scénario et par stat, meules et gemmes séparément :
//  - héroïque → le max héroïque si un consommable héroïque ou mieux est en
//    réserve (la règle de `ownsCraft`), sinon rien ;
//  - légendaire → le max légendaire si un légendaire est en réserve, sinon le
//    max héroïque si un héroïque l'est — un pas dans sa direction, la même
//    lecture que `etatsReserve` —, sinon rien.
//
// ⚠️ **Rune par rune, sans réserver le stock**, comme le filtre : deux runes
// qui réclament l'unique meule VIT du sac comptent toutes deux son gain.
// Répartir le stock entre les runes répondrait à une autre question.
export function plafondsDeLaReserve(rune: RuneDetail, stock: CraftStock): PlafondsReserve {
  const ancient = rune.rank > 10;
  const possede = (kind: CraftKind, stat: number, grade: number) =>
    ownsCraft(stock, { kind, setKey: rune.set, stat, grade, ancient });
  const max = (kind: CraftKind, code: number, g: 'hero' | 'legend') =>
    kind === 'grind' ? meuleMax(code, ancient, g) : gemmeMax(code, ancient, g);
  const scenario = (s: 'hero' | 'legend'): Plafonds => {
    const p: Plafonds = { meule: {}, gemme: {} };
    for (const kind of ['grind', 'gem'] as const) {
      const table = kind === 'grind' ? p.meule : p.gemme;
      for (const code of STATS_TRAVAILLABLES) {
        const g =
          s === 'legend' && possede(kind, code, GRADE_SCENARIO.legend)
            ? 'legend'
            : possede(kind, code, GRADE_SCENARIO.hero)
              ? 'hero'
              : null;
        const v = g ? max(kind, code, g) : undefined;
        if (v != null) table[code] = v;
      }
    }
    return p;
  };
  return { hero: scenario('hero'), legend: scenario('legend') };
}

// Le plan à montrer parmi les gemmes au même gain (`plan.gemmes`), et si la
// rune est faisable. `planDe(choix)` rebâtit le plan avec une autre gemme.
//
// ⚠️ **Faisable si UNE des gemmes au même gain l'est** : ATQ% et DEF% valent
// autant, la rune ne sort pas de la liste parce que le calcul a nommé la
// première et que la réserve a l'autre. Le plan montré d'abord est celui dont
// la GEMME est en réserve (au grade, sinon en héroïque) ; le joueur garde le
// choix des autres.
export function planEnReserve(
  planDe: (choix?: GemmeChoix) => RunePlan,
  rune: RuneDetail,
  stock: CraftStock,
  metric: OptimMetric
): { plan: RunePlan; faisable: boolean } {
  const premier = planDe();
  const plans = premier.gemmes.length > 1 ? premier.gemmes.map((g) => planDe(g)) : [premier];
  const juges = plans.map((p) => ({ p, etats: etatsReserve(p, rune, stock, metric) }));
  const gemmeA = (etat: EtatReserve) => juges.find((j) => j.p.subs.some((s, i) => s.isGem && j.etats[i] === etat));
  const choisi = gemmeA('grade') ?? gemmeA('heroique') ?? juges[0];
  return {
    plan: choisi.p,
    faisable: juges.some((j) => j.p.targetEff > j.p.eff && j.etats.some(posable)),
  };
}

// Les lots qui seraient consommés en appliquant ce plan, sous forme de clés de
// registre — c'est exactement ce qu'on décompte quand l'utilisateur déclare
// l'avoir fait en jeu. `null` si un besoin n'est pas couvert : dans ce cas le
// plan n'était pas applicable, on ne décompte rien du tout plutôt que la moitié.
export function craftsToSpend(
  needs: CraftNeed[],
  rune: { set: string; rank: number },
  grade: number,
  stock: CraftStock
): string[] | null {
  const ancient = rune.rank > 10;
  const out: string[] = [];
  for (const n of needs) {
    const lot = pickCraft(stock, { kind: n.kind, setKey: rune.set, stat: n.stat, grade, ancient });
    if (!lot) return null;
    out.push(`${n.kind}|${lot.setKey ?? '*'}|${n.stat}|${lot.grade}|${ancient ? 'a' : 'n'}`);
  }
  return out;
}

// « meule VIT », « gemme ATQ% » — de quoi lire ce qui manque sans décoder un code.
export function craftLabel(need: CraftNeed): string {
  return `${need.kind === 'grind' ? 'meule' : 'gemme'} ${libelleEffetRune(need.stat, jeuFr)}`;
}
