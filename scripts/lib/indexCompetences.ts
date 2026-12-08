// Construction de l'index des compétences (`src/lib/indexCompetences.ts`) à
// partir des fiches de `public/data/skills`. Lancée par
// `node scripts/index-competences.mjs`, vérifiée par
// `tests/index-competences.test.ts`.
//
// ⚠️ **Ce que l'app RETIENT, pas les champs bruts** (skill game-data-curation) :
// la stat de dégâts se lit dans la formule retenue (`formuleRetenueAvecOrigine`,
// qui va chercher le ratio d'un sort dans sa compétence auxiliaire quand la
// fiche est vide), la zone dans la portée retenue (`porteeRetenue`, qui corrige
// les `aoe` que la prose contredit).
//
// ⚠️ **Les effets sont ceux des compétences du monstre**, pas de leurs
// auxiliaires : c'est ce que la fiche affiche, et ce que filtre SWARFARM.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { DetailMonstre } from '../../src/lib/monsterSkills';
import { formuleRetenueAvecOrigine, porteeRetenue } from '../../src/lib/damage';
import {
  DRAPEAU_PASSIF,
  DRAPEAU_SUR_CRITIQUE,
  DRAPEAU_ZONE,
  VERSION_INDEX,
  bitStat,
  type EffetIndexe,
  type EntreeIndex,
  type IndexCompetences,
  type StatDegats,
} from '../../src/lib/indexCompetences';

// Les jetons d'une formule qui disent la stat du LANCEUR. « Target MAX HP »,
// « Current HP % »… parlent d'autre chose : ils ne font pas d'un sort un sort
// « sur les PV ».
const STAT_DU_JETON: Record<string, StatDegats> = {
  'MAX HP': 'hp',
  ATK: 'atk',
  DEF: 'def',
  SPD: 'spd',
};

// L'ordre des effets dans l'index : par type, puis par nom — stable, pour un
// diff lisible à chaque régénération.
const ORDRE_TYPE = ['Buff', 'Debuff', 'Neutral'];
const rangType = (t: string) => {
  const i = ORDRE_TYPE.indexOf(t);
  return i === -1 ? ORDRE_TYPE.length : i;
};

export function lireFiches(racine: string): DetailMonstre[] {
  const dossier = join(racine, 'public/data/skills');
  return readdirSync(dossier)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dossier, f), 'utf8')) as DetailMonstre);
}

export function construireIndex(fiches: readonly DetailMonstre[]): IndexCompetences {
  const effetsParNom = new Map<string, EffetIndexe>();
  for (const d of fiches)
    for (const c of d.competences)
      for (const e of c.effets) {
        if (!e.nom || effetsParNom.has(e.nom)) continue;
        effetsParNom.set(e.nom, { nom: e.nom, type: e.type ?? 'Neutral', icone: e.icone });
      }
  const effets = [...effetsParNom.values()].sort((a, b) => rangType(a.type) - rangType(b.type) || a.nom.localeCompare(b.nom));
  const position = new Map(effets.map((e, i) => [e.nom, i]));

  const monstres: Record<string, EntreeIndex> = {};
  for (const d of [...fiches].sort((a, b) => a.com2usId - b.com2usId)) {
    const siens = new Set<number>();
    let stats = 0;
    let drapeaux = 0;
    for (const c of d.competences) {
      for (const e of c.effets) {
        if (e.nom) siens.add(position.get(e.nom)!);
        if (e.surCritique) drapeaux |= DRAPEAU_SUR_CRITIQUE;
      }
      if (c.passif) drapeaux |= DRAPEAU_PASSIF;
      const { formule } = formuleRetenueAvecOrigine(c);
      if (!formule) continue;
      // Un sort qui frappe : sa portée, et les stats du lanceur qu'il emploie.
      if (porteeRetenue(c)) drapeaux |= DRAPEAU_ZONE;
      for (const m of formule.matchAll(/\{([^}]+)\}/g)) {
        const s = STAT_DU_JETON[m[1]];
        if (s) stats |= bitStat(s);
      }
    }
    monstres[d.com2usId] = [[...siens].sort((a, b) => a - b), stats, drapeaux];
  }
  return { version: VERSION_INDEX, effets, monstres };
}

// Le fichier : une ligne par effet et par monstre, pour qu'une régénération se
// relise en revue (un JSON sur une seule ligne donnerait un diff illisible).
export function indexEnTexte(index: IndexCompetences): string {
  const effets = index.effets.map((e) => '    ' + JSON.stringify(e)).join(',\n');
  const monstres = Object.entries(index.monstres)
    .map(([id, e]) => `    ${JSON.stringify(id)}: ${JSON.stringify(e)}`)
    .join(',\n');
  return `{\n  "version": ${index.version},\n  "effets": [\n${effets}\n  ],\n  "monstres": {\n${monstres}\n  }\n}\n`;
}
