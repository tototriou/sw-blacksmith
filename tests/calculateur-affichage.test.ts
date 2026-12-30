// Ce que l'écran du Calculateur de dégâts écrit du calcul
// (calculateurAffichage.ts) : des parts, des états et des phrases.
//
// Ce qui serait GRAVE ET INVISIBLE :
//  - un passif dit « compte pour ce sort » alors qu'aucun coup ne l'a reçu, ou
//    « sans effet » alors qu'il a réduit un coup ;
//  - la réduction d'un allié attribuée au passif du défenseur, ou l'inverse ;
//  - une part que le calcul a comptée et que l'écran ne cite pas (buff Renvoi
//    de dégâts, facteur sur coup critique, passif qui augmente les dégâts
//    reçus) ;
//  - un coup annulé ou plafonné que le résultat tairait.

import {
  EFFET_RENVOI,
  coupsPassantLaSurvie,
  entier,
  etatDeLAllie,
  etatDeLaHausse,
  etatDeLaProtection,
  etatDuPassif,
  partDesPvMax,
  partsOpposees,
  phraseDeLEtat,
  phraseDeLEtatDeProtection,
  phraseDeLaProtection,
  phraseDeLaRegle,
  phraseDesCoups,
  phraseDuPassifDuSort,
  pourcent,
  resumeDesCoups,
  survieAuCoupMortel,
  survieIgnoree,
} from '../src/lib/calculateurAffichage';
import type { CoupCalcule, CoupRecu, DefenseOpposee, IssueDuSort } from '../src/lib/calculateurDegats';
import type { PassifDeProtection, PassifDeReduction, ReductionsDuMonstre, VerrouDesPassifs } from '../src/lib/reductionsSubies';
import { nomEffet } from '../src/i18n/jeu';
import { fr } from '../src/i18n/fr';
import { en } from '../src/i18n/en';
import { egal, ok, titre } from './outils';

const STONE_MONKEY: PassifDeReduction = { skillCom2usId: 7913, nom: 'Stone Monkey', regle: { quand: 'toujours', pct: 35 } };
const FULL_OF_SPIRIT: PassifDeReduction = { skillCom2usId: 18613, nom: 'Full of Spirit', regle: { quand: 'selonPvRestants', pct: 30 } };
const BARRIER: PassifDeReduction = { skillCom2usId: 2411, nom: 'Barrier', regle: { quand: 'pvSousSeuil', seuilPct: 50, seuilCompris: false, pct: 40 } };
const NOBLE_BLOOD: PassifDeProtection = { skillCom2usId: 7812, nom: 'Noble Blood', protection: { genre: 'plafondParCoup', pctPvMax: 24 } };
const NARROW_ESCAPE: PassifDeProtection = { skillCom2usId: 4812, nom: 'Narrow Escape', protection: { genre: 'coupMortelAnnule' } };
const FIRST_AID: PassifDeProtection = { skillCom2usId: 6011, nom: 'First Aid', protection: { genre: 'critiqueReduit', facteur: 0.5 } };
const KINKI: PassifDeProtection = { skillCom2usId: 15014, nom: 'Banging Head Against A Brick Wall', protection: { genre: 'critiqueInterdit', quand: 'toujours' } };
const CIRI: PassifDeProtection = { skillCom2usId: 19011, nom: 'Lady of Space and Time', protection: { genre: 'critiqueInterdit', quand: 'attaquantPlusLent' } };

// Un coup reçu, sans passif ni protection par défaut.
function coup(extra: Partial<CoupRecu> = {}): CoupRecu {
  return { passifPct: 0, passif: null, parLAllie: false, degats: 1000, bouclierAbsorbe: 0, pvPerdus: 1000, critique: false, skillCom2usId: null, passeLaSurvie: false, plafonne: false, annule: false, ...extra };
}
function sort(coups: CoupRecu[]): IssueDuSort {
  return { coups, degats: 0, bouclierAbsorbe: 0, pvPerdus: 0, pvRestants: 1, tue: false };
}
const OPPOSE: DefenseOpposee = {
  artefactsPct: 0, tenacitePct: 0, passifPct: 0, passif: null, parLAllie: false, reductionPct: 0, critRecuPct: 0,
  haussePct: 0, hausses: [], facteurRenvoi: 1, facteurCritique: 1, passifCritique: null,
};

