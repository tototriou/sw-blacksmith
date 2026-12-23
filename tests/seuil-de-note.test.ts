// Le seuil de la sélection des meilleurs renvoyé à l'appariement
// (src/lib/seuilDeNote.ts) : au-delà du plafond, les paires dont la note ne
// peut pas dépasser ce seuil sont sautées sans être validées. Quatre
// vérifications, dans l'ordre où une erreur se produirait :
//
// 1. **Colonnes de saut** (`construireNotesDeSaut`) : parts arrondies vers le
//    haut, tri par compartiment, refus des parts sans borne.
// 2. **Ligne par ligne** : `survivantsLigneSousSeuil` rend exactement les
//    survivants de `survivantsLigne` dont la part de note dépasse le seuil de
//    la ligne, sur chacun de ses chemins (ligne sautée, note la plus
//    sélective, stat la plus sélective, balayage), seuils posés sur une part
//    et juste dessous.
// 3. **Bornes** (`ValidationTypee.bornesDeNote`) : aucun build collecté ne
//    serait sauté à un seuil égal à sa propre note (`noteDuLancement`),
//    Efficience et Vitesse ; aucun saut pour un objectif sans borne ni sans
//    validation typée.
// 4. **Bout en bout** : les `plafond` meilleurs d'une recherche qui suit un
//    seuil, monté au fil du flux ou connu d'avance, sont ceux de la recherche
//    entière, dans le même ordre : en séquentiel sur les trois chemins, en
//    morceaux rendus dans le désordre, puis par de vrais fils.
//
// PV effectifs se borne par un produit (`BornesDeNote.produit`) : les mêmes
// vérifications sur des espaces qui portent ce que cette note lit (bonus de
// set de PV et de DEF, auras propres et externes, joker, artéfacts, effet
// unique d'une relique portée ou cherchée), plus le filtre du produit, les
// refus de la borne, et le champ `noteHorsRecherche` posé par l'écran.
//
// PV effectifs et Dégâts réels se notent à l'appariement
// (`ValidationTypee.noteExacte`) : la note de chaque build collecté part dans
// la colonne `note` de son bloc, au bit près celle de `noteDuLancement`
// (`testColonneDeNote`), et la sélection la lit sur chaque bloc que
// transmettent les vrais fils (`testFilsSousSeuil`).

import { BuildCandidate, BuildRequirement, Objective, SearchParams, buildBuckets, prepareSearch, totalPairCount } from '../src/lib/runeBuildOptim';
import {
  ContexteTravailleur,
  InitTravailleur,
  Morceau,
  NotesDeSaut,
  ResultatMorceau,
  analyserEspace,
  apparierRapide,
  comboAOuvert,
  compteursVides,
  construireNotesDeSaut,
  encoderCompartiments,
  initialiserTravailleur,
  notesDuSeuil,
  ordreDesCompartiments,
  paireDeCompartimentsOuverte,
  parcourirMorceau,
  seuilsLigne,
  survivantsAuDessusDuProduit,
  survivantsLigne,
  survivantsLigneSousSeuil,
  traiterMorceau,
} from '../src/lib/appariementRapide';
import { LancerTravailleur, planifierMorceaux } from '../src/lib/appariementRapideParallele';
import { SeuilDeNote, seuilDeLigne, seuilDeProduit, seuilDeSomme } from '../src/lib/seuilDeNote';
import { ColonneDeNote, SelectionDesMeilleurs, NoterSelection } from '../src/lib/selectionMeilleurs';
import { colonneDuLancement, noteDuLancement } from '../src/lib/classementCompact';
import { BlocCandidats, LIGNES_PAR_BLOC, candidatDuBloc, creerColonnesCandidats } from '../src/lib/candidatsCompacts';
import { ContexteResultat, contexteResultat, noteHorsRechercheDe } from '../src/lib/contexteResultat';
import { DEFAULT_DAMAGE_SETUP, DamageSetup } from '../src/lib/damage';
import { resoudreContexteRelique } from '../src/lib/relicOptim';
import { ArtifactDetail, RelicDetail, RuneDetail } from '../src/types';
import { apparierNode } from '../scripts/lib/appariementRapideNode';
import { configDuProfil, trouverProfil } from '../scripts/lib/diagnosticProfils';
import { resoudreConfig } from '../scripts/lib/diagnosticConfig';
import { drain } from '../scripts/lib/drain';
import { mulberry32, randomPool } from '../scripts/lib/randomPool';
import { Espace, construire, espacesDeProfils, espacesGeneres, espacesPortes } from './appariement-rapide.test';
import { apparierObjetPourTest, monterRecherche } from './flux-candidats.test';
import { demandeClassementTest } from './classement-fixture';
import { egal, ok, titre } from './outils';

/** Les objectifs dont la note se borne en deux parts. */
const OBJECTIFS: Objective[] = ['efficience', 'vitesse'];
/** Les objectifs dont l'appariement calcule la note même de chaque build (`ValidationTypee.noteExacte`). */
const NOTES_A_L_APPARIEMENT: Objective[] = ['ehp', 'degats_reels'];

/** Un espace et la photo qui note ses builds ; sans elle, celle de `demandeClassementTest`. */
export interface EspaceNote extends Espace { photo?: ContexteResultat }

/** Les espaces de l'oracle du noyau, relancés au-delà du plafond pour un objectif. */
function espacesPour(objective: Objective, bases: Espace[]): Espace[] {
  return bases.flatMap((e) => construire(`${e.nom}, ${objective}`, { ...e.params, objective, auDelaDuPlafond: true }) ?? []);
}

export function noterPour(e: EspaceNote): (c: BuildCandidate) => number {
  const noter = noteDuLancement(e.photo ?? demandeClassementTest(e.params).photo);
  return (c) => {
    const note = noter(c);
    if (note === null || !Number.isFinite(note)) throw new Error(`${e.nom} : note absente ou non finie`);
    return note;
  };
}

export function contexteDe(e: Espace, forcerValidation?: 'reference'): ContexteTravailleur {
  return initialiserTravailleur({ params: e.params, startedAt: Date.now(), compartiments: encoderCompartiments(e.prepared, e.bucketsA, e.bucketsB),
    ...(forcerValidation ? { forcerValidation } : {}) });
}

/** Les colonnes de saut d'un espace ; `seuil` n'ancre que la clé d'une borne par table. */
export function notesDe(e: Espace, ctx: ContexteTravailleur, seuil = 0): NotesDeSaut {
  const notes = notesDuSeuil(ctx, seuil);
  if (!notes) throw new Error(`${e.nom} : aucune borne de note`);
  return notes;
}

const vue32 = new Float32Array(1);
const bits32 = new Uint32Array(vue32.buffer);
/** Le flottant simple précision qui précède `x` (fini, simple précision). */
function precedent32(x: number): number {
  vue32[0] = x;
  if (vue32[0] > 0) bits32[0]--;
  else if (vue32[0] < 0) bits32[0]++;
  else { vue32[0] = -1; bits32[0] = 0x80000001; }
  return vue32[0];
}

/* --------------------------------------------------------------------------
 * 1. Colonnes de saut
 * ----------------------------------------------------------------------- */

function testColonnes(e: Espace): void {
  const ct = encoderCompartiments(e.prepared, e.bucketsA, e.bucketsB);
  const nA = ct.A.debut[ct.A.debut.length - 1];
  const nC = ct.B.debut.length - 1;
  const nB = ct.B.debut[nC];
  const rng = mulberry32(11);
  // Signes, zéros, valeurs qui ne tombent pas juste en simple précision, grandes et minuscules.
  const posees = [0, -0, 1e-30, -1e-30, 0.1, -0.1, 1 / 3, 123456.789, -98765.4321, 1e29, -1e29, 16777217, -16777217];
  const parts = Float64Array.from({ length: nB }, () => (rng() < 0.5 ? posees[Math.floor(rng() * posees.length)] : (rng() - 0.5) * 10 ** Math.floor(rng() * 12 - 4)));
  const notes = construireNotesDeSaut(ct, new Float64Array(nA), parts);
  if (!notes) throw new Error('colonnes de saut refusées sur des parts finies');
  let arrondis = 0, tries = 0, permutations = 0, maxima = 0;
  for (let g = 0; g < nB; g++) {
    const b = notes.b[g];
    // Le plus petit flottant simple précision qui vaut au moins la part.
    if (b >= parts[g] && (b === parts[g] || precedent32(b) < parts[g])) arrondis++;
  }
  for (let i = 0; i < nC; i++) {
    const off = ct.B.debut[i];
    const n = ct.B.debut[i + 1] - off;
    let croissant = true;
    const vus = new Uint8Array(n);
    let permutation = true;
    let max = -Infinity;
    for (let p = 0; p < n; p++) {
      if (p > 0 && notes.tri[off + p - 1] > notes.tri[off + p]) croissant = false;
      const j = notes.perm[off + p];
      if (j < 0 || j >= n || vus[j]++ || !Object.is(notes.tri[off + p], notes.b[off + j])) permutation = false;
      if (notes.b[off + p] > max) max = notes.b[off + p];
    }
    if (croissant) tries++;
    if (permutation) permutations++;
    if (notes.maxB[i] === max) maxima++;
  }
  egal([arrondis, tries, permutations, maxima], [nB, nC, nC, nC],
    `${e.nom} : ${nB} parts arrondies vers le haut au plus près, ${nC} compartiments triés, permutations entières, maximum par compartiment`);
  const avec = (g: number, v: number) => { const p = parts.slice(); p[g] = v; return p; };
  ok([NaN, Infinity, -Infinity, 1e31].every((v) => construireNotesDeSaut(ct, new Float64Array(nA), avec(nB - 1, v)) === null)
    && construireNotesDeSaut(ct, new Float64Array(nA).fill(NaN), parts) === null,
    `${e.nom} : une part absente, infinie ou sans borne refuse les colonnes (aucun saut, la recherche continue)`);
  let leve = false;
  try { construireNotesDeSaut(ct, new Float64Array(nA), parts.slice(1)); } catch { leve = true; }
  ok(leve, `${e.nom} : des parts d'une autre longueur que les demi-builds lèvent`);
}

