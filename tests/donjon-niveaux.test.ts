// Le niveau des sorts de l'Optimizer de donjon (src/lib/donjon/niveauxSorts.ts) :
// la fiche d'un monstre sous les niveaux du joueur, de l'état gardé jusqu'au
// combat.
//
// Ce qui serait GRAVE ET INVISIBLE :
//  - un sort baissé que le combat lancerait encore à sa recharge maximale : la
//    rotation dite « tue » ne se rejouerait pas en jeu ;
//  - un niveau qui retirerait une autre amélioration que les dernières du jeu ;
//  - une baisse qui ne toucherait que la recharge, et laisserait au sort les
//    dégâts ou le taux d'un niveau qu'il n'a pas ;
//  - un niveau changé qui laisserait le résultat affiché se dire à jour ;
//  - un monstre voisin dont la fiche changerait avec celle qu'on baisse.
//
// ⚠️ « Maximum d'office, que le joueur baisse » est une règle DONNÉE PAR
// L'UTILISATEUR. Qu'un niveau retire les DERNIÈRES améliorations de la fiche
// est lu dans la donnée (une amélioration par niveau, dans l'ordre du jeu),
// sans relevé en jeu : les libellés le disent.

import { simulerCombat, type TourAllie, type TourJoue } from '../src/lib/donjon/combat';
import { ETAT_DONJON_PAR_DEFAUT, entreeDeLEtat, lireEtatDonjon, membresDe, signatureDeLEtat, type EtatDonjon } from '../src/lib/donjon/etat';
import { kitDuCombat } from '../src/lib/donjon/kit';
import {
  ameliorationsManquantes, competenceAuNiveau, detailAuxNiveaux, niveauDuSort, niveauMaxDe, niveauxApresChoix, rechargeAuNiveau, sortsARegler, sortsBaisses,
} from '../src/lib/donjon/niveauxSorts';
import { equipeAuCombat } from '../src/lib/donjon/recherche';
import type { Competence } from '../src/lib/monsterSkills';
import { loadBoxItemsForExclusion } from '../scripts/lib/loadMonster';
import { loadMonsterSkills } from '../scripts/lib/skillsData';
import { COMPTE_BANC, DEBORAH, FRODO, JULIE, MANNEQUIN, MONSTRES, combatSur, donjonDeTest, ennemiComme, equipeDuBanc } from './donjon-fixture';
import { egal, ok, titre } from './outils';

const allies = (tours: readonly TourJoue[]): TourAllie[] => tours.filter((t): t is TourAllie => t.camp === 'allie');
// Les sorts de l'exemple : le sort 1 de Frodo (It Stings!), les sorts 2 et 3 de Julie (Freezing Shot, Thousand Shots).
const IT_STINGS = '23601';
const FREEZING_SHOT = '5506';
const THOUSAND_SHOTS = '5511';

function sort(com2usId: number, id: string): Competence {
  const c = loadMonsterSkills(com2usId)?.competences.find((x) => String(x.com2usId) === id);
  if (!c) throw new Error(`sort ${id} absent de la fiche de ${com2usId}`);
  return c;
}

