import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { ArrowDownUp, ChevronDown, Play, Search, Square } from 'lucide-react';
import type { ArtifactDetail, Monster, RelicDetail, RuneDetail } from '../../../types';
import type { BoxItem } from '../../../lib/applyAccount';
import { cleDuTour, type DecisionTour } from '../../../lib/donjon/combat';
import { assemblerDonjon, CLES_DONJON, type CleDonjon, type DonneesDonjons, type Donjon } from '../../../lib/donjon/donjons';
import { BUDGETS_S, entreeDeLEtat, membresDe, objectifsDe, signatureDeLEtat, STATS_DE_CONDITION, TAILLE_EQUIPE, viseesDe, type EtatDonjon } from '../../../lib/donjon/etat';
import { kitDuCombat } from '../../../lib/donjon/kit';
import { ameliorationsManquantes, niveauDuSort, niveauMaxDe, niveauxApresChoix, rechargeAuNiveau, sortsARegler, sortsBaisses, type NiveauxSorts } from '../../../lib/donjon/niveauxSorts';
import type { ContraintesMembre, EtapeRecherche, MembreEquipe } from '../../../lib/donjon/recherche';
import type { StatKey } from '../../../lib/effects';
import type { Competence, DetailMonstre } from '../../../lib/monsterSkills';
import { computeStats } from '../../../lib/stats';
import { ISSUES_MAX, TIRAGES_PAR_DEFAUT, type ModeScenario, type ObjectifVague, type ToursEnnemisAdmis } from '../../../lib/donjon/scenario';
import { useDetailsMonstres, useDonneesDonjons, useEtatDonjon, useRechercheDonjon, type ResultatDonjon as Resultat, type StatutDonjon } from '../../../hooks/useOptimizerDonjon';
import { useLangue, useTraduction } from '../../../hooks/useLangue';
import { formatNombre } from '../../../i18n/format';
import { Bouton, BoutonIcone, Case, NumberField, Segmented, Selecteur, ZoneCliquable } from '../../../ui';
import { IconeOptimizerDonjon } from '../../IconesAtelier';
import MonsterAvatar from '../../MonsterAvatar';
import SetComboPicker from '../SetComboPicker';
import ResultatDonjon from './ResultatDonjon';

interface Props {
  box: BoxItem[];
  runes: RuneDetail[];
  artifacts: ArtifactDetail[];
  relics: RelicDetail[];
  allMonsters: Monster[];
  hydrating?: boolean;
}

const MODES: readonly ModeScenario[] = ['fige', 'aleatoire'];
const ADMIS: readonly ToursEnnemisAdmis[] = ['tous', 'cible', 'libre'];
const CARTE = 'rounded-lg border border-border bg-panel p-3 lg:p-4';
const TITRE = 'text-sm font-semibold text-ink';

// Outils › Optimizer de donjon (docs/02-app/optimizer-donjon/) : un donjon, une
// équipe de cinq dans son ordre de jeu, un objectif par vague ; la recherche
// (Worker) rend cinq builds et le verdict du combat simulé.
export default function OptimizerDonjonSection({ box, runes, artifacts, relics, allMonsters, hydrating }: Props) {
  const { etat, setEtat } = useEtatDonjon();
  const donnees = useDonneesDonjons();
  const donjon = useMemo(() => (donnees ? assemblerDonjon(donnees, etat.donjon, allMonsters) : null), [donnees, etat.donjon, allMonsters]);
  const com2usIds = useMemo(() => {
    const ids: number[] = [];
    for (const v of donjon?.vagues ?? []) for (const e of v.ennemis) if (e.com2usId != null) ids.push(e.com2usId);
    for (const cle of etat.equipe) {
      const id = cle ? box.find((b) => b.key === cle)?.monster.com2usId : null;
      if (id != null) ids.push(id);
    }
    return ids;
  }, [donjon, etat.equipe, box]);
  const { details, pret } = useDetailsMonstres(com2usIds);
  const { statut, etape, resultat, erreur, lancer, arreter } = useRechercheDonjon();
  return (
    <OptimizerDonjonVue
      box={box} allMonsters={allMonsters} hydrating={hydrating} etat={etat} setEtat={setEtat} donnees={donnees} details={details} pret={pret}
      statut={statut} etape={etape} resultat={resultat} erreur={erreur} onArreter={arreter}
      onDemander={(type, signature) => {
        if (donjon) lancer(type, entreeDeLEtat(etat, { donjon, box, runes, artefacts: artifacts, reliques: relics, details }), signature);
      }}
    />
  );
}

