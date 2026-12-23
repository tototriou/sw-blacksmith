// Les fiches de compétences (src/lib/monsterSkills.ts) : une absence se
// mémorise, un échec se redemande.

import { chargerDetail, suivreDetails, type DetailMonstre } from '../src/lib/monsterSkills';
import { egal, ok, titre } from './outils';

const fiche = (id: number) => JSON.stringify({ com2usId: id, competences: [] });
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
// ⚠️ Des identifiants propres à ce test : la mémoire de session est commune.
const ID = 990_000;

export async function testFichesEnEchec() {
  const fetchReel = globalThis.fetch;
  const demandes = new Map<number, number>();
  let repondre: (id: number, essai: number) => Response | Promise<Response> = () => new Response('', { status: 404 });
  globalThis.fetch = (async (url: string) => {
    const id = Number(/(\d+)\.json$/.exec(url)![1]);
    const essai = (demandes.get(id) ?? 0) + 1;
    demandes.set(id, essai);
    return repondre(id, essai);
  }) as typeof fetch;
  const coupe = () => Promise.reject<Response>(new TypeError('Failed to fetch'));
  try {
    titre('Fiches de compétences — ce qui se mémorise');
    const deuxFois = async (id: number) => [await chargerDetail(id), await chargerDetail(id)].map((d) => d?.com2usId ?? null);
    egal([await deuxFois(ID), demandes.get(ID)], [[null, null], 1], 'fiche absente (404) : demandée une seule fois');
    repondre = (id, essai) => (essai === 1 ? coupe() : new Response(fiche(id)));
    egal([await deuxFois(ID + 1), demandes.get(ID + 1)], [[null, ID + 1], 2], 'réseau coupé : redemandée, et obtenue');
    egal([(await chargerDetail(ID + 1))?.com2usId, demandes.get(ID + 1)], [ID + 1, 2], 'fiche obtenue : gardée');
    repondre = (id, essai) => (essai === 1 ? new Response('', { status: 503 }) : new Response(fiche(id)));
    egal([await deuxFois(ID + 2), demandes.get(ID + 2)], [[null, ID + 2], 2], 'serveur en erreur : redemandée, et obtenue');
    repondre = () => new Response('<!doctype html>');
    egal([await deuxFois(ID + 3), demandes.get(ID + 3)], [[null, null], 1], 'page HTML à la place (serveur de développement) : une absence');

    titre('Fiches de compétences — suivies pour un calcul');
    // 10 arrive, 11 n'existe pas, 12 échoue deux fois.
    repondre = (id, essai) => (id === ID + 11 ? new Response('', { status: 404 }) : id === ID + 12 && essai < 3 ? coupe() : new Response(fiche(id)));
    const recues: [number, boolean][][] = [];
    const noter = (f: [number, DetailMonstre | null][]) => void recues.push(f.map(([id, d]) => [id - ID, d !== null]));
    const arreter = suivreDetails([ID + 10, ID + 11, ID + 12], noter, 5);
    for (let i = 0; i < 200 && recues.length < 2; i++) await attendre(5);
    egal(recues, [[[10, true], [11, false]], [[12, true]]], 'les fiches obtenues d’abord, celle en échec quand elle arrive, jamais comme un kit vide');
    egal([10, 11, 12].map((n) => demandes.get(ID + n)), [1, 1, 3], 'seule la fiche en échec est redemandée');
    arreter();

    repondre = coupe;
    let appels = 0;
    const stop = suivreDetails([ID + 20], () => void appels++, 5);
    for (let i = 0; i < 200 && (demandes.get(ID + 20) ?? 0) < 2; i++) await attendre(5);
    stop();
    const alArret = demandes.get(ID + 20)!;
    await attendre(40);
    ok(alArret >= 2 && demandes.get(ID + 20) === alArret && appels === 0, 'arrêtée : plus aucune demande');
  } finally {
    globalThis.fetch = fetchReel;
  }
}
