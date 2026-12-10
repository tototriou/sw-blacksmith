// Un siège SUIVI ou REJOUÉ sur sa carte : ce que montre l'onglet « Carte » de
// Siège › Statistiques (docs/02-app/siege/statistiques-carte.md). Calcul
// PUR ; la carte est lue par siegeDirect.ts.

import type { EtatDirect, GuildeDirecte, HistoriqueSiege, TourDirecte } from './siegeDirect';
import { carteDuSiege, tableauAttaques, tourDeBase, type AttaqueSiege, type JoueurSiege, type SiegeReleve } from './siegeStatistiques';

// Un siège dont la carte a été vue pendant qu'il se jouait.
export type SiegeAvecCarte = SiegeReleve & { direct: EtatDirect; historique: HistoriqueSiege };
export const aUneCarte = (s: SiegeReleve | null | undefined): s is SiegeAvecCarte =>
  !!s?.direct && !!s.historique && s.historique.tours.some((x) => x.etats.length > 0 && (s.fin === null || x.etats[0].t < s.fin));

// Les secondes de `de` à `a`, sans la pause du siège.
export function secondesHorsPause(de: number, a: number, pause: EtatDirect['pause']): number {
  const total = Math.max(0, a - de);
  if (!pause) return total;
  return total - Math.max(0, Math.min(a, pause.fin) - Math.max(de, pause.debut));
}

// Le score d'une guilde à une heure donnée : son dernier score connu, et ses
// points par minute depuis. ⚠️ Une estimation : les combats gagnés depuis la carte
// n'y sont pas.
export function scoreALHeure(g: GuildeDirecte, etat: EtatDirect, t: number): number {
  const score = g.score + (g.parMinute * secondesHorsPause(g.a, t, etat.pause)) / 60;
  return etat.scoreMax === null ? score : Math.min(etat.scoreMax, score);
}

// Combien d'éléments d'une liste rangée par heure sont à l'heure `t` ou avant.
function rangApres<T>(liste: readonly T[], t: number, heure: (x: T) => number): number {
  let bas = 0;
  let haut = liste.length;
  while (bas < haut) {
    const milieu = (bas + haut) >> 1;
    if (heure(liste[milieu]) <= t) bas = milieu + 1;
    else haut = milieu;
  }
  return bas;
}
const dernierAvant = <T extends { t: number }>(liste: readonly T[], t: number): T | undefined => liste[rangApres(liste, t, (x) => x.t) - 1];

// L'état du siège à une heure : la dernière carte, ou ce que l'histoire en dit.
// ⚠️ Avant la première carte vue, les tours sont celles de cette première carte.
// Un combat en cours finit à son heure au journal (135 sur 136 vus en cours y sont,
// entre la dernière carte qui le montre et la suivante), sinon à cette suivante.
export function etatA(s: SiegeAvecCarte, t: number): EtatDirect {
  if (t >= s.direct.t) return s.direct;
  const h = s.historique;
  const parDeck = new Map<number, HistoriqueSiege['abattues']>();
  for (const a of h.abattues) if (a.t <= t) (parDeck.get(a.deck) ?? parDeck.set(a.deck, []).get(a.deck)!).push(a);
  // Les combats en cours d'abord : sur une même défense, l'abattue l'emporte.
  const combats: EtatDirect['combats'] = h.enCours.flatMap((x) => {
    if (x.de > t || (x.a !== null && x.a <= t)) return [];
    const fini = s.attaques.some((y) => y.attaquant === x.attaquant && y.t >= x.t && y.t <= t);
    return fini ? [] : [{ deck: x.deck, base: x.base, enCours: true, attaquant: x.attaquant, t: x.t }];
  });
  const vue = dernierAvant(h.vues, t) ?? h.vues[0];
  const atteignables = new Set(vue?.atteignables);
  const reperes = new Map(vue?.reperes.map((x) => [x.base, x]));
  const marques = new Map<number, number[]>();
  for (const m of h.marques) if (m.de <= t && (m.a === null || m.a > t)) (marques.get(m.deck) ?? marques.set(m.deck, []).get(m.deck)!).push(m.joueur);
  const tours = h.tours.flatMap(({ base, type, etats }): TourDirecte[] => {
    const etat = dernierAvant(etats, t) ?? etats[0];
    if (!etat) return [];
    // Depuis quand cette guilde la tient : une défense abattue avant n'y est plus.
    let depuis = etats.indexOf(etat);
    while (depuis > 0 && etats[depuis - 1].guilde === etat.guilde) depuis--;
    const debut = depuis === 0 ? -Infinity : etats[depuis].t;
    for (const deck of etat.decks)
      for (const a of parDeck.get(deck) ?? []) if (a.base === base && a.t >= debut) combats.push({ deck, base, enCours: false, attaquant: a.attaquant, t: a.t });
    const repere = reperes.get(base);
    return [
      {
        base,
        type,
        guilde: etat.guilde,
        ouvre: etat.ouvre,
        atteignable: atteignables.has(base),
        tag: repere?.tag ?? null,
        croix: repere?.croix ?? false,
        messages: repere?.messages ?? [],
        decks: etat.decks,
      },
    ];
  });
  return {
    t,
    scoreMax: s.direct.scoreMax,
    pause: s.direct.pause,
    guildes: h.scores.flatMap(({ guilde, points }): GuildeDirecte[] => {
      const p = dernierAvant(points, t) ?? points[0];
      return p ? [{ guilde, score: p.score, parMinute: p.parMinute, a: Math.min(p.a, t) }] : [];
    }),
    tours,
    combats,
    marques: [...marques].map(([deck, joueurs]) => ({ deck, joueurs })),
  };
}

