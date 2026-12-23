import type { OptimizerState } from '../../src/hooks/useOptimizerState';
import type { UseOptimizerLists } from '../../src/hooks/useOptimizerLists';
import type { ExclusionSelector } from '../../src/lib/optimizerExclusion';
import { cleMemoireMembre } from '../../src/lib/optimizerMemberStorage';

// La mise en cohérence du membre et des leads ne tourne que si une de ses
// entrées a changé, y compris celles qui changent sans rendu.
export async function preuvesCoherenceOptimizer(b: {
  etat: () => OptimizerState;
  listes: () => UseOptimizerLists;
  geste: (faire: () => void) => Promise<void>;
  premier: ExclusionSelector;
  second: ExclusionSelector;
  passages: () => number;
  rendus: () => number;
  rafraichir: () => void;
  mettreEnAttente: (oui: boolean) => void;
}): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [], verifier = (oui: boolean, texte: string) => preuves.push([oui, texte]);
  const lead = () => b.listes().memories.get(cleMemoireMembre('a', b.premier))?.criteres.damageSetup.leaderSkill;
  const equipe = (amount: number) => [{ id: 'ea', listId: 'a', members: [b.premier, b.second],
    lead: { stat: 'Attack Speed', amount, area: 'Guild', element: null } }];
  await b.geste(() => { b.listes().setListContent('a', 'guilde'); b.listes().setTeams(equipe(24)); });
  verifier(lead()?.pct === 24, 'équipe créée : son lead est écrit chez le membre');

  // Un rendu de plus laisse passer celui qui revoit ce que le passage a écrit.
  await b.geste(b.rafraichir);
  const passages = b.passages(), rendus = b.rendus();
  for (let i = 0; i < 5; i++) await b.geste(b.rafraichir);
  await b.geste(() => b.etat().setResultsPage(3));
  await b.geste(() => b.etat().setRelicMinUpgrade(12));
  verifier(b.rendus() >= rendus + 7, `les gestes sans rapport ont bien rendu l'écran (${b.rendus() - rendus} rendus)`);
  verifier(b.passages() === passages, `aucun passage sans entrée changée (${b.passages() - passages})`);

  await b.geste(() => b.listes().setTeams(equipe(33)));
  verifier(b.passages() > passages && lead()?.pct === 33 && b.etat().damageSetup.leaderSkill?.pct === 33,
    'lead changé : la mémoire et le combat affiché suivent');

  // La revérification est une ref d'App.tsx : sa fin ne change aucune donnée.
  b.mettreEnAttente(true);
  await b.geste(() => b.listes().setTeams(equipe(19)));
  verifier(lead()?.pct === 33, 'revérification en attente : rien ne s’écrit');
  b.mettreEnAttente(false);
  await b.geste(b.rafraichir);
  verifier(lead()?.pct === 19, 'revérification finie, sans autre changement : le lead est rattrapé au rendu suivant');

  // La capture est une ref du hook : l'inclusion d'un membre déjà présent ne change aucune liste.
  await b.geste(() => { b.etat().setSourceSelector(b.second); b.etat().setSelectedId('2'); });
  verifier(b.etat().proprietaireCriteres === null, 'sélection hors liste : aucun propriétaire');
  await b.geste(() => b.etat().capturerMembre('a', b.second));
  await b.geste(b.rafraichir);
  verifier(b.etat().proprietaireCriteres?.com2usId === 10102, 'capture seule : consommée au rendu suivant');
  return preuves;
}
