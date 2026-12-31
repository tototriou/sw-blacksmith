// Mon compte › Artéfacts › Tri : garder, regarder, vendre (docs/02-app/compte/feat-tri-artefacts.md).
// ⚠️ Rien n'est calculé ici : tout vient de lib/triArtefacts.ts, et des choix du joueur
// (useChoixTri), qui priment.

import { useEffect, useMemo, useState } from 'react';
import type { ArtifactArchetype, ArtifactDetail, ElementKey } from '../../types';
import { CODES_PROPORTIONNELS, trierArtefacts, type ArtefactJuge, type ArtefactsUtilises, type Cible, type MonstreJouable, type Raison, type RangLigne, type Verdict } from '../../lib/triArtefacts';
import { chargerIndexCompetences, type IndexCompetences } from '../../lib/indexCompetences';
import { ARTIFACT_MAIN, artifactSubName, splitArtifactSub } from '../../lib/effects';
import { artifactEfficiency, artifactScore } from '../../lib/artifacts';
import { garderEnPlace } from '../../lib/ventesDirect';
import { useDirectSwex } from '../../hooks/useCompteDirect';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { useChoixTri, type Choix } from '../../hooks/useChoixTri';
import { useStickyState } from '../../hooks/useStickyState';
import { useRuneMetric } from '../../hooks/useRuneMetric';
import { formatNombre } from '../../i18n/format';
import { nomArchetype, nomElement } from '../../i18n/jeu';
import Bouton from '../../ui/Bouton';
import Segmented from '../../ui/Segmented';
import { ArtTile } from './ArtifactsList';
import { CARTE_CHIFFRES_DOIGT, Kpi } from './SummaryBits';
import Pager from './Pager';
import InterrupteurDirect from './InterrupteurDirect';

const PAGE = 60;
const AUCUN_CHERCHE = new Set<number>();
const AUCUN_VENDU: readonly ArtifactDetail[] = [];
type Liste = Verdict | 'vendus';
const VERDICTS: Verdict[] = ['vendre', 'voir', 'garder'];
const TON: Record<Verdict, string> = { garder: 'rgb(var(--good))', voir: 'rgb(var(--warn))', vendre: 'rgb(var(--bad))' };
const PASTILLE: Record<Verdict, string> = { garder: 'bg-good-soft text-good', voir: 'bg-warn-soft text-warn', vendre: 'bg-bad-soft text-bad' };

// L'ordre de lecture : ce qu'on vend, les pièces libres, puis les portées, puis celles d'une équipe
// ou d'un preset RTA, du moins utile au plus utile ; ce qu'on regarde, du moins cohérent ; ce qu'on
// garde, du meilleur.
const RANG_OU = { libre: 0, monstre: 1, equipe: 2, rta: 2 };
const ORDRE: Record<Verdict, (a: ArtefactJuge, b: ArtefactJuge) => number> = {
  vendre: (a, b) => RANG_OU[a.ou ?? 'libre'] - RANG_OU[b.ou ?? 'libre'] || a.potentiel - b.potentiel || a.score - b.score,
  voir: (a, b) => a.coherence - b.coherence || a.score - b.score,
  garder: (a, b) => b.score - a.score,
};

const AUCUN_UTILISE: ArtefactsUtilises = {};

interface Props {
  artifacts: ArtifactDetail[];
  // Tous les monstres du jeu, et ceux du compte.
  monsters: readonly MonstreJouable[];
  box: readonly MonstreJouable[];
  // Où les artéfacts sont posés : équipes, presets RTA, monstres. `rta` absent : presets pas lus.
  utilises?: ArtefactsUtilises;
}

