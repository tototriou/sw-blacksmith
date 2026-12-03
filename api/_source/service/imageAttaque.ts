// L'image d'une attaque, pour le compte rendu de siège publié par le bot : les
// trois attaquants à gauche, les trois défenseurs à droite. Pur (les portraits
// arrivent en octets PNG), testé (tests/discord-service.test.ts).
//
// ⚠️ En JavaScript pur (`pngjs`) : la fonction Vercel est empaquetée par esbuild,
// sans module natif.

import { PNG } from 'pngjs';

export const COTE = 96; // un portrait
const ECART = 6; // entre deux portraits d'une équipe
const MILIEU = 30; // entre les deux équipes
const MARGE = 6;
export const LARGEUR = 2 * MARGE + 6 * COTE + 4 * ECART + MILIEU;
export const HAUTEUR = 2 * MARGE + COTE;
// Un monstre inconnu (journal jamais ouvert) : une case grise, lisible sur les
// deux thèmes de Discord. Le trait du milieu, de la même teinte.
const GRIS = [0x6b, 0x70, 0x78, 0xff];

// Un portrait illisible vaut un monstre inconnu : l'image part quand même.
export function lirePortrait(octets: Uint8Array): PNG | null {
  try {
    return PNG.sync.read(Buffer.from(octets));
  } catch {
    return null;
  }
}

function poser(image: PNG, portrait: PNG | null, x0: number, y0: number) {
  for (let y = 0; y < COTE; y++)
    for (let x = 0; x < COTE; x++) {
      const o = ((y0 + y) * LARGEUR + x0 + x) * 4;
      if (!portrait) {
        image.data.set(GRIS, o);
        continue;
      }
      // Au plus proche : un portrait SWARFARM fait déjà une centaine de pixels.
      const sx = Math.min(portrait.width - 1, Math.floor((x * portrait.width) / COTE));
      const sy = Math.min(portrait.height - 1, Math.floor((y * portrait.height) / COTE));
      const s = (sy * portrait.width + sx) * 4;
      image.data[o] = portrait.data[s];
      image.data[o + 1] = portrait.data[s + 1];
      image.data[o + 2] = portrait.data[s + 2];
      image.data[o + 3] = portrait.data[s + 3];
    }
}

// Fond transparent : l'image se pose sur le thème du lecteur.
export function composerAttaque(attaque: (PNG | null)[], defense: (PNG | null)[]): Buffer {
  const image = new PNG({ width: LARGEUR, height: HAUTEUR });
  image.data.fill(0);
  attaque.slice(0, 3).forEach((p, i) => poser(image, p, MARGE + i * (COTE + ECART), MARGE));
  const droite = MARGE + 3 * COTE + 2 * ECART + MILIEU;
  defense.slice(0, 3).forEach((p, i) => poser(image, p, droite + i * (COTE + ECART), MARGE));
  // Le trait qui sépare l'attaque de la défense.
  const xTrait = MARGE + 3 * COTE + 2 * ECART + Math.floor(MILIEU / 2) - 1;
  for (let y = MARGE + 12; y < HAUTEUR - MARGE - 12; y++)
    for (const x of [xTrait, xTrait + 1]) image.data.set(GRIS, (y * LARGEUR + x) * 4);
  return PNG.sync.write(image);
}