/* --------------------------------------------------------------------------
 * 2. Ligne par ligne
 * ----------------------------------------------------------------------- */

interface Exerce {
  lignesSousSeuil: number;
  lignesSautees: number;
  noteLaPlusSelective: number;
  statLaPlusSelective: number;
  balayage: number;
  blocsSautes: number;
  blocsTriesSautes: number;
  frontieres: number;
}

/** Au plus ce nombre de lignes par espace : les grands espaces sont échantillonnés à pas régulier. */
const LIGNES_PAR_ESPACE = 1200;

function testLignes(e: Espace, exerce: Exerce): { cas: number; ecarts: number } {
  const ctx = contexteDe(e);
  const notes = notesDe(e, ctx);
  const { ct, c, L, H, comptes, ordre, sortie } = ctx;
  const m = ct.m;
  const reference = new Int32Array(sortie.length);
  const lignes: [number, number, number][] = [];
  for (const [iA, iB] of ordreDesCompartiments(e.bucketsA, e.bucketsB)) {
    const bA = e.bucketsA[iA];
    const bB = e.bucketsB[iB];
    if (bB.combos.length === 0 || !paireDeCompartimentsOuverte(e.prepared, bA, bB)) continue;
    for (let a = 0; a < bA.combos.length; a++) if (comboAOuvert(e.prepared, bA.combos[a], bB)) lignes.push([iA, a, iB]);
  }
  const pas = Math.max(1, Math.ceil(lignes.length / LIGNES_PAR_ESPACE));
  const rng = mulberry32(31);
  let cas = 0, ecarts = 0;
  for (let l = 0; l < lignes.length; l += pas) {
    const [iA, a, iB] = lignes[l];
    const off = ct.B.debut[iB];
    const n = ct.B.debut[iB + 1] - off;
    seuilsLigne(c, ct.A, ct.A.debut[iA] + a, L, H);
    const tous = Array.from(reference.subarray(0, survivantsLigne(ct, iB, L, H, reference, comptes, ordre, compteursVides())));
    // Par stat, combien de comboB dans ]L, H] : ce qui dit qui est la plus sélective.
    let moinsParStat = Infinity;
    for (let kk = 0; kk < m; kk++) {
      let compte = 0;
      for (let j = 0; j < n; j++) {
        const w = ct.B.W[(off + j) * m + kk];
        if (w > L[kk] && w <= H[kk]) compte++;
      }
      moinsParStat = Math.min(moinsParStat, compte);
    }
    const tiree = notes.tri[off + Math.floor(rng() * n)];
    const haute = notes.tri[off + Math.min(n - 1, Math.floor(n * 0.97))];
    const max = notes.maxB[iB];
    // Une part exacte (la paire à égalité est sautée), juste dessous (elle reste), les extrêmes.
    for (const Ln of [-Infinity, tiree, precedent32(tiree), haute, precedent32(max), max, Infinity]) {
      const attendu = tous.filter((j) => notes.b[off + j] > Ln);
      let parNote = 0;
      for (let j = 0; j < n; j++) if (notes.b[off + j] > Ln) parNote++;
      if (Ln === tiree || Ln === max) exerce.frontieres++;
      for (const forcer of [undefined, 'dichotomie', 'lineaire'] as const) {
        const compteurs = compteursVides();
        const nSurv = survivantsLigneSousSeuil(ct, notes, iB, L, H, Ln, sortie, comptes, ordre, compteurs, forcer);
        cas++;
        if (nSurv !== attendu.length || attendu.some((j, s) => sortie[s] !== j)) ecarts++;
        exerce.lignesSousSeuil += compteurs.lignesSousSeuil;
        exerce.lignesSautees += compteurs.lignesSautees;
        exerce.blocsSautes += compteurs.blocsSautes;
        exerce.blocsTriesSautes += compteurs.blocsTriesSautes;
        const filtre = attendu.length < tous.length;
        if (compteurs.lignesDichotomie && parNote <= moinsParStat && attendu.length > 0) exerce.noteLaPlusSelective++;
        if (compteurs.lignesDichotomie && parNote > moinsParStat && filtre) exerce.statLaPlusSelective++;
        if (compteurs.lignesLineaires && filtre) exerce.balayage++;
      }
    }
  }
  return { cas, ecarts };
}

/* --------------------------------------------------------------------------
 * 3. Bornes
 * ----------------------------------------------------------------------- */

export const cleDe = (ids: ArrayLike<number>, debut: number) => `${ids[debut]},${ids[debut + 1]},${ids[debut + 2]}`;

/** Chaque build collecté, sa note et sa borne : jamais sauté à un seuil égal à sa note. */
function testBornes(e: Espace, objective: Objective): { builds: number; sautes: number; inconnus: number; sousLaNote: number; plusGrandJeu: number; atteintes: number } {
  const ctx = contexteDe(e);
  const notes = notesDe(e, ctx);
  const noter = noterPour(e);
  const indexA = new Map<string, number>();
  const indexB = new Map<string, number>();
  for (let g = 0; 3 * g < ctx.ct.A.ids.length; g++) indexA.set(cleDe(ctx.ct.A.ids, 3 * g), g);
  for (let g = 0; 3 * g < ctx.ct.B.ids.length; g++) indexB.set(cleDe(ctx.ct.B.ids, 3 * g), g);
  const complet = drain(apparierRapide(e.prepared, e.bucketsA, e.bucketsB));
  let sautes = 0, inconnus = 0, sousLaNote = 0, plusGrandJeu = 0, atteintes = 0;
  for (const candidat of complet.candidates) {
    const ga = indexA.get(cleDe(candidat.runeIds, 0));
    const gb = indexB.get(cleDe(candidat.runeIds, 3));
    if (ga === undefined || gb === undefined) { inconnus++; continue; }
    const note = noter(candidat);
    if (notes.b[gb] <= seuilDeLigne(note, notes.a[ga])) sautes++;
    const jeu = notes.a[ga] + notes.b[gb] - note;
    // Vitesse : des entiers, la borne ne passe jamais sous la note. Efficience : à l'arrondi des sommes près.
    if (objective === 'vitesse' ? jeu < 0 : jeu < -1e-9 * (Math.abs(note) + 1)) sousLaNote++;
    if (jeu === 0) atteintes++;
    plusGrandJeu = Math.max(plusGrandJeu, jeu);
  }
  return { builds: complet.candidates.length, sautes, inconnus, sousLaNote, plusGrandJeu, atteintes };
}

/* --------------------------------------------------------------------------
 * 4. Bout en bout
 * ----------------------------------------------------------------------- */

/** Les `k` premiers par (note décroissante, arrivée), rendus dans l'ordre d'arrivée : ce que garde la sélection. */
function meilleurs(notes: readonly number[], k: number): number[] {
  const ordre = notes.map((_, i) => i).sort((x, y) => (notes[x] === notes[y] ? x - y : notes[y] > notes[x] ? 1 : -1));
  return ordre.slice(0, k).sort((x, y) => x - y);
}

/** La `k`-ième meilleure note reçue : un seuil que `k` builds reçus atteignent. */
class Kieme {
  private readonly notes: number[] = [];
  constructor(private readonly k: number) {}
  recevoir(note: number): void {
    if (this.notes.length < this.k) this.notes.push(note);
    else if (note > this.notes[this.k - 1]) this.notes[this.k - 1] = note;
    else return;
    this.notes.sort((x, y) => y - x);
  }
  get valeur(): number { return this.notes.length === this.k ? this.notes[this.k - 1] : -Infinity; }
}

const texte = (c: BuildCandidate) => JSON.stringify(c);

/** `partiel` garde l'ordre de `complet`, sans y ajouter rien. */
function estSousSuite(partiel: readonly string[], complet: readonly string[]): boolean {
  let p = 0;
  for (let i = 0; i < complet.length && p < partiel.length; i++) if (complet[i] === partiel[p]) p++;
  return p === partiel.length;
}

interface Reference { textes: string[]; notes: number[]; explored: number; visitees: number }

