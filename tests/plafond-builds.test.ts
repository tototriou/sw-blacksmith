// Le plafond de builds selon la mémoire, dans l'application de bureau
// (src/lib/plafondBuilds.ts, bureau/memoire.ts, bureau/preload.ts,
// src/lib/bureau.ts, src/workers/runeBuildOptim.worker.ts).
//
// ⚠️ Un plafond trop haut ferait fermer la fenêtre par le système, sans
// reprise ; une lecture en échec qui ne retomberait pas sur le plafond du site
// ferait lever la page ou inventerait une mémoire. La vraie lecture
// (`os.totalmem()`) n'est exercée que par l'application elle-même.

import { readFileSync } from 'node:fs';
import { MAX_COLLECTED, type SearchParams } from '../src/lib/runeBuildOptim';
import { PLAFOND_BUREAU_MAX, avecPlafondDeLaMachine, plafondDeBuilds } from '../src/lib/plafondBuilds';
import { memoireTotale } from '../src/lib/bureau';
import { egal, ok, titre } from './outils';

const Go = 1024 ** 3;
const sansCommentaires = (source: string) =>
  source.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

export default async function testPlafondBuilds() {
  titre('plafond de builds — selon la mémoire (src/lib/plafondBuilds.ts)');
  egal(plafondDeBuilds(null), MAX_COLLECTED, 'sans mémoire lue (site, téléphone) : le plafond du site');
  egal(MAX_COLLECTED, 1_000_000, 'le plafond du site reste le million');
  egal(plafondDeBuilds(4 * Go), 1_000_000, '4 Go : jamais sous le plafond du site');
  egal(plafondDeBuilds(8 * Go), 3_000_000, '8 Go : 3 M (un quart de la mémoire à 600 octets par build, au million inférieur)');
  egal(plafondDeBuilds(16 * Go), 7_000_000, '16 Go : 7 M');
  egal(plafondDeBuilds(32 * Go), 14_000_000, '32 Go : 14 M');
  egal(plafondDeBuilds(64 * Go), PLAFOND_BUREAU_MAX, '64 Go : borné à 20 M');
  egal(PLAFOND_BUREAU_MAX, 20_000_000, 'borne haute : 20 M');
  for (const illisible of [0, -8 * Go, Number.NaN, Number.POSITIVE_INFINITY]) {
    egal(plafondDeBuilds(illisible), MAX_COLLECTED, `mémoire ${String(illisible)} : le plafond du site`);
  }
  for (let go = 1; go <= 256; go *= 2) {
    const p = plafondDeBuilds(go * Go);
    ok(p % 1_000_000 === 0 && p >= MAX_COLLECTED && p <= PLAFOND_BUREAU_MAX && p * 600 <= Math.max(go * Go * 0.25, MAX_COLLECTED * 600),
      `${go} Go : ${p} builds, un multiple du million, dans les bornes, au plus un quart de la mémoire`);
  }

  titre('plafond de builds — les paramètres de la recherche (avecPlafondDeLaMachine)');
  const params = { marque: 'paramètres' } as unknown as SearchParams;
  ok(avecPlafondDeLaMachine(params, null) === params, 'hors du bureau : paramètres rendus tels quels, sans copie');
  const auBureau = avecPlafondDeLaMachine(params, 16 * Go);
  egal(auBureau.maxCollected, 7_000_000, 'au bureau, 16 Go : le plafond de la machine');
  ok(auBureau !== params && params.maxCollected === undefined, 'au bureau : une copie, l’original intact');
  const pose = { ...params, maxCollected: 250 } as SearchParams;
  ok(avecPlafondDeLaMachine(pose, 16 * Go) === pose, 'un plafond posé par l’appelant (mesure, diagnostic) reste le sien');

  titre('plafond de builds — côté page (src/lib/bureau.ts)');
  const g = globalThis as { swblacksmithBureau?: unknown };
  const avant = g.swblacksmithBureau;
  try {
    delete g.swblacksmithBureau;
    egal(await memoireTotale(), null, 'site, sans pont : null');
    const pont = (rendu: () => Promise<unknown>) => ({ bureau: true, plateforme: 'win32', coeursPhysiques: async () => 8, memoireTotale: rendu });
    g.swblacksmithBureau = pont(async () => 16 * Go);
    egal(await memoireTotale(), 16 * Go, 'bureau : la mémoire lue par le processus principal');
    for (const illisible of [null, 0, -2, 7.5, '17179869184', Number.NaN, Number.MAX_VALUE, {}]) {
      g.swblacksmithBureau = pont(async () => illisible);
      egal(await memoireTotale(), null, `bureau, réponse ${JSON.stringify(illisible)} : null`);
    }
    g.swblacksmithBureau = pont(() => Promise.reject(new Error('aucun gestionnaire pour bureau:memoire-totale')));
    egal(await memoireTotale(), null, 'bureau, demande rejetée : null, sans rejet');
    g.swblacksmithBureau = { bureau: true, plateforme: 'win32', coeursPhysiques: async () => 8 };
    egal(await memoireTotale(), null, 'bureau d’une version sans le canal : null, sans rejet');
  } finally {
    if (avant === undefined) delete g.swblacksmithBureau;
    else g.swblacksmithBureau = avant;
  }

  titre('plafond de builds — le pont et le Worker, contrôlés sur la source');
  const preload = sansCommentaires(readFileSync('bureau/preload.ts', 'utf8'));
  ok(/memoireTotale:\s*\(\):\s*Promise<number \| null>\s*=>\s*ipcRenderer\.invoke\('bureau:memoire-totale'\)/.test(preload),
    'préchargement : `memoireTotale()` demande `bureau:memoire-totale` (invoke), rien d’autre');
  const memoire = sansCommentaires(readFileSync('bureau/memoire.ts', 'utf8'));
  ok(/ipcMain\.handle\('bureau:memoire-totale',\s*\(e\)\s*=>\s*\{\s*if \(!deLaPage\(e\)\) return null;\s*return totalmem\(\);/.test(memoire)
    && /e\.sender === fenetre\.webContents/.test(memoire),
    'processus principal : `os.totalmem()`, et seulement pour la page de SA fenêtre');
  const main = sansCommentaires(readFileSync('bureau/main.ts', 'utf8'));
  ok(/brancherMemoire\(fenetre\);/.test(main), 'processus principal : le canal est branché sur la fenêtre');
  const worker = sansCommentaires(readFileSync('src/workers/runeBuildOptim.worker.ts', 'utf8'));
  ok(/const demandee = avecPlafondDeLaMachine\(e\.data\.params, memoireTotale\);/.test(worker),
    'Worker de recherche : les paramètres de la demande passent par `avecPlafondDeLaMachine`');
  ok(/const params = demandee\.auDelaDuPlafond && !classement \? \{ \.\.\.demandee, auDelaDuPlafond: false \} : demandee;/.test(worker),
    'Worker de recherche : sans classeur pour garder les meilleurs, la recherche s’arrête au plafond');
  ok(/if \(params\.auDelaDuPlafond\) classement\.port\.postMessage\(\{ type: 'selection', idRecherche: classement\.idRecherche, plafond: params\.maxCollected \?\? MAX_COLLECTED \}\);/.test(worker)
    && worker.indexOf("type: 'selection'") < worker.indexOf('new EmetteurCandidats('),
    'Worker de recherche : le nombre de builds à garder part au classeur avant le premier bloc');
  // Le classeur qui le reçoit est le vrai Worker, importé :
  // testClassementSelectionVraiWorker (classement-publication.test.ts).
  // Le hook qui pose la mémoire dans la demande au Worker se vérifie sur le
  // vrai hook, au navigateur : tests/rendu/recherche-coeurs.test.ts.
}
