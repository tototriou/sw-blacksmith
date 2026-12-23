// Régler le speed tune depuis l'Optimizer : l'outil rouvert sur un plan donne le
// plateau du plan, l'état sans plan, et le plan appliqué à l'équipe.
// Spec : docs/02-app/optimizer/feat-speed-tune-depuis-optimizer.md.
import { diagnostiquerSequence, simuler } from '../src/lib/speedTune';
import { leadPour, ligneVierge, tuneDe, uidReference, type Ligne } from '../src/lib/speedTuneLignes';
import { planDepuisSpeedTune, plateauDuPlan, planTient, type PlanSpeedTune } from '../src/lib/planSpeedTune';
import { appliquerPlanALEquipe, criteresAvecRepli, etatDepuisMembres, etatDepuisPlan, jugerApplication, ouvertureDeLEquipe, perdOrigine, setsAvecSwift, swiftAReporter, vitesseManquante, type EtatOutil } from '../src/lib/speedTuneDepuisPlan';
import { baseCompleteCriteres } from '../src/lib/criteresOptimizer';
import { CODE_206 } from '../src/lib/contrainteSpeedTune';
import type { ExclusionSelector } from '../src/lib/optimizerExclusion';
import { CONTENUS_LISTE_OPTIMIZER, type ContenuListeOptimizer } from '../src/lib/optimizerMemberStorage';
import type { ElementKey } from '../src/types';
import type { SpeedTuneEquipe } from '../src/lib/speedTuneEquipe';
import { A, B, C, E, analysees, bestiaire, choix, donnees, leads, lignesDe, ordre, planDe } from './plan-speed-tune.test';
import { egal, ok, titre } from './outils';

const actions = (t: ReturnType<typeof plateauDuPlan>) => simuler(t).actions.map((x) => `${x.id}@${x.tick}`).join(',');
function rouvert(plan: PlanSpeedTune): EtatOutil {
  const r = etatDepuisPlan(plan, donnees, bestiaire);
  if (!('lignes' in r)) throw new Error(JSON.stringify(r));
  return r;
}

export function testSpeedTuneDepuisPlanFidele() {
  titre('Speed tune depuis l’Optimizer · l’outil rouvert donne le plateau du plan');
  let accords = 0, n = 0;
  for (let a = 150; a <= 230; a += 16)
    for (let b = 110; b <= 200; b += 18)
      for (const c of [120, 190]) {
        const plan = planDe(analysees(lignesDe({ a, b, c, e: 150 })));
        const e = rouvert(plan);
        const outil = tuneDe(e.lignes, e.leads, donnees, e.choix);
        if (actions(outil) === actions(plateauDuPlan(plan, donnees, bestiaire))) accords++;
        n++;
      }
  egal(accords, n, `les ${n} plans rouverts donnent les mêmes actions que leur projection`);

  // Un plan sans sort choisi pour le lanceur : l'état ne lui en prête pas, l'analyse d'ouverture le fera.
  const sansChoix = planDepuisSpeedTune(lignesDe({ a: 200, b: 160, c: 150, e: 150 }), leads, { sort: {} }, ordre, donnees);
  if (!('plan' in sansChoix)) throw new Error('refus');
  const e = rouvert(sansChoix.plan);
  egal(e.choix.sort['allie:9001'], undefined, 'choix absent : laissé à l’analyse d’ouverture');
  egal(actions(tuneDe(e.lignes, e.leads, donnees, e.choix)), actions(plateauDuPlan(sansChoix.plan, donnees, bestiaire)), 'et le plateau reste celui du plan');
  egal([e.ordreRange, e.ordre], [true, ordre], 'ordre voulu du plan, rangé');

  // La référence revient telle quelle ; un monstre absent du bestiaire empêche l'ouverture.
  const ref: Ligne = { ...ligneVierge(E, 'ennemi'), uid: uidReference(A.id), runeSpeed: 150, reference: true };
  const avecRef = planDepuisSpeedTune([...lignesDe({ a: 200, b: 160, c: 150, e: 150 }), ref], leads, choix, ordre, donnees);
  if (!('plan' in avecRef)) throw new Error('refus');
  const r = rouvert(avecRef.plan).lignes.find((l) => l.uid === uidReference(A.id));
  ok(!!r?.reference && r.runeSpeed === 150, 'adversaire de référence : rendu tel quel, référence comprise');
  const reglee = planDepuisSpeedTune([...lignesDe({ a: 200, b: 160, c: 150, e: 150 }), { ...ref, reference: false }], leads, choix, ordre, donnees);
  if (!('plan' in reglee)) throw new Error('refus');
  const main = rouvert(reglee.plan).lignes.find((l) => l.uid === uidReference(A.id));
  ok(!main?.reference && main?.runeSpeed === 150, 'référence réglée à la main : rendue comme un adversaire à part entière, l’analyse ne la repose pas');
  ok(!('referenceReglee' in avecRef.plan.lignes.find((l) => l.uid === uidReference(A.id))!), 'référence intacte : rien de plus dans le plan');
  const manque = etatDepuisPlan(planDe(analysees(lignesDe({ a: 200, b: 160, c: 150, e: 150 }))), donnees, new Map([[A.id, A], [B.id, B], [E.id, E]]));
  egal(manque, { motif: 'monstre-introuvable', monsterId: C.id }, 'monstre absent du bestiaire : la modale ne s’ouvre pas');
}

