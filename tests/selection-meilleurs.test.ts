// Garder les meilleurs au-delà du plafond (`SelectionDesMeilleurs`,
// docs/04-decisions/adr/plafond-de-builds.md), à trois étages : la sélection
// seule contre un tri complet stable (la référence) ; le classeur de l'écran
// qui sélectionne contre un classeur nourri des seuls meilleurs ; le chemin du
// CLI contre la même recherche sans plafond.
import { SelectionDesMeilleurs, valeurDeRang, type NoterSelection } from '../src/lib/selectionMeilleurs';
import { LIGNES_PAR_BLOC, ajouterObjetCandidat, candidatDuBloc, creerColonnesCandidats, extraireBlocs, type BlocCandidats, type GabaritCandidat } from '../src/lib/candidatsCompacts';
import { CorpsClassement, colonneDuLancement, noteDuLancement, reprendreSurMemoire, type InstantaneClassement } from '../src/lib/classementCompact';
import { MAX_COLLECTED, prepareSearch, type BuildCandidate } from '../src/lib/runeBuildOptim';
import { triDesResultats } from '../src/lib/colonnesResultats';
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
export function reference(notes: readonly (number | null)[], k: number): number[] {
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
  let surPlace = 0, reductionsDesGrands = 0, colonnes = 0, notationsColonne = 0, colonnesIntactes = 0;
  const premieres: string[] = [];
  const rang = (v: number | null) => (v === null || Number.isNaN(v) ? -Infinity : v);
  // Les six derniers flux gardent plusieurs blocs : la réduction sur place y passe d'un bloc à l'autre, plafond au bord d'un bloc compris.
  const GRANDS = { plafonds: [LIGNES_PAR_BLOC, 9000, 2 * LIGNES_PAR_BLOC], lots: [1, 1000, 0], tailles: [[LIGNES_PAR_BLOC], [100, 3000], [LIGNES_PAR_BLOC, 1]] };
  for (let graine = 1; graine <= 66; graine++) {
    const alea = mulberry32(graine), grand = graine > 60;
    const n = grand ? 30_000 + Math.floor(alea() * 30_000) : graine % 10 === 0 ? 0 : Math.floor(alea() * 3000);
    const plafond = grand ? GRANDS.plafonds[graine % 3] : PLAFONDS[graine % PLAFONDS.length];
    const lot = grand ? GRANDS.lots[Math.floor(graine / 3) % 3] : LOTS[Math.floor(graine / PLAFONDS.length) % LOTS.length];
    const tailles = grand ? GRANDS.tailles[Math.floor(graine / 2) % 3] : TAILLES[graine % TAILLES.length];
    // Quelques valeurs seulement : beaucoup d'égalités, au seuil compris. Sur un grand flux, assez pour que le seuil monte longtemps.
    const valeurs = grand ? 3000 : 1 + Math.floor(alea() * 12);
    const notes: (number | null)[] = Array.from({ length: n }, (_, i) => {
      const t = alea();
      if (t < 0.04) return null;
      if (t < 0.08) return NaN;
      if (t < 0.1) return t < 0.09 ? Infinity : -Infinity;
      const v = Math.floor(alea() * valeurs) - 3;
      return v === 0 && i % 2 ? -0 : v;
    });
    const blocs = fluxDeLignes(n, alea, tailles);
    const avant = colonnesDe(blocs);
    let appels = 0;
    const noter: NoterSelection = (c) => { appels++; return notes[ordinal(c)]; };
    const s = lot ? new SelectionDesMeilleurs(plafond, noter, lot) : new SelectionDesMeilleurs(plafond, noter);
    // La même sélection, la note lue dans une colonne de chaque bloc ; un bloc sur cinq n'en a pas, et se note ligne à ligne.
    const notesDuBloc = new Map(blocs.map((b, rang) => [b, rang % 5 === 4 ? null : Float64Array.from({ length: b.longueur }, (_, i) => notes[b.debut + i] ?? NaN)]));
    const colonnesAvant = [...notesDuBloc.values()].map((c) => (c ? Array.from(c) : null));
    let appelsColonne = 0;
    const enColonne = new SelectionDesMeilleurs(plafond, (c) => { appelsColonne++; return notes[ordinal(c)]; }, lot || undefined, (b) => notesDuBloc.get(b) ?? null);
    let borne = true, generation = 0, seuil = -Infinity, seuilJuste = s.seuilDEntree === -Infinity, pareil = true;
    for (const b of blocs) {
      s.recevoir([b]); enColonne.recevoir([b]);
      if (enColonne.seuilDEntree !== s.seuilDEntree || enColonne.generation !== s.generation || enColonne.longueur !== s.longueur || enColonne.trouves !== s.trouves) pareil = false;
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
    if (s.generation > 1) surPlace++;
    if (grand) reductionsDesGrands += s.generation;
    // En colonne : mêmes lignes, mêmes stats ; `noter` ne sert qu'à vérifier le premier bloc qui a une colonne, et aux blocs qui n'en ont pas.
    let lues: BuildCandidate[];
    if (graine % 2) { enColonne.scellerColonnes(n); lues = Array.from({ length: enColonne.longueur }, (_, i) => enColonne.lire(i)); } else lues = enColonne.sceller(n);
    const tous = blocs.flatMap((b) => Array.from({ length: b.longueur }, (_, i) => candidatDuBloc(b, i)));
    if (pareil && JSON.stringify(lues) === JSON.stringify(attendus.map((o) => tous[o]))) colonnes++;
    const sansColonne = blocs.filter((b) => !notesDuBloc.get(b)), verifie = blocs.find((b) => notesDuBloc.get(b));
    if (appelsColonne === sansColonne.reduce((t, b) => t + b.longueur, 0) + (verifie?.longueur ?? 0)) notationsColonne++;
    if (JSON.stringify([...notesDuBloc.values()].map((c) => (c ? Array.from(c) : null))) === JSON.stringify(colonnesAvant)) colonnesIntactes++;
  }
  egal(divergences, 0, `${cas} flux : exactement les plafond premiers par (note, arrivée), dans l'ordre d'arrivée${premieres.length ? ` — ${premieres.join(' ; ')}` : ''}`);
  egal(entrees, cas, 'les blocs reçus ne sont jamais réécrits');
  egal(bornes, cas, 'après chaque bloc : moins de plafond + lot lignes gardées, générations croissantes');
  egal(notations, cas, 'sans colonne : une note par ligne reçue, une seule');
  egal(contigus, cas, 'les blocs gardés se suivent sans trou, comme le magasin les lit');
  ok(reductions > cas / 3, `des réductions ont eu lieu (${reductions} flux sur ${cas})`);
  ok(surPlace > cas / 4 && reductionsDesGrands > 60, `dont plusieurs de suite, la seconde sur place (${surPlace} flux), ${reductionsDesGrands} sur les six flux de plusieurs blocs`);
  egal(seuilsJustes, cas, 'le seuil d’entrée : sans valeur avant la première réduction, puis la note du dernier des plafond meilleurs reçus, jamais en baisse');
  ok(seuilsMontes > cas, `le seuil d’entrée est monté ${seuilsMontes} fois`);
  egal(colonnes, cas, 'note lue en colonne : mêmes lignes gardées avec les mêmes valeurs, même seuil, même génération et même compte après chaque bloc');
  egal(notationsColonne, cas, 'note lue en colonne : `noter` ne sert qu’à vérifier le premier bloc et à noter les blocs sans colonne');
  egal(colonnesIntactes, cas, 'les colonnes de notes ne sont jamais réécrites');

  titre('Sélection des meilleurs — une colonne qui ne dit pas la note est écartée');
  for (const [nom, fausser] of [['dès la première ligne', 0], ['à la dernière ligne du premier bloc', -1]] as const) {
    const alea = mulberry32(41), n = 2500, plafond = 300;
    const blocs = fluxDeLignes(n, alea, [200, 400]);
    const notes = Array.from({ length: n }, () => Math.floor(alea() * 50));
    let appels = 0;
    const fausse = new SelectionDesMeilleurs(plafond, (c) => { appels++; return notes[ordinal(c)]; }, undefined, (b) => {
      const colonne = Float64Array.from({ length: b.longueur }, (_, i) => notes[b.debut + i]);
      if (b.debut === 0) colonne[fausser < 0 ? b.longueur - 1 : fausser] += 1;
      // Au-delà du premier bloc, une colonne sans rapport : lue, elle changerait les builds gardés.
      else colonne.fill(0);
      return colonne;
    });
    fausse.recevoir(blocs);
    ok(JSON.stringify(fausse.sceller(n).map(ordinal)) === JSON.stringify(reference(notes, plafond)) && appels >= n,
      `écart ${nom} : tout le flux est noté par \`noter\` (${appels} notes pour ${n} lignes), mêmes builds gardés`);
  }

  titre('Sélection des meilleurs — la colonne `note` que portent les blocs');
  {
    const alea = mulberry32(57), n = 2500, blocs = fluxDeLignes(n, alea, [200, 400]);
    const notes = Array.from({ length: n }, () => Math.floor(alea() * 50));
    for (const b of blocs) b.note = Float64Array.from({ length: b.longueur }, (_, i) => notes[b.debut + i]);
    const avant = blocs.map((b) => Array.from(b.note!));
    // Sous le plafond, les blocs reçus sont gardés tels quels ; au-dessus, la sélection les recopie dans les siens.
    for (const plafond of [5000, 300]) {
      let appels = 0;
      const s = new SelectionDesMeilleurs(plafond, (c) => { appels++; return notes[ordinal(c)]; }, undefined, (b) => b.note ?? null);
      s.recevoir(blocs);
      s.scellerColonnes(n);
      const gardes = Array.from({ length: s.longueur }, (_, i) => ordinal(s.lire(i)));
      ok(JSON.stringify(gardes) === JSON.stringify(reference(notes, plafond)) && appels === blocs[0].longueur,
        `plafond ${plafond} : les builds gardés sont ceux de \`noter\`, qui n’a servi qu’à vérifier le premier bloc (${appels} notes pour ${n} lignes)`);
      ok(s.blocsRecus.every((b) => b.note === undefined) && s.notesGardees !== null && gardes.every((o, i) => s.notesGardees![i] === notes[o]),
        `plafond ${plafond} : les blocs gardés ne portent plus la colonne, leurs notes sont tenues par la sélection`);
    }
    ok(blocs.every((b, i) => b.note !== undefined && JSON.stringify(Array.from(b.note)) === JSON.stringify(avant[i])), 'les blocs reçus gardent leur colonne `note`, jamais réécrite');
    const courte = new SelectionDesMeilleurs(5, () => 1);
    ok(leve(() => courte.recevoir([{ ...blocs[0], note: new Float64Array(blocs[0].longueur - 1) }])), 'une colonne `note` plus courte que son bloc est refusée');
  }

  titre('Sélection des meilleurs — la note de rang donné, sans tri (`valeurDeRang`)');
  let rangs = 0, faux = 0, permutations = 0, essais = 0;
  const formes: ((n: number, alea: () => number) => number[])[] = [
    (n, alea) => Array.from({ length: n }, () => Math.floor(alea() * 7)),
    (n, alea) => Array.from({ length: n }, () => alea() * 1e6 - 5e5),
    (n) => Array.from({ length: n }, (_, i) => i),
    (n) => Array.from({ length: n }, (_, i) => n - i),
    (n) => Array.from({ length: n }, (_, i) => Math.min(i, n - 1 - i)),
    (n) => Array.from({ length: n }, () => 4),
    (n, alea) => Array.from({ length: n }, () => [Infinity, -Infinity, 0, -0, 1.5][Math.floor(alea() * 5)]),
  ];
  for (let graine = 1; graine <= 70; graine++) {
    const alea = mulberry32(1000 + graine), n = graine % 7 === 0 ? 1 : 1 + Math.floor(alea() * (graine % 5 === 0 ? 20_000 : 300));
    const valeurs = formes[graine % formes.length](n, alea), triees = Float64Array.from(valeurs).sort();
    const aChercher = n <= 300 ? Array.from({ length: n }, (_, r) => r) : [0, n - 1, n >> 1, Math.floor(alea() * n), Math.floor(alea() * n)];
    // Le travail accordé : celui du réglage, puis de quoi forcer le tri de ce qui reste, d'emblée ou après une partition.
    for (const travail of [undefined, -1, 0]) {
      for (const rang of aChercher) {
        const t = Float64Array.from(valeurs);
        const v = travail === undefined ? valeurDeRang(t, n, rang) : valeurDeRang(t, n, rang, travail);
        rangs++;
        if (v !== triees[rang]) faux++;
        if (rang === aChercher[0]) { essais++; if (t.slice().sort().every((x, i) => Object.is(x, triees[i]))) permutations++; }
      }
    }
  }
  egal(faux, 0, `${rangs} rangs sur des tableaux aléatoires, triés, renversés, en dents, constants et à valeurs infinies : la valeur que rend le tri`);
  egal(permutations, essais, 'le tableau est réordonné, jamais altéré');
  const court = new Float64Array([3, 1, 2]);
  ok(leve(() => valeurDeRang(court, 3, 3)) && leve(() => valeurDeRang(court, 3, -1)) && leve(() => valeurDeRang(court, 4, 0)) && leve(() => valeurDeRang(court, 3, 0.5)),
    'un rang hors du tableau est refusé');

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

/**
 * Un second flux qui prolonge `premier` : des lignes déjà parues (mêmes six
 * runes, mêmes stats) mêlées à `neuves` lignes nouvelles, en blocs à la suite.
 */
function fluxQuiProlonge(premier: BlocCandidats[], neuves: number, partReprise: number, alea: () => number, tailles: number[]): BlocCandidats[] {
  const n = premier.reduce((t, b) => t + b.longueur, 0);
  const lignes = premier.flatMap((b) => Array.from({ length: b.longueur }, (_, i) => [b, i] as const)).filter(() => alea() < partReprise);
  // Les nouvelles prennent les ordinaux qui suivent ; une sur deux ne diffère d'une ancienne que par sa dernière rune.
  for (const b of fluxDeLignes(neuves, alea, tailles)) {
    for (let i = 0; i < b.longueur; i++) {
      const o = n + b.debut + i;
      if (n > 0 && alea() < 0.5) { const [s, k] = [premier[0], i % premier[0].longueur]; b.ids.forEach((c, j) => { c[i] = j < 5 ? s.ids[j][k] : 1 + 6 * o + j; }); }
      else b.ids.forEach((c, j) => { c[i] = 1 + 6 * o + j; });
      lignes.push([b, i]);
    }
  }
  for (let i = lignes.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [lignes[i], lignes[j]] = [lignes[j], lignes[i]]; }
  const sortie: BlocCandidats[] = [];
  for (let fait = 0; fait < lignes.length;) {
    const lot = lignes.slice(fait, fait + tailles[Math.floor(alea() * tailles.length)]);
    const colonne = (lire: (b: BlocCandidats) => Float64Array) => Float64Array.from(lot, ([b, i]) => lire(b)[i]);
    sortie.push({ schema: 1, debut: n + fait, longueur: lot.length, gabarits: GABARITS,
      ids: Array.from({ length: 6 }, (_, j) => colonne((b) => b.ids[j])), totaux: Array.from({ length: 8 }, (_, j) => colonne((b) => b.totaux[j])), efficience: colonne((b) => b.efficience) });
    fait += lot.length;
  }
  return sortie;
}
/** Les lignes des flux, chacune à sa première apparition : ce qu'une seule recherche aurait envoyé. */
const sansRepetition = (blocs: readonly BlocCandidats[]): BuildCandidate[] =>
  [...new Map(blocs.flatMap((b) => Array.from({ length: b.longueur }, (_, i) => candidatDuBloc(b, i))).map((c) => [cle(c), c])).values()];
const enBlocs = (candidats: readonly BuildCandidate[]): BlocCandidats[] => {
  const colonnes = creerColonnesCandidats(); candidats.forEach((c) => ajouterObjetCandidat(colonnes, c));
  return extraireBlocs(colonnes);
};

export function testSelectionMeilleursProlongee() {
  titre('Sélection des meilleurs — une recherche qui en prolonge une autre : la réunion, sans doublon');
  let cas = 0, divergences = 0, comptes = 0, sansReduction = 0, reduitsAvant = 0, reduitsPendant = 0, repetees = 0;
  const premieres: string[] = [];
  for (let graine = 1; graine <= 60; graine++) {
    const alea = mulberry32(4000 + graine), grand = graine > 52;
    const n = graine % 9 === 0 ? 0 : Math.floor(alea() * (grand ? 20_000 : 1500)), tailles = grand ? [LIGNES_PAR_BLOC, 700] : [[1, 2, 3], [40, 200], [LIGNES_PAR_BLOC]][graine % 3];
    const premier = fluxDeLignes(n, alea, tailles), second = fluxQuiProlonge(premier, Math.floor(alea() * (grand ? 20_000 : 1500)), [0, 0.3, 0.9, 1][graine % 4], alea, tailles);
    const total = [...premier, ...second].reduce((t, b) => t + b.longueur, 0);
    if (total === 0) continue;
    const plafond = [7, 300, Math.max(1, Math.floor(n * 0.9)), 50_000][Math.floor(graine / 4) % 4], valeurs = 1 + Math.floor(alea() * 40);
    // La note ne dépend que du build : la même aux deux étapes, égalités et absences comprises.
    const note = (c: BuildCandidate) => { const v = c.runeIds.reduce((t, id) => (t * 31 + id) % 9973, 0); return v % 23 === 0 ? null : v % 29 === 0 ? NaN : v % valeurs; };
    const s = new SelectionDesMeilleurs(plafond, note, graine % 5 === 0 ? 1 : undefined, graine % 2 ? (b) => Float64Array.from({ length: b.longueur }, (_, i) => note(candidatDuBloc(b, i)) ?? NaN) : null);
    s.recevoir(premier);
    const generation = s.generation;
    s.nouvelleRecherche(); s.recevoir(second);
    if (s.generation === 0) sansReduction++; else if (generation > 0) reduitsAvant++; else reduitsPendant++;
    const distincts = sansRepetition([...premier, ...second]);
    repetees += total - distincts.length;
    const compte = s.trouves === total && s.depasse === distincts.length > plafond && (s.generation > 0 || s.doublons === total - distincts.length);
    const obtenus = s.sceller(total), attendus = reference(distincts.map(note), plafond).map((i) => distincts[i]);
    cas++;
    if (compte) comptes++;
    if (JSON.stringify(obtenus) !== JSON.stringify(attendus)) { divergences++; if (premieres.length < 3) premieres.push(`graine ${graine} (n ${n}, plafond ${plafond}) : ${obtenus.length} gardés, ${attendus.length} attendus`); }
  }
  egal(divergences, 0, `${cas} paires de flux : les plafond meilleurs de la réunion, chaque build une fois, à sa première place${premieres.length ? ` — ${premieres.join(' ; ')}` : ''}`);
  egal(comptes, cas, 'tout le reçu compté, les doublons à part, et le plafond dépassé seulement par des builds distincts');
  ok(sansReduction > 5 && reduitsAvant > 5 && reduitsPendant > 2 && repetees > 5000,
    `sans réduction (${sansReduction}), réduite avant (${reduitsAvant}) ou pendant (${reduitsPendant}) la seconde recherche, ${repetees} lignes répétées`);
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
  // PV effectifs : des blocs sans colonne `note`, notés build par build, puis des blocs qui la portent, comme ceux de l'appariement.
  for (const [nom, optimiser, objective, enColonne] of [['efficience', false, 'efficience', false], ['efficience, file vers K', true, 'efficience', false],
    ['vitesse', false, 'vitesse', false], ['PV effectifs', false, 'ehp', false], ['PV effectifs, note portée par les blocs', false, 'ehp', true]] as const) {
    const { photo, vue } = demandeClassementTest({ objective }, optimiser, false);
    const n = 12_000, plafond = 1000;
    const blocs = fluxDeLignes(n, mulberry32(99), [300, 700, 1500]);
    const noter = noteDuLancement(photo);
    const notes = blocs.flatMap((b) => Array.from({ length: b.longueur }, (_, i) => noter(candidatDuBloc(b, i))));
    if (enColonne) for (const b of blocs) b.note = Float64Array.from({ length: b.longueur }, (_, i) => notes[b.debut + i] ?? NaN);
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

  titre('Sélection des meilleurs — le classeur relit les notes de la sélection au lieu de renoter les builds gardés');
  for (const [nom, objective, tri, sansNote] of [['PV effectifs', 'ehp', 'ehp', false], ['Vitesse', 'vitesse', 'spd', false], ['PV effectifs, vue triée par PV', 'ehp', 'hp', false],
    ['PV effectifs, une note absente', 'ehp', 'ehp', true]] as const) {
    const { photo, vue } = demandeClassementTest({ objective }, false, false);
    const n = 12_000, plafond = 1000, blocs = fluxDeLignes(n, mulberry32(5), [300, 700, 1500]);
    // Une note `NaN` dans le premier bloc : la sélection la range après toutes les autres, sans la garder telle quelle.
    if (sansNote) blocs[0].totaux[GABARITS.findIndex((g) => g.key === 'hp')][5] = NaN;
    const corps = nouveauCorps();
    corps.ouvrir(photo, 1, { ...vue, tri }, 1); corps.selectionner(1, plafond);
    let auFil = 0;
    blocs.forEach((b, i) => { corps.ajouter(1, i, b); if (i === 1) corps.activer(1); corps.pomper(0); while (corps.avancerAuFil()) auFil++; });
    const pendant = corps.travail.notes;
    corps.sceller(1, n, blocs.length - 1, BILAN(n));
    finir(corps);
    const auScelle = corps.travail.notes - pendant, autreVue = tri !== triDesResultats(objective);
    egal(corps.projection().candidats.length, plafond, `${nom} : les ${plafond} builds gardés sont classés`);
    // Une vue triée autrement note son propre critère, pendant la recherche comme au scellé ; l'objectif lancé, lui, se relit.
    if (sansNote) ok(auScelle === plafond && pendant > 0 && auFil > 0, `${nom} : rien n’est relu, les ${plafond} builds gardés sont notés au scellé (${auScelle} notes, ${pendant} pendant la recherche)`);
    else if (autreVue) ok(auScelle === plafond && pendant > 0 && auFil > 0, `${nom} : seul le critère de la vue est noté au scellé (${auScelle} notes pour ${plafond} builds), l’objectif lancé est relu`);
    else egal([pendant, auScelle, auFil], [0, 0, 0], `${nom} : aucune note de base calculée, ni pendant la recherche, ni au scellé, ni au fil des blocs`);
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

  titre('Sélection des meilleurs — le scellé reclasse, même quand l’aperçu tenait déjà tout le plafond');
  // Un plafond sous la taille de l'aperçu, et des notes presque toutes distinctes (PV effectifs) : des builds
  // entrent jusqu'au dernier bloc, et la dernière réduction se fait au scellé.
  const ehp = demandeClassementTest({ objective: 'ehp' }, false, false);
  const lignes = fluxDeLignes(12_000, mulberry32(5), [300, 700, 1500]);
  derniere = null;
  const petit = nouveauCorps((p) => { derniere = p; });
  petit.ouvrir(ehp.photo, 4, ehp.vue, 4);
  petit.selectionner(4, 1000);
  // Comme le Worker à chaque progression.
  lignes.forEach((b, i) => { petit.ajouter(4, i, b); petit.activer(4); petit.pomper(0); });
  petit.publier(1e6, true);
  const avantScelle = petit.projection().candidats.length;
  petit.sceller(4, 12_000, lignes.length - 1, BILAN(12_000));
  finir(petit);
  ok(avantScelle > 1000, `avant le scellé, l’aperçu classe tous les builds gardés, plus que le plafond (${avantScelle})`);
  egal([petit.projection().candidats.length, (derniere as InstantaneClassement | null)?.comptes.recus], [1000, 1000], 'au scellé, les 1000 meilleurs sont classés et publiés');
}

export function testClassementProlonge() {
  titre('Classement — une seconde étape verse ses builds dans le même classement');
  for (const [nom, objective, tri, plafond, optimiser] of [['sous le plafond', 'ehp', 'ehp', 50_000, false], ['plafond dépassé pendant la seconde étape', 'ehp', 'ehp', 6500, false],
    ['plafond dépassé dès la première', 'ehp', 'ehp', 1000, false], ['vue triée autrement', 'ehp', 'hp', 6500, false], ['avec la file de résolution', 'efficience', 'efficience', 6500, true]] as const) {
    for (const lignesPourUneTete of [Infinity, 1]) {
      const { photo, vue: vueDeBase } = demandeClassementTest({ objective }, optimiser, false), vue = { ...vueDeBase, tri };
      const alea = mulberry32(77), premier = fluxDeLignes(6000, alea, [300, 700, 1500]), second = fluxQuiProlonge(premier, 5000, 0.95, alea, [300, 700, 1500]);
      const total = second.reduce((t, b) => t + b.longueur, 6000), distincts = sansRepetition([...premier, ...second]);
      // Le Worker de production (`differe`), mené sur une horloge virtuelle.
      let derniere: InstantaneClassement | null = null, horloge = 0;
      const publications: InstantaneClassement[] = [];
      const ouvrirCorps = (surPublication: (p: InstantaneClassement) => void) => new CorpsClassement({ publier: surPublication, resoudre: () => { throw new Error('Résolution distante'); },
        incident: (r) => { throw new Error(r); } }, true, 'directe', lignesPourUneTete);
      const mener = (corps: CorpsClassement, tours: number) => { for (let i = 0; i < tours; i++) { horloge += 1; corps.tranche(() => (horloge += 0.05)); } };
      const auRepos = (corps: CorpsClassement) => { let t = 0; while (corps.tranche(() => (horloge += 0.05)) && t++ < 200_000) { /* jusqu'au repos */ } corps.publier(horloge += 1e6, true); };
      const a = ouvrirCorps((p) => { derniere = p; publications.push(p); });
      a.ouvrir(photo, 1, vue, 1); a.selectionner(1, plafond);
      let sequence = 0;
      for (const b of premier) { a.ajouter(1, sequence++, b); a.activer(1); mener(a, 1); }
      a.palierTermine(1);
      auRepos(a);
      const entreDeux = derniere as InstantaneClassement | null;
      const attendusEntre = Math.min(6000, plafond + Math.ceil(plafond / 8) - 1);
      ok(entreDeux !== null && entreDeux.bilan === null && entreDeux.comptes.recus > 3000 === plafond > 3000 && entreDeux.comptes.recus <= attendusEntre && (plafond < 6000 || entreDeux.comptes.recus === 6000),
        `${nom} : la première étape finie, tous ses builds sont classés, la recherche continue (${entreDeux?.comptes.recus} builds)`);
      const avant = publications.length;
      second.forEach((b, i) => {
        a.ajouter(1, sequence++, b); a.activer(1); horloge += 2000;
        if (i === 3) a.changerVue({ ...vue, page: 2 }, 2, 2);
        mener(a, 400);
      });
      const pendant = publications.slice(avant).map((p) => p.comptes.recus);
      ok(pendant.length > 2 && pendant.every((n) => n > 0) && (plafond < 6000 || (new Set(pendant).size > 1 && Math.max(...pendant) > 6000)),
        `${nom} : le classement grandit au fil de la seconde étape, jamais vidé (${[...new Set(pendant)].join(', ')})`);
      const avantScelle = publications.length, dernierCompte = publications[avantScelle - 1].comptes.recus;
      a.sceller(1, total, sequence - 1, BILAN(total));
      for (let t = 0; t < 200_000 && a.tranche(() => (horloge += 0.05)); t++) { /* jusqu'au repos */ }
      auRepos(a);
      ok(publications.slice(avantScelle).every((p) => p.comptes.recus >= Math.min(dernierCompte, plafond)), `${nom}, tête possible à partir de ${lignesPourUneTete} : au scellé, le classement affiché ne rétrécit jamais`);
      const publieA = derniere as InstantaneClassement | null;

      // La référence : un classeur qui n'a reçu qu'un flux, chaque build une fois.
      derniere = null;
      const lots = enBlocs(distincts), b = ouvrirCorps((p) => { derniere = p; });
      b.ouvrir(photo, 1, vue, 1); b.selectionner(1, plafond);
      lots.forEach((x, i) => b.ajouter(1, i, x));
      b.changerVue({ ...vue, page: 2 }, 2, 2);
      b.sceller(1, distincts.length, lots.length - 1, BILAN(total));
      auRepos(b);
      const publieB = derniere as InstantaneClassement | null, tete = lignesPourUneTete === 1 ? ', tête au scellé' : '';
      // Avec la file, les builds déjà vérifiés dépendent du moment où elle a travaillé, une étape ou deux : la page aussi.
      const comparable = (p: InstantaneClassement | null) => JSON.stringify(p && optimiser ? { ...sansChemin(p), filtre: null, page: null } : sansChemin(p));
      ok(publieA !== null && comparable(publieA) === comparable(publieB), `${nom}${tete} : au scellé, même instantané qu’une seule recherche sans doublon`);
      egal(a.projection().affichees.map(cle).join(' ') === b.projection().affichees.map(cle).join(' ') && a.projection().candidats.length === Math.min(plafond, distincts.length), true,
        `${nom}${tete} : même classement entier, ${Math.min(plafond, distincts.length)} builds`);
      egal(publieA?.depassement !== null, distincts.length > plafond, `${nom}${tete} : le plafond ne se dit dépassé que par des builds distincts`);
    }
  }

  titre('Classement — seconde étape : mémoire, étape vide, messages hors de propos');
  const { photo, vue } = demandeClassementTest({ objective: 'ehp' }, false, false);
  const alea = mulberry32(78), premier = fluxDeLignes(4000, alea, [500]), second = fluxQuiProlonge(premier, 2000, 1, alea, [500]);
  let derniere: InstantaneClassement | null = null;
  const arret = nouveauCorps((p) => { derniere = p; });
  arret.ouvrir(photo, 1, vue, 1); arret.selectionner(1, 50_000);
  premier.forEach((b, i) => arret.ajouter(1, i, b));
  arret.palierTermine(1);
  second.slice(0, 4).forEach((b, i) => arret.ajouter(1, premier.length + i, b));
  egal(reprendreSurMemoire(arret, new RangeError('Array buffer allocation failed')), { collecteEnCours: true }, 'mémoire refusée pendant la seconde étape : la recherche doit être arrêtée');
  arret.palierTermine(1);
  arret.sceller(1, 6000, premier.length + 3, BILAN(6000));
  finir(arret);
  const garde = derniere as InstantaneClassement | null;
  ok(garde?.comptes.recus === 4000 && garde.arretMemoire?.gardes === 4000 && garde.arretMemoire.trouves < 6000 && garde.bilan !== null,
    `tous les builds de la première étape restent classés, les doublons ne sont pas comptés (${JSON.stringify(garde?.arretMemoire)})`);

  derniere = null;
  const vide = nouveauCorps((p) => { derniere = p; });
  vide.ouvrir(photo, 1, vue, 1); vide.selectionner(1, 50_000);
  premier.forEach((b, i) => vide.ajouter(1, i, b));
  vide.palierTermine(1);
  vide.sceller(1, 4000, premier.length - 1, BILAN(4000));
  finir(vide);
  egal([(derniere as InstantaneClassement | null)?.comptes.recus, (derniere as InstantaneClassement | null)?.bilan !== null], [4000, true], 'seconde étape arrêtée avant son premier build : la première fait le résultat');
  const sans = nouveauCorps();
  sans.ouvrir(photo, 1, vue, 1);
  ok(leve(() => sans.palierTermine(1)), 'une seconde étape sans sélection est refusée : ses doublons entreraient');
  sans.palierTermine(7);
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
  const attendusPour = (k: number) => reference(entiere.candidates.map(noter), k).map((i) => cle(entiere.candidates[i]));
  // Le seuil de la sélection renvoyé à l'appariement (seuilDeNote.ts) : mêmes builds, moins de builds transmis.
  const sousSeuil = await runSearchToCompletion({ ...params, maxCollected: plafond, auDelaDuPlafond: true }, { noter, noteDeLObjectif: true });
  ok(JSON.stringify(sousSeuil.candidates) === JSON.stringify(gardee.candidates),
    `seuil renvoyé à l’appariement : les ${plafond} mêmes builds gardés, dans le même ordre, mêmes stats`);
  egal([sousSeuil.truncated, sousSeuil.explored], [false, entiere.explored], 'seuil renvoyé à l’appariement : recherche complète, mêmes paires traitées');
  ok(sousSeuil.trouves !== undefined && sousSeuil.trouves >= plafond && sousSeuil.trouves < entiere.candidates.length,
    `seuil renvoyé à l’appariement : ${sousSeuil.trouves} builds transmis au lieu de ${entiere.candidates.length}`);

  // La note lue dans la colonne des blocs (`colonneDuLancement`) : celle de `noteDuLancement` au bit près, sur chaque build de la recherche entière.
  const colonnes = creerColonnesCandidats(); entiere.candidates.forEach((c) => ajouterObjetCandidat(colonnes, c));
  const blocs = extraireBlocs(colonnes);
  for (const objective of ['efficience', 'vitesse'] as const) {
    const photo = demandeClassementTest({ ...params, objective }).photo;
    const note = noteDuLancement(photo), colonne = colonneDuLancement(photo), distinctes = new Set<number>();
    let ecarts = 0, lignes = 0;
    for (const b of blocs) {
      const lue = colonne?.(b);
      for (let i = 0; i < b.longueur; i++, lignes++) {
        if (lue && Object.is(lue[i], note(candidatDuBloc(b, i)))) distinctes.add(lue[i]); else ecarts++;
      }
    }
    ok(ecarts === 0 && lignes === entiere.candidates.length && distinctes.size > 10,
      `${objective} : la colonne du bloc porte la note de l’objectif, au bit près, sur les ${lignes} builds trouvés (${distinctes.size} notes distinctes)`);
  }
  // PV effectifs et Dégâts réels : la colonne `note` que l'appariement remplit, sur les seuls blocs qui la portent.
  const parNote = (['ehp', 'degats_reels'] as const).map((objective) => colonneDuLancement(demandeClassementTest({ ...params, objective }).photo));
  const avecNote: BlocCandidats = { ...blocs[0], note: new Float64Array(blocs[0].longueur) };
  ok(parNote.every((c) => c !== null && blocs.every((b) => c(b) === null) && c(avecNote) === avecNote.note),
    'PV effectifs et Dégâts réels lisent la colonne `note` du bloc qui la porte ; un bloc sans elle se note build par build');
  const doublon = colonneDuLancement(demandeClassementTest({ ...params, objective: 'efficience', pool: [...params.pool, params.pool[0]] }).photo);
  ok(doublon === null, 'l’Efficience n’a pas de colonne quand deux runes du pool portent le même identifiant');
  let notees = 0;
  const enColonne = await runSearchToCompletion({ ...params, maxCollected: plafond, auDelaDuPlafond: true },
    { noter: (c) => { notees++; return noter(c); }, colonne: colonneDuLancement(demandeClassementTest(params).photo), noteDeLObjectif: true });
  ok(JSON.stringify(enColonne.candidates) === JSON.stringify(gardee.candidates) && notees > 0 && notees <= LIGNES_PAR_BLOC,
    `note lue en colonne : les ${plafond} mêmes builds gardés, mêmes stats, ${notees} builds notés un à un (le premier bloc) sur ${enColonne.trouves} transmis`);
  // Deux étapes d'« Exhaustif » dans une seule sélection : une recherche étroite, puis la recherche entière qui la prolonge.
  for (const maxCollected of [1e6, plafond]) {
    const commun = { ...params, maxCollected, auDelaDuPlafond: true }, etapes = new SelectionDesMeilleurs(maxCollected, noter);
    const etroite = await runSearchToCompletion({ ...commun, slotFilterCap: 6, bucketCap: 40 }, { noter, noteDeLObjectif: true, etape: etapes });
    const avant = etapes.longueur;
    etapes.nouvelleRecherche();
    const large = await runSearchToCompletion(commun, { noter, noteDeLObjectif: true, etape: etapes });
    const doublons = etapes.doublons, gardes = etapes.sceller(etapes.trouves).map(cle).sort(), entiers = entiere.candidates;
    const notesGardees = (cles: string[]) => { const v = new Map(entiers.map((c) => [cle(c), noter(c)])); return cles.map((k) => v.get(k) ?? -Infinity).sort((x, y) => y - x); };
    ok(etroite.candidates.length === 0 && avant > 0 && (large.trouves ?? 0) > 0 && new Set(gardes).size === gardes.length && doublons > 0
      && JSON.stringify(notesGardees(gardes)) === JSON.stringify(notesGardees(attendusPour(maxCollected))),
    `deux étapes, plafond ${maxCollected} : ${gardes.length} builds distincts, les meilleurs de la recherche entière (${avant} à la première étape, ${doublons} doublons écartés)`);
  }
  let refus = false;
  try { await runSearchToCompletion({ ...params, auDelaDuPlafond: true }); } catch { refus = true; }
  ok(refus, 'au-delà du plafond sans note : refus, plutôt qu’une collecte sans borne');
}
