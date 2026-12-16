// Calibre `bucketCapFor` (src/lib/runeBuildOptim.ts) — mise à l'échelle de
// `bucketCap` avec `slotFilterCap` — contre DEUX cas réels Sonia mesurés
// sur le même compte. Le raisonnement complet est dans le commentaire de
// `bucketCapFor` lui-même ; ce script sert à REJOUER la calibration si la
// constante doit être relevée à nouveau (règle algo-verify : mesurer,
// jamais deviner).
//
// - Dégâts : 3 demi-builds trouvés à Moyen (slotFilterCap=80).
// - Vitesse : 5 demi-builds trouvés à Bas (slotFilterCap=40), relevés avec
//   la répartition adaptative des tranches (« Prioriser les stats les plus
//   difficiles »), que le moteur n'a plus : ce script les rejoue sans elle —
//   le cas le plus exigeant : Moyen n'en retient que 3/5 à `bucketCap=3000`
//   fixe, MÊME valeur qu'à Bas — la dilution touche donc déjà 40→80, pas
//   seulement au-delà de 80 comme le cas Dégâts le laisserait croire.
//   `perf-battery.ts` (ses 7 cas, TOUS à slotFilterCap=80) ne peut
//   PAS détecter ce genre de perte : il vérifie qu'un build CIBLE connu est
//   retrouvé, jamais le NOMBRE de builds valides retenus.
//
// Méthode : ne mesure QUE prepareSearch+buildBuckets (jamais pairBuckets) —
// bien moins cher que la recherche complète, et c'est exactement l'étage où
// la dilution se produit. Pour chaque preset ET chaque formule candidate,
// vérifie si les demi-builds connus (moitiés A et B) survivent la
// rétention. La bonne formule est la plus SIMPLE qui n'en perd aucun à
// AUCUN préréglage, sur AUCUN des deux cas — pas la plus généreuse par
// prudence, le coût mémoire/temps grandit avec bucketCap.
//
// ⚠️⚠️ **CE BLOC EST PÉRIMÉ — ce script est ABSORBABLE** :
// `perf-battery.ts --monotonicity` fait déjà le balayage.
// `checkMonotonicityForCase` (scripts/lib/perfShared.ts) parcourt
// les 5 préréglages et rend `halfARetained`/`halfBRetained` — l'oracle exact
// de survie ci-dessous — sur les 7 cas RÉELS, en parallèle (aucun temps
// n'étant mesuré, la contention ne corrompt pas ce verdict).
// ⚠️ Et le remplacement est PLUS FIDÈLE : ce script calibre une constante de
// PRODUCTION sur une paire d'artéfacts fabriquée et un `requirement` monté à
// la main. Le seul résidu — balayer 3 formules candidates — se dit
// `--slotFilterCap=<p> --bucketCap=<formule(p)>`, un run par couple.
//
// ⚠️ **POURQUOI CE SCRIPT SURVIT AU HARNAIS** : l'absorber tel quel dans
// `--arret=demi-builds` ne tient pas, sur deux points structurels :
//   · `objectiveStats: ['atk','cd']` (par `resolveObjectifCli('degats')`)
//     n'existe pas non plus sur une source synthétique, qui ne porte
//     qu'`objective` ;
//   · la paire d'artéfacts REPRÉSENTATIVE est montée à la main ici ; une
//     source synthétique a `artifacts: []`, une recette prend l'inventaire
//     réel du compte. Ni l'une ni l'autre ne reproduit ce `SearchParams`,
//     donc aucune commande de remplacement ne reproduit ces chiffres.
// S'y ajoute la forme : ce script rend **UNE TABLE de 15 configurations**
// (5 préréglages × 3 formules) par cas, quand le harnais rend UN run, et
// 5 demi-builds suivis = 5 invocations. Le remplacement
// coûterait ~150 runs pour 30. ⚠️ Il est aussi cité par la PRODUCTION comme
// le script de calibration réutilisable de `bucketCapFor`
// (`src/lib/runeBuildOptim.ts`). Ne pas le supprimer « parce que le harnais
// couvre la survie d'un demi-build » : il couvre la survie, pas le BALAYAGE.
//
// ⚠️⚠️ **SA RÉFÉRENCE NE REPRODUIT PLUS — à lire AVANT
// de se fier à sa sortie.** Relancé tel quel sur le compte d'origine, le cas
// « Vitesse » ne retrouve plus ce que l'en-tête ci-dessus annonce :
//   · en-tête : « 5 demi-builds trouvés à Bas (slotFilterCap=40) » →
//     l'exécution rend **3/5** en moitié A dès `bas`/3000 ;
//   · le critère écrit de la formule retenue (« n'en perd AUCUN à AUCUN
//     préréglage ») n'est plus satisfait : la formule linéaire perd des
//     demi-builds aux QUATRE préréglages du cas Vitesse (3/5, 3/5, 3/5, 4/5).
// Le cas « Dégâts » reste conforme (3/3 dès `moyen`). Le moteur a bougé
// depuis la calibration (rétention par tranches, `filterSlot` top-K par tas,
// élagage `filtreSurDuCombo`, défaut `combosOrderMode`) et les 5 demi-builds de
// référence ont été relevés AVANT. ⚠️ Ils ne sont donc PLUS une vérité
// terrain : les recalibrer est un chantier à part, pas un préalable à ce
// constat — une grandeur périmée est un résultat écrit, pas un travail
// enchaîné.
//
// Usage : bucket-cap-scaling-diag.ts <export.json>