export default function ArtifactsTri({ artifacts, monsters, box, utilises = AUCUN_UTILISE }: Props) {
  const textes = useTraduction();
  const t = textes.triArtefacts;
  const langue = useLangue();
  const metric = useRuneMetric();
  const [verdict, setVerdict] = useStickyState<Liste>('artefacts.tri.verdict', 'vendre');
  const [page, setPage] = useState(0);
  const competences = useIndexCompetences();
  const tri = useMemo(() => trierArtefacts(artifacts, { monstres: monsters, box, competences, utilises }), [artifacts, monsters, box, competences, utilises]);
  const { choix, choisir: trancher } = useChoixTri();
  // Les ventes ne se montrent qu'avec le compte en direct à l'écran.
  const direct = useDirectSwex();
  const enDirect = !!direct?.etat?.actif && direct.etat.disponible;
  const ventes = direct?.vendus ?? AUCUN_VENDU;
  const vendus = enDirect ? ventes : AUCUN_VENDU;
  const choisie = verdict === 'vendus' && vendus.length === 0 ? 'vendre' : verdict;
  // ⚠️ Un clic ne déplace pas ce qu'on vient de cliquer : la liste se compose avec les choix pris à
  // son ouverture, refaits au changement de verdict ou de page. Les compteurs suivent `choix`.
  // Après une vente en direct, l'ordre affiché se fige jusque-là aussi.
  const [ouverture, setOuverture] = useState({ poses: choix, ventes });
  const { poses } = ouverture;
  const vive = useMemo(
    () => (choisie === 'vendus' ? [] : tri.juges.filter((j) => (poses[j.art.id] ?? j.verdict) === choisie).sort(ORDRE[choisie])),
    [tri, poses, choisie],
  );
  const [affichee, setAffichee] = useState(vive);
  const figee = vendus.length > 0 && ventes !== ouverture.ventes;
  if (!figee && affichee !== vive) setAffichee(vive);
  const liste = useMemo(() => (figee ? garderEnPlace(affichee, tri.juges, vendus) : vive), [figee, affichee, tri, vendus, vive]);
  const vendues = useMemo(() => new Set(vendus.map((a) => a.id)), [vendus]);
  const compte = useMemo(() => {
    const n: Record<Verdict, number> = { garder: 0, voir: 0, vendre: 0 };
    for (const j of tri.juges) n[choix[j.art.id] ?? j.verdict]++;
    return n;
  }, [tri, choix]);

  if (artifacts.length === 0 && vendus.length === 0) {
    return <p className="rounded-xl border border-border bg-panel px-4 py-6 text-center text-sm text-ink-dim">{textes.artefactsCompte.aucunInventaire}</p>;
  }
  const nombre = (n: number) => formatNombre(n, langue);
  const total = choisie === 'vendus' ? vendus.length : liste.length;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const pageBornee = Math.min(page, pages - 1);
  const annonceVentes = vendus.length > 0 && (
    <span role="status" data-vendus-en-direct className="font-mono text-micro text-ink-dim">
      {t.vendusEnDirect(nombre(vendus.length), vendus.length)}
    </span>
  );
  const allerPage = (p: number) => {
    setOuverture({ poses: choix, ventes });
    setPage(p);
  };
  const choisirVerdict = (v: Liste) => {
    setVerdict(v);
    allerPage(0);
  };

  return (
    <div className="flex flex-col gap-4" data-tri-artefacts>
      <div className="hidden items-center gap-2.5 lg:flex">
        <h1 className="font-display text-xl tracking-wide text-ink">{t.titre}</h1>
        <span className="rounded-full border border-border-soft bg-panel2 px-2 py-0.5 font-mono text-micro text-ink-dim">
          {textes.artefactsCompte.compte(nombre(artifacts.length), artifacts.length)}
        </span>
        {annonceVentes}
      </div>
      {/* Au doigt, sur sa ligne ; rien (pas même la marge) sans elle. */}
      <div className="flex items-center justify-between gap-2.5 empty:hidden lg:hidden">
        {annonceVentes}
      </div>

      <div className={`grid grid-cols-3 gap-2 lg:flex lg:gap-0 lg:overflow-hidden lg:rounded-xl lg:border lg:border-border-soft lg:bg-panel ${CARTE_CHIFFRES_DOIGT}`}>
        {VERDICTS.map((v, i) => (
          <Kpi key={v} label={t.verdicts[v]} value={nombre(compte[v])} sub={t.partDuStock(Math.round((100 * compte[v]) / Math.max(1, artifacts.length)))} tone={TON[v]} bandeau premier={i === 0} />
        ))}
      </div>

      {!utilises.rta && <p className="text-xs text-warn">{t.presetsNonLus}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* L'interrupteur en tête, à gauche, comme en tête de la barre de filtres de « Mon compte » :
            c'est le premier élément du groupe, donc sa place ne bouge pas quand « Vendus » apparaît. */}
        <div className="flex min-w-0 flex-col items-start gap-3 lg:flex-row lg:items-center lg:gap-x-6">
          <InterrupteurDirect className="self-start lg:self-auto" />
          <Segmented<Liste>
            size="md"
            value={choisie}
            onChange={choisirVerdict}
            options={[
              ...VERDICTS.map((v) => ({ key: v, label: `${t.verdicts[v]} · ${nombre(compte[v])}` })),
              ...(vendus.length > 0 ? [{ key: 'vendus' as const, label: `${t.vendus} · ${nombre(vendus.length)}` }] : []),
            ]}
          />
        </div>
        {pages > 1 && <Pager page={pageBornee} pageCount={pages} onChange={allerPage} />}
      </div>
      <p className="text-xs text-ink-dim">{choisie === 'vendus' ? t.explicationVendus : t.explication[choisie]}</p>
      {choisie !== 'vendus' && <p className="text-xs text-ink-dim">{t.explicationRang}</p>}

      {choisie !== 'vendus' && liste.length === 0 ? (
        <p className="rounded-xl border border-border bg-panel px-4 py-6 text-center text-sm text-ink-dim">{t.aucun[choisie]}</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] items-start gap-2">
          {choisie === 'vendus'
            ? vendus.slice(pageBornee * PAGE, pageBornee * PAGE + PAGE).map((a) => (
                <div key={a.id} data-vendu>
                  <ArtTile
                    art={a}
                    score={artifactScore(a)}
                    eff={artifactEfficiency(a)}
                    metric={metric}
                    cherches={AUCUN_CHERCHE}
                    etiquetteRoll={t.roll}
                    pied={
                      <div className="border-t border-border/40 pt-1.5 text-micro">
                        <EtiquetteVendu />
                      </div>
                    }
                  />
                </div>
              ))
            : liste.slice(pageBornee * PAGE, pageBornee * PAGE + PAGE).map((j) => {
                const vendu = vendues.has(j.art.id);
                return (
                  <div key={j.art.id} data-verdict={vendu ? undefined : (choix[j.art.id] ?? j.verdict)} data-vendu={vendu || undefined} className={vendu ? 'opacity-50' : undefined}>
                    <ArtTile
                      art={j.art}
                      score={j.score}
                      eff={artifactEfficiency(j.art)}
                      metric={metric}
                      cherches={AUCUN_CHERCHE}
                      etiquetteRoll={t.roll}
                      apres={j.art.subs.map((s) => <RangDeLigne key={s.code} art={j.art} rang={j.rangs.find((r) => r.code === s.code)} />)}
                      pied={<RaisonDuTri juge={j} choix={choix[j.art.id]} trancher={trancher} vendu={vendu} />}
                    />
                  </div>
                );
              })}
        </div>
      )}
      {pages > 1 && (
        <div className="flex justify-center">
          <Pager page={pageBornee} pageCount={pages} onChange={allerPage} />
        </div>
      )}
    </div>
  );
}