interface VueProps {
  box: BoxItem[];
  allMonsters: Monster[];
  hydrating?: boolean;
  etat: EtatDonjon;
  setEtat: Maj;
  /** Les vagues des donjons : `undefined` tant qu'elles se chargent, `null` quand le fichier manque. */
  donnees: DonneesDonjons | null | undefined;
  /** Les fiches de compétences chargées, par `com2usId` ; `pret` : toutes celles de l'écran sont là. */
  details: ReadonlyMap<number, DetailMonstre | null>;
  pret: boolean;
  statut: StatutDonjon;
  etape: EtapeRecherche | null;
  resultat: Resultat | null;
  erreur: string | null;
  onDemander: (type: 'chercher' | 'simuler', signature: string) => void;
  onArreter: () => void;
}

// L'écran sans ses chargements ni son Worker : tout ce qu'il montre lui est donné.
export function OptimizerDonjonVue({ box, allMonsters, hydrating, etat, setEtat, donnees, details, pret, statut, etape, resultat, erreur, onDemander, onArreter }: VueProps) {
  const textes = useTraduction();
  const t = textes.optimizerDonjon;
  const langue = useLangue();
  const donjon = useMemo(() => (donnees ? assemblerDonjon(donnees, etat.donjon, allMonsters) : null), [donnees, etat.donjon, allMonsters]);
  const equipes = useMemo(() => box.filter((b) => b.gear).sort((a, b) => a.monster.name.localeCompare(b.monster.name) || b.level - a.level), [box]);
  const membres = useMemo(() => membresDe(etat, box, details), [etat, box, details]);

  if (box.length === 0) {
    return (
      <div className="mt-10 flex flex-col items-center text-center text-ink-dim" data-optimizer-donjon>
        <IconeOptimizerDonjon size={34} className="mb-3 opacity-70" />
        <p className="text-base font-semibold text-ink">{hydrating ? textes.optimizer.page.chargement : t.sansCompte.titre}</p>
        {!hydrating && <p className="mt-1 max-w-sm text-sm">{t.sansCompte.texte}</p>}
      </div>
    );
  }

  const complet = membres.length === TAILLE_EQUIPE;
  const signature = signatureDeLEtat(etat);
  const occupe = statut === 'recherche' || statut === 'simulation';
  const demander = (type: 'chercher' | 'simuler') => {
    if (donjon && complet && pret) onDemander(type, signature);
  };
  const nomDe = (id: string) => membres.find((m) => m.id === id)?.espece.name ?? '';
  const texteEtape = !etape
    ? statut === 'simulation' ? t.etapes.simulation : t.etapes.vitesses
    : etape.etape === 'runes' || etape.etape === 'combats' || etape.etape === 'artefacts'
      ? t.etapes[etape.etape](nomDe(etape.membre), etape.rang, etape.sur)
      : t.etapes[etape.etape];

  return (
    <div className="flex flex-col gap-4" data-optimizer-donjon>
      <header className="flex items-start gap-3">
        <span className="flex h-8 w-8 flex-none items-center justify-center rounded bg-accent-soft text-accent lg:hidden">
          <IconeOptimizerDonjon size={18} />
        </span>
        <div>
          <h1 className="text-lg font-semibold leading-tight lg:font-display lg:text-xl lg:font-normal lg:tracking-wide lg:text-ink">{t.titre}</h1>
          <p className="mt-0.5 text-sm text-ink-dim">{t.sousTitre}</p>
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className={CARTE} data-donjon-equipe>
          <h2 className={TITRE}>{t.equipe.titre}</h2>
          <p className="mt-0.5 text-xs text-ink-dim">{t.equipe.aide}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {etat.equipe.map((cle, place) => (
              <PlaceEquipe key={place} place={place} cle={cle} etat={etat} setEtat={setEtat} choix={equipes} details={details} />
            ))}
          </ul>
        </section>

        <section className={CARTE} data-donjon-vagues>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h2 className={TITRE}>{t.donjon.libelle}</h2>
            <Selecteur taille="sm" pleineLargeur={false} value={etat.donjon} aria-label={t.donjon.libelle}
              onChange={(e) => setEtat((s) => ({ ...s, donjon: e.target.value as CleDonjon }))}>
              {CLES_DONJON.map((cle) => <option key={cle} value={cle}>{t.donjon.noms[cle]}</option>)}
            </Selecteur>
          </div>
          {donnees === undefined && <p className="mt-3 text-sm text-ink-dim">{t.chargement}</p>}
          {donnees !== undefined && !donjon && <p className="mt-3 text-sm text-ink-dim">{t.donneesAbsentes}</p>}
          {donjon && (
            <ol className="mt-3 flex flex-col gap-2">
              {donjon.vagues.map((vague, v) => (
                <li key={v} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="w-16 flex-none text-xs font-semibold text-ink-dim">{t.vague(v + 1)}</span>
                  {vague.ennemis.map((e, i) => (
                    <span key={i} className="flex items-center gap-1.5" title={`${e.nom} · ${t.niveau(e.niveau)}`}>
                      <MonsterAvatar monster={allMonsters.find((m) => m.com2usId === e.com2usId) ?? null} size={26} />
                      <span className="text-micro leading-tight text-ink-dim">
                        {e.role !== 'normal' && <span className="block font-semibold text-accent">{t.roles[e.role]}</span>}
                        <span className="block tabular-nums">{textes.jeu.stats.hp} {formatNombre(e.pv, langue)}</span>
                        <span className="block tabular-nums">{textes.jeu.stats.spd} {e.vit}</span>
                      </span>
                    </span>
                  ))}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {donjon && (
        <section className={CARTE} data-donjon-scenario>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h2 className={TITRE}>{t.scenario.titre}</h2>
            <Segmented<ModeScenario> value={etat.mode} onChange={(mode) => setEtat((s) => ({ ...s, mode }))}
              options={MODES.map((key) => ({ key, label: t.scenario.modes[key] }))} />
          </div>
          <p className="mt-1.5 text-xs text-ink-dim">{etat.mode === 'fige' ? t.scenario.aide.fige : t.scenario.aide.aleatoire(formatNombre(ISSUES_MAX, langue), formatNombre(TIRAGES_PAR_DEFAUT, langue))}</p>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {donjon.vagues.map((_, v) => (
              <VagueScenario key={v} vague={v} donjon={donjon} etat={etat} setEtat={setEtat} membres={membres} />
            ))}
          </div>
        </section>
      )}

      <section className={CARTE} data-donjon-options>
        <h2 className={TITRE}>{t.options.titre}</h2>
        <div className="mt-2 flex flex-col gap-2">
          <Case libelle={t.options.artefacts} checked={etat.artefacts} onChange={(e) => setEtat((s) => ({ ...s, artefacts: e.target.checked }))} />
          <Case libelle={t.options.auras} checked={etat.auras} onChange={(e) => setEtat((s) => ({ ...s, auras: e.target.checked }))} />
          <Case libelle={t.options.runesLibres} checked={etat.runesLibres} onChange={(e) => setEtat((s) => ({ ...s, runesLibres: e.target.checked }))} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-xs text-ink-dim">{t.options.budget}</span>
            <Segmented<string> value={String(etat.budgetS)} onChange={(budget) => setEtat((s) => ({ ...s, budgetS: Number(budget) }))}
              options={BUDGETS_S.map((b) => ({ key: String(b), label: t.options.secondes(b) }))} />
          </div>
        </div>
        {/* La ligne d'état garde sa hauteur : lancer une recherche ne déplace pas les boutons. */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Bouton ton="accent" fond="plein" icone={<Search size={15} />} libelle={t.actions.chercher} libelleAuDoigt
            disabled={!complet || !pret || !donjon || occupe} onClick={() => demander('chercher')} data-donjon-chercher />
          <Bouton trait="plein" icone={<Play size={15} />} libelle={t.actions.simuler} libelleAuDoigt
            disabled={!complet || !pret || !donjon || occupe} onClick={() => demander('simuler')} data-donjon-simuler />
          {occupe && <Bouton trait="plein" icone={<Square size={14} />} libelle={t.actions.arreter} libelleAuDoigt onClick={onArreter} />}
        </div>
        <p className="mt-2 min-h-[1.25rem] text-xs text-ink-dim" role="status" data-donjon-etat>
          {occupe ? texteEtape : !complet ? t.actions.incomplet : statut === 'erreur' && erreur ? t.erreur(erreur) : ''}
        </p>
      </section>

      {resultat && donjon && (
        <ResultatDonjon resultat={resultat} perime={resultat.signature !== signature} membres={membres} donjon={donjon} />
      )}

      <section className={CARTE}>
        <h2 className={TITRE}>{t.limites.titre}</h2>
        <ul className="mt-1.5 list-disc pl-5 text-xs text-ink-dim">
          {t.limites.lignes.map((ligne) => <li key={ligne}>{ligne}</li>)}
        </ul>
      </section>
    </div>
  );
}

type Maj = Dispatch<SetStateAction<EtatDonjon>>;

// Une place de l'équipe : le monstre, sa place dans l'ordre de jeu, ses réglages (conditions, niveau des sorts).
function PlaceEquipe({ place, cle, etat, setEtat, choix, details }: { place: number; cle: string | null; etat: EtatDonjon; setEtat: Maj; choix: BoxItem[]; details: ReadonlyMap<number, DetailMonstre | null> }) {
  const textes = useTraduction();
  const t = textes.optimizerDonjon.equipe;
  const item = cle ? choix.find((b) => b.key === cle) : undefined;
  const pris = new Set(etat.equipe.filter((c): c is string => c !== null && c !== cle));
  const echangerAvecLaSuivante = () =>
    setEtat((s) => {
      const equipe = [...s.equipe];
      [equipe[place], equipe[place + 1]] = [equipe[place + 1], equipe[place]];
      return { ...s, equipe };
    });
  const contraintes: ContraintesMembre = cle ? (etat.contraintes[cle] ?? {}) : {};
  // L'état ne garde que ce que le joueur a posé : un champ vidé disparaît, un monstre sans condition aussi.
  const majContraintes = (maj: (c: ContraintesMembre) => ContraintesMembre) =>
    setEtat((s) => {
      if (!cle) return s;
      const { [cle]: avant, ...autres } = s.contraintes;
      const c = maj(avant ?? {});
      const posees: ContraintesMembre = {};
      if (c.sets && c.sets.length > 0) posees.sets = c.sets;
      if (c.min && Object.keys(c.min).length > 0) posees.min = c.min;
      if (c.max && Object.keys(c.max).length > 0) posees.max = c.max;
      return { ...s, contraintes: Object.keys(posees).length > 0 ? { ...autres, [cle]: posees } : autres };
    });
  // La fiche du jeu, sorts au maximum : c'est d'elle que partent les niveaux, pas de celle que le combat reçoit.
  const detail = item?.monster.com2usId != null ? (details.get(item.monster.com2usId) ?? null) : null;
  const niveaux: NiveauxSorts = cle ? (etat.niveaux[cle] ?? {}) : {};
  const majNiveau = (c: Competence, niveau: number) =>
    setEtat((s) => {
      if (!cle) return s;
      const { [cle]: avant, ...autres } = s.niveaux;
      const suivants = niveauxApresChoix(avant, c, niveau);
      return { ...s, niveaux: Object.keys(suivants).length > 0 ? { ...autres, [cle]: suivants } : autres };
    });
  const posees = (contraintes.sets?.length ?? 0) + Object.keys(contraintes.min ?? {}).length + Object.keys(contraintes.max ?? {}).length + sortsBaisses(detail, niveaux);
  // Repliées par défaut : le plus souvent, la recherche décide de tout.
  const [ouvert, setOuvert] = useState(false);
  return (
    <li className="rounded-md border border-border bg-panel2 p-2" data-donjon-place={place}>
      <div className="flex items-center gap-2">
        <MonsterAvatar monster={item?.monster ?? null} size={34} />
        <div className="min-w-0 flex-1">
          <Selecteur taille="sm" value={cle ?? ''} aria-label={t.place(place + 1)}
            onChange={(e) => setEtat((s) => ({ ...s, equipe: s.equipe.map((c, i) => (i === place ? e.target.value || null : c)) }))}>
            <option value="">{t.aucun}</option>
            {choix.filter((b) => !pris.has(b.key)).map((b) => (
              <option key={b.key} value={b.key}>{b.monster.name} · {textes.jeu.stats.spd} {vitesseDeLaFiche(b)}</option>
            ))}
          </Selecteur>
        </div>
        {place === 0 && <span className="flex-none text-micro font-semibold text-accent">{t.leader}</span>}
        {/* L'ordre se change par ce bouton, le même geste au doigt et à la souris. ⚠️ Un seul par place, qui
            l'échange avec la SUIVANTE : tout ce qu'il change est sous lui. Un bouton « plus tôt » changerait
            la place du dessus, dont la hauteur varie (vide, pleine, conditions dépliées), et partirait sous
            le doigt. La dernière place en garde la largeur (le même composant, invisible et inactif), pour
            que les cinq listes s'alignent. */}
        {place < TAILLE_EQUIPE - 1
          ? <BoutonIcone icone={<ArrowDownUp size={16} />} libelle={t.echanger(place + 1, place + 2)} onClick={echangerAvecLaSuivante} />
          : <span aria-hidden className="invisible inline-flex flex-none"><BoutonIcone icone={<ArrowDownUp size={16} />} libelle="" disabled /></span>}
      </div>
      {cle && (
        <div className="mt-2">
          <ZoneCliquable onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert} className="flex items-center gap-1.5 text-micro text-ink-dim hoverable:text-ink" data-donjon-conditions>
            <span>{t.reglages(posees)}</span>
            <ChevronDown size={13} className={`flex-none transition-transform ${ouvert ? 'rotate-180' : ''}`} />
          </ZoneCliquable>
          {ouvert && <ConditionsDuMembre contraintes={contraintes} onChange={majContraintes} />}
          {ouvert && <NiveauxDuMembre detail={detail} niveaux={niveaux} onChange={majNiveau} />}
        </div>
      )}
    </li>
  );
}

/** Les conditions d'un monstre, dépliées : ses sets imposés, puis un minimum et un maximum par stat de la fiche. */
export function ConditionsDuMembre({ contraintes, onChange }: { contraintes: ContraintesMembre; onChange: (maj: (c: ContraintesMembre) => ContraintesMembre) => void }) {
  const textes = useTraduction();
  const t = textes.optimizerDonjon.equipe;
  const borne = (cote: 'min' | 'max', stat: StatKey, v: number | null) =>
    onChange((c) => {
      const { [stat]: _retiree, ...reste } = c[cote] ?? {};
      return { ...c, [cote]: v != null && v > 0 ? { ...reste, [stat]: v } : reste };
    });
  return (
    <div className="mt-2 flex flex-col gap-2" data-donjon-conditions-ouvertes>
      <div>
        <p className="mb-1 text-micro font-semibold text-ink-dim">{t.sets}</p>
        {/* La rangée des jetons garde sa hauteur vide : le premier set choisi ne fait pas descendre la grille sous le doigt. */}
        <SetComboPicker sets={contraintes.sets ?? []} onChange={(sets) => onChange((c) => ({ ...c, sets }))} reserverJetons coffre />
      </div>
      <div>
        <p className="mb-1 text-micro text-ink-dim">{t.stats}</p>
        <ul className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
          {STATS_DE_CONDITION.map((stat) => (
            <li key={stat} className="flex items-center gap-1.5 text-micro text-ink-dim" data-donjon-borne={stat}>
              <span className="w-20 flex-none truncate">{textes.jeu.stats[stat]}</span>
              {(['min', 'max'] as const).map((cote) => (
                <NumberField key={cote} value={contraintes[cote]?.[stat] ?? null} onChange={(v) => borne(cote, stat, v)} allowEmpty min={0} max={BORNE_MAX[stat]}
                  placeholder={t[cote]} width="w-16" sansBoutons ariaLabel={(cote === 'min' ? t.minDe : t.maxDe)(textes.jeu.stats[stat])} />
              ))}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Le niveau de chaque sort du monstre : au maximum d'office (règle donnée par
 * l'utilisateur), baissé par le joueur. Une ligne dit ce que le niveau choisi
 * laisse au sort : sa recharge, et les améliorations qu'il n'a plus.
 */
export function NiveauxDuMembre({ detail, niveaux, onChange }: { detail: DetailMonstre | null; niveaux: NiveauxSorts; onChange: (c: Competence, niveau: number) => void }) {
  const t = useTraduction().optimizerDonjon.equipe;
  const sorts = sortsARegler(detail);
  if (sorts.length === 0) return null;
  return (
    <div className="mt-2" data-donjon-niveaux>
      <p className="text-micro font-semibold text-ink-dim">{t.niveaux}</p>
      <p className="mb-1 text-micro text-ink-dim">{t.niveauxAide}</p>
      <ul className="flex flex-col gap-1">
        {sorts.map((c) => {
          const max = niveauMaxDe(c);
          const niveau = niveauDuSort(c, niveaux);
          const nom = c.nom.replace(/\s*\(Passive\)\s*$/i, '');
          const recharge = rechargeAuNiveau(c, niveau);
          const manquantes = ameliorationsManquantes(c, niveau);
          const effet = [recharge !== null ? t.recharge(recharge) : '', manquantes.length > 0 ? t.sans(manquantes.join(', ')) : ''].filter(Boolean).join(' · ');
          return (
            // Le texte suit la liste : il s'allonge ou passe à la ligne sans déplacer la liste qu'on vient de changer.
            <li key={c.com2usId} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-micro text-ink-dim" data-donjon-niveau={c.com2usId}>
              <span className="w-28 flex-none truncate text-xs text-ink">{nom}</span>
              <Selecteur taille="dense" pleineLargeur={false} value={String(niveau)} aria-label={t.niveauDe(nom)} onChange={(e) => onChange(c, Number(e.target.value))}>
                {Array.from({ length: max }, (_, i) => max - i).map((n) => <option key={n} value={n}>{t.niveau(n, max)}</option>)}
              </Selecteur>
              {effet && <span className={niveau < max ? 'text-warn' : undefined}>{effet}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Le plus grand total qu'un champ de condition accepte, par stat : au-delà de ce qu'une fiche peut porter. */
const BORNE_MAX: Record<StatKey, number> = { hp: 200_000, atk: 20_000, def: 20_000, spd: 500, cr: 100, cd: 500, res: 100, acc: 100 };

/** La vitesse de la fiche avec l'équipement porté, pour distinguer deux exemplaires dans la liste. */
function vitesseDeLaFiche(b: BoxItem): number {
  return b.gear ? (computeStats(b.gear).find((s) => s.key === 'spd')?.total ?? 0) : 0;
}

// L'objectif d'une vague et les tours que le joueur impose.
function VagueScenario({ vague, donjon, etat, setEtat, membres }: { vague: number; donjon: Donjon; etat: EtatDonjon; setEtat: Maj; membres: MembreEquipe[] }) {
  const textes = useTraduction();
  const t = textes.optimizerDonjon;
  const s = t.scenario;
  const objectif = objectifsDe(etat, donjon)[vague];
  const ennemis = donjon.vagues[vague];
  const majObjectif = (suivant: ObjectifVague) =>
    setEtat((e) => ({ ...e, objectifs: { ...e.objectifs, [donjon.cle]: objectifsDe(e, donjon).map((o, i) => (i === vague ? suivant : o)) } }));
  const decisions = etat.decisions[donjon.cle] ?? {};
  const majDecision = (cle: string, champ: keyof DecisionTour, valeur: number | boolean | undefined) =>
    setEtat((e) => {
      const toutes = { ...(e.decisions[donjon.cle] ?? {}) };
      const { [champ]: _retire, ...reste } = toutes[cle] ?? {};
      const suivante = valeur === undefined || valeur === false ? reste : { ...reste, [champ]: valeur };
      if (Object.keys(suivante).length > 0) toutes[cle] = suivante;
      else delete toutes[cle];
      return { ...e, decisions: { ...e.decisions, [donjon.cle]: toutes } };
    });
  const echeance = objectif.auPlusTard ? `${objectif.auPlusTard.allie}:${objectif.auPlusTard.tour}` : '';
  const visee = viseesDe(etat, donjon)[vague];
  // La cible du jeu ne se garde pas : l'état ne porte que ce que le joueur a changé.
  const majVisee = (suivante: number | null) =>
    setEtat((e) => {
      const { [String(vague)]: _retiree, ...reste } = e.visees[donjon.cle] ?? {};
      return { ...e, visees: { ...e.visees, [donjon.cle]: suivante === ennemis.cible ? reste : { ...reste, [String(vague)]: suivante } } };
    });
  // Un second tour n'est détaillé que pour le monstre dont l'échéance le demande.
  const lignes = membres.flatMap((m) => (objectif.auPlusTard?.allie === m.id && objectif.auPlusTard.tour >= 2 ? [1, 2] : [1]).map((tour) => ({ m, tour })));
  const imposes = lignes.filter(({ m, tour }) => decisions[cleDuTour(vague, m.id, tour)]).length;
  // Repliés par défaut : vingt lignes de réglages pour un scénario qui, le plus souvent, n'en impose aucun.
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className="rounded-md border border-border bg-panel2 p-2" data-donjon-vague={vague}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-xs font-semibold text-ink">{t.vague(vague + 1)}</span>
        <label className="flex items-center gap-1.5 text-micro text-ink-dim">
          {s.echeance}
          <Selecteur taille="sm" pleineLargeur={false} value={echeance} aria-label={s.echeance}
            onChange={(e) => {
              const [allie, tour] = e.target.value.split(':');
              majObjectif({ sansTourEnnemi: objectif.sansTourEnnemi, ...(allie ? { auPlusTard: { allie, tour: Number(tour) } } : {}) });
            }}>
            <option value="">{s.sansEcheance}</option>
            {membres.flatMap((m) => [1, 2].map((tour) => <option key={`${m.id}:${tour}`} value={`${m.id}:${tour}`}>{s.tourDe(m.espece.name, tour)}</option>))}
          </Selecteur>
        </label>
        <label className="flex items-center gap-1.5 text-micro text-ink-dim">
          {s.ennemis}
          <Selecteur taille="sm" pleineLargeur={false} value={objectif.sansTourEnnemi} aria-label={s.ennemis}
            onChange={(e) => majObjectif({ ...objectif, sansTourEnnemi: e.target.value as ToursEnnemisAdmis })}>
            {ADMIS.filter((a) => a !== 'cible' || ennemis.cible !== null).map((a) => <option key={a} value={a}>{s.admis[a]}</option>)}
          </Selecteur>
        </label>
        <label className="flex items-center gap-1.5 text-micro text-ink-dim">
          {s.viseeEquipe}
          <Selecteur taille="sm" pleineLargeur={false} value={visee === null ? '' : String(visee)} aria-label={s.viseeEquipe} data-donjon-visee
            onChange={(e) => majVisee(e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">{s.viseeIa}</option>
            {ennemis.ennemis.map((e, i) => <option key={i} value={i}>{i + 1}. {e.nom}</option>)}
          </Selecteur>
        </label>
      </div>
      {lignes.length > 0 && (
        <div className="mt-2">
          <ZoneCliquable onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert} className="flex items-center gap-1.5 text-micro text-ink-dim hoverable:text-ink" data-donjon-tours-imposes>
            <span>{s.tours(imposes)}</span>
            <ChevronDown size={13} className={`flex-none transition-transform ${ouvert ? 'rotate-180' : ''}`} />
          </ZoneCliquable>
          {ouvert && <ul className="mt-1.5 flex flex-col gap-1">
            {lignes.map(({ m, tour }) => {
              const cle = cleDuTour(vague, m.id, tour);
              const d = decisions[cle] ?? {};
              const kit = kitDuCombat(m.detail);
              const pose = kit.sorts.some((sort) => sort.nocifs.length > 0 || sort.barre.atbEnnemi);
              return (
                <li key={cle} className="flex flex-wrap items-center gap-x-2 gap-y-1" data-donjon-tour={cle}>
                  <span className="w-28 flex-none truncate text-xs text-ink">{m.espece.name}{tour > 1 ? ` · ${s.tour(tour)}` : ''}</span>
                  <Selecteur taille="dense" pleineLargeur={false} value={d.sort != null ? String(d.sort) : ''} aria-label={`${s.sort} · ${m.espece.name}`}
                    onChange={(e) => majDecision(cle, 'sort', e.target.value === '' ? undefined : Number(e.target.value))}>
                    <option value="">{s.sort} : {s.ia}</option>
                    {kit.sorts.map((sort) => <option key={sort.slot} value={sort.slot}>{s.sortN(sort.slot)} · {sort.nom}</option>)}
                  </Selecteur>
                  <Selecteur taille="dense" pleineLargeur={false} value={d.cible != null ? String(d.cible) : ''} aria-label={`${s.cible} · ${m.espece.name}`}
                    onChange={(e) => majDecision(cle, 'cible', e.target.value === '' ? undefined : Number(e.target.value))}>
                    <option value="">{s.cible} : {s.cibleEquipe}</option>
                    {ennemis.ennemis.map((e, i) => <option key={i} value={i}>{i + 1}. {e.nom}</option>)}
                  </Selecteur>
                  {etat.mode === 'fige' && pose && (
                    <Case libelle={s.effets} checked={d.effetsPoses ?? false} onChange={(e) => majDecision(cle, 'effetsPoses', e.target.checked)} />
                  )}
                </li>
              );
            })}
          </ul>}
        </div>
      )}
    </div>
  );
}
