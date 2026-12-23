import { useCallback, useEffect, useState } from 'react';
import { Monster, MonstersPayload } from '../types';

export type LoadState = 'loading' | 'live' | 'demo' | 'error';

export interface UseMonsters {
  monsters: Monster[];
  loadState: LoadState;
  generatedAt: string | null;
  reload: () => void;
}

// Lit public/data/monsters.json (même origine → jamais de CORS).
//
// ⚠️ `no-cache`, ni `no-store` ni le cache par défaut : le navigateur garde le
// fichier mais demande au serveur s'il a changé. Inchangé, la réponse est un 304
// sans corps ; après une actualisation des données, le nouveau fichier arrive
// dès l'ouverture suivante.
export async function chargerMonstres(): Promise<MonstersPayload> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/monsters.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Charge les monstres et expose l'état de chargement. Partagé par le Bestiaire
// et la page RTA.
export function useMonsters(): UseMonsters {
  const [monsters, setMonsters] = useState<Monster[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoadState('loading');
    try {
      const payload = await chargerMonstres();
      setMonsters(payload.monsters);
      setGeneratedAt(payload.meta?.generated_at ?? null);
      setLoadState(payload.meta?.source === 'live' ? 'live' : 'demo');
    } catch (err) {
      console.error('Impossible de charger data/monsters.json', err);
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { monsters, loadState, generatedAt, reload };
}
