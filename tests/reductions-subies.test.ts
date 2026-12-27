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
// ⚠️ Deux choses sont FIGÉES ICI SANS RELEVÉ EN JEU, et leurs libellés le
// disent : la place de la réduction dans l'équation (citée de swcalc par la
// page Mécaniques, y compris sur les bombes et les dégâts bruts), et ce
// qu'ignore un coup qui « ignore les effets qui réduisent les dégâts reçus ».

import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Competence, DetailMonstre } from '../src/lib/monsterSkills';
import type { ArtifactDetail, BaseStats, ElementKey, RelicDetail } from '../src/types';
import {
  ARTIFACT_DAMAGE_NEUTRE,
  AUCUNE_AURA_PROPRE,
  DEFAULT_DAMAGE_SETUP,
  estPrisEnCharge,
  monsterDamageSkills,
  type DamageSetup,
  type SkillDamageProfile,
} from '../src/lib/damage';
import { contexteDegatsReels, contexteDegatsSansArtefacts, degatsDuContexte, modificateursDuMonstre } from '../src/lib/contexteDegats';
import { calculerAffrontement, combattantDeLaSaisie, defenseOpposee, type EtatDuDefenseur } from '../src/lib/calculateurDegats';
import {
  CODES_LIGNES_DEFENSIVES,
  REDUCTIONS_CLASSEES,
  coupIgnoreLesReductions,
  lignesDefensives,
  passifDeReductionRetenu,
  reductionDeLaRegle,
  reductionsDuMonstre,
  type RaisonHorsCalcul,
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
const FLYING_CARDS = 4703;
const XING_ZHE = 16813;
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
  const reglages: [Partial<DamageSetup>, number, string][] = [
    [{}, 0.65, 'sans Marque : × 0,65'],
    [{ brand: true, defBreak: true, atkBuff: true, critMode: 'normal' }, 0.9 / 1.25, 'avec la Marque : × 0,90 / 1,25'],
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
      for (const [reglage, rapport] of reglages) {
        const base = { ...DEFAULT_DAMAGE_SETUP, ...reglage };
        const sans = degatsDuContexte(contexteDegatsReels(monstre, sort, base, 'wind', artefacts), STATS, AUCUNE_AURA_PROPRE);
        const avec = degatsDuContexte(
          contexteDegatsReels(monstre, sort, { ...base, enemyReductionPct: 35 }, 'wind', artefacts),
          STATS,
          AUCUNE_AURA_PROPRE,
        );
        if (sans <= 0) continue;
        compares++;
        if (sort.bombe) bombes++;
        if (sort.fixed) fixes++;
        const ligne = `${com2usId} ${sort.nom} : × ${(avec / sans).toFixed(4)} au lieu de × ${rapport.toFixed(4)}`;
        if (!suitLesPv) {
          if (!proche(avec / sans, rapport)) ecarts.push(ligne);
          continue;
        }
        selonPv++;
        if (avec / sans > rapport + 1e-9 || avec / sans < rapport * 0.9) ecartsSelonPv.push(ligne);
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
  ok(compares > 4000, `${compares} calculs comparés`);
  ok(bombes > 0 && fixes > bombes, `dont ${bombes} de bombe et ${fixes} à dégâts fixes`);
  egal(ecarts.slice(0, 8), [], 'aucun sort n’échappe à la réduction, avec ou sans Marque');
  ok(selonPv > 0, `${selonPv} calculs de sorts qui suivent les PV restants de la cible, coup après coup`);
  egal(ecartsSelonPv.slice(0, 8), [], 'ceux-là la reçoivent à chaque coup, jamais moins que le terme et au plus un dixième de plus (la cible reste plus haute en PV)');
  egal(nonAnnules.slice(0, 8), [], 'à 160 % de réduction, aucun sort ne frappe ni ne soigne, bombes et dégâts bruts compris');
}

export function testReductionsModeleRecette() {
  titre('Réductions subies · recette — deux nombres validés, classés « contexte », lus par l’écran et la ligne de commande');
  egal(
    [DAMAGE_SETUP_CLASSIFICATION.enemyReductionPct, DAMAGE_SETUP_CLASSIFICATION.enemyCritDmgRecuPct],
    ['contexte', 'contexte'],
    'ils décrivent l’adversaire : classés « contexte »',
  );
  const setup: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: FLYING_CARDS, enemyReductionPct: 35, enemyCritDmgRecuPct: 8 };
  const garde = damageSetupApresChangementMonstre(setup);
  egal([garde.enemyReductionPct, garde.enemyCritDmgRecuPct], [35, 8], 'ils survivent à un changement de monstre, comme les PV et la DEF de l’adversaire');

  const recette = buildOptimizerRecipe({
    monsterCom2usId: LUSHEN, monsterName: 'Lushen',
    requirement: { sets: [], minStats: {} }, objective: 'degats_reels',
    damageSetup: setup, metric: 'eff', slotFilterPreset: 'bas',
    excludeUsedRunes: false, excludeUsedScope: 'box', excludedSelectors: [],
    ignoreArtifacts: true, artifactMainByKind: {},
  });
  const lire = (valeur: unknown) => parseOptimizerRecipe(JSON.stringify(valeur), fr);
  const relue = lire(recette).recipe;
  egal(relue?.damageSetup, setup, 'aller-retour : la recette relue porte les deux champs');
  const sansChamps = JSON.parse(JSON.stringify(recette));
  delete sansChamps.damageSetup.enemyReductionPct;
  delete sansChamps.damageSetup.enemyCritDmgRecuPct;
  const relueSans = lire(sansChamps).recipe;
  ok(
    relueSans !== null && !('enemyReductionPct' in relueSans.damageSetup) && !('enemyCritDmgRecuPct' in relueSans.damageSetup),
    'une recette d’avant ces champs est acceptée, sans clé ajoutée',
  );
  for (const champ of ['enemyReductionPct', 'enemyCritDmgRecuPct'] as const) {
    for (const [valeur, motif] of [['35', 'texte'], [null, 'null'], [true, 'booléen'], [{}, 'objet']] as [unknown, string][]) {
      const resultat = lire({ ...recette, damageSetup: { ...setup, [champ]: valeur } });
      ok(resultat.recipe === null && !!resultat.error?.includes(`damageSetup.${champ} `), `${champ} refusé avec son chemin : ${motif}`);
    }
  }
  const contexte = relue && buildRealDamageContext(relue, LUSHEN, []);
  egal(
    [contexte?.setup.enemyReductionPct, contexte?.setup.enemyCritDmgRecuPct],
    [35, 8],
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
  | { id: number; qui: string; texte: RegExp; pct: number; quand: 'proportion' };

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
];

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
  egal(raisonDe(6664), 'allies', 'Knighthood (Darion) : protège ses alliés, pas lui');
  egal(raisonDe(25311), 'allies', 'Skyborne Knight (Kiel) : relevé dans le texte, la donnée ne porte pas l’effet');
  egal(raisonDe(12015), 'comparaison', 'Almighty Strength (Mi Ying) : selon l’ATQ des deux monstres');
  egal(raisonDe(23315), 'etat', 'Limit Drive (Elise) : selon les effets nocifs qu’elle porte');
  egal(raisonDe(2313), 'texte', 'Blessing (Ermeda) : le texte ne dit pas qui est protégé');
  egal(raisonDe(10012), 'coupMortel', 'Elemental King (Theomars) : Endurer sur un coup mortel');
  egal(raisonDe(2414), 'autre', 'Protection of Light (Groggo) : un plafond, pas un pourcentage');
  egal(raisonDe(7415), 'allies', 'Control (Dias) : sa part pour les alliés reste hors calcul, sa part face à la Lumière est lue');
  egal(raisonDe(6661), 'etat', 'Strong Will (Allen, second éveil) : l’attaquant provoqué reste hors calcul, le seuil de PV est lu');
  egal(reductionsDuMonstre(fiche(LUSHEN)), { passifs: [], horsCalcul: [] }, 'Lushen : aucune réduction');
  egal(reductionsDuMonstre(null), { passifs: [], horsCalcul: [] }, 'sans fiche : aucune réduction');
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
  const horsCalcul = new Set(REDUCTIONS_CLASSEES.horsCalcul);
  egal(marquees.size, 80, 'la donnée marque 80 compétences');
  egal(
    [...marquees].filter(([id]) => !lues.has(id) && !horsCalcul.has(id)).map(([id, nom]) => `${id} ${nom}`),
    [],
    'aucune n’est restée sans classement',
  );
  egal([...lues].filter((id) => horsCalcul.has(id)), [], 'aucune n’est dans les deux tables');
  egal([...lues, ...horsCalcul].filter((id) => !presentes.has(id)), [], 'aucune entrée ne désigne une compétence absente du corpus');
  const nonClasses: string[] = [];
  for (const { com2usId, detail } of fiches()) {
    for (const h of reductionsDuMonstre(detail).horsCalcul) if (h.raison === 'nonClasse') nonClasses.push(`${com2usId} ${h.nom}`);
  }
  egal(nonClasses, [], 'aucune fiche ne ressort « non classée »');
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
  const oppose = defenseOpposee(equipe, etat({ passifsDeReduction: passifs }), 'wind');
  egal(
    oppose,
    { artefactsPct: 12, tenacitePct: tenacite, passifPct: 35, passif: passifs[0], passifIgnore: false, reductionPct: 12 + tenacite + 35, critRecuPct: 8 },
    'attaquant Vent : 12 % d’artéfact (la ligne Feu ne compte pas), la Ténacité, 35 % de passif, 8 points de Dgts CRIT reçus',
  );
  egal(defenseOpposee(equipe, etat({ passifsDeReduction: passifs }), 'fire').artefactsPct, 6, 'attaquant Feu : la ligne Feu compte, la ligne Vent non');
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

  titre('Réductions subies · calculateur — une réduction saisie concourt avec le passif : la plus forte seule');
  const plusFaible = defenseOpposee(nu, etat({ passifsDeReduction: passifs, reductionSaisiePct: 20 }), 'wind');
  egal([plusFaible.passifPct, plusFaible.passif?.skillCom2usId], [35, 7913], '20 % saisis (Darion) sous 35 % de passif : le passif reste');
  const plusForte = defenseOpposee(nu, etat({ passifsDeReduction: passifs, reductionSaisiePct: 40 }), 'wind');
  egal([plusForte.passifPct, plusForte.passif], [40, null], '40 % saisis au-dessus : la saisie l’emporte, sans s’ajouter');
  egal(defenseOpposee(nu, etat({ reductionSaisiePct: 20 }), 'wind').reductionPct, 20, 'sans passif : la saisie seule');
  egal(defenseOpposee(nu, etat({ reductionSaisiePct: -5 }), 'wind').reductionPct, 0, 'une saisie négative ne compte pas');

  titre('Réductions subies · calculateur — un passif à condition suit l’élément de l’attaquant et les PV du défenseur');
  const kuhn = reductionsDuMonstre(porteurDe(2411).detail).passifs;
  egal(defenseOpposee(nu, etat({ passifsDeReduction: kuhn, pvRestantsPct: 49 }), 'wind').passifPct, 40, 'Barrier à 49 % de PV : 40 %');
  egal(defenseOpposee(nu, etat({ passifsDeReduction: kuhn, pvRestantsPct: 50 }), 'wind').passifPct, 0, 'Barrier à 50 % de PV : rien');
  const dias = reductionsDuMonstre(porteurDe(7415).detail).passifs;
  egal(defenseOpposee(nu, etat({ passifsDeReduction: dias }), 'light').passifPct, 50, 'Control face à un attaquant Lumière : 50 %');
  egal(defenseOpposee(nu, etat({ passifsDeReduction: dias }), 'wind').passifPct, 0, 'Control face à un attaquant Vent : rien');
  const byungchul = reductionsDuMonstre(porteurDe(18613).detail).passifs;
  egal(
    [100, 50, 0].map((pvRestantsPct) => defenseOpposee(nu, etat({ passifsDeReduction: byungchul, pvRestantsPct }), 'wind').passifPct),
    [30, 15, 0],
    'RÈGLE DONNÉE PAR L’UTILISATEUR, sans relevé — Full of Spirit : 30 % à pleins PV, 15 % à la moitié, rien à 0',
  );
  const aMiPv = calculerAffrontement(attaquant, contexte, nu, etat({ passifsDeReduction: byungchul, pvRestantsPct: 50 }));
  const aMiPvSans = calculerAffrontement(attaquant, contexte, nu, etat({ pvRestantsPct: 50 }));
  ok(proche(aMiPv.critique.degats, aMiPvSans.critique.degats * 0.85), 'à la moitié de ses PV, le coup perd 15 %');

  titre('Réductions subies · calculateur — HYPOTHÈSE : un coup qui ignore les réductions ignore le passif, pas l’équipement');
  const ignore = defenseOpposee(equipe, etat({ passifsDeReduction: passifs, reductionSaisiePct: 20 }), 'wind', { ignoreLesReductions: true });
  egal(
    [ignore.passifPct, ignore.passif, ignore.passifIgnore, ignore.artefactsPct, ignore.tenacitePct, ignore.reductionPct, ignore.critRecuPct],
    [0, null, true, 12, tenacite, 12 + tenacite, 8],
    'le passif et la réduction saisie tombent, les lignes d’artéfact et la Ténacité restent',
  );
  egal(defenseOpposee(nu, etat(), 'wind', { ignoreLesReductions: true }).passifIgnore, false, 'rien à ignorer : pas signalé');
  const coupQuiIgnore = calculerAffrontement(attaquant, contexte, nu, etat({ passifsDeReduction: passifs }), { ignoreLesReductions: true });
  egal(coupQuiIgnore.critique.degats, sansPassif.critique.degats, 'les dégâts sont ceux d’un défenseur sans passif');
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
