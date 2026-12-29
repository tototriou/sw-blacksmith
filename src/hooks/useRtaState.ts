import { useCallback, useEffect, useState } from 'react';
import { RtaState, RtaEntry, GearSet, RTA_UNASSIGNED, RTA_OTHER, RTA_DEFAULT_SECTIONS } from '../types';
import { actualiserRta, avecSection, listeDeTextes, type MonstreRtaImporte } from '../lib/suiviExport';
import { lireTravail, saveLocal, usePersistence } from './usePersistence';
import { useApiStable } from './useStable';

const STORAGE_KEY = 'swblacksmith-rta-v1';

function defaultState(): RtaState {
  return { sections: [...RTA_DEFAULT_SECTIONS], entries: {} };
}

function load(): RtaState {
  try {
    // `lireTravail` : une session chargée sans conservation n'est qu'en mémoire.
    const raw = lireTravail(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as Partial<RtaState>;
    const sections = Array.isArray(parsed.sections) ? parsed.sections : [...RTA_DEFAULT_SECTIONS];
    // « Autre » est une section permanente : on la garantit toujours présente.
    if (!sections.includes(RTA_OTHER)) sections.push(RTA_OTHER);
    const entries: Record<string, RtaEntry> = {};
    if (parsed.entries && typeof parsed.entries === 'object') {
      for (const [id, e] of Object.entries(parsed.entries)) {
        if (!e || typeof e !== 'object') continue;
        entries[id] = {
          monsterId: id,
          section: typeof e.section === 'string' ? e.section : RTA_UNASSIGNED,
          runeSpeed: typeof e.runeSpeed === 'number' ? e.runeSpeed : null,
          sets: Array.isArray(e.sets) ? e.sets.filter((x): x is string => typeof x === 'string') : [],
          gear: e.gear && typeof e.gear === 'object' ? (e.gear as GearSet) : undefined,
          ...(Number.isInteger(e.unitId) ? { unitId: e.unitId } : {}),
        };
      }
    }
    return { sections, entries, ...(listeDeTextes(parsed.importes) ? { importes: parsed.importes } : {}) };
  } catch {
    return defaultState();
  }
}

export interface UseRtaState {
  state: RtaState;
  addMonster: (id: string) => void;
  removeMonster: (id: string) => void;
  // « Annuler » un retrait : remet l'entrée telle quelle.
  restaurerMonstre: (entry: RtaEntry) => void;
  moveMonster: (id: string, section: string) => void;
  setRuneSpeed: (id: string, value: number | null) => void;
  addSection: (key: string) => void;
  removeSection: (key: string) => void;
  importEntries: (
    items: { monsterId: string; runeSpeed: number | null; section?: string; sets?: string[]; gear?: GearSet }[]
  ) => void;
  // Un nouvel export du compte suivi : les runes, le classement gardé (lib/suiviExport.ts).
  actualiserEntries: (items: readonly MonstreRtaImporte[]) => void;
  /** Remplace TOUTE la prépa (restauration d'un point, import d'un fichier). */
  replaceAll: (next: RtaState) => void;
  clearAll: () => void;
  /**
   * Nombre d'imports de compte depuis le chargement de la page. Sert à figer la
   * prépa **telle que le fichier l'a produite** (voir useRtaBackup).
   */
  importCount: number;
}

export function useRtaState(): UseRtaState {
  const [state, setState] = useState<RtaState>(load);
  // Compteur d'imports de compte. ⚠️ Un COMPTEUR et non un booléen : deux
  // imports successifs doivent chacun déclencher la pose du point de retour, et
  // un booléen déjà à `true` ne redéclencherait rien.
  //
  // Il vit ici parce que c'est ce hook qui sait qu'un import a eu lieu ; la page
  // RTA s'en sert pour figer la prépa telle que le fichier l'a produite (voir
  // useRtaBackup).
  const [importCount, setImportCount] = useState(0);

  // Conservation : tout changement est enregistré — SI l'utilisateur l'a
  // accepté (voir usePersistence). `persist` est dans les dépendances pour que
  // l'activation du réglage écrive aussitôt ce qui est déjà en mémoire.
  const persist = usePersistence();
  useEffect(() => {
    saveLocal(STORAGE_KEY, JSON.stringify(state));
  }, [state, persist]);

  const addMonster = useCallback((id: string) => {
    setState((s) => {
      if (s.entries[id]) return s; // déjà présent → une seule carte par monstre
      return {
        ...s,
        entries: { ...s.entries, [id]: { monsterId: id, section: RTA_UNASSIGNED, runeSpeed: null } },
      };
    });
  }, []);

  const removeMonster = useCallback((id: string) => {
    setState((s) => {
      if (!s.entries[id]) return s;
      const entries = { ...s.entries };
      delete entries[id];
      return { ...s, entries };
    });
  }, []);

  // « Annuler » un retrait : remet
  // l'entrée TELLE QUELLE — section, vitesse saisie, sets, équipement. Sa place
  // dans la section suit le tri par vitesse, donc elle retrouve la sienne.
  // Sans effet si le monstre est revenu entre-temps (ajouté à nouveau).
  const restaurerMonstre = useCallback((entry: RtaEntry) => {
    setState((s) => (s.entries[entry.monsterId] ? s : { ...s, entries: { ...s.entries, [entry.monsterId]: entry } }));
  }, []);

  const moveMonster = useCallback((id: string, section: string) => {
    setState((s) => {
      const e = s.entries[id];
      if (!e || e.section === section) return s;
      return { ...s, entries: { ...s.entries, [id]: { ...e, section } } };
    });
  }, []);

  const setRuneSpeed = useCallback((id: string, value: number | null) => {
    setState((s) => {
      const e = s.entries[id];
      if (!e) return s;
      return { ...s, entries: { ...s.entries, [id]: { ...e, runeSpeed: value } } };
    });
  }, []);

  const addSection = useCallback((key: string) => {
    setState((s) => {
      if (!key || s.sections.includes(key)) return s; // n'existe pas déjà
      // On insère avant « Autre » pour garder le fourre-tout en dernier.
      const idx = s.sections.indexOf(RTA_OTHER);
      const sections = [...s.sections];
      if (idx === -1) sections.push(key);
      else sections.splice(idx, 0, key);
      return { ...s, sections };
    });
  }, []);

  const removeSection = useCallback((key: string) => {
    setState((s) => {
      if (key === RTA_OTHER || !s.sections.includes(key)) return s;
      // Les monstres de la section supprimée retournent en « Non classé ».
      const entries = { ...s.entries };
      for (const [id, e] of Object.entries(entries)) {
        if (e.section === key) entries[id] = { ...e, section: RTA_UNASSIGNED };
      }
      return { ...s, sections: s.sections.filter((k) => k !== key), entries };
    });
  }, []);

  // Import en masse (depuis un compte) : pré-classe les nouveaux monstres dans
  // la section de leur set (créée au besoin, avant « Autre ») avec leur vitesse
  // de runes et leurs sets. Les monstres déjà présents gardent leur section
  // (on met juste à jour vitesse + sets) pour respecter un classement manuel.
  const importEntries = useCallback(
    (items: { monsterId: string; runeSpeed: number | null; section?: string; sets?: string[]; gear?: GearSet; unitId?: number }[]) => {
      setState((s) => {
        let sections = [...s.sections];
        const entries = { ...s.entries };

        for (const it of items) {
          const section = it.section ?? RTA_UNASSIGNED;
          const existing = entries[it.monsterId];
          if (existing) {
            entries[it.monsterId] = {
              ...existing,
              runeSpeed: it.runeSpeed,
              sets: it.sets ?? existing.sets,
              gear: it.gear ?? existing.gear,
              ...(it.unitId !== undefined ? { unitId: it.unitId } : {}),
            };
          } else {
            sections = avecSection(sections, section);
            entries[it.monsterId] = {
              monsterId: it.monsterId,
              section,
              runeSpeed: it.runeSpeed,
              sets: it.sets ?? [],
              gear: it.gear,
              ...(it.unitId !== undefined ? { unitId: it.unitId } : {}),
            };
          }
        }
        return { ...s, sections, entries, importes: items.map((x) => x.monsterId) };
      });
      setImportCount((n) => n + 1);
    },
    []
  );

  // ⚠️ Sans compter comme un import : le point de retour « Réinitialiser » reste la prépa
  // telle qu'un import l'a produite, pas le classement de l'utilisateur.
  const actualiserEntries = useCallback((items: readonly MonstreRtaImporte[]) => setState((s) => actualiserRta(s, items)), []);

  // Remplacement en bloc — restauration d'un point de sauvegarde, ou import
  // d'une prépa reçue. Contrairement à `importEntries` (qui fusionne pour
  // préserver un classement manuel), ceci SUBSTITUE : c'est justement ce qu'on
  // demande quand on revient à un état antérieur.
  //
  // ⚠️ « Autre » est garantie présente, comme au chargement : elle est
  // permanente, et un instantané ancien pourrait ne pas la porter.
  const replaceAll = useCallback((next: RtaState) => {
    const sections = [...next.sections];
    if (!sections.includes(RTA_OTHER)) sections.push(RTA_OTHER);
    setState((s) => ({ sections, entries: { ...next.entries }, ...(s.importes ? { importes: s.importes } : {}) }));
  }, []);

  const clearAll = useCallback(() => setState(defaultState()), []);

  return useApiStable({
    state,
    addMonster,
    removeMonster,
    restaurerMonstre,
    moveMonster,
    setRuneSpeed,
    addSection,
    removeSection,
    importEntries,
    actualiserEntries,
    replaceAll,
    clearAll,
    importCount,
  });
}
