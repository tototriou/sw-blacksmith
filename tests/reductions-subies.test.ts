// Ce que le défenseur oppose aux dégâts : le terme du modèle (damage.ts), la
// table des passifs (reductionsSubies.ts) et leur emploi par le Calculateur
// de dégâts (calculateurDegats.ts).
//
// Ce qui serait GRAVE ET INVISIBLE :
//  - une réduction qui se multiplierait avec la Marque au lieu de s'y
//    additionner, ou qu'un chemin du calcul (bombe, dégâts bruts, séquence)
//    ne recevrait pas ;
//  - un réglage sans ces champs qui ne calculerait plus comme avant ;
//  - une entrée de la table retirée ou changée sans que rien ne le dise : rien
//    d'autre ne la protège ;
//  - un passif marqué « Decrease Damage » dans la donnée que personne n'aurait
//    lu, donc ni compté ni signalé.
//
// ⚠️ Plusieurs choses sont FIGÉES ICI SANS RELEVÉ EN JEU, et leurs libellés le
// disent : la place de la réduction dans l'équation et les réductions
// multiplicatives (citées de swcalc), et des règles DONNÉES PAR L'UTILISATEUR
// (l'échelle de Byungchul, les stats au combat que comparent Misty, Feng Yan
// et Mi Ying, Ermeda pour elle seule, le coup mortel annulé de Garo, ce que
// passe un sort qui « ignore les effets qui réduisent les dégâts reçus »).

import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Competence, DetailMonstre } from '../src/lib/monsterSkills';
import type { ArtifactDetail, BaseStats, ElementKey, RelicDetail } from '../src/types';
import {
  ARTIFACT_DAMAGE_NEUTRE,
  AUCUNE_AURA_PROPRE,
  DEFAULT_DAMAGE_SETUP,
  estPrisEnCharge,
  idsStatsCombatConnus,
  monsterDamageSkills,
  type DamageSetup,
  type SkillDamageProfile,
} from '../src/lib/damage';
import { contexteDegatsReels, contexteDegatsSansArtefacts, degatsDuContexte, modificateursDuMonstre } from '../src/lib/contexteDegats';
import {
  RENVOI_REDUCTION_PCT,
  calculerAffrontement,
  combattantDeLaSaisie,
  defenseOpposee,
  defenseurAuCombat,
  reglageSansLeBuffDeDef,
  type Combattant,
  type EtatDuDefenseur,
  type SaisieCombattant,
} from '../src/lib/calculateurDegats';
import {
  CODES_LIGNES_DEFENSIVES,
  PASSE_LA_SURVIE_CLASSES,
  REDUCTIONS_CLASSEES,
  VERROUILLE_LES_PASSIFS_CLASSES,
  coupIgnoreLesReductions,
  coupVerrouilleLesPassifs,
  coupsQuiPassentLaSurvie,
  critiqueInterditPar,
  lignesDefensives,
  passifDeReductionRetenu,
  reductionDeLaRegle,
  reductionPourSesAllies,
  reductionsDuMonstre,
  regleSuitLesPv,
  type PorteeSurLaSurvie,
  type PorteeSurLesPassifs,
  type ProtectionDuPorteur,
  type RaisonHorsCalcul,
  type RegleDeReduction,
  type SituationDuCoup,
  type StatComparee,
} from '../src/lib/reductionsSubies';
import { DAMAGE_SETUP_CLASSIFICATION, damageSetupApresChangementMonstre } from '../src/lib/damageSetupTransition';
import { buildOptimizerRecipe, parseOptimizerRecipe } from '../src/lib/optimizerRecipe';
import { apportExclusive } from '../src/lib/relicExclusive';
import { RELIC_UNIQUE } from '../src/lib/effects';
import { computeStats } from '../src/lib/stats';
import { buildRealDamageContext } from '../scripts/lib/realDamageCli';
import { fr } from '../src/i18n/fr';
import { en } from '../src/i18n/en';
import { rune } from './relic-search.test';
import { egal, ok, titre } from './outils';

const racine = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const dossier = resolve(racine, 'public/data/skills');

function fiche(com2usId: number): DetailMonstre {
  return JSON.parse(readFileSync(resolve(dossier, `${com2usId}.json`), 'utf8'));
}

// Tout le corpus, lu une fois : chaque fiche, et les porteurs de chaque compétence.
let corpus: { com2usId: number; detail: DetailMonstre }[] | null = null;
function fiches() {
  corpus ??= readdirSync(dossier)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ com2usId: Number(f.replace('.json', '')), detail: JSON.parse(readFileSync(resolve(dossier, f), 'utf8')) as DetailMonstre }));
  return corpus;
}
function porteurDe(skillCom2usId: number): { detail: DetailMonstre; competence: Competence } {
  for (const { detail } of fiches()) {
    const competence = detail.competences.find((c) => c.com2usId === skillCom2usId);
    if (competence) return { detail, competence };
  }
  throw new Error(`aucune fiche ne porte la compétence ${skillCom2usId}`);
}

const proche = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

const LUSHEN = 13413;
// Flying Cards (S1) : une carte. Amputation Magic (S3) : trois cartes, qui ignorent la DEF.
const FLYING_CARDS = 4703;
const AMPUTATION_MAGIC = 4713;
const XING_ZHE = 16813;
// Deux alliés dont le passif réduit les dégâts que reçoivent leurs alliés.
const DARION_2A = 15234;
const PRIZ = 10814;
// La ligne d'artéfact « Dgts supp. en prop. de ATQ » : des dégâts qui s'ajoutent au coup.
const LIGNE_DGTS_SUPP_ATQ = 219;
const BASE_LUSHEN: BaseStats = { hp: 9225, atk: 900, def: 461, spd: 103, cr: 15, cd: 50, res: 15, acc: 0 };
const BASE_XING_ZHE: BaseStats = { hp: 11700, atk: 703, def: 659, spd: 117, cr: 15, cd: 50, res: 15, acc: 0 };

function sortDe(com2usId: number, skillCom2usId: number): SkillDamageProfile {
  const sort = monsterDamageSkills(fiche(com2usId)).filter(estPrisEnCharge).find((s) => s.skillCom2usId === skillCom2usId);
  if (!sort) throw new Error(`sort ${skillCom2usId} introuvable sur ${com2usId}`);
  return sort;
}

const STATS = computeStats({
  base: { hp: 11000, atk: 800, def: 600, spd: 105, cr: 15, cd: 50, res: 15, acc: 0 },
  runes: [rune(1, 2, [4, 63]), rune(2, 4, [10, 80]), rune(3, 6, [4, 63]), rune(4, 1, [3, 160], [[8, 30], [9, 20]])],
  artifacts: [],
});

export function testReductionsModeleTerme() {
  titre('Réductions subies · modèle — CITÉ de swcalc, non mesuré : la réduction de la cible s’additionne à la Marque et à Mirinae');
  const monstre = modificateursDuMonstre(fiche(LUSHEN));
  const sort = sortDe(LUSHEN, FLYING_CARDS);
  const degats = (reglage: Partial<DamageSetup>, stats = STATS) =>
    degatsDuContexte(
      contexteDegatsReels(monstre, sort, { ...DEFAULT_DAMAGE_SETUP, ...reglage }, 'wind', ARTIFACT_DAMAGE_NEUTRE),
      stats,
      AUCUNE_AURA_PROPRE,
    );
  const nu = degats({});
  ok(nu > 0, `Flying Cards frappe (${Math.round(nu)})`);
  ok(proche(degats({ enemyReductionPct: 35 }), nu * 0.65), '35 % de réduction seule : × 0,65');
  ok(proche(degats({ enemyReductionPct: 35, brand: true }), nu * 0.9), 'avec la Marque : × (1 + 0,25 − 0,35) = × 0,90…');
  ok(!proche(degats({ enemyReductionPct: 35, brand: true }), nu * 1.25 * 0.65), '… et non × 1,25 × 0,65 = × 0,8125 (deux facteurs)');
  ok(
    proche(degats({ enemyReductionPct: 35, brand: true, mirinaeActif: true }), nu * 1.2),
    'avec la Marque et Mirinae : × (1 + 0,25 + 0,30 − 0,35) = × 1,20',
  );
  ok(proche(degats({ enemyReductionPct: 12.5 }), nu * 0.875), 'une valeur à décimale (lignes d’artéfact) : × 0,875');

  titre('Réductions subies · modèle — le terme ne descend pas sous zéro');
  egal(degats({ enemyReductionPct: 100 }), 0, '100 % de réduction : aucun dégât');
  egal(degats({ enemyReductionPct: 160 }), 0, 'au-delà de 100 % : aucun dégât, jamais un soin');
  egal(degats({ enemyReductionPct: 160, brand: true }), 0, 'au-delà de 100 % avec la Marque : toujours aucun dégât');
  egal(
    degats({ enemyReductionPct: 160, brand: true, mirinaeActif: true }),
    0,
    'avec la Marque et Mirinae (1 + 0,25 + 0,30 − 1,60 < 0) : aucun dégât, Mirinae ne rend pas 30 % à elle seule',
  );
  ok(
    proche(degats({ enemyReductionPct: 140, brand: true, mirinaeActif: true }), nu * 0.15),
    'à 140 %, la Marque et Mirinae laissent × (1,55 − 1,40) = × 0,15',
  );

  titre('Réductions subies · modèle — un réglage sans ces champs calcule comme avant');
  egal(degats({ enemyReductionPct: 0, enemyCritDmgRecuPct: 0 }), nu, 'les deux champs à 0 : le même nombre, au dernier bit');
  egal(degats({ enemyReductionPct: undefined, enemyCritDmgRecuPct: undefined }), nu, 'absents : de même');
  egal(degats({ enemyReductionPct: -20, enemyCritDmgRecuPct: -20 }), nu, 'une valeur négative ne majore rien');
  ok(!('enemyReductionPct' in DEFAULT_DAMAGE_SETUP) && !('enemyCritDmgRecuPct' in DEFAULT_DAMAGE_SETUP), 'le réglage par défaut ne les porte pas');

  titre('Réductions subies · modèle — CITÉ de swcalc, non mesuré : une réduction multiplicative est un facteur à part du terme');
  ok(proche(degats({ enemyReductionFacteur: 0.7 }), nu * 0.7), 'buff Renvoi de dégâts seul : × 0,70');
  ok(
    proche(degats({ enemyReductionFacteur: 0.7, enemyReductionPct: 35 }), nu * 0.65 * 0.7),
    'avec 35 % de passif : × 0,65 × 0,70 = × 0,455 (deux facteurs)…',
  );
  ok(!proche(degats({ enemyReductionFacteur: 0.7, enemyReductionPct: 35 }), nu * 0.35), '… et non × (1 − 0,35 − 0,30) = × 0,35 (une somme)');
  ok(
    proche(degats({ enemyReductionFacteur: 0.7, enemyReductionPct: 35, brand: true, mirinaeActif: true }), nu * 1.2 * 0.7),
    'avec la Marque et Mirinae : × (1 + 0,25 + 0,30 − 0,35) × 0,70',
  );
  ok(proche(degats({ enemyReductionFacteur: 0.7 * 0.5 }), nu * 0.35), 'deux réductions multiplicatives : leur produit, × 0,35');
  egal(degats({ enemyReductionFacteur: 0 }), 0, 'facteur 0 : aucun dégât');
  egal(degats({ enemyReductionFacteur: -0.5 }), 0, 'un facteur négatif vaut 0 : jamais un soin');
  egal(degats({ enemyReductionFacteur: 1 }), nu, 'facteur 1 : le même nombre, au dernier bit');
  egal(degats({ enemyReductionFacteur: undefined }), nu, 'absent : de même');
  egal(degats({ enemyReductionFacteur: 1.4 }), nu, 'un facteur au-delà de 1 ne majore rien');
  ok(!('enemyReductionFacteur' in DEFAULT_DAMAGE_SETUP), 'le réglage par défaut ne le porte pas');

  titre('Réductions subies · modèle — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : ce qu’un passif de la cible ajoute aux dégâts reçus entre dans la somme');
  ok(proche(degats({ enemyDmgRecuEnPlusPct: 15 }), nu * 1.15), '15 % de dégâts reçus en plus, seuls : × 1,15');
  ok(
    proche(degats({ enemyDmgRecuEnPlusPct: 15, enemyReductionPct: 20 }), nu * 0.95),
    'avec 20 % de passif d’un allié : × (1 + 0,15 − 0,20) = × 0,95 (une somme)…',
  );
  ok(!proche(degats({ enemyDmgRecuEnPlusPct: 15, enemyReductionPct: 20 }), nu * 0.8 * 1.15), '… et non × 0,80 × 1,15 = × 0,92 (ce que donnerait un facteur à part)');
  ok(
    proche(degats({ enemyDmgRecuEnPlusPct: 15, brand: true, mirinaeActif: true }), nu * 1.7),
    'avec la Marque et Mirinae : × (1 + 0,25 + 0,30 + 0,15)',
  );
  ok(
    proche(degats({ enemyDmgRecuEnPlusPct: 15, enemyReductionFacteur: 0.7 }), nu * 1.15 * 0.7),
    'le facteur multiplicatif reste à part : × 1,15 × 0,70',
  );
  egal(degats({ enemyDmgRecuEnPlusPct: 15, enemyReductionPct: 160 }), 0, 'sous 160 % de réduction : toujours aucun dégât');
  egal(degats({ enemyDmgRecuEnPlusPct: 0 }), nu, 'à 0 : le même nombre, au dernier bit');
  egal(degats({ enemyDmgRecuEnPlusPct: undefined }), nu, 'absent : de même');
  egal(degats({ enemyDmgRecuEnPlusPct: -15 }), nu, 'une valeur négative ne réduit rien : ce n’est pas une réduction');
  ok(!('enemyDmgRecuEnPlusPct' in DEFAULT_DAMAGE_SETUP), 'le réglage par défaut ne le porte pas');

  titre('Réductions subies · modèle — CITÉ de swcalc, non mesuré : les Dgts CRIT reçus se retranchent des Dgts CRIT de l’attaquant');
  const moinsVingt = STATS.map((s) => (s.key === 'cd' ? { ...s, bonus: s.bonus - 20, total: s.total - 20 } : s));
  ok(
    proche(degats({ enemyCritDmgRecuPct: 20 }), degats({}, moinsVingt)),
    '20 points retranchés par la cible : les dégâts d’un attaquant à 20 points de Dgts CRIT en moins',
  );
  ok(degats({ enemyCritDmgRecuPct: 20 }) < nu, 'le coup critique frappe moins fort');
  egal(degats({ enemyCritDmgRecuPct: 20, critMode: 'normal' }), degats({ critMode: 'normal' }), 'un coup non critique n’y perd rien');
}

export function testReductionsModeleCorpus() {
  titre('Réductions subies · modèle — HYPOTHÈSE tirée de l’équation citée : tout sort du corpus la reçoit, bombes et dégâts bruts compris');
  // Une ligne d'artéfact de dégâts bruts donne à chaque sort une part
  // « Additionnel » : le rapport ne tient que si elle reçoit aussi la réduction.
  const artefacts = { ...ARTIFACT_DAMAGE_NEUTRE, brutPctAtk: 0.3 };
  // Le réglage, ce que la cible oppose, et le rapport attendu avec et sans.
  const reglages: [Partial<DamageSetup>, Partial<DamageSetup>, number][] = [
    [{}, { enemyReductionPct: 35 }, 0.65],
    [{ brand: true, defBreak: true, atkBuff: true, critMode: 'normal' }, { enemyReductionPct: 35 }, 0.9 / 1.25],
    // Une réduction multiplicative (buff Renvoi de dégâts) : son facteur, quoi que porte le réglage.
    [{}, { enemyReductionFacteur: 0.7 }, 0.7],
    [{ brand: true, defBreak: true, atkBuff: true, critMode: 'normal' }, { enemyReductionFacteur: 0.7 }, 0.7],
    // Ce qu'un passif de la cible ajoute aux dégâts reçus (Darion, second éveil) : dans la somme.
    [{}, { enemyDmgRecuEnPlusPct: 15 }, 1.15],
    [{ brand: true, defBreak: true, atkBuff: true, critMode: 'normal' }, { enemyDmgRecuEnPlusPct: 15 }, 1.4 / 1.25],
  ];
  const ecarts: string[] = [];
  const ecartsSelonPv: string[] = [];
  const nonAnnules: string[] = [];
  let compares = 0;
  let bombes = 0;
  let fixes = 0;
  let selonPv = 0;
  for (const { com2usId, detail } of fiches()) {
    const monstre = modificateursDuMonstre(detail);
    for (const sort of monsterDamageSkills(detail).filter(estPrisEnCharge)) {
      // Un sort à plusieurs coups qui frappe plus fort à mesure que la cible
      // perd des PV perd un peu PLUS que le terme : réduit, chaque coup lui en
      // retire moins, donc le suivant la trouve plus haute.
      const suitLesPv = sort.variables.includes('Target Current HP %') || !!sort.ignoreDefSelonPvCiblePerdus;
      for (const [reglage, oppose, rapport] of reglages) {
        const base = { ...DEFAULT_DAMAGE_SETUP, ...reglage };
        const sans = degatsDuContexte(contexteDegatsReels(monstre, sort, base, 'wind', artefacts), STATS, AUCUNE_AURA_PROPRE);
        const avec = degatsDuContexte(
          contexteDegatsReels(monstre, sort, { ...base, ...oppose }, 'wind', artefacts),
          STATS,
          AUCUNE_AURA_PROPRE,
        );
        if (sans <= 0) continue;
        compares++;
        if (sort.bombe) bombes++;
        if (sort.fixed) fixes++;
        const ligne = `${com2usId} ${sort.nom} (${Object.keys(oppose).join()}) : × ${(avec / sans).toFixed(4)} au lieu de × ${rapport.toFixed(4)}`;
        if (!suitLesPv) {
          if (!proche(avec / sans, rapport)) ecarts.push(ligne);
          continue;
        }
        selonPv++;
        // Réduit, le sort perd au plus un dixième de plus que le terme ; sous
        // une hausse, la cible descend plus vite : il gagne au plus un dixième de plus.
        const [bas, haut] = rapport < 1 ? [rapport * 0.9, rapport] : [rapport, rapport * 1.1];
        if (avec / sans > haut + 1e-9 || avec / sans < bas - 1e-9) ecartsSelonPv.push(ligne);
      }
      // Au-delà de 100 %, même sous la Marque et Mirinae : rien, sur chaque part.
      const annule = degatsDuContexte(
        contexteDegatsReels(monstre, sort, { ...DEFAULT_DAMAGE_SETUP, brand: true, mirinaeActif: true, enemyReductionPct: 160 }, 'wind', artefacts),
        STATS,
        AUCUNE_AURA_PROPRE,
      );
      if (annule !== 0) nonAnnules.push(`${com2usId} ${sort.nom} : ${annule}`);
    }
  }
  ok(compares > 8000, `${compares} calculs comparés`);
  ok(bombes > 0 && fixes > bombes, `dont ${bombes} de bombe et ${fixes} à dégâts fixes`);
  egal(ecarts.slice(0, 8), [], 'aucun sort n’échappe à la réduction additive, au facteur multiplicatif ni à la hausse des dégâts reçus, avec ou sans Marque');
  ok(selonPv > 0, `${selonPv} calculs de sorts qui suivent les PV restants de la cible, coup après coup`);
  egal(ecartsSelonPv.slice(0, 8), [], 'ceux-là les reçoivent à chaque coup, jamais moins que le terme et au plus un dixième de plus (la cible reste plus haute en PV sous une réduction, descend plus vite sous une hausse)');
  egal(nonAnnules.slice(0, 8), [], 'à 160 % de réduction, aucun sort ne frappe ni ne soigne, bombes et dégâts bruts compris');
}

