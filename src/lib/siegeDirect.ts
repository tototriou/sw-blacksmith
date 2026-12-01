// Le siège EN DIRECT : ce que la SUITE des cartes du siège dit des combats
// (`GetGuildSiegeMatchupInfo`, que le jeu redemande toutes les 30 s tant que
// l'écran de siège est ouvert, et jamais ailleurs). Le résumé des combats, lui,
// n'arrive que si le journal est ouvert : entre deux, la carte seule avance. Calcul PUR, branché dans
// siegeStatistiques.ts (docs/02-app/siege/statistiques.md, « Le direct »).
//
// Établi sur deux sièges relevés (un de saison, un de tournoi), pas supposé :
//  - `defense_deck_list[]` : `win_count` monte d'un quand la défense gagne,
//    `lose_count` quand elle perd. Les 672 variations vues entre deux cartes
//    sont chacune un combat du journal, au même défenseur et au même résultat,
//    daté ENTRE ces deux cartes. ⚠️ Seule la VARIATION compte, jamais la
//    valeur : en tournoi, 170 decks n'étaient pas à zéro au début du siège, et
//    un deck dont les compteurs baissent a été remis à zéro par son joueur.
//  - `defense_deck_status_list[]`, `status` 3 : une défense abattue, par qui, et
//    quand — `battle_start_time` est l'heure du combat au journal, à la seconde
//    (435 sur 435), et `base_number` la même base.
//  - `status` 2 : un combat en cours de MA guilde (aucun autre n'a été vu), et son
//    attaquant. Si la carte d'après montre UN combat fini sur ce deck, c'est le
//    sien : 210 sur 210, gagnés ou perdus.
//  - `base_list` : une tour prise change de `guild_id`. ⚠️ Ses défenses quittent
//    alors la carte : la victoire qui PREND une tour n'est jamais en `status` 3.
//    La nouvelle guilde est celle de l'attaquant, et `construct_time` l'heure du
//    combat plus la protection de la tour (96 prises sur 99, à la seconde).
//
// ⚠️ Ce que la carte ne dit PAS : l'attaquant d'un combat jamais vu en cours et qui
// n'a pas laissé de défense abattue — une défaite, ou une prise de tour.
// `attack_count` des guildes ne le donne pas (il monte au début du combat : une
// attribution sur deux est fausse). Il reste inconnu jusqu'au prochain journal,
// sauf si le début de ce combat a été vu.

import type { AttaqueSiege, CarteSiege } from './siegeStatistiques';

type Json = Record<string, unknown>;
const tab = (v: unknown): Json[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Json[]) : []);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// Le joueur (et la guilde) d'un combat que rien ne nomme encore.
export const INCONNU = 0;

// Un combat vu par la variation d'un compteur : fini après `avant`, au plus
// tard à `t`.
interface Variation {
  avant: number;
  t: number;
  deck: number;
  defenseur: number;
  victoire: boolean; // de l'attaquant
  base: number | null;
  // Le combat en cours que la carte d'avant montrait sur ce deck.
  par: { attaquant: number; guilde: number } | null;
}

// Une tour prise entre deux cartes : par quelle guilde, et à quelle heure (`null` :
// l'heure ne tombe pas entre les deux).
interface Prise {
  avant: number;
  t: number;
  base: number;
  guilde: number;
  // Celle qui la tenait.
  de: number;
  heure: number | null;
}

// Une défense abattue.
interface Abattue {
  t: number;
  deck: number;
  base: number | null;
  attaquant: number;
  guildeAttaquante: number;
  guildeDefense: number;
}

export interface DirectSiege {
  // L'heure de la dernière carte lue.
  t: number;
  compteurs: Map<number, { t: number; gagnes: number; perdus: number }>;
  variations: Variation[];
  prises: Prise[];
  abattues: Map<string, Abattue>;
  // À qui est chaque deck, et la base où la dernière carte le pose (`null` :
  // plusieurs).
  proprietaires: Map<number, number>;
  bases: Map<number, number | null>;
  // De la dernière carte : les combats en cours, par deck, et la guilde qui tient
  // chaque tour.
  enCours: Map<number, { attaquant: number; guilde: number }>;
  tenues: Map<number, number>;
  // Ce qui a changé d'une carte à l'autre : les scores de chaque guilde, l'état de
  // chaque tour.
  scores: Map<number, PointScore[]>;
  tours: Map<number, { type: number; etats: EtatTour[] }>;
  // Ce que ma guilde voit et pose : les tours atteignables, les tags, croix et
  // messages ; ses combats en cours ; ses marques.
  vues: VueTours[];
  combats: Map<string, CombatSuivi>;
  marques: Map<string, MarqueSuivie[]>;
  // Quand les cartes se sont suivies.
  lues: [number, number][];
  // L'heure de la dernière carte notée.
  noteA: number;
}

