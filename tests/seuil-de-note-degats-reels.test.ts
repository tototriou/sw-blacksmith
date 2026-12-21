// La borne de la note « Dégâts réels » pour le saut sous le seuil de la
// sélection (les autres objectifs : seuil-de-note.test.ts). Cette note n'a pas
// de forme close : elle se borne par une TABLE de la note même, calculée sur
// des majorants de ce qu'elle lit (src/lib/tableDeMajorants.ts). Dans l'ordre
// où une erreur se produirait :
//
// 1. **La table** (`construireTableDeMajorants`), sur des fonctions écrites
//    ici, dont la valeur de chaque paire se calcule directement : la borne
//    n'est jamais sous la fonction, la clé de ligne n'écarte aucune paire dont
//    la borne dépasse un seuil de sa plage ; un axe entier se lit par sa partie
//    entière plafonnée ; les refus (baisse le long d'un axe, sommet nul ou
//    non fini, valeur absente, budget trop court, aucun demi-build) ; le
//    filtre des survivants d'une ligne (`survivantsAuDessusDeLaTable`) contre
//    la lecture d'une paire (`TableDeMajorants.borne`).
// 2. **La borne** (`ValidationTypee.bornesDeNote`) sur des espaces qui
//    portent ce que la note lit (sorts selon l'ATQ, les PV, la DEF, la VIT, le
//    taux critique ; paliers ; bonus de set, auras propres et externes, joker,
//    artéfacts, effet unique d'une relique portée ou cherchée) : aucun build
//    collecté n'a une note au-dessus de sa borne, aucun ne serait sauté à un
//    seuil que sa note atteint, dans la plage de la clé, où qu'elle soit
//    ancrée ; une clé se refait dès que le seuil sort de sa plage.
// 3. **La note exacte** (`ValidationTypee.noteExacte`) : au bit près celle de
//    `noteDuLancement` sur le build collecté, avec ou sans borne, et dans la
//    colonne `note` de son bloc (`testColonneDeNote`).
// 4. **Bout en bout** : les `plafond` meilleurs d'une recherche sous seuil
//    sont ceux de la recherche entière, dans le même ordre (séquentiel sur les
//    trois chemins, morceaux dans le désordre, vrais fils).
// 5. **Refus et producteur** : ce qui retire la borne, le sort en exception à
//    la règle R, et le champ `noteHorsRecherche.degats` posé par l'écran.
//
// ⚠️ La borne suppose que la note ne baisse jamais quand une stat ou un
// nombre d'activations d'aura monte : monotonie-degats-corpus.test.ts le
// contrôle sur chaque sort du corpus.

import { BuildRequirement, SearchParams } from '../src/lib/runeBuildOptim';
import { NotesDeSaut, apparierRapide, notesDuSeuil, survivantsAuDessusDeLaTable } from '../src/lib/appariementRapide';
import { AxeDeMajorant, BUDGET_TABLE, PAS_DE_REANCRAGE, TableDeMajorants, arrondiSup32, budgetDeTable, cleARefaire, construireTableDeMajorants } from '../src/lib/tableDeMajorants';
import { SeuilDeNote, seuilDeLigne, seuilDeProduit, seuilEnLog } from '../src/lib/seuilDeNote';
import { ContexteResultat, contexteResultat, noteHorsRechercheDe } from '../src/lib/contexteResultat';
import { DEFAULT_DAMAGE_SETUP, DamageSetup } from '../src/lib/damage';
import { EXCEPTIONS_REGLE_R } from '../src/lib/resolutionRapide';
import { resoudreContexteRelique } from '../src/lib/relicOptim';
import { OptimizerRecipe } from '../src/lib/optimizerRecipe';
import { ArtifactDetail, RelicDetail } from '../src/types';
import { buildRealDamageContext } from '../scripts/lib/realDamageCli';
import { drain } from '../scripts/lib/drain';
import { mulberry32, randomPool } from '../scripts/lib/randomPool';
import { construire } from './appariement-rapide.test';
import {
  EspaceNote, cleDe, contexteDe, demandeDuHook, lancementDesFils, noterPour, notesDe, testColonneDeNote, testFilsSousSeuil, testMorceaux, testSequentiel,
} from './seuil-de-note.test';
import { egal, ok, titre } from './outils';

/* --------------------------------------------------------------------------
 * 1. La table, sur des fonctions écrites ici
 * ----------------------------------------------------------------------- */

const N_A = 45;
const N_B = 60;

/** Des axes tirés : chaque coordonnée continue court de 100 à 1 000, chaque coordonnée entière de 0 à 3 par demi-points. */
function axesTires(rng: () => number, continus: number, entiers: number): AxeDeMajorant[] {
  const axes: AxeDeMajorant[] = [];
  for (let d = 0; d < continus; d++) {
    axes.push({ cst: 100, a: Float64Array.from({ length: N_A }, () => 400 * rng()), b: Float64Array.from({ length: N_B }, () => 500 * rng()) });
  }
  const demi = () => Math.floor(rng() * 4) / 2;
  for (let d = 0; d < entiers; d++) {
    axes.push({ cst: 0, a: Float64Array.from({ length: N_A }, demi), b: Float64Array.from({ length: N_B }, demi), entier: { plafond: 3 } });
  }
  return axes;
}

/** Ce que la fonction lit d'une paire : la coordonnée d'un axe continu, la partie entière plafonnée d'un axe entier. */
function coordonnees(axes: readonly AxeDeMajorant[], ga: number, gb: number): Float64Array {
  return Float64Array.from(axes, (axe) => {
    const x = axe.cst + axe.a[ga] + axe.b[gb];
    return axe.entier ? Math.min(axe.entier.plafond, Math.floor(x)) : x;
  });
}

/** Paires que la clé écarterait à tort au seuil `seuil` : leur borne le dépasse, la ligne les saute. */
function sauteesATort(table: TableDeMajorants, cle: { a: Float64Array; b: Float64Array }, seuil: number): number {
  let n = 0;
  for (let ga = 0; ga < N_A; ga++) for (let gb = 0; gb < N_B; gb++) {
    if (table.borne(ga, gb) > seuil && arrondiSup32(cle.b[gb]) <= seuilDeLigne(seuilEnLog(seuil), cle.a[ga])) n++;
  }
  return n;
}

interface Fonction { nom: string; continus: number; entiers: number; D: (x: Float64Array) => number }

/** Croissantes en chaque coordonnée : lisses, à paliers, plafonnées, nulles au bas de la plage, sourdes à un axe. */
const FONCTIONS: Fonction[] = [
  { nom: 'produit de puissances', continus: 3, entiers: 0, D: (x) => x[0] ** 1.3 * x[1] ** 0.7 * Math.sqrt(x[2]) },
  { nom: 'somme de produits, un axe entier', continus: 3, entiers: 1, D: (x) => (x[0] * x[1] + 40 * x[2]) * (1 + 0.15 * x[3]) },
  { nom: 'paliers', continus: 3, entiers: 2, D: (x) => x[0] * (x[1] >= 600 ? 1.5 : 1) + 25 * Math.floor(x[2] / 7) + 300 * x[3] + (x[4] >= 2 ? 500 : 0) },
  { nom: 'plafonnée', continus: 2, entiers: 0, D: (x) => Math.min(x[0], 500) * x[1] },
  { nom: 'nulle au bas de la plage', continus: 2, entiers: 1, D: (x) => Math.max(0, x[0] - 300) * x[1] * (1 + x[2]) },
  { nom: 'sourde à deux axes', continus: 3, entiers: 1, D: (x) => x[0] * x[2] },
];

