import { ElementKey, Monster } from '../types';
import type { Dictionnaire } from '../i18n/fr';

// Calcul de vitesse partagé (RTA, Siège, Arène…), pour rester cohérent partout.

// Totem de vitesse de guilde : +15% de vitesse de base, toujours actif.
export const TOTEM_SPEED = 15;

// Leader skills de vitesse **classiques**, du plus fort au plus faible.
//
// ⚠️ Ce sont des raccourcis, pas la liste exhaustive : le jeu en compte d'autres
// (30 %, 23 %…), et les proposer tous ferait une rangée de boutons qu'on ne lit
// plus. On garde les valeurs les plus courantes, et **un champ libre** prend le
// relais pour le reste (voir TurnOrder).
export const SPEED_LEADS = [33, 28, 24, 21, 19];

// Ticks de vitesse de siège (vitesse de combat cible).
// Le nom affiché d'un tick vient du dictionnaire (`siege.ticks[key]`).
export const SIEGE_TICKS: { key: 'fast' | 'slow'; value: number }[] = [
  { key: 'fast', value: 286 },
  { key: 'slow', value: 239 },
];

// Les ticks sur lesquels on rune un monstre en siège et en arène, du plus rapide au plus
// lent : les deux qu'on vise d'un bouton, et leurs voisins, très rapide (4) et très lent (7).
// `value` est la vitesse de combat minimale du tick `n` (`speedForTick` de speedTune.ts).
export const TICKS_DE_COMBAT: { n: number; value: number }[] = [
  { n: 4, value: 358 },
  { n: 5, value: 286 },
  { n: 6, value: 239 },
  { n: 7, value: 205 },
];

// Le buff de vitesse du jeu, en %.
export const BUFF_VITESSE = 30;

// Le même, amplifié par l'artéfact « Effet aug. VIT » et par l'équipe (Miriam). Entier TRONQUÉ,
// multiplié avant d'être divisé : la règle du moteur de speedTune.ts.
export const buffVitesse = (amplification = 0): number => Math.floor((BUFF_VITESSE * (100 + amplification)) / 100);

// Les ticks de combat d'un monstre sous un buff de `buff` %, actif dès le premier tick (0 : sans).
//
// ⚠️ **C'est le SEUIL qui baisse, pas la vitesse qui monte** : l'écart reste en points de vitesse à
// mettre sur les runes. Et le seuil se calcule sur la vitesse buffée NON arrondie, comme le
// moteur : 275 suffit pour le tick 4 (357,5), là où comparer à 358 demanderait 276.
//
// Ces seuils servent aux CALCULS : l'affichage cite toujours les vitesses de `TICKS_DE_COMBAT`.
export function ticksDeCombat(buff = 0): { n: number; value: number }[] {
  return TICKS_DE_COMBAT.map(({ n }) => ({ n, value: Math.ceil(1_000_000 / (7 * n * (100 + buff))) }));
}

// La vitesse connue d'un tick, sans buff : celle qu'on affiche.
const vitesseNominale = (n: number): number => TICKS_DE_COMBAT.find((t) => t.n === n)!.value;

// Le seuil, sous ce buff, d'un tick donné par sa vitesse sans buff (`slot.tick`, 0 si aucun).
function tickSousBuff(tick: number, buff: number): number {
  const n = TICKS_DE_COMBAT.find((t) => t.value === tick)?.n;
  return ticksDeCombat(buff).find((t) => t.n === n)?.value ?? tick;
}

// Zone de danger d'un tick : raté de peu (juste en dessous), ou dépassé de trop
// (overshoot = vitesse gâchée). Un tune propre = pile sur un tick, ou 0–15 au-dessus.
export const TICK_BELOW_MARGIN = 10; // combat entre tick-10 et tick-1 → il manque peu
export const TICK_ABOVE_MARGIN = 15; // dépasser le tick de PLUS de 15 → trop (danger)

