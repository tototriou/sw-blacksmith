import { ArtifactDetail } from '../../types';
import type { AccountView } from '../../App';
import ArtifactsSummary from './ArtifactsSummary';
import ArtifactsList from './ArtifactsList';
import ArtifactsTri from './ArtifactsTri';
import type { ArtefactsUtilises, MonstreJouable } from '../../lib/triArtefacts';

interface Props {
  artifacts: ArtifactDetail[];
  // Tous les monstres du jeu : le tri pèse un peu ceux qui peuvent porter une pièce.
  monsters: readonly MonstreJouable[];
  // Les artéfacts portés ou d'un preset RTA : le tri ne les met jamais en vente.
  utilises?: ArtefactsUtilises;
  // Vue courante. ⚠️ Elle vient de l'URL et de la barre latérale — la rangée
  // d'onglets qui vivait ici a disparu. Les vues disponibles sont déclarées
  // dans `lib/accountViews.ts`, source unique partagée avec la navigation.
  //
  // ⚠️ Pas de vue « Optimisation » côté artéfacts : il n'existe ni meule ni
  // gemme pour eux, une ligne tombée est définitive. Le levier est le TRI.
  // Voir docs/02-app/compte/.
  vue: AccountView;
  // Panneau d'actions mobile — piloté par le bouton « Options » (voir App.tsx).
  menuOuvert: boolean;
  onFermerMenu: () => void;
}

export default function ArtifactsSection({
  artifacts,
  monsters,
  utilises,
  vue: view,
  menuOuvert,
  onFermerMenu,
}: Props) {
  return (
    <div>
      {view === 'resume' && <ArtifactsSummary artifacts={artifacts} />}
      {view === 'liste' && (
        <ArtifactsList
          artifacts={artifacts}
          menuOuvert={menuOuvert}
          onFermerMenu={onFermerMenu}
        />
      )}
      {view === 'tri' && <ArtifactsTri artifacts={artifacts} monsters={monsters} utilises={utilises} />}
    </div>
  );
}
