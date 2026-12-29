import { useCallback, useLayoutEffect, useRef } from 'react';

// Ce qu'App donne aux pages garde son IDENTITÉ d'un rendu à l'autre tant que
// rien n'y a changé : les pages sont en `memo` (src/components/composantALaDemande.tsx),
// et une seule prop neuve à chaque rendu suffit à les redessiner toutes
// (docs/02-app/transverse/feat-navigation/chargement-des-pages.md).

function memes(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
}

// L'objet `api` d'un hook d'état : le MÊME tant qu'aucune de ses valeurs, ni
// aucune des `sources`, n'a changé.
//
// ⚠️ Les fonctions ne comptent pas : recréées à chaque rendu, elles rendraient
// tout objet neuf. Celles qu'on garde ferment donc sur un rendu passé — tout ce
// qu'elles lisent doit être une valeur de `api`, une `ref`, ou figurer dans
// `sources`. Un état lu par une fonction et absent des deux serait périmé.
export function useApiStable<T extends object>(api: T, sources: readonly unknown[] = []): T {
  const cles = [...Object.values(api).filter((v) => typeof v !== 'function'), ...sources];
  const garde = useRef<{ api: T; cles: readonly unknown[] } | null>(null);
  if (garde.current === null || !memes(garde.current.cles, cles)) garde.current = { api, cles };
  return garde.current.api;
}

// Un gestionnaire d'événement d'identité fixe, qui exécute toujours sa DERNIÈRE
// version. ⚠️ Pour un événement seulement, jamais appelé pendant un rendu : il
// y lirait la version du rendu précédent.
export function useGestionnaire<A extends unknown[], R>(f: (...args: A) => R): (...args: A) => R {
  const derniere = useRef(f);
  useLayoutEffect(() => {
    derniere.current = f;
  });
  return useCallback((...args: A) => derniere.current(...args), []);
}
