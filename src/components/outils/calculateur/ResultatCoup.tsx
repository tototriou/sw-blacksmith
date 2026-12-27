import { HelpCircle, ShieldCheck, Skull } from 'lucide-react';
import type { Monster } from '../../../types';
import { VARIANCE_DEGATS_PCT, type CoupCalcule, type Verdict } from '../../../lib/calculateurDegats';
import type { CalculDeLEtat } from '../../../lib/calculateurFiche';
import {
  EFFET_RENVOI,
  entier,
  partDesPvMax,
  partsOpposees,
  phraseDesCoups,
  phraseDuPassifDuSort,
  pourcent,
  resumeDesCoups,
  survieAuCoupMortel,
  survieIgnoree,
} from '../../../lib/calculateurAffichage';
import { useTraduction } from '../../../hooks/useLangue';
import { nomEffet } from '../../../i18n/jeu';

interface Props {
  calcul: CalculDeLEtat;
  attaquant: Monster | null;
  defenseur: Monster | null;
  // L'allié du défenseur dont le passif réduit les dégâts ; `null` sans allié choisi.
  allie: Monster | null;
}

type CleCoup = 'normal' | 'critique';
const COUPS: readonly CleCoup[] = ['normal', 'critique'];
// Ce qui tient la place d'une valeur tant que le calcul n'est pas prêt : les
// cases gardent leurs lignes, donc leur hauteur.
const VIDE = '—';
const CASE = 'flex min-w-0 flex-col gap-1 rounded-md bg-panel2 px-3 py-2';
// Les trois colonnes de l'ordinateur : la bande et le détail s'alignent.
const COLONNES = 'grid grid-cols-[1fr_1.2fr_1.2fr] gap-2';

const TEINTE_DU_VERDICT: Record<Verdict, string> = {
  tue: 'bg-bad-soft text-bad',
  incertain: 'bg-warn-soft text-warn',
  survit: 'bg-panel2 text-ink-dim',
};
const ICONE_DU_VERDICT = { tue: Skull, incertain: HelpCircle, survit: ShieldCheck } as const;

// Ce qui manque pour calculer, dit à la place du résultat.
function useMessageManque(calcul: CalculDeLEtat): string | null {
  const m = useTraduction().calculateur.resultat.manque;
  return calcul.pret ? null : m[calcul.manque];
}

// Le coup à montrer ; `null` tant que le calcul n'est pas prêt, ou pour un
// critique que ce coup ne peut pas porter.
function coupDe(calcul: CalculDeLEtat, cle: CleCoup): CoupCalcule | null {
  if (!calcul.pret || (cle === 'critique' && !calcul.critPossible)) return null;
  return calcul.affrontement[cle];
}

// Le verdict d'un coup : le mot porte le sens, la teinte et l'icône le soulignent.
function VerdictDuCoup({ verdict, surface = 'panel2' }: { verdict: Verdict; surface?: 'panel' | 'panel2' }) {
  const textes = useTraduction();
  const r = textes.calculateur.resultat;
  const Icone = ICONE_DU_VERDICT[verdict];
  // « Ne tue pas » se pose en retrait : sur une case déjà en `panel2`, il prend la surface de la page.
  const teinte = verdict === 'survit' && surface === 'panel2' ? 'bg-panel text-ink-dim' : TEINTE_DU_VERDICT[verdict];
  return (
    <span
      className={`inline-flex flex-none items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${teinte}`}
      title={verdict === 'incertain' ? r.incertain(pourcent(VARIANCE_DEGATS_PCT, textes)) : undefined}
      data-verdict={verdict}
    >
      <Icone size={12} aria-hidden />
      {r.verdicts[verdict]}
    </span>
  );
}

/**
 * Le résultat en deux lignes, une par coup : dégâts et verdict. Au téléphone,
 * il reste sous les onglets pendant qu'on règle une fiche ; sa hauteur ne
 * dépend pas du calcul.
 */
