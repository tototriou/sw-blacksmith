// Les meilleurs builds au-delà du plafond : le flux trouvé par la recherche,
// ramené aux `plafond` meilleurs selon une note, l'objectif lancé
// (docs/04-decisions/adr/plafond-de-builds.md). Le classeur de l'écran et le
// CLI en tiennent un chacun ; le moteur, lui, ne s'arrête plus au plafond
// (`SearchParams.auDelaDuPlafond`).
import type { BuildCandidate } from './runeBuildOptim';
import { LIGNES_PAR_BLOC, brasserId, candidatDuBloc, colonnesDuBloc, memeGabarit, type BlocCandidats, type GabaritCandidat } from './candidatsCompacts';

/**
 * La note d'un build, dans le sens du tri : la plus grande d'abord. Absente
 * (`null`) ou `NaN`, elle compte comme −∞ : ce build passe après tous ceux
 * qui en ont une.
 */
export type NoterSelection = (c: BuildCandidate) => number | null;

/**
 * La colonne d'un bloc qui porte déjà la note de chaque ligne, celle que
 * `NoterSelection` rendrait, quand l'objectif en a une ; `null` : ce bloc se
 * note ligne à ligne. Une note absente s'y écrit `NaN`.
 */
export type ColonneDeNote = (b: BlocCandidats) => Float64Array | null;

function rangDe(note: number | null): number {
  return note === null || Number.isNaN(note) ? -Infinity : note;
}

function exiger(condition: boolean, raison: string): asserts condition {
  if (!condition) throw new Error(raison);
}

function nouveauBloc(debut: number, gabarits: GabaritCandidat[]): BlocCandidats {
  return { schema: 1, debut, longueur: 0, gabarits,
    ids: Array.from({ length: 6 }, () => new Float64Array(LIGNES_PAR_BLOC)),
    totaux: Array.from({ length: 8 }, () => new Float64Array(LIGNES_PAR_BLOC)),
    efficience: new Float64Array(LIGNES_PAR_BLOC) };
}

/** Les `nombre` lignes de `de` désignées par `indices` depuis `premier`, écrites dans `vers` depuis `place`. */
function copierColonne(de: Float64Array, vers: Float64Array, indices: Uint16Array, premier: number, nombre: number, place: number): void {
  for (let t = 0; t < nombre; t++) vers[place + t] = de[indices[premier + t]];
}

/**
 * La valeur de rang `rang` (0 : la plus petite) parmi `t[0..n)`, sans `NaN` ;
 * `t` est réordonné. Une partition autour de la médiane de trois ne garde que
 * le côté du rang : temps linéaire en moyenne, là où un tri complet ordonne
 * aussi ce qu'on ne lit pas. Passé `travail` lectures (un ordre d'entrée
 * défavorable), ce qui reste se trie.
 */
export function valeurDeRang(t: Float64Array, n: number, rang: number, travail = 16 * n): number {
  exiger(Number.isInteger(rang) && rang >= 0 && rang < n && n <= t.length, 'Rang hors du tableau');
  let g = 0, d = n - 1;
  while (g < d) {
    if (travail < 0) { t.subarray(g, d + 1).sort(); break; }
    travail -= d - g + 1;
    const premier = t[g], dernier = t[d];
    let pivot = t[(g + d) >>> 1];
    if (premier > pivot) pivot = dernier < premier ? Math.max(pivot, dernier) : premier;
    else if (dernier < pivot) pivot = Math.max(premier, dernier);
    let i = g, j = d;
    while (i <= j) {
      while (t[i] < pivot) i++;
      while (t[j] > pivot) j--;
      if (i <= j) { const x = t[i]; t[i] = t[j]; t[j] = x; i++; j--; }
    }
    // t[g..j] ≤ pivot ≤ t[i..d] ; entre les deux, le pivot lui-même.
    if (rang <= j) d = j; else if (rang >= i) g = i; else break;
  }
  return t[rang];
}