function testTableSurFonctions(): void {
  const rng = mulberry32(41);
  for (const f of FONCTIONS) {
    const axes = axesTires(rng, f.continus, f.entiers);
    const exactes: number[] = [];
    for (let ga = 0; ga < N_A; ga++) for (let gb = 0; gb < N_B; gb++) exactes.push(f.D(coordonnees(axes, ga, gb)));
    const triees = exactes.slice().sort((x, y) => x - y);
    const serrage: number[] = [];
    let sousLaFonction = 0, sousLaBorne = 0, cles = 0;
    for (const budget of [256, 2000, 50_000]) {
      const table = construireTableDeMajorants(axes, f.D, budget);
      if (!table) throw new Error(`${f.nom} : table refusée au budget ${budget}`);
      if (table.valeurs.length > budget) sousLaFonction++;
      let somme = 0, comptees = 0;
      for (let ga = 0; ga < N_A; ga++) for (let gb = 0; gb < N_B; gb++) {
        const borne = table.borne(ga, gb);
        const exacte = exactes[ga * N_B + gb];
        if (!(borne >= exacte)) sousLaFonction++;
        if (borne > 0) { somme += exacte / borne; comptees++; }
      }
      serrage.push(somme / comptees);
      // Une clé ancrée sous la plage, dedans, au-dessus : elle vaut du seuil d'ancrage au haut de sa plage.
      const ancrages = [triees[0] / 2, triees[Math.floor(triees.length / 10)], triees[triees.length >> 1], triees[Math.floor(0.9 * triees.length)], triees[triees.length - 1], 2 * triees[triees.length - 1]];
      for (const ancrage of ancrages) {
        const cle = table.cle(ancrage);
        cles++;
        for (const seuil of [ancrage, ancrage * (1 + (PAS_DE_REANCRAGE - 1) / 2), ancrage * PAS_DE_REANCRAGE]) sousLaBorne += sauteesATort(table, cle, seuil);
      }
      // Ancrée à un seuil nul ou négatif : elle vaut à tout seuil.
      for (const ancrage of [0, -5]) {
        const cle = table.cle(ancrage);
        cles++;
        for (const seuil of ancrages) sousLaBorne += sauteesATort(table, cle, seuil);
      }
    }
    egal([sousLaFonction, sousLaBorne], [0, 0],
      `${f.nom} : sur ${N_A * N_B} paires et trois budgets, la borne n'est jamais sous la fonction ni la table au-delà de son budget ; ${cles} clés, aucune n'écarte une paire dont la borne dépasse un seuil de sa plage`);
    ok(serrage[2] > 0.85 && serrage[2] <= 1 && serrage[2] >= serrage[0],
      `${f.nom} : la borne serre la fonction, d'autant mieux que le budget monte (en moyenne ${serrage.map((s) => `${(100 * s).toFixed(1)} %`).join(', ')})`);
  }
}

/** Une clé ancrée au seuil du moment écarte presque ce que la table écarte, quand la fonction est un produit de puissances. */
function testCleSelective(): void {
  const f = FONCTIONS[0];
  const axes = axesTires(mulberry32(43), f.continus, f.entiers);
  const table = construireTableDeMajorants(axes, f.D, 50_000)!;
  const bornes: number[] = [];
  for (let ga = 0; ga < N_A; ga++) for (let gb = 0; gb < N_B; gb++) bornes.push(table.borne(ga, gb));
  const triees = bornes.slice().sort((x, y) => x - y);
  for (const part of [0.5, 0.9, 0.99]) {
    const seuil = triees[Math.floor(part * triees.length)];
    const { a, b } = table.cle(seuil);
    let parLaTable = 0, parLaCle = 0;
    for (let ga = 0; ga < N_A; ga++) for (let gb = 0; gb < N_B; gb++) {
      if (bornes[ga * N_B + gb] > seuil) parLaTable++;
      if (a[ga] + b[gb] > Math.log(seuil)) parLaCle++;
    }
    ok(parLaCle >= parLaTable && parLaCle <= 1.5 * parLaTable + 30,
      `${f.nom}, seuil au ${Math.round(100 * part)}ᵉ centième : la clé laisse passer ${parLaCle} paires, la table ${parLaTable}`);
  }
}

/**
 * Un seul axe, de plusieurs milliers de points : la coordonnée de grille d'un
 * demi-build B dépasse ce qu'un flottant simple garde d'exact, son arrondi
 * doit rester du côté de la borne.
 */
function testGrilleDense(): void {
  const rng = mulberry32(44);
  const n = 700;
  const axe: AxeDeMajorant = { cst: 100, a: Float64Array.from({ length: n }, () => 400 * rng()), b: Float64Array.from({ length: n }, () => 500 * rng()) };
  const table = construireTableDeMajorants([axe], (x) => x[0], 8192)!;
  let sousLaFonction = 0;
  for (let ga = 0; ga < n; ga++) for (let gb = 0; gb < n; gb++) if (!(table.borne(ga, gb) >= axe.cst + axe.a[ga] + axe.b[gb])) sousLaFonction++;
  egal([table.points[0] > 4096, sousLaFonction], [true, 0], `un axe de ${table.points[0]} points : sur ${n * n} paires, la borne n'est jamais sous la fonction`);
}

function testAxesEntiers(): void {
  const rng = mulberry32(47);
  const axes = axesTires(rng, 0, 2);
  const D = (x: Float64Array) => 100 + 30 * x[0] + 7 * x[1] * x[1];
  const table = construireTableDeMajorants(axes, D, 64)!;
  let ecarts = 0, plafonnees = 0;
  for (let ga = 0; ga < N_A; ga++) for (let gb = 0; gb < N_B; gb++) {
    if (table.borne(ga, gb) !== D(coordonnees(axes, ga, gb))) ecarts++;
    if (axes[0].a[ga] + axes[0].b[gb] > 3) plafonnees++;
  }
  egal([ecarts, Array.from(table.points), Array.from(table.entier)], [0, [4, 4], [1, 1]],
    'axes entiers seuls : la borne est la fonction même, lue à la partie entière de chaque coordonnée (quatre valeurs par axe)');
  ok(plafonnees === 0 && axesTires(mulberry32(47), 0, 1)[0].entier!.plafond === 3, 'les demi-points tirés ne dépassent pas le plafond');
  // Au-delà du plafond, la coordonnée se lit au plafond.
  const hauts: AxeDeMajorant[] = [{ cst: 0, a: Float64Array.of(0, 1.5, 2.5), b: Float64Array.of(0.5, 2), entier: { plafond: 3 } }];
  const tableHaute = construireTableDeMajorants(hauts, (x) => 10 + x[0], 64)!;
  egal([0, 1, 2].map((ga) => [0, 1].map((gb) => tableHaute.borne(ga, gb))), [[10, 12], [12, 13], [13, 13]],
    'un axe entier se lit à sa partie entière, au plus son plafond (2,5 + 2 se lit 3)');
}

