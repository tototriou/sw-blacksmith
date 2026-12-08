// L'index des compétences du bestiaire (`scripts/lib/indexCompetences.ts` →
// `public/data/competences-index.json`), sur le VRAI corpus.
//
// Ce qui casserait sans bruit : un index qui ne suit plus les fiches (une
// régénération oubliée) filtrerait sur des compétences d'hier ; un index qui
// lirait les champs BRUTS raterait la stat d'un sort dont la fiche est vide
// (son ratio est dans l'auxiliaire) et la zone d'un sort que la prose corrige.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DetailMonstre } from '../src/lib/monsterSkills';
import { profilCompetences, type IndexCompetences } from '../src/lib/indexCompetences';
import { construireIndex, indexEnTexte, lireFiches } from '../scripts/lib/indexCompetences';
import { egal, ok, titre } from './outils';

const racine = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

export default function testIndexCompetences() {
  titre('Index des compétences — généré des fiches, avec ce que retient l’app');

  const fiches = lireFiches(racine);
  const index = construireIndex(fiches);
  const fichier = readFileSync(resolve(racine, 'public/data/competences-index.json'), 'utf8').replace(/\r\n/g, '\n');
  ok(fichier === indexEnTexte(index), 'le fichier suit les fiches (sinon : node scripts/index-competences.mjs)');
  egal(Object.keys(index.monstres).length, fiches.length, 'une entrée par fiche');
  const lu = JSON.parse(fichier) as IndexCompetences;
  egal(lu, index, 'le fichier se relit tel quel');

  // Homunculus (Attack) : Magic Ray, attaque de zone qui gèle et retire un bonus.
  const homo = profilCompetences(index, 1000101);
  ok(!!homo && homo.effets.has('Freeze') && homo.effets.has('Remove Buff'), 'Homunculus (Attack) : Gel et Retrait de bonus');
  ok(!!homo && homo.zone && homo.stats.has('atk') && !homo.passif, 'Homunculus (Attack) : attaque de zone, sur l’ATQ, sans passif');

  // Les deux faces d'une collab ont les mêmes compétences.
  egal(index.monstres[30314], index.monstres[30914], 'Satoru Gojo et Werner : le même profil');
  ok(profilCompetences(index, 30215)?.passif === true, 'Ryomen Sukuna : une compétence passive');
  egal(profilCompetences(index, null), null, 'sans identifiant : aucun profil');
  egal(profilCompetences(index, 999999999), null, 'sans fiche : aucun profil');

  // La formule RETENUE : Purification, Cooperation! (21415), fiche vide, ratio
  // 4.5*{ATK} dans son auxiliaire.
  const parSort = (id: number) => fiches.flatMap((d) => d.competences).find((c) => c.com2usId === id)!;
  const seul = (id: number): DetailMonstre => ({ com2usId: 1, archetype: null, skillUpsToMax: null, awakensFrom: null, awakensTo: null, source: [], competences: [parSort(id)] });
  const nezuko = parSort(21415);
  ok(!!nezuko && !(nezuko.formule ?? '').trim(), 'témoin : la fiche de 21415 n’a pas de formule');
  ok(profilCompetences(construireIndex([seul(21415)]), 1)?.stats.has('atk') === true, '21415 : sur l’ATQ, par sa compétence auxiliaire');
  // La portée RETENUE : Hollow Purple (20014), `aoe: false` que la prose contredit.
  ok(parSort(20014)?.aoe === false, 'témoin : 20014 est « une cible » dans la donnée');
  const gojo = profilCompetences(construireIndex([seul(20014)]), 1);
  ok(gojo?.zone === true && gojo.stats.has('def'), '20014 : attaque de zone, sur la DEF (portée retenue)');
  // Un jeton qui parle de la CIBLE ne dit pas la stat du lanceur.
  const cible = construireIndex([{ ...seul(20014), competences: [{ ...parSort(20014), com2usId: -1, formule: '0.2*{Target MAX HP}' }] }]);
  egal([...(profilCompetences(cible, 1)?.stats ?? [])], [], '« Target MAX HP » : pas une stat du lanceur');
}
