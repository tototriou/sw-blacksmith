// `/speedtune` : lecture d'une capture de l'écran de préparation de siège
// (src/lib/capture/, décodage du service dans api/_source/capture/), analyse
// par le moteur de speed tuning de l'app, et
// le point d'arrivée des interactions Discord (api/_source/speedtune/).
//
// ⚠️ Aucune vraie capture dans le dépôt (public) : les écrans sont RECOMPOSÉS
// aux positions de la mise en page réelle, avec des portraits synthétiques et
// des chiffres dessinés depuis les gabarits. Les vraies captures, posées en
// local dans tests/captures-speedtune/ (gitignoré), sont lues par
// testCapturesReelles. Le calcul, lui, part des vrais monstres et de leurs
// vrais kits (public/data).

import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { decoderImage } from '../api/_source/capture/decodage';
import { decouper, demiTaille, dimensionsPng, imageTropGrande, reduire, type Image } from '../src/lib/capture/image';
import { Banque, quantifier, RETENUS, signature, TAILLE, variantes, ecrireBanque, lireBanque } from '../src/lib/capture/portraits';
import { HAUTEUR_CHIFFRE_MIN, lireNombre, scoresParSynthese, type Gabarits } from '../src/lib/capture/chiffres';
import { hypothesesVit, lireEcranPreparation, lirePortraits, lireVitesse } from '../src/lib/capture/ecranPreparation';
import { trouverCartes } from '../src/lib/capture/cartes';
import { analyserEquipe, combatsSelonRapide, runesAuPire, sortsLances, type ChoixAttaquant, type ResultatSpeedTune } from '../api/_source/speedtune/analyse';
import { adresseEnPng, creerInteractions, etatDeLecture, repondre, signatureValide, valeurChamp, type Ressources } from '../api/_source/speedtune/interactions';
import { champsDeModale, embedErreur, ICONE_APP, LIEN_OUTIL, langueDe, type Bouton, type Embed, type Menu, type Modale, type Rangee } from '../api/_source/speedtune/message';
import { decoderEtat, encoderEtat, LONGUEUR_MAX, VIT_INCONNUE, type Etat } from '../api/_source/speedtune/etat';
import { creerEmojis } from '../api/_source/speedtune/emojis';
import gabaritsJson from '../src/lib/capture/chiffres-gabarits.json';
import { combatSpeed, runeSpeedForTarget, siegeLeadFor, speedLeadOf } from '../src/lib/speed';
import { kitVitesse, sortsVitesse } from '../src/lib/speedTuneKit';
import { passifsVitesse, pointsDeGain } from '../src/lib/speedTunePassif';
import type { DonneesKit } from '../src/lib/speedTuneAuto';
import type { DetailMonstre } from '../src/lib/monsterSkills';
import type { Monster } from '../src/types';
import { egal, ignore, monstersJson, ok, titre } from './outils';

const gabarits = gabaritsJson as Gabarits;

// ---- Fabrication d'images ------------------------------------------------

function imageUnie(l: number, h: number, [r, v, b]: [number, number, number]): Image {
  const rgba = new Uint8Array(l * h * 4);
  for (let i = 0; i < l * h; i++) { rgba[i * 4] = r; rgba[i * 4 + 1] = v; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = 255; }
  return { largeur: l, hauteur: h, rgba };
}

// Un « portrait » : motif pseudo-aléatoire déterministe (graine), dans une
// teinte donnée — deux graines différentes = deux dessins ; même graine et
// teintes différentes = un même monstre de deux éléments.
function portrait(graine: number, teinte: [number, number, number], cote = 96): Image {
  const img = imageUnie(cote, cote, [0, 0, 0]);
  let s = graine;
  const hasard = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const taches = Array.from({ length: 14 }, () => ({ x: hasard() * cote, y: hasard() * cote, r: 6 + hasard() * 18, k: 0.2 + hasard() * 0.8 }));
  for (let y = 0; y < cote; y++) for (let x = 0; x < cote; x++) {
    let k = 0.15;
    for (const t of taches) if ((x - t.x) ** 2 + (y - t.y) ** 2 < t.r ** 2) k = Math.max(k, t.k);
    const i = (y * cote + x) * 4;
    img.rgba[i] = teinte[0] * k; img.rgba[i + 1] = teinte[1] * k; img.rgba[i + 2] = teinte[2] * k;
  }
  return img;
}

// Colle `src` redimensionnée (plus proche voisin) dans le rectangle de `dst`.
function coller(dst: Image, src: Image, x0: number, y0: number, l: number, h: number) {
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    const sx = Math.min(src.largeur - 1, Math.floor((x / l) * src.largeur));
    const sy = Math.min(src.hauteur - 1, Math.floor((y / h) * src.hauteur));
    const d = ((Math.round(y0) + y) * dst.largeur + Math.round(x0) + x) * 4, s = (sy * src.largeur + sx) * 4;
    if (d < 0 || d >= dst.rgba.length) continue;
    dst.rgba.set(src.rgba.subarray(s, s + 4), d);
  }
}

// Un nombre en blanc, chiffre par chiffre depuis les gabarits (le dernier
// modèle de chaque chiffre : un glyphe relevé sur une vraie capture), sur fond
// sombre. Chaque pixel est la MOYENNE du gabarit sur sa surface, comme
// l'anticrénelage du jeu : un échantillonnage au plus proche voisin donne, à
// 8 pixels, des chiffres en escalier qu'aucune capture ne montre.
function nombre(texte: string, hGlyphe: number, soudes = false): Image {
  const lG = Math.round((hGlyphe * gabarits.l) / gabarits.h);
  // `soudes` : chiffres collés, sans colonne vide entre eux (les petits
  // caractères de la fenêtre PC, que l'anticrénelage soude).
  const pas = soudes ? lG : lG + Math.max(2, Math.round(hGlyphe / 6));
  const img = imageUnie(texte.length * pas + 8, hGlyphe + 8, [40, 40, 44]);
  const moyenne = (m: number[], x0: number, x1: number, y0: number, y1: number) => {
    let s = 0, p = 0;
    for (let y = Math.floor(y0); y < Math.ceil(y1); y++) for (let x = Math.floor(x0); x < Math.ceil(x1); x++) {
      const w = (Math.min(x + 1, x1) - Math.max(x, x0)) * (Math.min(y + 1, y1) - Math.max(y, y0));
      if (w > 0) { s += m[y * gabarits.l + x] * w; p += w; }
    }
    return p ? s / p : 0;
  };
  [...texte].forEach((c, k) => {
    const modeles = gabarits.chiffres[c];
    const m = modeles[modeles.length - 1];
    for (let y = 0; y < hGlyphe; y++) for (let x = 0; x < lG; x++) {
      const fx = gabarits.l / lG, fy = gabarits.h / hGlyphe;
      const v = moyenne(m, x * fx, (x + 1) * fx, y * fy, (y + 1) * fy);
      const i = ((y + 4) * img.largeur + 4 + k * pas + x) * 4;
      const p = 40 + v * 215;
      img.rgba[i] = p; img.rgba[i + 1] = p; img.rgba[i + 2] = p;
    }
  });
  return img;
}

function banqueDe(entrees: { id: number; img: Image }[]): Banque {
  const sigs = entrees.map((e) => signature(e.img)!);
  const dessins = new Int8Array(entrees.length * TAILLE);
  sigs.forEach((s, k) => dessins.set(quantifier(s.dessin), k * TAILLE));
  // Par le fichier, comme la vraie banque.
  return new Banque(lireBanque(ecrireBanque({ ids: entrees.map((e) => e.id), teintes: Float32Array.from(sigs.flatMap((x) => x.teinte)), dessins })));
}

type Rect = [number, number, number, number];
type Rvb = [number, number, number];
const CADRE_BLEU: Rvb = [100, 155, 255];
const CADRE_DORE: Rvb = [200, 160, 80];
const CADRE_GRIS: Rvb = [120, 120, 120];
const CADRE_BRONZE: Rvb = [97, 72, 33];

// L'écran de préparation recomposé : fond brun, les cartes à leur place, cadre
// BLEU pour les attaquants d'un deck préréglé (`cadreAttaque` : doré pour un
// deck composé sur le moment, bronze, gris…) et DORÉ pour la défense, comme
// dans le jeu ; VIT des attaquants (les trois premières cartes qui en ont une
// dans `vitesses`) dans une pastille en bas à droite (`pc` : chiffres de la
// fenêtre PC, plus petits et plus bas).
function dessiner(l: number, h: number, rects: Rect[], portraits: Image[], vitesses: string[], pc: boolean, cadreAttaque: Rvb = CADRE_BLEU, cadreDefense: Rvb = CADRE_DORE): Image {
  const img = imageUnie(l, h, [52, 40, 30]);
  portraits.forEach((p, k) => {
    if (!rects[k]) return;
    const [x, y, cl, ch] = rects[k];
    coller(img, imageUnie(4, 4, k < 3 ? cadreAttaque : cadreDefense), x, y, cl, ch);
    const cadre = Math.round(cl * 0.04);
    coller(img, p, x + cadre, y + cadre, cl - 2 * cadre, ch - 2 * cadre);
    if (k >= 3 || vitesses[k] === undefined) return;
    if (pc) {
      // PC : des chiffres de 9 pixels, plus bas dans la carte.
      const n = nombre(vitesses[k], Math.round(ch * 0.096));
      coller(img, imageUnie(4, 4, [40, 40, 44]), x + 0.62 * cl, y + 0.83 * ch, 0.34 * cl, 0.13 * ch);
      coller(img, n, x + 0.66 * cl, y + 0.845 * ch - 4, n.largeur, n.hauteur);
    } else {
      const n = nombre(vitesses[k], Math.round(ch * 0.105));
      coller(img, imageUnie(4, 4, [40, 40, 44]), x + 0.62 * cl, y + 0.79 * ch, 0.34 * cl, 0.16 * ch);
      coller(img, n, x + 0.66 * cl, y + 0.8 * ch, n.largeur, n.hauteur);
    }
  });
  return img;
}

// Les coins d'une carte arrondis au rayon donné, comme sur un téléphone : le
// fond reprend ce qui sort du quart de cercle. Le bord haut du contour n'a
// alors plus ses côtés à son bout : il ne se trouve que par la rangée
// (cartes.ts), après le bord intérieur, resté carré.
const FOND_ECRAN: Rvb = [52, 40, 30];
function arrondir(img: Image, [x, y, l, h]: Rect, rayon: number) {
  for (let dy = 0; dy < rayon; dy++) for (let dx = 0; dx < rayon; dx++) {
    if ((rayon - dx - 0.5) ** 2 + (rayon - dy - 0.5) ** 2 <= rayon ** 2) continue;
    for (const [px, py] of [[x + dx, y + dy], [x + l - 1 - dx, y + dy], [x + dx, y + h - 1 - dy], [x + l - 1 - dx, y + h - 1 - dy]]) {
      img.rgba.set(FOND_ECRAN, (py * img.largeur + px) * 4);
    }
  }
}

// Un téléphone en 2340 × 1080 (relevé) : attaquants de 172 × 170 au pas de
// 196, défense de 169 × 167 (un cadre doré fait trois pixels de moins qu'un
// cadre bleu), coins arrondis.
const ATTAQUE_ARRONDIE: Rect[] = [[344, 276, 172, 170], [540, 276, 172, 170], [736, 276, 172, 170]];
const DEFENSE_ARRONDIE: Rect[] = [[1434, 278, 169, 167], [1630, 278, 169, 167], [1826, 278, 169, 167]];
const RAYON_COIN = 14;
function ecranArrondi(rects: Rect[], portraits: Image[], vitesses: string[], hauteur = 1080, cadreAttaque: Rvb = CADRE_BLEU): Image {
  const img = dessiner(2340, hauteur, rects, portraits, vitesses, false, cadreAttaque);
  rects.forEach((r) => arrondir(img, r, RAYON_COIN));
  return img;
}

// Des mises en page relevées sur de vraies captures, pour placer les cartes :
// bord gauche de chaque carte en fraction de la hauteur depuis le centre,
// haut et côté en fraction de la hauteur. Le lecteur, lui, ne les connaît pas.
const MISES_EN_PAGE = {
  telephone: { x: [-0.7371, -0.5564, -0.3749, 0.218, 0.3986, 0.5801], y: 0.2578, cote: 0.1535 }, // 2556 × 1179
  fenetre: { x: [-0.6473, -0.5057, -0.3629, 0.2328, 0.3756, 0.5185], y: 0.2793, cote: 0.1199 }, // 1417 × 784, barre de titre comprise
};

function ecran(portraits: Image[], vitesses: string[], l = 2556, h = 1179, mise: keyof typeof MISES_EN_PAGE = 'telephone', cadreAttaque: Rvb = CADRE_BLEU, cadreDefense: Rvb = CADRE_DORE): Image {
  const m = MISES_EN_PAGE[mise];
  const rects = m.x.map((x): Rect => [l / 2 + x * h, m.y * h, m.cote * h, m.cote * h]);
  return dessiner(l, h, rects, portraits, vitesses, mise === 'fenetre', cadreAttaque, cadreDefense);
}

