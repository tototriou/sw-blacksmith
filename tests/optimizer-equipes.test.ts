import { egal, ok, titre } from './outils';
import type { LeaderSkill } from '../src/types';
import { appliquerCriteres, baseCompleteCriteres } from '../src/lib/criteresOptimizer';
import { LEADER_SKILL_STATS, LEADER_SKILL_VALEURS, resolvedLeaderSkill } from '../src/lib/damage';
import {
  equipeARunesValidees, creerEquipeOptimizer, ajouterMembreEquipeOptimizer, retirerMembreEquipeOptimizer,
  delierMembreOptimizer, dissoudreEquipeOptimizer, equipeApresFiltrageOptimizer,
  leadEffectifMembreOptimizer, synchroniserLeadsMembresOptimizer, type ContexteEquipesOptimizer,
} from '../src/lib/equipesOptimizer';
import type { ExclusionSelector, ValidatedBuild } from '../src/lib/optimizerExclusion';
import { cleMemoireMembre, type ContenuListeOptimizer, type EquipeOptimizer, type StockageOptimizer } from '../src/lib/optimizerMemberStorage';
import { sourcesComposition, stockageComposition } from './import-composition-fixtures';
import { fr } from '../src/i18n/fr';

const membres: ExclusionSelector[] = Array.from({ length: 7 }, (_, i) => ({ source: 'box', unitKey: String(i) }));
const lead: LeaderSkill = { stat: 'Attack Speed', amount: 24, area: 'General', element: null };
const equipe = (skill: LeaderSkill | null = lead): EquipeOptimizer =>
  ({ id: 'e1', listId: 'l1', members: membres.slice(0, 2), lead: skill && { ...skill } });
const stockageLead = (teams: EquipeOptimizer[], contenu: ContenuListeOptimizer = 'guilde') =>
  ({ teams, listContents: new Map<string, ContenuListeOptimizer>([['l1', contenu]]) });
const contexte = (teams: EquipeOptimizer[] = []): ContexteEquipesOptimizer => ({
  lists: [{ id: 'l1', name: 'Liste' }, { id: 'l2', name: 'Autre liste' }],
  members: ['l1', 'l2'].flatMap(listId => membres.map(selector => ({ listId, selector }))), teams,
});

// Attendus indépendants de la table de production.
const casesActivite: [string, ContenuListeOptimizer, string, 'oui' | 'non'][] = [
  ['GuildeGeneral', 'guilde', 'General', 'oui'],
  ['GuildeElement', 'guilde', 'Element', 'oui'],
  ['GuildeArena', 'guilde', 'Arena', 'non'],
  ['GuildeGuild', 'guilde', 'Guild', 'oui'],
  ['GuildeDungeon', 'guilde', 'Dungeon', 'non'],
  ['AreneGeneral', 'arene', 'General', 'oui'],
  ['AreneElement', 'arene', 'Element', 'oui'],
  ['AreneArena', 'arene', 'Arena', 'oui'],
  ['AreneGuild', 'arene', 'Guild', 'non'],
  ['AreneDungeon', 'arene', 'Dungeon', 'non'],
  ['DonjonGeneral', 'donjon', 'General', 'oui'],
  ['DonjonElement', 'donjon', 'Element', 'oui'],
  ['DonjonArena', 'donjon', 'Arena', 'non'],
  ['DonjonGuild', 'donjon', 'Guild', 'non'],
  ['DonjonDungeon', 'donjon', 'Dungeon', 'oui'],
  ['AutreGeneral', 'autre', 'General', 'oui'],
  ['AutreElement', 'autre', 'Element', 'oui'],
  ['AutreArena', 'autre', 'Arena', 'non'],
  ['AutreGuild', 'autre', 'Guild', 'non'],
  ['AutreDungeon', 'autre', 'Dungeon', 'non'],
];
export const verificationsOptimizerEquipesActivite: [string, () => void][] = casesActivite.map(([nom, contenu, area, attendu]) =>
  [`testOptimizerEquipesActivite${nom}`, () => {
    titre(`Optimizer · activité ${contenu}/${area}`);
    const e = equipe({ ...lead, area, element: area === 'Element' ? 'fire' : null });
    // Les six statistiques suivent la portée ; le modèle sourcé reste distinct d’un relevé en jeu.
    for (const stat of LEADER_SKILL_STATS) {
      e.lead!.stat = stat;
      const effectif = leadEffectifMembreOptimizer(stockageLead([e], contenu), 'l1', { ...membres[0] }, 'fire');
      if (attendu === 'oui') egal(effectif, { type: 'equipe', lead: { stat, pct: 24 } }, `${stat} : lead actif`);
      else {
        egal(effectif.type, 'aucun', `${stat} : aucun lead`);
        ok(effectif.type === 'aucun' && effectif.motif === 'porteeInactive', `${stat} : motif explicite`);
      }
    }
  }]);

