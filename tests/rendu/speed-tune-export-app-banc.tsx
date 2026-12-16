import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import App from '../../src/App';
import { saveAccount } from '../../src/lib/accountStore';
import { runesUtiliseesVides } from '../../src/lib/importAccount';
import { photographierMemoire, reinitialiserSticky } from '../../src/hooks/useStickyState';
import { setPersistence, viderMiroir } from '../../src/hooks/usePersistence';
import type { GearSet, Monster, SiegeTeam } from '../../src/types';
import type { DetailMonstre } from '../../src/lib/monsterSkills';

const gear: GearSet = { base: { hp: 10000, atk: 800, def: 700, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 }, runes: [], artifacts: [] };
const monstres: Monster[] = [1, 2, 3].map(id => ({ id, com2usId: 10200 + id, name: `Allié ${id}`, element: 'water', archetype: 'attack',
  stars: 6, naturalStars: 5, secondAwaken: false, image: null,
  stats: { hp: 10000, attack: 800, defense: 700, speed: 100, critRate: 15, critDamage: 50, resistance: 15, accuracy: 0 }, leaderSkill: null }));
const equipe: SiegeTeam = { id: 'o1', lead: 0, tickAlertDismissed: false,
  slots: monstres.map(m => ({ monsterId: String(m.id), runeSpeed: 150, tick: 0, sets: ['swift'], gear })) };
const pause = () => new Promise(r => setTimeout(r, 80));
async function geste(action: () => void) { flushSync(action); await pause(); }
async function attendre(lire: () => boolean) {
  if (!(await patienter(lire))) throw new Error('Écran attendu absent après montage d’App.');
}
// Le même délai, sans lever : la vérification qui suit dira ce qui manque.
async function patienter(lire: () => boolean): Promise<boolean> {
  for (let i = 0; i < 60; i++) { if (lire()) return true; await pause(); }
  return false;
}
const rapport = () => document.querySelector<HTMLElement>('[aria-labelledby="rapport-export-optimizer"]');
const modale = () => document.querySelector<HTMLElement>('[aria-labelledby="speed-tune-modale"]');
const visible = (e: Element) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
// La case d'un deck dans la fenêtre d'import, par son nom.
const caseEquipe = (nom: string) => [...document.querySelectorAll<HTMLInputElement>('[role="dialog"] input[type="checkbox"]')]
  .find(i => i.getAttribute('aria-label') === nom && visible(i.closest('label')!)) ?? null;
const bouton = (racine: Element, texte: string) => [...racine.querySelectorAll<HTMLButtonElement>('button')].find(b => visible(b) && (b.textContent?.trim() === texte || b.getAttribute('aria-label') === texte));

async function ouvrirParPalette(recherche = 'Allié', attendreOrdre = true) {
  await geste(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })));
  const champ = document.querySelector<HTMLInputElement>('[aria-label="Rechercher une page, un monstre, une action"]');
  if (!champ) throw new Error('Palette d’App absente.');
  await geste(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(champ, recherche);
    champ.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const choix = [...document.querySelectorAll<HTMLButtonElement>('#palette-liste [role="option"]')].find(b => b.textContent?.includes('Speed tuning ·'));
  if (!choix) throw new Error('Équipe de la palette absente.');
  await geste(() => choix.click());
  await attendre(() => !!modale() && !!bouton(modale()!, "Exporter vers l'Optimizer") && !bouton(modale()!, "Exporter vers l'Optimizer")!.disabled);
  // ⚠️ Le bouton s'active avant que l'outil ait posé l'ordre des tours (un
  // effet, après les kits). Sous charge, le clic partait avant : l'export se
  // faisait, à bon droit, SANS plan (« l'ordre voulu est vide »), et « plan
  // posé » échouait. On attend que l'ordre soit dans l'état de l'outil —
  // sauf pour un parcours qui analyse lui-même (le bouton Analyser
  // disparaîtrait avant son clic).
  if (attendreOrdre) await attendre(() => Object.entries(photographierMemoire()).some(([cle, v]) => cle.endsWith('.ordre') && Array.isArray(v) && v.length > 0));
}