const ELEMENTS = ['water', 'fire', 'wind', 'light', 'dark'];
const nomCible = (jeu: ReturnType<typeof useTraduction>['jeu'], c: Cible) => (ELEMENTS.includes(c) ? nomElement(jeu, c as ElementKey) : nomArchetype(jeu, c as ArtifactArchetype));

// Le rang d'une ligne, comme dans le jeu, au bout de la ligne ; en gras dans les cinq premiers.
function RangDeLigne({ art, rang }: { art: ArtifactDetail; rang?: RangLigne }) {
  const textes = useTraduction();
  const t = textes.triArtefacts;
  const jeu = textes.jeu;
  if (!rang) return null;
  const cible = art.intangible ? t.sortes[art.kind] : nomCible(jeu, (art.kind === 'element' ? art.element : art.archetype) as Cible);
  const aide = t.rangAide(rang.rang, rang.sur, `${cible}, ${jeu.stats[ARTIFACT_MAIN[art.main.code].stat]}`);
  return (
    <span role="img" aria-label={aide} title={aide} data-rang={rang.rang} className={`flex-none whitespace-nowrap font-mono text-micro tabular-nums ${rang.rang <= 5 ? 'font-bold text-ink' : 'text-ink-dim'}`}>
      {t.rang(rang.rang, rang.sur)}
    </span>
  );
}

function EtiquetteVendu() {
  const t = useTraduction().triArtefacts;
  return <span className="inline-block flex-none rounded border border-border-soft bg-panel2 px-1.5 py-px font-semibold text-ink">{t.vendu}</span>;
}