export function testOptimizerEquipesElementsEtLeadPersonnel() {
  titre('Optimizer · élément du membre et retour aux critères personnels');
  const e = equipe({ ...lead, area: 'Element', element: 'fire' });
  const personnel = baseCompleteCriteres(undefined);
  personnel.damageSetup.leaderSkill = { stat: 'HP', pct: 33 };
  personnel.damageSetup.leaderSpeedPct = 19;
  const initial = structuredClone(personnel);
  const meme = leadEffectifMembreOptimizer(stockageLead([e]), 'l1', membres[0], 'fire');
  egal(resolvedLeaderSkill(appliquerCriteres(personnel, meme).damageSetup), { stat: 'Attack Speed', pct: 24 }, 'même élément : superposition du lead');
  const autre = leadEffectifMembreOptimizer(stockageLead([e]), 'l1', membres[0], 'water');
  ok(autre.type === 'aucun' && autre.motif === 'autreElement', 'élément différent : aucun avec motif');
  egal(resolvedLeaderSkill(appliquerCriteres(personnel, autre).damageSetup), null, 'aucun repli sur le moderne ou le legacy personnel');
  egal(leadEffectifMembreOptimizer(stockageLead([e]), 'l2', membres[0], 'fire'), { type: 'personnel' }, 'autre liste : lead personnel');
  egal(leadEffectifMembreOptimizer(stockageLead([e]), 'l1', membres[3], 'fire'), { type: 'personnel' }, 'membre hors équipe : personnel');
  const delie = delierMembreOptimizer([e], 'l1', membres[0], fr);
  egal(resolvedLeaderSkill(appliquerCriteres(personnel, leadEffectifMembreOptimizer(stockageLead(delie.teams), 'l1', membres[0], 'fire')).damageSetup), { stat: 'HP', pct: 33 }, 'délié : le membre suit de nouveau ses critères personnels');
  egal(personnel, initial, 'les critères personnels ne sont jamais modifiés');
}