// Une mise en page libre : taille, pas et position des cartes donnés ; des
// cartes carrées sauf hauteur donnée.
function ecranLibre(l: number, h: number, x0: number, y: number, c: number, pas: number, x0Defense: number | null, portraits: Image[], vitesses: string[], pc: boolean, hauteur = c, cadreAttaque: Rvb = CADRE_BLEU): Image {
  const rects: Rect[] = [0, 1, 2].map((k) => [x0 + k * pas, y, c, hauteur]);
  if (x0Defense !== null) rects.push(...[0, 1, 2].map((k): Rect => [x0Defense + k * pas, y, c, hauteur]));
  return dessiner(l, h, rects, portraits, vitesses, pc, cadreAttaque);
}

const ROUGE: [number, number, number] = [230, 70, 60];
const BLEU: [number, number, number] = [60, 110, 230];
const VERT: [number, number, number] = [70, 200, 90];

// ---- Image ----------------------------------------------------------------

export function testCaptureImage() {
  titre('Speed tune par capture — image : décodage, découpe, réduction');
  const png = new PNG({ width: 3, height: 2 });
  png.data.fill(0);
  png.data.set([10, 20, 30, 255], 0);
  const lu = decoderImage(new Uint8Array(PNG.sync.write(png)));
  egal([lu?.largeur, lu?.hauteur, Array.from(lu?.rgba.subarray(0, 4) ?? [])], [3, 2, [10, 20, 30, 255]], 'PNG décodé');
  const j = jpeg.encode({ data: Buffer.from(imageUnie(16, 8, [200, 100, 50]).rgba), width: 16, height: 8 }, 95).data;
  const lj = decoderImage(new Uint8Array(j));
  ok(lj?.largeur === 16 && lj.hauteur === 8 && Math.abs(lj.rgba[0] - 200) < 8, 'JPEG décodé');
  egal(decoderImage(new TextEncoder().encode('pas une image')), null, 'ni PNG ni JPEG : refusé');
  egal(dimensionsPng(new Uint8Array(PNG.sync.write(png))), { largeur: 3, hauteur: 2 }, 'la taille d\'un PNG se lit dans son en-tête');
  // Un en-tête qui annonce 40 000 × 40 000 : refusé SANS décoder (un PNG uni
  // se compresse à presque rien et se décoderait en plusieurs Go).
  const geant = new Uint8Array(PNG.sync.write(png));
  new DataView(geant.buffer, geant.byteOffset).setUint32(16, 40000);
  new DataView(geant.buffer, geant.byteOffset).setUint32(20, 40000);
  egal(decoderImage(geant), null, 'PNG annoncé trop grand : refusé avant décodage');
  // Deux écrans 4K, capturés d'un coup (Win + Impr. écran) : pas trop grand.
  new DataView(geant.buffer, geant.byteOffset).setUint32(16, 7680);
  new DataView(geant.buffer, geant.byteOffset).setUint32(20, 2160);
  egal(imageTropGrande(geant), false, 'capture de deux écrans 4K (7680 × 2160) : acceptée');

  const img = imageUnie(10, 10, [1, 2, 3]);
  egal([decouper(img, 8, 8, 5, 5)?.largeur, decouper(img, -3, 0, 5, 5)?.largeur], [2, 2], 'découpe ramenée dans l\'image');
  egal(decouper(img, 20, 20, 5, 5), null, 'découpe hors de l\'image : rien');
  const damier = imageUnie(2, 2, [0, 0, 0]);
  damier.rgba.set([200, 100, 0, 255], 0);
  egal(Array.from(reduire(damier, 1, 1)), [50, 25, 0], 'réduction : moyenne de surface');
  const demi = demiTaille(damier);
  egal([demi.largeur, demi.hauteur, Array.from(demi.rgba.subarray(0, 3))], [1, 1, [50, 25, 0]], 'demi-taille : la moyenne de chaque carré de 2 × 2');
}

// ---- Portraits --------------------------------------------------------------

const vraieBanque = () => lireBanque(new Uint8Array(readFileSync('src/lib/capture/banque-portraits.bin')));

// Le fichier de la banque : lu tel qu'écrit, refusé s'il est abîmé.
export function testCaptureBanqueFichier() {
  titre('Lecture de capture — le fichier de la banque de portraits');
  const contenu = { ids: [14212, 4_000_000_000], teintes: Float32Array.from([0.5, -0.25, 1, 0]), dessins: Int8Array.from({ length: 2 * TAILLE }, (_, i) => (i % 256) - 128) };
  const octets = ecrireBanque(contenu);
  const brut = (c: typeof contenu) => [c.ids, [...c.teintes], [...c.dessins]];
  // ⚠️ Décalé d'un octet : esbuild et Node rendent des vues non alignées.
  const decale = new Uint8Array(octets.length + 1);
  decale.set(octets, 1);
  egal(brut(lireBanque(decale.subarray(1)) as typeof contenu), brut(contenu), 'aller-retour exact, même sur une vue non alignée');
  const refuse = (o: Uint8Array) => { try { lireBanque(o); return 'lue'; } catch (e) { return (e as Error).message; } };
  egal(refuse(octets.subarray(0, -1)), 'banque de portraits tronquée', 'fichier incomplet : refusé');
  egal(refuse(new TextEncoder().encode('<!doctype html><html></html>')), 'banque de portraits incompatible', 'une page HTML à la place : refusée');
  egal(refuse(new Uint8Array()), 'banque de portraits incompatible', 'fichier vide : refusé');

  // La vraie banque : chacun de ses portraits est celui d'un monstre des données.
  const banque = vraieBanque();
  const connus = new Set(MONSTRES.map((m) => m.com2usId));
  ok(banque.ids.length > 1000, `la vraie banque se lit (${banque.ids.length} portraits)`);
  egal(banque.ids.filter((id) => !connus.has(id)), [], 'chaque portrait est celui d’un monstre des données');
}

export function testCapturePortraits() {
  titre('Speed tune par capture — portraits reconnus, élément départagé par la teinte');
  const banque = banqueDe([
    { id: 1, img: portrait(11, ROUGE) },
    { id: 2, img: portrait(22, BLEU) },
    { id: 3, img: portrait(22, VERT) }, // même dessin que 2, autre élément
    { id: 4, img: portrait(33, VERT) },
  ]);
  const ecr = ecran([portrait(11, ROUGE), portrait(22, VERT), portrait(33, VERT), portrait(22, BLEU), portrait(11, ROUGE), portrait(33, VERT)], ['100', '100', '100']);
  const lecture = lireEcranPreparation(ecr, banque, gabarits)!;
  egal(lecture.attaquants.map((a) => a.portrait?.meilleur.com2usId), [1, 3, 4], 'les trois attaquants, dans l\'ordre');
  egal(lecture.defense.map((d) => d.portrait?.meilleur.com2usId), [2, 1, 4], 'la défense');
  const vert = lecture.attaquants[1].portrait!;
  const bleu = vert.suivants.find((s) => s.com2usId === 2);
  ok(vert.meilleur.com2usId === 3 && bleu !== undefined && vert.meilleur.score - bleu.score > 0.3, 'même dessin, autre élément : la teinte départage, avec une marge nette');

  // Deux portraits d'un même monstre (paire collab) : un seul candidat.
  const collab = banqueDe([{ id: 7, img: portrait(44, ROUGE) }, { id: 7, img: portrait(45, ROUGE) }, { id: 8, img: portrait(46, BLEU) }]);
  const r = collab.reconnaitre([portrait(44, ROUGE)])!;
  egal([r.meilleur.com2usId, r.suivants.map((s) => s.com2usId)], [7, [8]], 'les portraits d\'un même monstre ne se font pas concurrence');

  // Une banque plus grande que ce que garde le premier tri : la reconnaissance
  // en deux temps rend les mêmes candidats, aux mêmes scores, que la
  // comparaison de chaque découpe à chaque portrait.
  const teintes = [ROUGE, BLEU, VERT];
  const grande = banqueDe(Array.from({ length: 2 * RETENUS }, (_, k) => ({ id: k + 1, img: portrait(1000 + k, teintes[k % 3]) })));
  const ids = [5, 40, 77, 101, 150, 2 * RETENUS];
  const ecranGrand = ecran(ids.map((id) => portrait(999 + id, teintes[(id - 1) % 3])), ['100', '100', '100']);
  const lus = lirePortraits(ecranGrand, grande, {})!;
  egal([...lus.attaquants, ...lus.defense].map((m) => m.portrait?.meilleur.com2usId), ids, 'grande banque : les six monstres reconnus');
  ok([...lus.attaquants, ...lus.defense].every((m) => {
    const rapide = grande.reconnaitre(variantes(ecranGrand, m.rect))!;
    const exhaustif = grande.reconnaitre(variantes(ecranGrand, m.rect), 3, true)!;
    return JSON.stringify(rapide) === JSON.stringify(exhaustif);
  }), 'grande banque : le premier tri ne change ni les candidats ni leurs scores');

  // La lecture en deux temps : les portraits, puis la VIT à la demande, donnent
  // la lecture d'un coup.
  const enUnCoup = lireEcranPreparation(ecranGrand, grande, gabarits)!;
  egal(lus.attaquants.map((m, k) => ({ ...m, ...lireVitesse(ecranGrand, lus.vit[k], gabarits) })), enUnCoup.attaquants, 'portraits puis VIT : la lecture d\'un coup');
  egal(lus.defense, enUnCoup.defense, 'portraits puis VIT : la même défense');
}

// ---- Chiffres ----------------------------------------------------------------

export function testCaptureChiffres() {
  titre('Speed tune par capture — VIT lue chiffre par chiffre');
  for (const texte of ['0123', '4567', '89', '239', '286', '301', '114', '409']) {
    const lu = lireNombre(nombre(texte, 19), gabarits);
    egal(lu?.texte, texte, `« ${texte} » lu`);
  }
  // Petits caractères (capture réduite) : encore lisibles à 12 pixels.
  egal(lireNombre(nombre('357', 12), gabarits)?.texte, '357', 'lisible à 12 pixels de haut');
  egal(lireNombre(imageUnie(40, 20, [40, 40, 44]), gabarits), null, 'zone sans chiffre : rien');
  // Chiffres soudés (aucune colonne vide entre eux) : séparés à leur colonne
  // la moins encrée, plutôt que lus comme un seul glyphe.
  egal(lireNombre(nombre('364', 19, true), gabarits)?.texte, '364', 'chiffres soudés : séparés');
  // L'icône de vitesse dans la zone, à gauche du nombre et plus écartée de lui
  // que deux chiffres entre eux : pas lue comme un chiffre.
  const n = nombre('314', 14);
  const avecIcone = imageUnie(n.largeur + 24, n.hauteur, [40, 40, 44]);
  coller(avecIcone, imageUnie(2, 2, [240, 240, 240]), 2, 4, 11, 14);
  coller(avecIcone, n, 24, 0, n.largeur, n.hauteur);
  egal(lireNombre(avecIcone, gabarits)?.texte, '314', 'icône de vitesse à gauche : écartée du nombre');
  // Les gabarits sont rendus à la taille du chiffre : les petits caractères
  // d'une fenêtre PC réduite se lisent ; sous 3 pixels, plus rien.
  for (const h of [7, 8, 9]) egal(lireNombre(nombre('349', h), gabarits)?.texte, '349', `chiffres de ${h} pixels : lus`);
  egal(lireNombre(nombre('339', HAUTEUR_CHIFFRE_MIN - 1), gabarits), null, `chiffres de ${HAUTEUR_CHIFFRE_MIN - 1} pixels (< ${HAUTEUR_CHIFFRE_MIN}) : non lus`);

  // Les hypothèses de VIT se départagent en ENTIER : un chiffre qui hésite seul
  // (5 ou 3) se règle par ce qu'une VIT peut être (549 n'en est pas une).
  const hesite = (fort: string, proche: string) => ({
    aTaille: Object.fromEntries([...'0123456789'].map((c) => [c, c === fort ? 0.8 : c === proche ? 0.78 : 0.2])), agrandi: {},
  });
  const luDe = (chiffres: ReturnType<typeof hesite>[]) => ({ valeur: 0, texte: '', confiance: 0.5, marge: 0, accord: false, hauteur: 5, chiffres });
  egal(hypothesesVit(null, luDe([hesite('5', '3'), hesite('4', '1'), hesite('9', '0')]), gabarits)[0], 349, 'chiffre hésitant : départagé par la plage des VIT');
  egal(hypothesesVit(null, luDe([hesite('9', '7'), hesite('3', '8'), hesite('1', '7'), hesite('6', '5')]), gabarits)[0], 316, 'un glyphe intrus collé au nombre : écarté');
  egal(hypothesesVit(null, luDe([hesite('3', '8')]), gabarits), [], 'ni trois glyphes ni zone : aucune hypothèse');
  // Le nombre entier rendu et comparé : sans aucun découpage par chiffre.
  for (const [texte, h] of [['349', 9], ['201', 7], ['416', 12]] as const) {
    const sc = scoresParSynthese(nombre(texte, h), gabarits, [...Array(351).keys()].map((i) => 100 + i))!;
    egal([...sc].sort((a, b) => b[1] - a[1])[0][0], Number(texte), `synthèse : « ${texte} » de ${h} pixels en tête`);
  }
  egal(scoresParSynthese(imageUnie(40, 20, [40, 40, 44]), gabarits, [349]), null, 'synthèse : zone sans encre, rien');
}

