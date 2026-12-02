// Le repère de l'application de développement (src/components/MarqueurDev.tsx).

import { readFileSync } from 'node:fs';
import MarqueurDev from '../../src/components/MarqueurDev';
import { ok, titre } from '../outils';
import { rendre, texteVisible } from './outils-rendu';

export function testRenduMarqueurDev() {
  titre('marqueur de développement — le cadre « DEV », jamais en production');
  const html = rendre(<MarqueurDev />);
  ok(html.includes('pointer-events-none') && html.includes('fixed inset-0'), 'un cadre autour de la fenêtre, hors du flux, qui ne prend aucun clic');
  ok(html.includes('aria-hidden="true"') && html.includes('DEV') && !texteVisible(html).includes('SW'), 'l’onglet dit « DEV », muet pour un lecteur d’écran');
  const main = readFileSync('src/main.tsx', 'utf8');
  const bloc = main.slice(main.indexOf('if (import.meta.env.DEV)')).split('}\n')[0].split('}\r\n')[0];
  ok(bloc.includes("import('./components/MarqueurDev')") && main.split('MarqueurDev\'').length === 2, 'branché dans main.tsx, importé une seule fois et sous import.meta.env.DEV : le build le retire');
  ok(bloc.includes('[DEV]'), 'le titre de la fenêtre le dit aussi');
}
