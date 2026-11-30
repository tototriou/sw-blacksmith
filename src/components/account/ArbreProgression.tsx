import { ReactNode, createContext, useContext, useMemo } from 'react';
import { ArtifactDetail, GearSet, RuneDetail } from '../../types';
import type { BoxItem } from '../../lib/applyAccount';
import { CompteMesure, EtatProgression, evaluerProgression, mesurerCompte } from '../../lib/progressionObjectifs';
import { EtatSucces, evaluerSucces } from '../../lib/succesProgression';

// L'arbre de progression et ses succès, mesurés une fois pour toute la section
// Objectifs : la vue Progression les dessine, le Résumé en tire ses cartes de
// branche et le bloc « Pour la progression » de « Où farmer ». Les objectifs
// perso, eux, restent ceux de toutes les autres vues : les deux tournent
// ensemble. Voir docs/02-app/compte/feat-progression.md.
//
// ⚠️ Un contexte posé par `ObjectifsSection` : l'arbre se mesure sur les runes
// ET les artéfacts, les succès aussi sur la box, que les vues ne reçoivent pas
// ensemble. Sans fournisseur (le Réglage, un test d'une vue seule), pas
// d'arbre.
export interface Arbre {
  etat: EtatProgression;
  compte: CompteMesure;
  succes: EtatSucces[];
}

const Contexte = createContext<Arbre | null>(null);

export function FournisseurArbre({
  runes,
  artifacts,
  box,
  children,
}: {
  runes: readonly RuneDetail[];
  artifacts: readonly ArtifactDetail[];
  box: readonly BoxItem[];
  children: ReactNode;
}) {
  const compte = useMemo(() => mesurerCompte(runes, artifacts), [runes, artifacts]);
  const etat = useMemo(() => evaluerProgression(compte), [compte]);
  const succes = useMemo(
    () =>
      evaluerSucces({
        runes: compte.runes,
        artefacts: compte.artefacts,
        equipements: box.flatMap((b) => (b.gear ? [b.gear] : ([] as GearSet[]))),
      }),
    [compte, box]
  );
  const valeur = useMemo(() => ({ etat, compte, succes }), [etat, compte, succes]);
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

export function useArbre(): Arbre | null {
  return useContext(Contexte);
}