// Détecte si une vitesse de combat est mal calée par rapport aux ticks :
//  - « below » : à ≤10 sous un tick (on l'a raté de peu),
//  - « above » : on a franchi un tick mais on le dépasse de >15 (overshoot).
// Renvoie le tick concerné + le sens + l'écart, ou null si le tune est propre.
// `buff` : le buff de vitesse compté, en % (`ticksDeCombat`).
export function tickDanger(
  combat: number | null,
  buff = 0
): { tick: number; kind: 'below' | 'above'; diff: number } | null {
  if (combat === null) return null;
  const ticks = ticksDeCombat(buff).map((t) => t.value).sort((a, b) => a - b);

  // Raté de peu : un tick juste au-dessus, à 1..10 près.
  for (const t of ticks) {
    const below = t - combat;
    if (below >= 1 && below <= TICK_BELOW_MARGIN) return { tick: t, kind: 'below', diff: below };
  }

  // Overshoot : on dépasse le tick franchi le plus haut de plus de 15.
  const passed = ticks.filter((t) => t <= combat);
  if (passed.length > 0) {
    const t = passed[passed.length - 1];
    const over = combat - t;
    if (over > TICK_ABOVE_MARGIN) return { tick: t, kind: 'above', diff: over };
  }
  return null;
}

// Ce qu'une place dit de sa vitesse de combat, une indication par pastille.
//  - `manque`, `pile` : l'écart au tick VISÉ ;
//  - `auDessus` : l'écart au tick franchi, visé ou non ;
//  - `atteint` : au tick (0 à 15 au-dessus), sur un autre que celui visé ;
//  - `suivant` : ce qui manque pour le tick juste au-dessus, ou pour le tick 4 sous un buff.
//
// `tick` est la vitesse connue du tick (sans buff) ; `diff` se compte sur le seuil sous buff.
export type IndicationTick =
  | { genre: 'manque'; tick: number; diff: number }
  | { genre: 'pile'; tick: number; diff: number }
  | { genre: 'auDessus' | 'atteint' | 'suivant'; n: number; tick: number; diff: number };

// `tickVise` : la vitesse du tick visé, sans buff, 0 si aucun. `buff` : voir `ticksDeCombat`.
//
// ⚠️ **Au tick, un seul repère ; entre deux ticks, les DEUX écarts, sur toute la plage** — comme
// `fautePhrase`. N'annoncer ce qui manque qu'à l'approche du tick ferait changer la place de
// discours d'un point à l'autre.
//
// Rangées du tick le plus lent au plus rapide : ce qui est franchi, puis ce qui reste à atteindre.
// ⚠️ Sous un buff, le tick 4 est toujours dit, en dernier s'il n'y est pas déjà : c'est le buff qui
// le met à portée.
export function indicationsTick(combat: number | null, tickVise: number, buff = 0): IndicationTick[] {
  if (combat === null) return [];
  const indications = indicationsDeBase(combat, tickVise, buff);
  if (buff > 0) {
    const { n, value } = ticksDeCombat(buff)[0];
    const tick = vitesseNominale(n);
    if (combat < value && !indications.some((i) => i.tick === tick)) {
      indications.push({ genre: 'suivant', n, tick, diff: value - combat });
    }
  }
  return indications;
}

function indicationsDeBase(combat: number, tickVise: number, buff: number): IndicationTick[] {
  const ticks = ticksDeCombat(buff);
  const vise = tickSousBuff(tickVise, buff);
  if (vise > 0 && combat === vise) return [{ genre: 'pile', tick: tickVise, diff: 0 }];

  const manqueVise: IndicationTick[] =
    vise > 0 && combat < vise ? [{ genre: 'manque', tick: tickVise, diff: vise - combat }] : [];
  const i = ticks.findIndex((t) => combat >= t.value);
  const franchi = i < 0 ? null : ticks[i];
  const suivant = i < 0 ? ticks[ticks.length - 1] : ticks[i - 1];
  const surplus: IndicationTick[] = franchi
    ? [{ genre: 'auDessus', n: franchi.n, tick: vitesseNominale(franchi.n), diff: combat - franchi.value }]
    : [];

  if (franchi && combat - franchi.value <= TICK_ABOVE_MARGIN) {
    return franchi.value === vise
      ? surplus
      : [{ genre: 'atteint', n: franchi.n, tick: vitesseNominale(franchi.n), diff: combat - franchi.value }, ...manqueVise];
  }

  const manqueSuivant: IndicationTick[] =
    suivant &&
    suivant.value !== vise &&
    // Loin sous le tick le plus lent, rien à signaler : le monstre n'en vise aucun.
    (franchi || suivant.value - combat <= TICK_BELOW_MARGIN)
      ? [{ genre: 'suivant', n: suivant.n, tick: vitesseNominale(suivant.n), diff: suivant.value - combat }]
      : [];
  return [...surplus, ...manqueSuivant, ...manqueVise];
}

