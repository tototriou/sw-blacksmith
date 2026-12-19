// Garder les meilleurs au-delà du plafond (`SelectionDesMeilleurs`,
// docs/04-decisions/adr/plafond-de-builds.md), à trois étages : la sélection
// seule contre un tri complet stable (la référence) ; le classeur de l'écran
// qui sélectionne contre un classeur nourri des seuls meilleurs ; le chemin du
// CLI contre la même recherche sans plafond.
import { SelectionDesMeilleurs, type NoterSelection } from '../src/lib/selectionMeilleurs';
import { LIGNES_PAR_BLOC, ajouterObjetCandidat, candidatDuBloc, creerColonnesCandidats, extraireBlocs, type BlocCandidats, type GabaritCandidat } from '../src/lib/candidatsCompacts';
import { CorpsClassement, noteDuLancement, reprendreSurMemoire, type InstantaneClassement } from '../src/lib/classementCompact';
import { MAX_COLLECTED, prepareSearch, type BuildCandidate } from '../src/lib/runeBuildOptim';
import { computeStats } from '../src/lib/stats';
import { runSearchToCompletion } from '../scripts/lib/runSearch';
import { configDuProfil, trouverProfil } from '../scripts/lib/diagnosticProfils';
import { resoudreConfig } from '../scripts/lib/diagnosticConfig';
import { mulberry32 } from '../scripts/lib/randomPool';
import { demandeClassementTest } from './classement-fixture';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AvisRechercheTronquee from '../src/components/outils/optimizer/AvisRechercheTronquee';
import type { BilanRecherche } from '../src/hooks/useBuildOptimSearch';
import { egal, ok, titre } from './outils';

const BASE = { hp: 10000, atk: 700, def: 600, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 };
const GABARITS: GabaritCandidat[] = computeStats({ base: BASE, runes: [], artifacts: [] }).map(({ key, label, base, suffix }) => ({ key, label, base, suffix }));
const BILAN = (n: number) => ({ explored: n, truncated: false, nearMissByCondition: [], globalNearMiss: null });

/**
 * `n` lignes en blocs de tailles tirées dans `tailles` (le dernier coupé),
 * colonnes à la longueur exacte, comme la collecte. La ligne d'ordinal `o`
 * porte la rune `1 + 6·o` : `ordinal` la retrouve. Efficience entière de 0 à
 * 19, pour des égalités.
 */
export function fluxDeLignes(n: number, alea: () => number, tailles: number[]): BlocCandidats[] {
  const blocs: BlocCandidats[] = [];
  for (let debut = 0; debut < n;) {
    const longueur = Math.min(n - debut, tailles[Math.floor(alea() * tailles.length)]);
    blocs.push({ schema: 1, debut, longueur, gabarits: GABARITS,
      ids: Array.from({ length: 6 }, (_, j) => Float64Array.from({ length: longueur }, (_, i) => 1 + (debut + i) * 6 + j)),
      totaux: Array.from({ length: 8 }, (_, j) => Float64Array.from({ length: longueur }, () => GABARITS[j].base + Math.floor(alea() * 1000))),
      efficience: Float64Array.from({ length: longueur }, () => Math.floor(alea() * 20)) });
    debut += longueur;
  }
  return blocs;
}
const ordinal = (c: BuildCandidate) => (c.runeIds[0] - 1) / 6;
const cle = (c: BuildCandidate) => c.runeIds.join(',');

/** La référence : les `k` premiers par (note décroissante, arrivée), rendus dans l'ordre d'arrivée ; sans note ou NaN = −∞. */
function reference(notes: readonly (number | null)[], k: number): number[] {
  const rang = (v: number | null) => (v === null || Number.isNaN(v) ? -Infinity : v);
  const ordre = notes.map((_, i) => i).sort((a, b) => {
    const ra = rang(notes[a]), rb = rang(notes[b]);
    return ra === rb ? a - b : rb > ra ? 1 : -1;
  });
  return ordre.slice(0, k).sort((a, b) => a - b);
}

function colonnesDe(blocs: readonly BlocCandidats[]): number[][] {
  return blocs.flatMap((b) => [...b.ids, ...b.totaux, b.efficience].map((c) => Array.from(c)));
}

function leve(f: () => void): boolean {
  try { f(); return false; } catch { return true; }
}

