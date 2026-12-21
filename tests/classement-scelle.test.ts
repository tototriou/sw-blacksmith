// Le classeur au scellé d'une grande collecte : le magasin se lit dans les
// blocs reçus (`initialiserDepuisBlocs`), ses clés se rangent sans chaînes
// (`rangerCles`), et l'arbre de la vue se bâtit d'un coup sur ses membres
// triés. Ces vérifications comparent chaque chemin à la référence qu'il
// remplace : le magasin lu candidat par candidat (`initialiser`), l'ordre des
// clés écrites (`cle`, comparées par `<`), l'ordre du comparateur de l'arbre ;
// puis bornent le travail du scellé, qui doit rester linéaire.
import { isDeepStrictEqual } from 'node:util';
import { ajouterObjetCandidat, brasserId, CandidatsCompacts, creerColonnesCandidats, extraireBlocs, terminerEtapes, trierIndicesEtapes, type BlocCandidats } from '../src/lib/candidatsCompacts';
import { ClassementCompact, CorpsClassement, trierNotesParBaseEtapes, type InstantaneClassement } from '../src/lib/classementCompact';
import type { BuildCandidate } from '../src/lib/runeBuildOptim';
import type { ResultatArtefacts } from '../src/lib/artifactQueue';
import { computeStats } from '../src/lib/stats';
import { demandeClassementTest } from './classement-fixture';
import { egal, ok, titre } from './outils';

const BASE = { hp: 10000, atk: 700, def: 600, spd: 100, cr: 15, cd: 50, res: 15, acc: 0 };
const GABARIT = computeStats({ base: BASE, runes: [], artifacts: [] });

function generateur(graine: number) {
  let a = graine >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * `n` candidats dont les identifiants se piègent à l'ordre des chaînes (9 et
 * 10, 1 et 12 et 123, grands identifiants du jeu), avec des doublons
 * d'équipement (mêmes six runes dans un autre ordre) et des VIT entières,
 * donc beaucoup d'égalités de note.
 */
function candidats(n: number, graine: number, pool: readonly number[]): BuildCandidate[] {
  const hasard = generateur(graine), sortie: BuildCandidate[] = [];
  for (let i = 0; i < n; i++) {
    if (i > 0 && hasard() < 0.1) {
      const autre = sortie[Math.floor(hasard() * sortie.length)];
      sortie.push({ ...autre, runeIds: [...autre.runeIds].reverse(), effTotal: hasard() * 100 });
      continue;
    }
    const ids = new Set<number>();
    while (ids.size < 6) ids.add(pool[Math.floor(hasard() * pool.length)]);
    const stats = GABARIT.map((s) => {
      const total = s.base + (s.key === 'spd' ? Math.floor(hasard() * 12) : Math.floor(hasard() * 3000));
      return { ...s, total, bonus: total - s.base };
    });
    sortie.push({ runeIds: [...ids], stats, effTotal: hasard() * 100 });
  }
  return sortie;
}

const POOL_PIEGE = [1, 2, 9, 10, 12, 19, 100, 101, 123, 1000, 1234, 99, 8_676_598_336, 64_135_580_306, 9_000_000_000, 10_000_000_000, 10_000_000_001, 777];

/** Les candidats en blocs de tailles inégales, comme le flux les reçoit. */
function blocsDe(liste: readonly BuildCandidate[], tailles: () => number): BlocCandidats[] {
  const blocs: BlocCandidats[] = [];
  for (let debut = 0; debut < liste.length;) {
    const n = Math.min(tailles(), liste.length - debut), colonnes = creerColonnesCandidats();
    for (let i = debut; i < debut + n; i++) ajouterObjetCandidat(colonnes, liste[i]);
    const [bloc] = extraireBlocs(colonnes);
    bloc.debut = debut; blocs.push(bloc); debut += n;
  }
  return blocs;
}

function memeMagasin(a: CandidatsCompacts, b: CandidatsCompacts, cas: string): void {
  let ecarts = 0;
  for (let i = 0; i < a.longueur; i++) {
    if (a.groupe(i) !== b.groupe(i) || a.rangCle(i) !== b.rangCle(i) || a.cle(i) !== b.cle(i)
      || !isDeepStrictEqual(a.candidat(i, false), b.candidat(i, false))) ecarts++;
  }
  egal(ecarts, 0, `${cas} : groupes, rangs de clé, clés et candidats identiques à la lecture objet (${a.longueur} lignes)`);
}

