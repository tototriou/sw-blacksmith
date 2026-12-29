// Banc navigateur : un rendu d'App qui ne concerne pas la page ouverte ne la redessine pas.
// Monté par `navigateurOptimizer` ; les contrôles sont dans pages-stables.test.ts.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import App from '../../src/App';
import { chargerToutesLesPages } from '../../src/pages/chargeurs';
import { useGestionnaire, useApiStable } from '../../src/hooks/useStable';
import { useEffect, useState } from 'react';
import compte from '../fixtures/compte-miniature.json';

type Fibre = { type: unknown; memoizedProps: Record<string, unknown>; child: Fibre | null; sibling: Fibre | null };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ADRESSES = [
  '#/', '#/rta', '#/rta/ami', '#/siege/defense', '#/siege/offense', '#/siege/recommandations', '#/siege/statistiques', '#/arene/defense',
  '#/arene-dimensionnelle/defense', '#/arene-dimensionnelle/runes', '#/compte/monstres', '#/compte/runes/liste', '#/compte/artefacts/liste',
  '#/compte/objectifs/reglage', '#/compte/equipes', '#/outils/optimizer', '#/outils/speed-tuning', '#/bestiary', '#/mecaniques', '#/releases',
  '#/telecharger', '#/bot-discord', '#/sw-exporter', '#/parametres',
];

// Les props de la page affichée, telles que React les garde : l'objet reste LE
// MÊME tant que `memo` l'a laissée tranquille.
function propsDeLaPage(racine: HTMLElement): Record<string, unknown>[] {
  const cle = Object.keys(racine).find((k) => k.startsWith('__reactContainer$'))!;
  const depart = (racine as unknown as Record<string, { stateNode: { current: Fibre } }>)[cle].stateNode.current;
  const trouvees: Record<string, unknown>[] = [];
  const pile: (Fibre | null)[] = [depart];
  while (pile.length) {
    const f = pile.pop();
    if (!f) continue;
    if (typeof f.type === 'function' && f.type.name === 'ALaDemande') trouvees.push(f.memoizedProps);
    pile.push(f.sibling, f.child);
  }
  return trouvees;
}

export async function scenario(): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [];
  localStorage.clear();
  const ids = [...new Set((compte as { unit_list: { unit_master_id: number }[] }).unit_list.map((u) => u.unit_master_id))];
  const monstres = ids.map((com2usId, i) => ({
    id: i + 1, com2usId, name: `Monstre ${i + 1}`, element: 'fire', archetype: 'attack', stars: 6, naturalStars: 5, secondAwaken: false, image: null,
    stats: { hp: 10000, attack: 800, defense: 700, speed: 101, critRate: 15, critDamage: 50, resistance: 15, accuracy: 0 }, leaderSkill: null,
  }));
  globalThis.fetch = async (url) => (String(url).endsWith('data/monsters.json')
    ? new Response(JSON.stringify({ monsters: monstres, meta: { source: 'live' } }))
    : new Response('{}', { status: 404 }));
  await chargerToutesLesPages();
  const element = document.getElementById('racine')!;
  const racine = createRoot(element);
  flushSync(() => racine.render(<App />));
  await pause(150);
  // Un compte à l'écran : sans lui, les pages du compte n'affichent que leur invite.
  const champs = [...document.querySelectorAll<HTMLInputElement>('input[type=file]')];
  const champ = champs[champs.length - 1];
  const fichier = new DataTransfer();
  fichier.items.add(new File([JSON.stringify(compte)], 'compte.json', { type: 'application/json' }));
  champ.files = fichier.files;
  champ.dispatchEvent(new Event('change', { bubbles: true }));
  await pause(300);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  // Le message d'import s'efface seul : c'est un rendu d'App, mais un seul.
  for (const adresse of ADRESSES) {
    location.hash = adresse;
    await pause(120);
    const avant = propsDeLaPage(element);
    const palettes = document.querySelectorAll('[role=dialog]').length;
    flushSync(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); });
    await pause(30);
    const ouverte = document.querySelectorAll('[role=dialog]').length > palettes;
    const apres = propsDeLaPage(element);
    const neuves = avant.flatMap((props, i) => (apres[i] === props ? [] : Object.keys(props).filter((k) => !Object.is(props[k], apres[i]?.[k]))));
    preuves.push([ouverte && avant.length === 1 && apres[0] === avant[0],
      `${adresse} : la palette s'ouvre (${ouverte}), la page ne se redessine pas (props neuves : ${neuves.join(', ') || 'aucune'})`]);
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await pause(30);
  }
  racine.unmount();

  // Les deux outils de l'identité stable (src/hooks/useStable.ts).
  const vus: { api: { n: number; lire: () => number }; geste: () => number }[] = [];
  let changer: ((n: number) => void) | null = null, redessiner: (() => void) | null = null;
  function Temoin() {
    const [n, setN] = useState(1);
    const [autre, setAutre] = useState(0);
    const api = useApiStable({ n, lire: () => n });
    const geste = useGestionnaire(() => n * 100 + autre);
    useEffect(() => { vus.push({ api, geste }); });
    changer = setN; redessiner = () => setAutre((a) => a + 1);
    return null;
  }
  const seconde = createRoot(element);
  flushSync(() => seconde.render(<Temoin />));
  flushSync(() => redessiner!());
  flushSync(() => changer!(2));
  await pause(20);
  preuves.push([vus.length === 3 && vus[0].api === vus[1].api, 'useApiStable : le même objet tant que ses valeurs ne changent pas']);
  preuves.push([vus[2].api !== vus[1].api && vus[2].api.lire() === 2, '… un objet neuf, aux fonctions à jour, dès que l’une change']);
  preuves.push([vus[0].geste === vus[2].geste && vus[0].geste() === 201, 'useGestionnaire : la même fonction, qui exécute sa dernière version']);
  seconde.unmount();
  return preuves;
}