export function testCalculateurAffichageNombres() {
  titre('Calculateur · affichage — nombres et parts');
  // En français, le séparateur de milliers est une espace insécable : on compare les chiffres.
  egal([entier(12345.6, fr).replace(/\s/g, ' '), entier(12345.6, en)], ['12 346', '12,346'], 'un entier est arrondi et groupé selon la langue');
  egal([pourcent(23.74, fr), pourcent(23.74, en), pourcent(35, fr)], ['23,7', '23.7', '35'], 'un pourcentage : une décimale au plus');
  egal([partDesPvMax(5000, 20000), partDesPvMax(5000, 0)], [25, 0], 'la part des PV max ; 0 sans PV max');
}

export function testCalculateurAffichageRegles() {
  titre('Calculateur · affichage — la règle d’un passif, dite en une phrase, dans les deux langues');
  for (const t of [fr, en]) {
    const langue = t.codeLangue;
    egal(phraseDeLaRegle({ quand: 'toujours', pct: 35 }, t).includes('35'), true, `${langue} · sans condition : le pourcentage`);
    const element = phraseDeLaRegle({ quand: 'elementAttaquant', elements: ['water', 'fire'], pct: 25 }, t);
    ok(element.includes('25') && element.includes(t.jeu.elements.water) && element.includes(t.jeu.elements.fire), `${langue} · par élément : le pourcentage et les éléments du jeu (${element})`);
    const sous = phraseDeLaRegle({ quand: 'pvSousSeuil', seuilPct: 50, seuilCompris: false, pct: 40 }, t);
    const compris = phraseDeLaRegle({ quand: 'pvSousSeuil', seuilPct: 50, seuilCompris: true, pct: 40 }, t);
    ok([sous, compris].every((p) => p.includes('40') && p.includes('50')) && sous !== compris, `${langue} · seuil de PV : « sous » et « à … ou moins » se disent différemment`);
    egal(sous, t.calculateur.defenseur.reductions.regles.pvSousSeuil(40, 50), `${langue} · seuil non compris : la phrase « sous »`);
    ok(phraseDeLaRegle({ quand: 'selonPvRestants', pct: 30 }, t).includes('30'), `${langue} · selon les PV restants : le pourcentage à pleins PV`);
    for (const stat of ['atk', 'def', 'spd'] as const) {
      const phrase = phraseDeLaRegle({ quand: 'statAttaquantPlusBasse', stat, pct: 20 }, t);
      ok(phrase.includes('20') && phrase.includes(t.jeu.stats[stat]), `${langue} · stat plus basse : le pourcentage et la stat du jeu (${phrase})`);
    }
    ok(phraseDeLaProtection(NOBLE_BLOOD.protection, t).includes('24'), `${langue} · plafond par coup : le pourcentage des PV max`);
    ok(phraseDeLaProtection(FIRST_AID.protection, t).includes(pourcent(0.5, t)), `${langue} · coup critique réduit : le facteur`);
    ok(phraseDeLaProtection(NARROW_ESCAPE.protection, t).length > 10, `${langue} · coup mortel annulé : une phrase`);
    const [toujours, plusLent] = [phraseDeLaProtection(KINKI.protection, t), phraseDeLaProtection(CIRI.protection, t)];
    ok(plusLent.startsWith(toujours) && plusLent.length > toujours.length, `${langue} · coup critique interdit : la même phrase, plus sa condition pour l’attaquant plus lent (${plusLent})`);
    ok(
      t.calculateur.defenseur.reductions.raisons.bouclier.includes(t.calculateur.defenseur.boucliers.enPlus),
      `${langue} · un bouclier de passif renvoie au champ « ${t.calculateur.defenseur.boucliers.enPlus} », sous son libellé`,
    );
  }
  egal(
    [phraseDeLaProtection(KINKI.protection, fr), phraseDeLaProtection(CIRI.protection, fr)],
    ['ne reçoit pas de coup critique', "ne reçoit pas de coup critique d'un attaquant plus lent que lui au combat"],
    'fr · coup critique interdit : les deux phrases entières',
  );
  egal(
    phraseDeLaRegle({ quand: 'statAttaquantPlusBasse', stat: 'spd', pct: 20 }, fr),
    "−20 % de dégâts reçus d'un attaquant dont la stat VIT au combat est plus basse que la sienne",
    'fr · stat plus basse : la phrase entière',
  );
  egal(
    [phraseDeLaRegle({ quand: 'pvSousSeuil', seuilPct: 50, seuilCompris: false, pct: 40 }, fr), phraseDeLaRegle({ quand: 'pvSousSeuil', seuilPct: 30, seuilCompris: true, pct: 50 }, fr)],
    ['−40 % de dégâts reçus quand ses PV sont sous 50 %', '−50 % de dégâts reçus quand ses PV sont à 30 % ou moins'],
    'fr · seuil de PV : « sous 50 % » et « à 30 % ou moins »',
  );
}