export function testMagasinDepuisBlocs() {
  titre('Magasin du classeur — lu dans les blocs reçus, comme candidat par candidat');
  const hasard = generateur(91);
  const cas: { nom: string; liste: BuildCandidate[]; longueur: number }[] = [
    { nom: 'identifiants pièges, doublons', liste: candidats(5000, 7, POOL_PIEGE), longueur: 5000 },
    { nom: 'aperçu : le magasin ne prend que le début du flux', liste: candidats(9000, 8, POOL_PIEGE), longueur: 3000 },
  ];
  // Plus de 65 536 identifiants distincts : les rangs passent en 32 bits.
  const uniques = Array.from({ length: 11_500 * 6 }, (_, k) => 5_000_000_000 + k * 7919);
  cas.push({ nom: 'plus de 65 536 identifiants distincts', liste: Array.from({ length: 11_500 }, (_, i) => ({
    runeIds: uniques.slice(6 * i, 6 * i + 6), stats: GABARIT, effTotal: i })), longueur: 11_500 });
  for (const { nom, liste, longueur } of cas) {
    const reference = new CandidatsCompacts(liste.slice(0, longueur));
    const blocs = new CandidatsCompacts(liste.slice(0, longueur), true);
    const etapes = blocs.initialiserDepuisBlocs(blocsDe(liste, () => 1 + Math.floor(hasard() * 4096)));
    let pas = 0;
    while (!etapes.next().done) pas++;
    memeMagasin(reference, blocs, nom);
    // Une étape par ligne, puis une par clé rangée, coûtait plus que les lignes elles-mêmes.
    ok(pas > 0 && pas < longueur / 8, `${nom} : le magasin rend la main par paquets de lignes (${pas} étapes pour ${longueur} lignes)`);
  }

  // Le sens de `rangCle` : l'ordre des clés écrites, comparées par `<` (9 après 10, 1 avant 12).
  const magasin = new CandidatsCompacts(candidats(4000, 9, POOL_PIEGE));
  const chefs = [...magasin.chefs()].sort((a, b) => magasin.rangCle(a) - magasin.rangCle(b));
  const cles = chefs.map((g) => magasin.cle(g));
  ok(cles.every((c, k) => k === 0 || cles[k - 1] < c), `rangCle suit l'ordre des clés écrites (${cles.length} groupes)`);
  ok(cles.some((c, k) => k > 0 && Number(cles[k - 1].split(',')[0]) > Number(c.split(',')[0])),
    'cet ordre n’est pas celui des nombres : le cas piège est bien présent');

  // Un identifiant atypique ou un gabarit différent refuse le bloc, comme la lecture objet refuse le candidat.
  const liste = candidats(10, 10, POOL_PIEGE);
  const [bloc] = blocsDe(liste, () => 10);
  bloc.ids[2][4] = 1.5;
  let refus = '';
  try { for (const _ of new CandidatsCompacts(liste, true).initialiserDepuisBlocs([bloc])) { /* étapes */ } } catch (e) { refus = (e as Error).message; }
  egal(refus, 'Identifiant atypique', 'un identifiant non entier dans un bloc est refusé');
}

/** `n` lignes aux stats du gabarit, six identifiants distincts tirés du pool ; une part reprend les runes d'une ligne passée, dans un autre ordre. */
function lignes(n: number, graine: number, pool: readonly number[], doublons = 0.1): BuildCandidate[] {
  const hasard = generateur(graine), sortie: BuildCandidate[] = [];
  for (let i = 0; i < n; i++) {
    if (i > 0 && hasard() < doublons) {
      const autre = sortie[Math.floor(hasard() * sortie.length)].runeIds, decalage = 1 + Math.floor(hasard() * 5);
      sortie.push({ runeIds: autre.map((_, j) => autre[(j + decalage) % 6]), stats: GABARIT, effTotal: i });
      continue;
    }
    const ids = new Set<number>();
    while (ids.size < 6) ids.add(pool[Math.floor(hasard() * pool.length)]);
    sortie.push({ runeIds: [...ids], stats: GABARIT, effTotal: i });
  }
  return sortie;
}

