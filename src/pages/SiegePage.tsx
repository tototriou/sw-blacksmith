import { Monster, ElementKey, SiegeTeam as SiegeTeamData } from '../types';
import { LoadState } from '../hooks/useMonsters';
import { SiegeSide, UseSiegeState } from '../hooks/useSiegeState';
import { UseRecoState } from '../hooks/useSiegeRecos';
import { OwnedBuild, OwnedTeam } from '../lib/ownedBuilds';
import SiegeBoard from '../components/siege/SiegeBoard';
import RecoBoard from '../components/siege/RecoBoard';
import SiegeStatistiques from '../components/siege/SiegeStatistiques';
import { CustomLead } from '../hooks/useCustomMonsters';
import type { ActionImportOptimizer } from '../lib/actionImportOptimizer';
import type { ExclusionSourceData } from '../lib/optimizerExclusion';
import type { EquipeEnregistree } from '../lib/equipesEnregistrees';

// Onglet de siège : les deux côtés jouables, les recommandations partagées et
// les statistiques des sièges joués.
export type SiegeTab = 'defense' | 'offense' | 'recos' | 'stats';

interface Props {
  onImporterEquipe: ActionImportOptimizer;
  sourcesOptimizer: ExclusionSourceData;
  compteCharge: boolean;
  // Le nom de l'invocateur du compte importé : « moi » dans les sièges lus sur Discord.
  // Les bancs d'affichage des autres onglets ne le donnent pas : personne.
  nomCompte?: string | null;
  tab: SiegeTab;
  siege: UseSiegeState;
  offense: UseSiegeState; // toujours l'offense, quel que soit l'onglet actif
  recos: UseRecoState;
  builds: OwnedBuild[];
  copies6: Map<number, number>;
  teams: OwnedTeam[];
  monsters: Monster[];
  // Relayées jusqu'au board : l'outil de speed tuning ouvert depuis une équipe
  // propose les decks des DEUX camps.
  siegeDefenseTeams: SiegeTeamData[];
  siegeOffenseTeams: SiegeTeamData[];
  // Les équipes de « Mes équipes » : un counter peut partir de l'une d'elles.
  equipesEnregistrees: EquipeEnregistree[];
  loadState: LoadState;
  onCreateMonster: (name: string, element: ElementKey, speed: number, lead?: CustomLead | null) => Monster;
  customMonsters: Monster[];
  onDeleteMonster: (id: string) => void;
  // Panneau d'actions mobile — piloté par le bouton « Options » (voir App.tsx).
  menuOuvert: boolean;
  onFermerMenu: () => void;
}


// ⚠️ `copies6` et `equipesEnregistrees` sont extraits explicitement : laissés
// dans `...boardProps`, ils partaient dans `SiegeBoard`, qui ne les connaît pas.
export default function SiegePage({
  tab,
  siege,
  offense,
  recos,
  builds,
  teams,
  copies6,
  equipesEnregistrees,
  menuOuvert,
  onFermerMenu,
  nomCompte,
  ...boardProps
}: Props) {
  return (
    <div>
      {/* ⚠️ **Plus de sous-onglets ICI.** Défense / Offense / Recommandations
          étaient une rangée posée en haut de la page sous `lg`, invisible tant
          qu'on n'était pas déjà dessus. Elles sont passées dans le panneau
          qu'ouvre l'onglet « Siège » de la barre du bas (voir MobileNavSheet) :
          sous le pouce, et alimentées par les mêmes sections que la barre
          latérale. Le titre de la barre du haut dit la vue courante. */}

      {tab === 'stats' ? (
        <SiegeStatistiques monsters={boardProps.monsters} recos={recos} nomCompte={nomCompte} />
      ) : tab === 'recos' ? (
        <RecoBoard
          onImporterEquipe={boardProps.onImporterEquipe}
          sourcesOptimizer={boardProps.sourcesOptimizer}
          compteCharge={boardProps.compteCharge}
          recos={recos}
          monsters={boardProps.monsters}
          builds={builds}
          teams={teams}
          copies6={copies6}
          offense={offense}
          equipesEnregistrees={equipesEnregistrees}
          menuOuvert={menuOuvert}
          onFermerMenu={onFermerMenu}
        />
      ) : (
        // key={tab} pour réinitialiser l'état du board au changement de côté
        <SiegeBoard
          key={tab}
          side={tab as SiegeSide}
          siege={siege}
          menuOuvert={menuOuvert}
          onFermerMenu={onFermerMenu}
          {...boardProps}
        />
      )}
    </div>
  );
}
