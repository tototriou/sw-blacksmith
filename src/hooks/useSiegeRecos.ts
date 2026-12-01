import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArtifactKind,
  MAX_ARTIFACT_SUBS,
  Reco,
  RecoCounter,
  RecoDeck,
  RecoSlot,
  RecoPayload,
  RecoState,
  RecoStatKey,
  RUNE_SETS,
  emptyRecoArtifacts,
  emptyRecoCounter,
  emptyRecoDeck,
} from '../types';
import { artifactSubKinds, canAddSet, isArtifactSub } from '../lib/effects';
import { cleanArtifacts, cleanSetOptions } from '../lib/recoShare';
import { fr } from '../i18n/fr';
import { avecContenuDeck, ContenuDeck } from '../lib/annulerEdition';
import { fiabiliteValide, type MonstresConnus } from '../lib/recoDefenses';
import { appliquerImport, BilanImport } from '../lib/recoFusion';
import { recoAvecOffense, type OffenseAAjouter } from '../lib/ajoutOffenseReco';
import {
  apresConflit, apresPublication, appliquerFusion, delier, lireLien, synchroniser,
  type BilanSynchro, type ChoixFusion, type Fusion, type SalonAccessible, type VersionValide,
} from '../lib/recoDiscord';
import type { VersionSalon } from '../types';
import { reinsererA } from '../lib/reinsererA';
import { poserTour, tourValide, toursUniques } from '../lib/recoOrdre';
import { lireTravail, saveLocal, usePersistence } from './usePersistence';

// Un deck VIDE : celui que `removeDeck` pose quand on retire le dernier — trois
// slots sans monstre, sans consigne ni défense visée.
const deckVide = (d: RecoDeck) =>
  !d.note && d.counters.length === 0 && d.slots.every((s) => s.com2usId == null && !s.name);


// Les decks d'une recommandation après restauration d'un deck supprimé.
// ⚠️ Supprimer le DERNIER deck en laisse un vide à sa place (jamais zéro deck,
// voir `removeDeck`) : le restaurer REMPLACE ce deck vide au lieu de s'y
// ajouter. Pure, pour être testée.
export function decksApresRestauration(decks: RecoDeck[], deck: RecoDeck, index: number): RecoDeck[] {
  if (decks.length === 1 && deckVide(decks[0])) return [deck];
  return reinsererA(decks, deck, index);
}

const SET_KEYS = new Set(RUNE_SETS.map((s) => s.key));

// Recommandations de decks de siège. Contrairement à la box (en mémoire), ce
// sont des données CRÉÉES par l'utilisateur ou reçues d'un ami : elles sont
// persistées dans localStorage, comme les équipes de siège.
const STORAGE_KEY = 'swblacksmith-siege-recos-v1';

