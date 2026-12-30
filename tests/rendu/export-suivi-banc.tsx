// Banc navigateur : l'app entière reçoit les exports du compte suivi (SuiviSwex, App.tsx),
// par un faux pont de l'application de bureau. Monté par `navigateurOptimizer` ; les contrôles
// sont dans export-suivi.test.ts.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import App from '../../src/App';
import { setPersistence, viderMiroir } from '../../src/hooks/usePersistence';
import { loadAccount } from '../../src/lib/accountStore';
import type { DemandeCompte, EquipesSwex, ExportSwex } from '../../src/lib/bureau';
import type { MarqueursJeu } from '../../src/lib/marqueursJeu';
import type { RtaState, SiegeState } from '../../src/types';
import compte from '../fixtures/compte-miniature.json';

type Export = Record<string, any>;
const pause = (ms = 120) => new Promise((r) => setTimeout(r, ms));
async function attendre(lire: () => boolean, quoi: string) {
  for (let i = 0; i < 80; i++) {
    if (lire()) return;
    await pause(60);
  }
  throw new Error(`Attendu absent : ${quoi} — ${(document.body.textContent ?? '').slice(0, 300)}`);
}
const lire = <T,>(cle: string) => JSON.parse(localStorage.getItem(cle) ?? 'null') as T;
const rta = () => lire<RtaState>('swblacksmith-rta-v1');
const defense = () => lire<SiegeState>('swblacksmith-siege-defense-v1');
const offense = () => lire<SiegeState>('swblacksmith-siege-offense-v1');

// Un pont où tout répond « rien », sauf les exports du dossier SW Exporter.
let donner: ((e: ExportSwex) => void) | null = null;
let donnerEquipes: ((e: EquipesSwex) => void) | null = null;
let donnerMarqueurs: ((m: MarqueursJeu | null) => void) | null = null;
const equipesLues: string[] = [];
const lus: number[] = [];
const prets: boolean[] = [];
// Les changements de compte demandés : « annulee », la page ne redémarre pas.
const changements: DemandeCompte[] = [];
function posePont() {
  const section = (surcharge: Record<string, unknown> = {}) =>
    new Proxy(surcharge, { get: (o, nom: string) => o[nom] ?? (nom.startsWith('sur') ? () => () => {} : async () => null) });
  const swex = section({
    surExport: (rappel: (e: ExportSwex) => void) => ((donner = rappel), () => {}),
    surEquipes: (rappel: (e: EquipesSwex) => void) => ((donnerEquipes = rappel), () => {}),
    surMarqueurs: (rappel: (m: MarqueursJeu | null) => void) => ((donnerMarqueurs = rappel), () => {}),
    equipesLues: (cle: string) => equipesLues.push(cle),
    pret: (incomplete: boolean) => prets.push(incomplete), lu: (m: number) => lus.push(m), dimensionLue: () => {},
  });
  const session = section({ changerCompte: async (d: DemandeCompte) => (changements.push(d), { issue: 'annulee' }) });
  const valeurs: Record<string, unknown> = { session, bureau: true, plateforme: 'linux', couleurs: () => {}, langue: () => {}, coeursPhysiques: async () => null, swex };
  (globalThis as { swblacksmithBureau?: unknown }).swblacksmithBureau = new Proxy(valeurs, { get: (o, nom: string) => o[nom] ?? section() });
}

