// Régénère `public/data/competences-index.json` à partir des fiches de
// `public/data/skills` (`scripts/lib/indexCompetences.ts`). Lancé par
// `node scripts/index-competences.mjs`, et par `npm run fetch-data` après
// `fetch-skills`. Aucun réseau : il ne lit que les fiches déjà là.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construireIndex, indexEnTexte, lireFiches } from './lib/indexCompetences';

const racine = fileURLToPath(new URL('..', import.meta.url));
const index = construireIndex(lireFiches(racine));
writeFileSync(join(racine, 'public/data/competences-index.json'), indexEnTexte(index), 'utf8');
console.log(`${Object.keys(index.monstres).length} monstres · ${index.effets.length} effets indexés.`);
