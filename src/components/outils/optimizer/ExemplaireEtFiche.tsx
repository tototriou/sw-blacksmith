import MonsterGear, { type Selected } from '../../MonsterGear';
import { type ReactNode } from 'react';
import { type Monster, type GearSet } from '../../../types';
import { EMPTY_GEAR } from './constantes';
import { useTraduction } from '../../../hooks/useLangue';

export interface ExemplaireEtFicheProps {
  vuesExemplaire: ReactNode;
  validatedBadge: ReactNode;
  selected: { monster: Monster; gear: GearSet; } | null;
  selectionFiche: Selected;
  setSelectionFiche: (s: Selected) => void;
  relicUsageById: Record<number, number>;
  // Mesure moyenne, PV effectifs et dégâts de la fiche (`MesuresDeLaFiche`), en cartes seulement.
  mesuresFiche: ReactNode;
  validateBuildButton: ReactNode;
}

export default function ExemplaireEtFiche({ vuesExemplaire, validatedBadge, selected, selectionFiche, setSelectionFiche, relicUsageById, mesuresFiche, validateBuildButton }: ExemplaireEtFicheProps) {
  const c = useTraduction().optimizer.criteres;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="label mb-1.5">{c.exemplaire}</p>
        {vuesExemplaire}
      </div>
      {/* La fiche sans encadré : « Exemplaire » est une section du panneau
          « Monstre » (docs/02-app/optimizer/ecran/README.md, « Panneaux et
          sections »). Le panneau de statistiques, cliquable, et l'emplacement
          de relique, objet du jeu, gardent leur contour. ⚠️ **Dépliée, à la
          façon des cartes de résultat** (`carte` de `MonsterGear`, décision de
          l'utilisateur) : panneau resserré, relique sous la roue, et le groupe
          réduit à côté du panneau. La boîte prend toute la section : la
          réduction se calcule sur sa largeur, jamais sur celle de la fiche. */}
      <div data-fiche-optimizer className="w-full">
        {validatedBadge}
        <MonsterGear
          gear={selected?.gear ?? EMPTY_GEAR}
          selection={selectionFiche}
          onSelectionChange={setSelectionFiche}
          relicUsageById={relicUsageById}
          carte
        />
        {mesuresFiche}
        {validateBuildButton}
      </div>
    </div>
  );
}
