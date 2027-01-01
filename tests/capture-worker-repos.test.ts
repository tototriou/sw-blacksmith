// Le Worker de lecture de capture (src/lib/capture/lectureNavigateur.ts,
// `creerLecteur`) : gardé d'une capture à l'autre, arrêté au repos, jamais
// pendant une lecture.

import { creerLecteur, type DemandeLecture, type ReponseLecture } from '../src/lib/capture/lectureNavigateur';
import { egal, titre } from './outils';

const REPOS = 60;
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
const image = () => ({ largeur: 1, hauteur: 1, rgba: new Uint8Array(4) });

// Un Worker qui ne répond que quand le test le dit.
class FauxWorker {
  onmessage: ((e: MessageEvent<ReponseLecture>) => void) | null = null;
  onerror: (() => void) | null = null;
  recues: number[] = [];
  arrete = false;
  postMessage(d: DemandeLecture) { this.recues.push(d.id); }
  terminate() { this.arrete = true; }
  repondre() { this.onmessage?.({ data: { id: this.recues.shift()!, lecture: null } } as MessageEvent<ReponseLecture>); }
}

export async function testCaptureWorkerRepos() {
  titre('Lecture de capture — le Worker au repos');
  const crees: FauxWorker[] = [];
  const lire = creerLecteur(() => {
    const w = new FauxWorker();
    crees.push(w);
    return w as unknown as Worker;
  }, REPOS);
  const etat = () => crees.map((w) => (w.arrete ? 'arrêté' : 'vivant'));

  egal(etat(), [], 'aucun Worker avant la première capture');
  const premiere = lire(image());
  await attendre(REPOS * 2);
  egal(etat(), ['vivant'], 'une lecture plus longue que le repos n’est pas coupée');
  crees[0].repondre();
  await premiere;
  const deux = [lire(image()), lire(image())];
  egal([etat(), crees[0].recues.length], [['vivant'], 2], 'les captures suivantes prennent le même Worker');
  crees[0].repondre();
  await deux[0];
  await attendre(REPOS * 2);
  egal(etat(), ['vivant'], 'une réponse sur deux : le repos ne commence pas');
  crees[0].repondre();
  await deux[1];
  await attendre(REPOS * 2);
  egal(etat(), ['arrêté'], 'après le repos, le Worker est arrêté');

  const apres = lire(image());
  egal(etat(), ['arrêté', 'vivant'], 'une capture après l’arrêt en recrée un');
  crees[1].onerror?.();
  egal([(await apres).panne, etat()], [true, ['arrêté', 'arrêté']], 'une panne répond à la lecture en cours et arrête le Worker');
  const reprise = lire(image());
  await attendre(REPOS * 2);
  egal(etat(), ['arrêté', 'arrêté', 'vivant'], 'après une panne, la lecture suivante a son Worker, sans arrêt hérité');
  crees[2].repondre();
  await reprise;
  await attendre(REPOS * 2);
}