/** Le brassage des six runes de la ligne `i`, chacune à son emplacement. */
function empreinteDeLaLigne(b: BlocCandidats, i: number): number {
  let h = 0;
  for (let j = 0; j < 6; j++) h = (Math.imul(h, 31) + brasserId(b.ids[j][i])) | 0;
  return h;
}

/**
 * Les `nombre` premières lignes de `blocs`, retrouvées par leurs six runes :
 * une table à adressage ouvert d'ordinaux (4 octets par case), sans objet ni
 * copie d'identifiant. À refaire dès que ces lignes changent de place.
 */
class LignesConnues {
  private readonly cases: Uint32Array;
  private readonly debuts: Float64Array;
  constructor(private readonly blocs: readonly BlocCandidats[], nombre: number) {
    let taille = 1024;
    while (taille < 1.5 * nombre) taille *= 2;
    this.cases = new Uint32Array(taille);
    this.debuts = Float64Array.from(blocs, (b) => b.debut);
    for (let ligne = 0, rang = 0; ligne < nombre; rang++) {
      const b = blocs[rang], fin = Math.min(b.longueur, nombre - ligne);
      for (let i = 0; i < fin; i++, ligne++) {
        let q = empreinteDeLaLigne(b, i) & (taille - 1);
        while (this.cases[q] !== 0) q = (q + 1) & (taille - 1);
        this.cases[q] = ligne + 1;
      }
    }
  }
  contient(b: BlocCandidats, i: number): boolean {
    const { cases } = this, masque = cases.length - 1;
    for (let q = empreinteDeLaLigne(b, i) & masque; cases[q] !== 0; q = (q + 1) & masque) if (this.memeBuild(cases[q] - 1, b, i)) return true;
    return false;
  }
  private memeBuild(ligne: number, b: BlocCandidats, i: number): boolean {
    let gauche = 0, droite = this.debuts.length - 1;
    while (gauche < droite) {
      const milieu = Math.ceil((gauche + droite) / 2);
      if (this.debuts[milieu] <= ligne) gauche = milieu; else droite = milieu - 1;
    }
    const connue = this.blocs[gauche], k = ligne - connue.debut;
    for (let j = 0; j < 6; j++) if (connue.ids[j][k] !== b.ids[j][i]) return false;
    return true;
  }
}

/**
 * Les `plafond` meilleurs builds reçus, rangés par (note décroissante, ordre
 * d'arrivée) : à égalité, le premier trouvé reste. Les lignes gardées
 * restent dans leur ordre d'arrivée, l'ordinal des lignes suivantes du
 * classement.
 *
 * Le flux grandit jusqu'à `plafond + lot` lignes, puis se réduit aux
 * `plafond` meilleures (`reduire`). La note de la dernière gardée devient le
 * seuil : une ligne reçue ensuite n'entre que si sa note le dépasse
 * strictement, car `plafond` lignes déjà reçues la précèdent toutes. Le
 * résultat, scellé, est exactement les `plafond` premiers de tout le flux
 * reçu dans cet ordre, quel que soit le lot.
 *
 * Chaque ligne est notée à son arrivée, une seule fois : par `noter`, ou lue
 * dans la colonne du bloc que `colonne` désigne. Cette colonne n'est qu'un
 * raccourci de `noter` : le premier bloc reçu se note des deux façons, et au
 * moindre écart tout le flux se note par `noter`.
 *
 * Une recherche peut en prolonger une autre (`nouvelleRecherche`, les deux
 * étapes d'« Exhaustif ») : un build déjà gardé qui revient est écarté. Le
 * résultat est celui d'un seul flux, sans doublon.
 *
 * Même interface de lecture que `RecepteurCandidats` (`longueur`, `lire`,
 * `blocsRecus`), sur les lignes gardées ; `trouves` compte tout le reçu,
 * doublons compris.
 */
