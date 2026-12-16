// La taille de la file de résolution (`kDeLaFile`,
// artifactQueue.ts) : 300 builds en mode relique « recherche », 100 sinon,
// dès le lancement, lue sur le contexte de la recherche LANCÉE.
//
// Les contextes viennent des producteurs mêmes de l'écran
// (`relicIntentDepuisEtat`, puis `resoudreContexteRelique`), jamais d'un
// objet écrit à la main : le mode testé est celui que la recherche porte.
// Le dépôt n'a pas d'infrastructure de test React : les deux appels (l'écran,
// le CLI) se contrôlent sur la source.

import { readFileSync } from 'node:fs';
import { K_BUILDS_OPTIMISES, K_BUILDS_RECHERCHE_RELIQUE, kDeLaFile } from '../src/lib/artifactQueue';
import { resoudreContexteRelique } from '../src/lib/relicOptim';
import { relicIntentDepuisEtat } from '../src/hooks/useOptimizerState';
import { RelicDetail } from '../src/types';
import { egal, ok, titre } from './outils';

const PORTEE: RelicDetail = { id: 1, upgrade: 9, main: { code: 101, value: 12 }, unique: { type: 1, tranche: 1000, percent: 2 } };
const AUTRE: RelicDetail = { id: 2, upgrade: 9, main: { code: 100, value: 12 }, unique: { type: 1, tranche: 1000, percent: 2 } };