export function testSelectionMeilleursDifferentiel() {
  titre('Sélection des meilleurs — contre un tri complet stable : égalités, notes absentes, plafond, lot et blocs variés');
  const PLAFONDS = [1, 2, 7, 64, 500, 5000];
  const LOTS = [1, 3, 0];
  const TAILLES = [[1], [1, 2, 3], [50, 700], [LIGNES_PAR_BLOC]];
  let cas = 0, divergences = 0, entrees = 0, bornes = 0, notations = 0, contigus = 0, reductions = 0, seuilsJustes = 0, seuilsMontes = 0;
  const premieres: string[] = [];
  const rang = (v: number | null) => (v === null || Number.isNaN(v) ? -Infinity : v);
  for (let graine = 1; graine <= 60; graine++) {
    const alea = mulberry32(graine);
    const n = graine % 10 === 0 ? 0 : Math.floor(alea() * 3000);
    const plafond = PLAFONDS[graine % PLAFONDS.length];
    const lot = LOTS[Math.floor(graine / PLAFONDS.length) % LOTS.length];
    const tailles = TAILLES[graine % TAILLES.length];
    // Quelques valeurs seulement : beaucoup d'égalités, au seuil compris.
    const valeurs = 1 + Math.floor(alea() * 12);
    const notes: (number | null)[] = Array.from({ length: n }, () => {
      const t = alea();
      return t < 0.04 ? null : t < 0.08 ? NaN : Math.floor(alea() * valeurs) - 3;
    });
    const blocs = fluxDeLignes(n, alea, tailles);
    const avant = colonnesDe(blocs);
    let appels = 0;
    const noter: NoterSelection = (c) => { appels++; return notes[ordinal(c)]; };
    const s = lot ? new SelectionDesMeilleurs(plafond, noter, lot) : new SelectionDesMeilleurs(plafond, noter);
    let borne = true, generation = 0, seuil = -Infinity, seuilJuste = s.seuilDEntree === -Infinity;
    for (const b of blocs) {
      s.recevoir([b]);
      if (s.longueur >= plafond + s.lot) borne = false;
      if (s.generation < generation) borne = false;
      // Le seuil d'entrée ne bouge qu'à une réduction : il vaut alors la note du dernier des `plafond` meilleurs reçus.
      if (s.generation !== generation) {
        const recues = notes.slice(0, s.trouves).map(rang).sort((x, y) => y - x);
        if (s.seuilDEntree !== recues[plafond - 1] || s.seuilDEntree < seuil) seuilJuste = false;
        if (s.seuilDEntree > seuil) seuilsMontes++;
      } else if (s.seuilDEntree !== seuil) seuilJuste = false;
      seuil = s.seuilDEntree;
      generation = s.generation;
    }
    if (seuilJuste) seuilsJustes++;
    const attendus = reference(notes, plafond);
    let obtenus: number[];
    if (graine % 2) {
      s.scellerColonnes(n);
      obtenus = Array.from({ length: s.longueur }, (_, i) => ordinal(s.lire(i)));
      let suivant = 0;
      for (const b of s.blocsRecus) { if (b.debut !== suivant) suivant = -1; else suivant += b.longueur; }
      if (suivant === s.longueur) contigus++;
    } else {
      obtenus = s.sceller(n).map(ordinal);
      contigus++;
    }
    cas++;
    if (JSON.stringify(obtenus) !== JSON.stringify(attendus)) {
      divergences++;
      if (premieres.length < 3) premieres.push(`graine ${graine} (n ${n}, plafond ${plafond}, lot ${s.lot}) : ${obtenus.length} gardés, ${attendus.length} attendus`);
    }
    if (JSON.stringify(colonnesDe(blocs)) === JSON.stringify(avant)) entrees++;
    if (borne) bornes++;
    if (appels === n) notations++;
    if (s.trouves === n && s.generation > 0) reductions++;
  }
  egal(divergences, 0, `${cas} flux : exactement les plafond premiers par (note, arrivée), dans l'ordre d'arrivée${premieres.length ? ` — ${premieres.join(' ; ')}` : ''}`);
  egal(entrees, cas, 'les blocs reçus ne sont jamais réécrits');
  egal(bornes, cas, 'après chaque bloc : moins de plafond + lot lignes gardées, générations croissantes');
  egal(notations, cas, 'une note par ligne reçue, une seule');
  egal(contigus, cas, 'les blocs gardés se suivent sans trou, comme le magasin les lit');
  ok(reductions > cas / 3, `des réductions ont eu lieu (${reductions} flux sur ${cas})`);
  egal(seuilsJustes, cas, 'le seuil d’entrée : sans valeur avant la première réduction, puis la note du dernier des plafond meilleurs reçus, jamais en baisse');
  ok(seuilsMontes > cas, `le seuil d’entrée est monté ${seuilsMontes} fois`);

  titre('Sélection des meilleurs — refus');
  ok(leve(() => new SelectionDesMeilleurs(0, () => 0)) && leve(() => new SelectionDesMeilleurs(5, () => 0, 0)), 'plafond ou lot nul refusé');
  const alea = mulberry32(3), blocs = fluxDeLignes(30, alea, [10]);
  const s = new SelectionDesMeilleurs(5, () => 1);
  ok(leve(() => s.recevoir([blocs[1]])), 'un bloc qui ne suit pas le dernier reçu est refusé');
  s.recevoir([blocs[0]]);
  ok(leve(() => s.scellerColonnes(20)), 'un scellé qui ne compte pas tout le reçu est refusé');
  s.scellerColonnes(10);
  ok(leve(() => s.recevoir([blocs[1]])) && leve(() => s.scellerColonnes(10)), 'rien après le scellé');
}