export class SelectionDesMeilleurs {
  readonly lot: number;
  private blocs: BlocCandidats[] = [];
  private notes = new Float64Array(LIGNES_PAR_BLOC);
  // Les notes recopiées pour y chercher le rang de coupe, qui les réordonne ; gardé d'une réduction à l'autre.
  private tampon: Float64Array | null = null;
  // Dans le bloc en cours de lecture, les lignes à recopier.
  private readonly indices = new Uint16Array(LIGNES_PAR_BLOC);
  private gardes = 0;
  private recus = 0;
  private seuil = -Infinity;
  private seuilActif = false;
  private reductions = 0;
  private scelle = false;
  private gabarits: GabaritCandidat[] | null = null;
  private colonne: ColonneDeNote | null;
  private colonneVerifiee = false;
  // Une note absente ou `NaN` a été rangée −∞ : les notes tenues ici ne sont plus toutes celles de `noter`.
  // Seul `adopter` en fait entrer : après une réduction, une ligne n'entre qu'au-dessus du seuil.
  private absences = false;
  // Les lignes gardées des recherches précédentes, les premières du flux : une recherche ne rend jamais deux
  // fois le même build, un doublon ne peut être que l'un de ces builds. Un build d'avant déjà écarté n'a pas à
  // être reconnu : sa note ne dépasse pas le seuil, il n'entre pas davantage la seconde fois.
  private anciennes = 0;
  private connues: LignesConnues | null = null;
  private repetes = 0;

  constructor(readonly plafond: number, private readonly noter: NoterSelection, lot = Math.ceil(plafond / 8), colonne: ColonneDeNote | null = null) {
    exiger(Number.isSafeInteger(plafond) && plafond >= 1, 'Plafond de sélection invalide');
    exiger(Number.isSafeInteger(lot) && lot >= 1, 'Lot de sélection invalide');
    this.lot = lot;
    this.colonne = colonne;
  }

  /** Les lignes gardées. */
  get longueur(): number { return this.gardes; }
  /** Les lignes reçues : tout ce que la recherche a trouvé jusqu'ici. */
  get trouves(): number { return this.recus; }
  /** Les lignes reçues d'une recherche qui en prolonge une autre et déjà gardées : comptées dans `trouves`, jamais gardées deux fois. */
  get doublons(): number { return this.repetes; }
  /** Vrai si le plafond a écarté des builds, ou en écartera au scellé. */
  get depasse(): boolean { return this.reductions > 0 || this.gardes > this.plafond; }
  /**
   * Une autre recherche prolonge celle-ci dans le même flux : ses builds déjà
   * gardés ici ne s'ajoutent pas une seconde fois.
   */
  nouvelleRecherche(): void {
    exiger(!this.scelle, 'Flux déjà scellé');
    this.anciennes = this.gardes; this.connues = null;
  }
  /** Vrai, et compté, si la ligne `i` de `b` est déjà gardée depuis une recherche précédente. */
  private dejaGardee(b: BlocCandidats, i: number): boolean {
    if (this.anciennes === 0) return false;
    this.connues ??= new LignesConnues(this.blocs, this.anciennes);
    if (!this.connues.contient(b, i)) return false;
    this.repetes++;
    return true;
  }
  /** Change à chaque réduction qui retire des lignes : leurs ordinaux ne désignent plus les mêmes builds. */
  get generation(): number { return this.reductions; }
  /**
   * La note que doit dépasser strictement une ligne reçue ensuite pour entrer
   * (`−Infinity` avant la première réduction). Elle ne fait que monter : la
   * recherche peut s'en servir pour ne plus produire ce qui serait écarté ici
   * (seuilDeNote.ts).
   */
  get seuilDEntree(): number { return this.seuilActif ? this.seuil : -Infinity; }
  /**
   * Les lignes gardées, dans l'ordre d'arrivée : la source du magasin, à lire
   * sans les modifier. Une réduction les resserre sur place : ce qui en a été
   * lu avant elle ne vaut plus (`generation`).
   */
  get blocsRecus(): readonly BlocCandidats[] { return this.blocs; }
  /**
   * Les notes des lignes gardées, chacune à son ordinal, telles que `noter`
   * les rend : à lire sans les modifier, jusqu'à la prochaine réduction.
   * `null` si l'une d'elles, absente ou `NaN`, a été rangée −∞, et après
   * `liberer`.
   */
  get notesGardees(): Float64Array | null { return this.absences || this.notes.length < this.gardes ? null : this.notes; }
  /**
   * Les ordinaux des `k` premières lignes gardées dans l'ordre (note
   * décroissante, ordre d'arrivée), croissants : la tête de l'ordre de base du
   * classement sous l'objectif lancé, sans rien trier ni déplacer
   * (`valeurDeRang` sur une copie des notes, comme `reduire`). Toutes les
   * lignes quand il y en a moins de `k`.
   */
  meilleures(k: number): Uint32Array {
    const n = this.gardes, notes = this.notes;
    exiger(Number.isSafeInteger(k) && k >= 0 && notes.length >= n, 'Tête de sélection invalide');
    const sortie = new Uint32Array(Math.min(k, n));
    if (k >= n) { for (let i = 0; i < n; i++) sortie[i] = i; return sortie; }
    if (k === 0) return sortie;
    const seuil = valeurDeRang(notes.slice(0, n), n, n - k);
    let auDessus = 0;
    for (let i = 0; i < n; i++) if (notes[i] > seuil) auDessus++;
    let egalesAPrendre = k - auDessus;
    for (let i = 0, prises = 0; prises < k; i++) {
      const note = notes[i];
      if (note > seuil || (note === seuil && egalesAPrendre-- > 0)) sortie[prises++] = i;
    }
    return sortie;
  }