// ---- Écran de préparation ----------------------------------------------------

export function testCaptureEcran() {
  titre('Speed tune par capture — écran de préparation : monstres et VIT');
  const banque = banqueDe([1, 2, 3, 4, 5, 6].map((id) => ({ id, img: portrait(id * 7, [ROUGE, BLEU, VERT][id % 3]) })));
  const portraits = [1, 2, 3, 4, 5, 6].map((id) => portrait(id * 7, [ROUGE, BLEU, VERT][id % 3]));
  // Le lecteur ne connaît aucune mise en page : les cartes se trouvent à leurs
  // cadres, quel que soit le format.
  const lire = (img: Image) => {
    const r = lireEcranPreparation(img, banque, gabarits);
    return r && { att: r.attaquants.map((a) => [a.portrait?.meilleur.com2usId, a.vitesse?.valeur ?? null]), def: r.defense.map((d) => d.portrait?.meilleur.com2usId) };
  };
  egal(lire(ecran(portraits, ['357', '367', '385'])), { att: [[1, 357], [2, 367], [3, 385]], def: [4, 5, 6] }, 'téléphone 2556 × 1179 : attaquants, VIT et défense');
  egal(lire(ecran(portraits, ['239', '286', '301'], 1278, 590))?.att.map((a) => a[1]), [239, 286, 301], 'téléphone en demi-résolution : VIT lues');
  // La fenêtre du jeu sur PC (1417 × 784) : cartes plus petites, défense plus
  // loin, chiffres de 9 pixels.
  egal(lire(ecran(portraits, ['364', '396', '361'], 1417, 784, 'fenetre')), { att: [[1, 364], [2, 396], [3, 361]], def: [4, 5, 6] }, 'fenêtre PC avec barre de titre');
  // Fenêtre PC sans barre de titre (relevé : 1187 × 646, cartes de 81 px au
  // pas de 96, défense à 752).
  egal(lire(ecranLibre(1187, 646, 161, 162, 81, 96, 752, portraits, ['339', '384', '363'], true)),
    { att: [[1, 339], [2, 384], [3, 363]], def: [4, 5, 6] }, 'fenêtre PC sans barre de titre');
  egal(lire(ecranLibre(2048, 1536, 260, 610, 200, 236, 1112, portraits, ['301', '298', '402'], false)),
    { att: [[1, 301], [2, 298], [3, 402]], def: [4, 5, 6] }, 'tablette 4:3');
  egal(lire(ecranLibre(3200, 1440, 610, 380, 220, 262, 2034, portraits, ['250', '311', '199'], false)),
    { att: [[1, 250], [2, 311], [3, 199]], def: [4, 5, 6] }, 'téléphone 20:9, plus grand');
  // Des cartes plus larges que hautes : la VIT se cherche dans la carte
  // mesurée, pas dans un carré qui déborderait sous elle.
  egal(lire(ecranLibre(420, 110, 60, 8, 107, 116, null, portraits.slice(0, 3), ['314', '404', '355'], false, 92)),
    { att: [[1, 314], [2, 404], [3, 355]], def: [] }, 'cartes plus larges que hautes');
  // Recadrée sur les seuls attaquants : pas de défense, et le symétrique des
  // attaquants ne retombe pas sur eux.
  egal(lire(ecranLibre(330, 130, 31, 22, 81, 96, null, portraits.slice(0, 3), ['339', '384', '363'], true)),
    { att: [[1, 339], [2, 384], [3, 363]], def: [] }, 'les trois attaquants seuls');
  egal(lire(ecranLibre(276, 84, 1, 1, 81, 96, null, portraits.slice(0, 3), ['339', '384', '363'], true)),
    { att: [[1, 339], [2, 384], [3, 363]], def: [] }, 'les trois attaquants, au ras des cadres');
  // Sans la défense à droite (cadres dorés absents) : le symétrique des
  // attaquants par rapport au centre.
  egal(lire(ecranLibre(1187, 646, 161, 162, 81, 96, null, portraits.slice(0, 3), ['339', '384', '363'], true))?.def.length, 3,
    'défense non trouvée : trois cartes au symétrique des attaquants');
  // Des chiffres trop petits : VIT non lue, plutôt que fausse.
  egal(lire(ecranLibre(594, 323, 80, 81, 41, 48, 376, portraits, ['339', '384', '363'], true))?.att.map((a) => a[1]), [null, null, null],
    'capture trop réduite : VIT non lues');
  // Un deck composé sur le moment : attaquants à cadres DORÉS, comme la défense ; le
  // trio le plus à gauche.
  egal(lire(ecran(portraits, ['316', '201', '227'], 1417, 784, 'fenetre', CADRE_DORE)), { att: [[1, 316], [2, 201], [3, 227]], def: [4, 5, 6] },
    'attaquants à cadres dorés : le trio de gauche');
  egal(lire(ecranLibre(317, 125, 20, 22, 80, 94, null, portraits.slice(0, 3), ['316', '201', '227'], true, 80, CADRE_DORE)), { att: [[1, 316], [2, 201], [3, 227]], def: [] },
    'trois cartes dorées seules');
  // La couleur du cadre ne compte pas : les cartes se trouvent à leur contour.
  egal(lire(ecranLibre(596, 249, 77, 63, 132, 151, null, portraits.slice(0, 3), ['337', '404', '368'], false, 134, CADRE_BRONZE)),
    { att: [[1, 337], [2, 404], [3, 368]], def: [] }, 'cadres bronze, cartes seules');
  egal(lire(ecran(portraits, ['357', '367', '385'], 2556, 1179, 'telephone', CADRE_GRIS, CADRE_GRIS)),
    { att: [[1, 357], [2, 367], [3, 385]], def: [4, 5, 6] }, 'cadres gris : lus comme les autres');
  // Les attaquants sont les cartes qui portent une VIT, quelles que soient
  // leur taille et leur place : la liste des monstres aligne des vignettes
  // presque de la même taille, sans VIT.
  const liste = [0, 1, 2, 3, 4, 5].map((k): Rect => [161 + k * 85, 470, 77, 77]);
  const avecListe = dessiner(1187, 646, [[161, 162, 81, 81], [257, 162, 81, 81], [353, 162, 81, 81], ...liste], [...portraits.slice(0, 3), ...portraits, portraits[0]], ['339', '384', '363'], true);
  egal(lire(avecListe)?.att, [[1, 339], [2, 384], [3, 363]], 'liste des monstres sous l\'équipe : écartée');
  egal(lire(dessiner(700, 200, liste.map(([x, , c]): Rect => [x - 100, 60, c, c]), portraits, [], true, CADRE_GRIS, CADRE_GRIS)), null,
    'une rangée de six cartes sans VIT : pas d\'attaquant');
  const auDessus = [0, 1, 2].map((k): Rect => [40 + k * 130, 20, 110, 110]);
  const sousGrandes = dessiner(1187, 646, [[161, 300, 81, 81], [257, 300, 81, 81], [353, 300, 81, 81], ...auDessus], [...portraits.slice(0, 3), ...portraits.slice(3, 6)], ['339', '384', '363'], true);
  egal(lire(sousGrandes)?.att, [[1, 339], [2, 384], [3, 363]], 'des cartes plus grandes, sans VIT, au-dessus de l\'équipe : écartées');
  // Une capture de tout l'écran (4K), la fenêtre du jeu dans un coin : des
  // cartes de 81 pixels sur 3840, petites devant l'image.
  egal(lire(ecranLibre(3840, 2160, 2900, 1700, 81, 96, 3491, portraits, ['339', '384', '363'], true)),
    { att: [[1, 339], [2, 384], [3, 363]], def: [4, 5, 6] }, 'capture de tout un écran 4K : la fenêtre du jeu dans un coin');
  // ⚠️ Le CONTOUR de chaque carte, au pixel : le portrait s'y reconnaît, et
  // dix pixels de moins à droite coûtent dix points de score. Des cartes aux
  // coins arrondis : le trio qui porte les VIT mêle le contour de la première
  // et le bord intérieur des deux autres (relevé sur une vraie capture de
  // téléphone : des cartes de 159 pixels pour 172, la défense de même).
  const arrondi = ecranArrondi([...ATTAQUE_ARRONDIE, ...DEFENSE_ARRONDIE], portraits, ['359', '400', '338']);
  const cartesArrondies = trouverCartes(arrondi);
  egal(cartesArrondies?.attaquants, ATTAQUE_ARRONDIE, 'coins arrondis : le contour des trois attaquants, au pixel');
  egal(cartesArrondies?.defense, DEFENSE_ARRONDIE, 'coins arrondis : la défense à son contour et à sa propre taille');
  ok(!!cartesArrondies && cartesArrondies.vit.every(([x, y, l, h], k) => {
    const [cx, cy, cl, ch] = ATTAQUE_ARRONDIE[k];
    return x >= cx && y >= cy && x + l <= cx + cl && y + h <= cy + ch;
  }), 'coins arrondis : chaque VIT se lit dans un cadre de sa carte');
  egal(lire(arrondi), { att: [[1, 359], [2, 400], [3, 338]], def: [4, 5, 6] }, 'coins arrondis : monstres, VIT et défense lus');
  // Sans trois cartes à VIT : écran non reconnu, aucune position supposée.
  egal(lire(dessiner(600, 300, [[100, 100, 81, 81]], portraits.slice(0, 1), ['339'], true)), null, 'une seule carte : écran non reconnu');
  egal(lire(imageUnie(800, 400, [52, 40, 30])), null, 'écran vide : non reconnu');
  // Une VIT hors de portée du jeu n'est pas une VIT.
  const absurde = lireEcranPreparation(ecran(portraits, ['9', '999', '357']), banque, gabarits)!;
  egal(absurde.attaquants.map((a) => a.vitesse?.valeur ?? null), [null, null, 357], 'VIT invraisemblable : écartée');
}

// ---- Sans VIT : l'app (un counter de recommandation) ---------------------------

export function testCaptureSansVit() {
  titre('Lecture de capture — trois portraits sans VIT : la règle des VIT ne les prend pas, la lecture sans elle oui');
  const banque = banqueDe([1, 2, 3, 4, 5, 6].map((id) => ({ id, img: portrait(id * 7, [ROUGE, BLEU, VERT][id % 3]) })));
  const portraits = [1, 2, 3, 4, 5, 6].map((id) => portrait(id * 7, [ROUGE, BLEU, VERT][id % 3]));
  const lire = (img: Image, vitFacultative: boolean) => {
    const r = lireEcranPreparation(img, banque, gabarits, { vitFacultative });
    return r && { att: r.attaquants.map((a) => [a.portrait?.meilleur.com2usId, a.vitesse?.valeur ?? null]), def: r.defense.map((d) => d.portrait?.meilleur.com2usId) };
  };
  const trois = ecranLibre(330, 130, 31, 22, 81, 96, null, portraits.slice(0, 3), [], true);
  egal(lire(trois, false), null, 'règle des VIT : trois cartes sans VIT, pas d\'attaquant (le bot relit alors sans elle : testSpeedtuneSansVit)');
  egal(lire(trois, true), { att: [[1, null], [2, null], [3, null]], def: [] }, 'sans la règle (app, bot en second recours) : les trois portraits, sans VIT ni défense supposée');
  egal(lire(ecranLibre(317, 125, 20, 22, 80, 94, null, portraits.slice(0, 3), [], true, 80, CADRE_DORE), true)?.att.map((a) => a[0]), [1, 2, 3],
    'app : trois cartes dorées sans VIT');
  // Six cartes alignées sans VIT : l'offense à gauche, la défense à droite.
  const six = dessiner(700, 200, [0, 1, 2, 3, 4, 5].map((k): Rect => [61 + k * 85, 60, 77, 77]), portraits, [], true, CADRE_GRIS, CADRE_GRIS);
  egal(lire(six, true), { att: [[1, null], [2, null], [3, null]], def: [4, 5, 6] }, 'app : six cartes sans VIT, l\'offense puis la défense');
  // Le contour au pixel, sans VIT aussi : la défense seule (le haut de l'écran
  // avant le choix des attaquants), puis les six cartes.
  egal(trouverCartes(ecranArrondi(DEFENSE_ARRONDIE, portraits.slice(0, 3), [], 648, CADRE_DORE), { vitFacultative: true })?.attaquants, DEFENSE_ARRONDIE,
    'app : trois cartes sans VIT aux coins arrondis, leur contour au pixel');
  const sixArrondies = trouverCartes(ecranArrondi([...ATTAQUE_ARRONDIE, ...DEFENSE_ARRONDIE], portraits, [], 648), { vitFacultative: true });
  egal([sixArrondies?.attaquants, sixArrondies?.defense], [ATTAQUE_ARRONDIE, DEFENSE_ARRONDIE], 'app : six cartes sans VIT aux coins arrondis, chaque trio à son contour et à sa taille');
  // Avec des VIT, l'option ne change rien.
  const complet = ecran(portraits, ['357', '367', '385']);
  egal(lire(complet, true), lire(complet, false), 'écran complet : même lecture avec ou sans l\'option');
  egal(lire(imageUnie(800, 400, [52, 40, 30]), true), null, 'écran vide : non reconnu, même sans VIT exigée');
}

