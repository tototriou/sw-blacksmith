// Banc navigateur : les vraies pages qui lisent Discord, ouvertes l'une après l'autre sur les
// recommandations de l'app, devant un service simulé qui compte ses requêtes. Monté par
// `navigateurOptimizer` ; les contrôles sont dans discord-pages.test.ts. Données fabriquées.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import RecoBoard from '../../src/components/siege/RecoBoard';
import SiegeStatistiques from '../../src/components/siege/SiegeStatistiques';
import SettingsPage from '../../src/pages/SettingsPage';
import { useSiegeRecos, type UseRecoState } from '../../src/hooks/useSiegeRecos';
import { useSiegeState } from '../../src/hooks/useSiegeState';
import { setDiscordActif } from '../../src/hooks/useReglagesDiscord';
import { fr } from '../../src/i18n/fr';
import { etatDiscord, FRAICHEUR_MS } from '../../src/lib/etatDiscord';
import { FournisseurNotification } from '../../src/ui/Notification';
import { emptyRecoSlot, type RecoPayload } from '../../src/types';

type Page = 'recos' | 'statistiques' | 'parametres' | 'recos+statistiques' | 'aucune';
let recos: UseRecoState;
function App({ page }: { page: Page }) {
  recos = useSiegeRecos();
  const siege = useSiegeState('offense');
  return (
    <>
      {page.startsWith('recos') && (
        <RecoBoard
          recos={recos} monsters={[]} builds={[]} teams={[]} copies6={new Map()} offense={siege} equipesEnregistrees={[]}
          menuOuvert={false} onFermerMenu={() => {}} compteCharge={false} onImporterEquipe={() => { throw new Error('action non attendue'); }} sourcesOptimizer={null as never}
        />
      )}
      {page.endsWith('statistiques') && <SiegeStatistiques monsters={[]} recos={recos} />}
      {page === 'parametres' && <SettingsPage section="discord" recos={recos} onImport={() => {}} />}
    </>
  );
}

const reco = (name: string): RecoPayload => ({ name, author: 'Toto', note: '', decks: [{ name: '', note: '', counters: [], slots: [1, 2, 3].map((id) => ({ ...emptyRecoSlot(), com2usId: id, name: `M${id}` })) }] });
const pause = () => new Promise((r) => setTimeout(r, 80));