/**
 * Les groupes et les rangs de clé d'un magasin contre leur définition, sans
 * table ni tri par base : la clé écrite de chaque ligne, un groupe par clé
 * dans l'ordre d'arrivée, le rang d'une clé dans l'ordre des chaînes.
 */
function contreLaDefinition(magasin: CandidatsCompacts, liste: readonly BuildCandidate[], cas: string): void {
  const cles = liste.map((c) => [...c.runeIds].sort((a, b) => a - b).map((id) => String(id === 0 ? 0 : id)).join(','));
  const membres = new Map<string, number[]>();
  cles.forEach((cle, i) => { const connus = membres.get(cle); if (connus) connus.push(i); else membres.set(cle, [i]); });
  const rangs = new Map([...membres.keys()].sort().map((cle, rang) => [cle, rang]));
  let ecarts = 0;
  for (let i = 0; i < liste.length; i++) {
    const cle = cles[i];
    if (magasin.cle(i) !== cle || magasin.groupe(i) !== membres.get(cle)![0] || magasin.rangCle(i) !== rangs.get(cle)) ecarts++;
  }
  for (const [cle, [chef, ...suite]] of membres) {
    // La chaîne d'un groupe : sa première ligne, puis les suivantes de la dernière arrivée à la deuxième.
    if (magasin.groupeDeCle(cle) !== chef || !isDeepStrictEqual([...magasin.lignesDuGroupe(chef)], [chef, ...suite.reverse()])) ecarts++;
  }
  egal(ecarts, 0, `${cas} : groupe, rang de clé, chaîne du groupe et recherche par clé conformes à la définition (${liste.length} lignes, ${membres.size} groupes)`);
  egal(magasin.nombreDeGroupes, membres.size, `${cas} : ${membres.size} groupes comptés`);
}

