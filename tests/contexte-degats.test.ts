// Le producteur du contexte de dégâts (contexteDegats.ts) : ce que la fiche
// d'un monstre apporte au calcul, et le contexte de note qui en sort.
//
// Ce qui serait GRAVE ET INVISIBLE : un modificateur oublié par le producteur.
// L'écran de l'Optimizer, la ligne de commande et le Calculateur de dégâts
// l'appellent tous ; un champ optionnel de `monsterWide` qui manquerait
// resterait un objet valide pour `tsc`, et les trois côtés noteraient sans lui.
// D'où une comparaison, sur TOUT le corpus des fiches, à un assemblage écrit à
// la main champ par champ depuis les fonctions de damage.ts.

import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DetailMonstre } from '../src/lib/monsterSkills';
import {
  ARTIFACT_DAMAGE_NEUTRE,
  DEFAULT_DAMAGE_SETUP,
  estPrisEnCharge,
  monsterBonusDegatsConditionnel,
  monsterBonusDegatsSelonCr,
  monsterBonusDegatsSelonDef,
  monsterBonusDegatsSelonVit,
  monsterBonusDegatsStackable,
  monsterBonusEcartDef,
  monsterBonusFixeCiblePvMax,
  monsterBonusFixeMaxHpPropre,
  monsterBonusParEffetCible,
  monsterBonusParEffetPropre,
  monsterBonusSacrifice,
  monsterBonusSiAtqSeuil,
  monsterBonusStatFixe,
  monsterCombatStatProfiles,
  monsterConditionsCombat,
  monsterCritInterdit,
  monsterCritRateSelonVit,
  monsterCritSiPlusRapide,
  monsterDamageSkills,
  monsterOffensivePassives,
} from '../src/lib/damage';
import { contexteDegatsReels, contexteDegatsSansArtefacts, modificateursDuMonstre } from '../src/lib/contexteDegats';
import type { RealDamageContext } from '../src/lib/runeBuildOptim';
import { egal, ok, titre } from './outils';

const racine = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const dossier = resolve(racine, 'public/data/skills');

// L'assemblage de référence, un champ par ligne : celui que l'écran et la
// ligne de commande écrivaient chacun de leur côté avant le producteur.
function aLaMain(detail: DetailMonstre | null) {
  return {
    passifs: monsterOffensivePassives(detail),
    critSiPlusRapide: monsterCritSiPlusRapide(detail),
    bonusDegatsSelonVit: monsterBonusDegatsSelonVit(detail),
    bonusDegatsStack: monsterBonusDegatsStackable(detail),
    monsterWide: {
      critRateSelonVit: monsterCritRateSelonVit(detail) ?? undefined,
      bonusStatFixe: monsterBonusStatFixe(detail) ?? undefined,
      bonusFixeCiblePvMax: monsterBonusFixeCiblePvMax(detail) ?? undefined,
      bonusEcartDef: monsterBonusEcartDef(detail) ?? undefined,
      bonusFixeMaxHpPropre: monsterBonusFixeMaxHpPropre(detail) ?? undefined,
      bonusSacrifice: monsterBonusSacrifice(detail) ?? undefined,
      bonusParEffetCible: monsterBonusParEffetCible(detail) ?? undefined,
      bonusParEffetPropre: monsterBonusParEffetPropre(detail) ?? undefined,
      conditionsCombat: monsterConditionsCombat(detail),
      combatStats: monsterCombatStatProfiles(detail),
      critInterdit: monsterCritInterdit(detail),
    },
    bonusDegatsConditionnel: monsterBonusDegatsConditionnel(detail),
    bonusDegatsSelonCr: monsterBonusDegatsSelonCr(detail),
    bonusDegatsSelonDef: monsterBonusDegatsSelonDef(detail),
    bonusSiAtqSeuil: monsterBonusSiAtqSeuil(detail),
  };
}

// Les champs que le contexte de note reçoit du monstre.
const CHAMPS_DU_CONTEXTE = [
  'passifs', 'critSiPlusRapide', 'bonusDegatsSelonVit', 'bonusDegatsStack', 'monsterWide',
  'bonusDegatsConditionnel', 'bonusDegatsSelonCr', 'bonusDegatsSelonDef', 'bonusSiAtqSeuil',
] as const;

