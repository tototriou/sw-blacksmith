import { createRoot } from 'react-dom/client';
import { useDonneesKit } from '../../src/hooks/useDonneesKit';
import { useDonneesKitPlan } from '../../src/hooks/useZoneSpeedTune';
import type { PlanSpeedTune } from '../../src/lib/planSpeedTune';
import type { Monster } from '../../src/types';

// Les deux lectures de kits (outil et siège ; plan de l'Optimizer) dans un vrai
// navigateur, un monstre sur deux en échec au premier essai.
const monstre = (id: number): Monster => ({ id, com2usId: id, name: `Monstre ${id}`, element: 'fire', archetype: 'attack',
  stars: 6, naturalStars: 5, secondAwaken: false, image: null,
  stats: { hp: 10000, attack: 800, defense: 700, speed: 100, critRate: 15, critDamage: 50, resistance: 15, accuracy: 0 }, leaderSkill: null });
const monstres = [monstre(990101), monstre(990102)];
const bestiaire = new Map(monstres.map((m) => [m.id, m] as const));
// Seul ce que lit `useDonneesKitPlan` : le monstre de chaque ligne.
const plan = { lignes: monstres.map((m) => ({ monsterId: m.id })) } as unknown as PlanSpeedTune;

function Ecran() {
  const outil = useDonneesKit(monstres);
  const duPlan = useDonneesKitPlan(plan, bestiaire);
  return <p id="etat">{`outil ${[...outil.kits.keys()].join(',') || 'rien'} · plan ${duPlan ? [...duPlan.donnees.kits.keys()].sort().join(',') : 'attente'}`}</p>;
}

export async function scenario(): Promise<{ pendant: string; apres: string }> {
  let coupe = true;
  window.fetch = async (url) => {
    const id = Number(/(\d+)\.json$/.exec(String(url))![1]);
    if (coupe && id === 990102) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify({ com2usId: id, competences: [] }));
  };
  createRoot(document.getElementById('racine')!).render(<Ecran />);
  const texte = () => document.getElementById('etat')?.textContent ?? '';
  const jusqua = async (vrai: () => boolean) => {
    for (let i = 0; i < 400 && !vrai(); i++) await new Promise((r) => setTimeout(r, 25));
    return texte();
  };
  const pendant = await jusqua(() => texte().includes('990101'));
  coupe = false;
  return { pendant, apres: await jusqua(() => texte().includes('plan 990101')) };
}
