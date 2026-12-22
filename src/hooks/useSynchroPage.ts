import { createContext, useContext, useState } from 'react';
import { directVisible } from '../components/InterrupteurDirect';
import type { PageRattrapable } from '../lib/applyAccount';
import { useNotifier } from '../ui';
import { useDirectSwex } from './useCompteDirect';
import { useTraduction } from './useLangue';

// « Synchroniser » une page d'équipes — application de bureau, « Direct »
// coupé : la page, et elle seule, reprend ce que la partie a changé (le fichier
// live du plugin SWEX), son travail gardé (leads, ticks, sections). Pour
// reprendre une défense rerunée en jeu sans toucher une autre page où l'on
// travaille. « Direct » activé, la page suit déjà : le bouton est désactivé.
//
// ⚠️ **Toujours affiché, désactivé avec sa raison** dès que l'interrupteur
// « Direct » l'est (directVisible) ; absent sur le site et sans plugin, comme
// lui.

// Fourni par App.tsx : synchronise une page ; `false` sans fichier live lisible.
export type SynchroniserPage = (page: PageRattrapable) => Promise<boolean>;
export const SynchroPagesContext = createContext<SynchroniserPage | null>(null);

export interface ActionSynchro {
  libelle: string;
  title: string;
  disabled: boolean;
  onClick: () => void;
}

// L'action, prête pour un `Bouton` ou une entrée de `BarreActions` ; `null`
// quand le bouton n'a pas lieu d'être (site, sans plugin, page non suivie).
export function useSynchroPage(page: PageRattrapable | null): ActionSynchro | null {
  const direct = useDirectSwex();
  const synchroniser = useContext(SynchroPagesContext);
  const notifier = useNotifier();
  const t = useTraduction().synchro;
  const [enCours, setEnCours] = useState(false);
  const etat = direct?.etat ?? null;
  if (!page || !synchroniser || !directVisible(etat)) return null;
  const raison = etat.actif ? t.dejaEnDirect : !etat.disponible ? t.sansSession : null;
  return {
    libelle: t.libelle,
    title: raison ?? t.aide,
    disabled: raison !== null || enCours,
    onClick: () => {
      setEnCours(true);
      void synchroniser(page)
        .then((ok) => notifier({ message: ok ? t.fait : t.echec }))
        .finally(() => setEnCours(false));
    },
  };
}