// Le score d'une guilde à l'heure `a`, lu sur la carte de l'heure `t`.
export interface PointScore {
  t: number;
  score: number;
  parMinute: number;
  a: number;
}
// Une tour, à partir de l'heure `t`.
export interface EtatTour {
  t: number;
  guilde: number;
  ouvre: number;
  decks: number[];
}
// Les tours vues par ma guilde, à partir de l'heure `t`.
export interface VueTours {
  t: number;
  atteignables: number[];
  // Les tours qui portent un tag, une croix ou un message.
  reperes: { base: number; tag: number | null; croix: boolean; messages: TourDirecte['messages'] }[];
}
// Un combat en cours de ma guilde : montré à partir de `de`, disparu de la carte de
// l'heure `a` (`null` : encore là).
export interface CombatSuivi {
  deck: number;
  base: number;
  attaquant: number;
  t: number;
  de: number;
  a: number | null;
}
export interface MarqueSuivie {
  deck: number;
  joueur: number;
  de: number;
  a: number | null;
}
// L'histoire d'un siège, d'une carte à l'autre : de quoi revoir sa carte à toute
// heure (siegeEnDirect.ts, `etatA`). ⚠️ Des CHANGEMENTS, pas des cartes : un siège
// en compte des centaines, et l'histoire passe à la page à chaque relecture.
export interface HistoriqueSiege {
  scores: { guilde: number; points: PointScore[] }[];
  tours: { base: number; type: number; etats: EtatTour[] }[];
  abattues: { deck: number; base: number; attaquant: number; t: number }[];
  prises: { t: number; base: number; guilde: number; de: number }[];
  vues: VueTours[];
  enCours: CombatSuivi[];
  marques: MarqueSuivie[];
  // Quand la carte a été suivie, de sa première à sa dernière carte : hors de là, ce qui
  // s'est passé se déduit des combats (siegeReconstitue.ts).
  lues: [number, number][];
}
export const historiqueVide = (): HistoriqueSiege => ({ scores: [], tours: [], abattues: [], prises: [], vues: [], enCours: [], marques: [], lues: [] });
// Au-delà de cet écart entre deux cartes, l'écran de siège était fermé (le jeu en
// redemande une toutes les 30 s).
const ECART_SUIVI = 300;

export const directVide = (): DirectSiege => ({
  t: 0,
  compteurs: new Map(),
  variations: [],
  prises: [],
  abattues: new Map(),
  proprietaires: new Map(),
  bases: new Map(),
  enCours: new Map(),
  tenues: new Map(),
  scores: new Map(),
  tours: new Map(),
  vues: [],
  combats: new Map(),
  marques: new Map(),
  lues: [],
  noteA: -Infinity,
});

// La protection d'une tour prise, en secondes, par `match_type` (saison, tournoi).
const PROTECTION: Record<number, number> = { 1: 3600, 4: 1800 };
export const PROTECTION_DE_LA_CARTE: Record<CarteSiege, number> = { saison: PROTECTION[1], tournoi: PROTECTION[4] };