// Les heures où quelque chose change : entre deux, la carte est la même, et seuls
// les minuteries et les scores avancent.
export function heuresDesChangements(s: SiegeAvecCarte): number[] {
  const h = s.historique;
  const heures = new Set<number>([s.direct.t]);
  for (const x of h.scores) for (const p of x.points) heures.add(p.t);
  for (const x of h.tours) for (const e of x.etats) heures.add(e.t);
  for (const liste of [h.abattues, h.prises, h.vues, s.attaques]) for (const x of liste) heures.add(x.t);
  for (const liste of [h.enCours, h.marques])
    for (const x of liste) {
      heures.add(x.de);
      if (x.a !== null) heures.add(x.a);
    }
  return [...heures].sort((a, b) => a - b);
}
// Le dernier changement à l'heure `t` ; `t` elle-même avant le premier.
export function dernierChangement(heures: readonly number[], t: number): number {
  const i = rangApres(heures, t, (x) => x);
  return i === 0 ? t : heures[i - 1];
}

// ── La lecture ──────────────────────────────────────────────────────────

// Combien de secondes de siège par seconde de lecture : le temps réel, puis de plus
// en plus vite (un siège de dix heures : vingt, cinq, une minute).
export const VITESSES = [1, 30, 120, 600] as const;
export type Vitesse = (typeof VITESSES)[number];

// L'heure montrée après `secondes` de lecture. La pause du siège se saute : il ne
// s'y passe rien, douze heures durant.
export function avancerLecture(t: number, secondes: number, vitesse: number, pause: EtatDirect['pause']): number {
  const apres = t + secondes * vitesse;
  if (!pause || apres < pause.debut || t >= pause.fin) return apres;
  return t >= pause.debut ? pause.fin : pause.fin + (apres - pause.debut);
}

// Un pas en arrière : de quoi revoir une tour juste avant sa prise.
export const RECUL = 10;
export const reculer = (t: number, debut: number) => Math.max(debut, t - RECUL);

// Ce qu'une guilde a fait jusqu'à une heure.
export interface BilanGuilde {
  guilde: number;
  // Son score et ses tours ; `null` sans carte.
  carte: BilanCarte | null;
  faites: number;
  attendues: number | null;
  victoires: number;
  defaites: number;
}
export interface BilanCarte {
  score: number;
  parMinute: number;
  // Les tours tenues, sans le QG ; et celles qui sont 4★.
  tours: number;
  tours4: number;
}
export function bilansDesGuildes(s: SiegeReleve, etat: EtatDirect, t: number): BilanGuilde[] {
  const guildeDuJoueur = new Map(s.joueurs.map((j) => [j.id, j.guilde]));
  const parGuilde = new Map(etat.guildes.map((g) => [g.guilde, g]));
  const guildes = etat.guildes.length ? etat.guildes.map((g) => g.guilde) : s.guildes.map((g) => g.id);
  return guildes.map((guilde) => {
    const g = parGuilde.get(guilde);
    const siennes = s.attaques.filter((x) => x.guildeAttaquante === guilde && x.t <= t);
    const attendues = s.attendues.filter((x) => guildeDuJoueur.get(x.joueur) === guilde);
    const tenues = etat.tours.filter((x) => x.guilde === guilde && x.type !== 1);
    return {
      guilde,
      carte: g
        ? { score: scoreALHeure(g, etat, t), parMinute: g.parMinute, tours: tenues.length, tours4: tenues.filter((x) => x.type === 3).length }
        : null,
      faites: siennes.length,
      attendues: attendues.length ? attendues.reduce((n, x) => n + x.n, 0) : null,
      victoires: siennes.filter((x) => x.victoire === true).length,
      defaites: siennes.filter((x) => x.victoire === false).length,
    };
  });
}

