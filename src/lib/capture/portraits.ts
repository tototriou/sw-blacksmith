// Reconnaissance d'un monstre à son portrait, portée du projet
// « Youtube-to-offenses-decks » (portraits.py), dont les réglages ont été
// choisis sur 2 799 portraits étiquetés.
//
// Descripteur : la zone centrale du portrait (sans le cadre, les étoiles en
// haut, la barre de VIT et la pastille de chef en bas), ramenée à 24 × 24, en
// Lab, centrée-réduite canal par canal, et la TEINTE moyenne de cette zone.
// Score = corrélation normalisée (1 = identique), moins une pénalité d'écart de
// teinte : plusieurs éléments d'un même monstre ont le même dessin et ne
// diffèrent que par la couleur, que la réduction canal par canal efface.
//
// La banque (un descripteur par portrait SWARFARM de monstre obtenable et
// éveillé) est construite hors ligne par scripts/construire-banque-portraits.ts.

import { decouper, reduire, type Image } from './image';

export const COTE = 24;
export const TAILLE = COTE * COTE * 3;
// Zone utile, en fraction du portrait sans cadre : x, y, largeur, hauteur.
const INTERIEUR = [0.1, 0.25, 0.8, 0.5] as const;
// Bordure du portrait dans le jeu, en fraction du côté. Les icônes de la banque
// n'en ont pas.
export const CADRE = 0.04;
// Recalage de la découpe, en fraction du côté : chaque monstre garde son
// meilleur score sur toutes les découpes voisines.
const DECALAGES = [-0.06, -0.03, 0, 0.03, 0.06];
const TAILLES = [-0.06, 0, 0.06];
// Teinte : direction moyenne (a, b), divisée par sa norme plus AMORTI (unités
// Lab) ; pénalité = POIDS_TEINTE × distance des deux vecteurs.
const AMORTI = 6;
const POIDS_TEINTE = 0.2;