  recevoir(blocs: BlocCandidats[]): void {
    exiger(!this.scelle, 'Flux déjà scellé');
    for (const b of blocs) {
      exiger(b.schema === 1 && b.debut === this.recus && b.longueur > 0 && b.longueur <= LIGNES_PAR_BLOC, 'Plage de candidats non contiguë');
      exiger(b.ids.length === 6 && b.totaux.length === 8 && b.gabarits.length === 8, 'Schéma de bloc inconnu');
      exiger(colonnesDuBloc(b).every((c) => c instanceof Float64Array && c.length >= b.longueur), 'Longueur de colonne invalide');
      if (this.gabarits) exiger(b.gabarits.every((g, j) => memeGabarit(g, this.gabarits![j])), 'Gabarit du flux incohérent');
      this.gabarits ??= b.gabarits;
      this.recus += b.longueur;
      const colonne = this.colonneDe(b);
      if (!this.seuilActif) this.adopter(b, colonne);
      else this.filtrer(b, colonne);
      if (this.gardes >= this.plafond + this.lot) this.reduire();
    }
  }

  /** La colonne où lire les notes de `b` ; sur le premier bloc reçu, seulement si elle dit ce que dit `noter`, ligne par ligne. */
  private colonneDe(b: BlocCandidats): Float64Array | null {
    const colonne = this.colonne?.(b) ?? null;
    if (!colonne || this.colonneVerifiee) return colonne;
    for (let i = 0; i < b.longueur; i++) {
      if (rangDe(colonne[i]) !== rangDe(this.noter(candidatDuBloc(b, i)))) { this.colonne = null; return null; }
    }
    this.colonneVerifiee = true;
    return colonne;
  }