// Le journal du siège : ses combats et ses prises de tours, dans l'ordre du temps.
export type EvenementDuSiege = { genre: 'combat'; t: number; combat: AttaqueSiege } | { genre: 'prise'; t: number; base: number; guilde: number; de: number };
export function evenementsDuSiege(s: SiegeReleve): EvenementDuSiege[] {
  return [
    ...s.attaques.map((combat): EvenementDuSiege => ({ genre: 'combat', t: combat.t, combat })),
    ...(s.historique?.prises ?? []).map((p): EvenementDuSiege => ({ genre: 'prise', ...p })),
  ].sort((a, b) => a.t - b.t || Number(a.genre === 'prise') - Number(b.genre === 'prise'));
}
// Où il s'est passé (`null` : tour inconnue), et ce qui le distingue des autres — la
// même clé d'une relecture à l'autre.
export const baseDeLEvenement = (e: EvenementDuSiege) => (e.genre === 'prise' ? e.base : e.combat.base);
export const cleDeLEvenement = (e: EvenementDuSiege) =>
  e.genre === 'prise' ? `prise/${e.t}/${e.base}/${e.guilde}` : `combat/${e.t}/${e.combat.attaquant}/${e.combat.defenseur}`;
// Le combat d'un évènement : lui-même, ou la victoire qui a pris la tour (`null` : prise
// sans combat, ou combat non relevé). ⚠️ À deux secondes près : l'heure d'une prise vient
// de la carte, celle d'un combat du journal.
export function combatDeLEvenement(s: SiegeReleve, e: EvenementDuSiege): AttaqueSiege | null {
  if (e.genre === 'combat') return e.combat;
  const ecart = (x: AttaqueSiege) => Math.abs(x.t - e.t);
  const gagnes = s.attaques.filter((x) => x.victoire === true && x.base === e.base && x.guildeAttaquante === e.guilde && ecart(x) <= 2);
  return gagnes.sort((a, b) => ecart(a) - ecart(b))[0] ?? null;
}
export type FiltreEvenements = 'tous' | 'gagnes' | 'perdus' | 'prises';
export const filtrerEvenements = (liste: readonly EvenementDuSiege[], f: FiltreEvenements) =>
  liste.filter((e) => f === 'tous' || (f === 'prises' ? e.genre === 'prise' : e.genre === 'combat' && e.combat.victoire === (f === 'gagnes')));

// Le récapitulatif : chaque joueur du siège, toutes guildes.
export interface LigneRecap {
  joueur: JoueurSiege;
  faites: number;
  victoires: number;
  defaites: number;
  taux: number | null;
  defVictoires: number;
  defDefaites: number;
}
export function recapDesJoueurs(s: SiegeReleve): LigneRecap[] {
  const lignes = new Map(s.joueurs.map((joueur) => [joueur.id, { joueur, faites: 0, victoires: 0, defaites: 0, taux: null as number | null, defVictoires: 0, defDefaites: 0 }]));
  for (const x of s.attaques) {
    const a = lignes.get(x.attaquant);
    if (a) {
      a.faites++;
      if (x.victoire === true) a.victoires++;
      if (x.victoire === false) a.defaites++;
    }
    const d = lignes.get(x.defenseur);
    if (d && x.victoire === false) d.defVictoires++;
    if (d && x.victoire === true) d.defDefaites++;
  }
  for (const l of lignes.values()) l.taux = l.victoires + l.defaites ? (100 * l.victoires) / (l.victoires + l.defaites) : null;
  return [...lignes.values()].sort((a, b) => b.victoires - a.victoires || a.joueur.nom.localeCompare(b.joueur.nom));
}

export const enPause = (etat: EtatDirect, t: number) => etat.pause !== null && t >= etat.pause.debut && t < etat.pause.fin;

export type StatutDefense = 'debout' | 'enCours' | 'abattue';
export interface DefenseDirecte {
  deck: number;
  base: number;
  // `null` : le deck n'est pas dans les défenses lues.
  joueur: number | null;
  monstres: number[] | null;
  statut: StatutDefense;
  // Qui l'attaque ou l'a abattue, et quand.
  attaquant: number | null;
  t: number | null;
  // Qui, dans ma guilde, l'a marquée.
  marques: number[];
}

