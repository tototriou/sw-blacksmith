// Récupère les vagues des donjons depuis l'API SWARFARM : pour chaque niveau
// suivi, les ennemis de chaque vague et leurs stats au combat (PV, ATQ, DEF,
// VIT, RES, PRÉ, taux crit), telles que les relèvent les journaux de combat
// que SWARFARM agrège. L'Optimizer de donjon les lit dans
// `public/data/donjons.json` (src/lib/donjon/donjons.ts).
//
// Les niveaux suivis et la forme gardée de chaque ennemi :
// scripts/lib/vaguesDonjons.mjs.
//
// En cas d'échec (API injoignable, schéma changé), le fichier en place est
// gardé : des stats d'un mois valent mieux que pas de stats.

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NIVEAUX_SUIVIS, normaliserNiveau } from './lib/vaguesDonjons.mjs';

const API_NIVEAU = (niveau) => `https://swarfarm.com/api/v2/levels/${niveau}/`;
const SORTIE = fileURLToPath(new URL('../public/data/donjons.json', import.meta.url));

async function telecharger(niveau) {
  const res = await fetch(API_NIVEAU(niveau), {
    headers: { Accept: 'application/json', 'User-Agent': 'swblacksmith-bestiary-ci' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} sur ${API_NIVEAU(niveau)}`);
  return normaliserNiveau(await res.json());
}

async function principal() {
  const niveaux = [];
  for (const n of NIVEAUX_SUIVIS) {
    console.log(`Niveau ${n}`);
    niveaux.push(await telecharger(n));
  }
  await mkdir(dirname(SORTIE), { recursive: true });
  // Pas de date dans le fichier : relancé sans changement de SWARFARM, il
  // reste identique octet pour octet, et le workflow mensuel n'ouvre pas de PR.
  await writeFile(SORTIE, `${JSON.stringify({ source: 'https://swarfarm.com/api/v2/levels/', niveaux }, null, 2)}\n`);
  console.log(`${niveaux.length} niveau(x) écrit(s) dans ${SORTIE}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((e) => {
    console.error(`⚠️ Donjons non mis à jour : ${e.message}`);
    console.error('Le fichier en place est gardé.');
    process.exit(0);
  });
}
