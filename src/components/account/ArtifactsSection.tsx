import { ArtifactDetail } from '../../types';
import type { AccountView } from '../../pages/routes';
import ArtifactsSummary from './ArtifactsSummary';
import ArtifactsList from './ArtifactsList';
import ArtifactsTri from './ArtifactsTri';
import type { ArtefactsUtilises, MonstreJouable } from '../../lib/triArtefacts';

interface Props {
  artifacts: ArtifactDetail[];
  // Tous les monstres du jeu, et ceux du compte : le tri cherche qui peut se servir d'une pièce.
  monsters: readonly MonstreJouable[];
  box: readonly MonstreJouable[];
  // Les artéfacts portés ou d'un preset RTA : le tri ne les propose jamais.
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
  box,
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
      {view === 'tri' && <ArtifactsTri artifacts={artifacts} monsters={monsters} box={box} utilises={utilises} />}
    </div>
  );
}