/** Un axe qui ne sépare presque rien est tenu à son plus haut : il sort de la table, la borne reste une borne. */
function testAxesTenusAuPlusHaut(): void {
  const rng = mulberry32(48);
  const axes = axesTires(rng, 3, 1);
  const sousLaFonction = (table: TableDeMajorants, D: (x: Float64Array) => number, desAxes = axes) => {
    let n = 0;
    for (let ga = 0; ga < N_A; ga++) for (let gb = 0; gb < N_B; gb++) if (!(table.borne(ga, gb) >= D(coordonnees(desAxes, ga, gb)))) n++;
    return n;
  };
  const sourde = FONCTIONS[5];
  const tableSourde = construireTableDeMajorants(axes, sourde.D, 2000)!;
  egal([Array.from(tableSourde.axes), sousLaFonction(tableSourde, sourde.D)], [[0, 2], 0], 'une fonction sourde à deux axes : la table ne garde que les deux autres');
  // Le troisième axe change la note d'un centième d'un bout à l'autre : bien moins qu'un pas des deux autres à ce budget.
  const presque = (x: Float64Array) => x[0] * x[1] * (1 + 1e-5 * x[2]) * (1 + 0.5 * x[3]);
  const table = construireTableDeMajorants(axes, presque, 2000)!;
  egal([Array.from(table.axes), Array.from(table.entier), sousLaFonction(table, presque)], [[0, 1, 3], [0, 0, 1], 0],
    'un axe dont toute la variation tient dans un pas des autres sort de la table, qui reste au-dessus de la fonction');
  const large = construireTableDeMajorants(axes, presque, 2_000_000)!;
  egal([Array.from(large.axes), sousLaFonction(large, presque)], [[0, 1, 2, 3], 0], 'avec un budget qui rend le pas plus fin que sa variation, le même axe reste dans la table');
  // Sous la plus petite table de tous les axes (2 × 2 × 4 = 16), l'axe le moins variable est tenu à son plus haut.
  const trois = axes.slice(1);
  const D3 = (x: Float64Array) => x[0] ** 2 * x[1] ** 0.25 * (1 + x[2]);
  const juste = construireTableDeMajorants(trois, D3, 16)!;
  const court = construireTableDeMajorants(trois, D3, 15)!;
  ok(juste.valeurs.length <= 16 && court.valeurs.length <= 15 && court.n < 3 && !Array.from(court.axes).includes(1),
    `un budget sous la plus petite table de tous les axes : l'axe qui varie le moins en sort (${court.valeurs.length} cellules sur les axes ${Array.from(court.axes).join(', ')})`);
  egal([sousLaFonction(juste, D3, trois), sousLaFonction(court, D3, trois)], [0, 0], 'la borne reste au-dessus de la fonction quand un axe sort de la table');
  const seule = construireTableDeMajorants(trois, D3, 1)!;
  egal([seule.n, seule.valeurs.length, seule.borne(3, 7) >= D3(coordonnees(trois, 3, 7))], [0, 1, true], 'un budget d’une cellule : aucun axe, la borne est la valeur au plus haut de tous');
}

function testRefusDeLaTable(): void {
  const rng = mulberry32(49);
  const axes = axesTires(rng, 2, 1);
  const refuse = (nom: string, D: (x: Float64Array) => number, budget = 2000, desAxes = axes) =>
    ok(construireTableDeMajorants(desAxes, D, budget) === null, `${nom} : aucune table`);
  ok(construireTableDeMajorants(axes, (x) => x[0] * x[1] * (1 + x[2]), 2000) !== null, 'témoin : une fonction croissante a sa table');
  refuse('fonction décroissante le long d’un axe continu', (x) => x[0] * (2000 - x[1]));
  refuse('fonction décroissante le long d’un axe entier', (x) => x[0] * x[1] * (5 - x[2]));
  // Croissante d'un bout à l'autre de la plage, mais pas en chemin : la grille n'a ici que deux points sur cet axe, la sonde voit le milieu.
  refuse('creux au milieu de la plage d’un axe', (x) => x[0] + (x[1] > 500 && x[1] < 700 ? 0 : 5000) + (x[1] >= 700 ? 1 : 0));
  refuse('bosse au milieu de la plage d’un axe', (x) => x[0] + (x[1] > 500 && x[1] < 700 ? 9000 : 5000) + (x[1] >= 700 ? 1 : 0));
  // La baisse n'existe que loin du plus haut des autres axes : la sonde au plus bas la voit.
  refuse('baisse le long d’un axe quand un autre est bas', (x) => (x[0] > 400 ? 1e6 : 5000 - x[1]) * (1 + x[2]));
  // La baisse n'existe qu'au milieu de la plage de l'autre axe : aucune sonde ne la voit, les valeurs de la grille si.
  const auMilieu = (x: Float64Array) => 100 * x[1] + (x[1] > 400 && x[1] < 600 ? -x[0] : x[0]);
  refuse('baisse le long d’un axe quand l’autre est au milieu de sa plage', auMilieu, 20_000, axes.slice(0, 2));
  refuse('sommet nul', () => 0);
  refuse('sommet négatif', (x) => x[0] - 1e9);
  refuse('sommet non fini', (x) => (x[0] > 600 ? Infinity : x[0]));
  refuse('sommet absent', () => NaN);
  refuse('valeur absente dans la plage', (x) => (x[0] > 400 && x[0] < 600 ? NaN : x[0] * x[1]));
  refuse('valeur négative dans la plage', (x) => (x[0] - 300) * x[1]);
  const vide: AxeDeMajorant[] = [{ cst: 0, a: new Float64Array(0), b: Float64Array.of(1) }];
  refuse('aucun demi-build', (x) => x[0], 2000, vide);
  refuse('plage non finie', (x) => x[0], 2000, [{ cst: 0, a: Float64Array.of(1, Infinity), b: Float64Array.of(1) }]);
  let leve = false;
  try { construireTableDeMajorants([axes[0], { ...axes[1], b: axes[1].b.slice(1) }], (x) => x[0] * x[1], 2000); } catch { leve = true; }
  ok(leve, 'des axes de longueurs différentes lèvent');

  // L'arrondi d'un calcul croissant : toléré et ramené au voisin ; au-delà, refusé.
  const bruit = (x: Float64Array) => (Math.round(x[0] * 7919 + x[1] * 104729) % 3) - 1;
  const plate = (ampleur: number) => (x: Float64Array) => Math.min(x[0], 500) * Math.min(x[1], 500) * (1 + ampleur * bruit(x));
  const deux = axes.slice(0, 2);
  const toleree = construireTableDeMajorants(deux, plate(1e-14), 50_000);
  let baisses = 0, sousLaFonction = 0;
  if (toleree) {
    const { valeurs, points, sauts } = toleree;
    for (let k = 0; k < toleree.n; k++) {
      for (let c = 0; c + sauts[k] < valeurs.length; c++) {
        if (Math.floor(c / sauts[k]) % points[k] !== points[k] - 1 && valeurs[c + sauts[k]] < valeurs[c]) baisses++;
      }
    }
    for (let ga = 0; ga < N_A; ga++) for (let gb = 0; gb < N_B; gb++) if (!(toleree.borne(ga, gb) >= plate(1e-14)(coordonnees(deux, ga, gb)))) sousLaFonction++;
  }
  egal([toleree !== null, baisses, sousLaFonction], [true, 0, 0], 'un écart d’arrondi (1e-14) sur un plateau : table gardée, rendue croissante, toujours au-dessus de la fonction');
  refuse('une baisse d’un milliardième sur un plateau', plate(1e-9), 50_000, deux);

  egal([budgetDeTable(10, 10), budgetDeTable(1500, 1500), budgetDeTable(50_000, 60_000), budgetDeTable(2e6, 2e6)], [4096, 6000, 220_000, BUDGET_TABLE],
    'le budget d’une table suit la taille de l’espace : deux notes par demi-build, au moins 4 096, au plus le budget le plus haut');
}