// Pose une carte du siège, dans l'ordre du temps. Une carte plus ancienne que
// la dernière lue ne dit rien de plus.
export function poserDirect(d: DirectSiege, r: Json, t: number) {
  if (t < d.t) return;
  const carteAvant = d.t;
  d.t = t;
  const bases = new Map<number, number | null>();
  for (const x of tab(r.defense_deck_assign_list)) {
    const deck = num(x.deck_id);
    const base = num(x.base_number);
    if (deck !== null && base !== null) bases.set(deck, bases.has(deck) && bases.get(deck) !== base ? null : base);
  }
  for (const x of tab(r.defense_deck_list)) {
    const deck = num(x.deck_id);
    const defenseur = num(x.wizard_id);
    if (deck === null || defenseur === null) continue;
    d.proprietaires.set(deck, defenseur);
    const gagnes = num(x.win_count) ?? 0;
    const perdus = num(x.lose_count) ?? 0;
    const avant = d.compteurs.get(deck);
    if (avant && gagnes >= avant.gagnes && perdus >= avant.perdus) {
      // La base d'AVANT le combat : prise, la tour ne porte plus ce deck.
      const base = d.bases.has(deck) ? d.bases.get(deck)! : (bases.get(deck) ?? null);
      // Plusieurs combats sur le deck : on ne sait pas lequel était en cours.
      const seul = gagnes - avant.gagnes + perdus - avant.perdus === 1 && avant.t === carteAvant;
      const par = seul ? (d.enCours.get(deck) ?? null) : null;
      const poser = (n: number, victoire: boolean) => {
        for (let i = 0; i < n; i++) d.variations.push({ avant: avant.t, t, deck, defenseur, victoire, base, par });
      };
      poser(gagnes - avant.gagnes, false);
      poser(perdus - avant.perdus, true);
    }
    d.compteurs.set(deck, { t, gagnes, perdus });
  }
  const type = num((r.match_info as Json | undefined)?.match_type);
  for (const x of tab(r.base_list)) {
    const base = num(x.base_number);
    const guilde = num(x.guild_id);
    if (base === null || guilde === null) continue;
    const tenue = d.tenues.get(base);
    d.tenues.set(base, guilde);
    if (!guilde || tenue === undefined || tenue === guilde) continue;
    const bati = num(x.construct_time);
    const protection = type === null ? undefined : PROTECTION[type];
    const heure = bati === null || protection === undefined ? null : bati - protection;
    d.prises.push({ avant: carteAvant, t, base, guilde, de: tenue, heure: heure !== null && heure >= carteAvant && heure <= t ? heure : null });
  }
  const enCours = new Map<number, { attaquant: number; guilde: number }>();
  for (const x of tab(r.defense_deck_status_list)) {
    const statut = num(x.status);
    const deck = num(x.deck_id);
    const attaquant = num(x.attack_wizard_id);
    if (deck === null || attaquant === null) continue;
    if (statut === 2) enCours.set(deck, { attaquant, guilde: num(x.attack_guild_id) ?? INCONNU });
    if (statut !== 3) continue;
    const quand = num(x.battle_start_time);
    if (quand === null) continue;
    d.abattues.set(`${deck}/${attaquant}/${quand}`, {
      t: quand,
      deck,
      base: num(x.base_number),
      attaquant,
      guildeAttaquante: num(x.attack_guild_id) ?? INCONNU,
      guildeDefense: num(x.defense_guild_id) ?? INCONNU,
    });
  }
  if (bases.size) d.bases = bases;
  d.enCours = enCours;
}

