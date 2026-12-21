import type { BuildCandidate } from './runeBuildOptim';
import type { StatRow } from './stats';
import type { ResultatArtefacts } from './artifactQueue';
import type { ArtifactDetail, RelicDetail } from '../types';

/** Une entrée hors du schéma exact doit rester sur la référence objet. */
export class CandidatNonCompactable extends Error {}

function exiger(condition: boolean, raison: string): asserts condition {
  if (!condition) throw new CandidatNonCompactable(raison);
}

const CHAMPS_LIGNE = ['key', 'label', 'base', 'bonus', 'total', 'suffix'];
// Le mot de travail de `hacherIds`, partagé : l'empreinte est synchrone et ne le garde pas.
const BITS_DU_HACHAGE = new DataView(new ArrayBuffer(8));
// Les six identifiants triés d'une ligne, et ceux d'un groupe déjà connu : lus
// et comparés sans tableau alloué par ligne.
const IDS_DE_LA_LIGNE = new Float64Array(6);
const IDS_DU_GROUPE = new Float64Array(6);
// Le magasin rend la main au plus toutes les 64 lignes : une étape par ligne
// coûtait plus que la ligne elle-même (lecture de l'horloge à chaque pas).
const LIGNES_PAR_ETAPE = 64;
// Ce que le magasin parcourt colonne par colonne se découpe en tranches : une
// tranche tient dans le cache, et le magasin rend la main entre deux tranches.
const LIGNES_PAR_TRANCHE = 1024;
// Les empreintes des lignes de la tranche en cours, partagées : calculées et
// lues dans la même étape.
const EMPREINTES_DE_LA_TRANCHE = new Uint32Array(LIGNES_PAR_TRANCHE);
// Au plus 32 768 identifiants distincts : leurs rangs tiennent sur quinze bits,
// et deux rangs l'un au-dessus de l'autre dans un entier positif de 30 bits.
const RANGS_SUR_QUINZE_BITS = 0x8000;
// Le groupement lit d'avance les cases de la table par lots de 128 lignes ;
// les cases lues du lot en cours, partagées comme ses empreintes.
const LIGNES_PAR_LOT = 128;
const CASES_DU_LOT = new Uint32Array(LIGNES_PAR_LOT);

/**
 * Un identifiant entier brassé en 32 bits : ses bits bas mêlés à ses bits
 * hauts, puis le brassage final de MurmurHash3, où chaque bit du résultat
 * dépend de tous ceux de l'entrée. `-0` et `0` donnent le même résultat.
 */
export function brasserId(id: number): number {
  let h = (id >>> 0) ^ Math.imul(Math.floor(id / 4294967296), 0x9e3779b1);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  return h ^ (h >>> 16);
}

/**
 * Les identifiants distincts rencontrés, numérotés dans l'ordre d'arrivée :
 * une table à adressage ouvert, sans objet par clé (une `Map` de nombres hors
 * des petits entiers en loge un par clé). `-0` et `0` sont le même
 * identifiant, comme dans `brasserId` et les comparaisons `===`.
 */
class TableDesIdentifiants {
  private cles = new Float64Array(1024);
  private numeros = new Int32Array(1024).fill(-1);
  private parNumero: number[] = [];
  private place(id: number, brassage: number): number {
    const masque = this.cles.length - 1;
    let p = brassage & masque;
    while (this.numeros[p] !== -1 && this.cles[p] !== id) p = (p + 1) & masque;
    return p;
  }
  /**
   * Le numéro de l'identifiant, de brassage `brassage` (`brasserId`) ; un
   * nouvel identifiant prend le numéro suivant. Seul un entier sûr entre
   * dans la table : un identifiant déjà noté n'a plus à être contrôlé.
   */
  noter(id: number, brassage: number): number {
    const numero = this.numeros[this.place(id, brassage)];
    return numero !== -1 ? numero : this.inscrire(id, brassage);
  }
  private inscrire(id: number, brassage: number): number {
    exiger(Number.isSafeInteger(id), 'Identifiant atypique');
    if (2 * (this.parNumero.length + 1) > this.cles.length) {
      const anciens = this.parNumero;
      this.cles = new Float64Array(2 * this.cles.length);
      this.numeros = new Int32Array(this.cles.length).fill(-1);
      anciens.forEach((connu, numero) => { const q = this.place(connu, brasserId(connu)); this.cles[q] = connu; this.numeros[q] = numero; });
    }
    const p = this.place(id, brassage), numero = this.parNumero.length;
    this.cles[p] = id; this.numeros[p] = numero; this.parNumero.push(id);
    return numero;
  }
  /** Le numéro d'un identifiant déjà noté. */
  numero(id: number): number { return this.numeros[this.place(id, brasserId(id))]; }
  /** Les identifiants, par numéro. */
  identifiants(): readonly number[] { return this.parNumero; }
}

/**
 * Les clés des groupes `debut` à `fin` (`chefs`, la ligne de chacun) : leurs
 * six chiffres, deux par mot, et chaque chiffre compté. `numeros` donne le
 * numéro de chaque identifiant d'une ligne, `entiers` l'entier de ce numéro :
 * son rang numérique au-dessus du chiffre, son rang d'écriture.
 */
