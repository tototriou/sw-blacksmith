import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { CorpsClassement, type InstantaneClassement } from '../src/lib/classementCompact';
import { ajouterObjetCandidat, creerColonnesCandidats, extraireBlocs } from '../src/lib/candidatsCompacts';
import { COMPARTIMENT_MAX, DEMI_BUILDS_MAX, PALIER_DIRECT, PALIER_EXTREME, PART_DES_DEMI_BUILDS, TropDeDemiBuilds, UTILES_DIRECTS, bilanDesPaliers, capDeProfondeur, deroulerPaliers,
  estProfondeur, etatExhaustif, limiteDesUtiles, octetsDesDemiBuilds, parametresDuPalier, placesDesCompartiments, profondeurPermise, profondeursOffertes, suiteExhaustive,
  type Palier, type PalierTermine } from '../src/lib/profondeurExhaustive';
import { SLOT_FILTER_PRESETS, bucketCapFor, type BuildCandidate, type DemiBuildsSurs, type SearchResult } from '../src/lib/runeBuildOptim';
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
const GIO = 2 ** 30;
const BASE_PLACES = bucketCapFor(EXTREME);
// La recherche mesurée de l'en-tête de src/lib/profondeurExhaustive.ts : 18 945 315 demi-builds sûrs.
const MESUREE: DemiBuildsSurs = { A: [11_498_670, 2_327_706, 459_565, 186_708, 5_750, 3_510], B: [3_694_972, 487_378, 217_824, 57_568, 4_032, 1_632],
  tranches: 5, colonnes: 3, contraintes: 3 };
const PETITE: DemiBuildsSurs = { A: [1000], B: [2000], tranches: 3, colonnes: 2, contraintes: 1 };
const LARGE: Palier = { rang: 1, cap: 860, places: Infinity, utiles: false };
// La seconde étape quand les demi-builds utiles tiennent en mémoire : celle de la recherche en une étape.
const UTILES: Palier = { ...PALIER_DIRECT, rang: 1 };
const fini = (p: Partial<PalierTermine>): PalierTermine =>
  ({ palier: PALIER_EXTREME, tronque: false, arrete: false, memoire: false, sansHeuristique: false, poolsSurs: [792, 147, 860, 223, 666, 165], demiBuildsSurs: MESUREE, utiles: Infinity,
    ecouleMs: 1000, filetMs: FILET, machine: { memoireTotale: 32 * GIO, travailleurs: 6 }, sansBroken: false, ...p });

