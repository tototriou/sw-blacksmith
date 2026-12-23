import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import {
  ExclusionSelector,
  OptimizerList,
  OptimizerListMember,
  ValidatedBuild,
  exclusionSelectorKey,
} from '../lib/optimizerExclusion';
import { lireTravail, saveLocal, usePersistence } from './usePersistence';
import type { CriteresOptimizer } from '../lib/criteresOptimizer';
import { synchroniserLeadsMembresOptimizer } from '../lib/equipesOptimizer';
import { lireReglageTour, normaliserRangs } from '../lib/ordreEtTick';
import { nomNouvelleListeOptimizer } from '../lib/optimizerListNames';
import { useTraduction } from './useLangue';
import type { Dictionnaire } from '../i18n/fr';
import { identifiantListeImportOccupe } from '../lib/importEquipes';
import type { ExclusionSourceData } from '../lib/optimizerExclusion';
import type { OptimMetric } from '../lib/runeOptim';
import { acquerirIdentitesMembres, enregistrerIdentiteMembre } from '../lib/optimizerRattachement';
import { lirePointOptimizer, photographierPointOptimizer, OPTIMIZER_BACKUP_STORAGE_KEY, type PointOptimizer, type SelectionPointOptimizer } from '../lib/optimizerBackup';
import {
  OPTIMIZER_MEMBERS_STORAGE_KEY, cleMemoireMembre, ecrireMembresOptimizer, lireMembresOptimizer,
  enregistrerMemoireMembre, memoiresAvecMesureDesBornes, validerEquipesOptimizer, retirerRejetsOptimizer,
  contenuListeValide, type ContenuListeOptimizer,
  type DonneesMembresOptimizer, type EquipeOptimizer, type MemoireMembreOptimizer, type StockageOptimizer,
} from '../lib/optimizerMemberStorage';
import { useApiStable } from './useStable';

// « Listes de travail » de l'Optimizer (docs/02-app/optimizer/
// § Créer, valider et réserver dans une liste) :
// pas un tableau plat de runes validées, mais des listes. Trois pièces
// d'état, une seule persistance : les listes
// elles-mêmes (créées/renommées/supprimées par l'utilisateur, AUCUNE fixe —
// voir OptimizerList), leurs membres (« Inclure à la liste », zone C) et les
// builds validés (runes réservées, scopées PAR LISTE — voir ValidatedBuild).
// ⚠️ Volontairement séparé de `useOptimizerState` : ce dernier documente
// explicitement n'écrire JAMAIS sur disque (saisie d'écran, perdue à chaque
// rechargement) — cet état-ci, à l'inverse, DOIT survivre à un rechargement
// (un flux de plusieurs dizaines de minutes ne doit pas perdre le travail
// déjà fait), même statut que la prépa RTA/les équipes de siège.
const STORAGE_KEY = 'swblacksmith-optimizer-lists-v1';

interface StoredState {
  lists: OptimizerList[];
  members: OptimizerListMember[];
  validated: ValidatedBuild[];
  activeListId: string | null;
}

function defaultState(): StoredState {
  return { lists: [], members: [], validated: [], activeListId: null };
}

function isSelector(v: unknown): v is ExclusionSelector {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  if (s.source === 'box') return typeof s.unitKey === 'string';
  if (s.source === 'rta') return typeof s.monsterId === 'string';
  if (s.source === 'siege-defense' || s.source === 'siege-offense') {
    return typeof s.teamId === 'string' && typeof s.slotIndex === 'number';
  }
  if (s.source === 'unowned') return typeof s.monsterId === 'string' && (s.copie === undefined
    || typeof s.copie === 'number' && Number.isSafeInteger(s.copie) && s.copie >= 2);
  return false;
}