export function testCalculateurAffichageEtats() {
  titre('Calculateur · affichage — ce que devient un passif sur le sort, lu sur les coups reçus');
  const constant = [sort([coup({ passifPct: 35, passif: STONE_MONKEY }), coup({ passifPct: 35, passif: STONE_MONKEY })])];
  egal(etatDuPassif(STONE_MONKEY, constant, null), { etat: 'compte', pctMin: 35, pctMax: 35 }, 'chaque coup le reçoit : il compte, 35 %');
  egal(phraseDeLEtat(etatDuPassif(STONE_MONKEY, constant, null), fr), 'compte pour ce sort : −35 %', '… dit avec son pourcentage');
  egal(etatDuPassif(BARRIER, constant, null), { etat: 'sansEffet', pctMin: 0, pctMax: 0 }, 'un autre passif, qu’aucun coup ne reçoit : sans effet');
  egal(phraseDeLEtat(etatDuPassif(BARRIER, constant, null), fr), 'sans effet sur ce sort', '… dit ainsi');
  egal(etatDuPassif(STONE_MONKEY, constant, 'ecran'), { etat: 'coupe', pctMin: 0, pctMax: 0 }, 'passifs verrouillés : coupé, même si des coups le portaient');
  egal(phraseDeLEtat(etatDuPassif(STONE_MONKEY, constant, 'ecran'), fr), 'verrouillé', '… dit « verrouillé »');
  egal(etatDuPassif(STONE_MONKEY, [], null).etat, 'sansEffet', 'aucun sort calculé : sans effet');
  egal(
    [etatDuPassif(STONE_MONKEY, constant, 'sort'), phraseDeLEtat(etatDuPassif(STONE_MONKEY, constant, 'sort'), fr), phraseDeLEtat(etatDuPassif(STONE_MONKEY, constant, 'sort'), en)],
    [{ etat: 'ignore', pctMin: 0, pctMax: 0 }, 'ignoré par ce sort', 'ignored by this skill'],
    'une attaque qui n’active pas les passifs des ennemis : ignoré, et dit ainsi',
  );

  const variable = [sort([coup({ passifPct: 30, passif: FULL_OF_SPIRIT }), coup({ passifPct: 23.74, passif: FULL_OF_SPIRIT }), coup({ passifPct: 18.2, passif: FULL_OF_SPIRIT })])];
  egal(etatDuPassif(FULL_OF_SPIRIT, variable, null), { etat: 'compte', pctMin: 18.2, pctMax: 30 }, 'une réduction qui baisse d’un coup à l’autre : du plus bas au plus haut');
  egal(phraseDeLEtat(etatDuPassif(FULL_OF_SPIRIT, variable, null), fr), 'compte pour ce sort : entre −18,2 % et −30 % selon le coup', '… dite en fourchette');
  egal(phraseDeLEtat(etatDuPassif(FULL_OF_SPIRIT, variable, null), en), 'counts for this skill: between −18.2% and −30% depending on the hit', '… et en anglais');

  // Un seuil franchi au milieu du sort : le passif ne compte que pour la fin.
  const seuil = [sort([coup(), coup(), coup({ passifPct: 40, passif: BARRIER })])];
  egal(etatDuPassif(BARRIER, seuil, null),{ etat: 'compte', pctMin: 40, pctMax: 40 }, 'reçu par un seul coup du sort : il compte');
  // Le coup normal et le coup critique sont lus tous les deux.
  const deuxSorts = [sort([coup()]), sort([coup({ passifPct: 40, passif: BARRIER })])];
  egal(etatDuPassif(BARRIER, deuxSorts, null).etat,'compte', 'reçu par le seul coup critique : il compte');

  titre('Calculateur · affichage — la réduction de l’allié se lit à part');
  const parLAllie = [sort([coup({ passifPct: 30, parLAllie: true })])];
  egal(etatDeLAllie(parLAllie, null), { etat: 'compte', pctMin: 30, pctMax: 30 }, 'un coup réduit par l’allié : elle compte');
  egal(etatDuPassif(STONE_MONKEY, parLAllie, null).etat, 'sansEffet', '… et le passif du défenseur, passé derrière, est sans effet');
  egal(etatDeLAllie(constant, null).etat, 'sansEffet', 'des coups réduits par le passif du défenseur : l’allié est sans effet');
  egal(etatDeLAllie(parLAllie, 'ecran').etat, 'compte', 'les passifs du défenseur verrouillés par l’écran (Oubli) : l’allié compte toujours');
  egal(
    etatDeLAllie(parLAllie, 'sort').etat,
    'ignore',
    'HYPOTHÈSE lue dans le texte (« passive effects of all enemies ») : une attaque qui n’active pas les passifs des ennemis ignore aussi celui de l’allié',
  );

  titre('Calculateur · affichage — ce que devient une protection sur le sort');
  const etatDe = (p: PassifDeProtection, sorts: IssueDuSort[], verrou: VerrouDesPassifs | null = null, critPossible = true) =>
    etatDeLaProtection(p, sorts, { verrou, critPossible });
  const plafonne = [sort([coup(), coup({ plafonne: true })])];
  egal([etatDe(NOBLE_BLOOD, plafonne), etatDe(NOBLE_BLOOD, constant)], ['compte', 'sansEffet'], 'plafond : compte quand un coup y bute, sinon sans effet');
  const annule = [sort([coup({ annule: true, degats: 0, pvPerdus: 0 }), coup()])];
  egal([etatDe(NARROW_ESCAPE, annule), etatDe(NARROW_ESCAPE, constant)], ['compte', 'sansEffet'], 'coup mortel annulé : compte quand un coup l’a été');
  const ignorant = [sort([coup({ passeLaSurvie: true }), coup({ passeLaSurvie: true })])];
  egal(
    [etatDe(NARROW_ESCAPE, ignorant), etatDe(NARROW_ESCAPE, [sort([coup(), coup({ passeLaSurvie: true })])]), etatDe(NOBLE_BLOOD, ignorant)],
    ['ignore', 'sansEffet', 'sansEffet'],
    'coup mortel annulé : ignoré quand tous les coups passent les effets de survie ; un plafond ne l’est pas',
  );
  egal(phraseDeLEtatDeProtection('ignore', NARROW_ESCAPE, fr), 'ignoré par ce sort', '… et la ligne le dit');
  egal([etatDe(FIRST_AID, constant), etatDe(FIRST_AID, constant, null, false)], ['compte', 'sansEffet'], 'coup critique réduit : compte si le sort peut être critique');
  egal([etatDe(NOBLE_BLOOD, plafonne, 'ecran'), etatDe(NARROW_ESCAPE, annule, 'ecran'), etatDe(FIRST_AID, constant, 'ecran')], ['coupe', 'coupe', 'coupe'], 'passifs verrouillés : coupées');
  egal(
    [etatDe(NOBLE_BLOOD, plafonne, 'sort'), etatDe(NARROW_ESCAPE, annule, 'sort'), etatDe(FIRST_AID, constant, 'sort')],
    ['ignore', 'ignore', 'ignore'],
    'une attaque qui n’active pas les passifs des ennemis : ignorées',
  );
  egal(
    [phraseDeLEtatDeProtection('compte', NOBLE_BLOOD, fr), phraseDeLEtatDeProtection('compte', NARROW_ESCAPE, fr), phraseDeLEtatDeProtection('compte', FIRST_AID, fr)],
    ['plafonne un coup de ce sort', 'annule un coup de ce sort', 'compte sur le coup critique'],
    'chaque protection qui compte dit ce qu’elle a fait',
  );
  egal([phraseDeLEtatDeProtection('sansEffet', NOBLE_BLOOD, fr), phraseDeLEtatDeProtection('coupe', NOBLE_BLOOD, fr)], ['sans effet sur ce sort', 'verrouillé'], 'sinon : les mêmes mots que pour une réduction');

  titre('Calculateur · affichage — le coup critique interdit compte quand c’est ce passif qui retire au sort son coup critique');
  const interdit = (p: PassifDeProtection, critiqueInterditPar: number | null | undefined, verrou: VerrouDesPassifs | null = null) =>
    etatDeLaProtection(p, constant, { verrou, critPossible: false, critiqueInterditPar });
  egal(
    [interdit(KINKI, 15014), interdit(KINKI, null), interdit(KINKI, undefined), interdit(KINKI, 19011)],
    ['compte', 'sansEffet', 'sansEffet', 'sansEffet'],
    'il compte quand le calcul le désigne ; sans effet quand le sort n’avait pas de coup critique, ou qu’un autre passif l’a retiré',
  );
  egal(interdit(CIRI, null), 'sansEffet', 'Ciri face à un attaquant plus rapide : sans effet');
  egal([interdit(KINKI, 15014, 'ecran'), interdit(KINKI, 15014, 'sort')], ['coupe', 'ignore'], 'verrouillé par l’écran ou ignoré par l’attaque, comme les autres protections');
  egal(
    [phraseDeLEtatDeProtection('compte', KINKI, fr), phraseDeLEtatDeProtection('compte', KINKI, en)],
    ['retire à ce sort son coup critique', 'removes this skill’s critical hit'],
    'la ligne dit ce qu’il a fait, dans les deux langues',
  );
}