export function testSpeedTuneDepuisMembres() {
  titre('Speed tune depuis l’Optimizer · sans plan, les membres de l’équipe');
  const e = etatDepuisMembres([
    { monster: A, entrees: { runeSpeed: 120, swift: true, sets: ['swift'], artefactBuff: 6 } },
    { monster: B, entrees: null },
  ], { amount: 24, area: 'Guild', element: null }, 'siege');
  egal(e.lignes.map((l) => [l.uid, l.runeSpeed, l.swift ?? false, l.artefactBuff]), [['allie:9001', 120, true, 6], ['allie:9002', null, false, null]],
    'build ou équipement : ses entrées ; sans équipement complet : vitesse à saisir');
  egal([e.leads.allie?.amount, e.leads.ennemi, e.ordreRange], [24, null, false], 'lead de l’équipe, aucun adversaire, ordre libre');
  egal(vitesseManquante(e.lignes)?.uid, 'allie:9002', '« Appliquer » refusé tant qu’une vitesse alliée manque');
  egal(vitesseManquante(e.lignes.map((l) => ({ ...l, runeSpeed: l.runeSpeed ?? 100 }))), null, 'saisie : accepté');

  // Deux exemplaires du même monstre : deux lignes, un plan, deux liens.
  const doubles = etatDepuisMembres([
    { monster: A, entrees: { runeSpeed: 120, swift: false, artefactBuff: 0 } },
    { monster: A, entrees: { runeSpeed: 110, swift: false, artefactBuff: 0 } },
    { monster: B, entrees: { runeSpeed: 100, swift: false, artefactBuff: 0 } },
  ], null, 'siege');
  egal(doubles.lignes.map((l) => [l.uid, l.runeSpeed]), [['allie:9001', 120], ['allie:9001~2', 110], ['allie:9002', 100]],
    'deux exemplaires : deux lignes, aucune supprimée');
  const plan = planDepuisSpeedTune(doubles.lignes, leads, {}, doubles.lignes.map((l) => l.uid), donnees);
  if (!('plan' in plan)) throw new Error(JSON.stringify(plan.refus));
  const s1: ExclusionSelector = { source: 'box', unitKey: 'a1' }, s2: ExclusionSelector = { source: 'box', unitKey: 'a2' }, s3: ExclusionSelector = { source: 'box', unitKey: 'b' };
  const monstreDe = (x: ExclusionSelector) => ((x as { unitKey: string }).unitKey === 'b' ? B.id : A.id);
  const { st } = appliquerPlanALEquipe(undefined, plan.plan, [s1, s2, s3], monstreDe, bestiaire);
  egal(st.membres.map((m) => [m.uid, (m.selector as { unitKey: string }).unitKey, m.repli.vitesseMin]),
    [['allie:9001', 'a1', A.stats.speed! + 120], ['allie:9001~2', 'a2', A.stats.speed! + 110], ['allie:9002', 'b', B.stats.speed! + 100]],
    'chaque exemplaire lié à sa ligne, dans l’ordre de l’équipe');
}