export function testProfondeurExhaustiveRegle() {
  titre('Optimizer · profondeur « Exhaustif » — étapes et règle d’arrêt');

  ok(PALIER_DIRECT.rang === 0 && PALIER_DIRECT.cap === capDeProfondeur('exhaustif') && PALIER_DIRECT.places === Infinity && PALIER_DIRECT.utiles, 'en une étape : toutes les runes, sans limite, les demi-builds utiles seulement');
  egal(PALIER_EXTREME, { rang: 0, cap: EXTREME, places: null, utiles: false }, 'en deux étapes, la première : Extrême, ses compartiments');
  egal(suiteExhaustive(fini({ palier: PALIER_DIRECT, sansHeuristique: true })), { fin: 'exhaustif' }, 'en une étape, allée au bout : recherche exhaustive, rien d’autre à chercher');
  for (const [coupe, fin] of [[{ arrete: true }, 'arret'], [{ ecouleMs: FILET }, 'temps'], [{}, 'erreur']] as const)
    egal(suiteExhaustive(fini({ palier: PALIER_DIRECT, tronque: true, sansHeuristique: true, ...coupe })), { fin }, `en une étape, coupée (${fin}) : elle garde ce qu’elle a, sans repasser par Extrême`);
  egal(suiteExhaustive(fini({ utiles: 9_000_000 })), { suivant: UTILES }, 'après Extrême, des demi-builds utiles qui tiennent en mémoire : la seconde étape ne prend qu’eux, et elle est exacte');
  egal(suiteExhaustive(fini({})), { suivant: LARGE }, 'demi-builds utiles trop nombreux ou inconnus : toutes les runes, compartiments sans limite quand la mémoire suffit');
  egal(suiteExhaustive(fini({ poolsSurs: [10, 20, 30, 40, 50, 60] })), { suivant: { ...LARGE, cap: EXTREME + 1 } },
    'peu de runes : un pré-filtrage au-delà d’Extrême, pour que ses compartiments restent emboîtés');
  egal(suiteExhaustive(fini({ sansHeuristique: true })), { fin: 'exhaustif' }, 'Extrême déjà sans heuristique : fini dès la première étape');
  egal(suiteExhaustive(fini({ palier: LARGE, sansHeuristique: true })), { fin: 'exhaustif' }, 'seconde étape sans heuristique : recherche exhaustive');
  egal(suiteExhaustive(fini({ palier: LARGE })), { fin: 'dernier' }, 'seconde étape dont des compartiments ont débordé : finie, jamais une troisième');
  egal(suiteExhaustive(fini({ demiBuildsSurs: null })), { fin: 'dernier' }, 'demi-builds inconnus : rien à dimensionner, la recherche s’arrête');
  egal(suiteExhaustive(fini({ memoire: true, tronque: true })), { fin: 'memoire' }, 'mémoire : arrêt nommé');
  egal(suiteExhaustive(fini({ memoire: true, sansHeuristique: true })), { fin: 'memoire' }, 'mémoire atteinte par le classement : jamais « exhaustif », même recherche complète');
  egal(suiteExhaustive(fini({ tronque: true, arrete: true })), { fin: 'arret' }, '« Arrêter » pendant une étape');
  egal(suiteExhaustive(fini({ tronque: true, ecouleMs: FILET })), { fin: 'temps' }, 'filet de temps écoulé');
  egal(suiteExhaustive(fini({ tronque: true, sansHeuristique: true })), { fin: 'erreur' }, 'coupée sans raison connue : une erreur, jamais « exhaustif »');
  egal(suiteExhaustive(fini({ arrete: true })), { fin: 'arret' }, '« Arrêter » entre les deux étapes : pas de seconde étape');
  egal(suiteExhaustive(fini({ arrete: true, sansHeuristique: true })), { fin: 'exhaustif' }, '« Arrêter » arrivé après la fin : la recherche était complète');
  egal(suiteExhaustive(fini({ ecouleMs: FILET })), { fin: 'temps' }, 'filet écoulé à la fin d’Extrême : pas de seconde étape');

  egal(parametresDuPalier(PALIER_EXTREME), { slotFilterCap: EXTREME }, 'Extrême : la recherche du préréglage, rien de plus');
  egal(parametresDuPalier(LARGE), { slotFilterCap: 860, bucketCap: Infinity }, 'seconde étape : son pré-filtrage et la taille de ses compartiments');
  egal(parametresDuPalier(PALIER_DIRECT), { slotFilterCap: PALIER_DIRECT.cap, bucketCap: Infinity }, 'en une étape : toutes les runes, aucune rétention');
  egal((['memoire', 'temps', 'arret', 'erreur', 'exhaustif', 'dernier', null] as const).map((f) => etatExhaustif(LARGE, f).resserrer),
    [true, false, false, false, false, false, false], 'resserrer les critères : quand la mémoire a manqué, seulement');

  titre('Optimizer · profondeur « Exhaustif » — taille des compartiments selon la mémoire');
  const places = (d: DemiBuildsSurs, gio: number | null, travailleurs = 6, base = BASE_PLACES) => placesDesCompartiments(d, { memoireTotale: gio === null ? null : gio * GIO, travailleurs }, base);
  egal([places(MESUREE, 32), places(PETITE, 4), places(PETITE, null)], [Infinity, Infinity, Infinity], 'sans limite dès que tous les demi-builds utiles tiennent, mémoire inconnue comprise');
  const echelle = [32, 16, 8, 4, 1].map((g) => places(MESUREE, g));
  ok(echelle.every((p, i) => i === 0 || p <= echelle[i - 1]) && echelle[1] < Infinity && echelle[4] === 2 * BASE_PLACES,
    `moins de mémoire, des compartiments plus petits, jamais moins du double d’Extrême (${echelle.join(' / ')})`);
  egal(places(MESUREE, null), places(MESUREE, 8), 'mémoire inconnue : comme 8 Go');
  ok(places(MESUREE, 16, 2) >= places(MESUREE, 16, 8), 'moins de Workers, moins de copies : des compartiments au moins aussi grands');
  const retenus = (d: DemiBuildsSurs, p: number) => [...d.A, ...d.B].reduce((s, n) => s + Math.min(n, d.tranches * (p + 2 * BASE_PLACES)), 0);
  for (const g of [8, 16]) {
    const p = places(MESUREE, g);
    ok(octetsDesDemiBuilds(retenus(MESUREE, p), MESUREE, 6) <= g * GIO * PART_DES_DEMI_BUILDS && octetsDesDemiBuilds(retenus(MESUREE, 2 * p), MESUREE, 6) > g * GIO * PART_DES_DEMI_BUILDS,
      `${g} Go : la plus grande taille qui tient dans la part des demi-builds (${p} places)`);
  }
  const enorme: DemiBuildsSurs = { ...PETITE, A: [COMPARTIMENT_MAX + 1] };
  ok(places(enorme, 1024) < Infinity && places({ ...PETITE, A: [COMPARTIMENT_MAX] }, 1024) === Infinity, 'un compartiment ne dépasse pas ce qu’un `Set` peut tenir, quelle que soit la mémoire');
  ok(places({ ...PETITE, A: Array.from({ length: 50 }, () => DEMI_BUILDS_MAX / 40) }, 1024) < Infinity, 'au-delà du nombre de demi-builds permis : jamais sans limite');
  egal(places(MESUREE, 1, 6, bucketCapFor(EXTREME, true)) % bucketCapFor(EXTREME, true), 0, '« Interdire les broken sets » : l’échelle part de ses compartiments, plus petits');

  const limite = (gio: number | null, palier = PALIER_DIRECT, travailleurs = 6) => limiteDesUtiles(palier, MESUREE, { memoireTotale: gio === null ? null : gio * GIO, travailleurs });
  egal([limite(32), limite(16), limite(null)], [UTILES_DIRECTS, UTILES_DIRECTS, UTILES_DIRECTS], 'en une étape : au plus `UTILES_DIRECTS` demi-builds utiles, mémoire inconnue comprise');
  ok(limite(2) > 0 && limite(2) < UTILES_DIRECTS && octetsDesDemiBuilds(limite(2), MESUREE, 6) <= 2 * GIO * PART_DES_DEMI_BUILDS, `peu de mémoire : ce que sa part laisse (${limite(2)})`);
  egal(limite(2, UTILES), Infinity, 'seconde étape : la règle a déjà vérifié qu’ils tiennent');
  egal([suiteExhaustive(fini({ utiles: 9_000_000, machine: { memoireTotale: 8 * GIO, travailleurs: 6 } }))].map((s) => 'suivant' in s && s.suivant.utiles), [false], 'des demi-builds utiles qui ne tiennent pas : les compartiments limités');

  egal(SLOT_FILTER_PRESETS.map((p) => capDeProfondeur(p.key)), SLOT_FILTER_PRESETS.map((p) => p.cap), 'un préréglage garde son pré-filtrage');
  ok(estProfondeur('exhaustif') && estProfondeur('moyen') && !estProfondeur('auto') && !estProfondeur(600), 'profondeurs acceptées : les préréglages et « exhaustif »');

  egal(profondeursOffertes(true), ['bas', 'moyen', 'haut', 'extreme', 'exhaustif'], 'application de bureau : « Exhaustif » après Extrême');
  egal(profondeursOffertes(false), ['bas', 'moyen', 'haut', 'extreme'], 'site : pas d’« Exhaustif »');
  egal(profondeurPermise('exhaustif', false), 'moyen', 'site : « Exhaustif » (recette, session) retombe sur Moyen');
  ok(profondeurPermise('exhaustif', true) === 'exhaustif' && profondeurPermise('haut', false) === 'haut', 'bureau : « Exhaustif » reste ; un préréglage reste partout');
}

