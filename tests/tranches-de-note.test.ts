// Le parcours par tranches de note d'une recherche au-delà du plafond
// (src/lib/tranchesDeNote.ts) : en PV effectifs et en Dégâts réels, les
// compartiments sont recoupés en tranches de note avant l'appariement. Seul
// l'ordre des paires change. Cinq vérifications :
//
// 1. **Tailles** (`taillesDesTranches`) : la première tranche, puis chacune
//    aussi grande que toutes celles d'avant, le reste rattaché.
// 2. **Découpe** (`trancherParCle`) : chaque ligne dans une tranche et une
//    seule, entière ; clés décroissantes, ordre de construction à clé égale ;
//    potentiel de la tranche, ordre des tranches.
// 3. **Quand le parcours se range** (`compartimentsDuParcours`) : au-delà du
//    plafond, avec ce que la note lit hors de la recherche, en PV effectifs et
//    en Dégâts réels, à partir d'un nombre de paires ; sinon les compartiments
//    de la construction, tels quels.
// 4. **Mêmes paires, mêmes builds** : sur les espaces de PV effectifs et de
//    Dégâts réels des bornes de note, les tranches rendent les paires et les
//    builds de la construction ; sous le seuil de la sélection, les mêmes
//    notes gardées, en visitant moins de paires ; et tout ce que le seuil
//    garantit sur des compartiments (seuil-de-note.test.ts) tient sur des
//    tranches.
// 5. **Chemins de production** : de vrais fils sur des tranches, puis le
//    lanceur du CLI sur un espace assez grand pour qu'il range son parcours.

import { isDeepStrictEqual } from 'node:util';
import { BuildCandidate, MAX_COLLECTED, Objective, SearchParams, buildBuckets, prepareSearch, totalPairCount } from '../src/lib/runeBuildOptim';
import { StatKey } from '../src/lib/effects';
import { analyserEspace, apparierRapide, compteAuMoins, compterPaires, runesAPlat } from '../src/lib/appariementRapide';
import { CompartimentType, nouvellesColonnes, objetsDesCompartiments, typerCompartiments } from '../src/lib/demiBuildsTypes';
import { retentionPleine, sansHeuristiqueDe } from '../src/lib/rechercheRunes';
import { construireMoitiesEmboiteesTypees } from '../src/lib/constructionEmboitee';
import { trierLesPrereglages } from '../src/lib/constructionTriee';
import { SelectionDesMeilleurs } from '../src/lib/selectionMeilleurs';
import { SeuilDeNote } from '../src/lib/seuilDeNote';
import { BornesDeNote, ValidationTypee } from '../src/lib/validationRapide';
import { BUDGET_DE_PARCOURS } from '../src/lib/tableDeMajorants';
import { colonneDuLancement, noteDuLancement } from '../src/lib/classementCompact';
import { contexteResultat, noteHorsRechercheDe } from '../src/lib/contexteResultat';
import { DEFAULT_DAMAGE_SETUP } from '../src/lib/damage';
import { PAIRES_POUR_TRANCHER, ReglagesDuParcours, compartimentsDuParcours, premiereTranche, taillesDesTranches, trancherParCle } from '../src/lib/tranchesDeNote';
import { apparierNode } from '../scripts/lib/appariementRapideNode';
import { runSearchToCompletion } from '../scripts/lib/runSearch';
import { drain } from '../scripts/lib/drain';
import { mulberry32, randomPool } from '../scripts/lib/randomPool';
import { EspaceNote, espacePv, espacesPv, lancementDesFils, noterPour, suivre, testColonneDeNote, testMorceaux, testSequentiel } from './seuil-de-note.test';
import { LUSHEN, espacesDr, photoDr } from './seuil-de-note-degats-reels.test';
import { construire } from './appariement-rapide.test';
import { egal, ok, titre } from './outils';

/* --------------------------------------------------------------------------
 * 1. Tailles des tranches
 * ----------------------------------------------------------------------- */

