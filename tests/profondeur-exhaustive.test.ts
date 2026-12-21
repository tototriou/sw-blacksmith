import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { CorpsClassement, type InstantaneClassement } from '../src/lib/classementCompact';
import { ajouterObjetCandidat, creerColonnesCandidats, extraireBlocs } from '../src/lib/candidatsCompacts';
import { CAP_MAX, ESPACE_TOUT_MAX, PREMIER_PALIER, capDeProfondeur, espaceDesMoities, estProfondeur, etatExhaustif, filetDuPalier,
  parametresDuPalier, plafondDuPalier, profondeurPermise, profondeursOffertes, suiteExhaustive, type Palier, type PalierTermine } from '../src/lib/profondeurExhaustive';
import { MAX_COLLECTED, SLOT_FILTER_PRESETS, type BuildCandidate } from '../src/lib/runeBuildOptim';
import { buildOptimizerRecipe, parseOptimizerRecipe } from '../src/lib/optimizerRecipe';
import { DEFAULT_DAMAGE_SETUP } from '../src/lib/damage';
import { computeStats } from '../src/lib/stats';
import { fr } from '../src/i18n/fr';
import { resolveSlotFilterCap } from '../scripts/lib/recipeToSearchParams';
import { demandeClassementTest } from './classement-fixture';
import { monterRecherche } from './flux-candidats.test';
import { BASE, rune } from './relic-search.test';
import { egal, ok, titre } from './outils';

const FILET = 10 * 60 * 1000;
const EXTREME = SLOT_FILTER_PRESETS.find((p) => p.key === 'extreme')!.cap;
// Le palier qui suit Extrême quand l'espace est trop grand pour « toutes les runes ».
const PMAX: Palier = { rang: 1, cap: CAP_MAX, tout: false };
const fini = (p: Partial<PalierTermine>): PalierTermine =>
  ({ palier: PREMIER_PALIER, tronque: false, arrete: false, memoire: false, depasse: false, sansHeuristique: false, poolsSurs: null, ecouleMs: 1000, filetMs: FILET, ...p });