  /**
   * Avant la première réduction, tout entre : le bloc est gardé tel quel, à
   * sa place, sans sa colonne `note`, dont les valeurs sont maintenant ici.
   * D'une recherche qui en prolonge une autre, sans ses doublons.
   */
  private adopter(recu: BlocCandidats, colonneRecue: Float64Array | null): void {
    let b = recu, colonne = colonneRecue;
    if (this.anciennes > 0) {
      const indices = this.indices;
      let nombre = 0;
      for (let i = 0; i < recu.longueur; i++) if (!this.dejaGardee(recu, i)) indices[nombre++] = i;
      if (nombre === 0) return;
      if (nombre < recu.longueur) {
        const nouvelles = (c: Float64Array) => { const n = new Float64Array(nombre); copierColonne(c, n, indices, 0, nombre, 0); return n; };
        b = { ...recu, longueur: nombre, ids: recu.ids.map(nouvelles), totaux: recu.totaux.map(nouvelles), efficience: nouvelles(recu.efficience) };
        colonne = colonneRecue && nouvelles(colonneRecue);
      }
    }
    const debut = this.gardes;
    this.reserver(debut + b.longueur);
    const notes = this.notes;
    let absences = false;
    for (let i = 0; i < b.longueur; i++) {
      const note = colonne ? colonne[i] : this.noter(candidatDuBloc(b, i));
      if (note === null || note !== note) { notes[debut + i] = -Infinity; absences = true; } else notes[debut + i] = note;
    }
    if (absences) this.absences = true;
    const garde = { ...b, debut };
    delete garde.note;
    this.blocs.push(garde);
    this.gardes += b.longueur;
  }

  /** Après une réduction : seules les lignes au-dessus du seuil entrent (un `NaN` ne dépasse rien). */
  private filtrer(b: BlocCandidats, colonne: Float64Array | null): void {
    const debut = this.gardes, seuil = this.seuil, indices = this.indices;
    this.reserver(debut + b.longueur);
    const notes = this.notes;
    let nombre = 0;
    if (colonne) {
      for (let i = 0; i < b.longueur; i++) { const note = colonne[i]; if (note > seuil && !this.dejaGardee(b, i)) { indices[nombre] = i; notes[debut + nombre++] = note; } }
    } else {
      for (let i = 0; i < b.longueur; i++) { const note = rangDe(this.noter(candidatDuBloc(b, i))); if (note > seuil && !this.dejaGardee(b, i)) { indices[nombre] = i; notes[debut + nombre++] = note; } }
    }
    this.recopier(b, nombre);
  }

  private reserver(n: number): void {
    if (n <= this.notes.length) return;
    let capacite = this.notes.length;
    while (capacite < n) capacite *= 2;
    const plus = new Float64Array(capacite);
    plus.set(this.notes.subarray(0, this.gardes));
    this.notes = plus;
  }

  /**
   * Recopie à la suite des lignes gardées les `nombre` lignes de `source`
   * que désigne `indices`, colonne par colonne ; leurs notes sont déjà à leur
   * place. Les blocs écrits ici sont pleins sauf le dernier : la ligne gardée
   * `i` est à la place `i % LIGNES_PAR_BLOC` du bloc `i / LIGNES_PAR_BLOC`.
   * `source` peut être l'un d'eux (réduction sur place) : une ligne ne s'écrit
   * jamais après la place où elle se lit, ni avant d'avoir été lue.
   */
  private recopier(source: BlocCandidats, nombre: number): void {
    const indices = this.indices;
    for (let fait = 0; fait < nombre;) {
      const rang = Math.floor(this.gardes / LIGNES_PAR_BLOC), place = this.gardes % LIGNES_PAR_BLOC;
      if (rang === this.blocs.length) this.blocs.push(nouveauBloc(this.gardes, this.gabarits!));
      const bloc = this.blocs[rang], lot = Math.min(nombre - fait, LIGNES_PAR_BLOC - place);
      for (let j = 0; j < 6; j++) copierColonne(source.ids[j], bloc.ids[j], indices, fait, lot, place);
      for (let j = 0; j < 8; j++) copierColonne(source.totaux[j], bloc.totaux[j], indices, fait, lot, place);
      copierColonne(source.efficience, bloc.efficience, indices, fait, lot, place);
      bloc.longueur = place + lot;
      this.gardes += lot; fait += lot;
    }
  }