function testTailles(): void {
  egal(taillesDesTranches(0, 100), [], 'aucune ligne : aucune tranche');
  egal(taillesDesTranches(1000, 100), [100, 100, 200, 400, 200], '1 000 lignes : la première tranche, puis chacune aussi grande que toutes celles d’avant');
  egal(taillesDesTranches(950, 100), [100, 100, 200, 550], 'un reste de moins d’une demi-tranche rejoint la dernière');
  egal([taillesDesTranches(149, 100), taillesDesTranches(150, 100)], [[149], [100, 50]], 'un reste d’une demi-tranche fait la sienne');
  egal([taillesDesTranches(40, 100), taillesDesTranches(7, 0.3)], [[40], [1, 1, 2, 3]], 'un compartiment plus petit que la première tranche reste entier ; une première tranche d’au moins une ligne');

  const rng = mulberry32(811);
  let cas = 0, faux = 0;
  for (; cas < 400; cas++) {
    const n = Math.floor(rng() * 6000), premiere = 1 + Math.floor(rng() * 300);
    const t = taillesDesTranches(n, premiere);
    const somme = t.reduce((s, x) => s + x, 0);
    let avant = 0;
    const tenues = t.every((x, i) => {
      // Hors la dernière, qui prend le reste : la première, puis le total de celles d'avant.
      const attendue = i === 0 ? premiere : avant;
      const juste = x > 0 && (i === t.length - 1 ? x < 1.5 * attendue && (i === 0 || 2 * x >= t[i - 1]) : x === attendue);
      avant += x;
      return juste;
    });
    if (somme !== n || !tenues || (n > 0 && t.length > Math.log2(n / premiere + 1) + 2)) faux++;
  }
  egal(faux, 0, `${cas} compartiments tirés : les tranches couvrent chaque ligne, doublent, et leur nombre croît comme le logarithme du compartiment`);
  egal([premiereTranche(1), premiereTranche(4096), premiereTranche(100_000), premiereTranche(1_000_000)], [64, 64, 317, 1000],
    'première tranche : la racine du plafond, jamais moins qu’un bloc de l’appariement');
}

/* --------------------------------------------------------------------------
 * 2. Découpe par clé
 * ----------------------------------------------------------------------- */

const CLES_DE_TEST = ['hp', 'spd'] as StatKey[];

/** Un compartiment dont la ligne `i` se reconnaît dans chacune de ses colonnes. */
function compartimentDeTest(rang: number, n: number): CompartimentType {
  const combos = nouvellesColonnes(n, CLES_DE_TEST);
  for (let i = 0; i < n; i++) {
    for (let r = 0; r < 3; r++) combos.ids[3 * i + r] = 10_000 * rang + 3 * i + r;
    combos.pct[2 * i] = i; combos.pct[2 * i + 1] = 2 * i + 1;
    combos.flat[2 * i] = 3 * i + 2; combos.flat[2 * i + 1] = 4 * i + 3;
    combos.relevance[i] = 5 * i + 4;
  }
  return { counts: [rang, 0], jokers: rang % 2, maxPct: { hp: n }, maxFlat: { hp: 3 * n }, potential: -rang, combos };
}

/** L'indice d'origine de la ligne `i` d'une tranche, ou −1 si une de ses colonnes n'est pas celle de cette ligne. */
function ligneDOrigine(t: CompartimentType, i: number): number {
  const c = t.combos, rang = t.counts[0];
  const j = (c.ids[3 * i] - 10_000 * rang) / 3;
  const entiere = Number.isInteger(j) && c.ids[3 * i + 1] === c.ids[3 * i] + 1 && c.ids[3 * i + 2] === c.ids[3 * i] + 2
    && c.pct[2 * i] === j && c.pct[2 * i + 1] === 2 * j + 1 && c.flat[2 * i] === 3 * j + 2 && c.flat[2 * i + 1] === 4 * j + 3 && c.relevance[i] === 5 * j + 4;
  return entiere ? j : -1;
}

