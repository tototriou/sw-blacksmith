// Tests de rendu — deux conventions d'icônes (docs/03-developpeur/interface/,
// « Exporter ↑, importer ↓ » ; docs/02-app/compte/, « Filtrer par set »).
//
// ⚠️ L'inversion importer / exporter est revenue plusieurs fois : chaque
// endroit de l'accueil et de la palette qui l'a portée est gardé ici.

import HomePage from '../../src/pages/HomePage';
import SetFilter from '../../src/components/account/SetFilter';
import { runeSetIconFilter } from '../../src/lib/effects';
import { egal, ok, titre } from '../outils';
import { RUNES } from './runes.test';
import { auTelephone, rendre } from './outils-rendu';

// L'icône lucide la plus proche AVANT `texte` dans le HTML (`lucide-upload`…).
function iconeAvant(html: string, texte: string): string | null {
  const fin = html.indexOf(texte);
  if (fin < 0) return null;
  const noms = [...html.slice(0, fin).matchAll(/class="lucide lucide-([a-z0-9-]+)/g)];
  return noms.length ? noms[noms.length - 1][1] : null;
}

export function testRenduIcones() {
  titre('rendu · icônes — exporter ↑, importer ↓ (accueil)');
  const accueil = rendre(<HomePage stats={{ rta: 0, defense: 0, offense: 0, recos: 0 }} onImport={() => {}} />);
  ok(iconeAvant(accueil, 'Importer mon compte') === 'download', '« Importer mon compte » : flèche vers le bas');
  // La zone de dépôt porte la roue des runes du jeu, pas une flèche ; les
  // étapes « Exporte / Dépose » ont quitté l'accueil (accueil vitrine).
  ok(!/lucide-upload/.test(accueil), 'aucun import marqué d’une flèche vers le haut');

  titre('rendu · icônes — symbole d’un set actif dans le filtre');
  const sets = [...new Set(RUNES.map((r) => r.set))];
  ok(sets.length >= 2, 'au moins deux sets dans les runes de test');
  const filtre = () => rendre(<SetFilter runes={RUNES} value={new Set([sets[0]])} onChange={() => {}} />);
  const filtres = (html: string) => [...html.matchAll(/filter:([^;"]+)/g)].map((m) => m[1].trim());
  const repos = runeSetIconFilter(false);
  const accentue = runeSetIconFilter(true);
  const surAplat = runeSetIconFilter(false, true);
  egal([repos, accentue, surAplat], ['var(--filtre-glyphe-set)', 'var(--filtre-glyphe-set-accentue)', 'var(--filtre-glyphe-set-aplat)'], 'la recette du filtre vient du thème : trois jetons');
  const souris = filtres(filtre());
  ok(souris.length === sets.length && souris.filter((f) => f === surAplat).length === 1 && souris.filter((f) => f === repos).length === sets.length - 1,
    'à la souris : l’actif prend le doré de l’aplat de braise, les autres celui du repos');
  const doigt = filtres(auTelephone(filtre));
  ok(doigt.filter((f) => f === accentue).length === 1 && !doigt.includes(surAplat), 'au doigt : l’actif, sur fond doux, prend le doré accentué');
}