function testFiltreDeLaTable(): void {
  const rng = mulberry32(51);
  let cas = 0, ecarts = 0, retirees = 0;
  for (const f of [FONCTIONS[1], FONCTIONS[2]]) {
    const axes = axesTires(rng, f.continus, f.entiers);
    const table = construireTableDeMajorants(axes, f.D, 2000)!;
    for (let t = 0; t < 300; t++) {
      const off = Math.floor(rng() * 20);
      const ga = Math.floor(rng() * N_A);
      const locaux = Array.from({ length: N_B - off }, (_, j) => j).filter(() => rng() < 0.7);
      if (locaux.length === 0) continue;
      const tiree = table.borne(ga, off + locaux[Math.floor(rng() * locaux.length)]);
      const sortie = new Int32Array(locaux.length);
      for (const seuil of [tiree, tiree * (1 + 1e-6), tiree * (1 - 1e-6), 0, -5, Infinity]) {
        sortie.set(locaux);
        const gardes = Array.from(sortie.subarray(0, survivantsAuDessusDeLaTable(table, ga, off, seuil, sortie, locaux.length)));
        const attendus = locaux.filter((j) => table.borne(ga, off + j) > seuilDeProduit(seuil));
        cas++;
        retirees += locaux.length - gardes.length;
        if (gardes.length !== attendus.length || gardes.some((j, s) => j !== attendus[s])) ecarts++;
      }
    }
  }
  egal(ecarts, 0, `${cas} lignes filtrées par la table : les survivants dont la borne dépasse le seuil, dans le même ordre (${retirees} paires retirées)`);
  ok(cas > 2000 && retirees > 0, 'le filtre a retiré des paires');
}

export function testTableDeMajorants(): void {
  titre('Table de majorants · la borne et sa clé sur des fonctions croissantes');
  testTableSurFonctions();
  testCleSelective();
  testGrilleDense();

  titre('Table de majorants · axes entiers');
  testAxesEntiers();

  titre('Table de majorants · axes tenus à leur plus haut');
  testAxesTenusAuPlusHaut();

  titre('Table de majorants · refus');
  testRefusDeLaTable();

  titre('Table de majorants · filtre des survivants d’une ligne');
  testFiltreDeLaTable();
}

/* --------------------------------------------------------------------------
 * 2. Dégâts réels : des espaces qui portent ce que la note lit
 * ----------------------------------------------------------------------- */

// Des bases qui ne tombent pas juste : chaque `ceil` de la fiche arrondit.
const BASE_DR = { hp: 10013, atk: 807, def: 607, spd: 103, cr: 15, cd: 50, res: 15, acc: 0 };
/** Ce que la note « Dégâts réels » lit d'un set : bonus d'ATQ, de PV, de DEF, de VIT, de critique, auras propres, joker. */
const SETS_DR = ['violent', 'swift', 'fatal', 'rage', 'blade', 'energy', 'guard', 'fight', 'enhance', 'determination', 'intangible'];
const relique = (type: number, tranche: number, percent: number, code = 101): RelicDetail => ({ id: 800 + type, upgrade: 9, main: { code, value: 12 }, unique: { type, tranche, percent } });
const artefact = (kind: 'element' | 'archetype', code: number, value: number, subs: ArtifactDetail['subs'] = []): ArtifactDetail => ({
  id: 0, kind, ...(kind === 'element' ? { element: 'wind' as const } : { archetype: 'attack' as const }), level: 15, rarity: 5, main: { code, value }, subs,
});

interface CasDr {
  nom: string;
  /** Le monstre et son sort (identifiants com2us du corpus). */
  monstre: number;
  sort: number;
  setup?: Partial<DamageSetup>;
  relic?: RelicDetail;
  /** La relique est cherchée : la note ne lit aucun effet unique. */
  chercher?: boolean;
  sets?: string[];
  minStats?: BuildRequirement['minStats'];
  artifacts?: ArtifactDetail[];
  parEmplacement?: number;
  setsDuPool?: string[];
  /** La graine du pool ; sans elle, celle du rang du cas dans `CAS_DR`. */
  graine?: number;
  /** Les axes d'activations attendus dans la table : pour chacun, son rang parmi les axes de la borne et son nombre de points. */
  axesDActivations?: [number, number][];
  /** Le plus bas rapport attendu entre la note d'un build et sa borne. */
  serreAuMoins?: number;
}