function testDecoupe(): void {
  const rng = mulberry32(4242);
  const tailles = [0, 1, 37, 300, 64, 1000, 5];
  const buckets = tailles.map((n, rang) => compartimentDeTest(rang, n));
  const total = tailles.reduce((s, n) => s + n, 0);
  // Des clés à beaucoup d'ex æquo ; le compartiment 3 n'a qu'une clé, le 4 des clés déjà décroissantes.
  const cles = new Float64Array(total);
  const debuts: number[] = [];
  let g = 0;
  tailles.forEach((n, rang) => {
    debuts.push(g);
    for (let i = 0; i < n; i++, g++) cles[g] = rang === 3 ? 7 : rang === 4 ? 100 - i : Math.floor(rng() * 12) - 3;
  });
  const copie = buckets.map((b) => ({ ids: b.combos.ids.slice(), pct: b.combos.pct.slice() }));
  const premiere = 8;
  const tranches = trancherParCle(buckets, cles, premiere);

  let lignesFausses = 0, ordreFaux = 0, potentielFaux = 0, metaFausse = 0;
  const vues = new Set<string>();
  const parParent = tailles.map((): CompartimentType[] => []);
  for (const t of tranches) {
    const rang = t.counts[0], parent = buckets[rang];
    parParent[rang].push(t);
    if (t.counts !== parent.counts || t.jokers !== parent.jokers || t.maxPct !== parent.maxPct || t.maxFlat !== parent.maxFlat || t.combos.cles !== parent.combos.cles
      || t.combos.ids.length !== 3 * t.combos.length || t.combos.relevance.length !== t.combos.length) metaFausse++;
    let plusGrande = -Infinity;
    for (let i = 0; i < t.combos.length; i++) {
      const j = ligneDOrigine(t, i);
      if (j < 0 || j >= tailles[rang] || vues.has(`${rang},${j}`)) lignesFausses++;
      vues.add(`${rang},${j}`);
      plusGrande = Math.max(plusGrande, cles[debuts[rang] + j]);
    }
    if (t.potential !== plusGrande || t.potential !== cles[debuts[rang] + ligneDOrigine(t, 0)]) potentielFaux++;
  }
  egal([lignesFausses, vues.size], [0, total], `${total} lignes de ${tailles.length} compartiments : chacune dans une tranche et une seule, avec toutes ses colonnes`);
  egal(metaFausse, 0, 'une tranche garde les sets, le joker et les bornes du compartiment dont elle vient');
  egal(potentielFaux, 0, 'le potentiel d’une tranche est sa plus grande clé, celle de sa première ligne');

  parParent.forEach((ts, rang) => {
    // Les tranches d'un compartiment, dans l'ordre rendu : ses lignes par clé décroissante, l'ordre de construction à clé égale.
    const suite = ts.flatMap((t) => Array.from({ length: t.combos.length }, (_, i) => ligneDOrigine(t, i)));
    for (let p = 1; p < suite.length; p++) {
      const avant = cles[debuts[rang] + suite[p - 1]], apres = cles[debuts[rang] + suite[p]];
      if (!(avant > apres || (avant === apres && suite[p - 1] < suite[p]))) ordreFaux++;
    }
    if (JSON.stringify(ts.map((t) => t.combos.length)) !== JSON.stringify(taillesDesTranches(tailles[rang], premiere))) ordreFaux++;
  });
  egal(ordreFaux, 0, 'dans chaque compartiment : clés décroissantes d’une ligne à la suivante et d’une tranche à la suivante, ordre de construction à clé égale, tailles de `taillesDesTranches`');
  egal(parParent[3].flatMap((t) => Array.from({ length: t.combos.length }, (_, i) => ligneDOrigine(t, i))), Array.from({ length: tailles[3] }, (_, i) => i),
    'un compartiment d’une seule clé garde son ordre de construction');
  ok(parParent[0].length === 0 && parParent[1].length === 1 && parParent[6].length === 1 && parParent[5].length > 4, 'aucune tranche pour un compartiment vide, une seule pour un petit, plusieurs pour un grand');

  let rangsFaux = 0;
  for (let p = 1; p < tranches.length; p++) {
    const x = tranches[p - 1], y = tranches[p];
    // À potentiel égal : l'ordre des compartiments, puis celui des tranches d'un compartiment.
    const avantDansLOrdre = x.counts[0] < y.counts[0] || (x.counts[0] === y.counts[0] && parParent[x.counts[0]].indexOf(x) < parParent[y.counts[0]].indexOf(y));
    if (!(x.potential > y.potential || (x.potential === y.potential && avantDansLOrdre))) rangsFaux++;
  }
  ok(rangsFaux === 0 && tranches.some((t, p) => p > 0 && t.potential === tranches[p - 1].potential && t.counts[0] !== tranches[p - 1].counts[0]),
    'les tranches sont rangées par potentiel décroissant ; à potentiel égal, dans l’ordre des compartiments');
  ok(buckets.every((b, rang) => b.combos.length === tailles[rang] && String(b.combos.ids) === String(copie[rang].ids) && String(b.combos.pct) === String(copie[rang].pct)),
    'les compartiments de la construction ne sont pas modifiés');

  // Lue sur des tranches, la rétention pleine d'un compartiment ne se verrait plus : l'indicateur « sans heuristique » se relève avant la découpe.
  const plein = [compartimentDeTest(0, 40)];
  ok(retentionPleine(plein, 40) && !retentionPleine(trancherParCle(plein, new Float64Array(40), 4), 40),
    'un compartiment rempli jusqu’au plafond de rétention ne l’est plus une fois en tranches');
}

/* --------------------------------------------------------------------------
 * 3. Quand le parcours se range par note
 * ----------------------------------------------------------------------- */

interface Types { bucketsA: CompartimentType[]; bucketsB: CompartimentType[] }

const types = (e: EspaceNote): Types => ({ bucketsA: typerCompartiments(e.bucketsA), bucketsB: typerCompartiments(e.bucketsB) });
const lignes = (buckets: readonly { combos: { length: number } }[]) => buckets.reduce((n, b) => n + b.combos.length, 0);
/** Des tranches de quatre lignes au départ, quelle que soit la taille de l'espace : les espaces de test ont des compartiments de quelques dizaines de lignes. */
const FORCE = { auMoins: 0, premiere: 4 } satisfies ReglagesDuParcours;

