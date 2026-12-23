import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import App from '../../src/App';
import { saveAccount } from '../../src/lib/accountStore';
import { creerEquipe } from '../../src/lib/equipesEnregistrees';
import { enregistrerEquipes } from '../../src/lib/equipesStore';
import { runesUtiliseesVides } from '../../src/lib/importAccount';
import { reinitialiserSticky } from '../../src/hooks/useStickyState';
import { setPersistence, viderMiroir } from '../../src/hooks/usePersistence';
import type { GearSet, Monster } from '../../src/types';

// Le vrai App sur « Mes équipes », assez d'équipes pour que la page défile :
// les gestes et les mesures sont dans export-optimizer-defile.test.ts.
const gear: GearSet = { base: { hp: 10000, atk: 800, def: 700, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 }, runes: [], artifacts: [] };
const monstres: Monster[] = [1, 2, 3].map(id => ({ id, com2usId: 10200 + id, name: `Allié ${id}`, element: 'water', archetype: 'attack',
  stars: 6, naturalStars: 5, secondAwaken: false, image: null,
  stats: { hp: 10000, attack: 800, defense: 700, speed: 100, critRate: 15, critDamage: 50, resistance: 15, accuracy: 0 }, leaderSkill: null }));

export async function scenario(): Promise<void> {
  localStorage.clear(); viderMiroir(); reinitialiserSticky(''); setPersistence(true);
  const compte = await saveAccount({ box: monstres.map(m => ({ unitId: m.id as number, com2usId: m.com2usId!, stars: 6, level: 40, gear })),
    runes: [], artifacts: [], relics: [], crafts: [], usedRuneIds: runesUtiliseesVides(), relicUsageById: {}, runeMarkerLabels: {}, exportedAt: null, wizardName: 'Synthétique' });
  const equipes = await enregistrerEquipes(Array.from({ length: 40 }, (_, i) => ({
    ...creerEquipe(`e${i}`, 'arene/offense', `Équipe ${i + 1}`, new Date(2026, 0, 1)),
    monstres: monstres.map(m => ({ uid: `e${i}-${m.id}`, com2usId: m.com2usId!, unitId: m.id as number, provenance: 'porte' as const, equipement: gear })),
  })));
  if (!compte || !equipes) throw new Error('Compte ou équipes synthétiques non enregistrés.');
  globalThis.fetch = async url => {
    if (!String(url).endsWith('data/monsters.json')) return new Response('{}', { status: 404 });
    const reponse = new Response('{}');
    reponse.json = async () => ({ monsters: monstres, meta: { source: 'live' } });
    return reponse;
  };
  location.hash = '#/compte/equipes/liste';
  // L'app se place elle-même : sans la marge que le banc commun donne à une page seule.
  const racine = document.getElementById('racine')!;
  racine.style.paddingTop = '0';
  flushSync(() => createRoot(racine).render(<App />));
}