function nouveauCorps(publier: (p: InstantaneClassement) => void = () => {}) {
  return new CorpsClassement({ publier, resoudre: () => { throw new Error('Résolution distante sur le classement local'); },
    incident: (r) => { throw new Error(r); } }, false, 'directe');
}
function finir(corps: CorpsClassement) {
  let tours = 0;
  do { corps.pomper(0); tours++; } while (corps.travailEnRepli && tours < 100_000);
  corps.publier(1e9, true);
}
/** L'instantané sans ce qui dépend du chemin (versions) ni de la sélection elle-même. */
function sansChemin(p: InstantaneClassement | null) {
  if (!p) return null;
  const { versions: _versions, depassement: _depassement, ...reste } = p;
  return reste;
}

export function testSelectionMeilleursClasseur() {
  titre('Sélection des meilleurs — le classeur qui sélectionne publie ce que publie un classeur nourri des seuls meilleurs');
  // Vitesse : des notes variées (la VIT de la fiche), là où l'efficience de ce flux sans runes vaut partout zéro.
  for (const [nom, optimiser, objective] of [['efficience', false, 'efficience'], ['efficience, file vers K', true, 'efficience'], ['vitesse', false, 'vitesse']] as const) {
    const { photo, vue } = demandeClassementTest({ objective }, optimiser, false);
    const n = 12_000, plafond = 1000;
    const blocs = fluxDeLignes(n, mulberry32(99), [300, 700, 1500]);
    const noter = noteDuLancement(photo);
    const notes = blocs.flatMap((b) => Array.from({ length: b.longueur }, (_, i) => noter(candidatDuBloc(b, i))));
    const gardes = reference(notes, plafond);

    // Le classeur qui sélectionne, publié et travaillé en cours de collecte.
    let derniere: InstantaneClassement | null = null;
    const pendant: InstantaneClassement[] = [];
    const a = nouveauCorps((p) => { derniere = p; });
    a.ouvrir(photo, 1, vue, 1);
    const sansSelection = a.seuilDeLaSelection;
    a.selectionner(1, plafond);
    let recus = 0, seuil = a.seuilDeLaSelection, seuilJuste = sansSelection === -Infinity && seuil === -Infinity, montees = 0;
    blocs.forEach((b, i) => {
      a.ajouter(1, i, b); recus += b.longueur;
      // Le seuil que le Worker renvoie à la recherche : quand il monte, c'est la note du dernier des `plafond` meilleurs reçus.
      const nouveau = a.seuilDeLaSelection;
      if (nouveau !== seuil) {
        montees++;
        const recues = notes.slice(0, recus).map((v) => v ?? -Infinity).sort((x, y) => y - x);
        if (nouveau < seuil || nouveau !== recues[plafond - 1]) seuilJuste = false;
        seuil = nouveau;
      }
      if (i === 1) a.activer(1);
      a.pomper(0); a.publier(1e6 + i, true);
      if (derniere) pendant.push(derniere);
    });
    ok(seuilJuste && montees >= (objective === 'vitesse' ? 3 : 1),
      `${nom} : le seuil de la sélection, absent avant le plafond, monte ${montees} fois sur la note du dernier build gardé`);
    a.sceller(1, n, blocs.length - 1, BILAN(n));
    finir(a);
    const publieA = derniere as InstantaneClassement | null;

    // Le classeur ordinaire, nourri des seuls meilleurs, dans leur ordre d'arrivée.
    derniere = null;
    const b = nouveauCorps((p) => { derniere = p; });
    b.ouvrir(photo, 1, vue, 1);
    const tous = blocs.flatMap((x) => Array.from({ length: x.longueur }, (_, i) => candidatDuBloc(x, i)));
    const colonnes = creerColonnesCandidats(); gardes.forEach((o) => ajouterObjetCandidat(colonnes, tous[o]));
    const lots = extraireBlocs(colonnes); lots.forEach((x, i) => b.ajouter(1, i, x));
    b.sceller(1, plafond, lots.length - 1, BILAN(n));
    finir(b);
    const publieB = derniere as InstantaneClassement | null;

    ok(publieA !== null && JSON.stringify(sansChemin(publieA)) === JSON.stringify(sansChemin(publieB)),
      `${nom} : même instantané (comptes, filtre, page, bilan) que le classeur nourri des ${plafond} meilleurs`);
    ok(JSON.stringify(a.projection().affichees.map(cle)) === JSON.stringify(b.projection().affichees.map(cle))
      && JSON.stringify(a.projection().candidats.map(cle)) === JSON.stringify(gardes.map((o) => cle(tous[o]))),
      `${nom} : mêmes builds gardés, dans le même ordre, et même classement entier`);
    egal(publieA?.depassement, { plafond, trouves: n }, `${nom} : « plafond dépassé » publié, ${plafond} gardés sur ${n} trouvés`);
    egal([publieA?.comptes.recus, publieA?.filtre.comptes.trouvesMoteur], [plafond, plafond], `${nom} : la page ne compte que les builds gardés`);
    egal(publieB?.depassement, null, `${nom} : sans sélection, aucun dépassement`);
    if (!optimiser) {
      const avis = (result: BilanRecherche | null) => renderToStaticMarkup(createElement(AvisRechercheTronquee, { result, stoppedManually: true, depassement: publieA?.depassement }));
      const seul = avis(null), arretee = avis({ ...BILAN(n), truncated: true, nombre: plafond });
      // Le nombre de builds trouvés n'est plus annoncé : sous le seuil renvoyé à l'appariement, il ne compte que ce qui est transmis.
      ok(seul.includes('data-plafond-depasse') && /Plafond dépassé : seuls les 1.000 meilleurs builds selon l.+objectif sont gardés/.test(seul) && !/trouvés/.test(seul) && !seul.includes('Recherche arrêtée'),
        `l’écran annonce le plafond dépassé, seul quand la recherche est allée au bout (${seul})`);
      ok(arretee.includes('data-plafond-depasse') && arretee.includes('Recherche arrêtée'), 'arrêtée en route : les deux avis, chacun vrai');
    }
    const enCours = pendant.filter((p) => p.depassement !== null);
    ok(enCours.length > 3 && enCours.every((p) => p.depassement!.plafond === plafond && p.depassement!.trouves <= recus && p.comptes.recus <= plafond + Math.ceil(plafond / 8)),
      `${nom} : le dépassement se publie pendant la collecte, la page jamais au-delà de plafond + lot (${enCours.length} publications)`);
  }

  titre('Sélection des meilleurs — ordre des messages et arrêt sur la mémoire');
  const { photo, vue } = demandeClassementTest({}, false, false);
  const blocs = fluxDeLignes(5000, mulberry32(7), [500]);
  const tard = nouveauCorps();
  tard.ouvrir(photo, 1, vue, 1);
  tard.ajouter(1, 0, blocs[0]);
  ok(leve(() => tard.selectionner(1, 100)), 'la sélection posée après le premier bloc est refusée');
  let derniere: InstantaneClassement | null = null;
  const autre = nouveauCorps((p) => { derniere = p; });
  autre.ouvrir(photo, 2, vue, 2);
  autre.selectionner(1, 100);
  blocs.forEach((b, i) => autre.ajouter(2, i, b));
  autre.sceller(2, 5000, blocs.length - 1, BILAN(5000));
  finir(autre);
  egal([(derniere as InstantaneClassement | null)?.depassement, (derniere as InstantaneClassement | null)?.comptes.recus], [null, 5000],
    'la sélection d’une recherche précédente est ignorée : tout le flux est gardé');

  derniere = null;
  const arret = nouveauCorps((p) => { derniere = p; });
  arret.ouvrir(photo, 3, vue, 3);
  arret.selectionner(3, 1000);
  blocs.slice(0, 4).forEach((b, i) => arret.ajouter(3, i, b));
  arret.activer(3);
  egal(reprendreSurMemoire(arret, new RangeError('Array buffer allocation failed')), { collecteEnCours: true }, 'arrêt sur la mémoire pendant la collecte : la recherche doit être arrêtée');
  blocs.slice(4).forEach((b, i) => arret.ajouter(3, i + 4, b));
  arret.sceller(3, 5000, blocs.length - 1, BILAN(5000));
  finir(arret);
  const publie = derniere as InstantaneClassement | null;
  egal([publie?.arretMemoire?.trouves, publie?.depassement], [5000, null], 'après l’arrêt, tout le trouvé est compté, et seul l’avis de la mémoire le dit');
}