export function testCalculateurAffichageParts() {
  titre('Calculateur · affichage — ce que le défenseur oppose, part par part');
  egal(partsOpposees(OPPOSE, fr), [], 'rien d’opposé : aucune part');
  const tout: DefenseOpposee = {
    ...OPPOSE, artefactsPct: 12, tenacitePct: 3, passifPct: 35, passif: STONE_MONKEY, reductionPct: 50, critRecuPct: 8,
    facteurRenvoi: 0.7, facteurCritique: 0.5, passifCritique: FIRST_AID,
  };
  const parts = partsOpposees(tout, fr);
  egal(parts.map((p) => p.cle), ['artefacts', 'tenacite', 'passif', 'critRecu', 'renvoi', 'critique'], 'toutes les parts, dans l’ordre de l’équation');
  const texte = (cle: string) => parts.find((p) => p.cle === cle)?.texte ?? '';
  egal(texte('passif'), 'Stone Monkey −35 %', 'le passif est nommé');
  egal(texte('artefacts'), 'artéfacts −12 %', 'les lignes d’artéfact');
  ok(texte('renvoi').startsWith(nomEffet(fr.jeu, EFFET_RENVOI)) && texte('renvoi').includes('30'), `le buff Renvoi de dégâts, nommé comme dans le jeu, −30 % (${texte('renvoi')})`);
  ok(texte('critique').includes('First Aid') && texte('critique').includes('0,5'), `le facteur sur coup critique, avec le passif qui le donne (${texte('critique')})`);
  egal(texte('critRecu'), 'Dgts CRIT reçus −8 %', 'la ligne d’artéfact « Dgts CRIT reçus », nommée comme dans le jeu');
  egal(nomEffet(fr.jeu, EFFET_RENVOI) !== EFFET_RENVOI, true, 'le lexique français nomme le buff (« Réfléchir DEG »)');

  const allie: DefenseOpposee = { ...OPPOSE, passifPct: 30, parLAllie: true, reductionPct: 30 };
  egal(partsOpposees(allie, fr, 'Darion').map((p) => p.texte), ['Darion −30 %'], 'une réduction donnée par l’allié porte son nom');
  egal(partsOpposees(allie, fr).map((p) => p.texte), ["passif d'un allié −30 %"], '… ou « passif d’un allié » quand son nom manque');
  egal(partsOpposees({ ...allie, parLAllie: false, passif: STONE_MONKEY }, fr, 'Darion').map((p) => p.texte), ['Stone Monkey −30 %'],
    'le nom de l’allié ne remplace pas celui du passif du défenseur');
  egal(partsOpposees({ ...OPPOSE, facteurRenvoi: 0.7 }, en).map((p) => p.cle), ['renvoi'], 'le buff seul : une seule part');

  // Un passif qui augmente les dégâts reçus : sous son nom, en dernier, avec un « + ».
  const knighthood = { skillCom2usId: 6664, nom: 'Knighthood', pct: 15 };
  const hausse: DefenseOpposee = { ...allie, haussePct: 15, hausses: [knighthood] };
  egal(partsOpposees(hausse, fr, 'Dias').map((p) => [p.cle, p.texte]), [['passif', 'Dias −30 %'], ['hausse', 'Knighthood +15 %']],
    'un passif qui augmente les dégâts reçus : nommé, après les réductions, avec un « + »');
  egal(partsOpposees({ ...OPPOSE, haussePct: 15, hausses: [knighthood] }, en).map((p) => p.texte), ['Knighthood +15%'], '… en anglais aussi, seul');
  egal([etatDeLaHausse(null), etatDeLaHausse('ecran'), etatDeLaHausse('sort')], ['compte', 'coupe', 'ignore'], 'il compte sur tout sort, sauf passifs verrouillés par l’écran ou non activés par l’attaque');
  egal(
    [fr.calculateur.defenseur.reductions.hausse('15'), fr.calculateur.defenseur.reductions.etats.hausse('15')],
    ['+15 % de dégâts reçus', 'compte pour ce sort : +15 %'],
    'la ligne de la fiche du défenseur : ce qu’il fait, et ce qu’il ajoute sur ce sort',
  );
}

