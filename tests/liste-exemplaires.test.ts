import { readFileSync } from 'node:fs';
import { egal, ok, titre } from './outils';
import type { GearSet, Monster } from '../src/types';
import { exemplaireSuivantEspece, type ExclusionCandidate, type ExclusionSource, type OptimizerListMember } from '../src/lib/optimizerExclusion';
import { fr } from '../src/i18n/fr';

const monstre: Monster = { id: 14104, com2usId: 14104, name: 'Lushen', element: 'wind', stars: 6, naturalStars: 4,
  secondAwaken: false, image: null, stats: { hp: 0, attack: 0, defense: 0, speed: 0, critRate: 0, critDamage: 0, resistance: 0, accuracy: 0 }, leaderSkill: null };
const candidat = (unitKey: string): ExclusionCandidate => ({ selector: { source: 'box', unitKey }, monster: monstre, gear: { runes: [], artifacts: [] } as unknown as GearSet });

export function testListeExemplaires() {
  titre('Liste · exemplaire suivant par espèce, Box complète et non possédé en plus');
  const a = candidat('a'), b = candidat('b');
  const candidats: Record<ExclusionSource, ExclusionCandidate[]> = { box: [a, b], rta: [], 'siege-defense': [], 'siege-offense': [] };
  const membre = (c: ExclusionCandidate, listId = 'L'): OptimizerListMember => ({ listId, selector: c.selector });
  const suivant = (membres: OptimizerListMember[], listeId: string | null = 'L') => exemplaireSuivantEspece(monstre, candidats, membres, listeId, fr);
  egal(suivant([]).suivant, a.selector, 'exemplaire suivant : premier Box, même nu');
  egal(suivant([membre(a)]).suivant, b.selector, 'exemplaire suivant : premier absent dans l’ordre de la zone D');
  egal(suivant([membre(b)]).suivant, a.selector, 'ordre des membres sans influence');
  egal(suivant([membre(a, 'M')]).suivant, a.selector, 'autre liste sans influence');
  egal(suivant([membre(a), membre(b)], null).suivant, a.selector, 'sans liste : premier représentant');
  const rta = { ...a, selector: { source: 'rta' as const, monsterId: '14104' } };
  candidats.rta = [rta];
  egal(suivant([membre(rta)]).suivant, a.selector, 'membre RTA : Box encore ajoutable');
  candidats.box = [a];
  egal(suivant([membre(a)]).note, 'Lushen est déjà dans la liste · ajouter un exemplaire non possédé', 'un seul exemplaire Box, membre : note au singulier');
  candidats.box = [a, b];
  const enPlus = { source: 'unowned' as const, monsterId: '14104' };
  egal(suivant([membre(a), membre(b)]), { suivant: enPlus, note: 'Les 2 Lushen de ta Box sont dans la liste · ajouter un exemplaire non possédé' },
    'Box complète : un exemplaire non possédé en plus, annoncé ; aucun preset compté comme une copie Box');
  egal(suivant([membre(a), membre(b), { listId: 'L', selector: enPlus }]).suivant, { ...enPlus, copie: 2 },
    'Box complète et un non possédé : le suivant est numéroté');
  egal(suivant([membre(a), membre(b), { listId: 'M', selector: enPlus }]).suivant, enPlus, 'non possédé d’une autre liste sans influence');
  egal(suivant([membre(a), membre(b), { listId: 'L', selector: { ...enPlus, copie: 2 } }]).suivant, enPlus,
    'copie libérée : le premier numéro libre, sans numéro d’abord');
  egal(suivant([membre(a)]).note, null, 'exemplaire encore libre : aucune note');
  candidats.box = [];
  egal(suivant([]).suivant, rta.selector, 'sans Box : premier RTA');
  candidats.rta = [];
  const defense = { ...a, selector: { source: 'siege-defense' as const, teamId: 'd', slotIndex: 0 } };
  const offense = { ...a, selector: { source: 'siege-offense' as const, teamId: 'o', slotIndex: 0 } };
  candidats['siege-defense'] = [defense]; candidats['siege-offense'] = [offense];
  egal(suivant([]).suivant, defense.selector, 'sans Box ni RTA : Défenses avant Offenses');
  egal(suivant([membre(defense)]).suivant, offense.selector, 'sans Box : source suivante quand le premier représentant est membre');
  candidats['siege-defense'] = [];
  egal(suivant([]).suivant, offense.selector, 'sans défense : Offenses');
  candidats['siege-offense'] = [];
  const nonPossede = suivant([]).suivant!;
  egal(nonPossede, { source: 'unowned', monsterId: '14104' }, 'absent des quatre sources : non possédé');
  egal(suivant([]).note, null, 'non possédé : premier ajout sans note');
  egal(suivant([{ listId: 'L', selector: nonPossede }]), { suivant: { ...nonPossede, copie: 2 }, note: 'Lushen est déjà dans la liste · ajouter un exemplaire non possédé' },
    'espèce non possédée déjà membre : un second exemplaire, numéroté et annoncé');
  const ecran = readFileSync('src/components/outils/OptimizerSection.tsx', 'utf8');
  const chemin = ecran.slice(ecran.indexOf('function choisirExemplaire('), ecran.indexOf('const ligneMonstreTelephoneRef'));
  ok(chemin.includes('effacerResultats()') && chemin.includes('setSourceSelector(selector);'), 'transition même espèce : chemin partagé, résultats effacés');
  ok(chemin.includes('relicMainChoiceApresChangementExemplaire(c.relicMainChoice, relique, !autreEspece)'), 'transition : garde de cohérence de relique partagée');
  ok(ecran.includes('ficheDeReference = selectionAffichee?.gear'), 'Comparer reçoit la fiche affichée');
}