export async function testSelectionMeilleursCli() {
  titre('Sélection des meilleurs — le chemin du CLI : au-delà du plafond, les N meilleurs de la recherche entière');
  const { params } = resoudreConfig(configDuProfil(trouverProfil('complet-sensible')));
  const plafonds = [prepareSearch({ ...params, maxCollected: 5, auDelaDuPlafond: true }), prepareSearch({ ...params, maxCollected: 5 }),
    prepareSearch({ ...params, maxCollected: undefined })].map((p) => p?.maxCollected);
  ok(plafonds[0] === Infinity && plafonds[1] === 5 && plafonds[2] === MAX_COLLECTED,
    `moteur : le plafond n’arrête plus l’appariement quand le consommateur garde les meilleurs, et seulement alors (${plafonds.join(' / ')})`);
  const entiere = await runSearchToCompletion({ ...params, maxCollected: Infinity });
  const plafond = 2000;
  ok(!entiere.truncated && entiere.candidates.length > 5 * plafond, `recherche entière : complète, ${entiere.candidates.length} builds`);
  const noter = noteDuLancement(demandeClassementTest(params).photo);
  const coupee = await runSearchToCompletion({ ...params, maxCollected: plafond });
  ok(coupee.truncated && JSON.stringify(coupee.candidates.map(cle)) === JSON.stringify(entiere.candidates.slice(0, plafond).map(cle)),
    `sans sélection : arrêt au plafond, les ${plafond} premiers trouvés, comme avant`);
  const gardee = await runSearchToCompletion({ ...params, maxCollected: plafond, auDelaDuPlafond: true }, { noter });
  const attendus = reference(entiere.candidates.map(noter), plafond).map((i) => cle(entiere.candidates[i]));
  egal([gardee.truncated, gardee.trouves, gardee.explored, gardee.candidates.length], [false, entiere.candidates.length, entiere.explored, plafond],
    'au-delà du plafond : recherche complète, tout le trouvé compté, plafond builds gardés');
  ok(JSON.stringify(gardee.candidates.map(cle)) === JSON.stringify(attendus), `les ${plafond} gardés sont les meilleurs de la recherche entière selon l’objectif, dans l’ordre d’arrivée`);
  // Le seuil de la sélection renvoyé à l'appariement (seuilDeNote.ts) : mêmes builds, moins de builds transmis.
  const sousSeuil = await runSearchToCompletion({ ...params, maxCollected: plafond, auDelaDuPlafond: true }, { noter, noteDeLObjectif: true });
  ok(JSON.stringify(sousSeuil.candidates) === JSON.stringify(gardee.candidates),
    `seuil renvoyé à l’appariement : les ${plafond} mêmes builds gardés, dans le même ordre, mêmes stats`);
  egal([sousSeuil.truncated, sousSeuil.explored], [false, entiere.explored], 'seuil renvoyé à l’appariement : recherche complète, mêmes paires traitées');
  ok(sousSeuil.trouves !== undefined && sousSeuil.trouves >= plafond && sousSeuil.trouves < entiere.candidates.length,
    `seuil renvoyé à l’appariement : ${sousSeuil.trouves} builds transmis au lieu de ${entiere.candidates.length}`);
  let refus = false;
  try { await runSearchToCompletion({ ...params, auDelaDuPlafond: true }); } catch { refus = true; }
  ok(refus, 'au-delà du plafond sans note : refus, plutôt qu’une collecte sans borne');
}
