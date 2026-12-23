import { type BuildOptimProgress, type BuildOptimStatus } from '../../../hooks/useBuildOptimSearch';
import { type RelicVide } from '../../../lib/relicOptim';
import { useLangue, useTraduction } from '../../../hooks/useLangue';
import { formatNombre } from '../../../i18n/format';
import type { EtatExhaustif } from '../../../lib/profondeurExhaustive';

export interface ProgressionRechercheProps {
  status: BuildOptimStatus;
  progress: BuildOptimProgress | null;
  refusal: { motif: 'relique-pool-vide'; vide: RelicVide } | null;
  // Le compte des trouvées de la ligne d'appariement (`compteAffichable`).
  compteAffiche: { compte: number };
  // Forme compacte du bloc « Objectif et Rechercher » du bureau (décision de
  // l'utilisateur) : sans barre, les lignes de texte seules — à l'appariement,
  // « … combinaisons examinées · … trouvée(s) » et « Attendez la fin… ». Le
  // téléphone ne la passe pas.
  compacte?: boolean;
  // Profondeur « Exhaustif » : l'étape en cours, puis comment la recherche s'est finie.
  exhaustif?: EtatExhaustif | null;
}

export default function ProgressionRecherche({ status, progress, refusal, compteAffiche, compacte = false, exhaustif = null }: ProgressionRechercheProps) {
  const o = useTraduction().optimizer;
  const pr = o.resultats.progression;
  const px = pr.exhaustif;
  const langue = useLangue();
  const n = (v: number) => formatNombre(v, langue);
  const ligneExhaustif = ({ palier, fin, resserrer }: EtatExhaustif) => {
    const places = palier.places ?? 0;
    // Toutes les runes d'emblée : la recherche n'a qu'une étape.
    const unique = palier.rang === 0 && palier.utiles;
    if (fin === null) return unique ? px.etapeUnique : palier.rang === 0 ? px.etapeExtreme : px.etapeLarge(places === Infinity ? px.sansLimite : px.places(n(places)));
    if (fin === 'exhaustif') return px.complete;
    if (fin === 'dernier') return px.incomplete(n(places));
    const ligne = px.coupee(unique ? null : palier.rang + 1, px.raisons[fin]);
    return resserrer ? `${ligne} ${px.resserrer}` : ligne;
  };
  return (
    <>
      {/* Une ligne de plus, au-dessus de la progression de l'étape : elle ne
          déplace rien de ce qu'on vient de cliquer, qui est au-dessus du bloc. */}
      {((status === 'running' && exhaustif && exhaustif.fin === null) || (status === 'done' && exhaustif?.fin)) && (
        <p className="text-micro tabular-nums text-ink-dim">{ligneExhaustif(exhaustif!)}</p>
      )}
      {/* ⚠️ Deux phases distinctes affichées différemment, pas une seule
          barre continue : `building` (construction des compartiments, avant
          même de savoir combien de paires il y aura à explorer) et `pairing`
          (l'ancienne barre, inchangée) ne partagent pas la même notion de
          progression — les mélanger sous un seul repère aurait été plus
          trompeur qu'utile (la barre aurait pu reculer en changeant de
          phase). Avant ce correctif, `progress` restait `null` pendant toute
          la phase `building` (jusqu'à ~1 minute sur un compte réel à
          beaucoup de conditions) : la barre affichait 0 % sans bouger et le
          texte « 0 combinaisons examinées », sans dire qu'un TRAVAIL était
          en cours — voir docs/02-app/optimizer/,
          « Barre de progression ». */}
      {/* ⚠️ Deux barres empilées, une par moitié, pas une seule — depuis leur
          construction EN PARALLÈLE (deux Workers, voir
          runeBuildOptim.worker.ts), A et B avancent en même temps ; une seule
          barre ne pourrait montrer que la dernière moitié à avoir posté un
          message, faisant croire à tort que l'autre est à l'arrêt. */}
      {status === 'running' && progress?.phase === 'building' && (
        <div className={compacte ? 'space-y-0.5' : 'space-y-2'}>
          {(['A', 'B'] as const).map((half) => {
            const h = progress.halves[half];
            return (
              <div key={half}>
                {!compacte && (
                  <div className="h-2 w-full overflow-hidden rounded-full border border-border bg-panel2">
                    <div
                      className="h-full bg-accent/60 transition-[width] duration-150 ease-out"
                      style={{ width: `${Math.round((h?.pct ?? 0) * 100)}%` }}
                    />
                  </div>
                )}
                {/* Phrases en police du texte (la mono ne sert qu'aux
                    chiffres seuls) ; `tabular-nums` : les compteurs changent
                    en place sans faire danser la ligne. */}
                <p className={`${compacte ? '' : 'mt-1 '}text-micro tabular-nums text-ink-dim`}>
                  {pr.moitie(half)}{' '}
                  {h ? pr.runes(n(h.scanned), n(h.total)) : pr.enAttente}
                </p>
              </div>
            );
          })}
        </div>
      )}
      {/* Entre les deux : un seul calcul long, sans compteur lisible, donc un
          pourcentage. La teinte est celle de la préparation. */}
      {status === 'running' && progress?.phase === 'espace' && (
        <div>
          {!compacte && (
            <div className="h-2 w-full overflow-hidden rounded-full border border-border bg-panel2">
              <div
                className="h-full bg-accent/60 transition-[width] duration-150 ease-out"
                style={{ width: `${Math.round(progress.pct * 100)}%` }}
              />
            </div>
          )}
          <p className={`${compacte ? '' : 'mt-1 '}text-micro tabular-nums text-ink-dim`}>
            {pr.espace[progress.etape](n(Math.round(progress.pct * 100)))}
          </p>
        </div>
      )}
      {status === 'running' && (progress === null || progress.phase === 'pairing') && (
        <div>
          {!compacte && (
            <div className="h-2 w-full overflow-hidden rounded-full border border-border bg-panel2">
              <div
                className="h-full bg-accent transition-[width] duration-150 ease-out"
                style={{ width: `${Math.round((progress?.pct ?? 0) * 100)}%` }}
              />
            </div>
          )}
          {/* ⚠️ Le dénominateur ici est `totalPairs` (voir `totalPairCount`),
              la taille EXACTE de l'espace à épuiser — un plafond de nœuds a
              longtemps coexisté avec lui, écarté d'ici parce qu'il
              grandissait en cours de route et aurait fait RECULER la barre.
              C'est ce choix de l'interface qui a fini par emporter sa
              suppression du moteur. */}
          <p className={`${compacte ? '' : 'mt-1 '}text-micro tabular-nums text-ink-dim`}>
            {progress === null
              ? pr.preparation
              : pr.examinees(n(progress.explored), n(progress.totalPairs), n(compteAffiche.compte))}
          </p>
          {progress !== null && (
            <p className="mt-0.5 text-[11px] font-bold text-star">
              {pr.attendez}
            </p>
          )}
          {/* ⚠️ Plus de phrase sur un budget qui s'élargit : l'escalade du
              budget de paires n'existe plus dans le moteur (runeBuildOptim.ts,
              « Il n'existe PLUS de budget de PAIRES »). */}
        </div>
      )}

      {/* La recherche est finie, son bilan pas encore publié : le classeur
          range tous les builds trouvés (quelques secondes au million). La
          barre reste pleine, la ligne dit ce qui se passe — sans elle,
          l'écran restait sur « … combinaisons examinées » et « Arrêter »
          semblait ne rien faire. */}
      {status === 'running' && progress?.phase === 'classement' && (
        <div>
          {!compacte && (
            <div className="h-2 w-full overflow-hidden rounded-full border border-border bg-panel2">
              <div className="h-full w-full bg-accent" />
            </div>
          )}
          <p className={`${compacte ? '' : 'mt-1 '}text-micro tabular-nums text-ink-dim`}>
            {pr.classement(n(progress.trouves))}
          </p>
        </div>
      )}

      {status === 'error' && (
        <p className="text-xs text-bad">{pr.echec}</p>
      )}

      {/* ⚠️ Refus NOMMÉ : `search.status ===
          'refused'` et `search.refusal.vide` sont la SEULE source de ce
          texte — un par raison, jamais un pool recalculé pour deviner
          pourquoi. `'refused'` se traite ici comme `'error'` l'est
          juste au-dessus, à la place du lancement. */}
      {status === 'refused' && refusal && (
        <p className="text-xs text-bad">
          {pr.refus[refusal.vide]}
        </p>
      )}
    </>
  );
}
