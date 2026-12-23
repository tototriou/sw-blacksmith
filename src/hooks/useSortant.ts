import { RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

// Entrée et sortie d'un élément par TRANSITION CSS (docs/03-developpeur/interface/design/mouvement-et-gestes.md,
// « Une entrée et une sortie »). React démonte aussitôt ce qui n'est plus rendu,
// et une transition ne part que d'un état déjà peint : ces deux hooks couvrent
// ces deux moments, les classes de l'appelant portent le mouvement.

export interface Sortant<T> {
  cle: string;
  valeur: T;
}

/**
 * Ce qui vient d'être remplacé, à garder rendu pendant `dureeMs`, le temps de
 * sa transition de sortie. `cle` désigne ce qui est présent (`null` : rien).
 *
 * ⚠️ **La valeur rendue est FIGÉE sur le dernier rendu où elle était présente** :
 * un panneau qui se referme garde son titre et sa liste, alors que son
 * appelant n'a déjà plus rien à lui donner.
 */
export function useSortant<T>(cle: string | null, valeur: T, dureeMs: number): Sortant<T> | null {
  const [etat, setEtat] = useState<{ cle: string | null; sortant: Sortant<T> | null }>({ cle, sortant: null });
  const derniere = useRef(valeur);
  let { sortant } = etat;
  if (etat.cle !== cle) {
    // ⚠️ Pendant le rendu, pas dans un effet : un seul rendu sans le sortant le
    // démonterait, et il renaîtrait sans rien à quitter.
    sortant = etat.cle === null ? null : { cle: etat.cle, valeur: derniere.current };
    setEtat({ cle, sortant });
  }
  useLayoutEffect(() => {
    derniere.current = valeur;
  });
  // Une minuterie et non `transitionend`, qui ne vient pas toujours (élément
  // masqué, transition reprise en route) : le sortant resterait à l'écran.
  useEffect(() => {
    if (!sortant) return;
    const fin = setTimeout(() => setEtat((e) => (e.sortant === sortant ? { ...e, sortant: null } : e)), dureeMs);
    return () => clearTimeout(fin);
  }, [sortant, dureeMs]);
  return sortant;
}

/**
 * Vrai quand l'élément est À SA PLACE ; faux à son tout premier rendu et dès
 * qu'il sort. L'appelant pose sur `faux` les classes de l'état de départ.
 *
 * ⚠️ Lire la boîte fait calculer ce premier état avant peinture : sans cette
 * lecture, le navigateur ne verrait que l'état final et n'animerait rien.
 * Repris en pleine sortie, l'élément repart de là où il est.
 */
export function useEnPlace(present: boolean, element: RefObject<HTMLElement>, dejaEnPlace = false): boolean {
  const [enPlace, setEnPlace] = useState(dejaEnPlace);
  useLayoutEffect(() => {
    if (present) element.current?.getBoundingClientRect();
    setEnPlace(present);
  }, [present, element]);
  return present && enPlace;
}
