import { createContext, useCallback, useEffect, useState } from 'react';
import { SiegeState, SiegeTeam, SiegeSlot, SortsSpeedTune, GearSet } from '../types';
import { lireTravail, loadLocal, saveLocal, usePersistence } from './usePersistence';
import { actualiserEquipes, cleDesPlaces, listeDeTextes, placesDuDeck, type EquipeImportee } from '../lib/suiviExport';
import { reinsererA } from '../lib/reinsererA';
import { avecPlaces, avecSorts, lireSortsSpeedTune, sortsApresReimport, sortsPourMonstres } from '../lib/sortsSpeedTune';
import { useApiStable } from './useStable';

// Défense et offense de siège = deux listes d'équipes indépendantes.
export type SiegeSide = 'offense' | 'defense';
// L'arène : la défense classique, l'offense (commune aux deux arènes), la
// défense interserveur, et la défense et l'offense de l'arène dimensionnelle —
// des équipes de 4.
export type CoteArene = 'defense' | 'offense' | 'interserveur' | 'dimension-defense' | 'dimension-offense';

// Le côté joué : l'offense, ou une défense.
export const estOffenseArene = (cote: CoteArene) => cote === 'offense' || cote === 'dimension-offense';
// Un côté de l'arène dimensionnelle : sa box à part, sans artéfacts lus.
export const estDimension = (cote: CoteArene) => cote === 'dimension-defense' || cote === 'dimension-offense';

const OLD_STORAGE_KEY = 'swblacksmith-siege-v1'; // ancienne clé unique (→ migrée vers défense)
const storageKey = (side: SiegeSide) => `swblacksmith-siege-${side}-v1`;
export const cleArene = (cote: CoteArene) => `swblacksmith-arene-${cote}-v1`;

// Les équipes d'arène de chaque côté, telles que l'app les tient.
export interface EquipesArene {
  defense: SiegeTeam[];
  offense: SiegeTeam[];
  interserveur: SiegeTeam[];
  // La défense et l'offense de l'arène dimensionnelle, sur sa propre box.
  'dimension-defense': SiegeTeam[];
  'dimension-offense': SiegeTeam[];
}
export const AUCUNE_EQUIPE_ARENE: EquipesArene = {
  defense: [],
  offense: [],
  interserveur: [],
  'dimension-defense': [],
  'dimension-offense': [],
};
// ⚠️ **Un contexte, pas une prop** : le speed tuning s'ouvre depuis huit
// endroits (page Outils, Optimizer, siège, arène, palette…), qui se passent les
// équipes de siège de main en main. Les équipes d'arène n'ont pas à refaire ce
// chemin : l'App les fournit, l'outil les lit. Sans fournisseur (un test), aucune.
export const EquipesAreneContext = createContext<EquipesArene>(AUCUNE_EQUIPE_ARENE);

// Les places d'une équipe : 3 au siège, 4 en arène.
const PLACES_SIEGE = 3;
export const PLACES_ARENE = 4;
const places = (n: number) => Array.from({ length: n }, (_, i) => i);