function referenceDe(e: Espace, noter: (c: BuildCandidate) => number): Reference {
  const complet = drain(apparierRapide(e.prepared, e.bucketsA, e.bucketsB));
  return { textes: complet.candidates.map(texte), notes: complet.candidates.map(noter), explored: complet.explored, visitees: complet.visitees };
}

/** Les `k` gardés d'un flux de builds, comparés à ceux de la recherche entière. */
function memesGardes(ref: Reference, candidats: readonly BuildCandidate[], noter: (c: BuildCandidate) => number, k: number): boolean {
  const textes = candidats.map(texte);
  const attendus = meilleurs(ref.notes, k).map((i) => ref.textes[i]);
  const obtenus = meilleurs(candidats.map(noter), k).map((i) => textes[i]);
  return obtenus.length === attendus.length && obtenus.every((t, i) => t === attendus[i]) && estSousSuite(textes, ref.textes);
}

/**
 * Une recherche séquentielle qui suit un seuil : monté à chaque point de
 * passage sur la `k`-ième meilleure note reçue, ou posé d'avance (`connu`).
 */
export function suivre(e: Espace, objectif: Objective, noter: (c: BuildCandidate) => number, k: number, forcer: 'dichotomie' | 'lineaire' | undefined, connu?: number) {
  const source = new SeuilDeNote();
  if (connu !== undefined) source.relever(connu);
  const kieme = new Kieme(k);
  let vus = 0;
  const gen = apparierRapide(e.prepared, e.bucketsA, e.bucketsB, {
    auDela: { seuil: source, objectif, horsRecherche: e.params.noteHorsRecherche }, ...(forcer ? { forcerChemin: forcer } : {}) });
  let pas = gen.next();
  while (!pas.done) {
    for (; vus < pas.value.candidates.length; vus++) kieme.recevoir(noter(pas.value.candidates[vus]));
    if (connu === undefined) source.relever(kieme.valeur);
    pas = gen.next();
  }
  return pas.value;
}

const PLAFONDS = [1, 7, 60];

export function testSequentiel(espaces: EspaceNote[], objective: Objective): void {
  let cas = 0, divergences = 0, comptesFaux = 0, avecSauts = 0, lignesSousSeuil = 0, pairesSousProduit = 0, pairesSousTable = 0, pairesSousRetenue = 0, buildsSousNote = 0;
  const plafonnee = espaces.every((e) => e.params.plafondEfficience != null);
  const premieres: string[] = [];
  espaces.forEach((e, rang) => {
    const noter = noterPour(e);
    const ref = referenceDe(e, noter);
    const k = PLAFONDS[rang % PLAFONDS.length];
    const juger = (libelle: string, r: ReturnType<typeof suivre>) => {
      cas++;
      if (!memesGardes(ref, r.candidates, noter, k)) {
        divergences++;
        if (premieres.length < 3) premieres.push(`${e.nom}, ${libelle}, plafond ${k}`);
      }
      if (r.explored !== ref.explored || r.truncated || r.visitees > ref.visitees || r.visitees + r.sautees !== r.traitees) comptesFaux++;
      if (r.candidates.length < ref.textes.length) avecSauts++;
      lignesSousSeuil += r.compteurs.lignesSousSeuil;
      pairesSousProduit += r.compteurs.pairesSousProduit;
      pairesSousTable += r.compteurs.pairesSousTable;
      pairesSousRetenue += r.compteurs.pairesSousRetenue;
      buildsSousNote += r.compteurs.buildsSousNote;
    };
    for (const forcer of [undefined, 'dichotomie', 'lineaire'] as const) juger(`au fil, chemin ${forcer ?? 'automatique'}`, suivre(e, objective, noter, k, forcer));
    // Le seuil le plus haut encore valable, dès la première ligne : la note du dernier gardé de la recherche entière.
    if (ref.notes.length >= k) juger('seuil connu d’avance', suivre(e, objective, noter, k, undefined, Math.min(...meilleurs(ref.notes, k).map((i) => ref.notes[i]))));
  });
  egal(divergences, 0, `${objective} : ${cas} recherches séquentielles sous seuil, mêmes builds gardés que la recherche entière, dans le même ordre${premieres.length ? ` — ${premieres.join(' ; ')}` : ''}`);
  egal(comptesFaux, 0, `${objective} : paires traitées inchangées, jamais plus de paires visitées, aucune troncature`);
  ok(avecSauts > cas / 4 && lignesSousSeuil > 0, `${objective} : le seuil a fait sauter des builds dans ${avecSauts} recherches sur ${cas} (${lignesSousSeuil} lignes entières)`);
  // Seule une borne en produit repasse les survivants de la somme au seuil lui-même.
  ok(objective === 'ehp' ? pairesSousProduit > 0 : pairesSousProduit === 0,
    `${objective} : ${pairesSousProduit} paires que la somme laissait passer écartées par le produit`);
  // Seule une borne par table relit chaque survivant dans la table.
  ok(objective === 'degats_reels' ? pairesSousTable > 0 : pairesSousTable === 0, `${objective} : ${pairesSousTable} paires que la clé laissait passer écartées par la table`);
  // Seule « Plafonner l'efficience » retire à la mesure brute la retenue que la paire subit au moins.
  ok(plafonnee ? pairesSousRetenue > 0 : pairesSousRetenue === 0, `${objective} : ${pairesSousRetenue} paires que la mesure brute laissait passer écartées par la retenue`);
  // PV effectifs et Dégâts réels notent chaque build valide avant de le collecter, l'Efficience plafonnée lit sa mesure ; Efficience et Vitesse se lisent dans une colonne du bloc.
  ok(plafonnee || NOTES_A_L_APPARIEMENT.includes(objective) ? buildsSousNote > 0 : buildsSousNote === 0,
    `${objective} : ${buildsSousNote} builds valides laissés hors de la collecte par leur note`);
}

// Des Workers simulés dans le processus, qui rendent leurs morceaux dans le
// désordre et reçoivent le seuil comme les vrais (`relever`).
function lancerSimule(rng: () => number, sansSeuil = false): LancerTravailleur {
  return (init: InitTravailleur) => {
    const ctx = initialiserTravailleur(structuredClone(init));
    let rappel: (r: ResultatMorceau) => void = () => {};
    return {
      envoyer: (m: Morceau) => {
        const copie = structuredClone(m);
        setTimeout(() => rappel(structuredClone(traiterMorceau(ctx, copie))), Math.floor(rng() * 4));
      },
      surMessage: (r) => {
        rappel = r;
      },
      surErreur: () => {},
      arreter: () => {},
      ...(sansSeuil ? {} : { relever: (valeur: number) => { if (valeur > ctx.seuil) ctx.seuil = valeur; } }),
      terminer: () => {},
    };
  };
}

export async function testMorceaux(espaces: EspaceNote[], objective: Objective): Promise<void> {
  let cas = 0, divergences = 0, comptesFaux = 0, avecSauts = 0, pairesSousProduit = 0, pairesSousTable = 0, pairesSousRetenue = 0, buildsSousNote = 0;
  const plafonnee = espaces.every((e) => e.params.plafondEfficience != null);
  const premieres: string[] = [];
  const rng = mulberry32(73);
  let temoin = false;
  for (const [rang, e] of espaces.entries()) {
    const noter = noterPour(e);
    const ref = referenceDe(e, noter);
    const k = PLAFONDS[rang % PLAFONDS.length];
    if (ref.textes.length < 4 * k) continue;
    const total = totalPairCount(e.prepared, e.bucketsA, e.bucketsB);
    const lancer = async (params = e.params, sansSeuil = false) => {
      const source = new SeuilDeNote();
      const kieme = new Kieme(k);
      let vus = 0;
      return apparierObjetPourTest({
        params, prepared: e.prepared, bucketsA: e.bucketsA, bucketsB: e.bucketsB, totalPaires: total, travailleurs: 3,
        lancer: lancerSimule(rng, sansSeuil), startedAt: Date.now(), cibleMorceau: Math.max(1, Math.ceil(total / 37)), seuil: source,
        surProgression: (_traitees, candidats) => {
          for (; vus < candidats.length; vus++) kieme.recevoir(noter(candidats[vus]));
          source.relever(kieme.valeur);
        },
      });
    };
    const r = await lancer();
    cas++;
    if (!memesGardes(ref, r.candidates, noter, k)) {
      divergences++;
      if (premieres.length < 3) premieres.push(`${e.nom}, plafond ${k}`);
    }
    if (r.explored !== ref.explored || r.truncated) comptesFaux++;
    if (r.candidates.length < ref.textes.length) avecSauts++;
    pairesSousProduit += r.compteurs.pairesSousProduit;
    pairesSousTable += r.compteurs.pairesSousTable;
    pairesSousRetenue += r.compteurs.pairesSousRetenue;
    buildsSousNote += r.compteurs.buildsSousNote;
    if (!temoin) {
      // Hors d'une recherche au-delà du plafond, ou vers un Worker qui ne sait pas le recevoir, le seuil ne saute rien.
      temoin = true;
      const [horsPlafond, sansRelever] = [await lancer({ ...e.params, auDelaDuPlafond: false }), await lancer(e.params, true)];
      ok([horsPlafond, sansRelever].every((x) => x.candidates.length === ref.textes.length && x.candidates.every((c, i) => texte(c) === ref.textes[i])),
        `${objective}, ${e.nom} : sans « au-delà du plafond », ou sans réception du seuil par les Workers, la recherche rend tout`);
    }
  }
  egal(divergences, 0, `${objective} : ${cas} recherches en morceaux (3 Workers simulés, désordre) sous seuil, mêmes builds gardés, dans le même ordre${premieres.length ? ` — ${premieres.join(' ; ')}` : ''}`);
  egal(comptesFaux, 0, `${objective} : en morceaux, paires traitées inchangées, aucune troncature`);
  ok(cas >= 4 && avecSauts > cas / 2 && temoin, `${objective} : en morceaux, le seuil a fait sauter des builds dans ${avecSauts} recherches sur ${cas}`);
  // Les Workers passent par les mêmes filtres que la recherche séquentielle : le produit, puis la table et la note du build.
  ok(objective === 'ehp' ? pairesSousProduit > 0 : pairesSousProduit === 0,
    `${objective} : en morceaux, ${pairesSousProduit} paires que la somme laissait passer écartées par le produit`);
  ok(objective === 'degats_reels' ? pairesSousTable > 0 : pairesSousTable === 0, `${objective} : en morceaux, ${pairesSousTable} paires que la clé laissait passer écartées par la table`);
  ok(plafonnee ? pairesSousRetenue > 0 : pairesSousRetenue === 0, `${objective} : en morceaux, ${pairesSousRetenue} paires que la mesure brute laissait passer écartées par la retenue`);
  ok(plafonnee || NOTES_A_L_APPARIEMENT.includes(objective) ? buildsSousNote > 0 : buildsSousNote === 0,
    `${objective} : en morceaux, ${buildsSousNote} builds valides laissés hors de la collecte par leur note`);
}