// Le S3 de Driana (Judgment Storm) vise jusqu'à 4 alliés : on en coche deux dans
// l'ordre des sorts, et chacun reçoit ses +50 % dans les grilles.
async function parcoursCibles(verifier: (v: boolean, m: string) => void) {
  await ouvrirParPalette('Driana', false);
  await geste(() => bouton(modale()!, 'Analyser')!.click());
  // L'analyse retient Judgment Storm d'elle-même : le bouton du sort porte alors son nom.
  await patienter(() => !!bouton(modale()!, 'Judgment Storm'));
  verifier(!!bouton(modale()!, 'Judgment Storm'), 'l’analyse retient Judgment Storm pour Driana');
  const declencheur = () => [...modale()!.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="true"]')]
    .find(b => b.getAttribute('aria-label')?.startsWith('Alliés visés par le sort de Driana'));
  await patienter(() => !!declencheur());
  verifier(!!declencheur(), 'Judgment Storm : la cible se désigne par une liste à choix multiple');
  if (!declencheur()) return;
  await geste(() => declencheur()!.click());
  const surface = () => document.querySelector<HTMLElement>('[role="group"][aria-label="Alliés visés par le sort de Driana"]')!;
  const caseDe = (nom: string) => [...surface().querySelectorAll('label')].find(l => l.textContent?.trim() === nom)?.querySelector('input');
  for (const nom of ['Rina', 'Lushen']) await geste(() => caseDe(nom)!.click());
  verifier(declencheur()!.getAttribute('aria-label') === 'Alliés visés par le sort de Driana : Rina, Lushen', 'les deux alliés cochés sont nommés sur la liste fermée');
  const recoit = (nom: string) => [...modale()!.querySelectorAll<HTMLInputElement>(`input[aria-label^="${nom} — tick "]`)].some(c => c.value === '50');
  await patienter(() => recoit('Rina') && recoit('Lushen'));
  verifier(recoit('Rina') && recoit('Lushen'), 'l’analyse relancée écrit +50 % de barre à chacun des deux alliés désignés');
}

// Breeze (S1 de Kroa) va à la barre alliée la plus basse : le jeu choisit, donc
// l'ordre des sorts ne propose pas de « sur » et le libellé du sort dit qui le
// reçoit. Gold Please! (S3 de Yeji and Sapsaree, « the target ally ») garde le sien.
async function parcoursCibleDuJeu(verifier: (v: boolean, m: string) => void) {
  await ouvrirParPalette('Kroa', false);
  await geste(() => bouton(modale()!, 'Analyser')!.click());
  await patienter(() => !!bouton(modale()!, "Owl's Hoot") && !!bouton(modale()!, 'Gold Please!'));
  const cible = (nom: string) => modale()!.querySelector<HTMLSelectElement>(`[aria-label="Allié visé par le sort de ${nom}"]`);
  verifier(!!bouton(modale()!, 'Gold Please!') && !!cible('Yeji and Sapsaree'), 'Gold Please! retenu pour Yeji and Sapsaree : sa cible se désigne');
  verifier(!!bouton(modale()!, "Owl's Hoot"), 'l’analyse retient Owl’s Hoot pour Kroa');
  if (!bouton(modale()!, "Owl's Hoot")) return;
  await geste(() => bouton(modale()!, "Owl's Hoot")!.click());
  const option = [...document.querySelectorAll<HTMLButtonElement>('[role="listbox"][aria-label="Sort lancé par Kroa"] [role="option"]')]
    .find(b => b.textContent?.includes('Breeze'));
  verifier(!!option?.textContent?.includes('+15 % barre alliée la plus basse'), 'le menu de Kroa dit où va Breeze : la barre alliée la plus basse');
  if (!option) return;
  await geste(() => option.click());
  await patienter(() => !!bouton(modale()!, 'Breeze'));
  verifier(!!bouton(modale()!, 'Breeze')?.title.includes('+15 % barre alliée la plus basse'), 'Breeze choisi pour Kroa : son libellé dit la cible');
  verifier(!cible('Kroa'), 'Breeze : aucun « sur », le jeu choisit la cible');
  verifier(!!cible('Yeji and Sapsaree'), 'Gold Please! garde son « sur »');
}