export function testProfondeurExhaustiveRegle() {
  titre('Optimizer · profondeur « Exhaustif » — paliers et règle d’arrêt');

  egal(PREMIER_PALIER, { rang: 0, cap: EXTREME, tout: false }, 'premier palier : Extrême');
  egal(CAP_MAX, 38_400, 'palier après Extrême, espace trop grand : 38 400 runes par emplacement');
  egal(capDeProfondeur('exhaustif'), CAP_MAX, '« Exhaustif » : le pré-filtrage de son dernier palier (estimation, scripts)');

  egal(suiteExhaustive(fini({})), { suivant: PMAX }, 'Extrême complet, une heuristique a joué, runes sûres inconnues : directement le palier le plus large');
  egal(suiteExhaustive(fini({ poolsSurs: [300, 300, 300, 300, 300, 300] })), { suivant: PMAX },
    'espace trop grand (54 millions) : directement le palier le plus large, sans palier intermédiaire');
  egal(suiteExhaustive(fini({ poolsSurs: [143, 215, 124, 94, 127, 98] })), { suivant: { rang: 1, cap: EXTREME, tout: true } },
    'espace de 5 millions de demi-builds : palier « toutes les runes »');
  egal(suiteExhaustive(fini({ poolsSurs: [50, 50, 1000, 10, 10, 10] })), { suivant: { rang: 1, cap: 1000, tout: true } },
    '« toutes les runes » : un pré-filtrage au-delà du plus grand emplacement');
  egal(espaceDesMoities([100, 100, 300, 100, 100, 300]), ESPACE_TOUT_MAX, 'espace : la somme des produits des deux moitiés');
  const auSeuil = suiteExhaustive(fini({ poolsSurs: [100, 100, 300, 100, 100, 300] }));
  ok('suivant' in auSeuil && auSeuil.suivant.tout, 'espace au seuil : « toutes les runes »');
  egal(suiteExhaustive(fini({ poolsSurs: [100, 100, 301, 100, 100, 300] })), { suivant: PMAX }, 'espace au-delà du seuil : le palier le plus large');
  egal(suiteExhaustive(fini({ palier: { rang: 1, cap: 300, tout: true }, sansHeuristique: true })), { fin: 'exhaustif' }, '« toutes les runes » complet : recherche exhaustive');
  egal(suiteExhaustive(fini({ palier: { rang: 1, cap: 300, tout: true }, poolsSurs: [1, 1, 1, 1, 1, 1] })), { fin: 'dernier' },
    '« toutes les runes » qui ne se dirait pas sans heuristique : rien au-delà, jamais une boucle');
  egal(suiteExhaustive(fini({ palier: PMAX, sansHeuristique: true })), { fin: 'exhaustif' }, 'palier le plus large complet sans heuristique : fin, recherche exhaustive');
  egal(suiteExhaustive(fini({ palier: PMAX, poolsSurs: [10, 10, 10, 10, 10, 10] })), { fin: 'dernier' },
    'palier le plus large complet, une heuristique a joué : fin, aucun palier de plus, même sur un petit espace');
  egal(suiteExhaustive(fini({ sansHeuristique: true })), { fin: 'exhaustif' }, 'Extrême déjà sans heuristique : fin dès le premier palier');
  egal(suiteExhaustive(fini({ tronque: true })), { fin: 'plafond' }, 'Extrême saturé : la série s’arrête là, ses builds restent');
  egal(suiteExhaustive(fini({ tronque: true, sansHeuristique: true })), { fin: 'plafond' }, 'tronqué : jamais exhaustif, même sans heuristique');
  egal(suiteExhaustive(fini({ tronque: true, palier: PMAX })), { garde: true, fin: 'plafond' }, 'palier saturé : le palier complet gardé fait le résultat');
  egal(suiteExhaustive(fini({ depasse: true })), { fin: 'plafond' }, 'Extrême au-delà du plafond : complet, ses meilleurs restent, la série s’arrête là');
  egal(suiteExhaustive(fini({ depasse: true, palier: PMAX, poolsSurs: [10, 10, 10, 10, 10, 10] })), { fin: 'plafond' },
    'palier au-delà du plafond : il fait le résultat (pas de repli sur le gardé), aucun palier de plus');
  egal(suiteExhaustive(fini({ depasse: true, sansHeuristique: true, palier: PMAX })), { fin: 'exhaustif' },
    'au-delà du plafond mais sans heuristique : ses meilleurs sont ceux de la recherche exacte');
  egal(suiteExhaustive(fini({ depasse: true, tronque: true, palier: PMAX, ecouleMs: FILET })), { garde: true, fin: 'temps' },
    'au-delà du plafond et coupé par le filet : le repli sur le gardé prime');
  egal(etatExhaustif(PMAX, 'plafond').resserrer, true, 'au-delà du plafond : l’écran demande de resserrer les critères');
  egal(suiteExhaustive(fini({ memoire: true, tronque: true, palier: PMAX })), { garde: true, fin: 'memoire' }, 'arrêt sur la mémoire : même repli, raison nommée');
  egal(suiteExhaustive(fini({ tronque: true, palier: PMAX, ecouleMs: FILET })), { garde: true, fin: 'temps' }, 'filet de temps écoulé : même repli');
  egal(suiteExhaustive(fini({ arrete: true, tronque: true, palier: PMAX })), { garde: true, fin: 'arret' }, '« Arrêter » : même repli');
  egal(suiteExhaustive(fini({ arrete: true, tronque: true })), { fin: 'arret' }, '« Arrêter » au premier palier : son résultat partiel');
  egal(suiteExhaustive(fini({ arrete: true, palier: PMAX })), { fin: 'arret' }, '« Arrêter » après la fin d’un palier complet : il fait le résultat');
  egal(suiteExhaustive(fini({ ecouleMs: FILET - 1 })), { suivant: PMAX }, 'aucun budget de temps : le suivant part tant que le filet n’est pas écoulé');

  egal(parametresDuPalier(PMAX), { slotFilterCap: CAP_MAX }, 'palier le plus large : son pré-filtrage, la rétention qui en dérive');
  egal(parametresDuPalier({ rang: 1, cap: 300, tout: true }), { slotFilterCap: 300, bucketCap: Infinity }, '« toutes les runes » : rétention sans limite');
  egal(filetDuPalier(0, FILET), FILET, 'premier palier : tout le filet');
  egal(filetDuPalier(90_000, FILET), FILET - 90_000, 'palier suivant : ce qu’il reste du filet de l’ensemble');
  egal(filetDuPalier(FILET + 5, FILET), 1, 'filet épuisé : 1 ms, jamais 0 ni négatif');
  egal(plafondDuPalier(1_000_000, 452_950), 547_050, 'palier lancé avec un palier gardé : le reste du plafond');
  egal(plafondDuPalier(1_000, 1_000), 1, 'plafond déjà pris par le gardé : 1, jamais 0');

  egal(etatExhaustif(PREMIER_PALIER, 'plafond', { palier: PMAX, raison: 'plafond' }).coupe, { palier: PMAX, raison: 'plafond' }, 'état : le palier coupé et sa raison');
  egal(etatExhaustif(PMAX, null, null, PREMIER_PALIER).affiche, PREMIER_PALIER, 'état : le palier gardé dont les résultats sont à l’écran pendant le palier en cours');
  egal(etatExhaustif(PMAX).affiche, null, 'état : rien de gardé par défaut');
  egal((['plafond', 'memoire', 'temps', 'arret', 'exhaustif', 'dernier', null] as const).map((f) => etatExhaustif(PREMIER_PALIER, f).resserrer),
    [true, true, false, false, false, false, false], 'resserrer les critères : sur le plafond de builds ou la mémoire seulement');

  egal(SLOT_FILTER_PRESETS.map((p) => capDeProfondeur(p.key)), SLOT_FILTER_PRESETS.map((p) => p.cap), 'un préréglage garde son pré-filtrage');
  ok(estProfondeur('exhaustif') && estProfondeur('moyen') && !estProfondeur('auto') && !estProfondeur(600), 'profondeurs acceptées : les préréglages et « exhaustif »');

  egal(profondeursOffertes(true), ['bas', 'moyen', 'haut', 'extreme', 'exhaustif'], 'application de bureau : « Exhaustif » après Extrême');
  egal(profondeursOffertes(false), ['bas', 'moyen', 'haut', 'extreme'], 'site : pas d’« Exhaustif »');
  egal(profondeurPermise('exhaustif', false), 'moyen', 'site : « Exhaustif » (recette, session) retombe sur Moyen');
  ok(profondeurPermise('exhaustif', true) === 'exhaustif' && profondeurPermise('haut', false) === 'haut', 'bureau : « Exhaustif » reste ; un préréglage reste partout');
}