// Message d'alerte d'une équipe, monstre par monstre.
//
// ⚠️ **« Ton équipe n'est pas au tick » ne suffit pas** : ça décrit le symptôme
// sans dire dans quel sens corriger, ni qui est en cause. Les deux défauts se
// réparent à l'opposé l'un de l'autre — accélérer, ou libérer de la vitesse pour
// la mettre ailleurs.
//
// ⚠️ **Chaque monstre fautif est nommé.** Un message d'équipe ne pouvait pas
// décrire trois situations différentes : il disait « un monstre est en dessous,
// un autre au-dessus » et laissait le troisième dans l'ombre.
//
// ⚠️ **Formulations sans accord de genre** — « est entre », « dépasse ».
// Les noms de monstres sont de tous genres et l'information n'existe pas dans
// les données : « Camille est trop lent » serait fautif une fois sur deux.
export interface TickFaute {
  nom: string;
  danger: ReturnType<typeof tickDanger>;
  buff?: number; // celui avec lequel `danger` a été calculé
}

// La phrase d'un monstre mal calé.
//
// ⚠️ **Entre deux ticks, les deux se nomment, avec leur écart** : trop lent pour l'un, trop
// rapide pour l'autre. Ne citer que le tick franchi laisserait croire qu'il faut ralentir,
// alors qu'accélérer est souvent le bon geste.
//
// Sous un buff, le nom le dit : les écarts se comptent sur les seuils sous buff, les vitesses citées
// restent les connues.
export function fautePhrase(monstre: string, d: NonNullable<ReturnType<typeof tickDanger>>, t: Dictionnaire, buff = 0): string {
  const m = t.siege.fautes;
  const nom = buff > 0 ? m.sousBuff(monstre) : monstre;
  const ticks = ticksDeCombat(buff);
  const combat = d.kind === 'below' ? d.tick - d.diff : d.tick + d.diff;
  // Du plus rapide au plus lent : le premier franchi, et celui qui le précède.
  const i = ticks.findIndex((x) => combat >= x.value);
  const franchi = i < 0 ? null : ticks[i];
  const suivant = i < 0 ? ticks[ticks.length - 1] : ticks[i - 1];
  const connu = (x: { n: number }) => ({ n: x.n, value: vitesseNominale(x.n) });
  if (!franchi) return m.sousLePlusLent(nom, suivant.n, vitesseNominale(suivant.n), suivant.value - combat);
  if (!suivant) return m.dessusDuPlusRapide(nom, franchi.n, vitesseNominale(franchi.n), combat - franchi.value);
  return m.entre(nom, connu(suivant), connu(franchi), suivant.value - combat, combat - franchi.value);
}

// Le message, dans la langue de `t` : une phrase par monstre fautif.
export function tickTeamMessage(fautes: TickFaute[], t: Dictionnaire): string | null {
  const phrases = fautes.flatMap((f) => (f.danger ? [fautePhrase(f.nom, f.danger, t, f.buff)] : []));
  return phrases.length ? phrases.join(' ') : null;
}

// Bonus du set Swift : +25 % de la vitesse de BASE.
export const SWIFT_SPEED = 25;

