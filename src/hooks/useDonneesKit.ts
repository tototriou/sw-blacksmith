import { useEffect, useState } from 'react';
import { Monster } from '../types';
import { suivreDetails } from '../lib/monsterSkills';
import { kitVitesse, sortsVitesse } from '../lib/speedTuneKit';
import { passifsVitesse } from '../lib/speedTunePassif';
import { DonneesKit } from '../lib/speedTuneAuto';

// Charge, pour une poignée de monstres, ce que leurs kits disent de la vitesse
// (sort retenu, liste des sorts, passifs). ⚠️ Un seul endroit pour ce chargement :
// l'outil et le siège en ont besoin, et les fiches se mémorisent déjà — deux
// copies de cette boucle auraient surtout produit deux façons de rater le cache.
// Un monstre dont la fiche n'a pas pu être lue reste absent des données,
// jusqu'à ce qu'elle arrive (`suivreDetails`).
export function useDonneesKit(monstres: (Monster | null | undefined)[]): DonneesKit {
  const [donnees, setDonnees] = useState<DonneesKit>({
    kits: new Map(),
    sorts: new Map(),
    passifs: new Map(),
  });

  // La clé de dépendance : les identifiants, pas le tableau — il change à chaque
  // rendu du parent, la boucle repartirait sans fin.
  const ids = [
    ...new Set(monstres.map((m) => m?.com2usId).filter((id): id is number => id != null)),
  ].sort((a, b) => a - b);
  const cle = ids.join(',');

  useEffect(() => {
    const manquants = ids.filter((id) => !donnees.kits.has(id));
    if (manquants.length === 0) return;
    return suivreDetails(manquants, (fiches) => {
      setDonnees((prev) => ({
        kits: new Map([...prev.kits, ...fiches.map(([id, d]) => [id, kitVitesse(d)] as const)]),
        sorts: new Map([...prev.sorts, ...fiches.map(([id, d]) => [id, sortsVitesse(d)] as const)]),
        passifs: new Map([...prev.passifs, ...fiches.map(([id, d]) => [id, passifsVitesse(d)] as const)]),
      }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle]);

  return donnees;
}
