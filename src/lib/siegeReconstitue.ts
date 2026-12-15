// Un siège RECONSTITUÉ d'après ses combats, là où sa carte n'a pas été vue en jeu :
// tout le siège, ou les moments où l'écran de siège était fermé
// (docs/02-app/siege/statistiques-carte.md, « La reconstitution »). Calcul PUR.
//
// Établi sur deux sièges relevés (un de saison, un de tournoi), contre leurs cartes :
//  - une tour est prise à la CINQUIÈME victoire d'une même guilde sur elle depuis
//    qu'elle a changé de mains (120 prises sur 123, à la seconde ; deux se sont faites
//    sans combat, et une compte un combat dont la tour n'est pas connue) ;
//  - le défenseur d'un combat est de la guilde qui tient la tour : un combat contre
//    une autre guilde dit une prise qu'on n'a pas vue ;
//  - les points par minute suivent les tours RELIÉES au QG par des tours de la guilde
//    (`POINTS_PAR_MINUTE`, sans exception sur les cartes relevées) ;
//  - une attaque gagnée rapporte 15 points à l'attaquant, une perdue 5 au défenseur.
//
//
// ⚠️ Une tour laissée SANS DÉFENSE se prend sans combat, à la fin de sa protection (les
// trois relevées : 10, 16 et 42 s après). Une prise sans combat qu'aucune protection
// n'explique est posée au combat, à la carte ou à la fin qui la montre.

import { historiqueVide, INCONNU, PROTECTION_DE_LA_CARTE, type EtatDirect, type EtatTour, type HistoriqueSiege, type PointScore, type VueTours } from './siegeDirect';
import { aUneCarte, etatA, secondesHorsPause, type SiegeAvecCarte } from './siegeEnDirect';
import { cheminsDesTours, type NumeroTour } from './siegeCarte';
import { BASES_PAR_GUILDE, carteDuSiege, couleurDePosition, maPosition, tourDeBase, type AttaqueSiege, type CarteSiege, type DefenseSiege, type SiegeReleve } from './siegeStatistiques';

// Ce qu'une reconstitution ne sait pas, à dire.
export interface Reconstitution {
  // Tout le siège, ou seulement des moments de celui-ci.
  entiere: boolean;
  // Aucun combat à la tour connue : le journal, sans carte.
  sansCarte: boolean;
  // Les combats qui manquent, ou dont la tour n'est pas connue.
  sansTour: number;
}
export type SiegeMontrable = SiegeAvecCarte & { reconstitution: Reconstitution | null };

export const VICTOIRES_POUR_PRENDRE = 5;
const DEFENSES_PAR_TOUR = 5;
const TOLERANCE = 0.02;
const POINTS_ATTAQUE = 15;
const POINTS_DEFENSE = 5;
const SCORE_MAX = 20000;
// SUPPOSÉ : la pause d'un siège de saison dont on n'a pas la carte, douze heures comme
// sur le siège relevé.
const PAUSE_SAISON = 12 * 3600;

export function pointsParMinute(carte: CarteSiege, reliees: number): number {
  if (carte === 'tournoi') return 2 * reliees + (reliees >= 13 ? 20 : 0);
  return reliees + (reliees >= 14 ? 10 : reliees === 13 ? 5 : 0);
}

// Les tours 4★ ont le même rang dans chaque territoire, sur les deux cartes.
const RANGS_4 = new Set([2, 8, 12]);
const typeDeBase = (base: number) => {
  const rang = (base - 1) % BASES_PAR_GUILDE;
  return rang === 0 ? 1 : RANGS_4.has(rang) ? 3 : 2;
};

// Les tours voisines de chaque base.
function voisinesDe(carte: CarteSiege, mienne: number | null, bases: readonly number[]): Map<number, number[]> {
  const cle = (couleur: string, numero: NumeroTour) => `${couleur}/${numero}`;
  const parTour = new Map<string, number>();
  for (const base of bases) {
    const tour = tourDeBase(base, carte, mienne);
    const couleur = tour && couleurDePosition(tour.position, mienne, carte);
    if (tour && couleur && tour.numero !== null) parTour.set(cle(couleur, tour.numero), base);
  }
  const voisines = new Map<number, number[]>(bases.map((b) => [b, []]));
  for (const [x, y] of cheminsDesTours(carte)) {
    const a = parTour.get(cle(x.couleur, x.numero));
    const b = parTour.get(cle(y.couleur, y.numero));
    if (a === undefined || b === undefined) continue;
    voisines.get(a)!.push(b);
    voisines.get(b)!.push(a);
  }
  return voisines;
}

