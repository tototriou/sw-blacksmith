// Tests de rendu — l'écran de l'Optimizer de donjon (Outils) : la page
// (OptimizerDonjonVue, OptimizerDonjonSection.tsx) et son résultat
// (ResultatDonjon.tsx), aux deux formats et dans les deux langues.
//
// Chaque résultat rendu vient d'un vrai combat (`jugerEquipe`) ou d'une vraie
// recherche (`rechercherEquipeDUnBloc`) sur le compte du banc : ce que le
// calcul dit doit se LIRE à l'écran.
//
// Ce qui serait GRAVE ET INVISIBLE :
//  - une recherche qu'on pourrait lancer sur une équipe incomplète, ou deux
//    fois le même monstre dans l'équipe ;
//  - un objectif manqué affiché comme tenu, ou une probabilité lue comme une
//    certitude ;
//  - un résultat d'une autre équipe montré sans dire qu'il est périmé ;
//  - l'équipement porté présenté comme « les builds trouvés » ;
//  - une condition posée par le joueur (set imposé, stat mini ou maxi) que la
//    page ne montrerait pas, ou une condition levée par la recherche sans le
//    dire ;
//  - un sort baissé par le joueur que la page montrerait au maximum, ou un
//    niveau qui ne dirait pas ce qu'il retire au sort ;
//  - une probabilité estimée sur des combats tirés présentée comme calculée ;
//  - un format ou une langue qui perdrait un bloc de l'écran.

import type { ComponentProps, ReactElement } from 'react';
import { ConditionsDuMembre, NiveauxDuMembre, OptimizerDonjonVue } from '../../src/components/outils/donjon/OptimizerDonjonSection';
import ResultatDonjon from '../../src/components/outils/donjon/ResultatDonjon';
import type { ResultatDonjon as Resultat } from '../../src/hooks/useOptimizerDonjon';
import { ETAT_DONJON_PAR_DEFAUT, entreeDeLEtat, membresDe, signatureDeLEtat, type EtatDonjon } from '../../src/lib/donjon/etat';
import { OPTIONS_RECHERCHE_PAR_DEFAUT, jugerEquipe, rechercherEquipeDUnBloc, type ResultatRecherche } from '../../src/lib/donjon/recherche';
import { ISSUES_MAX, TIRAGES_PAR_DEFAUT } from '../../src/lib/donjon/scenario';
import { formatNombre } from '../../src/i18n/format';
import { setChoixLangue } from '../../src/hooks/useLangue';
import { loadBoxItemsForExclusion } from '../../scripts/lib/loadMonster';
import { COMPTE_BANC, FRODO, JULIE, MONSTRES, donjonDeTest, donneesDonjons, equipeDuBanc } from '../donjon-fixture';
import { egal, ok, titre } from '../outils';
import { auTelephone, bouton, boutons, rendre, texteVisible, valeurs } from './outils-rendu';

const BOX = loadBoxItemsForExclusion(COMPTE_BANC);
const D = donjonDeTest('geant-abysses-hard');
const DONNEES = donneesDonjons();
const BANC = equipeDuBanc();
const DETAILS = new Map(D.details);
for (const m of BANC.equipe) DETAILS.set(m.espece.com2usId!, m.detail);
const SOURCES = { donjon: D.donjon, box: BOX, runes: BANC.runes, artefacts: BANC.artefacts, reliques: BANC.reliques, details: DETAILS };

/** L'équipe d'exemple dans son ordre de jeu, Julie devant finir la vague 1 à son premier tour. */
const EQUIPE: EtatDonjon = {
  ...ETAT_DONJON_PAR_DEFAUT,
  equipe: ['106', '107', '108', '109', '110'],
  objectifs: { 'geant-abysses-hard': [{ sansTourEnnemi: 'tous', auPlusTard: { allie: '107', tour: 1 } }, { sansTourEnnemi: 'tous' }, { sansTourEnnemi: 'tous' }, { sansTourEnnemi: 'cible' }] },
};

type VueProps = ComponentProps<typeof OptimizerDonjonVue>;
function vue(etat: EtatDonjon, extra: Partial<VueProps> = {}): ReactElement {
  return (
    <OptimizerDonjonVue box={BOX} allMonsters={MONSTRES} etat={etat} setEtat={() => {}} donnees={DONNEES} details={DETAILS} pret statut="repos" etape={null}
      resultat={null} erreur={null} onDemander={() => {}} onArreter={() => {}} {...extra} />
  );
}

// Les sélecteurs nommés `nom`, dans l'ordre : leurs options et celle qu'ils montrent.
function selecteurs(html: string, nom: string): { options: string[]; choisie: string | null }[] {
  return [...html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)]
    .filter(([, attrs]) => valeurs(attrs, 'aria-label')[0] === nom)
    .map(([, , contenu]) => {
      const options = [...contenu.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)].map(([, attrs, texte]) => ({
        texte: texteVisible(texte),
        choisie: /\sselected(=""|\s|$)/.test(attrs),
      }));
      return { options: options.map((o) => o.texte), choisie: options.find((o) => o.choisie)?.texte ?? null };
    });
}
// Le morceau de page d'un bloc repéré par son attribut `data-…`, jusqu'au bloc suivant du même nom.
const blocs = (html: string, attribut: string) => html.split(new RegExp(`(?=<[a-z0-9]+\\b[^>]*\\s${attribut}[=\\s>])`)).slice(1).map(texteVisible);
// Un nombre mis en forme, tel que `texteVisible` le rend : ses espaces insécables deviennent des espaces.
const lu = (texte: string) => texte.replace(/\s+/g, ' ');
const cases = (html: string) => [...html.matchAll(/<input\b([^>]*type="checkbox"[^>]*)>/g)].map(([, attrs]) => /\schecked(=""|\s|$|\/)/.test(attrs));
// Les champs de saisie nommés, dans l'ordre : leur nom et la valeur qu'ils montrent.
const champs = (html: string) =>
  [...html.matchAll(/<input\b([^>]*)>/g)]
    .map(([, attrs]) => ({ nom: valeurs(attrs, 'aria-label')[0], valeur: valeurs(attrs, 'value')[0] ?? '' }))
    .filter((c) => c.nom !== undefined);