export const LUSHEN = { monstre: 13413, sort: 4713 };
/** Coup non critique : la note ne lit que l'ATQ, donc le set d'ATQ et les auras propres d'ATQ. */
const ATQ_SEULE = { ...LUSHEN, setup: { critMode: 'normal' as const } };
/** Un sort dont les dégâts montent avec l'ATQ et avec le taux critique. */
const SELON_LE_CRITIQUE = { monstre: 32215, sort: 21620 };
/** Chaque stat que la note lit, chaque palier, puis ce qui s'y ajoute : auras, artéfacts, effet unique. */
const CAS_DR: CasDr[] = [
  { nom: 'sort selon l’ATQ', ...LUSHEN },
  { nom: 'sort selon l’ATQ, coup non critique', ...LUSHEN, setup: { critMode: 'normal' } },
  { nom: 'sort selon les PV', monstre: 14612, sort: 4212 },
  { nom: 'sort selon la DEF', monstre: 16533, sort: 7763 },
  { nom: 'bonus de dégâts selon la VIT', monstre: 26113, sort: 15908 },
  { nom: 'sort selon la VIT, set demandé et minimum de VIT', monstre: 19711, sort: 10511, sets: ['swift'], minStats: { spd: 140 }, parEmplacement: 8, setsDuPool: ['swift', 'fatal', 'blade', 'intangible'] },
  { nom: 'palier d’ATQ', monstre: 27711, sort: 17506 },
  { nom: 'critique si plus rapide que l’adversaire', monstre: 29311, sort: 19006, setup: { enemySpd: 150 } },
  { nom: 'bonus de dégâts selon le taux critique', ...SELON_LE_CRITIQUE },
  { nom: 'auras externes et buffs', ...LUSHEN, setup: { atkBuff: true, defBreak: true, setsAuraExternes: [{ set: 'fight', nombre: 2 }, { set: 'enhance', nombre: 1 }] } },
  { nom: 'artéfacts portés', ...LUSHEN, artifacts: [artefact('element', 101, 100, [{ code: 219, value: 5 }]), artefact('archetype', 100, 1500)] },
  { nom: 'conquête selon l’ATQ', ...LUSHEN, relic: relique(1, 300, 2) },
  { nom: 'conquête selon les PV, lead de PV', monstre: 14612, sort: 4212, relic: relique(3, 4000, 3, 100), setup: { leaderSkill: { stat: 'HP', pct: 33 } } },
  { nom: 'bravoure selon la VIT', ...LUSHEN, relic: relique(7, 40, 3) },
  { nom: 'origine selon l’ATQ', monstre: 14612, sort: 4212, relic: relique(13, 300, 2) },
  { nom: 'relique cherchée', ...LUSHEN, relic: relique(1, 300, 2), chercher: true },
  // Six runes d'un set d'aura : jusqu'à trois auras propres, avec le joker.
  { nom: 'trois auras propres d’ATQ', ...LUSHEN, setsDuPool: ['fight', 'intangible'], parEmplacement: 7 },
  { nom: 'bravoure selon la VIT, auras propres d’ATQ et de PV', ...LUSHEN, relic: relique(7, 40, 3), setsDuPool: ['fight', 'enhance', 'swift'], parEmplacement: 5 },
  // Sets demandés. `axesDActivations` : ce que la table compte d'activations (rang 8 : l'aura propre d'ATQ ; 13 et
  // plus : un set à bonus de stat). La graine de ces espaces est fixée : leurs attentes ne suivent pas leur rang ici.
  // Un set de quatre pièces demandé s'active une fois dans chaque build : une constante, pas un axe. Dans les deux emplacements libres, une aura propre au plus.
  { nom: 'set d’ATQ demandé, deux emplacements libres', ...ATQ_SEULE, sets: ['fatal'], setsDuPool: ['fatal', 'rage', 'fight', 'intangible'], parEmplacement: 9, graine: 9518, axesDActivations: [[8, 2]], serreAuMoins: 0.99 },
  // Deux sets demandés qui prennent les six emplacements : chaque set s'active le même nombre de fois dans chaque build, aucun axe d'activations.
  { nom: 'deux sets demandés, aucun emplacement libre', ...SELON_LE_CRITIQUE, sets: ['fatal', 'blade'], setsDuPool: ['fatal', 'blade', 'rage', 'fight', 'intangible'], parEmplacement: 10, graine: 9519, axesDActivations: [] },
  // Un set de deux pièces demandé, que la note ne lit pas : dans les quatre emplacements libres, deux auras propres au plus et un set d'ATQ au plus.
  { nom: 'set de deux pièces demandé, quatre emplacements libres', ...ATQ_SEULE, sets: ['blade'], setsDuPool: ['blade', 'fatal', 'fight', 'intangible'], parEmplacement: 7, graine: 9520, axesDActivations: [[8, 3], [13, 2]], serreAuMoins: 0.93 },
  // Une aura propre demandée : trois activations au plus. L'axe part de zéro : des demi-builds n'en portent aucune pièce.
  { nom: 'aura propre demandée, quatre emplacements libres', ...ATQ_SEULE, sets: ['fight'], setsDuPool: ['fight', 'fatal', 'intangible'], parEmplacement: 7, graine: 9521, axesDActivations: [[8, 4], [13, 2]], serreAuMoins: 0.93 },
  // Le même set demandé deux fois : chaque demi-build en porte une pièce au moins (l'axe va d'une à trois activations), et un set de quatre pièces ne tient plus dans les deux emplacements libres.
  { nom: 'aura propre demandée deux fois, deux emplacements libres', ...ATQ_SEULE, sets: ['fight', 'fight'], setsDuPool: ['fight', 'fatal', 'intangible'], parEmplacement: 7, graine: 9522, axesDActivations: [[8, 3]], serreAuMoins: 0.99 },
  // Un set d'ATQ et une aura propre demandés : six emplacements pris, l'aura propre est une constante elle aussi.
  { nom: 'set d’ATQ et aura propre demandés, aucun emplacement libre', ...ATQ_SEULE, sets: ['fatal', 'fight'], setsDuPool: ['fatal', 'fight', 'rage', 'intangible'], parEmplacement: 9, graine: 9523, axesDActivations: [], serreAuMoins: 0.99 },
  // Un set à bonus de stat demandé, que la note lit : ses activations ont leur propre axe (ici d'une à trois), comme celles du set d'ATQ (une au plus).
  { nom: 'set de PV demandé, quatre emplacements libres', monstre: 14612, sort: 4212, setup: { critMode: 'normal' }, sets: ['energy'], setsDuPool: ['energy', 'fatal', 'intangible'], parEmplacement: 7, graine: 9524, axesDActivations: [[13, 2], [14, 3]] },
  // L'assiette de l'effet unique compte les auras propres : trois auras d'ATQ ajoutent des tranches de 100, chacune vaut 5 % de dégâts.
  { nom: 'conquête selon l’ATQ à petites tranches, auras propres d’ATQ', ...ATQ_SEULE, relic: relique(1, 100, 5), setsDuPool: ['fight', 'intangible'], parEmplacement: 7, graine: 9525 },
  // Six runes du set d'aura de PV, puis de DEF : la note ne lit que cette stat, et jusqu'à trois auras propres.
  { nom: 'trois auras propres de PV', monstre: 14612, sort: 4212, setup: { critMode: 'normal' }, setsDuPool: ['enhance', 'intangible'], parEmplacement: 7, graine: 9526, serreAuMoins: 0.95 },
  { nom: 'trois auras propres de DEF', monstre: 16533, sort: 7763, setup: { critMode: 'normal' }, setsDuPool: ['determination', 'intangible'], parEmplacement: 7, graine: 9527, serreAuMoins: 0.95 },
];

/**
 * Un espace « Dégâts réels » au-delà du plafond, avec la photo qui note ses
 * builds. Comme l'écran et le CLI, ses paramètres portent ce que la note lit
 * hors de la recherche (`noteHorsRechercheDe`). `retouche` modifie les
 * paramètres avant la photo.
 */