// Bonus en % appliqué à la vitesse de BASE.
//
// ⚠️ **Tous les pourcentages qui portent sur la base sont SOMMÉS, puis arrondis
// EN UNE SEULE FOIS à l'entier supérieur.** Totem, lead et Swift entrent dans la
// même somme. Ne jamais arrondir bonus par bonus : c'est l'erreur qui a produit
// tous les écarts d'un point observés.
//
// Cas réels de contrôle, tous vérifiés en jeu :
//
//   sans lead ni Swift — trois monstres calés sur le tick 286
//     base  96 + 175 de runes → ceil(96 × 15 %)  = ceil(14,40) = 15 → 286 ✅
//     base  99 + 172          → ceil(99 × 15 %)  = ceil(14,85) = 15 → 286 ✅
//     base 105 + 165          → ceil(105 × 15 %) = ceil(15,75) = 16 → 286 ✅
//       (`round` donnerait 14 sur le premier, `floor` 14 sur les deux premiers)
//
//   avec lead +30 % et Swift — équipe Susano / Tarq / Chilling, tous eau
//     somme = 15 + 30 + 25 = 70 %
//     Chilling, base 101 → ceil(70,70) = 71
//     Susano,   base 107 → ceil(74,90) = 75
//     Tarq,     base 115 → ceil(80,50) = 81  ← 385 en jeu
//       Arrondir séparément donnait 80 sur Tarq (384) et tombait juste sur les
//       deux autres par hasard : exactement le symptôme observé.
export function pctSpeedBonus(base: number, lead: number, swift = false): number {
  return Math.ceil((base * (TOTEM_SPEED + lead + (swift ? SWIFT_SPEED : 0))) / 100);
}

// Le Swift déjà compté À PLAT dans la « SPD runes ».
//
// Convention de l'app (voir ../../docs/02-app/transverse/) : le champ
// « SPD : » — saisi ou reconstitué à l'import — contient déjà le bonus Swift.
// Or le Swift doit entrer dans la SOMME des pourcentages, pas s'ajouter à côté.
// On le retire donc avant de le réinjecter, sinon il compterait deux fois.
// Avantage : les états déjà enregistrés restent valides, aucune réimportation.
export function swiftFlat(base: number): number {
  return Math.ceil((base * SWIFT_SPEED) / 100);
}

// Vitesse de combat = base + runes + bonus % (totem + lead + Swift).
export function combatSpeed(
  base: number | null,
  rune: number | null,
  lead: number,
  swift = false
): number | null {
  if (base === null) return null;
  return base + (rune ?? 0) + pctSpeedBonus(base, lead, swift) - (swift ? swiftFlat(base) : 0);
}

// Vitesse de runes nécessaire pour atteindre une vitesse de combat cible (tick).
export function runeSpeedForTarget(
  base: number | null,
  lead: number,
  target: number,
  swift = false
): number | null {
  if (base === null) return null;
  return target - base - pctSpeedBonus(base, lead, swift) + (swift ? swiftFlat(base) : 0);
}

// VIT de FICHE (base + runes, ce que montre la carte du monstre avant le combat)
// qui amène un monstre pile sur un tick de siège, totem et lead compris.
//
// ⚠️ **Une recommandation stocke la VIT de fiche, jamais la vitesse de combat**
// (voir ../../docs/02-app/siege/). Le raccourci « Rapide 286 / Lent
// 239 » de sa saisie passe donc par ici : sans Swift, la fiche + le bonus %
// (totem + lead) donne le tick visé.
export function ficheSpeedForTick(base: number | null, lead: number, tick: number): number | null {
  const runes = runeSpeedForTarget(base, lead, tick);
  return base === null || runes === null ? null : base + runes;
}

/* --- Leads de vitesse déduits automatiquement de la leader skill --- */

export interface LeadInfo {
  amount: number;
  area: string;
  element: ElementKey | null;
}

// Le lead de vitesse d'un monstre (leader), ou null s'il n'en a pas.
export function speedLeadOf(monster: Monster | null | undefined): LeadInfo | null {
  const ls = monster?.leaderSkill;
  if (!ls || ls.stat !== 'Attack Speed') return null;
  return { amount: ls.amount, area: ls.area, element: ls.element };
}