export async function scenario(
  reset?: { monstres: Monster[]; details: DetailMonstre[]; parcours?: 'reset' | 'cibles' | 'cibleDuJeu' }
): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [], verifier = (v: boolean, m: string) => preuves.push([v, m]);
  if (reset) {
    monstres.splice(0, monstres.length, ...reset.monstres);
    equipe.slots = monstres.map((m, i) => ({ monsterId: String(m.id), runeSpeed: [250, 220, 150][i], tick: 0, sets: ['swift'], gear }));
  }
  localStorage.clear(); viderMiroir(); reinitialiserSticky(''); setPersistence(true);
  localStorage.setItem('swblacksmith-siege-offense-v1', JSON.stringify({ teams: [equipe] }));
  const enregistre = await saveAccount({ box: monstres.map(m => ({ unitId: Number(m.id), com2usId: m.com2usId!, stars: 6, level: 40, gear })),
    runes: [], artifacts: [], relics: [], crafts: [], usedRuneIds: runesUtiliseesVides(), relicUsageById: {}, runeMarkerLabels: {}, exportedAt: null, wizardName: 'Synthétique' });
  if (!enregistre) throw new Error('Compte synthétique non enregistré.');
  const fetchAvant = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url).endsWith('data/monsters.json')) {
      const reponse = new Response('{}');
      reponse.json = async () => ({ monsters: monstres, meta: { source: 'live' } });
      return reponse;
    }
    const detail = reset?.details.find(d => String(url).endsWith('data/skills/' + d.com2usId + '.json'));
    if (detail) return new Response(JSON.stringify(detail));
    return new Response('{}', { status: 404 });
  };
  location.hash = '#/outils/optimizer';
  const racine = createRoot(document.getElementById('racine')!);
  try {
    await geste(() => racine.render(<App />));
    await attendre(() => [...document.querySelectorAll('button')].some(b => b.textContent?.trim() === 'Importer une équipe ou un monstre avec ses runes'));
    if (reset?.parcours === 'cibles') {
      await parcoursCibles(verifier);
      return preuves;
    }
    if (reset?.parcours === 'cibleDuJeu') {
      await parcoursCibleDuJeu(verifier);
      return preuves;
    }
    if (reset) {
      await ouvrirParPalette('Tablo', false);
      await geste(() => bouton(modale()!, 'Analyser')!.click());
      const choixHomu = () => modale()!.querySelector<HTMLButtonElement>('button[title="Sort lancé par Homunculus(Support)"]');
      await attendre(() => !!choixHomu() && !!bouton(modale()!, 'Returned Dice'));
      verifier(!bouton(modale()!, 'Fast Pace'), 'le chemin Fast Pace n’est pas supposé par défaut');
      await geste(() => choixHomu()!.click());
      const option = [...document.querySelectorAll<HTMLButtonElement>('[role="listbox"][aria-label="Sort lancé par Homunculus(Support)"] [role="option"]')].find(b => b.textContent?.includes('Fast Pace'))!;
      verifier(!!option, 'Fast Pace est disponible dans le choix du S3');
      await geste(() => option.click());
      await attendre(() => !!bouton(modale()!, 'Fast Pace') && !!bouton(modale()!, 'Returned Dice'));
      const tablo = bouton(modale()!, 'Returned Dice')!;
      const fast = bouton(modale()!, 'Fast Pace')!;
      verifier(tablo.title.includes('barres de tous à 0 %') && tablo.title.includes('autres alliés') && !tablo.title.includes('non compté'), 'Tablo : remise à zéro et buff des autres alliés annoncés et comptés dans App');
      verifier(fast.title.includes('barres de tous à 0 %') && fast.title.includes('+100 % barre des deux camps') && fast.title.includes('buff VIT 1 allié'), 'Fast Pace disponible avec ses trois effets dans App');
      const cible = modale()!.querySelector<HTMLSelectElement>('[aria-label="Allié visé par le sort de Homunculus(Support)"]')!;
      const rina = [...cible.options].find(o => o.textContent?.includes('Rina'))!;
      await geste(() => { cible.value = rina.value; cible.dispatchEvent(new Event('change', { bubbles: true })); });
      verifier(modale()!.querySelector<HTMLSelectElement>('[aria-label="Allié visé par le sort de Homunculus(Support)"]')!.value === rina.value, 'le buff de Fast Pace peut viser Rina dans l’ordre des sorts');
      const casesTablo = () => [...modale()!.querySelectorAll<HTMLInputElement>('input[aria-label="Tablo — tick 5"]')];
      verifier(casesTablo().length === 2, 'les grilles exposent Tablo dans les deux camps, référence comprise');
      const photo = () => [...modale()!.querySelectorAll<HTMLInputElement>('input[aria-label^="Tablo — tick "]')].map(c => c.value).join('|');
      const avant = photo();
      await geste(() => bouton(modale()!, 'Relancer')!.click());
      verifier(photo() === avant, 'relancer dans App ne décale ni ne double les cases automatiques sur l’adverse');
      for (let i = 0; i < 2; i++) {
        await geste(() => {
          const champ = casesTablo()[i];
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(champ, '-999');
          champ.dispatchEvent(new Event('input', { bubbles: true }));
          champ.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        });
        verifier(casesTablo()[i].value === '-999', (i === 0 ? 'allié' : 'ennemi') + ' : −999 % conservé après saisie et sortie du champ');
      }
      await geste(() => bouton(modale()!, 'Relancer')!.click());
      verifier(casesTablo()[1].value === '-999', 'relancer conserve la réduction adverse saisie manuellement');
      return preuves;
    }
    for (const accepte of [true, false]) {
      await ouvrirParPalette();
      verifier(location.hash === '#/outils/optimizer' && !!modale(), `${accepte ? 'accepté' : 'refusé'} : modale ouverte par App sur la route Optimizer`);
      const exportation = bouton(modale()!, "Exporter vers l'Optimizer")!;
      const identites = monstres.map(m => m.com2usId);
      try {
        await geste(() => {
          // Sources devenues inutilisables entre le rendu du bouton et le geste :
          // le vrai producteur et l'action d'App doivent rendre leur refus.
          if (!accepte) monstres.forEach(m => { m.com2usId = null; });
          exportation.click();
        });
        // Le rapport s'écrit après le geste : on attend son texte plutôt
        // qu'une pause fixe.
        const attendu = accepte ? 'Le plan de speed tune est posé' : 'ne garantit pas l’ordre des tours';
        await patienter(() => (rapport()?.innerText ?? '').includes(attendu));
        const texte = rapport()?.innerText ?? '';
        verifier(!!rapport() && visible(rapport()!), `${accepte ? 'accepté' : 'refusé'} : rapport global visible`);
        verifier(texte.includes(attendu), `${accepte ? 'accepté : plan posé' : 'refusé : sans plan, avertissement de conversion'} lu à l’écran`);
        verifier(accepte ? texte.includes('3 monstre(s), 1 équipe(s)') : texte.includes('Aucune liste créée') && texte.includes('identité d’espèce inutilisable'),
          accepte ? 'accepté : compte des membres et équipe lu à l’écran' : 'refusé : motif lu à l’écran');
        verifier(accepte ? !modale() : !!modale(), accepte ? 'accepté : speed tuning fermé' : 'refusé : speed tuning conservé');
        verifier(location.hash === '#/outils/optimizer', 'route Optimizer conservée');
        const fermer = rapport()?.querySelector<HTMLButtonElement>('[aria-label="Fermer"]');
        if (fermer) await geste(() => fermer.click());
        verifier(!rapport(), 'rapport global refermable');
        if (!accepte) verifier(!!modale()?.querySelector('[aria-label="Vitesse des runes de Allié 1"]'), 'refusé : saisie conservée derrière le rapport');
      } finally { monstres.forEach((m, i) => { m.com2usId = identites[i]; }); }
    }
    await geste(() => modale()?.querySelector<HTMLButtonElement>('[aria-label="Fermer"]')?.click());
    await geste(() => bouton(document.body, 'Importer une équipe ou un monstre avec ses runes')!.click());
    const offense = caseEquipe('Offense 1');
    if (!offense) throw new Error('Offense de siège absente de la fenêtre d’import de l’Optimizer.');
    await geste(() => offense.click());
    await geste(() => bouton(document.body, 'Nouvelle liste')!.click());
    verifier(!rapport(), 'import par la fenêtre d’import : aucune modale globale');
    // Réussi, l'import referme la fenêtre ; le rapport se relit en la rouvrant.
    await geste(() => bouton(document.body, 'Importer une équipe ou un monstre avec ses runes')!.click());
    verifier(document.querySelector<HTMLElement>('[aria-label="Rapport d’import"]')?.innerText.includes('3 monstre(s), 1 équipe(s)') ?? false,
      'import par la fenêtre d’import : rapport interne lu à l’écran');
  } finally {
    await geste(() => racine.unmount());
    globalThis.fetch = fetchAvant;
  }
  return preuves;
}