export interface TourEnDirect extends TourDirecte {
  numero: number | 'QG' | null;
  defenses: DefenseDirecte[];
  debout: number;
  enCours: number;
}

export interface TerritoireEnDirect {
  position: number;
  // Le QG d'abord, puis les tours par numéro.
  tours: TourEnDirect[];
}

// Les tours d'une carte (la dernière, par défaut), par territoire : celui de ma
// guilde d'abord.
export function territoiresEnDirect(s: SiegeReleve, etat: EtatDirect | null = s.direct): TerritoireEnDirect[] {
  if (!etat) return [];
  const carte = carteDuSiege(s);
  const connues = new Map(s.defenses.map((d) => [d.deck, d]));
  const combats = new Map(etat.combats.map((c) => [c.deck, c]));
  const marques = new Map(etat.marques.map((m) => [m.deck, m.joueurs]));
  const parPosition = new Map<number, TourEnDirect[]>();
  const mienne = s.guildes.find((g) => g.mienne)?.position ?? null;
  for (const tour of etat.tours) {
    const lue = tourDeBase(tour.base, carte, mienne);
    if (!lue) continue;
    const defenses = tour.decks.map((deck): DefenseDirecte => {
      const c = combats.get(deck);
      const d = connues.get(deck);
      return {
        deck,
        base: tour.base,
        joueur: d?.joueur ?? null,
        monstres: d?.monstres ?? null,
        statut: !c ? 'debout' : c.enCours ? 'enCours' : 'abattue',
        attaquant: c?.attaquant ?? null,
        t: c?.t ?? null,
        marques: marques.get(deck) ?? [],
      };
    });
    const liste = parPosition.get(lue.position) ?? [];
    parPosition.set(lue.position, liste);
    liste.push({
      ...tour,
      numero: lue.numero,
      defenses,
      debout: defenses.filter((d) => d.statut !== 'abattue').length,
      enCours: defenses.filter((d) => d.statut === 'enCours').length,
    });
  }
  const rang = (n: TourEnDirect['numero']) => (n === 'QG' ? 0 : (n ?? 99));
  return [...parPosition]
    .map(([position, tours]) => ({ position, tours: tours.sort((a, b) => rang(a.numero) - rang(b.numero) || a.base - b.base) }))
    .sort((a, b) => Number(b.position === mienne) - Number(a.position === mienne) || a.position - b.position);
}

// Les combats en cours de ma guilde, du plus ancien au plus récent.
export const combatsEnCours = (territoires: readonly TerritoireEnDirect[]): DefenseDirecte[] =>
  territoires
    .flatMap((t) => t.tours.flatMap((x) => x.defenses.filter((d) => d.statut === 'enCours')))
    .sort((a, b) => (a.t ?? 0) - (b.t ?? 0));

// Les défenses marquées par ma guilde et encore debout, dans l'ordre de la carte.
export const defensesMarquees = (territoires: readonly TerritoireEnDirect[]): DefenseDirecte[] =>
  territoires.flatMap((t) => t.tours.flatMap((x) => x.defenses.filter((d) => d.statut === 'debout' && d.marques.length > 0)));

export interface AttaquesRestantes {
  total: number;
  // Les membres à qui il en reste, du plus au moins.
  membres: { joueur: JoueurSiege; n: number }[];
  // Ceux qui ont tout joué.
  finis: number;
}

// Les attaques qui restent aux membres de ma guilde ; `null` si le nombre
// d'attaques attendues n'est pas connu. À une heure passée, `enCours` (les attaquants
// des combats d'alors) compte aussi : leur attaque est entamée. ⚠️ Les monstres
// utilisés, eux, ne sont connus qu'à la dernière carte.
export function attaquesRestantes(s: SiegeReleve, maGuilde: number, passe: { t: number; enCours: readonly (number | null)[] } | null = null): AttaquesRestantes | null {
  const alors = passe ? { ...s, attaques: s.attaques.filter((x) => x.t <= passe.t), monstresUtilises: [] } : s;
  const entamees = (id: number) => passe?.enCours.filter((x) => x === id).length ?? 0;
  const lignes = tableauAttaques(alors, maGuilde).flatMap((l) => (l.manquees === null ? [] : [{ joueur: l.joueur, n: Math.max(0, l.manquees - entamees(l.joueur.id)) }]));
  if (!lignes.length) return null;
  return {
    total: lignes.reduce((t, l) => t + l.n, 0),
    membres: lignes.filter((l) => l.n > 0).sort((a, b) => b.n - a.n),
    finis: lignes.filter((l) => l.n === 0).length,
  };
}
