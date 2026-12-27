import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { lireEtatCalculateur, type EtatCalculateur } from '../lib/calculateurFiche';
import { chargerDetail, type DetailMonstre } from '../lib/monsterSkills';
import { lireTravail, saveLocal, usePersistence } from './usePersistence';

// L'état de l'écran du Calculateur de dégâts : les deux fiches, leurs réglages
// et l'état du défenseur. Conservé comme le reste du travail : par `saveLocal`,
// seulement si l'utilisateur a accepté de garder ses données. Relu au montage
// de la page (`lireTravail`) : il survit au changement de page.
export const CLE_CALCULATEUR_DEGATS = 'swblacksmith-calculateur-degats-v1';

export function useCalculateurDegats(): { etat: EtatCalculateur; setEtat: Dispatch<SetStateAction<EtatCalculateur>> } {
  const [etat, setEtat] = useState<EtatCalculateur>(() => lireEtatCalculateur(lireTravail(CLE_CALCULATEUR_DEGATS)));
  const persist = usePersistence();
  useEffect(() => {
    saveLocal(CLE_CALCULATEUR_DEGATS, JSON.stringify(etat));
  }, [etat, persist]);
  return { etat, setEtat };
}

/**
 * La fiche de compétences d'une espèce (`chargerDetail`, mémorisée pour la
 * session). `chargement` : elle a été demandée et n'est pas encore là ; la
 * fiche d'une autre espèce n'est jamais rendue à sa place.
 */
export function useDetailMonstre(com2usId: number | null): { detail: DetailMonstre | null; chargement: boolean } {
  const [charge, setCharge] = useState<{ pour: number; detail: DetailMonstre | null } | null>(null);
  useEffect(() => {
    if (com2usId == null) return;
    let vivant = true;
    chargerDetail(com2usId).then((detail) => {
      if (vivant) setCharge({ pour: com2usId, detail });
    });
    return () => {
      vivant = false;
    };
  }, [com2usId]);
  const pret = com2usId != null && charge?.pour === com2usId;
  return { detail: pret ? charge.detail : null, chargement: com2usId != null && !pret };
}
