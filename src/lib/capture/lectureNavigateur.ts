// Lire une capture DANS LE NAVIGATEUR : le navigateur la décode (PNG, JPEG,
// WebP, image collée…), un Web Worker la lit (lectureCapture.worker.ts).
//
// ⚠️ **La capture ne quitte jamais l'appareil** (local par défaut) : rien
// n'est envoyé, ni au service du bot, ni ailleurs.

import type { Image } from './image';
import { PIXELS_MAX } from './image';
import type { LectureEcran } from './ecranPreparation';

export interface DemandeLecture { id: number; image: Image }
// `panne` : la lecture n'a pas pu se faire (banque introuvable…), à distinguer
// d'un écran non reconnu (`lecture: null`).
export interface ReponseLecture { id: number; lecture: LectureEcran | null; panne?: boolean }

export type IssueLecture =
  | { type: 'lue'; lecture: LectureEcran }
  | { type: 'non-reconnue' }
  | { type: 'pas-une-image' }
  | { type: 'trop-grande' }
  | { type: 'panne' };

// Les pixels d'une image, tels quels : ni conversion de couleur, ni alpha
// prémultiplié — la lecture compare des portraits au pixel près.
async function decoder(fichier: Blob): Promise<Image | 'pas-une-image' | 'trop-grande'> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(fichier, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  } catch {
    return 'pas-une-image';
  }
  try {
    const { width: largeur, height: hauteur } = bitmap;
    if (largeur * hauteur > PIXELS_MAX) return 'trop-grande';
    const toile = document.createElement('canvas');
    toile.width = largeur;
    toile.height = hauteur;
    const ctx = toile.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 'pas-une-image';
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, largeur, hauteur);
    return { largeur, hauteur, rgba: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
  } finally {
    bitmap.close();
  }
}

// Sans lecture pendant ce temps, le Worker s'arrête.
export const REPOS_WORKER_MS = 60_000;

/**
 * Le Worker de lecture : créé à la première capture, gardé pour les suivantes,
 * arrêté après `repos` sans lecture. La banque de portraits décodée ne se libère
 * qu'avec lui ; la capture suivante en recrée un.
 */
export function creerLecteur(creerWorker: () => Worker, repos = REPOS_WORKER_MS): (image: Image) => Promise<ReponseLecture> {
  let worker: Worker | null = null;
  let prochainId = 1;
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const enAttente = new Map<number, (r: ReponseLecture) => void>();
  const arreter = () => {
    clearTimeout(minuteur);
    worker?.terminate();
    worker = null;
  };
  const leWorker = (): Worker => {
    if (!worker) {
      worker = creerWorker();
      worker.onmessage = (e: MessageEvent<ReponseLecture>) => {
        enAttente.get(e.data.id)?.(e.data);
        enAttente.delete(e.data.id);
        // ⚠️ Jamais pendant une lecture : le repos commence à la dernière réponse.
        if (enAttente.size === 0) minuteur = setTimeout(arreter, repos);
      };
      worker.onerror = () => {
        for (const repondre of enAttente.values()) repondre({ id: 0, lecture: null, panne: true });
        enAttente.clear();
        arreter();
      };
    }
    return worker;
  };
  return (image) => new Promise((resoudre) => {
    clearTimeout(minuteur);
    const id = prochainId++;
    enAttente.set(id, resoudre);
    // Les pixels sont TRANSFÉRÉS, pas copiés : une capture 4K pèse 33 Mo.
    leWorker().postMessage({ id, image } satisfies DemandeLecture, [image.rgba.buffer]);
  });
}

const lire = creerLecteur(() => new Worker(new URL('../../workers/lectureCapture.worker.ts', import.meta.url), { type: 'module' }));

export async function lireCapture(fichier: Blob): Promise<IssueLecture> {
  const image = await decoder(fichier);
  if (image === 'pas-une-image' || image === 'trop-grande') return { type: image };
  const reponse = await lire(image);
  if (reponse.panne) return { type: 'panne' };
  return reponse.lecture ? { type: 'lue', lecture: reponse.lecture } : { type: 'non-reconnue' };
}
