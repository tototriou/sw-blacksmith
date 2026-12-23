// L'avancement montré entre la construction des moitiés et l'appariement
// (src/lib/progressionEspace.ts) : une seule barre, qui ne recule jamais, et
// des calculs qui rendent la même chose qu'on les suive ou non.
import { egal, ok, titre } from './outils';
import { partieDe, suiviDeLEspace, type EtapeEspace } from '../src/lib/progressionEspace';

export function testProgressionEspace(): void {
  titre('Avancement entre la construction et l’appariement · une barre, deux étapes');
  const suivre = () => {
    const etat = { t: 0, recus: [] as [EtapeEspace, number][] };
    return { etat, suivi: suiviDeLEspace((etape, pct) => { etat.recus.push([etape, Math.round(pct * 1000) / 1000]); }, 150, () => etat.t) };
  };

  const court = suivre();
  for (const part of [0, 0.5, 1]) { court.etat.t += 40; court.suivi.comptage(part); }
  egal(court.etat.recus, [], 'un espace analysé en moins de 150 ms ne montre rien, pas même sa fin');

  const seul = suivre();
  for (const part of [0, 0.25, 0.5]) { seul.etat.t += 200; seul.suivi.comptage(part); }
  seul.etat.t += 10; seul.suivi.comptage(0.9);
  seul.suivi.comptage(1);
  egal(seul.etat.recus, [['comptage', 0], ['comptage', 0.25], ['comptage', 0.5], ['lancement', 1]],
    'sans rangement, le comptage remplit la barre ; un message par 150 ms au plus, et la fin toujours dite');

  const deux = suivre();
  for (const etape of ['rangement', 'comptage'] as const) for (const part of [0, 0.5, 1]) { deux.etat.t += 200; deux.suivi[etape](part); }
  const pcts = deux.etat.recus.map(([, pct]) => pct);
  egal(deux.etat.recus.map(([etape]) => etape), ['rangement', 'rangement', 'rangement', 'comptage', 'comptage', 'lancement'], 'le rangement, le comptage, puis le lancement de la recherche');
  ok(pcts.every((v, i) => i === 0 || v >= pcts[i - 1]) && pcts[0] === 0 && pcts[2] === pcts[3] && pcts[2] < 1 && pcts[5] === 1,
    `la barre ne recule pas d’une étape à l’autre et finit pleine (${pcts.join(', ')})`);

  const parts: number[] = [];
  const partie = partieDe((p) => parts.push(p), 0.5, 0.75);
  partie!(0); partie!(1);
  egal(parts, [0.5, 0.75], 'une partie d’un calcul avance entre ses deux bornes');
  egal(partieDe(undefined, 0, 1), undefined, 'sans suivi demandé, rien à appeler');
}