/* --------------------------------------------------------------------------
 * 5. La colonne `note` des blocs
 * ----------------------------------------------------------------------- */

const cleDuBuild = (c: BuildCandidate) => `${c.runeIds.join(',')}|${c.stats.map((s) => s.total).join(',')}`;

/**
 * La colonne `note` que l'appariement remplit pour PV effectifs et Dégâts
 * réels : la note de `noteDuLancement` de chaque build collecté, au bit près,
 * que la borne de l'espace soit tenue ou refusée, en séquentiel comme par les
 * morceaux d'un Worker. Sous un seuil connu d'avance, la collecte est
 * exactement les builds dont la note le dépasse.
 * Aucune colonne hors d'une recherche au-delà du plafond, sans ce que la note
 * lit hors de la recherche, ni pour Efficience et Vitesse.
 */
export function testColonneDeNote(espaces: EspaceNote[], objective: Objective): void {
  let builds = 0, blocs = 0, ecarts = 0, sansColonne = 0, sousSeuil = 0, ecartsSousSeuil = 0, ecartes = 0, colonnesEnTrop = 0;
  const distinctes = new Set<number>();
  const fautifs: string[] = [];
  for (const e of espaces) {
    const noter = noterPour(e);
    const hors = e.params.noteHorsRecherche;
    const collecter = (auDela?: { objectif: Objective; horsRecherche?: SearchParams['noteHorsRecherche']; seuil?: SeuilDeNote }) =>
      drain(apparierRapide(e.prepared, e.bucketsA, e.bucketsB, { collecte: creerColonnesCandidats(), ...(auDela ? { auDela } : {}) })).candidates.blocs;
    const reference = drain(apparierRapide(e.prepared, e.bucketsA, e.bucketsB)).candidates;
    const notes = reference.map(noter);
    // Chaque ligne du flux : le build attendu à cette place, et sa note dans la colonne du bloc.
    const comparer = (flux: BlocCandidats[], attendus: number[]): number => {
      let lignes = 0, faux = 0;
      for (const b of flux) {
        blocs++;
        if (!b.note) { sansColonne++; lignes += b.longueur; continue; }
        for (let i = 0; i < b.longueur; i++, lignes++) {
          const o = attendus[lignes];
          if (o === undefined || cleDuBuild(candidatDuBloc(b, i)) !== cleDuBuild(reference[o]) || !Object.is(b.note[i], notes[o])) faux++;
          else distinctes.add(b.note[i]);
        }
      }
      return faux + Math.abs(lignes - attendus.length);
    };
    const tous = notes.map((_, o) => o);
    // Par le chemin des Workers aussi : les morceaux du plan, dans son ordre, chacun avec la note de son contexte.
    const total = totalPairCount(e.prepared, e.bucketsA, e.bucketsB);
    const morceaux = planifierMorceaux(e.prepared, e.bucketsA, e.bucketsB, Math.max(1, Math.ceil(total / 7)));
    const enMorceaux = (ctx: ContexteTravailleur) => morceaux.flatMap((m) => {
      const gen = parcourirMorceau(ctx, m, creerColonnesCandidats());
      const flux: BlocCandidats[] = [];
      // Un morceau rend ses blocs pleins en route, puis le reste à sa fin.
      for (let pas = gen.next(false); ; pas = gen.next(false)) {
        if (pas.value) flux.push(...pas.value.candidats.blocs);
        if (pas.done) return flux;
      }
    });
    const faux = comparer(collecter({ objectif: objective, horsRecherche: hors }), tous) + comparer(enMorceaux(contexteDe(e)), tous);
    builds += notes.length; ecarts += faux;
    if (faux && fautifs.length < 3) fautifs.push(e.nom);
    if (e === espaces[0]) {
      // Sans seuil, un build validé est collecté quelle que soit sa note : avant sa première réduction, la sélection garde tout.
      const sansFond = contexteDe(e);
      sansFond.exacte = () => -Infinity;
      const flux = enMorceaux(sansFond);
      ok(flux.reduce((t, b) => t + b.longueur, 0) === notes.length && flux.every((b) => b.note !== undefined && b.note.every((v) => v === -Infinity)),
        `${e.nom} : sans seuil, des builds notés −∞ sont tous collectés (${notes.length})`);
    }

    // Un seuil entre deux notes voisines, au plus près du milieu, loin de l'une et de l'autre : aucune note dans la marge d'arrondi du seuil.
    const triees = [...new Set(notes)].sort((x, y) => x - y);
    const entre = (j: number) => (triees[j - 1] + triees[j]) / 2;
    const libre = (j: number) => j >= 1 && j < triees.length && seuilDeProduit(entre(j)) > triees[j - 1] && entre(j) < triees[j];
    const milieu = triees.length >> 1;
    const rang = Array.from({ length: triees.length }, (_, d) => [milieu + d, milieu - d]).flat().find(libre);
    if (rang !== undefined) {
      const connu = entre(rang);
      const source = new SeuilDeNote();
      source.relever(connu);
      const attendus = notes.flatMap((note, o) => (note > connu ? [o] : []));
      sousSeuil++; ecartes += notes.length - attendus.length;
      ecartsSousSeuil += comparer(collecter({ objectif: objective, horsRecherche: hors, seuil: source }), attendus);
    }

    for (const flux of [collecter(), collecter({ objectif: objective }), collecter({ objectif: 'efficience', horsRecherche: hors }), collecter({ objectif: 'vitesse', horsRecherche: hors })]) {
      if (flux.some((b) => b.note !== undefined) || flux.reduce((t, b) => t + b.longueur, 0) !== notes.length) colonnesEnTrop++;
    }
  }
  egal([ecarts, sansColonne], [0, 0],
    `${objective} : sur ${builds} builds de ${espaces.length} espaces, chaque bloc collecté porte la note du lancement de chacun de ses builds, au bit près${fautifs.length ? ` — ${fautifs.join(' ; ')}` : ''}`);
  ok(builds > 500 * espaces.length && distinctes.size > 100 * espaces.length, `${objective} : ${distinctes.size} notes distinctes lues dans ${blocs} blocs`);
  egal(ecartsSousSeuil, 0, `${objective} : sous un seuil connu d’avance, la collecte est exactement les builds dont la note le dépasse, chacun avec sa note`);
  ok(sousSeuil === espaces.length && ecartes > builds / 4, `${objective} : ${sousSeuil} espaces sous seuil, ${ecartes} builds laissés hors de la collecte`);
  egal(colonnesEnTrop, 0,
    `${objective} : aucune colonne \`note\` hors d’une recherche au-delà du plafond, sans ce que la note lit hors de la recherche, ni pour Efficience et Vitesse`);
}

/* --------------------------------------------------------------------------
 * 6. PV effectifs : la borne en produit
 * ----------------------------------------------------------------------- */