// Les combats connus (`attaques`), complétés par ce que les cartes ont vu : la
// base et les monstres de la défense d'un combat connu, et les combats que le
// journal n'a pas encore. Rend la liste, triée par heure.
// `resumeA` : l'heure du dernier résumé des combats (`null` : aucun). Il dit
// TOUT jusque-là : la carte n'ajoute de combat qu'après lui.
export function completerParLaCarte(
  attaques: readonly AttaqueSiege[],
  d: DirectSiege,
  o: { resumeA: number | null; guildes: readonly number[]; guildeDe: (joueur: number) => number | null; monstresDe: (deck: number) => number[] | null }
): AttaqueSiege[] {
  const liste = [...attaques];
  const apresResume = (t: number) => o.resumeA === null || t > o.resumeA;
  const avecDefense = (x: AttaqueSiege, deck: number, base: number | null): AttaqueSiege => {
    const defense = x.monstres?.defense.length ? null : o.monstresDe(deck);
    return {
      ...x,
      base: x.base ?? base,
      monstres: defense ? { attaque: x.monstres?.attaque ?? [], defense } : x.monstres,
    };
  };
  const nouveau = (x: Pick<AttaqueSiege, 't' | 'attaquant' | 'guildeAttaquante' | 'defenseur' | 'guildeDefense' | 'victoire'>, deck: number, base: number | null) =>
    liste.push(avecDefense({ ...x, base: null, monstres: null, points: null, tour: null }, deck, base));

  // Les défenses abattues : l'attaquant et l'heure exacte.
  const parCombat = new Map(liste.map((x, i) => [`${x.attaquant}@${x.t}`, i]));
  for (const a of d.abattues.values()) {
    const defenseur = d.proprietaires.get(a.deck);
    if (defenseur === undefined) continue;
    const i = parCombat.get(`${a.attaquant}@${a.t}`);
    if (i !== undefined) {
      if (liste[i].defenseur === defenseur) liste[i] = avecDefense(liste[i], a.deck, a.base);
    } else if (apresResume(a.t)) {
      nouveau({ t: a.t, attaquant: a.attaquant, guildeAttaquante: a.guildeAttaquante, defenseur, guildeDefense: a.guildeDefense, victoire: true }, a.deck, a.base);
    }
  }

  // Les variations : chacune est un combat. D'abord celles qui se relient à un
  // combat connu — une variation ne prend qu'un combat, un combat qu'une.
  const pris = new Set<number>();
  const parDefenseur = new Map<number, number[]>();
  liste.forEach((x, i) => (parDefenseur.get(x.defenseur) ?? parDefenseur.set(x.defenseur, []).get(x.defenseur)!).push(i));
  // Celles dont l'attaquant est vu passent d'abord : une autre, anonyme, ne doit pas
  // prendre leur combat.
  for (const v of [...d.variations].sort((x, y) => Number(!x.par) - Number(!y.par))) {
    const candidats = (parDefenseur.get(v.defenseur) ?? []).filter(
      (i) =>
        !pris.has(i) &&
        liste[i].victoire === v.victoire &&
        liste[i].t >= v.avant &&
        liste[i].t <= v.t &&
        (!v.par || liste[i].attaquant === v.par.attaquant)
    );
    if (candidats.length) {
      const i = candidats.sort((x, y) => liste[x].t - liste[y].t)[0];
      pris.add(i);
      // Plusieurs combats possibles : on ne sait pas lequel est sur ce deck.
      if (candidats.length === 1) liste[i] = avecDefense(liste[i], v.deck, v.base);
      continue;
    }
    if (!apresResume(v.t)) continue;
    const guildeDefense = o.guildeDe(v.defenseur);
    if (guildeDefense === null) continue;
    // La seule victoire vue sur une tour prise entre ces deux cartes est la prise.
    const prise =
      v.victoire && v.base !== null && d.variations.filter((x) => x.victoire && x.base === v.base && x.t === v.t).length === 1
        ? d.prises.find((p) => p.base === v.base && p.t === v.t && p.avant === v.avant && p.guilde !== guildeDefense)
        : undefined;
    // À deux guildes, l'attaquant est de l'autre ; à trois, on ne sait pas.
    const autres = o.guildes.filter((g) => g !== guildeDefense);
    nouveau(
      {
        t: prise?.heure ?? v.t,
        attaquant: v.par?.attaquant ?? INCONNU,
        guildeAttaquante: v.par?.guilde || prise?.guilde || (autres.length === 1 ? autres[0] : INCONNU),
        defenseur: v.defenseur,
        guildeDefense,
        victoire: v.victoire,
      },
      v.deck,
      v.base
    );
  }
  return liste.sort((x, y) => x.t - y.t);
}

// ── L'état du siège à la dernière carte (onglet « Carte ») ──────────

