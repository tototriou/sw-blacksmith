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

import { BuildCandidate, Objective, buildBuckets, prepareSearch, totalPairCount } from '../src/lib/runeBuildOptim';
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
  seuilsLigne,
  survivantsLigne,
  survivantsLigneSousSeuil,
  traiterMorceau,
} from '../src/lib/appariementRapide';
import { LancerTravailleur } from '../src/lib/appariementRapideParallele';
import { SeuilDeNote, seuilDeLigne } from '../src/lib/seuilDeNote';
import { SelectionDesMeilleurs, NoterSelection } from '../src/lib/selectionMeilleurs';
import { colonneDuLancement, noteDuLancement } from '../src/lib/classementCompact';
import { LIGNES_PAR_BLOC } from '../src/lib/candidatsCompacts';
import { apparierNode } from '../scripts/lib/appariementRapideNode';
import { configDuProfil, trouverProfil } from '../scripts/lib/diagnosticProfils';
import { resoudreConfig } from '../scripts/lib/diagnosticConfig';
import { drain } from '../scripts/lib/drain';
import { mulberry32 } from '../scripts/lib/randomPool';
import { Espace, construire, espacesDeProfils, espacesGeneres, espacesPortes } from './appariement-rapide.test';
import { apparierObjetPourTest } from './flux-candidats.test';
import { demandeClassementTest } from './classement-fixture';
import { egal, ok, titre } from './outils';

/** Les objectifs dont la note se borne en deux parts. */
const OBJECTIFS: Objective[] = ['efficience', 'vitesse'];

/** Les espaces de l'oracle du noyau, relancés au-delà du plafond pour un objectif. */
function espacesPour(objective: Objective, bases: Espace[]): Espace[] {
  return bases.flatMap((e) => construire(`${e.nom}, ${objective}`, { ...e.params, objective, auDelaDuPlafond: true }) ?? []);
}

function noterPour(e: Espace): (c: BuildCandidate) => number {
  const noter = noteDuLancement(demandeClassementTest(e.params).photo);
  return (c) => {
    const note = noter(c);
    if (note === null || !Number.isFinite(note)) throw new Error(`${e.nom} : note absente ou non finie`);
    return note;
  };
}

function contexteDe(e: Espace, forcerValidation?: 'reference'): ContexteTravailleur {
  return initialiserTravailleur({ params: e.params, startedAt: Date.now(), compartiments: encoderCompartiments(e.prepared, e.bucketsA, e.bucketsB),
    ...(forcerValidation ? { forcerValidation } : {}) });
}

function notesDe(e: Espace, ctx: ContexteTravailleur): NotesDeSaut {
  const notes = notesDuSeuil(ctx);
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

const cleDe = (ids: ArrayLike<number>, debut: number) => `${ids[debut]},${ids[debut + 1]},${ids[debut + 2]}`;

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
function suivre(e: Espace, objectif: Objective, noter: (c: BuildCandidate) => number, k: number, forcer: 'dichotomie' | 'lineaire' | undefined, connu?: number) {
  const source = new SeuilDeNote();
  if (connu !== undefined) source.relever(connu);
  const kieme = new Kieme(k);
  let vus = 0;
  const gen = apparierRapide(e.prepared, e.bucketsA, e.bucketsB, { seuil: { source, objectif }, ...(forcer ? { forcerChemin: forcer } : {}) });
  let pas = gen.next();
  while (!pas.done) {
    for (; vus < pas.value.candidates.length; vus++) kieme.recevoir(noter(pas.value.candidates[vus]));
    if (connu === undefined) source.relever(kieme.valeur);
    pas = gen.next();
  }
  return pas.value;
}

const PLAFONDS = [1, 7, 60];

function testSequentiel(espaces: Espace[], objective: Objective): void {
  let cas = 0, divergences = 0, comptesFaux = 0, avecSauts = 0, lignesSousSeuil = 0;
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
    };
    for (const forcer of [undefined, 'dichotomie', 'lineaire'] as const) juger(`au fil, chemin ${forcer ?? 'automatique'}`, suivre(e, objective, noter, k, forcer));
    // Le seuil le plus haut encore valable, dès la première ligne : la note du dernier gardé de la recherche entière.
    if (ref.notes.length >= k) juger('seuil connu d’avance', suivre(e, objective, noter, k, undefined, Math.min(...meilleurs(ref.notes, k).map((i) => ref.notes[i]))));
  });
  egal(divergences, 0, `${objective} : ${cas} recherches séquentielles sous seuil, mêmes builds gardés que la recherche entière, dans le même ordre${premieres.length ? ` — ${premieres.join(' ; ')}` : ''}`);
  egal(comptesFaux, 0, `${objective} : paires traitées inchangées, jamais plus de paires visitées, aucune troncature`);
  ok(avecSauts > cas / 4 && lignesSousSeuil > 0, `${objective} : le seuil a fait sauter des builds dans ${avecSauts} recherches sur ${cas} (${lignesSousSeuil} lignes entières)`);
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