// sRVB (0-255) → Lab (D65).
function lab(r: number, v: number, b: number): [number, number, number] {
  const lin = (c: number) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  const R = lin(r), V = lin(v), B = lin(b);
  const X = (0.4124564 * R + 0.3575761 * V + 0.1804375 * B) / 0.95047;
  const Y = 0.2126729 * R + 0.7151522 * V + 0.072175 * B;
  const Z = (0.0193339 * R + 0.119192 * V + 0.9503041 * B) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function zone(portrait: Image, cadre: number): Image | null {
  let p: Image | null = portrait;
  if (cadre) {
    const dx = Math.floor(p.largeur * cadre), dy = Math.floor(p.hauteur * cadre);
    p = decouper(p, dx, dy, p.largeur - 2 * dx, p.hauteur - 2 * dy);
  }
  if (!p) return null;
  const [x, y, l, h] = INTERIEUR;
  return decouper(p, p.largeur * x, p.hauteur * y, p.largeur * l, p.hauteur * h);
}

export interface Signature {
  dessin: Float32Array; // TAILLE valeurs, de norme 1
  teinte: [number, number];
}

export function signature(portrait: Image, cadre = 0): Signature | null {
  const z = zone(portrait, cadre);
  if (!z) return null;
  const rvb = reduire(z, COTE, COTE);
  const n = COTE * COTE;
  const labs = new Float32Array(TAILLE);
  for (let i = 0; i < n; i++) {
    const [L, a, b] = lab(rvb[i * 3], rvb[i * 3 + 1], rvb[i * 3 + 2]);
    labs[i * 3] = L; labs[i * 3 + 1] = a; labs[i * 3 + 2] = b;
  }
  const dessin = new Float32Array(TAILLE);
  const moyenneAb = [0, 0];
  for (let c = 0; c < 3; c++) {
    let m = 0;
    for (let i = 0; i < n; i++) m += labs[i * 3 + c];
    m /= n;
    if (c > 0) moyenneAb[c - 1] = m;
    let v = 0;
    for (let i = 0; i < n; i++) v += (labs[i * 3 + c] - m) ** 2;
    const et = Math.sqrt(v / n) + 1e-6;
    for (let i = 0; i < n; i++) dessin[i * 3 + c] = (labs[i * 3 + c] - m) / et / Math.sqrt(TAILLE);
  }
  // La teinte : moyenne (a, b) de la zone réduite, qui vaut celle de la zone
  // entière à l'arrondi près (la réduction est une moyenne de surface).
  const norme = Math.hypot(moyenneAb[0], moyenneAb[1]) + AMORTI;
  return { dessin, teinte: [moyenneAb[0] / norme, moyenneAb[1] / norme] };
}

// La découpe [x, y, l, h] et ses voisines, décalées et agrandies ou réduites.
// ⚠️ Les PROCHES_VOISINES premières sont la découpe à sa taille et ses huit
// voisines les plus proches (décalages de 0 et ± 0,03) : le premier tri de
// `Banque.reconnaitre` ne regarde qu'elles.
export const PROCHES_VOISINES = 9;
const proche = (d: number) => Math.abs(d) <= 0.03;
export function variantes(img: Image, [x, y, l, h]: [number, number, number, number]): Image[] {
  const proches: Image[] = [], autres: Image[] = [];
  for (const dt of TAILLES) {
    const lt = Math.round(l * (1 + dt)), ht = Math.round(h * (1 + dt));
    for (const fx of DECALAGES) {
      for (const fy of DECALAGES) {
        const m = decouper(img, x + fx * l - (lt - l) / 2, y + fy * h - (ht - h) / 2, lt, ht);
        if (m && m.largeur > 4 && m.hauteur > 4) (dt === 0 && proche(fx) && proche(fy) ? proches : autres).push(m);
      }
    }
  }
  return [...proches, ...autres];
}

// ---- La banque ----------------------------------------------------------

// `dessins` : chaque valeur du dessin multipliée par ECHELLE × √TAILLE (une
// valeur centrée-réduite, entre -4 et 4 en pratique, tient sur un octet signé).
export const ECHELLE = 30;
export interface ContenuBanque {
  // L'identifiant de référence (paire collab ramenée à la forme au plus petit
  // com2usId, comme le bestiaire de l'app) : deux portraits peuvent le partager.
  ids: number[];
  teintes: Float32Array; // 2 par portrait
  dessins: Int8Array; // TAILLE par portrait
}

// Le fichier de la banque (banque-portraits.bin), petit-boutiste :
//   u32 VERSION_BANQUE, u32 COTE, u32 n, puis n × u32 (ids),
//   2n × f32 (teintes), n × TAILLE × i8 (dessins).
// ⚠️ Binaire, pas du JSON : le navigateur le lit sans analyser 2,7 Mo de texte
// ni décoder de base64.
const VERSION_BANQUE = 2;
const ENTETE = 12;
const longueurBanque = (n: number) => ENTETE + n * (4 + 8 + TAILLE);

export function ecrireBanque(c: ContenuBanque): Uint8Array {
  const n = c.ids.length;
  const octets = new Uint8Array(longueurBanque(n));
  const vue = new DataView(octets.buffer);
  [VERSION_BANQUE, COTE, n, ...c.ids].forEach((v, i) => vue.setUint32(i * 4, v, true));
  c.teintes.forEach((v, i) => vue.setFloat32(ENTETE + n * 4 + i * 4, v, true));
  octets.set(new Uint8Array(c.dessins.buffer, c.dessins.byteOffset, c.dessins.length), ENTETE + n * 12);
  return octets;
}

// Lève si le fichier n'est pas une banque entière de cette version.
export function lireBanque(octets: Uint8Array): ContenuBanque {
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  if (octets.length < ENTETE || vue.getUint32(0, true) !== VERSION_BANQUE || vue.getUint32(4, true) !== COTE)
    throw new Error('banque de portraits incompatible');
  const n = vue.getUint32(8, true);
  if (octets.length !== longueurBanque(n)) throw new Error('banque de portraits tronquée');
  return {
    ids: Array.from({ length: n }, (_, i) => vue.getUint32(ENTETE + i * 4, true)),
    teintes: Float32Array.from({ length: n * 2 }, (_, i) => vue.getFloat32(ENTETE + n * 4 + i * 4, true)),
    // Une vue sur le fichier, pas une copie : c'est l'essentiel de son poids.
    dessins: new Int8Array(octets.buffer, octets.byteOffset + ENTETE + n * 12, n * TAILLE),
  };
}

// Sous ce score, le portrait n'est pas celui d'un monstre : la capture n'est
// pas l'écran attendu (un portrait juste dépasse 0,8).
export const SCORE_PORTRAIT_MIN = 0.5;
// Écart au deuxième candidat sous lequel le portrait est dit incertain.
export const ECART_DOUTE = 0.05;

export interface Candidat { com2usId: number; score: number }
export interface Reconnaissance { meilleur: Candidat; suivants: Candidat[] }

// ---- Le premier tri ------------------------------------------------------
//
// Comparer chaque découpe à chaque icône coûte 75 × 1 171 produits de 1 728
// valeurs par portrait : la moitié du temps d'une lecture (1,3 s sur six
// portraits). La reconnaissance se fait donc en deux temps :
//   1. un PREMIER TRI, sur un dessin grossi (blocs de BLOC × BLOC cases, 8 × 8
//      au lieu de 24 × 24) et sur les PROCHES_VOISINES découpes seulement,
//      donne à chaque monstre un score approché ;
//   2. les RETENUS meilleurs monstres de ce tri reçoivent leur score exact,
//      sur toutes les découpes. Les autres n'ont pas de score.
// Cinq fois plus rapide, signatures comprises. ⚠️ Le résultat n'est pas
// garanti identique : un monstre que le premier tri classe au-delà de RETENUS
// n'est plus vu. Relevé contre la comparaison complète (`exhaustif`) : sur les
// 51 portraits reconnus de vraies captures de téléphone (à leur taille,
// réduites à 75 % et 50 % et compressées), mêmes quatre candidats, mêmes
// scores ; le monstre reconnu est toujours dans les deux premiers du tri, ses
// trois suivants au plus au 42e rang. Sur les 1 171 icônes SWARFARM posées
// dans un cadre, décalées et compressées : toujours le même monstre reconnu,
// et 7 fois un troisième ou quatrième candidat différent, sous 0,4. Le score
// de chaque candidat rendu est exact.
const BLOC = 3;
const COTE_GROS = COTE / BLOC;
const TAILLE_GROS = COTE_GROS * COTE_GROS * 3;
export const RETENUS = 96;

// Le dessin grossi : chaque bloc de BLOC × BLOC cases, canal par canal, réduit
// à sa somme. Le produit de deux dessins grossis, divisé par BLOC², est celui
// de leurs projections sur les dessins constants par bloc.
function grossir(dessin: ArrayLike<number>, sortie: Float32Array, debut = 0): void {
  for (let y = 0; y < COTE; y++) {
    const ligne = Math.floor(y / BLOC) * COTE_GROS;
    for (let x = 0; x < COTE; x++) {
      const o = (ligne + Math.floor(x / BLOC)) * 3, i = debut + (y * COTE + x) * 3;
      sortie[o] += dessin[i]; sortie[o + 1] += dessin[i + 1]; sortie[o + 2] += dessin[i + 2];
    }
  }
}

export class Banque {
  readonly ids: number[];
  private readonly dessins: Int8Array;
  private readonly teintes: Float32Array;
  private readonly gros: Float32Array;
  // Les portraits de chaque monstre (deux pour une paire collab).
  private readonly portraitsDe = new Map<number, number[]>();

  constructor(s: ContenuBanque) {
    this.ids = s.ids;
    this.teintes = s.teintes;
    this.dessins = s.dessins;
    this.gros = new Float32Array(s.ids.length * TAILLE_GROS);
    for (let k = 0; k < s.ids.length; k++) {
      grossir(this.dessins, this.gros.subarray(k * TAILLE_GROS, (k + 1) * TAILLE_GROS), k * TAILLE);
      const liste = this.portraitsDe.get(s.ids[k]);
      if (liste) liste.push(k);
      else this.portraitsDe.set(s.ids[k], [k]);
    }
  }

  private penalite(k: number, s: Signature): number {
    return POIDS_TEINTE * Math.hypot(this.teintes[k * 2] - s.teinte[0], this.teintes[k * 2 + 1] - s.teinte[1]);
  }

  // Le score exact du portrait k : son meilleur sur toutes les découpes.
  private score(k: number, sigs: Signature[]): number {
    const echelle = ECHELLE * Math.sqrt(TAILLE);
    const base = k * TAILLE;
    let meilleur = -Infinity;
    for (const s of sigs) {
      let produit = 0;
      for (let i = 0; i < TAILLE; i++) produit += this.dessins[base + i] * s.dessin[i];
      const score = produit / echelle - this.penalite(k, s);
      if (score > meilleur) meilleur = score;
    }
    return meilleur;
  }

  // Les monstres que le premier tri donne les plus probables (voir plus haut).
  private premierTri(sigs: Signature[]): number[] {
    const echelle = ECHELLE * Math.sqrt(TAILLE) * BLOC * BLOC;
    const gros = sigs.slice(0, PROCHES_VOISINES).map((s) => {
      const g = new Float32Array(TAILLE_GROS);
      grossir(s.dessin, g);
      return { g, s };
    });
    const parId = new Map<number, number>();
    for (let k = 0; k < this.ids.length; k++) {
      const base = k * TAILLE_GROS;
      let meilleur = -Infinity;
      for (const { g, s } of gros) {
        let produit = 0;
        for (let i = 0; i < TAILLE_GROS; i++) produit += this.gros[base + i] * g[i];
        const score = produit / echelle - this.penalite(k, s);
        if (score > meilleur) meilleur = score;
      }
      const id = this.ids[k];
      if (meilleur > (parId.get(id) ?? -Infinity)) parId.set(id, meilleur);
    }
    return [...parId].sort((a, b) => b[1] - a[1]).slice(0, RETENUS).map(([id]) => id);
  }

  // Les découpes d'un même portrait (voir `variantes`) : chaque monstre garde
  // son meilleur score. Les portraits d'un même monstre (deux faces d'une paire
  // collab) ne se font pas concurrence : le suivant est le meilleur AUTRE.
  // `exhaustif` : sans premier tri (la référence des vérifications).
  reconnaitre(decoupes: Image[], n = 3, exhaustif = false): Reconnaissance | null {
    const sigs = decoupes.map((d) => signature(d, CADRE)).filter((s): s is Signature => s !== null);
    if (sigs.length === 0 || this.ids.length === 0) return null;
    // Le premier tri n'épargne rien sur une petite banque ou une seule découpe.
    const trier = !exhaustif && this.portraitsDe.size > RETENUS && sigs.length > PROCHES_VOISINES;
    const ids = trier ? this.premierTri(sigs) : [...this.portraitsDe.keys()];
    const parId = new Map<number, number>();
    for (const id of ids) {
      let meilleur = -Infinity;
      for (const k of this.portraitsDe.get(id)!) meilleur = Math.max(meilleur, this.score(k, sigs));
      parId.set(id, meilleur);
    }
    const tries = [...parId].sort((a, b) => b[1] - a[1]).slice(0, n + 1).map(([com2usId, score]) => ({ com2usId, score }));
    return { meilleur: tries[0], suivants: tries.slice(1) };
  }
}

// Pour le script de construction : la signature d'une icône, quantifiée.
export function quantifier(dessin: Float32Array): Int8Array {
  const echelle = ECHELLE * Math.sqrt(TAILLE);
  const q = new Int8Array(TAILLE);
  for (let i = 0; i < TAILLE; i++) q[i] = Math.max(-127, Math.min(127, Math.round(dessin[i] * echelle)));
  return q;
}