export function loadOptimizerLists(): StoredState {
  try {
    const raw = lireTravail(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    const listIds = new Set<string>();
    const lists: OptimizerList[] = [];
    if (Array.isArray(parsed.lists)) {
      for (const item of parsed.lists) {
        if (!item || typeof item !== 'object') continue;
        const { id, name } = item as { id?: unknown; name?: unknown };
        if (typeof id !== 'string' || typeof name !== 'string') continue;
        lists.push({ id, name });
        listIds.add(id);
      }
    }
    const members: OptimizerListMember[] = [];
    if (Array.isArray(parsed.members)) {
      for (const item of parsed.members) {
        if (!item || typeof item !== 'object') continue;
        const { listId, selector, tour } = item as { listId?: unknown; selector?: unknown; tour?: unknown };
        if (typeof listId !== 'string' || !listIds.has(listId)) continue;
        if (!isSelector(selector)) continue;
        const regle = lireReglageTour(tour);
        members.push({ listId, selector, ...(regle ? { tour: regle } : {}) });
      }
    }
    const validated: ValidatedBuild[] = [];
    if (Array.isArray(parsed.validated)) {
      for (const item of parsed.validated) {
        if (!item || typeof item !== 'object') continue;
        const { listId, selector, runeIds, artifactIds, reliqueId, runesManquantes, artefactsManquants } = item as {
          listId?: unknown;
          selector?: unknown;
          runeIds?: unknown;
          artifactIds?: unknown;
          reliqueId?: unknown;
          runesManquantes?: unknown;
          artefactsManquants?: unknown;
        };
        if (typeof listId !== 'string' || !listIds.has(listId)) continue;
        if (!isSelector(selector)) continue;
        if (!Array.isArray(runeIds) || !runeIds.every((id) => typeof id === 'number')) continue;
        // ⚠️ `artifactIds` ABSENT d'un build validé avant ce champ : on garde
        // le build sans paire plutôt que de le jeter. Le perdre pour ça serait
        // une perte de données pure — la même faute qu'une revérification trop
        // stricte a déjà commise ici (voir `revalidateBuilds`).
        const arts = Array.isArray(artifactIds) && artifactIds.every((id) => typeof id === 'number') ? artifactIds : undefined;
        const absentes = Array.isArray(runesManquantes) && runesManquantes.every(id => typeof id === 'number' && runeIds.includes(id)) ? runesManquantes : undefined;
        const artsAbsents = Array.isArray(artefactsManquants) && artefactsManquants.every(id => typeof id === 'number' && arts?.includes(id)) ? artefactsManquants : undefined;
        // Une relique illisible se perd seule : le build garde ses runes et sa paire.
        const relique = typeof reliqueId === 'number' && Number.isFinite(reliqueId) ? reliqueId : undefined;
        validated.push({ listId, selector, runeIds, ...(arts ? { artifactIds: arts } : {}), ...(relique !== undefined ? { reliqueId: relique } : {}),
          ...(absentes?.length ? { runesManquantes: absentes } : {}),
          ...(artsAbsents?.length ? { artefactsManquants: artsAbsents } : {}) });
      }
    }
    const activeListId = typeof parsed.activeListId === 'string' && listIds.has(parsed.activeListId) ? parsed.activeListId : null;
    return { lists, members, validated, activeListId };
  } catch {
    return defaultState();
  }
}

function newId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `list_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

export interface UseOptimizerLists {
  lireStockageCourant: () => StockageOptimizer & { activeListId: string | null };
  ajouterParImport: (stockage: StockageOptimizer, activeListId: string) => boolean;
  /** Publie ce qu'un import a ajouté à la liste `listId` existante ; faux si elle a disparu. */
  completerParImport: (avant: StockageOptimizer, apres: StockageOptimizer, listId: string) => boolean;
  point: PointOptimizer | null;
  pointExiste: boolean;
  rapportPoint: string[];
  sauvegarderPoint: (selection: SelectionPointOptimizer | null, data: ExclusionSourceData) => void;
  remplacerParPoint: (reprise: ReturnType<typeof import('../lib/optimizerBackup').preparerRepriseOptimizer>) => void;
  lists: OptimizerList[];
  activeListId: string | null;
  setActiveListId: (id: string | null) => void;
  /** Crée une liste, la rend active, renvoie son id (pour y ajouter un membre dans le même geste). */
  createList: (name: string, contenu: ContenuListeOptimizer) => string;
  setListContent: (id: string, contenu: ContenuListeOptimizer) => void;
  renameList: (id: string, name: string) => void;
  editList: (id: string, name: string, contenu: ContenuListeOptimizer) => void;
  /** Supprime la liste ET tout ce qui lui appartient (membres, builds validés). */
  deleteList: (id: string) => void;
  members: OptimizerListMember[];
  addMember: (listId: string, selector: ExclusionSelector, com2usId: number) => void;
  /** Retire un monstre de la liste — libère AUSSI son build validé s'il en avait un (jamais de réservation orpheline, invisible dans « Monstres de la liste »). */
  removeMember: (listId: string, selector: ExclusionSelector) => void;
  validated: ValidatedBuild[];
  /** Valide un build (runes, paire, relique) pour cet exemplaire DANS cette liste — REMPLACE l'entrée existante pour la même paire (liste, sélecteur) s'il y en a une. */
  validateBuild: (listId: string, selector: ExclusionSelector, runeIds: number[], artifactIds: number[], reliqueId: number | undefined, com2usId: number) => void;
  releaseBuild: (listId: string, selector: ExclusionSelector) => void;
  /** Rend les artéfacts d’un build validé, ses runes restant réservées. */
  releaseArtifacts: (listId: string, selector: ExclusionSelector) => void;
  /** Réserve une paire d’artéfacts sur un build DÉJÀ validé, sans toucher aux runes. */
  validateArtifacts: (listId: string, selector: ExclusionSelector, artifactIds: number[]) => void;
  releaseAllInList: (listId: string) => void;
  memories: DonneesMembresOptimizer['memories'];
  identities: DonneesMembresOptimizer['identities'];
  teams: EquipeOptimizer[];
  listContents: DonneesMembresOptimizer['listContents'];
  rapportStockage: string[];
  rejets: DonneesMembresOptimizer['rejets'];
  writeMemory: (membre: Omit<MemoireMembreOptimizer, 'criteres'>, criteres: CriteresOptimizer, data: ExclusionSourceData) => void;
  /** Au changement de mesure : les bornes d'Efficience des mémoires écrites sans mesure prennent `mesure`, celle qui s'achève. */
  fixerMesureDesBornes: (mesure: OptimMetric) => void;
  setTeams: (teams: EquipeOptimizer[]) => void;
  /** Règle les rangs et les ticks des membres (`poserRang`, `numeroterEquipe`, `poserTick` de ordreEtTick.ts). */
  reglerTours: (regler: (members: OptimizerListMember[]) => OptimizerListMember[]) => void;
  /** Écrit le lead effectif des membres d’équipe de la liste active dans leur mémoire. */
  synchroniserLeadsEquipes: (data: ExclusionSourceData) => void;
  /** Applique en une mise à jour le résultat de la revérification commune. */
  replaceAfterRevalidation: (stockage: StockageOptimizer) => void;
}

interface MemberStorage extends DonneesMembresOptimizer { rapport: string[]; raw: string | null }
interface State extends StoredState { memberStorage: MemberStorage }
function loadState(t: Dictionnaire): State {
  const raw = lireTravail(OPTIMIZER_MEMBERS_STORAGE_KEY);
  const lu = lireMembresOptimizer(raw, t);
  return { ...loadOptimizerLists(), memberStorage: { ...lu, raw } };
}

export function useOptimizerLists(): UseOptimizerLists {
  const textes = useTraduction();
  const nomParDefaut = textes.optimizer.listes.nomParDefaut;
  const [state, publierEtat] = useState<State>(() => loadState(textes));
  const courant = useRef(state);
  // Les rapports se rédigent au geste, dans la langue du moment.
  const textesVivants = useRef(textes);
  textesVivants.current = textes;
  // Les gestes groupés doivent lire les écritures déjà envoyées à React.
  // Les transformations restent pures : React peut les rejouer sans effet de bord.
  // Toutes les écritures des listes passent ici dans l'ordre d'envoi, sans
  // startTransition : une priorité différée invaliderait l'état courant anticipé.
  const setState = useCallback((miseAJour: SetStateAction<State>) => {
    const transformer = typeof miseAJour === 'function' ? miseAJour : () => miseAJour;
    // Partager le résultat par état d'entrée garde les mêmes références pour
    // la lecture immédiate et React, notamment lors d'une revérification sans changement.
    const resultats = new WeakMap<State, State>();
    const appliquer = (avant: State) => {
      const connu = resultats.get(avant);
      if (connu) return connu;
      let apres = transformer(avant);
      // Une équipe modifiée, dissoute ou un membre retiré laisse des rangs sans
      // objet : ils se resserrent dans la même écriture, quel que soit le geste.
      if (apres.members !== avant.members || apres.memberStorage.teams !== avant.memberStorage.teams) {
        const members = normaliserRangs(apres.members, apres.memberStorage.teams);
        if (members !== apres.members) apres = { ...apres, members };
      }
      resultats.set(avant, apres);
      return apres;
    };
    courant.current = appliquer(courant.current);
    publierEtat(appliquer);
  }, []);
  const lireStockageCourant = useCallback(() => ({ ...courant.current, ...courant.current.memberStorage }), []);
  const [pointStocke, setPointStocke] = useState(() => {
    const brut = lireTravail(OPTIMIZER_BACKUP_STORAGE_KEY);
    return { brut, ...lirePointOptimizer(brut, textes) };
  });

  const persist = usePersistence();
  useEffect(() => {
    if (pointStocke.brut !== null) saveLocal(OPTIMIZER_BACKUP_STORAGE_KEY, pointStocke.brut);
  }, [pointStocke, persist]);
  useEffect(() => {
    const { memberStorage, ...historique } = state;
    saveLocal(STORAGE_KEY, JSON.stringify(historique));
    // Garder le texte initial préserve ses octets et ses futurs champs inconnus
    // tant qu'aucun geste ou réimport ne modifie le stockage.
    saveLocal(OPTIMIZER_MEMBERS_STORAGE_KEY, memberStorage.raw ?? ecrireMembresOptimizer(memberStorage));
  }, [state, persist]);

  const sauvegarderPoint = useCallback((selection: SelectionPointOptimizer | null, data: ExclusionSourceData) => {
    const etatCourant = courant.current;
    const stockageCourant = { ...etatCourant, ...etatCourant.memberStorage };
    const acquis = acquerirIdentitesMembres(stockageCourant, data);
    const point = photographierPointOptimizer({ ...acquis, activeListId: etatCourant.activeListId }, selection, new Date(),
      acquis === stockageCourant ? etatCourant.memberStorage.raw : null);
    const brut = JSON.stringify(point);
    setPointStocke({ brut, ...lirePointOptimizer(brut, textesVivants.current) });
  }, []);

  const remplacerParPoint = useCallback((reprise: ReturnType<typeof import('../lib/optimizerBackup').preparerRepriseOptimizer>) => {
    const s = reprise.stockage;
    setState({ lists: s.lists, members: s.members, validated: s.validated, activeListId: reprise.activeListId,
      memberStorage: { identities: s.identities, memories: s.memories, teams: s.teams, listContents: s.listContents,
        rejets: s.rejets, raw: reprise.brutMembres, rapport: reprise.messages } });
  }, [setState]);

  const setActiveListId = useCallback((id: string | null) => {
    setState((s) => ({ ...s, activeListId: id }));
  }, [setState]);

  const ajouterParImport = useCallback((importe: StockageOptimizer, activeListId: string) => {
    const liste = importe.lists.find(l => l.id === activeListId);
    if (!liste || identifiantListeImportOccupe(lireStockageCourant(), activeListId)) return false;
    setState(s => {
      // Un état d'entrée inattendu ne doit ni écraser des données ni faire
      // lever la transformation que React peut rejouer.
      if (identifiantListeImportOccupe({ ...s, ...s.memberStorage }, activeListId)) return s;
      return { ...s, lists: [...s.lists, liste], activeListId,
        members: [...s.members, ...importe.members.filter(m => m.listId === activeListId)],
        // Seul l'export d'une équipe de « Mes équipes » valide des builds à l'import.
        validated: [...s.validated, ...importe.validated.filter(v => v.listId === activeListId)],
        memberStorage: { ...s.memberStorage, raw: null,
          identities: new Map([...s.memberStorage.identities, ...[...importe.identities].filter(([, m]) => m.listId === activeListId)]),
          memories: new Map([...s.memberStorage.memories, ...[...importe.memories].filter(([, m]) => m.listId === activeListId)]),
          teams: [...s.memberStorage.teams, ...importe.teams.filter(e => e.listId === activeListId)],
          listContents: new Map([...s.memberStorage.listContents, ...[...importe.listContents].filter(([id]) => id === activeListId)]) } };
    });
    return true;
  }, [setState, lireStockageCourant]);

  // « Ajouter à la liste active » : publie ce que l'import a ajouté à une liste
  // existante (`apres` moins `avant`) — membres, builds validés, identités,
  // mémoires, équipes —, sans rien retirer. Refusé si la liste a disparu.
  const completerParImport = useCallback((avant: StockageOptimizer, apres: StockageOptimizer, listId: string) => {
    if (!lireStockageCourant().lists.some(l => l.id === listId)) return false;
    const cleMembre = (m: OptimizerListMember) => `${m.listId}|${exclusionSelectorKey(m.selector)}`;
    const membresAvant = new Set(avant.members.map(cleMembre));
    const validesAvant = new Set(avant.validated.map(v => `${v.listId}|${exclusionSelectorKey(v.selector)}`));
    const equipesAvant = new Set(avant.teams.map(e => e.id));
    const membres = apres.members.filter(m => m.listId === listId && !membresAvant.has(cleMembre(m)));
    // Les réglages d'ordre et de tick que l'équipe importée donne à un membre déjà présent.
    const toursAvant = new Map(avant.members.map(m => [cleMembre(m), m.tour]));
    const tours = new Map(apres.members.filter(m => membresAvant.has(cleMembre(m)) && m.tour && m.tour !== toursAvant.get(cleMembre(m)))
      .map(m => [cleMembre(m), { avant: toursAvant.get(cleMembre(m)), apres: m.tour! }]));
    const valides = apres.validated.filter(v => v.listId === listId && !validesAvant.has(`${v.listId}|${exclusionSelectorKey(v.selector)}`));
    const identites = [...apres.identities].filter(([cle, m]) => m.listId === listId && !avant.identities.has(cle));
    const memoires = [...apres.memories].filter(([cle, m]) => m.listId === listId && !avant.memories.has(cle));
    const equipes = apres.teams.filter(e => e.listId === listId && !equipesAvant.has(e.id));
    setState(s => {
      if (!s.lists.some(l => l.id === listId)) return s;
      const presents = new Set(s.members.map(cleMembre));
      return { ...s, activeListId: listId,
        members: [...s.members.map(m => { const regle = tours.get(cleMembre(m)); return regle && m.tour === regle.avant ? { ...m, tour: regle.apres } : m; }),
          ...membres.filter(m => !presents.has(cleMembre(m)))],
        validated: [...s.validated, ...valides],
        memberStorage: { ...s.memberStorage, raw: null,
          identities: new Map([...s.memberStorage.identities, ...identites]),
          memories: new Map([...s.memberStorage.memories, ...memoires]),
          teams: [...s.memberStorage.teams, ...equipes.filter(e => !s.memberStorage.teams.some(x => x.id === e.id))] } };
    });
    return true;
  }, [setState, lireStockageCourant]);

  const createList = useCallback((name: string, contenu: ContenuListeOptimizer) => {
    const id = newId();
    setState((s) => ({ ...s, lists: [...s.lists, { id, name: name.trim() || nomNouvelleListeOptimizer(s.lists, nomParDefaut) }], activeListId: id,
      memberStorage: { ...s.memberStorage, raw: null, listContents: new Map(s.memberStorage.listContents).set(id, contenu) } }));
    return id;
  }, [setState, nomParDefaut]);

  const setListContent = useCallback((id: string, contenu: ContenuListeOptimizer) => {
    setState(s => !s.lists.some(l => l.id === id) || !contenuListeValide(contenu) ? s : { ...s,
      memberStorage: { ...s.memberStorage, raw: null, listContents: new Map(s.memberStorage.listContents).set(id, contenu) } });
  }, [setState]);

  const renameList = useCallback((id: string, name: string) => {
    setState((s) => ({ ...s, lists: s.lists.map((l) => (l.id === id ? { ...l, name } : l)) }));
  }, [setState]);

  const editList = useCallback((id: string, name: string, contenu: ContenuListeOptimizer) => {
    if (!name.trim() || !contenuListeValide(contenu)) return;
    setState(s => !s.lists.some(l => l.id === id) ? s : { ...s,
      lists: s.lists.map(l => l.id === id ? { ...l, name: name.trim() } : l),
      memberStorage: { ...s.memberStorage, raw: null, listContents: new Map(s.memberStorage.listContents).set(id, contenu) } });
  }, [setState]);

  const deleteList = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      lists: s.lists.filter((l) => l.id !== id),
      members: s.members.filter((m) => m.listId !== id),
      validated: s.validated.filter((v) => v.listId !== id),
      activeListId: s.activeListId === id ? null : s.activeListId,
      memberStorage: { ...s.memberStorage, raw: null,
        rejets: retirerRejetsOptimizer(s.memberStorage.rejets, id),
        memories: new Map([...s.memberStorage.memories].filter(([, m]) => m.listId !== id)),
        identities: new Map([...s.memberStorage.identities].filter(([, m]) => m.listId !== id)),
        listContents: new Map([...s.memberStorage.listContents].filter(([listId]) => listId !== id)),
        teams: s.memberStorage.teams.filter((e) => e.listId !== id) },
    }));
  }, [setState]);

  const addMember = useCallback((listId: string, selector: ExclusionSelector, com2usId: number) => {
    const key = exclusionSelectorKey(selector);
    setState((s) => {
      const already = s.members.some((m) => m.listId === listId && exclusionSelectorKey(m.selector) === key);
      if (already) return s;
      return { ...s, members: [...s.members, { listId, selector }], memberStorage: { ...s.memberStorage, raw: null,
        identities: enregistrerIdentiteMembre(s.memberStorage.identities, { listId, selector, com2usId }) } };
    });
  }, [setState]);

  const removeMember = useCallback((listId: string, selector: ExclusionSelector) => {
    const key = exclusionSelectorKey(selector);
    setState((s) => ({
      ...s,
      members: s.members.filter((m) => !(m.listId === listId && exclusionSelectorKey(m.selector) === key)),
      validated: s.validated.filter((v) => !(v.listId === listId && exclusionSelectorKey(v.selector) === key)),
      memberStorage: { ...s.memberStorage, raw: null,
        rejets: retirerRejetsOptimizer(s.memberStorage.rejets, listId, selector),
        memories: new Map([...s.memberStorage.memories].filter(([k]) => k !== cleMemoireMembre(listId, selector))),
        identities: new Map([...s.memberStorage.identities].filter(([k]) => k !== cleMemoireMembre(listId, selector))),
        teams: s.memberStorage.teams.flatMap((e) => {
          if (e.listId !== listId) return [e];
          const members = e.members.filter((m) => exclusionSelectorKey(m) !== key);
          const { leader, ...reste } = e;
          return members.length < 2 ? [] : [{ ...reste, members, ...(leader && exclusionSelectorKey(leader) !== key ? { leader } : {}) }];
        }) },
    }));
  }, [setState]);

  const validateBuild = useCallback((listId: string, selector: ExclusionSelector, runeIds: number[], artifactIds: number[], reliqueId: number | undefined, com2usId: number) => {
    const key = exclusionSelectorKey(selector);
    setState((s) => ({
      ...s,
      memberStorage: { ...s.memberStorage, raw: null,
        identities: enregistrerIdentiteMembre(s.memberStorage.identities, { listId, selector, com2usId }) },
      // Valider inclut aussi implicitement le monstre dans la liste — pas
      // besoin d'un « Inclure » préalable pour pouvoir valider.
      members: s.members.some((m) => m.listId === listId && exclusionSelectorKey(m.selector) === key)
        ? s.members
        : [...s.members, { listId, selector }],
      validated: [
        ...s.validated.filter((v) => !(v.listId === listId && exclusionSelectorKey(v.selector) === key)),
        // ⚠️ Les ids ≤ 0 désignent une pièce SYNTHÉTIQUE, absente du compte :
        // la mémoriser ferait croire à un artéfact qu'on ne possède pas, et la
        // réserverait pour rien.
        { listId, selector, runeIds, artifactIds: artifactIds.filter((id) => id > 0), ...(reliqueId !== undefined ? { reliqueId } : {}) },
      ],
    }));
  }, [setState]);

  const releaseBuild = useCallback((listId: string, selector: ExclusionSelector) => {
    const key = exclusionSelectorKey(selector);
    setState((s) => ({
      ...s,
      validated: s.validated.filter((v) => !(v.listId === listId && exclusionSelectorKey(v.selector) === key)),
    }));
  }, [setState]);

  /**
   * Rend les ARTÉFACTS d’un build validé, en gardant ses runes réservées.
   *
   * ⚠️ **Pas de symétrie avec les runes, et c’est voulu.** Libérer les
   * runes en gardant les artéfacts n’aurait aucun sens : `runeIds` porte
   * TOUJOURS 6 ids (voir `ValidatedBuild`), la réservation existe POUR ce
   * runage — sans lui il n’y a plus de build à qui les artéfacts
   * appartiendraient. L’inverse, si : on garde le runage planifié et on rend
   * la paire disponible pour un autre monstre de la liste.
   *
   * ⚠️ Sans effet si aucun build n’est validé pour cet exemplaire — rien à
   * rendre, et surtout aucune entrée créée au passage.
   */
  const releaseArtifacts = useCallback((listId: string, selector: ExclusionSelector) => {
    const key = exclusionSelectorKey(selector);
    setState((s) => ({
      ...s,
      validated: s.validated.map((v) =>
        v.listId === listId && exclusionSelectorKey(v.selector) === key ? { ...v, artifactIds: [], artefactsManquants: undefined } : v
      ),
    }));
  }, [setState]);

  /**
   * Réserve une PAIRE d’artéfacts sans toucher aux runes.
   *
   * ⚠️ **N’agit que sur un build DÉJÀ validé.** Valider des artéfacts pour
   * un exemplaire sans runage réservé fabriquerait une entrée à `runeIds`
   * vide, que tout le reste du code lit comme « 6 runes » (badge « Validé »,
   * `otherValidatedRuneIds`, `revalidateBuilds`). L’appelant doit donc
   * valider le build d’abord — l’écran ne propose ce geste que dans ce cas.
   *
   * ⚠️ Même filtre que `validateBuild` sur les ids ≤ 0 : une pièce
   * SYNTHÉTIQUE n’existe pas dans le compte, la mémoriser ferait croire à un
   * artéfact qu’on ne possède pas et le réserverait pour rien.
   */
  const validateArtifacts = useCallback((listId: string, selector: ExclusionSelector, artifactIds: number[]) => {
    const key = exclusionSelectorKey(selector);
    setState((s) => ({
      ...s,
      validated: s.validated.map((v) =>
        v.listId === listId && exclusionSelectorKey(v.selector) === key
          ? { ...v, artifactIds: artifactIds.filter((id) => id > 0), artefactsManquants: undefined }
          : v
      ),
    }));
  }, [setState]);

  const releaseAllInList = useCallback((listId: string) => {
    setState((s) => ({ ...s, validated: s.validated.filter((v) => v.listId !== listId) }));
  }, [setState]);

  const replaceAfterRevalidation = useCallback((stockage: StockageOptimizer) => {
    setState((s) => {
      if (stockage.members === s.members && stockage.validated === s.validated
        && stockage.identities === s.memberStorage.identities
        && stockage.memories === s.memberStorage.memories && stockage.teams === s.memberStorage.teams
        && stockage.listContents === s.memberStorage.listContents && stockage.rejets === s.memberStorage.rejets) return s;
      return { ...s, members: stockage.members, validated: stockage.validated,
        memberStorage: { ...s.memberStorage, raw: null, rejets: stockage.rejets, memories: new Map(stockage.memories), teams: stockage.teams,
          identities: new Map(stockage.identities),
          listContents: new Map(stockage.listContents) } };
    });
  }, [setState]);

  const writeMemory = useCallback((membre: Omit<MemoireMembreOptimizer, 'criteres'>, criteres: CriteresOptimizer, data: ExclusionSourceData) => {
    setState((s) => {
      if (s.activeListId !== membre.listId || !s.lists.some(l => l.id === membre.listId)
        || !s.members.some((m) => cleMemoireMembre(m.listId, m.selector) === cleMemoireMembre(membre.listId, membre.selector))) {
        return { ...s, memberStorage: { ...s.memberStorage, rapport: [...s.memberStorage.rapport, textesVivants.current.optimizer.stockage.memoireMembreAbsent] } };
      }
      const r = enregistrerMemoireMembre(s.memberStorage.memories, membre, criteres, data, textesVivants.current);
      return { ...s, memberStorage: { ...s.memberStorage, memories: r.memories,
        rejets: r.rapport.length ? s.memberStorage.rejets : retirerRejetsOptimizer(s.memberStorage.rejets, membre.listId, membre.selector),
        raw: r.rapport.length ? s.memberStorage.raw : null, rapport: [...s.memberStorage.rapport, ...r.rapport] } };
    });
  }, [setState]);

  const fixerMesureDesBornes = useCallback((mesure: OptimMetric) => {
    setState((s) => {
      const memories = memoiresAvecMesureDesBornes(s.memberStorage.memories, mesure);
      return memories === s.memberStorage.memories ? s : { ...s, memberStorage: { ...s.memberStorage, memories, raw: null } };
    });
  }, [setState]);

  const reglerTours = useCallback((regler: (members: OptimizerListMember[]) => OptimizerListMember[]) => {
    setState((s) => ({ ...s, members: regler(s.members) }));
  }, [setState]);

  const setTeams = useCallback((teams: EquipeOptimizer[]) => {
    setState((s) => {
      const r = validerEquipesOptimizer(teams, textesVivants.current);
      // Les références des équipes inchangées peuvent être orphelines : seule
      // une équipe ajoutée ou modifiée doit encore appartenir à sa liste.
      const modifiees = teams.filter(e => !s.memberStorage.teams.some(ancienne => JSON.stringify(ancienne) === JSON.stringify(e)));
      const horsListe = modifiees.some((e) => !s.lists.some((l) => l.id === e.listId)
        || e.members.some((sel) => !s.members.some((m) => cleMemoireMembre(m.listId, m.selector) === cleMemoireMembre(e.listId, sel))));
      const rapport = [...r.rapport, ...(horsListe ? [textesVivants.current.optimizer.stockage.equipeMembreAbsent] : [])];
      return { ...s, memberStorage: { ...s.memberStorage, teams: rapport.length ? s.memberStorage.teams : structuredClone(r.teams),
        raw: rapport.length ? s.memberStorage.raw : null, rapport: [...s.memberStorage.rapport, ...rapport] } };
    });
  }, [setState]);

  const synchroniserLeadsEquipes = useCallback((data: ExclusionSourceData) => {
    const synchroniser = (s: State) => s.activeListId
      ? synchroniserLeadsMembresOptimizer({ ...s.memberStorage, members: s.members }, s.activeListId, data, textesVivants.current) : null;
    // Appelée à chaque changement de ses entrées : aucune mise à jour envoyée sans écriture.
    if (!synchroniser(courant.current)?.ecrits.length) return;
    setState((s) => {
      const resultat = synchroniser(s);
      if (!resultat?.ecrits.length) return s;
      const { memories, ecrits } = resultat;
      const rejets = ecrits.reduce((r, selector) => retirerRejetsOptimizer(r, s.activeListId!, selector), s.memberStorage.rejets);
      return { ...s, memberStorage: { ...s.memberStorage, memories, rejets, raw: null } };
    });
  }, [setState]);

  return useApiStable({
    lireStockageCourant,
    ajouterParImport,
    completerParImport,
    point: pointStocke.point,
    pointExiste: pointStocke.brut !== null,
    rapportPoint: pointStocke.rapport,
    sauvegarderPoint,
    remplacerParPoint,
    lists: state.lists,
    activeListId: state.activeListId,
    setActiveListId,
    createList,
    setListContent,
    renameList,
    editList,
    deleteList,
    members: state.members,
    addMember,
    removeMember,
    validated: state.validated,
    validateBuild,
    releaseBuild,
    releaseArtifacts,
    validateArtifacts,
    releaseAllInList,
    memories: state.memberStorage.memories,
    identities: state.memberStorage.identities,
    teams: state.memberStorage.teams,
    reglerTours,
    listContents: state.memberStorage.listContents,
    rapportStockage: state.memberStorage.rapport,
    rejets: state.memberStorage.rejets,
    writeMemory,
    fixerMesureDesBornes,
    setTeams,
    synchroniserLeadsEquipes,
    replaceAfterRevalidation,
  });
}
