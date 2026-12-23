/// <reference lib="webworker" />
// La lecture d'une capture de l'écran de préparation de siège, hors du fil de
// l'interface : 1 à 3 s, jusqu'à 9 s pour une capture de tout un écran 4K —
// l'écran ne doit pas figer pendant ce temps.
//
// ⚠️ La banque de portraits (2 Mo) est un fichier À PART, demandé à la première
// lecture : importée ici, elle ferait partie du code du Worker, analysée comme
// du code et retéléchargée dès que ce code change. Son nom porte l'empreinte
// de son contenu : le navigateur le garde tant que la banque ne change pas.
import gabaritsJson from '../lib/capture/chiffres-gabarits.json';
import { lireEcranPreparation } from '../lib/capture/ecranPreparation';
import { Banque, lireBanque } from '../lib/capture/portraits';
import type { Gabarits } from '../lib/capture/chiffres';
import type { DemandeLecture, ReponseLecture } from '../lib/capture/lectureNavigateur';

// ⚠️ Cette forme exacte, que Vite reconnaît pour émettre le fichier.
const URL_BANQUE = new URL('../lib/capture/banque-portraits.bin', import.meta.url);

// La banque se charge à la première demande, puis vit autant que le Worker. Un échec n'est pas
// retenu : la capture suivante la redemande.
let banque: Promise<Banque> | null = null;
function laBanque(): Promise<Banque> {
  banque ??= fetch(URL_BANQUE)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then((octets) => new Banque(lireBanque(new Uint8Array(octets))))
    .catch((e) => {
      banque = null;
      throw e;
    });
  return banque;
}

self.onmessage = async (e: MessageEvent<DemandeLecture>) => {
  const { id, image } = e.data;
  try {
    // ⚠️ VIT facultative : un counter se lit aussi sur trois portraits
    // recadrés, sans pastille de VIT (cartes.ts, `vitFacultative`).
    const lecture = lireEcranPreparation(image, await laBanque(), gabaritsJson as Gabarits, { vitFacultative: true });
    self.postMessage({ id, lecture } satisfies ReponseLecture);
  } catch {
    self.postMessage({ id, lecture: null, panne: true } satisfies ReponseLecture);
  }
};
