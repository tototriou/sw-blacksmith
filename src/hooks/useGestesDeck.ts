// Les gestes d'édition d'UN deck recommandé : consignes, monstres, sets, stats, artéfacts,
// ordre de tour, défenses visées. Les mêmes sur une recommandation (useSiegeRecos.ts) et
// sur un deck de la fenêtre de fusion (DialoguesDiscord.tsx) : seul `updateDeck` change.

import { useCallback } from 'react';
import { ArtifactKind, MAX_ARTIFACT_SUBS, RecoDeck, RecoSlot, RecoStatKey, RUNE_SETS, emptyRecoArtifacts, emptyRecoCounter } from '../types';
import { artifactSubKinds, canAddSet, isArtifactSub } from '../lib/effects';
import { fiabiliteValide } from '../lib/recoDefenses';
import { poserTour } from '../lib/recoOrdre';
import { avecRunage, runageContre } from '../lib/recoRunage';

const SET_KEYS = new Set(RUNE_SETS.map((s) => s.key));

export interface GestesDeck {
  setDeckMeta: (id: string, deck: number, patch: Partial<Pick<RecoDeck, 'name' | 'note'>>) => void;
  // Défenses adverses visées par un deck (« fort contre ») — informatif.
  addCounter: (id: string, deck: number) => void;
  removeCounter: (id: string, deck: number, ci: number) => void;
  setCounterMonster: (
    id: string,
    deck: number,
    ci: number,
    idx: number,
    com2usId: number | null,
    name: string
  ) => void;
  setCounterNote: (id: string, deck: number, ci: number, note: string) => void;
  // `null` : la fiabilité redevient « non notée ».
  setCounterFiabilite: (id: string, deck: number, ci: number, fiabilite: number | null) => void;
  setSlotMonster: (id: string, deck: number, idx: number, com2usId: number | null, name: string) => void;
  setSlotStat: (id: string, deck: number, idx: number, stat: RecoStatKey, value: number | null) => void;
  // `null` : plus de rang dans l'ordre de tour.
  setSlotTour: (id: string, deck: number, idx: number, tour: number | null) => void;
  addSlotArtifact: (id: string, deck: number, idx: number, kind: ArtifactKind, code: number) => void;
  removeSlotArtifact: (id: string, deck: number, idx: number, kind: ArtifactKind, code: number) => void;
  addSlotSet: (id: string, deck: number, idx: number, option: number, setKey: string) => void;
  removeSlotSet: (id: string, deck: number, idx: number, option: number, position: number) => void;
  addSetOption: (id: string, deck: number, idx: number) => void;
  removeSetOption: (id: string, deck: number, idx: number, option: number) => void;
  swapSlots: (id: string, deck: number, from: number, to: number) => void;
  // Le geste brut sur un deck : de quoi construire les mêmes gestes sur le runage
  // d'une défense visée (DetailDeck, `useGestesRunage`).
  modifierDeck: (id: string, deck: number, fn: (d: RecoDeck) => RecoDeck) => void;
}

