// Tests de rendu — Siège · Recommandations, un runage par défense : les onglets
// « Runage » du volet d'un deck (src/components/siege/RecoCard.tsx, `DetailDeck`), le
// runage fusionné et sa marque « ajusté », et le verdict qui dit contre quelle défense
// le deck est jouable. Calcul dans src/lib/recoRunage.ts. Données fabriquées.

import { DetailDeck, VerdictDeck } from '../../src/components/siege/RecoCard';
import { useGestesRunage, type GestesDeck } from '../../src/hooks/useGestesDeck';
import { fr } from '../../src/i18n/fr';
import type { DeckMatch } from '../../src/lib/recoMatch';
import type { Reco, RecoCounter, RecoDeck, RecoSlot } from '../../src/types';
import { ok, titre } from '../outils';
import { auTelephone, rendre, texteVisible } from './outils-rendu';

const tr = fr.carteReco.choixRunage;
const slot = (com2usId: number, name: string, o: Partial<RecoSlot> = {}): RecoSlot => ({ com2usId, name, stats: {}, setOptions: [[]], artifacts: { element: [], archetype: [] }, ...o });
const def = (noms: string[], o: Partial<RecoCounter> = {}): RecoCounter => ({ monsters: noms.map((name, i) => ({ com2usId: 900 + i + name.length, name })), note: '', ...o });
// La Précision s'affiche toujours en total, même sans les données du monstre.
const CHLOE = def(['Chloe', 'Odin', 'Adriana'], { ajustements: [{ com2usId: 11, stats: { acc: 87 } }] });
const KINKI = def(['Kinki', 'Windy', 'Lulu']);
const deck = (counters: RecoCounter[]): RecoDeck => ({
  name: '', note: '', counters,
  slots: [slot(11, 'Trevor', { stats: { acc: 41 } }), slot(12, 'Bella', { stats: { acc: 62 } }), slot(13, 'Loren')],
});
const reco = (d: RecoDeck): Reco => ({ id: 'r', origin: 'mine', name: 'Offs', author: '', note: '', decks: [d] });
const rien = () => {};
const GESTES = new Proxy({}, { get: () => rien }) as GestesDeck;
const detail = (d: RecoDeck, o: { runageDepart?: number | null; editing?: boolean } = {}) =>
  rendre(<DetailDeck reco={reco(d)} deck={d} deckIndex={0} monsters={[]} monsterByCom2us={new Map()} match={null} editing={o.editing ?? false} hit={null} recos={GESTES} runageDepart={o.runageDepart ?? null} />);

