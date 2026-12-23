import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';
async function verifier(nom: string, telephone = false) {
  titre(`rendu · équipes Optimizer — ${nom}${telephone ? ' au téléphone' : ' au bureau'}`);
  const { browser, page } = await navigateurOptimizer(telephone);
  try {
    const preuves = await page.evaluate(async nom => (globalThis as unknown as {
      bancOptimizer: { scenario: (nom: string) => Promise<[boolean, string][]> };
    }).bancOptimizer.scenario(nom), nom);
    ok(preuves.length > 0, 'scénario exécuté avec les vrais hooks');
    for (const [condition, texte] of preuves) ok(condition, texte);
  } finally { await browser.close(); }
}
export const testRenduOptimizerLeadEquipePersonnel = () => verifier('lead-equipe');
export const testRenduTelephoneOptimizerLeadEquipePersonnel = () => verifier('lead-equipe', true);
export const testRenduOptimizerDialogueEquipe = () => verifier('dialogue-equipe');
export const testRenduTelephoneOptimizerDialogueEquipe = () => verifier('dialogue-equipe', true);
export const testRenduOptimizerSpeedTuneOutil = () => verifier('speed-tune-outil');
export const testRenduTelephoneOptimizerSpeedTuneOutil = () => verifier('speed-tune-outil', true);
export const testRenduOptimizerOrdreEtTick = () => verifier('ordre-tick');
export const testRenduTelephoneOptimizerOrdreEtTick = () => verifier('ordre-tick', true);
export const testRenduOptimizerMesEquipesBande = () => verifier('mes-equipes-bande');
export const testRenduTelephoneOptimizerMesEquipesBande = () => verifier('mes-equipes-bande', true);
export const testRenduOptimizerCreationContenu = () => verifier('contenu-creation');
export const testRenduTelephoneOptimizerCreationContenu = () => verifier('contenu-creation', true);
export const testRenduOptimizerRechercheCreation = () => verifier('recherche-creation');
export const testRenduTelephoneOptimizerRechercheCreation = () => verifier('recherche-creation', true);
export const testRenduOptimizerEditionListe = () => verifier('edition-liste');
export const testRenduTelephoneOptimizerEditionListe = () => verifier('edition-liste', true);
export const testRenduOptimizerCompetencesListe = () => verifier('competences-liste');
export const testRenduTelephoneOptimizerCompetencesListe = () => verifier('competences-liste', true);
export const testRenduOptimizerCoherenceSansRelance = () => verifier('coherence');
export const testRenduOptimizerRefusIdentitePerime = () => verifier('refus-identite-perime');
export const testRenduTelephoneOptimizerRefusIdentitePerime = () => verifier('refus-identite-perime', true);
export const testRenduOptimizerRecetteLeadEquipe = () => verifier('recette-lead-equipe');
export const testRenduTelephoneOptimizerRecetteLeadEquipe = () => verifier('recette-lead-equipe', true);
export const testRenduOptimizerLeadAncienHorsEquipe = () => verifier('lead-ancien-hors-equipe');
export const testRenduTelephoneOptimizerLeadAncienHorsEquipe = () => verifier('lead-ancien-hors-equipe', true);
export const testRenduOptimizerContenuSansDeplacement = () => verifier('contenu-sans-deplacement');
export const testRenduTelephoneOptimizerContenuSansDeplacement = () => verifier('contenu-sans-deplacement', true);
export const testRenduOptimizerLigneListe = () => verifier('ligne-liste');
export const testRenduTelephoneOptimizerLigneListe = () => verifier('ligne-liste', true);
export const testRenduOptimizerCombatEffectifAffiche = () => verifier('combat-affiche');
export const testRenduTelephoneOptimizerCombatEffectifAffiche = () => verifier('combat-affiche', true);
