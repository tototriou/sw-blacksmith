import { useEffect, useState } from 'react';
import { chargerJournal, journalCharge, type Release } from '../data/journal';
import type { Langue } from '../i18n/langue';

// Le journal des versions dans la langue affichée : `versions` est `null` tant
// qu'il n'est pas arrivé, `echec` dit que la demande a échoué.
export function useJournal(langue: Langue): { versions: Release[] | null; echec: boolean; reessayer: () => void } {
  const [, setArrive] = useState<Langue | null>(null);
  const [manque, setManque] = useState<Langue | null>(null);
  const echec = manque === langue;
  useEffect(() => {
    if (echec || journalCharge(langue)) return;
    let actif = true;
    chargerJournal(langue).then(
      () => actif && setArrive(langue),
      () => actif && setManque(langue)
    );
    return () => {
      actif = false;
    };
  }, [langue, echec]);
  const versions = journalCharge(langue);
  return { versions, echec: echec && !versions, reessayer: () => setManque(null) };
}