// Le verdict, où est la pièce, la cohérence, la raison en une phrase, et le choix du joueur, au pied
// de la tuile.
function RaisonDuTri({ juge, choix, trancher, vendu }: { juge: ArtefactJuge; choix?: Choix; trancher: (id: number, c: Choix | null) => void; vendu?: boolean }) {
  const textes = useTraduction();
  const t = textes.triArtefacts;
  const jeu = textes.jeu;
  const propriete = (code: number) => artifactSubName(code, jeu);
  const valeur = (code: number, v: number) => splitArtifactSub({ code, value: v }, jeu).valeur || String(v);
  const cible = (c: Cible) => nomCible(jeu, c);
  const phrase = (r: Raison): string => {
    switch (r.type) {
      case 'intangible': return t.raisons.intangible;
      case 'quad': return t.raisons.quad(propriete(r.code));
      case 'echelle': {
        // Sans principale : une échelle commune aux trois.
        const groupe = !r.principale ? cible(r.cible) : `${cible(r.cible)}, ${jeu.stats[ARTIFACT_MAIN[r.principale].stat]}`;
        return t.raisons.echelle(r.rang, r.sur, propriete(r.code), groupe, valeur(r.code, r.seuil));
      }
      case 'multi': return t.raisons.multi(r.codes.length, r.rang, r.garder);
      case 'multiDepasse': return t.raisons.multiDepasse(r.rang, r.garder);
      case 'battu': return t.raisons.battu(r.battuPar);
      case 'lignePrincipale': return t.raisons.lignePrincipale(propriete(r.ligne.code), valeur(r.ligne.code, r.ligne.valeur), r.ligne.procs, r.ligne.rang, r.ligne.sur, r.commune, r.garder, r.seuil === null ? null : valeur(r.ligne.code, r.seuil));
      case 'peuCoherent': return t.raisons.peuCoherent(Math.round(r.coherence), Math.round(r.mediane));
      case 'coherent': return r.monstres.length ? t.raisons.peutServir(r.monstres.join(', ')) : t.raisons.coherent(r.lignes, t.roles[r.role]);
      case 'aucunMonstre': return t.raisons.aucunMonstre;
      case 'aConvertir': return t.raisons.aConvertir(propriete(r.code), propriete(r.ligne), CODES_PROPORTIONNELS.includes(r.code));
      case 'pasMonte': return t.raisons.pasMonte(r.reste);
      case 'exAequo': return t.raisons.exAequo(r.nb, propriete(r.code), valeur(r.code, r.valeur));
    }
  };
  const [premiere, ...autres] = juge.raisons;
  // La conversion se dit quand elle décide ; `aConvertir` la porte déjà.
  const { conversion } = juge;
  let raison = phrase(premiere);
  if (conversion) {
    const [de, vers] = [propriete(conversion.ligne), propriete(conversion.code)];
    if (premiere.type === 'coherent' || (premiere.type === 'multi' && premiere.codes.includes(conversion.code))) raison = t.apresRoll(de, vers, raison);
    else if (premiere.type === 'peuCoherent') raison = t.memeApresRoll(de, vers, raison);
  }
  const verdict = choix ?? juge.verdict;
  const actuelle = Math.round(juge.coherence);
  const atteignable = Math.round(juge.potentiel);
  const bouton = (libelle: string, c: Choix | null) => <Bouton taille="sm" libelle={libelle} onClick={() => trancher(juge.art.id, c)} />;
  return (
    <div className="border-t border-border/40 pt-1.5 text-micro leading-snug" data-raison={premiere.type}>
      <div className="flex flex-wrap items-center gap-1.5">
        {vendu ? <EtiquetteVendu /> : <span className={`flex-none rounded px-1.5 py-px font-semibold ${PASTILLE[verdict]}`}>{t.verdicts[verdict]}</span>}
        {juge.ou && <span className="truncate rounded border border-border-soft px-1.5 text-ink-dim" data-ou={juge.ou}>{t.ou[juge.ou]}</span>}
        {!juge.art.subs.some((s) => s.enchant) && <span className="flex-none whitespace-nowrap rounded border border-border-soft px-1.5 text-ink-dim" data-jamais-roll>{t.jamaisRoll}</span>}
        {choix && <span className="ml-auto flex-none font-semibold text-ink">{t.tonChoix}</span>}
      </div>
      <p className="mt-1 font-mono tabular-nums text-ink-dim" title={t.coherenceAide}>
        {t.coherence(actuelle, t.roles[juge.role])}
        {atteignable > actuelle && ` · ${t.uneFoisRoll(atteignable)}`}
      </p>
      <p className="mt-1 text-ink">{raison}</p>
      {autres.length > 0 && <p className="text-ink-dim">{t.autresEchelles(autres.length)}</p>}
      {(choix || juge.verdict !== 'garder') && (
        <div className={`mt-1.5 flex justify-end gap-1.5${vendu ? ' invisible' : ''}`}>
          {choix ? (
            bouton(t.boutons.annuler, null)
          ) : (
            <>
              {bouton(t.boutons.garder, 'garder')}
              {juge.verdict === 'voir' && bouton(t.boutons.vendre, 'vendre')}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// L'index des compétences dit qui peut se servir d'une pièce ; `null` tant qu'il n'est pas chargé.
function useIndexCompetences(): IndexCompetences | null {
  const [index, setIndex] = useState<IndexCompetences | null>(null);
  useEffect(() => {
    let vivant = true;
    chargerIndexCompetences().then((i) => {
      if (vivant) setIndex(i);
    });
    return () => {
      vivant = false;
    };
  }, []);
  return index;
}