function testConditions(nom: string, e: EspaceNote): void {
  const t = types(e);
  const ranger = (params: Partial<SearchParams>, reglages: ReglagesDuParcours = FORCE, prepared = e.prepared) =>
    compartimentsDuParcours(prepared, { ...e.params, ...params }, t.bucketsA, t.bucketsB, reglages);
  const tels = (r: Types) => r.bucketsA === t.bucketsA && r.bucketsB === t.bucketsB;
  const tranches = (r: Types) => r.bucketsA.length > t.bucketsA.length && r.bucketsB.length > t.bucketsB.length
    && lignes(r.bucketsA) === lignes(t.bucketsA) && lignes(r.bucketsB) === lignes(t.bucketsB);

  ok(tranches(ranger({})), `${nom} : au-delà du plafond, les compartiments sont recoupés en tranches (${t.bucketsA.length} et ${t.bucketsB.length} compartiments, ${ranger({}).bucketsA.length} et ${ranger({}).bucketsB.length} tranches)`);
  ok(tels(ranger({ auDelaDuPlafond: false })) && tels(ranger({ auDelaDuPlafond: undefined })), `${nom} : une recherche qui s’arrête au plafond garde ses compartiments`);
  ok(tels(ranger({ noteHorsRecherche: undefined })), `${nom} : sans ce que la note lit hors de la recherche, les compartiments de la construction`);
  ok(tels(ranger({}, FORCE, { ...e.prepared, traceur: {} as NonNullable<typeof e.prepared.traceur> })), `${nom} : une recherche qui suit un build traceur garde ses compartiments`);

  // Efficience et Vitesse : le parcours par potentiel, sans même demander de clé (ni compte des paires, ni validation typée sur le fil principal).
  const origine = ValidationTypee.prototype.clesDeParcours;
  let demandes = 0;
  ValidationTypee.prototype.clesDeParcours = function (this: ValidationTypee, objectif, hors) {
    demandes++;
    return origine.call(this, objectif, hors);
  };
  try {
    ok(tels(ranger({ objective: 'efficience' })) && tels(ranger({ objective: 'vitesse' })) && tels(ranger({ objective: undefined })) && demandes === 0,
      `${nom} : Efficience et Vitesse gardent le parcours par potentiel, sans qu’aucune clé de note ne soit demandée`);
    ok(tranches(ranger({})) && tels(ranger({}, {})) && demandes === 1, `${nom} : la clé de note n’est demandée qu’une fois le nombre de paires atteint`);
  } finally {
    ValidationTypee.prototype.clesDeParcours = origine;
  }

  const paires = compterPaires(e.prepared, t.bucketsA, t.bucketsB);
  ok(paires > 0 && paires < PAIRES_POUR_TRANCHER && tels(ranger({}, {})) && tels(ranger({}, { premiere: 4 })),
    `${nom} : sous ${PAIRES_POUR_TRANCHER} paires (${paires} ici), les compartiments de la construction`);
  ok(tranches(ranger({}, { auMoins: paires, premiere: 4 })) && tels(ranger({}, { auMoins: paires + 1, premiere: 4 })),
    `${nom} : la découpe commence au nombre de paires demandé, compté comme l’appariement les compte`);

  const autour = [0, 1, paires - 1, paires, paires + 1, Infinity];
  egal(autour.map((s) => compteAuMoins(e.prepared, t.bucketsA, t.bucketsB, s)), autour.map((s) => paires >= s), `${nom} : le compte arrêté au seuil répond comme le compte entier`);

  // L'avancement ne fait que lire : mêmes tranches, même analyse, et des parts qui montent jusqu'à 1.
  const parts: number[] = [];
  const suivies = compartimentsDuParcours(e.prepared, e.params, t.bucketsA, t.bucketsB, FORCE, (p) => parts.push(p));
  const analyse: number[] = [];
  const espaceSuivi = analyserEspace(e.prepared, suivies.bucketsA, suivies.bucketsB, (p) => analyse.push(p));
  ok(isDeepStrictEqual(suivies, ranger({})) && isDeepStrictEqual(espaceSuivi, analyserEspace(e.prepared, suivies.bucketsA, suivies.bucketsB)),
    `${nom} : suivis ou non, le rangement et l’analyse de l’espace rendent la même chose`);
  for (const [quoi, p, auMoins] of [['le rangement', parts, 8], ['l’analyse', analyse, 3]] as const) {
    ok(p.length >= auMoins && p.every((v, i) => v >= 0 && v <= 1 && (i === 0 || v >= p[i - 1])) && Math.abs(p[p.length - 1] - 1) < 1e-9,
      `${nom} : ${quoi} dit où il en est sans jamais reculer, et finit à 1 (${p.length} étapes)`);
  }

  // La première tranche par défaut : la racine du plafond, au moins un bloc. Des compartiments plus petits restent entiers, rangés par leur plus grande clé.
  const parDefaut = ranger({ maxCollected: 100 }, { auMoins: 0 });
  ok(!tels(parDefaut) && parDefaut.bucketsA.every((b, i) => i === 0 || b.potential <= parDefaut.bucketsA[i - 1].potential)
    && parDefaut.bucketsA.length === t.bucketsA.reduce((n, b) => n + taillesDesTranches(b.combos.length, 64).length, 0),
  `${nom} : sans réglage, la première tranche est celle du plafond de builds`);

  // Une clé non finie (une note nulle partout, en Dégâts réels) ne range rien, d'un côté comme de l'autre.
  try {
    for (const cote of ['a', 'b'] as const) {
      for (const valeur of [-Infinity, NaN]) {
        ValidationTypee.prototype.clesDeParcours = function (this: ValidationTypee, objectif, hors) {
          const cles = origine.call(this, objectif, hors);
          if (cles) cles[cote][cles[cote].length - 1] = valeur;
          return cles;
        };
        ok(tels(ranger({})), `${nom} : une clé de note ${valeur} d’un demi-build ${cote.toUpperCase()} laisse les compartiments de la construction`);
      }
    }
    ValidationTypee.prototype.clesDeParcours = () => null;
    ok(tels(ranger({})), `${nom} : sans clé de note, les compartiments de la construction`);
  } finally {
    ValidationTypee.prototype.clesDeParcours = origine;
  }

  // La clé elle-même : une par demi-build, finie ; aucune pour Efficience et Vitesse, sans ce que la note lit hors de la recherche, ni hors du contrat de la validation typée.
  const [runesA, runesB] = [runesAPlat(t.bucketsA, e.prepared.filtered), runesAPlat(t.bucketsB, e.prepared.filtered)];
  const validation = new ValidationTypee(e.prepared, runesA, runesB);
  const objectif = e.params.objective ?? 'efficience', hors = e.params.noteHorsRecherche;
  const cles = validation.clesDeParcours(objectif, hors);
  ok(validation.motif === null && cles !== null && cles.a.length === lignes(t.bucketsA) && cles.b.length === lignes(t.bucketsB)
    && cles.a.every((v) => Number.isFinite(v)) && cles.b.every((v) => Number.isFinite(v)) && new Set(cles.a).size > 1 && new Set(cles.b).size > 1,
  `${nom} : une clé de note finie par demi-build, qui les distingue`);
  const memesTranches = (recu: CompartimentType[], attendu: CompartimentType[]) => recu.length === attendu.length
    && recu.every((b, i) => b.potential === attendu[i].potential && b.combos.length === attendu[i].combos.length && b.combos.ids.every((id, k) => id === attendu[i].combos.ids[k]));
  const range = ranger({});
  ok(cles !== null && memesTranches(range.bucketsA, trancherParCle(t.bucketsA, cles.a, FORCE.premiere))
    && memesTranches(range.bucketsB, trancherParCle(t.bucketsB, cles.b, FORCE.premiere)),
  `${nom} : chaque côté est rangé par ses propres clés`);
  ok(validation.clesDeParcours('efficience', hors) === null && validation.clesDeParcours('vitesse', hors) === null && validation.clesDeParcours(objectif, undefined) === null,
    `${nom} : aucune clé pour Efficience et Vitesse, ni sans ce que la note lit hors de la recherche`);
  const fractionnaire = { ...runesA[0], main: { ...runesA[0].main, value: runesA[0].main.value + 0.5 } };
  const horsContrat = new ValidationTypee(e.prepared, [fractionnaire, ...runesA.slice(1)], runesB);
  ok(horsContrat.motif !== null && horsContrat.clesDeParcours(objectif, hors) === null, `${nom} : aucune clé hors du contrat de la validation typée (${horsContrat.motif})`);
}