export function testOptimizerEquipesLeadsNonCalculablesEtHorsListe() {
  titre('Optimizer · leads conservés sans calcul et valeur hors liste');
  for (const stat of ['Inconnue', null]) {
    const e = equipe({ ...lead, stat });
    const effectif = leadEffectifMembreOptimizer(stockageLead([e]), 'l1', membres[0], 'fire');
    ok(effectif.type === 'aucun' && effectif.motif === 'statSansEffet', `${stat} : aucun avec motif`);
    const cree = creerEquipeOptimizer(contexte(), e, fr);
    egal(cree.teams[0].lead, e.lead, `${stat} : donnée entière conservée`);
  }
  // RES et Précision : sans effet sur les dégâts, mais appliquées au membre,
  // pour « Plafonner l'efficience » qui compte le lead.
  for (const stat of ['Accuracy', 'Resistance'] as const) {
    const e = equipe({ ...lead, stat });
    egal(leadEffectifMembreOptimizer(stockageLead([e]), 'l1', membres[0], 'fire'), { type: 'equipe', lead: { stat, pct: lead.amount } },
      `${stat} : lead appliqué au membre`);
  }
  const e = equipe({ ...lead, amount: 27 });
  ok(!LEADER_SKILL_VALEURS['Attack Speed'].includes(27), 'fixture : valeur hors liste');
  egal(leadEffectifMembreOptimizer(stockageLead([e]), 'l1', membres[0], 'fire'), { type: 'equipe', lead: { stat: 'Attack Speed', pct: 27 } }, 'hors liste : aucun remplacement ni rejet');
  for (const amount of [NaN, Infinity, -1]) {
    e.lead!.amount = amount;
    const resultat = leadEffectifMembreOptimizer(stockageLead([e]), 'l1', membres[0], 'fire');
    ok(resultat.type === 'aucun' && resultat.motif === 'montantInvalide', 'montant invalide : aucun avec motif');
  }
  for (const area of ['Inconnue', 'toString']) {
    e.lead = { ...lead, area };
    const resultat = leadEffectifMembreOptimizer(stockageLead([e]), 'l1', membres[0], 'fire');
    ok(resultat.type === 'aucun' && resultat.motif === 'porteeInconnue', `${area} : portée inconnue sans effet`);
  }
  ok(leadEffectifMembreOptimizer(stockageLead([equipe(null)]), 'l1', membres[0], 'fire').type === 'aucun', 'équipe sans lead : aucun');
}

export const verificationsOptimizerEquipesCardinalites: [string, () => void][] = [0, 1, 2, 6, 7].map(nombre =>
  [`testOptimizerEquipesCardinalite${nombre}`, () => {
    titre(`Optimizer · cardinalité après filtrage ${nombre}`);
    const c = contexte();
    const resultat = equipeApresFiltrageOptimizer(c, { id: 'e1', listId: 'l1', members: membres.slice(0, nombre), lead }, fr);
    egal(resultat.equipe !== null, nombre >= 2 && nombre <= 6, 'équipe créée seulement de 2 à 6 membres');
    if (resultat.equipe) {
      egal(resultat.equipe.members.length, nombre, 'tous les membres sont liés');
      ok(!('contenu' in resultat.equipe), 'le contenu appartient à la liste');
      egal(resultat.equipe.lead, lead, 'portée du lead conservée');
      egal(resultat.rapport, [], 'aucun refus');
    } else {
      ok(resultat.rapport.some(m => m.includes('lead de la source n’est appliqué à personne')), 'absence d’équipe et de lead explicitement rapportée');
      const direct = creerEquipeOptimizer(c, { id: 'e1', listId: 'l1', members: membres.slice(0, nombre), lead }, fr);
      egal(direct.teams, [], 'création manuelle hors cardinalité refusée');
      ok(direct.rapport.length > 0, 'refus de cardinalité explicite');
      for (const membre of membres.slice(0, nombre)) egal(leadEffectifMembreOptimizer(stockageLead([]), 'l1', membre, 'fire'), { type: 'personnel' }, 'sans équipe : aucun lead de source superposé');
    }
    egal(c.teams, [], 'le producteur ne modifie pas les équipes reçues');
  }]);