// ---- Vraies captures -----------------------------------------------------------

// Les vraies captures de tests/captures-speedtune/ : IGNORÉES par Git (dépôt
// public), seul attendus.json est versionné. Sur une machine qui ne les a
// pas (la CI), la vérification s'affiche ignorée. Pour en ajouter une : la
// poser dans le dossier et inscrire ses trois VIT et ses trois monstres dans
// attendus.json — une capture sans valeurs attendues fait échouer. `vit` :
// ce que la lecture doit rendre, `null` pour une VIT qu'elle refuse encore
// (chiffres trop petits) ; `vitReelles` : les vraies, quand elles diffèrent,
// pour qu'aucune lecture fausse ne passe.
const DOSSIER_CAPTURES = 'tests/captures-speedtune';
interface CaptureAttendue { ecran: string; vit: (number | null)[]; vitReelles?: number[]; monstres: number[] }

// L'image à l'échelle k : moyenne de surface en réduction, bilinéaire en
// agrandissement (ce que fait un logiciel de capture ou Discord).
function aLEchelle(src: Image, k: number): Image {
  const l = Math.round(src.largeur * k), h = Math.round(src.hauteur * k);
  const rgba = new Uint8Array(l * h * 4);
  const p = (x: number, y: number, c: number) => src.rgba[(y * src.largeur + x) * 4 + c];
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) for (let c = 0; c < 4; c++) {
    let v: number;
    if (k < 1) {
      const x0 = Math.floor(x / k), x1 = Math.min(src.largeur, Math.max(x0 + 1, Math.floor((x + 1) / k)));
      const y0 = Math.floor(y / k), y1 = Math.min(src.hauteur, Math.max(y0 + 1, Math.floor((y + 1) / k)));
      let s = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) s += p(xx, yy, c);
      v = s / ((y1 - y0) * (x1 - x0));
    } else {
      const fx = Math.min(src.largeur - 1.001, Math.max(0, (x + 0.5) / k - 0.5)), fy = Math.min(src.hauteur - 1.001, Math.max(0, (y + 0.5) / k - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
      v = (1 - ay) * ((1 - ax) * p(x0, y0, c) + ax * p(x0 + 1, y0, c)) + ay * ((1 - ax) * p(x0, y0 + 1, c) + ax * p(x0 + 1, y0 + 1, c));
    }
    rgba[(y * l + x) * 4 + c] = v;
  }
  return { largeur: l, hauteur: h, rgba };
}

// La capture posée dans une capture de tout un écran 4K : bureau sombre, une
// autre fenêtre claire à droite.
function dansUnEcran(src: Image): Image {
  const l = 3840, h = 2160;
  const img = imageUnie(l, h, [32, 34, 40]);
  coller(img, imageUnie(4, 4, [235, 235, 240]), 2900, 200, 900, 1100);
  const x0 = Math.round((l - src.largeur) / 3), y0 = Math.round((h - src.hauteur) / 2);
  for (let y = 0; y < src.hauteur; y++) img.rgba.set(src.rgba.subarray(y * src.largeur * 4, (y + 1) * src.largeur * 4), ((y0 + y) * l + x0) * 4);
  return img;
}

export function testCapturesReelles() {
  titre('Speed tune par capture — vraies captures (tests/captures-speedtune, hors du dépôt)');
  const attendus = JSON.parse(readFileSync(`${DOSSIER_CAPTURES}/attendus.json`, 'utf8')) as Record<string, CaptureAttendue>;
  const presentes = existsSync(DOSSIER_CAPTURES) ? readdirSync(DOSSIER_CAPTURES).filter((f) => f !== 'attendus.json') : [];
  if (!presentes.length) {
    ignore('vraies captures', 'aucune capture dans tests/captures-speedtune (gitignoré)');
    return;
  }
  egal(presentes.filter((f) => !attendus[f]), [], 'chaque capture du dossier a ses valeurs attendues (attendus.json)');
  const banque = new Banque(vraieBanque());
  const lire = (img: Image) => {
    const r = lireEcranPreparation(img, banque, gabarits);
    return r && { vit: r.attaquants.map((a) => a.vitesse?.valeur ?? null), monstres: r.attaquants.map((a) => a.portrait?.meilleur.com2usId ?? null) };
  };
  for (const [fichier, a] of Object.entries(attendus)) {
    if (!presentes.includes(fichier)) {
      ignore(fichier, 'capture absente de cette machine');
      continue;
    }
    const img = decoderImage(new Uint8Array(readFileSync(`${DOSSIER_CAPTURES}/${fichier}`)));
    if (!img) {
      ok(false, `${fichier} : décodée`);
      continue;
    }
    // Telle quelle : tout est lu, juste.
    egal(lire(img), { vit: a.vit, monstres: a.monstres }, `${fichier} (${a.ecran}) : les trois VIT et les trois monstres`);
    // Sous une autre forme : une VIT peut être refusée (chiffres trop petits),
    // jamais fausse.
    const formes: [string, Image][] = [
      ['réduite à 85 %', aLEchelle(img, 0.85)],
      ['agrandie à 130 %', aLEchelle(img, 1.3)],
      ['en JPEG', decoderImage(new Uint8Array(jpeg.encode({ data: Buffer.from(img.rgba), width: img.largeur, height: img.hauteur }, 80).data))!],
      ['posée dans une capture de tout un écran 4K', dansUnEcran(img)],
    ];
    for (const [forme, variante] of formes) {
      const r = lire(variante);
      const vraies = a.vitReelles ?? a.vit;
      egal(r ? r.vit.filter((v, i) => v !== null && v !== vraies[i]) : [], [], `${fichier}, ${forme} : aucune VIT fausse`);
    }
  }
}

// ---- Analyse -------------------------------------------------------------------

