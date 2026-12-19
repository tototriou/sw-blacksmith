// Les meilleurs builds au-delà du plafond : le flux trouvé par la recherche,
// ramené aux `plafond` meilleurs selon une note, l'objectif lancé
// (docs/04-decisions/adr/plafond-de-builds.md). Le classeur de l'écran et le
// CLI en tiennent un chacun ; le moteur, lui, ne s'arrête plus au plafond
// (`SearchParams.auDelaDuPlafond`).
import type { BuildCandidate } from './runeBuildOptim';
import { LIGNES_PAR_BLOC, candidatDuBloc, memeGabarit, type BlocCandidats, type GabaritCandidat } from './candidatsCompacts';

/**
 * La note d'un build, dans le sens du tri : la plus grande d'abord. Absente
 * (`null`) ou `NaN`, elle compte comme −∞ : ce build passe après tous ceux
 * qui en ont une.
 */
export type NoterSelection = (c: BuildCandidate) => number | null;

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
 * Chaque ligne est notée à son arrivée, une seule fois. Même interface de
 * lecture que `RecepteurCandidats` (`longueur`, `lire`, `blocsRecus`), sur
 * les lignes gardées ; `trouves` compte tout le reçu.
 */
export class SelectionDesMeilleurs {
  readonly lot: number;
  private blocs: BlocCandidats[] = [];
  private notes = new Float64Array(LIGNES_PAR_BLOC);
  private gardes = 0;
  private recus = 0;
  private seuil = -Infinity;
  private seuilActif = false;
  private reductions = 0;
  private scelle = false;
  private gabarits: GabaritCandidat[] | null = null;
  // Le dernier bloc créé ici, le seul où une ligne se recopie : un bloc
  // adopté garde les colonnes reçues, qu'on ne réécrit pas.
  private propre: BlocCandidats | null = null;

  constructor(readonly plafond: number, private readonly noter: NoterSelection, lot = Math.ceil(plafond / 8)) {
    exiger(Number.isSafeInteger(plafond) && plafond >= 1, 'Plafond de sélection invalide');
    exiger(Number.isSafeInteger(lot) && lot >= 1, 'Lot de sélection invalide');
    this.lot = lot;
  }

  /** Les lignes gardées. */
  get longueur(): number { return this.gardes; }
  /** Les lignes reçues : tout ce que la recherche a trouvé jusqu'ici. */
  get trouves(): number { return this.recus; }
  /** Change à chaque réduction qui retire des lignes : leurs ordinaux ne désignent plus les mêmes builds. */
  get generation(): number { return this.reductions; }
  /**
   * La note que doit dépasser strictement une ligne reçue ensuite pour entrer
   * (`−Infinity` avant la première réduction). Elle ne fait que monter : la
   * recherche peut s'en servir pour ne plus produire ce qui serait écarté ici
   * (seuilDeNote.ts).
   */
  get seuilDEntree(): number { return this.seuilActif ? this.seuil : -Infinity; }
  /** Les lignes gardées, dans l'ordre d'arrivée : la source du magasin, à lire sans les modifier. */
  get blocsRecus(): readonly BlocCandidats[] { return this.blocs; }

  recevoir(blocs: BlocCandidats[]): void {
    exiger(!this.scelle, 'Flux déjà scellé');
    for (const b of blocs) {
      exiger(b.schema === 1 && b.debut === this.recus && b.longueur > 0 && b.longueur <= LIGNES_PAR_BLOC, 'Plage de candidats non contiguë');
      exiger(b.ids.length === 6 && b.totaux.length === 8 && b.gabarits.length === 8, 'Schéma de bloc inconnu');
      exiger([...b.ids, ...b.totaux, b.efficience].every((c) => c instanceof Float64Array && c.length >= b.longueur), 'Longueur de colonne invalide');
      if (this.gabarits) exiger(b.gabarits.every((g, j) => memeGabarit(g, this.gabarits![j])), 'Gabarit du flux incohérent');
      this.gabarits ??= b.gabarits;
      this.recus += b.longueur;
      if (!this.seuilActif) this.adopter(b);
      else this.filtrer(b);
      if (this.gardes >= this.plafond + this.lot) this.reduire();
    }
  }

  /** Avant la première réduction, tout entre : le bloc est gardé tel quel, à sa place. */
  private adopter(b: BlocCandidats): void {
    this.reserver(this.gardes + b.longueur);
    for (let i = 0; i < b.longueur; i++) this.notes[this.gardes + i] = rangDe(this.noter(candidatDuBloc(b, i)));
    this.blocs.push({ ...b, debut: this.gardes });
    this.gardes += b.longueur;
  }

  /** Après une réduction : seules les lignes au-dessus du seuil entrent. */
  private filtrer(b: BlocCandidats): void {
    for (let i = 0; i < b.longueur; i++) {
      const note = rangDe(this.noter(candidatDuBloc(b, i)));
      if (note > this.seuil) this.copier(b, i, note);
    }
  }

  private reserver(n: number): void {
    if (n <= this.notes.length) return;
    let capacite = this.notes.length;
    while (capacite < n) capacite *= 2;
    const plus = new Float64Array(capacite);
    plus.set(this.notes.subarray(0, this.gardes));
    this.notes = plus;
  }

  /** Recopie la ligne `i` de `source` à la fin des lignes gardées. */
  private copier(source: BlocCandidats, i: number, note: number): void {
    let bloc = this.blocs[this.blocs.length - 1];
    if (!bloc || bloc !== this.propre || bloc.longueur === LIGNES_PAR_BLOC) {
      bloc = this.propre = nouveauBloc(this.gardes, this.gabarits!);
      this.blocs.push(bloc);
    }
    const k = bloc.longueur++;
    for (let j = 0; j < 6; j++) bloc.ids[j][k] = source.ids[j][i];
    for (let j = 0; j < 8; j++) bloc.totaux[j][k] = source.totaux[j][i];
    bloc.efficience[k] = source.efficience[i];
    this.reserver(this.gardes + 1);
    this.notes[this.gardes++] = note;
  }

  /**
   * Garde les `plafond` meilleures lignes, dans leur ordre d'arrivée, et pose
   * le seuil sur la note de la dernière. À note égale au seuil, les premières
   * arrivées restent.
   */
  private reduire(): void {
    const n = this.gardes, k = this.plafond;
    if (n <= k) return;
    const triees = this.notes.slice(0, n).sort();
    const seuil = triees[n - k];
    let auDessus = 0;
    for (let i = 0; i < n; i++) if (this.notes[i] > seuil) auDessus++;
    let egalesAGarder = k - auDessus;
    const anciens = this.blocs, notes = this.notes;
    this.blocs = []; this.propre = null; this.notes = new Float64Array(Math.max(LIGNES_PAR_BLOC, k + this.lot)); this.gardes = 0;
    let ligne = 0;
    for (let b = 0; b < anciens.length; b++) {
      const bloc = anciens[b];
      for (let i = 0; i < bloc.longueur; i++, ligne++) {
        const note = notes[ligne];
        if (note > seuil || (note === seuil && egalesAGarder-- > 0)) this.copier(bloc, i, note);
      }
      // Rendu dès sa lecture : la réduction ne double pas la mémoire du flux.
      anciens[b] = undefined as unknown as BlocCandidats;
    }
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
    this.scelle = true;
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

  liberer(): void { this.blocs = []; this.propre = null; this.notes = new Float64Array(0); }
}