export function testReductionsModeleRecette() {
  titre('Réductions subies · recette — quatre nombres validés, classés « contexte », lus par l’écran et la ligne de commande');
  const CHAMPS = ['enemyReductionPct', 'enemyCritDmgRecuPct', 'enemyReductionFacteur', 'enemyDmgRecuEnPlusPct'] as const;
  egal(
    CHAMPS.map((champ) => DAMAGE_SETUP_CLASSIFICATION[champ]),
    ['contexte', 'contexte', 'contexte', 'contexte'],
    'ils décrivent l’adversaire : classés « contexte »',
  );
  const setup: DamageSetup = {
    ...DEFAULT_DAMAGE_SETUP, skillCom2usId: FLYING_CARDS, enemyReductionPct: 35, enemyCritDmgRecuPct: 8, enemyReductionFacteur: 0.7,
    enemyDmgRecuEnPlusPct: 15,
  };
  const garde = damageSetupApresChangementMonstre(setup);
  egal(
    CHAMPS.map((champ) => garde[champ]),
    [35, 8, 0.7, 15],
    'ils survivent à un changement de monstre, comme les PV et la DEF de l’adversaire',
  );

  const recette = buildOptimizerRecipe({
    monsterCom2usId: LUSHEN, monsterName: 'Lushen',
    requirement: { sets: [], minStats: {} }, objective: 'degats_reels',
    damageSetup: setup, metric: 'eff', slotFilterPreset: 'bas',
    excludeUsedRunes: false, excludeUsedScope: 'box', excludedSelectors: [],
    ignoreArtifacts: true, artifactMainByKind: {},
  });
  const lire = (valeur: unknown) => parseOptimizerRecipe(JSON.stringify(valeur), fr);
  const relue = lire(recette).recipe;
  egal(relue?.damageSetup, setup, 'aller-retour : la recette relue porte les quatre champs');
  const sansChamps = JSON.parse(JSON.stringify(recette));
  for (const champ of CHAMPS) delete sansChamps.damageSetup[champ];
  const relueSans = lire(sansChamps).recipe;
  ok(
    relueSans !== null && CHAMPS.every((champ) => !(champ in relueSans.damageSetup)),
    'une recette d’avant ces champs est acceptée, sans clé ajoutée',
  );
  for (const champ of CHAMPS) {
    for (const [valeur, motif] of [['35', 'texte'], [null, 'null'], [true, 'booléen'], [{}, 'objet']] as [unknown, string][]) {
      const resultat = lire({ ...recette, damageSetup: { ...setup, [champ]: valeur } });
      ok(resultat.recipe === null && !!resultat.error?.includes(`damageSetup.${champ} `), `${champ} refusé avec son chemin : ${motif}`);
    }
  }
  const contexte = relue && buildRealDamageContext(relue, LUSHEN, []);
  egal(
    CHAMPS.map((champ) => contexte?.setup[champ]),
    [35, 8, 0.7, 15],
    'le contexte de la ligne de commande les porte, comme celui de l’écran (même producteur)',
  );
}

// Les entrées de la table, écrites ici une seconde fois, à la main, avec les
// mots du jeu qui les fondent : une entrée changée, ou un texte que la donnée
// ne porterait plus après un patch, fait échouer SON test.
type Attendu =
  | { id: number; qui: string; texte: RegExp; pct: number; quand: 'toujours' }
  | { id: number; qui: string; texte: RegExp; pct: number; quand: 'element'; face: ElementKey; pasFace: ElementKey }
  | { id: number; qui: string; texte: RegExp; pct: number; quand: 'pv'; actifA: number; inactifA: number }
  // `pct` à pleins PV, en proportion des PV restants.
  | { id: number; qui: string; texte: RegExp; pct: number; quand: 'proportion' }
  // Seulement face à un attaquant dont cette stat, au combat, est plus basse que celle du porteur.
  | { id: number; qui: string; texte: RegExp; pct: number; quand: 'stat'; stat: StatComparee };