function espaceDr(cas: CasDr, graine: number, retouche: (params: SearchParams) => SearchParams = (p) => p): EspaceNote {
  const rng = mulberry32(graine);
  const pool = randomPool(rng, cas.parEmplacement ?? 5, cas.setsDuPool ?? SETS_DR);
  const relicContext = cas.chercher && cas.relic
    ? resoudreContexteRelique({ mode: 'recherche', principale: 'libre', type: 'libre', seuil: 6 }, cas.relic, [cas.relic, relique(7, 40, 3, 102)])
    : undefined;
  const params = retouche({
    base: BASE_DR, artifacts: cas.artifacts ?? [], pool, requirement: { sets: cas.sets ?? [], minStats: cas.minStats ?? {} }, metric: 'eff',
    objective: 'degats_reels', maxMs: Infinity, maxCollected: Infinity, slotFilterCap: 80, auDelaDuPlafond: true,
    ...(cas.relic ? { relic: cas.relic } : {}), ...(relicContext ? { relicContext } : {}),
  });
  const photo = photoDr(params, cas);
  const e = construire(`Dégâts réels, ${cas.nom}`, { ...params, noteHorsRecherche: noteHorsRechercheDe(photo) });
  if (!e) throw new Error(`Dégâts réels, ${cas.nom} : préparation vide`);
  return { ...e, photo };
}

/** La photo d'un lancement « Dégâts réels » : le contexte du sort comme le CLI le construit, le réglage du cas. */
export function photoDr(params: SearchParams, cas: Pick<CasDr, 'monstre' | 'sort' | 'setup'>): ContexteResultat {
  const setup: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: cas.sort, critMode: 'crit', ...cas.setup };
  const realDamage = buildRealDamageContext({ objective: 'degats_reels', damageSetup: setup } as unknown as OptimizerRecipe, cas.monstre, params.artifacts);
  if (!realDamage) throw new Error(`sort ${cas.sort} du monstre ${cas.monstre} non calculable`);
  const fiche = { base: params.base, runes: [], artifacts: params.artifacts, relic: params.relic };
  return contexteResultat({ params, fiche, realDamage, damageSetup: setup, exclusive: { setup, element: realDamage.element },
    signature: 'dégâts réels', idInventaire: 0, idEspece: null, toutVerifier: false, resolution: null });
}

export const espacesDr = (): EspaceNote[] => CAS_DR.map((cas, i) => espaceDr(cas, cas.graine ?? 9500 + i));

interface BilanDr {
  builds: number; inconnus: number; sousLaNote: number; sautes: number; notesDifferentes: number;
  /** La note rapportée à sa borne : le build le plus près de sa borne, le plus loin, la moyenne. */
  plusProche: number; plusLoin: number; moyenne: number;
  axes: number; cellules: number;
  /** Les axes de la table qui comptent des activations de set : leur rang parmi les axes de la borne, leur nombre de points. */
  activations: [number, number][];
}

/**
 * Chaque build collecté de la recherche entière : sa note, sa borne lue dans
 * la table, la clé ancrée à cinq seuils, et la note que l'appariement
 * calcule pour sa paire (`exacte`).
 */
function testBornesDr(e: EspaceNote): BilanDr {
  const noter = noterPour(e);
  const complet = drain(apparierRapide(e.prepared, e.bucketsA, e.bucketsB));
  const notesDesBuilds = complet.candidates.map(noter);
  const triees = notesDesBuilds.slice().sort((x, y) => x - y);
  const bilan: BilanDr = { builds: complet.candidates.length, inconnus: 0, sousLaNote: 0, sautes: 0, notesDifferentes: 0, plusProche: 0, plusLoin: Infinity, moyenne: 0, axes: 0, cellules: 0, activations: [] };
  // La clé ancrée à zéro, puis du bas au plus haut des notes : chacune vaut du seuil d'ancrage au haut de sa plage.
  for (const ancre of [0, triees[Math.floor(triees.length / 10)], triees[triees.length >> 1], triees[Math.floor(0.9 * triees.length)], triees[triees.length - 1]]) {
    const haut = ancre > 0 ? ancre * PAS_DE_REANCRAGE : Infinity;
    const ctx = contexteDe(e);
    const notes = notesDe(e, ctx, ancre);
    const { table } = notes, exacte = ctx.exacte;
    if (!table || !exacte || !ctx.validation) throw new Error(`${e.nom} : borne sans table, ou note exacte absente`);
    bilan.axes = table.n;
    bilan.cellules = table.valeurs.length;
    bilan.activations = Array.from(table.axes, (axe, k): [number, number] => [axe, table.points[k]]).filter((_, k) => table.entier[k] === 1);
    const indexA = new Map<string, number>();
    const indexB = new Map<string, number>();
    for (let g = 0; 3 * g < ctx.ct.A.ids.length; g++) indexA.set(cleDe(ctx.ct.A.ids, 3 * g), g);
    for (let g = 0; 3 * g < ctx.ct.B.ids.length; g++) indexB.set(cleDe(ctx.ct.B.ids, 3 * g), g);
    let somme = 0;
    complet.candidates.forEach((candidat, i) => {
      const ga = indexA.get(cleDe(candidat.runeIds, 0));
      const gb = indexB.get(cleDe(candidat.runeIds, 3));
      if (ga === undefined || gb === undefined) { bilan.inconnus++; return; }
      const note = notesDesBuilds[i];
      const borne = table.borne(ga, gb);
      if (!(borne >= note)) bilan.sousLaNote++;
      // Une note qui atteint l'ancrage : ni la ligne ni la table n'écartent la paire, au seuil d'ancrage comme au plus haut seuil de la plage que la note atteint.
      if (note >= ancre) {
        for (const seuil of [ancre, Math.min(note, haut)]) {
          if (notes.b[gb] <= seuilDeLigne(seuilEnLog(seuil), notes.a[ga]) || !(borne > seuilDeProduit(seuil))) bilan.sautes++;
        }
      }
      // La note que l'appariement calcule pour cette paire, après sa validation.
      if (!ctx.validation!.setsEtStats(ga, gb) || !Object.is(exacte(), note)) bilan.notesDifferentes++;
      bilan.plusProche = Math.max(bilan.plusProche, note / borne);
      bilan.plusLoin = Math.min(bilan.plusLoin, note / borne);
      somme += note / borne;
    });
    bilan.moyenne = somme / Math.max(1, complet.candidates.length);
  }
  return bilan;
}