async function testMorceaux(espaces: Espace[], objective: Objective): Promise<void> {
  let cas = 0, divergences = 0, comptesFaux = 0, avecSauts = 0;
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
  ok(notesDuSeuil(contexteDe(ehp)) === null && notesDuSeuil(contexteDe(reference, 'reference')) === null,
    'PV effectifs, ou validation de référence : aucune borne, donc aucune colonne de saut');
  const haut = new SeuilDeNote();
  haut.relever(1e12);
  const sansBorne = drain(apparierRapide(ehp.prepared, ehp.bucketsA, ehp.bucketsB, { seuil: { source: haut, objectif: 'ehp' } }));
  const entier = drain(apparierRapide(ehp.prepared, ehp.bucketsA, ehp.bucketsB));
  ok(sansBorne.candidates.length === entier.candidates.length && sansBorne.visitees === entier.visitees && sansBorne.compteurs.lignesSousSeuil === 0,
    'objectif sans borne : un seuil, même très haut, ne saute rien');
}

export async function testSeuilDeNoteRecherche(): Promise<void> {
  titre('Seuil de note · recherche séquentielle sous seuil contre la recherche entière');
  const bases = [...espacesGeneres(), ...espacesPortes(), ...espacesDeProfils()];
  for (const objective of OBJECTIFS) testSequentiel(espacesPour(objective, bases), objective);

  titre('Seuil de note · recherche en morceaux sous seuil contre la recherche entière');
  for (const objective of OBJECTIFS) await testMorceaux(espacesPour(objective, bases), objective);

  const source = new SeuilDeNote();
  const montees: number[] = [];
  source.ecouter((v) => montees.push(v));
  for (const v of [NaN, -Infinity, 3, 3, 2, NaN, 5]) source.relever(v);
  egal([source.valeur, montees], [5, [3, 5]], 'le seuil ne fait que monter : une valeur égale, plus basse ou absente est ignorée, chaque montée est annoncée une fois');
}

/** Le chemin du CLI, avec de vrais fils : la sélection monte le seuil, les Workers le reçoivent en cours de morceau. */
export async function testSeuilDeNoteFils(): Promise<void> {
  titre('Seuil de note · vrais fils d’appariement : mêmes builds gardés, moins de builds transmis');
  const { params: profil } = resoudreConfig(configDuProfil(trouverProfil('complet-sensible')));
  const plafond = 500;
  for (const objective of OBJECTIFS) {
    const params = { ...profil, objective, maxCollected: plafond, auDelaDuPlafond: true, maxMs: Infinity };
    const photo = demandeClassementTest(params).photo;
    const noter: NoterSelection = noteDuLancement(photo);
    const lancer = async (regime: 'sequentiel' | 'parallele', avecSeuil: boolean, enColonne = false) => {
      const prepared = prepareSearch(params);
      if (!prepared) throw new Error('préparation vide');
      const bucketsA = drain(buildBuckets('A', [0, 1, 2], prepared, prepared.maxSetsForA, undefined, params.combosOrderMode));
      const bucketsB = drain(buildBuckets('B', [3, 4, 5], prepared, prepared.maxSetsForB, undefined, params.combosOrderMode));
      const espace = analyserEspace(prepared, bucketsA, bucketsB);
      let notes = 0;
      const selection = new SelectionDesMeilleurs(plafond, (c) => { notes++; return noter(c); }, undefined, enColonne ? colonneDuLancement(photo) : null);
      const { resultat } = await apparierNode({ params, prepared, bucketsA, bucketsB, totalPaires: espace.releve.total, espace, regime, travailleurs: 2,
        startedAt: prepared.startedAt, cibleMorceau: Math.max(1, Math.ceil(espace.releve.total / 48)), selection, ...(avecSeuil ? { seuil: new SeuilDeNote() } : {}) });
      return { gardes: resultat.candidates.map(texte), explored: resultat.explored, truncated: resultat.truncated, trouves: selection.trouves, notes };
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
    for (const [nom, regime, avecSeuil] of [['entière', 'sequentiel', false], ['parallèle sous seuil', 'parallele', true]] as const) {
      const c = await lancer(regime, avecSeuil, true);
      ok(c.gardes.length === plafond && c.gardes.every((t, i) => t === entiere.gardes[i]), `${objective}, ${nom}, note lue en colonne : les ${plafond} mêmes builds gardés, dans le même ordre`);
      ok(c.notes > 0 && c.notes <= Math.min(LIGNES_PAR_BLOC, c.trouves) && (avecSeuil || c.notes < c.trouves),
        `${objective}, ${nom}, note lue en colonne : ${c.notes} builds notés un à un (le premier bloc) sur ${c.trouves} reçus`);
    }
  }
}