export function testKDeLaFile() {
  titre('File de résolution — sa taille selon le mode relique');

  egal([K_BUILDS_OPTIMISES, K_BUILDS_RECHERCHE_RELIQUE], [100, 300], 'les deux tailles de file : 100 et 300');
  egal(kDeLaFile(undefined), 100, 'aucune recherche lancée : 100');

  const ctx = (optimiser: boolean, principale: 'equipped' | 'libre', portee: RelicDetail | undefined) =>
    resoudreContexteRelique(relicIntentDepuisEtat(optimiser, principale, 'libre', 0), portee, [PORTEE, AUTRE]);
  const off = ctx(false, 'libre', PORTEE);
  const equipee = ctx(true, 'equipped', PORTEE);
  const equipeeSansRelique = ctx(true, 'equipped', undefined);
  const recherche = ctx(true, 'libre', PORTEE);
  const rechercheSansRelique = ctx(true, 'libre', undefined);
  egal([off.mode, equipee.mode, equipeeSansRelique.mode, recherche.mode, rechercheSansRelique.mode],
    ['off', 'equipped', 'equipped', 'recherche', 'recherche'], 'précondition : les modes du vrai producteur');
  egal(kDeLaFile(off), 100, '« Off » : 100 (et pas de file : l’optimisation d’artéfacts est coupée)');
  egal(kDeLaFile(equipee), 100, '« Équipée » : 100, inchangé');
  egal(kDeLaFile(equipeeSansRelique), 100, '« Équipée » sans relique portée : 100');
  egal(kDeLaFile(recherche), 300, '« recherche » : 300');
  egal(kDeLaFile(rechercheSansRelique), 300, '« recherche », monstre sans relique (le défaut) : 300');

  titre('File de résolution — K suit la recherche LANCÉE, l’écran et le CLI par la même fonction');

  // L'écran : K vient du contexte posé par `run(params)` (`search.relicContext`),
  // jamais des réglages courants.
  const ecran = readFileSync('src/components/outils/OptimizerSection.tsx', 'utf8');
  ok(/relicContext: relicContextRecherche, run, stop \} = search;/.test(ecran),
    'écran : `relicContextRecherche` est le contexte de la recherche lancée (`useBuildOptimSearch`)');
  // L'effet qui pousse la vue au propriétaire, jusqu'à ses dépendances.
  const effetVue = ecran.match(/useEffect\(\(\) => \{\s*changerVue\(\{([\s\S]*?)\}\);\s*\}, \[changerVue,[^\]]*\]\);/);
  const appelFile = effetVue?.[0] ?? '';
  // Via `cibleDeLaFile`, qui rend `kDeLaFile` du même contexte
  // sans l'interrupteur « Vérifier toutes les combinaisons trouvées »
  // (tests/verifier-toutes.test.ts).
  ok(appelFile !== '' && !appelFile.includes('toutVerifier') && /contexteResultat\(\{[\s\S]*?toutVerifier: verifierToutesLesCombinaisons \}\);/.test(ecran),
    'écran : la cible de vérification est photographiée au lancement, jamais envoyée avec la vue');
  egal((ecran.match(/kDeLaFile\(/g) ?? []).length, 0, 'écran : aucun K recopié');
  // Les clés de la vue : réglages d'affichage seuls (tri et son sens, bornes
  // d'affichage, mesure, page, dépassement, colonnes du tableau), jamais un
  // réglage de recherche.
  const clesVue = [...(effetVue?.[1] ?? '').matchAll(/(?:^|[{,])\s*(\w+)(?=\s*[:,}]|\s*$)/g)].map((m) => m[1]).sort();
  egal(clesVue, ['afficherDepassement', 'bornes', 'colonnesCompletes', 'metric', 'page', 'sens', 'tri'],
    'écran : seuls tri, sens, bornes d’affichage, mesure, page, dépassement et colonnes du tableau parviennent au propriétaire');
  // La vue du lancement (`run`) : les mêmes clés, colonnes du tableau
  // comprises — sans elles, la première vue d'une recherche lancée en
  // tableau arrivait sans les onze valeurs. Le quatrième argument (la
  // profondeur « Exhaustif », tests/profondeur-exhaustive.test.ts) n'est pas
  // la vue : il reste hors de la capture.
  const vueRun = ecran.match(/run\(params, photo, \{([\s\S]*?)\}(?:, \{ exhaustif: [^}]*\})?\);/)?.[1] ?? '';
  const clesRun = [...vueRun.matchAll(/(?:^|[{,])\s*(\w+)(?=\s*[:,}]|\s*$)/g)].map((m) => m[1]).sort();
  egal(clesRun, clesVue, 'écran : la vue du lancement porte les mêmes clés que celle de l’effet');
  ok(/\.\.\.\(formeResultats === 'tableau' \? \{ colonnesCompletes: true \} : \{\}\)\s*$/.test(vueRun),
    'écran : le lancement demande les colonnes complètes sous la même condition que l’effet (forme « tableau »)');

  // Le CLI : le contexte de la recherche lancée (`params.relicContext`).
  const cli = readFileSync('scripts/lib/classementCli.ts', 'utf8');
  ok(/const K = cibleDeLaFile\(\{ relicContext: params\.relicContext, toutVerifier: toutVerifierDeLaRecette\(recipe\) \}\);/.test(cli),
    'CLI : `K = cibleDeLaFile({ relicContext: params.relicContext, … })`, le K qu’il annonce');
  ok(/classerEnLocal\(photo, e\.candidates,/.test(cli) && /contexteDeResultatCli\(recipe, loaded, params, e\.realDamage, e\.toutResoudre \|\| toutVerifierDeLaRecette\(recipe\)\)/.test(cli),
    'CLI : sa file est celle du corps du classeur, cible photographiée dans son contexte');

  // Aucun autre appel de production ne choisit sa taille de file à la main.
  const appels = [ecran, cli, readFileSync('scripts/optimizer-search.ts', 'utf8')]
    .flatMap((s) => s.match(/prochainsATraiter\([^)]*\)[^;]*;/g) ?? []);
  ok(appels.every((a) => !/K_BUILDS_OPTIMISES|\b100\b|\b300\b/.test(a)), `aucun appel de \`prochainsATraiter\` à taille écrite en dur (${appels.length} appel(s))`);
}