export function testRenduRecosRunage() {
  titre('rendu · Siège · Recommandations — un runage par défense');
  for (const [format, rendu] of [['ordinateur', (f: () => string) => f()], ['téléphone', auTelephone]] as const) {
    const base = rendu(() => detail(deck([CHLOE, KINKI])));
    ok(base.includes('data-choix-runage') && texteVisible(base).includes(tr.base), `${format} : les onglets « Runage » au-dessus des monstres — Base, puis chaque défense visée`);
    ok(base.includes(`aria-label="${tr.contre('Chloe - Odin - Adriana')}"`) && base.includes(`aria-label="${tr.contre('Kinki - Windy - Lulu')}"`), `${format} : une défense se reconnaît à ses portraits, son nom pour le lecteur d’écran`);
    ok(texteVisible(base).includes('41%') && !texteVisible(base).includes('87%') && !base.includes('data-ajuste'), `${format} : sur la base, le runage de base, rien d’ajusté`);

    const contre = rendu(() => detail(deck([CHLOE, KINKI]), { runageDepart: 0 }));
    ok(texteVisible(contre).includes('87%') && !texteVisible(contre).includes('41%'), `${format} : contre Chloe, la Précision ajustée remplace celle de la base`);
    ok(contre.includes('data-ajuste') && texteVisible(contre).includes(tr.ajuste), `${format} : ce qui est ajusté porte « ajusté »`);
    ok(texteVisible(contre).includes('62%'), `${format} : le reste suit la base`);
    ok(!rendu(() => detail(deck([CHLOE, KINKI]), { runageDepart: 1 })).includes('data-ajuste'), `${format} : contre une défense sans ajustement, la base, rien de marqué`);

    ok(texteVisible(rendu(() => detail(deck([CHLOE]), { runageDepart: 0, editing: true }))).includes(tr.editionContre), `${format} : en édition contre une défense, on sait que ça ne vaut que contre elle`);
    const sans = rendu(() => detail(deck([])));
    ok(sans.includes('data-choix-runage') && !sans.includes('data-onglet-defense') && sans.includes(`aria-label="${fr.carteReco.ajouterDefense}"`),
      `${format} : sans défense visée, « Base » seul et « + Défense » — de quoi découvrir la fonction`);

    // ⚠️ Plus de bloc « Fort contre » en bas : les défenses ne sont qu'en onglets.
    ok(!texteVisible(base).includes('Fort contre'), `${format} : les défenses ne se redisent plus sous les monstres`);
    // Sous l'onglet d'une défense : sa bande — fiabilité, précision entière, crayon.
    const notee = rendu(() => detail(deck([{ ...KINKI, note: 'si Kinki est en lead', fiabilite: 3 }]), { runageDepart: 0 }));
    ok(notee.includes('data-bande-defense') && notee.includes('aria-label="Fiabilité 3 sur 5"') && texteVisible(notee).includes('si Kinki est en lead')
      && notee.includes(`aria-label="${fr.carteReco.modifierDefense}"`), `${format} : sous l’onglet d’une défense, sa fiabilité, sa précision en entier et son crayon`);
    ok(!base.includes('data-bande-defense'), `${format} : sur « Base », pas de bande`);
  }

  // L'édition sur l'onglet d'une défense : les gestes de runage écrivent SES ajustements,
  // la base ne bouge pas ; sur « Base », la base.
  let resultat: RecoDeck | null = null;
  const modifierDeck: GestesDeck['modifierDeck'] = (_id, _d, fn) => { resultat = fn(deck([CHLOE, KINKI])); };
  const surDeck = new Proxy({}, { get: (_c, k) => (k === 'modifierDeck' ? modifierDeck : rien) }) as GestesDeck;
  function Geste({ ci, faire }: { ci: number | null; faire: (g: GestesDeck) => void }) {
    faire(useGestesRunage(surDeck, ci));
    return null;
  }
  const apres = (ci: number | null, faire: (g: GestesDeck) => void) => {
    resultat = null;
    rendre(<Geste ci={ci} faire={faire} />);
    return resultat as RecoDeck | null;
  };
  const kinki = apres(1, (g) => g.setSlotStat('r', 0, 2, 'acc', 100));
  ok(kinki?.slots[2].stats.acc === undefined && JSON.stringify(kinki?.counters[1].ajustements) === JSON.stringify([{ com2usId: 13, stats: { acc: 100 } }]),
    'une stat posée contre Kinki : un ajustement de Loren contre Kinki, la base intacte');
  const retour = apres(0, (g) => g.setSlotStat('r', 0, 0, 'acc', 41));
  ok(retour !== null && !('ajustements' in retour.counters[0]), 'revenue à la valeur de la base : l’ajustement disparaît');
  ok(apres(null, (g) => g.setSlotStat('r', 0, 0, 'acc', 50)) === null, 'sur « Base », ce sont les gestes du deck, inchangés');

  // Le verdict : jouable, et contre quelle défense quand la base ne passe pas.
  const d = deck([CHLOE]);
  const dm: DeckMatch = { status: 'ok', slots: [], okCount: 3, filled: 3, team: null, copies: null, runagesOk: [CHLOE], parRunage: [] };
  ok(texteVisible(rendre(<VerdictDeck dm={dm} deck={d} monsterByCom2us={new Map()} />)).includes(fr.carteReco.jouableContre('Chloe - Odin - Adriana')),
    'la base ne passe pas, le runage contre Chloe si : le verdict le dit');
  ok(!texteVisible(rendre(<VerdictDeck dm={{ ...dm, runagesOk: [null, CHLOE] }} deck={d} monsterByCom2us={new Map()} />)).includes(fr.carteReco.jouableContre('Chloe - Odin - Adriana')),
    'la base passe : rien de plus à dire');
}
