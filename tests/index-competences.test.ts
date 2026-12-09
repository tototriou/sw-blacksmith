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
import { ORDRE_PROPORTIONS, PROPORTION_DU_JETON, profilCompetences, type IndexCompetences } from '../src/lib/indexCompetences';
import { formuleRetenueAvecOrigine, skillDamageProfile } from '../src/lib/damage';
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
  ok(!!homo && homo.zone && homo.proportions.has('atk') && !homo.passif, 'Homunculus (Attack) : attaque de zone, proportionnelle à l’ATQ, sans passif');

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
  ok(profilCompetences(construireIndex([seul(21415)]), 1)?.proportions.has('atk') === true, '21415 : proportionnel à l’ATQ, par sa compétence auxiliaire');
  // La portée RETENUE : Hollow Purple (20014), `aoe: false` que la prose contredit.
  ok(parSort(20014)?.aoe === false, 'témoin : 20014 est « une cible » dans la donnée');
  const gojo = profilCompetences(construireIndex([seul(20014)]), 1);
  ok(gojo?.zone === true && gojo.proportions.has('def'), '20014 : attaque de zone, proportionnelle à la DEF (portée retenue)');

  // Dégâts proportionnels : SOI-MÊME ou la CIBLE, jamais confondus.
  const sorts = fiches.flatMap((d) => d.competences);
  const sortAvec = (jeton: string) => sorts.find((c) => !c.passif && skillDamageProfile(c) != null && formuleRetenueAvecOrigine(c).formule.includes(`{${jeton}}`) && !formuleRetenueAvecOrigine(c).formule.includes('{MAX HP}'))!;
  const surCible = profilCompetences(construireIndex([seul(sortAvec('Target MAX HP').com2usId!)]), 1);
  ok(!!surCible && surCible.proportions.has('pvMaxCible') && !surCible.proportions.has('pvMax'), `${sortAvec('Target MAX HP').nom} : proportionnel aux PV max de la CIBLE, pas aux siens`);
  // Deux jetons, une même grandeur : les alliés en vie (Justice, Rolling Cannon).
  for (const id of [7806, 13313]) ok(profilCompetences(construireIndex([seul(id)]), 1)?.proportions.has('alliesEnVie') === true, `${parSort(id).nom} (${id}) : proportionnel aux alliés en vie`);
  // Un SOIN proportionnel n'est pas un dégât : Synergy soigne selon les alliés.
  ok(/^Recovers/.test(parSort(1413).description ?? ''), 'témoin : Synergy (1413) soigne');
  egal([...(profilCompetences(construireIndex([seul(1413)]), 1)?.proportions ?? [])], [], 'Synergy : aucun dégât proportionnel');

  // ⚠️ Ne rien oublier : chaque grandeur des formules retenues du corpus a sa
  // clé, et chaque clé de l'index son libellé.
  const jetons = new Set(sorts.flatMap((c) => [...formuleRetenueAvecOrigine(c).formule.matchAll(/\{([^}]+)\}/g)].map((m) => m[1])));
  const inconnus = [...jetons].filter((j) => !(j in PROPORTION_DU_JETON));
  egal(inconnus, [], 'chaque grandeur des formules a sa clé (PROPORTION_DU_JETON)');
  ok(index.proportions.every((k) => (ORDRE_PROPORTIONS as readonly string[]).includes(k)), 'chaque clé de l’index est ordonnée et libellée');
  ok(index.proportions.includes('pvMax') && index.proportions.includes('pvMaxCible') && index.proportions.includes('spdRelative'), 'PV max (soi-même), PV max (cible), VIT comparée : présents');
}
