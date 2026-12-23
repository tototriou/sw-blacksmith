// Banc navigateur : le bandeau du salon qu'on regarde, dans les deux vues (RecoBoard.tsx).
// Choisir un salon et changer de vue sont des gestes : un rendu serveur ne les joue pas. Monté
// par `navigateurOptimizer` ; les contrôles sont dans recos-bandeau-salon.test.ts. Données fabriquées.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import RecoBoard from '../../src/components/siege/RecoBoard';
import { useSiegeRecos } from '../../src/hooks/useSiegeRecos';
import { useSiegeState } from '../../src/hooks/useSiegeState';
import { setPersistence, viderMiroir } from '../../src/hooks/usePersistence';
import { fr } from '../../src/i18n/fr';
import { recoLiee } from '../../src/lib/recoDiscord';
import { FournisseurNotification } from '../../src/ui/Notification';
import { emptyRecoSlot, type Reco, type RecoDeck } from '../../src/types';

const deck = (note = ''): RecoDeck => ({
  name: '', note, counters: [{ monsters: [4, 5, 6].map((id) => ({ com2usId: id, name: `M${id}` })), note: '' }],
  slots: [1, 2, 3].map((id) => ({ ...emptyRecoSlot(), com2usId: id, name: `M${id}` })),
});
const liee = (n: number, modifiee: boolean): Reco => {
  const r = recoLiee(
    { serveurId: 'G', salonId: `C${n}`, nomServeur: 'Guilde', nomSalon: `recos-${n}`, ecrire: true },
    { messageId: `m${n}`, date: '2026-11-10T10:00:00Z', reco: { name: `Défenses ${n}`, author: 'Toto', note: '', decks: [deck()] } },
    () => `r${n}`,
  );
  return modifiee ? { ...r, decks: [deck('à moi')] } : r;
};

function Banc() {
  const recos = useSiegeRecos();
  const siege = useSiegeState('offense');
  return (
    <RecoBoard
      recos={recos} monsters={[]} builds={[]} teams={[]} copies6={new Map()} offense={siege} equipesEnregistrees={[]}
      menuOuvert={false} onFermerMenu={() => {}} compteCharge={false} onImporterEquipe={() => { throw new Error('action non attendue'); }} sourcesOptimizer={null as never}
    />
  );
}
async function geste(action: () => void) {
  flushSync(action);
  await new Promise((r) => setTimeout(r, 80));
}
// Les contrôles existent en deux exemplaires (téléphone, ordinateur) : celui qu'on voit.
const visible = (e: Element) => e.getBoundingClientRect().width > 0;
const cliquer = (nom: string) => geste(() => {
  const b = [...document.querySelectorAll<HTMLButtonElement>('button')].find((x) => visible(x) && (x.textContent ?? '').trim().startsWith(nom));
  if (!b) throw new Error(`bouton introuvable : ${nom}`);
  b.click();
});
const bandeaux = () => [...document.querySelectorAll<HTMLElement>('[data-bandeau-salon]')].filter(visible);
const publier = () => bandeaux().flatMap((x) => [...x.querySelectorAll('button')]).filter((b) => visible(b) && b.textContent?.trim() === fr.recosDiscord.publier);
const haut = () => bandeaux()[0]?.getBoundingClientRect().top;

export async function scenario(): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [];
  const verifier = (v: boolean, m: string) => preuves.push([v, m]);
  globalThis.fetch = async () => new Response('{}', { status: 404 });
  localStorage.clear();
  viderMiroir();
  setPersistence(true);
  localStorage.setItem('swblacksmith-siege-recos-v1', JSON.stringify({ recos: [liee(1, true), liee(2, false)] }));
  const racine = createRoot(document.getElementById('racine')!);
  await geste(() => racine.render(<StrictMode><FournisseurNotification><Banc /></FournisseurNotification></StrictMode>));
  const vues = fr.recos.vues;

  verifier(!!document.querySelector('[data-volet-defenses]') && bandeaux().length === 0, '« Toutes », vue Défenses : pas de bandeau de salon');
  await cliquer('recos-1');
  const volet = document.querySelector('[data-volet-defenses]');
  verifier(bandeaux().length === 1 && publier().length === 1, 'un salon choisi, vue Défenses : son bandeau, avec « Publier »');
  verifier(!!volet && bandeaux()[0]?.getBoundingClientRect().bottom <= volet.getBoundingClientRect().top, 'le bandeau est au-dessus du volet, sans le recouvrir');
  verifier(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'rien ne déborde en largeur');
  const avant = haut();

  await cliquer(vues.attaque.label);
  verifier(!!document.querySelector('[data-volet-decks]') && bandeaux().length === 1 && publier().length === 1, 'vue Decks : le même bandeau, une seule fois');
  verifier(haut() === avant, `changer de vue ne le déplace pas (${avant} → ${haut()})`);
  await cliquer(vues.defense.label);

  // Rien n'est retenu par « Modifiés » dans l'autre salon : la page le dit, le bandeau reste.
  await cliquer(fr.recos.modifies(1));
  await cliquer('recos-2');
  verifier(!!document.querySelector('[data-modifies-vide]') && publier().length === 1, 'liste vidée par « Modifiés » : le bandeau reste');
  await geste(() => racine.unmount());
  return preuves;
}
