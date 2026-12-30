// Tests de rendu — la carte « Dégâts réels » et la liste des sous-propriétés
// d'artéfact quand un AUTRE écran que l'Optimizer les accueille (le
// Calculateur de dégâts) : l'adversaire est décrit par l'hôte, le coup normal
// et le coup critique sont montrés ensemble, et la liste porte ce que les
// artéfacts ont, pas un minimum exigé.

import ArtifactLinesEditor from '../../src/components/outils/ArtifactLinesEditor';
import DamageSetupCard from '../../src/components/outils/DamageSetupCard';
import { champDeLigne } from '../../src/lib/artifacts';
import { DEFAULT_DAMAGE_SETUP, monsterDamageSkills, resolveDamageSkill, type DamageSetup } from '../../src/lib/damage';
import { loadMonsterSkills } from '../../scripts/lib/skillsData';
import { setChoixLangue } from '../../src/hooks/useLangue';
import { egal, ok, titre } from '../outils';
import { rendre, texteVisible } from './outils-rendu';

const CASSIE = 19315;
const DEVILS_BULLET = 10115; // S3, lit la DEF de la cible

function carte(hote: { adversaireFourni?: boolean; sansModeCritique?: boolean }, setup: Partial<DamageSetup> = {}): string {
  const sorts = monsterDamageSkills(loadMonsterSkills(CASSIE));
  return rendre(
    <DamageSetupCard
      skills={sorts}
      resolved={resolveDamageSkill(sorts, DEVILS_BULLET)}
      passifs={[]}
      modificateursVit={[]}
      setup={{ ...DEFAULT_DAMAGE_SETUP, skillCom2usId: DEVILS_BULLET, ...setup }}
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
      combatStats={[]}
      seuilsPassifEivor={null}
      elementAttaquant={null}
      critInterdit={false}
      {...hote}
    />
  );
}

export function testRenduCarteDegatsAdversaireFourni() {
  titre('rendu · carte « Dégâts réels » — adversaire fourni par l’hôte, sans mode critique');

  const optimizer = carte({});
  const texteOptimizer = texteVisible(optimizer);
  ok(optimizer.includes('aria-label="Type du leader skill adverse"') && texteOptimizer.includes('Élément visé'),
    'précondition : dans l’Optimizer, la carte saisit l’adversaire (lead, stats, élément visé)');
  ok(texteOptimizer.includes('Coup critique') && texteOptimizer.includes('Non critique'), 'précondition : … et le mode de critique');
  ok(!texteOptimizer.includes('viennent de la fiche du défenseur'), '… sans la phrase de l’adversaire fourni');

  const fourni = carte({ adversaireFourni: true });
  const texteFourni = texteVisible(fourni);
  ok(texteFourni.includes('Adversaire Ses stats, son élément et ses PV restants viennent de la fiche du défenseur.'),
    'adversaire fourni : le bloc dit d’où viennent ses stats');
  ok(!fourni.includes('aria-label="Type du leader skill adverse"') && !fourni.includes('de base de l&#x27;adversaire'),
    '… ni lead ni tableau de stats à saisir');
  ok(!texteFourni.includes('Élément visé') && !fourni.includes('aria-label="Pourcentage de PV restants de l&#x27;adversaire"'),
    '… ni élément visé ni PV restants');
  ok(optimizer.includes('aria-label="Adversaire"') && !fourni.includes('aria-label="Adversaire"'),
    '… ni l’aide de la saisie de l’adversaire, qui n’a plus rien à expliquer');
  ok(texteFourni.includes('Coup critique'), 'l’adversaire fourni ne retire pas le mode de critique : deux réglages indépendants');
  ok(texteFourni.includes('Effets pendant le combat') === texteOptimizer.includes('Effets pendant le combat'),
    'le reste de la carte est le même');

  const deuxCoups = carte({ sansModeCritique: true });
  ok(!texteVisible(deuxCoups).includes('Non critique') && !texteVisible(deuxCoups).includes('Coup critique'),
    'sans mode critique : le choix « Critique / Non critique » disparaît');
  ok(deuxCoups.includes('aria-label="Type du leader skill adverse"'), '… et l’adversaire reste saisi : deux réglages indépendants');

  setChoixLangue('en');
  try {
    ok(texteVisible(carte({ adversaireFourni: true })).includes('Its stats, element and remaining HP come from the defender’s sheet.'),
      'la phrase de l’adversaire fourni en anglais');
  } finally {
    setChoixLangue('auto');
  }
}

