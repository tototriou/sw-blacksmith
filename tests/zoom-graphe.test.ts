// Zoom et déplacement des graphes : le calcul des fenêtres
// (src/lib/zoomGraphe.ts) et les graduations des graphes du Siège. Les gestes
// eux-mêmes se jouent dans un vrai navigateur : tests/rendu/graphes-zoom.test.ts.

import { bornerFenetre, deplacerFenetre, facteurMolette, fenetreEntiere, graduations, zoomerFenetre } from '../src/lib/zoomGraphe';
import { graduationsBords } from '../src/components/siege/SiegeGraphes';
import { egal, ok, titre } from './outils';

const proche = (a: number, b: number) => Math.abs(a - b) < 1e-9;

export function testZoomGrapheFenetres() {
  titre('Graphes zoomables — fenêtres, zoom, déplacement');
  const etendue = { min: 0, max: 100 };

  // Borner : la fenêtre reste dans l'étendue, à sa largeur minimale au moins.
  egal(bornerFenetre({ min: -20, max: 10 }, etendue, 5), { min: 0, max: 30 }, 'une fenêtre qui déborde à gauche glisse vers l’intérieur, même largeur');
  egal(bornerFenetre({ min: 90, max: 130 }, etendue, 5), { min: 60, max: 100 }, 'une fenêtre qui déborde à droite glisse vers l’intérieur, même largeur');
  egal(bornerFenetre({ min: -50, max: 250 }, etendue, 5), etendue, 'plus large que l’étendue : l’étendue entière');
  egal(bornerFenetre({ min: 40, max: 41 }, etendue, 5), { min: 40, max: 45 }, 'trop étroite : élargie à la largeur minimale');
  egal(bornerFenetre({ min: 3, max: 4 }, { min: 2, max: 2 }, 5), { min: 2, max: 2 }, 'une étendue nulle (un seul point) reste ce point');
  egal(bornerFenetre({ min: 0, max: 1 }, { min: 0, max: 3 }, 5), { min: 0, max: 3 }, 'une largeur minimale plus grande que l’étendue : l’étendue entière');

  // Zoomer : la valeur sous le focal ne bouge pas.
  const z = zoomerFenetre(etendue, etendue, 0.5, 0.2, 5);
  ok(proche(z.max - z.min, 50) && proche(z.min + 0.2 * (z.max - z.min), 20), `zoom ×2 au focal 20 % : la valeur 20 reste sous le pointeur (${z.min}–${z.max})`);
  const z2 = zoomerFenetre({ min: 40, max: 60 }, etendue, 0.5, 0.5, 5);
  egal(z2, { min: 45, max: 55 }, 'zoom ×2 au centre d’une fenêtre déjà zoomée');
  egal(zoomerFenetre({ min: 40, max: 50 }, etendue, 0.01, 0.5, 5), { min: 42.5, max: 47.5 }, 'zoom arrêté à la largeur minimale, centré sur le focal');
  egal(zoomerFenetre({ min: 40, max: 60 }, etendue, 100, 0.5, 5), etendue, 'dézoom au-delà de tout : l’étendue entière, jamais au-delà');
  const bord = zoomerFenetre({ min: 0, max: 20 }, etendue, 2, 0, 5);
  egal(bord, { min: 0, max: 40 }, 'dézoom au bord gauche : la fenêtre s’ouvre vers l’intérieur');

  // Déplacer : en fraction de la fenêtre, borné à l'étendue.
  egal(deplacerFenetre({ min: 20, max: 40 }, etendue, 0.5, 5), { min: 30, max: 50 }, 'un demi-écran vers la droite : la moitié de la fenêtre');
  egal(deplacerFenetre({ min: 20, max: 40 }, etendue, -5, 5), { min: 0, max: 20 }, 'au-delà du début : la fenêtre s’arrête au bord, sans rétrécir');
  egal(deplacerFenetre({ min: 70, max: 90 }, etendue, 3, 5), { min: 80, max: 100 }, 'au-delà de la fin : la fenêtre s’arrête au bord');

  // La vue entière, à l'arrondi près.
  ok(fenetreEntiere({ min: 0, max: 100 }, etendue), 'l’étendue elle-même est la vue entière');
  ok(fenetreEntiere({ min: 1e-12, max: 100 - 1e-12 }, etendue), 'à une erreur d’arrondi près, encore la vue entière');
  ok(!fenetreEntiere({ min: 0, max: 99 }, etendue), 'un rang de moins : zoomée');

  // La molette : symétrique, bornée.
  ok(proche(facteurMolette(100) * facteurMolette(-100), 1), 'un cran avant puis un cran arrière : le même zoom');
  ok(facteurMolette(-100) < 1 && facteurMolette(100) > 1, 'molette vers le haut rapproche, vers le bas éloigne');
  ok(proche(facteurMolette(10_000), facteurMolette(300)), 'un delta énorme (pavé tactile lancé) est plafonné');
}

export function testZoomGrapheGraduations() {
  titre('Graphes zoomables — graduations');
  egal(graduations({ min: 40, max: 130 }, 5), { valeurs: [40, 60, 80, 100, 120], decimales: 0 }, 'vue entière des Courbes : des pas de 20, sans décimale');
  egal(graduations({ min: 0, max: 100 }, 5), { valeurs: [0, 20, 40, 60, 80, 100], decimales: 0 }, 'de 0 à 100 : des pas de 20');
  egal(graduations({ min: 81.3, max: 83.1 }, 5), { valeurs: [81.5, 82, 82.5, 83], decimales: 1 }, 'zoomé sur deux points : des pas de 0,5, une décimale');
  egal(graduations({ min: 10, max: 22 }, 5), { valeurs: [10, 12.5, 15, 17.5, 20, 22.5].filter((v) => v <= 22), decimales: 1 }, 'un pas de 2,5 garde sa décimale');
  const fines = graduations({ min: 0.11, max: 0.14 }, 5);
  ok(fines.decimales === 2 && fines.valeurs.join() === '0.11,0.12,0.13,0.14', `un écart minuscule : des pas de 0,01, deux décimales, toutes dans la fenêtre (${fines.valeurs.join(' ')})`);
  egal(graduations({ min: 5, max: 5 }), { valeurs: [5], decimales: 0 }, 'une fenêtre nulle : sa seule valeur');

  // Les graphes du Siège : bords et milieu.
  egal(graduationsBords({ min: 50, max: 100 }), { valeurs: [50, 75, 100], decimales: 0 }, 'Siège, vue entière : les bords et le milieu, entiers');
  egal(graduationsBords({ min: 61.25, max: 63.25 }), { valeurs: [61.25, 62.25, 63.25], decimales: 1 }, 'Siège, zoomé entre deux entiers : une décimale');
  egal(graduationsBords({ min: 0, max: 12 }, true), { valeurs: [0, 6, 12], decimales: 0 }, 'attaques, vue entière : 0, la moitié, le maximum');
  egal(graduationsBords({ min: 2.4, max: 4.4 }, true), { valeurs: [3, 4], decimales: 0 }, 'attaques zoomées : des entiers, seulement ceux de la fenêtre, sans doublon');
}