/** La clé de parcours des Dégâts réels vient d'une table de `BUDGET_DE_PARCOURS` cellules, bien plus petite que celle de la borne. */
function testCleDesDegatsReels(): void {
  const lancement = lancementDesFils('degats_reels', 500);
  const e = construire('profil complet-sensible, Dégâts réels', { ...lancement, noteHorsRecherche: noteHorsRechercheDe(photoDr(lancement, LUSHEN)) });
  if (!e) throw new Error('préparation vide');
  const t = types(e);
  const validation = new ValidationTypee(e.prepared, runesAPlat(t.bucketsA, e.prepared.filtered), runesAPlat(t.bucketsB, e.prepared.filtered));
  const cellules = (b: BornesDeNote | null) => b?.table?.valeurs.length ?? 0;
  const hors = e.params.noteHorsRecherche;
  const [parcours, borne] = [cellules(validation.clesDeParcours('degats_reels', hors)), cellules(validation.bornesDeNote('degats_reels', hors))];
  ok(parcours > 0 && parcours <= BUDGET_DE_PARCOURS && borne > 2 * BUDGET_DE_PARCOURS,
    `Dégâts réels, ${lignes(t.bucketsA) + lignes(t.bucketsB)} demi-builds : la clé de parcours vient d’une table de ${parcours} cellules, celle de la borne en compte ${borne}`);
}