// Établi sur les mêmes sièges :
//  - `match_score` est le score à `match_score_last_update_time` ; il monte de
//    `match_score_increment` par MINUTE, plus 5 ou 15 par combat gagné — le reste
//    de chaque écart entre deux cartes est toujours un multiple de 5.
//  - `match_finish_time` est la fin PRÉVUE, au rythme du premier, pause comprise :
//    le jeu la recalcule à chaque carte.
//  - `war_rest_…` : la pause de la nuit, où le score ne bouge pas.
//  - `base_status` 1 : une tour prise, protégée jusqu'à `battle_start_time`. Une
//    tour en 2 qu'une prise vient d'ouvrir a aussi un `battle_start_time` à venir.
//  - `visible_base_number_list` : les tours que MA guilde peut atteindre. Nos 356
//    combats en cours visaient tous une tour visible et ouverte.
//  - `defense_deck_mark_info` : qui, dans ma guilde, a marqué une défense adverse.
//  - `alert_ping_info_list` : les TAGS posés sur les tours (`ping`, une liste
//    ordonnée) et les CROIX (`prohibit`). ⚠️ SUPPOSÉ : le rang dans `ping` est le
//    numéro du tag (1 à 5), et un tag retiré décale les suivants.
//  - `alert_memo_list` : les MESSAGES posés sur les tours. ⚠️ Un tableau quand il
//    est vide, un OBJET rangé par base sinon (relevé en jeu).
export interface GuildeDirecte {
  guilde: number;
  score: number;
  parMinute: number;
  // L'heure de ce score.
  a: number;
}
export interface TourDirecte {
  base: number;
  type: number;
  guilde: number;
  // L'heure où on pourra l'attaquer (passée : elle est ouverte).
  ouvre: number;
  atteignable: boolean;
  // Le tag et la croix que la guilde a posés dessus.
  tag: number | null;
  croix: boolean;
  messages: { texte: string; auteur: number | null }[];
  // Les défenses posées, abattues comprises.
  decks: number[];
}
export interface EtatDirect {
  t: number;
  scoreMax: number | null;
  pause: { debut: number; fin: number } | null;
  guildes: GuildeDirecte[];
  tours: TourDirecte[];
  // Les défenses attaquées : abattues, ou en combat (ceux de ma guilde).
  combats: { deck: number; base: number; enCours: boolean; attaquant: number; t: number }[];
  marques: { deck: number; joueurs: number[] }[];
}

// L'état d'une carte ; `null` pour une carte sans tours ni défenses (celle
// d'après la fin).
export function etatDeLaCarte(r: Json, t: number): EtatDirect | null {
  const bases = tab(r.base_list);
  const assignations = tab(r.defense_deck_assign_list);
  if (!bases.length || !assignations.length) return null;
  const reglages = (r.setup_values ?? {}) as Json;
  const debut = num(reglages.war_rest_start_time);
  const fin = num(reglages.war_rest_finish_time);
  const nombres = (v: unknown) => new Set(Array.isArray(v) ? v.filter((x): x is number => num(x) !== null) : []);
  const atteignables = nombres(r.visible_base_number_list);
  const alertes = (r.alert_ping_info_list ?? {}) as Json;
  const tags = [...nombres(alertes.ping)];
  const croix = nombres(alertes.prohibit);
  const messages = new Map<number, TourDirecte['messages']>();
  for (const x of tab(Object.values(r.alert_memo_list ?? {}))) {
    const base = num(x.base_number);
    const texte = typeof x.memo === 'string' ? x.memo.trim() : '';
    if (base !== null && texte) (messages.get(base) ?? messages.set(base, []).get(base)!).push({ texte, auteur: num(x.wizard_id) });
  }
  const decks = new Map<number, number[]>();
  for (const x of assignations) {
    const base = num(x.base_number);
    const deck = num(x.deck_id);
    if (base !== null && deck !== null) (decks.get(base) ?? decks.set(base, []).get(base)!).push(deck);
  }
  return {
    t,
    scoreMax: num(reglages.max_match_score),
    pause: debut !== null && fin !== null && fin > debut ? { debut, fin } : null,
    guildes: tab(r.guild_list).flatMap((g) => {
      const guilde = num(g.guild_id);
      const score = num(g.match_score);
      return guilde === null || score === null ? [] : [{ guilde, score, parMinute: num(g.match_score_increment) ?? 0, a: num(g.match_score_last_update_time) ?? t }];
    }),
    tours: bases.flatMap((b) => {
      const base = num(b.base_number);
      if (base === null) return [];
      return [
        {
          base,
          type: num(b.base_type) ?? 0,
          guilde: num(b.guild_id) ?? INCONNU,
          ouvre: num(b.battle_start_time) ?? 0,
          atteignable: atteignables.has(base),
          tag: tags.includes(base) ? tags.indexOf(base) + 1 : null,
          croix: croix.has(base),
          messages: messages.get(base) ?? [],
          decks: decks.get(base) ?? [],
        },
      ];
    }),
    combats: tab(r.defense_deck_status_list).flatMap((x) => {
      const statut = num(x.status);
      const deck = num(x.deck_id);
      const base = num(x.base_number);
      if ((statut !== 2 && statut !== 3) || deck === null || base === null) return [];
      return [{ deck, base, enCours: statut === 2, attaquant: num(x.attack_wizard_id) ?? INCONNU, t: num(x.battle_start_time) ?? t }];
    }),
    marques: tab(r.defense_deck_mark_info).flatMap((x) => {
      const deck = num(x.deck_id);
      const joueurs = [...nombres(x.mark_wizard_id_list)];
      return deck === null || !joueurs.length ? [] : [{ deck, joueurs }];
    }),
  };
}