// Des bases qui ne tombent pas juste : le `ceil` du bonus en % et celui de l'aura arrondissent tous deux.
const BASE_PV = { hp: 10013, atk: 707, def: 607, spd: 101, cr: 15, cd: 50, res: 15, acc: 0 };
/** Ce que la note « PV effectifs » lit d'un set : bonus de PV et de DEF en %, auras de PV et de DEF, joker. */
const SETS_PV = ['violent', 'will', 'energy', 'guard', 'enhance', 'determination', 'intangible'];
const AURAS: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, setsAuraExternes: [{ set: 'enhance', nombre: 2 }, { set: 'determination', nombre: 1 }] };
/** Le lead entre, avec les auras, dans l'assiette de l'effet unique d'une relique (`statsDebutCombat`). */
const LEAD: DamageSetup = { ...AURAS, leaderSkill: { stat: 'HP', pct: 33 } };
const relique = (type: number, tranche: number, percent: number, code = 100): RelicDetail => ({ id: 800 + type, upgrade: 9, main: { code, value: 12 }, unique: { type, tranche, percent } });
const artefact = (kind: 'element' | 'archetype', code: number, value: number): ArtifactDetail => ({
  id: 0, kind, ...(kind === 'element' ? { element: 'fire' as const } : { archetype: 'attack' as const }), level: 15, rarity: 5, main: { code, value }, subs: [],
});

export interface CasPv {
  nom: string;
  base?: SearchParams['base'];
  /** Un pool écrit à la main ; sans lui, un pool tiré. */
  pool?: RuneDetail[];
  setup?: DamageSetup;
  relic?: RelicDetail;
  /** La relique est cherchée (`relicContext` en mode `recherche`) : la note ne lit aucun effet unique. */
  chercher?: boolean;
  sets?: string[];
  minStats?: BuildRequirement['minStats'];
  artifacts?: ArtifactDetail[];
  parEmplacement?: number;
  /** Les sets du pool tiré ; sans eux, `SETS_PV`. */
  setsDuPool?: string[];
}

/** Chaque terme de la note, seul puis mêlé : bonus et auras de set, artéfacts, effet unique de chaque groupe et sur chaque assiette. */
const CAS_PV: CasPv[] = [
  { nom: 'sans aura externe ni relique' },
  { nom: 'auras externes de PV et de DEF', setup: AURAS },
  { nom: 'set demandé et minimum de VIT', setup: AURAS, sets: ['violent'], minStats: { spd: 130 }, parEmplacement: 8 },
  { nom: 'artéfacts portés', artifacts: [artefact('element', 100, 1500), artefact('archetype', 102, 100)] },
  { nom: 'ténacité selon les PV, lead de PV', relic: relique(6, 4000, 3), setup: LEAD },
  { nom: 'ténacité selon la DEF', relic: relique(5, 300, 2, 102) },
  { nom: 'éternité selon les PV', relic: relique(12, 5000, 4) },
  { nom: 'éternité selon la VIT', relic: relique(11, 40, 3, 101) },
  { nom: 'origine selon la DEF', relic: relique(15, 250, 3, 102), setup: AURAS },
  { nom: 'origine selon l’ATQ', relic: relique(13, 300, 2) },
  { nom: 'relique cherchée', relic: relique(6, 4000, 3), chercher: true },
  { nom: 'effet unique hors de la note', relic: relique(3, 4000, 3) },
  // Six runes d'un set d'aura : trois auras propres dans l'assiette de l'effet unique, plus qu'une tranche.
  { nom: 'ténacité selon les PV, trois auras propres de PV', relic: relique(6, 2000, 1), setsDuPool: ['enhance'], parEmplacement: 4 },
  { nom: 'ténacité selon la DEF, trois auras propres de DEF', relic: relique(5, 120, 1, 102), setsDuPool: ['determination'], parEmplacement: 4 },
  { nom: 'ténacité selon l’ATQ, trois auras propres d’ATQ', relic: relique(4, 150, 1), setsDuPool: ['fight'], parEmplacement: 4 },
  // Deux sets demandés qui prennent les six emplacements : le bonus de PV du set demandé est le même dans chaque build, aucun autre set ne s'active.
  { nom: 'deux sets demandés, aucun emplacement libre', setup: AURAS, sets: ['violent', 'energy'], setsDuPool: ['violent', 'energy', 'guard', 'enhance', 'intangible'], parEmplacement: 8 },
  // Un set de deux pièces demandé : il s'active d'une à trois fois, un autre deux fois au plus.
  { nom: 'set de PV demandé, quatre emplacements libres', sets: ['energy'], setsDuPool: ['energy', 'guard', 'determination', 'intangible'], parEmplacement: 6 },
  // Le lead et les compétences d'invocateur entrent dans la note même, sans relique.
  { nom: 'lead de PV, contenu de guilde', setup: { ...LEAD, summonerSkills: 'guilde' } },
  { nom: 'lead de DEF, contenu normal', setup: { ...AURAS, leaderSkill: { stat: 'Defense', pct: 44 } } },
];

/**
 * Un espace « PV effectifs » au-delà du plafond, avec la photo qui note ses
 * builds. Comme l'écran et le CLI, ses paramètres portent ce que la note lit
 * hors de la recherche (`noteHorsRechercheDe`). `retouche` modifie les
 * paramètres avant la photo.
 */
export function espacePv(cas: CasPv, graine: number, retouche: (params: SearchParams) => SearchParams = (p) => p): EspaceNote {
  const rng = mulberry32(graine);
  const pool = cas.pool ?? randomPool(rng, cas.parEmplacement ?? 5, cas.setsDuPool ?? SETS_PV);
  const relicContext = cas.chercher && cas.relic
    ? resoudreContexteRelique({ mode: 'recherche', principale: 'libre', type: 'libre', seuil: 6 }, cas.relic, [cas.relic, relique(12, 5000, 4, 102)])
    : undefined;
  const params = retouche({
    base: cas.base ?? BASE_PV, artifacts: cas.artifacts ?? [], pool, requirement: { sets: cas.sets ?? [], minStats: cas.minStats ?? {} }, metric: 'eff',
    objective: 'ehp', maxMs: Infinity, maxCollected: Infinity, slotFilterCap: 80, auDelaDuPlafond: true,
    ...(cas.relic ? { relic: cas.relic } : {}), ...(relicContext ? { relicContext } : {}),
  });
  const setup = cas.setup ?? DEFAULT_DAMAGE_SETUP;
  const fiche = { base: params.base, runes: [], artifacts: params.artifacts, relic: params.relic };
  const photo = contexteResultat({ params, fiche, realDamage: null, damageSetup: setup, exclusive: { setup, element: 'fire' },
    signature: 'pv effectifs', idInventaire: 0, idEspece: null, toutVerifier: false, resolution: null });
  const e = construire(`PV effectifs, ${cas.nom}`, { ...params, noteHorsRecherche: noteHorsRechercheDe(photo) });
  if (!e) throw new Error(`PV effectifs, ${cas.nom} : préparation vide`);
  return { ...e, photo };
}

export const espacesPv = (): EspaceNote[] => CAS_PV.map((cas, i) => espacePv(cas, 9000 + i));

const runeJuste = (id: number, slot: number, main: [number, number], subs: [number, number][]): RuneDetail => ({
  id, slot, set: 'violent', rank: 6, rarity: 5, level: 15, main: { code: main[0], value: main[1] }, subs: subs.map(([code, value]) => ({ code, value })),
});

/**
 * Un cas où chaque `ceil` de la note arrondit de presque un point : 77 % de
 * 5 013 PV font 3 860,01 et 108 % (invocateur et onze auras) 5 414,04 ; 77 % de
 * 1 013 DEF font 780,01 et 108 % 1 094,04. Les runes d'identifiant impair portent ensemble 77 % de PV
 * et 77 % de DEF, sans bonus de set : la borne de leur build ne dépasse sa
 * note que des restes de ces quatre arrondis, et un point retiré à l'un des
 * majorants la fait passer dessous.
 */
const CAS_JUSTE: CasPv = {
  nom: 'arrondis au plus juste',
  base: { ...BASE_PV, hp: 5013, def: 1013 },
  setup: { ...DEFAULT_DAMAGE_SETUP, setsAuraExternes: [{ set: 'enhance', nombre: 11 }, { set: 'determination', nombre: 11 }] },
  pool: [
    runeJuste(1, 1, [3, 160], [[2, 7], [6, 7]]), runeJuste(2, 1, [3, 160], [[2, 9], [6, 4]]),
    runeJuste(3, 2, [2, 63], [[5, 30]]), runeJuste(4, 2, [2, 63], [[1, 250]]),
    runeJuste(5, 3, [5, 160], [[2, 7], [6, 7]]), runeJuste(6, 3, [5, 160], [[2, 4], [6, 9]]),
    runeJuste(7, 4, [6, 63], [[1, 300]]), runeJuste(8, 4, [6, 63], [[5, 25]]),
    runeJuste(9, 5, [1, 2448], [[5, 30]]), runeJuste(10, 5, [1, 2448], [[2, 5]]),
    runeJuste(11, 6, [4, 63], [[1, 300], [5, 30]]), runeJuste(12, 6, [4, 63], [[6, 6]]),
  ],
};