const ATTENDUS: Attendu[] = [
  { id: 2413, qui: 'Patrol (Ragion)', texte: /Decreases the inflicted damage by 15%/, pct: 15, quand: 'toujours' },
  { id: 5911, qui: 'Willpower (Gruda)', texte: /Decreases all incoming damage by 25%/, pct: 25, quand: 'toujours' },
  { id: 7515, qui: 'King of the Dead (Grego)', texte: /Decreases the inflicted damage on you and the recovery amount by 50% each/, pct: 50, quand: 'toujours' },
  { id: 7815, qui: 'Tooth For a Tooth (Ragdoll)', texte: /Decreases the damage taken from enemies by 10%/, pct: 10, quand: 'toujours' },
  { id: 7913, qui: 'Stone Monkey (Xing Zhe)', texte: /Decreases the incoming damage by 35%/, pct: 35, quand: 'toujours' },
  { id: 10414, qui: 'Glaring Mists (Molly)', texte: /Decreases the damage taken from enemies by 15%/, pct: 15, quand: 'toujours' },
  { id: 15113, qui: 'Secret Book (Momo)', texte: /Decreases the damage you take from enemies by 30%/, pct: 30, quand: 'toujours' },
  { id: 2514, qui: 'Guardian Angel (Shamann)', texte: /decreases the inflicted damage from Dark monsters by 50%/, pct: 50, quand: 'element', face: 'dark', pasFace: 'light' },
  { id: 2564, qui: 'Guardian Angel (Shamann, second éveil)', texte: /Decreases the incoming damage from Dark Attribute by 50%/, pct: 50, quand: 'element', face: 'dark', pasFace: 'fire' },
  { id: 7415, qui: 'Control (Dias)', texte: /reduces the damage received from Light attribute by 50%/, pct: 50, quand: 'element', face: 'light', pasFace: 'dark' },
  { id: 8711, qui: 'Bloody Skin (Kernodon)', texte: /Decreases the inflicted damage from opponents of Wind Attribute by 50%/, pct: 50, quand: 'element', face: 'wind', pasFace: 'water' },
  { id: 2411, qui: 'Barrier (Kuhn)', texte: /Reduces incoming damage by 40% when your HP falls below 50%/, pct: 40, quand: 'pv', actifA: 49.9, inactifA: 50 },
  { id: 2412, qui: 'Barrier (Kugo)', texte: /Reduces incoming damage by 40% when your HP falls below 50%/, pct: 40, quand: 'pv', actifA: 49.9, inactifA: 50 },
  { id: 6611, qui: 'Strong Will (Allen)', texte: /When your HP is lower than 30%, the damage you receive is reduced by 50%/, pct: 50, quand: 'pv', actifA: 29.9, inactifA: 30 },
  { id: 6661, qui: 'Strong Will (Allen, second éveil)', texte: /When your HP is at 30% or lower or you are attacked by a provoked target, the damage you receive is reduced by 50%/, pct: 50, quand: 'pv', actifA: 30, inactifA: 30.1 },
  { id: 22411, qui: 'Indomitable Will (Jin Kazama Eau)', texte: /Decreases the damage taken by 50% .* when your HP is at 23\.5% or below/, pct: 50, quand: 'pv', actifA: 23.5, inactifA: 23.6 },
  { id: 22911, qui: 'Martial Artist’s Will (Kai Eau)', texte: /Decreases the damage taken by 50% .* when your HP is at 23\.5% or below/, pct: 50, quand: 'pv', actifA: 23.5, inactifA: 23.6 },
  // ⚠️ Le texte du jeu ne donne pas l'échelle : 30 % à pleins PV, en ligne
  // droite jusqu'à 0, est une règle donnée par l'utilisateur le 2026-12-27,
  // sans relevé.
  { id: 18613, qui: 'Full of Spirit (Byungchul)', texte: /the damage taken decreases according to your current HP/, pct: 30, quand: 'proportion' },
  // ⚠️ Le texte ne dit pas qui est protégé : « pour elle seule » est une règle
  // donnée par l'utilisateur le 2026-12-27, sans relevé.
  { id: 2313, qui: 'Blessing (Ermeda)', texte: /Reduces damage dealt by Fire attributes by 50%/, pct: 50, quand: 'element', face: 'fire', pasFace: 'water' },
  // ⚠️ Même tournure que Blessing. « Pour elle seule » est le choix par défaut
  // accepté par l'utilisateur le 2026-12-27, jamais mesuré.
  { id: 12312, qui: 'Eternal Flame (Helena)', texte: /Reduces the damage dealt by Water attribute by 50%/, pct: 50, quand: 'element', face: 'water', pasFace: 'fire' },
  // ⚠️ Le texte ne dit pas quelles stats le jeu compare : celles des deux
  // monstres AU COMBAT est une règle donnée par l'utilisateur le 2026-12-27,
  // sans relevé.
  { id: 11514, qui: 'Long Waiting (Misty)', texte: /the damage you receive from the enemy who has slower Attack Speed than you is decreased by 20%/, pct: 20, quand: 'stat', stat: 'spd' },
  { id: 12013, qui: 'Winds and Clouds (Feng Yan)', texte: /The damage received from the enemy with lower Defense than yours decreases by 20%/, pct: 20, quand: 'stat', stat: 'def' },
  { id: 12015, qui: 'Almighty Strength (Mi Ying)', texte: /Decreases the incoming damage by 40% .* if the enemy's Attack Power is lower than yours/, pct: 40, quand: 'stat', stat: 'atk' },
];

// Les passifs que seul le TEXTE du jeu signale (la donnée ne leur donne aucun
// effet « Decrease Damage ») et que le calcul ne lit pas : chacun avec ses
// mots et sa raison. Relevés par le balayage du texte de tous les passifs
// (`testReductionsCorpusDuTexte`).
const HORS_CALCUL_DU_TEXTE: { id: number; qui: string; texte: RegExp; raison: RaisonHorsCalcul }[] = [
  { id: 6165, qui: 'Eye For An Eye (Miho, second éveil)', texte: /You won't get defeated with Critical Hit attacks/, raison: 'coupMortel' },
  { id: 6180, qui: 'Eye For An Eye (non jouable)', texte: /You won't get defeated with Critical Hit attacks/, raison: 'coupMortel' },
  { id: 6514, qui: 'Immortality (Julianne)', texte: /absorbs 10% HP each from all other allies when you're inflicted with fatal damage/, raison: 'coupMortel' },
  { id: 15015, qui: 'Indomitable (Ongyouki)', texte: /You won't die under inability effects/, raison: 'coupMortel' },
  { id: 21414, qui: 'Blood Demon Art (Nezuko Kamado Lumière)', texte: /Grants Endure on yourself for 1 turn after you attack an enemy/, raison: 'coupMortel' },
  { id: 22014, qui: 'Immortal Wings (Vermilion Bird Dancer Lumière)', texte: /Grants Endure on yourself for 1 turn after you attack an enemy/, raison: 'coupMortel' },
  { id: 7514, qui: 'Endless Attachment (Halphas)', texte: /Becomes invincible for 1 turn if your HP falls below 50% from above 50%/, raison: 'invincible' },
  { id: 23314, qui: 'Energy Shield (Christine)', texte: /decreases your Attack Bar first in proportion to the HP to be lost/, raison: 'courbe' },
  { id: 6711, qui: 'Mana Shield (Rina)', texte: /Acquires a shield that equals to 20% of your MAX HP for 2 turns when you're attacked with a Critical Hit/, raison: 'bouclier' },
  { id: 7513, qui: 'Wall of the Dead (Fuco)', texte: /Creates a shield every turn to absorb incoming damage proportionate to your level/, raison: 'bouclier' },
  { id: 8613, qui: 'Lord of Labyrinthos (Eintau)', texte: /you'll gain a shield for 1 turn by the exceeded recovery amount/, raison: 'bouclier' },
  { id: 10814, qui: 'Born to Fight (Lucas)', texte: /The attacks performed on your turns will generate a shield that's equivalent to the damage dealt for 1 turn/, raison: 'bouclier' },
  { id: 11212, qui: 'Savior (Khmun)', texte: /grants a shield which is equivalent to 20% of your HP and lasts for 2 turns to an ally with the lowest HP ratio/, raison: 'bouclier' },
  { id: 11515, qui: 'The Night’s Comfort (Dusky)', texte: /a shield that is proportionate to your level and lasts for 3 turns is generated on all allies/, raison: 'bouclier' },
  { id: 12511, qui: 'Heavenly Blessing (Josephine)', texte: /Creates a shield that's proportionate to 30% of your HP on all allies for 2 turns/, raison: 'bouclier' },
  { id: 12814, qui: 'Deep Rooted Tree (Felleria)', texte: /Creates a shield that's equivalent to 15% of your HP on the allies with no harmful effects for 2 turns/, raison: 'bouclier' },
  { id: 13413, qui: 'Soul Stealer (Mephisto)', texte: /creates a shield equal to 20% of your MAX HP for 2 turns if you attack an enemy on your turn/, raison: 'bouclier' },
  { id: 16113, qui: 'Graceful Determination (Pure Vanilla Cookie)', texte: /creates a shield equal to 15% of your MAX HP on the ally for 2 turns when your turn starts/, raison: 'bouclier' },
  { id: 16613, qui: 'Bittersweet Taste (Angela)', texte: /creates a shield equal to 15% of your MAX HP on the ally for 2 turns when your turn starts/, raison: 'bouclier' },
  { id: 18913, qui: 'Metamorphosis (Geralt)', texte: /grants yourself one of the following beneficial effects you do not already have for 2 turns: Shield, Immunity, or Counterattack/, raison: 'bouclier' },
  { id: 19313, qui: 'Reaction (Henrik)', texte: /grants yourself one of the following beneficial effects you do not already have for 2 turns: Shield, Immunity, or Counterattack/, raison: 'bouclier' },
  { id: 21411, qui: 'Unique Blood (Nezuko Kamado Eau)', texte: /creates a Shield equal to 30% of your MAX HP on yourself for 2 turns at the start of your turn/, raison: 'bouclier' },
  { id: 22011, qui: 'Vermilion Blood (Vermilion Bird Dancer Eau)', texte: /creates a Shield equal to 30% of your MAX HP on yourself for 2 turns at the start of your turn/, raison: 'bouclier' },
  // Une hausse de DEF ou de PV max que le modèle ne lit pas (`STATS_COMBAT_PAR_ID_CONNUS`).
  { id: 2515, qui: 'Dark Guardian (Varus, éveil simple)', texte: /Increases Defense by 50%/, raison: 'stat' },
  { id: 7712, qui: 'Lava Armor (Iron, éveil simple)', texte: /Your MAX HP is increased proportionately to your Defense that you enter battle with/, raison: 'stat' },
  { id: 7762, qui: 'Lava Armor (Iron, second éveil)', texte: /Increases the MAX HP in proportion to the Defense at the start of the battle/, raison: 'stat' },
  { id: 11613, qui: 'Strange Reversible Reaction (Crane, éveil simple)', texte: /Your Defense is increased by 25% for every beneficial effect on you/, raison: 'stat' },
  { id: 12515, qui: 'Internal Force (Leona)', texte: /balances the Defense and Attack Power so that the value of the lower stat will equal that of the higher stat/, raison: 'stat' },
  { id: 13013, qui: 'Weight of Survival (Skogul)', texte: /while the weapon is not in your hand, but your Defense will be increased by 50%/, raison: 'stat' },
  { id: 15012, qui: 'Forestall (Kaki)', texte: /Increases your Defense by 20% of your Attack Power when the battle begins/, raison: 'stat' },
];

// Les stats au combat des deux monstres, égales partout sauf sur la stat comparée.
function statsComparees(stat: StatComparee, attaquant: number, defenseur: number): NonNullable<SituationDuCoup['statsAuCombat']> {
  const egales = { atk: 1000, def: 1000, spd: 100 };
  return { attaquant: { ...egales, [stat]: attaquant }, defenseur: { ...egales, [stat]: defenseur } };
}

export function testReductionsTable() {
  titre('Réductions subies · table — chaque passif lu, avec les mots du jeu qui le fondent');
  for (const a of ATTENDUS) {
    const { detail, competence } = porteurDe(a.id);
    ok(a.texte.test(competence.description ?? ''), `${a.qui} : le texte du jeu dit toujours « ${a.texte.source.replace(/\\/g, '')} »`);
    const lu = reductionsDuMonstre(detail).passifs.find((p) => p.skillCom2usId === a.id);
    egal(lu?.regle.pct, a.pct, `${a.qui} : −${a.pct} % de dégâts reçus`);
    if (!lu) continue;
    const retire = (elementAttaquant: ElementKey | null, pvRestantsPct: number) =>
      reductionDeLaRegle(lu.regle, { elementAttaquant, pvRestantsPct });
    if (a.quand === 'toujours') {
      egal([retire(null, 100), retire('fire', 1)], [a.pct, a.pct], `${a.qui} : sans condition, quels que soient l’attaquant et ses PV`);
    } else if (a.quand === 'element') {
      egal(retire(a.face, 100), a.pct, `${a.qui} : face à un attaquant ${a.face}`);
      egal(retire(a.pasFace, 100), 0, `${a.qui} : rien face à un attaquant ${a.pasFace}`);
      egal(retire(null, 100), 0, `${a.qui} : rien sans élément d’attaquant`);
    } else if (a.quand === 'pv') {
      egal(retire('fire', a.actifA), a.pct, `${a.qui} : actif à ${a.actifA} % de PV`);
      egal(retire('fire', a.inactifA), 0, `${a.qui} : inactif à ${a.inactifA} % de PV`);
    } else if (a.quand === 'stat') {
      const face = (attaquant: number, defenseur: number) =>
        reductionDeLaRegle(lu.regle, { elementAttaquant: 'fire', pvRestantsPct: 100, statsAuCombat: statsComparees(a.stat, attaquant, defenseur) });
      egal(
        [face(99, 100), face(100, 100), face(101, 100)],
        [a.pct, 0, 0],
        `${a.qui} — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : ${a.pct} % face à un attaquant dont la stat ${a.stat} au combat est plus basse, rien à égalité ni au-dessus`,
      );
      const autres = (['atk', 'def', 'spd'] as const).filter((s) => s !== a.stat);
      egal(
        autres.map((autre) => reductionDeLaRegle(lu.regle, { elementAttaquant: 'fire', pvRestantsPct: 100, statsAuCombat: statsComparees(autre, 1, 5000) })),
        [0, 0],
        `${a.qui} : une autre stat plus basse ne compte pas`,
      );
      egal(retire('fire', 100), 0, `${a.qui} : rien sans les stats au combat des deux monstres`);
    } else {
      egal(
        [retire('fire', 100), retire('fire', 50), retire('fire', 10), retire('fire', 0)],
        [a.pct, a.pct / 2, a.pct / 10, 0],
        `${a.qui} — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : ${a.pct} % à pleins PV, la moitié à 50 %, le dixième à 10 %, rien à 0`,
      );
      egal([retire('fire', 130), retire('fire', -20)], [a.pct, 0], `${a.qui} : des PV hors de 0-100 % sont ramenés aux bornes`);
    }
  }
  egal(
    [...REDUCTIONS_CLASSEES.lues].sort((x, y) => x - y),
    ATTENDUS.map((a) => a.id).sort((x, y) => x - y),
    'la table ne porte aucune entrée sans son test, et inversement',
  );

  titre('Réductions subies · table — ce qu’une fiche porte et que le calcul ne lit pas est dit, avec sa raison');
  const raisonDe = (skillCom2usId: number): RaisonHorsCalcul | undefined =>
    reductionsDuMonstre(porteurDe(skillCom2usId).detail).horsCalcul.find((h) => h.skillCom2usId === skillCom2usId)?.raison;
  egal(raisonDe(10812), 'courbe', 'Brawler’s Will (Trevor) : « selon ses PV perdus », sans échelle écrite');
  egal(raisonDe(18613), undefined, 'Full of Spirit (Byungchul) : lu, plus rien hors calcul');
  egal(raisonDe(6614), 'allies', 'Knighthood (Darion) : protège ses alliés, pas lui');
  egal(raisonDe(6664), 'allies', 'Knighthood (Darion, second éveil) : sa réduction protège ses alliés, pas lui');
  egal(raisonDe(25311), 'allies', 'Skyborne Knight (Kiel) : relevé dans le texte, la donnée ne porte pas l’effet');
  egal(raisonDe(12015), undefined, 'Almighty Strength (Mi Ying) : lu, plus rien hors calcul');
  egal(raisonDe(23315), 'etat', 'Limit Drive (Elise) : selon les effets nocifs qu’elle porte');
  egal(raisonDe(2313), undefined, 'Blessing (Ermeda) : lu, plus rien hors calcul');
  egal(raisonDe(10012), 'coupMortel', 'Elemental King (Theomars) : Endurer sur un coup mortel');
  egal(raisonDe(2414), undefined, 'Protection of Light (Groggo) : un plafond, lu comme une protection');
  egal(raisonDe(9811), 'autre', 'Trained Skin (Talc) : la moitié sous un seuil de dégâts, pas un pourcentage des dégâts');
  egal(raisonDe(7415), 'allies', 'Control (Dias) : pour lui, sa part pour les alliés reste hors calcul, sa part face à la Lumière est lue');
  egal(raisonDe(6661), 'etat', 'Strong Will (Allen, second éveil) : l’attaquant provoqué reste hors calcul, le seuil de PV est lu');
  for (const h of HORS_CALCUL_DU_TEXTE) {
    const { detail, competence } = porteurDe(h.id);
    ok(h.texte.test(competence.description ?? ''), `${h.qui} : le texte du jeu dit toujours « ${h.texte.source.replace(/\\/g, '')} »`);
    egal(
      reductionsDuMonstre(detail).horsCalcul.filter((r) => r.skillCom2usId === h.id).map((r) => r.raison),
      [h.raison],
      `${h.qui} : hors calcul, « ${h.raison} »`,
    );
    ok(!competence.effets.some((e) => e.nom === 'Decrease Damage'), `${h.qui} : la donnée ne le marque pas, seul le texte le dit`);
  }
  egal(reductionsDuMonstre(fiche(LUSHEN)), { passifs: [], protections: [], hausses: [], horsCalcul: [] }, 'Lushen : aucune réduction');
  egal(reductionsDuMonstre(null), { passifs: [], protections: [], hausses: [], horsCalcul: [] }, 'sans fiche : aucune réduction');

  titre('Réductions subies · table — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : un passif qui augmente les dégâts reçus par son porteur est compté');
  egal(
    reductionsDuMonstre(porteurDe(6664).detail).hausses,
    [{ skillCom2usId: 6664, nom: 'Knighthood', pct: 15 }],
    'Knighthood (Darion, second éveil) : « increases the damage you receive by 15% »',
  );
  ok(/increases the damage you receive by 15%/i.test(porteurDe(6664).competence.description ?? ''), '… le texte du jeu le dit en ces mots');
  egal(reductionsDuMonstre(porteurDe(6614).detail).hausses, [], 'Knighthood (Darion, éveil simple) : rien de tel');
  egal(reductionsDuMonstre(fiche(XING_ZHE)).hausses, [], 'Xing Zhe : rien de tel');
  egal(
    reductionsDuMonstre(porteurDe(11112).detail),
    { passifs: [], protections: [], hausses: [{ skillCom2usId: 11112, nom: 'Burning Body', pct: 30 }], horsCalcul: [] },
    'Burning Body (Sonora) — HYPOTHÈSE, la règle donnée ne nomme que Darion : ses +30 % sont comptés de même, et rien d’autre sur sa fiche',
  );
  ok(/Receives 30% more damage but returns 30% of the incoming damage back to the attacker/.test(porteurDe(11112).competence.description ?? ''), '… le texte du jeu le dit en ces mots');
  egal([...REDUCTIONS_CLASSEES.hausses], [6664, 11112], 'la table ne porte aucune entrée sans son test, et inversement');
  egal(
    [
      porteurDe(7913).competence.nom,
      reductionsDuMonstre(fiche(XING_ZHE)).passifs[0]?.nom,
      reductionsDuMonstre(porteurDe(4812).detail).protections[0]?.nom,
      reductionsDuMonstre(porteurDe(6664).detail).horsCalcul[0]?.nom,
    ],
    ['Stone Monkey (Passive)', 'Stone Monkey', 'Narrow Escape', 'Knighthood'],
    'un passif se nomme comme dans le jeu, sans le suffixe « (Passive) » de la donnée',
  );
  const inconnue: DetailMonstre = {
    ...fiche(LUSHEN),
    competences: [{ ...porteurDe(7913).competence, com2usId: 999999 }],
  };
  egal(
    reductionsDuMonstre(inconnue).horsCalcul.map((h) => [h.skillCom2usId, h.raison]),
    [[999999, 'nonClasse']],
    'une compétence « Decrease Damage » que personne n’a classée est signalée, jamais ignorée',
  );

  titre('Réductions subies · table — de plusieurs passifs, seul le plus fort compte');
  const xingZhe = reductionsDuMonstre(fiche(XING_ZHE)).passifs;
  const kuhn = reductionsDuMonstre(porteurDe(2411).detail).passifs;
  const byungchul = reductionsDuMonstre(porteurDe(18613).detail).passifs;
  const retenu = (passifs: typeof xingZhe, pvRestantsPct: number) => {
    const r = passifDeReductionRetenu(passifs, { elementAttaquant: 'fire', pvRestantsPct });
    return r && [r.passif.skillCom2usId, r.pct];
  };
  const tous = [...xingZhe, ...kuhn];
  egal(retenu(tous, 100), [7913, 35], 'à pleins PV : Stone Monkey (35 %), Barrier inactif');
  egal(retenu(tous, 40), [2411, 40], 'à 40 % de PV : Barrier (40 %) l’emporte');
  egal(retenu(kuhn, 100), null, 'aucun passif actif : rien');
  egal(retenu([...byungchul, ...kuhn], 100), [18613, 30], 'Full of Spirit à pleins PV : 30 %, Barrier inactif');
  egal(retenu([...kuhn, ...byungchul], 40), [2411, 40], 'à 40 % de PV : Barrier (40 %) passe devant Full of Spirit (12 %), quel que soit l’ordre');
  egal(retenu(byungchul, 40), [18613, 12], 'Full of Spirit seul à 40 % de PV : 12 %');
  egal(retenu(byungchul, 0), null, 'Full of Spirit à 0 PV : rien à retenir');

  titre('Réductions subies · table — les règles qui suivent les PV du porteur se jugent avant chaque coup');
  const suit = (id: number) => regleSuitLesPv(reductionsDuMonstre(porteurDe(id).detail).passifs.find((p) => p.skillCom2usId === id)!.regle);
  egal([suit(18613), suit(2411), suit(6661)], [true, true, true], 'Full of Spirit, Barrier et Strong Will suivent les PV');
  egal([suit(7913), suit(7415), suit(12015)], [false, false, false], 'Stone Monkey, Control et Almighty Strength non');
}

// Les passifs de protection, écrits ici une seconde fois avec les mots du jeu.
const PROTECTIONS_ATTENDUES: { id: number; qui: string; texte: RegExp; protection: ProtectionDuPorteur; note?: string }[] = [
  { id: 2414, qui: 'Protection of Light (Groggo)', texte: /The inflicted damage of one attack won't exceed 20% of the MAX HP/, protection: { genre: 'plafondParCoup', pctPvMax: 20 } },
  { id: 7812, qui: 'Noble Blood (Laika)', texte: /the inflicted damage of one attack won't exceed 24% of the MAX HP/, protection: { genre: 'plafondParCoup', pctPvMax: 24 } },
  {
    id: 4812, qui: 'Narrow Escape (Garo)', texte: /Offsets a single fatal damage .* This effect is activated only once between your turns/, protection: { genre: 'coupMortelAnnule' },
    note: 'RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : le coup qui devait le tuer est annulé, un coup suivant peut le tuer',
  },
  {
    id: 6011, qui: 'First Aid (Camilla)', texte: /When hit by a Critical Hit, decreases the damage taken by half/, protection: { genre: 'critiqueReduit', facteur: 0.5 },
    note: 'CITÉ de swcalc, non mesuré : une réduction multiplicative',
  },
  {
    id: 15014, qui: 'Banging Head Against A Brick Wall (Kinki)', texte: /Critical Hits won.t occur when being attacked or attacking the enemy/,
    protection: { genre: 'critiqueInterdit', quand: 'toujours' },
  },
  {
    id: 19011, qui: 'Lady of Space and Time (Ciri)', texte: /Critical Hits won't occur when you're attacked by the enemy with a slower Attack Speed than you/,
    protection: { genre: 'critiqueInterdit', quand: 'attaquantPlusLent' },
    note: 'HYPOTHÈSE, jamais mesurée : les vitesses comparées sont celles du combat',
  },
  {
    id: 19411, qui: 'Speed Difference (Rigna)', texte: /Critical Hits won't occur when you're attacked by the enemy with a slower Attack Speed than you/,
    protection: { genre: 'critiqueInterdit', quand: 'attaquantPlusLent' },
    note: 'HYPOTHÈSE, jamais mesurée : les vitesses comparées sont celles du combat',
  },
];

export function testReductionsProtections() {
  titre('Réductions subies · protections — plafond par coup, coup mortel annulé, coup critique réduit ou interdit : chaque passif avec les mots du jeu');
  for (const a of PROTECTIONS_ATTENDUES) {
    const { detail, competence } = porteurDe(a.id);
    ok(a.texte.test(competence.description ?? ''), `${a.qui} : le texte du jeu dit toujours « ${a.texte.source.replace(/\\/g, '')} »`);
    const lues = reductionsDuMonstre(detail);
    egal(
      lues.protections.find((p) => p.skillCom2usId === a.id)?.protection,
      a.protection,
      `${a.qui}${a.note ? ` — ${a.note}` : ''} : ${JSON.stringify(a.protection)}`,
    );
    ok(
      !lues.passifs.some((p) => p.skillCom2usId === a.id) && !lues.horsCalcul.some((h) => h.skillCom2usId === a.id),
      `${a.qui} : ni parmi les réductions en %, ni hors calcul`,
    );
  }
  egal(
    [...REDUCTIONS_CLASSEES.protections].sort((x, y) => x - y),
    PROTECTIONS_ATTENDUES.map((a) => a.id).sort((x, y) => x - y),
    'la table ne porte aucune protection sans son test, et inversement',
  );
  // Seul Garo : les autres survies à un coup mortel restent hors calcul tant que leur règle n'est pas donnée.
  const raisonDe = (skillCom2usId: number) =>
    reductionsDuMonstre(porteurDe(skillCom2usId).detail).horsCalcul.find((h) => h.skillCom2usId === skillCom2usId)?.raison;
  egal([raisonDe(10012), raisonDe(1563), raisonDe(25013)], ['coupMortel', 'coupMortel', 'coupMortel'], 'Theomars, Gamir et Fern : leur survie à un coup mortel reste hors calcul');

  titre('Réductions subies · protections — le coup critique interdit : toujours, ou d’un attaquant plus lent au combat');
  const protectionsDe = (skillCom2usId: number) => reductionsDuMonstre(porteurDe(skillCom2usId).detail).protections;
  const interdit = (skillCom2usId: number, vitAttaquant?: number, vitDefenseur?: number) =>
    critiqueInterditPar(
      protectionsDe(skillCom2usId),
      vitAttaquant === undefined || vitDefenseur === undefined ? {} : { statsAuCombat: statsComparees('spd', vitAttaquant, vitDefenseur) },
    )?.skillCom2usId ?? null;
  egal(
    [interdit(15014), interdit(15014, 300, 100), interdit(15014, 100, 300)],
    [15014, 15014, 15014],
    'Kinki : aucun coup critique reçu, quelles que soient les vitesses',
  );
  for (const [id, qui] of [[19011, 'Ciri'], [19411, 'Rigna']] as const) {
    egal(
      [interdit(id, 199, 200), interdit(id, 200, 200), interdit(id, 201, 200)],
      [id, null, null],
      `${qui} — HYPOTHÈSE sur les vitesses comparées (celles du combat) : interdit face à un attaquant plus lent, pas à égalité ni face à un plus rapide`,
    );
    egal(interdit(id), null, `${qui} : rien sans les stats au combat des deux monstres`);
    egal(
      critiqueInterditPar(protectionsDe(id), { statsAuCombat: { attaquant: { atk: 1, def: 1, spd: 200 }, defenseur: { atk: 9000, def: 9000, spd: 200 } } }),
      null,
      `${qui} : une ATQ ou une DEF plus basse ne compte pas`,
    );
  }
  egal(critiqueInterditPar(protectionsDe(6011), { statsAuCombat: statsComparees('spd', 1, 500) }), null, 'Camilla : son coup critique est réduit, pas interdit');
  egal(critiqueInterditPar([], {}), null, 'sans protection : rien');
}

// Ce qu'un allié pose sur le défenseur, écrit ici une seconde fois avec les mots du jeu.
type PourAllies = { id: number; qui: string; texte: RegExp; pct: number; nonCumul: RegExp } & (
  | { quand: 'toujours' }
  | { quand: 'element'; face: ElementKey[]; pasFace: ElementKey[] }
);
const NON_CUMUL_ANCIEN = /This effect doesn't accumulate with other damage reduction effect skills/;
const NON_CUMUL_RECENT = /This does not accumulate with other damage reduction effects/;
const POUR_ALLIES_ATTENDUS: PourAllies[] = [
  {
    id: 1714, qui: 'Resist Element (Priz)', texte: /Decreases the inflicted damage on the ally from Water, Fire, and Wind attributes by 25%/, pct: 25, nonCumul: NON_CUMUL_ANCIEN,
    quand: 'element', face: ['water', 'fire', 'wind'], pasFace: ['light', 'dark'],
  },
  { id: 6614, qui: 'Knighthood (Darion)', texte: /Decreases the damage that other allies receive by 20%/, pct: 20, nonCumul: NON_CUMUL_ANCIEN, quand: 'toujours' },
  { id: 6664, qui: 'Knighthood (Darion, second éveil)', texte: /Decreases the damage that other allies receive by 30%, but increases the damage you receive by 15%/, pct: 30, nonCumul: NON_CUMUL_ANCIEN, quand: 'toujours' },
  { id: 7415, qui: 'Control (Dias)', texte: /reduces the damage that other allies receive by 15%/, pct: 15, nonCumul: NON_CUMUL_ANCIEN, quand: 'toujours' },
  { id: 24811, qui: 'Himmel the Hero (Himmel)', texte: /Decreases the damage that other allies receive by 20%/, pct: 20, nonCumul: NON_CUMUL_RECENT, quand: 'toujours' },
  { id: 25311, qui: 'Skyborne Knight (Kiel)', texte: /Decreases the damage that other allies receive by 20%/, pct: 20, nonCumul: NON_CUMUL_RECENT, quand: 'toujours' },
  { id: 25014, qui: 'Ally Cover (Fern)', texte: /decreases the damage other allies receive by 10%/, pct: 10, nonCumul: NON_CUMUL_RECENT, quand: 'toujours' },
  { id: 25514, qui: 'Safety Protocol (Ruhe)', texte: /decreases the damage other allies receive by 10%/, pct: 10, nonCumul: NON_CUMUL_RECENT, quand: 'toujours' },
];

export function testReductionsPourAllies() {
  titre('Réductions subies · alliés — ce que le passif d’un allié retire aux dégâts du défenseur, avec les mots du jeu');
  const obtenables = new Set(
    (JSON.parse(readFileSync(resolve(racine, 'public/data/monsters.json'), 'utf8')).monsters as { com2usId: number; obtainable: boolean }[])
      .filter((m) => m.obtainable)
      .map((m) => m.com2usId),
  );
  // Les monstres obtenables qui portent chaque compétence, lus dans le corpus.
  const porteurs = new Map<number, number[]>();
  for (const { com2usId, detail } of fiches()) {
    if (!obtenables.has(com2usId)) continue;
    for (const c of detail.competences) if (c.com2usId != null) porteurs.set(c.com2usId, [...(porteurs.get(c.com2usId) ?? []), com2usId]);
  }
  const retire = (regle: RegleDeReduction, elementAttaquant: ElementKey | null) => reductionDeLaRegle(regle, { elementAttaquant, pvRestantsPct: 100 });
  for (const a of POUR_ALLIES_ATTENDUS) {
    const { competence } = porteurDe(a.id);
    ok(a.texte.test(competence.description ?? ''), `${a.qui} : le texte du jeu dit toujours « ${a.texte.source.replace(/\\/g, '')} »`);
    ok(a.nonCumul.test(competence.description ?? ''), `${a.qui} : le jeu dit qu’elle ne se cumule pas avec les autres réductions`);
    const monstres = porteurs.get(a.id) ?? [];
    ok(monstres.length > 0, `${a.qui} : ${monstres.length} monstre(s) obtenable(s) la portent (${monstres.join(', ')})`);
    for (const monstre of monstres) {
      const posee = reductionPourSesAllies(monstre);
      egal([posee?.skillCom2usId, posee?.regle.pct], [a.id, a.pct], `${a.qui}, monstre ${monstre} : −${a.pct} % pour ses alliés`);
      if (!posee) continue;
      if (a.quand === 'toujours') {
        egal([retire(posee.regle, null), retire(posee.regle, 'dark')], [a.pct, a.pct], `${a.qui}, monstre ${monstre} : quel que soit l’attaquant`);
      } else {
        egal(a.face.map((e) => retire(posee.regle, e)), a.face.map(() => a.pct), `${a.qui}, monstre ${monstre} : face à un attaquant ${a.face.join(', ')}`);
        egal(a.pasFace.map((e) => retire(posee.regle, e)), a.pasFace.map(() => 0), `${a.qui}, monstre ${monstre} : rien face à un attaquant ${a.pasFace.join(', ')}`);
      }
    }
  }
  egal(
    [...REDUCTIONS_CLASSEES.pourAllies].sort((x, y) => x - y),
    POUR_ALLIES_ATTENDUS.map((a) => a.id).sort((x, y) => x - y),
    'la table ne porte aucune réduction pour alliés sans son test, et inversement',
  );
  egal(
    [...REDUCTIONS_CLASSEES.porteursPourAllies].sort((x, y) => x - y),
    POUR_ALLIES_ATTENDUS.flatMap((a) => porteurs.get(a.id) ?? []).sort((x, y) => x - y),
    'la liste des monstres porteurs est celle du corpus : tous les obtenables qui portent un de ces passifs, et eux seuls',
  );

  titre('Réductions subies · alliés — qui ne pose rien');
  egal(reductionPourSesAllies(null), null, 'aucun monstre : rien');
  egal(reductionPourSesAllies(LUSHEN), null, 'Lushen : rien');
  egal(reductionPourSesAllies(XING_ZHE), null, 'Xing Zhe : son passif ne protège que lui');
  egal(
    (porteurs.get(2313) ?? []).map((monstre) => reductionPourSesAllies(monstre)),
    (porteurs.get(2313) ?? []).map(() => null),
    'Blessing (Ermeda) — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : pour elle seule, elle ne pose rien sur ses alliés',
  );
  ok((porteurs.get(2313) ?? []).length > 0, 'précondition : un monstre obtenable porte Blessing');
  egal(
    (porteurs.get(12312) ?? []).map((monstre) => reductionPourSesAllies(monstre)),
    (porteurs.get(12312) ?? []).map(() => null),
    'Eternal Flame (Helena) — CHOIX PAR DÉFAUT ACCEPTÉ PAR L’UTILISATEUR, jamais mesuré : pour elle seule, elle ne pose rien sur ses alliés',
  );
  ok((porteurs.get(12312) ?? []).length > 0, 'précondition : un monstre obtenable porte Eternal Flame');
  // Les passifs pour alliés qui dépendent d'un état du combat restent hors calcul.
  for (const [id, qui] of [[9414, 'Heavenly Protection (Nigong)'], [18614, 'Triumph Over Evil (Euldong)'], [21711, 'Aegis Shell (Gideon)']] as const) {
    egal(
      (porteurs.get(id) ?? []).map((monstre) => reductionPourSesAllies(monstre)),
      (porteurs.get(id) ?? []).map(() => null),
      `${qui} : dépend d’un état du combat, son porteur n’est pas un allié proposé`,
    );
  }
}

export function testReductionsCorpus() {
  titre('Réductions subies · corpus — toute compétence « Decrease Damage » de la donnée a été lue et classée');
  const marquees = new Map<number, string>();
  const presentes = new Set<number>();
  for (const { detail } of fiches()) {
    for (const c of detail.competences) {
      if (c.com2usId == null) continue;
      presentes.add(c.com2usId);
      if (c.effets.some((e) => e.nom === 'Decrease Damage')) marquees.set(c.com2usId, c.nom);
    }
  }
  const lues = new Set(REDUCTIONS_CLASSEES.lues);
  const protections = new Set(REDUCTIONS_CLASSEES.protections);
  const horsCalcul = new Set(REDUCTIONS_CLASSEES.horsCalcul);
  egal(marquees.size, 80, 'la donnée marque 80 compétences');
  egal(
    [...marquees].filter(([id]) => !lues.has(id) && !protections.has(id) && !horsCalcul.has(id)).map(([id, nom]) => `${id} ${nom}`),
    [],
    'aucune n’est restée sans classement',
  );
  egal(
    [...lues].filter((id) => horsCalcul.has(id) || protections.has(id)).concat([...protections].filter((id) => horsCalcul.has(id))),
    [],
    'aucune n’est dans deux des trois tables du porteur (lue, protection, hors calcul)',
  );
  egal(
    [...lues, ...protections, ...horsCalcul, ...REDUCTIONS_CLASSEES.pourAllies].filter((id) => !presentes.has(id)),
    [],
    'aucune entrée ne désigne une compétence absente du corpus',
  );
  // Pour son porteur, une réduction pour alliés est dite « hors calcul », ou
  // lue avec ce reste (Dias) : elle n'est jamais passée sous silence.
  const signalees = new Set([...horsCalcul, ...[...lues].filter((id) => reductionsDuMonstre(porteurDe(id).detail).horsCalcul.some((h) => h.skillCom2usId === id))]);
  egal(REDUCTIONS_CLASSEES.pourAllies.filter((id) => !signalees.has(id)), [], 'toute réduction pour alliés est signalée sur la fiche de son porteur');
  const nonClasses: string[] = [];
  for (const { com2usId, detail } of fiches()) {
    for (const h of reductionsDuMonstre(detail).horsCalcul) if (h.raison === 'nonClasse') nonClasses.push(`${com2usId} ${h.nom}`);
  }
  egal(nonClasses, [], 'aucune fiche ne ressort « non classée »');
}

// Ce qui, dans le TEXTE d'un passif, parle de dégâts reçus, de survie, de
// bouclier, de coup critique reçu ou d'une hausse de DEF ou de PV max.
// ⚠️ Un filet, pas une règle : il désigne ce qu'il faut LIRE, jamais comment
// le classer. Il est large exprès (il prend aussi des passifs offensifs) : la
// donnée ne marque « Decrease Damage » ni Helena, ni Sonora, ni Kinki, ni
// Ciri, ni Miho, que seul leur texte signale.
const MOTIF_DEFENSIF = new RegExp(
  [
    'damage (you |that you )?(receive|taken|take|dealt (by|to you)|inflicted (on|to) you)',
    'incoming damage|inflicted damage|damage received|receiv\\w+ .{0,20}damage',
    'critical hits? won|when .{0,30}attacked|fatal damage|invincib|endure|shield',
    'damage .{0,40}(is|are|will be) (reduced|decreased|nullified|halved)',
    '(reduces|decreases|increases|nullif\\w+|offsets?|absorbs?) .{0,40}damage',
    'won.t exceed|HP won.t|won.t (die|get defeated)|instead of dying|not die',
    '(increases?|increased|balances?) .{0,60}(defense|max hp)',
    '(defense|max hp) .{0,40}(increases?|is increased|will be increased|will equal)',
  ].join('|'),
  'i',
);

/**
 * Pourquoi un passif que le filet désigne n'entre dans aucune table du
 * calcul, une fois lu :
 *
 * - `offensif` : il parle des dégâts que son porteur INFLIGE (ou de sa
 *   vitesse, de son soin, de la mort d'un ennemi) ;
 * - `riposte` : ce qu'il fait quand il est attaqué ne change pas les dégâts
 *   reçus (contre-attaque, dégâts renvoyés, effet posé sur l'attaquant, jauge
 *   d'attaque) ;
 * - `resurrection` : il revient après sa mort : le verdict « tue » reste vrai ;
 * - `chance` : il change la CHANCE d'un coup critique ou d'un coup faible
 *   (Glancing), ou l'avantage d'attribut : le calculateur montre le coup
 *   normal et le coup critique, pas leurs chances ;
 * - `allies` : il ne protège que ses alliés (bouclier, invincibilité, mort
 *   évitée), jamais lui ;
 * - `buff` : il pose ou amplifie un buff que l'écran sait régler (le buff de
 *   DEF du défenseur) ;
 * - `autre` : des dégâts hors d'un coup (dégâts continus).
 */
type Ecart = 'offensif' | 'riposte' | 'resurrection' | 'chance' | 'allies' | 'buff' | 'autre';

const LUS_ET_ECARTES: Record<number, Ecart> = {
  1215: 'offensif', // Massacre (Garok)
  1414: 'riposte', // Silent Rage (Arkajan)
  1861: 'resurrection', // Spirit's Will (Dagora)
  2415: 'riposte', // Reflection of Pain (Maggi)
  2614: 'allies', // Absolute Defense (Icasha)
  4711: 'resurrection', // Revival Magic (Sian)
  4715: 'riposte', // Shadow Revenge (Liebli)
  5411: 'offensif', // Slaughter (Huga)
  5412: 'offensif', // Marauder (Geoffrey)
  5615: 'riposte', // Contaminated Blood (Jultan)
  5663: 'offensif', // Disdain (Shakan)
  5665: 'riposte', // Contaminated Blood (Jultan, second éveil)
  5715: 'chance', // Elaborate Plan (Guillaume)
  6014: 'chance', // God's Shield (Akroma)
  6115: 'riposte', // Eye For An Eye (Miho, éveil simple)
  6163: 'offensif', // Tiger's Appearance (Naomi)
  6262: 'autre', // Living Hell (Sath)
  6658: 'offensif', // Slash Waves (Roid)
  6663: 'offensif', // Slash Wind (Roid)
  7711: 'riposte', // Glacier Armor (Nickel)
  7764: 'offensif', // Ruins (Silver)
  8712: 'chance', // Brutal Skin (Igmanodon)
  8713: 'riposte', // Bone Scale (Velfinodon)
  8714: 'offensif', // Detect Weakspot (Glinodon)
  8814: 'offensif', // Small Grudge (Gemini)
  9214: 'allies', // Secretive Guard (Hwadam)
  11113: 'riposte', // Poisoned Body (Namib)
  11513: 'allies', // The Shadow of the Moon (Windy)
  11661: 'riposte', // Twisted Senses (Tractor)
  11814: 'allies', // Buddy (Dova)
  12311: 'buff', // Protection Wings (Amelia)
  12313: 'riposte', // Messenger of the Wind (Diana)
  12314: 'chance', // Dazzling Flesh (Eleanor)
  12315: 'riposte', // Other Side of the Moon (Alexandra)
  12612: 'offensif', // Precision (Shaina)
  12936: 'riposte', // Druid's Wit (Abellio)
  12939: 'riposte', // Druid's Agility (Valantis)
  13012: 'resurrection', // Return of Fighter (Vidurr)
  13318: 'offensif', // Coy Revenge (Christina)
  13414: 'offensif', // Red Battlefield (Lucifer)
  13513: 'riposte', // Statue of Pain (Malite)
  13614: 'offensif', // Wild Chase (Narsha)
  13912: 'chance', // Martial Art's Instinct (Ryu)
  14211: 'offensif', // Anatman (Dhalsim)
  14412: 'chance', // Attack is the Best Form of Defense (Douglas)
  14711: 'offensif', // Strategic Advantage (Poison Master)
  14726: 'offensif', // Strategic Advantage (Kyle)
  14913: 'offensif', // Comeuppance (Giou)
  15013: 'offensif', // Calculated Sacrifice (Fuuki)
  15311: 'resurrection', // Revival Sequence (ROBO-R40)
  15412: 'riposte', // Ancestor's Wisdom (Totemist)
  15432: 'riposte', // Ancestor's Wisdom (Nora)
  15612: 'buff', // Blacksmith's Technique (Miriam)
  15613: 'riposte', // Customization (Celine)
  15615: 'buff', // Blacksmith's Discernment (Deborah)
  15808: 'offensif', // Foresight Dream (Nebelung)
  15809: 'offensif', // Foresight Dream (Siamese)
  15913: 'chance', // Evasion (Sonia)
  16211: 'allies', // Parrying (Hollyberry Cookie)
  16214: 'buff', // Burning Passion (Hollyberry Cookie)
  16311: 'offensif', // Cold Brew (Espresso Cookie)
  16313: 'buff', // Caffeine (Espresso Cookie)
  16711: 'allies', // Fat Macaron (Manon)
  16714: 'buff', // King of Desserts (Audrey)
  16811: 'offensif', // Iced Tea (Rosemary)
  16813: 'buff', // Mind and Body Rest (Chamomile)
  17512: 'offensif', // Idunn's Heart (Eivor)
  18012: 'offensif', // Innate Physical (Solveig)
  18115: 'offensif', // Overcharge (Indra)
  18135: 'offensif', // Overcharge (Devaraja)
  18315: 'riposte', // God of Wrath (Vritra)
  18612: 'offensif', // Fire Bead (Moogwang)
  19813: 'offensif', // Self Repair (Eliza)
  20011: 'buff', // Six Eyes (Satoru Gojo)
  20412: 'offensif', // Path of the Brave Warrior (Deragron)
  20414: 'buff', // Dragon Scales (Fridrion)
  20611: 'buff', // Honored One (Werner)
  21113: 'riposte', // Eternal Revenge (Gronn)
  21612: 'offensif', // Protective Power (Zenitsu Agatsuma)
  21615: 'offensif', // Hidden Sense of Justice (Zenitsu Agatsuma)
  21714: 'riposte', // Guardian's Duty (Hyllus)
  22212: 'offensif', // Retributive Power (Qilin Slasher)
  22215: 'offensif', // Lethal Intent (Qilin Slasher)
  22514: 'chance', // Punch Parry (Hwoarang)
  22611: 'chance', // Strongest in the Universe! (Paul Phoenix)
  23014: 'chance', // Backsteps (Taebaek)
  23111: 'chance', // Fighter's Intuition (Duke)
  23411: 'riposte', // Spear of Vengeance (Rhoetus)
  23413: 'offensif', // Spear of Tenacity (Pholus)
  23711: 'riposte', // Maia's Authority (Gandalf)
  23713: 'chance', // The Wisest (Gandalf)
  24211: 'riposte', // World Tree Roots (Old Wood)
  24213: 'chance', // World Tree Wisdom (Old Wood)
  24712: 'offensif', // Transmission (Dr. Matteo)
  25113: 'offensif', // One Step Ahead (Stark)
  25211: 'offensif', // Sharp Intuition (Übel)
  25613: 'offensif', // Unwavering Axe (Robust)
  25711: 'offensif', // Giant Killer (Irren)
  10114000: 'resurrection', // Magic Power Explosion (Homunculus d'attaque, Eau)
  10124000: 'resurrection', // Magic Power Explosion (Homunculus d'attaque, Feu)
  10134000: 'resurrection', // Magic Power Explosion (Homunculus d'attaque, Vent)
  10244000: 'resurrection', // Magic Power Explosion II (Homunculus de soutien, Lumière)
  10254000: 'resurrection', // Magic Power Explosion II (Homunculus de soutien, Ténèbres)
};

export function testReductionsCorpusDuTexte() {
  titre('Réductions subies · corpus du texte — tout passif d’un monstre obtenable que le filet désigne a été lu : classé, lu par les stats de combat, ou écarté avec sa raison');
  const obtenables = new Set(
    (JSON.parse(readFileSync(resolve(racine, 'public/data/monsters.json'), 'utf8')).monsters as { com2usId: number; obtainable: boolean }[])
      .filter((m) => m.obtainable)
      .map((m) => m.com2usId),
  );
  const passifs = new Set<number>();
  const designes = new Map<number, string>();
  for (const { com2usId, detail } of fiches()) {
    if (!obtenables.has(com2usId)) continue;
    for (const c of detail.competences) {
      if (!c.passif || c.com2usId == null) continue;
      passifs.add(c.com2usId);
      if (MOTIF_DEFENSIF.test(c.description ?? '')) designes.set(c.com2usId, c.nom);
    }
  }
  const classes = new Set([
    ...REDUCTIONS_CLASSEES.lues,
    ...REDUCTIONS_CLASSEES.protections,
    ...REDUCTIONS_CLASSEES.hausses,
    ...REDUCTIONS_CLASSEES.horsCalcul,
    ...REDUCTIONS_CLASSEES.pourAllies,
    // Ce que le passif d'un ATTAQUANT fait de la survie et des passifs du défenseur.
    ...Object.keys(PASSE_LA_SURVIE_CLASSES).map(Number),
    ...Object.keys(VERROUILLE_LES_PASSIFS_CLASSES).map(Number),
  ]);
  const statsLues = new Set(idsStatsCombatConnus());
  const ecartes = Object.keys(LUS_ET_ECARTES).map(Number);
  ok(designes.size > 200, `le filet désigne ${designes.size} passifs sur ${passifs.size}`);
  egal(
    [...designes].filter(([id]) => !classes.has(id) && !statsLues.has(id) && !(id in LUS_ET_ECARTES)).map(([id, nom]) => `${id} ${nom}`),
    [],
    'aucun n’est resté sans lecture',
  );
  egal(ecartes.filter((id) => !designes.has(id)), [], 'aucun passif écarté ici n’a quitté le corpus, ni cessé d’être désigné');
  egal(ecartes.filter((id) => classes.has(id)), [], 'aucun passif n’est à la fois écarté ici et classé dans une table du calcul');
  // Ce que seul le texte signale : le filet doit le désigner, sans quoi il ne garde rien.
  const duTexte = [12312, 11112, 15014, 19011, 19411, ...HORS_CALCUL_DU_TEXTE.map((h) => h.id)].filter((id) => passifs.has(id));
  ok(duTexte.length >= 30, `précondition : ${duTexte.length} passifs classés ne sont signalés que par leur texte`);
  egal(duTexte.filter((id) => !designes.has(id)), [], 'le filet désigne chacun des passifs que seul le texte signale (Helena, Sonora, Kinki, Ciri, Miho et la suite)');
}

export function testReductionsLignesArtefact() {
  titre('Réductions subies · artéfacts — 305-309 selon l’élément de l’attaquant, 214 pour les Dgts CRIT reçus');
  const ELEMENTS: [number, ElementKey, string][] = [
    [305, 'fire', 'Fire'], [306, 'water', 'Water'], [307, 'wind', 'Wind'], [308, 'light', 'Light'], [309, 'dark', 'Dark'],
  ];
  const artefact = (subs: [number, number][]): ArtifactDetail => ({
    id: 1, kind: 'element', element: 'wind', level: 15, rarity: 5, main: { code: 100, value: 0 }, subs: subs.map(([code, value]) => ({ code, value })),
  });
  for (const [code, element, nom] of ELEMENTS) {
    egal(en.jeu.sousProprietes[code](6), `Damage Received from ${nom} -6%`, `${code} : le jeu l’appelle « Damage Received from ${nom} »`);
    egal(lignesDefensives([artefact([[code, 6]])], element), { reductionPct: 6, critRecuPct: 0 }, `${code} : compte face à un attaquant ${element}`);
    const autre = ELEMENTS.find(([, e]) => e !== element)![1];
    egal(lignesDefensives([artefact([[code, 6]])], autre), { reductionPct: 0, critRecuPct: 0 }, `${code} : ne compte pas face à un attaquant ${autre}`);
  }
  egal(en.jeu.sousProprietes[214](4), 'CRIT DMG Received -4%', '214 : le jeu l’appelle « CRIT DMG Received »');
  egal(
    lignesDefensives([artefact([[307, 6], [214, 4], [300, 5]]), artefact([[307, 5], [214, 3], [305, 6]])], 'wind'),
    { reductionPct: 11, critRecuPct: 7 },
    'deux artéfacts : leurs lignes se cumulent, celles des autres éléments et des dégâts infligés sont ignorées',
  );
  egal(lignesDefensives([artefact([[307, 6], [214, 4]])], null), { reductionPct: 0, critRecuPct: 4 }, 'sans élément d’attaquant : aucune ligne de dégâts reçus, 214 reste');
  egal(lignesDefensives([], 'wind'), { reductionPct: 0, critRecuPct: 0 }, 'aucun artéfact : rien');
  egal([...CODES_LIGNES_DEFENSIVES].sort((a, b) => a - b), [214, 305, 306, 307, 308, 309], 'les codes proposés à la saisie du défenseur');
}

// Ténacité selon la DEF (type 5) : −1 % de dégâts reçus par tranche.
const TENACITE_SELON_DEF = 5;
const CRANE_2A = 20833;
const STRANGE_REVERSIBLE_REACTION = 11663;

export function testReductionsAffrontement() {
  titre('Réductions subies · calculateur — Lushen sur Xing Zhe : Stone Monkey compte d’office');
  egal(
    [RELIC_UNIQUE[TENACITE_SELON_DEF].groupe, RELIC_UNIQUE[TENACITE_SELON_DEF].stat.court],
    ['tenacite', 'DEF'],
    'le type 5 est Ténacité, comptée sur la DEF',
  );
  const attaquant = combattantDeLaSaisie(BASE_LUSHEN, 'wind', { bonus: { atk: 1700, spd: 60, cr: 70, cd: 120 } });
  const nu = combattantDeLaSaisie(BASE_XING_ZHE, 'wind', { bonus: { hp: 9000, def: 500 } });
  const reglageAttaquant: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, atkBuff: true };
  const contexte = contexteDegatsSansArtefacts(modificateursDuMonstre(fiche(LUSHEN)), sortDe(LUSHEN, FLYING_CARDS), reglageAttaquant, 'wind');
  const passifs = reductionsDuMonstre(fiche(XING_ZHE)).passifs;
  const etat = (extra: Partial<EtatDuDefenseur> = {}): EtatDuDefenseur => ({ reglage: DEFAULT_DAMAGE_SETUP, pvRestantsPct: 100, ...extra });

  const sansPassif = calculerAffrontement(attaquant, contexte, nu, etat());
  egal(
    [sansPassif.oppose.reductionPct, sansPassif.oppose.critRecuPct, sansPassif.oppose.passif],
    [0, 0, null],
    'sans ses passifs : le défenseur n’oppose rien',
  );
  const avecPassif = calculerAffrontement(attaquant, contexte, nu, etat({ passifsDeReduction: passifs }));
  egal(
    [avecPassif.oppose.passifPct, avecPassif.oppose.passif?.skillCom2usId, avecPassif.oppose.reductionPct],
    [35, 7913, 35],
    'avec ses passifs : Stone Monkey, 35 %',
  );
  ok(proche(avecPassif.critique.degats, sansPassif.critique.degats * 0.65), 'le coup critique perd 35 %');
  ok(proche(avecPassif.normal.degats, sansPassif.normal.degats * 0.65), 'le coup normal aussi');
  egal(avecPassif.pvMax, sansPassif.pvMax, 'ses PV ne changent pas');

  const contexteMarque = { ...contexte, setup: { ...reglageAttaquant, brand: true } };
  const marqueSans = calculerAffrontement(attaquant, contexteMarque, nu, etat());
  const marqueAvec = calculerAffrontement(attaquant, contexteMarque, nu, etat({ passifsDeReduction: passifs }));
  ok(proche(marqueSans.critique.degats, sansPassif.critique.degats * 1.25), 'la Marque seule : × 1,25');
  ok(
    proche(marqueAvec.critique.degats, sansPassif.critique.degats * 0.9),
    'CITÉ de swcalc, non mesuré : Marque et Stone Monkey ensemble, × 0,90 (rapport de 1,38 avec et sans Marque, 1,25 s’ils se multipliaient)',
  );

  titre('Réductions subies · calculateur — artéfacts, relique et passif s’additionnent');
  const equipe = combattantDeLaSaisie(BASE_XING_ZHE, 'wind', {
    bonus: { hp: 9000, def: 500 },
    lignesArtefacts: [{ code: 307, value: 12 }, { code: 305, value: 6 }, { code: 214, value: 8 }],
    relique: { type: TENACITE_SELON_DEF, tranche: 300, percent: 1 },
  });
  const tenacite = apportExclusive(equipe.relique as RelicDetail, equipe.stats, DEFAULT_DAMAGE_SETUP, equipe.propres, 'wind').reductionPct;
  ok(tenacite > 0, `sa relique Ténacité retire ${tenacite} % (par tranche de 300 DEF)`);
  const face = (elementAttaquant: ElementKey, pvRestantsPct = 100): SituationDuCoup => ({ elementAttaquant, pvRestantsPct });
  const oppose = defenseOpposee(equipe, etat({ passifsDeReduction: passifs }), face('wind'));
  egal(
    oppose,
    {
      artefactsPct: 12, tenacitePct: tenacite, passifPct: 35, passif: passifs[0], parLAllie: false, reductionPct: 12 + tenacite + 35, critRecuPct: 8,
      haussePct: 0, hausses: [], facteurRenvoi: 1, facteurCritique: 1, passifCritique: null,
    },
    'attaquant Vent : 12 % d’artéfact (la ligne Feu ne compte pas), la Ténacité, 35 % de passif, 8 points de Dgts CRIT reçus, aucun facteur',
  );
  egal(defenseOpposee(equipe, etat({ passifsDeReduction: passifs }), face('fire')).artefactsPct, 6, 'attaquant Feu : la ligne Feu compte, la ligne Vent non');
  const attaquantFeu = combattantDeLaSaisie(BASE_LUSHEN, 'fire', { bonus: { atk: 1700, spd: 60, cr: 70, cd: 120 } });
  egal(
    calculerAffrontement(attaquantFeu, contexte, equipe, etat()).oppose.artefactsPct,
    6,
    'l’affrontement lit l’élément de l’ATTAQUANT, pas celui du défenseur (Vent)',
  );
  const complet = calculerAffrontement(attaquant, contexte, equipe, etat({ passifsDeReduction: passifs }));
  ok(
    proche(complet.normal.degats, sansPassif.normal.degats * (1 - (12 + tenacite + 35) / 100)),
    'coup normal : × (1 − la somme), sur les mêmes stats',
  );
  ok(complet.critique.degats < sansPassif.critique.degats * (1 - (12 + tenacite + 35) / 100), 'coup critique : la ligne 214 lui retire encore des dégâts');

  titre('Réductions subies · calculateur — le passif d’un allié concourt avec celui du défenseur : le plus fort seul');
  const darion = reductionPourSesAllies(DARION_2A)!.regle;
  const plusFaible = defenseOpposee(nu, etat({ passifsDeReduction: passifs, reductionDeLAllie: darion }), face('wind'));
  egal(
    [plusFaible.passifPct, plusFaible.passif?.skillCom2usId, plusFaible.parLAllie, plusFaible.reductionPct],
    [35, 7913, false, 35],
    'Darion (30 %) sous Stone Monkey (35 %) : le passif du défenseur reste, sans cumul',
  );
  const kuhn = reductionsDuMonstre(porteurDe(2411).detail).passifs;
  const plusForte = defenseOpposee(nu, etat({ passifsDeReduction: kuhn, reductionDeLAllie: darion }), face('wind'));
  egal([plusForte.passifPct, plusForte.passif, plusForte.parLAllie], [30, null, true], 'Barrier inactif à pleins PV : les 30 % de Darion comptent, donnés par l’allié');
  egal(defenseOpposee(nu, etat({ passifsDeReduction: kuhn, reductionDeLAllie: darion }), face('wind', 40)).parLAllie, false, 'à 40 % de PV : Barrier (40 %) repasse devant');
  const ragion = reductionsDuMonstre(porteurDe(2413).detail).passifs;
  const sousLAllie = defenseOpposee(nu, etat({ passifsDeReduction: ragion, reductionDeLAllie: darion }), face('wind'));
  egal([sousLAllie.passifPct, sousLAllie.passif, sousLAllie.parLAllie], [30, null, true], 'Patrol (15 %) actif sous les 30 % de Darion : l’allié seul est nommé, sans cumul');
  egal(defenseOpposee(nu, etat({ reductionDeLAllie: darion }), face('wind')).reductionPct, 30, 'sans passif propre : l’allié seul');
  const priz = reductionPourSesAllies(PRIZ)!.regle;
  egal(
    (['wind', 'light'] as const).map((e) => defenseOpposee(nu, etat({ reductionDeLAllie: priz }), face(e)).passifPct),
    [25, 0],
    'Priz comme allié : 25 % face à un attaquant Vent, rien face à un attaquant Lumière',
  );
  const avecDarion = calculerAffrontement(attaquant, contexte, nu, etat({ reductionDeLAllie: darion }));
  ok(proche(avecDarion.critique.degats, sansPassif.critique.degats * 0.7), 'les dégâts perdent 30 %');
  egal(avecDarion.critique.coups.map((c) => c.parLAllie), [true], 'chaque coup dit que sa réduction vient de l’allié');

  titre('Réductions subies · calculateur — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : Darion au second éveil en défense reçoit 15 % de dégâts en plus, ajoutés dans la somme');
  const hausses = reductionsDuMonstre(porteurDe(6664).detail).hausses;
  const surDarion = calculerAffrontement(attaquant, contexte, nu, etat({ haussesSubies: hausses }));
  egal(
    [surDarion.oppose.haussePct, surDarion.oppose.hausses.map((h) => h.skillCom2usId), surDarion.oppose.reductionPct],
    [15, [6664], 0],
    'la hausse est dite à part de ce qu’il oppose, avec le passif qui la donne',
  );
  ok(
    proche(surDarion.normal.degats, sansPassif.normal.degats * 1.15) && proche(surDarion.critique.degats, sansPassif.critique.degats * 1.15),
    'seule : × 1,15 sur le coup normal et sur le coup critique',
  );
  const sousDias = calculerAffrontement(attaquant, contexte, nu, etat({ haussesSubies: hausses, reductionDeLAllie: { quand: 'toujours', pct: 20 } }));
  ok(
    proche(sousDias.normal.degats, sansPassif.normal.degats * 0.95),
    'avec 20 % posés par un allié : × (1 + 0,15 − 0,20) = × 0,95 ; un facteur à part donnerait × 0,92',
  );
  const ignoreSansHausse = calculerAffrontement(attaquant, contexte, nu, etat(), { ignoreLesReductions: true });
  const ignoreAvecHausse = calculerAffrontement(attaquant, contexte, nu, etat({ haussesSubies: hausses }), { ignoreLesReductions: true });
  ok(
    proche(ignoreAvecHausse.normal.degats, ignoreSansHausse.normal.degats * 1.15),
    'un sort qui ignore les effets de réduction la subit toujours : ce n’est pas un effet bénéfique',
  );
  egal(calculerAffrontement(attaquant, contexte, nu, etat({ haussesSubies: [] })).normal.degats, sansPassif.normal.degats, 'sans ce passif (ou verrouillé) : le même nombre, au dernier bit');

  titre('Réductions subies · calculateur — HYPOTHÈSE, la règle donnée ne nomme que Darion : Sonora en défense reçoit 30 % de dégâts en plus, ajoutés dans la somme');
  const haussesSonora = reductionsDuMonstre(porteurDe(11112).detail).hausses;
  const surSonora = calculerAffrontement(attaquant, contexte, nu, etat({ haussesSubies: haussesSonora }));
  egal([surSonora.oppose.haussePct, surSonora.oppose.hausses.map((h) => h.skillCom2usId)], [30, [11112]], 'la hausse est dite avec le passif qui la donne');
  ok(
    proche(surSonora.normal.degats, sansPassif.normal.degats * 1.3) && proche(surSonora.critique.degats, sansPassif.critique.degats * 1.3),
    'seule : × 1,30 sur le coup normal et sur le coup critique',
  );
  const sonoraSousAllie = calculerAffrontement(attaquant, contexte, nu, etat({ haussesSubies: haussesSonora, reductionDeLAllie: { quand: 'toujours', pct: 20 } }));
  ok(
    proche(sonoraSousAllie.normal.degats, sansPassif.normal.degats * 1.1),
    'avec 20 % posés par un allié : × (1 + 0,30 − 0,20) = × 1,10 ; un facteur à part donnerait × 1,04',
  );

  titre('Réductions subies · calculateur — CHOIX PAR DÉFAUT ACCEPTÉ PAR L’UTILISATEUR, jamais mesuré : Helena réduit de moitié les dégâts d’un attaquant Eau, pour elle seule');
  const helena = reductionsDuMonstre(porteurDe(12312).detail).passifs;
  const attaquantEau = combattantDeLaSaisie(BASE_LUSHEN, 'water', { bonus: { atk: 1700, spd: 60, cr: 70, cd: 120 } });
  const contexteEau = contexteDegatsSansArtefacts(modificateursDuMonstre(fiche(LUSHEN)), sortDe(LUSHEN, FLYING_CARDS), reglageAttaquant, 'water');
  const eauSans = calculerAffrontement(attaquantEau, contexteEau, nu, etat());
  const eauSurHelena = calculerAffrontement(attaquantEau, contexteEau, nu, etat({ passifsDeReduction: helena }));
  egal([eauSurHelena.oppose.passifPct, eauSurHelena.oppose.passif?.skillCom2usId], [50, 12312], 'face à un attaquant Eau : Eternal Flame, 50 %');
  ok(
    proche(eauSurHelena.normal.degats, eauSans.normal.degats * 0.5) && proche(eauSurHelena.critique.degats, eauSans.critique.degats * 0.5),
    'les dégâts d’un attaquant Eau sont réduits de moitié',
  );
  egal(
    calculerAffrontement(attaquant, contexte, nu, etat({ passifsDeReduction: helena })).normal.degats,
    sansPassif.normal.degats,
    'face à un attaquant Vent : rien, le même nombre au dernier bit',
  );

  titre('Réductions subies · calculateur — un passif à condition suit l’élément de l’attaquant et les PV du défenseur');
  egal(defenseOpposee(nu, etat({ passifsDeReduction: kuhn }), face('wind', 49)).passifPct, 40, 'Barrier à 49 % de PV : 40 %');
  egal(defenseOpposee(nu, etat({ passifsDeReduction: kuhn }), face('wind', 50)).passifPct, 0, 'Barrier à 50 % de PV : rien');
  const dias = reductionsDuMonstre(porteurDe(7415).detail).passifs;
  egal(defenseOpposee(nu, etat({ passifsDeReduction: dias }), face('light')).passifPct, 50, 'Control face à un attaquant Lumière : 50 %');
  egal(defenseOpposee(nu, etat({ passifsDeReduction: dias }), face('wind')).passifPct, 0, 'Control face à un attaquant Vent : rien');
  const byungchul = reductionsDuMonstre(porteurDe(18613).detail).passifs;
  egal(
    [100, 50, 0].map((pvRestantsPct) => defenseOpposee(nu, etat({ passifsDeReduction: byungchul }), face('wind', pvRestantsPct)).passifPct),
    [30, 15, 0],
    'RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé — Full of Spirit : 30 % à pleins PV, 15 % à la moitié, rien à 0',
  );
  const aMiPv = calculerAffrontement(attaquant, contexte, nu, etat({ passifsDeReduction: byungchul, pvRestantsPct: 50 }));
  const aMiPvSans = calculerAffrontement(attaquant, contexte, nu, etat({ pvRestantsPct: 50 }));
  egal(aMiPv.oppose.passifPct, 15, 'l’affrontement juge le passif sur les PV restants du défenseur avant le sort');
  ok(proche(aMiPv.critique.degats, aMiPvSans.critique.degats * 0.85), 'à la moitié de ses PV, le coup perd 15 %');

  titre('Réductions subies · calculateur — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : la réduction de Byungchul se recalcule après chaque coup');
  // Amputation Magic : trois cartes égales, qui ignorent la DEF.
  const troisCartes = contexteDegatsSansArtefacts(modificateursDuMonstre(fiche(LUSHEN)), sortDe(LUSHEN, AMPUTATION_MAGIC), reglageAttaquant, 'wind');
  const sansByungchul = calculerAffrontement(attaquant, troisCartes, nu, etat());
  const carte = sansByungchul.normal.coups[0].degats;
  egal(sansByungchul.normal.coups.map((c) => proche(c.degats, carte)), [true, true, true], 'précondition : trois coups égaux sans passif');
  ok(carte * 3 < sansByungchul.pvMax, 'précondition : le sort ne tue pas, la réduction se lit jusqu’au dernier coup');
  const coupParCoup = calculerAffrontement(attaquant, troisCartes, nu, etat({ passifsDeReduction: byungchul })).normal;
  let pv = sansByungchul.pvMax;
  const attendus = [0, 1, 2].map(() => {
    const pct = (30 * pv) / sansByungchul.pvMax;
    pv -= carte * (1 - pct / 100);
    return pct;
  });
  egal(coupParCoup.coups.map((c, i) => proche(c.passifPct, attendus[i])), [true, true, true],
    `la part du passif suit les PV restants avant chaque coup (${attendus.map((p) => p.toFixed(2)).join(' %, ')} %)`);
  ok(attendus[0] === 30 && attendus[1] < 30 && attendus[2] < attendus[1], 'elle baisse d’un coup à l’autre');
  egal(coupParCoup.coups.map((c, i) => proche(c.degats, carte * (1 - attendus[i] / 100))), [true, true, true], 'chaque coup perd sa propre part');
  ok(coupParCoup.degats > carte * 3 * 0.7, 'le sort porte plus que si les 30 % du départ valaient pour les trois coups');
  egal(coupParCoup.coups.every((c) => c.passif?.skillCom2usId === 18613 && !c.parLAllie), true, 'chaque coup nomme Full of Spirit');
  const xingZheTroisCartes = calculerAffrontement(attaquant, troisCartes, nu, etat({ passifsDeReduction: passifs })).normal;
  egal(xingZheTroisCartes.coups.map((c) => c.passifPct), [35, 35, 35], 'un passif sans condition de PV (Stone Monkey) garde la même part aux trois coups');

  titre('Réductions subies · calculateur — un seuil de PV franchi au milieu du sort compte pour les coups suivants (RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé, pour Kuhn, Kugo et Jin Kazama Eau ; HYPOTHÈSE pour Allen)');
  // Un défenseur assez solide pour que trois cartes ne le tuent pas, même parti de 23,5 % de ses PV.
  const solide = combattantDeLaSaisie(BASE_XING_ZHE, 'wind', { bonus: { hp: 90000, def: 500 } });
  const surSolide = calculerAffrontement(attaquant, troisCartes, solide, etat());
  const carteSolide = surSolide.normal.coups[0].degats;
  const partDeLaCarte = (carteSolide / surSolide.pvMax) * 100;
  const A_SEUIL = [
    { id: 2411, seuil: 50, pct: 40, qui: 'RÈGLE DONNÉE PAR L’UTILISATEUR — Barrier (Kuhn)' },
    { id: 2412, seuil: 50, pct: 40, qui: 'RÈGLE DONNÉE PAR L’UTILISATEUR — Barrier (Kugo)' },
    { id: 22411, seuil: 23.5, pct: 50, qui: 'RÈGLE DONNÉE PAR L’UTILISATEUR — Indomitable Will (Jin Kazama Eau)' },
    { id: 22911, seuil: 23.5, pct: 50, qui: 'RÈGLE DONNÉE POUR JIN KAZAMA, dont il est la version Summoners War — Martial Artist’s Will (Kai Eau)' },
    { id: 6611, seuil: 30, pct: 50, qui: 'HYPOTHÈSE, la règle donnée ne le nomme pas — Strong Will (Allen)' },
    { id: 6661, seuil: 30, pct: 50, qui: 'HYPOTHÈSE, la règle donnée ne le nomme pas — Strong Will (Allen, second éveil)' },
  ];
  for (const { id, seuil, pct, qui } of A_SEUIL) {
    // Parti juste au-dessus du seuil : la première carte le fait passer dessous.
    const depart = seuil + partDeLaCarte / 2;
    const aSeuil = reductionsDuMonstre(porteurDe(id).detail).passifs;
    const coups = calculerAffrontement(attaquant, troisCartes, solide, etat({ passifsDeReduction: aSeuil, pvRestantsPct: depart })).normal.coups;
    ok(partDeLaCarte * (1 + 2 * (1 - pct / 100)) < depart, `précondition (${id}) : le sort ne tue pas, le passif se lit jusqu’au dernier coup`);
    egal(coups.map((c) => c.passifPct), [0, pct, pct], `${qui} : rien au premier coup, ${pct} % aux deux suivants`);
    egal(
      coups.map((c, i) => proche(c.degats, carteSolide * (i === 0 ? 1 : 1 - pct / 100))),
      [true, true, true],
      '… jugé une seule fois, sur les PV d’avant le sort, il laisserait les trois cartes entières',
    );
  }
  const versionSw = new Map(
    (JSON.parse(readFileSync(resolve(racine, 'public/data/monsters.json'), 'utf8')).monsters as { com2usId: number; jumeauCollab?: number }[])
      .map((m) => [m.com2usId, m.jumeauCollab]),
  );
  egal(
    [versionSw.get(33111), versionSw.get(33611), fiche(33111).competences.some((c) => c.com2usId === 22411), fiche(33611).competences.some((c) => c.com2usId === 22911)],
    [33611, 33111, true, true],
    'Jin Kazama Eau et Kai Eau sont le même monstre (jumeauCollab), chacun avec son passif : la règle donnée pour l’un vaut pour l’autre',
  );

  titre('Réductions subies · calculateur — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : Misty, Feng Yan et Mi Ying comparent les stats AU COMBAT');
  const miYing = reductionsDuMonstre(porteurDe(12015).detail).passifs;
  const misty = reductionsDuMonstre(porteurDe(11514).detail).passifs;
  const fengYan = reductionsDuMonstre(porteurDe(12013).detail).passifs;
  // Le défenseur : 703 d'ATQ de base, 2 000 de plus. L'attaquant : 900 de base.
  const defenseurFort = combattantDeLaSaisie(BASE_XING_ZHE, 'wind', { bonus: { hp: 9000, def: 500, atk: 2000, spd: 80 } });
  const attaquantFaible = combattantDeLaSaisie(BASE_LUSHEN, 'wind', { bonus: { atk: 1500, spd: 60, cr: 70, cd: 120 } });
  const sansBuff = contexteDegatsSansArtefacts(modificateursDuMonstre(fiche(LUSHEN)), sortDe(LUSHEN, FLYING_CARDS), DEFAULT_DAMAGE_SETUP, 'wind');
  const contre = (passifsDuDefenseur: typeof passifs, ctx: typeof contexte, reglageDefenseur: DamageSetup = DEFAULT_DAMAGE_SETUP) =>
    calculerAffrontement(attaquantFaible, ctx, defenseurFort, etat({ passifsDeReduction: passifsDuDefenseur, reglage: reglageDefenseur }));
  const sansBuffMiYing = contre(miYing, sansBuff);
  ok(sansBuffMiYing.attaquant.atk < sansBuffMiYing.defenseur.atk, 'précondition : sans buff, l’ATQ de l’attaquant au combat est plus basse que celle du défenseur');
  egal(sansBuffMiYing.oppose.passifPct, 40, 'Almighty Strength : 40 % face à une ATQ plus basse');
  const avecBuffMiYing = contre(miYing, contexte);
  ok(avecBuffMiYing.attaquant.atk > avecBuffMiYing.defenseur.atk, 'précondition : avec son buff d’ATQ, l’attaquant passe devant');
  egal(avecBuffMiYing.oppose.passifPct, 0, 'Almighty Strength : rien quand le buff d’ATQ de l’attaquant le fait passer devant — ce sont les stats au combat qui comptent');
  egal(contre(misty, sansBuff).oppose.passifPct, 20, 'Long Waiting : 20 % face à un attaquant plus lent (163 de VIT contre 197)');
  egal(contre(misty, { ...sansBuff, setup: { ...DEFAULT_DAMAGE_SETUP, spdBuff: true } }).oppose.passifPct, 0, 'Long Waiting : rien quand son buff de VIT fait passer l’attaquant devant');
  const defDuDefenseur = contre(fengYan, sansBuff);
  ok(defDuDefenseur.attaquant.def < defDuDefenseur.defenseur.def, 'précondition : la DEF de l’attaquant est plus basse');
  egal(defDuDefenseur.oppose.passifPct, 20, 'Winds and Clouds : 20 % face à une DEF plus basse');
  egal(
    calculerAffrontement(defenseurFort, sansBuff, attaquantFaible, etat({ passifsDeReduction: fengYan })).oppose.passifPct,
    0,
    'Winds and Clouds : rien quand l’attaquant a la DEF la plus haute',
  );

  titre('Réductions subies · calculateur — plafond par coup de Groggo et de Laika (RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : le coup entier, avant le bouclier)');
  const laika = reductionsDuMonstre(porteurDe(7812).detail).protections;
  const groggo = reductionsDuMonstre(porteurDe(2414).detail).protections;
  // Un attaquant assez fort pour que chaque carte dépasse le plafond.
  const lourd = combattantDeLaSaisie(BASE_LUSHEN, 'wind', { bonus: { atk: 4000, spd: 60, cr: 70, cd: 200 } });
  const sansPlafond = calculerAffrontement(lourd, troisCartes, nu, etat()).critique;
  const plafond24 = (sansByungchul.pvMax * 24) / 100;
  ok(sansPlafond.coups.every((c) => c.degats > plafond24), `précondition : chaque carte porte plus de 24 % des PV max (${Math.round(sansPlafond.coups[0].degats)} > ${Math.round(plafond24)})`);
  const contreLaika = calculerAffrontement(lourd, troisCartes, nu, etat({ protections: laika })).critique;
  egal(contreLaika.coups.map((c) => [c.degats, c.plafonne]), [[plafond24, true], [plafond24, true], [plafond24, true]], 'Noble Blood : chaque coup s’arrête à 24 % des PV max');
  egal([contreLaika.tue, sansPlafond.tue], [false, true], 'trois coups plafonnés font 72 % des PV max : le défenseur survit au sort qui le tuait');
  const contreGroggo = calculerAffrontement(lourd, troisCartes, nu, etat({ protections: groggo })).critique;
  const plafond20 = (sansByungchul.pvMax * 20) / 100;
  egal(contreGroggo.coups.map((c) => c.degats), [plafond20, plafond20, plafond20], 'Protection of Light : 20 % des PV max par coup');
  egal(
    calculerAffrontement(lourd, troisCartes, nu, etat({ protections: [...laika, ...groggo] })).critique.coups[0].degats,
    plafond20,
    'deux plafonds : le plus bas',
  );
  egal(calculerAffrontement(attaquant, contexte, nu, etat({ protections: laika })).normal.coups[0].plafonne, false, 'un coup sous le plafond n’est pas touché');
  egal(
    calculerAffrontement(lourd, troisCartes, nu, etat({ protections: laika, pvRestantsPct: 50 })).critique.coups[0].degats,
    plafond24,
    'à la moitié de ses PV, le plafond reste 24 % de ses PV MAX',
  );

  titre('Réductions subies · calculateur — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : Garo, le coup qui devait le tuer est annulé');
  const garo = reductionsDuMonstre(porteurDe(4812).detail).protections;
  const unCoup = contexteDegatsSansArtefacts(modificateursDuMonstre(fiche(LUSHEN)), sortDe(LUSHEN, FLYING_CARDS), reglageAttaquant, 'wind');
  const mourant = etat({ pvRestantsPct: 3 });
  ok(calculerAffrontement(lourd, unCoup, nu, mourant).critique.verdict === 'tue', 'précondition : à 3 % de PV, Flying Cards tue');
  const sauve = calculerAffrontement(lourd, unCoup, nu, { ...mourant, protections: garo }).critique;
  egal([sauve.verdict, sauve.degats, sauve.coups.map((c) => c.annule)], ['survit', 0, [true]], 'un sort d’un seul coup : le coup est annulé, Garo survit');
  const acheve = calculerAffrontement(lourd, troisCartes, nu, { ...mourant, protections: garo }).critique;
  egal([acheve.verdict, acheve.coups.map((c) => c.annule)], ['tue', [true, false, false]], 'un sort de trois coups : le premier est annulé, le second le tue');

  titre('Réductions subies · calculateur — CITÉ de swcalc, non mesuré : Camilla et le buff Renvoi de dégâts multiplient, à part de la somme');
  const camilla = reductionsDuMonstre(porteurDe(6011).detail).protections;
  const contreCamilla = calculerAffrontement(attaquant, contexte, nu, etat({ protections: camilla }));
  egal([contreCamilla.oppose.facteurCritique, contreCamilla.oppose.passifCritique?.skillCom2usId], [0.5, 6011], 'First Aid : un facteur de 0,5 sur le coup critique reçu');
  ok(proche(contreCamilla.critique.degats, sansPassif.critique.degats * 0.5), 'RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : la moitié porte sur tout le coup critique');
  // Un attaquant dont une ligne d'artéfact ajoute des dégâts supplémentaires : eux aussi sont divisés.
  const avecSupplement = combattantDeLaSaisie(BASE_LUSHEN, 'wind', {
    bonus: { atk: 1700, spd: 60, cr: 70, cd: 120 },
    lignesArtefacts: [{ code: LIGNE_DGTS_SUPP_ATQ, value: 30 }],
  });
  const supplementSeul = calculerAffrontement(avecSupplement, contexte, nu, etat());
  ok(supplementSeul.critique.degats > sansPassif.critique.degats, 'précondition : la ligne « Dgts supp. en prop. de ATQ » ajoute des dégâts au coup');
  ok(
    proche(calculerAffrontement(avecSupplement, contexte, nu, etat({ protections: camilla })).critique.degats, supplementSeul.critique.degats * 0.5),
    '… sa part de dégâts supplémentaires comprise',
  );
  egal(contreCamilla.normal.degats, sansPassif.normal.degats, 'le coup normal n’est pas touché (un sort toujours ou jamais critique : `testReductionsCoupParCoup`)');
  egal(RENVOI_REDUCTION_PCT, 30, 'le buff Renvoi de dégâts : 30 %');
  const renvoi = calculerAffrontement(attaquant, contexte, nu, etat({ renvoiDeDegats: true }));
  egal(renvoi.oppose.facteurRenvoi, 0.7, 'Renvoi de dégâts : un facteur de 0,7');
  ok(proche(renvoi.normal.degats, sansPassif.normal.degats * 0.7) && proche(renvoi.critique.degats, sansPassif.critique.degats * 0.7), 'le coup normal et le coup critique perdent 30 %');
  const renvoiEtPassif = calculerAffrontement(attaquant, contexte, nu, etat({ renvoiDeDegats: true, passifsDeReduction: passifs }));
  ok(
    proche(renvoiEtPassif.normal.degats, sansPassif.normal.degats * 0.65 * 0.7),
    'avec Stone Monkey : × 0,65 × 0,70 = × 0,455 (× 0,35 s’ils s’additionnaient)',
  );
  const tout = calculerAffrontement(attaquant, contexte, nu, etat({ renvoiDeDegats: true, protections: camilla }));
  ok(proche(tout.critique.degats, sansPassif.critique.degats * 0.35), 'Renvoi de dégâts et First Aid sur un coup critique : × 0,35');

  titre('Réductions subies · calculateur — RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : un sort qui « ignore » passe les boucliers et le buff de DEF, pas les réductions');
  const protege = combattantDeLaSaisie(BASE_XING_ZHE, 'wind', {
    bonus: { hp: 9000, def: 500 },
    setsShield: 1,
    lignesArtefacts: [{ code: 307, value: 12 }],
    relique: { type: TENACITE_SELON_DEF, tranche: 300, percent: 1 },
  });
  const etatProtege = etat({ passifsDeReduction: passifs, bouclierEnPlus: 2000, reglage: { ...DEFAULT_DAMAGE_SETUP, defBuff: true } });
  const sansDefBuff = { ...etatProtege, reglage: DEFAULT_DAMAGE_SETUP };
  const normal = calculerAffrontement(attaquant, contexte, protege, etatProtege);
  const quiIgnore = calculerAffrontement(attaquant, contexte, protege, etatProtege, { ignoreLesReductions: true });
  ok(normal.bouclier > 2000 && normal.critique.bouclierAbsorbe > 0, 'précondition : un sort ordinaire entame le bouclier (set Shield et bouclier de sort)');
  egal([quiIgnore.bouclier, quiIgnore.critique.bouclierAbsorbe, quiIgnore.normal.bouclierAbsorbe], [normal.bouclier, 0, 0], 'le bouclier reste posé, mais le sort le passe');
  ok(proche(quiIgnore.critique.pvPerdus, quiIgnore.critique.degats), '… ses dégâts vont tous aux PV');
  egal(
    quiIgnore.critique.degats,
    calculerAffrontement(attaquant, contexte, protege, sansDefBuff, { ignoreLesReductions: true }).critique.degats,
    'le buff de DEF du défenseur ne compte pas : les dégâts sont ceux d’un défenseur sans ce buff',
  );
  ok(quiIgnore.critique.degats > normal.critique.degats, '… donc plus hauts que ceux d’un sort ordinaire');
  egal(quiIgnore.defenseur.def, normal.defenseur.def, 'la DEF affichée du défenseur reste celle qu’il a au combat, buff compris');
  const tenaciteProtege = apportExclusive(protege.relique as RelicDetail, protege.stats, DEFAULT_DAMAGE_SETUP, protege.propres, 'wind').reductionPct;
  egal(
    [quiIgnore.oppose.passifPct, quiIgnore.oppose.artefactsPct, quiIgnore.oppose.tenacitePct > 0, quiIgnore.oppose.reductionPct],
    [35, 12, true, normal.oppose.reductionPct],
    'le passif (35 %), la ligne d’artéfact (12 %) et la Ténacité comptent toujours',
  );
  ok(tenaciteProtege > 0, `précondition : sa relique retire ${tenaciteProtege} % sans buff de DEF`);
  const sansRien = calculerAffrontement(attaquant, contexte, combattantDeLaSaisie(BASE_XING_ZHE, 'wind', { bonus: { hp: 9000, def: 500 } }), etat(), { ignoreLesReductions: true });
  ok(
    proche(quiIgnore.critique.degats, sansRien.critique.degats * (1 - quiIgnore.oppose.reductionPct / 100)),
    'les dégâts sont ceux d’un défenseur nu, moins la somme de ses réductions',
  );
  const renvoiIgnore = calculerAffrontement(attaquant, contexte, protege, { ...etatProtege, renvoiDeDegats: true }, { ignoreLesReductions: true });
  const renvoiOrdinaire = calculerAffrontement(attaquant, contexte, protege, { ...etatProtege, renvoiDeDegats: true });
  ok(proche(renvoiOrdinaire.critique.degats, normal.critique.degats * 0.7), 'précondition : sur un sort ordinaire, le buff Renvoi de dégâts retire 30 %');
  egal(
    [renvoiIgnore.oppose.facteurRenvoi, renvoiIgnore.critique.degats, renvoiIgnore.normal.degats],
    [1, quiIgnore.critique.degats, quiIgnore.normal.degats],
    'RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé : un sort qui ignore passe aussi le buff Renvoi de dégâts',
  );

  titre('Réductions subies · affrontement — CHOIX PAR DÉFAUT ACCEPTÉ PAR L’UTILISATEUR, sans relevé : sous un sort qui ignore son buff de DEF, Crane garde la DEF que son passif tire de ce buff');
  // Strange Reversible Reaction (11663) : +25 % de DEF par effet bénéfique posé sur Crane (second éveil).
  const statsDeCrane = modificateursDuMonstre(fiche(CRANE_2A)).combatStats;
  ok(statsDeCrane.some((p) => p.skillCom2usId === STRANGE_REVERSIBLE_REACTION && p.source === 'buffsPropres' && p.defPct === 25), 'précondition : son passif compte ses effets bénéfiques, 25 % de DEF chacun');
  const crane = combattantDeLaSaisie(BASE_XING_ZHE, 'wind', { bonus: { hp: 9000, def: 500 } });
  const defDeCrane = (reglage: DamageSetup) => defenseurAuCombat(crane, reglage, statsDeCrane).def;
  const sousBuff: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, defBuff: true };
  const unEffetSansBuff: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, buffsPropresCount: { [STRANGE_REVERSIBLE_REACTION]: 1 } };
  ok(
    defDeCrane(DEFAULT_DAMAGE_SETUP) < defDeCrane(unEffetSansBuff) && defDeCrane(unEffetSansBuff) < defDeCrane(sousBuff),
    'précondition : sans effet < un effet compté par le passif < le buff de DEF et sa part du passif',
  );
  egal(
    defDeCrane(reglageSansLeBuffDeDef(sousBuff, statsDeCrane)),
    defDeCrane(unEffetSansBuff),
    'la DEF que lit le sort : sans la hausse du buff, avec le buff toujours compté par le passif',
  );
  egal(
    defDeCrane(reglageSansLeBuffDeDef({ ...sousBuff, buffsPropresCount: { [STRANGE_REVERSIBLE_REACTION]: 2 } }, statsDeCrane)),
    defDeCrane({ ...DEFAULT_DAMAGE_SETUP, buffsPropresCount: { [STRANGE_REVERSIBLE_REACTION]: 3 } }),
    '… avec deux autres effets saisis : trois effets comptés, comme avant',
  );
  // Une ancienne recette saisit le TOTAL, où le buff de DEF compte au moins pour un.
  const ancienne: DamageSetup = { ...sousBuff, buffsPropresCountAutres: false };
  egal(
    defDeCrane(reglageSansLeBuffDeDef(ancienne, statsDeCrane)),
    defDeCrane({ ...ancienne, defBuff: false, buffsPropresCount: { [STRANGE_REVERSIBLE_REACTION]: 1 } }),
    '… une ancienne recette, sans compte saisi : le buff reste compté pour un',
  );
  egal(reglageSansLeBuffDeDef(sousBuff, []).buffsPropresCount, {}, 'un défenseur sans tel passif : aucun compte ajouté');
  const etatDeCrane = (reglage: DamageSetup) => etat({ reglage, combatStats: statsDeCrane });
  const surCrane = calculerAffrontement(attaquant, contexte, crane, etatDeCrane(sousBuff), { ignoreLesReductions: true }).critique.degats;
  egal(
    surCrane,
    calculerAffrontement(attaquant, contexte, crane, etatDeCrane(unEffetSansBuff), { ignoreLesReductions: true }).critique.degats,
    'les dégâts du sort qui ignore : ceux d’un Crane sans buff de DEF dont le passif compte un effet',
  );
  ok(
    surCrane < calculerAffrontement(attaquant, contexte, crane, etatDeCrane(DEFAULT_DAMAGE_SETUP), { ignoreLesReductions: true }).critique.degats,
    'ce que l’autre hypothèse donnerait (le buff ignoré ne compte plus pour le passif) : des dégâts plus hauts',
  );
}

// Des sorts réels dont le calcul coup par coup dépend de ce que le défenseur a
// fait des coups précédents, ou de ce qu'est chaque coup.
// Death Penalty (Hiva) : sa formule lit les PV de la cible.
const HIVA = 16013;
const DEATH_PENALTY = 6213;
// Byungchul : son passif Full of Spirit rend toutes ses attaques critiques.
const BYUNGCHUL = 28913;
const VIOLENT_SWING = 18603;
// Seara : la bombe de Fate of Destruction ne peut pas être critique.
const SEARA = 15713;
const FATE_OF_DESTRUCTION = 7108;
// Feng Yan : Winds and Clouds ajoute des dégâts à chaque coup de Sequential Attack.
const FENG_YAN = 21213;
const SEQUENTIAL_ATTACK = 12003;
// Benedict : Final Strike frappe après le sort, 20 % plus fort sur une cible à 30 % de PV ou moins.
const BENEDICT = 25714;
const WEAKNESS_SHOT = 15509;
const FINAL_STRIKE = 15514;

// Un duel sur de vraies fiches : l'état du défenseur, un attaquant qui lance ce
// sort avec les passifs de son monstre (`sansPassif` : sans eux), une cible à
// ces PV, et le calcul. Le coup dit ce que la fiche de l'attaquant dit de la
// survie, comme l'écran (`calculDeLEtat`).
const etat = (extra: Partial<EtatDuDefenseur> = {}): EtatDuDefenseur => ({ reglage: DEFAULT_DAMAGE_SETUP, pvRestantsPct: 100, ...extra });
const frappeur = (com2usId: number, skillCom2usId: number, bonus: SaisieCombattant['bonus'], sansPassif = false) => {
  const detail = fiche(com2usId);
  const monstre = modificateursDuMonstre(detail);
  return {
    detail,
    combattant: combattantDeLaSaisie(BASE_LUSHEN, 'wind', { bonus }),
    contexte: contexteDegatsSansArtefacts(
      sansPassif ? { ...monstre, passifs: [] } : monstre,
      sortDe(com2usId, skillCom2usId),
      { ...DEFAULT_DAMAGE_SETUP, skillCom2usId },
      'wind',
    ),
  };
};
const BONUS = { atk: 1700, hp: 15000, def: 500, spd: 60, cr: 70, cd: 120 };
const cible = (pv: number) => combattantDeLaSaisie(BASE_XING_ZHE, 'wind', { bonus: { hp: pv - BASE_XING_ZHE.hp, def: 500 } });
const duel = (f: ReturnType<typeof frappeur>, defenseur: Combattant, e: EtatDuDefenseur = etat()) =>
  calculerAffrontement(f.combattant, f.contexte, defenseur, e, { passeLaSurvie: coupsQuiPassentLaSurvie(f.detail) });

// Ciri Eau : son passif force son coup critique sur un ennemi plus lent.
const CIRI_EAU = 29311;
const SLASH = 19001;

export function testReductionsCritiqueInterdit() {
  titre('Réductions subies · critique interdit — Kinki ne reçoit pas de coup critique : le sort n’a qu’une issue');
  const kinki = reductionsDuMonstre(porteurDe(15014).detail).protections;
  const lushen = frappeur(LUSHEN, FLYING_CARDS, BONUS);
  const defenseur = cible(40000);
  const sans = duel(lushen, defenseur);
  const surKinki = duel(lushen, defenseur, etat({ protections: kinki }));
  ok(sans.critique.degats > sans.normal.degats * 1.5, 'précondition : sans ce passif, le coup critique de Lushen porte bien plus que son coup normal');
  egal(sans.critiqueInterdit, null, 'sans ce passif : aucun critique interdit');
  egal(surKinki.critiqueInterdit?.skillCom2usId, 15014, 'sur Kinki : le calcul dit quel passif interdit le coup critique');
  egal(surKinki.normal.degats, sans.normal.degats, 'son coup normal est celui d’un défenseur sans ce passif, au dernier bit');
  ok(surKinki.critique === surKinki.normal, 'il n’y a pas de coup critique : le sort n’a qu’une issue');
  egal(surKinki.normal.coups.map((c) => c.critique), sans.normal.coups.map(() => false), 'aucun de ses coups n’est critique');
  egal(sans.critique.coups.map((c) => c.critique), sans.critique.coups.map(() => true), 'précondition : sans ce passif, chaque coup du coup critique l’est');

  titre('Réductions subies · critique interdit — HYPOTHÈSE : Kinki éteint aussi un critique que l’attaquant force (dans l’autre sens, ce coup resterait critique)');
  const ciri = frappeur(CIRI_EAU, SLASH, BONUS);
  const ciriSans = duel(ciri, defenseur);
  ok(ciriSans.attaquant.spd > ciriSans.defenseur.spd, `précondition : Ciri (${ciriSans.attaquant.spd} de VIT) est plus rapide que sa cible (${ciriSans.defenseur.spd})`);
  egal(ciriSans.normal.coups.map((c) => c.critique), [true, true], 'précondition : plus rapide, Ciri critique à coup sûr, même en coup normal');
  const ciriSansForce = duel({ ...ciri, contexte: { ...ciri.contexte, critSiPlusRapide: false } }, defenseur);
  ok(ciriSans.normal.degats > ciriSansForce.normal.degats * 1.5, 'précondition : ce critique forcé porte bien plus que le coup non critique');
  const ciriSurKinki = duel(ciri, defenseur, etat({ protections: kinki }));
  egal(ciriSurKinki.normal.coups.map((c) => c.critique), [false, false], 'sur Kinki : aucun des deux coups de Slash n’est critique');
  egal(ciriSurKinki.normal.degats, ciriSansForce.normal.degats, '… et ses dégâts sont ceux du coup non critique, au dernier bit');

  titre('Réductions subies · critique interdit — Ciri et Rigna : seulement d’un attaquant plus lent, les vitesses prises AU COMBAT (HYPOTHÈSE, jamais mesurée)');
  for (const [id, qui] of [[19011, 'Ciri'], [19411, 'Rigna']] as const) {
    const protections = reductionsDuMonstre(porteurDe(id).detail).protections;
    const sur = (vitEnPlus: number, reglage: DamageSetup = DEFAULT_DAMAGE_SETUP) =>
      duel(lushen, combattantDeLaSaisie(BASE_XING_ZHE, 'wind', { bonus: { hp: 28300, def: 500, spd: vitEnPlus } }), etat({ protections, reglage }));
    const plusLente = sur(40);
    ok(plusLente.attaquant.spd > plusLente.defenseur.spd, `précondition : à ${plusLente.defenseur.spd} de VIT, ${qui} est plus lente que Lushen (${plusLente.attaquant.spd})`);
    egal(plusLente.critiqueInterdit, null, `${qui} plus lente que l’attaquant : le coup critique passe`);
    ok(plusLente.critique.degats > plusLente.normal.degats * 1.5, '… et il porte bien plus que le coup normal');
    const plusRapide = sur(60);
    ok(plusRapide.attaquant.spd < plusRapide.defenseur.spd, `précondition : à ${plusRapide.defenseur.spd} de VIT, elle est plus rapide`);
    egal(plusRapide.critiqueInterdit?.skillCom2usId, id, `${qui} plus rapide que l’attaquant : aucun coup critique`);
    ok(plusRapide.critique === plusRapide.normal, '… le sort n’a qu’une issue');
    const sousBuff = sur(40, { ...DEFAULT_DAMAGE_SETUP, spdBuff: true });
    ok(sousBuff.attaquant.spd < sousBuff.defenseur.spd, `précondition : la même fiche sous le buff de VIT passe à ${sousBuff.defenseur.spd} de VIT`);
    egal(sousBuff.critiqueInterdit?.skillCom2usId, id, `${qui} plus lente sur sa fiche, plus rapide au combat : aucun coup critique`);
  }
}

export function testReductionsCoupParCoup() {
  const garo = reductionsDuMonstre(porteurDe(4812).detail).protections;
  const laika = reductionsDuMonstre(porteurDe(7812).detail).protections;
  const camilla = reductionsDuMonstre(porteurDe(6011).detail).protections;

  titre('Réductions subies · coup par coup — un sort qui lit les PV de la cible lit ceux que le défenseur a vraiment (Death Penalty, Hiva)');
  const hiva = frappeur(HIVA, DEATH_PENALTY, BONUS);
  const libre = duel(hiva, cible(30000)).critique;
  ok(
    libre.coups.length === 3 && libre.coups[0].degats < libre.coups[1].degats && libre.coups[1].degats < libre.coups[2].degats,
    'précondition : sans bouclier, chaque coup frappe plus fort une cible plus basse',
  );
  const couvert = duel(hiva, cible(30000), etat({ bouclierEnPlus: 1_000_000 })).critique;
  ok(
    couvert.coups.length === 3 && couvert.coups.every((c) => c.pvPerdus === 0 && proche(c.degats, libre.coups[0].degats)),
    'sous un bouclier qui prend tout : trois coups égaux au premier, la cible est restée intacte',
  );
  const premierCouvert = duel(hiva, cible(30000), etat({ bouclierEnPlus: libre.coups[0].degats })).critique;
  ok(
    proche(premierCouvert.coups[1].degats, libre.coups[0].degats) && proche(premierCouvert.coups[2].degats, libre.coups[1].degats),
    'un bouclier qui prend juste le premier coup : le second frappe une cible intacte, le troisième une cible entamée d’un coup',
  );
  const sansGaro = duel(hiva, cible(30000), etat({ pvRestantsPct: 30 })).critique;
  const surGaro = duel(hiva, cible(30000), etat({ pvRestantsPct: 30, protections: garo })).critique;
  egal(surGaro.coups.map((c) => c.annule), [false, true, false], 'précondition : sur Garo à 30 % de PV, le second coup devait tuer et est annulé');
  ok(
    proche(surGaro.coups[2].degats, sansGaro.coups[1].degats) && surGaro.coups[2].degats < sansGaro.coups[2].degats,
    'le coup qui suit le coup annulé frappe la cible aux PV qu’elle avait avant lui, pas à ceux qu’un coup porté aurait laissés',
  );

  titre('Réductions subies · coup par coup — First Aid (Camilla) suit le coup, pas la colonne : un sort toujours critique, un sort jamais critique');
  const byungchul = frappeur(BYUNGCHUL, VIOLENT_SWING, BONUS);
  const sansCamilla = duel(byungchul, cible(30000));
  const surCamilla = duel(byungchul, cible(30000), etat({ protections: camilla }));
  egal(
    [sansCamilla.normal.coups.map((c) => c.critique), sansCamilla.normal.degats === sansCamilla.critique.degats],
    [[true], true],
    'Violent Swing (Byungchul) : critique même en coup normal, par son passif Full of Spirit',
  );
  ok(
    proche(surCamilla.normal.degats, sansCamilla.normal.degats * 0.5) && surCamilla.normal.degats === surCamilla.critique.degats,
    '… First Aid le divise donc par deux dans les deux colonnes',
  );
  const bombe = frappeur(SEARA, FATE_OF_DESTRUCTION, BONUS);
  const bombeSurCamilla = duel(bombe, cible(30000), etat({ protections: camilla })).critique;
  ok(
    bombeSurCamilla.degats > 0 && bombeSurCamilla.coups.every((c) => !c.critique),
    'la bombe de Fate of Destruction (Seara) : aucun coup n’est critique, même en colonne critique',
  );
  egal(bombeSurCamilla.degats, duel(bombe, cible(30000)).critique.degats, '… First Aid ne joue pas');

  titre('Réductions subies · coup par coup — CHOIX PAR DÉFAUT ACCEPTÉ PAR L’UTILISATEUR, sans relevé : les dégâts supplémentaires de Winds and Clouds (Feng Yan) font partie de chaque coup');
  const BONUS_FENG_YAN = { atk: 600, hp: 15000, def: 2600, spd: 60, cr: 85, cd: 180 };
  const fengYan = frappeur(FENG_YAN, SEQUENTIAL_ATTACK, BONUS_FENG_YAN);
  const joints = duel(fengYan, cible(40000));
  const sortSeul = duel(frappeur(FENG_YAN, SEQUENTIAL_ATTACK, BONUS_FENG_YAN, true), cible(40000)).critique;
  egal([joints.critique.coups.length, sortSeul.coups.length], [3, 3], 'Sequential Attack : trois coups reçus, avec ou sans le passif');
  const coupEntier = joints.critique.coups[0].degats;
  const partDuSort = sortSeul.coups[0].degats;
  ok(
    joints.critique.coups.every((c) => proche(c.degats, coupEntier) && c.skillCom2usId === SEQUENTIAL_ATTACK) && coupEntier > partDuSort * 1.2,
    `chaque coup porte sa part du passif (${Math.round(coupEntier)} dont ${Math.round(coupEntier - partDuSort)} de Winds and Clouds)`,
  );
  // Un plafond de 24 % des PV max (Laika), placé sous le coup entier et au-dessus de chacune de ses deux parts.
  ok(coupEntier * 0.9 > Math.max(partDuSort, coupEntier - partDuSort), 'précondition : 90 % du coup entier dépassent chacune de ses deux parts');
  // Ce que le réglage par défaut du défenseur ajoute à ses PV (compétences d'invocateur) : à retirer de la saisie.
  const pvDuReglage = joints.pvMax - 40000;
  const plafonnes = duel(fengYan, cible(Math.round((coupEntier * 0.9) / 0.24) - pvDuReglage), etat({ protections: laika }));
  ok(
    plafonnes.critique.coups.length === 3 && plafonnes.critique.coups.every((c) => c.plafonne && proche(c.degats, plafonnes.pvMax * 0.24)),
    'le plafond par coup borne le coup entier (comptées comme deux coups, ses deux parts passeraient chacune sous le plafond)',
  );
  // Garo à des PV que deux coups entiers n'épuisent pas et que le troisième prend.
  const garoMourant = etat({ protections: garo, pvRestantsPct: ((2.5 * coupEntier) / joints.pvMax) * 100 });
  const troisiemeAnnule = duel(fengYan, cible(40000), garoMourant).critique;
  egal(
    [troisiemeAnnule.coups.map((c) => c.annule), troisiemeAnnule.verdict],
    [[false, false, true], 'survit'],
    'Garo : le troisième coup devait tuer, il est annulé EN ENTIER et Garo survit (sa part du passif comptée à part l’aurait achevé)',
  );
  const surCamillaJoint = duel(fengYan, cible(40000), etat({ protections: camilla }));
  ok(
    proche(surCamillaJoint.critique.degats, joints.critique.degats * 0.5) && surCamillaJoint.normal.degats === joints.normal.degats,
    'RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé (la moitié porte sur tout le coup critique) : First Aid divise le coup critique entier, sa part de Winds and Clouds, jamais critique, comprise',
  );

  titre('Réductions subies · coup par coup — un passif qui frappe après le sort garde son coup, et juge son seuil sur les PV que le défenseur a vraiment (Final Strike, Benedict)');
  const benedict = frappeur(BENEDICT, WEAKNESS_SHOT, BONUS);
  const entame = duel(benedict, cible(60000), etat({ pvRestantsPct: 40 })).critique;
  egal(
    entame.coups.map((c) => c.skillCom2usId),
    [WEAKNESS_SHOT, WEAKNESS_SHOT, WEAKNESS_SHOT, WEAKNESS_SHOT, FINAL_STRIKE],
    'quatre coups de Weakness Shot, puis celui de Final Strike : chacun dit quelle compétence le porte',
  );
  ok(
    entame.coups.slice(0, 4).reduce((s, c) => s + c.pvPerdus, 0) > 0.1 * duel(benedict, cible(60000)).pvMax,
    'précondition : parti de 40 % de PV, le défenseur est passé sous 30 % quand Final Strike frappe',
  );
  const abrite = duel(benedict, cible(60000), etat({ pvRestantsPct: 40, bouclierEnPlus: 1_000_000 })).critique;
  ok(
    proche(entame.coups[4].degats, abrite.coups[4].degats * 1.2),
    'sous un bouclier qui prend tout, la cible reste à 40 % de PV : Final Strike n’a pas ses 20 % de dégâts en plus',
  );
}

// Les compétences qui ignorent les effets de survie, écrites ici une seconde fois avec les mots du jeu.
const TOUR_DE_L_ATTAQUANT = /Ignores all effects that resist death when you attack the enemy on your turn/;
const AVANTAGE_ET_SURVIE = /an attack that always has an attribute advantage and ignores effects that resist death/;
const CETTE_ATTAQUE = /This attack ignores all effects that resist death/;
const SURVIE_IGNOREE_ATTENDUE: { ids: number[]; qui: string; texte: RegExp; portee: PorteeSurLaSurvie }[] = [
  { ids: [2915], qui: 'Decimate (Grogen)', texte: /inflict damage which ignores all effects that resist death/, portee: 'sonCoup' },
  { ids: [6254, 6269], qui: 'Grim Scythe (Prom, sa fiche jouable et l’autre)', texte: /inflicting damage which ignores all effects that resist death/, portee: 'sonCoup' },
  { ids: [9012], qui: 'Soul Crusher (Raki)', texte: /Attacks the enemy 4 times .* to inflict damage that ignores all effects that resist death/, portee: 'sonCoup' },
  { ids: [9612], qui: 'Summary Conviction (Surtr)', texte: /This attack will ignore all effects that resist death/, portee: 'sonCoup' },
  { ids: [10815], qui: 'Piercing Dagger (Karl)', texte: CETTE_ATTAQUE, portee: 'sonCoup' },
  {
    ids: [15514], qui: 'Final Strike (Benedict, passif : son attaque supplémentaire seule)',
    texte: /Attacks additionally to deal damage that ignores the enemy's Defense and death resistance effects/, portee: 'sonCoup',
  },
  {
    ids: [18827], qui: 'Continuous Shot (anges jumeaux, forme archer)',
    texte: /ignores all beneficial effects that reduce damage taken and effects that resist death/, portee: 'sonCoup',
  },
  { ids: [20111], qui: 'Soul Strike (Yuji Itadori Eau, passif : toutes ses attaques à son tour)', texte: TOUR_DE_L_ATTAQUANT, portee: 'tousLesCoups' },
  { ids: [20711], qui: 'Soul Attack (Rick Eau, passif : toutes ses attaques à son tour)', texte: TOUR_DE_L_ATTAQUANT, portee: 'tousLesCoups' },
  { ids: [21616, 21617, 21618, 21619, 21620], qui: 'Thunderclap and Flash Godlike Speed (Zenitsu Agatsuma)', texte: AVANTAGE_ET_SURVIE, portee: 'sonCoup' },
  { ids: [22216, 22217, 22218, 22219, 22220], qui: 'Divine Slash Ultimate (Qilin Slasher)', texte: AVANTAGE_ET_SURVIE, portee: 'sonCoup' },
  { ids: [25814], qui: 'Cosmic Breath (Luminaris)', texte: /deal damage that ignores all effects that resist death/, portee: 'sonCoup' },
  { ids: [104001, 104101, 104201, 104301, 112001, 170001, 170003], qui: 'un sort de boss (Ancient Strike, Mimic Jump!, Power of Hell - Obliterate)', texte: CETTE_ATTAQUE, portee: 'sonCoup' },
  {
    ids: [104401], qui: 'Ancient Strike (Ancient Guardian Lumière)',
    texte: /ignores all beneficial effects that reduce damage taken and resist death/, portee: 'sonCoup',
  },
];
const SURTR = 18812;
const PENALTY = 9602;
const SUMMARY_CONVICTION = 9612;
const RAKI = 17912;
const SOUL_CRUSHER = 9012;
const YUJI_ITADORI_EAU = 30411;
const TRIPLE_ASSAULT = 20101;
const RICK_EAU = 31011;
const THREEFOLD_ATTACK = 20701;

export function testReductionsSurvieIgnoree() {
  titre('Réductions subies · survie ignorée — chaque compétence qui ignore les effets résistant à la mort, avec les mots du jeu');
  // Toutes les compétences du corpus, auxiliaires comprises, par identifiant.
  const parId = new Map<number, Competence>();
  for (const { detail } of fiches()) {
    for (const c of detail.competences.flatMap((p) => [p, ...(p.auxiliaires ?? []).map((a) => a.competence)])) {
      if (c.com2usId !== null) parId.set(c.com2usId, c);
    }
  }
  for (const a of SURVIE_IGNOREE_ATTENDUE) {
    for (const id of a.ids) {
      ok(a.texte.test(parId.get(id)?.description ?? ''), `${a.qui}, ${id} : le texte du jeu dit toujours « ${a.texte.source.replace(/\\/g, '')} »`);
      egal(PASSE_LA_SURVIE_CLASSES[id], a.portee, `${a.qui}, ${id} : ${a.portee === 'sonCoup' ? 'le coup de cette compétence' : 'tous les coups de son porteur'}`);
    }
  }
  egal(
    Object.keys(PASSE_LA_SURVIE_CLASSES).map(Number).sort((x, y) => x - y),
    SURVIE_IGNOREE_ATTENDUE.flatMap((a) => a.ids).sort((x, y) => x - y),
    'la table ne porte aucune compétence sans son test, et inversement',
  );

  titre('Réductions subies · survie ignorée — la table suit le texte du jeu, sur tout le corpus, compétences auxiliaires comprises');
  const leDit = (c: Competence) => /resist death|death resistance/i.test(c.description ?? '');
  const quiLeDisent = [...parId].filter(([, c]) => leDit(c)).map(([id]) => id).sort((x, y) => x - y);
  ok(parId.size > 3000 && quiLeDisent.length > 25,`${parId.size} compétences relues, dont ${quiLeDisent.length} qui parlent de résister à la mort`);
  egal(
    quiLeDisent.filter((id) => PASSE_LA_SURVIE_CLASSES[id] === undefined).map((id) => `${id} ${parId.get(id)?.nom}`),
    [],
    'aucune compétence dont le texte le dit ne manque à la table',
  );

  titre('Réductions subies · survie ignorée — sur quels coups d’un attaquant');
  const passe = (com2usId: number) => coupsQuiPassentLaSurvie(fiche(com2usId));
  egal(
    [passe(SURTR)(SUMMARY_CONVICTION), passe(SURTR)(PENALTY), passe(SURTR)(null)],
    [true, false, false],
    'Surtr : Summary Conviction seul, pas Penalty ni un coup sans compétence',
  );
  egal(
    [passe(BENEDICT)(FINAL_STRIKE), passe(BENEDICT)(WEAKNESS_SHOT)],
    [true, false],
    'Benedict : le coup de Final Strike, pas ceux de Weakness Shot qui le déclenche',
  );
  egal(
    [passe(YUJI_ITADORI_EAU)(TRIPLE_ASSAULT), passe(YUJI_ITADORI_EAU)(20106), passe(YUJI_ITADORI_EAU)(null)],
    [true, true, true],
    'Yuji Itadori Eau : tous ses coups, par son passif Soul Strike',
  );
  egal(passe(RICK_EAU)(THREEFOLD_ATTACK), true, 'Rick Eau, le même monstre dans l’autre version : de même, par Soul Attack');
  egal([passe(LUSHEN)(AMPUTATION_MAGIC), coupsQuiPassentLaSurvie(null)(AMPUTATION_MAGIC)], [false, false], 'Lushen, ou aucune fiche : non');

  titre('Réductions subies · survie ignorée — CHOIX PAR DÉFAUT ACCEPTÉ PAR L’UTILISATEUR, sans relevé : un coup qui ignore les effets de survie tue Garo, son coup mortel n’est pas annulé');
  const garo = reductionsDuMonstre(porteurDe(4812).detail).protections;
  const mourant = etat({ protections: garo, pvRestantsPct: 1 });
  const penalty = duel(frappeur(SURTR, PENALTY, BONUS), cible(30000), mourant).critique;
  egal(
    [penalty.coups.map((c) => [c.annule, c.passeLaSurvie]), penalty.verdict],
    [[[true, false]], 'survit'],
    'Penalty (Surtr) sur Garo à 1 % de PV : le coup devait tuer, il est annulé',
  );
  const conviction = duel(frappeur(SURTR, SUMMARY_CONVICTION, BONUS), cible(30000), mourant).critique;
  egal(
    [conviction.coups.map((c) => [c.annule, c.passeLaSurvie]), conviction.verdict, conviction.pvRestants],
    [[[false, true]], 'tue', 0],
    'Summary Conviction (Surtr), même Garo : le coup n’est pas annulé, Garo meurt',
  );
  const crusher = duel(frappeur(RAKI, SOUL_CRUSHER, BONUS), cible(30000), mourant).critique;
  egal(
    [crusher.coups.length, crusher.coups.some((c) => c.annule), crusher.coups.every((c) => c.passeLaSurvie), crusher.verdict],
    [4, false, true, 'tue'],
    'Soul Crusher (Raki) : quatre coups, aucun annulé',
  );
  for (const [qui, f] of [
    ['Triple Assault (Yuji Itadori Eau)', frappeur(YUJI_ITADORI_EAU, TRIPLE_ASSAULT, BONUS)],
    ['Threefold Attack (Rick Eau)', frappeur(RICK_EAU, THREEFOLD_ATTACK, BONUS)],
  ] as const) {
    const recu = duel(f, cible(30000), mourant).critique;
    egal(
      [recu.coups.length, recu.coups.some((c) => c.annule), recu.coups.every((c) => c.passeLaSurvie), recu.verdict],
      [3, false, true, 'tue'],
      `${qui} : un sort qui ne le dit pas lui-même, sous le passif qui le dit de toutes les attaques : aucun coup annulé`,
    );
  }

  titre('Réductions subies · survie ignorée — Final Strike (Benedict) passe, les coups de Weakness Shot non');
  const benedict = frappeur(BENEDICT, WEAKNESS_SHOT, BONUS);
  const premierAnnule = duel(benedict, cible(60000), mourant).critique;
  egal(
    premierAnnule.coups.slice(0, 2).map((c) => [c.skillCom2usId, c.passeLaSurvie, c.annule]),
    [[WEAKNESS_SHOT, false, true], [WEAKNESS_SHOT, false, false]],
    'Garo à 1 % de PV : le premier coup de Weakness Shot est annulé, le second le tue',
  );
  // Garo à des PV que les quatre coups de Weakness Shot n'épuisent pas et que Final Strike prend.
  const libre = duel(benedict, cible(60000), etat({ pvRestantsPct: 40 })).critique;
  const avantFinalStrike = libre.coups.slice(0, 4).reduce((s, c) => s + c.pvPerdus, 0);
  const pvDeGaro = ((avantFinalStrike + libre.coups[4].degats / 2) / duel(benedict, cible(60000)).pvMax) * 100;
  const acheve = duel(benedict, cible(60000), etat({ protections: garo, pvRestantsPct: pvDeGaro })).critique;
  egal(
    [acheve.coups.map((c) => c.annule), acheve.coups[4].skillCom2usId, acheve.coups[4].passeLaSurvie, acheve.verdict],
    [[false, false, false, false, false], FINAL_STRIKE, true, 'tue'],
    'Garo que seul Final Strike peut tuer : son coup n’est pas annulé, Garo meurt',
  );
  const sansLaRegle = calculerAffrontement(benedict.combattant, benedict.contexte, cible(60000), etat({ protections: garo, pvRestantsPct: pvDeGaro })).critique;
  egal(
    [sansLaRegle.coups.map((c) => c.annule), sansLaRegle.verdict],
    [[false, false, false, false, true], 'survit'],
    'ce que l’autre hypothèse donnerait (Final Strike arrêté comme un autre coup) : annulé, Garo survit',
  );
}

// Les attaques qui n'activent pas les passifs des ennemis, écrites ici une seconde fois avec les mots du jeu.
const EXPLOSION_DU_BOSS = /This attack does not activate passive skills of the enemies/;
const PASSIFS_NON_ACTIVES_ATTENDUS: { ids: number[]; qui: string; texte: RegExp; portee: PorteeSurLesPassifs; fondement: string }[] = [
  {
    ids: [3216], qui: 'Fiery Path (Jaara, Phoenix Ténèbres, passif : toutes ses attaques à son tour)',
    texte: /When you attack on your turn, your attack does not activate the passive effects of all enemies \(boss excluded\)/,
    portee: 'tousSesSorts', fondement: 'RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé',
  },
  {
    ids: [13714], qui: 'Final Touch (Hanwul)',
    texte: /all passive skills of the enemies \(bosses excluded\) are not activated/,
    portee: 'sonSort', fondement: 'HYPOTHÈSE, la règle donnée ne nomme que Jaara',
  },
  {
    ids: [17214, 17714], qui: 'Air Assassination (Ezio Lumière) et The Piercer (Ian)',
    texte: /passive skills of all enemies excluding the boss are not activated/,
    portee: 'sonSort', fondement: 'HYPOTHÈSE, la règle donnée ne nomme que Jaara',
  },
  {
    ids: [160104, 160204, 160304, 161104, 161204, 161304, 162104, 162204, 162304, 163104, 163204, 163304, 164104, 164204, 164304],
    qui: 'une explosion du Twisted Wraithlord (boss)', texte: EXPLOSION_DU_BOSS,
    portee: 'sonSort', fondement: 'HYPOTHÈSE, la règle donnée ne nomme que Jaara',
  },
];
const JAARA = 14515;
const PHOENIX_TENEBRES = 14505;
const ARCANE_BLAST = 3205;
const HANWUL = 23714;
const FINAL_TOUCH = 13714;
const EZIO_LUMIERE = 27414;
const IAN = 27914;

export function testReductionsPassifsNonActives() {
  titre('Réductions subies · passifs non activés — chaque attaque qui n’active pas les passifs des ennemis, avec les mots du jeu');
  const parId = new Map<number, Competence>();
  for (const { detail } of fiches()) {
    for (const c of detail.competences.flatMap((p) => [p, ...(p.auxiliaires ?? []).map((a) => a.competence)])) {
      if (c.com2usId !== null) parId.set(c.com2usId, c);
    }
  }
  for (const a of PASSIFS_NON_ACTIVES_ATTENDUS) {
    for (const id of a.ids) {
      ok(a.texte.test(parId.get(id)?.description ?? ''), `${a.qui}, ${id} : le texte du jeu dit toujours « ${a.texte.source.replace(/\\/g, '')} »`);
      egal(VERROUILLE_LES_PASSIFS_CLASSES[id], a.portee, `${a.fondement} : ${a.qui}, ${id}, verrouille les passifs du défenseur`);
    }
  }
  egal(
    Object.keys(VERROUILLE_LES_PASSIFS_CLASSES).map(Number).sort((x, y) => x - y),
    PASSIFS_NON_ACTIVES_ATTENDUS.flatMap((a) => a.ids).sort((x, y) => x - y),
    'la table ne porte aucune compétence sans son test, et inversement',
  );

  titre('Réductions subies · passifs non activés — la table suit le texte du jeu, sur tout le corpus, compétences auxiliaires comprises');
  // L'effet Oubli (« Passive skills are not activated in the Oblivion state ») ne parle pas des passifs « des ennemis » : il n'est pas ce motif.
  const leDit = (c: Competence) =>
    /does not activate (the )?passive (effects|skills) of (all |the )*enem|passive skills of (all |the )*enemies[^.]*are not activated/i.test(c.description ?? '');
  const quiLeDisent = [...parId].filter(([, c]) => leDit(c)).map(([id]) => id).sort((x, y) => x - y);
  ok(parId.size > 3000 && quiLeDisent.length >= 4, `${parId.size} compétences relues, dont ${quiLeDisent.length} dont l’attaque n’active pas les passifs des ennemis`);
  egal(
    quiLeDisent.filter((id) => VERROUILLE_LES_PASSIFS_CLASSES[id] === undefined).map((id) => `${id} ${parId.get(id)?.nom}`),
    [],
    'aucune compétence dont le texte le dit ne manque à la table',
  );
  // Tout autre texte qui parle de passifs non activés doit avoir été lu : l'Oubli, ou une compétence classée.
  const autres = [...parId]
    .filter(([id, c]) => /passive[^.]*(not|n't) (be )?activated/i.test(c.description ?? '') && VERROUILLE_LES_PASSIFS_CLASSES[id] === undefined)
    .filter(([, c]) => !/Oblivion/.test(c.description ?? ''))
    .map(([id, c]) => `${id} ${c.nom}`);
  egal(autres, [], 'hors de la table, seul l’effet Oubli parle de passifs non activés');

  titre('Réductions subies · passifs non activés — sur quels sorts d’un attaquant');
  const verrouille = (com2usId: number, skillCom2usId: number | null) => coupVerrouilleLesPassifs(fiche(com2usId), skillCom2usId);
  egal(
    [verrouille(JAARA, ARCANE_BLAST), verrouille(JAARA, 3217), verrouille(JAARA, null), verrouille(PHOENIX_TENEBRES, ARCANE_BLAST)],
    [true, true, true, true],
    'Jaara, et le Phoenix Ténèbres non éveillé qui porte le même passif : tous leurs sorts',
  );
  egal([verrouille(HANWUL, FINAL_TOUCH), verrouille(HANWUL, 13704), verrouille(HANWUL, null)], [true, false, false], 'Hanwul : Final Touch seul');
  egal([verrouille(EZIO_LUMIERE, 17214), verrouille(EZIO_LUMIERE, 17204), verrouille(IAN, 17714)], [true, false, true], 'Ezio Lumière et Ian : leur troisième sort seul');
  egal([verrouille(LUSHEN, AMPUTATION_MAGIC), coupVerrouilleLesPassifs(null, FINAL_TOUCH)], [false, false], 'Lushen, ou aucune fiche : non');
}

export function testReductionsIgnorees() {
  titre('Réductions subies · coup qui les ignore — le sort choisi ou un passif du monstre');
  const laika = porteurDe(7817).detail;
  ok(coupIgnoreLesReductions(laika, 7817), 'Dragon’s Might (Laika, S1) : oui, la donnée porte l’effet');
  ok(coupIgnoreLesReductions(laika, 7807), 'Justice (Laika, S2) : oui');
  ok(!coupIgnoreLesReductions(fiche(LUSHEN), FLYING_CARDS), 'Flying Cards (Lushen) : non');
  ok(coupIgnoreLesReductions(porteurDe(5707).detail, 5707), 'Surprise Visit (Jean) : oui, par la donnée');
  ok(coupIgnoreLesReductions(porteurDe(5708).detail, 5708), 'Surprise Visit (Julien) : oui, relevé dans le texte, la donnée ne porte pas l’effet');
  ok(coupIgnoreLesReductions(porteurDe(5710).detail, 5710), 'Surprise Visit (Guillaume) : de même');
  const iron = porteurDe(7762).detail;
  const sortsDIron = iron.competences.filter((c) => !c.passif && c.com2usId != null);
  ok(
    sortsDIron.length > 0 && sortsDIron.every((c) => coupIgnoreLesReductions(iron, c.com2usId)),
    'Iron : tous ses sorts, par son passif Lava Armor',
  );
  ok(coupIgnoreLesReductions(iron, null), 'Iron, sans sort choisi : oui, le passif suffit');
  ok(coupIgnoreLesReductions(porteurDe(25211).detail, null), 'Übel : oui, par Sharp Intuition');
  const jumeaux = fiches().find(({ detail }) => detail.competences.some((c) => (c.auxiliaires ?? []).some((a) => a.competence.com2usId === 18827)))!.detail;
  ok(coupIgnoreLesReductions(jumeaux, 18827), 'Continuous Shot (anges jumeaux, forme archer) : oui, sur une compétence auxiliaire');
  ok(!coupIgnoreLesReductions(jumeaux, 18812), 'leur sort de l’autre forme, Horn of Festival : non');
  ok(!coupIgnoreLesReductions(laika, null) && !coupIgnoreLesReductions(null, 7817), 'sans sort ou sans fiche : non');

  titre('Réductions subies · coup qui les ignore — la règle suit le texte du jeu, sur tous les monstres obtenables');
  const obtenables = new Set(
    (JSON.parse(readFileSync(resolve(racine, 'public/data/monsters.json'), 'utf8')).monsters as { com2usId: number; obtainable: boolean }[])
      .filter((m) => m.obtainable)
      .map((m) => m.com2usId),
  );
  const leDit = (c: Competence) => /ignores all beneficial effects that reduce damage taken/i.test(c.description ?? '');
  const ecarts: string[] = [];
  let sorts = 0;
  let quiIgnorent = 0;
  for (const { com2usId, detail } of fiches()) {
    if (!obtenables.has(com2usId)) continue;
    const toutes = detail.competences.flatMap((c) => [c, ...(c.auxiliaires ?? []).map((a) => a.competence)]);
    const parPassif = toutes.some((c) => c.passif && leDit(c));
    for (const c of toutes) {
      if (c.passif || c.com2usId == null) continue;
      sorts++;
      const attendu = parPassif || leDit(c);
      if (attendu) quiIgnorent++;
      if (coupIgnoreLesReductions(detail, c.com2usId) !== attendu) ecarts.push(`${com2usId} ${c.nom} : le texte dit ${attendu ? 'oui' : 'non'}`);
    }
  }
  ok(sorts > 3000 && quiIgnorent > 60, `${sorts} sorts relus, dont ${quiIgnorent} qui ignorent les réductions`);
  egal(ecarts.slice(0, 8), [], 'aucun écart entre la règle et le texte');
}