export function testOptimizerEquipesOperationsEtExclusivite() {
  titre('Optimizer · opérations pures, cardinalités et appartenance');
  const c = contexte();
  const cree = creerEquipeOptimizer(c, { id: 'e1', listId: 'l1', members: membres.slice(0, 2) }, fr);
  egal(cree.rapport, [], 'création sans leader');
  egal(cree.teams[0].lead, null, 'lead facultatif');
  const complet = creerEquipeOptimizer(c, { ...equipe(), members: membres.slice(0, 6), leader: membres[0] }, fr);
  egal(complet.rapport, [], 'six membres et leader valides');
  const initial = structuredClone(complet.teams);
  const ajout = ajouterMembreEquipeOptimizer({ ...c, teams: cree.teams }, 'e1', membres[2], fr);
  egal(ajout.teams[0].members.length, 3, 'ajout du troisième membre');
  const sept = ajouterMembreEquipeOptimizer({ ...c, teams: complet.teams }, 'e1', membres[6], fr);
  egal(sept.teams, initial, 'septième membre refusé sans perte'); ok(sept.rapport.length > 0, 'septième membre : rapport');
  const lie = { ...c, teams: cree.teams };
  for (const creation of [
    { ...equipe(), id: 'e2' },
    { ...equipe(), members: [membres[2], membres[2]], id: 'e2' },
    { ...equipe(), members: [membres[2], membres[3]] },
    { ...equipe(), members: [membres[2], membres[3]], id: 'e2', leader: membres[5] },
    { ...equipe(), members: [membres[2], { source: 'box' as const, unitKey: 'absent' }], id: 'e2' },
    { ...equipe(), listId: 'absente', id: 'e2' },
  ]) {
    const refus = creerEquipeOptimizer(lie, creation, fr);
    egal(refus.teams, cree.teams, 'création invalide : équipes initiales conservées'); ok(refus.rapport.length > 0, 'refus dit');
  }
  ok(ajouterMembreEquipeOptimizer(lie, 'e1', membres[0], fr).rapport.length > 0, 'ajout du même membre refusé');
  ok(ajouterMembreEquipeOptimizer({ ...c, teams: [equipe(), { ...equipe(), id: 'e2', members: membres.slice(2, 4) }] }, 'e1', membres[2], fr).rapport.length > 0, 'ajout depuis une autre équipe refusé');
  const autreListe = creerEquipeOptimizer(lie, { ...equipe(), id: 'e2', listId: 'l2' }, fr);
  egal(autreListe.teams.length, 2, 'même sélecteur dans deux listes : indépendant');
  const retire = retirerMembreEquipeOptimizer(complet.teams, 'e1', { ...membres[0] }, fr);
  egal(retire.teams[0].members.length, 5, 'retrait d’un membre');
  egal(retire.teams[0].leader, undefined, 'leader retiré sans remplacement');
  egal(complet.teams, initial, 'retrait et ajout ne mutent pas les entrées');
  egal(dissoudreEquipeOptimizer(complet.teams, 'e1', fr).teams, [], 'dissolution');
  egal(c.members.length, 14, 'membres des listes intacts après dissolution');
  const inconnue = ajouterMembreEquipeOptimizer(lie, 'absente', membres[2], fr);
  egal(inconnue.teams, cree.teams, 'équipe absente : aucun ajout');
  ok(inconnue.rapport.length > 0, 'équipe absente : dit');
  ok(delierMembreOptimizer(cree.teams, 'l1', membres[5], fr).rapport.length > 0, 'délier un membre absent : dit');
  ok(dissoudreEquipeOptimizer(cree.teams, 'absente', fr).rapport.length > 0, 'dissoudre une équipe absente : dit');
  const source = { ...equipe(), leader: membres[0] };
  const copie = creerEquipeOptimizer(c, source, fr);
  const avant = structuredClone(source);
  if (copie.teams[0].members[0].source === 'box') copie.teams[0].members[0].unitKey = 'modifie';
  copie.teams[0].lead!.amount = 99;
  egal(source, avant, 'création détachée : sélecteurs, leader et lead sources intacts');
  egal(membres[0], { source: 'box', unitKey: '0' }, 'sélecteurs sources intacts');
}

export function testOptimizerEquipesRetraitEquipeDeDeux() {
  titre('Optimizer · retrait d’une équipe de deux et dissolution ciblée');
  const teams = [equipe(), { ...equipe(), id: 'e2', listId: 'l2' }];
  const initial = structuredClone(teams);
  const retire = retirerMembreEquipeOptimizer(teams, 'e1', membres[0], fr);
  egal(retire.teams, [teams[1]], 'équipe de deux dissoute ; autre liste préservée');
  ok(retire.rapport.some(m => m.includes('moins de deux')), 'dissolution explicitement rapportée');
  egal(delierMembreOptimizer(teams, 'l1', membres[0], fr), retire, 'délier utilise la même règle');
  egal(teams, initial, 'équipes initiales intactes');
}

