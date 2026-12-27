// Tests de rendu — « Stats acquises en combat » (StatsCombatSaisie.tsx), le
// bloc que la carte « Dégâts réels » et le Calculateur de dégâts partagent.
//
// Ce que le bloc rend autour d'un réglage (qui nomme le passif, où va sa
// prose) vient de `renduStatsCombat`, exercé sur tout le corpus par
// tests/prose-stats-combat.test.ts ; ici, le bloc est rendu avec ce résultat,
// puis comparé à ce que la carte affiche pour les mêmes profils.

import DamageSetupCard from '../../src/components/outils/DamageSetupCard';
import StatsCombatSaisie from '../../src/components/outils/StatsCombatSaisie';
import {
  DEFAULT_DAMAGE_SETUP,
  monsterDamageSkills,
  resolveDamageSkill,
  type CombatStatProfile,
  type DamageSetup,
} from '../../src/lib/damage';
import { renduStatsCombat } from '../../src/lib/proseStatsCombat';
import { loadMonsterSkills } from '../../scripts/lib/skillsData';
import { setChoixLangue } from '../../src/hooks/useLangue';
import { egal, ok, titre } from '../outils';
import { rendre, texteVisible } from './outils-rendu';

// Profils de RENDU, pas des valeurs de jeu : un par forme de réglage du bloc.
const profil = (p: Partial<CombatStatProfile> & Pick<CombatStatProfile, 'skillCom2usId' | 'source' | 'label'>): CombatStatProfile => ({
  nom: `Passif ${p.skillCom2usId} (Passive)`,
  description: `Prose du passif ${p.skillCom2usId}.`,
  icone: null,
  ...p,
});

const COMPTEUR = profil({ skillCom2usId: 1, source: 'stacks', label: 'Cumuls du passif', max: 5 });
const SECOND_COMPTEUR = profil({ skillCom2usId: 1, source: 'buffsAllies', label: 'Buffs des alliés', max: 4 });
const TOUJOURS = profil({ skillCom2usId: 2, source: 'toujours', label: 'DEF +30 %' });
const ETAT = profil({ skillCom2usId: 3, source: 'toggle', label: 'État actif' });
const ETAT_PILOTE = profil({ skillCom2usId: 4, source: 'toggle', label: 'Condition remplie', togglePartageCondition: true });
const MALUS = profil({ skillCom2usId: 5, source: 'debuffsInverses', label: 'Malus inversés' });
const PROFILS = [COMPTEUR, SECOND_COMPTEUR, TOUJOURS, ETAT, ETAT_PILOTE, MALUS];

function bloc(profils: CombatStatProfile[], setup: Partial<DamageSetup> = {}, dejaAffiches: number[] = []): string {
  return rendre(
    <StatsCombatSaisie
      combatStats={profils}
      rendu={renduStatsCombat(profils, new Set())}
      clesToggleDejaAffichees={new Set(dejaAffiches)}
      setup={{ ...DEFAULT_DAMAGE_SETUP, ...setup }}
      maj={() => {}}
    />
  );
}

// Un interrupteur se nomme par son libellé, lu à côté de la glissière.
const interrupteurs = (html: string) =>
  [...html.matchAll(/<button\b([^>]*role="switch"[^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, contenu]) => ({
    nom: texteVisible(contenu),
    actif: /aria-checked="true"/.test(attrs),
  }));
const champ = (html: string, nom: string) => html.match(new RegExp(`<input\\b[^>]*aria-label="${nom}"[^>]*>`))?.[0] ?? '';
const valeur = (balise: string) => balise.match(/\svalue="([^"]*)"/)?.[1] ?? null;

