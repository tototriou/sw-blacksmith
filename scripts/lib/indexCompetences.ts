// Construction de l'index des compétences (`src/lib/indexCompetences.ts`) à
// partir des fiches de `public/data/skills`. Lancée par
// `node scripts/index-competences.mjs`, vérifiée par
// `tests/index-competences.test.ts`.
//
// ⚠️ **Ce que l'app RETIENT, pas les champs bruts** (skill game-data-curation) :
// - un sort FRAPPE si l'app lui calcule des dégâts : actif avec un profil de
//   dégâts (`skillDamageProfile`, qui écarte soins et sorts sans attaque), ou
//   passif offensif (`monsterOffensivePassives`). Un soin proportionnel aux PV
//   n'est pas un « dégât proportionnel aux PV » ;
// - ses dégâts proportionnels se lisent dans la formule retenue
//   (`formuleRetenueAvecOrigine`, qui va chercher le ratio d'un sort dans sa
//   compétence auxiliaire quand la fiche est vide) ;
// - sa zone dans la portée retenue (`porteeRetenue`, qui corrige les `aoe` que
//   la prose contredit).
//
// ⚠️ **Les effets sont ceux des compétences du monstre**, pas de leurs
// auxiliaires : c'est ce que la fiche affiche, et ce que filtre SWARFARM.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Competence, DetailMonstre } from '../../src/lib/monsterSkills';
import { formuleRetenueAvecOrigine, monsterOffensivePassives, porteeRetenue, skillDamageProfile } from '../../src/lib/damage';
import {
  DRAPEAU_PASSIF,
  DRAPEAU_SUR_CRITIQUE,
  DRAPEAU_ZONE,
  ORDRE_PROPORTIONS,
  PROPORTION_DU_JETON,
  VERSION_INDEX,
  type EffetIndexe,
  type EntreeIndex,
  type IndexCompetences,
} from '../../src/lib/indexCompetences';

// L'ordre des effets dans l'index : par type, puis par nom — stable, pour un
// diff lisible à chaque régénération.
const ORDRE_TYPE = ['Buff', 'Debuff', 'Neutral'];
const rangType = (t: string) => {
  const i = ORDRE_TYPE.indexOf(t);
  return i === -1 ? ORDRE_TYPE.length : i;
};

// La clé d'un jeton de formule ; un jeton inconnu garde son nom brut.
const cleDuJeton = (jeton: string): string => (PROPORTION_DU_JETON as Record<string, string>)[jeton] ?? jeton;

export function lireFiches(racine: string): DetailMonstre[] {
  const dossier = join(racine, 'public/data/skills');
  return readdirSync(dossier)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dossier, f), 'utf8')) as DetailMonstre);
}

// Les compétences d'un monstre qui FRAPPENT, au sens de l'app.
function competencesQuiFrappent(d: DetailMonstre): Competence[] {
  const passifs = new Set(monsterOffensivePassives(d).map((p) => p.profile.skillCom2usId));
  return d.competences.filter((c) => (c.passif ? c.com2usId != null && passifs.has(c.com2usId) : skillDamageProfile(c) != null));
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
  const positionEffet = new Map(effets.map((e, i) => [e.nom, i]));

  // Les dégâts proportionnels de chaque monstre, en clés.
  const parMonstre = new Map<number, { siens: Set<number>; cles: Set<string>; drapeaux: number }>();
  for (const d of fiches) {
    const siens = new Set<number>();
    const cles = new Set<string>();
    let drapeaux = 0;
    for (const c of d.competences) {
      for (const e of c.effets) {
        if (e.nom) siens.add(positionEffet.get(e.nom)!);
        if (e.surCritique) drapeaux |= DRAPEAU_SUR_CRITIQUE;
      }
      if (c.passif) drapeaux |= DRAPEAU_PASSIF;
    }
    for (const c of competencesQuiFrappent(d)) {
      if (porteeRetenue(c)) drapeaux |= DRAPEAU_ZONE;
      for (const m of formuleRetenueAvecOrigine(c).formule.matchAll(/\{([^}]+)\}/g)) cles.add(cleDuJeton(m[1]));
    }
    parMonstre.set(d.com2usId, { siens, cles, drapeaux });
  }

  // Les clés connues dans leur ordre d'affichage, puis les jetons inconnus.
  const vues = new Set([...parMonstre.values()].flatMap((m) => [...m.cles]));
  const proportions = [...ORDRE_PROPORTIONS.filter((k) => vues.has(k)), ...[...vues].filter((k) => !(ORDRE_PROPORTIONS as readonly string[]).includes(k)).sort()];
  const positionCle = new Map(proportions.map((k, i) => [k, i]));

  const monstres: Record<string, EntreeIndex> = {};
  for (const [id, m] of [...parMonstre].sort((a, b) => a[0] - b[0])) {
    monstres[id] = [[...m.siens].sort((a, b) => a - b), [...m.cles].map((k) => positionCle.get(k)!).sort((a, b) => a - b), m.drapeaux];
  }
  return { version: VERSION_INDEX, effets, proportions, monstres };
}

// Le fichier : une ligne par effet et par monstre, pour qu'une régénération se
// relise en revue (un JSON sur une seule ligne donnerait un diff illisible).
export function indexEnTexte(index: IndexCompetences): string {
  const effets = index.effets.map((e) => '    ' + JSON.stringify(e)).join(',\n');
  const monstres = Object.entries(index.monstres)
    .map(([id, e]) => `    ${JSON.stringify(id)}: ${JSON.stringify(e)}`)
    .join(',\n');
  return `{\n  "version": ${index.version},\n  "effets": [\n${effets}\n  ],\n  "proportions": ${JSON.stringify(index.proportions)},\n  "monstres": {\n${monstres}\n  }\n}\n`;
}