export function testTranchesDeNoteDecoupe(): void {
  titre('Tranches de note · tailles des tranches');
  testTailles();

  titre('Tranches de note · découpe d’un compartiment par clé décroissante');
  testDecoupe();

  titre('Tranches de note · quand le parcours se range par note');
  testConditions('PV effectifs', espacesPv()[1]);
  testConditions('Dégâts réels', espacesDr()[0]);
  // La borne refusée (une aura externe négative) : aucune clé, donc aucune tranche.
  const refuse = espacePv({ nom: 'aura externe négative', setup: { ...DEFAULT_DAMAGE_SETUP, setsAuraExternes: [{ set: 'enhance', nombre: -1 }] } }, 9100);
  const t = types(refuse);
  const r = compartimentsDuParcours(refuse.prepared, refuse.params, t.bucketsA, t.bucketsB, FORCE);
  ok(refuse.params.noteHorsRecherche !== undefined && r.bucketsA === t.bucketsA && r.bucketsB === t.bucketsB, 'PV effectifs, borne refusée : les compartiments de la construction');
  testCleDesDegatsReels();
}

/* --------------------------------------------------------------------------
 * 4. Mêmes paires, mêmes builds
 * ----------------------------------------------------------------------- */

/** L'espace `e` parcouru par tranches de note : le producteur de la production, puis les objets que lisent les vérifications du seuil. */
function enTranches(e: EspaceNote, reglages: ReglagesDuParcours = FORCE): EspaceNote {
  const t = types(e);
  const r = compartimentsDuParcours(e.prepared, e.params, t.bucketsA, t.bucketsB, reglages);
  if (r.bucketsA === t.bucketsA) throw new Error(`${e.nom} : parcours non rangé`);
  return { ...e, nom: `${e.nom}, en tranches`, bucketsA: objetsDesCompartiments(r.bucketsA, e.prepared.filtered), bucketsB: objetsDesCompartiments(r.bucketsB, e.prepared.filtered) };
}

const texte = (c: BuildCandidate) => JSON.stringify(c);
const PLAFONDS_DE_TEST = [7, 60];

function testMemesBuilds(espaces: EspaceNote[], tranches: EspaceNote[], objective: Objective): void {
  let pairesFausses = 0, buildsFaux = 0, builds = 0, ordresChanges = 0, notesFausses = 0, cas = 0;
  let visitees = 0, visiteesEnTranches = 0, transmis = 0, transmisEnTranches = 0;
  espaces.forEach((e, rang) => {
    const t = tranches[rang];
    if (totalPairCount(e.prepared, e.bucketsA, e.bucketsB) !== totalPairCount(t.prepared, t.bucketsA, t.bucketsB)
      || analyserEspace(e.prepared, e.bucketsA, e.bucketsB).releve.total !== analyserEspace(t.prepared, t.bucketsA, t.bucketsB).releve.total) pairesFausses++;
    const entier = drain(apparierRapide(e.prepared, e.bucketsA, e.bucketsB)), rangee = drain(apparierRapide(t.prepared, t.bucketsA, t.bucketsB));
    const textes = entier.candidates.map(texte), rangees = rangee.candidates.map(texte);
    builds += textes.length;
    if (rangee.explored !== entier.explored || rangee.truncated || JSON.stringify(textes.slice().sort()) !== JSON.stringify(rangees.slice().sort())) buildsFaux++;
    if (rangees.some((x, i) => x !== textes[i])) ordresChanges++;

    // Sous le seuil de la sélection : les notes gardées sont celles de la recherche entière, des deux parcours.
    const noter = noterPour(e);
    const notes = entier.candidates.map(noter).sort((x, y) => y - x);
    for (const k of PLAFONDS_DE_TEST) {
      if (notes.length < 4 * k) continue;
      cas++;
      const [a, b] = [suivre(e, objective, noter, k, undefined), suivre(t, objective, noter, k, undefined)];
      const gardees = (r: typeof a) => r.candidates.map(noter).sort((x, y) => y - x).slice(0, k);
      if (JSON.stringify(gardees(a)) !== JSON.stringify(notes.slice(0, k)) || JSON.stringify(gardees(b)) !== JSON.stringify(notes.slice(0, k))) notesFausses++;
      visitees += a.visitees; visiteesEnTranches += b.visitees;
      transmis += a.candidates.length; transmisEnTranches += b.candidates.length;
    }
  });
  egal(pairesFausses, 0, `${objective} : sur ${espaces.length} espaces, les tranches comptent les paires de la construction (compte du moteur et relevé des lignes)`);
  egal(buildsFaux, 0, `${objective} : la recherche entière par tranches rend les ${builds} builds de la construction, ni plus ni moins`);
  ok(ordresChanges > espaces.length / 2, `${objective} : l’ordre des builds change dans ${ordresChanges} espaces sur ${espaces.length}`);
  egal(notesFausses, 0, `${objective} : ${cas} recherches sous le seuil de la sélection, les mêmes notes gardées par les deux parcours`);
  // Des espaces de dix mille paires, dont le plafond prend une part que les vrais comptes ne lui laissent pas : le gain y est moindre.
  ok(cas >= espaces.length && visiteesEnTranches < 0.9 * visitees && transmisEnTranches < transmis,
    `${objective} : par tranches, ${visiteesEnTranches} paires visitées au lieu de ${visitees}, ${transmisEnTranches} builds transmis au lieu de ${transmis}`);
}