function poserLesChiffresDeCle(chefs: Uint32Array, numeros: Uint16Array[], entiers: Int32Array, mots: Uint32Array[], comptes: Uint32Array[], debut: number, fin: number): void {
  const [n0, n1, n2, n3, n4, n5] = numeros, [m0, m1, m2] = mots, [c0, c1, c2, c3, c4, c5] = comptes;
  for (let k = debut; k < fin; k++) {
    const ligne = chefs[k];
    let a = entiers[n0[ligne]], b = entiers[n1[ligne]], c = entiers[n2[ligne]], d = entiers[n3[ligne]], e = entiers[n4[ligne]], f = entiers[n5[ligne]];
    // Réseau de tri de six valeurs en douze échanges. Un échange sans branchement, que l'ordre des identifiants
    // rendrait imprévisible : `t` vaut la différence quand le second est le plus petit, zéro sinon (entiers de 30 bits).
    let t = (f - a) & ((f - a) >> 31); a += t; f -= t; t = (d - b) & ((d - b) >> 31); b += t; d -= t; t = (e - c) & ((e - c) >> 31); c += t; e -= t;
    t = (c - b) & ((c - b) >> 31); b += t; c -= t; t = (e - d) & ((e - d) >> 31); d += t; e -= t;
    t = (d - a) & ((d - a) >> 31); a += t; d -= t; t = (f - c) & ((f - c) >> 31); c += t; f -= t;
    t = (b - a) & ((b - a) >> 31); a += t; b -= t; t = (d - c) & ((d - c) >> 31); c += t; d -= t; t = (f - e) & ((f - e) >> 31); e += t; f -= t;
    t = (c - b) & ((c - b) >> 31); b += t; c -= t; t = (e - d) & ((e - d) >> 31); d += t; e -= t;
    a &= 0x7fff; b &= 0x7fff; c &= 0x7fff; d &= 0x7fff; e &= 0x7fff; f &= 0x7fff;
    m0[k] = (a << 16) | b; m1[k] = (c << 16) | d; m2[k] = (e << 16) | f;
    c0[a]++; c1[b]++; c2[c]++; c3[d]++; c4[e]++; c5[f]++;
  }
}

/** Les six identifiants de la ligne `i`, triés comme `idsTries` (croissants), dans `sortie`. */
function trierSix(ids: readonly Float64Array[], i: number, sortie: Float64Array): Float64Array {
  for (let j = 0; j < 6; j++) {
    const v = ids[j][i];
    let k = j;
    while (k > 0 && sortie[k - 1] > v) { sortie[k] = sortie[k - 1]; k--; }
    sortie[k] = v;
  }
  return sortie;
}

export const LIGNES_PAR_BLOC = 4096;
export type GabaritCandidat = Omit<StatRow, 'total' | 'bonus'>;
/**
 * Même schéma numérique que le magasin de classement, sans ses index
 * d'équipement. `note` : la note de l'objectif lancé de chaque ligne, quand
 * l'appariement l'a calculée (`ValidationTypee.noteExacte`) ; présente pour
 * toutes les lignes du bloc ou absente, et seule la sélection des meilleurs
 * la lit (`colonneDuLancement`, classementCompact.ts).
 */
export interface BlocCandidats {
  schema: 1;
  debut: number;
  longueur: number;
  gabarits: GabaritCandidat[];
  ids: Float64Array[];
  totaux: Float64Array[];
  efficience: Float64Array;
  note?: Float64Array;
}
/** `length` est cumulatif ; les blocs déjà transférés sont retirés. */
export interface ColonnesCandidats { length: number; blocs: BlocCandidats[] }
export type SortieCandidats = BuildCandidate[] | ColonnesCandidats;
/**
 * Empreinte de six identifiants de runes pour une table à adressage ouvert,
 * masquée ensuite sur ses bits bas. Mélanger les deux mots conserve les
 * identifiants dépassant 32 bits. Le brassage final est nécessaire : un petit
 * entier n'occupe que les bits hauts de son flottant, que la multiplication ne
 * fait jamais descendre — sans lui, des identifiants petits (pool synthétique)
 * tombent sur quelques cases et la table devient quadratique.
 */
