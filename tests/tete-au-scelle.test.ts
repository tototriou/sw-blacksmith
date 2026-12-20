// La tête d'une grande sélection au scellé (`CorpsClassement.poserLaTete`,
// docs/03-developpeur/optimizer/moteur/pipeline.md) : les meilleures lignes
// classées d'abord, le classement complet derrière la file. Deux étages : la
// sélection seule (`meilleures`) contre un tri complet stable ; le classeur
// du Worker (différé, horloge virtuelle) contre le même classeur sans tête,
// dont il doit rejoindre l'état final exact.
import { SelectionDesMeilleurs } from '../src/lib/selectionMeilleurs';
import { LIGNES_PAR_BLOC, type BlocCandidats } from '../src/lib/candidatsCompacts';
import { CorpsClassement, reprendreSurMemoire, type InstantaneClassement, type PublicationClassement, type VueClassement } from '../src/lib/classementCompact';
import type { BuildCandidate, Objective } from '../src/lib/runeBuildOptim';
import type { ContexteResultat } from '../src/lib/contexteResultat';
import { mulberry32 } from '../scripts/lib/randomPool';
import { demandeClassementTest } from './classement-fixture';
import { fluxDeLignes, reference } from './selection-meilleurs.test';
import { egal, ok, titre } from './outils';

const BILAN = (n: number) => ({ explored: n, truncated: false, nearMissByCondition: [], globalNearMiss: null });
const ordinal = (c: BuildCandidate) => (c.runeIds[0] - 1) / 6;
const cle = (c: BuildCandidate) => c.runeIds.join(',');
const TETE = 3000;

function leve(f: () => void): boolean {
  try { f(); return false; } catch { return true; }
}

export function testTeteDeLaSelection() {
  titre('Tête de la sélection — les k premières lignes gardées par (note décroissante, arrivée), contre un tri complet stable');
  let cas = 0, faux = 0, reductions = 0, intactes = 0, flux = 0;
  const premieres: string[] = [];
  for (let graine = 1; graine <= 48; graine++) {
    const alea = mulberry32(700 + graine);
    const n = graine % 12 === 0 ? 0 : 1 + Math.floor(alea() * 9000), plafond = [1, 50, 700, 4000][graine % 4];
    // Peu de valeurs : des égalités partout, au rang de coupe compris ; ou beaucoup, pour des notes presque distinctes.
    const valeurs = graine % 3 ? 1 + Math.floor(alea() * 12) : 3000;
    const notes: (number | null)[] = Array.from({ length: n }, (_, i) => {
      const t = alea();
      if (t < 0.03) return null;
      if (t < 0.06) return NaN;
      if (t < 0.08) return t < 0.07 ? Infinity : -Infinity;
      const v = Math.floor(alea() * valeurs) - 3;
      return v === 0 && i % 2 ? -0 : v;
    });
    const blocs = fluxDeLignes(n, alea, [[1, 2, 3], [50, 700], [LIGNES_PAR_BLOC]][graine % 3]);
    const s = new SelectionDesMeilleurs(plafond, (c) => notes[ordinal(c)]);
    const comparer = (quand: string) => {
      const gardees = Array.from({ length: s.longueur }, (_, i) => notes[ordinal(s.lire(i))]), m = s.longueur;
      for (const k of new Set([0, 1, 20, m >> 1, Math.max(0, m - 1), m, m + 5])) {
        cas++;
        if (JSON.stringify(Array.from(s.meilleures(k))) === JSON.stringify(reference(gardees, k))) continue;
        faux++;
        if (premieres.length < 3) premieres.push(`graine ${graine}, ${quand}, k ${k} sur ${m} gardées`);
      }
    };
    // Avant toute réduction, entre deux réductions, puis scellée.
    const pas = Math.max(1, Math.floor(blocs.length / 4));
    blocs.forEach((b, i) => { s.recevoir([b]); if (i % pas === 0) comparer(`après le bloc ${i}`); });
    if (s.generation > 0) reductions++;
    s.scellerColonnes(n);
    comparer('scellée');
    flux++;
    // Lire la tête ne déplace rien : les lignes gardées restent celles de la sélection, dans l'ordre d'arrivée.
    if (JSON.stringify(Array.from({ length: s.longueur }, (_, i) => ordinal(s.lire(i)))) === JSON.stringify(reference(notes, plafond))) intactes++;
  }
  egal(faux, 0, `${cas} têtes sur ${flux} flux : exactement les k premières par (note, arrivée), ordinaux croissants${premieres.length ? ` — ${premieres.join(' ; ')}` : ''}`);
  ok(reductions > flux / 2, `avant et après des réductions (${reductions} flux réduits sur ${flux})`);
  egal(intactes, flux, 'la sélection n’est ni réordonnée ni réduite par la lecture de sa tête');

  const alea = mulberry32(3), s = new SelectionDesMeilleurs(50, (c) => ordinal(c) % 7);
  s.recevoir(fluxDeLignes(200, alea, [40]));
  ok(leve(() => s.meilleures(-1)) && leve(() => s.meilleures(1.5)), 'un nombre de lignes négatif ou non entier est refusé');
  s.scellerColonnes(200); s.liberer();
  ok(leve(() => s.meilleures(1)), 'après `liberer`, plus de tête : les notes sont rendues');
}