export function testMagasinGroupesEtRangs() {
  titre('Magasin du classeur — groupes et rangs de clé contre leur définition');
  // Des longueurs d'écriture mêlées : l'ordre des chaînes n'est pas celui des nombres.
  const distincts = (k: number) => 1 + k * 7919;
  // 5 461 lignes de six identifiants neufs, puis des lignes qui en ajoutent deux, puis un : 32 768, puis 32 769 distincts.
  const neufs = Array.from({ length: 5461 }, (_, i) => ({ runeIds: [0, 1, 2, 3, 4, 5].map((j) => distincts(6 * i + j)), stats: GABARIT, effTotal: i }));
  const quinzeBits = [...neufs, { runeIds: [distincts(32766), distincts(32767), 1, 7920, 15839, 23758], stats: GABARIT, effTotal: 0 },
    ...[17, 4000, 5460].map((i) => ({ runeIds: [...neufs[i].runeIds].reverse(), stats: GABARIT, effTotal: 1 }))];
  const auDela = [...quinzeBits, { runeIds: [distincts(32768), 1, 7920, 15839, 23758, 31677], stats: GABARIT, effTotal: 2 }];
  // Le rang d'écriture le plus haut ne tient plus sur quinze bits : deux clés que seul son identifiant sépare, en tête de clé.
  const connus = Array.from({ length: 32_769 }, (_, k) => distincts(k));
  const sommet = connus.reduce((a, b) => String(a) < String(b) ? b : a), grands = connus.filter((id) => id !== sommet).slice(-5);
  auDela.push({ runeIds: [sommet, ...grands], stats: GABARIT, effTotal: 3 }, { runeIds: [7920, ...grands], stats: GABARIT, effTotal: 4 });
  const larges = [-0, 0, 1, -1, 4294967295, 4294967296, 4294967297, 8589934592, 2 ** 40, 2 ** 40 + 1, 2 ** 52, Number.MAX_SAFE_INTEGER, -4294967296, -(2 ** 40), Number.MIN_SAFE_INTEGER];
  // Deux identifiants de même brassage : deux clés qui ne diffèrent que par eux ont la même empreinte, donc la même
  // case et la même étiquette. Seule la comparaison des identifiants les sépare, à chacune des six positions de la clé.
  const hasard = generateur(92), vus = new Map<number, number>(), jumeaux: [number, number][] = [];
  for (let k = 0; k < 2_000_000 && jumeaux.length < 3; k++) {
    const id = 6 + Math.floor(hasard() * 16) * 2 ** 32 + Math.floor(hasard() * 2 ** 32), brassage = brasserId(id), autre = vus.get(brassage);
    if (autre !== undefined && autre !== id) jumeaux.push([autre, id]); else vus.set(brassage, id);
  }
  egal(jumeaux.length, 3, 'trois paires d’identifiants de même brassage, pour des clés de même empreinte');
  const autour = (x: number, y: number, position: number, id: number) => [
    ...Array.from({ length: position }, (_, j) => Math.min(x, y) - 1 - j), id, ...Array.from({ length: 5 - position }, (_, j) => Math.max(x, y) + 1 + j)];
  const uns: BuildCandidate[] = [], autres: BuildCandidate[] = [];
  for (const [x, y] of jumeaux) for (let position = 0; position < 6; position++) {
    uns.push({ runeIds: autour(x, y, position, x), stats: GABARIT, effTotal: position });
    autres.push({ runeIds: autour(x, y, position, y), stats: GABARIT, effTotal: position }, { runeIds: autour(x, y, position, x).reverse(), stats: GABARIT, effTotal: position });
  }
  const cas: [string, BuildCandidate[]][] = [
    ['clés de même empreinte, différentes par un seul identifiant', [...uns, ...autres]],
    ['identifiants pièges, doublons', lignes(5000, 21, POOL_PIEGE)],
    ['vingt-huit groupes pour 4 000 lignes', lignes(4000, 22, POOL_PIEGE.slice(0, 8), 0.5)],
    ['zéros des deux signes, identifiants négatifs, au-delà de 32 bits', lignes(3000, 23, larges)],
    ['32 768 identifiants distincts : les rangs tiennent encore sur quinze bits', quinzeBits],
    ['32 769 identifiants distincts : les rangs se cherchent', auDela],
    // Assez de lignes pour que deux clés différentes partagent case et étiquette : leurs identifiants se comparent.
    ['300 000 lignes sur 3 000 runes', lignes(300_000, 24, Array.from({ length: 3000 }, (_, k) => 8_676_598_336 + k * 18_517_641))],
    ['une ligne', lignes(1, 25, POOL_PIEGE)],
    ['aucune ligne', []],
  ];
  for (const [nom, liste] of cas) {
    contreLaDefinition(new CandidatsCompacts(liste), liste, `${nom}, lu candidat par candidat`);
    const blocs = new CandidatsCompacts(liste, true), recus = blocsDe(liste, () => 1 + Math.floor(hasard() * 4096));
    const etapes = blocs.initialiserDepuisBlocs(recus);
    let pas = 0;
    while (!etapes.next().done) pas++;
    contreLaDefinition(blocs, liste, `${nom}, lu dans les blocs`);
    ok(pas >= liste.length / 1024, `${nom} : le magasin rend la main au moins toutes les 1 024 lignes (${pas} étapes)`);
    if (new Set(liste.flatMap((c) => c.runeIds)).size > 32_768) continue;
    // Rangs sur quinze bits : une étape par tranche de 1 024 lignes, au groupement de chaque bloc, aux deux relevés des
    // chefs, puis sur les chefs à la pose des chiffres, à chaque chiffre que les clés ne partagent pas toutes, et aux
    // rangs ; enfin sur les lignes, quand un groupe en compte plusieurs, pour leur donner le rang de leur chef.
    const tries = liste.map((c) => [...c.runeIds].sort((a, b) => a - b)), tranches = (lignes: number) => Math.ceil(lignes / 1024);
    const chiffres = [0, 1, 2, 3, 4, 5].filter((j) => tries.some((ids) => ids[j] !== tries[0][j])).length, groupes = blocs.nombreDeGroupes;
    egal(pas, recus.reduce((somme, bloc) => somme + tranches(bloc.longueur), 0) + (groupes < liste.length ? 3 : 2) * tranches(liste.length) + (2 + chiffres) * tranches(groupes),
      `${nom} : une étape par tranche de 1 024 lignes à chaque parcours, ${chiffres} chiffres de clé triés`);
  }

  const magasin = new CandidatsCompacts(lignes(2000, 26, POOL_PIEGE));
  const cle = magasin.cle(0), ids = cle.split(',');
  ok(magasin.groupeDeCle(cle) !== undefined && magasin.groupeDeCle([...ids].reverse().join(',')) === undefined,
    'une clé ne se retrouve que sous son écriture triée');
  ok(magasin.groupeDeCle('3,4,5,6,7,8') === undefined && magasin.groupeDeCle(ids.slice(1).join(',')) === undefined && magasin.groupeDeCle(`${cle} `) === undefined,
    'une clé absente, trop courte ou mal écrite ne désigne aucun groupe');
  const seuls = new CandidatsCompacts(uns);
  const absentes = jumeaux.flatMap(([x, y]) => [0, 1, 2, 3, 4, 5].map((position) => autour(x, y, position, y).sort((a, b) => a - b).join(',')));
  ok(uns.every((_, i) => seuls.groupeDeCle(seuls.cle(i)) === i) && absentes.every((absente) => seuls.groupeDeCle(absente) === undefined),
    'une clé absente de même empreinte qu’une clé présente ne désigne aucun groupe');

  // Un identifiant qui n'est pas un entier sûr refuse le bloc, où qu'il soit.
  for (const [nom, atypique] of [['non entier', 1.5], ['non fini', Infinity], ['absent', NaN], ['au-delà des entiers sûrs', 2 ** 53]] as const) {
    const liste = lignes(3000, 27, POOL_PIEGE), bloc = blocsDe(liste, () => 3000);
    bloc[0].ids[5][2999] = atypique;
    let refus = '';
    try { for (const _ of new CandidatsCompacts(liste, true).initialiserDepuisBlocs(bloc)) { /* étapes */ } } catch (e) { refus = (e as Error).message; }
    egal(refus, 'Identifiant atypique', `un identifiant ${nom} dans un bloc est refusé`);
  }
}