/** Le résultat d'une simulation de l'équipement porté, tel que le Worker le rend. */
function simulation(etat: EtatDonjon): Resultat {
  return { recherche: null, equipe: jugerEquipe(entreeDeLEtat(etat, SOURCES)), signature: signatureDeLEtat(etat) };
}

export function testRenduOptimizerDonjonPage() {
  titre('Optimizer de donjon · rendu — sans compte');
  const sansCompte = texteVisible(rendre(vue(ETAT_DONJON_PAR_DEFAUT, { box: [] })));
  egal(sansCompte, "Aucun compte importé L'Optimizer de donjon cherche dans tes runes et tes artéfacts : importe ton compte pour l'utiliser.", 'la page dit pourquoi elle est vide');
  const relecture = texteVisible(rendre(vue(ETAT_DONJON_PAR_DEFAUT, { box: [], hydrating: true })));
  ok(!relecture.includes('Aucun compte importé') && relecture.length > 0, 'pendant la relecture du compte gardé, elle ne dit pas qu’il n’y en a pas');

  titre('Optimizer de donjon · rendu — la page à l’ordinateur, équipe vide');
  const vide = rendre(vue(ETAT_DONJON_PAR_DEFAUT));
  const texteVide = texteVisible(vide);
  ok(texteVide.startsWith('Optimizer de donjon Une équipe de cinq, un objectif par vague'), 'le titre et la phrase de la page');
  const places = [1, 2, 3, 4, 5].map((n) => selecteurs(vide, `Place ${n}`)[0]);
  egal(places.map((p) => p?.choisie), Array(5).fill('Choisir un monstre…'), 'cinq places, vides');
  const equipes = BOX.filter((b) => b.gear).length;
  egal(places.map((p) => p.options.length), Array(5).fill(equipes + 1), 'chaque place propose les monstres équipés du compte');
  ok(['Frodo · VIT 249', 'Julie · VIT 147', 'Prilea · VIT 236', 'Luna · VIT 146', 'Deborah · VIT 201'].every((o) => places[0].options.includes(o)),
    'un monstre se lit avec la vitesse de sa fiche : deux exemplaires se distinguent');
  egal(places[0].options.slice(1), [...places[0].options.slice(1)].sort((a, b) => a.localeCompare(b)), 'rangés par nom');
  egal(texteVide.split('Leader').length - 1, 1, 'un seul leader : la première place');
  egal(boutons(vide).map((b) => b.ariaLabel).filter((nom) => nom?.startsWith('Échanger')),
    ['Échanger les places 1 et 2', 'Échanger les places 2 et 3', 'Échanger les places 3 et 4', 'Échanger les places 4 et 5'],
    'l’ordre de jeu se change par un bouton par place, sans glisser : il échange la place avec la suivante, et la dernière n’en a pas');
  ok(!vide.includes('data-donjon-conditions'), 'pas de conditions sur une place vide');
  egal(selecteurs(vide, 'Donjon')[0], { options: ['Castel du Géant · Abysses (Hard)', 'Antre du Dragon · Abysses (Hard)'], choisie: 'Castel du Géant · Abysses (Hard)' }, 'les deux donjons, le Géant d’office');
  const vagues = blocs(vide, 'data-donjon-vagues')[0] ?? '';
  ok(['Vague 1', 'Vague 2', 'Vague 3', 'Vague 4', 'Mini-boss', 'Boss'].every((m) => vagues.includes(m)), 'les quatre vagues, le mini-boss et le boss');
  ok(vagues.includes(`PV ${lu(formatNombre(359850, 'fr'))}`) && vagues.includes('VIT 169'), 'les PV du boss (359 850) et la vitesse des golems de la vague 2 (169)');
  egal(valeurs(vide, 'title').filter((v) => v.includes('niv. ')).length, 15, 'quinze ennemis (4, 3, 5 et 3), chacun avec son nom et son niveau en infobulle');
  egal(blocs(vide, 'data-donjon-vague').length, 4, 'un objectif par vague');
  egal(selecteurs(vide, 'Vague finie au plus tard').map((s) => [s.options, s.choisie]), Array(4).fill([['Sans échéance'], 'Sans échéance']), 'sans équipe, aucune échéance à désigner');
  egal(selecteurs(vide, 'Tours des ennemis').map((s) => s.choisie), ['Aucun ennemi ne joue', 'Aucun ennemi ne joue', 'Aucun ennemi ne joue', 'La cible ne joue pas'],
    'd’office : aucun ennemi ne joue, et le boss ne joue pas');
  egal(selecteurs(vide, 'Tours des ennemis').map((s) => s.options.includes('La cible ne joue pas')), [false, true, false, true], '« la cible » n’est proposée que sur une vague qui en a une');
  egal(selecteurs(vide, "Cible de l'équipe").map((s) => s.choisie), ["IA (avantage d'élément)", '2. Kuhn', "IA (avantage d'élément)", '1. Abyssal Ancient Giant'],
    'la cible de l’équipe, d’office : le mini-boss, le boss, sinon l’IA');
  egal(selecteurs(vide, "Cible de l'équipe")[1].options, ["IA (avantage d'élément)", '1. Golem', '2. Kuhn', '3. Golem'], '… et elle se change pour l’IA ou pour un autre ennemi de la vague');
  ok(!vide.includes('data-donjon-tours-imposes'), 'sans équipe, aucun tour à imposer');
  egal(boutons(vide).filter((b) => b.presse !== null).map((b) => [b.texte, b.presse]),
    [['Scénario figé', true], ['Aléatoire', false], ['5 s', false], ['10 s', true], ['20 s', false]], 'scénario figé et 10 s par monstre, d’office');
  ok(texteVide.includes('Rien n\'est tiré : chaque monstre lance son sort le plus haut disponible'), 'le mode figé dit ce qu’il suppose');
  egal(cases(blocs(vide, 'data-donjon-options').length > 0 ? vide.slice(vide.indexOf('data-donjon-options')) : ''), [true, true, false],
    'artéfacts et sets Fight cochés, runes des autres monstres permises');
  const options = blocs(vide, 'data-donjon-options')[0] ?? '';
  ok(options.includes('Chercher aussi les artéfacts et la relique') && options.includes('Essayer des sets Fight si un objectif échoue'),
    'la première option dit qu’elle cherche aussi la relique ; la seconde, que les sets Fight ne viennent que si un objectif échoue');
  egal([bouton(vide, 'Chercher les builds')?.desactive, bouton(vide, "Simuler l'équipement porté")?.desactive], [true, true], 'équipe incomplète : rien ne se lance');
  egal(blocs(vide, 'data-donjon-etat')[0]?.startsWith("Choisis les cinq monstres de l'équipe."), true, '… et la ligne d’état dit pourquoi');
  ok(!bouton(vide, 'Arrêter'), 'pas de bouton « Arrêter » au repos');
  ok(texteVide.includes('Ce que le calcul ne fait pas') && texteVide.includes('Les sorts des ennemis ne sont pas simulés') && texteVide.includes("Un effet tenté à chaque coup ne l'est qu'une fois par sort."),
    'les limites du calcul sont écrites sur la page : les sorts des ennemis, les effets qui comptent');
  ok(!vide.includes('data-donjon-resultat'), 'aucun résultat avant une recherche');

  titre('Optimizer de donjon · rendu — l’équipe choisie');
  const pleine = rendre(vue(EQUIPE));
  const textePleine = texteVisible(pleine);
  egal([1, 2, 3, 4, 5].map((n) => selecteurs(pleine, `Place ${n}`)[0]?.choisie), ['Frodo · VIT 249', 'Julie · VIT 147', 'Prilea · VIT 236', 'Luna · VIT 146', 'Deborah · VIT 201'],
    'les cinq monstres, dans l’ordre de jeu');
  ok(!selecteurs(pleine, 'Place 2')[0].options.includes('Frodo · VIT 249') && selecteurs(pleine, 'Place 2')[0].options.includes('Julie · VIT 147'),
    'un monstre déjà placé n’est plus proposé ailleurs : jamais deux fois dans l’équipe');
  const conditions = blocs(pleine, 'data-donjon-conditions');
  egal(conditions.map((c) => c.startsWith('Sets imposés, stats mini et maxi, niveau des sorts')), Array(5).fill(true), 'les réglages de chaque monstre, repliés : rien de posé, le repli dit ce qu’on peut y régler');
  ok(!pleine.includes('data-donjon-conditions-ouvertes') && !pleine.includes('data-donjon-niveaux'), '… et repliés d’office, conditions comme niveaux des sorts : ouvrir le repli ne se fait que par un geste');
  const conditionne: EtatDonjon = { ...EQUIPE, contraintes: { '107': { sets: ['rage', 'will'], min: { cr: 100 } }, '109': { max: { spd: 260 } } } };
  const replis = (etat: EtatDonjon) => blocs(rendre(vue(etat)), 'data-donjon-conditions').map((c) => c.match(/^(Réglages \(\d+\)|Sets imposés, stats mini et maxi, niveau des sorts)/)?.[0]);
  const RIEN = 'Sets imposés, stats mini et maxi, niveau des sorts';
  egal(replis(conditionne), [RIEN, 'Réglages (3)', RIEN, 'Réglages (1)', RIEN], 'le repli compte ce qui est posé sur son monstre : deux sets et un minimum pour Julie, un maximum pour Luna');
  // Thousand Shots (5511) et Freezing Shot (5506) de Julie, It Stings! (23601) de Frodo.
  egal(replis({ ...conditionne, niveaux: { '107': { '5511': 3, '5506': 5 }, '106': { '23601': 4 }, '108': { '5511': 1 } } }), ['Réglages (1)', 'Réglages (5)', RIEN, 'Réglages (1)', RIEN],
    '… et ses sorts baissés : deux pour Julie, un pour Frodo ; un niveau posé sur le sort d’un autre monstre ne compte pas');
  egal(selecteurs(pleine, 'Vague finie au plus tard').map((s) => s.choisie), ['Julie, tour 1', 'Sans échéance', 'Sans échéance', 'Sans échéance'], 'l’échéance de la vague 1 : le premier tour de Julie');
  egal(selecteurs(pleine, 'Vague finie au plus tard')[1].options.slice(0, 5), ['Sans échéance', 'Frodo, tour 1', 'Frodo, tour 2', 'Julie, tour 1', 'Julie, tour 2'],
    'une échéance se donne au premier ou au second tour d’un monstre (le rejeu de Luna)');
  egal(blocs(pleine, 'data-donjon-tours-imposes').length, 4, 'les tours à imposer, repliés, sur chaque vague');
  ok(textePleine.includes('Imposer un sort, une cible, un effet posé') && !textePleine.includes('Tours imposés ('), 'rien d’imposé : le repli le dit');
  egal(selecteurs(rendre(vue({ ...EQUIPE, visees: { 'geant-abysses-hard': { '0': 3, '3': null } } })), "Cible de l'équipe").map((s) => s.choisie),
    ['4. Medium Crystal', '2. Kuhn', "IA (avantage d'élément)", "IA (avantage d'élément)"], 'la cible réglée par le joueur est celle que le sélecteur montre');
  const impose: EtatDonjon = { ...EQUIPE, decisions: { 'geant-abysses-hard': { '0:106:1': { sort: 2 }, '1:108:1': { sort: 3, effetsPoses: true }, '1:106:1': { effetsPoses: true } } } };
  const texteImpose = blocs(rendre(vue(impose)), 'data-donjon-vague');
  egal([texteImpose[0].includes('Tours imposés (1)'), texteImpose[1].includes('Tours imposés (2)'), texteImpose[2].includes('Imposer un sort')], [true, true, true],
    'le repli compte les tours imposés de sa vague');
  egal([bouton(pleine, 'Chercher les builds')?.desactive, bouton(pleine, "Simuler l'équipement porté")?.desactive], [false, false], 'équipe complète : la recherche et la simulation se lancent');
  egal(blocs(pleine, 'data-donjon-etat')[0]?.startsWith('Ce que le calcul'), true, '… la ligne d’état est vide');

  titre('Optimizer de donjon · rendu — le niveau des sorts d’un monstre');
  const lignes = (html: string) => blocs(html, 'data-donjon-niveau').map((l) => l.replace(/ Niv\. \d+( \(max\))?/g, '').replace(/ Lv\. \d+( \(max\))?/g, ''));
  const auMax = rendre(<NiveauxDuMembre detail={DETAILS.get(JULIE) ?? null} niveaux={{}} onChange={() => {}} />);
  ok(texteVisible(auMax).startsWith("Niveau des sorts Au maximum d'office. Baisser un sort lui retire ses dernières améliorations, dans l'ordre du jeu."), 'le bloc dit la règle : au maximum d’office, les dernières améliorations partent les premières');
  egal(['Double Shot', 'Freezing Shot', 'Thousand Shots'].map((nom) => selecteurs(auMax, `Niveau de ${nom}`)[0]),
    [{ options: ['Niv. 5 (max)', 'Niv. 4', 'Niv. 3', 'Niv. 2', 'Niv. 1'], choisie: 'Niv. 5 (max)' },
      { options: ['Niv. 6 (max)', 'Niv. 5', 'Niv. 4', 'Niv. 3', 'Niv. 2', 'Niv. 1'], choisie: 'Niv. 6 (max)' },
      { options: ['Niv. 4 (max)', 'Niv. 3', 'Niv. 2', 'Niv. 1'], choisie: 'Niv. 4 (max)' }],
    'un niveau par sort de Julie, au maximum d’office, du plus haut au plus bas');
  egal(lignes(auMax), ['Double Shot', 'Freezing Shot recharge 3 tours', 'Thousand Shots recharge 4 tours'], 'au maximum, la ligne dit la recharge du sort, et rien pour un sort qui n’en a pas');
  const baisse = rendre(<NiveauxDuMembre detail={DETAILS.get(JULIE) ?? null} niveaux={{ '5511': 3, '5506': 3 }} onChange={() => {}} />);
  egal([selecteurs(baisse, 'Niveau de Thousand Shots')[0].choisie, selecteurs(baisse, 'Niveau de Freezing Shot')[0].choisie, selecteurs(baisse, 'Niveau de Double Shot')[0].choisie], ['Niv. 3', 'Niv. 3', 'Niv. 5 (max)'],
    'un sort baissé montre son niveau, les autres restent au maximum');
  egal(lignes(baisse), ['Double Shot', 'Freezing Shot recharge 4 tours · sans Effect Rate +10%, Effect Rate +10%, Cooltime Turn -1', 'Thousand Shots recharge 5 tours · sans Cooltime Turn -1'],
    '… et sa ligne dit ce que le niveau lui retire : la recharge qu’il a alors, et les améliorations qu’il n’a plus');
  const frodoNiveaux = rendre(<NiveauxDuMembre detail={DETAILS.get(FRODO) ?? null} niveaux={{}} onChange={() => {}} />);
  egal(blocs(frodoNiveaux, 'data-donjon-niveau').length, 2, 'Frodo : ses deux sorts améliorables, pas son passif');
  egal(rendre(<NiveauxDuMembre detail={null} niveaux={{}} onChange={() => {}} />), '', 'sans fiche de compétences : pas de bloc');

  titre('Optimizer de donjon · rendu — chargements, recherche en cours, erreur');
  ok(texteVisible(rendre(vue(EQUIPE, { donnees: undefined }))).includes('Chargement des donjons…'), 'les vagues en cours de chargement');
  const absentes = rendre(vue(EQUIPE, { donnees: null }));
  ok(texteVisible(absentes).includes('Les vagues des donjons ne sont pas disponibles pour le moment.') && !absentes.includes('data-donjon-scenario'), 'le fichier des vagues absent : dit, sans scénario');
  egal(bouton(absentes, 'Chercher les builds')?.desactive, true, '… et rien ne se lance');
  egal(bouton(rendre(vue(EQUIPE, { pret: false })), 'Chercher les builds')?.desactive, true, 'fiches de compétences en cours de chargement : rien ne se lance');
  const enCours = rendre(vue(EQUIPE, { statut: 'recherche', etape: { etape: 'runes', membre: '107', rang: 1, sur: 5 } }));
  egal(blocs(enCours, 'data-donjon-etat')[0]?.startsWith('Julie : recherche des runes (1/5)…'), true, 'la recherche dit où elle en est, par le nom du monstre');
  egal([bouton(enCours, 'Chercher les builds')?.desactive, bouton(enCours, "Simuler l'équipement porté")?.desactive, bouton(enCours, 'Arrêter')?.desactive], [true, true, false],
    'pendant la recherche : une seule demande à la fois, et un bouton pour l’arrêter');
  egal(blocs(rendre(vue(EQUIPE, { statut: 'recherche' })), 'data-donjon-etat')[0]?.startsWith("Jeu de vitesses de l'équipe…"), true, 'avant la première étape : le jeu de vitesses');
  egal((['paliers', 'auras', 'echanges', 'verdict'] as const).map((etape) => blocs(rendre(vue(EQUIPE, { statut: 'recherche', etape: { etape } })), 'data-donjon-etat')[0]?.split('…')[0]),
    ["Essai d'un tour de plus par la vitesse", 'Essai de sets Fight', 'Échanges de runes entre les monstres', 'Verdict du scénario'], 'chaque relance de la recherche se dit : vitesses, sets Fight, échanges de runes, verdict');
  ok(texteVisible(rendre(vue({ ...EQUIPE, mode: 'aleatoire' }))).includes(`Au-delà de ${lu(formatNombre(ISSUES_MAX, 'fr'))} issues, elle est estimée sur ${lu(formatNombre(TIRAGES_PAR_DEFAUT, 'fr'))} combats tirés`),
    'le mode aléatoire dit que les issues sont toutes déroulées, et qu’au-delà d’un nombre la probabilité est estimée');
  egal(blocs(rendre(vue(EQUIPE, { statut: 'simulation' })), 'data-donjon-etat')[0]?.startsWith('Simulation du combat…'), true, 'une simulation se dit telle');
  egal(blocs(rendre(vue(EQUIPE, { statut: 'erreur', erreur: 'mémoire' })), 'data-donjon-etat')[0]?.startsWith('La recherche a échoué : mémoire'), true, 'une recherche qui échoue le dit');

  titre('Optimizer de donjon · rendu — au téléphone et en anglais');
  const telephone = auTelephone(() => rendre(vue(EQUIPE)));
  egal(['data-donjon-equipe', 'data-donjon-vagues', 'data-donjon-scenario', 'data-donjon-options'].map((a) => telephone.includes(a)), [true, true, true, true],
    'les mêmes blocs au téléphone : l’équipe, les vagues, le scénario, la recherche');
  egal([1, 2, 3, 4, 5].map((n) => selecteurs(telephone, `Place ${n}`)[0]?.choisie), ['Frodo · VIT 249', 'Julie · VIT 147', 'Prilea · VIT 236', 'Luna · VIT 146', 'Deborah · VIT 201'], '… la même équipe');
  egal([bouton(telephone, 'Chercher les builds')?.desactive, bouton(telephone, "Simuler l'équipement porté")?.desactive], [false, false], '… les mêmes boutons, avec leur libellé');
  setChoixLangue('en');
  try {
    const anglais = rendre(vue(EQUIPE));
    const texteEn = texteVisible(anglais);
    ok(texteEn.startsWith('Dungeon Optimizer '), 'le titre en anglais');
    egal(selecteurs(anglais, 'Slot 1')[0]?.choisie, 'Frodo · SPD 249', 'la vitesse avec le mot du jeu en anglais');
    egal(selecteurs(anglais, 'Dungeon')[0]?.choisie, "Giant's Keep · Abyss (Hard)", 'le nom du donjon');
    ok(['Wave 1', 'Wave 4', 'Mini-boss', 'Boss', 'Fixed scenario', 'Random'].every((m) => texteEn.includes(m)), 'les vagues et les deux modes');
    egal([bouton(anglais, 'Search builds')?.desactive, bouton(anglais, 'Simulate equipped gear')?.desactive], [false, false], 'les deux actions');
    ok(!/Vague|Équipe|Chercher|Recherche|Tours des ennemis|Imposer|mini et maxi/.test(texteEn), 'aucun texte resté en français');
    egal(blocs(anglais, 'data-donjon-conditions').map((c) => c.startsWith('Required sets, minimum and maximum stats, skill levels')), Array(5).fill(true), 'les réglages repliés, en anglais');
    egal(blocs(rendre(vue({ ...EQUIPE, niveaux: { '107': { '5511': 3 } } })), 'data-donjon-conditions')[1].startsWith('Settings (1)'), true, '… et leur compte');
    const niveauxEn = rendre(<NiveauxDuMembre detail={DETAILS.get(JULIE) ?? null} niveaux={{ '5511': 3 }} onChange={() => {}} />);
    ok(texteVisible(niveauxEn).startsWith('Skill levels Maxed by default. Lowering a skill removes its last upgrades, in game order.'), 'le niveau des sorts en anglais : la règle');
    egal([selecteurs(niveauxEn, 'Level of Thousand Shots')[0], lignes(niveauxEn)[2], lignes(niveauxEn)[1]],
      [{ options: ['Lv. 4 (max)', 'Lv. 3', 'Lv. 2', 'Lv. 1'], choisie: 'Lv. 3' }, 'Thousand Shots cooldown 5 turns · without Cooltime Turn -1', 'Freezing Shot cooldown 3 turns'], '… les niveaux et ce qu’ils retirent');
    const conditionsEn = champs(rendre(<ConditionsDuMembre contraintes={{ sets: ['will'], min: { spd: 200 } }} onChange={() => {}} />));
    egal(conditionsEn.filter((c) => /^(Minimum|Maximum) /.test(c.nom)).slice(6, 8).concat(conditionsEn.filter((c) => c.valeur !== '')).map((c) => [c.nom, c.valeur]),
      [['Minimum SPD', '200'], ['Maximum SPD', ''], ['Minimum SPD', '200']], 'les bornes en anglais, avec les mots du jeu');
    const telEn = auTelephone(() => rendre(vue(ETAT_DONJON_PAR_DEFAUT)));
    ok(texteVisible(telEn).includes('Pick the five monsters of the team.'), 'au téléphone en anglais, la ligne d’état');
  } finally {
    setChoixLangue('auto');
  }
}