export async function testProfondeurExhaustiveDeroulement() {
  titre('Optimizer · profondeur « Exhaustif » — déroulement des étapes');
  const bilan = (b: Partial<SearchResult>): Omit<SearchResult, 'candidates'> => ({ explored: 10, truncated: false, nearMissByCondition: [], globalNearMiss: null, ...b });
  // `utiles` : ce que l'essai en une étape compte de demi-builds utiles, trop pour elle ; `null` : elle les prend.
  const derouler = async (etapes: Partial<SearchResult>[], o: { arret?: (n: number) => 'arret' | 'memoire' | null; duree?: number; utiles?: number | null } = {}) => {
    let horloge = 500, lancees = 0;
    const refus = o.utiles === undefined ? Infinity : o.utiles;
    const vus: Palier[] = [], parametres: { slotFilterCap: number; bucketCap?: number; maxMs: number }[] = [];
    const r = await deroulerPaliers({ filetMs: FILET, machine: { memoireTotale: 32 * GIO, travailleurs: 6 }, sansBroken: false, maintenant: () => horloge,
      arret: () => o.arret?.(lancees) ?? null, surPalier: (p) => { vus.push(p); },
      lancer: async (p, params) => { if (p === PALIER_DIRECT && refus !== null) { horloge += 300; throw new TropDeDemiBuilds(refus); } parametres.push(params); horloge += o.duree ?? 90_000; return bilan(etapes[lancees++]); } });
    return { ...r, vus, parametres };
  };
  const sures = { poolsSurs: [792, 147, 860, 223, 666, 165], demiBuildsSurs: MESUREE };
  const deux = await derouler([{ ...sures, explored: 7 }, { ...sures, explored: 30, sansHeuristique: true }]);
  egal([deux.vus, deux.parametres], [[PALIER_DIRECT, PALIER_EXTREME, LARGE], [{ slotFilterCap: EXTREME, maxMs: FILET - 300 }, { slotFilterCap: 860, bucketCap: Infinity, maxMs: FILET - 90_300 }]],
    'trop de demi-builds utiles : deux étapes, annoncées à leur départ ; chacune reçoit ce qu’il reste du filet');
  const enUne = await derouler([{ ...sures, explored: 5, sansHeuristique: true }], { utiles: null });
  egal([enUne.vus, enUne.parametres, enUne.etat, enUne.bilan.explored], [[PALIER_DIRECT], [{ slotFilterCap: PALIER_DIRECT.cap, bucketCap: Infinity, maxMs: FILET }], etatExhaustif(PALIER_DIRECT, 'exhaustif'), 5],
    'des minimums serrés : une seule étape, exacte');
  const comptes = await derouler([sures, { ...sures, sansHeuristique: true }], { utiles: 9_000_000 });
  egal([comptes.vus, comptes.etat], [[PALIER_DIRECT, PALIER_EXTREME, UTILES], etatExhaustif(UTILES, 'exhaustif')], 'le compte de l’essai sert à la seconde étape');
  let autre: unknown = null;
  try { await deroulerPaliers({ filetMs: FILET, machine: { memoireTotale: null, travailleurs: 1 }, sansBroken: false, maintenant: () => 0, arret: () => null, surPalier: () => {}, lancer: async () => { throw new Error('panne'); } }); } catch (e) { autre = e; }
  ok(autre instanceof Error && autre.message === 'panne', 'une autre erreur de l’essai remonte telle quelle, sans se cacher derrière Extrême');
  let lancees = 0, refusee: unknown = null;
  try { await deroulerPaliers({ filetMs: FILET, machine: { memoireTotale: 32 * GIO, travailleurs: 6 }, sansBroken: false, maintenant: () => 0, arret: () => null, surPalier: () => {},
    lancer: async (p) => { lancees++; if (p.utiles) throw new TropDeDemiBuilds(9_000_000); return bilan(sures); } }); } catch (e) { refusee = e; }
  ok(refusee instanceof TropDeDemiBuilds && lancees === 3, 'un refus de la seconde étape remonte, sans relancer Extrême');
  ok(isDeepStrictEqual(deux.etat, etatExhaustif(LARGE, 'exhaustif')) && deux.bilan.explored === 37 && deux.bilan.sansHeuristique === true,
    'fin : la seconde étape, les paires des deux, et son verdict');
  const une = await derouler([{ sansHeuristique: true }]);
  ok(une.parametres.length === 1 && une.etat.fin === 'exhaustif' && une.etat.palier.rang === 0, 'Extrême suffit : une seule étape');
  const arretee = await derouler([sures, { truncated: true }], { arret: (n) => (n === 2 ? 'arret' : null) });
  ok(arretee.etat.fin === 'arret' && arretee.etat.palier.rang === 1 && arretee.bilan.truncated, '« Arrêter » pendant la seconde étape : recherche tronquée, raison nommée');
  const memoire = await derouler([sures], { arret: () => 'memoire' });
  ok(memoire.etat.fin === 'memoire' && memoire.parametres.length === 1, 'mémoire atteinte à la fin d’Extrême : pas de seconde étape');
  const lente = await derouler([sures], { duree: FILET });
  ok(lente.etat.fin === 'temps' && lente.parametres.length === 1, 'filet épuisé par Extrême : pas de seconde étape');

  const proche = { runeIds: [1], stats: [], effTotal: 0 } as unknown as SearchResult['globalNearMiss'];
  egal(bilanDesPaliers(bilan({ globalNearMiss: proche }), bilan({ explored: 1 })), bilan({ explored: 11, globalNearMiss: proche }),
    'une seconde étape sans quasi-succès garde celui de la première');
  egal(bilanDesPaliers(null, bilan({})), bilan({}), 'une seule étape : son bilan tel quel');
}