export async function scenario(): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [];
  const verifier = (v: boolean, m: string) => preuves.push([v, m]);
  localStorage.clear();
  viderMiroir();
  setPersistence(true);
  posePont();
  const ids = [...new Set((compte as Export).unit_list.map((u: Export) => u.unit_master_id as number))] as number[];
  const monstres = [...ids, 999].map((com2usId, i) => ({
    id: i + 1, com2usId, name: `Monstre ${i + 1}`, element: 'fire', archetype: 'attack', stars: 6, naturalStars: 5, secondAwaken: false, image: null,
    stats: { hp: 10000, attack: 800, defense: 700, speed: 101, critRate: 15, critDamage: 50, resistance: 15, accuracy: 0 }, leaderSkill: null,
  }));
  globalThis.fetch = async (url) => (String(url).endsWith('data/monsters.json')
    ? new Response(JSON.stringify({ monsters: monstres, meta: { source: 'live' } }))
    : new Response('{}', { status: 404 }));
  location.hash = '#/siege/defense';
  const racine = createRoot(document.getElementById('racine')!);
  flushSync(() => racine.render(<App />));
  await attendre(() => donner !== null, 'l’abonnement aux exports');
  let t = 1;
  const recevoir = async (e: Export, nouveau = true, fichier = 'Testeur-1.json') => {
    flushSync(() => donner!({ texte: JSON.stringify(e), modifie: ++t, nouveau, fichier } satisfies ExportSwex));
    await pause();
  };

  // Le premier export, sur une page vide : tout.
  await recevoir(compte as Export);
  const spd = (s: SiegeState, i: number, j: number) => s.teams[i].slots[j].runeSpeed!;
  verifier(defense().teams.length === 2 && offense().teams.length > 0 && Object.keys(rta().entries).length > 0, 'une page vide : l’export remplit tout');
  const [d0, r0, o0] = [defense(), rta(), offense()];

  // Le travail : un lead, un tick, une section, une équipe composée.
  const cleRta = Object.keys(r0.entries)[0];
  racine.unmount();
  localStorage.setItem('swblacksmith-siege-defense-v1', JSON.stringify({ ...d0, teams: [...d0.teams.map((x, i) => (i === 0 ? { ...x, lead: 24, slots: x.slots.map((y, j) => (j === 0 ? { ...y, tick: 286 } : y)) } : x)), { id: 'main', slots: [0, 1, 2].map(() => ({ monsterId: null, runeSpeed: null, tick: 0, sets: [] })), lead: 0, tickAlertDismissed: false }] }));
  localStorage.setItem('swblacksmith-rta-v1', JSON.stringify({ ...r0, sections: ['energy', ...r0.sections], entries: { ...r0.entries, [cleRta]: { ...r0.entries[cleRta], section: 'energy' } } }));
  viderMiroir();
  donner = null;
  const racine2 = createRoot(document.getElementById('racine')!);
  flushSync(() => racine2.render(<App />));
  await attendre(() => donner !== null, 'le réabonnement');

  // Un nouvel export : une rune partagée par la RTA et le siège a pris 20 de VIT.
  const neuf = structuredClone(compte) as Export;
  for (const u of neuf.unit_list) for (const r of u.runes ?? []) if (r.rune_id === 1001) r.pri_eff = [8, 42];
  await recevoir(neuf);
  verifier(spd(defense(), 0, 0) === spd(d0, 0, 0) + 20, `siège, défense : la nouvelle vitesse (${spd(d0, 0, 0)} → ${spd(defense(), 0, 0)})`);
  // Le leader de l'attaque ne porte pas cette rune ; son second, si.
  verifier(spd(offense(), 0, 0) === spd(o0, 0, 0) && spd(offense(), 0, 1) === spd(o0, 0, 1) + 20, `siège, attaque : la nouvelle vitesse de qui porte la rune (${spd(o0, 0, 1)} → ${spd(offense(), 0, 1)})`);
  verifier(rta().entries[cleRta].runeSpeed === r0.entries[cleRta].runeSpeed! + 20, 'prépa RTA : la nouvelle vitesse');
  verifier(defense().teams[0].id === d0.teams[0].id && defense().teams[0].lead === 24 && defense().teams[0].slots[0].tick === 286 && defense().teams.some((x) => x.id === 'main'), 'lead, tick, identité et équipe composée gardés');
  verifier(rta().entries[cleRta].section === 'energy' && rta().sections.includes('energy'), 'le classement RTA gardé');
  verifier(lus.includes(t), 'l’export est marqué lu');

  // Un deck ajouté en jeu, un autre vidé.
  const decks = structuredClone(neuf);
  decks.guildsiege_defense_deck_unit_list = [neuf.guildsiege_defense_deck_unit_list[0], { deck_id: 3, unit_id_list: [101, 0, 0] }];
  await recevoir(decks);
  verifier(defense().teams.length === 3 && defense().teams[1].id === d0.teams[1].id && defense().teams[1].slots[0].monsterId === defense().teams[0].slots[0].monsterId, 'un deck changé en jeu prend la place de l’ancien');

  // Le même deck changé pendant la partie (le plugin) : les pages suivent, « Mon compte » non.
  const compteAvant = lire<unknown>('swblacksmith-account-v1');
  const enPartie = structuredClone(decks);
  enPartie.guildsiege_defense_deck_unit_list = neuf.guildsiege_defense_deck_unit_list;
  enPartie.unit_list = enPartie.unit_list.map((u: Export) => ({ ...u, runes: (u.runes ?? []).map((r: Export) => (r.rune_id === 1001 ? { ...r, pri_eff: [8, 32] } : r)) }));
  const vitesseDeck = spd(defense(), 0, 0);
  const nLus = lus.length;
  flushSync(() => donnerEquipes!({ texte: JSON.stringify(enPartie), cle: '1000:1' }));
  await pause();
  verifier(spd(defense(), 0, 0) === vitesseDeck - 10 && defense().teams[1].slots[0].monsterId !== defense().teams[0].slots[0].monsterId, 'un deck changé pendant la partie : la page suit');
  verifier(defense().teams[0].id === d0.teams[0].id && defense().teams[0].lead === 24 && defense().teams.some((x) => x.id === 'main') && rta().entries[cleRta].section === 'energy', 'et le travail reste');
  verifier(equipesLues.join() === '1000:1' && lus.length === nLus, 'les équipes sont marquées lues, pas l’export');
  verifier(JSON.stringify(lire<unknown>('swblacksmith-account-v1')) === JSON.stringify(compteAvant), '« Mon compte » ne bouge pas');
  flushSync(() => donnerEquipes!({ texte: '{"unit_li', cle: '1000:2' }));
  await pause();
  verifier(equipesLues.length === 1, 'un compte illisible n’est pas marqué lu');
  await recevoir(decks);

  // Redonné sans être nouveau : rien ne bouge.
  const fige = localStorage.getItem('swblacksmith-siege-defense-v1');
  await recevoir(compte as Export, false);
  verifier(localStorage.getItem('swblacksmith-siege-defense-v1') === fige, 'un export déjà lu, redonné : les pages pleines ne bougent pas');
  racine2.unmount();

  // Une page d'avant ce suivi (sans `importes`), l'export déjà lu : il la rattrape, une fois.
  const d = defense();
  localStorage.setItem('swblacksmith-siege-defense-v1', JSON.stringify({ teams: d.teams }));
  viderMiroir();
  donner = null;
  prets.length = 0;
  const racine3 = createRoot(document.getElementById('racine')!);
  flushSync(() => racine3.render(<App />));
  await attendre(() => donner !== null, 'le réabonnement');
  verifier(prets[0] === true, 'une page jamais suivie : l’app redemande l’export au lancement');
  const vitesse = spd(defense(), 0, 0);
  const reparti = structuredClone(decks);
  for (const u of reparti.unit_list) for (const r of u.runes ?? []) if (r.rune_id === 1001) r.pri_eff = [8, 32];
  await recevoir(reparti, false);
  verifier(spd(defense(), 0, 0) === vitesse - 10, 'et l’export déjà lu l’actualise');

  // Les marqueurs de runes, « Direct » coupé : l'onglet Optimisation les suit.
  location.hash = '#/compte/runes/optimisation';
  const bouton = (nom: string) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === nom);
  await attendre(() => !!bouton('Marqueurs'), 'le filtre « Marqueurs »');
  flushSync(() => bouton('Marqueurs')!.click());
  flushSync(() => bouton('Choisir les marqueurs')!.click());
  await pause();
  const montre = (texte: string) => (document.body.textContent ?? '').includes(texte);
  verifier(montre('Target reap (1)') && montre('meule (1)') && montre('Marqueur 7 (1)'), 'marqueurs : ceux de l’export');
  const avantMarqueurs = lire<unknown>('swblacksmith-account-v1');
  flushSync(() => donnerMarqueurs!({ runes: { 1002: 3, 2001: 0 }, noms: { 3: 'À meuler' } }));
  await pause();
  verifier(montre('À meuler (2)') && !montre('Target reap (') && !montre('Marqueur 7 ('), 'marqueur changé, retiré et renommé en jeu : l’écran suit');
  verifier(JSON.stringify(lire<unknown>('swblacksmith-account-v1')) === JSON.stringify(avantMarqueurs), 'et le compte de l’app ne bouge pas');
  flushSync(() => donnerMarqueurs!(null));
  await pause();
  verifier(montre('Target reap (1)'), 'plus de session suivie : les marqueurs du compte');
  // Un nouvel export : ses marqueurs remplacent les précédents, liste ou objet indexé.
  const remarque = structuredClone(reparti);
  remarque.rune_lock_list = { 1: { wizard_id: 1, rune_id: 1002, lock_type: 5 }, 3: { wizard_id: 1, rune_id: 2001, lock_type: 5 } };
  remarque.markers = { 2: { type: 1, sub_type: 5, description: 'À vendre' } };
  await recevoir(remarque);
  verifier(montre('À vendre (2)') && !montre('Target reap (') && !montre('meule ('), 'un nouvel export : ses marqueurs et leurs noms');
  // Le fichier JSON importé à la main, deux fois de suite : marqueurs et noms relus à chaque fois.
  const importer = async (marqueurs: [number, number][], noms: [number, string][]) => {
    const fichier = structuredClone(reparti);
    fichier.rune_lock_list = marqueurs.map(([rune_id, lock_type]) => ({ wizard_id: 1, rune_id, lock_type }));
    fichier.markers = noms.map(([sub_type, description]) => ({ type: 1, sub_type, description }));
    location.hash = '#/parametres/donnees';
    await attendre(() => !!document.querySelector('input[type=file][accept*=json]') && !bouton('Marqueurs'), 'le champ d’import');
    const choix = new DataTransfer();
    choix.items.add(new File([JSON.stringify(fichier)], 'compte.json', { type: 'application/json' }));
    const champ = document.querySelector<HTMLInputElement>('input[type=file][accept*=json]')!;
    champ.files = choix.files;
    champ.dispatchEvent(new Event('change', { bubbles: true }));
    await attendre(() => !!bouton('Remplacer'), 'la confirmation de l’import');
    flushSync(() => bouton('Remplacer')!.click());
    await pause();
    location.hash = '#/compte/runes/optimisation';
    await attendre(() => !!bouton('Choisir les marqueurs'), 'le retour à l’optimisation');
    flushSync(() => bouton('Choisir les marqueurs')!.click());
    await pause();
  };
  await importer([[1002, 2]], [[2, 'Premier']]);
  verifier(montre('Premier (1)') && !montre('À vendre ('), 'import manuel : les marqueurs du fichier');
  await importer([[1002, 2], [2001, 4]], [[2, 'Renommé'], [4, 'Autre']]);
  verifier(montre('Renommé (1)') && montre('Autre (1)') && !montre('Premier ('), 'le même compte réimporté : marqueurs et noms relus');
  verifier(changements.length === 0, 'le même compte, suivi ou importé : aucun changement de compte');

  // L'export d'un AUTRE compte : il fait changer de compte, rien ne se mêle.
  const autre = structuredClone(reparti);
  autre.wizard_info = { wizard_id: 2, wizard_name: 'Invité' };
  for (const u of autre.unit_list) for (const r of u.runes ?? []) if (r.rune_id === 1001) r.pri_eff = [8, 57];
  const travail = () => ['swblacksmith-rta-v1', 'swblacksmith-siege-defense-v1', 'swblacksmith-siege-offense-v1'].map((c) => localStorage.getItem(c)).join();
  const avantAutre = travail();
  const compteLu = async () => JSON.stringify(await loadAccount());
  const compteAvantAutre = await compteLu();
  const lusAvant = lus.length;
  await recevoir(autre, true, 'Invite-2.json');
  await attendre(() => changements.length === 1, 'la demande de changement (export suivi)');
  const [suivi] = changements;
  verifier(suivi.vers.id === '2' && suivi.fichier === 'Invite-2.json' && suivi.importe === null && suivi.depart?.id === '1', 'export d’un autre compte : changement demandé, le travail de l’affiché à ranger');
  verifier(travail() === avantAutre && (await compteLu()) === compteAvantAutre && lus.length === lusAvant, 'et rien n’est appliqué ni marqué lu');

  location.hash = '#/parametres/donnees';
  await attendre(() => !!document.querySelector('input[type=file][accept*=json]') && !bouton('Marqueurs'), 'le champ d’import');
  const choix = new DataTransfer();
  choix.items.add(new File([JSON.stringify(autre)], 'autre.json', { type: 'application/json' }));
  const champ = document.querySelector<HTMLInputElement>('input[type=file][accept*=json]')!;
  champ.files = choix.files;
  champ.dispatchEvent(new Event('change', { bubbles: true }));
  await attendre(() => changements.length === 2, 'la demande de changement (fichier importé)');
  const manuel = changements[1];
  verifier(manuel.vers.id === '2' && manuel.fichier === null && manuel.importe === JSON.stringify(autre) && manuel.depart?.id === '1', 'fichier d’un autre compte importé à la main : changement demandé, avec le fichier');
  verifier(!bouton('Remplacer') && travail() === avantAutre && (await compteLu()) === compteAvantAutre, 'sans rien remplacer');
  racine3.unmount();
  return preuves;
}