/** La relaxation en somme et le seuil du produit, sur des facteurs tirés. */
function testSeuilsDuProduit(): void {
  const rng = mulberry32(53);
  let cas = 0, sautesATort = 0, gardesATort = 0, produitsATort = 0;
  for (let t = 0; t < 20000; t++) {
    const x = 1 + rng() * 10 ** Math.floor(rng() * 6);
    const lambda = 10 ** (rng() * 4 - 2);
    // Une fois sur trois, le rapport qui rend la relaxation exacte (`y / x = λ²`).
    const y = t % 3 === 0 ? lambda * lambda * x : 1 + rng() * 10 ** Math.floor(rng() * 6);
    const [a, b, produit] = [lambda * x, y / lambda, x * y];
    for (const seuil of [produit * (1 - 1e-7), produit * (1 - 1e-12), produit - 1e-3]) {
      cas++;
      // Un produit qui dépasse le seuil n'est écarté ni par la somme, ni par le produit.
      if (produit > seuil && b <= seuilDeLigne(seuilDeSomme(seuil), a)) sautesATort++;
      if (produit > seuil && !(produit > seuilDeProduit(seuil))) produitsATort++;
    }
    // Au rapport exact, la somme écarte ce que le produit écarte, à la marge près (qui compte un terme absolu : produits d'au moins 1).
    if (produit < 1) continue;
    if (t % 3 === 0 && !(b <= seuilDeLigne(seuilDeSomme(produit * (1 + 1e-6)), a))) gardesATort++;
    if (!(produit <= seuilDeProduit(produit * (1 + 1e-6)))) produitsATort++;
  }
  egal([sautesATort, produitsATort, gardesATort], [0, 0, 0],
    `${cas} seuils : un produit au-dessus du seuil passe la somme et le produit ; à un millionième sous le seuil, il est écarté (somme : au rapport exact)`);
  egal([seuilDeSomme(0), seuilDeSomme(-3), seuilDeLigne(seuilDeSomme(0), 5), seuilDeSomme(4)], [-Infinity, -Infinity, -Infinity, 4],
    'un seuil nul ou négatif n’écarte aucune somme');
  ok(seuilDeProduit(0) < 0 && seuilDeProduit(-5) < -5 && seuilDeProduit(1e6) < 1e6 && seuilDeProduit(1e6) > 1e6 - 1, 'le seuil du produit reste juste sous le seuil');
}

/** Les facteurs des colonnes de saut et le filtre des survivants, sur des facteurs tirés. */
function testFiltreDuProduit(e: Espace): void {
  const ct = encoderCompartiments(e.prepared, e.bucketsA, e.bucketsB);
  const nA = ct.A.debut[ct.A.debut.length - 1];
  const nC = ct.B.debut.length - 1;
  const nB = ct.B.debut[nC];
  const rng = mulberry32(17);
  // Au moins 1 du côté A, parfois 0 du côté B : aucun produit nul.
  const tirer = (n: number, zeros: boolean) => Float64Array.from({ length: n }, () => (zeros && rng() < 0.1 ? 0 : 1 + rng() * 10 ** Math.floor(rng() * 6)));
  const f = { xA: tirer(nA, false), yA: tirer(nA, false), xB: tirer(nB, true), yB: tirer(nB, true) };
  const colonnes = (facteurs: typeof f) => construireNotesDeSaut(ct, new Float64Array(nA), new Float64Array(nB), facteurs);
  const produit = colonnes(f)?.produit;
  if (!produit) throw new Error('facteurs finis et positifs refusés');
  let arrondis = 0;
  for (const [exact, garde] of [[f.xB, produit.xB], [f.yB, produit.yB]] as const) {
    for (let g = 0; g < nB; g++) if (garde[g] >= exact[g] && (garde[g] === exact[g] || precedent32(garde[g]) < exact[g])) arrondis++;
  }
  egal(arrondis, 2 * nB, `${e.nom} : ${2 * nB} facteurs de B arrondis vers le haut au plus près`);
  const avec = (cle: keyof typeof f, v: number) => { const t = f[cle].slice(); t[0] = v; return { ...f, [cle]: t }; };
  ok((['xA', 'yA', 'xB', 'yB'] as const).every((cle) => [NaN, Infinity, -1e-9, 1e31].every((v) => colonnes(avec(cle, v)) === null)),
    `${e.nom} : un facteur absent, infini, négatif ou sans borne refuse les colonnes (aucun saut, la recherche continue)`);
  let leve = false;
  try { colonnes({ ...f, yB: f.yB.slice(1) }); } catch { leve = true; }
  ok(leve, `${e.nom} : des facteurs d'une autre longueur que les demi-builds lèvent`);

  let cas = 0, perdues = 0, gardeesATort = 0, desordres = 0, retirees = 0;
  for (let t = 0; t < 400; t++) {
    const ib = Math.floor(rng() * nC);
    const off = ct.B.debut[ib];
    const n = ct.B.debut[ib + 1] - off;
    const ga = Math.floor(rng() * nA);
    const locaux = Array.from({ length: n }, (_, j) => j).filter(() => rng() < 0.7);
    if (locaux.length === 0) continue;
    const exact = (j: number) => (f.xA[ga] + f.xB[off + j]) * (f.yA[ga] + f.yB[off + j]);
    const tire = exact(locaux[Math.floor(rng() * locaux.length)]);
    const sortie = new Int32Array(locaux.length);
    for (const seuil of [tire, tire * (1 + 1e-6), tire * (1 - 1e-6), 0, -5]) {
      sortie.set(locaux);
      const gardes = Array.from(sortie.subarray(0, survivantsAuDessusDuProduit(produit, ga, off, seuil, sortie, locaux.length)));
      cas++;
      retirees += locaux.length - gardes.length;
      if (locaux.some((j) => exact(j) > seuil && !gardes.includes(j))) perdues++;
      // L'arrondi simple précision des parts de B pèse moins d'un millionième.
      if (gardes.some((j) => exact(j) < seuil * (1 - 1e-6))) gardeesATort++;
      if (gardes.some((j, s) => !locaux.includes(j) || (s > 0 && gardes[s - 1] >= j))) desordres++;
    }
  }
  egal([perdues, gardeesATort, desordres], [0, 0, 0],
    `${e.nom} : ${cas} lignes filtrées, aucune paire au-dessus du seuil retirée, aucune paire nettement dessous gardée, ordre conservé`);
  ok(cas > 500 && retirees > 0, `${e.nom} : le filtre a retiré ${retirees} paires`);
}

/** Chaque build collecté, sa note et sa borne en produit : jamais sous la note, jamais sauté à un seuil égal à sa note. */
function testBornesPv(e: EspaceNote): { builds: number; inconnus: number; sousLaNote: number; sautes: number; plusProche: number; moyenne: number } {
  const ctx = contexteDe(e);
  const notes = notesDe(e, ctx);
  const p = notes.produit;
  if (!p) throw new Error(`${e.nom} : borne sans produit`);
  const noter = noterPour(e);
  const indexA = new Map<string, number>();
  const indexB = new Map<string, number>();
  for (let g = 0; 3 * g < ctx.ct.A.ids.length; g++) indexA.set(cleDe(ctx.ct.A.ids, 3 * g), g);
  for (let g = 0; 3 * g < ctx.ct.B.ids.length; g++) indexB.set(cleDe(ctx.ct.B.ids, 3 * g), g);
  const complet = drain(apparierRapide(e.prepared, e.bucketsA, e.bucketsB));
  let inconnus = 0, sousLaNote = 0, sautes = 0, plusProche = 0, somme = 0;
  for (const candidat of complet.candidates) {
    const ga = indexA.get(cleDe(candidat.runeIds, 0));
    const gb = indexB.get(cleDe(candidat.runeIds, 3));
    if (ga === undefined || gb === undefined) { inconnus++; continue; }
    const note = noter(candidat);
    const borne = (p.xA[ga] + p.xB[gb]) * (p.yA[ga] + p.yB[gb]);
    if (!(borne >= note)) sousLaNote++;
    if (notes.b[gb] <= seuilDeLigne(seuilDeSomme(note), notes.a[ga]) || !(borne > seuilDeProduit(note))) sautes++;
    plusProche = Math.max(plusProche, note / borne);
    somme += note / borne;
  }
  return { builds: complet.candidates.length, inconnus, sousLaNote, sautes, plusProche, moyenne: somme / Math.max(1, complet.candidates.length) };
}

