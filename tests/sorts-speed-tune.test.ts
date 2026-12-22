// Les sorts et les cibles choisis dans « Voir le speed tune », gardés avec
// l'équipe (src/lib/sortsSpeedTune.ts). Le parcours dans l'app est au banc
// navigateur : rendu/speed-tune-export.test.ts.
import { egal, ok, titre } from './outils';
import {
  avecPlaces,
  avecSorts,
  choixDeLEquipe,
  lireSortsSpeedTune,
  sortsAMemoriser,
  sortsApresReimport,
  sortsPourMonstres,
} from '../src/lib/sortsSpeedTune';
import { analyseAutomatique, type DonneesKit, type EntreeAuto } from '../src/lib/speedTuneAuto';
import { actualiserEquipes } from '../src/lib/suiviExport';
import type { Monster, SiegeSlot, SiegeTeam, SortsSpeedTune } from '../src/types';

const place = (id: number | null, unitId?: number): SiegeSlot => ({
  monsterId: id === null ? null : String(id), runeSpeed: 150, tick: 0, sets: ['swift'], ...(unitId ? { unitId } : {}),
});
const equipe = (id: string, ids: number[], sorts?: SortsSpeedTune): SiegeTeam =>
  avecSorts({ id, lead: 0, tickAlertDismissed: false, slots: ids.map((m) => place(m, 100 + m)) }, sorts);

