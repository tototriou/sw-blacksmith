// Banc navigateur : un conflit avec un salon, réglé dès qu'il est détecté (RecoBoard.tsx).
// Les vrais effets de la page — un rendu serveur ne les joue pas. Monté par
// `navigateurOptimizer` ; les contrôles sont dans recos-conflit.test.ts. Données fabriquées.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import RecoBoard from '../../src/components/siege/RecoBoard';
import { useSiegeRecos, type UseRecoState } from '../../src/hooks/useSiegeRecos';
import { useSiegeState } from '../../src/hooks/useSiegeState';
import { ecrireDifferees, setPersistence, viderMiroir } from '../../src/hooks/usePersistence';
import { fr } from '../../src/i18n/fr';
import { recoLiee, recevoirVersion, type SalonAccessible, type VersionValide } from '../../src/lib/recoDiscord';
import { FournisseurNotification } from '../../src/ui/Notification';
import { emptyRecoSlot, type Reco, type RecoDeck, type RecoPayload } from '../../src/types';

const salon = (n: number): SalonAccessible => ({ serveurId: 'G', salonId: `C${n}`, nomServeur: 'Guilde', nomSalon: `recos-${n}`, ecrire: true });
const deck = (ids: number[], note = ''): RecoDeck => ({ name: '', note, counters: [], slots: ids.map((id) => ({ ...emptyRecoSlot(), com2usId: id, name: `M${id}` })) });
const contenu = (decks: RecoDeck[]): RecoPayload => ({ name: 'Défenses', author: 'Toto', note: '', decks });
const version = (jour: number, decks: RecoDeck[]): VersionValide => ({ messageId: `m${jour}`, date: new Date(Date.UTC(2026, 10, jour)).toISOString(), reco: contenu(decks) });
const A = deck([1, 2, 3]);
const liee = (n: number, jour = 10): Reco => recoLiee(salon(n), version(jour, [A]), () => `r${n}`);
const annotee = (r: Reco): Reco => ({ ...r, decks: [deck([1, 2, 3], 'à moi')] });

let recos: UseRecoState;
let siege: ReturnType<typeof useSiegeState>;
function Banc() {
  recos = useSiegeRecos();
  siege = useSiegeState('offense');
  return (
    <RecoBoard
      recos={recos} monsters={[]} builds={[]} teams={[]} copies6={new Map()} offense={siege} equipesEnregistrees={[]}
      menuOuvert={false} onFermerMenu={() => {}} compteCharge={false} onImporterEquipe={() => { throw new Error('action non attendue'); }} sourcesOptimizer={null as never}
    />
  );
}
const pause = () => new Promise((r) => setTimeout(r, 80));
async function geste(action: () => void) {
  flushSync(action);
  await pause();
}
const fenetre = () => document.querySelector<HTMLElement>('[data-dialogue-fusion]');
const bouton = (nom: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].filter((b) => b.textContent?.trim() === nom);
const etat = (id: string) => recos.state.recos.find((r) => r.id === id)!;
const lire = (n: number, v: VersionValide) => geste(() => void recos.synchroniserDiscord([salon(1), salon(2)], new Map([[`C${n}`, v]])));
const f = fr.recosDiscord.fusion;