export function testProfondeurExhaustiveRecette() {
  titre('Optimizer · profondeur « Exhaustif » — recette et CLI');
  const recette = (slotFilterPreset: string) => JSON.stringify({ ...buildOptimizerRecipe({ monsterCom2usId: 14104, monsterName: 'Camilla (test)',
    requirement: { sets: [], minStats: {} }, objective: 'efficience', damageSetup: DEFAULT_DAMAGE_SETUP, metric: 'eff', slotFilterPreset: 'bas',
    excludeUsedRunes: false, excludeUsedScope: 'rta', excludedSelectors: [], ignoreArtifacts: false, artifactMainByKind: {} }), slotFilterPreset });
  egal(parseOptimizerRecipe(recette('exhaustif'), fr).recipe?.slotFilterPreset, 'exhaustif', 'une recette « exhaustif » se relit telle quelle');
  ok(parseOptimizerRecipe(recette('600'), fr).recipe === null, 'un pré-filtrage n’est pas une profondeur : recette refusée');
  ok(resolveSlotFilterCap('exhaustif') === capDeProfondeur('exhaustif') && capDeProfondeur('exhaustif') > 10_000, 'CLI : « exhaustif » prend toutes les runes, comme l’estimation de l’écran');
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
    ["{ exhaustif: profondeur === 'exhaustif' }", 'le lancement par étapes'],
    ['slotFilterPreset: profondeur,', 'l’export de la recette'],
    ['const profondeurRecette = profondeurPermise(recipe.slotFilterPreset, estBureau());', 'l’import de la recette'],
    ['(exhaustifRetire ? ` ${os.recette.exhaustifBureau}` : \'\')', 'l’avertissement d’import'],
  ] as const) ok(ecran.includes(extrait), `écran : ${quoi} (${extrait})`);
  ok(!/capDeProfondeur\(slotFilterPreset\)|exhaustif: slotFilterPreset === 'exhaustif'/.test(ecran), 'écran : aucune lecture de la profondeur brute pour chercher');
}