// Lead effectif EN SIÈGE (contenu de guilde) pour un allié d'élément donné.
// General/Guild → tous ; Element → seulement l'élément ; Arena/Dungeon → inactif.
export function siegeLeadFor(lead: LeadInfo | null, element: ElementKey): number {
  if (!lead) return 0;
  if (lead.area === 'General' || lead.area === 'Guild') return lead.amount;
  if (lead.area === 'Element') return lead.element === element ? lead.amount : 0;
  return 0;
}

// TOUS les leads de vitesse qui existent dans le jeu et comptent en siège, lus
// dans les données des monstres — jamais une liste écrite à la main.
//
// ⚠️ **Une constante inventée aurait menti.** `SPEED_LEADS` (33/28/24/21/19) est
// une poignée de raccourcis, pas l'inventaire : le jeu a aussi des +10, +15,
// +16, +17, et des leads d'ÉLÉMENT à +23 et +30 qu'aucun pourcentage seul ne
// sait dire. Choisir un lead qu'un monstre porte vraiment ne doit pas dépendre
// de ce qu'on a pensé à recopier.
//
// ⚠️ Les portées **Arène** et **Donjon** sont écartées : elles ne s'appliquent
// pas au contenu de guilde (voir `isSiegeLeadActive`). Les portées General et
// Guild sont fondues : en siège, toutes deux valent pour TOUT le monde.
//
// Trié du plus fort au plus faible, les leads d'élément après les globaux.
export function leadsDeVitesse(monstres: Monster[]): LeadInfo[] {
  const vus = new Map<string, LeadInfo>();
  for (const m of monstres) {
    const l = speedLeadOf(m);
    if (!isSiegeLeadActive(l) || !l) continue;
    const element = l.area === 'Element' ? l.element : null;
    const cle = `${l.amount}|${element ?? ''}`;
    if (!vus.has(cle)) {
      vus.set(cle, { amount: l.amount, area: element ? 'Element' : 'General', element });
    }
  }
  return [...vus.values()].sort(
    (a, b) =>
      Number(!!a.element) - Number(!!b.element) ||
      (a.element ?? '').localeCompare(b.element ?? '') ||
      b.amount - a.amount
  );
}

// Le lead est-il actif en siège (indépendamment de l'élément de l'allié) ?
export function isSiegeLeadActive(lead: LeadInfo | null): boolean {
  return !!lead && (lead.area === 'General' || lead.area === 'Guild' || lead.area === 'Element');
}

// Le contenu dont une équipe suit les règles de lead.
export type RegleLead = 'siege' | 'arene';

// Lead effectif EN ARÈNE pour un allié d'élément donné.
// Arena/General → tous ; Element → seulement l'élément ; Guild/Dungeon → inactif.
// La portée SWARFARM (`area`) est celle que le lead annonce en jeu (« dans
// l'arène », « dans les contenus de guilde », « dans les donjons ») : la règle
// se lit dans la portée, sans analogie avec le siège.
// ⚠️ HYPOTHÈSE pour l'arène INTERSERVEUR : qu'elle applique les leads « dans
// l'arène » comme l'arène classique. Non mesuré en jeu ; si elle ne les
// applique pas, un lead d'arène de +24 y compte pour 0.
export function areneLeadFor(lead: LeadInfo | null, element: ElementKey): number {
  if (!lead) return 0;
  if (lead.area === 'General' || lead.area === 'Arena') return lead.amount;
  if (lead.area === 'Element') return lead.element === element ? lead.amount : 0;
  return 0;
}

// Le lead effectif selon le contenu de l'équipe.
export function leadPour(regle: RegleLead, lead: LeadInfo | null, element: ElementKey): number {
  return regle === 'arene' ? areneLeadFor(lead, element) : siegeLeadFor(lead, element);
}

// Le lead est-il actif dans ce contenu (indépendamment de l'élément de l'allié) ?
export function isLeadActif(regle: RegleLead, lead: LeadInfo | null): boolean {
  if (regle === 'siege') return isSiegeLeadActive(lead);
  return !!lead && (lead.area === 'General' || lead.area === 'Arena' || lead.area === 'Element');
}