export function testArbreDUnCoup() {
  titre('Arbre de la vue — bâti d’un coup sur ses membres triés : l’ordre du comparateur');
  const liste = candidats(6000, 12, POOL_PIEGE);
  const vit = (c: BuildCandidate) => c.stats.find((s) => s.key === 'spd')!.total;
  // Un cache non vide : la page se lit alors dans l'arbre (cache vide : dans l'ordre de base).
  // Un build vérifié conforme, aux mêmes stats ; un autre écarté, qui sort de l'arbre avec son groupe.
  const resultat = (c: BuildCandidate, conforme: boolean): ResultatArtefacts => ({ paire: null, artefacts: [], stats: c.stats, meilleurSansVerrous: null, conforme });
  // L'ordre de base : sans ordre fourni, celui des lignes (les notes ne le suivent pas : tri complet par le comparateur) ;
  // sinon les VIT décroissantes, comme le classeur le prépare (rangement linéaire des non vérifiées, puis fusion).
  const parVit = Uint32Array.from(liste.map((_, i) => i).sort((a, b) => vit(liste[b]) - vit(liste[a]) || a - b));
  for (const [nom, ordreBase] of [['ordre des lignes', undefined], ['ordre de base par VIT', parVit]] as const) {
    const index = new ClassementCompact(liste, ordreBase);
    const cache = new Map([[index.magasin.cle(0), resultat(liste[0], true)], [index.magasin.cle(1), resultat(liste[1], false)]]);
    if (ordreBase) index.definirNotesDeBase('vit', Float64Array.from(liste, vit), true);
    terminerEtapes(index.actualiserEtapes(cache, undefined, 'vit', vit, ordreBase ? 'vit' : undefined));
    const ecarte = index.magasin.groupe(1), rangBase = new Uint32Array(liste.length);
    (ordreBase ?? liste.map((_, i) => i)).forEach((i, rang) => { rangBase[i] = rang; });
    // Note décroissante, puis relique (aucune ici), clé du build, puis rang de base.
    const attendu = liste.map((_, i) => i).filter((i) => index.magasin.groupe(i) !== ecarte).sort((a, b) => vit(liste[b]) - vit(liste[a])
      || index.magasin.rangCle(a) - index.magasin.rangCle(b) || rangBase[a] - rangBase[b]);
    const recu = index.page(0, liste.length);
    ok(attendu.length < liste.length && recu.length === attendu.length, `${nom} : les lignes écartées sortent de l’arbre (${recu.length} sur ${liste.length})`);
    ok(isDeepStrictEqual(recu, attendu), `${nom} : ordre de l’arbre = note décroissante, clé, rang de base — VIT entières, égalités partout`);
    terminerEtapes(index.actualiserEtapes(cache, undefined, 'vit', vit, ordreBase ? 'vit' : undefined));
    ok(isDeepStrictEqual(index.page(0, liste.length), attendu), `${nom} : une seconde construction rend le même ordre`);
  }
}

