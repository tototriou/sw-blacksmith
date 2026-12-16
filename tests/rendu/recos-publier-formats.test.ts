// Rendu au navigateur — « Publier dans… » d'une recommandation de cet appareil
// a deux dessins : un bouton à libellé à la souris sur une fenêtre large, une
// icône du groupe d'actions ailleurs. Le rendu serveur rend les deux ; c'est
// la feuille de l'app qui choisit. On vérifie ici, dans Chromium et avec la
// vraie feuille, qu'EXACTEMENT un des deux est visible à chaque format — dont
// la tablette en paysage, tactile ET plus large que `lg`, qui n'en avait aucun.

import { feuilleApp, lancerChromium } from './optimizer-navigable-banc';
import { rendreCarte } from './recos.test';
import { egal, titre } from '../outils';

const LIBELLE = 'Publier dans…';

const FORMATS = [
  { nom: 'téléphone', largeur: 360, hauteur: 800, tactile: true, libelle: false },
  { nom: 'tablette en portrait', largeur: 834, hauteur: 1194, tactile: true, libelle: false },
  { nom: 'tablette en paysage', largeur: 1194, hauteur: 834, tactile: true, libelle: false },
  { nom: 'fenêtre étroite à la souris', largeur: 900, hauteur: 900, tactile: false, libelle: false },
  { nom: 'ordinateur', largeur: 1400, hauteur: 1000, tactile: false, libelle: true },
];

export async function testRenduRecosPublierDansFormats() {
  titre('rendu · Recommandations — « Publier dans… » visible à chaque format');
  const html = rendreCarte(false, undefined, undefined, null, undefined, { raison: null, onClick: () => {} });
  const feuille = await feuilleApp();
  const navigateur = await lancerChromium();
  try {
    for (const f of FORMATS) {
      const page = await navigateur.newPage({ viewport: { width: f.largeur, height: f.hauteur }, isMobile: f.tactile, hasTouch: f.tactile });
      try {
        await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>${feuille}</style><body>${html}</body>`);
        const visibles = await page.evaluate((libelle) => [...document.querySelectorAll('button')]
          .filter((b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === libelle && b.getBoundingClientRect().width > 0)
          .map((b) => (b.textContent?.trim() === libelle ? 'libelle' : 'icone')), LIBELLE);
        egal(visibles.join(','), f.libelle ? 'libelle' : 'icone', `${f.nom} (${f.largeur} px, ${f.tactile ? 'tactile' : 'souris'}) : un seul « ${LIBELLE} », ${f.libelle ? 'à libellé' : 'en icône'}`);
      } finally { await page.close(); }
    }
  } finally { await navigateur.close(); }
}