export function testDonjonNiveauxSorts() {
  titre('Donjon · niveau des sorts — ce qu’un niveau laisse à un sort');
  const s3 = sort(JULIE, THOUSAND_SHOTS);
  egal(s3.ameliorations, ['Damage +5%', 'Damage +10%', 'Cooltime Turn -1'], 'Thousand Shots (Julie) : trois améliorations, la recharge en dernier');
  egal([niveauMaxDe(s3), niveauDuSort(s3, undefined), niveauDuSort(s3, {}), niveauDuSort(s3, { [FREEZING_SHOT]: 2 })], [4, 4, 4, 4],
    'sans réglage sur lui, un sort est à son niveau maximal (règle donnée par l’utilisateur) : une amélioration par niveau au-delà du premier');
  egal([niveauDuSort(s3, { [THOUSAND_SHOTS]: 3 }), niveauDuSort(s3, { [THOUSAND_SHOTS]: 0 }), niveauDuSort(s3, { [THOUSAND_SHOTS]: 9 }), niveauDuSort(s3, { [THOUSAND_SHOTS]: Number.NaN })], [3, 1, 4, 4],
    'un niveau baissé est lu, ramené entre 1 et le maximum ; un niveau illisible vaut le maximum');
  egal([4, 3, 2, 1].map((n) => competenceAuNiveau(s3, n).ameliorations), [['Damage +5%', 'Damage +10%', 'Cooltime Turn -1'], ['Damage +5%', 'Damage +10%'], ['Damage +5%'], []],
    'un niveau garde les premières améliorations de la fiche et retire les dernières (lu dans la donnée, sans relevé en jeu)');
  ok(competenceAuNiveau(s3, 4) === s3, 'au maximum, la compétence revient telle quelle');
  egal([4, 3, 1].map((n) => ameliorationsManquantes(s3, n)), [[], ['Cooltime Turn -1'], ['Damage +5%', 'Damage +10%', 'Cooltime Turn -1']], 'ce qui manque au sort à ce niveau, dans l’ordre du jeu');
  egal([4, 3, 1].map((n) => rechargeAuNiveau(s3, n)), [4, 5, 5], 'sa recharge : 4 tours au maximum, 5 sans sa réduction');
  egal(rechargeAuNiveau(sort(JULIE, '5501'), 5), null, 'un sort sans recharge n’en a à aucun niveau');

  const julie = loadMonsterSkills(JULIE);
  const frodo = loadMonsterSkills(FRODO);
  egal([sortsARegler(julie).map((c) => c.nom), sortsARegler(frodo).map((c) => c.nom), sortsARegler(null)], [['Double Shot', 'Freezing Shot', 'Thousand Shots'], ['It Stings!', 'Star of Eärendil'], []],
    'se règlent les sorts que le jeu améliore : le passif de Frodo, sans amélioration, n’en est pas');
  egal([sortsBaisses(julie, undefined), sortsBaisses(julie, { [THOUSAND_SHOTS]: 3, [FREEZING_SHOT]: 6 }), sortsBaisses(julie, { [THOUSAND_SHOTS]: 3, [FREEZING_SHOT]: 5 }), sortsBaisses(julie, { [IT_STINGS]: 1 })], [0, 1, 2, 0],
    'les sorts tenus sous leur maximum se comptent : ni un niveau égal au maximum, ni le sort d’un autre monstre');

  titre('Donjon · niveau des sorts — la fiche que lisent le combat et la recherche');
  ok(detailAuxNiveaux(julie, undefined) === julie && detailAuxNiveaux(julie, {}) === julie && detailAuxNiveaux(julie, { [THOUSAND_SHOTS]: 4 }) === julie, 'sans sort baissé, la fiche revient telle quelle');
  egal(detailAuxNiveaux(null, { [THOUSAND_SHOTS]: 3 }), null, 'sans fiche : rien');
  const baissee = detailAuxNiveaux(julie, { [THOUSAND_SHOTS]: 3 });
  egal([kitDuCombat(julie).sorts.map((s) => s.recharge), kitDuCombat(baissee).sorts.map((s) => s.recharge)], [[0, 3, 4], [0, 3, 5]], 'le combat lit la recharge du niveau : celle du sort 3 passe de 4 à 5 tours, les autres ne bougent pas');
  ok(baissee !== julie && julie?.competences[2].ameliorations.length === 3, '… sur une copie : la fiche du jeu reste entière');
  egal([7, 4, 3, 1].map((n) => kitDuCombat(detailAuxNiveaux(frodo, { [IT_STINGS]: n })).sorts[0].nocifs[0].taux), [70, 55, 50, 50],
    'le taux d’un effet suit le niveau : la baisse de DEF de Frodo à 70 % au maximum, 55 % au niveau 4 (une seule hausse acquise), 50 % au niveau 3');

  titre('Donjon · niveau des sorts — le choix d’un niveau dans l’état');
  egal(niveauxApresChoix(undefined, s3, 3), { [THOUSAND_SHOTS]: 3 }, 'un sort baissé entre dans les réglages du monstre');
  egal(niveauxApresChoix({ [THOUSAND_SHOTS]: 3, [FREEZING_SHOT]: 5 }, s3, 4), { [FREEZING_SHOT]: 5 }, 'un sort remis au maximum en sort : l’état ne garde que ce qui est baissé');
  egal([niveauxApresChoix({}, s3, 0), niveauxApresChoix({}, s3, 12)], [{ [THOUSAND_SHOTS]: 1 }, {}], 'un niveau hors bornes est ramené entre 1 et le maximum');

  titre('Donjon · niveau des sorts — une amélioration par niveau, dans tout le corpus');
  // La règle « niveau n = n − 1 améliorations acquises » ne tient que si la fiche en porte une par niveau.
  let ameliorables = 0;
  const ecarts: string[] = [];
  for (const m of MONSTRES) {
    for (const c of loadMonsterSkills(m.com2usId ?? null)?.competences ?? []) {
      if (c.ameliorations.length === 0) continue;
      ameliorables++;
      if (c.niveauMax !== c.ameliorations.length + 1) ecarts.push(`${m.name} · ${c.nom} : niveau ${c.niveauMax}, ${c.ameliorations.length} amélioration(s)`);
    }
  }
  ok(ameliorables > 5000, `${ameliorables} sorts améliorables lus`);
  egal(ecarts, [], 'le niveau maximal de la donnée est partout le nombre d’améliorations plus un');
}