export function testSpeedTuneAppliquerALEquipe() {
  titre('Speed tune depuis l’Optimizer · appliquer le plan à l’équipe');
  const sa: ExclusionSelector = { source: 'box', unitKey: 'a' }, sb: ExclusionSelector = { source: 'box', unitKey: 'b' };
  const sc: ExclusionSelector = { source: 'box', unitKey: 'c' }, parti: ExclusionSelector = { source: 'box', unitKey: 'z' };
  const monstre = new Map([['a', A.id], ['b', B.id], ['c', C.id], ['z', C.id]]);
  const monstreDe = (s: ExclusionSelector) => monstre.get((s as { unitKey: string }).unitKey) ?? null;
  const plan = planDe(analysees(lignesDe({ a: 200, b: 160, c: 150, e: 150 })));
  const ancien: SpeedTuneEquipe = { plan: null, membres: [
    { uid: 'allie:9001', selector: sa, attache: false, repli: { vitesseMin: 1, effet206: 0 } },
    { uid: 'allie:9003', selector: parti, attache: true, repli: { vitesseMin: 250, effet206: 4 } },
  ] };
  const { st, replis } = appliquerPlanALEquipe(ancien, plan, [sa, sb, sc], monstreDe, bestiaire);
  egal(st.plan, plan, 'le nouveau plan remplace l’ancien');
  egal(st.membres.map((m) => [m.uid, (m.selector as { unitKey: string }).unitKey, m.attache]), [['allie:9001', 'a', false], ['allie:9002', 'b', true], ['allie:9003', 'c', true]],
    'lien gardé avec son état ; lien d’un membre retiré tombé ; lignes libres affectées par monstre, attachées');
  egal(st.membres[0]!.repli, { vitesseMin: 105 + 200, effet206: 0 }, 'repli suivant la ligne');
  egal(replis, [], 'membre retiré de l’équipe : aucun critère à poser chez lui');

  // Un membre attaché dont le monstre a quitté « Ton équipe » : son repli se pose.
  const sansC = planDepuisSpeedTune(lignesDe({ a: 200, b: 160, c: 150, e: 150 }).filter((l) => l.uid !== 'allie:9003'), leads, choix, ['allie:9001', 'allie:9002'], donnees);
  if (!('plan' in sansC)) throw new Error('refus');
  const apres = appliquerPlanALEquipe(st, sansC.plan, [sa, sb, sc], monstreDe, bestiaire);
  egal(apres.st.membres.map((m) => m.uid), ['allie:9001', 'allie:9002'], 'membre sans ligne : lien retiré');
  egal(apres.replis.map((r) => [(r.selector as { unitKey: string }).unitKey, r.vitesseMin]), [['c', 102 + 150]], 'attaché : ses valeurs de repli se posent comme par « Détacher »');
  ok(planTient(apres.st.plan!, donnees, bestiaire) !== null, 'le plan appliqué se juge');
}

export function testSpeedTuneSwiftReporte() {
  titre('Speed tune depuis l’Optimizer · Rapidité reportée dans les sets recherchés');
  const intacts = ['swift', 'will'];
  ok(setsAvecSwift(intacts, true, false) === intacts, 'déjà recherchée : rien ne change');
  egal(setsAvecSwift([], true, false), ['swift'], 'aucun set : Rapidité');
  egal(setsAvecSwift(['will'], true, false), ['will', 'swift'], 'elle tient avec le set choisi : ajoutée');
  egal(setsAvecSwift(['violent', 'will'], true, false), ['swift', 'will'], 'elle ne tient pas : elle passe devant, le set de deux runes reste');
  egal(setsAvecSwift(['will', 'shield', 'revenge'], true, false), ['swift', 'will'], 'trois sets de deux : le premier qui tient reste');
  egal(setsAvecSwift(['swift', 'will'], false, true), ['will'], 'décochée, portée par le plan précédent : retirée');
  const main = ['swift', 'will'];
  ok(setsAvecSwift(main, false, false) === main, 'décochée, jamais portée par le plan : choisie à la main, elle reste');

  const sa: ExclusionSelector = { source: 'box', unitKey: 'a' }, sb: ExclusionSelector = { source: 'box', unitKey: 'b' };
  const avec = (swift: string[]) => {
    const p = planDe(analysees(lignesDe({ a: 200, b: 160, c: 150, e: 150 })));
    return { ...p, lignes: p.lignes.map((l) => ({ ...l, swift: swift.includes(l.uid) })) };
  };
  const repli = { vitesseMin: null, effet206: 0 };
  const st = (plan: PlanSpeedTune, attacheB: boolean): SpeedTuneEquipe => ({ plan, membres: [
    { uid: 'allie:9001', selector: sa, attache: true, repli }, { uid: 'allie:9002', selector: sb, attache: attacheB, repli }] });
  egal(swiftAReporter(undefined, st(avec(['allie:9001']), true)), [{ selector: sa, swift: true, avant: false }, { selector: sb, swift: false, avant: false }],
    'chaque membre attaché suit sa ligne');
  egal(swiftAReporter(st(avec(['allie:9001']), true), st(avec(['allie:9002']), false)), [{ selector: sa, swift: false, avant: true }],
    'membre détaché : laissé à ses critères');
}

