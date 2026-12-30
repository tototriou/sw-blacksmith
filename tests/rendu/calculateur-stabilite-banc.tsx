import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import CalculateurSection from '../../src/components/outils/calculateur/CalculateurSection';
import { CLE_CALCULATEUR_DEGATS } from '../../src/hooks/useCalculateurDegats';
import { saveLocal } from '../../src/hooks/usePersistence';
import { ETAT_CALCULATEUR_INITIAL, avecSaisie, ficheDeLEspece, type EtatCalculateur } from '../../src/lib/calculateurFiche';
import { DEFAULT_DAMAGE_SETUP } from '../../src/lib/damage';
import { relicUniqueAuNiveau } from '../../src/lib/effects';
import type { Monster } from '../../src/types';

// La page du Calculateur de dégâts, montée avec le bestiaire et les fiches de
// compétences du dépôt, puis TOUS les contrôles de ses fiches touchés l'un
// après l'autre : aucun ne doit avoir bougé après le clic
// (calculateur-stabilite.test.ts).
//
// Les duels sont ceux où un clic changeait la hauteur d'un bloc placé AU-DESSUS
// des fiches : une remarque de plus ou de moins sous le détail, une valeur du
// détail qui s'allonge, un coup critique qui cesse d'exister.

interface Duel {
  nom: string;
  attaquant: number;
  sort: number;
  defenseur: number;
  // Une relique sur chaque fiche : ses niveaux deviennent des contrôles à toucher.
  reliques?: true;
}
const DUELS: readonly Duel[] = [
  // Un sort qui passe les boucliers, sur une survie au coup mortel non comptée : des remarques.
  { nom: 'Laika sur Theomars', attaquant: 16612, sort: 7817, defenseur: 19211 },
  // Une réduction qui suit les PV : le détail la donne en fourchette (« de 0 % à 30 % »).
  // Ses deux reliques ont un niveau dont la tranche est dite supposée : la
  // remarque paraît et disparaît sous le niveau qu'on touche.
  { nom: 'Byungchul sur Byungchul', attaquant: 28913, sort: 18608, defenseur: 28913, reliques: true },
  // Un défenseur qui interdit le coup critique : verrouiller ses passifs le rend possible.
  { nom: 'Lushen sur Kinki', attaquant: 13413, sort: 4703, defenseur: 25114 },
];

// Ce qui se règle dans une fiche sans rien ouvrir : interrupteurs, choix à
// bascule, « + » et « − » des compteurs.
const CONTROLES = [
  '[data-fiche] [role="switch"]',
  '[data-fiche] button[aria-pressed]:not([aria-expanded])',
  '[data-fiche] button[aria-label*="ugmenter"]',
  '[data-fiche] button[aria-label*="iminuer"]',
].join(', ');

const pause = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const image = () => new Promise((r) => requestAnimationFrame(() => r(null)));
const visible = (e: Element) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
const haut = (e: Element) => Math.round(e.getBoundingClientRect().top + window.scrollY);
const controles = () => [...document.querySelectorAll<HTMLElement>(CONTROLES)].filter(visible);
const nomDe = (e: HTMLElement) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40);

// Les deux fiches de compétences sont lues par le réseau : la page est prête
// quand les sorts de l'attaquant sont là et que son texte ne change plus.
export async function pagePrete(hote: HTMLElement): Promise<boolean> {
  let avant = '';
  let stable = 0;
  for (let i = 0; i < 80 && stable < 3; i++) {
    await pause();
    const texte = hote.textContent ?? '';
    const sorts = [...document.querySelectorAll('[data-coup-attaquant] button[aria-pressed]')].some(visible);
    stable = sorts && texte === avant ? stable + 1 : 0;
    avant = texte;
  }
  return stable >= 3;
}

async function toucherTout(deplaces: string[]): Promise<number> {
  const combien = controles().length;
  for (let i = 0; i < combien; i++) {
    const controle = controles()[i];
    if (!controle || (controle as HTMLButtonElement).disabled) continue;
    const avant = haut(controle);
    const nom = nomDe(controle);
    controle.click();
    await image();
    await image();
    await pause(20);
    // Le même contrôle, s'il est resté ; sinon celui qui a pris sa place.
    const apres = haut(controle.isConnected ? controle : (controles()[i] ?? controle));
    if (apres !== avant) deplaces.push(`${nom} (${apres - avant} px)`);
  }
  return combien;
}

export async function scenario(telephone: boolean, largeur: number | null): Promise<[boolean, string][]> {
  const brut = await (await fetch('/data/monsters.json')).json();
  const monstres: Monster[] = Array.isArray(brut) ? brut : brut.monsters;
  const espece = (com2usId: number) => String(monstres.find((m) => m.com2usId === com2usId)?.id ?? '');
  const hote = document.getElementById('racine')!;
  // La page a la largeur que l'app lui laisse : 16 px de marge de chaque côté
  // au téléphone ; à l'ordinateur, ce qui reste à droite de la barre latérale.
  if (telephone) hote.className = 'px-4';
  if (largeur) hote.style.maxWidth = `${largeur}px`;

  const preuves: [boolean, string][] = [];
  for (const duel of DUELS) {
    // Bravoure · VIT en attaque, Ténacité · PV en défense, au niveau +0.
    const fiche = (com2usId: number, type: number) => {
      const nue = ficheDeLEspece(espece(com2usId));
      return duel.reliques ? avecSaisie(nue, { relique: relicUniqueAuNiveau(type, 0) }) : nue;
    };
    const etat: EtatCalculateur = {
      ...ETAT_CALCULATEUR_INITIAL,
      attaquant: fiche(duel.attaquant, 7),
      defenseur: fiche(duel.defenseur, 6),
      reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: duel.sort },
    };
    saveLocal(CLE_CALCULATEUR_DEGATS, JSON.stringify(etat));
    const racine = createRoot(hote);
    flushSync(() => racine.render(<CalculateurSection allMonsters={monstres} runes={[]} artifacts={[]} relics={[]} />));
    const prete = await pagePrete(hote);
    const chiffre = [...document.querySelectorAll(telephone ? '[data-resume-resultat] [data-coup]' : '[data-degats]')]
      .some((e) => visible(e) && /\d/.test(e.textContent ?? ''));
    preuves.push([prete && chiffre, `${duel.nom} : la page est montée et donne les dégâts du coup`]);

    const deplaces: string[] = [];
    let touches = 0;
    if (telephone) {
      // Une fiche à la fois : celle de l'attaquant, puis celle du défenseur.
      for (const onglet of [...document.querySelectorAll<HTMLElement>('[role="tab"]')].slice(0, 2)) {
        onglet.click();
        await pause();
        touches += await toucherTout(deplaces);
      }
    } else {
      touches = await toucherTout(deplaces);
    }
    preuves.push([touches >= 30, `${duel.nom} : les contrôles des deux fiches sont touchés (${touches})`]);
    preuves.push([deplaces.length === 0, `${duel.nom} : aucun contrôle ne bouge quand on le touche (${deplaces.slice(0, 4).join(' ; ') || 'aucun'})`]);
    racine.unmount();
    await pause();
  }
  return preuves;
}