  /**
   * Garde les `plafond` meilleures lignes, dans leur ordre d'arrivée, et pose
   * le seuil sur la note de la dernière. À note égale au seuil, les premières
   * arrivées restent.
   *
   * Rien ne se trie : le seuil est la note de rang `plafond` (`valeurDeRang`),
   * puis les lignes gardées se resserrent bloc par bloc. La première fois,
   * dans des blocs neufs : ceux qu'on a reçus ne se réécrivent pas. Ensuite
   * sur place, dans les blocs de la sélection.
   */
  private reduire(): void {
    const n = this.gardes, k = this.plafond;
    if (n <= k) return;
    const notes = this.notes, indices = this.indices;
    if (!this.tampon || this.tampon.length < n) this.tampon = new Float64Array(notes.length);
    this.tampon.set(notes.subarray(0, n));
    const seuil = valeurDeRang(this.tampon, n, n - k);
    let auDessus = 0;
    for (let i = 0; i < n; i++) if (notes[i] > seuil) auDessus++;
    let egalesAGarder = k - auDessus;
    const sources = this.blocs, surPlace = this.seuilActif;
    if (!surPlace) this.blocs = [];
    this.gardes = 0;
    // Les lignes gardées changent de place ; celles des recherches précédentes restent les premières.
    const anciennes = this.anciennes;
    this.connues = null; this.anciennes = 0;
    for (let b = 0, ligne = 0, ecrites = 0; ligne < n; b++) {
      const source = sources[b], longueur = surPlace ? Math.min(LIGNES_PAR_BLOC, n - ligne) : source.longueur;
      let nombre = 0;
      for (let i = 0; i < longueur; i++, ligne++) {
        const note = notes[ligne];
        if (note > seuil || (note === seuil && egalesAGarder-- > 0)) { indices[nombre++] = i; notes[ecrites++] = note; if (ligne < anciennes) this.anciennes++; }
      }
      this.recopier(source, nombre);
      // Rendu dès sa lecture : la première réduction ne double pas la mémoire du flux.
      if (!surPlace) sources[b] = undefined as unknown as BlocCandidats;
    }
    if (surPlace) this.blocs.length = Math.ceil(k / LIGNES_PAR_BLOC);
    exiger(this.gardes === k, 'Réduction de la sélection incohérente');
    this.seuil = seuil; this.seuilActif = true; this.reductions++;
  }

  lire(i: number): BuildCandidate {
    if (!Number.isInteger(i) || i < 0 || i >= this.gardes) throw new Error('Ordinal de candidat absent');
    let gauche = 0, droite = this.blocs.length - 1;
    while (gauche < droite) {
      const milieu = Math.ceil((gauche + droite) / 2);
      if (this.blocs[milieu].debut <= i) gauche = milieu; else droite = milieu - 1;
    }
    const b = this.blocs[gauche];
    return candidatDuBloc(b, i - b.debut);
  }

  /** Le flux est complet (`nombre` : tout ce que la recherche a trouvé) : la dernière réduction ramène au plafond. */
  scellerColonnes(nombre: number): void {
    exiger(!this.scelle && nombre === this.recus, 'Scellement incomplet ou répété');
    this.reduire();
    this.scelle = true; this.tampon = null; this.connues = null;
  }

  /** Comme `scellerColonnes`, et rend les lignes gardées en objets (CLI). */
  sceller(nombre: number): BuildCandidate[] {
    this.scellerColonnes(nombre);
    const candidats: BuildCandidate[] = [];
    for (const b of this.blocs) {
      for (let i = 0; i < b.longueur; i++) candidats.push(candidatDuBloc(b, i));
      b.ids = []; b.totaux = []; b.efficience = new Float64Array(0);
    }
    this.blocs = [];
    return candidats;
  }

  liberer(): void { this.blocs = []; this.notes = new Float64Array(0); this.tampon = null; this.connues = null; }
}