export function testSpeedTuneJugerApplication() {
  titre('Speed tune depuis l’Optimizer · « Appliquer à l’équipe » jugé');
  const lignes = analysees(lignesDe({ a: 200, b: 160, c: 150, e: 150 }));
  const tient = planTient(planDe(lignes), donnees, bestiaire).ok;
  const r = jugerApplication(lignes, leads, choix, ordre, donnees, bestiaire, tient, 'siege');
  ok('plan' in r && !r.verdictDifferent, 'verdict de l’écran celui du plan : appliqué sans question');
  ok('plan' in r && !('contenu' in r.plan), 'un plan de siège n’écrit pas son contenu (il reste celui d’avant le champ)');
  const enRta = jugerApplication(lignes, leads, choix, ordre, donnees, bestiaire, tient, 'rta');
  ok('plan' in enRta && enRta.plan.contenu === 'rta', 'un plan de RTA emporte son contenu');
  if ('plan' in enRta) egal(rouvert(enRta.plan).contenu, 'rta', 'rouvert dans l’outil, il revient en RTA');
  if ('plan' in r) egal(rouvert(r.plan).contenu, 'siege', 'un plan sans contenu se rouvre en siège');
  const autre = jugerApplication(lignes, leads, choix, ordre, donnees, bestiaire, !tient, 'siege');
  ok('plan' in autre && autre.verdictDifferent, 'verdict différent : confirmation demandée');
  // Une vitesse changée sans relancer l'analyse : l'écran garde ses cases d'avant,
  // le plan rejoue les sorts à leurs nouveaux ticks. Le geste le voit quand les
  // deux verdicts divergent.
  let divergences = 0, justes = 0, n = 0;
  for (let base = 150; base <= 230; base += 20) for (const b of [110, 160, 200]) for (let a = 120; a <= 260; a += 7) {
    const changees = analysees(lignesDe({ a: base, b, c: 150, e: 150 })).map((l) => (l.uid === 'allie:9001' ? { ...l, runeSpeed: a } : l));
    const ecran = diagnostiquerSequence(tuneDe(changees, leads, donnees, choix), ordre).ok;
    const j = jugerApplication(changees, leads, choix, ordre, donnees, bestiaire, ecran, 'siege');
    if (!('plan' in j)) continue;
    n++;
    const differe = planTient(j.plan, donnees, bestiaire).ok !== ecran;
    if (differe) divergences++;
    if (j.verdictDifferent === differe) justes++;
  }
  ok(divergences > 0 && justes === n, `vitesse changée sans analyse : ${divergences} verdict(s) divergent(s), tous signalés`);
  const sansVitesse = jugerApplication(lignes.map((l) => (l.uid === 'allie:9002' ? { ...l, runeSpeed: null } : l)), leads, choix, ordre, donnees, bestiaire, tient, 'siege');
  egal('manque' in sansVitesse && sansVitesse.manque.uid, 'allie:9002', 'vitesse alliée manquante : refusé avant le constructeur');
  const seul = jugerApplication(lignes.filter((l) => l.uid === 'allie:9001'), leads, choix, ['allie:9001'], donnees, bestiaire, tient, 'siege');
  egal('refus' in seul && seul.refus.motif, 'membres-insuffisants', 'refus du constructeur : rendu tel quel');
  const plan = planDe(lignes);
  ok(!perdOrigine(plan) && !perdOrigine(null), 'plan sans ligne recalculée : rien à dire');
  ok(perdOrigine({ ...plan, lignes: plan.lignes.map((l) => (l.uid === 'allie:9001' ? { ...l, runeSpeed: l.runeSpeed + 1 } : l)) }),
    'ligne recalculée : « Appliquer remplace les valeurs d’origine » est dit');
}