import { resolveObjectifCli } from './lib/objectifCli';
import { BuildRequirement, SearchParams, prepareSearch, buildBuckets, SLOT_FILTER_PRESETS } from '../src/lib/runeBuildOptim';
import { ArtifactDetail } from '../src/types';
import { drain } from './lib/drain';
import { loadBoxMonster } from './lib/loadMonster';

const [exportPath] = process.argv.slice(2);
if (!exportPath) {
  console.error('Usage: bucket-cap-scaling-diag.ts <export.json>');
  process.exit(1);
}

const sonia = loadBoxMonster(exportPath, 'Sonia');
const pool = sonia.allRunes;

const artifacts: ArtifactDetail[] = [
  { id: 0, kind: 'element', level: 1, rarity: 5, main: { code: 101, value: 100 }, subs: [] },
  { id: 0, kind: 'archetype', level: 1, rarity: 5, main: { code: 101, value: 100 }, subs: [] },
];
const baseAtk = sonia.gear.base.atk;
const baseSpd = sonia.gear.base.spd;
const requirement: BuildRequirement = {
  sets: ['swift'],
  minStats: { atk: 2000 + baseAtk, spd: 194 + baseSpd, cr: 100, cd: 122 },
  mainStats: { 2: [8], 4: [9], 6: [4] },
};

// ⚠️ `'degats'` a été RETIRÉ d'`Objective` : conservé ici comme LIBELLÉ de cas,
// il est traduit en `efficience` + `objectiveStats: ['atk','cd']` au moment de
// lancer la recherche (`resolveObjectifCli`) — sinon `objectiveKeysOf` rendrait
// `[]` et cette batterie mesurerait sans le biais qu'elle est là pour mesurer.
const REFERENCES: { label: string; objective: 'degats' | 'vitesse'; builds: number[][] }[] = [
  {
    label: 'Dégâts',
    objective: 'degats',
    builds: [
      [50634967736, 36200884729, 50706822949, 35448425552, 20215349278, 52233557074],
      [61019921058, 36200884729, 24242342660, 56667443786, 15415339199, 49776626530],
      [61019921058, 36200884729, 50706822949, 35448425552, 15415339199, 49776626530],
    ],
  },
  {
    label: 'Vitesse (cas le plus exigeant, relevé avec l’ancienne répartition adaptative)',
    objective: 'vitesse',
    builds: [
      [50634967736, 36200884729, 50706822949, 35448425552, 20215349278, 52233557074],
      [31515553228, 36200884729, 58172565462, 56667443786, 15415339199, 49776626530],
      [31515553228, 36200884729, 50706822949, 56667443786, 15415339199, 49776626530],
      [61019921058, 36200884729, 24242342660, 56667443786, 15415339199, 49776626530],
      [61019921058, 36200884729, 50706822949, 35448425552, 15415339199, 49776626530],
    ],
  },
];