export function testRenduStatsCombatSaisie() {
  titre('rendu · « Stats acquises en combat » — le bloc partagé');

  egal(bloc([]), '', 'aucun passif de stats : le bloc ne rend rien, pas même son titre');

  const html = bloc(PROFILS, { stackPersonnalise: { 1: 3 }, statsCombatActives: { 3: true }, defDebuff: true });
  const texte = texteVisible(html);
  ok(texte.startsWith('Stats acquises en combat'), 'le titre du bloc');

  // Un compteur ne nomme pas son passif : le nom se pose au-dessus, puis la prose, puis le champ.
  const nom = texte.indexOf('Passif 1');
  const prose = texte.indexOf('Prose du passif 1.');
  const libelle = texte.indexOf('Cumuls du passif');
  ok(nom >= 0 && nom < prose && prose < libelle, 'ordre : ce qui nomme le passif, puis sa prose, puis le champ de saisie');
  ok(!texte.includes('(Passive)'), 'le nom du passif sans la mention « (Passive) » de la donnée');
  egal(texte.split('Passif 1').length - 1, 1, 'deux compteurs d’une même compétence : le passif est nommé une fois');
  egal(texte.split('Prose du passif 1.').length - 1, 1, '… et sa prose rendue une fois');
  egal(valeur(champ(html, 'Cumuls du passif')), '3', 'le compteur lit le réglage (3 cumuls)');
  egal(valeur(champ(html, 'Buffs des alliés')), '0', 'un compteur sans réglage vaut 0');

  ok(texte.includes('Passif 2 DEF +30 % — toujours actif'), 'un passif toujours actif se nomme avec ce qu’il donne, sans réglage');
  ok(texte.indexOf('DEF +30 % — toujours actif') < texte.indexOf('Prose du passif 2.'), '… et sa prose le suit');

  const etats = interrupteurs(html);
  egal(etats.find((e) => e.nom === 'État actif'), { nom: 'État actif', actif: true }, 'un état s’active par un interrupteur, qui lit le réglage');
  egal(etats.find((e) => e.nom === 'Condition remplie'), { nom: 'Condition remplie', actif: false },
    'un état qui pilote aussi une condition garde son interrupteur tant qu’aucun autre bloc ne l’affiche');
  egal(etats.filter((e) => e.nom.startsWith('Malus')), [
    { nom: 'Malus ATQ subi', actif: false },
    { nom: 'Malus DEF subi', actif: true },
    { nom: 'Malus VIT subi', actif: false },
  ], 'malus inversés : un interrupteur par malus, qui lit le réglage');

  const pilote = bloc(PROFILS, {}, [4]);
  ok(!interrupteurs(pilote).some((e) => e.nom === 'Condition remplie'),
    'interrupteur déjà affiché par un autre bloc : il n’est pas répété ici');
  ok(texteVisible(pilote).includes('Condition remplie — piloté par le bouton du passif'), '… le bloc dit qui le pilote');

  // Un compteur de buffs propres compte ceux que le réglage pose déjà (buff ATQ).
  const buffs = profil({ skillCom2usId: 6, source: 'buffsPropres', label: 'Effets bénéfiques', max: 10 });
  egal(valeur(champ(bloc([buffs], { atkBuff: true, buffsPropresCount: { 6: 2 } }), 'Effets bénéfiques')), '3',
    'buffs propres : le total affiché compte le buff ATQ du réglage (2 autres + 1)');
}

export function testRenduStatsCombatSaisieAnglais() {
  titre('rendu · « Stats acquises en combat » — en anglais');
  setChoixLangue('en');
  try {
    const texte = texteVisible(bloc([TOUJOURS, MALUS]));
    ok(texte.startsWith('Stats gained in battle'), 'le titre en anglais');
    ok(texte.includes('— always active') && texte.includes('DEF reduction taken'), 'les mentions du bloc en anglais');
    ok(!/Stats acquises|toujours actif|Malus DEF subi/.test(texte), 'aucun texte français du bloc resté');
  } finally {
    setChoixLangue('auto');
  }
}

/**
 * La carte « Dégâts réels » affiche CE bloc, avec le rendu qu'elle calcule
 * (`renduStatsCombat`) : son HTML contient celui du bloc rendu seul pour les
 * mêmes profils et le même réglage.
 */
export function testRenduStatsCombatDansLaCarte() {
  titre('rendu · « Stats acquises en combat » — la carte « Dégâts réels » rend le bloc partagé');
  const CASSIE = 19315;
  const sorts = monsterDamageSkills(loadMonsterSkills(CASSIE));
  const skill = sorts[sorts.length - 1].skillCom2usId;
  const setup: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: skill, stackPersonnalise: { 1: 2 }, statsCombatActives: { 3: true } };
  const carte = (combatStats: CombatStatProfile[]) => rendre(
    <DamageSetupCard
      skills={sorts}
      resolved={resolveDamageSkill(sorts, skill)}
      passifs={[]}
      modificateursVit={[]}
      setup={setup}
      setSetup={() => {}}
      monstres={[]}
      chargement={false}
      etroit={false}
      critSiPlusRapide={false}
      bonusDegatsSelonVit={null}
      bonusDegatsStack={null}
      critRateSelonVit={null}
      bonusDegatsConditionnel={null}
      bonusParEffetCibleMonstre={null}
      bonusParEffetPropre={null}
      bonusSacrifice={null}
      conditionsCombatMonstre={[]}
      combatStats={combatStats}
      seuilsPassifEivor={null}
      elementAttaquant={null}
      critInterdit={false}
    />
  );
  const seul = bloc(PROFILS, setup);
  ok(seul.length > 0 && carte(PROFILS).includes(seul), 'la carte contient le bloc tel qu’il se rend seul, prose et réglages compris');
  ok(!texteVisible(carte([])).includes('Stats acquises en combat'), 'sans passif de stats, la carte n’affiche pas le bloc');
}
