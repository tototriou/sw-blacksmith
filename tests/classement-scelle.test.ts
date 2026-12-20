// Le classeur au scellé d'une grande collecte : le magasin se lit dans les
// blocs reçus (`initialiserDepuisBlocs`), ses clés se rangent sans chaînes
// (`rangerCles`), et l'arbre de la vue se bâtit d'un coup sur ses membres
// triés. Ces vérifications comparent chaque chemin à la référence qu'il
// remplace : le magasin lu candidat par candidat (`initialiser`), l'ordre des
// clés écrites (`cle`, comparées par `<`), l'ordre du comparateur de l'arbre ;
// puis bornent le travail du scellé, qui doit rester linéaire.
import { isDeepStrictEqual } from 'node:util';
import { ajouterObjetCandidat, CandidatsCompacts, creerColonnesCandidats, extraireBlocs, terminerEtapes, trierIndicesEtapes, type BlocCandidats } from '../src/lib/candidatsCompacts';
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