export function testOptimizerEquipesCreationAvecOrphelines() {
  titre('Optimizer · création isolée et conflits contre les équipes orphelines');
  const ancienne = { ...equipe(), id: 'orpheline', listId: 'absente' };
  const c = contexte([ancienne]);
  const creation = { ...equipe(), id: 'nouvelle' };
  const r = creerEquipeOptimizer(c, creation, fr);
  egal(r.rapport, [], 'liste ancienne absente sans blocage de la création');
  egal(r.teams.length, 2, 'nouvelle équipe ajoutée');
  ok(r.teams[0] === ancienne, 'équipe ancienne conservée par référence');
  const collisionId = creerEquipeOptimizer(c, { ...creation, id: ancienne.id }, fr);
  ok(collisionId.teams === c.teams && collisionId.rapport.length > 0, 'identifiant réservé même par une équipe orpheline');
  const membreAbsent = { ...ancienne, listId: 'l1', members: [membres[0], { source: 'box' as const, unitKey: 'absent' }] };
  const conflit = creerEquipeOptimizer(contexte([membreAbsent]), creation, fr);
  ok(conflit.rapport.some(m => m.includes('déjà affecté')), 'membre existant réservé malgré un coéquipier absent');
  const independante = creerEquipeOptimizer(contexte([membreAbsent]), { ...creation, members: membres.slice(2, 4) }, fr);
  egal(independante.rapport, [], 'membre ancien absent sans blocage d’une équipe indépendante');
  ok(independante.teams[0] === membreAbsent, 'équipe avec membre absent conservée telle quelle');
}

export function testOptimizerEquipesAjoutEquipeOrphelineNeBloquePasEquipeSaine() {
  titre('Optimizer · une équipe orpheline ne bloque pas un geste sur une équipe saine');
  for (const orpheline of [
    { ...equipe(), id: 'ancienne', listId: 'absente' },
    { ...equipe(), id: 'ancienne', members: [membres[4], { source: 'box' as const, unitKey: 'absent' }] },
  ]) {
    const saine = equipe(), c = contexte([orpheline, saine]);
    const r = ajouterMembreEquipeOptimizer(c, saine.id, membres[2], fr);
    egal(r.rapport, [], 'ajout accepté sur la cible saine');
    egal(r.teams[1].members, membres.slice(0, 3), 'membre ajouté à la bonne équipe');
    ok(r.teams[0] === orpheline, 'équipe orpheline conservée telle quelle');
    const conflit = ajouterMembreEquipeOptimizer(c, saine.id, membres[4], fr);
    if (orpheline.listId === saine.listId) ok(conflit.rapport.length > 0 && conflit.teams === c.teams, 'exclusivité contre une équipe orpheline maintenue');
  }
}