export async function testTranchesDeNoteRecherche(): Promise<void> {
  for (const [nom, objective, espaces, pas] of [['PV effectifs', 'ehp', espacesPv(), 1], ['Dégâts réels', 'degats_reels', espacesDr(), 4]] as const) {
    const tranches = espaces.map((e) => enTranches(e));
    titre(`Tranches de note · ${nom} : mêmes paires et mêmes builds que la construction`);
    testMemesBuilds(espaces, tranches, objective);

    // Ce que le seuil garantit sur des compartiments, sur un espace sur `pas` : chaque terme de la note y reste représenté.
    const choisis = tranches.filter((_, i) => i % pas === 0);
    titre(`Tranches de note · ${nom} : le seuil de la sélection sur les tranches de ${choisis.length} espaces`);
    testSequentiel(choisis, objective);
    await testMorceaux(choisis, objective);
    testColonneDeNote(choisis, objective);
  }
}

/* --------------------------------------------------------------------------
 * 5. Chemins de production
 * ----------------------------------------------------------------------- */

/** Un espace de plus de `PAIRES_POUR_TRANCHER` paires, que le seuil épuise en peu de temps. */
function grandLancement(plafond: number): { params: SearchParams; photo: ReturnType<typeof contexteResultat> } {
  const pool = randomPool(mulberry32(31), 34, ['violent', 'will', 'energy', 'guard', 'enhance', 'determination']);
  const lancement: SearchParams = {
    base: { hp: 10013, atk: 707, def: 607, spd: 101, cr: 15, cd: 50, res: 15, acc: 0 }, artifacts: [], pool, requirement: { sets: [], minStats: {} }, metric: 'eff',
    objective: 'ehp', maxMs: Infinity, maxCollected: plafond, slotFilterCap: 80, bucketCap: 30_000, auDelaDuPlafond: true,
  };
  const fiche = { base: lancement.base, runes: [], artifacts: [], relic: undefined };
  const photo = contexteResultat({ params: lancement, fiche, realDamage: null, damageSetup: DEFAULT_DAMAGE_SETUP, exclusive: { setup: DEFAULT_DAMAGE_SETUP, element: 'fire' },
    signature: 'tranches de note', idInventaire: 0, idEspece: null, toutVerifier: false, resolution: null });
  return { params: { ...lancement, noteHorsRecherche: noteHorsRechercheDe(photo) }, photo };
}

