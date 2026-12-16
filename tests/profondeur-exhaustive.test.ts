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
const P600: Palier = { rang: 1, cap: 600, tout: false };
const P1200: Palier = { rang: 2, cap: 1200, tout: false };
const fini = (p: Partial<PalierTermine>): PalierTermine =>
  ({ palier: PREMIER_PALIER, tronque: false, arrete: false, memoire: false, depasse: false, sansHeuristique: false, poolsSurs: null, ecouleMs: 1000, filetMs: FILET, ...p });

export function testProfondeurExhaustiveRegle() {
  titre('Optimizer · profondeur « Exhaustif » — paliers et règle d’arrêt');

  egal(PREMIER_PALIER, { rang: 0, cap: EXTREME, tout: false }, 'premier palier : Extrême');
  egal(CAP_MAX, 38_400, 'dernier palier qui double : 38 400 runes par emplacement');
  egal(capDeProfondeur('exhaustif'), CAP_MAX, '« Exhaustif » : le pré-filtrage de son dernier palier (estimation, scripts)');

  egal(suiteExhaustive(fini({})), { suivant: P600 }, 'palier complet, une heuristique a joué, runes sûres inconnues : le pré-filtrage double');
  egal(suiteExhaustive(fini({ poolsSurs: [300, 300, 300, 300, 300, 300] })), { suivant: P600 }, 'espace trop grand (54 millions) : le pré-filtrage double');
  egal(suiteExhaustive(fini({ poolsSurs: [143, 215, 124, 94, 127, 98] })), { suivant: { rang: 1, cap: EXTREME, tout: true } },
    'espace de 5 millions de demi-builds : palier « toutes les runes »');
  egal(suiteExhaustive(fini({ poolsSurs: [50, 50, 1000, 10, 10, 10] })), { suivant: { rang: 1, cap: 1000, tout: true } },
    '« toutes les runes » : un pré-filtrage au-delà du plus grand emplacement');
  egal(espaceDesMoities([100, 100, 300, 100, 100, 300]), ESPACE_TOUT_MAX, 'espace : la somme des produits des deux moitiés');
  const auSeuil = suiteExhaustive(fini({ poolsSurs: [100, 100, 300, 100, 100, 300] }));
  ok('suivant' in auSeuil && auSeuil.suivant.tout, 'espace au seuil : « toutes les runes »');
  egal(suiteExhaustive(fini({ poolsSurs: [100, 100, 301, 100, 100, 300] })), { suivant: P600 }, 'espace au-delà du seuil : le pré-filtrage double');
  egal(suiteExhaustive(fini({ palier: { rang: 1, cap: 300, tout: true }, sansHeuristique: true })), { fin: 'exhaustif' }, '« toutes les runes » complet : recherche exhaustive');
  egal(suiteExhaustive(fini({ palier: { rang: 1, cap: 300, tout: true }, poolsSurs: [1, 1, 1, 1, 1, 1] })), { fin: 'dernier' },
    '« toutes les runes » qui ne se dirait pas sans heuristique : rien au-delà, jamais une boucle');
  egal(suiteExhaustive(fini({ palier: P1200, sansHeuristique: true })), { fin: 'exhaustif' }, 'palier complet sans heuristique : fin, recherche exhaustive');
  egal(suiteExhaustive(fini({ sansHeuristique: true })), { fin: 'exhaustif' }, 'Extrême déjà sans heuristique : fin dès le premier palier');
  egal(suiteExhaustive(fini({ tronque: true })), { fin: 'plafond' }, 'Extrême saturé : la série s’arrête là, ses builds restent');
  egal(suiteExhaustive(fini({ tronque: true, sansHeuristique: true })), { fin: 'plafond' }, 'tronqué : jamais exhaustif, même sans heuristique');
  egal(suiteExhaustive(fini({ tronque: true, palier: P1200 })), { garde: true, fin: 'plafond' }, 'palier saturé : le palier complet gardé fait le résultat');
  egal(suiteExhaustive(fini({ depasse: true })), { fin: 'plafond' }, 'Extrême au-delà du plafond : complet, ses meilleurs restent, la série s’arrête là');
  egal(suiteExhaustive(fini({ depasse: true, palier: P1200, poolsSurs: [10, 10, 10, 10, 10, 10] })), { fin: 'plafond' },
    'palier au-delà du plafond : il fait le résultat (pas de repli sur le gardé), aucun palier de plus');
  egal(suiteExhaustive(fini({ depasse: true, sansHeuristique: true, palier: P1200 })), { fin: 'exhaustif' },
    'au-delà du plafond mais sans heuristique : ses meilleurs sont ceux de la recherche exacte');
  egal(suiteExhaustive(fini({ depasse: true, tronque: true, palier: P1200, ecouleMs: FILET })), { garde: true, fin: 'temps' },
    'au-delà du plafond et coupé par le filet : le repli sur le gardé prime');
  egal(etatExhaustif(P600, 'plafond').resserrer, true, 'au-delà du plafond : l’écran demande de resserrer les critères');
  egal(suiteExhaustive(fini({ memoire: true, tronque: true, palier: P1200 })), { garde: true, fin: 'memoire' }, 'arrêt sur la mémoire : même repli, raison nommée');
  egal(suiteExhaustive(fini({ tronque: true, palier: P1200, ecouleMs: FILET })), { garde: true, fin: 'temps' }, 'filet de temps écoulé : même repli');
  egal(suiteExhaustive(fini({ arrete: true, tronque: true, palier: P1200 })), { garde: true, fin: 'arret' }, '« Arrêter » : même repli');
  egal(suiteExhaustive(fini({ arrete: true, tronque: true })), { fin: 'arret' }, '« Arrêter » au premier palier : son résultat partiel');
  egal(suiteExhaustive(fini({ arrete: true, palier: P1200 })), { fin: 'arret' }, '« Arrêter » après la fin d’un palier complet : il fait le résultat');
  egal(suiteExhaustive(fini({ palier: { rang: 7, cap: CAP_MAX, tout: false } })), { fin: 'dernier' }, 'dernier palier qui double, complet : fin');
  egal(suiteExhaustive(fini({ ecouleMs: FILET - 1 })), { suivant: P600 }, 'aucun budget de temps : le suivant part tant que le filet n’est pas écoulé');

  egal(parametresDuPalier(P600), { slotFilterCap: 600 }, 'palier qui double : son pré-filtrage, la rétention qui en dérive');
  egal(parametresDuPalier({ rang: 1, cap: 300, tout: true }), { slotFilterCap: 300, bucketCap: Infinity }, '« toutes les runes » : rétention sans limite');
  egal(filetDuPalier(0, FILET), FILET, 'premier palier : tout le filet');
  egal(filetDuPalier(90_000, FILET), FILET - 90_000, 'palier suivant : ce qu’il reste du filet de l’ensemble');
  egal(filetDuPalier(FILET + 5, FILET), 1, 'filet épuisé : 1 ms, jamais 0 ni négatif');
  egal(plafondDuPalier(1_000_000, 452_950), 547_050, 'palier lancé avec un palier gardé : le reste du plafond');
  egal(plafondDuPalier(1_000, 1_000), 1, 'plafond déjà pris par le gardé : 1, jamais 0');

  egal(etatExhaustif(P600, 'plafond', { palier: P1200, raison: 'plafond' }).coupe, { palier: P1200, raison: 'plafond' }, 'état : le palier coupé et sa raison');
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
// pré-filtrage du palier, dans son propre classeur ; le dernier palier complet
// est gardé pendant le suivant et revient, sans relance, si celui-ci est coupé ;
// la série s'arrête au premier palier complet sans heuristique.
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
    const publication = transport(ouverture.idRecherche, ouverture.idDemande, tronque, n, sansHeuristique, poolsSurs, vues[vues.length - 1], plafond);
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
      ok(apres.status === 'running' && apres.result === null && isDeepStrictEqual(apres.exhaustif, etatExhaustif(P600)),
        `Extrême complet, une heuristique a joué : toujours en cours, palier 600 lancé (${apres.status}, ${JSON.stringify(apres.exhaustif)})`);
      ok(!extreme.classeur.termine && classeur() !== extreme.classeur, 'Extrême gardé : son classeur vit, 600 a le sien');
      const p600 = await finirPalier(false);
      ok(p600.params.slotFilterCap === 600 && p600.params.maxMs > 0 && p600.params.maxMs <= FILET, 'palier 600 : son pré-filtrage, le reste du filet');
      egal(p600.params.maxCollected, plafondDuPalier(MAX_COLLECTED, candidats.length), 'palier 600 : le plafond moins les builds d’Extrême, gardé');
      ok(extreme.classeur.termine && !p600.classeur.termine, '600 complet : Extrême libéré, 600 gardé à son tour');

      // Pendant 1200, le gardé publie encore (sa file de résolution) : la page attend, hors de l'écran.
      const tardive = { ...p600.publication, versions: { ...p600.publication.versions, revisionPubliee: p600.publication.versions.revisionPubliee + 1 } };
      p600.classeur.onmessage({ data: { type: 'publication', versionSchema: 1, publication: tardive } });
      ok(banc.rendre().classement === null && banc.rendre().status === 'running', 'une page du gardé pendant 1200 ne s’affiche pas');
      // Pendant 1200, l'écran change de tri : le gardé n'en sait rien jusqu'à son retour.
      const autreVue = { ...d.vue, page: 2 };
      banc.rendre().changerVue(autreVue);
      ok(!p600.classeur.envoyes.some((m: any) => m.type === 'vue'), 'une vue changée pendant 1200 ne va qu’au classeur de 1200');
      // 1200 sature : 600, gardé, revient tel quel ; rien ne se relance.
      const p1200 = await finirPalier(true, 3);
      egal(p1200.params.slotFilterCap, 1200, 'palier 1200 : son pré-filtrage');
      const fin = banc.rendre();
      ok(fin.status === 'done' && fin.result?.nombre === candidats.length && isDeepStrictEqual(fin.exhaustif, etatExhaustif(P600, 'plafond', { palier: P1200, raison: 'plafond' })),
        `1200 saturé : le résultat de 600, gardé, arrêt sur le plafond de 1200 (${fin.result?.nombre}, ${JSON.stringify(fin.exhaustif)})`);
      ok(fin.exhaustif?.resserrer === true, '1200 saturé : l’écran demande de resserrer les critères');
      ok(fin.classement === tardive, '1200 saturé : la dernière page de 600 revient à l’écran');
      egal(recherches().length, 3, 'trois recherches : Extrême, 600, 1200 ; aucune relance');
      ok(p1200.classeur.termine && classeur() === p600.classeur && vivants('classement.worker').length === 1,
        '1200 saturé : son classeur libéré, celui de 600 à l’écran, seul');
      egal(vivants('resolution.worker').length, resolveurs, 'résolveurs : ceux d’un seul classeur, aucun laissé derrière');
      const vueRendue = p600.classeur.envoyes.filter((m: any) => m.type === 'vue');
      ok(vueRendue.length === 1 && isDeepStrictEqual(vueRendue[0].vue, autreVue), 'au retour, 600 reçoit la vue courante de l’écran');

      // Sans « exhaustif », la photo est lancée telle quelle et l'état d'Exhaustif s'efface.
      banc.rendre().run(d.params, d.photo, d.vue);
      ok(banc.rendre().exhaustif === null, 'recherche à un préréglage : aucun état d’Exhaustif');
      const seule = await finirPalier(false, candidats.length, true);
      ok(seule.params.slotFilterCap === d.photo.recherche.slotFilterCap && seule.params.maxCollected === undefined && banc.rendre().status === 'done'
        && recherches().length === 4, 'recherche à un préréglage : une seule recherche, son pré-filtrage, son plafond, même sans heuristique');

      // 600 complet sans heuristique : la recherche est exhaustive, la série s'arrête là.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      const avantComplete = recherches().length;
      const ext2 = await finirPalier(false);
      const exhaustive = await finirPalier(false, 4, true);
      const fe = banc.rendre();
      ok(fe.status === 'done' && fe.result?.nombre === 4 && isDeepStrictEqual(fe.exhaustif, etatExhaustif(P600, 'exhaustif')) && fe.exhaustif?.resserrer === false,
        `600 sans heuristique : son résultat, recherche exhaustive (${fe.result?.nombre}, ${JSON.stringify(fe.exhaustif)})`);
      ok(recherches().length === avantComplete + 2 && ext2.classeur.termine && classeur() === exhaustive.classeur && vivants('classement.worker').length === 1,
        '600 sans heuristique : aucun palier de plus, Extrême libéré, 600 seul à l’écran');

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

      // Au-delà du plafond : 600 va au bout et garde ses meilleurs ; il fait le résultat, la série s'arrête là.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      const avantDepasse = recherches().length;
      const extDepasse = await finirPalier(false);
      const depasse = await finirPalier(false, candidats.length, false, [10, 10, 10, 10, 10, 10], 2);
      const fd = banc.rendre();
      ok(depasse.publication.depassement?.plafond === 2 && depasse.publication.depassement?.trouves === candidats.length,
        `600 au-delà du plafond : le classeur garde 2 builds sur ${candidats.length} (${JSON.stringify(depasse.publication.depassement)})`);
      ok(fd.status === 'done' && isDeepStrictEqual(fd.exhaustif, etatExhaustif(P600, 'plafond')) && fd.exhaustif?.resserrer === true
        && recherches().length === avantDepasse + 2 && extDepasse.classeur.termine && classeur() === depasse.classeur,
        `600 au-delà du plafond : ses meilleurs, pas de repli sur Extrême, aucun palier de plus, resserrer (${JSON.stringify(fd.exhaustif)})`);

      // « Arrêter » pendant 600 : Extrême, gardé, fait le résultat.
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      const avant = recherches().length;
      await finirPalier(false);
      banc.rendre().stop();
      await finirPalier(true, 2);
      ok(banc.rendre().status === 'done' && banc.rendre().result?.nombre === candidats.length
        && isDeepStrictEqual(banc.rendre().exhaustif, etatExhaustif(PREMIER_PALIER, 'arret', { palier: P600, raison: 'arret' })) && recherches().length === avant + 2,
        `« Arrêter » pendant 600 : le résultat d’Extrême, gardé (${JSON.stringify(banc.rendre().exhaustif)})`);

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
