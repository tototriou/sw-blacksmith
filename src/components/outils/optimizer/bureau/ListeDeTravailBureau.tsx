import { type ReactNode } from 'react';
import MonstresDeLaListe, { type MonstresDeLaListeProps } from '../MonstresDeLaListe';
import { useTraduction } from '../../../../hooks/useLangue';

// La place de « Monstre » (docs/02-app/optimizer/ecran/README.md,
// « Mise en page d'ensemble ») : son panneau en prend 384 (366 de contenu,
// sa barre de défilement comprise dedans), le reste va à l'écart avec la
// colonne suivante (`RETRAIT_PANNEAU`, src/lib/optimizerColonnes.ts).
export const LARGEUR_MONSTRE = 392;

export interface ListeDeTravailBureauProps {
  // « Liste active » ▾ et, dessous, « Rechercher un monstre… » ; à leur
  // droite, sur leurs deux rangées, « Importer une équipe ou un monstre avec
  // ses runes » : `SelecteurListes` (`sousLaListe`, `action`),
  // `MonsterSourcePicker` en mode bestiaire et `OptimizerImportButton`.
  listes: ReactNode;
  liste: MonstresDeLaListeProps;
}

// La liste de travail de « Monstre », au bureau : la recherche du monstre,
// sans titre devant, à la largeur du sélecteur de listes (décision de
// l'utilisateur : le monstre actif n'est plus affiché à côté, ni ailleurs ;
// la carte du membre choisi et l'exemplaire le disent). Les membres prennent au
// plus la hauteur que « Monstre » leur laisse (`HauteurListeContext`, mesurée
// par `PageBureau`), puis défilent. Le téléphone garde « Monstre & équipement ».
export default function ListeDeTravailBureau({ listes, liste }: ListeDeTravailBureauProps) {
  return (
    <section aria-label={useTraduction().optimizer.criteres.listeDeTravail}>
      {listes}
      <div className="mt-2">
        <MonstresDeLaListe {...liste} bureau />
      </div>
    </section>
  );
}