export function hacherIds(ids: ArrayLike<number> & Iterable<number>): number {
  const bits = BITS_DU_HACHAGE;
  let h = 2166136261;
  for (const id of ids) {
    bits.setFloat64(0, id === 0 ? 0 : id);
    h = Math.imul(h ^ bits.getUint32(0), 16777619);
    h = Math.imul(h ^ bits.getUint32(4), 16777619);
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export const creerColonnesCandidats =(): ColonnesCandidats => ({ length: 0, blocs: [] });

/** Le message que le classeur poste à la recherche pour l'arrêter sur sa mémoire (`arreterSurMemoire`). */
export const ARRET_MEMOIRE = { arret: 'memoire' } as const;
/**
 * Le message que le classeur poste à la recherche quand le seuil de sa
 * sélection des meilleurs monte (au-delà du plafond, seuilDeNote.ts).
 */
export const messageDeSeuil = (seuil: number): { seuil: number } => ({ seuil });
/**
 * Un message du classeur vers la recherche : l'arrêt sur sa mémoire, le seuil
 * de sa sélection (qui n'est pas un crédit), ou un crédit de bloc.
 */
export function routerMessageDuClasseur(data: unknown, recherche: { acquitter: () => void; arreter: () => void; relever?: (seuil: number) => void }): void {
  if (typeof data === 'object' && data !== null) {
    if ((data as { arret?: unknown }).arret === ARRET_MEMOIRE.arret) { recherche.arreter(); return; }
    const seuil = (data as { seuil?: unknown }).seuil;
    if (typeof seuil === 'number') { recherche.relever?.(seuil); return; }
  }
  recherche.acquitter();
}

/** Fusion stable sur ordinaux, avec points de reprise indépendants de la plateforme. */
export function* trierIndicesEtapes(ordre: Uint32Array, comparer: (a: number, b: number) => number): Generator<void, Uint32Array> {
  let source: Uint32Array = ordre, destination: Uint32Array = new Uint32Array(ordre.length);
  for (let largeur = 1; largeur < ordre.length; largeur *= 2) {
    for (let debut = 0; debut < ordre.length; debut += 2 * largeur) {
      const milieu = Math.min(debut + largeur, ordre.length), fin = Math.min(debut + 2 * largeur, ordre.length);
      let a = debut, b = milieu;
      for (let i = debut; i < fin; i++) {
        destination[i] = a < milieu && (b === fin || comparer(source[a], source[b]) <= 0) ? source[a++] : source[b++];
        if ((i & 63) === 0) yield;
      }
    }
    [source, destination] = [destination, source];
  }
  return source;
}

/**
 * Une tranche d'une passe de tri par base, par dénombrement : chaque ligne
 * lue va à la place suivante de la case de son chiffre (`debuts`, le début de
 * chaque case, avance), avec son ordinal et les mots qu'une passe à venir
 * lira encore (`a`, `b`, `c`). Les lignes se lisent dans l'ordre : la passe
 * est stable. Porter les mots avec l'ordinal fait lire à la passe suivante
 * ses chiffres à la suite, au lieu de les chercher ligne par ligne.
 */
export function passeParBase(chiffres: Uint32Array, decalage: number, masque: number, debuts: Uint32Array, debut: number, fin: number,
  ordre: Uint32Array, versOrdre: Uint32Array, a: Uint32Array | null, versA: Uint32Array | null, b: Uint32Array | null, versB: Uint32Array | null,
  c: Uint32Array | null = null, versC: Uint32Array | null = null): void {
  for (let k = debut; k < fin; k++) {
    const place = debuts[(chiffres[k] >>> decalage) & masque]++;
    versOrdre[place] = ordre[k];
    if (versA) versA[place] = a![k];
    if (versB) versB[place] = b![k];
    if (versC) versC[place] = c![k];
  }
}

export function terminerEtapes<T>(etapes: Generator<void, T>): T {
  let etape = etapes.next();
  while (!etape.done) etape = etapes.next();
  return etape.value;
}

/** `note` : la note de l'objectif lancé de ce candidat, pour la colonne `note` ; donnée à chaque ligne d'un bloc, ou à aucune. */
export function ajouterValeursCandidat(sortie: ColonnesCandidats, ids: ArrayLike<number>, totaux: ArrayLike<number>, eff: number, gabarits: GabaritCandidat[], note?: number): void {
  let bloc = sortie.blocs[sortie.blocs.length - 1];
  if (!bloc || bloc.longueur === LIGNES_PAR_BLOC) {
    bloc = { schema: 1, debut: sortie.length, longueur: 0, gabarits,
      ids: Array.from({ length: 6 }, () => new Float64Array(LIGNES_PAR_BLOC)),
      totaux: Array.from({ length: 8 }, () => new Float64Array(LIGNES_PAR_BLOC)),
      efficience: new Float64Array(LIGNES_PAR_BLOC) };
    if (note !== undefined) bloc.note = new Float64Array(LIGNES_PAR_BLOC);
    sortie.blocs.push(bloc);
  }
  exiger((note === undefined) === (bloc.note === undefined), 'Colonne de note incomplète');
  const i = bloc.longueur++;
  for (let j = 0; j < 6; j++) bloc.ids[j][i] = ids[j];
  for (let j = 0; j < 8; j++) bloc.totaux[j][i] = totaux[j];
  bloc.efficience[i] = eff;
  if (note !== undefined) bloc.note![i] = note;
  sortie.length++;
}

export function ajouterObjetCandidat(sortie: SortieCandidats, c: BuildCandidate): void {
  if (Array.isArray(sortie)) { sortie.push(c); return; }
  exiger(c.runeIds.length === 6 && c.stats.length === 8, 'Schéma du candidat collecté');
  const gabarits = c.stats.map(({ key, label, base, suffix }) => ({ key, label, base, suffix }));
  const connu = sortie.blocs[0]?.gabarits;
  c.stats.forEach((s, j) => {
    exiger(Object.keys(s).length === CHAMPS_LIGNE.length && CHAMPS_LIGNE.every((k) => Object.prototype.hasOwnProperty.call(s, k)), 'Schéma StatRow collecté');
    exiger(Object.is(s.bonus, s.total - s.base), 'Bonus collecté non reconstructible');
    if (connu) exiger(memeGabarit(connu[j], gabarits[j]), 'Base collectée incohérente');
  });
  ajouterValeursCandidat(sortie, c.runeIds, c.stats.map((s) => s.total), c.effTotal, connu ?? gabarits);
}

export function memeGabarit(a: GabaritCandidat, b: GabaritCandidat): boolean {
  return a.key === b.key && a.label === b.label && a.suffix === b.suffix && Object.is(a.base, b.base);
}

export function candidatDuBloc(bloc: BlocCandidats, i: number): BuildCandidate {
  return {
    runeIds: bloc.ids.map((c) => c[i]),
    stats: bloc.gabarits.map(({ key, label, base, suffix }, j) => {
      const total = bloc.totaux[j][i];
      return { key, label, base, bonus: total - base, total, suffix };
    }),
    effTotal: bloc.efficience[i],
  };
}

export function objetsDesCandidats(sortie: SortieCandidats): BuildCandidate[] {
  if (Array.isArray(sortie)) return sortie;
  const out: BuildCandidate[] = [];
  for (const b of sortie.blocs) for (let i = 0; i < b.longueur; i++) out.push(candidatDuBloc(b, i));
  return out;
}

/** Lecture de diagnostic sans matérialiser les fiches des candidats. */
export function* identifiantsDesCandidats(sortie: SortieCandidats): Generator<number[]> {
  if (Array.isArray(sortie)) { for (const c of sortie) yield c.runeIds; return; }
  for (const b of sortie.blocs) for (let i = 0; i < b.longueur; i++) yield b.ids.map((colonne) => colonne[i]);
}

/** Adoption des tampons, coupe au même ordinal que les comptes ; aucune reconstruction d'objet. */
export function fusionnerCandidats(dest: SortieCandidats, source: SortieCandidats, nombre: number): void {
  if (Array.isArray(dest)) {
    const objets = objetsDesCandidats(source);
    for (let i = 0; i < nombre; i++) dest.push(objets[i]);
  } else {
    exiger(!Array.isArray(source), 'Fusion compacte reçue en objets');
    let reste = nombre;
    for (const bloc of source.blocs) {
      if (!reste) break;
      const longueur = Math.min(reste, bloc.longueur);
      dest.blocs.push({ ...bloc, debut: dest.length, longueur });
      dest.length += longueur;
      reste -= longueur;
    }
    exiger(reste === 0, 'Bloc manquant à la fusion');
    source.blocs = [];
  }
}

export function extraireBlocs(sortie: ColonnesCandidats): BlocCandidats[] {
  const blocs = sortie.blocs;
  sortie.blocs = [];
  // Une sous-vue conserverait la réserve entière chez le propriétaire suivant.
  for (const b of blocs) {
    const ajuster = (c: Float64Array) => c.length === b.longueur && c.byteOffset === 0 && c.buffer.byteLength === b.longueur * 8
      ? c : c.slice(0, b.longueur);
    b.ids = b.ids.map(ajuster);
    b.totaux = b.totaux.map(ajuster);
    b.efficience = ajuster(b.efficience);
    if (b.note) b.note = ajuster(b.note);
  }
  return blocs;
}
/** Les colonnes d'un bloc, la note en dernier quand il la porte. */
export function colonnesDuBloc(b: BlocCandidats): Float64Array[] {
  return b.note ? [...b.ids, ...b.totaux, b.efficience, b.note] : [...b.ids, ...b.totaux, b.efficience];
}
export function tamponsCandidats(blocs: readonly BlocCandidats[]): ArrayBuffer[] {
  return blocs.flatMap((b) => colonnesDuBloc(b).map((c) => c.buffer as ArrayBuffer));
}

/** Adaptateur de l'écran actuel : aperçu borné, identité conservée au scellement. */
export class RecepteurCandidats {
  private nombre = 0;
  private blocs: BlocCandidats[] = [];
  private apercu: BuildCandidate[] = [];
  private publication: BuildCandidate[] = [];
  private gabarits: GabaritCandidat[] | null = null;
  private scelle = false;
  constructor(private readonly plafondApercu = 3000) {}

  recevoir(blocs: BlocCandidats[]): void {
    exiger(!this.scelle, 'Flux déjà scellé');
    for (const b of blocs) {
      exiger(b.schema === 1 && b.debut === this.nombre && b.longueur > 0 && b.longueur <= LIGNES_PAR_BLOC, 'Plage de candidats non contiguë');
      exiger(b.ids.length === 6 && b.totaux.length === 8 && b.gabarits.length === 8, 'Schéma de bloc inconnu');
      exiger(colonnesDuBloc(b).every((c) => c instanceof Float64Array && c.length === b.longueur && c.byteOffset === 0 && c.buffer.byteLength === b.longueur * 8), 'Longueur de colonne invalide');
      if (this.gabarits) exiger(b.gabarits.every((g, j) => memeGabarit(g, this.gabarits![j])), 'Gabarit du flux incohérent');
      this.gabarits ??= b.gabarits;
      for (let i = 0; i < b.longueur && this.apercu.length < this.plafondApercu; i++) this.apercu.push(candidatDuBloc(b, i));
      this.nombre += b.longueur;
      this.blocs.push(b);
    }
  }
  apercuCourant(): BuildCandidate[] {
    if (this.publication.length !== this.apercu.length) this.publication = this.apercu.slice();
    return this.publication;
  }
  get longueur(): number { return this.nombre; }
  /** Les blocs reçus, dans l'ordre du flux : la source du magasin (`initialiserDepuisBlocs`), à lire sans les modifier. */
  get blocsRecus(): readonly BlocCandidats[] { return this.blocs; }
  lire(i: number): BuildCandidate {
    if (!Number.isInteger(i) || i < 0 || i >= this.nombre) throw new Error('Ordinal de candidat absent');
    // Les derniers blocs peuvent être partiels : debut est l'adresse canonique.
    let gauche = 0, droite = this.blocs.length - 1;
    while (gauche < droite) {
      const milieu = Math.ceil((gauche + droite) / 2);
      if (this.blocs[milieu].debut <= i) gauche = milieu; else droite = milieu - 1;
    }
    const b = this.blocs[gauche];
    return candidatDuBloc(b, i - b.debut);
  }
  scellerColonnes(nombre: number): void {
    exiger(!this.scelle && nombre === this.nombre, 'Scellement incomplet ou répété');
    this.scelle = true;
  }
  liberer(): void { this.blocs = []; this.apercu = []; this.publication = []; }
  sceller(nombre: number): BuildCandidate[] {
    exiger(!this.scelle && nombre === this.nombre, 'Scellement incomplet ou répété');
    this.scelle = true;
    const candidats = this.apercu;
    this.apercu = [];
    for (const b of this.blocs) {
      for (let i = Math.max(0, candidats.length - b.debut); i < b.longueur; i++) candidats.push(candidatDuBloc(b, i));
      // Libérer chaque bloc dès sa projection plutôt qu'après les N objets.
      b.ids = []; b.totaux = []; b.efficience = new Float64Array(0); delete b.note;
    }
    this.blocs = [];
    return candidats;
  }
}

/** Colonnes privées ; ordinal = adresse de ligne, zéro = absence dans les liens. */
export class CandidatsCompacts {
  readonly longueur: number;
  private readonly ids: Float64Array[];
  private readonly totaux: Float64Array[];
  private readonly resolus: Float64Array[];
  private readonly efficience: Float64Array;
  private readonly gabarits: Omit<StatRow, 'total' | 'bonus'>[];
  private readonly groupes: Uint32Array;
  private readonly suivants: Uint32Array;
  private readonly rangs: Uint32Array;
  // Une case occupée : l'adresse de la première ligne du groupe (ordinal + 1)
  // dans ses bits bas, le haut de l'empreinte du groupe dans les bits qui
  // restent. L'étiquette se compare avant les six identifiants du groupe,
  // dans le mot déjà lu, au lieu de six lectures dispersées.
  private readonly hachage: Uint32Array;
  private readonly masqueLigne: number;
  // Pendant l'initialisation seulement : les identifiants distincts des
  // lignes groupées, et le numéro de chacun des six identifiants de chaque
  // ligne, tant que ces numéros tiennent sur quinze bits. Le rang des clés
  // les relit, à la suite, au lieu de rechercher chaque identifiant.
  private identifiants: TableDesIdentifiants | null = new TableDesIdentifiants();
  private numerosDesIds: Uint16Array[] | null;
  private readonly etats: Uint8Array;
  private readonly versions: Uint32Array;
  private readonly reliques: Uint32Array;
  private readonly artefacts: Uint32Array[];
  private readonly notesPaire: Float64Array;
  private readonly couts: Float64Array;
  private readonly drapeaux: Uint8Array;
  // Les confirmations en fond (verdict sans note) : un octet par groupe,
  // alloué à la première ; à part de `etats`, qui ne dit que le cache des
  // notés. Un groupe confirmé reste « non résolu » pour la page et la file.
  private confirmes: Uint8Array | null = null;
  // Lignes des groupes confirmés sans note (état 0), tenu à jour à la
  // confirmation et à l'ingestion d'un résultat noté.
  private lignesConfirmees = 0;
  private confirmationContredite = false;
  // Le nombre de groupes, donc de rangs de clé (`rangCle` va de 0 à ce nombre exclu).
  private chefsRanges = 0;
  private readonly inventaireReliques: RelicDetail[] = [];
  private readonly inventaireArtefacts: ArtifactDetail[] = [];
  private readonly indicesReliques = new Map<number, number>();
  private readonly indicesArtefacts = new Map<number, number>();

  constructor(candidats: ArrayLike<BuildCandidate>, differe = false) {
    this.longueur = candidats.length;
    const n = this.longueur;
    this.ids = Array.from({ length: 6 }, () => new Float64Array(n));
    this.totaux = Array.from({ length: 8 }, () => new Float64Array(n));
    this.resolus = Array.from({ length: 8 }, () => new Float64Array(n));
    this.efficience = new Float64Array(n);
    this.gabarits = candidats[0]?.stats.map(({ key, label, base, suffix }) => ({ key, label, base, suffix })) ?? [];
    this.groupes = new Uint32Array(n);
    this.suivants = new Uint32Array(n);
    this.rangs = new Uint32Array(n);
    this.etats = new Uint8Array(n);
    this.versions = new Uint32Array(n);
    this.reliques = new Uint32Array(n);
    this.artefacts = [new Uint32Array(n), new Uint32Array(n)];
    this.notesPaire = new Float64Array(n);
    this.couts = new Float64Array(n);
    this.drapeaux = new Uint8Array(n);
    let capacite = 1;
    while (capacite < n / 0.75) capacite *= 2;
    this.hachage = new Uint32Array(capacite);
    this.masqueLigne = 2 ** (32 - Math.clz32(n)) - 1;
    this.numerosDesIds = Array.from({ length: 6 }, () => new Uint16Array(n));
    if (!differe) terminerEtapes(this.initialiser(candidats));
  }

  *initialiser(candidats: ArrayLike<BuildCandidate>): Generator<void> {
    const n = this.longueur;
    for (let i = 0; i < n; i++) {
      const c = candidats[i];
      exiger(Object.keys(c).length === 3 && c.runeIds.length === 6, 'Schéma du candidat');
      exiger(typeof c.effTotal === 'number', 'Efficience non numérique');
      exiger(c.runeIds.every((id) => Number.isSafeInteger(id)), 'Identifiant atypique');
      this.verifierStats(c.stats);
      for (let j = 0; j < 6; j++) this.ids[j][i] = c.runeIds[j];
      for (let j = 0; j < 8; j++) this.totaux[j][i] = c.stats[j].total;
      this.efficience[i] = c.effTotal;
      if (i % LIGNES_PAR_ETAPE === 0) yield;
    }
    yield* this.grouperEtapes(0, n);
    yield* this.rangerCles();
  }

  /**
   * Le même magasin que `initialiser`, lu dans les blocs reçus de la recherche
   * (`RecepteurCandidats`) : colonnes recopiées d'un bloc à l'autre, sans
   * matérialiser un candidat par ligne. Ce que `initialiser` vérifie ligne à
   * ligne et que le bloc garantit déjà (schéma, nombres, bonus) se vérifie une
   * fois par bloc ; les identifiants se contrôlent à leur entrée dans la
   * table des identifiants distincts (`grouperEtapes`).
   */
  *initialiserDepuisBlocs(blocs: readonly BlocCandidats[]): Generator<void> {
    const n = this.longueur;
    let i = 0;
    for (const b of blocs) {
      if (i >= n) break;
      exiger(b.debut === i, 'Plage de candidats non contiguë');
      exiger(b.gabarits.length === 8 && this.gabarits.length === 8 && b.gabarits.every((g, j) => memeGabarit(g, this.gabarits[j])), 'Gabarit ou base incohérente');
      const longueur = Math.min(b.longueur, n - i), fin = i + longueur;
      for (let j = 0; j < 6; j++) this.ids[j].set(b.ids[j].subarray(0, longueur), i);
      for (let j = 0; j < 8; j++) this.totaux[j].set(b.totaux[j].subarray(0, longueur), i);
      this.efficience.set(b.efficience.subarray(0, longueur), i);
      yield* this.grouperEtapes(i, fin);
      i = fin;
    }
    exiger(i === n, 'Candidats manquants');
    yield* this.rangerCles();
  }

  /**
   * Les lignes `debut` à `fin`, dans l'ordre, rejoignent chacune le groupe de
   * ses six identifiants, ou en deviennent la première. L'empreinte d'une
   * ligne est la somme de ses six identifiants brassés : elle ne dépend pas
   * de leur ordre, donc se calcule colonne par colonne, sans les trier. Ses
   * bits bas donnent la case, ses bits hauts l'étiquette de la case : les six
   * identifiants de deux lignes ne se comparent que sous la même étiquette.
   * Les empreintes d'une tranche se calculent avant ses lectures de la table,
   * dont les cases, dispersées, ne sont presque jamais en cache : un lot de
   * lignes lit d'abord les siennes d'un trait, lectures que le processeur
   * mène de front puisqu'aucune n'attend l'autre, puis se groupe sur des
   * cases en cache. Chaque identifiant lu est noté dans la table des
   * identifiants distincts, qui refuse un identifiant atypique, et son
   * numéro est gardé pour le rang des clés.
   */
  private *grouperEtapes(debut: number, fin: number): Generator<void> {
    const hachage = this.hachage, masque = hachage.length - 1, masqueLigne = this.masqueLigne, masqueEtiquette = ~masqueLigne;
    const groupes = this.groupes, suivants = this.suivants, empreintes = EMPREINTES_DE_LA_TRANCHE, cases = CASES_DU_LOT, table = this.identifiants!;
    for (let a = debut; a < fin; a += LIGNES_PAR_TRANCHE) {
      const b = Math.min(fin, a + LIGNES_PAR_TRANCHE);
      empreintes.fill(0, 0, b - a);
      for (let j = 0; j < 6; j++) {
        const colonne = this.ids[j], numeros = this.numerosDesIds?.[j];
        // Les lignes se suivent dans l'ordre de l'appariement : une moitié des identifiants se répète d'une ligne à l'autre.
        let dernier = NaN, brassage = 0, numero = 0;
        for (let i = a; i < b; i++) {
          const id = colonne[i];
          if (id !== dernier) { dernier = id; brassage = brasserId(id); numero = table.noter(id, brassage); }
          empreintes[i - a] += brassage;
          if (numeros) numeros[i] = numero;
        }
      }
      // Au-delà de quinze bits, les numéros ne se gardent plus : le rang des clés recherchera chaque identifiant.
      if (table.identifiants().length > RANGS_SUR_QUINZE_BITS) this.numerosDesIds = null;
      for (let lot = a; lot < b; lot += LIGNES_PAR_LOT) {
        const finDuLot = Math.min(b, lot + LIGNES_PAR_LOT);
        for (let i = lot; i < finDuLot; i++) cases[i - lot] = hachage[empreintes[i - a] & masque];
        for (let i = lot; i < finDuLot; i++) {
          const empreinte = empreintes[i - a];
          // Une case occupée ne change plus : lue d'avance, elle vaut encore. Lue vide, une ligne du lot a pu la prendre.
          let p = empreinte & masque, mot = cases[i - lot] || hachage[p];
          while (mot !== 0 && (((mot ^ empreinte) & masqueEtiquette) !== 0 || !this.memesIds(i, ((mot & masqueLigne) >>> 0) - 1))) {
            p = (p + 1) & masque; mot = hachage[p];
          }
          if (mot !== 0) {
            const groupe = (mot & masqueLigne) >>> 0;
            groupes[i] = groupe;
            suivants[i] = suivants[groupe - 1];
            suivants[groupe - 1] = i + 1;
          } else {
            groupes[i] = i + 1;
            hachage[p] = (empreinte & masqueEtiquette) | (i + 1);
          }
        }
      }
      yield;
    }
  }

  /** Les lignes `i` et `j` portent-elles les six mêmes identifiants, dans un ordre quelconque ? */
  private memesIds(i: number, j: number): boolean {
    const a = trierSix(this.ids, i, IDS_DE_LA_LIGNE), b = trierSix(this.ids, j, IDS_DU_GROUPE);
    return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4] && a[5] === b[5];
  }

  /**
   * Le rang de chaque groupe dans l'ordre de sa clé (`cle`, les six
   * identifiants triés joints par des virgules), comparée par `<` : l'ordre
   * des chaînes, sans les fabriquer. Les clés ont toutes six identifiants et
   * la virgule passe avant tout chiffre : deux clés se comparent identifiant
   * par identifiant, chacun dans l'ordre de son écriture décimale. Les
   * identifiants distincts (quelques milliers, les runes du pool) se rangent
   * une fois par leur chaîne ; chaque clé devient six rangs, triés par base,
   * de la dernière position à la première.
   */
  private *rangerCles(): Generator<void> {
    const n = this.longueur, PAS = LIGNES_PAR_TRANCHE;
    let m = 0;
    for (let i = 0; i < n; i++) { if (this.groupes[i] === i + 1) m++; if (i % PAS === 0) yield; }
    const chefs = new Uint32Array(m);
    for (let i = 0, k = 0; i < n; i++) { if (this.groupes[i] === i + 1) chefs[k++] = i; if (i % PAS === 0) yield; }
    this.chefsRanges = m;
    // Les identifiants de toutes les lignes sont ceux des chefs : notés au groupement.
    const table = this.identifiants!;
    this.identifiants = null;
    const ecritures = table.identifiants().map((id, numero) => ({ numero, texte: String(id) }))
      .sort((a, b) => a.texte < b.texte ? -1 : a.texte > b.texte ? 1 : 0);
    const rangDuNumero = new Uint32Array(ecritures.length);
    ecritures.forEach(({ numero }, rang) => { rangDuNumero[numero] = rang; });
    const ordre = this.numerosDesIds ? yield* this.chefsParClePortee(chefs, table.identifiants(), rangDuNumero) : yield* this.chefsParCleCherchee(chefs, table, rangDuNumero);
    for (let debut = 0; debut < m; debut += PAS) {
      for (let rang = debut, fin = Math.min(m, debut + PAS); rang < fin; rang++) this.rangs[ordre[rang]] = rang;
      yield;
    }
    // Chaque ligne porte le rang de son groupe : `rangCle` le lit sans passer par le chef.
    if (m < n) for (let debut = 0; debut < n; debut += PAS) {
      for (let i = debut, fin = Math.min(n, debut + PAS); i < fin; i++) { const chef = this.groupes[i] - 1; if (chef !== i) this.rangs[i] = this.rangs[chef]; }
      yield;
    }
  }

  /**
   * Les chefs de groupe dans l'ordre de leur clé, quand les rangs des
   * identifiants tiennent sur quinze bits : le cas de tout compte. Chaque
   * identifiant porte un entier, son rang numérique au-dessus de son rang
   * d'écriture : trier les six entiers d'une clé range ses identifiants comme
   * `idsTries`, et leurs quinze bits bas sont alors les six chiffres de la
   * clé. Ils se rangent deux par mot, et chaque passe du tri porte avec la
   * ligne du chef les mots que les suivantes liront (`passeParBase`). Un
   * chiffre que toutes les clés partagent ne se trie pas. `chefs` sert de
   * premier tableau du tri : il n'est plus lisible ensuite.
   */
  private *chefsParClePortee(chefs: Uint32Array, identifiants: readonly number[], rangDuNumero: Uint32Array): Generator<void, Uint32Array> {
    const m = chefs.length, PAS = LIGNES_PAR_TRANCHE;
    const entiers = new Int32Array(identifiants.length);
    Array.from(identifiants.keys()).sort((a, b) => identifiants[a] - identifiants[b])
      .forEach((numero, rang) => { entiers[numero] = (rang << 15) | rangDuNumero[numero]; });
    let mots: (Uint32Array | null)[] = [new Uint32Array(m), new Uint32Array(m), new Uint32Array(m)];
    const comptes = Array.from({ length: 6 }, () => new Uint32Array(identifiants.length));
    for (let debut = 0; debut < m; debut += PAS) { poserLesChiffresDeCle(chefs, this.numerosDesIds!, entiers, mots as Uint32Array[], comptes, debut, Math.min(m, debut + PAS)); yield; }
    // Les numéros sont lus : lâchés ici, sans autre nom qui les retienne, ils se rendent avant que le tri ne prenne ses tableaux.
    this.numerosDesIds = null;
    let ordre = chefs;
    // Le chiffre `d` d'une clé : la moitié haute (pair) ou basse (impair) du mot `d >> 1`.
    const actifs = [5, 4, 3, 2, 1, 0].filter((chiffre) => !comptes[chiffre].includes(m));
    let versOrdre: Uint32Array | null = null, vers: (Uint32Array | null)[] = [null, null, null];
    for (let p = 0; p < actifs.length; p++) {
      const chiffre = actifs[p], debuts = comptes[chiffre], aLire = actifs.slice(p + 1).map((d) => d >> 1);
      for (let c = 0, cumul = 0; c < debuts.length; c++) { const x = debuts[c]; debuts[c] = cumul; cumul += x; }
      const destOrdre: Uint32Array = versOrdre ?? new Uint32Array(m);
      const dest = mots.map((_, w) => aLire.includes(w) ? vers[w] ?? new Uint32Array(m) : null);
      const chiffres = mots[chiffre >> 1]!, decalage = chiffre & 1 ? 0 : 16;
      for (let debut = 0; debut < m; debut += PAS) {
        passeParBase(chiffres, decalage, 0xffff, debuts, debut, Math.min(m, debut + PAS), ordre, destOrdre, mots[0], dest[0], mots[1], dest[1], mots[2], dest[2]);
        yield;
      }
      versOrdre = ordre; ordre = destOrdre;
      vers = dest.map((d, w) => d ? mots[w] : null); mots = dest;
    }
    return ordre;
  }

  /**
   * Les chefs de groupe dans l'ordre de leur clé, quel que soit le nombre
   * d'identifiants distincts : six colonnes de rangs, et chaque passe du tri
   * cherche son chiffre ligne par ligne.
   */
  private *chefsParCleCherchee(chefs: Uint32Array, table: TableDesIdentifiants, rangDuNumero: Uint32Array): Generator<void, Uint32Array> {
    const m = chefs.length;
    const positions = Array.from({ length: 6 }, () => new Uint32Array(m));
    for (let k = 0; k < m; k++) {
      const ids = trierSix(this.ids, chefs[k], IDS_DE_LA_LIGNE);
      for (let j = 0; j < 6; j++) positions[j][k] = rangDuNumero[table.numero(ids[j])];
      if (k % LIGNES_PAR_ETAPE === 0) yield;
    }
    let ordre = new Uint32Array(m), suivant = new Uint32Array(m);
    for (let k = 0; k < m; k++) ordre[k] = k;
    yield;
    const debuts = new Float64Array(rangDuNumero.length + 1);
    for (let j = 5; j >= 0; j--) {
      const position = positions[j];
      debuts.fill(0);
      for (let k = 0; k < m; k++) { debuts[position[k] + 1]++; if (k % (LIGNES_PAR_ETAPE * 16) === 0) yield; }
      for (let r = 1; r < debuts.length; r++) debuts[r] += debuts[r - 1];
      for (let k = 0; k < m; k++) {
        const x = ordre[k];
        suivant[debuts[position[x]]++] = x;
        if (k % (LIGNES_PAR_ETAPE * 16) === 0) yield;
      }
      [ordre, suivant] = [suivant, ordre];
    }
    for (let k = 0; k < m; k++) { ordre[k] = chefs[ordre[k]]; if (k % (LIGNES_PAR_ETAPE * 16) === 0) yield; }
    return ordre;
  }

  private verifierStats(stats: readonly StatRow[]): void {
    exiger(stats.length === 8 && this.gabarits.length === 8, 'Huit stats requises');
    for (let j = 0; j < 8; j++) {
      const s = stats[j], g = this.gabarits[j];
      exiger(Object.keys(s).length === CHAMPS_LIGNE.length && CHAMPS_LIGNE.every((k) => Object.prototype.hasOwnProperty.call(s, k)), 'Schéma StatRow');
      exiger(s.key === g.key && s.label === g.label && s.suffix === g.suffix && Object.is(s.base, g.base), 'Gabarit ou base incohérente');
      exiger(typeof s.total === 'number' && typeof s.base === 'number', 'Stat non numérique');
      exiger(Object.is(s.bonus, s.total - s.base), 'Bonus non reconstructible');
    }
  }

  private idsTries(i: number): number[] { return this.ids.map((colonne) => colonne[i]).sort((a, b) => a - b); }

  groupeDeCle(cle: string): number | undefined {
    const ids = cle.split(',').map(Number);
    if (ids.length !== 6 || ids.some((id) => !Number.isSafeInteger(id)) || ids.join(',') !== cle) return undefined;
    const masque = this.hachage.length - 1, masqueEtiquette = ~this.masqueLigne;
    let empreinte = 0;
    for (const id of ids) empreinte = (empreinte + brasserId(id)) | 0;
    for (let p = empreinte & masque, mot = this.hachage[p]; mot !== 0; p = (p + 1) & masque, mot = this.hachage[p]) {
      if (((mot ^ empreinte) & masqueEtiquette) !== 0) continue;
      const ligne = ((mot & this.masqueLigne) >>> 0) - 1, connus = trierSix(this.ids, ligne, IDS_DU_GROUPE);
      if (ids.every((id, j) => connus[j] === id)) return ligne;
    }
    return undefined;
  }

  cle(i: number): string { return this.idsTries(i).join(','); }
  /** Le nombre de groupes du magasin : `rangCle` va de 0 à ce nombre exclu. */
  get nombreDeGroupes(): number { return this.chefsRanges; }
  groupe(i: number): number { return this.groupes[i] - 1; }
  /** Le rang de la clé de la ligne `i`, donc de son groupe, dans l'ordre des clés écrites. */
  rangCle(i: number): number { return this.rangs[i]; }
  version(i: number): number { return this.versions[this.groupes[i] - 1]; }
  etat(i: number): number { return this.etats[this.groupes[i] - 1]; }
  rid(i: number): number | undefined {
    const index = this.reliques[this.groupes[i] - 1];
    return index ? this.inventaireReliques[index - 1].id : undefined;
  }
  *lignesDuGroupe(i: number): Generator<number> {
    let lien = this.groupes[i];
    while (lien) { yield lien - 1; lien = this.suivants[lien - 1]; }
  }
  *chefs(): Generator<number> {
    for (let i = 0; i < this.longueur; i++) if (this.groupes[i] === i + 1) yield i;
  }

  private indexer<T extends { id: number }>(piece: T, indices: Map<number, number>, inventaire: T[]): number {
    const connu = indices.get(piece.id);
    if (connu !== undefined) {
      // Les inventaires sont immuables ; un même id ne change pas de pièce.
      exiger(JSON.stringify(inventaire[connu - 1]) === JSON.stringify(piece), 'Pièce modifiée sous le même identifiant');
      return connu;
    }
    const index = inventaire.push(piece);
    indices.set(piece.id, index);
    return index;
  }

  private taille(g: number): number {
    let n = 0;
    for (const _ of this.lignesDuGroupe(g)) n++;
    return n;
  }

  /**
   * Le groupe de la ligne `i` est confirmé conforme, sans note. Sans effet
   * sur un groupe déjà noté, ou déjà confirmé ; un groupe noté rejeté
   * contredit la confirmation (défaut signalé, jamais absorbé en silence).
   */
  confirmer(i: number): void {
    const g = this.groupes[i] - 1;
    if (this.etats[g] === 2) this.signalerContradiction(g);
    if (this.etats[g] !== 0) return;
    this.confirmes ??= new Uint8Array(this.longueur);
    if (this.confirmes[g]) return;
    this.confirmes[g] = 1;
    this.lignesConfirmees += this.taille(g);
  }
  /** Le groupe de la ligne `i` a-t-il été confirmé en fond (noté depuis, ou non) ? */
  confirme(i: number): boolean { return this.confirmes?.[this.groupes[i] - 1] === 1; }
  /** Les lignes confirmées conformes en fond et pas encore notées. */
  get confirmeesSansNote(): number { return this.lignesConfirmees; }
  private signalerContradiction(g: number): void {
    if (this.confirmationContredite) return;
    this.confirmationContredite = true;
    console.error(`Confirmation sans note contredite par la résolution notée (build ${this.cle(g)}) — défaut de la confirmation.`);
  }

  ingerer(i: number, resultat: ResultatArtefacts | undefined): void {
    const g = this.groupes[i] - 1;
    exiger(this.versions[g] < 0xffffffff, 'Version équipement épuisée');
    this.versions[g]++;
    const etat = resultat ? resultat.conforme ? 1 : 2 : 0;
    if (this.confirmes?.[g] && (this.etats[g] === 0) !== (etat === 0)) {
      this.lignesConfirmees += etat === 0 ? this.taille(g) : -this.taille(g);
      if (etat === 2) this.signalerContradiction(g);
    }
    this.etats[g] = etat;
    this.reliques[g] = 0;
    this.artefacts.forEach((colonne) => { colonne[g] = 0; });
    this.drapeaux[g] = 0;
    if (!resultat) return;
    if (resultat.relique) this.reliques[g] = this.indexer(resultat.relique, this.indicesReliques, this.inventaireReliques);
    if (!resultat.conforme) return;
    this.verifierStats(resultat.stats);
    exiger(resultat.artefacts.length <= 2, 'Deux artéfacts au plus');
    for (let j = 0; j < 8; j++) this.resolus[j][g] = resultat.stats[j].total;
    resultat.artefacts.forEach((a, j) => { this.artefacts[j][g] = this.indexer(a, this.indicesArtefacts, this.inventaireArtefacts); });
    this.notesPaire[g] = resultat.paire?.score ?? 0;
    this.couts[g] = resultat.meilleurSansVerrous ?? 0;
    this.drapeaux[g] = (resultat.paire ? 1 : 0) | (resultat.meilleurSansVerrous !== null ? 2 : 0) | (resultat.sansEffetSurLeTri ? 4 : 0);
  }

  /**
   * Le total d'une stat tel que `statTotal(candidat(i, resolu).stats, cle)`
   * le lit (première ligne de cette clé, 0 sans elle), sans matérialiser le
   * candidat : la même colonne, le même nombre.
   */
  totalDeLaStat(i: number, cle: string, resolu = true): number {
    const j = this.gabarits.findIndex((g) => g.key === cle);
    if (j < 0) return 0;
    const g = this.groupes[i] - 1;
    return resolu && this.etats[g] === 1 ? this.resolus[j][g] : this.totaux[j][i];
  }

  candidat(i: number, resolu = true): BuildCandidate {
    const g = this.groupes[i] - 1;
    const colonnes = resolu && this.etats[g] === 1 ? this.resolus : this.totaux;
    const ligne = colonnes === this.resolus ? g : i;
    return {
      runeIds: this.ids.map((colonne) => colonne[i]),
      stats: this.gabarits.map((gabarit, j) => {
        const total = colonnes[j][ligne];
        return { ...gabarit, total, bonus: total - gabarit.base };
      }),
      effTotal: this.efficience[i],
    };
  }
}
