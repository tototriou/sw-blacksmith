import { useCallback, useEffect, useState } from 'react';
import { lireTravail, saveLocal, usePersistence } from './usePersistence';

// Ce que le joueur a tranché dans Mon compte › Artéfacts › Tri, par artéfact : son choix prime sur
// le calcul (docs/02-app/compte/feat-tri-artefacts.md). C'est son travail : écrit par `saveLocal`,
// seulement s'il a accepté de garder ses données.
export const CLE_CHOIX_TRI = 'swblacksmith-tri-artefacts';

export type Choix = 'garder' | 'vendre';
export type ChoixDuTri = Readonly<Record<number, Choix>>;

// Relu avec méfiance : ce qui n'est pas un choix est écarté.
export function lireChoixTri(brut: string | null): ChoixDuTri {
  try {
    const lu: unknown = JSON.parse(brut ?? '{}');
    if (!lu || typeof lu !== 'object' || Array.isArray(lu)) return {};
    return Object.fromEntries(Object.entries(lu).filter(([, c]) => c === 'garder' || c === 'vendre')) as ChoixDuTri;
  } catch {
    return {};
  }
}

export function useChoixTri(): { choix: ChoixDuTri; choisir: (id: number, c: Choix | null) => void } {
  const [choix, setChoix] = useState(() => lireChoixTri(lireTravail(CLE_CHOIX_TRI)));
  const persist = usePersistence();
  useEffect(() => {
    saveLocal(CLE_CHOIX_TRI, JSON.stringify(choix));
  }, [choix, persist]);
  const choisir = useCallback((id: number, c: Choix | null) => {
    setChoix((avant) => {
      const apres = { ...avant };
      if (c) apres[id] = c;
      else delete apres[id];
      return apres;
    });
  }, []);
  return { choix, choisir };
}