/** La clé d'une table se refait dès que le seuil sort de sa plage ; ancrée au seuil du moment, elle écarte presque ce que la table écarte. */
function testReancrage(e: EspaceNote): void {
  const noter = noterPour(e);
  const notesDesBuilds = drain(apparierRapide(e.prepared, e.bucketsA, e.bucketsB)).candidates.map(noter).sort((x, y) => x - y);
  const bas = notesDesBuilds[Math.floor(notesDesBuilds.length / 10)];
  const haut = notesDesBuilds[Math.floor(0.98 * notesDesBuilds.length)];
  const ctx = contexteDe(e);
  const premieres = notesDuSeuil(ctx, bas)!;
  ok(premieres.table !== undefined && premieres.ancrage === bas && notesDuSeuil(ctx, bas) === premieres
    && notesDuSeuil(ctx, bas * (1 + (PAS_DE_REANCRAGE - 1) / 2)) === premieres && notesDuSeuil(ctx, bas * PAS_DE_REANCRAGE) === premieres,
    `${e.nom} : la clé reste la même tant que le seuil reste entre son ancrage et ${PAS_DE_REANCRAGE} fois son ancrage`);
  ok(haut > bas * PAS_DE_REANCRAGE, `${e.nom} : le seuil haut du test sort de la plage de la première clé`);
  const refaites = notesDuSeuil(ctx, haut)!;
  ok(refaites !== premieres && refaites.table === premieres.table && refaites.ancrage === haut
    && notesDuSeuil(ctx, haut) === refaites,
    `${e.nom} : au-delà, la clé est refaite sur la même table, ancrée au nouveau seuil`);
  const table = refaites.table!;
  const nA = ctx.ct.A.debut[ctx.ct.A.debut.length - 1];
  const nB = ctx.ct.B.debut[ctx.ct.B.debut.length - 1];
  // Une clé ancrée à zéro vaut à tout seuil : le témoin de ce qu'une clé sans ancrage laisse passer.
  const sansAncrage = notesDuSeuil(contexteDe(e), 0)!;
  const passe = (notes: NotesDeSaut, ga: number, gb: number, seuil: number) => notes.b[gb] > seuilDeLigne(seuilEnLog(seuil), notes.a[ga]);
  let aTort = 0, larges = 0, ancrees = 0, parLaTable = 0;
  for (let ga = 0; ga < nA; ga++) for (let gb = 0; gb < nB; gb++) {
    const borne = sansAncrage.table!.borne(ga, gb);
    if (!Object.is(borne, table.borne(ga, gb))) aTort++;
    for (const seuil of [haut, haut * PAS_DE_REANCRAGE]) if (borne > seuil && !passe(refaites, ga, gb, seuil)) aTort++;
    for (const seuil of [bas, haut]) if (borne > seuil && !passe(sansAncrage, ga, gb, seuil)) aTort++;
    if (passe(sansAncrage, ga, gb, haut)) larges++;
    if (passe(refaites, ga, gb, haut)) ancrees++;
    if (borne > seuilDeProduit(haut)) parLaTable++;
  }
  egal(aTort, 0, `${e.nom} : sur ${nA * nB} paires, aucune clé n'écarte une paire dont la borne dépasse un seuil de sa plage`);
  // La clé est affine : elle compte un set par pièce là où la table le compte par activation entière.
  ok(ancrees >= parLaTable && ancrees <= larges && ancrees <= 4 * parLaTable + 200,
    `${e.nom} : au seuil haut, la clé qui y est ancrée laisse passer ${ancrees} paires, une clé sans ancrage ${larges}, la table ${parLaTable}`);
  // Le seuil ne redescend pas dans une recherche ; s'il passait sous l'ancrage, la clé ne vaudrait plus : elle se refait aussi.
  const redescendues = notesDuSeuil(ctx, bas / 2)!;
  ok(redescendues !== refaites && redescendues.ancrage === bas / 2 && redescendues.table === table, `${e.nom} : sous son ancrage, la clé est refaite`);
}

function testPlageDUneCle(): void {
  const p = PAS_DE_REANCRAGE;
  egal([cleARefaire(100, 100), cleARefaire(100, 100 * p), cleARefaire(100, 100 * p * (1 + 1e-12)), cleARefaire(100, 99.999), cleARefaire(100, 0), cleARefaire(100, -Infinity)],
    [false, false, true, true, true, true], 'une clé ancrée à un seuil positif vaut de ce seuil à son haut de plage, bornes comprises');
  egal([cleARefaire(0, 0), cleARefaire(0, -1), cleARefaire(-3, -7), cleARefaire(0, 1e-9), cleARefaire(-3, 5)], [false, false, false, true, true],
    'une clé ancrée à un seuil nul ou négatif se garde tant que le seuil n’écarte rien, et se refait au premier seuil positif');
}

/** Ce qui retire la borne : la recherche continue alors sans saut. */
function testRefusDr(): void {
  const cas = CAS_DR[11];
  const avec = espaceDr(cas, 9600);
  const sansBorne = (e: EspaceNote) => notesDuSeuil(contexteDe(e), 0) === null;
  const hors = avec.params.noteHorsRecherche!;
  ok(notesDuSeuil(contexteDe(avec), 0)?.table != null && hors.degats !== null, 'témoin : avec ce que la note lit hors de la recherche, une borne par table');
  const sans = (nom: string, noteHorsRecherche: SearchParams['noteHorsRecherche']) => {
    const e = construire(nom, { ...avec.params, noteHorsRecherche });
    ok(e !== null && sansBorne(e), `${nom} : aucune borne`);
    return e!;
  };
  sans('sans le champ `noteHorsRecherche`', undefined);
  const sansContexte = sans('sans contexte de dégâts (`degats` nul)', { ...hors, degats: null });
  ok(notesDuSeuil(contexteDe(avec, 'reference'), 0) === null, 'validation de référence : aucune borne');
  const negatif = sans('effet unique à pourcentage négatif', { ...hors, relique: relique(1, 300, -2) });
  // La ténacité n'entre pas dans les dégâts : rien ne baisse sur la grille de la table, seul le pourcentage négatif retire la borne.
  ok(!sansBorne(construire('ténacité', { ...avec.params, noteHorsRecherche: { ...hors, relique: relique(6, 4000, 3) } })!), 'témoin : un effet unique que la note ne lit pas garde la borne');
  sans('effet unique à pourcentage négatif que la note ne lit pas', { ...hors, relique: relique(6, 4000, -3) });

  const haut = new SeuilDeNote();
  haut.relever(1e15);
  const sousSeuil = drain(apparierRapide(sansContexte.prepared, sansContexte.bucketsA, sansContexte.bucketsB,
    { auDela: { seuil: haut, objectif: 'degats_reels', horsRecherche: sansContexte.params.noteHorsRecherche } }));
  const entier = drain(apparierRapide(sansContexte.prepared, sansContexte.bucketsA, sansContexte.bucketsB));
  ok(entier.candidates.length > 0 && sousSeuil.candidates.length === entier.candidates.length && sousSeuil.visitees === entier.visitees
    && sousSeuil.compteurs.buildsSousNote === 0, 'sans borne, un seuil, même très haut, ne saute rien et ne laisse aucun build hors de la collecte');
  // La note de chaque build validé ne dépend pas de la borne : sans elle, aucune paire n'est sautée, mais aucun build n'entrerait dans la sélection.
  const sansSaut = drain(apparierRapide(negatif.prepared, negatif.bucketsA, negatif.bucketsB,
    { auDela: { seuil: haut, objectif: 'degats_reels', horsRecherche: negatif.params.noteHorsRecherche } }));
  const entierNegatif = drain(apparierRapide(negatif.prepared, negatif.bucketsA, negatif.bucketsB));
  egal([sansSaut.visitees, sansSaut.candidates.length, sansSaut.compteurs.buildsSousNote], [entierNegatif.visitees, 0, entierNegatif.candidates.length],
    'borne refusée, note calculable : chaque paire est visitée, chaque build validé est noté, et celui que sa note laisse sous le seuil n’est pas collecté');
  // La même relique sur la fiche du lancement : la note de sa photo est celle que portent les blocs.
  const refusee = espaceDr({ ...cas, nom: 'effet unique à pourcentage négatif', relic: relique(1, 300, -2) }, 9600);
  ok(sansBorne(refusee), 'effet unique à pourcentage négatif sur la fiche : aucune borne');
  testColonneDeNote([refusee], 'degats_reels');
  // Avec la borne, le même seuil écarte tout : aucune note ne l'atteint.
  const toutSaute = drain(apparierRapide(avec.prepared, avec.bucketsA, avec.bucketsB,
    { auDela: { seuil: haut, objectif: 'degats_reels', horsRecherche: hors } }));
  egal([toutSaute.candidates.length, toutSaute.visitees, toutSaute.explored], [0, 0, entier.explored], 'avec la borne, un seuil au-dessus de toute note saute chaque paire sans la visiter');

  // Deux runes sous le même identifiant : la note relit les runes par identifiant, le producteur ne répond de rien.
  const double = espaceDr(cas, 9600, (p) => ({ ...p, pool: [...p.pool, { ...p.pool[0], slot: p.pool[0].slot === 1 ? 2 : 1 }] }));
  ok(double.params.noteHorsRecherche === undefined && sansBorne(double), 'deux runes du pool sous le même identifiant : le champ n’est pas posé, aucune borne');

  // Ceres, Last Shot : son bonus s'éteint quand ses PV dépassent la moitié de ceux de la cible (exception à la règle R).
  // À 30 000 PV de cible, la bascule (15 000 PV propres) tombe dans la plage des builds.
  const ceres: CasDr = { nom: 'exception à la règle R', monstre: 14912, sort: 5812, setup: { enemyHp: 30000 } };
  const exception = espaceDr(ceres, 9601);
  ok(EXCEPTIONS_REGLE_R.has(5812) && exception.photo!.realDamage !== null && exception.params.noteHorsRecherche?.degats === null && sansBorne(exception),
    'sort en exception à la règle R : le producteur ne transmet pas son contexte de dégâts, aucune borne');
  const autreSort = espaceDr({ ...ceres, nom: 'autre sort du même monstre', sort: 5802 }, 9601);
  ok(autreSort.params.noteHorsRecherche?.degats != null && !sansBorne(autreSort), 'un autre sort du même monstre garde sa borne');
  // Le contexte posé de force : la table voit la baisse sur sa grille et se refuse.
  const force = construire('exception posée de force', { ...exception.params, noteHorsRecherche: { ...exception.params.noteHorsRecherche!, degats: exception.photo!.realDamage } });
  ok(force !== null && sansBorne(force), 'contexte d’une exception posé de force : la table voit la note baisser le long des PV et se refuse');
}

