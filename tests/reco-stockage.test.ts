// La forme stockée des recommandations (src/lib/recoStockage.ts) et l'écriture
// regroupée (`saveLocalDiffere`). ⚠️ Une erreur ici perd une recommandation, ou
// la base sans laquelle une fusion prend tout pour un ajout.

import { ecrireDifferees, lireTravail, purgeDonneesConservees, saveLocal, saveLocalDiffere, setPersistence } from '../src/hooks/usePersistence';
import { recoLiee } from '../src/lib/recoDiscord';
import { ecrireRecos, lienComplet, recosCompletes } from '../src/lib/recoStockage';
import { composerSession } from '../src/lib/session';
import type { Reco, RecoDeck } from '../src/types';
import { egal, faussLocalStorage, ok, titre } from './outils';

const CLE = 'swblacksmith-siege-recos-v1';
const deck = (ids: number[]): RecoDeck => ({
  name: '', note: 'consigne', counters: [],
  slots: ids.map((id) => ({ com2usId: id, name: `M${id}`, stats: { spd: 200 }, setOptions: [['violent']], artifacts: { element: [], archetype: [] } })),
});
const salon = { serveurId: 'G', salonId: 'C1', nomServeur: 'Guilde', nomSalon: 'recos', ecrire: true };
const contenu = { name: 'Défenses', author: 'Toto', note: 'n', decks: [deck([1, 2, 3])], source: 's', contributeurs: ['Toto'] };
const liee = (): Reco => recoLiee(salon, { messageId: 'm1', date: 'd1', reco: contenu }, () => 'r1');
const brut = (r: Reco) => JSON.parse(ecrireRecos({ recos: [r] })).recos[0];

export function testRecoStockageForme() {
  titre('Recos — forme stockée');
  const r = liee();
  const ecrite = brut(r);
  egal(ecrite.lien.base, { messageId: 'm1', date: 'd1', identique: true }, 'non modifiée : la version reçue n’est pas répétée');
  egal((lienComplet(ecrite) as Reco['lien'])?.base, r.lien!.base, 'et se relit entière');
  egal(brut({ ...r, note: 'à moi' }).lien.base.reco, contenu, 'modifiée : la base s’écrit entière');
  egal(brut({ ...r, author: 'Lulu' }).lien.base.reco, contenu, 'un auteur différent, que « modifiée » ignore, suffit à la garder entière');
  egal(brut({ ...r, contributeurs: undefined }).lien.base.reco, contenu, 'un champ absent d’un côté aussi');
  egal(lienComplet(JSON.parse(JSON.stringify(r))), r.lien, 'écrite avant cette forme : relue telle quelle');
  egal([lienComplet(null), lienComplet({}), lienComplet({ lien: 3 })], [undefined, undefined, 3], 'une forme inattendue ne lève pas');

  const { lien: _, ...locale } = r;
  egal(brut(locale), locale, 'sans salon : inchangée');
  const etat = { recos: [r, { ...r, id: 'r2', note: 'à moi' }, locale] };
  egal(JSON.parse(recosCompletes(ecrireRecos(etat))), etat, 'forme complète : toutes les bases');
  egal(recosCompletes('{cassé'), '{cassé', 'illisible : rendue telle quelle');
  const session = composerSession({ maintenant: new Date(0), versionApp: 'x', stockage: { [CLE]: ecrireRecos(etat) }, compte: null, memoire: {}, optimizer: null });
  egal(JSON.parse(session.stockage[CLE]!), etat, 'une session porte la forme complète');
}

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function testEcritureRegroupee() {
  titre('Conservation — écriture regroupée');
  const mem = faussLocalStorage();
  setPersistence(true);
  let composees = 0;
  const poser = (v: string) => saveLocalDiffere(CLE, () => { composees++; return v; });
  for (const v of ['a', 'b', 'c']) poser(v);
  egal([mem.get(CLE), composees], [undefined, 0], 'pendant la frappe : rien n’est composé ni écrit');
  await attendre(400);
  egal([mem.get(CLE), composees], ['c', 1], 'frappe posée : une seule écriture, la dernière');

  poser('d');
  egal([lireTravail(CLE), mem.get(CLE)], ['d', 'd'], 'une lecture écrit d’abord ce qui attend');
  poser('e');
  ecrireDifferees();
  egal(mem.get(CLE), 'e', 'la page qui se ferme écrit ce qui attend');
  poser('f');
  saveLocal(CLE, 'g');
  ecrireDifferees();
  egal(mem.get(CLE), 'g', 'une écriture directe plus récente l’emporte');

  const debut = Date.now();
  while (mem.get(CLE) === 'g' && Date.now() - debut < 4000) { poser('h'); await attendre(100); }
  ok(mem.get(CLE) === 'h' && Date.now() - debut < 2600, 'une frappe continue s’écrit au bout de 2 s');

  poser('i');
  await purgeDonneesConservees();
  ecrireDifferees();
  egal(mem.get(CLE), undefined, '« Tout supprimer » : rien ne ressuscite au rechargement');
  setPersistence(false);
  poser('j');
  ecrireDifferees();
  egal([mem.get(CLE), lireTravail(CLE)], [undefined, 'j'], 'conservation refusée : en mémoire seulement');
}
