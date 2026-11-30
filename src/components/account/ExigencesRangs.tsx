import { useTraduction } from '../../hooks/useLangue';
import { BRANCHES, NIVEAU_LEGENDE, RANGS, RANG_LEGENDE, Rang, objectifsNiveau } from '../../lib/progressionObjectifs';
import { RANG_META } from '../../lib/rangsArene';
import { nomBranche, nomRang, resumeObjectifs } from './nomsProgression';

// Ce que demande chaque rang de l'arbre, branche par branche, à ★★★ : sous
// l'arbre de la vue Progression, son palier résumé en quelques lignes. Voir
// docs/02-app/compte/feat-progression.md.

// Le niveau ★★★ d'un rang (Légende : son seul niveau).
const niveauComplet = (rang: Rang) => (rang === RANG_LEGENDE ? NIVEAU_LEGENDE : (rang - 1) * 3 + 2);

export default function ExigencesRangs() {
  const textes = useTraduction();
  const tp = textes.objectifs.progression;
  const rangs = RANGS.filter((r) => r > 0);
  return (
    <section className="flex flex-col gap-2" aria-labelledby="progression-exigences">
      <h2 id="progression-exigences" className="font-display text-base tracking-wide text-ink">
        {tp.tableau}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="border-b border-border-soft px-2 py-1.5 text-left font-semibold text-ink-dimmer">{tp.branche}</th>
              {rangs.map((r) => (
                <th
                  key={r}
                  className="whitespace-nowrap border-b border-border-soft px-2 py-1.5 text-left font-display font-bold"
                  style={{ color: RANG_META[r].ink }}
                >
                  {nomRang(textes, r)}
                  <span className="block font-sans text-micro font-normal text-ink-dimmer">{tp.etapes[r]}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {BRANCHES.map((b) => (
              <tr key={b}>
                <td className="whitespace-nowrap border-b border-border-soft px-2 py-1.5 align-top font-semibold text-ink">{nomBranche(textes, b)}</td>
                {rangs.map((r) => (
                  <td key={r} className="min-w-[14rem] border-b border-border-soft px-2 py-1.5 align-top text-ink-dim">
                    <ul className="flex flex-col gap-1">
                      {resumeObjectifs(textes, objectifsNiveau(b, niveauComplet(r))).map((ligne) => (
                        <li key={ligne}>{ligne}</li>
                      ))}
                    </ul>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