export async function testTranchesDeNoteFils(): Promise<void> {
  titre('Tranches de note · vrais fils d’appariement et lanceur du CLI');
  const plafond = 300;
  const { params, photo } = grandLancement(plafond);
  const noter = noteDuLancement(photo);
  const note = (c: BuildCandidate) => noter(c) as number;
  const prepared = prepareSearch(params);
  if (!prepared) throw new Error('préparation vide');
  const construits = {
    bucketsA: typerCompartiments(drain(buildBuckets('A', [0, 1, 2], prepared, prepared.maxSetsForA, undefined, params.combosOrderMode))),
    bucketsB: typerCompartiments(drain(buildBuckets('B', [3, 4, 5], prepared, prepared.maxSetsForB, undefined, params.combosOrderMode))),
  };
  const paires = compterPaires(prepared, construits.bucketsA, construits.bucketsB);
  const ranges = compartimentsDuParcours(prepared, params, construits.bucketsA, construits.bucketsB);
  ok(paires >= PAIRES_POUR_TRANCHER && ranges.bucketsA.length > construits.bucketsA.length && ranges.bucketsB.length > construits.bucketsB.length,
    `un espace de ${paires} paires se parcourt par tranches sans aucun réglage (${ranges.bucketsA.length} et ${ranges.bucketsB.length} tranches)`);
  // Un seul compartiment par moitié : ses tranches, dans l'ordre, ont les tailles que donne le plafond de builds de la recherche.
  const demiBuilds = construits.bucketsA[0].combos.length;
  const taillesPour = (maxCollected: number | undefined) =>
    compartimentsDuParcours(prepared, { ...params, maxCollected }, construits.bucketsA, construits.bucketsB).bucketsA.map((b) => b.combos.length);
  ok(construits.bucketsA.length === 1 && demiBuilds > 20_000, `une moitié d’un seul compartiment de ${demiBuilds} demi-builds`);
  egal([taillesPour(plafond), taillesPour(1_000_000), taillesPour(undefined)],
    [taillesDesTranches(demiBuilds, 64), taillesDesTranches(demiBuilds, 1000), taillesDesTranches(demiBuilds, premiereTranche(MAX_COLLECTED))],
    'la première tranche suit le plafond de builds : un bloc pour 300 builds, 1 000 demi-builds pour un million, celle du plafond du site sans plafond donné');

  const lancer = async (buckets: Types, regime: 'sequentiel' | 'parallele') => {
    const espace = analyserEspace(prepared, buckets.bucketsA, buckets.bucketsB);
    const selection = new SelectionDesMeilleurs(plafond, noter, undefined, colonneDuLancement(photo));
    const { resultat } = await apparierNode({ params, prepared, bucketsA: buckets.bucketsA, bucketsB: buckets.bucketsB, totalPaires: espace.releve.total, espace, regime, travailleurs: 2,
      startedAt: Date.now(), selection, seuil: new SeuilDeNote() });
    return { gardes: resultat.candidates.map(texte), notes: resultat.candidates.map(note).sort((x, y) => y - x), explored: resultat.explored, truncated: resultat.truncated, trouves: selection.trouves };
  };
  const reference = await lancer(construits, 'parallele');
  const parFils = await lancer(ranges, 'parallele');
  ok(!reference.truncated && reference.gardes.length === plafond && reference.explored === paires, `parcours de la construction : ${paires} paires épuisées, ${plafond} builds gardés sur ${reference.trouves} transmis`);
  egal([parFils.explored, parFils.truncated, parFils.notes], [reference.explored, false, reference.notes], 'par tranches, deux vrais fils : mêmes paires traitées, mêmes notes gardées');
  ok(parFils.trouves < reference.trouves, `par tranches : ${parFils.trouves} builds transmis au lieu de ${reference.trouves}`);
  const sequentiel = await lancer(ranges, 'sequentiel');
  egal(sequentiel.gardes, parFils.gardes, 'par tranches, en séquentiel comme par deux fils : les mêmes builds gardés, dans le même ordre');

  // Le lanceur du CLI range lui-même son parcours : il rend les builds du parcours par tranches, dans son ordre.
  const cli = await runSearchToCompletion(params, { noter, colonne: colonneDuLancement(photo), noteDeLObjectif: true });
  egal(cli.candidates.map(texte), parFils.gardes, 'lanceur du CLI : les builds du parcours par tranches, dans son ordre');
  ok(cli.candidates.map(texte).some((x, i) => x !== reference.gardes[i]), 'lanceur du CLI : un autre ordre que celui du parcours de la construction');
  // La rétention des compartiments construits est pleine : lu sur leurs tranches, plus petites, l'indicateur dirait le contraire.
  ok(prepared.preFiltrageComplet && !sansHeuristiqueDe(prepared, construits.bucketsA, construits.bucketsB) && sansHeuristiqueDe(prepared, ranges.bucketsA, ranges.bucketsB),
    `une rétention pleine (${construits.bucketsA.map((b) => b.combos.length).join(', ')} demi-builds pour un plafond de ${prepared.bucketCap}) ne se voit plus sur les tranches`);
  // Il trie d'abord ses demi-builds utiles (constructionTriee.ts) : sans minimum, tous le sont, assez peu pour qu'il les garde tous, au-delà de la limite de places.
  const tri = trierLesPrereglages(prepared, params.combosOrderMode);
  const tries = await construireMoitiesEmboiteesTypees(prepared, params.combosOrderMode, tri.lanceur(async () => { throw new Error('le tri n’a pas répondu'); }));
  const pairesTriees = compterPaires(prepared, tries.bucketsA, tries.bucketsB);
  ok(tri.issue === 'tous' && pairesTriees > paires, `le tri garde tous les demi-builds : ${pairesTriees} paires au lieu de ${paires}`);
  egal([cli.explored, cli.truncated, cli.sansHeuristique], [pairesTriees, false, false], 'lanceur du CLI : toutes ces paires épuisées, et « sans heuristique » lu sur les compartiments avant leurs tranches');
}
