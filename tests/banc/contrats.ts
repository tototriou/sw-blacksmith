// Contrats du banc sans navigateur : tailles réellement déclarées, sélection
// des écrans et fichiers chargés par les étapes d'import.
import { readFileSync } from 'fs';
import { parseOptimizerRecipe } from '../../src/lib/optimizerRecipe';
import { configurationBureau } from '../../src/lib/optimizerColonnes';
import { egal, ok } from '../outils';
import { ECRANS, preparationPour, taillesPour } from './ecrans';
import { ecransPourFichiers } from './selection';
import { fr } from '../../src/i18n/fr';

export function verifierContratsBanc() {
  const optimizer = ECRANS.find((e) => e.id === 'optimizer')!;
  const tailles = taillesPour(optimizer);
  egal(tailles.length, 17, 'Optimizer : téléphone, six repères de bureau, huit frontières et deux tablettes');
  egal(new Set(tailles.map(t => t.id)).size, tailles.length, 'captures sans collision');
  // Une taille de plus seulement pour une mise en page qui change avec la
  // largeur de l'ordinateur : Mes équipes, les cartes de runes en 3 × 2 puis
  // sur une rangée à droite de la relique ; les recommandations, leurs deux
  // volets (liste et volet, par requêtes de conteneur) à 1 100 et 1 920 px.
  const enPlus: Record<string, string[]> = {
    'compte-equipes': ['bureau-1920', 'bureau-2560'],
    'siege-recommandations': ['bureau-1100', 'bureau-1920'],
  };
  for (const ecran of ECRANS.filter(e => e !== optimizer)) {
    egal(taillesPour(ecran).map(t => t.id), ['telephone', 'ordinateur', ...(enPlus[ecran.id] ?? []), 'tablette-portrait', 'tablette-paysage'], `${ecran.id} garde ses deux tailles, plus les deux tablettes`);
  }
  // Les tablettes, à chaque passe : deux tailles tactiles de plus sur chaque
  // écran, qui suivent les restrictions d'une taille de l'écran au même format.
  for (const ecran of ECRANS) {
    const toutes = taillesPour(ecran);
    const base = toutes.filter(t => !t.id.startsWith('tablette-'));
    egal(toutes.slice(base.length).map(t => t.id), ['tablette-portrait', 'tablette-paysage'], `${ecran.id} : les deux tablettes, en dernier`);
    for (const t of toutes.slice(base.length)) {
      ok(t.tactile, `${ecran.id} / ${t.id} : tactile`);
      ok(base.some(b => b.id === t.comme && b.format === t.format), `${ecran.id} / ${t.id} : suit ${t.comme}, une taille de l'écran au même format`);
    }
  }
  egal(taillesPour(optimizer).find(t => t.id === 'tablette-paysage')?.comme, 'conteneur-752', 'Optimizer : l’iPad en paysage suit le conteneur de 752 px (fenêtre de 1 024)');
  egal(tailles.find(t => t.id === 'conteneur-752')?.largeur, 1024, 'conteneur-752 : fenêtre de 1 024 px, celle de l’iPad en paysage');
  for (const configuration of ['groupe-large', 'groupe', 'quatre-onglets']) {
    ok(tailles.some(t => t.optimizer?.configuration === configuration), `${configuration} exercée`);
  }
  for (const largeur of [752, 753, 1099, 1100, 1101, 1163, 1164, 1165]) {
    ok(tailles.some(t => t.preparation?.some(e => 'largeurOptimizer' in e && e.largeurOptimizer === largeur)), `conteneur ${largeur} visé par mesure`);
  }
  for (const taille of tailles) {
    if (!taille.optimizer) continue;
    const [min, max] = taille.optimizer.conteneur;
    egal(configurationBureau(min).configuration, taille.optimizer.configuration, `${taille.id} : borne inférieure cohérente`);
    egal(configurationBureau(max - 1).configuration, taille.optimizer.configuration, `${taille.id} : borne supérieure cohérente`);
    egal([configurationBureau(min, true).configuration, configurationBureau(max - 1, true).configuration],
      [taille.optimizer.enTableau?.configuration, taille.optimizer.enTableau?.configuration], `${taille.id} : configuration en tableau cohérente`);
    ok(!taille.tactile && taille.format === 'ordinateur', `${taille.id} : pointeur de bureau`);
  }
  for (const st of optimizer.etats) {
    ok((st.tailles ?? []).every((id) => tailles.some((t) => t.id === id)), `${st.id} : restriction à des tailles connues`);
    for (const format of ['telephone', 'ordinateur'] as const) {
      const prep = preparationPour(st, format);
      if (!Array.isArray(prep)) continue;
      for (const etape of prep) {
        // Au téléphone, la liste d'un `Selecteur` est celle du système : un
        // contenu se choisit sur le `<select>`, jamais par un clic dans une liste.
        ok(!('cliquer' in etape && etape.cliquer.role === 'option' && etape.cliquer.nom === 'Arène'),
          `${st.id} (${format}) : Arène choisie sur le <select>, pas cliquée dans une liste ouverte`);
      }
      for (const etape of prep) {
        if (!('importer' in etape)) continue;
        const fichier = `tests/fixtures/${etape.fichier}`;
        const recette = parseOptimizerRecipe(readFileSync(fichier, 'utf8'), fr);
        ok(!!recette.recipe, `${st.id} : recette valide (${recette.error ?? 'acceptée'})`);
        egal(ecransPourFichiers([fichier]).ecrans.map((e) => e.id), ['optimizer'], 'la recette sélectionne l’Optimizer');
        ok(!!etape.confirme, 'import de recette : confirmation explicite exigée');
      }
    }
  }
}