export async function scenario(): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [];
  const verifier = (v: boolean, m: string) => preuves.push([v, m]);
  globalThis.fetch = async () => new Response('{}', { status: 404 });
  const monter = async (liste: Reco[]) => {
    localStorage.clear();
    viderMiroir();
    setPersistence(true);
    localStorage.setItem('swblacksmith-siege-recos-v1', JSON.stringify({ recos: liste }));
    const racine = createRoot(document.getElementById('racine')!);
    await geste(() => racine.render(<StrictMode><FournisseurNotification><Banc /></FournisseurNotification></StrictMode>));
    return racine;
  };

  // Rien à choisir : fusionné tout de suite, sans fenêtre.
  let racine = await monter([{ ...liee(1), decks: [deck([1, 2, 3], 'à moi')] }, liee(2)]);
  verifier(!fenetre(), 'sans conflit : aucune fenêtre');
  await lire(1, version(11, [A, deck([4, 5, 6])]));
  verifier(!fenetre() && !etat('r1').lien?.enAttente && etat('r1').decks.map((d) => d.note).join('|') === 'à moi|', 'un changement de chaque côté : fusionné seul, rien de perdu');
  verifier((document.body.textContent ?? '').includes(fr.recosDiscord.notif.fusionneeSeule('recos-1')), 'et c’est dit');

  // Plus ancienne que la base : jamais sans demander.
  await lire(1, version(9, [A]));
  verifier(!!fenetre(), 'une version plus ancienne : la fenêtre s’ouvre, même sans rien à choisir');
  await geste(() => racine.unmount());

  // Un choix à faire : la fenêtre s'ouvre, et suit l'état.
  racine = await monter([annotee(liee(1)), annotee(liee(2))]);
  await lire(1, version(11, [deck([1, 2, 3], 'du salon')]));
  verifier(!!fenetre()?.textContent?.includes('du salon'), 'le même deck changé des deux côtés : la fenêtre s’ouvre à la lecture');
  await geste(() => bouton(f.leur)[0].click());
  verifier(bouton(f.appliquer)[0].disabled === false, 'le choix fait : « Appliquer » s’active');
  await lire(1, version(12, [deck([1, 2, 3], 'encore changé')]));
  verifier(!!fenetre()?.textContent?.includes('encore changé') && bouton(f.appliquer)[0].disabled, 'une version plus récente arrive, fenêtre ouverte : c’est elle qui est montrée, le choix repart de zéro');
  await lire(2, version(11, [deck([1, 2, 3], 'de l’autre salon')]));
  await geste(() => bouton(f.leur)[0].click());
  await geste(() => bouton(f.appliquer)[0].click());
  verifier(etat('r1').decks[0].note === 'encore changé' && etat('r1').lien?.base.messageId === 'm12', 'appliquée : le choix porte sur la version montrée');
  verifier(!!fenetre()?.textContent?.includes('de l’autre salon'), 'un second conflit : sa fenêtre suit aussitôt');
  await geste(() => bouton(f.plusTard)[0].click());
  verifier(!fenetre() && !!etat('r2').lien?.enAttente, '« Plus tard » : rien n’est décidé, la fenêtre ne revient pas aussitôt');
  const resoudre = () => document.querySelector<HTMLButtonElement>('[data-bandeau-conflits] button');
  verifier(resoudre()?.textContent?.trim() === fr.recosDiscord.conflits.resoudre(1), 'le bandeau en tête de page propose de résoudre, toutes provenances');
  await geste(() => resoudre()!.click());
  verifier(!!fenetre()?.textContent?.includes('de l’autre salon'), 'son bouton rouvre la fenêtre');
  await geste(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  verifier(!fenetre() && !!resoudre(), 'refermée par Échap : le bandeau reste');
  await lire(2, version(13, [deck([1, 2, 3], 'nouvelle')]));
  verifier(!!fenetre()?.textContent?.includes('nouvelle'), 'une version suivante la rouvre');
  await geste(() => racine.unmount());

  // Deux conflits remis à plus tard : le bandeau les enchaîne, et disparaît avec le dernier.
  racine = await monter([annotee(liee(1)), annotee(liee(2))]);
  await lire(1, version(11, [deck([1, 2, 3], 'un')]));
  await geste(() => bouton(f.plusTard)[0].click());
  await lire(2, version(11, [deck([1, 2, 3], 'deux')]));
  await geste(() => bouton(f.plusTard)[0].click());
  verifier(resoudre()?.textContent?.trim() === fr.recosDiscord.conflits.resoudre(2), 'deux conflits : le bandeau le dit');
  await geste(() => resoudre()!.click());
  for (const note of ['un', 'deux']) {
    verifier(!!fenetre()?.textContent?.includes(`« ${note} »`), `le conflit « ${note} » s’ouvre à son tour`);
    await geste(() => bouton(f.leur)[0].click());
    await geste(() => bouton(f.appliquer)[0].click());
  }
  verifier(!fenetre() && !resoudre(), 'tout est résolu : plus de fenêtre ni de bandeau');
  await geste(() => racine.unmount());

  // Choisir une version ET la retoucher, dans la fenêtre.
  const ecrire = async (champ: HTMLTextAreaElement | HTMLInputElement, v: string) => geste(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(champ), 'value')!.set!.call(champ, v);
    champ.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const crayon = (nom: string) => document.querySelector<HTMLButtonElement>(`[role="dialog"] button[aria-label="${nom}"]`)!;
  const editeur = () => document.querySelector<HTMLElement>('[data-edition-fusion]');
  racine = await monter([annotee(liee(1))]);
  await lire(1, version(11, [deck([1, 2, 3], 'du salon')]));
  // La fenêtre s'ouvre en s'animant : on mesure une fois qu'elle est posée.
  await new Promise((r) => setTimeout(r, 600));
  const avant = crayon(f.editer(f.leur)).getBoundingClientRect();
  await geste(() => crayon(f.editer(f.leur)).click());
  await new Promise((r) => setTimeout(r, 300));
  const apres = crayon(f.terminer(f.leur)).getBoundingClientRect();
  verifier(!!editeur() && bouton(f.appliquer)[0].disabled === false, '✎ : la version est choisie et son éditeur s’ouvre, d’un geste');
  verifier(Math.abs(avant.x - apres.x) < 1 && Math.abs(avant.y - apres.y) < 1, `le bouton touché ne bouge pas (${avant.x},${avant.y} → ${apres.x},${apres.y})`);
  await ecrire(editeur()!.querySelector('textarea')!, 'retouchée ici');
  verifier(etat('r1').decks[0].note === 'à moi', 'rien n’est écrit dans la recommandation avant « Appliquer »');
  verifier(!!fenetre()!.querySelector('[data-version-retenue]')?.textContent?.includes('retouchée ici'), 'le résumé suit la retouche');
  const choixTour = [...editeur()!.querySelectorAll('[data-choix-tour]')].map((x) => [...x.querySelectorAll('button')].find((b) => b.textContent?.trim() === '1')!);
  await geste(() => choixTour[1].click());
  await geste(() => bouton(f.mien)[0].click());
  verifier(!editeur(), 'l’autre version choisie : l’éditeur se ferme');
  await geste(() => bouton(f.leur)[0].click());
  verifier(!!fenetre()!.querySelector('[data-version-retenue]')?.textContent?.includes('retouchée ici'), 'revenir sur le premier choix : la retouche est toujours là');
  await geste(() => bouton(f.plusTard)[0].click());
  await geste(() => racine.render(<StrictMode><FournisseurNotification><Banc /></FournisseurNotification></StrictMode>));
  verifier(!fenetre() && etat('r1').decks[0].note === 'à moi', '« Plus tard » : rien n’est appliqué');
  await geste(() => racine.unmount());
  racine = await monter([annotee(liee(1))]);
  await lire(1, version(11, [deck([1, 2, 3], 'du salon')]));
  await geste(() => crayon(f.editer(f.leur)).click());
  await ecrire(editeur()!.querySelector('textarea')!, 'retouchée ici');
  await geste(() => [...editeur()!.querySelectorAll('[data-choix-tour]')][1].querySelectorAll('button')[1].click());
  await geste(() => bouton(f.appliquer)[0].click());
  verifier(!fenetre() && etat('r1').decks[0].note === 'retouchée ici' && etat('r1').decks[0].slots[1].tour === 1 && etat('r1').lien?.base.messageId === 'm11', '« Appliquer » : la version du salon, avec ses retouches');
  await geste(() => racine.unmount());

  // Le bouton d'annulation, et un texte.
  racine = await monter([{ ...annotee(liee(1)), name: 'Mon nom' }]);
  await lire(1, { ...version(11, [deck([1, 2, 3], 'à moi')]), reco: { ...contenu([deck([1, 2, 3], 'à moi')]), name: 'Nom du salon' } });
  await geste(() => crayon(f.editer(f.leur)).click());
  const champ = () => fenetre()!.querySelector<HTMLInputElement>('input[type="text"]')!;
  await ecrire(champ(), 'Nom retouché');
  const annuler = [...document.querySelectorAll<HTMLButtonElement>(`[role="dialog"] button[aria-label="${fr.carteReco.annulerModifs}"]`)].filter((b) => getComputedStyle(b).visibility !== 'hidden');
  verifier(annuler.length === 1, '« Annuler les modifications » : sur la seule version retouchée');
  await geste(() => annuler[0].click());
  verifier(champ().value === 'Nom du salon', 'il remet la version telle qu’elle est arrivée');
  await ecrire(champ(), 'Nom retouché');
  await geste(() => bouton(f.appliquer)[0].click());
  verifier(etat('r1').name === 'Nom retouché', 'un texte se retouche aussi');
  await geste(() => racine.unmount());

  // Un conflit resté de la dernière fois.
  racine = await monter([recevoirVersion(annotee(liee(1)), salon(1), version(11, [deck([1, 2, 3], 'du salon')]))]);
  verifier(!!fenetre(), 'un conflit en attente : la fenêtre s’ouvre à l’arrivée sur la page');
  await geste(() => racine.unmount());
  // L'écriture est regroupée ; quitter la page écrit ce qui attend.
  racine = await monter([liee(1)]);
  const disque = () => localStorage.getItem('swblacksmith-siege-recos-v1') ?? '';
  ecrireDifferees();
  verifier(disque().includes('"identique":true'), 'non modifiée : la version du salon n’est pas écrite deux fois');
  flushSync(() => recos.setMeta('r1', { note: 'tapé' }));
  verifier(!disque().includes('tapé'), 'pendant la frappe : rien n’est écrit');
  window.dispatchEvent(new Event('pagehide'));
  verifier(disque().includes('tapé'), 'la page se ferme aussitôt : la frappe est écrite');
  await geste(() => racine.unmount());

  return preuves;
}