export async function scenario(): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [];
  const verifier = (v: boolean, m: string) => preuves.push([v, m]);

  let appels: string[] = [];
  let message = '11';
  let session = true;
  let retenir: Promise<void> | null = null;
  const utilisateur = { id: 'U', nom: 'Toto' };
  const serveurs = [{ id: 'G', nom: 'Guilde', icone: null, botAdmin: false, salons: [{ id: '1', nom: 'blacksmith-reco', ecrire: true }] }];
  globalThis.fetch = async (entree) => {
    const url = new URL(String(entree), 'http://optimizer.test');
    const route = url.pathname.replace('/api/discord/', '');
    if (!url.pathname.startsWith('/api/discord/')) return new Response('{}', { status: 404 });
    appels.push(route + url.search);
    const r = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status });
    if (route === 'tout') {
      await retenir;
      if (!session) return r({ connecte: false }, 401);
      const connus = (url.searchParams.get('connus') ?? '').split(',');
      const v = { messageId: message, date: `2026-12-${message}T00:00:00Z` };
      return r({ utilisateur, serveurs, versions: { 1: connus.includes(message) ? { ...v, inchangee: true } : { ...v, reco: reco(`Version ${message}`) } } });
    }
    return r({ utilisateur, serveurs: [] });
  };
  const lectures = () => appels.filter((a) => a.startsWith('tout'));
  const index = () => appels.filter((a) => a === 'sieges');

  let decalage = 0;
  const vraie = Date.now;
  Date.now = () => vraie() + decalage;

  localStorage.clear();
  setDiscordActif(true);
  const racine = createRoot(document.getElementById('racine')!);
  const ouvrir = async (page: Page) => {
    appels = [];
    flushSync(() => racine.render(<StrictMode><FournisseurNotification><App page={page} /></FournisseurNotification></StrictMode>));
    await pause();
  };
  const noms = () => recos.state.recos.map((r) => r.name).join('|');

  await ouvrir('recos');
  verifier(lectures().join() === 'tout' && noms() === 'Version 11', `première page : les salons sont lus une fois (${lectures().join(' ')} · ${noms()})`);
  await ouvrir('statistiques');
  verifier(lectures().length === 0 && index().length > 0, `Statistiques, aussitôt après : les salons ne se relisent pas, l’index des sièges se lit (${appels.join(' ')})`);
  await ouvrir('parametres');
  verifier(lectures().length === 0 && (document.body.textContent ?? '').includes('Toto'), 'Paramètres › Discord : pas de relecture, le compte est affiché');
  await ouvrir('recos');
  verifier(lectures().length === 0 && etatDiscord().statut === 'connecte', 'retour aux Recommandations : toujours pas');

  // « Actualiser » relit toujours, et ne redemande pas ce qui est déjà là.
  const actualiser = () => document.querySelector<HTMLButtonElement>(`button[aria-label="${fr.recosDiscord.compte.actualiserAide}"]`)!;
  flushSync(() => actualiser().click());
  await pause();
  verifier(lectures().join() === 'tout?connus=11' && noms() === 'Version 11', `« Actualiser » relit, en disant la version connue ; rien ne change (${lectures().join(' ')} · ${noms()})`);

  // Passé la fenêtre, l'ouverture relit, et une nouvelle version arrive.
  await ouvrir('aucune');
  decalage += FRAICHEUR_MS;
  message = '12';
  await ouvrir('statistiques');
  verifier(lectures().join() === 'tout?connus=11' && noms() === 'Version 12', `une minute plus tard : relu à l’ouverture, la nouvelle version arrive (${lectures().join(' ')} · ${noms()})`);
  // StrictMode joue deux fois l'effet du premier montage : deux demandes, pas quatre.
  verifier(index().length <= 2, `la relecture ne fait pas relire l’index des sièges une seconde fois (${index().length})`);

  // Une recommandation retirée de l'appareil revient à la page suivante, sans attendre.
  flushSync(() => recos.clearAll());
  await ouvrir('recos');
  verifier(lectures().length === 1 && noms() === 'Version 12', `« Tout effacer », puis une page : la recommandation du salon revient (${lectures().join(' ')} · ${noms()})`);

  // Deux pages côte à côte (écran partagé) : une seule lecture.
  await ouvrir('aucune');
  decalage += FRAICHEUR_MS;
  await ouvrir('recos+statistiques');
  verifier(lectures().length === 1, `deux pages ouvertes ensemble : une seule lecture (${lectures().length})`);

  // Un conflit resté en attente ne se règle pas sur une version périmée : la page dit « lecture »
  // dès son premier rendu, quand elle va relire.
  await ouvrir('aucune');
  flushSync(() => recos.setMeta(recos.state.recos[0].id, { note: 'à moi' }));
  message = '13';
  decalage += FRAICHEUR_MS;
  await ouvrir('parametres');
  verifier(recos.state.recos[0].lien?.enAttente?.messageId === '13', 'une version arrive sur une copie modifiée : elle attend la fusion');
  await ouvrir('aucune');
  decalage += FRAICHEUR_MS;
  let lacher = () => {};
  retenir = new Promise((r) => { lacher = r; });
  await ouvrir('recos');
  verifier(!!recos.state.recos[0].lien?.enAttente, 'page rouverte, lecture en route : le conflit attend sa fin');
  lacher();
  retenir = null;
  await pause();
  verifier(!recos.state.recos[0].lien?.enAttente && recos.state.recos[0].note === 'à moi' && recos.state.recos[0].name === 'Version 13',
    'lecture finie : il se règle, rien n’est perdu');

  // Session échue : Discord s'éteint, et plus rien ne part.
  session = false;
  flushSync(() => actualiser().click());
  // Un 401 se redemande une fois, après une seconde (`avecSecondEssai`).
  for (let i = 0; i < 100 && etatDiscord().statut !== 'inactif'; i++) await new Promise((r) => setTimeout(r, 50));
  verifier(etatDiscord().statut === 'inactif' && etatDiscord().utilisateur === null, 'session échue : Discord s’éteint pour toutes les pages');
  await ouvrir('statistiques');
  verifier(appels.length === 0, `Discord éteint : aucune requête (${appels.join(' ') || 'aucune'})`);

  Date.now = vraie;
  await ouvrir('aucune');
  return preuves;
}