export function testSpeedTuneOuvertureEquipe() {
  titre('Speed tune depuis l’Optimizer · ouverture d’une équipe et critères de repli');
  const sa: ExclusionSelector = { source: 'box', unitKey: 'a' }, sb: ExclusionSelector = { source: 'box', unitKey: 'b' }, perdu: ExclusionSelector = { source: 'box', unitKey: 'x' };
  const membreDe = (s: ExclusionSelector) => {
    const k = (s as { unitKey: string }).unitKey;
    return k === 'a' ? { monster: A, entrees: null } : k === 'b' ? { monster: B, entrees: null } : null;
  };
  const vit = { stat: 'Attack Speed', amount: 24, area: 'Guild', element: null };
  const r = ouvertureDeLEquipe({ members: [sb, perdu, sa], lead: vit }, membreDe, bestiaire, 'guilde');
  ok('etat' in r && r.etat.lignes.map((l) => l.uid).join() === 'allie:9002,allie:9001' && r.etat.leads.allie?.amount === 24,
    'sans plan : membres résolus dans l’ordre de l’équipe, lead de vitesse de l’équipe');
  const pv = ouvertureDeLEquipe({ members: [sa, sb], lead: { ...vit, stat: 'HP' } }, membreDe, bestiaire, 'guilde');
  ok('etat' in pv && pv.etat.leads.allie === null, 'lead d’une autre stat : aucun lead allié');
  const plan = planDe(analysees(lignesDe({ a: 200, b: 160, c: 150, e: 150 })));
  const avecPlan = ouvertureDeLEquipe({ members: [sa, sb], lead: null, speedTune: { plan, membres: [] } }, membreDe, bestiaire, 'rta');
  ok('plan' in avecPlan && avecPlan.plan === plan, 'avec plan : le plan, au tick où il a été réglé, quel que soit le contenu de la liste');
  // Le tick et le lead suivent le contenu de la liste : ce que l'outil compte
  // vraiment pour un monstre (`leadPour`, règle du siège), jamais 0 pour un lead actif.
  const ouvert = (contenu: ContenuListeOptimizer | undefined, area: string, element: ElementKey | null = null) => {
    const o = ouvertureDeLEquipe({ members: [sa, sb], lead: { ...vit, area, element } }, membreDe, bestiaire, contenu);
    if (!('etat' in o)) throw new Error('état attendu');
    return { contenu: o.etat.contenu, lead: o.etat.lignes.map((l) => leadPour(o.etat.leads.allie, l)) };
  };
  egal([...CONTENUS_LISTE_OPTIMIZER, undefined].map((k) => ouvert(k, 'General').contenu), ['siege', 'siege', 'rta', 'siege', 'raid', 'siege', 'siege'],
    'tick de l’outil : celui du contenu de la liste, 7 % sans contenu');
  for (const k of [...CONTENUS_LISTE_OPTIMIZER, undefined]) {
    const actifs = ['General', 'Guild', 'Arena', 'Dungeon'].filter((area) => ouvert(k, area).lead.join() === '24,24');
    const attendus = k === 'guilde' ? ['General', 'Guild'] : k === 'arene' || k === 'rta' ? ['General', 'Arena'] : k === 'donjon' || k === 'raid' ? ['General', 'Dungeon'] : ['General'];
    egal(actifs, attendus, `${k ?? 'sans contenu'} : leads de vitesse comptés par l’outil`);
    egal(ouvert(k, 'Element', A.element).lead, [24, B.element === A.element ? 24 : 0], `${k ?? 'sans contenu'} : lead d’élément, pour son élément seul`);
  }
  egal(ouvertureDeLEquipe({ members: [sa], lead: null, speedTune: { plan, membres: [] } }, membreDe, new Map([[A.id, A]]), 'guilde'),
    { motif: 'monstre-introuvable', monsterId: B.id }, 'monstre du plan absent : refus');

  const c = { ...baseCompleteCriteres(undefined), minStats: { spd: 300, hp: 1 }, lignesVerrouillees: [{ code: CODE_206, min: 9 }, { code: 1, min: 2 }] };
  const pose = criteresAvecRepli(c, { vitesseMin: 250, verrou206: 4 });
  egal([pose.minStats, pose.lignesVerrouillees], [{ spd: 250, hp: 1 }, [{ code: 1, min: 2 }, { code: CODE_206, min: 4 }]], 'repli posé : VIT minimum et verrou 206');
  const vide = criteresAvecRepli(c, { vitesseMin: null, verrou206: null });
  egal([vide.minStats, vide.lignesVerrouillees], [{ hp: 1 }, [{ code: 1, min: 2 }]], 'repli vide : les deux champs retirés, le reste intact');
}

export const verificationsSpeedTuneDepuisPlan: [string, () => void][] = [
  testSpeedTuneDepuisPlanFidele, testSpeedTuneDepuisMembres, testSpeedTuneAppliquerALEquipe, testSpeedTuneSwiftReporte, testSpeedTuneJugerApplication, testSpeedTuneOuvertureEquipe,
].map((t) => [t.name, t]);