interface Cas { photo: ContexteResultat; vue: VueClassement; blocs: BlocCandidats[]; n: number; plafond: number }
function casDe(objective: Objective, optimiser: boolean, graine = 99, n = 20_000): Cas {
  const { photo, vue } = demandeClassementTest({ objective }, optimiser, false);
  return { photo, vue, n, plafond: 8000, blocs: fluxDeLignes(n, mulberry32(graine), [300, 700, 1500]) };
}
/** Ce que le test lit du classeur sans passer par ses publications. */
interface Prive { tete: { pret: boolean; complet: unknown } | null; flux: { blocsRecus: readonly unknown[] }; versions: { revisionDonnees: number } }
const prive = (corps: CorpsClassement) => corps as unknown as Prive;

/** Le classeur du Worker : différé, résolution dans le classeur, tête dès `seuilDeTete` lignes gardées. */
function nouveauCorps(seuilDeTete: number, differe = true) {
  const publications: InstantaneClassement[] = [];
  const corps = new CorpsClassement({ publier: (p) => { publications.push(p); }, resoudre: () => { throw new Error('Résolution distante sur le classement local'); },
    incident: (r) => { throw new Error(r); } }, differe, 'directe', seuilDeTete);
  return { corps, publications };
}
/**
 * Toute la recherche puis le scellé, menés par tranches sur une horloge
 * virtuelle jusqu'à ce que le classeur n'ait plus rien à faire. `entre` est
 * appelé juste avant le scellé (tour −1), juste après (tour 0), puis après
 * chaque tranche. Rend les publications d'après le scellé.
 */
function mener(corps: CorpsClassement, publications: InstantaneClassement[], cas: Cas, entre?: (tour: number) => void): InstantaneClassement[] {
  // Un quart de milliseconde par lecture de l'horloge : chaque tranche laisse du temps à la suite et au temps mort.
  let t = 0;
  const horloge = () => (t += 0.25);
  corps.ouvrir(cas.photo, 1, cas.vue, 1); corps.selectionner(1, cas.plafond);
  // Chaque bloc reçu, l'aperçu de la recherche va au bout : au scellé, un index d'aperçu est en place.
  cas.blocs.forEach((b, i) => { corps.ajouter(1, i, b); corps.activer(1); do { corps.tranche(horloge); } while (corps.travailEnCours); });
  const avant = publications.length;
  entre?.(-1);
  corps.sceller(1, cas.n, cas.blocs.length - 1, BILAN(cas.n));
  entre?.(0);
  for (let tour = 1; corps.tranche(horloge); tour++) {
    if (tour > 5_000_000) throw new Error('Classeur sans fin');
    entre?.(tour);
  }
  corps.publier(t + 1e6, true);
  return publications.slice(avant);
}
/** L'instantané sans ses compteurs de version, qui suivent le chemin parcouru. */
function sansVersions(p: InstantaneClassement | undefined) {
  if (!p) return null;
  const { versions: _versions, ...reste } = p;
  return reste;
}
function resume(p: PublicationClassement) {
  return { candidats: p.candidats.map(cle), base: p.base.map(cle), affichees: p.affichees.map(cle), notees: [...p.parBuild.keys()].sort(),
    confirmees: [...p.confirmeesSansNote].sort(), enAttente: p.enAttente };
}
const cartes = (p: InstantaneClassement | undefined) => p?.page.cartes.map((c) => cle(c.candidat)) ?? [];