export function testDepartageParPlage() {
  titre('Arbre de la vue — notes égales départagées plage par plage : par clé, puis rang de base');
  // Une plage de chaque sorte : une ligne ; l'insertion (2 et 24 lignes) ; le tri de la plage (25, 3 000 et 32 768
  // lignes, la plus longue qu'il prend) ; au-delà, le comptage (32 769 et 40 000 lignes), en tête, au milieu et en fin.
  const longueurs = [40_000, 1, 2, 24, 25, 3000, 32_768, 32_769, 1, 7, 32_769];
  const hasard = generateur(31), n = longueurs.reduce((a, b) => a + b, 0);
  // Deux lignes de plus, seules de leur clé et de leur note, en fin d'ordre : la vérifiée et l'écartée.
  const plage = Uint32Array.from([...longueurs.flatMap((longueur, p) => Array.from({ length: longueur }, () => p)), longueurs.length, longueurs.length + 1]);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(hasard() * (i + 1)), x = plage[i]; plage[i] = plage[j]; plage[j] = x; }
  // La note d'une ligne : sa VIT, décroissante d'une plage à la suivante.
  const stats = Array.from({ length: longueurs.length + 2 }, (_, p) => GABARIT.map((s) => s.key === 'spd' ? { ...s, total: s.base + longueurs.length - p, bonus: longueurs.length - p } : s));
  // Des clés partagées dans chaque plage, les plus courtes comprises (sept clés pour 24 lignes) : le rang de base y départage.
  const pool = [...POOL_PIEGE, ...Array.from({ length: 12 }, (_, k) => 20_000 + 37 * k)];
  const tirer = (parmi: readonly number[]) => { const ids = new Set<number>(); while (ids.size < 6) ids.add(parmi[Math.floor(hasard() * parmi.length)]); return [...ids]; };
  const liste: BuildCandidate[] = Array.from(plage, (p, i) => ({ runeIds: i >= n ? [1, 2, 3, 4, 5, 6].map((j) => 5000 + 10 * i + j) : tirer(longueurs[p] <= 25 ? pool.slice(0, 7) : pool), stats: stats[p], effTotal: i }));
  const vit = (c: BuildCandidate) => c.stats.find((s) => s.key === 'spd')!.total;
  // L'ordre de base : les notes décroissantes ; à note égale, un ordre qui n'est pas celui des lignes.
  const alea = Float64Array.from(liste, hasard);
  const ordreBase = Uint32Array.from(liste.map((_, i) => i).sort((a, b) => plage[a] - plage[b] || alea[a] - alea[b])), rangBase = new Uint32Array(liste.length);
  ordreBase.forEach((i, rang) => { rangBase[i] = rang; });
  const index = new ClassementCompact(liste, ordreBase), magasin = index.magasin;
  const parDefinition = (a: number, b: number) => plage[a] - plage[b] || magasin.rangCle(a) - magasin.rangCle(b) || rangBase[a] - rangBase[b];
  const clesDe = longueurs.map(() => new Set<number>());
  for (let i = 0; i < n; i++) clesDe[plage[i]].add(magasin.rangCle(i));
  ok(longueurs.every((longueur, p) => longueur < 24 || clesDe[p].size < longueur), 'dès 24 lignes, chaque plage a des lignes de même clé');
  // Un build vérifié conforme, un autre écarté : la page se lit dans l'arbre, et la vérifiée fusionne avec les autres.
  const resultat = (c: BuildCandidate, conforme: boolean): ResultatArtefacts => ({ paire: null, artefacts: [], stats: c.stats, meilleurSansVerrous: null, conforme });
  const cache = new Map([[magasin.cle(n), resultat(liste[n], true)], [magasin.cle(n + 1), resultat(liste[n + 1], false)]]);
  index.definirNotesDeBase('vit', Float64Array.from(liste, vit), true);
  terminerEtapes(index.actualiserEtapes(cache, undefined, 'vit', vit, 'vit'));
  const attendu = Array.from(ordreBase).filter((i) => i !== n + 1).sort(parDefinition);
  ok(isDeepStrictEqual(index.page(0, liste.length), attendu), `l’arbre range ${n + 1} lignes par note, clé, puis rang de base, plages longues comprises`);

  // Le départage seul, sur des suites de l'ordre de base : son résultat, et une étape toutes les 4 096 lignes.
  const interne = index as unknown as { departagerParCleEtapes(lignes: Uint32Array): Generator<void, Uint32Array> };
  const suites: [string, (p: number) => boolean][] = [
    ['toutes les plages', (p) => p < longueurs.length], ['sans plage longue', (p) => longueurs[p] <= 32_768], ['les plages longues seules', (p) => longueurs[p] > 32_768],
    ['une plage longue entre deux courtes', (p) => p >= 6 && p <= 8], ['une ligne', (p) => p === 1], ['aucune ligne', () => false],
  ];
  for (const [nom, garde] of suites) {
    const suite = ordreBase.filter((i) => garde(plage[i])), etapes = interne.departagerParCleEtapes(suite);
    let pas = 0, etape = etapes.next();
    for (; !etape.done; etape = etapes.next()) pas++;
    ok(isDeepStrictEqual(Array.from(etape.value), Array.from(suite).sort(parDefinition)), `${nom} : chaque plage rangée par clé, puis rang de base (${suite.length} lignes)`);
    // Une étape dès que 4 096 lignes sont passées depuis la précédente ; les plages longues, réunies, en cinq parcours.
    let attendues = 0, lues = 0, longues = 0;
    longueurs.forEach((longueur, p) => {
      if (!garde(p)) return;
      if (longueur > 32_768) longues += longueur;
      lues += longueur;
      if (lues >= 4096) { lues = 0; attendues++; }
    });
    egal(pas, attendues + 5 * Math.ceil(longues / 4096), `${nom} : le départage rend la main toutes les 4 096 lignes`);
  }
}