/** Ce qui retire la borne : la recherche continue alors sans saut. */
function testRefusPv(): void {
  const cas = CAS_PV[1];
  const avec = espacePv(cas, 9100);
  const sansBorne = (e: Espace) => notesDuSeuil(contexteDe(e), 0) === null;
  const sansLeChamp = construire('sans le champ', { ...avec.params, noteHorsRecherche: undefined });
  ok(notesDuSeuil(contexteDe(avec), 0)?.produit != null && sansLeChamp !== null && sansBorne(sansLeChamp),
    'sans ce que la note lit hors de la recherche (`noteHorsRecherche`), aucune borne ; avec, une borne en produit');
  ok(sansBorne(construire('validation de référence', avec.params)!) === false && notesDuSeuil(contexteDe(avec, 'reference'), 0) === null,
    'validation de référence : aucune borne');

  // Deux runes sous le même identifiant : la note relit les runes par identifiant, le producteur ne répond de rien.
  const double = espacePv(cas, 9100, (p) => ({ ...p, pool: [...p.pool, { ...p.pool[0], slot: p.pool[0].slot === 1 ? 2 : 1 }] }));
  ok(double.params.noteHorsRecherche === undefined && noteHorsRechercheDe(avec.photo!) !== undefined && sansBorne(double),
    'deux runes du pool sous le même identifiant : le champ n’est pas posé, aucune borne');

  // Chaque rune de l'emplacement 1 retire de la DEF : des moitiés en retirent plus qu'elles n'en donnent, sans rendre aucun facteur négatif.
  const negatif = (p: SearchParams): SearchParams => ({ ...p, pool: p.pool.map((r) => (r.slot === 1 ? { ...r, subs: [{ code: 5, value: -400 }, ...r.subs.slice(1)] } : r)) });
  const retire = espacePv(cas, 9100, negatif);
  const efficience = construire('valeurs négatives, efficience', { ...retire.params, objective: 'efficience' });
  ok(retire.params.noteHorsRecherche !== undefined && sansBorne(retire) && efficience !== null && !sansBorne(efficience),
    'une moitié qui retire de la DEF : aucune borne pour PV effectifs (les autres objectifs gardent la leur)');
  const haut = new SeuilDeNote();
  haut.relever(1e15);
  const sousSeuil = drain(apparierRapide(retire.prepared, retire.bucketsA, retire.bucketsB, { auDela: { seuil: haut, objectif: 'ehp', horsRecherche: retire.params.noteHorsRecherche } }));
  const entier = drain(apparierRapide(retire.prepared, retire.bucketsA, retire.bucketsB));
  ok(entier.candidates.length > 0 && sousSeuil.visitees === entier.visitees && sousSeuil.compteurs.lignesSousSeuil === 0 && sousSeuil.compteurs.pairesSousProduit === 0,
    'sans borne, un seuil, même très haut, ne saute aucune paire');
  // La note de chaque build validé ne dépend pas de la borne : sous ce seuil, aucun n'entrerait dans la sélection.
  egal([sousSeuil.candidates.length, sousSeuil.compteurs.buildsSousNote], [0, entier.candidates.length],
    'sans borne, chaque build validé est noté, et celui que sa note laisse sous le seuil n’est pas collecté');
  const sansNote = drain(apparierRapide(retire.prepared, retire.bucketsA, retire.bucketsB, { auDela: { seuil: haut, objectif: 'ehp' } }));
  egal([sansNote.candidates.length, sansNote.compteurs.buildsSousNote], [entier.candidates.length, 0],
    'sans ce que la note lit hors de la recherche, aucun build n’est noté : tout est collecté');
  testColonneDeNote([retire], 'ehp');

  const refuse = (nom: string, c: CasPv) => ok(sansBorne(espacePv(c, 9100)), `${nom} : aucune borne`);
  refuse('aura externe négative', { nom: 'aura négative', setup: { ...DEFAULT_DAMAGE_SETUP, setsAuraExternes: [{ set: 'enhance', nombre: -1 }] } });
  refuse('lead négatif qui dépasse les compétences d’invocateur', { nom: 'lead de DEF négatif', setup: { ...DEFAULT_DAMAGE_SETUP, leaderSkill: { stat: 'Defense', pct: -40 } } });
  refuse('effet unique à pourcentage négatif', { nom: 'pourcentage négatif', relic: relique(12, 5000, -4) });
  refuse('effet unique à pourcentage négatif, première tranche au-dessus des bases', { nom: 'pourcentage négatif, tranche haute', relic: relique(12, 20000, -4) });
  refuse('lead négatif qui rend négatif l’apport de l’effet unique', { nom: 'lead négatif', relic: relique(6, 4000, 3), setup: { ...DEFAULT_DAMAGE_SETUP, leaderSkill: { stat: 'HP', pct: -200 } } });
  refuse('réduction des dégâts reçus qui peut atteindre 100 %', { nom: 'ténacité sans limite', relic: relique(6, 500, 5) });
}

/** La demande de recherche que le hook de l'écran envoie à son Worker pour le lancement de cette photo. */
export function demandeDuHook(photo: ContexteResultat): any {
  const ancienWorker = globalThis.Worker;
  const banc = monterRecherche();
  try {
    globalThis.Worker = banc.Fil as unknown as typeof Worker;
    banc.rendre().run(photo.recherche, photo, demandeClassementTest(photo.recherche).vue);
    const classeur = banc.fils.find((f: any) => f.url.pathname.includes('classement.worker'));
    const ouverture = classeur.envoyes.find((m: any) => m.type === 'ouvrir');
    classeur.onmessage({ data: { type: 'ouverte', versionSchema: 1, idRecherche: ouverture.idRecherche, idDemande: ouverture.idDemande } });
    const recherche = banc.fils.find((f: any) => f.url.pathname.includes('runeBuildOptim.worker'));
    const demande = recherche?.envoyes.find((m: any) => m.type === 'recherche');
    banc.rendre().cancel();
    return demande;
  } finally { for (const f of banc.fils) f.terminate(); globalThis.Worker = ancienWorker; }
}

/** Le hook de l'écran pose `noteHorsRecherche` sur la demande qu'il envoie au Worker de recherche. */
function testEcranPoseLaNote(): void {
  const e = espacePv(CAS_PV[4], 9200);
  const photo = e.photo!;
  const demande = demandeDuHook(photo);
  ok(photo.recherche.noteHorsRecherche === undefined && demande !== undefined, 'la photo du lancement ne porte pas le champ ; le hook envoie une demande de recherche');
  egal(demande.params.noteHorsRecherche, noteHorsRechercheDe(photo), 'la demande porte ce que la note de cette photo lit hors de la recherche');
  ok(demande.params.noteHorsRecherche.relique?.unique?.type === 6 && demande.params.noteHorsRecherche.damageSetup.leaderSkill?.pct === 33
    && demande.params.noteHorsRecherche.exclusive.element === 'fire' && demande.params.pool === photo.recherche.pool,
    'relique portée, réglage et élément de la photo ; les autres paramètres sont ceux de la photo');
}

export function testSeuilDeNotePvEffectifs(): void {
  titre('Seuil de note · PV effectifs : seuils d’une borne en produit');
  testSeuilsDuProduit();
  const espaces = espacesPv();
  for (const e of [espaces[0], espaces[2]]) testFiltreDuProduit(e);

  titre('Seuil de note · PV effectifs : la borne n’est jamais sous la note');
  for (const e of espaces) {
    const r = testBornesPv(e);
    egal([r.inconnus, r.sousLaNote, r.sautes], [0, 0, 0],
      `${e.nom} : sur ${r.builds} builds collectés, la borne n'est jamais sous la note, et aucun ne serait sauté à un seuil égal à sa note`);
    ok(r.builds > 500 && r.plusProche > 0.9 && r.plusProche <= 1,
      `${e.nom} : la borne serre la note (au plus près ${(100 * r.plusProche).toFixed(2)} %, en moyenne ${(100 * r.moyenne).toFixed(1)} %)`);
  }
  const juste = espacePv(CAS_JUSTE, 9300);
  const r = testBornesPv(juste);
  egal([r.builds, r.inconnus, r.sousLaNote, r.sautes], [64, 0, 0, 0], `${juste.nom} : 64 builds, la borne n'est jamais sous la note`);
  ok(r.plusProche > 0.9999 && r.plusProche <= 1, `${juste.nom} : la borne tient à moins d'un dix-millième de la note (${(100 * r.plusProche).toFixed(4)} %)`);

  titre('Seuil de note · PV effectifs : la note de chaque build collecté, dans la colonne de son bloc');
  testColonneDeNote(espaces, 'ehp');

  titre('Seuil de note · PV effectifs : ce qui retire la borne');
  testRefusPv();

  titre('Seuil de note · PV effectifs : l’écran envoie ce que la note lit hors de la recherche');
  testEcranPoseLaNote();
}