const MONSTRES = monstersJson() as Monster[];
const monstreNomme = (nom: string, element: string) => MONSTRES.find((m) => m.name === nom && m.element === element && m.obtainable)!;
function donneesKit(monstres: Monster[]): DonneesKit {
  const d: DonneesKit = { kits: new Map(), sorts: new Map(), passifs: new Map() };
  for (const m of monstres) {
    const det = ficheDe(m.com2usId!);
    d.kits.set(m.com2usId!, kitVitesse(det)); d.sorts.set(m.com2usId!, sortsVitesse(det)); d.passifs.set(m.com2usId!, passifsVitesse(det));
  }
  return d;
}
function ficheDe(id: number): DetailMonstre | null {
  const p = `public/data/skills/${id}.json`;
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

export function testSpeedtuneAnalyse() {
  titre('Speed tune par capture — analyse : même moteur que l\'outil');
  const susano = monstreNomme('Susano', 'water'), chilling = monstreNomme('Chilling', 'water'), tarq = monstreNomme('Tarq', 'water');
  const equipe = [{ monster: susano, combat: 357 }, { monster: chilling, combat: 367 }, { monster: tarq, combat: 385 }];
  // La VIT de runes reconstituée redonne EXACTEMENT la VIT de combat lue.
  const lead = speedLeadOf(susano);
  for (const a of equipe) {
    const p = siegeLeadFor(lead, a.monster.element);
    egal(combatSpeed(a.monster.stats.speed, runeSpeedForTarget(a.monster.stats.speed, p, a.combat), p), a.combat, `${a.monster.name} : VIT de combat reconstituée`);
  }
  const r = analyserEquipe(equipe, donneesKit(equipe.map((a) => a.monster)));
  egal([r.lead?.monster.name, r.lead?.pourcent], ['Susano', 30], 'le premier monstre est le leader, son lead s\'applique');
  egal(r.lignes[0].monster.name, 'Tarq', 'le plus rapide joue le premier');
  ok(r.lignes.every((l, i) => i === 0 || (l.tick ?? Infinity) > (r.lignes[i - 1].tick ?? 0)), 'un seul monstre par tick, dans l\'ordre de jeu');
  ok(r.lignes.some((l) => l.sort !== null), 'les sorts de vitesse des kits sont pris en compte');

  // Une équipe sans lead de siège : aucun pourcentage.
  const sansLead = analyserEquipe([{ monster: tarq, combat: 300 }, { monster: chilling, combat: 250 }, { monster: susano, combat: 200 }], donneesKit([tarq, chilling, susano]));
  egal(sansLead.lead, null, 'un leader sans lead de vitesse : pas de lead');
  ok(!sansLead.ok && sansLead.lignes.some((l) => l.requis !== null), 'des alliés coupés : la VIT à atteindre est donnée');
  // Les fiches au cas le plus défavorable du set Rapide : la plus haute des
  // deux VIT de runes, avec et sans lui — l'actuelle comme celle à viser.
  const pire = (m: Monster, combat: number) => Math.max(runeSpeedForTarget(m.stats.speed, 0, combat, false)!, runeSpeedForTarget(m.stats.speed, 0, combat, true)!);
  const coupees = sansLead.lignes.filter((l) => l.requis !== null);
  ok(coupees.length > 0 && coupees.every((l) => l.runesRequis === pire(l.monster, l.requis!)) && sansLead.lignes.every((l) => l.runes === pire(l.monster, l.combat)),
    'fiches actuelle et à viser : la plus haute des deux, avec et sans Rapide');

  // Les cumuls du passif précisés par le joueur : Chilling (+20 par buff) à
  // 367 lu et 1 cumul passe à 387, devant Tarq à 385 — et devient le modèle
  // de l'adversaire de référence.
  const avecCumul = analyserEquipe(equipe.map((a) => (a.monster === chilling ? { ...a, cumuls: 1 } : a)), donneesKit(equipe.map((a) => a.monster)));
  egal(avecCumul.lignes[0].monster.name, 'Chilling', 'un cumul du passif de Chilling le fait jouer le premier');
  egal(avecCumul.reference, 387, 'la référence copie le plus rapide, passif compris');

  // La VIT à viser se donne dans l'échelle de la VIT LUE (sans le passif) :
  // Miles à 2 cumuls en a déjà le gain, la cible lue baisse d'autant.
  const miles = monstreNomme('Miles', 'water');
  const avecMiles = (cumuls: number) => analyserEquipe([{ monster: tarq, combat: 300 }, { monster: miles, combat: 240, cumuls }, { monster: susano, combat: 200 }],
    donneesKit([tarq, miles, susano])).lignes.find((l) => l.monster === miles)!.requis;
  const passifMiles = passifsVitesse(ficheDe(miles.com2usId!)).find((x) => x.gain)!;
  egal(avecMiles(2), avecMiles(0)! - pointsDeGain(passifMiles.gain, miles.stats.speed, 2), 'VIT à viser : le gain du passif n\'est pas compté deux fois');
  egal(r.reference, 385, 'sans cumul, la référence est Tarq');
}

export function testSpeedtuneChoixSorts() {
  titre('Speed tune par capture — analyse : sorts et cibles désignés');
  const mihyang = monstreNomme('Mihyang', 'water'), kroa = monstreNomme('Kroa', 'dark'), yeji = monstreNomme('Yeji and Sapsaree', 'fire');
  const monstres = [mihyang, kroa, yeji];
  const donnees = donneesKit(monstres);
  const analyser = (vits: number[], choix: (ChoixAttaquant | null)[] = []) =>
    analyserEquipe(monstres.map((monster, i) => ({ monster, combat: vits[i], choix: choix[i] })), donnees);
  const ordre = (r: ResultatSpeedTune) => r.lignes.map((l) => l.monster.name);
  // Les numéros des sorts de son tour et de son tour rendu.
  const sorts = (r: ResultatSpeedTune, m: Monster) => {
    const l = r.lignes.find((x) => x.monster === m)!;
    return [l.sort?.slot ?? null, l.sort2?.slot ?? null];
  };
  // La VIT à viser de chacun, dans l'ordre de l'équipe.
  const requis = (r: ResultatSpeedTune) => Object.fromEntries(monstres.map((m) => {
    const l = r.lignes.find((x) => x.monster === m)!;
    return [m.name, l.horsDePortee ? 'hors de portée' : l.requis];
  }));

  // Kroa la plus rapide : Owl's Hoot (buff de VIT d'équipe, rejoue) puis Breeze
  // (+15 % à la barre alliée la plus basse) ; Gold Please! (+15 % sur l'allié visé) ensuite.
  const VITS = [331, 400, 329];
  const seule = analyser(VITS);
  egal(analyser(VITS, [{}, {}, {}]), seule, 'des choix vides : le résultat de l\'analyse seule, champ pour champ');
  egal(analyser(VITS, [null, null, null]), seule, '… comme une équipe sans choix du tout (le bot)');
  egal([sorts(seule, kroa), sorts(seule, yeji), sorts(seule, mihyang)], [[3, 1], [3, null], [null, null]],
    'sans choix : le sort du kit, puis le meilleur restant au tour rendu ; Mihyang ne lance rien');
  egal(ordre(seule), ['Kroa', 'Yeji and Sapsaree', 'Mihyang'], '… et les remplissages vont à la barre la plus basse');

  // La cible : la place de l'allié dans l'équipe. Gold Please! (« the target
  // ally ») se vise : sur Mihyang (place 0), il ne va plus à la barre la plus
  // basse. Breeze (« the ally with the lowest Attack Bar ») ne se vise pas : le
  // jeu choisit, quelle que soit la place désignée pour Kroa.
  const surMihyang = analyser(VITS, [null, null, { cible: 0 }]);
  egal(ordre(surMihyang), ordre(seule), 'Gold Please! visé sur Mihyang : Breeze reste à Yeji and Sapsaree, qui joue avant elle');
  egal(requis(surMihyang), { Mihyang: 'hors de portée', Kroa: null, 'Yeji and Sapsaree': 378 }, '… et les VIT à viser sont celles de cette cible');
  egal(requis(seule), { Mihyang: 332, Kroa: null, 'Yeji and Sapsaree': 378 }, '(sans cible : 332 et 378)');
  egal(analyser(VITS, [null, { cible: 0 }, { cible: 0 }]), surMihyang, 'une place désignée pour Kroa ne détourne pas Breeze : le jeu choisit sa cible');
  egal(analyser(VITS, [null, { cible: 0 }, null]), seule, '… seule, elle ne change rien du tout');
  egal(analyser(VITS, [null, { sort: 'Owl\'s Hoot', sort2: 'Breeze', cible: 0 }, { sort: 'Gold Please!', cible: 0 }]), surMihyang,
    'désigner par leur nom les sorts que l\'analyse retient ne change rien');
  egal(ordre(analyser(VITS, [null, { cible: 2 }, { cible: 2 }])), ordre(seule), 'Gold Please! visé sur Yeji and Sapsaree elle-même : l\'ordre de la barre la plus basse');
  egal(analyser(VITS, [null, { cible: 7 }, { cible: -1 }]), seule, 'une place hors de l\'équipe : la barre la plus basse');

  // Le sort : par son nom ; '' : aucun. Le tour n'est rendu que par le sort lancé.
  const sansSort = analyser(VITS, [null, { sort: '' }, null]);
  egal(sorts(sansSort, kroa), [null, null], 'aucun sort pour Kroa : ni son tour ni son tour rendu ne lancent rien');
  egal(requis(sansSort), { Mihyang: 'hors de portée', Kroa: null, 'Yeji and Sapsaree': 400 }, '… sans son buff de VIT, ses alliées doivent la rattraper');
  const sansSecond = analyser(VITS, [null, { sort2: '' }, null]);
  egal(sorts(sansSecond, kroa), [3, null], 'aucun sort au tour rendu : Owl\'s Hoot seul');
  egal(requis(sansSecond).Mihyang, 378, '… sans le +15 % de Breeze, Mihyang doit monter à 378');
  // Un sort à taux de réussite ne se retient jamais d'office ; désigné, il compte.
  const woodVine = analyser(VITS, [null, { sort: 'Wood Vine', sort2: 'Breeze' }, null]);
  egal(sorts(woodVine, kroa), [2, null], 'Wood Vine désigné : il ne rend pas le tour, le sort du tour rendu est sans objet');
  egal(sorts(analyser(VITS, [null, { sort: 'Inconnu' }, null]), kroa), [null, null], 'un nom qui n\'est pas dans le kit : aucun sort');

  // Un remplissage au choix (Blade Fan : 15 % d'équipe par buff retiré, trois
  // au plus) ne compte que pour le nombre désigné.
  const DEVANT = [400, 331, 329];
  const bladeFan = (n?: number) => analyser(DEVANT, [{ sort: 'Blade Fan', ...(n === undefined ? {} : { atbChoisi: n }) }, null, null]);
  egal(sorts(bladeFan(), mihyang), [2, null], 'Blade Fan désigné pour Mihyang');
  egal(requis(bladeFan()), requis(analyser(DEVANT)), 'sans buff retiré, il ne remplit rien');
  egal(bladeFan(0), bladeFan(), '0 buff retiré : comme sans le dire');
  egal(requis(bladeFan(1)), { Mihyang: null, Kroa: 358, 'Yeji and Sapsaree': 347 }, '1 buff retiré : +15 % à l\'équipe');
  ok(!bladeFan().ok && bladeFan(3).ok, '3 buffs retirés : +45 %, personne ne se fait plus cut');
  egal(bladeFan(9), bladeFan(3), 'au-delà de trois : trois');
  egal(analyser(DEVANT, [{ atbChoisi: 3 }, null, null]), analyser(DEVANT), 'des paliers sans le sort qui les porte : rien');

  // `sortsLances` annonce, sans calcul, les sorts que le résultat nommera.
  const annonce = (m: Monster, choix: ChoixAttaquant | null) => {
    const { sort, sort2 } = sortsLances({ monster: m, choix }, { id: 'x', monster: m, runeSpeed: null }, donnees);
    return [sort?.slot ?? null, sort2?.slot ?? null];
  };
  const CAS: (ChoixAttaquant | null)[] = [null, {}, { sort: '' }, { sort2: '' }, { sort: 'Wood Vine', sort2: 'Breeze' }, { sort: 'Breeze' }, { sort: 'Owl\'s Hoot', sort2: 'Wood Vine' }, { sort: 'Inconnu' }];
  egal(CAS.map((c) => annonce(kroa, c)), CAS.map((c) => sorts(analyser(VITS, [null, c, null]), kroa)),
    'sortsLances : les sorts de Kroa que le calcul lance, pour chaque choix');
  egal(CAS.map((c) => annonce(kroa, c)), [[3, 1], [3, 1], [null, null], [3, null], [2, null], [1, null], [3, 2], [null, null]], '… soit ceux-ci');
}

export async function testSpeedtuneEmojis() {
  titre('Speed tune par capture — icônes des monstres en émojis du bot');
  const chilling = monstreNomme('Chilling', 'water'), tarq = monstreNomme('Tarq', 'water');
  const appels: string[] = [];
  let panne = false;
  const emojis = creerEmojis(async (url, init) => {
    appels.push(`${init?.method ?? 'GET'} ${url}`);
    if (panne) return new Response(null, { status: 500 });
    if (url.endsWith('/emojis') && !init?.method) return Response.json({ items: [{ id: '11', name: `m${chilling.com2usId}` }] });
    if (url === tarq.image) return new Response(new Uint8Array([137, 80, 78, 71]));
    if (init?.method === 'POST') return Response.json({ id: '22', name: JSON.parse(String(init.body)).name });
    return new Response(null, { status: 404 });
  }, 'APP', 'JETON');
  const r = await emojis([chilling, tarq, chilling]);
  egal([r.get(chilling.com2usId!), r.get(tarq.com2usId!)], [`<:m${chilling.com2usId}:11>`, `<:m${tarq.com2usId}:22>`], 'un émoji connu, un émoji créé à la demande');
  egal(appels.filter((a) => a.startsWith('POST')).length, 1, 'seul le monstre sans émoji est téléversé, une fois');
  appels.length = 0;
  await emojis([chilling, tarq]);
  egal(appels, [], 'la liste et les créations sont gardées : aucun nouvel appel');
  panne = true;
  const sansListe = creerEmojis(async () => new Response(null, { status: 500 }), 'APP', 'JETON');
  egal((await sansListe([chilling])).size, 0, 'Discord en panne : aucune icône, aucune erreur');

  // ⚠️ Discord limite les créations : un compte rendu de siège en demande des dizaines.
  // Une à une, en attendant ce qu'il demande ; au-delà du temps permis, la suite plus tard.
  const monstres = [11, 12, 13].map((n) => ({ ...tarq, com2usId: 9000 + n, image: `https://swarfarm.com/m${n}.png` }));
  let horloge = 0;
  const attentes: number[] = [];
  const postes: string[] = [];
  let limite = 1;
  const limitees = creerEmojis(async (url, init) => {
    if (url.endsWith('/emojis') && !init?.method) return Response.json({ items: [] });
    if (url.startsWith('https://swarfarm.com/')) return new Response(new Uint8Array([137, 80, 78, 71]));
    const nom = JSON.parse(String(init?.body)).name as string;
    if (limite-- > 0) return Response.json({ retry_after: 0.5 }, { status: 429 });
    postes.push(nom);
    return Response.json({ id: nom.slice(1), name: nom });
  }, 'APP', 'JETON', { attendre: async (ms) => { attentes.push(ms); horloge += ms; }, maintenant: () => horloge, dureeMaxMs: 8000 });
  const l = await limitees(monstres);
  egal([l.size, attentes, postes], [3, [500], ['m9011', 'm9012', 'm9013']], 'limité une fois : il attend ce que Discord demande, puis crée tout, un par un');
  horloge = 0;
  limite = 0;
  const lentes = creerEmojis(async (url, init) => {
    if (url.endsWith('/emojis') && !init?.method) return Response.json({ items: [] });
    if (url.startsWith('https://swarfarm.com/')) return new Response(new Uint8Array([137, 80, 78, 71]));
    horloge += 5000; // chaque création prend 5 s
    const nom = JSON.parse(String(init?.body)).name as string;
    return Response.json({ id: nom.slice(1), name: nom });
  }, 'APP', 'JETON', { maintenant: () => horloge, dureeMaxMs: 8000 });
  egal((await lentes(monstres)).size, 2, 'le temps permis dépassé : la suite à la demande suivante, sans erreur');
}

export function testSpeedtuneEtat() {
  titre('Speed tune par capture — état porté par les menus Discord');
  const etat: Etat = {
    attaquants: [
      { id: 20711, combat: 367, cumuls: null, arte: 14, vitDouteuse: false, autrePortrait: null },
      { id: 25311, combat: 385, cumuls: 12, arte: null, vitDouteuse: true, autrePortrait: 20701 },
      { id: 19214, combat: 99, cumuls: 0, arte: 0, vitDouteuse: false, autrePortrait: null },
    ],
    defense: [10111, 20222, 30333],
    auteur: '1569358973419659324',
  };
  egal(decoderEtat(encoderEtat('s1', etat)), { action: 's1', etat }, 'aller-retour sans perte');
  const pire: Etat = {
    attaquants: [0, 1, 2].map(() => ({ id: 99999, combat: 450, cumuls: 24, arte: 60, vitDouteuse: true, autrePortrait: 99999 })),
    defense: [99999, 99999, 99999],
    auteur: '18446744073709551615', // le plus grand identifiant Discord possible
  };
  ok(encoderEtat('c2', pire).length <= LONGUEUR_MAX, 'le pire cas tient dans un custom_id (100 caractères), doutes compris');
  egal(decoderEtat(encoderEtat('c2', pire))?.etat.attaquants[0].autrePortrait, 99999, 'le pire cas garde ses doutes');
  egal(decoderEtat(encoderEtat('c2', pire))?.etat.auteur, '18446744073709551615', 'l\'auteur relu au chiffre près (au-delà de la précision d\'un nombre)');
  egal(decoderEtat('st3:c0:1.2.p...::1'), null, 'plus de cumuls qu\'un menu n\'en propose : refusé');
  egal(decoderEtat('st3:a0:1.2..1p..::1'), null, 'plus de 60 % d\'effet aug. VIT : refusé');
  egal(decoderEtat('st3:c0:1.2...x.::1'), null, 'champ inattendu : refusé');
  egal(decoderEtat('st3:c0:1.2....::'), null, 'sans auteur : refusé');
  egal(decoderEtat('st2:c0:1.2....:::1'), null, 'ancien format (avec le set Rapide) : refusé');
  egal(decoderEtat('st1:c0:1.2....::'), null, 'ancien format (avant l\'auteur) : refusé');
  const sansVit: Etat = { ...etat, attaquants: etat.attaquants.map((a, i) => (i === 0 ? { ...a, combat: VIT_INCONNUE, vitDouteuse: true } : a)) };
  egal(decoderEtat(encoderEtat('s0', sansVit))?.etat, sansVit, 'une VIT inconnue fait l\'aller-retour');
  egal(decoderEtat('st3:m0:1.rs....::1'), null, 'une VIT au-delà de 999 : refusée');
  // Le doute sur la VIT porte le bouton qui la corrige : le pire cas le garde.
  egal(decoderEtat(encoderEtat('c2', pire))?.etat.attaquants.map((a) => a.vitDouteuse), [true, true, true], 'le pire cas garde le doute sur chaque VIT');
}

// ---- Interactions Discord ------------------------------------------------------

export async function testSpeedtuneInteractions() {
  titre('Speed tune par capture — interactions Discord : signature, réponse différée, message');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const cle = publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('hex');
  ok(signatureValide(cle, sign(null, Buffer.from('1{}'), privateKey).toString('hex'), '1', '{}'), 'signature Ed25519 valide');
  ok(!signatureValide(cle, sign(null, Buffer.from('1{}'), privateKey).toString('hex'), '2', '{}'), 'horodatage changé : refusée');
  ok(!signatureValide('zz', 'aa', '1', '{}'), 'clé ou signature mal formée : refusée');

  // Trois vrais monstres, reconnus par une banque synthétique à leur identifiant.
  const susano = monstreNomme('Susano', 'water'), chilling = monstreNomme('Chilling', 'water'), tarq = monstreNomme('Tarq', 'water');
  const equipe = [susano, chilling, tarq];
  const dessins = [...equipe, susano, chilling, tarq].map((m, k) => portrait(k < 3 ? m.com2usId! : m.com2usId! + 1, [ROUGE, BLEU, VERT][k % 3]));
  const banque = banqueDe(equipe.map((m, k) => ({ id: m.com2usId!, img: dessins[k] })));
  const capture = ecran(dessins, ['357', '367', '385']);
  const octets = PNG.sync.write(Object.assign(new PNG({ width: capture.largeur, height: capture.hauteur }), { data: Buffer.from(capture.rgba) }));
  const ressources: Ressources = {
    banque, gabarits, monstre: (id) => MONSTRES.find((m) => m.com2usId === id), detail: async (id) => ficheDe(id),
    emojis: async (ms) => new Map(ms.map((m) => [m.com2usId!, `<:m${m.com2usId}:9>`])),
  };

  const envois: { url: string; corps: { embeds: Embed[]; components?: Rangee[] } }[] = [];
  const travaux: Promise<unknown>[] = [];
  const telecharges: string[] = [];
  // Le CDN de Discord : la capture en PNG, la même en WebP (que le proxy
  // d'images rend en PNG sur demande), un GIF qu'il ne convertit pas.
  const webp = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');
  const fichiers: Record<string, Response | (() => Response)> = {
    'https://cdn.discordapp.com/c.png': () => new Response(new Uint8Array(octets)),
    'https://cdn.discordapp.com/c.webp': () => new Response(webp),
    'https://media.discordapp.net/c.webp?format=png': () => new Response(new Uint8Array(octets)),
    'https://cdn.discordapp.com/c.gif': () => new Response(new TextEncoder().encode('GIF89a')),
    'https://media.discordapp.net/c.gif?format=png': () => new Response(null, { status: 415 }),
    'https://cdn.discordapp.com/image.png': () => new Response(new Uint8Array(octets)),
    'https://cdn.discordapp.com/c.pdf': () => new Response(new TextEncoder().encode('%PDF-1.7')),
    'https://media.discordapp.net/c.pdf?format=png': () => new Response(null, { status: 415 }),
  };
  const service = creerInteractions({
    clePublique: cle,
    applicationId: 'APP',
    recuperer: async (url, init) => {
      const f = fichiers[url];
      if (f) { telecharges.push(url); return typeof f === 'function' ? f() : f; }
      envois.push({ url, corps: JSON.parse(String(init?.body)) });
      return new Response(null, { status: 204 });
    },
    differer: (t) => travaux.push(t),
    ressources: async () => ressources,
  });
  const envoyer = (objet: unknown, signer = true, methode = 'POST') => {
    const corps = JSON.stringify(objet);
    const sig = signer ? sign(null, Buffer.from('7' + corps), privateKey).toString('hex') : '00'.repeat(64);
    return service.traiter(new Request('https://x/api/interactions', methode === 'POST'
      ? { method: 'POST', body: corps, headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': '7' } }
      : { method: methode }));
  };
  const commande = (piece: unknown, locale = 'fr') => ({
    type: 2, token: 'T', locale, member: { user: { id: '111' } }, data: { name: 'speedtune', options: [{ name: 'capture', value: '9' }], resolved: { attachments: { 9: piece } } },
  });

  egal(await (await envoyer({ type: 1 })).json(), { type: 1 }, 'PING → PONG');
  egal((await envoyer({ type: 1 }, false)).status, 401, 'signature fausse : 401');
  egal((await envoyer(null, true, 'GET')).status, 405, 'autre méthode que POST : 405');
  egal((await envoyer({ type: 2, token: 'T', data: { name: 'autre' } })).status, 400, 'commande inconnue : 400');

  const r = await envoyer(commande({ url: 'https://cdn.discordapp.com/c.png', content_type: 'image/png', size: octets.length }));
  egal(await r.json(), { type: 5 }, 'la commande répond aussitôt « en cours »');
  await Promise.all(travaux);
  const dernier = () => envois[envois.length - 1];
  // Chilling a un passif qui se cumule : la question d'abord, un menu à lui ;
  // et son S2 (Song of the Night Wind) buffe la VIT de toute l'équipe :
  // l'Effet aug. VIT de chacun compte, saisi par un bouton.
  const question = dernier();
  egal(question.url, 'https://discord.com/api/v10/webhooks/APP/T/messages/@original', 'la question remplace la réponse différée');
  const menusDe = (m: typeof question) => (m.corps.components ?? []).slice(1).map((r) => r.components[0] as Menu);
  const boutonsDe = (m: typeof question) => (m.corps.components?.[0].components ?? []) as Bouton[];
  egal(boutonsDe(question).map((b) => b.label), ['Saisir l\'Effet aug. VIT (Susano, Chilling, Tarq)'], 'l\'Effet aug. VIT : un bouton pour les trois monstres buffés');
  const menus = menusDe(question);
  egal(menus.map((m) => m.placeholder), ['Chilling : nombre de cumuls'], 'les cumuls du passif : un menu ; le set Rapide ne se demande pas');
  const menu = menus[0];
  egal(menu.options[1].description, '+20 VIT', 'chaque cumul avec la VIT qu\'il ajoute');
  ok(question.corps.embeds[0].description?.includes('The Cunning') === true, 'le passif est nommé comme dans le jeu');

  // Le choix de quelqu'un d'autre est refusé, en privé.
  // ⚠️ Aucune métadonnée du message : l'auteur ne vient que de l'état.
  const choix = (valeur: string, qui = '111', customId = menu.custom_id) => ({
    type: 3, token: 'C', locale: 'fr', member: { user: { id: qui } },
    data: { custom_id: customId, component_type: 3, values: [valeur] },
  });
  travaux.length = 0;
  const intrus = await (await envoyer(choix('1', '222'))).json() as { type: number; data: { flags: number } };
  egal([intrus.type, intrus.data.flags, travaux.length], [4, 64, 0], 'un autre que l\'auteur : message privé, rien recalculé');
  const perime = await (await envoyer(choix('1', '111', 'st3:s0:abc'))).json() as { type: number };
  egal(perime.type, 4, 'un custom_id illisible : message privé');

  egal(await (await envoyer(choix('1'))).json(), { type: 6 }, 'le choix met à jour le message en différé');
  await Promise.all(travaux);
  const apresUn = dernier();
  egal(apresUn.corps.components?.length, 2, 'tant qu\'il manque une valeur, la question reste');
  egal(menusDe(apresUn)[0].options.find((o) => o.default)?.value, '1', 'le choix fait reste affiché, à sa place');
  // L'Effet aug. VIT : le bouton ouvre UNE fenêtre, un champ par monstre buffé.
  const clicArte = { type: 3, token: 'C', locale: 'fr', member: { user: { id: '111' } }, data: { custom_id: boutonsDe(apresUn)[0].custom_id, component_type: 2 } };
  const fenetre = (await (await envoyer(clicArte)).json()) as { type: number; data: Modale };
  egal([fenetre.type, fenetre.data.title], [9, 'Effet aug. VIT des artéfacts'], 'le bouton ouvre la fenêtre de l\'Effet aug. VIT');
  egal(champsDeModale(fenetre.data).map((r) => [r.components[0].custom_id, r.components[0].label, r.components[0].value]),
    [['arte0', 'Effet aug. VIT de Susano (%)', undefined], ['arte1', 'Effet aug. VIT de Chilling (%)', undefined], ['arte2', 'Effet aug. VIT de Tarq (%)', undefined]],
    'un champ par monstre buffé, nommé comme dans le jeu');
  const soumettreArte = (champs: Record<string, string>) => ({
    type: 5, token: 'C', locale: 'fr', member: { user: { id: '111' } },
    data: { custom_id: fenetre.data.custom_id, components: Object.entries(champs).map(([id, value]) => ({ type: 1, components: [{ type: 4, custom_id: id, value }] })) },
  });
  const arteInvalide = (await (await envoyer(soumettreArte({ arte0: '61', arte1: '0', arte2: '0' }))).json()) as { type: number; data: { content: string } };
  egal([arteInvalide.type, arteInvalide.data.content], [4, 'Un Effet aug. VIT est un pourcentage de 0 à 60.'], 'au-delà de 60 % : message privé, rien n\'est pris');
  travaux.length = 0;
  egal(await (await envoyer(soumettreArte({ arte0: '4', arte1: '0', arte2: ' 0 ' }))).json(), { type: 6 }, 'les trois Effets aug. VIT saisis d\'un coup');
  await Promise.all(travaux);
  // Tout est précisé : le résultat, et sous lui le seul lien vers l'outil.
  const final = dernier();
  egal(final.url, 'https://discord.com/api/v10/webhooks/APP/C/messages/@original', 'le résultat remplace la question');
  egal(final.corps.components, [{ type: 1, components: [{ type: 2, style: 5, label: 'Ouvrir l\'outil de speed tuning', url: LIEN_OUTIL }] }],
    'les menus et boutons disparaissent ; reste le bouton vers l\'outil de speed tuning, sans bouton Rapide');
  egal(final.corps.embeds[0].footer, undefined, 'aucun pied : le set Rapide ne change rien, les VIT sont celles du combat');
  egal(LIEN_OUTIL, 'https://sw-blacksmith.vercel.app/#/outils/speed-tuning', 'l\'outil du site de production');
  egal(final.corps.embeds.length, 1, 'un seul encart, compact');
  ok(['⚡ Speed tune — personne ne se fait cut', '⚡ Speed tune — quelqu\'un se fait cut'].includes(final.corps.embeds[0].title), 'le titre parle comme les joueurs : « se faire cut »');
  const embed = final.corps.embeds[0];
  const champ = (nom: string) => embed.fields?.find((f) => f.name === nom)?.value ?? '';
  ok(champ('Précisé').includes('Passif de **Chilling** : 1 cumul (+20 VIT)'), 'les cumuls retenus sont rappelés');
  ok(champ('Précisé').includes('**Susano** : Effet aug. VIT +4 %'), 'l\'Effet aug. VIT saisi est rappelé');
  ok(!/buff/i.test(champ('Précisé')), 'sans la valeur du buff');
  ok(!embed.fields?.some((f) => f.name === 'Set Rapide'), 'plus de champ Set Rapide');
  egal(champ('Équipe'), `<:m${susano.com2usId}:9> <:m${chilling.com2usId}:9> <:m${tarq.com2usId}:9>\nLead +30 %`,
    'l\'équipe à régler : ses trois icônes dans l\'ordre de la capture, et son lead');
  ok(/↳ .*· S\d/.test(champ('Ordre de jeu')), 'le sort retenu, par son numéro (S1, S2…)');
  ok(!champ('Ordre de jeu').includes('Song of the Night Wind'), 'pas le nom du sort');
  egal(embed.thumbnail?.url, ICONE_APP, 'la vignette est l\'icône de l\'app');
  // L'ordre de jeu : une ligne par monstre, son icône dans le texte.
  const ordre = champ('Ordre de jeu');
  const lignesOrdre = ordre.split('\n').filter((l) => /^\*\*\d\.\*\*/.test(l));
  egal(lignesOrdre.map((l) => /\*\*([A-Za-z]+)\*\* ·/.exec(l)?.[1]), ['Chilling', 'Tarq', 'Susano'], 'l\'ordre de jeu, passif compris');
  ok(lignesOrdre[0].startsWith(`**1.** <:m${chilling.com2usId}:9> **Chilling** · **367** VIT`), 'l\'icône du monstre dans la ligne, et la VIT lue');
  ok(!/tick/i.test(ordre), 'aucun tick affiché');
  ok(champ('Défense lue') !== '', 'la défense lue, en dernier champ');
  const runesDe = (m: Monster, combat: number, swift: boolean) => runeSpeedForTarget(m.stats.speed, siegeLeadFor(speedLeadOf(susano), m.element), combat, swift);
  const auPire = (m: Monster, combat: number) => Math.max(runesDe(m, combat, false)!, runesDe(m, combat, true)!);
  egal(runesAuPire(tarq.stats.speed, siegeLeadFor(speedLeadOf(susano), tarq.element), 385), auPire(tarq, 385), 'fiche au pire : la plus haute des deux, avec et sans Rapide');
  ok(ordre.includes(`fiche ${tarq.stats.speed} + ${auPire(tarq, 385)}`), 'Tarq : sa VIT de fiche, au cas le plus défavorable');
  // Une fiche à viser : au pire aussi, déduite de la VIT à viser elle-même.
  ok([...ordre.matchAll(/viser \*\*(\d+)\*\* \(\+\d+\) · soit (\d+) \+ (\d+)/g)].every(([, requis, base, runes]) => {
    const m = MONSTRES.find((x) => x.stats.speed === Number(base) && [susano, chilling, tarq].includes(x))!;
    return Number(runes) === auPire(m, Number(requis));
  }), 'fiche à viser : la plus haute des deux, pour la VIT à viser');
  ok(ordre.includes(`${susano.stats.speed} + `), 'Susano : sa VIT de fiche (ou celle à viser)');
  ok(Math.abs(runesDe(tarq, 385, true)! - runesDe(tarq, 385, false)!) <= 1, 'le Rapide ne change la VIT de fiche que d\'un point d\'arrondi');
  egal(final.corps, { ...final.corps, allowed_mentions: { parse: [] } }, 'aucune mention possible');

  // ⚠️ Une VIT n'est jamais une raison de refuser. La lecture → l'état : la VIT
  // sûre ; sinon, à demander, avec la meilleure hypothèse qui n'est pas sous la
  // VIT de base du monstre pour la préremplir — toujours un état, jamais
  // d'erreur.
  const lecture = (vitesse: number | null, hypotheses: number[]) => ({
    attaquants: equipe.map((m, k) => ({
      rect: [0, 0, 1, 1] as Rect, portrait: { meilleur: { com2usId: m.com2usId!, score: 0.9 }, suivants: [] },
      vitesse: k === 0 && vitesse != null ? { valeur: vitesse, texte: String(vitesse), confiance: 0.9, marge: 0.2, accord: true, hauteur: 9, chiffres: [] } : null,
      hypotheses: k === 1 ? hypotheses : [],
    })),
    defense: [],
  });
  const lu = etatDeLecture(ressources, lecture(357, [chilling.stats.speed! - 1, 349]), '111') as Etat;
  egal(lu.attaquants.map((a) => [a.combat, a.vitDouteuse]), [[357, false], [349, true], [VIT_INCONNUE, true]],
    'VIT sûre prise ; mal lue, à demander, l\'hypothèse sous la VIT de base écartée ; sans hypothèse, rien à proposer');

  // Les VIT mal lues se demandent AVANT tout calcul, TOUTES ensemble : un
  // bouton, une fenêtre, un champ par monstre.
  const aSaisir = await repondre(ressources, lu, 'fr');
  const boutons = aSaisir.components[0].components as Bouton[];
  egal(boutons.map((b) => b.label), ['Saisir les VIT (Chilling, Tarq)', 'Saisir l\'Effet aug. VIT (Susano, Chilling, Tarq)'],
    'deux boutons en tête du message : un pour toutes les VIT mal lues, un pour l\'Effet aug. VIT');
  const texte = aSaisir.embeds[0].description ?? '';
  ok(texte.includes('**Susano** 357 · **Chilling** ? · **Tarq** ?') && texte.includes('**VIT de combat** mal lue sur la capture : **Chilling**, **Tarq**'),
    'les VIT mal lues sont marquées « ? » et demandées');
  egal(aSaisir.embeds[0].title, '⚡ Speed tune — une précision', 'aucun résultat calculé sur une VIT mal lue');
  ok(!/capture plus grande|larger screenshot/.test(JSON.stringify(aSaisir)), 'jamais de demande d\'une capture plus grande');

  // Le bouton ouvre UNE modale : un champ par VIT mal lue, prérempli de la
  // lecture la plus probable.
  const clic = (customId: string, qui = '111') => ({ type: 3, token: 'B', locale: 'fr', member: { user: { id: qui } }, data: { custom_id: customId, component_type: 2 } });
  const modale = (await (await envoyer(clic(boutons[0].custom_id))).json()) as { type: number; data: Modale };
  egal([modale.type, modale.data.title], [9, 'VIT de combat'], 'le bouton ouvre la fenêtre de saisie');
  ok(modale.data.components.every((c) => c.type === 1), 'une VIT de combat mal lue : pas de texte d\'en-tête, les champs seuls');
  egal(champsDeModale(modale.data).map((r) => [r.components[0].custom_id, r.components[0].label, r.components[0].value]),
    [['vit1', 'VIT de combat de Chilling', '349'], ['vit2', 'VIT de combat de Tarq', undefined]], 'un champ par monstre mal lu, qui demande la VIT de combat : prérempli de la lecture probable, vide sans elle');
  egal(((await (await envoyer(clic(boutons[0].custom_id, '222'))).json()) as { type: number }).type, 4, 'un autre que l\'auteur : message privé, pas de modale');

  // Les saisies reviennent avec l'état, remplacent les VIT et ne sont plus à
  // demander. Une seule invalide : rien n'est pris.
  const soumettre = (customId: string, champs: Record<string, string>) => ({
    type: 5, token: 'M', locale: 'fr', member: { user: { id: '111' } },
    data: { custom_id: customId, components: Object.entries(champs).map(([id, value]) => ({ type: 1, components: [{ type: 4, custom_id: id, value }] })) },
  });
  const invalide = (await (await envoyer(soumettre(modale.data.custom_id, { vit1: '349', vit2: '3a' }))).json()) as { type: number; data: { content: string; flags: number } };
  egal([invalide.type, invalide.data.flags, invalide.data.content], [4, 64, 'Une VIT de combat est un nombre de 1 à 999.'], 'une saisie qui n\'est pas une VIT : message privé, rien n\'est pris');
  travaux.length = 0;
  egal(await (await envoyer(soumettre(modale.data.custom_id, { vit1: ' 352 ', vit2: '385' }))).json(), { type: 6 }, 'saisie valide : mise à jour différée du message');
  await Promise.all(travaux);
  const toutSaisi = dernier();
  egal(toutSaisi.url, 'https://discord.com/api/v10/webhooks/APP/M/messages/@original', 'le message est remplacé');
  ok((toutSaisi.corps.components?.[0].components as Bouton[]).every((b) => !b.label.startsWith('Saisir les VIT')) && (toutSaisi.corps.embeds[0].description ?? '').includes('**Chilling** 352 · **Tarq** 385'),
    'toutes les VIT prises d\'une saisie : plus de bouton des VIT, l\'Effet aug. VIT reste à saisir');
  // Les boutons d'un message de la 2.4.6 (`s1`, puis une modale `m2` au seul
  // champ `vit`) marchent encore.
  travaux.length = 0;
  egal(((await (await envoyer(clic(encoderEtat('s1', lu)))).json()) as { data: Modale }).data.components.length, 2, 'ancien bouton : la même fenêtre, tous les champs');
  await envoyer(soumettre(encoderEtat('m2', lu), { vit: '385' }));
  await Promise.all(travaux);
  ok((dernier().corps.embeds[0].description ?? '').includes('**Chilling** ? · **Tarq** 385'), 'ancienne fenêtre : sa VIT est prise, l\'autre reste à saisir');
  // Les modales à libellés rangent le champ dans `component`.
  egal(valeurChamp([{ type: 18, component: { type: 4, custom_id: 'vit', value: '301' } }], 'vit'), '301', 'champ d\'une modale à libellé : trouvé');

  // Les refus, en anglais quand Discord est en anglais.
  const titreDe = async (piece: unknown) => {
    travaux.length = 0;
    await envoyer(commande(piece, 'en-US'));
    await Promise.all(travaux);
    return dernier().corps.embeds[0].description;
  };
  egal(await titreDe({ url: 'https://ailleurs.example/c.png', content_type: 'image/png', size: 10 }), embedErreur('en', 'pasImage').description, 'une adresse hors du CDN de Discord n\'est pas téléchargée');
  egal(await titreDe({ url: 'https://cdn.discordapp.com/c.gif', content_type: 'image/gif', size: 10 }), embedErreur('en', 'pasImage').description,
    'ni PNG ni JPEG, et Discord ne la convertit pas : refusée');
  egal(await titreDe({ url: 'https://cdn.discordapp.com/c.pdf', content_type: 'application/pdf', size: 10 }), embedErreur('en', 'pasImage').description,
    'pas une image : ses octets le disent, refusée');
  // Une capture collée (Ctrl+V) : son type annoncé ne compte pas, ses octets
  // si.
  for (const type of [undefined, 'application/octet-stream', 'image/png'])
    ok(![embedErreur('en', 'pasImage').description, embedErreur('en', 'panne').description].includes(await titreDe({ url: 'https://cdn.discordapp.com/image.png', content_type: type, size: octets.length })),
      `capture collée, type annoncé ${type ?? 'absent'} : lue`);
  telecharges.length = 0;
  ok(await titreDe({ url: 'https://cdn.discordapp.com/c.webp', content_type: 'image/webp', size: webp.length }) !== embedErreur('en', 'pasImage').description
    && telecharges.includes('https://media.discordapp.net/c.webp?format=png'), 'une capture WebP : rendue en PNG par Discord, puis lue');
  egal(adresseEnPng({ url: 'https://cdn.discordapp.com/a/b.webp?ex=1', proxy_url: 'https://media.discordapp.net/a/b.webp?ex=1', size: 1 }),
    'https://media.discordapp.net/a/b.webp?ex=1&format=png', 'la conversion passe par le proxy d\'images, paramètres gardés');
  egal(adresseEnPng({ url: 'https://ailleurs.example/b.webp', proxy_url: 'https://ailleurs.example/b.webp', size: 1 }), null, 'jamais hors de Discord');
  egal(await titreDe({ url: 'https://cdn.discordapp.com/c.png', content_type: 'image/png', size: 26 * 1024 * 1024 }), embedErreur('en', 'tropLourde').description, 'plus de 25 Mo : refusé avant téléchargement');
  egal([langueDe('fr'), langueDe('en-GB'), langueDe(undefined)], ['fr', 'en', 'en'], 'langue : français, sinon anglais');

  // Discord refuse le message (corps invalide, jeton expiré…) : ce n'est pas
  // une exception, mais le service doit le voir et retomber sur la panne
  // plutôt que laisser « réfléchit… » pour toujours.
  const tentatives: string[] = [];
  const refuse = creerInteractions({
    clePublique: cle,
    applicationId: 'APP',
    recuperer: async (url, init) => {
      if (url === 'https://cdn.discordapp.com/c.png') return new Response(new Uint8Array(octets));
      const corps = JSON.parse(String(init?.body)) as { embeds: Embed[] };
      tentatives.push(corps.embeds[0].description ?? corps.embeds[0].title);
      return tentatives.length === 1 ? new Response('{"code":50035}', { status: 400 }) : new Response(null, { status: 204 });
    },
    differer: (t) => travaux.push(t),
    ressources: async () => ressources,
  });
  travaux.length = 0;
  const corpsRefus = JSON.stringify(commande({ url: 'https://cdn.discordapp.com/c.png', content_type: 'image/png', size: octets.length }));
  await refuse.traiter(new Request('https://x/api/interactions', { method: 'POST', body: corpsRefus, headers: { 'x-signature-ed25519': sign(null, Buffer.from('7' + corpsRefus), privateKey).toString('hex'), 'x-signature-timestamp': '7' } }));
  await Promise.all(travaux);
  egal([tentatives.length, tentatives[1]], [2, embedErreur('fr', 'panne').description], 'message refusé par Discord : le service le voit et envoie la panne');
}

// ---- Capture sans VIT ----------------------------------------------------------

// Une capture où les cartes ne portent pas de VIT : le bot ne la refuse plus.
// Relue sans exiger les VIT, ses trois cartes font l'équipe, et il demande la
// VIT des RUNES de chacun — le « +X » vert de la fiche, ce que le joueur trouve
// sans calcul —, puis en déduit la VIT de combat (VIT de base, lead, tour).
export async function testSpeedtuneSansVit() {
  titre('Speed tune par capture — capture sans VIT : la VIT des runes demandée');
  const susano = monstreNomme('Susano', 'water'), chilling = monstreNomme('Chilling', 'water'), tarq = monstreNomme('Tarq', 'water');
  const equipe = [susano, chilling, tarq];

  // L'état : la VIT absente, à saisir (`r`), puis saisie (`b`).
  const base: Etat['attaquants'][number] = { id: 20711, combat: VIT_INCONNUE, cumuls: null, arte: null, vitDouteuse: true, autrePortrait: null, vitAbsente: true };
  const aSaisir: Etat = { attaquants: [base, { ...base, id: 25311 }, { ...base, id: 19214 }], defense: [], auteur: '111' };
  egal(decoderEtat(encoderEtat('s', aSaisir))?.etat, aSaisir, 'VIT absente, runes à saisir : aller-retour sans perte');
  const saisi: Etat = { ...aSaisir, attaquants: aSaisir.attaquants.map((a, i) => ({ ...a, vitDouteuse: false, runes: [0, 156, 300][i] })) };
  egal(decoderEtat(encoderEtat('c0', saisi))?.etat, saisi, 'runes saisies (0 compris) : aller-retour sans perte');
  egal(decoderEtat('st3:m0:1.8d...b.::1'), null, 'une VIT des runes au-delà de 300 : refusée');
  const rapide: Etat = { ...saisi, attaquants: saisi.attaquants.map((a, i) => (i === 2 ? a : { ...a, swift: i === 0 })) };
  egal(decoderEtat(encoderEtat('w1', rapide))?.etat, rapide, 'set Rapide précisé (oui, non) ou non : aller-retour sans perte');

  // Le calcul : la VIT de combat déduite des runes, lead filtré par élément et
  // tour de siège compris ; la fiche affichée est celle saisie.
  const lead = siegeLeadFor(speedLeadOf(susano), 'water');
  const runes = [140, 156, 170];
  const r = analyserEquipe(equipe.map((m, i) => ({ monster: m, combat: VIT_INCONNUE, runes: runes[i] })), donneesKit(equipe));
  const attendu = (m: Monster, x: number) => combatSpeed(m.stats.speed, x, lead)!;
  const parNom = <T,>(paires: [string, T][]) => Object.fromEntries(paires.sort(([x], [y]) => x.localeCompare(y)));
  egal(parNom(r.lignes.map((l) => [l.monster.name, l.combat])), parNom(equipe.map((m, i) => [m.name, attendu(m, runes[i])])),
    'la VIT de combat de chacun : base + runes + tour et lead');
  egal(parNom(r.lignes.map((l) => [l.monster.name, l.runes])), { Chilling: 156, Susano: 140, Tarq: 170 }, 'la fiche affichée : la VIT des runes saisie');
  ok(r.depuisRunes, 'le résultat sait qu\'il part des runes');
  const lu = analyserEquipe(equipe.map((m, i) => ({ monster: m, combat: attendu(m, runes[i]) })), donneesKit(equipe));
  egal(lu.lignes.map((l) => [l.monster.name, l.tick, l.requis]), r.lignes.map((l) => [l.monster.name, l.tick, l.requis]),
    'même ordre et mêmes VIT à viser que si la capture avait montré ces VIT');
  ok(!lu.depuisRunes, 'une VIT lue ne part pas des runes');

  // ⚠️ Le set Rapide compte : le +X le porte arrondi à part, le jeu le somme
  // avec tour et lead avant d'arrondir. Un point de moins, ou rien.
  egal(combatsSelonRapide(equipe, 0, 140), { sans: attendu(susano, 140), avec: combatSpeed(susano.stats.speed, 140, lead, true) },
    'Susano : un point selon le set Rapide');
  egal(combatsSelonRapide(equipe, 0, 140).sans - combatsSelonRapide(equipe, 0, 140).avec, 1, '… un point de moins en Rapide');
  egal(combatsSelonRapide(equipe, 2, 170).sans, combatsSelonRapide(equipe, 2, 170).avec, 'Tarq : rien ne change (il sera demandé quand même : une règle pour l\'équipe)');
  const enRapide = analyserEquipe(equipe.map((m, i) => ({ monster: m, combat: VIT_INCONNUE, runes: runes[i], swift: i === 0 })), donneesKit(equipe));
  egal(enRapide.lignes.find((l) => l.monster === susano)?.combat, combatSpeed(susano.stats.speed, 140, lead, true), 'en Rapide, la VIT de combat le compte');
  egal(enRapide.lignes.find((l) => l.monster === susano)?.runes, 140, '… et la fiche reste la VIT des runes saisie');

  // La route : une capture sans aucune pastille, du téléphone.
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const cle = publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('hex');
  const dessins = [...equipe, susano, chilling, tarq].map((m, k) => portrait(k < 3 ? m.com2usId! : m.com2usId! + 1, [ROUGE, BLEU, VERT][k % 3]));
  const banque = banqueDe(equipe.map((m, k) => ({ id: m.com2usId!, img: dessins[k] })));
  const sansVit = ecran(dessins, []);
  egal(lireEcranPreparation(sansVit, banque, gabarits), null, 'sans VIT, la règle des VIT ne trouve pas l\'équipe (d\'où la seconde lecture)');
  const octets = PNG.sync.write(Object.assign(new PNG({ width: sansVit.largeur, height: sansVit.hauteur }), { data: Buffer.from(sansVit.rgba) }));
  const ressources: Ressources = { banque, gabarits, monstre: (id) => MONSTRES.find((m) => m.com2usId === id), detail: async (id) => ficheDe(id) };
  const envois: { corps: { embeds: Embed[]; components?: Rangee[] } }[] = [];
  const travaux: Promise<unknown>[] = [];
  const service = creerInteractions({
    clePublique: cle,
    applicationId: 'APP',
    recuperer: async (url, init) => {
      if (url === 'https://cdn.discordapp.com/s.png') return new Response(new Uint8Array(octets));
      envois.push({ corps: JSON.parse(String(init?.body)) });
      return new Response(null, { status: 204 });
    },
    differer: (t) => travaux.push(t),
    ressources: async () => ressources,
  });
  const envoyer = async (objet: unknown) => {
    const corps = JSON.stringify(objet);
    const rep = await service.traiter(new Request('https://x/api/interactions', {
      method: 'POST', body: corps, headers: { 'x-signature-ed25519': sign(null, Buffer.from('7' + corps), privateKey).toString('hex'), 'x-signature-timestamp': '7' },
    }));
    await Promise.all(travaux);
    travaux.length = 0;
    return rep.json() as Promise<{ type: number; data: Modale & { content: string } }>;
  };
  const dernier = () => envois[envois.length - 1].corps;
  await envoyer({ type: 2, token: 'T', locale: 'fr', member: { user: { id: '111' } },
    data: { name: 'speedtune', options: [{ name: 'capture', value: '9' }], resolved: { attachments: { 9: { url: 'https://cdn.discordapp.com/s.png', content_type: 'image/png', size: octets.length } } } } });
  const question = dernier();
  egal(question.embeds[0].title, '⚡ Speed tune — une précision', 'plus de refus : la question');
  const texte = question.embeds[0].description ?? '';
  ok(texte.includes('**Susano** ? · **Chilling** ? · **Tarq** ?'), 'l\'équipe reconnue, VIT inconnues');
  ok(texte.includes('**La capture ne montre pas les VIT.** Donne pour **Susano**, **Chilling**, **Tarq** la **VIT des runes** : le **+X** vert')
    && texte.includes('Pas la VIT totale'), 'elle demande la VIT des RUNES, le +X de la fiche — pas la VIT totale ni de combat');
  ok(!texte.includes('mal lue'), 'pas la question d\'une VIT mal lue');
  const bouton = (question.components?.[0].components ?? [])[0] as Bouton;
  egal(bouton.label, 'Saisir la VIT des runes (Susano, Chilling, Tarq)', 'un bouton pour les trois');

  const fenetre = await envoyer({ type: 3, token: 'B', locale: 'fr', member: { user: { id: '111' } }, data: { custom_id: bouton.custom_id, component_type: 2 } });
  egal([fenetre.type, fenetre.data.title], [9, 'VIT des runes : le +X vert de la fiche'], 'le titre de la fenêtre dit quelle VIT');
  const entete = fenetre.data.components[0];
  ok(entete.type === 10 && entete.content.startsWith('Saisis la **VIT des runes** de chaque monstre : le **+X vert** à côté de sa VIT')
    && entete.content.includes('104 **+156** → saisis 156') && entete.content.includes('**Pas la VIT totale**'),
  'en tête de la fenêtre, avant les champs : la VIT des runes, le +X de la fiche, un exemple, et pas la VIT totale');
  ok(fenetre.data.title.length <= 45 && entete.type === 10 && entete.content.length <= 4000, 'titre et texte dans les limites de Discord');
  egal(champsDeModale(fenetre.data).map((c) => [c.components[0].custom_id, c.components[0].label, c.components[0].placeholder, c.components[0].value]), [
    ['runes0', 'VIT des runes de Susano (+X)', 'Le +X vert de sa fiche, ex. 156 — pas la VIT totale', undefined],
    ['runes1', 'VIT des runes de Chilling (+X)', 'Le +X vert de sa fiche, ex. 156 — pas la VIT totale', undefined],
    ['runes2', 'VIT des runes de Tarq (+X)', 'Le +X vert de sa fiche, ex. 156 — pas la VIT totale', undefined],
  ], 'un champ par monstre, vide, qui dit où lire la valeur');
  ok(champsDeModale(fenetre.data).every((c) => c.components[0].label.length <= 45), 'libellés dans la limite de Discord');

  const soumettre = (champs: Record<string, string>) => ({
    type: 5, token: 'M', locale: 'fr', member: { user: { id: '111' } },
    data: { custom_id: fenetre.data.custom_id, components: Object.entries(champs).map(([id, value]) => ({ type: 1, components: [{ type: 4, custom_id: id, value }] })) },
  });
  const totale = await envoyer(soumettre({ runes0: '140', runes1: '156', runes2: '389' }));
  egal([totale.type, totale.data.content], [4, 'La VIT des runes est le +X vert de la fiche : un nombre de 0 à 300, pas la VIT totale.'],
    'une VIT totale tapée par erreur (au-delà de 300) : refusée en privé, rien n\'est pris');
  egal((await envoyer(soumettre({ runes0: '140', runes1: '+156', runes2: ' 170 ' }))).type, 6, 'saisie valide, « +156 » compris');
  // Chilling cumule son passif et buffe la VIT : ses questions viennent
  // ensuite, comme avec une capture lue.
  const suite = dernier();
  ok((suite.embeds[0].description ?? '').includes('**Susano** +140 · **Chilling** +156 · **Tarq** +170'), 'les VIT des runes saisies, rappelées en « +X »');
  ok(!(suite.embeds[0].description ?? '').includes('ne montre pas les VIT'), 'plus de question sur les VIT');
  // Le set Rapide, d'abord : UN menu pour toute l'équipe, toujours — pas
  // d'exception par monstre. Chaque option dit la VIT de combat qu'elle donne.
  const menus = () => dernier().components!.filter((rg) => rg.components[0].type === 3).map((rg) => rg.components[0] as Menu);
  egal(menus().map((m) => m.placeholder), ['Lesquels sont en set Rapide ?', 'Chilling : nombre de cumuls'], 'un seul menu du set Rapide, avant les cumuls');
  const [sSans, sAvec] = [attendu(susano, 140), combatSpeed(susano.stats.speed, 140, lead, true)!];
  egal(menus()[0].options.map((o) => [o.label, o.value, o.description]), [
    ['Susano', '0', `${sAvec} VIT de combat en Rapide (${sSans} sans)`],
    ['Chilling', '1', `${combatSpeed(chilling.stats.speed, 156, lead, true)} VIT de combat en Rapide (${attendu(chilling, 156)} sans)`],
    ['Tarq', '2', `${attendu(tarq, 170)} VIT de combat, en Rapide ou non`],
    ['Aucun', 'x', 'Aucun monstre en set Rapide'],
  ], 'les trois monstres, Tarq compris, et « Aucun »');
  egal([menus()[0].min_values, menus()[0].max_values], [1, 4], 'plusieurs choix, au moins un');
  ok((suite.embeds[0].description ?? '').includes('**Set Rapide** : lesquels de tes monstres le portent ?'), 'la question, une fois pour l\'équipe');
  const choisir = async (m: Menu, ...v: string[]) => envoyer({ type: 3, token: 'C', locale: 'fr', member: { user: { id: '111' } }, data: { custom_id: m.custom_id, component_type: 3, values: v } });
  egal((await choisir(menus()[0], '7')).type, 4, 'une place qui n\'existe pas : refusée en privé');
  egal((await choisir(menus()[0], 'x')).type, 6, '« Aucun »');
  egal(menus()[0].options.filter((o) => o.default).map((o) => o.value), ['x'], '« Aucun » reste affiché');
  egal((await choisir(menus()[0], '0', 'x')).type, 6, 'Susano seul en Rapide (« Aucun » ignoré avec lui)');
  egal(menus()[0].options.filter((o) => o.default).map((o) => o.value), ['0'], 'le choix fait reste affiché');
  await choisir(menus()[1], '0');
  const boutonArte = (dernier().components?.[0].components ?? [])[0] as Bouton;
  const fenetreArte = await envoyer({ type: 3, token: 'C', locale: 'fr', member: { user: { id: '111' } }, data: { custom_id: boutonArte.custom_id, component_type: 2 } });
  await envoyer({ type: 5, token: 'C', locale: 'fr', member: { user: { id: '111' } },
    data: { custom_id: fenetreArte.data.custom_id, components: ['arte0', 'arte1', 'arte2'].map((id) => ({ type: 1, components: [{ type: 4, custom_id: id, value: '0' }] })) } });
  const final = dernier().embeds[0];
  ok(final.title.startsWith('⚡ Speed tune — '), 'le résultat');
  ok((final.description ?? '').startsWith('VIT de combat calculée depuis la VIT des runes saisie'), 'il dit que les VIT de combat sont calculées');
  const ordre = final.fields?.find((f) => f.name === 'Ordre de jeu')?.value ?? '';
  ok(ordre.includes(`**Tarq** · **${attendu(tarq, 170)}** VIT`), 'la VIT de combat déduite, dans l\'ordre de jeu');
  ok(ordre.includes(`**Tarq** · **${attendu(tarq, 170)}** VIT · ✅`) && ordre.includes(`fiche ${tarq.stats.speed} + 170`), 'Tarq, le plus rapide : sa fiche, la VIT des runes saisie');
  ok(ordre.includes(`**Susano** · **${sAvec}** VIT`), 'Susano : sa VIT de combat en Rapide');
  const precise = final.fields?.find((f) => f.name === 'Précisé')?.value ?? '';
  ok(precise.includes('Set Rapide : **Susano**'), 'le set Rapide précisé est rappelé');
  ok(ordre.includes(`**Chilling** · **${attendu(chilling, 156)}** VIT`), 'Chilling, sans Rapide : sa VIT de combat sans lui');
}
