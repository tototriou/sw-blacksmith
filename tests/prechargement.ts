// Ce que l'app charge à la demande (dictionnaires, journal) et ce que Vite
// calcule au build, posés d'emblée pour les vérifications : elles rendent les
// composants sans passer par `main.tsx`.

import { dernierePublication, enregistrerJournal } from '../src/data/journal';
import { RELEASES } from '../src/data/releases';
import { RELEASES_EN } from '../src/data/releases.en';
import { enregistrerDictionnaire } from '../src/i18n';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';

enregistrerDictionnaire('fr', fr);
enregistrerDictionnaire('en', en);
enregistrerJournal('fr', RELEASES);
enregistrerJournal('en', RELEASES_EN);
Object.assign(globalThis, { __DERNIERE_PUBLICATION__: dernierePublication(RELEASES, RELEASES_EN) });