// Note ce qu'une carte a changé. Les cartes viennent dans l'ordre du temps.
export function noterEtat(d: DirectSiege, etat: EtatDirect) {
  for (const { guilde, score, parMinute, a } of etat.guildes) {
    const points = d.scores.get(guilde) ?? [];
    d.scores.set(guilde, points);
    const dernier = points[points.length - 1];
    if (dernier?.score !== score || dernier.parMinute !== parMinute) points.push({ t: etat.t, score, parMinute, a });
  }
  for (const { base, type, guilde, ouvre, decks } of etat.tours) {
    const tour = d.tours.get(base) ?? { type, etats: [] };
    d.tours.set(base, tour);
    const dernier = tour.etats[tour.etats.length - 1];
    const memesDecks = dernier && dernier.decks.length === decks.length && decks.every((x) => dernier.decks.includes(x));
    if (memesDecks && dernier.guilde === guilde && dernier.ouvre === ouvre) continue;
    // Une tour prise l'est à l'heure de sa prise, que la carte dit, pas à celle de la carte.
    const prise = dernier && dernier.guilde !== guilde ? d.prises.find((p) => p.base === base && p.guilde === guilde && p.t === etat.t) : undefined;
    tour.etats.push({ t: prise?.heure ?? etat.t, guilde, ouvre, decks });
  }
  const vue: VueTours = {
    t: etat.t,
    atteignables: etat.tours.flatMap((x) => (x.atteignable ? [x.base] : [])),
    reperes: etat.tours.flatMap(({ base, tag, croix, messages }) => (tag !== null || croix || messages.length ? [{ base, tag, croix, messages }] : [])),
  };
  const derniere = d.vues[d.vues.length - 1];
  if (!derniere || JSON.stringify({ ...derniere, t: 0 }) !== JSON.stringify({ ...vue, t: 0 })) d.vues.push(vue);
  // Un combat se montre dès son début, sauf s'il a commencé avant une carte qui ne
  // le portait pas encore.
  const vus = new Set<string>();
  for (const { deck, base, enCours, attaquant, t } of etat.combats) {
    if (!enCours) continue;
    const cle = `${deck}/${attaquant}/${t}`;
    vus.add(cle);
    const suivi = d.combats.get(cle);
    if (suivi) suivi.a = null;
    else d.combats.set(cle, { deck, base, attaquant, t, de: t > d.noteA && t <= etat.t ? t : etat.t, a: null });
  }
  for (const [cle, suivi] of d.combats) if (suivi.a === null && !vus.has(cle)) suivi.a = etat.t;
  const marquees = new Set<string>();
  for (const { deck, joueurs } of etat.marques)
    for (const joueur of joueurs) {
      const cle = `${deck}/${joueur}`;
      marquees.add(cle);
      const suite = d.marques.get(cle) ?? [];
      d.marques.set(cle, suite);
      if (!suite.length || suite[suite.length - 1].a !== null) suite.push({ deck, joueur, de: etat.t, a: null });
    }
  for (const [cle, suite] of d.marques) {
    const posee = suite[suite.length - 1];
    if (posee.a === null && !marquees.has(cle)) posee.a = etat.t;
  }
  const suite = d.lues[d.lues.length - 1];
  if (suite && etat.t - suite[1] <= ECART_SUIVI) suite[1] = etat.t;
  else d.lues.push([etat.t, etat.t]);
  d.noteA = etat.t;
}

export const historiqueDe = (d: DirectSiege): HistoriqueSiege => ({
  scores: [...d.scores].map(([guilde, points]) => ({ guilde, points })),
  tours: [...d.tours].map(([base, x]) => ({ base, type: x.type, etats: x.etats })),
  abattues: [...d.abattues.values()].flatMap(({ deck, base, attaquant, t }) => (base === null ? [] : [{ deck, base, attaquant, t }])),
  prises: d.prises.map((p) => ({ t: p.heure ?? p.t, base: p.base, guilde: p.guilde, de: p.de })),
  vues: d.vues,
  enCours: [...d.combats.values()],
  marques: [...d.marques.values()].flat(),
  lues: d.lues,
});