function newId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `t_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

function emptySlot(): SiegeSlot {
  return { monsterId: null, runeSpeed: null, tick: 0, sets: [] };
}

function newTeam(n: number): SiegeTeam {
  return { id: newId(), slots: places(n).map(() => emptySlot()), lead: 0, tickAlertDismissed: false };
}

// `ancienne` : une clé dont l'état est repris si `cle` est vide (migration).
function load(cle: string, n: number, ancienne?: string): SiegeState {
  try {
    let raw = lireTravail(cle);
    if (raw === null && ancienne) raw = loadLocal(ancienne);
    if (!raw) return { teams: [] };
    const parsed = JSON.parse(raw) as Partial<SiegeState>;
    if (!Array.isArray(parsed.teams)) return { teams: [] };
    const teams: SiegeTeam[] = parsed.teams.map((t) => {
      // Migration : ancien tick d'équipe → tick par défaut de chaque slot.
      const legacyTick = typeof (t as { tick?: number })?.tick === 'number' ? (t as { tick?: number }).tick! : 0;
      const slots: SiegeSlot[] = places(n).map((i) => {
        const s = t?.slots?.[i];
        return {
          monsterId: s && typeof s.monsterId === 'string' ? s.monsterId : null,
          runeSpeed: s && typeof s.runeSpeed === 'number' ? s.runeSpeed : null,
          tick: s && typeof s.tick === 'number' ? s.tick : legacyTick,
          ...(s && s.buffVit === true ? { buffVit: true } : {}),
          sets: s && Array.isArray(s.sets) ? s.sets.filter((x): x is string => typeof x === 'string') : [],
          gear: s && (s as { gear?: unknown }).gear && typeof (s as { gear?: unknown }).gear === 'object' ? ((s as { gear?: GearSet }).gear) : undefined,
          ...(s && Number.isInteger(s.unitId) && s.unitId! > 0 ? { unitId: s.unitId } : {}),
          ...(s && s.gearPartage && typeof s.gearPartage === 'object' ? { gearPartage: s.gearPartage } : {}),
        };
      });
      const equipe: SiegeTeam = {
        id: typeof t?.id === 'string' ? t.id : newId(),
        slots,
        lead: typeof t?.lead === 'number' ? t.lead : 0,
        tickAlertDismissed: (t as { tickAlertDismissed?: boolean })?.tickAlertDismissed === true,
      };
      return avecSorts(equipe, sortsPourMonstres(lireSortsSpeedTune(t?.sortsSpeedTune), slots.map((sl) => sl.monsterId)));
    });
    return { teams, ...(listeDeTextes(parsed.importes) ? { importes: parsed.importes } : {}) };
  } catch {
    return { teams: [] };
  }
}


export interface UseSiegeState {
  state: SiegeState;
  addTeam: () => void;
  removeTeam: (teamId: string) => void;
  // « Annuler » une suppression : remet l'équipe à sa place.
  restaurerEquipe: (team: SiegeTeam, index: number) => void;
  setSlotMonster: (teamId: string, idx: number, monsterId: string) => void;
  clearSlot: (teamId: string, idx: number) => void;
  setSlotRune: (teamId: string, idx: number, value: number | null) => void;
  setLead: (teamId: string, lead: number) => void;
  setSlotTick: (teamId: string, idx: number, tick: number) => void;
  setSlotBuffVit: (teamId: string, idx: number, actif: boolean) => void;
  dismissTickAlert: (teamId: string, dismissed: boolean) => void;
  // Les sorts et les cibles choisis dans « Voir le speed tune ».
  setSortsSpeedTune: (teamId: string, sorts: SortsSpeedTune | undefined) => void;
  swapSlots: (teamId: string, from: number, to: number) => void;
  // Remplace toujours les équipes existantes (voir l'implémentation).
  importTeams: (
    teams: { slots: { monsterId: string | null; runeSpeed: number | null; sets?: string[]; tick?: number; gear?: GearSet }[] }[]
  ) => void;
  // Un nouvel export du compte suivi : les runes et les decks du jeu, le travail gardé
  // (lib/suiviExport.ts). Sans aucun deck, rien ne change.
  actualiserTeams: (teams: readonly EquipeImportee[]) => void;
  // AJOUTE des équipes à la fin, sans toucher aux existantes — l'import d'un
  // fichier d'équipes (voir lib/siegeShare).
  appendTeams: (
    teams: {
      slots: { monsterId: string | null; runeSpeed: number | null; sets?: string[]; tick?: number; buffVit?: boolean; gearPartage?: GearSet }[];
    }[]
  ) => void;
  clearAll: () => void;
}

// Les équipes d'un côté du siège (3 places). Migration : l'ancien état unique
// devient la DÉFENSE.
export function useSiegeState(side: SiegeSide): UseSiegeState {
  return useEquipes(storageKey(side), PLACES_SIEGE, side === 'defense' ? OLD_STORAGE_KEY : undefined);
}

// Les équipes d'un côté de l'arène (4 places).
export function useEquipesArene(cote: CoteArene): UseSiegeState {
  return useEquipes(cleArene(cote), PLACES_ARENE);
}

// Une liste d'équipes de `n` places, enregistrée sous `cle`.
function useEquipes(cle: string, n: number, ancienne?: string): UseSiegeState {
  const [state, setState] = useState<SiegeState>(() => load(cle, n, ancienne));

  const persist = usePersistence();
  useEffect(() => {
    saveLocal(cle, JSON.stringify(state));
  }, [state, cle, persist]);

  // Applique une modification à une équipe donnée.
  const updateTeam = useCallback((teamId: string, fn: (t: SiegeTeam) => SiegeTeam) => {
    setState((s) => ({
      ...s,
      teams: s.teams.map((t) => (t.id === teamId ? fn(t) : t)),
    }));
  }, []);

  const updateSlot = useCallback(
    (teamId: string, idx: number, fn: (sl: SiegeSlot) => SiegeSlot) => {
      updateTeam(teamId, (t) => ({
        ...avecPlaces(t, t.slots.map((sl, i) => (i === idx ? fn(sl) : sl))),
        // Toute modif d'un slot réactive l'alerte (nouveau contexte à re-vérifier).
        tickAlertDismissed: false,
      }));
    },
    [updateTeam]
  );

  const addTeam = useCallback(() => setState((s) => ({ ...s, teams: [...s.teams, newTeam(n)] })), [n]);

  const removeTeam = useCallback(
    (teamId: string) => setState((s) => ({ ...s, teams: s.teams.filter((t) => t.id !== teamId) })),
    []
  );

  // « Annuler » une suppression :
  // l'équipe revient TELLE QUELLE à sa place d'avant — pas au bout de la liste.
  // Sans effet si elle est déjà là.
  const restaurerEquipe = useCallback(
    (team: SiegeTeam, index: number) =>
      setState((s) => (s.teams.some((t) => t.id === team.id) ? s : { ...s, teams: reinsererA(s.teams, team, index) })),
    []
  );

  // ⚠️ L'équipement REÇU part avec le monstre qu'il décrivait : laissé là, les
  // runes de l'auteur s'afficheraient sous un autre monstre. L'exemplaire du
  // jeu part de même : il désignait l'ancien monstre ; et le buff de vitesse aussi.
  const setSlotMonster = useCallback(
    (teamId: string, idx: number, monsterId: string) =>
      updateSlot(teamId, idx, (sl) => {
        const { gearPartage: _recu, unitId: _exemplaire, buffVit: _buff, ...reste } = sl;
        return { ...reste, monsterId };
      }),
    [updateSlot]
  );

  const clearSlot = useCallback(
    (teamId: string, idx: number) => updateSlot(teamId, idx, () => emptySlot()),
    [updateSlot]
  );

  const setSlotRune = useCallback(
    (teamId: string, idx: number, value: number | null) =>
      updateSlot(teamId, idx, (sl) => ({ ...sl, runeSpeed: value })),
    [updateSlot]
  );

  const setLead = useCallback(
    (teamId: string, lead: number) => updateTeam(teamId, (t) => ({ ...t, lead })),
    [updateTeam]
  );

  const setSlotTick = useCallback(
    (teamId: string, idx: number, tick: number) =>
      updateSlot(teamId, idx, (sl) => ({ ...sl, tick })),
    [updateSlot]
  );

  const setSlotBuffVit = useCallback(
    (teamId: string, idx: number, actif: boolean) =>
      updateSlot(teamId, idx, ({ buffVit: _avant, ...sl }) => (actif ? { ...sl, buffVit: true } : sl)),
    [updateSlot]
  );

  const swapSlots = useCallback(
    (teamId: string, from: number, to: number) =>
      updateTeam(teamId, (t) => {
        if (from === to) return t;
        const slots = [...t.slots];
        [slots[from], slots[to]] = [slots[to], slots[from]];
        return { ...t, tickAlertDismissed: false, slots };
      }),
    [updateTeam]
  );

  // Masque (ou réaffiche) l'aura d'alerte de vitesse d'une équipe.
  const dismissTickAlert = useCallback(
    (teamId: string, dismissed: boolean) =>
      updateTeam(teamId, (t) => ({ ...t, tickAlertDismissed: dismissed })),
    [updateTeam]
  );

  // ⚠️ L'alerte revient avec eux : la validation à la main portait sur le verdict
  // d'avant ces choix, et la carte en a maintenant un autre.
  const setSortsSpeedTune = useCallback(
    (teamId: string, sorts: SortsSpeedTune | undefined) =>
      updateTeam(teamId, (t) => ({
        ...avecSorts(t, sortsPourMonstres(sorts, t.slots.map((sl) => sl.monsterId))),
        tickAlertDismissed: false,
      })),
    [updateTeam]
  );

  // Import de decks (depuis un export de compte) : chaque deck devient une
  // équipe de `n` slots (slot 0 = leader).
  //
  // ⚠️ REMPLACE toujours les équipes existantes. Une variante « ajouter à la
  // suite » a existé : elle DÉDOUBLAIT tout le siège quand l'utilisateur croyait
  // annuler l'import. Un export de compte est un instantané du jeu, on ne le
  // cumule pas avec le précédent.
  const importTeams = useCallback(
    (
      teams: { slots: { monsterId: string | null; runeSpeed: number | null; sets?: string[]; tick?: number; gear?: GearSet; unitId?: number }[] }[]
    ) => {
      setState((s) => {
        const places = teams.map((t) => placesDuDeck(t, n));
        // Une équipe qui a gardé ses monstres garde ses sorts et ses cibles.
        const sorts = sortsApresReimport(s.teams, places);
        const built: SiegeTeam[] = places.map((slots, i) => {
          // ⚠️⚠️ **L'IDENTITÉ D'UNE ÉQUIPE SURVIT AU RÉIMPORT.** Elle était
          // régénérée à chaque fois (`newId()`), alors que les listes de travail
          // de l'Optimizer désignent un monstre par `{ teamId, slotIndex }` :
          // plus aucun sélecteur ne résolvait après un import, et la
          // revérification supprimait DÉFINITIVEMENT tous les membres et builds
          // validés venus du siège — sur le geste même qu'elle est censée
          // servir. Ce n'était pas « mon compte a changé », c'était l'identifiant
          // qui avait changé sous eux.
          //
          // ⚠️ **L'identité, c'est la POSITION** : un export de compte remplace
          // le siège en bloc, et la Nᵉ équipe reste la Nᵉ. Ce qui a vraiment
          // bougé (un monstre retiré du deck) est justement ce que
          // `revalidateMembers` va voir, sur des sélecteurs qui résolvent encore.
          return { id: s.teams[i]?.id ?? newId(), slots, lead: 0, tickAlertDismissed: false };
        }).map((equipe, i) => avecSorts(equipe, sorts[i]));
        return { teams: built, importes: built.map(cleDesPlaces) };
      });
    },
    [n]
  );

  const actualiserTeams = useCallback(
    (teams: readonly EquipeImportee[]) => setState((s) => actualiserEquipes(s, teams, n, newId)),
    [n]
  );

  const clearAll = useCallback(() => setState({ teams: [] }), []);

  // ⚠️ **AJOUTE, ne remplace pas** — l'inverse d'`importTeams`. Un fichier
  // d'équipes reçu s'ajoute à ce qu'on a ; « Tout effacer » existe pour qui
  // veut repartir de zéro. Les équipes ajoutées sont NOUVELLES : identité
  // neuve (aucune liste de travail ne les désigne encore), alerte de tick
  // active. Les existantes gardent tout, validation de tick comprise.
  // L'équipement reçu (`gearPartage`) suit le slot ; il n'entre jamais dans
  // `gear` (voir SiegeSlot).
  const appendTeams = useCallback(
    (
      teams: {
        slots: { monsterId: string | null; runeSpeed: number | null; sets?: string[]; tick?: number; buffVit?: boolean; gearPartage?: GearSet }[];
      }[]
    ) => {
      setState((s) => ({
        ...s,
        teams: [
          ...s.teams,
          ...teams.map((t) => ({
            id: newId(),
            slots: places(n).map((i) => {
              const sl = t.slots[i];
              return {
                monsterId: sl && typeof sl.monsterId === 'string' ? sl.monsterId : null,
                runeSpeed: sl && typeof sl.runeSpeed === 'number' ? sl.runeSpeed : null,
                tick: sl && typeof sl.tick === 'number' ? sl.tick : 0,
                sets: sl && Array.isArray(sl.sets) ? sl.sets : [],
                ...(sl && sl.buffVit === true ? { buffVit: true } : {}),
                ...(sl && sl.gearPartage && typeof sl.gearPartage === 'object' ? { gearPartage: sl.gearPartage } : {}),
              };
            }),
            lead: 0,
            tickAlertDismissed: false,
          })),
        ],
      }));
    },
    [n]
  );

  return useApiStable({
    state,
    appendTeams,
    addTeam,
    removeTeam,
    restaurerEquipe,
    setSlotMonster,
    clearSlot,
    setSlotRune,
    setLead,
    setSlotTick,
    setSlotBuffVit,
    dismissTickAlert,
    setSortsSpeedTune,
    swapSlots,
    importTeams,
    actualiserTeams,
    clearAll,
  });
}