// Le vrai hook, Workers simulés : « Exhaustif » est une seule recherche, un
// Worker de recherche et un classeur, dont l'étape en cours puis la fin
// arrivent par les messages du Worker.
export function testProfondeurExhaustiveHook() {
  titre('Optimizer · profondeur « Exhaustif » — une seule recherche pour l’écran');
  const banc = monterRecherche(), ancienWorker = globalThis.Worker;
  const candidats: BuildCandidate[] = Array.from({ length: 5 }, (_, i) => {
    const runes = Array.from({ length: 6 }, (__, j) => rune(1 + 6 * i + j, j + 1, [3, 10 + i], [[8, i]], 'violent'));
    return { runeIds: runes.map((r) => r.id), stats: computeStats({ base: BASE, runes, artifacts: [] }), effTotal: i };
  });
  const d = demandeClassementTest({ maxMs: FILET });
  const de = (motif: string) => banc.fils.filter((f: any) => f.url.pathname.includes(motif));
  const classeur = () => de('classement.worker')[0];
  const ouverture = () => classeur().envoyes.filter((m: any) => m.type === 'ouvrir').pop();
  const recherche = () => de('runeBuildOptim.worker').pop();
  const ouvrir = () => { const o = ouverture(); classeur().onmessage({ data: { type: 'ouverte', versionSchema: 1, idRecherche: o.idRecherche, idDemande: o.idDemande } }); };
  let revision = 0;
  const publier = (n: number, bilan: boolean) => {
    const o = ouverture();
    let t!: InstantaneClassement;
    const corps = new CorpsClassement({ publier: (p) => { t = p; }, resoudre: () => {}, incident: () => {} });
    corps.ouvrir(d.photo, o.idRecherche, d.vue, o.idDemande);
    const sortie = creerColonnesCandidats();
    for (const c of candidats.slice(0, n)) ajouterObjetCandidat(sortie, c);
    const bs = extraireBlocs(sortie); bs.forEach((b, i) => corps.ajouter(o.idRecherche, i, b));
    corps.sceller(o.idRecherche, n, bs.length - 1, { explored: 42, truncated: false, nearMissByCondition: [], globalNearMiss: null });
    corps.publier(0, true);
    const publication = { ...t, ...(bilan ? {} : { bilan: null }), versions: { ...t.versions, revisionPubliee: ++revision } };
    classeur().onmessage({ data: { type: 'publication', versionSchema: 1, publication } });
    return publication;
  };
  const dire = (data: unknown) => recherche().onmessage({ data });
  const FIN = { type: 'result', nombre: 5, explored: 42, truncated: false, nearMissByCondition: [], globalNearMiss: null } as const;
  try {
    globalThis.Worker = banc.Fil as unknown as typeof globalThis.Worker;
    banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
    egal(banc.rendre().exhaustif, etatExhaustif(PALIER_DIRECT), 'lancement : la recherche en une étape, avant le premier message');
    ouvrir();
    const demande = recherche().envoyes.find((m: any) => m.type === 'recherche');
    ok(demande.exhaustif === true && demande.params.maxMs === FILET, 'le Worker de recherche reçoit la profondeur « Exhaustif » et tout le filet');
    const extreme = publier(3, false);
    dire({ type: 'palier', etat: etatExhaustif(LARGE) });
    const seconde = banc.rendre();
    ok(seconde.status === 'running' && seconde.classement === extreme && isDeepStrictEqual(seconde.exhaustif, etatExhaustif(LARGE)),
      'seconde étape : la page d’Extrême reste à l’écran, la recherche continue');
    const enRoute = publier(4, false);
    ok(banc.rendre().classement === enRoute && banc.rendre().status === 'running', 'les builds de la seconde étape arrivent dans la même page');
    const autreVue = { ...d.vue, page: 2 };
    banc.rendre().changerVue(autreVue);
    egal(classeur().envoyes.filter((m: any) => m.type === 'vue').length, 1, 'une vue changée va au seul classeur');
    dire({ ...FIN, exhaustif: etatExhaustif(LARGE, 'exhaustif') });
    const range = banc.rendre();
    ok(range.status === 'running' && range.progress?.phase === 'classement' && range.exhaustif?.fin === null, 'recherche finie, classement en cours : la fin attend le bilan');
    ok(de('runeBuildOptim.worker').length === 1 && de('classement.worker').length === 1, 'une recherche et un classeur, du début à la fin');

    // La fin suit le bilan, dans un ordre ou dans l'autre.
    for (const bilanDAbord of [false, true]) {
      banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
      revision = 0; ouvrir();
      const etat = etatExhaustif({ ...LARGE, places: 90_000 }, 'dernier');
      if (bilanDAbord) { publier(5, true); dire({ ...FIN, exhaustif: etat }); } else { dire({ ...FIN, exhaustif: etat }); publier(5, true); }
      const fin = banc.rendre();
      ok(fin.status === 'done' && fin.result?.nombre === 5 && isDeepStrictEqual(fin.exhaustif, etat) && fin.progress === null,
        `${bilanDAbord ? 'bilan avant' : 'bilan après'} la réponse du Worker : résultat et raison de fin à l’écran`);
    }

    // « Arrêter » va au Worker, qui dit lui-même où il s'est arrêté.
    banc.rendre().run(d.params, d.photo, d.vue, { exhaustif: true });
    revision = 0; ouvrir();
    banc.rendre().stop();
    ok(recherche().envoyes.some((m: any) => m.stop === true), '« Arrêter » va au Worker de recherche');
    dire({ ...FIN, truncated: true, exhaustif: etatExhaustif(LARGE, 'arret') }); publier(5, true);
    ok(banc.rendre().exhaustif?.fin === 'arret' && banc.rendre().result?.nombre === 5, 'arrêtée : tout ce qui est trouvé reste');

    banc.rendre().run(d.params, d.photo, d.vue);
    revision = 0; ouvrir();
    ok(banc.rendre().exhaustif === null && recherche().envoyes.find((m: any) => m.type === 'recherche').exhaustif === false, 'recherche à un préréglage : aucun état d’Exhaustif');
  } finally { for (const f of banc.fils) f.terminate(); globalThis.Worker = ancienWorker; }
}