/** Le hook de l'écran pose le contexte de dégâts de la photo sur la demande qu'il envoie au Worker de recherche. */
function testEcranPoseLesDegats(): void {
  const photo = espaceDr(CAS_DR[11], 9700).photo!;
  const demande = demandeDuHook(photo);
  egal(demande?.params.noteHorsRecherche, noteHorsRechercheDe(photo), 'la demande porte ce que la note de cette photo lit hors de la recherche');
  egal(demande.params.noteHorsRecherche.degats, photo.realDamage, 'dont le contexte de dégâts de la photo');
  ok(demande.params.noteHorsRecherche.degats.profile.skillCom2usId === 4713 && demande.params.noteHorsRecherche.relique?.unique?.type === 1, 'sort et relique portée de la photo');
  const exception = espaceDr({ nom: 'exception à la règle R', monstre: 14912, sort: 5812 }, 9701).photo!;
  ok(demandeDuHook(exception)?.params.noteHorsRecherche.degats === null, 'sort en exception à la règle R : la demande ne porte pas de contexte de dégâts');
}

export function testSeuilDeNoteDegatsReels(): void {
  titre('Seuil de note · Dégâts réels : la borne n’est jamais sous la note, la note exacte est celle du lancement');
  const espaces = espacesDr();
  let entiers = 0, attendus = 0;
  espaces.forEach((e, i) => {
    const r = testBornesDr(e);
    egal([r.inconnus, r.sousLaNote, r.sautes, r.notesDifferentes], [0, 0, 0, 0],
      `${e.nom} : sur ${r.builds} builds collectés et cinq ancrages, la borne n'est jamais sous la note, aucun ne serait sauté à un seuil de la plage de la clé que sa note atteint, et la note de l'appariement est celle du lancement au bit près`);
    ok(r.builds > 500 && r.plusProche > 0.5 && r.plusProche <= 1 && r.cellules <= budgetDeTable(1e4, 1e4),
      `${e.nom} : table de ${r.cellules} cellules sur ${r.axes} axes, dont ${r.activations.length} d'activations ; la borne serre la note (au plus près ${(100 * r.plusProche).toFixed(1)} %, en moyenne ${(100 * r.moyenne).toFixed(1)} %, au plus loin ${(100 * r.plusLoin).toFixed(1)} %)`);
    if (r.axes > 0) entiers++;
    const { axesDActivations, serreAuMoins } = CAS_DR[i];
    if (!axesDActivations) return;
    attendus++;
    egal(r.activations, axesDActivations, `${e.nom} : les axes d'activations de la table (rang parmi les axes de la borne, nombre de points)`);
    if (serreAuMoins !== undefined) ok(r.plusLoin >= serreAuMoins, `${e.nom} : aucune note sous ${100 * serreAuMoins} % de sa borne (au plus loin ${(100 * r.plusLoin).toFixed(1)} %)`);
  });
  ok(entiers === espaces.length, 'chaque espace a une table d’au moins un axe');
  egal(attendus, 7, 'sept espaces à sets demandés donnent leurs axes d’activations');

  titre('Seuil de note · Dégâts réels : la clé de ligne se refait quand le seuil sort de sa plage');
  testPlageDUneCle();
  for (const e of [espaces[0], espaces[4], espaces[6], espaces[11]]) testReancrage(e);

  titre('Seuil de note · Dégâts réels : la note de chaque build collecté, dans la colonne de son bloc');
  testColonneDeNote(espaces, 'degats_reels');

  titre('Seuil de note · Dégâts réels : ce qui retire la borne');
  testRefusDr();

  titre('Seuil de note · Dégâts réels : l’écran envoie le contexte de dégâts de la note');
  testEcranPoseLesDegats();
}

export async function testSeuilDeNoteDegatsReelsRecherche(): Promise<void> {
  titre('Seuil de note · Dégâts réels : recherche séquentielle sous seuil contre la recherche entière');
  testSequentiel(espacesDr(), 'degats_reels');

  titre('Seuil de note · Dégâts réels : recherche en morceaux sous seuil contre la recherche entière');
  await testMorceaux(espacesDr(), 'degats_reels');
}

/** Le chemin du CLI, avec de vrais fils : la sélection monte le seuil, chaque Worker construit sa table et note ses builds. */
export async function testSeuilDeNoteDegatsReelsFils(): Promise<void> {
  titre('Seuil de note · Dégâts réels, vrais fils d’appariement : mêmes builds gardés, moins de builds transmis');
  const plafond = 500;
  const lancement = lancementDesFils('degats_reels', plafond);
  for (const cas of [{ ...LUSHEN }, { monstre: 26113, sort: 15908 }]) {
    await testFilsSousSeuil('degats_reels', lancement, photoDr(lancement, cas), plafond);
  }
}