export function testProfondeurExhaustiveRecette() {
  titre('Optimizer · profondeur « Exhaustif » — recette et CLI');
  const recette = (slotFilterPreset: string) => JSON.stringify({ ...buildOptimizerRecipe({ monsterCom2usId: 14104, monsterName: 'Camilla (test)',
    requirement: { sets: [], minStats: {} }, objective: 'efficience', damageSetup: DEFAULT_DAMAGE_SETUP, metric: 'eff', slotFilterPreset: 'bas',
    excludeUsedRunes: false, excludeUsedScope: 'rta', excludedSelectors: [], ignoreArtifacts: false, artifactMainByKind: {} }), slotFilterPreset });
  egal(parseOptimizerRecipe(recette('exhaustif'), fr).recipe?.slotFilterPreset, 'exhaustif', 'une recette « exhaustif » se relit telle quelle');
  ok(parseOptimizerRecipe(recette('600'), fr).recipe === null, 'un pré-filtrage de palier n’est pas une profondeur : recette refusée');
  egal(resolveSlotFilterCap('exhaustif'), CAP_MAX, 'CLI : « exhaustif » rend le dernier palier, comme l’estimation de l’écran');
  egal(resolveSlotFilterCap('haut'), 150, 'CLI : un préréglage, inchangé');
  let refus = '';
  try { resolveSlotFilterCap('x' as never); } catch (e) { refus = String(e); }
  ok(refus.includes('inconnu'), 'CLI : une profondeur inconnue est refusée');

  // L'écran : une closure de composant, contrôlée par sa source. Hors de
  // l'application de bureau, la recherche, l'estimation et l'export prennent
  // la profondeur permise, et l'import qui retire « Exhaustif » le dit.
  const ecran = readFileSync('src/components/outils/OptimizerSection.tsx', 'utf8').replace(/\r\n/g, '\n');
  for (const [extrait, quoi] of [
    ['const profondeur = profondeurPermise(slotFilterPreset, estBureau());', 'la profondeur permise, une fois'],
    ['const slotFilterCap = capDeProfondeur(profondeur);', 'l’estimation du pool'],
    ["{ exhaustif: profondeur === 'exhaustif' }", 'le lancement par paliers'],
    ['slotFilterPreset: profondeur,', 'l’export de la recette'],
    ['const profondeurRecette = profondeurPermise(recipe.slotFilterPreset, estBureau());', 'l’import de la recette'],
    ['(exhaustifRetire ? ` ${os.recette.exhaustifBureau}` : \'\')', 'l’avertissement d’import'],
  ] as const) ok(ecran.includes(extrait), `écran : ${quoi} (${extrait})`);
  ok(!/capDeProfondeur\(slotFilterPreset\)|exhaustif: slotFilterPreset === 'exhaustif'/.test(ecran), 'écran : aucune lecture de la profondeur brute pour chercher');
}