export function ResumeResultat({ calcul }: Pick<Props, 'calcul'>) {
  const textes = useTraduction();
  const r = textes.calculateur.resultat;
  const manque = useMessageManque(calcul);
  return (
    <div className="flex min-h-[3.75rem] flex-col justify-center rounded-lg border border-border bg-panel px-3 py-1.5" aria-live="polite" data-resume-resultat>
      {!calcul.pret ? (
        <p className="text-xs text-ink-dim">{manque}</p>
      ) : (
        COUPS.map((cle) => {
          const coup = coupDe(calcul, cle);
          return (
            // La hauteur d'une ligne qui porte son verdict (26 px). Sans elle, la ligne d'un
            // coup critique absent, faite de texte seul, perdait 4 px, et verrouiller les
            // passifs d'un défenseur qui interdit le coup critique poussait la fiche.
            <div key={cle} className="flex min-h-[1.625rem] items-center gap-2 py-0.5" data-coup={cle}>
              <span className="w-24 flex-none text-xs text-ink-dim">{r.coups[cle]}</span>
              {coup ? (
                <>
                  <span className="min-w-0 flex-1 font-mono text-sm font-semibold tabular-nums text-ink">{entier(coup.degats, textes)}</span>
                  <VerdictDuCoup verdict={coup.verdict} surface="panel" />
                </>
              ) : (
                <span className="text-xs text-ink-dim">{calcul.critiqueInterdit ? r.critInterdit : r.critImpossible}</span>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

// Qui frappe qui, avec quel sort ; ou ce qui manque pour calculer.
function ContexteDuCoup({ calcul, attaquant, defenseur }: Props) {
  const r = useTraduction().calculateur.resultat;
  const manque = useMessageManque(calcul);
  const phrase = calcul.pret ? r.contre(attaquant?.name ?? '', calcul.sort.nom, defenseur?.name ?? '') : manque;
  return (
    <div className="flex min-w-0 flex-col gap-1" data-contexte-du-coup>
      <p className="label">{r.titre}</p>
      <p className={`line-clamp-3 text-xs leading-4 ${calcul.pret ? 'text-ink' : 'text-ink-dim'}`} title={calcul.pret ? (phrase ?? undefined) : undefined}>
        {phrase}
      </p>
    </div>
  );
}

// L'essentiel d'un coup : le verdict, les dégâts et leur part des PV max, la
// fourchette de la variance. Trois lignes quel que soit le calcul.
function CoupEssentiel({ cle, calcul }: { cle: CleCoup; calcul: CalculDeLEtat }) {
  const textes = useTraduction();
  const r = textes.calculateur.resultat;
  const coup = coupDe(calcul, cle);
  return (
    <div className="flex min-w-0 flex-col gap-1" data-coup={cle}>
      <div className="flex min-h-[1.375rem] items-center justify-between gap-2">
        <p className="label">{r.coups[cle]}</p>
        {coup && <VerdictDuCoup verdict={coup.verdict} />}
      </div>
      <p className="flex items-baseline gap-2">
        <span className="font-mono text-xl font-semibold tabular-nums leading-tight text-ink" data-degats>
          {coup ? entier(coup.degats, textes) : VIDE}
        </span>
        {coup && calcul.pret && (
          <span className="min-w-0 truncate text-xs text-ink-dim">{r.partPv(pourcent(partDesPvMax(coup.degats, calcul.affrontement.pvMax), textes))}</span>
        )}
      </p>
      <p className="min-h-4 text-xs leading-4 text-ink-dim">
        {coup
          ? r.fourchette(entier(coup.degatsMin, textes), entier(coup.degatsMax, textes))
          : !calcul.pret
            ? ''
            : calcul.critiqueInterdit
              ? r.critInterdit
              : r.critImpossible}
      </p>
    </div>
  );
}

// Une ligne du détail tient sur UNE ligne, quelle que soit sa valeur : la
// valeur ne se replie pas, et c'est le libellé qui cède (points de suspension,
// son texte entier en infobulle). Sinon une valeur longue (« de 0 % à 40 % »,
// « 3, dont 1 annulé ») repliait le libellé voisin dans une case étroite, le
// détail grandissait, et les fiches, dessous, descendaient sous le doigt.
const GRILLE_DES_LIGNES = 'grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs';

function Ligne({ libelle, valeur }: { libelle: string; valeur: string }) {
  return (
    <>
      <dt className="truncate text-ink-dim" title={libelle}>{libelle}</dt>
      <dd className="whitespace-nowrap text-right font-mono tabular-nums text-ink">{valeur}</dd>
    </>
  );
}

// Ce que le sort devient : ses coups et ce que le passif du défenseur leur
// retire, la part prise par le bouclier, les PV perdus, les PV restants. Cinq
// lignes quel que soit le calcul.
function CoupDetail({ cle, calcul, titre }: { cle: CleCoup; calcul: CalculDeLEtat; titre?: string }) {
  const textes = useTraduction();
  const r = textes.calculateur.resultat;
  const coup = coupDe(calcul, cle);
  const resume = coup ? resumeDesCoups(coup) : null;
  const valeur = (n: number | undefined) => (n === undefined ? VIDE : entier(n, textes));
  return (
    <div className="flex min-w-0 flex-col gap-1" data-coup-detail={cle}>
      {titre && <p className="label">{titre}</p>}
      <dl className={GRILLE_DES_LIGNES}>
        <Ligne libelle={r.coupsDuSort} valeur={resume ? phraseDesCoups(resume, textes) : VIDE} />
        <Ligne libelle={r.passifDuSort} valeur={resume ? phraseDuPassifDuSort(resume, textes) : VIDE} />
        <Ligne libelle={r.bouclier} valeur={valeur(coup?.bouclierAbsorbe)} />
        <Ligne libelle={r.pvPerdus} valeur={valeur(coup?.pvPerdus)} />
        <Ligne libelle={r.pvRestants} valeur={valeur(coup?.pvRestants)} />
      </dl>
    </div>
  );
}

// Le défenseur tel que le coup le trouve : PV, DEF et bouclier, une fois le
// lead, les auras, les effets du combat et les sets Shield comptés.
function DefenseurAuCombat({ calcul }: { calcul: CalculDeLEtat }) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const r = textes.calculateur.resultat;
  const a = calcul.pret ? calcul.affrontement : null;
  return (
    <div className="flex min-w-0 flex-col gap-1" data-defenseur-au-combat>
      <p className="label">{r.defenseurAuCombat}</p>
      <dl className={GRILLE_DES_LIGNES}>
        <Ligne libelle={jeu.stats.hp} valeur={a ? `${entier(a.pvActuels, textes)} / ${entier(a.pvMax, textes)}` : VIDE} />
        <Ligne libelle={jeu.stats.def} valeur={a ? entier(a.defenseur.def, textes) : VIDE} />
        <Ligne libelle={r.bouclierPose} valeur={a ? entier(a.bouclier, textes) : VIDE} />
      </dl>
    </div>
  );
}

// Ce que le défenseur oppose au premier coup du sort, puis ce que le calcul ne
// dit pas de lui-même : les avertissements d'abord, les précisions ensuite.
//
// À l'ordinateur (`fixe`), les fiches sont SOUS ce bloc : sa hauteur ne dépend
// pas du calcul, sinon choisir un sort ou toucher un réglage pousserait ce
// qu'on vient de toucher. Cinq lignes tiennent ce qu'un sort accumule de plus
// long à la plus petite largeur de ce format (ce qu'il oppose, un sort qui
// ignore les effets de réduction sur deux lignes, un avertissement de survie,
// des dégâts identiques) ; au-delà, le bloc défile sans grandir, et les
// avertissements, premiers, restent en vue. Au téléphone, rien ne se règle
// sous le résultat : trois lignes réservées, et le bloc grandit.
const REMARQUES_FIXES = 'h-20 overflow-y-auto';
const REMARQUES_LIBRES = 'min-h-12';

function OpposeEtRemarques({ calcul, allie, fixe = false }: Pick<Props, 'calcul' | 'allie'> & { fixe?: boolean }) {
  const textes = useTraduction();
  const r = textes.calculateur.resultat;
  const hauteur = fixe ? REMARQUES_FIXES : REMARQUES_LIBRES;
  if (!calcul.pret) return <div className={hauteur} data-remarques />;
  const a = calcul.affrontement;
  const parts = partsOpposees(a.oppose, textes, allie?.name ?? null);
  const sorts = [a.normal, ...(calcul.critPossible ? [a.critique] : [])];
  const survie = survieAuCoupMortel(calcul.reductions, sorts, calcul.verrouDesPassifs, calcul.ignoreLesReductions);
  const ignoree = survieIgnoree(calcul.reductions, sorts, calcul.verrouDesPassifs);
  const memesDegats = calcul.critPossible && Math.round(a.normal.degats) === Math.round(a.critique.degats);
  return (
    <div className={`flex ${hauteur} flex-col text-xs leading-4 text-ink-dim`} data-remarques>
      <p data-oppose>
        {r.oppose.titre} : {parts.length === 0 ? r.oppose.rien : parts.map((p) => p.texte).join(' · ')}
      </p>
      {calcul.ficheDefenseurAbsente && <p className="text-warn" data-fiche-absente>{r.ficheDefenseurAbsente}</p>}
      {survie.map((s) => (
        <p key={s.skillCom2usId} className="text-warn" data-survie-non-comptee={s.raison}>
          {s.raison === 'invincible' ? r.invincible(s.nom) : r.coupMortel(s.nom)}
        </p>
      ))}
      {memesDegats && <p>{r.memesDegats}</p>}
      {calcul.ignoreLesReductions && <p>{r.ignore(nomEffet(textes.jeu, EFFET_RENVOI))}</p>}
      {calcul.verrouDesPassifs === 'sort' && <p data-passifs-non-actives>{r.passifsNonActives}</p>}
      {ignoree && <p data-survie-ignoree>{r.survieIgnoree(ignoree.noms.join(', '), ignoree.tousLesCoups)}</p>}
    </div>
  );
}

/**
 * À l'ordinateur, l'essentiel du résultat : qui frappe qui, et pour chaque
 * coup le verdict et les dégâts. La bande reste en tête de page pendant qu'on
 * fait défiler les fiches ; sa hauteur ne dépend pas du calcul.
 */
export function BandeResultat(props: Props) {
  const r = useTraduction().calculateur.resultat;
  return (
    <section className={`${COLONNES} rounded-lg border border-border bg-panel p-3`} aria-label={r.titre} aria-live="polite" data-resultat>
      <div className="min-w-0 px-1 py-2">
        <ContexteDuCoup {...props} />
      </div>
      {COUPS.map((cle) => (
        <div key={cle} className={CASE}>
          <CoupEssentiel cle={cle} calcul={props.calcul} />
        </div>
      ))}
    </section>
  );
}

/**
 * À l'ordinateur, le détail du résultat, sous la bande et aligné sur elle : le
 * défenseur au combat, ce que chaque coup devient, ce que le défenseur oppose.
 */
export function DetailResultat({ calcul, allie }: Pick<Props, 'calcul' | 'allie'>) {
  const r = useTraduction().calculateur.resultat;
  return (
    <section className={`${COLONNES} rounded-lg border border-border bg-panel p-3`} aria-label={r.detail} data-detail-resultat>
      <div className="min-w-0 px-1 py-2">
        <DefenseurAuCombat calcul={calcul} />
      </div>
      {COUPS.map((cle) => (
        <div key={cle} className={CASE}>
          <CoupDetail cle={cle} calcul={calcul} titre={r.coups[cle]} />
        </div>
      ))}
      <div className="col-span-3 px-1">
        <OpposeEtRemarques calcul={calcul} allie={allie} fixe />
      </div>
    </section>
  );
}

/**
 * Au téléphone, l'onglet « Résultat » : le même contenu que la bande et le
 * détail de l'ordinateur, empilé, chaque coup dans sa case.
 */
export default function ResultatCoup(props: Props) {
  const r = useTraduction().calculateur.resultat;
  const { calcul } = props;
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-border bg-panel p-3" aria-label={r.titre} aria-live="polite" data-resultat>
      <ContexteDuCoup {...props} />
      {COUPS.map((cle) => (
        <div key={cle} className={CASE}>
          <CoupEssentiel cle={cle} calcul={calcul} />
          <CoupDetail cle={cle} calcul={calcul} />
        </div>
      ))}
      <div className={CASE}>
        <DefenseurAuCombat calcul={calcul} />
      </div>
      <OpposeEtRemarques calcul={calcul} allie={props.allie} />
    </section>
  );
}