export function testCalculateurAffichageCoups() {
  titre('Calculateur · affichage — les coups du sort et la part du passif d’un coup à l’autre');
  const simple = resumeDesCoups(sort([coup({ passifPct: 35 }), coup({ passifPct: 35 }), coup({ passifPct: 35 })]));
  egal(simple, { nombre: 3, annules: 0, plafonnes: 0, passifPremierPct: 35, passifDernierPct: 35 }, 'trois coups, la même part du passif');
  egal([phraseDesCoups(simple, fr), phraseDuPassifDuSort(simple, fr)], ['3', '35 %'], '« 3 » et « 35 % »');
  const baisse = resumeDesCoups(sort([coup({ passifPct: 30 }), coup({ passifPct: 23.74 })]));
  egal([phraseDuPassifDuSort(baisse, fr), phraseDuPassifDuSort(baisse, en)], ['de 30 % à 23,7 %', 'from 30% to 23.7%'], 'une part qui change : du premier coup au dernier');
  egal(phraseDuPassifDuSort(resumeDesCoups(sort([coup(), coup()])), fr), 'aucune', 'sans passif : « aucune »');
  const seuil = resumeDesCoups(sort([coup(), coup({ passifPct: 40 })]));
  egal(phraseDuPassifDuSort(seuil, fr), 'de 0 % à 40 %', 'un seuil franchi au milieu du sort : de 0 % à 40 %');

  const annule = resumeDesCoups(sort([coup({ annule: true, plafonne: true, degats: 0 }), coup({ plafonne: true }), coup()]));
  egal([annule.annules, annule.plafonnes], [1, 1], 'un coup annulé ne compte pas parmi les plafonnés');
  egal(phraseDesCoups(annule, fr), '3, dont 1 annulé et 1 plafonné', 'les coups annulés et plafonnés sont dits');
  egal(phraseDesCoups(annule, en), '3, 1 cancelled and 1 capped', '… en anglais aussi');
  const deuxPlafonnes = resumeDesCoups(sort([coup({ plafonne: true }), coup({ plafonne: true })]));
  egal(phraseDesCoups(deuxPlafonnes, fr), '2, dont 2 plafonnés', 'le pluriel s’accorde');
  egal(resumeDesCoups(sort([])), { nombre: 0, annules: 0, plafonnes: 0, passifPremierPct: 0, passifDernierPct: 0 }, 'aucun coup : tout à zéro');

  titre('Calculateur · affichage — une survie à un coup mortel hors calcul n’est signalée que si un coup peut tuer');
  const reductions: ReductionsDuMonstre = {
    passifs: [], protections: [], hausses: [],
    horsCalcul: [{ skillCom2usId: 10012, nom: 'Elemental King', raison: 'coupMortel' }, { skillCom2usId: 1, nom: 'Autre', raison: 'etat' }],
  };
  const calcule = (verdict: CoupCalcule['verdict']): CoupCalcule => ({ ...sort([coup()]), degatsMin: 0, degatsMax: 0, verdict });
  const survieSansVerrou = (coups: readonly CoupCalcule[]) => survieAuCoupMortel(reductions, coups, null);
  egal(
    [survieAuCoupMortel(reductions, [calcule('tue')], 'ecran'), survieAuCoupMortel(reductions, [calcule('tue')], 'sort')],
    [[], []],
    'passifs verrouillés, par l’écran ou par l’attaque : la survie ne joue plus, rien à signaler même si un coup tue',
  );
  egal(survieSansVerrou([calcule('survit'), calcule('survit')]), [], 'aucun coup ne tue : rien à signaler');
  egal(survieSansVerrou([calcule('survit'), calcule('tue')]).map((r) => r.skillCom2usId), [10012], 'un coup tue : la compétence est signalée, elle seule');
  egal(survieSansVerrou([calcule('incertain')]).length, 1, 'un coup incertain suffit');

  titre('Calculateur · affichage — une invincibilité sous un seuil de PV, hors calcul, n’est signalée que si un sort à plusieurs coups peut tuer');
  const halphas: ReductionsDuMonstre = { passifs: [], protections: [], hausses: [], horsCalcul: [{ skillCom2usId: 7514, nom: 'Endless Attachment', raison: 'invincible' }] };
  const enCoups = (nombre: number, verdict: CoupCalcule['verdict']): CoupCalcule => ({
    ...sort(Array.from({ length: nombre }, () => coup())), degatsMin: 0, degatsMax: 0, verdict,
  });
  const invincible = (coups: readonly CoupCalcule[], verrou: VerrouDesPassifs | null = null, ignoreLesReductions = false) =>
    survieAuCoupMortel(halphas, coups, verrou, ignoreLesReductions).map((r) => r.skillCom2usId);
  egal(invincible([enCoups(3, 'tue')]), [7514], 'un sort de trois coups qui tue : signalée, un coup suivant pouvait ne plus porter');
  egal(invincible([enCoups(1, 'tue')]), [], 'un sort d’un seul coup : rien, l’invincibilité vient après le coup');
  egal(invincible([enCoups(3, 'survit')]), [], 'aucun sort ne tue : rien');
  egal(invincible([enCoups(1, 'tue'), enCoups(2, 'incertain')]), [7514], 'un des deux sorts montrés, à plusieurs coups, peut tuer : signalée');
  egal(
    invincible([enCoups(3, 'tue')], null, true),
    [],
    'RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : un sort qui ignore les effets de réduction passe l’invincibilité, rien à signaler',
  );
  egal([invincible([enCoups(3, 'tue')], 'ecran'), invincible([enCoups(3, 'tue')], 'sort')], [[], []], 'passifs verrouillés : rien à signaler');
  egal(
    survieAuCoupMortel(halphas, [{ ...enCoups(3, 'tue'), coups: [coup({ passeLaSurvie: true }), coup({ passeLaSurvie: true }), coup({ passeLaSurvie: true })], tue: true }], null).length,
    1,
    'un sort qui ignore les effets qui résistent à la mort ne passe pas l’invincibilité pour autant : signalée',
  );
  egal(survieSansVerrou([enCoups(3, 'tue')]).map((r) => r.raison), ['coupMortel'], 'une survie à un coup mortel reste signalée pour elle-même, quel que soit le nombre de coups');
  egal(survieAuCoupMortel(reductions, [calcule('tue')], null, true).length, 1, '… et un sort qui ignore les effets de réduction ne la fait pas taire');

  titre('Calculateur · affichage — un coup qui ignore les effets de survie : plus d’avertissement, et l’écran dit ce qu’il ignore');
  // Trois coups de 1 000 : les deux premiers entament, le dernier tue.
  const tue = (passent: boolean[], verdict: CoupCalcule['verdict'] = 'tue'): CoupCalcule => ({
    ...sort(passent.map((passeLaSurvie) => coup({ passeLaSurvie }))), tue: verdict === 'tue', pvRestants: verdict === 'tue' ? 0 : 1, degatsMin: 0, degatsMax: 0, verdict,
  });
  egal(survieSansVerrou([tue([true, true, true])]), [], 'le sort tue et tous ses coups ignorent la survie : rien à signaler');
  egal(survieSansVerrou([tue([false, false, true])]), [], 'le coup qui tue l’ignore (Final Strike après le sort) : rien à signaler');
  egal(survieSansVerrou([tue([true, true, false])]).length, 1, 'le coup qui tue ne l’ignore pas : la compétence reste signalée');
  egal(
    survieSansVerrou([{ ...tue([false, true, false]), coups: [coup(), coup({ passeLaSurvie: true }), coup({ pvPerdus: 0 })] }]),
    [],
    'le coup qui tue est le dernier à retirer des PV, pas le dernier du sort',
  );
  egal(survieSansVerrou([tue([false, false, true], 'incertain')]).length, 1, 'verdict incertain, un coup ne l’ignore pas : signalée');
  egal(survieSansVerrou([tue([true, true, true], 'incertain')]), [], 'verdict incertain, tous les coups l’ignorent : rien à signaler');
  egal(survieSansVerrou([tue([true]), tue([false])]).length, 1, 'un des deux sorts montrés tue sans l’ignorer : signalée');

  const avecGaro: ReductionsDuMonstre = { ...reductions, protections: [NARROW_ESCAPE, NOBLE_BLOOD] };
  egal(coupsPassantLaSurvie([sort([coup(), coup()])]), 'aucun', 'aucun coup ne l’ignore');
  egal(survieIgnoree(avecGaro, [sort([coup(), coup()])], null), null, '… rien à dire');
  egal(
    [survieIgnoree(avecGaro, [sort([coup({ passeLaSurvie: true })])], 'ecran'), survieIgnoree(avecGaro, [sort([coup({ passeLaSurvie: true })])], 'sort')],
    [null, null],
    'passifs verrouillés : ils ne jouent déjà plus, rien à dire de la survie ignorée',
  );
  egal(
    survieIgnoree(avecGaro, [sort([coup({ passeLaSurvie: true }), coup({ passeLaSurvie: true })])], null),
    { noms: ['Narrow Escape', 'Elemental King'], tousLesCoups: true },
    'tous les coups l’ignorent : le coup mortel annulé et la survie hors calcul sont nommés, pas le plafond ni les autres raisons',
  );
  egal(
    survieIgnoree(avecGaro, [sort([coup(), coup({ passeLaSurvie: true })])], null)?.tousLesCoups,
    false,
    'un coup seulement l’ignore : dit tel',
  );
  egal(survieIgnoree({ passifs: [], protections: [NOBLE_BLOOD], hausses: [], horsCalcul: [] }, [sort([coup({ passeLaSurvie: true })])], null), null, 'un défenseur sans effet de survie : rien à dire');
  egal(
    [fr.calculateur.resultat.survieIgnoree('Narrow Escape', true), fr.calculateur.resultat.survieIgnoree('Narrow Escape', false)],
    [
      'Ce sort ignore ce qui fait survivre à un coup mortel : Narrow Escape ne l\'arrête pas.',
      'Un coup de ce sort ignore ce qui fait survivre à un coup mortel : Narrow Escape ne l\'arrête pas.',
    ],
    'la remarque, pour le sort entier ou pour un de ses coups',
  );
  ok(en.calculateur.resultat.survieIgnoree('Narrow Escape', true).startsWith('This skill ignores'), '… et en anglais');
}
