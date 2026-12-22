// L'ordre de tour et les ticks de la liste active : leurs kits, l'état de
// chaque membre, et les gestes des cartes.
//
// Spec : docs/02-app/optimizer/feat-ordre-et-tick.md. Le calcul est dans
// `src/lib/ordreEtTick.ts` (règles) et `src/lib/toursOptimizer.ts`.
import { useMemo } from 'react';
import type { ArtifactDetail, RuneDetail } from '../types';
import type { DamageSetup } from '../lib/damage';
import type { ExclusionSourceData } from '../lib/optimizerExclusion';
import type { EquipeOptimizer } from '../lib/optimizerMemberStorage';
import { contenuDuTick, numeroterEquipe, poserRang, poserTick } from '../lib/ordreEtTick';
import { monstresARegler, toursDeLaListe, type ToursListe } from '../lib/toursOptimizer';
import { etatsSwiftDuCombo } from '../lib/speedTuneMembre';
import { useDonneesKit } from './useDonneesKit';
import type { UseOptimizerLists } from './useOptimizerLists';

export interface OrdreEtTick {
  // `null` : aucune liste active.
  tours: ToursListe | null;
  choisirRang: (equipe: EquipeOptimizer, cle: string, rang: number | null) => void;
  // `cles` : l'ordre des rangs 1 à n ; vide, tous les rangs sont retirés.
  numeroter: (equipe: EquipeOptimizer, cles: readonly string[]) => void;
  // `n` nul : le tick est retiré.
  choisirTick: (cles: readonly string[], n: number | null) => void;
}

export function useOrdreEtTick(e: {
  lists: Pick<UseOptimizerLists, 'members' | 'teams' | 'listContents' | 'validated' | 'memories' | 'activeListId' | 'reglerTours'>;
  data: ExclusionSourceData;
  runeById: ReadonlyMap<number, RuneDetail>;
  artifactById: ReadonlyMap<number, ArtifactDetail>;
  cleAffichee: string | null;
  damageSetup: DamageSetup;
  comboSets: readonly string[];
}): OrdreEtTick {
  const { data, runeById, artifactById, cleAffichee, damageSetup } = e;
  const etatsSwift = useMemo(() => etatsSwiftDuCombo(e.comboSets), [e.comboSets]);
  const { members, teams, listContents, validated, memories, activeListId, reglerTours } = e.lists;
  const donnees = useDonneesKit(useMemo(() => (activeListId ? monstresARegler({ listId: activeListId, members, data }) : []), [activeListId, members, data]));
  const tours = useMemo(() => (activeListId ? toursDeLaListe({ listId: activeListId, members, teams, listContents, validated, memories, data,
    runeById, artifactById, donnees, affiche: cleAffichee ? { cle: cleAffichee, damageSetup, etatsSwift } : null }) : null),
  [activeListId, members, teams, listContents, validated, memories, data, runeById, artifactById, donnees, cleAffichee, damageSetup, etatsSwift]);
  return useMemo(() => ({
    tours,
    choisirRang: (equipe, cle, rang) => reglerTours((m) => poserRang(m, equipe, cle, rang)),
    numeroter: (equipe, cles) => reglerTours((m) => numeroterEquipe(m, equipe, cles)),
    choisirTick: (cles, n) => {
      if (!activeListId) return;
      const contenu = contenuDuTick(listContents.get(activeListId));
      reglerTours((m) => poserTick(m, activeListId, cles, n === null ? null : { n, contenu }));
    },
  }), [tours, reglerTours, activeListId, listContents]);
}