export function testOptimizerEquipesSynchronisationLeadPersonnel() {
  titre('Optimizer · le lead d’équipe écrase le lead personnel et reste au départ');
  const data = sourcesComposition(), box = (n: number): ExclusionSelector => ({ source: 'box', unitKey: `box-${n}` });
  const personnel = baseCompleteCriteres(undefined);
  personnel.minStats = { spd: 200 };
  personnel.damageSetup.leaderSkill = { stat: 'HP', pct: 33 };
  personnel.damageSetup.leaderSpeedPct = 19;
  const memoire = (n: number, com2usId = 1000 + n) => [cleMemoireMembre('l1', box(n)),
    { listId: 'l1', selector: box(n), com2usId, criteres: structuredClone(personnel) }] as const;
  const stockage: StockageOptimizer = { ...stockageComposition(), lists: [{ id: 'l1', name: 'Liste' }, { id: 'l2', name: 'Autre' }],
    members: ['l1', 'l2'].flatMap(listId => [1, 2, 3, 4].map(n => ({ listId, selector: box(n) }))),
    memories: new Map([memoire(1), memoire(2), memoire(4, 9999)]),
    teams: [{ id: 'e1', listId: 'l1', members: [1, 2, 3, 4].map(box), lead: { ...lead, area: 'Element', element: 'fire' } },
      { id: 'e2', listId: 'l2', members: [box(1), box(2)], lead: { ...lead } }],
    listContents: new Map<string, ContenuListeOptimizer>([['l1', 'guilde'], ['l2', 'guilde']]) };
  const avant = structuredClone(stockage);
  const r = synchroniserLeadsMembresOptimizer(stockage, 'l1', data, fr);
  const setup = (n: number, listId = 'l1') => r.memories.get(cleMemoireMembre(listId, box(n)))?.criteres.damageSetup;
  egal(setup(1)?.leaderSkill, { stat: 'Attack Speed', pct: 24 }, 'même élément : le lead d’équipe écrase le lead personnel');
  egal(setup(1)?.leaderSpeedPct, undefined, 'ancien champ de VIT effacé avec lui');
  egal(r.memories.get(cleMemoireMembre('l1', box(1)))?.criteres.minStats, { spd: 200 }, 'les autres critères personnels restent');
  ok(!setup(2)?.leaderSkill && setup(2)?.leaderSpeedPct === undefined, 'lead inactif pour ce membre : lead personnel « Aucun »');
  const cree = r.memories.get(cleMemoireMembre('l1', box(3)));
  ok(cree?.com2usId === 1003 && cree.criteres.minStats.spd === undefined && cree.criteres.damageSetup.leaderSkill?.pct === 24,
    'membre sans mémoire : base complète créée avec le lead d’équipe');
  egal(r.memories.get(cleMemoireMembre('l1', box(4))), stockage.memories.get(cleMemoireMembre('l1', box(4))), 'espèce différente : mémoire conservée sans application');
  egal(r.ecrits, [box(1), box(2), box(3)], 'membres écrits, dans l’ordre de l’équipe');
  ok(!r.memories.has(cleMemoireMembre('l2', box(1))), 'une autre liste n’est pas synchronisée');
  egal(stockage, avant, 'stockage reçu jamais modifié');
  const encore = synchroniserLeadsMembresOptimizer({ ...stockage, memories: r.memories }, 'l1', data, fr);
  ok(encore.memories === r.memories && encore.ecrits.length === 0, 'seconde synchronisation sans écriture ni nouvelle référence');
  const depart = synchroniserLeadsMembresOptimizer({ ...stockage, memories: r.memories, teams: stockage.teams.slice(1) }, 'l1', data, fr);
  ok(depart.memories === r.memories && setup(1)?.leaderSkill?.pct === 24, 'quitter l’équipe ne restaure rien : le dernier lead d’équipe reste');
}

// « Enregistrer dans Mes équipes » depuis la bande : au moins un membre a des runes validées.
export function testOptimizerEquipesBuildsValidesPourMesEquipes() {
  titre('Optimizer — équipe prête pour Mes équipes : un membre aux runes validées suffit');
  const e = equipe();
  const build = (i: number, artifactIds?: number[], runeIds = [1, 2, 3, 4, 5, 6]): ValidatedBuild => ({ listId: 'l1', selector: membres[i], runeIds, ...(artifactIds ? { artifactIds } : {}) });
  egal(equipeARunesValidees(e, []), false, 'aucun build validé');
  egal(equipeARunesValidees(e, [build(0, [7, 8]), build(1, [9, 10])]), true, 'deux membres, runes et paire validées');
  egal(equipeARunesValidees(e, [build(0)]), true, 'un seul membre aux runes validées, sans artéfacts');
  egal(equipeARunesValidees(e, [build(0, [7, 8], [])]), false, 'un build validé sans rune ne compte pas');
  egal(equipeARunesValidees(e, [{ ...build(0), listId: 'l2' }]), false, 'un build validé dans une autre liste ne compte pas');
  egal(equipeARunesValidees({ ...e, members: [] }, [build(0)]), false, 'une équipe sans membre');
}