const liste = (props: Partial<Parameters<typeof ArtifactLinesEditor>[0]>, lignes: { code: number; min: number }[]) =>
  rendre(<ArtifactLinesEditor lignes={lignes} onChange={() => {}} {...props} />);
const options = (html: string) => [...html.matchAll(/<option value="(\d+)"/g)].map((m) => Number(m[1]));

export function testRenduLignesArtefactsSaisie() {
  titre('rendu · sous-propriétés d’artéfact — verrou de la recherche ou valeur portée');

  // 226 « ATQ/DEF » recouvre 204 et 205 ; 218 se compte en dixièmes.
  const lignes = [{ code: 226, min: 10 }, { code: 218, min: 0.6 }];
  const verrou = liste({}, lignes);
  const saisie = liste({ usage: 'saisie' }, lignes);
  const texteVerrou = texteVisible(verrou);
  const texteSaisie = texteVisible(saisie);

  ok(texteVerrou.startsWith('Sous-propriétés verrouillées 2 / 8'), 'verrou : le titre des sous-propriétés verrouillées, compteur sur 8');
  ok(texteSaisie.startsWith('Sous-propriétés des artéfacts 2 / 8'), 'saisie : le titre dit ce que les artéfacts portent, même compteur');
  ok(/aria-label="Minimum pour [^"]+"/.test(verrou) && !/aria-label="Valeur de /.test(verrou), 'verrou : chaque champ est un minimum');
  ok(/aria-label="Valeur de [^"]+"/.test(saisie) && !/aria-label="Minimum pour /.test(saisie), 'saisie : chaque champ est une valeur');
  ok(texteVerrou.includes('Compte uniquement cette forme'), 'verrou : l’avertissement des formes voisines (le verrou somme par code)');
  ok(!texteSaisie.includes('Compte uniquement cette forme'), 'saisie : pas d’avertissement, le calcul des dégâts compte toutes les formes');
  ok(texteSaisie.includes('max 50 % en cumulant les deux artéfacts') && texteVerrou.includes('max 50 % en cumulant les deux artéfacts'),
    'les plafonds sont les mêmes dans les deux usages');
  egal(saisie.match(/<input\b[^>]*aria-label="Valeur de [^"]*PV[^"]*"[^>]*>/)?.[0].match(/\svalue="([^"]*)"/)?.[1], '0.6',
    'saisie : une ligne en dixièmes garde sa valeur (0,6 %)');

  // Le plancher et la précision du champ : le geste ne se rend pas au serveur, la règle se vérifie seule.
  egal([champDeLigne(226, 'verrou'), champDeLigne(218, 'verrou')], [{ min: 1, decimales: 0 }, { min: 1, decimales: 0 }],
    'verrou : 1 au moins, en entiers, quelle que soit la ligne');
  egal(champDeLigne(226, 'saisie'), { min: 0, decimales: 0 }, 'saisie : une ligne en points entiers descend à 0');
  egal(champDeLigne(218, 'saisie'), { min: 0, decimales: 1 }, 'saisie : la ligne en dixièmes (Dgts supp. en prop. des PV) se saisit au dixième');

  // Les lignes proposées à l'ajout.
  const toutes = options(liste({ usage: 'saisie' }, []));
  const filtrees = options(liste({ usage: 'saisie', proposable: (code) => code === 214 || code === 305 }, []));
  ok(toutes.length > 40 && toutes.includes(222), `précondition : sans filtre, tout le catalogue est proposé (${toutes.length})`);
  egal(filtrees.sort((a, b) => a - b), [214, 305], 'avec un filtre, seules ses lignes sont proposées');
  ok(texteVisible(liste({ usage: 'saisie', proposable: () => false }, lignes)).includes('max 50 %'),
    'une ligne déjà posée reste affichée, même hors du filtre');

  setChoixLangue('en');
  try {
    const anglais = liste({ usage: 'saisie' }, lignes);
    ok(texteVisible(anglais).startsWith('Artifact substats 2 / 8') && /aria-label="Value of [^"]+"/.test(anglais), 'saisie : titre et champs en anglais');
  } finally {
    setChoixLangue('auto');
  }
}