export default function testSortsSpeedTune() {
  titre('Speed tuning — sorts et cibles gardés avec l’équipe');

  const tout: SortsSpeedTune = {
    sort: { '1': 'A', '1#2': 'B', '2': '' },
    sort2: { '2': 'C' },
    cible: { '1': '2', '3': ['1', '2'] },
    atbChoisi: { '3': 2 },
    ordre: ['1', '1#2', '3', '2'],
  };

  // ---- Lecture du stockage ----
  egal(lireSortsSpeedTune(JSON.parse(JSON.stringify(tout))), tout, 'un aller-retour par le stockage rend les mêmes choix');
  egal(lireSortsSpeedTune({ sort: { '1': 4, '2': 'A' }, cible: 'x', atbChoisi: { '1': 'z' }, ordre: 3 }), { sort: { '2': 'A' } }, 'ce qui est illisible est écarté, le reste gardé');
  for (const v of [undefined, null, 3, [], {}, { sort: {} }, { cible: { '1': '' } }, { atbChoisi: { '1': 0 } }])
    egal(lireSortsSpeedTune(v), undefined, `rien de choisi : ${JSON.stringify(v)}`);

  // ---- La composition change ----
  egal(
    sortsPourMonstres(tout, ['1', '3', '9']),
    { sort: { '1': 'A', '1#2': 'B' }, cible: { '3': ['1'] }, atbChoisi: { '3': 2 }, ordre: ['1', '1#2', '3'] },
    'un monstre parti emporte ses choix et les cibles qui le visaient ; les autres restent'
  );
  egal(avecPlaces(equipe('e', [1, 2, 3], tout), [3, 1, 2].map((m) => place(m))).sortsSpeedTune, tout, 'les mêmes monstres à d’autres places : rien ne se perd');
  ok(!('sortsSpeedTune' in avecPlaces(equipe('e', [1, 2, 3], tout), [place(7), place(null), place(8)])), 'plus aucun de ses monstres : le champ disparaît');

  // ---- Ce que l'outil donne à garder ----
  const monstre = (uid: string) => (/^allie:[123]$/.test(uid) ? uid.slice(6) : null);
  const kit = (uid: string) => ({ 'allie:1': 'Kit1', 'allie:2': 'Kit2' })[uid] ?? '';
  egal(sortsAMemoriser({ sort: { 'allie:1': 'Kit1', 'allie:2': 'Kit2' }, cible: { 'allie:1': '' } }, null, monstre, kit), undefined,
    'les sorts que l’analyse a remplis d’elle-même ne sont pas des choix');
  egal(
    sortsAMemoriser(
      {
        sort: { 'allie:1': '', 'allie:2': 'Kit2', 'allie:2#2': 'Kit2', 'allie:3#2': 'Z', 'ennemi:1': 'X' },
        sort2: { 'allie:2': 'Second' },
        cible: { 'allie:2': 'allie:3', 'allie:3': ['allie:1', 'ennemi:2'], 'ennemi:1': 'ennemi:2' },
        atbChoisi: { 'allie:3': 2, 'allie:1': 0 },
      },
      ['allie:2', 'allie:2#2', 'allie:1', 'allie:3'],
      monstre,
      kit
    ),
    { sort: { '1': '', '2#2': 'Kit2' }, sort2: { '2': 'Second' }, cible: { '2': '3', '3': ['1'] }, atbChoisi: { '3': 2 }, ordre: ['2', '2#2', '1', '3'] },
    '« Aucun sort », cible, valeur et tour ajouté gardés ; le camp d’en face et un tour sans ligne écartés'
  );
  const uid = (id: string) => `allie:${id}`;
  const rendu = choixDeLEquipe(tout, uid);
  egal(sortsAMemoriser(rendu, rendu.ordre!, monstre, kit), tout, 'rendu à l’outil puis repris : les mêmes choix');
  egal(choixDeLEquipe(undefined, uid), {}, 'une équipe sans choix n’en donne aucun');

  // ---- La carte juge avec ces choix ----
  const effet = (e: Record<string, unknown>, nom: string) => ({
    nom, slot: 3, icone: null, effet: e, rejoue: false, cooldown: 0, atbNiveau1: 0, atbSkillUp: 0, chance: null, neutre: false, buffsEquipe: 0,
  });
  const donnees = {
    kits: new Map(), passifs: new Map(),
    sorts: new Map([[1, [effet({ atbAllie: 100 }, 'Viser'), effet({}, 'Frapper')]], [2, [effet({ atbAllie: 50 }, 'Pousser'), effet({}, 'Mordre')]]]),
  } as unknown as DonneesKit;
  const entrees: EntreeAuto[] = [[1, 160], [2, 90], [3, 150]].map(([id, runeSpeed], i) => ({
    id: `${i}`, runeSpeed, monster: { id, com2usId: id, name: `M${id}`, stats: { speed: 100 } } as unknown as Monster,
  }));
  const juge = (s?: SortsSpeedTune) => analyseAutomatique(entrees, 0, donnees, { choix: choixDeLEquipe(s, (id) => entrees.find((e) => String(e.monster.id) === id)?.id) });
  ok(juge().cibleIndecise, 'sans choix gardé, le sort « sur un allié » laisse la carte indécise');
  ok(juge({ cible: { '1': '2' } }).cibleIndecise, 'une seule des deux cibles désignée : encore indécise');
  const decide = juge({ cible: { '1': '2', '2': '3' } });
  ok(!decide.cibleIndecise, 'les deux cibles gardées : la carte tranche');
  ok(Object.values(decide.mods.get('1')!.atbMod).includes(100), 'et la barre va au monstre visé');
  ok(!juge({ sort: { '1': 'Frapper', '2': '' } }).cibleIndecise, 'un sort sans cible, ou « Aucun sort », tranche aussi');
  const visees = { '1': '2', '2': '3' };
  ok(juge({ sort: { '1#2': 'Viser' }, cible: visees }).cibleIndecise, 'un tour ajouté qui vise sans cible : indécise');
  ok(!juge({ sort: { '1#2': 'Viser' }, cible: { ...visees, '1#2': '3' } }).cibleIndecise, 'sa cible désignée, elle tranche');

  // ---- Réimport du compte ----
  const s = (nom: string): SortsSpeedTune => ({ sort: { '1': nom } });
  const places = (...ids: number[]) => ids.map((m) => place(m));
  egal(
    sortsApresReimport([equipe('a', [1, 2, 3], s('a')), equipe('b', [1, 4, 5], s('b'))], [places(9, 8, 7), places(4, 1, 5), places(3, 2, 1)]),
    [undefined, s('b'), s('a')],
    'réimport : mêmes monstres, même ailleurs dans la liste ou dans un autre ordre → choix gardés'
  );
  egal(
    sortsApresReimport([equipe('a', [1, 2, 3], s('a')), equipe('b', [1, 2, 3]), equipe('c', [1, 2, 3], s('c'))], [places(1, 2, 3), places(1, 2, 3), places(1, 2, 3)]),
    [s('a'), undefined, s('c')],
    'des équipes semblables : chacune garde ceux de son rang'
  );
  egal(sortsApresReimport([equipe('a', [1, 2, 3], s('a'))], [places(1, 2, 4)]), [undefined], 'un monstre a changé : l’équipe repart sans choix');

  // ---- Export suivi (dossier SW Exporter) ----
  const deck = (...ids: number[]) => ({ slots: ids.map((m) => ({ monsterId: String(m), runeSpeed: 200, sets: ['swift'], unitId: 100 + m })) });
  const suivi = actualiserEquipes(
    { teams: [equipe('a', [1, 2, 3], tout), equipe('b', [1, 4, 5], { sort: { '1': 'x', '4': 'y' } })], importes: ['1,2,3', '1,4,5'] },
    [deck(1, 2, 3), deck(1, 6, 5)], 3, () => 'neuf'
  ).teams;
  egal(suivi.map((t) => t.sortsSpeedTune), [tout, { sort: { '1': 'x' } }], 'export suivi : choix gardés, sauf ceux du monstre que le jeu a remplacé');
}