export function testRenduOptimizerDonjonResultat() {
  titre('Optimizer de donjon · rendu — la simulation de l’équipement porté');
  const membres = membresDe(EQUIPE, BOX, DETAILS);
  const porte = simulation(EQUIPE);
  const html = rendre(<ResultatDonjon resultat={porte} perime={false} membres={membres} donjon={D.donjon} />);
  const texte = texteVisible(html);
  ok(texte.startsWith("Résultat · Avec l'équipement porté"), 'le titre dit que ce sont les runes portées');
  ok(!html.includes('data-donjon-perime'), 'un résultat à jour ne se dit pas périmé');
  egal(blocs(html, 'data-donjon-verdict')[0]?.startsWith(porte.equipe.verdict.reussite >= 1 ? 'Tous les objectifs sont tenus.' : 'Au moins un objectif échoue.'), true, 'le verdict du scénario figé');
  egal(porte.equipe.verdict.reussite, 0, 'précondition : l’équipement du banc ne tient pas le scénario');
  ok(!texte.includes('Avant la recherche') && !texte.includes('Vitesses de combat visées'), 'sans recherche : ni comparaison, ni jeu de vitesses');
  const verdicts = blocs(html, 'data-donjon-verdict-vague');
  egal(verdicts.length, 4, 'un verdict par vague');
  porte.equipe.verdict.vagues.forEach((v, i) => {
    const attendu = v.commencee === 0 ? 'Vague non jouée' : v.atteint >= 1 ? 'Objectif tenu' : 'Objectif manqué';
    ok(verdicts[i].startsWith(`Vague ${i + 1} ${attendu}`), `vague ${i + 1} : « ${attendu} », comme le calcul`);
  });
  const manquee = porte.equipe.verdict.vagues.findIndex((v) => v.commencee > 0 && v.sansTourEnnemi < 1);
  ok(manquee >= 0 && verdicts[manquee].includes('un ennemi a joué avant la fin'), 'une vague manquée dit pourquoi : un ennemi a joué');
  ok(verdicts[0].includes('marge de kill'), 'la marge de kill de chaque vague jouée');
  const builds = blocs(html, 'data-donjon-build');
  egal(builds.map((b) => b.split(' ')[0]), ['Frodo', 'Julie', 'Prilea', 'Luna', 'Deborah'], 'les cinq builds, dans l’ordre de jeu');
  egal(builds.map((b) => Number(b.match(/VIT (\d+) en combat/)?.[1])), porte.equipe.vitesses, 'chacun avec sa vitesse de combat (265, 163, 252, 162, 217)');
  ok(!texte.includes('Recherche notée sur'), 'pas de bilan de recherche sur une simulation');
  const deroule = html.slice(html.indexOf('data-donjon-deroule'));
  egal(boutons(deroule).map((b) => b.texte.replace(/ · .*/, '')), ['Vague 1', 'Vague 2', 'Vague 3', 'Vague 4'], 'le déroulé, une vague par repli');
  const toursVague1 = porte.equipe.tours.filter((t) => t.vague === 0).length;
  ok(boutons(deroule)[0].texte === `Vague 1 · ${toursVague1} tours`, 'chaque repli dit combien de tours la vague a pris');
  const ouvert = texteVisible(deroule);
  ok(ouvert.includes('Tick 6 Frodo lance Star of Eärendil (sort le plus haut, buff d\'ATQ)'), 'la vague 1 est ouverte : Frodo joue le premier, au tick 6, sous son buff d’ATQ');
  ok(ouvert.includes('Julie lance Thousand Shots (IA parfaite à 100 % de PV, buff d\'ATQ)'), 'Julie lance son sort 3 par l’IA parfaite');
  ok(ouvert.includes("Baisse de la barre d'attaque : échec (1, 2, 3, 4)"), 'figé : un effet non dit posé est un échec, sur une ligne pour toute la vague');
  egal(ouvert.split('Tick ').length - 1, toursVague1, 'seuls les tours de la vague 1 sont dépliés : les autres vagues restent repliées');
  ok(/1\. .+ : [\d ]+ dégâts, reste [\d ]+/.test(ouvert), 'chaque ennemi touché : ses dégâts et ses PV restants, numéroté dans sa vague');

  titre('Optimizer de donjon · rendu — résultat périmé, effets posés, mode aléatoire');
  ok(texteVisible(rendre(<ResultatDonjon resultat={porte} perime membres={membres} donjon={D.donjon} />)).includes("L'équipe, le donjon ou le scénario a changé depuis ce résultat"),
    'un résultat d’un autre réglage le dit');
  const autreOrdre: EtatDonjon = { ...EQUIPE, equipe: ['107', '106', '108', '109', '110'] };
  ok(rendre(vue(autreOrdre, { resultat: porte })).includes('data-donjon-perime') && !rendre(vue(EQUIPE, { resultat: porte })).includes('data-donjon-perime'),
    'la page compare le résultat à l’équipe affichée : un ordre de jeu changé le périme');
  ok(!rendre(vue({ ...EQUIPE, budgetS: 20, artefacts: false }, { resultat: porte })).includes('data-donjon-perime'), '… une option de recherche changée, non');
  const pose: EtatDonjon = { ...EQUIPE, decisions: { 'geant-abysses-hard': { '0:106:1': { effetsPoses: true } } } };
  ok(texteVisible(rendre(<ResultatDonjon resultat={simulation(pose)} perime={false} membres={membres} donjon={D.donjon} />)).includes("Baisse de la barre d'attaque : réussite (1, 2, 3, 4)"),
    'un effet dit posé se lit « réussite »');
  const aleatoire = simulation({ ...EQUIPE, mode: 'aleatoire' });
  const texteAlea = texteVisible(rendre(<ResultatDonjon resultat={aleatoire} perime={false} membres={membres} donjon={D.donjon} />));
  const pct = (part: number) => lu(formatNombre(part, 'fr', { style: 'percent', maximumFractionDigits: 1 }));
  const verdictAlea = aleatoire.equipe.verdict;
  egal(verdictAlea.exact, false, 'précondition : ce combat a trop d’issues pour toutes les dérouler');
  ok(texteAlea.includes(`Probabilité de tenir tous les objectifs : environ ${pct(verdictAlea.reussite)}, estimée sur ${lu(formatNombre(verdictAlea.combats, 'fr'))} combats tirés`) && !texteAlea.includes('calculée sur'),
    'trop d’issues : la probabilité est dite estimée sur des combats tirés, jamais calculée');
  ok(texteAlea.includes(`Vague 1 ${pct(verdictAlea.vagues[0].atteint)} de tenir les objectifs jusqu'ici`), '… et la part de chaque vague, cumulée');
  ok(texteAlea.includes("En mode aléatoire, c'est un combat tiré parmi toutes les issues : un exemple, pas une moyenne."), 'le déroulé montré est dit n’être qu’un exemple');
  const calcule = (combats: number) =>
    texteVisible(rendre(<ResultatDonjon resultat={{ ...aleatoire, equipe: { ...aleatoire.equipe, verdict: { ...verdictAlea, exact: true, combats } } }} perime={false} membres={membres} donjon={D.donjon} />));
  ok(calcule(1234).includes(`Probabilité de tenir tous les objectifs : ${pct(verdictAlea.reussite)}, calculée sur les ${lu(formatNombre(1234, 'fr'))} issues du combat.`) && !calcule(1234).includes('estimée'),
    'toutes les issues déroulées : la probabilité est dite calculée, et sur combien d’issues');
  ok(calcule(1).includes(`Probabilité de tenir tous les objectifs : ${pct(verdictAlea.reussite)} : le combat n'a qu'une issue.`), 'une seule issue : dit tel, sans pluriel de façade');
  ok(!texteAlea.includes('Objectif tenu') && !texteAlea.includes('Objectif manqué'), 'aucune certitude affichée en mode aléatoire');

  titre('Optimizer de donjon · rendu — une recherche sur le compte du banc');
  const entree = entreeDeLEtat(EQUIPE, SOURCES);
  const recherche = rechercherEquipeDUnBloc({ ...entree, options: { ...OPTIONS_RECHERCHE_PAR_DEFAUT, budgetMs: 3000 } });
  const trouve: Resultat = { recherche, equipe: jugerEquipe(entree, recherche.builds), signature: signatureDeLEtat(EQUIPE) };
  const htmlTrouve = rendre(<ResultatDonjon resultat={trouve} perime={false} membres={membres} donjon={D.donjon} />);
  const texteTrouve = texteVisible(htmlTrouve);
  if (recherche.porteGarde) {
    ok(texteTrouve.startsWith("Résultat · Avec l'équipement porté") && texteTrouve.includes("La recherche n'a rien trouvé de mieux que l'équipement porté : il est gardé."),
      'rien de mieux que l’équipement porté : la page le dit, sans parler de builds trouvés');
    ok(!texteTrouve.includes('Recherche notée sur') && !texteTrouve.includes('Vitesses de combat visées'), '… ni bilan ni jeu de vitesses pour des builds qui ne sont pas rendus');
  } else {
    ok(texteTrouve.startsWith('Résultat · Avec les builds trouvés'), 'le titre dit que ce sont les builds de la recherche');
    ok(texteTrouve.includes('Avant la recherche : Au moins un objectif échoue.'), 'le verdict de l’équipement porté reste lisible, pour comparer');
    ok(recherche.plan ? texteTrouve.includes(`Vitesses de combat visées par la recherche : Frodo ${recherche.plan[0]}, Julie ${recherche.plan[1]}`) : texteTrouve.includes('Aucun jeu de vitesses ne tient ce scénario'),
      'le jeu de vitesses visé, monstre par monstre');
    ok(blocs(htmlTrouve, 'data-donjon-build')[1].includes('Recherche notée sur le sort 3, vague 1'), 'Julie : la recherche dit sur quel sort elle a été notée');
    egal(blocs(htmlTrouve, 'data-donjon-build').map((b) => Number(b.match(/VIT (\d+) en combat/)?.[1])), trouve.equipe.vitesses, 'les vitesses de combat des builds trouvés');
    recherche.bilans.forEach((b) => {
      const bloc = blocs(htmlTrouve, 'data-donjon-build')[membres.findIndex((m) => m.id === b.membre)];
      egal([bloc.includes('elle a été levée pour ce monstre'), bloc.includes('elles ont été levées pour ce monstre'), bloc.includes('Les runes libres ne font aucun build')],
        [b.vitesseLevee, b.conditionsLevees, b.sansBuild], `${b.membre} : ce que la recherche a dû lâcher est écrit sur son build`);
      egal([bloc.includes('Fight ajouté'), bloc.includes("à d'autres monstres de l'équipe") || bloc.includes("à un autre monstre de l'équipe")], [b.fight > 0, b.prises > 0],
        `${b.membre} : les sets Fight ajoutés et les runes prises à un autre se lisent sur son build`);
    });
    egal([texteTrouve.includes('Des sets Fight ont été ajoutés par la recherche.'), /échanges? de runes entre monstres/.test(texteTrouve), texteTrouve.includes('Le temps des relances est écoulé')],
      [recherche.aurasPosees, recherche.echanges > 0, recherche.ecourtee], 'ce que les relances ont fait est dit : sets Fight, échanges, temps écoulé');

    // Ce que la recherche dit de ses relances, forcé sur ce résultat : chaque ligne se lit, au singulier comme au pluriel.
    const relance = (recherche: ResultatRecherche): string =>
      texteVisible(rendre(<ResultatDonjon resultat={{ ...trouve, recherche }} perime={false} membres={membres} donjon={D.donjon} />));
    const force = relance({
      ...recherche, aurasPosees: true, echanges: 2, ecourtee: true,
      bilans: recherche.bilans.map((b, k) => ({ ...b, fight: k === 0 ? 1 : k === 1 ? 3 : 0, prises: k === 0 ? 1 : k === 1 ? 4 : 0, conditionsLevees: k === 2 })),
    });
    ok(force.includes('2 échanges de runes entre monstres ont été retenus.') && force.includes("Le temps des relances est écoulé : toutes n'ont pas été essayées."), 'deux échanges retenus et le temps écoulé');
    ok(relance({ ...recherche, echanges: 1 }).includes('Un échange de runes entre monstres a été retenu.'), 'un seul échange : au singulier');
    ok(force.includes('Un set Fight ajouté par la recherche.') && force.includes('3 sets Fight ajoutés par la recherche.'), 'les sets Fight ajoutés à un monstre, au singulier et au pluriel');
    ok(force.includes("Une rune prise à un autre monstre de l'équipe.") && force.includes("4 runes prises à d'autres monstres de l'équipe."), 'les runes prises à un autre monstre, au singulier et au pluriel');
    ok(force.includes('Aucun build ne tient tes stats mini et maxi : elles ont été levées pour ce monstre.'), 'des stats mini et maxi levées par la recherche : dit sur le build du monstre');
  }

  titre('Optimizer de donjon · rendu — les conditions d’un monstre, dépliées');
  const poseesHtml = rendre(<ConditionsDuMembre contraintes={{ sets: ['rage', 'will'], min: { cr: 100 }, max: { spd: 260 } }} onChange={() => {}} />);
  const posees = champs(poseesHtml);
  const STATS = ['PV', 'ATQ', 'DEF', 'VIT', 'Tx critiq.', 'Dgts critiq.', 'RES', 'Précision'];
  egal(posees.filter((c) => / (minimum|maximum)$/.test(c.nom)).map((c) => c.nom), STATS.flatMap((s) => [`${s} minimum`, `${s} maximum`]),
    'un minimum et un maximum par stat de la fiche, avec les mots du jeu, chacun nommé');
  egal(posees.filter((c) => c.valeur !== '').map((c) => [c.nom, c.valeur]), [['VIT maximum', '260'], ['Tx critiq. minimum', '100']], 'les bornes posées se lisent dans leur champ ; les autres restent vides');
  const textePosees = texteVisible(poseesHtml);
  ok(textePosees.startsWith('Sets imposés') && textePosees.includes('Rage') && textePosees.includes('Volonté'), 'les sets imposés se lisent avec leur nom du jeu');
  ok(textePosees.includes("Stats de la fiche, en totaux comme dans l'Optimizer."), 'les bornes sont dites en totaux de la fiche');
  egal(champs(rendre(<ConditionsDuMembre contraintes={{}} onChange={() => {}} />)).filter((c) => c.valeur !== '').length, 0, 'sans condition : tous les champs vides');
  const telConditions = auTelephone(() => rendre(<ConditionsDuMembre contraintes={{ min: { cr: 100 } }} onChange={() => {}} />));
  egal(champs(telConditions).filter((c) => / (minimum|maximum)$/.test(c.nom)).length, 16, 'au téléphone : les seize mêmes champs');

  titre('Optimizer de donjon · rendu — le résultat au téléphone et en anglais');
  const telephone = auTelephone(() => rendre(<ResultatDonjon resultat={porte} perime={false} membres={membres} donjon={D.donjon} />));
  egal([blocs(telephone, 'data-donjon-verdict-vague').length, blocs(telephone, 'data-donjon-build').length, telephone.includes('data-donjon-deroule')], [4, 5, true],
    'les mêmes blocs au téléphone : verdicts, builds, déroulé');
  setChoixLangue('en');
  try {
    const anglais = texteVisible(rendre(<ResultatDonjon resultat={porte} perime={false} membres={membres} donjon={D.donjon} />));
    ok(anglais.startsWith('Result · With equipped gear') && anglais.includes('At least one goal fails.'), 'le titre et le verdict en anglais');
    ok(anglais.includes('Frodo casts Star of Eärendil') && anglais.includes('ATK buff'), 'le déroulé en anglais');
    ok(!/Vague|Objectif|dégâts|lance /.test(anglais), 'aucun texte resté en français');
  } finally {
    setChoixLangue('auto');
  }
}
