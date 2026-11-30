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

import type { AttaqueSiege } from './siegeStatistiques';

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
}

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
});

// La protection d'une tour prise, en secondes, par `match_type` (saison, tournoi).
const PROTECTION: Record<number, number> = { 1: 3600, 4: 1800 };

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
    d.prises.push({ avant: carteAvant, t, base, guilde, heure: heure !== null && heure >= carteAvant && heure <= t ? heure : null });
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
