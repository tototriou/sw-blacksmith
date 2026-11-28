// Zoom et déplacement d'un graphe, axe par axe : la FENÊTRE visible d'un axe
// (un intervalle de ses valeurs) dans son ÉTENDUE (l'intervalle de toutes les
// données). Calcul pur : les gestes (molette, glisser, pincement) vivent dans
// src/hooks/useZoomGraphe.ts, le dessin dans chaque graphe.
//
// ⚠️ **Une fenêtre reste TOUJOURS dans son étendue.** Zoomer ou glisser ne fait
// jamais sortir du domaine des données : on ne découvre pas un vide sans fin à
// côté de la courbe. Et elle ne descend jamais sous `largeurMin` : en dessous, la
// courbe n'est plus qu'un segment entre deux points et rien ne se lit plus.

export interface Intervalle {
  min: number;
  max: number;
}

const largeur = (i: Intervalle) => i.max - i.min;

// Une fenêtre ramenée dans son étendue, à sa largeur minimale au moins. Une
// fenêtre plus large que l'étendue devient l'étendue entière ; une fenêtre qui
// déborde d'un côté glisse vers l'intérieur sans changer de largeur.
export function bornerFenetre(f: Intervalle, etendue: Intervalle, largeurMin: number): Intervalle {
  const total = largeur(etendue);
  if (!(total > 0)) return { ...etendue };
  const l = Math.min(total, Math.max(Math.min(largeurMin, total), largeur(f)));
  const min = Math.max(etendue.min, Math.min(etendue.max - l, f.min));
  return { min, max: min + l };
}

// Zoomer d'un `facteur` (< 1 : rapprocher, > 1 : éloigner) autour d'un point
// FOCAL, donné en fraction de la fenêtre (0 = son bord bas, 1 = son bord haut).
// ⚠️ La valeur sous le focal ne bouge pas : on zoome là où l'on regarde, pas
// vers le centre du graphe.
export function zoomerFenetre(f: Intervalle, etendue: Intervalle, facteur: number, focal: number, largeurMin: number): Intervalle {
  const l = largeur(f);
  const valeurFocale = f.min + focal * l;
  const total = largeur(etendue);
  const nouvelle = Math.min(total, Math.max(Math.min(largeurMin, total), l * facteur));
  return bornerFenetre({ min: valeurFocale - focal * nouvelle, max: valeurFocale - focal * nouvelle + nouvelle }, etendue, largeurMin);
}

// Faire glisser la fenêtre d'un décalage donné en FRACTION de sa largeur : un
// geste de toute la largeur du graphe déplace d'une fenêtre entière, quel que
// soit le zoom. Positif = vers les grandes valeurs.
export function deplacerFenetre(f: Intervalle, etendue: Intervalle, fraction: number, largeurMin: number): Intervalle {
  const d = fraction * largeur(f);
  return bornerFenetre({ min: f.min + d, max: f.max + d }, etendue, largeurMin);
}

// La fenêtre montre-t-elle toute l'étendue ? (À une erreur d'arrondi près : un
// aller-retour de zoom ne retombe pas exactement sur les bornes.)
export function fenetreEntiere(f: Intervalle, etendue: Intervalle): boolean {
  const eps = Math.max(1e-9, largeur(etendue) * 1e-6);
  return f.min <= etendue.min + eps && f.max >= etendue.max - eps;
}

// Le facteur d'un cran de molette : `deltaY` en pixels (le mode « lignes » de
// certains navigateurs est converti par l'appelant). Exponentiel, pour qu'un
// cran avant puis un cran arrière reviennent au même zoom ; ~15 % par cran de
// souris (100 px), et un pavé tactile, qui envoie des petits deltas, zoome en
// douceur.
export function facteurMolette(deltaY: number): number {
  return Math.exp(Math.max(-300, Math.min(300, deltaY)) * 0.0015);
}

// Des graduations « rondes » (1, 2, 2,5 ou 5 × 10ⁿ) sur une fenêtre, environ
// `nombre` d'entre elles. Zoomé sur un écart de deux points d'efficience, le pas
// descend sous l'unité ; on garde donc ses décimales (`decimales`), pour que
// l'étiquette ne répète pas « 81 % » sur trois traits.
export function graduations(f: Intervalle, nombre = 5): { valeurs: number[]; decimales: number } {
  const l = largeur(f);
  if (!(l > 0)) return { valeurs: [f.min], decimales: 0 };
  const brut = l / Math.max(1, nombre);
  const puissance = Math.pow(10, Math.floor(Math.log10(brut)));
  const pas = [1, 2, 2.5, 5, 10].map((m) => m * puissance).find((p) => p >= brut) ?? 10 * puissance;
  const decimales = Math.max(0, -Math.floor(Math.log10(pas) + 1e-9) + (pas / puissance === 2.5 ? 1 : 0));
  const valeurs: number[] = [];
  const debut = Math.ceil((f.min - 1e-9 * l) / pas) * pas;
  for (let v = debut; v <= f.max + 1e-9 * l; v += pas) valeurs.push(Number(v.toFixed(decimales + 2)));
  return { valeurs, decimales };
}
