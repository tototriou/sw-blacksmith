import { lazy, Suspense, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { Wrench } from 'lucide-react';
import { ArtifactDetail, RelicDetail, RuneDetail, Monster, RtaEntry, SiegeTeam, Reco } from '../types';
import { BoxItem } from '../lib/applyAccount';
import { LoadState } from '../hooks/useMonsters';
import { OptimizerState } from '../hooks/useOptimizerState';
import { UseOptimizerLists } from '../hooks/useOptimizerLists';
import type { EquipeOptimizer } from '../lib/optimizerMemberStorage';
import type { ToolSub } from './routes';
import OptimizerSection from '../components/outils/OptimizerSection';
import SpeedTuningSection from '../components/outils/SpeedTuningSection';
import { estAdresseGabarits } from '../lib/optimizerGabarits';
import { useTraduction } from '../hooks/useLangue';

// La vue des gabarits de l'Optimizer (docs/03-developpeur/vue-des-gabarits.md),
// en DÉVELOPPEMENT seulement : `import.meta.env.DEV` est remplacé à la
// construction, et en production la branche et son import dynamique
// disparaissent.
const VueGabarits = import.meta.env.DEV ? lazy(() => import('../components/outils/optimizer/gabarits/VueGabarits')) : null;

interface Props {
  recommandations?: Reco[];
  sub: ToolSub;
  box: BoxItem[];
  runes: RuneDetail[];
  // Inventaire COMPLET d'artéfacts — l'Optimizer y cherche la meilleure paire
  // pour un build, il ne se contente plus de ceux que le monstre porte.
  artifacts: ArtifactDetail[];
  // Inventaire COMPLET de reliques — même
  // rôle qu'`artifacts` ci-dessus pour la dimension relique de la recherche.
  relics: RelicDetail[];
  // Occupation par `rid` (nombre d'exemplaires du compte qui la portent),
  // affichée `n / 150` dans le détail d'une relique — jamais bloquante.
  relicUsageById: Record<number, number>;
  loadState: LoadState;
  hydrating?: boolean;
  // L'objet entier reste dans App : critères et cran des artéfacts survivent
  // au démontage de cette page pendant la navigation.
  optimizer: OptimizerState;
  onImporterEquipe: OptimizerState['importerEquipe'];
  onExporterEquipe?: OptimizerState['importerEquipe'];
  // Les sources de la fenêtre d'import de l'Optimizer que la page ne lit pas (OptimizerSection).
  importCommun?: ComponentProps<typeof OptimizerSection>['importCommun'];
  allMonsters: Monster[];
  rtaEntries: Record<string, RtaEntry>;
  siegeDefenseTeams: SiegeTeam[];
  siegeOffenseTeams: SiegeTeam[];
  lists: UseOptimizerLists;
  // Nom du joueur dont le compte est chargé (`wizard_info.wizard_name`,
  // persisté dans `StoredAccount`). Simple relais : sert à l'Optimizer pour
  // reconnaître une recette venue d'un AUTRE compte — voir `importRecipe`.
  accountName: string | null;
  // Panneau « Options » mobile — voir App.tsx (pageAPanneau) et
  // OptimizerSection.tsx. Simple relais : ce shell ne connaît pas son
  // contenu, seul l'outil actif (Optimizer aujourd'hui) le remplit.
  menuOuvert: boolean;
  onFermerMenu: () => void;
  // Ouvre ce même panneau à la demande de l'outil — l'ouverture guidée au
  // doigt de l'Optimizer. Simple relais, comme les deux
  // props ci-dessus.
  onOuvrirMenu: () => void;
  onMonstreHorsVue?: (monstre: Monster | null) => void;
  // « Enregistrer dans Mes équipes », sur chaque équipe de l'Optimizer.
  onEnregistrerEquipe?: (equipe: EquipeOptimizer) => void;
}

const adresseEstGabarits = () => estAdresseGabarits(window.location.hash);
function ecouterAdresse(changee: () => void) {
  window.addEventListener('hashchange', changee);
  return () => window.removeEventListener('hashchange', changee);
}

// Shell fin, miroir d'AccountPage.tsx : un seul outil aujourd'hui
// (Optimizer), structuré pour en accueillir d'autres sans retoucher la nav
// ni ce fichier (ajouter une branche = ajouter un outil).
export default function OutilsPage({ recommandations, sub, box, runes, artifacts, relics, relicUsageById, loadState, hydrating, optimizer, onImporterEquipe, onExporterEquipe, importCommun, allMonsters, rtaEntries, siegeDefenseTeams, siegeOffenseTeams, lists, accountName, menuOuvert, onFermerMenu, onOuvrirMenu, onMonstreHorsVue, onEnregistrerEquipe }: Props) {
  // Speed tuning ne dépend PAS d'un compte importé : on ajoute n'importe quel
  // monstre du bestiaire et on saisit sa vitesse de runes à la main. Il passe
  // donc AVANT la garde « aucune donnée de compte » (propre à l'Optimizer).
  const textes = useTraduction();
  const o = textes.optimizer;
  // ⚠️ L'adresse se lit ici, sans `App.tsx` : `parseHash` mène déjà
  // `#/outils/optimizer/gabarits` à l'Optimizer. Écoutée, pas seulement lue :
  // d'une adresse à l'autre aucune prop ne change, et la page est en `memo`.
  const gabarits = useSyncExternalStore(ecouterAdresse, adresseEstGabarits, () => false);
  if (sub === 'speed-tuning') {
    return (
      <SpeedTuningSection
        onImporterEquipe={onExporterEquipe}
        sourcesOptimizer={{ box, rtaEntries, siegeDefenseTeams, siegeOffenseTeams, monsterById: new Map(allMonsters.map(m => [String(m.id), m])) }}
        compteCharge={box.length > 0 || runes.length > 0}
        allMonsters={allMonsters}
        siegeDefenseTeams={siegeDefenseTeams}
        siegeOffenseTeams={siegeOffenseTeams}
      />
    );
  }

  const empty = box.length === 0;

  if (empty && hydrating) {
    return (
      <div className="mt-10 flex flex-col items-center text-center text-ink-dim">
        <Wrench size={34} className="mb-3 opacity-40" />
        <p className="text-sm">{o.page.chargement}</p>
      </div>
    );
  }

  if (empty) {
    return (
      <div className="mt-10 flex flex-col items-center text-center text-ink-dim">
        <Wrench size={34} className="mb-3 opacity-70" />
        <p className="text-base font-semibold text-ink">{o.page.videTitre}</p>
        <p className="mt-1 text-sm max-w-sm">{o.page.videTexte}</p>
        {loadState === 'loading' && <p className="mt-3 text-xs">{textes.commun.chargementMonstres}</p>}
      </div>
    );
  }

  if (VueGabarits && sub === 'optimizer' && gabarits) {
    return (
      <Suspense fallback={null}>
        <VueGabarits ctx={{ optimizer, lists, box, runes, artifacts, relics, allMonsters,
          exclusionData: { box, rtaEntries, siegeDefenseTeams, siegeOffenseTeams, monsterById: new Map(allMonsters.map((m) => [String(m.id), m])) } }} />
      </Suspense>
    );
  }

  return (
    <div>
      {sub === 'optimizer' && (
        <OptimizerSection
          onEnregistrerEquipe={onEnregistrerEquipe}
          recommandations={recommandations}
          box={box}
          runes={runes}
          artifacts={artifacts}
          relics={relics}
          relicUsageById={relicUsageById}
          optimizer={optimizer}
          onImporterEquipe={onImporterEquipe}
          importCommun={importCommun}
          allMonsters={allMonsters}
          rtaEntries={rtaEntries}
          siegeDefenseTeams={siegeDefenseTeams}
          siegeOffenseTeams={siegeOffenseTeams}
          lists={lists}
          accountName={accountName}
          menuOuvert={menuOuvert}
          onFermerMenu={onFermerMenu}
          onOuvrirMenu={onOuvrirMenu}
          onMonstreHorsVue={onMonstreHorsVue}
        />
      )}
    </div>
  );
}