export function testSeuilDeNoteNoyau(): void {
  titre('Seuil de note · colonnes de saut de la note');
  const bases = [...espacesGeneres(), ...espacesPortes(), ...espacesDeProfils()];
  ok(bases.length >= 12, `${bases.length} espaces d'oracle construits`);
  for (const e of [bases[0], bases[bases.length - 1]]) testColonnes(e);

  titre('Seuil de note · ligne par ligne contre les survivants filtrés par la note');
  const exerce: Exerce = { lignesSousSeuil: 0, lignesSautees: 0, noteLaPlusSelective: 0, statLaPlusSelective: 0, balayage: 0, blocsSautes: 0, blocsTriesSautes: 0, frontieres: 0 };
  for (const objective of OBJECTIFS) {
    let cas = 0, ecarts = 0;
    const fautifs: string[] = [];
    for (const e of espacesPour(objective, bases)) {
      const r = testLignes(e, exerce);
      cas += r.cas;
      ecarts += r.ecarts;
      if (r.ecarts && fautifs.length < 3) fautifs.push(e.nom);
    }
    egal(ecarts, 0, `${objective} : ${cas} lignes sous seuil rendent les survivants de la ligne dont la part de note dépasse le seuil, dans l'ordre${fautifs.length ? ` — ${fautifs.join(' ; ')}` : ''}`);
  }
  // Un oracle qui n'exerce pas un chemin ne prouve rien sur lui.
  ok(Object.values(exerce).every((v) => v > 0), `chaque chemin est exercé :${JSON.stringify(exerce)}`);

  titre('Seuil de note · bornes de la note (aucun build sauté à un seuil égal à sa note)');
  for (const objective of OBJECTIFS) {
    const bilan = { builds: 0, sautes: 0, inconnus: 0, sousLaNote: 0, plusGrandJeu: 0, atteintes: 0 };
    for (const e of espacesPour(objective, bases)) {
      const r = testBornes(e, objective);
      bilan.builds += r.builds; bilan.sautes += r.sautes; bilan.inconnus += r.inconnus; bilan.sousLaNote += r.sousLaNote; bilan.atteintes += r.atteintes;
      bilan.plusGrandJeu = Math.max(bilan.plusGrandJeu, r.plusGrandJeu);
    }
    egal([bilan.sautes, bilan.inconnus, bilan.sousLaNote], [0, 0, 0],
      `${objective} : sur ${bilan.builds} builds collectés, aucun ne serait sauté à un seuil égal à sa note, et la borne n'est jamais sous la note`);
    if (objective === 'efficience') ok(bilan.builds > 1000 && bilan.plusGrandJeu < 1e-3, `efficience : la borne est la note, à l'arrondi simple précision près (écart maximal ${bilan.plusGrandJeu})`);
    else ok(bilan.atteintes > 0 && bilan.plusGrandJeu > 0, `vitesse : borne atteinte par ${bilan.atteintes} builds, large d'un bonus de set pour d'autres (écart maximal ${bilan.plusGrandJeu})`);
  }
  const [ehp] = espacesPour('ehp', bases.slice(0, 1));
  const [reference] = espacesPour('efficience', bases.slice(0, 1));
  ok(notesDuSeuil(contexteDe(ehp), 0) === null && notesDuSeuil(contexteDe(reference, 'reference'), 0) === null,
    'PV effectifs sans ce que sa note lit hors de la recherche, ou validation de référence : aucune borne, donc aucune colonne de saut');
  const haut = new SeuilDeNote();
  haut.relever(1e12);
  const sansBorne = drain(apparierRapide(ehp.prepared, ehp.bucketsA, ehp.bucketsB, { auDela: { seuil: haut, objectif: 'ehp' } }));
  const entier = drain(apparierRapide(ehp.prepared, ehp.bucketsA, ehp.bucketsB));
  ok(sansBorne.candidates.length === entier.candidates.length && sansBorne.visitees === entier.visitees && sansBorne.compteurs.lignesSousSeuil === 0,
    'objectif sans borne : un seuil, même très haut, ne saute rien');
}

export async function testSeuilDeNoteRecherche(): Promise<void> {
  titre('Seuil de note · recherche séquentielle sous seuil contre la recherche entière');
  const bases = [...espacesGeneres(), ...espacesPortes(), ...espacesDeProfils()];
  for (const objective of OBJECTIFS) testSequentiel(espacesPour(objective, bases), objective);
  testSequentiel(espacesPv(), 'ehp');

  titre('Seuil de note · recherche en morceaux sous seuil contre la recherche entière');
  for (const objective of OBJECTIFS) await testMorceaux(espacesPour(objective, bases), objective);
  await testMorceaux(espacesPv(), 'ehp');

  const source = new SeuilDeNote();
  const montees: number[] = [];
  source.ecouter((v) => montees.push(v));
  for (const v of [NaN, -Infinity, 3, 3, 2, NaN, 5]) source.relever(v);
  egal([source.valeur, montees], [5, [3, 5]], 'le seuil ne fait que monter : une valeur égale, plus basse ou absente est ignorée, chaque montée est annoncée une fois');
}

/** Le chemin du CLI, avec de vrais fils : la sélection monte le seuil, les Workers le reçoivent en cours de morceau. */
export async function testSeuilDeNoteFils(): Promise<void> {
  titre('Seuil de note · vrais fils d’appariement : mêmes builds gardés, moins de builds transmis');
  const plafond = 500;
  for (const objective of [...OBJECTIFS, 'ehp'] as const) {
    const lancement = lancementDesFils(objective, plafond);
    await testFilsSousSeuil(objective, lancement, demandeClassementTest(lancement).photo, plafond);
  }
}

/** Le profil de pool des vrais fils, relancé au-delà du plafond pour un objectif. */
export function lancementDesFils(objective: Objective, plafond: number): SearchParams {
  const { params: profil } = resoudreConfig(configDuProfil(trouverProfil('complet-sensible')));
  return { ...profil, objective, maxCollected: plafond, auDelaDuPlafond: true, maxMs: Infinity };
}

/** Un lancement au-delà du plafond et la photo qui note ses builds, par le chemin du CLI : entier, puis sous seuil dans les deux régimes. */
export async function testFilsSousSeuil(objective: Objective, lancement: SearchParams, photo: ContexteResultat, plafond: number): Promise<void> {
  // Comme l'écran et le CLI : ce que la note lit hors de la recherche part avec les paramètres, jusqu'aux fils.
  const params = { ...lancement, noteHorsRecherche: noteHorsRechercheDe(photo) };
  const noter: NoterSelection = noteDuLancement(photo);
  const lancer = async (regime: 'sequentiel' | 'parallele', avecSeuil: boolean, enColonne = false) => {
    const prepared = prepareSearch(params);
    if (!prepared) throw new Error('préparation vide');
    const bucketsA = drain(buildBuckets('A', [0, 1, 2], prepared, prepared.maxSetsForA, undefined, params.combosOrderMode));
    const bucketsB = drain(buildBuckets('B', [3, 4, 5], prepared, prepared.maxSetsForB, undefined, params.combosOrderMode));
    const espace = analyserEspace(prepared, bucketsA, bucketsB);
    let notes = 0, blocs = 0, sansColonne = 0, ecarts = 0;
    const lire = enColonne ? colonneDuLancement(photo) : null;
    // Chaque bloc transmis, relu ligne par ligne contre la note du lancement.
    const colonne: ColonneDeNote | null = lire && ((b) => {
      const lue = lire(b);
      blocs++;
      if (!lue) sansColonne++;
      else for (let i = 0; i < b.longueur; i++) if (!Object.is(lue[i], noter(candidatDuBloc(b, i)))) ecarts++;
      return lue;
    });
    const selection = new SelectionDesMeilleurs(plafond, (c) => { notes++; return noter(c); }, undefined, colonne);
    const { resultat } = await apparierNode({ params, prepared, bucketsA, bucketsB, totalPaires: espace.releve.total, espace, regime, travailleurs: 2,
      startedAt: prepared.startedAt, cibleMorceau: Math.max(1, Math.ceil(espace.releve.total / 48)), selection, ...(avecSeuil ? { seuil: new SeuilDeNote() } : {}) });
    return { gardes: resultat.candidates.map(texte), explored: resultat.explored, truncated: resultat.truncated, trouves: selection.trouves, notes, blocs, sansColonne, ecarts };
  };
  const entiere = await lancer('sequentiel', false);
  ok(!entiere.truncated && entiere.gardes.length === plafond && entiere.trouves > 4 * plafond, `${objective} : recherche entière, ${entiere.trouves} builds trouvés, ${plafond} gardés`);
  for (const regime of ['sequentiel', 'parallele'] as const) {
    const r = await lancer(regime, true);
    ok(r.gardes.length === plafond && r.gardes.every((t, i) => t === entiere.gardes[i]), `${objective}, ${regime} sous seuil : les ${plafond} mêmes builds gardés, dans le même ordre`);
    egal([r.explored, r.truncated], [entiere.explored, false], `${objective}, ${regime} sous seuil : mêmes paires traitées, recherche complète`);
    ok(r.trouves >= plafond && r.trouves < entiere.trouves, `${objective}, ${regime} sous seuil : ${r.trouves} builds transmis au lieu de ${entiere.trouves}`);
  }
  // La note lue dans la colonne des blocs que le moteur transmet (`colonneDuLancement`) : `noter` ne sert plus qu'à vérifier le premier bloc.
  // Efficience et Vitesse la lisent dans une colonne de toujours ; PV effectifs et Dégâts réels dans celle que l'appariement remplit.
  for (const [nom, regime, avecSeuil] of [['entière', 'sequentiel', false], ['entière en parallèle', 'parallele', false], ['séquentielle sous seuil', 'sequentiel', true],
    ['parallèle sous seuil', 'parallele', true]] as const) {
    const c = await lancer(regime, avecSeuil, true);
    ok(c.gardes.length === plafond && c.gardes.every((t, i) => t === entiere.gardes[i]), `${objective}, ${nom}, note lue en colonne : les ${plafond} mêmes builds gardés, dans le même ordre`);
    ok(c.notes > 0 && c.notes <= Math.min(LIGNES_PAR_BLOC, c.trouves) && (avecSeuil || c.notes < c.trouves),
      `${objective}, ${nom}, note lue en colonne : ${c.notes} builds notés un à un (le premier bloc) sur ${c.trouves} reçus`);
    egal([c.ecarts, c.sansColonne, c.blocs > 0], [0, 0, true],
      `${objective}, ${nom} : chacun des ${c.blocs} blocs transmis porte la note du lancement de chacun de ses builds, au bit près`);
  }
}
