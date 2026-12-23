// Les pages chargées à la demande (docs/02-app/transverse/feat-navigation/chargement-des-pages.md) :
// le chargeur, l'accord entre l'adresse et la page demandée d'avance, et ce que
// l'écran montre avant l'arrivée d'une page.

import { parseHash } from '../src/pages/routes';
import { AttentePage, composantALaDemande, EchecPage } from '../src/components/composantALaDemande';
import { fr } from '../src/i18n/fr';
import { moduleALaDemande } from '../src/lib/moduleALaDemande';
import { pageDeLAdresse } from '../src/pages/adresses';
import { PAGES } from '../src/pages/chargeurs';
import { ADRESSES } from './navigation-adresses.test';
import { egal, ok, titre } from './outils';
import { bouton, rendre, texteVisible } from './rendu/outils-rendu';

export async function testModuleALaDemande() {
  titre('pages à la demande — le chargeur');
  let demandes = 0;
  let panne = true;
  const m = moduleALaDemande(async () => {
    demandes++;
    if (panne) throw new Error('réseau coupé');
    return { valeur: 7 };
  });
  egal(m.lire(), null, 'rien tant que rien n’est demandé');
  const [a, b] = await Promise.allSettled([m.charger(), m.charger()]);
  egal([a.status, b.status, demandes], ['rejected', 'rejected', 1], 'deux demandes en cours n’en font qu’une, et l’échec est dit aux deux');
  egal(m.lire(), null, 'un échec ne laisse rien');
  panne = false;
  await m.charger();
  egal([m.lire()?.valeur, demandes], [7, 2], 'un échec s’oublie : la demande suivante réessaie, et le module se lit aussitôt');
  await m.charger();
  egal(demandes, 2, 'une fois chargé, il ne se redemande plus');
}

// La page que src/main.tsx demande d'avance est celle qu'App affiche. Un écart
// ne casserait rien de visible : la page arriverait seulement plus tard.
export function testPagesAdresses() {
  titre('pages à la demande — la page demandée d’avance est celle de l’adresse');
  const attendue = (hash: string): keyof typeof PAGES => {
    const n = parseHash(hash);
    if (n.route === 'compte') return n.accountSub === 'objectifs' || n.accountSub === 'equipes' ? n.accountSub : 'compte';
    const parRoute: Record<Exclude<typeof n.route, 'compte'>, keyof typeof PAGES> = {
      home: 'accueil', bestiary: 'bestiaire', rta: 'rta', siege: 'siege', arene: 'arene', 'arene-dimensionnelle': 'arene',
      mecaniques: 'mecaniques', outils: 'outils', releases: 'nouveautes', telecharger: 'telecharger',
      'bot-discord': 'botDiscord', 'sw-exporter': 'swExporter', parametres: 'parametres',
    };
    return parRoute[n.route];
  };
  for (const hash of [...Object.keys(ADRESSES), '', '#', '#/inconnue']) egal(pageDeLAdresse(hash), attendue(hash), hash || '(vide)');
}

export async function testPagesAttente() {
  titre('pages à la demande — avant et après l’arrivée d’une page');
  const m = moduleALaDemande(async () => ({ default: ({ nom }: { nom: string }) => <p>Bonjour {nom}</p> }));
  const Page = composantALaDemande(m, (x) => x.default);
  const avant = rendre(<Page nom="Thésée" />);
  ok(avant.includes('role="status"') && texteVisible(avant) === fr.chargementPage.attente, 'l’attente est annoncée');
  await m.charger();
  egal(texteVisible(rendre(<Page nom="Thésée" />)), 'Bonjour Thésée', 'chargée, la page s’affiche au premier rendu, avec ses props');

  egal(texteVisible(rendre(<AttentePage />)), fr.chargementPage.attente, 'écran d’attente');
  const echec = rendre(<EchecPage onReessayer={() => {}} />);
  ok(echec.includes('role="alert"') && !!bouton(echec, fr.chargementPage.reessayer), 'l’échec est annoncé et se réessaie');
}