// `updateDeck` : stable.
export function useGestesDeck(updateDeck: (id: string, deck: number, fn: (d: RecoDeck) => RecoDeck) => void): GestesDeck {
  const updateSlot = useCallback(
    (id: string, deck: number, idx: number, fn: (sl: RecoSlot) => RecoSlot) =>
      updateDeck(id, deck, (d) => ({
        ...d,
        slots: d.slots.map((sl, i) => (i === idx ? fn(sl) : sl)),
      })),
    [updateDeck]
  );

  const setDeckMeta = useCallback(
    (id: string, deck: number, patch: Partial<Pick<RecoDeck, 'name' | 'note'>>) =>
      updateDeck(id, deck, (d) => ({ ...d, ...patch })),
    [updateDeck]
  );

  /* ---- Défenses adverses visées par un deck (« fort contre ») ----------- */

  const addCounter = useCallback(
    (id: string, deck: number) =>
      updateDeck(id, deck, (d) => ({ ...d, counters: [...d.counters, emptyRecoCounter()] })),
    [updateDeck]
  );

  // ⚠️ Retirée pour de bon, sans repli sur une défense vide : contrairement aux
  // decks (dont une reco garde toujours au moins un), zéro défense visée est un
  // état parfaitement normal — c'est même le cas de la plupart des decks.
  const removeCounter = useCallback(
    (id: string, deck: number, ci: number) =>
      updateDeck(id, deck, (d) => ({ ...d, counters: d.counters.filter((_, i) => i !== ci) })),
    [updateDeck]
  );

  const setCounterMonster = useCallback(
    (id: string, deck: number, ci: number, idx: number, com2usId: number | null, name: string) =>
      updateDeck(id, deck, (d) => ({
        ...d,
        counters: d.counters.map((c, i) =>
          i !== ci
            ? c
            : { ...c, monsters: c.monsters.map((m, j) => (j === idx ? { com2usId, name } : m)) }
        ),
      })),
    [updateDeck]
  );

  const setCounterNote = useCallback(
    (id: string, deck: number, ci: number, note: string) =>
      updateDeck(id, deck, (d) => ({
        ...d,
        counters: d.counters.map((c, i) => (i === ci ? { ...c, note } : c)),
      })),
    [updateDeck]
  );

  const setCounterFiabilite = useCallback(
    (id: string, deck: number, ci: number, fiabilite: number | null) =>
      updateDeck(id, deck, (d) => ({
        ...d,
        counters: d.counters.map((c, i) => {
          if (i !== ci) return c;
          const { fiabilite: _avant, ...reste } = c;
          const note = fiabiliteValide(fiabilite);
          return note !== undefined ? { ...reste, fiabilite: note } : reste;
        }),
      })),
    [updateDeck]
  );

  // Changer de monstre remet stats, sets ET artéfacts à zéro : ils n'avaient de
  // sens que pour le monstre auquel ils étaient destinés — et un artéfact
  // d'attribut suit l'élément du monstre, donc encore moins transposable.
  const setSlotMonster = useCallback(
    (id: string, deck: number, idx: number, com2usId: number | null, name: string) =>
      updateSlot(id, deck, idx, () => ({
        com2usId,
        name,
        stats: {},
        setOptions: [[]],
        artifacts: emptyRecoArtifacts(),
      })),
    [updateSlot]
  );

  const setSlotTour = useCallback(
    (id: string, deck: number, idx: number, tour: number | null) =>
      updateDeck(id, deck, (d) => ({ ...d, slots: poserTour(d.slots, idx, tour) })),
    [updateDeck]
  );

  // Ajoute une propriété exigée sur un artéfact. Refusée si la propriété
  // n'existe pas sur cette sorte d'artéfact, si elle y figure déjà, ou si les 4
  // emplacements sont pris — la liste déroulante ne devrait pas le permettre,
  // mais l'état ne dépend pas de l'écran qui l'édite.
  const addSlotArtifact = useCallback(
    (id: string, deck: number, idx: number, kind: ArtifactKind, code: number) =>
      updateSlot(id, deck, idx, (sl) => {
        const actuels = sl.artifacts[kind] ?? [];
        if (
          !isArtifactSub(code) ||
          !artifactSubKinds(code).includes(kind) ||
          actuels.includes(code) ||
          actuels.length >= MAX_ARTIFACT_SUBS
        ) {
          return sl;
        }
        return { ...sl, artifacts: { ...sl.artifacts, [kind]: [...actuels, code] } };
      }),
    [updateSlot]
  );

  const removeSlotArtifact = useCallback(
    (id: string, deck: number, idx: number, kind: ArtifactKind, code: number) =>
      updateSlot(id, deck, idx, (sl) => ({
        ...sl,
        artifacts: { ...sl.artifacts, [kind]: (sl.artifacts[kind] ?? []).filter((c) => c !== code) },
      })),
    [updateSlot]
  );

  const setSlotStat = useCallback(
    (id: string, deck: number, idx: number, stat: RecoStatKey, value: number | null) =>
      updateSlot(id, deck, idx, (sl) => {
        const stats = { ...sl.stats };
        if (value == null || !(value > 0)) delete stats[stat];
        else stats[stat] = Math.ceil(value);
        return { ...sl, stats };
      }),
    [updateSlot]
  );

  // Remplace UNE possibilité de runage, les autres inchangées.
  const mapOption = (
    sl: RecoSlot,
    option: number,
    fn: (sets: string[]) => string[]
  ): RecoSlot => ({
    ...sl,
    setOptions: sl.setOptions.map((o, i) => (i === option ? fn(o) : o)),
  });

  // Ajoute un set à une possibilité, si la place le permet (4+2 · 2+2+2 · 4 · 2+2 · 2).
  const addSlotSet = useCallback(
    (id: string, deck: number, idx: number, option: number, setKey: string) =>
      updateSlot(id, deck, idx, (sl) =>
        SET_KEYS.has(setKey) && canAddSet(sl.setOptions[option] ?? [], setKey)
          ? mapOption(sl, option, (o) => [...o, setKey])
          : sl
      ),
    [updateSlot]
  );

  // Retrait PAR POSITION (et non par clé) : un même set peut figurer plusieurs fois.
  // Vider une possibilité la SUPPRIME (sauf si c'est la seule) : une entrée vide
  // au milieu d'un « A | B » n'a pas de sens et alourdirait l'affichage.
  const removeSlotSet = useCallback(
    (id: string, deck: number, idx: number, option: number, position: number) =>
      updateSlot(id, deck, idx, (sl) => {
        const next = mapOption(sl, option, (o) => o.filter((_, i) => i !== position));
        if (next.setOptions.length > 1 && next.setOptions[option].length === 0) {
          return { ...next, setOptions: next.setOptions.filter((_, i) => i !== option) };
        }
        return next;
      }),
    [updateSlot]
  );

  // Une possibilité de plus (« Violent/Némésis OU Violent/Vengeance »).
  const addSetOption = useCallback(
    (id: string, deck: number, idx: number) =>
      updateSlot(id, deck, idx, (sl) => ({ ...sl, setOptions: [...sl.setOptions, []] })),
    [updateSlot]
  );

  // Retrait d'une possibilité. Il en reste TOUJOURS au moins une : supprimer la
  // dernière la vide au lieu de laisser un slot sans aucune entrée.
  const removeSetOption = useCallback(
    (id: string, deck: number, idx: number, option: number) =>
      updateSlot(id, deck, idx, (sl) => {
        const rest = sl.setOptions.filter((_, i) => i !== option);
        return { ...sl, setOptions: rest.length > 0 ? rest : [[]] };
      }),
    [updateSlot]
  );

  const swapSlots = useCallback(
    (id: string, deck: number, from: number, to: number) =>
      updateDeck(id, deck, (d) => {
        if (from === to) return d;
        const slots = [...d.slots];
        [slots[from], slots[to]] = [slots[to], slots[from]];
        return { ...d, slots };
      }),
    [updateDeck]
  );

  return {
    setDeckMeta,
    addCounter,
    removeCounter,
    setCounterMonster,
    setCounterNote,
    setCounterFiabilite,
    setSlotMonster,
    setSlotStat,
    setSlotTour,
    addSlotArtifact,
    removeSlotArtifact,
    addSlotSet,
    removeSlotSet,
    addSetOption,
    removeSetOption,
    swapSlots,
    modifierDeck: updateDeck,
  };
}