/** La référence : le tri par fusion stable sous `notes[b] - notes[a]`, celui que le tri par base remplace. */
function ordreParFusion(notes: Float64Array): Uint32Array {
  return terminerEtapes(trierIndicesEtapes(Uint32Array.from(notes, (_, i) => i), (a, b) => notes[b] - notes[a]));
}

export function testTriDesNotesParBase() {
  titre('Ordre de base — notes rangées par base : l’ordre du tri par fusion stable, sans comparaison');
  const hasard = generateur(31), mots = new DataView(new ArrayBuffer(8));
  // Un flottant fini quelconque : 64 bits au hasard, des deux signes, dénormalisés compris.
  const fini = (): number => {
    for (;;) {
      mots.setUint32(0, Math.floor(hasard() * 4294967296)); mots.setUint32(4, Math.floor(hasard() * 4294967296));
      const x = mots.getFloat64(0);
      if (Number.isFinite(x)) return x;
    }
  };
  const tirees = (n: number, tirer: (i: number) => number) => Float64Array.from({ length: n }, (_, i) => tirer(i));
  const peu = [0, -0, 1, -1, 5e-324, -5e-324, 2.5, 2.5000000000000004, 1e300, -1e300, Number.MAX_VALUE, -Number.MAX_VALUE, Number.MIN_VALUE, 123456.75];
  const decale = new Float64Array(new ArrayBuffer(8 * 7005), 8 * 5, 7000);
  decale.forEach((_, i) => { decale[i] = Math.floor(hasard() * 50) / 7; });
  const cas: [string, Float64Array][] = [
    ['64 bits au hasard, des deux signes', tirees(20_000, fini)],
    ['quatorze valeurs répétées, zéros des deux signes, extrêmes', tirees(30_000, () => peu[Math.floor(hasard() * peu.length)])],
    ['zéros des deux signes seulement', tirees(5000, () => hasard() < 0.5 ? 0 : -0)],
    ['une seule note', tirees(9000, () => 87.25)],
    ['notes voisines, qui ne diffèrent que par leurs bits bas', tirees(12_000, () => 1000 + Math.floor(hasard() * 4000) * 2.3e-13)],
    ['VIT entières, qui ne diffèrent que par leurs bits hauts', tirees(12_000, () => 100 + Math.floor(hasard() * 220))],
    ['notes d’une même unité, dont le mot haut ne varie que par son chiffre bas', tirees(12_000, () => 1000 + hasard())],
    ['notes négatives et positives autour de zéro', tirees(10_000, () => (hasard() - 0.5) * 1e-300)],
    ['une vue décalée dans son tampon', decale],
    ...[0, 1, 2, 3, 4095, 4096, 4097].map((n): [string, Float64Array] => [`${n} ligne(s)`, tirees(n, () => Math.floor(hasard() * 9) - 4)]),
  ];
  for (const [nom, notes] of cas) {
    const etapes = trierNotesParBaseEtapes(notes);
    let pas = 0, etape = etapes.next();
    while (!etape.done) { pas++; etape = etapes.next(); }
    ok(isDeepStrictEqual(etape.value, ordreParFusion(notes)), `${nom} : même ordre que le tri par fusion stable (${notes.length} notes)`);
    // Des notes toutes positives : un chiffre de la clé varie quand ces bits de la note varient.
    if (notes.length < 9000 || !notes.every((x) => x > 0)) continue;
    const variables = [[4, 0, 11], [4, 11, 11], [4, 22, 10], [0, 0, 11], [0, 11, 11], [0, 22, 10]].filter(([mot, decalage, bits]) => {
      const chiffre = (x: number) => { mots.setFloat64(0, x); return (mots.getUint32(mot) >>> decalage) & (2 ** bits - 1); };
      return notes.some((x) => chiffre(x) !== chiffre(notes[0]));
    }).length;
    egal(pas, (1 + variables) * Math.ceil(notes.length / 4096),
      `${nom} : une passe par chiffre qui varie (${variables}), et le tri rend la main toutes les 4096 lignes de chacune`);
  }
  const copie = cas[1][1].slice();
  terminerEtapes(trierNotesParBaseEtapes(copie));
  ok(copie.every((x, i) => Object.is(x, cas[1][1][i])), 'les notes ne sont pas modifiées, le signe de leurs zéros non plus');
}