const BASE_CAP = 40; // "Bas" — le seul préréglage où BUCKET_CAP=3000 reste validé par construction (rien de plus petit à comparer contre).
const BASE_BUCKET_CAP = 3000;

type Formula = { label: string; bucketCapFor: (slotFilterCap: number) => number };
const FORMULAS: Formula[] = [
  { label: 'fixe (ancien comportement)', bucketCapFor: () => BASE_BUCKET_CAP },
  { label: 'racine (×√(cap/40)) — insuffisante à Extrême', bucketCapFor: (cap) => Math.round(BASE_BUCKET_CAP * Math.sqrt(cap / BASE_CAP)) },
  { label: 'linéaire (×cap/40) — RETENUE', bucketCapFor: (cap) => Math.round(BASE_BUCKET_CAP * (cap / BASE_CAP)) },
];

function checkRetention(
  slotFilterCap: number,
  bucketCap: number,
  objectifCas: 'degats' | 'vitesse',
  builds: number[][]
): { survivedA: number; survivedB: number; buildMs: number } {
  const { objective, objectiveStats } = resolveObjectifCli(objectifCas);
  const params: SearchParams = {
    base: sonia.gear.base, artifacts, relic: sonia.gear.relic, pool, requirement, metric: 'eff',
    objective, objectiveStats, maxMs: 10 * 60 * 1000, slotFilterCap, bucketCap,
  };
  const prepared = prepareSearch(params)!;
  const t0 = performance.now();
  const bucketsA = drain(
    buildBuckets('A', [0, 1, 2], prepared, prepared.maxSetsForA)
  );
  const bucketsB = drain(
    buildBuckets('B', [3, 4, 5], prepared, prepared.maxSetsForB)
  );
  const buildMs = performance.now() - t0;

  const idsA = new Set<string>();
  for (const b of bucketsA) for (const c of b.combos) idsA.add(c.runes.map((r) => r.id).sort((a, b2) => a - b2).join(','));
  const idsB = new Set<string>();
  for (const b of bucketsB) for (const c of b.combos) idsB.add(c.runes.map((r) => r.id).sort((a, b2) => a - b2).join(','));

  let survivedA = 0;
  let survivedB = 0;
  for (const ids of builds) {
    if (idsA.has(ids.slice(0, 3).sort((a, b) => a - b).join(','))) survivedA++;
    if (idsB.has(ids.slice(3, 6).sort((a, b) => a - b).join(','))) survivedB++;
  }
  return { survivedA, survivedB, buildMs };
}

for (const ref of REFERENCES) {
  console.log(`\n=== ${ref.label} (${ref.builds.length} demi-builds connus) ===`);
  console.log('preset | cap | formule | bucketCap | moitiés A | moitiés B | construction');
  for (const preset of SLOT_FILTER_PRESETS) {
    for (const f of FORMULAS) {
      const bucketCap = f.bucketCapFor(preset.cap);
      const { survivedA, survivedB, buildMs } = checkRetention(preset.cap, bucketCap, ref.objective, ref.builds);
      const total = ref.builds.length;
      const flag = survivedA < total || survivedB < total ? '  ⚠️ PERTE' : '';
      console.log(
        `${preset.key.padEnd(7)} | ${String(preset.cap).padEnd(3)} | ${f.label.padEnd(38)} | ${String(bucketCap).padEnd(9)} | ${survivedA}/${total} | ${survivedB}/${total} | ${buildMs.toFixed(0)}ms${flag}`
      );
    }
  }
}