export default function testContexteDegats() {
  titre('Contexte de dégâts — le producteur rend, pour chaque fiche du corpus, l’assemblage écrit à la main');
  const fichiers = readdirSync(dossier).filter((f) => f.endsWith('.json'));
  const ecarts: string[] = [];
  // Combien de fiches portent chaque modificateur : un balayage où l'un d'eux
  // n'apparaîtrait jamais ne prouverait rien sur lui.
  const portes: Record<string, number> = {};
  const compter = (nom: string, porte: boolean) => {
    portes[nom] = (portes[nom] ?? 0) + (porte ? 1 : 0);
  };
  const fiches = fichiers.map((fichier) => ({
    fichier,
    detail: JSON.parse(readFileSync(resolve(dossier, fichier), 'utf8')) as DetailMonstre,
  }));
  // Une fiche qui porte un passif offensif et un sort calculable : son sort
  // sert de sort au contexte de chaque fiche (le contexte ne le lit pas, il le
  // transmet), et elle sert d'exemple détaillé plus bas.
  const exemple = fiches.find(({ detail }) => monsterOffensivePassives(detail).length > 0 && monsterDamageSkills(detail).some(estPrisEnCharge));
  ok(exemple != null, 'une fiche du corpus porte un passif offensif et un sort calculable');
  if (!exemple) return;
  const sort = monsterDamageSkills(exemple.detail).find(estPrisEnCharge)!;
  const reglage = { ...DEFAULT_DAMAGE_SETUP, enemyDef: 2345 };
  for (const { fichier, detail } of fiches) {
    const recu = modificateursDuMonstre(detail);
    const attendu = aLaMain(detail);
    // Le contexte de note, pas seulement les modificateurs : un champ lu dans
    // la fiche mais perdu à l'assemblage du contexte s'y voit.
    const contexte = contexteDegatsSansArtefacts(recu, sort, reglage, 'wind');
    for (const champ of CHAMPS_DU_CONTEXTE) {
      if (JSON.stringify(recu[champ]) !== JSON.stringify(attendu[champ])) ecarts.push(`${fichier} : ${champ}`);
      if (JSON.stringify(contexte[champ]) !== JSON.stringify(attendu[champ])) ecarts.push(`${fichier} : ${champ} (contexte)`);
    }
    // Les profils entiers, que la carte « Dégâts réels » affiche : les mêmes
    // objets que ceux groupés dans `monsterWide`.
    const groupes: [string, unknown, unknown][] = [
      ['critRateSelonVit', recu.critRateSelonVit, attendu.monsterWide.critRateSelonVit],
      ['bonusStatFixe', recu.bonusStatFixe, attendu.monsterWide.bonusStatFixe],
      ['bonusFixeCiblePvMax', recu.bonusFixeCiblePvMax, attendu.monsterWide.bonusFixeCiblePvMax],
      ['bonusEcartDef', recu.bonusEcartDef, attendu.monsterWide.bonusEcartDef],
      ['bonusFixeMaxHpPropre', recu.bonusFixeMaxHpPropre, attendu.monsterWide.bonusFixeMaxHpPropre],
      ['bonusSacrifice', recu.bonusSacrifice, attendu.monsterWide.bonusSacrifice],
      ['bonusParEffetCible', recu.bonusParEffetCible, attendu.monsterWide.bonusParEffetCible],
      ['bonusParEffetPropre', recu.bonusParEffetPropre, attendu.monsterWide.bonusParEffetPropre],
    ];
    for (const [nom, entier, groupe] of groupes) {
      if (JSON.stringify(entier ?? undefined) !== JSON.stringify(groupe)) ecarts.push(`${fichier} : ${nom} (profil entier)`);
      compter(nom, entier != null);
    }
    if (JSON.stringify(recu.conditionsCombat) !== JSON.stringify(attendu.monsterWide.conditionsCombat)) ecarts.push(`${fichier} : conditionsCombat`);
    if (JSON.stringify(recu.combatStats) !== JSON.stringify(attendu.monsterWide.combatStats)) ecarts.push(`${fichier} : combatStats`);
    if (recu.critInterdit !== attendu.monsterWide.critInterdit) ecarts.push(`${fichier} : critInterdit`);
    compter('passifs', recu.passifs.length > 0);
    compter('critSiPlusRapide', recu.critSiPlusRapide);
    compter('bonusDegatsSelonVit', recu.bonusDegatsSelonVit != null);
    compter('bonusDegatsStack', recu.bonusDegatsStack != null);
    compter('conditionsCombat', recu.conditionsCombat.length > 0);
    compter('combatStats', recu.combatStats.length > 0);
    compter('critInterdit', recu.critInterdit);
    compter('bonusDegatsConditionnel', recu.bonusDegatsConditionnel != null);
    compter('bonusDegatsSelonCr', recu.bonusDegatsSelonCr != null);
    compter('bonusDegatsSelonDef', recu.bonusDegatsSelonDef != null);
    compter('bonusSiAtqSeuil', recu.bonusSiAtqSeuil != null);
  }
  ok(fichiers.length > 3000, `le corpus entier est balayé (${fichiers.length} fiches)`);
  egal(ecarts.slice(0, 5), [], 'aucune fiche où le producteur s’écarte de l’assemblage à la main');
  const jamaisPortes = Object.entries(portes).filter(([, n]) => n === 0).map(([nom]) => nom);
  egal(jamaisPortes, [], 'chaque modificateur est porté par au moins une fiche : la comparaison le couvre');

  titre('Contexte de dégâts — sans fiche, aucun passif ni modificateur');
  egal(modificateursDuMonstre(null).passifs, [], 'aucun passif');
  egal(modificateursDuMonstre(null).monsterWide, { conditionsCombat: [], combatStats: [], critInterdit: false }, '`monsterWide` neutre');

  titre('Contexte de dégâts — le contexte de note reprend le sort, le réglage, l’élément et les artéfacts donnés');
  const artefacts = { ...ARTIFACT_DAMAGE_NEUTRE, brutPctAtk: 0.3 };
  const attendu: RealDamageContext = { profile: sort, setup: reglage, element: 'wind', artefacts, ...aLaMain(exemple.detail) };
  const recu = contexteDegatsReels(modificateursDuMonstre(exemple.detail), sort, reglage, 'wind', artefacts);
  egal(
    Object.keys(recu).sort(),
    Object.keys(attendu).sort(),
    `${exemple.fichier} : le contexte porte exactement les champs de l’assemblage à la main`,
  );
  for (const champ of Object.keys(attendu) as (keyof RealDamageContext)[]) {
    egal(recu[champ], attendu[champ], `${exemple.fichier} : ${champ}`);
  }
  ok(recu.setup === reglage && recu.profile === sort && recu.artefacts === artefacts, 'le sort, le réglage et les artéfacts sont transmis tels quels, sans copie');
  const sansArtefacts = contexteDegatsSansArtefacts(modificateursDuMonstre(exemple.detail), sort, reglage, 'wind');
  ok(!('artefacts' in sansArtefacts), 'le contexte sans artéfacts n’en porte pas');
  egal({ ...sansArtefacts, artefacts }, recu, 'le contexte complet est le contexte sans artéfacts, artéfacts ajoutés');
}