// Les tours d'une guilde reliées à son QG par les siennes, sans le QG.
export function toursReliees(tenues: ReadonlyMap<number, number>, voisines: ReadonlyMap<number, number[]>, guilde: number): number {
  const vues = new Set<number>();
  const aVoir = [...tenues].flatMap(([base, g]) => (g === guilde && typeDeBase(base) === 1 ? [base] : []));
  let n = 0;
  while (aVoir.length) {
    const base = aVoir.pop()!;
    if (vues.has(base)) continue;
    vues.add(base);
    if (typeDeBase(base) !== 1) n++;
    for (const v of voisines.get(base) ?? []) if (tenues.get(v) === guilde) aVoir.push(v);
  }
  return n;
}

const enCache = new WeakMap<SiegeReleve, SiegeMontrable | null>();
// Ce que l'onglet « Carte » montre d'un siège ; `null` : rien n'en a été relevé.
export function siegeMontrable(s: SiegeReleve): SiegeMontrable | null {
  if (!enCache.has(s)) enCache.set(s, reconstituer(s));
  return enCache.get(s)!;
}
// Le plus récent qu'on peut montrer.
export function dernierMontrable(sieges: readonly SiegeReleve[]): SiegeMontrable | null {
  for (const s of sieges) {
    const x = siegeMontrable(s);
    if (x) return x;
  }
  return null;
}

type Combat = AttaqueSiege & { base: number };
// Une tour tenue par une guilde, d'après les combats : ses défenses sont celles qu'on
// y a affrontées.
interface Tenure {
  etat: EtatTour;
  base: number;
  combats: Combat[];
}
// Une tour prise sans combat, à la fin de sa protection.
interface PriseSansCombat {
  t: number;
  base: number;
  guilde: number;
}
// Une prise sans combat change ce qui la suit : le siège se déroule à nouveau avec elle.
const PASSES = 4;