export function testDonjonNiveauxEtat() {
  titre('Donjon · niveau des sorts — gardé avec l’état de l’outil');
  egal(ETAT_DONJON_PAR_DEFAUT.niveaux, {}, 'd’office : aucun sort baissé');
  const garde: EtatDonjon = { ...ETAT_DONJON_PAR_DEFAUT, equipe: ['106', '107', '108', '109', '110'], niveaux: { '107': { [THOUSAND_SHOTS]: 3, [FREEZING_SHOT]: 5 }, '106': { [IT_STINGS]: 4 } } };
  egal(lireEtatDonjon(JSON.stringify(garde)), garde, 'des niveaux gardés reviennent tels quels');
  egal(lireEtatDonjon(JSON.stringify({ ...ETAT_DONJON_PAR_DEFAUT, niveaux: undefined })).niveaux, {}, 'un état gardé avant ce réglage : tous les sorts au maximum');
  egal(lireEtatDonjon(JSON.stringify({ ...garde, niveaux: { '107': { [THOUSAND_SHOTS]: 3, sort: 2, [FREEZING_SHOT]: 0, '5501': 2.5, '5502': '3' }, '108': {}, '109': 'tout', '110': [1] } })).niveaux,
    { '107': { [THOUSAND_SHOTS]: 3 } }, 'un niveau mal formé est écarté (ni entier, ni d’au moins 1, ni sous un identifiant de sort), les autres restent ; un monstre sans sort baissé disparaît');
  ok(signatureDeLEtat(garde) !== signatureDeLEtat({ ...garde, niveaux: {} }) && signatureDeLEtat(garde) !== signatureDeLEtat({ ...garde, niveaux: { ...garde.niveaux, '107': { [THOUSAND_SHOTS]: 2 } } }),
    'changer le niveau d’un sort périme le résultat affiché');

  titre('Donjon · niveau des sorts — de l’état au combat');
  const d = donjonDeTest('geant-abysses-hard');
  const box = loadBoxItemsForExclusion(COMPTE_BANC);
  const banc = equipeDuBanc();
  const details = new Map(d.details);
  for (const m of banc.equipe) details.set(m.espece.com2usId!, m.detail);
  const recharges = (etat: EtatDonjon) => membresDe(etat, box, details).map((m) => kitDuCombat(m.detail).sorts.map((s) => s.recharge));
  egal(recharges({ ...garde, niveaux: {} }), [[0, 3], [0, 3, 4], [0, 2, 3], [0, 3, 3], [0, 3]], 'sans réglage : les recharges des sorts améliorés au maximum');
  egal(recharges(garde), [[0, 3], [0, 4, 5], [0, 2, 3], [0, 3, 3], [0, 3]], 'Julie sans ses réductions de recharge : 4 et 5 tours ; le sort 1 de Frodo, baissé sans toucher à une recharge, ne change rien aux siennes');
  const membres = membresDe(garde, box, details);
  ok(membres[2].detail === details.get(membres[2].espece.com2usId!) && membres[4].detail === details.get(DEBORAH), '… et la fiche d’un monstre sans sort baissé est celle du jeu, la même');
  ok(details.get(JULIE)?.competences[2].ameliorations.length === 3, '… comme celle de Julie dans les fiches lues : la baisse ne s’y écrit pas');
  egal(recharges({ ...garde, niveaux: { '108': garde.niveaux['107'] } }), recharges({ ...garde, niveaux: {} }), 'les niveaux d’un monstre ne valent que pour lui : posés sur Prilea, ceux de Julie ne changent rien');
  const entree = entreeDeLEtat(garde, { donjon: d.donjon, box, runes: banc.runes, artefacts: banc.artefacts, reliques: banc.reliques, details });
  egal(kitDuCombat(entree.equipe[1].detail).sorts.map((s) => s.recharge), [0, 4, 5], 'la recherche reçoit la même équipe : elle juge ses builds sur les sorts baissés');

  // Julie seule face à un mannequin : sa rotation dit quand un sort revient.
  const golem = d.vagues[0][1];
  const rotation = (niveaux: EtatDonjon['niveaux'], vagues = [[ennemiComme(golem, MANNEQUIN)]]) => {
    const equipe = membresDe({ ...garde, niveaux }, box, details);
    const julie = equipeAuCombat(equipe, equipe.map((m) => m.fiche))[1];
    return allies(simulerCombat(combatSur([julie], vagues), null, { journal: true }).tours);
  };
  const AU_MAX: EtatDonjon['niveaux'] = {};
  const SANS_RECHARGE_S3: EtatDonjon['niveaux'] = { '107': { [THOUSAND_SHOTS]: 3 } };
  egal([AU_MAX, SANS_RECHARGE_S3, garde.niveaux].map((n) => rotation(n).slice(0, 11).map((t) => t.sort).join('')), ['32113211321', '32112312113', '32111321113'],
    'la rotation suit les niveaux : le sort 3 revient au 5e tour au maximum, au 6e sans sa réduction ; le sort 2 baissé aussi revient un tour plus tard');
  const deuxVagues = [[ennemiComme(golem, { pv: 1, vit: 1 })], [ennemiComme(golem, MANNEQUIN)]];
  egal([AU_MAX, SANS_RECHARGE_S3].map((n) => rotation(n, deuxVagues).find((t) => t.vague === 1 && t.sort === 3)?.tour), [3, 4],
    'après une vague finie au sort 3, il revient au 3e tour de la suivante au maximum, au 4e sans sa réduction de recharge');
  const degats = (niveau: number) => rotation({ '107': { [THOUSAND_SHOTS]: niveau } })[0].cibles[0].degats;
  ok(degats(3) === degats(4) && degats(2) < degats(3) && degats(1) < degats(2), 'les dégâts suivent le niveau : les mêmes au niveau 3 (seule la recharge manque), moindres au niveau 2, moindres encore au niveau 1');
  ok(Math.abs(degats(4) / degats(1) - 1.15) < 0.002 && Math.abs(degats(2) / degats(1) - 1.05) < 0.002,
    `… de la somme des hausses acquises : +15 % au maximum, +5 % au niveau 2 (${(degats(4) / degats(1)).toFixed(4)} et ${(degats(2) / degats(1)).toFixed(4)})`);
}