/**
 * Un corps différé qui reçoit `n` candidats en blocs, notés au fil, puis le
 * scellé ; le travail de l'index au scellé. Objectif PV effectifs, PV et DEF
 * tirés au hasard : des notes presque toutes distinctes, comme une vraie
 * collecte sous un objectif de combat.
 */
function scelle(n: number) {
  const { photo, vue } = demandeClassementTest({ objective: 'ehp', metric: 'eff' });
  const hasard = generateur(5);
  const liste: BuildCandidate[] = Array.from({ length: n }, (_, i) => ({ runeIds: [1, 2, 3, 4, 5, 6].map((j) => 100 * j + (i % 97) + 7 * Math.floor(i / 97) * 1000),
    stats: GABARIT.map((g) => {
      const total = g.key === 'hp' ? 10_000 + Math.floor(hasard() * 30_000) : g.key === 'def' ? 600 + Math.floor(hasard() * 1500) : g.total;
      return { ...g, total, bonus: total - g.base };
    }), effTotal: hasard() * 1000 }));
  let publication: InstantaneClassement | null = null;
  const corps = new CorpsClassement({ publier: (p) => { publication = p; }, resoudre: () => {}, incident: (r) => { throw new Error(r); } }, true, 'directe');
  corps.ouvrir(photo, 1, vue, 1);
  const blocs = blocsDe(liste, () => 4096);
  let t = 0;
  const horloge = () => t++;
  blocs.forEach((b, k) => { corps.ajouter(1, k, b); corps.activer(1); while (corps.travailAuFil) corps.tranche(horloge); });
  corps.sceller(1, n, blocs.length - 1, { explored: 1, truncated: true, nearMissByCondition: [], globalNearMiss: null });
  while (!(publication as InstantaneClassement | null)?.bilan) corps.tranche(horloge);
  const index = (corps as unknown as { index: { travail: { comparaisons: number } } }).index;
  return { comparaisons: index.travail.comparaisons, publication: publication as unknown as InstantaneClassement };
}

export function testScelleLineaire() {
  titre('Scellé d’une grande collecte — travail linéaire');
  const n = 60_000;
  const { comparaisons, publication } = scelle(n);
  egal(publication.comptes.recus, n, 'le bilan arrive avec tous les builds reçus');
  // Insérer une à une coûtait ~N log₂ N comparaisons (près de 16 N ici) ; l'ordre de base presque trié n'en demande qu'environ N.
  ok(comparaisons < 2 * n, `l’arbre se bâtit en moins de 2 N comparaisons (${comparaisons} pour N = ${n})`);
}