// Le vrai hook, Workers simulés : chaque palier est une recherche entière au
// pré-filtrage du palier, dans son propre classeur ; Extrême, complet, est
// gardé pendant le palier suivant, ses résultats à l'écran, et revient, sans
// relance, si celui-ci est coupé ; après Extrême, un seul palier.
export function testProfondeurExhaustiveHook() {
  titre('Optimizer · profondeur « Exhaustif » — paliers enchaînés par le hook de recherche');
  const banc = monterRecherche(), ancienWorker = globalThis.Worker;
  const candidats: BuildCandidate[] = Array.from({ length: 5 }, (_, i) => {
    const runes = Array.from({ length: 6 }, (__, j) => rune(1 + 6 * i + j, j + 1, [3, 10 + i], [[8, i]], 'violent'));
    return { runeIds: runes.map((r) => r.id), stats: computeStats({ base: BASE, runes, artifacts: [] }), effTotal: i };
  });
  const d = demandeClassementTest({ maxMs: FILET });
  // `n` builds : un palier coupé en a moins que le gardé, ce qui dit lequel fait le résultat.
  // `vue` : la dernière vue que l'écran a envoyée au classeur, dont la page publiée doit porter les versions.
  // `plafond` : au-delà du plafond, le classeur ne garde que les meilleurs (`selectionner`, message `selection` du Worker de recherche).
  const transport = (idRecherche: number, idDemande: number, tronque: boolean, n: number, sansHeuristique: boolean, poolsSurs: number[] | undefined, vue?: any,
    plafond?: number) => {
    let t!: InstantaneClassement;
    const corps = new CorpsClassement({ publier: (p) => { t = p; }, resoudre: () => {}, incident: () => {} });
    corps.ouvrir(d.photo, idRecherche, d.vue, idDemande);
    if (vue) corps.changerVue(vue.vue, vue.idVue, vue.idDemande);
    if (plafond !== undefined) corps.selectionner(idRecherche, plafond);
    const sortie = creerColonnesCandidats();
    for (const c of candidats.slice(0, n)) ajouterObjetCandidat(sortie, c);
    const bs = extraireBlocs(sortie); bs.forEach((b, i) => corps.ajouter(idRecherche, i, b));
    corps.sceller(idRecherche, n, bs.length - 1, { explored: 42, truncated: tronque, nearMissByCondition: [], globalNearMiss: null, sansHeuristique,
      ...(poolsSurs ? { poolsSurs } : {}) });
    corps.publier(0, true);
    return t;
  };
  const de = (motif: string) => banc.fils.filter((f: any) => f.url.pathname.includes(motif));
  const recherches = () => de('runeBuildOptim.worker');
  const vivants = (motif: string) => de(motif).filter((f: any) => !f.termine);
  // Le classeur à l'écran : le dernier vivant (un gardé est plus ancien que lui).
  const classeur = () => { const v = vivants('classement.worker'); return v[v.length - 1]; };
  // Ouvre le palier en attente chez le classeur, puis rend sa publication scellée.
  const finirPalier = async (tronque: boolean, n = candidats.length, sansHeuristique = false, poolsSurs?: number[], plafond?: number) => {
    const c = classeur(), ouvertures = c.envoyes.filter((m: any) => m.type === 'ouvrir'), ouverture = ouvertures[ouvertures.length - 1];
    c.onmessage({ data: { type: 'ouverte', versionSchema: 1, idRecherche: ouverture.idRecherche, idDemande: ouverture.idDemande } });
    const demande = recherches()[recherches().length - 1].envoyes.find((m: any) => m.type === 'recherche');
    const vues = c.envoyes.filter((m: any) => m.type === 'vue' && m.idRecherche === ouverture.idRecherche);
    // Une révision de plus que celle du classeur de test : une page sans bilan (révision 1) peut la précéder.
    const scellee = transport(ouverture.idRecherche, ouverture.idDemande, tronque, n, sansHeuristique, poolsSurs, vues[vues.length - 1], plafond);
    const publication = { ...scellee, versions: { ...scellee.versions, revisionPubliee: scellee.versions.revisionPubliee + 1 } };
    c.onmessage({ data: { type: 'publication', versionSchema: 1, publication } });
    await Promise.resolve();
    return { params: demande.params as { slotFilterCap: number; maxMs: number; maxCollected?: number; bucketCap?: number }, publication, classeur: c };
  };
  return (async () => {
    try {
      globalThis.Worker = banc.Fil as unknown as typeof globalThis.Worker;
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      egal(banc.rendre().exhaustif, etatExhaustif(PREMIER_PALIER), 'lancement : palier Extrême');
      const resolveurs = vivants('resolution.worker').length;
      const extreme = await finirPalier(false);
      ok(extreme.params.slotFilterCap === EXTREME && extreme.params.maxMs > FILET - 1000 && extreme.params.maxMs <= FILET && extreme.params.maxCollected === undefined
        && extreme.params.bucketCap === undefined,
        `palier Extrême : son pré-filtrage, tout le filet, plafond de la recherche (${JSON.stringify(extreme.params)})`);
      const apres = banc.rendre();
      ok(apres.status === 'running' && apres.result === null && isDeepStrictEqual(apres.exhaustif, etatExhaustif(PMAX, null, null, PREMIER_PALIER)),
        `Extrême complet, une heuristique a joué : toujours en cours, directement le palier le plus large, Extrême affiché (${apres.status}, ${JSON.stringify(apres.exhaustif)})`);
      ok(!extreme.classeur.termine && classeur() !== extreme.classeur, 'Extrême gardé : son classeur vit, le palier le plus large a le sien');
      ok(apres.classement === extreme.publication && apres.contexte?.recherche.slotFilterCap === EXTREME,
        'pendant le palier le plus large, la page d’Extrême reste à l’écran, avec sa photo');

      // Pendant le palier suivant, le gardé publie encore (sa file de résolution) : sa page s'affiche.
      const tardive = { ...extreme.publication, versions: { ...extreme.publication.versions, revisionPubliee: extreme.publication.versions.revisionPubliee + 1 } };
      extreme.classeur.onmessage({ data: { type: 'publication', versionSchema: 1, publication: tardive } });
      ok(banc.rendre().classement === tardive && banc.rendre().status === 'running', 'une page du gardé pendant le palier suivant s’affiche');
      // Une page du palier en cours, avant son bilan, attend : la page d'Extrême reste.
      const enCours = classeur(), ouverturePmax = enCours.envoyes.filter((m: any) => m.type === 'ouvrir').pop();
      enCours.onmessage({ data: { type: 'ouverte', versionSchema: 1, idRecherche: ouverturePmax.idRecherche, idDemande: ouverturePmax.idDemande } });
      // Révision 1 : la page scellée de `finirPalier` vient après elle.
      const pageEnCours = { ...tardive, bilan: null, versions: { ...tardive.versions, idRecherche: ouverturePmax.idRecherche, idDemande: ouverturePmax.idDemande,
        idVue: 1, revisionPubliee: 1 } };
      enCours.onmessage({ data: { type: 'publication', versionSchema: 1, publication: pageEnCours } });
      ok(banc.rendre().classement === tardive && banc.rendre().status === 'running', 'une page du palier en cours, avant son bilan, ne remplace pas celle d’Extrême');
      // L'écran change de tri : le gardé, à l'écran, la sert aussitôt ; le palier en cours aussi.
      const autreVue = { ...d.vue, page: 2 };
      banc.rendre().changerVue(autreVue);
      const vuesGarde = extreme.classeur.envoyes.filter((m: any) => m.type === 'vue');
      ok(vuesGarde.length === 1 && isDeepStrictEqual(vuesGarde[0].vue, autreVue) && enCours.envoyes.some((m: any) => m.type === 'vue' && isDeepStrictEqual(m.vue, autreVue)),
        'une vue changée pendant le palier suivant va au gardé, à l’écran, et au palier en cours');
      // Le palier le plus large sature : Extrême, gardé, fait le résultat ; rien ne se relance.
      const pmax = await finirPalier(true, 3);
      ok(pmax.params.slotFilterCap === CAP_MAX && pmax.params.bucketCap === undefined && pmax.params.maxMs > 0 && pmax.params.maxMs <= FILET,
        `palier le plus large : son pré-filtrage, la rétention qui en dérive, le reste du filet (${JSON.stringify(pmax.params)})`);
      egal(pmax.params.maxCollected, plafondDuPalier(MAX_COLLECTED, candidats.length), 'palier le plus large : le plafond moins les builds d’Extrême, gardé');
      const fin = banc.rendre();
      ok(fin.status === 'done' && fin.result?.nombre === candidats.length
        && isDeepStrictEqual(fin.exhaustif, etatExhaustif(PREMIER_PALIER, 'plafond', { palier: PMAX, raison: 'plafond' })),
        `palier le plus large saturé : le résultat d’Extrême, gardé, arrêt sur le plafond (${fin.result?.nombre}, ${JSON.stringify(fin.exhaustif)})`);
      ok(fin.exhaustif?.resserrer === true, 'palier le plus large saturé : l’écran demande de resserrer les critères');
      ok(fin.classement === tardive && fin.contexte?.recherche.slotFilterCap === EXTREME, 'palier le plus large saturé : la dernière page d’Extrême reste à l’écran');
      egal(recherches().length, 2, 'deux recherches : Extrême, puis le palier le plus large ; aucun palier intermédiaire, aucune relance');
      ok(pmax.classeur.termine && classeur() === extreme.classeur && vivants('classement.worker').length === 1,
        'palier le plus large saturé : son classeur libéré, celui d’Extrême à l’écran, seul');
      egal(vivants('resolution.worker').length, resolveurs, 'résolveurs : ceux d’un seul classeur, aucun laissé derrière');
      egal(extreme.classeur.envoyes.filter((m: any) => m.type === 'vue').length, 1, 'au retour, Extrême sert déjà la vue courante : rien de plus à lui envoyer');

      // Le palier le plus large complet : ses résultats remplacent ceux d'Extrême à l'écran.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      const ext1 = await finirPalier(false);
      ok(banc.rendre().classement === ext1.publication, 'Extrême complet : sa page à l’écran pendant le palier suivant');
      const large = await finirPalier(false, 4);
      const fl = banc.rendre();
      ok(fl.status === 'done' && fl.result?.nombre === 4 && fl.classement === large.publication && isDeepStrictEqual(fl.exhaustif, etatExhaustif(PMAX, 'dernier'))
        && fl.exhaustif?.resserrer === false,
        `palier le plus large complet : sa page remplace celle d’Extrême, fin au dernier palier (${fl.result?.nombre}, ${JSON.stringify(fl.exhaustif)})`);
      ok(ext1.classeur.termine && classeur() === large.classeur && vivants('classement.worker').length === 1, 'palier le plus large complet : Extrême libéré, lui seul à l’écran');
      const suite = { ...large.publication, versions: { ...large.publication.versions, revisionPubliee: large.publication.versions.revisionPubliee + 1 } };
      large.classeur.onmessage({ data: { type: 'publication', versionSchema: 1, publication: suite } });
      ok(banc.rendre().classement === suite && banc.rendre().status === 'done', 'après la fin, les pages du palier le plus large s’affichent');

      // Sans « exhaustif », la photo est lancée telle quelle et l'état d'Exhaustif s'efface.
      banc.rendre().run(d.params, d.photo, d.vue);
      ok(banc.rendre().exhaustif === null, 'recherche à un préréglage : aucun état d’Exhaustif');
      const seule = await finirPalier(false, candidats.length, true);
      ok(seule.params.slotFilterCap === d.photo.recherche.slotFilterCap && seule.params.maxCollected === undefined && banc.rendre().status === 'done'
        && recherches().length === 5, 'recherche à un préréglage : une seule recherche, son pré-filtrage, son plafond, même sans heuristique');

      // Le palier le plus large complet sans heuristique : la recherche est exhaustive.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      const avantComplete = recherches().length;
      const ext2 = await finirPalier(false);
      const exhaustive = await finirPalier(false, 4, true);
      const fe = banc.rendre();
      ok(fe.status === 'done' && fe.result?.nombre === 4 && isDeepStrictEqual(fe.exhaustif, etatExhaustif(PMAX, 'exhaustif')) && fe.exhaustif?.resserrer === false,
        `palier le plus large sans heuristique : son résultat, recherche exhaustive (${fe.result?.nombre}, ${JSON.stringify(fe.exhaustif)})`);
      ok(recherches().length === avantComplete + 2 && ext2.classeur.termine && classeur() === exhaustive.classeur && vivants('classement.worker').length === 1,
        'palier le plus large sans heuristique : aucun palier de plus, Extrême libéré, lui seul à l’écran');

      // Peu de runes sûres : après Extrême, un seul palier « toutes les runes », sans limite de compartiment.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      const avantTout = recherches().length;
      await finirPalier(false, candidats.length, false, [10, 20, 30, 40, 50, 400]);
      const tout = await finirPalier(false, candidats.length, true);
      const TOUT: Palier = { rang: 1, cap: 400, tout: true };
      ok(tout.params.slotFilterCap === 400 && tout.params.bucketCap === Infinity && recherches().length === avantTout + 2,
        `« toutes les runes » : pré-filtrage au plus grand emplacement, rétention sans limite (${JSON.stringify(tout.params)})`);
      ok(banc.rendre().status === 'done' && isDeepStrictEqual(banc.rendre().exhaustif, etatExhaustif(TOUT, 'exhaustif')),
        `« toutes les runes » complet : recherche exhaustive (${JSON.stringify(banc.rendre().exhaustif)})`);

      // Recette peu contrainte : Extrême sature, la série s'arrête là et garde ses builds.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      const avantSature = recherches().length;
      await finirPalier(true, 2);
      const fs = banc.rendre();
      ok(fs.status === 'done' && fs.result?.nombre === 2 && isDeepStrictEqual(fs.exhaustif, etatExhaustif(PREMIER_PALIER, 'plafond')) && fs.exhaustif?.resserrer === true
        && recherches().length === avantSature + 1, `Extrême saturé : ses builds, aucun palier de plus, resserrer les critères (${JSON.stringify(fs.exhaustif)})`);

      // Au-delà du plafond : le palier le plus large va au bout et garde ses meilleurs ; il fait le résultat, la série s'arrête là.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      const avantDepasse = recherches().length;
      const extDepasse = await finirPalier(false);
      const depasse = await finirPalier(false, candidats.length, false, [10, 10, 10, 10, 10, 10], 2);
      const fd = banc.rendre();
      ok(depasse.publication.depassement?.plafond === 2 && depasse.publication.depassement?.trouves === candidats.length,
        `palier le plus large au-delà du plafond : le classeur garde 2 builds sur ${candidats.length} (${JSON.stringify(depasse.publication.depassement)})`);
      ok(fd.status === 'done' && isDeepStrictEqual(fd.exhaustif, etatExhaustif(PMAX, 'plafond')) && fd.exhaustif?.resserrer === true
        && recherches().length === avantDepasse + 2 && extDepasse.classeur.termine && classeur() === depasse.classeur,
        `palier le plus large au-delà du plafond : ses meilleurs, pas de repli sur Extrême, aucun palier de plus, resserrer (${JSON.stringify(fd.exhaustif)})`);

      // « Arrêter » pendant le palier le plus large : Extrême, gardé, fait le résultat.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      const avant = recherches().length;
      await finirPalier(false);
      banc.rendre().stop();
      await finirPalier(true, 2);
      ok(banc.rendre().status === 'done' && banc.rendre().result?.nombre === candidats.length
        && isDeepStrictEqual(banc.rendre().exhaustif, etatExhaustif(PREMIER_PALIER, 'arret', { palier: PMAX, raison: 'arret' })) && recherches().length === avant + 2,
        `« Arrêter » pendant le palier le plus large : le résultat d’Extrême, gardé (${JSON.stringify(banc.rendre().exhaustif)})`);

      // « Arrêter » pendant Extrême : rien de gardé, son résultat partiel reste.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      banc.rendre().stop();
      await finirPalier(true, 2);
      ok(banc.rendre().status === 'done' && banc.rendre().result?.nombre === 2 && isDeepStrictEqual(banc.rendre().exhaustif, etatExhaustif(PREMIER_PALIER, 'arret')),
        '« Arrêter » pendant Extrême : son résultat partiel, sans palier de plus');

      // Une nouvelle recherche pendant qu'un palier est gardé le libère.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      const garde = (await finirPalier(false)).classeur;
      banc.rendre().run(d.params, d.photo, d.vue);
      ok(garde.termine, 'relance pendant un palier gardé : le gardé est libéré');
    } finally { for (const f of banc.fils) f.terminate(); globalThis.Worker = ancienWorker; }
  })();
}