function newId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `r_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

// Une nouvelle recommandation démarre avec un deck vide.
export function newReco(): Reco {
  return { id: newId(), origin: 'mine', name: '', author: '', note: '', decks: [emptyRecoDeck()] };
}

// Normalise un slot venant du stockage (types validés, stats numériques > 0).
function loadSlot(raw: unknown): RecoSlot {
  const s = (raw ?? {}) as Partial<RecoSlot>;
  const stats: Partial<Record<RecoStatKey, number>> = {};
  if (s.stats && typeof s.stats === 'object') {
    for (const [k, v] of Object.entries(s.stats)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) stats[k as RecoStatKey] = Math.ceil(n);
    }
  }
  // Possibilités de runage : contrainte de coût (≤ 6 runes) rejouée au
  // chargement, et lecture de l'ancienne forme `sets: string[]` (une seule
  // possibilité) via le même normaliseur que l'import.
  const brut = s as { setOptions?: unknown; sets?: unknown; artifacts?: unknown };
  // Les messages ne sont pas lus : le français suffit.
  const rien = { errors: [], warnings: [] };
  const setOptions = cleanSetOptions(brut.setOptions ?? brut.sets, rien, '', fr);
  return {
    com2usId: typeof s.com2usId === 'number' ? s.com2usId : null,
    name: typeof s.name === 'string' ? s.name : '',
    stats,
    setOptions,
    // Recommandations enregistrées avant les artéfacts : la clé est absente,
    // le normaliseur rend deux listes vides — rien n'est exigé, rien ne casse.
    artifacts: cleanArtifacts(brut.artifacts, rien, '', fr),
    ...(tourValide(s.tour) !== undefined ? { tour: s.tour } : {}),
  };
}

function loadDeck(raw: unknown): RecoDeck {
  const d = (raw ?? {}) as Partial<RecoDeck>;
  return {
    name: typeof d.name === 'string' ? d.name : '',
    note: typeof d.note === 'string' ? d.note : '',
    slots: toursUniques([0, 1, 2].map((i) => loadSlot(d?.slots?.[i]))), // toujours 3 slots
    // ⚠️ Absent des enregistrements antérieurs à la fonctionnalité : un deck
    // sans défense visée n'en exige aucune, il ne casse rien.
    counters: Array.isArray(d.counters) ? d.counters.map(loadCounter) : [],
  };
}

// Défense adverse relue du stockage local — les données ont pu être bricolées à
// la main, on rejoue donc la forme attendue (toujours 3 emplacements).
function loadCounter(raw: unknown): RecoCounter {
  const c = (raw ?? {}) as Partial<RecoCounter>;
  const monsters = [0, 1, 2].map((i) => {
    const m = c.monsters?.[i];
    const id = Number(m?.com2usId);
    return {
      com2usId: Number.isFinite(id) && id > 0 ? Math.round(id) : null,
      name: typeof m?.name === 'string' ? m.name : '',
    };
  });
  // Fiabilité : absente des enregistrements antérieurs, et une valeur qui
  // n'est pas une demi-étoile de 0 à 5 se relit « non notée ».
  const fiabilite = fiabiliteValide(c.fiabilite);
  return { monsters, note: typeof c.note === 'string' ? c.note : '', ...(fiabilite !== undefined ? { fiabilite } : {}) };
}

// Le contenu d'une recommandation relu du stockage — la recommandation
// elle-même, ou une version d'un salon gardée dans son lien.
function loadContenu(raw: unknown): RecoPayload {
  const r = (raw ?? {}) as Partial<Reco>;
  // Migration : ancienne forme « une reco = un deck » (champ `slots`).
  const legacy = (r as unknown as { slots?: unknown[] })?.slots;
  const rawDecks = Array.isArray(r?.decks)
    ? r.decks
    : Array.isArray(legacy)
      ? [{ name: '', note: '', slots: legacy }]
      : [];
  const decks = rawDecks.map(loadDeck);
  const contributeurs = Array.isArray(r.contributeurs) ? r.contributeurs.filter((n): n is string => typeof n === 'string' && !!n) : [];
  return {
    name: typeof r?.name === 'string' ? r.name : '',
    author: typeof r?.author === 'string' ? r.author : '',
    note: typeof r?.note === 'string' ? r.note : '',
    decks: decks.length ? decks : [emptyRecoDeck()], // jamais zéro deck
    // Provenance stable (voir lib/recoFusion.ts) : relue, sinon la
    // prochaine fusion ne la reconnaîtrait plus après un rechargement.
    ...(typeof r?.source === 'string' && r.source ? { source: r.source } : {}),
    ...(contributeurs.length ? { contributeurs } : {}),
  };
}

function load(): RecoState {
  try {
    const raw = lireTravail(STORAGE_KEY);
    if (!raw) return { recos: [] };
    const parsed = JSON.parse(raw) as Partial<RecoState>;
    if (!Array.isArray(parsed.recos)) return { recos: [] };
    return {
      recos: parsed.recos.map((r) => {
        // Le lien à un salon Discord : relu tel quel, ou perdu s'il est
        // illisible (la recommandation reste, locale).
        const lien = lireLien(r?.lien, (x) => (x && typeof x === 'object' ? loadContenu(x) : null));
        return {
          id: typeof r?.id === 'string' ? r.id : newId(),
          // Enregistrement d'avant l'origine → considéré comme créé localement.
          origin: r?.origin === 'imported' ? 'imported' : 'mine',
          ...loadContenu(r),
          ...(lien ? { lien } : {}),
        };
      }),
    };
  } catch {
    return { recos: [] };
  }
}

export interface UseRecoState {
  state: RecoState;
  addReco: () => string; // renvoie l'id créé (pour ouvrir l'édition + scroller)
  removeReco: (id: string) => void;
  setMeta: (id: string, patch: Partial<Pick<Reco, 'name' | 'author' | 'note'>>) => void;
  addDeck: (id: string) => void;
  addDeckWith: (id: string, deck: RecoDeck) => void; // deck pré-rempli (ex. depuis le siège)
  // Une offense venue d'ailleurs (un combat des statistiques, une équipe de
  // Mes équipes) : un deck de plus, ou la défense ajoutée au deck de cette
  // offense — jamais de doublon (ajoutOffenseReco.ts).
  ajouterOffense: (id: string, ajout: OffenseAAjouter, connus: MonstresConnus) => void;
  removeDeck: (id: string, deck: number) => void;
  // « Annuler » une suppression : remet à sa place, tel quel.
  restaurerReco: (reco: Reco, index: number) => void;
  restaurerDeck: (id: string, deck: RecoDeck, index: number) => void;
  setDeckMeta: (id: string, deck: number, patch: Partial<Pick<RecoDeck, 'name' | 'note'>>) => void;
  // « Annuler les modifications » d'un deck : remet ce qui avait été mémorisé
  // à l'ouverture de son édition (voir lib/annulerEdition.ts).
  remettreContenuDeck: (id: string, deck: number, contenu: ContenuDeck) => void;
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
  // N'enlève et ne remplace jamais rien. Sans `fusionner`, ajoute tout à la
  // suite ; avec, complète les recommandations que le fichier prolonge
  // (lib/recoFusion.ts) et ajoute le reste.
  // `connus` : les monstres des données chargées, qui reconnaissent le chef
  // d'une équipe (lib/recoDefenses.ts, `cleEquipe`).
  importRecos: (recos: RecoPayload[], fusionner: boolean, connus: MonstresConnus) => BilanImport;
  clearAll: () => void;
  // Salons Discord (lib/recoDiscord.ts) : les recommandations après une
  // lecture des salons accessibles, et les gestes sur une recommandation liée.
  synchroniserDiscord: (salons: SalonAccessible[], versions: ReadonlyMap<string, VersionSalon | null>) => BilanSynchro;
  delierReco: (id: string) => void;
  apresPublicationDiscord: (id: string, version: VersionValide) => void;
  apresConflitDiscord: (id: string, version: VersionSalon | null) => void;
  // `false` tant qu'un choix manque : rien n'est écrit.
  fusionnerDiscord: (id: string, fusion: Fusion, choix: ChoixFusion) => boolean;
}

export function useSiegeRecos(): UseRecoState {
  const [state, setState] = useState<RecoState>(load);

  const persist = usePersistence();
  useEffect(() => {
    saveLocal(STORAGE_KEY, JSON.stringify(state));
  }, [state, persist]);

  const update = useCallback((id: string, fn: (r: Reco) => Reco) => {
    setState((s) => ({ recos: s.recos.map((r) => (r.id === id ? fn(r) : r)) }));
  }, []);

  const updateDeck = useCallback(
    (id: string, deck: number, fn: (d: RecoDeck) => RecoDeck) =>
      update(id, (r) => ({ ...r, decks: r.decks.map((d, i) => (i === deck ? fn(d) : d)) })),
    [update]
  );

  const updateSlot = useCallback(
    (id: string, deck: number, idx: number, fn: (sl: RecoSlot) => RecoSlot) =>
      updateDeck(id, deck, (d) => ({
        ...d,
        slots: d.slots.map((sl, i) => (i === idx ? fn(sl) : sl)),
      })),
    [updateDeck]
  );

  const addReco = useCallback(() => {
    const reco = newReco();
    setState((s) => ({ recos: [...s.recos, reco] }));
    return reco.id;
  }, []);

  const removeReco = useCallback(
    (id: string) => setState((s) => ({ recos: s.recos.filter((r) => r.id !== id) })),
    []
  );

  const setMeta = useCallback(
    (id: string, patch: Partial<Pick<Reco, 'name' | 'author' | 'note'>>) =>
      update(id, (r) => ({ ...r, ...patch })),
    [update]
  );

  const addDeck = useCallback(
    (id: string) => update(id, (r) => ({ ...r, decks: [...r.decks, emptyRecoDeck()] })),
    [update]
  );

  // Ajoute un deck déjà constitué (import depuis une équipe de siège).
  const addDeckWith = useCallback(
    (id: string, deck: RecoDeck) => update(id, (r) => ({ ...r, decks: [...r.decks, deck] })),
    [update]
  );

  const ajouterOffense = useCallback(
    (id: string, ajout: OffenseAAjouter, connus: MonstresConnus) =>
      update(id, (r) => recoAvecOffense(r, ajout, connus)),
    [update]
  );

  // Une recommandation garde toujours au moins un deck.
  const removeDeck = useCallback(
    (id: string, deck: number) =>
      update(id, (r) => {
        const decks = r.decks.filter((_, i) => i !== deck);
        return { ...r, decks: decks.length ? decks : [emptyRecoDeck()] };
      }),
    [update]
  );

  // « Annuler » : ce qu'on vient de
  // supprimer revient TEL QUEL, à SA place. Sans effet s'il est déjà là.
  const restaurerReco = useCallback(
    (reco: Reco, index: number) =>
      setState((s) => (s.recos.some((r) => r.id === reco.id) ? s : { recos: reinsererA(s.recos, reco, index) })),
    []
  );

  // Voir `decksApresRestauration` : un deck vide laissé par la suppression du
  // dernier est remplacé, pas complété.
  const restaurerDeck = useCallback(
    (id: string, deck: RecoDeck, index: number) =>
      update(id, (r) => ({ ...r, decks: decksApresRestauration(r.decks, deck, index) })),
    [update]
  );

  const setDeckMeta = useCallback(
    (id: string, deck: number, patch: Partial<Pick<RecoDeck, 'name' | 'note'>>) =>
      updateDeck(id, deck, (d) => ({ ...d, ...patch })),
    [updateDeck]
  );

  const remettreContenuDeck = useCallback(
    (id: string, deck: number, contenu: ContenuDeck) => update(id, (r) => avecContenuDeck(r, deck, contenu)),
    [update]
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

  // Import d'un lot reçu d'un ami : **jamais en remplacement** — c'est du
  // contenu créé à la main, qu'un import ne doit pas pouvoir détruire. Ajouté à
  // la suite, ou fusionné dans la recommandation qu'il complète, qui n'y perd
  // rien (lib/recoFusion.ts). Pour repartir de zéro, « Tout effacer » existe.
  // Ce qui entre à part est marqué « importée » (l'origine est propre à chaque
  // joueur) ; une recommandation fusionnée garde la sienne.
  // ⚠️ Calculé sur l'état du RENDU, pas dans le `setState` : le bilan se rend
  // aussitôt. Un import est un geste isolé, aucune autre écriture ne court.
  const importRecos = useCallback(
    (recos: RecoPayload[], fusionner: boolean, connus: MonstresConnus) => {
      const res = appliquerImport(state.recos, recos, fusionner, newId, connus);
      setState({ recos: res.recos });
      return res.bilan;
    },
    [state.recos]
  );

  const clearAll = useCallback(() => setState({ recos: [] }), []);

  // ⚠️ Appelé APRÈS une lecture réseau : calculé sur le DERNIER état connu
  // (`dernier`), jamais sur celui du rendu qui a lancé la lecture — une
  // modification faite pendant l'attente serait écrasée.
  const dernier = useRef(state);
  dernier.current = state;
  const synchroniserDiscord = useCallback(
    (salons: SalonAccessible[], versions: ReadonlyMap<string, VersionSalon | null>) => {
      const res = synchroniser(dernier.current.recos, salons, versions, newId);
      dernier.current = { recos: res.recos };
      setState(dernier.current);
      return res.bilan;
    },
    []
  );

  const delierReco = useCallback((id: string) => update(id, delier), [update]);

  const apresPublicationDiscord = useCallback(
    (id: string, version: VersionValide) => update(id, (r) => apresPublication(r, version)),
    [update]
  );

  const apresConflitDiscord = useCallback(
    (id: string, version: VersionSalon | null) => update(id, (r) => apresConflit(r, version)),
    [update]
  );

  const fusionnerDiscord = useCallback(
    (id: string, fusion: Fusion, choix: ChoixFusion) => {
      const r = dernier.current.recos.find((x) => x.id === id);
      const fusionnee = r ? appliquerFusion(r, fusion, choix) : null;
      if (!fusionnee) return false;
      update(id, () => fusionnee);
      return true;
    },
    [update]
  );

  return {
    state,
    addReco,
    removeReco,
    restaurerReco,
    setMeta,
    addDeck,
    addDeckWith,
    ajouterOffense,
    removeDeck,
    restaurerDeck,
    setDeckMeta,
    remettreContenuDeck,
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
    importRecos,
    clearAll,
    synchroniserDiscord,
    delierReco,
    apresPublicationDiscord,
    apresConflitDiscord,
    fusionnerDiscord,
  };
}