// Les gestes du runage d'UNE défense visée (`ci`), ou de la base (`null`) : les gestes
// de runage (stats, sets, artéfacts, ordre de tour) s'appliquent au runage FUSIONNÉ
// contre cette défense, et seule la différence avec la base est gardée, dans ses
// ajustements (lib/recoRunage.ts). Les autres gestes (monstres, défenses, consignes)
// restent ceux du deck.
export function useGestesRunage(gestes: GestesDeck, ci: number | null): GestesDeck {
  const { modifierDeck } = gestes;
  const updateContre = useCallback(
    (id: string, deck: number, fn: (d: RecoDeck) => RecoDeck) =>
      modifierDeck(id, deck, (d) => {
        const c = ci === null ? undefined : d.counters[ci];
        if (!c) return fn(d);
        const apres = fn({ ...d, slots: runageContre(d, c) });
        return { ...d, counters: d.counters.map((x, i) => (i === ci ? avecRunage(x, d.slots, apres.slots) : x)) };
      }),
    [modifierDeck, ci]
  );
  const duRunage = useGestesDeck(updateContre);
  if (ci === null) return gestes;
  return {
    ...gestes,
    setSlotStat: duRunage.setSlotStat,
    setSlotTour: duRunage.setSlotTour,
    addSlotArtifact: duRunage.addSlotArtifact,
    removeSlotArtifact: duRunage.removeSlotArtifact,
    addSlotSet: duRunage.addSlotSet,
    removeSlotSet: duRunage.removeSlotSet,
    addSetOption: duRunage.addSetOption,
    removeSetOption: duRunage.removeSetOption,
  };
}