function reconstituer(s: SiegeReleve, sansCombat: readonly PriseSansCombat[] = [], passe = 1): SiegeMontrable | null {
  const suivi = aUneCarte(s) ? s : null;
  const tel: SiegeMontrable | null = suivi && { ...suivi, reconstitution: null };
  const combats = s.attaques.filter((x): x is Combat => x.base !== null).sort((x, y) => x.t - y.t);
  const heures = s.attaques.map((x) => x.t);
  if (!heures.length) return tel;
  const dernier = Math.max(...heures);
  const debut = s.debut ?? Math.min(...heures);
  // Sans heure de fin connue, le siège se montre jusqu'à son dernier combat.
  const fin = suivi ? s.fin : Math.max(s.fin ?? dernier, dernier);
  // Quand la carte a été suivie.
  const lues = suivi ? suivi.historique.lues : [];
  const vu = (t: number) => lues.some(([de, a]) => t >= de && t <= a);
  const carte = carteDuSiege(s);
  const parPosition = new Map(s.guildes.map((g) => [g.position, g.id]));
  const places = carte !== null && s.guildes.every((_, i) => parPosition.has(i + 1));
  const aCombler = combats.filter((x) => !vu(x.t));
  // Les attaques que le jeu compte, et dont rien n'est relevé. Il compte aussi celles qui
  // n'ont pas fini (deux sur 441, trois sur 548).
  const comptees = suivi ? 0 : s.guildes.reduce((n, g) => n + (g.attaques ?? 0), 0);
  const manquants = comptees - s.attaques.length;
  const sansTour = s.attaques.filter((x) => x.base === null && !vu(x.t)).length + (manquants > comptees * TOLERANCE ? manquants : 0);

  if (carte === null || !places || !aCombler.length) {
    if (tel) return tel;
    if (!s.guildes.length) return null;
    const direct: EtatDirect = { t: fin ?? dernier, scoreMax: null, pause: null, guildes: [], tours: [], combats: [], marques: [] };
    return { ...s, debut, fin, direct, historique: historiqueVide(), reconstitution: { entiere: true, sansCarte: true, sansTour } };
  }

  const h = s.historique ?? historiqueVide();
  const mienne = maPosition(s);
  const maGuilde = s.guildes.find((g) => g.mienne)?.id ?? null;
  const bases = Array.from({ length: BASES_PAR_GUILDE * s.guildes.length }, (_, i) => i + 1);
  const voisines = voisinesDe(carte, mienne, bases);
  const pause = s.direct?.pause ?? (s.sources.carte ? null : pauseDapresLesCombats(carte, heures));
  const scoreMax = s.direct?.scoreMax ?? SCORE_MAX;
  const protection = PROTECTION_DE_LA_CARTE[carte];

  // ── Le déroulé : les cartes vues, et les combats ──
  const tenues = new Map(bases.map((b) => [b, parPosition.get(Math.floor((b - 1) / BASES_PAR_GUILDE) + 1)!]));
  const victoires = new Map<number, Map<number, number>>();
  const jamais = new Set(bases.filter((b) => tenues.get(b) === maGuilde));
  const etats = new Map<number, EtatTour[]>(bases.map((b) => [b, []]));
  const courante = new Map<number, Tenure>();
  const tenures: Tenure[] = [];
  const prises: HistoriqueSiege['prises'] = [];
  const abattues = [...h.abattues];
  const points = new Map<number, PointScore[]>(s.guildes.map((g) => [g.id, []]));
  const vues: VueTours[] = [];

  const ouvrirTenure = (t: number, base: number, guilde: number, ouvre: number) => {
    const tenure: Tenure = { base, combats: [], etat: { t, guilde, ouvre, decks: [] } };
    etats.get(base)!.push(tenure.etat);
    tenures.push(tenure);
    courante.set(base, tenure);
  };
  // Une heure où la carte n'est pas vue : les scores et les tours atteignables suivent.
  const noterScores = (t: number, gains: ReadonlyMap<number, number>) => {
    for (const { id } of s.guildes) {
      const suite = points.get(id)!;
      const avant = suite[suite.length - 1];
      const acquis = avant ? avant.score + (avant.parMinute * secondesHorsPause(avant.a, t, pause)) / 60 : 0;
      const parMinute = pointsParMinute(carte, toursReliees(tenues, voisines, id));
      if (avant && !gains.get(id) && avant.parMinute === parMinute) continue;
      suite.push({ t, score: Math.min(scoreMax, acquis + (gains.get(id) ?? 0)), parMinute, a: t });
    }
  };
  const noterVue = (t: number) =>
    vues.push({
      t,
      atteignables: bases.filter((b) => tenues.get(b) !== maGuilde && typeDeBase(b) !== 1 && voisines.get(b)!.some((v) => jamais.has(v))),
      reperes: vues[vues.length - 1]?.reperes ?? [],
    });
  const trouvees: PriseSansCombat[] = [];
  // La guilde qui tient une tour n'est pas celle qu'on croyait.
  const constater = (t: number, base: number, guilde: number) => {
    const tenure = courante.get(base);
    const suite = etats.get(base)!;
    const etat = suite[suite.length - 1];
    if (etat && etat.ouvre > etat.t && etat.ouvre < t && !vu(etat.ouvre) && !tenure?.combats.length) trouvees.push({ t: etat.ouvre, base, guilde });
  };
  const prendre = (t: number, base: number, guilde: number, heure = t) => {
    prises.push({ t: heure, base, guilde, de: tenues.get(base)! });
    tenues.set(base, guilde);
    victoires.delete(base);
    if (guilde === maGuilde) jamais.add(base);
  };

  // Une carte vue reprend la main : l'état de chaque tour, les scores, la vue.
  type Evenement = { t: number; rang: number; faire: () => void };
  const deroule: Evenement[] = [];
  const poserEtat = (base: number, e: EtatTour, t: number) => {
    courante.delete(base);
    if (tenues.get(base) !== e.guilde && e.guilde) {
      const exacte = h.prises.find((p) => p.base === base && p.guilde === e.guilde && p.t <= e.t && e.t - p.t < 600 && vu(p.t));
      if (!exacte && lues.some(([de]) => de === t)) constater(t, base, e.guilde);
      prendre(t, base, e.guilde, exacte?.t ?? t);
    }
    etats.get(base)!.push({ ...e, t });
  };
  for (const [de, a] of lues) {
    for (const x of h.tours) {
      const enVigueur = x.etats.filter((e) => e.t <= de).pop();
      if (enVigueur) deroule.push({ t: de, rang: 0, faire: () => poserEtat(x.base, enVigueur, de) });
      for (const e of x.etats) if (e.t > de && e.t <= a) deroule.push({ t: e.t, rang: 0, faire: () => poserEtat(x.base, e, e.t) });
    }
    for (const x of h.scores) {
      const enVigueur = x.points.filter((p) => p.t <= de).pop();
      for (const p of x.points)
        if (p === enVigueur || (p.t > de && p.t <= a))
          deroule.push({ t: Math.max(de, p.t), rang: 0, faire: () => points.get(x.guilde)?.push({ ...p, t: Math.max(de, p.t) }) });
    }
    const vueEnVigueur = h.vues.filter((v) => v.t <= de).pop();
    for (const v of h.vues)
      if (v === vueEnVigueur || (v.t > de && v.t <= a)) deroule.push({ t: Math.max(de, v.t), rang: 0, faire: () => vues.push({ ...v, t: Math.max(de, v.t) }) });
  }
  for (const x of combats)
    deroule.push({
      t: x.t,
      rang: 1,
      faire: () => {
        const cachee = !vu(x.t);
        if (cachee && tenues.get(x.base) !== x.guildeDefense && x.guildeDefense !== INCONNU && typeDeBase(x.base) !== 1) {
          constater(x.t, x.base, x.guildeDefense);
          prendre(x.t, x.base, x.guildeDefense);
          ouvrirTenure(x.t, x.base, x.guildeDefense, x.t);
          noterVue(x.t);
        }
        const tenure = courante.get(x.base);
        if (tenure) tenure.combats.push(x);
        else if (cachee && x.victoire) abattre(x);
        const deLaTour = victoires.get(x.base) ?? new Map<number, number>();
        victoires.set(x.base, deLaTour);
        if (x.victoire) deLaTour.set(x.guildeAttaquante, (deLaTour.get(x.guildeAttaquante) ?? 0) + 1);
        if (!cachee) return;
        if (x.victoire && x.guildeAttaquante !== INCONNU && deLaTour.get(x.guildeAttaquante) === VICTOIRES_POUR_PRENDRE) {
          prendre(x.t, x.base, x.guildeAttaquante);
          ouvrirTenure(x.t, x.base, x.guildeAttaquante, x.t + protection);
          noterVue(x.t);
        }
        noterScores(
          x.t,
          new Map(x.victoire === true ? [[x.guildeAttaquante, POINTS_ATTAQUE]] : x.victoire === false ? [[x.guildeDefense, POINTS_DEFENSE]] : [])
        );
      },
    });
  for (const p of sansCombat)
    deroule.push({
      t: p.t,
      rang: 0,
      faire: () => {
        if (tenues.get(p.base) === p.guilde) return;
        prendre(p.t, p.base, p.guilde);
        ouvrirTenure(p.t, p.base, p.guilde, p.t + protection);
        noterVue(p.t);
        noterScores(p.t, new Map());
      },
    });
  // Un combat dont on ne connaît pas la tour rapporte ses points quand même.
  for (const x of s.attaques)
    if (x.base === null && !vu(x.t) && x.victoire !== null)
      deroule.push({ t: x.t, rang: 1, faire: () => noterScores(x.t, new Map([x.victoire ? [x.guildeAttaquante, POINTS_ATTAQUE] : [x.guildeDefense, POINTS_DEFENSE]])) });

  // Sur une tour dont la carte a donné les défenses : celle du défenseur est abattue.
  const connues = new Map(s.defenses.map((d) => [d.deck, d]));
  const abattre = (x: Combat) => {
    const suite = etats.get(x.base)!;
    const deck = suite[suite.length - 1]?.decks.find((k) => {
      const d = connues.get(k);
      if (d?.joueur !== x.defenseur) return false;
      return !d.monstres || !x.monstres?.defense.length || memeEquipe(d.monstres, x.monstres.defense);
    });
    if (deck !== undefined && !abattues.some((a) => a.deck === deck && a.base === x.base && Math.abs(a.t - x.t) <= 1))
      abattues.push({ deck, base: x.base, attaquant: x.attaquant, t: x.t });
  };

  if (!vu(debut)) {
    for (const base of bases) ouvrirTenure(debut, base, tenues.get(base)!, debut);
    noterScores(debut, new Map());
    noterVue(debut);
  }
  deroule.sort((x, y) => x.t - y.t || x.rang - y.rang);
  for (const e of deroule) e.faire();

  // La carte d'après la fin ne raconte pas le siège : elle en dit l'issue.
  const bout = suivi ? Math.max(suivi.direct.t, dernier) : fin!;
  if (!suivi) {
    for (const x of h.tours) {
      const e = x.etats[x.etats.length - 1];
      if (!e?.guilde || e.t < bout || tenues.get(x.base) === e.guilde) continue;
      constater(bout, x.base, e.guilde);
      prendre(bout, x.base, e.guilde);
      ouvrirTenure(bout, x.base, e.guilde, bout);
    }
    if (s.fin !== null && s.vu !== null && s.vu >= s.fin)
      for (const g of s.guildes) if (g.score !== null) points.get(g.id)!.push({ t: bout, score: g.score, parMinute: 0, a: bout });
  }

  if (trouvees.length && passe < PASSES) return reconstituer(s, [...sansCombat, ...trouvees], passe + 1);

  // ── Les défenses des tours non vues : celles qu'on y a affrontées ──
  const defenses: DefenseSiege[] = [...s.defenses];
  let deck = 0;
  for (const tenure of tenures) {
    const parEquipe = new Map<string, number>();
    for (const x of tenure.combats) {
      const equipe = x.monstres?.defense.length ? x.monstres.defense : null;
      const cle = `${x.defenseur}/${equipe ? [equipe[0], ...equipe.slice(1).sort((a, b) => a - b)].join(',') : ''}`;
      let id = parEquipe.get(cle);
      if (id === undefined) {
        parEquipe.set(cle, (id = --deck));
        defenses.push({ deck: id, joueur: x.defenseur, guilde: x.guildeDefense, bases: [x.base], victoires: 0, nuls: 0, defaites: 0, monstres: equipe });
        tenure.etat.decks.push(id);
      }
      if (x.victoire) abattues.push({ deck: id, base: x.base, attaquant: x.attaquant, t: x.t });
    }
    // Au début du siège, chaque tour a cinq défenses ; prise, au moins une affrontée en
    // dit autant.
    const posees = typeDeBase(tenure.base) !== 1 && (tenure.etat.t === debut || parEquipe.size > 0);
    while (posees && tenure.etat.decks.length < DEFENSES_PAR_TOUR) tenure.etat.decks.push(--deck);
  }

  const historique: HistoriqueSiege = {
    ...h,
    scores: [...points].map(([guilde, p]) => ({ guilde, points: p.sort((x, y) => x.t - y.t) })),
    tours: bases.map((base) => ({ base, type: h.tours.find((x) => x.base === base)?.type ?? typeDeBase(base), etats: etats.get(base)! })),
    abattues,
    prises: prises.sort((x, y) => x.t - y.t),
    vues,
    ...(suivi ? {} : { enCours: [], marques: [] }),
  };
  const base: SiegeAvecCarte = {
    ...s,
    debut,
    fin,
    defenses,
    historique,
    direct: suivi?.direct ?? { t: bout, scoreMax, pause, guildes: [], tours: [], combats: [], marques: [] },
  };
  // Au bout, la dernière carte ; ou ce que les combats disent depuis elle.
  if (!suivi || dernier > suivi.direct.t) {
    const cadre = { ...base, direct: { ...base.direct, t: Infinity } };
    base.direct = { ...etatA(cadre, bout), t: bout };
  }
  return { ...base, reconstitution: { entiere: !suivi, sansCarte: false, sansTour } };
}

const memeEquipe = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x) => b.includes(x));

// La pause, quand aucune carte ne la dit : le seul silence assez long d'un siège de
// saison la contient.
function pauseDapresLesCombats(carte: CarteSiege, heures: readonly number[]): EtatDirect['pause'] {
  if (carte !== 'saison') return null;
  const rangees = [...heures].sort((a, b) => a - b);
  for (let i = 1; i < rangees.length; i++) if (rangees[i] - rangees[i - 1] >= PAUSE_SAISON) return { debut: rangees[i - 1], fin: rangees[i - 1] + PAUSE_SAISON };
  return null;
}
