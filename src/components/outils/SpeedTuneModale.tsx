import { Monster, SiegeTeam, SortsSpeedTune } from '../../types';
import { DeckInitial } from '../../hooks/useSpeedTune';
import type { OuvertureOptimizer } from '../../lib/speedTuneDepuisPlan';
import type { PlanSpeedTune } from '../../lib/planSpeedTune';
import { Modale } from '../../ui/Dialogs';
import SpeedTuningSection, { RegleTicks } from './SpeedTuningSection';
import type { ActionImportOptimizer } from '../../lib/actionImportOptimizer';
import type { ExclusionSourceData } from '../../lib/optimizerExclusion';
import { useTraduction } from '../../hooks/useLangue';

interface Props {
  // Ouverte depuis un deck : l'export vers l'Optimizer.
  onImporterEquipe?: ActionImportOptimizer;
  sourcesOptimizer?: ExclusionSourceData;
  compteCharge?: boolean;
  deck?: DeckInitial;
  // Les sorts et les cibles changés dans l'outil, à garder avec `deck`.
  onMemoriserSorts?: (sorts: SortsSpeedTune | undefined) => void;
  // Ouverte depuis une équipe de l'Optimizer : un état à part et « Appliquer à
  // l'équipe » (feat-speed-tune-depuis-optimizer.md). ⚠️ Exclusif de `deck`.
  appliquer?: { ouverture: OuvertureOptimizer; onAppliquer: (plan: PlanSpeedTune) => void };
  allMonsters: Monster[];
  siegeDefenseTeams: SiegeTeam[];
  siegeOffenseTeams: SiegeTeam[];
  onClose: () => void;
}

// L'outil de speed tuning ouvert PAR-DESSUS le deck d'où l'on vient.
//
// ⚠️ **Une modale, pas un changement de page.** « Voir le speed tune » envoyait
// sur `#/outils/speed-tuning` : il fallait alors déposer l'équipe dans
// `sessionStorage`, la reprendre à l'arrivée, retenir d'où l'on venait et
// ajouter un bouton « retour » — quatre mécanismes pour revenir à un écran qu'on
// n'avait aucune raison de quitter. Ici la page du siège reste là, dessous, avec
// son défilement et ses équipes dépliées : fermer suffit à retrouver sa place.
//
// ⚠️ **Le même composant que la page**, pas une version réduite : c'est tout
// l'outil, avec les mêmes réglages persistants — ce qu'on y change se retrouve
// dans la page d'outil, et l'inverse. Deux vues d'un seul état. Sauf ouverte
// depuis l'Optimizer (`appliquer`) : là, un état à part, que la page ne voit pas.
export default function SpeedTuneModale({
  onImporterEquipe,
  sourcesOptimizer,
  compteCharge,
  deck,
  allMonsters,
  siegeDefenseTeams,
  siegeOffenseTeams,
  appliquer,
  onMemoriserSorts,
  onClose,
}: Props) {
  const st = useTraduction().speedTuning;
  return (
    <Modale
      onClose={onClose}
      labelledBy="speed-tune-modale"
      titre={st.titre}
      sousTitre={<RegleTicks />}
      croix
      // ⚠️ Un tableau de ticks est LARGE (11 colonnes et autant de monstres) :
      // les 400 px du défaut le réduiraient à une bande à faire défiler des deux
      // côtés. On prend l'écran, en gardant la marge du voile.
      largeur="max-w-[min(1400px,95vw)]"
      padding="p-4"
      // ⚠️ **La modale contient un OUTIL entier**, pas un message : chaque pixel
      // pris par les deux bandes est une ligne de tableau en moins sur les
      // 90 % de hauteur d écran. Les bandes se serrent, le corps garde son air.
      bandes="compactes"
      // ⚠️ **Aucun pied.** « Fermer » faisait doublon avec la croix et coûtait
      // une bande entière — ~50 px sur une modale qui prend 90 % de la hauteur,
      // soit deux lignes du tableau de ticks. On ne VALIDE rien ici : on
      // consulte un outil. Même convention que les autres modales de
      // consultation de l'app (fiche d'un monstre, recherche de sub, sauvegarde
      // RTA), où la croix est la seule sortie — et elle reste à sa place
      // habituelle, en haut à droite.
    >
      <SpeedTuningSection
        onImporterEquipe={onImporterEquipe && (produire => {
          const rapport = onImporterEquipe(produire);
          if (rapport.listeCreee) onClose();
          return rapport;
        })}
        sourcesOptimizer={sourcesOptimizer}
        compteCharge={compteCharge}
        allMonsters={allMonsters}
        siegeDefenseTeams={siegeDefenseTeams}
        siegeOffenseTeams={siegeOffenseTeams}
        deckInitial={deck}
        onMemoriserSorts={onMemoriserSorts}
        entete={false}
        appliquer={appliquer}
      />
    </Modale>
  );
}