export function testTeteAuScelle() {
  titre('Tête au scellé — les meilleures lignes d’abord, puis l’état exact du classeur sans tête');
  // PV effectifs : des notes presque toutes distinctes. Vitesse : des égalités par dizaines. Efficience : une seule note
  // (ce flux n'a pas de runes), la tête est alors les premières lignes arrivées. Sans dépassement : la sélection garde
  // tout le flux sans jamais se réduire, et l'aperçu de la recherche est encore en place au scellé.
  for (const [objective, objectif, n] of [['ehp', 'ehp', 20_000], ['vitesse', 'vitesse', 20_000], ['efficience', 'efficience', 20_000],
    ['ehp, plafond jamais dépassé', 'ehp', 8000]] as const) {
    const cas = casDe(objectif, false, 99, n);
    const temoin = nouveauCorps(Infinity);
    const sansTete = mener(temoin.corps, temoin.publications, cas);
    const attendu = temoin.corps.projection();

    const { corps, publications } = nouveauCorps(4000);
    let enTete: { tour: number; projection: PublicationClassement; source: number; publiees: number; reposee: boolean } | null = null, poseeAuScelle = false, revisionAvant = NaN;
    const apres = mener(corps, publications, cas, (tour) => {
      if (tour === -1) revisionAvant = prive(corps).versions.revisionDonnees;
      if (tour === 0) poseeAuScelle = prive(corps).tete !== null;
      const derniere = publications[publications.length - 1];
      if (!enTete && tour > 0 && derniere && derniere.bilan === null && derniere.comptes.recus === TETE && !corps.travailEnCours) {
        const posee = prive(corps).tete;
        // Une activation de plus, comme la recherche en envoie : sous la tête, elle ne repose rien.
        corps.activer(1);
        enTete = { tour, projection: corps.projection(), source: prive(corps).flux.blocsRecus.length, publiees: publications.length, reposee: prive(corps).tete !== posee };
      }
    });
    const tete = enTete as { tour: number; projection: PublicationClassement; source: number; publiees: number; reposee: boolean } | null;
    const premiereAvecBilan = apres.findIndex((p) => p.bilan !== null);
    ok(poseeAuScelle && tete !== null && premiereAvecBilan > 0, `${objective} : la tête est posée au scellé et se publie avant le bilan (tranche ${tete?.tour})`);
    ok(tete?.reposee === false, `${objective} : une activation reçue sous la tête ne la repose pas`);
    ok(apres.slice(0, premiereAvecBilan).every((p) => p.bilan === null && p.comptes.recus === TETE && p.filtre.comptes.trouvesMoteur === cas.plafond
      && (n > cas.plafond ? p.depassement?.trouves === n : p.depassement === null))
      && apres.slice(premiereAvecBilan).every((p) => p.bilan !== null && p.comptes.recus === cas.plafond),
    `${objective} : sous la tête, ${TETE} lignes classées sur ${cas.plafond} gardées, sans bilan ; le bilan part avec le classement complet`);
    ok(sansTete.length > 0 && sansTete.every((p) => p.bilan !== null), `${objective} : sans tête, rien ne se publie entre le scellé et le bilan`);
    // Sans file, la page suit l'ordre de base : la tête en est le début exact, page après page.
    egal(tete?.projection.affichees.map(cle), attendu.affichees.slice(0, TETE).map(cle), `${objective} : les ${TETE} lignes de la tête, dans l’ordre, sont le début du classement complet`);
    egal(cartes(publications[(tete?.publiees ?? 1) - 1]), attendu.affichees.slice(0, 20).map(cle), `${objective} : la page publiée sous la tête est la première page du classement complet`);
    ok((tete?.source ?? 0) > 0 && prive(corps).flux.blocsRecus.length === 0 && prive(corps).tete === null,
      `${objective} : la source reste lisible sous la tête (${tete?.source} blocs), et se libère avec le classement complet`);
    egal(sansVersions(publications[publications.length - 1]), sansVersions(temoin.publications[temoin.publications.length - 1]), `${objective} : même instantané final que sans tête`);
    egal(resume(corps.projection()), resume(attendu), `${objective} : mêmes builds, même ordre de base, même classement entier que sans tête`);
    // Les ordinaux d'une carte changent quand l'index change de lignes : à la tête, puis au classement complet.
    const revision = (p: InstantaneClassement | undefined) => p?.versions.revisionDonnees ?? NaN;
    ok(revision(apres[0]) > revisionAvant && revision(apres[premiereAvecBilan]) > revision(apres[premiereAvecBilan - 1]),
      `${objective} : la révision des données avance à la tête, puis au classement complet`);
    // L'ordre du fond se range une fois, derrière la file, sur les notes de la sélection : la tâche du classement complet le reprend.
    const [notes, comparaisons] = [corps.travail.notes, corps.travail.comparaisons], sans = temoin.corps.travail;
    ok(notes === sans.notes && comparaisons >= sans.comparaisons && comparaisons - sans.comparaisons <= sans.comparaisons / 2,
      `${objective} : aucune note de plus que sans tête (${notes}), et le seul tri de la tête en plus (${comparaisons} comparaisons contre ${sans.comparaisons})`);
  }

  titre('Tête au scellé — la file résout les meilleurs builds pendant que le classement complet se prépare');
  {
    const cas = casDe('ehp', true);
    const temoin = nouveauCorps(Infinity);
    mener(temoin.corps, temoin.publications, cas);
    const attendu = resume(temoin.corps.projection());
    const { corps, publications } = nouveauCorps(4000);
    let notees: string[] | null = null, publieesAvant = 0, publieeAvantLaTache: boolean | null = null;
    const apres = mener(corps, publications, cas, () => {
      const derniere = publications[publications.length - 1];
      if (!notees && prive(corps).tete && derniere?.bilan === null && derniere.page.cartes.length === 20 && !corps.travailEnCours) notees = resume(corps.projection()).notees;
      // La tranche qui lance la tâche du classement complet publie d'abord ce que la file a résolu.
      if (publieeAvantLaTache === null && prive(corps).tete?.pret) publieeAvantLaTache = publications.length > publieesAvant;
      publieesAvant = publications.length;
    });
    const premiereAvecBilan = apres.findIndex((p) => p.bilan !== null);
    const sousLaTete = apres.slice(0, premiereAvecBilan), finale = publications[publications.length - 1];
    const pleine = sousLaTete.find((p) => p.page.cartes.length === 20), lues = notees as string[] | null;
    ok(premiereAvecBilan > 0 && pleine !== undefined && lues !== null, `une page de cartes vérifiées se publie sous la tête, avant le bilan (${sousLaTete.length} publications sous la tête)`);
    // La file suit l'ordre du fond, dont la tête est le début : elle note d'abord ce que le classement complet lui aurait donné.
    // (Les notes résolues de ce flux sont toutes égales : la page elle-même s'ordonne par clé parmi les builds déjà notés,
    // dont ceux que l'aperçu a fait noter pendant la recherche.)
    ok(lues !== null && attendu.base.slice(0, 20).every((c) => lues.includes(c)) && lues.every((c) => attendu.notees.includes(c)),
      `les vingt premiers builds de l’ordre du fond du classement complet sont notés sous la tête (${lues?.length} notés alors, ${attendu.notees.length} à la fin)`);
    ok(cartes(pleine).every((c) => attendu.notees.includes(c)), 'ses cartes sont des builds que le classement complet note aussi');
    const derniereSousLaTete = sousLaTete[sousLaTete.length - 1], auBilan = apres[premiereAvecBilan];
    // Les confirmations en fond sont des drapeaux du magasin de la tête : perdues au passage, le compte retomberait aux seules notées.
    ok(derniereSousLaTete.comptes.confirmees > derniereSousLaTete.comptes.resolus - derniereSousLaTete.comptes.confirmees + 20 && auBilan.comptes.confirmees >= derniereSousLaTete.comptes.confirmees,
      `les builds confirmés sous la tête le restent au classement complet (${derniereSousLaTete.comptes.confirmees} sous la tête, ${auBilan.comptes.confirmees} au bilan)`);
    ok(publieeAvantLaTache === true && derniereSousLaTete.comptes.resolus > (pleine?.comptes.resolus ?? Infinity),
      `la page se publie à jour juste avant la tâche du classement complet, qui ne publie rien (${derniereSousLaTete.comptes.resolus} builds résolus)`);
    egal(sansVersions(finale), sansVersions(temoin.publications[temoin.publications.length - 1]), 'même instantané final que sans tête');
    egal(resume(corps.projection()), resume(temoin.corps.projection()), 'mêmes builds notés, mêmes builds confirmés, même classement que sans tête');
  }

  titre('Tête au scellé — dans le Worker, un résolveur qui tarde ne retient pas le classement complet');
  {
    // Résolution distante, comme dans le Worker : les demandes partent et restent sans réponse. La file n'est
    // donc ni au repos ni servie dans le classeur : seule la suite de la tête demande encore une tranche.
    const cas = casDe('ehp', true);
    const publications: InstantaneClassement[] = [];
    let demandes = 0;
    const corps = new CorpsClassement({ publier: (p) => { publications.push(p); }, resoudre: () => { demandes++; },
      incident: (r) => { throw new Error(r); } }, true, 'distante', 4000);
    corps.brancherVoies(1);
    const apres = mener(corps, publications, cas);
    ok(demandes > 0 && apres.some((p) => p.bilan === null) && apres[apres.length - 1]?.bilan != null && prive(corps).tete === null,
      `sans aucune réponse du résolveur (${demandes} demandes parties), le classement complet va au bout et le bilan se publie`);
  }

  titre('Tête au scellé — un geste de vue, pendant la préparation puis pendant la tâche du classement complet');
  for (const [nom, quand] of [['pendant la préparation', 'suite'], ['pendant la tâche du classement complet', 'pret']] as const) {
    const cas = casDe('ehp', false, 7);
    const autreVue: VueClassement = { ...cas.vue, tri: 'hp' };
    const temoin = nouveauCorps(Infinity);
    mener(temoin.corps, temoin.publications, cas, (tour) => { if (tour === 0) temoin.corps.changerVue(autreVue, 2, 2); });
    const { corps, publications } = nouveauCorps(4000);
    let fait = false, provisoire: InstantaneClassement | null = null;
    const apres = mener(corps, publications, cas, () => {
      const tete = prive(corps).tete;
      if (!fait && tete && (quand === 'suite' ? tete.complet !== null && !tete.pret : tete.pret)) { fait = true; corps.changerVue(autreVue, 2, 2); }
      const derniere = publications[publications.length - 1];
      if (fait && !provisoire && derniere?.vue.tri === 'hp' && derniere.bilan === null) provisoire = derniere;
    });
    ok(fait && apres.some((p) => p.bilan !== null), `${nom} : le geste est reçu sous la tête, le bilan arrive ensuite`);
    if (quand === 'suite') ok(provisoire !== null && (provisoire as InstantaneClassement).comptes.recus === TETE, `${nom} : la vue triée autrement se publie sur les ${TETE} lignes de la tête, sans bilan`);
    egal(sansVersions(publications[publications.length - 1]), sansVersions(temoin.publications[temoin.publications.length - 1]), `${nom} : même instantané final que sans tête sous la même vue`);
    egal(resume(corps.projection()), resume(temoin.corps.projection()), `${nom} : même classement entier que sans tête sous la même vue`);
  }

  titre('Tête au scellé — des bornes posées sous la tête qui masquent toutes ses lignes');
  {
    // Vitesse : la tête tient les VIT les plus hautes ; une VIT maximale sous la sienne ne laisse voir que des lignes hors d'elle.
    const cas = casDe('vitesse', false, 21);
    const vit = cas.blocs.flatMap((b) => Array.from(b.totaux[b.gabarits.findIndex((g) => g.key === 'spd')].subarray(0, b.longueur)));
    const gardees = reference(vit, cas.plafond).map((o) => vit[o]).sort((a, b) => b - a);
    const bornee: VueClassement = { ...cas.vue, bornes: { spd: { min: null, max: gardees[5000] } } };
    const temoin = nouveauCorps(Infinity);
    mener(temoin.corps, temoin.publications, cas, (tour) => { if (tour === 0) temoin.corps.changerVue(bornee, 2, 2); });
    const { corps, publications } = nouveauCorps(4000);
    let fait = false;
    const apres = mener(corps, publications, cas, () => {
      const tete = prive(corps).tete;
      if (!fait && tete && tete.complet !== null && !tete.pret) { fait = true; corps.changerVue(bornee, 2, 2); }
    });
    const sousBornes = apres.filter((p) => p.bilan === null && p.vue.bornes !== undefined), finale = publications[publications.length - 1];
    // Sans file, toute ligne reçue a ses valeurs définitives : les lignes masquées se comptent parmi les confirmées.
    ok(gardees[TETE - 1] > gardees[5000] && sousBornes.length > 0 && sousBornes.every((p) => p.page.cartes.length === 0 && p.filtre.comptes.masquesConfirmes === TETE),
      `sous la tête, les ${TETE} lignes sont masquées par la borne (${sousBornes.length} publications)`);
    ok(sousBornes.every((p) => p.filtre.vide === null), 'aucun verdict de vue vide tant que les lignes hors de la tête ne sont pas jugées');
    ok(finale.page.cartes.length === 20 && finale.filtre.vide === null, 'le classement complet montre les builds sous la borne');
    egal(sansVersions(finale), sansVersions(temoin.publications[temoin.publications.length - 1]), 'même instantané final que sans tête sous les mêmes bornes');
  }

  titre('Tête au scellé — une allocation refusée pendant le classement complet garde la tête');
  for (const [nom, quand] of [['pendant la préparation', 'suite'], ['pendant la tâche du classement complet', 'pret']] as const) {
    const cas = casDe('ehp', false, 11);
    const temoin = nouveauCorps(Infinity);
    mener(temoin.corps, temoin.publications, cas);
    const { corps, publications } = nouveauCorps(4000);
    let arret: { collecteEnCours: boolean } | null = null, fait = false;
    mener(corps, publications, cas, () => {
      const tete = prive(corps).tete;
      if (!fait && tete && (quand === 'suite' ? tete.complet !== null && !tete.pret : tete.pret)) { fait = true; arret = reprendreSurMemoire(corps, new RangeError('Array buffer allocation failed')); }
    });
    const finale = publications[publications.length - 1];
    egal(arret, { collecteEnCours: false }, `${nom} : l’arrêt sur la mémoire est repris, la collecte étant scellée`);
    egal([finale.arretMemoire, finale.comptes.recus, finale.bilan !== null], [{ gardes: TETE, trouves: cas.n }, TETE, true],
      `${nom} : la page garde les ${TETE} meilleures lignes, avec le bilan et l’avis de la mémoire`);
    egal(cartes(finale), temoin.corps.projection().affichees.slice(0, 20).map(cle), `${nom} : sa première page est celle du classement complet`);
    ok(prive(corps).tete === null && prive(corps).flux.blocsRecus.length === 0, `${nom} : le classement complet est abandonné, la source rendue`);
  }

  titre('Tête au scellé — une recherche libérée ou remplacée sous la tête');
  {
    const cas = casDe('ehp', false, 13);
    // Arrêt du premier `mener` dès que la préparation du classement complet a commencé.
    const sousLaTete = (suite: (corps: CorpsClassement, horloge: () => number) => void) => {
      const { corps, publications } = nouveauCorps(4000);
      let t = 0;
      const horloge = () => (t += 0.25);
      corps.ouvrir(cas.photo, 1, cas.vue, 1); corps.selectionner(1, cas.plafond);
      cas.blocs.forEach((b, i) => corps.ajouter(1, i, b));
      corps.sceller(1, cas.n, cas.blocs.length - 1, BILAN(cas.n));
      while (!prive(corps).tete?.complet) corps.tranche(horloge);
      suite(corps, horloge);
      return { corps, publications };
    };
    let encore = true;
    sousLaTete((corps, horloge) => { corps.liberer(); encore = corps.tranche(horloge); });
    ok(!encore, 'libérée sous la tête : le classeur n’a plus rien à faire');
    const petite = casDe('ehp', false, 17, 2000);
    const { corps, publications } = sousLaTete((corps, horloge) => {
      corps.ouvrir(petite.photo, 2, petite.vue, 2);
      petite.blocs.forEach((b, i) => corps.ajouter(2, i, b));
      corps.sceller(2, petite.n, petite.blocs.length - 1, BILAN(petite.n));
      for (let tour = 0; corps.tranche(horloge); tour++) if (tour > 5_000_000) throw new Error('Classeur sans fin');
    });
    const finale = publications[publications.length - 1];
    egal([prive(corps).tete, finale.versions.idRecherche, finale.comptes.recus, finale.bilan?.explored], [null, 2, petite.n, petite.n],
      'remplacée sous la tête : la recherche suivante se classe en entier, avec son bilan');
  }

  titre('Tête au scellé — sans objet : petite sélection, vue triée autrement, note absente, classeur non différé');
  const poseeAuScelle = (cas: Cas, seuilDeTete: number, differe = true) => {
    const { corps, publications } = nouveauCorps(seuilDeTete, differe);
    let posee = false;
    if (differe) mener(corps, publications, cas, (tour) => { if (tour === 0) posee = prive(corps).tete !== null; });
    else {
      corps.ouvrir(cas.photo, 1, cas.vue, 1); corps.selectionner(1, cas.plafond);
      cas.blocs.forEach((b, i) => corps.ajouter(1, i, b));
      corps.sceller(1, cas.n, cas.blocs.length - 1, BILAN(cas.n));
      posee = prive(corps).tete !== null;
    }
    return posee;
  };
  const ehp = casDe('ehp', false);
  ok(!poseeAuScelle(ehp, 8001), 'sous le seuil de lignes gardées : aucune tête');
  ok(!poseeAuScelle({ ...ehp, vue: { ...ehp.vue, tri: 'hp' } }, 4000), 'vue triée par une autre colonne que l’objectif lancé : aucune tête');
  ok(!poseeAuScelle({ ...ehp, vue: { ...ehp.vue, sens: 'asc' } }, 4000), 'vue croissante : aucune tête');
  ok(!poseeAuScelle({ ...ehp, vue: { ...ehp.vue, bornes: { hp: { min: 1, max: null } } } }, 4000), 'bornes actives au scellé : aucune tête');
  const sansNote = casDe('ehp', false);
  // Une note `NaN` parmi les premières lignes, que le premier bloc porte toujours : la sélection ne tient plus toutes les notes.
  sansNote.blocs[0].totaux[sansNote.blocs[0].gabarits.findIndex((g) => g.key === 'hp')][5] = NaN;
  ok(!poseeAuScelle(sansNote, 4000), 'une note absente dans la sélection : aucune tête, le classeur renote tout');
  ok(!poseeAuScelle(ehp, 4000, false), 'classeur non différé (CLI, classement local) : aucune tête');
  ok(poseeAuScelle(ehp, 8000), 'au seuil exact, la tête est posée');
}
