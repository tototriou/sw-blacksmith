import { useEffect, useState } from 'react';
import { chargerJournal, journalCharge, type Release } from '../data/journal';
import type { Langue } from '../i18n/langue';

// Le journal des versions dans la langue affichée, `null` tant qu'il arrive.
export function useJournal(langue: Langue): Release[] | null {
  const [, setArrive] = useState<Langue | null>(null);
  useEffect(() => {
    if (journalCharge(langue)) return;
    let actif = true;
    // Un échec (hors ligne) laisse la liste vide ; le lien GitHub reste en tête.
    chargerJournal(langue).then(() => actif && setArrive(langue), () => {});
    return () => {
      actif = false;
    };
  }, [langue]);
  return journalCharge(langue);
}
