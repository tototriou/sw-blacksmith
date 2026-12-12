import { ReactNode, useMemo } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import Bouton from '../ui/Bouton';
import Case from '../ui/Case';
import NumberField from '../ui/NumberField';
import Pastille from '../ui/Pastille';
import Segmented from '../ui/Segmented';
import { useLangue, useTraduction } from '../hooks/useLangue';
import { nomEffet, nomZoneLead } from '../i18n/jeu';
import { leadIconUrl, nomStatLead } from './siege/LeadPill';
import {
  FILTRES_AVANCES_VIDES,
  STATS_DE_BASE,
  STATS_LEAD,
  ZONES_LEAD,
  nombreFiltresActifs,
  type FiltresAvances,
  type LogiqueEffets,
} from '../lib/filtresBestiaire';
import type { IndexCompetences } from '../lib/indexCompetences';
import type { StatKey } from '../lib/effects';

export type EtatIndex = 'attente' | 'chargement' | 'pret' | 'indisponible';

// Le bouton qui déroule le panneau, avec le nombre de choix actifs.
//
// ⚠️ **Le panneau s'ouvre SOUS le bouton** (un clic ne déplace jamais ce qu'on
// vient de cliquer) : la grille descend, le bouton reste où il est.
export function BoutonFiltresAvances({ filtres, ouvert, onBascule, controle }: { filtres: FiltresAvances; ouvert: boolean; onBascule: () => void; controle: string }) {
  const t = useTraduction().bestiaire.avances;
  const n = nombreFiltresActifs(filtres);
  return (
    <Bouton
      taille="sm"
      actif={ouvert || n > 0}
      aria-expanded={ouvert}
      aria-controls={controle}
      onClick={onBascule}
      icone={<SlidersHorizontal size={14} />}
      libelle={n > 0 ? t.boutonActifs(n) : t.bouton}
    />
  );
}

// Le pas d'un champ de stat : les PV se comptent par centaines.
const PAS: Partial<Record<StatKey, number>> = { hp: 100, atk: 10, def: 10 };

type Famille = 'bonus' | 'malus' | 'autres';
interface OptionEffet {
  valeur: string;
  libelle: string;
  icone: string | null;
}

// Une rangée du panneau, comme la fenêtre « Chercher monstre » du jeu : l'intitulé
// à gauche, ses réglages à droite. Au doigt, l'intitulé passe au-dessus.
//
// ⚠️ Composants déclarés HORS du panneau : déclarés dedans, ils seraient
// recréés à chaque rendu, et un champ en cours de saisie perdrait le focus.
function Rangee({ titre, telephone, entete, children }: { titre: string; telephone: boolean; entete?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titre} className={telephone ? 'flex flex-col gap-2' : 'grid grid-cols-[10rem_minmax(0,1fr)] items-start gap-x-4'}>
      <div className={telephone ? 'flex flex-wrap items-center justify-between gap-2' : 'flex flex-col items-start gap-2 pt-1'}>
        <h3 className="label">{titre}</h3>
        {entete}
      </div>
      <div className="flex min-w-0 flex-col gap-2.5">{children}</div>
    </section>
  );
}

// Un effet coché, comme en jeu : la case, l'icône, le nom (tronqué, entier au
// survol).
function CaseEffet({ option, coche, onBascule, desactive }: { option: OptionEffet; coche: boolean; onBascule: () => void; desactive: boolean }) {
  return (
    <Case
      checked={coche}
      onChange={onBascule}
      disabled={desactive}
      className="min-w-0"
      libelle={
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink" title={option.libelle}>
          {option.icone && <img src={option.icone} alt="" className="h-5 w-5 flex-none" loading="lazy" />}
          <span className="truncate">{option.libelle}</span>
        </span>
      }
    />
  );
}

interface PanneauProps {
  id: string;
  filtres: FiltresAvances;
  onChange: (f: FiltresAvances) => void;
  index: IndexCompetences | null;
  etatIndex: EtatIndex;
  // Deux mises en page de premier rang : les rangées « intitulé | réglages » du
  // bureau, une colonne pleine largeur dans le tiroir du téléphone.
  disposition: 'bureau' | 'telephone';
}

// Le panneau des filtres avancés : formes, lead, stats de base, effets et
// détails des compétences. Présenté comme la fenêtre « Chercher monstre » du jeu ; les
// libellés sont ceux du jeu (lexique), jamais les noms SWARFARM des données.
export function PanneauFiltresAvances({ id, filtres, onChange, index, etatIndex, disposition }: PanneauProps) {
  const textes = useTraduction();
  const t = textes.bestiaire.avances;
  const jeu = textes.jeu;
  const langue = useLangue();
  const telephone = disposition === 'telephone';
  const maj = (x: Partial<FiltresAvances>) => onChange({ ...filtres, ...x });
  const basculer = <T,>(liste: T[], v: T) => (liste.includes(v) ? liste.filter((x) => x !== v) : [...liste, v]);

  // Les effets de l'index, par famille, triés par leur nom affiché.
  const familles = useMemo(() => {
    const parFamille: Record<Famille, OptionEffet[]> = { bonus: [], malus: [], autres: [] };
    for (const e of index?.effets ?? []) {
      const famille = e.type === 'Buff' ? 'bonus' : e.type === 'Debuff' ? 'malus' : 'autres';
      parFamille[famille].push({ valeur: e.nom, libelle: nomEffet(jeu, e.nom), icone: e.icone });
    }
    for (const l of Object.values(parFamille)) l.sort((a, b) => a.libelle.localeCompare(b.libelle, langue));
    return parFamille;
  }, [index, jeu, langue]);

  const competencesPretes = etatIndex === 'pret';
  const aideIndex = etatIndex === 'indisponible' ? t.indisponible : competencesPretes ? undefined : t.chargement;
  const rangee = 'flex flex-wrap items-center gap-1.5';

  // Une famille d'effets : un encart, une grille de cases (« Autres effets »,
  // la plus longue, défile dans le sien comme en jeu).
  const encart = (famille: Famille) => (
    <div key={famille} className="flex flex-col gap-1.5" role="group" aria-label={t[famille]}>
      <span className="text-xs font-semibold text-ink-dim">{t[famille]}</span>
      <div
        className={`grid gap-x-4 gap-y-1.5 rounded-lg bg-panel2 p-2.5 ${
          telephone ? 'grid-cols-2' : famille === 'autres' ? 'grid-cols-3' : 'grid-cols-4'
        } ${famille === 'autres' ? 'max-h-56 overflow-y-auto' : ''}`}
      >
        {competencesPretes ? (
          familles[famille].map((o) => (
            <CaseEffet key={o.valeur} option={o} coche={filtres.effets.includes(o.valeur)} onBascule={() => maj({ effets: basculer(filtres.effets, o.valeur) })} desactive={false} />
          ))
        ) : (
          <p className="col-span-full text-xs text-ink-dim">{aideIndex}</p>
        )}
      </div>
    </div>
  );

  return (
    <div
      id={id}
      className={
        telephone
          ? 'mt-4 flex flex-col gap-5'
          : 'mt-3 flex flex-col gap-5 rounded-xl border border-border-soft bg-panel p-4'
      }
    >
      {/* Deux filtres indépendants, cochés par défaut : une forme de boss ou
          un monstre non éveillé noie ce qu'on vient chercher. Les décocher
          montre toute la base (`filtrerFormesBestiaire`). */}
      <Rangee titre={textes.bestiaire.formes} telephone={telephone}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {(['jouablesSeulement', 'eveilleesSeulement'] as const).map((k) => (
            <Case
              key={k}
              checked={filtres[k]}
              onChange={() => maj({ [k]: !filtres[k] })}
              libelle={<span className="text-xs text-ink">{k === 'jouablesSeulement' ? textes.bestiaire.jouablesSeulement : textes.bestiaire.formesEveillees}</span>}
            />
          ))}
        </div>
      </Rangee>

      <Rangee titre={t.lead} telephone={telephone}>
        <div className={rangee} role="group" aria-label={t.leadStat}>
          {STATS_LEAD.map((s) => (
            <Pastille
              key={s}
              actif={filtres.leadStats.includes(s)}
              onClick={() => maj({ leadStats: basculer(filtres.leadStats, s) })}
              // L'icône du leader skill, comme en jeu (servie en local).
              icone={<img src={leadIconUrl({ stat: s, amount: 0, area: 'General', element: null }) ?? undefined} alt="" className="-my-0.5 h-5 w-5" loading="lazy" />}
              libelle={nomStatLead(jeu, s)}
            />
          ))}
        </div>
        <div className={rangee} role="group" aria-label={t.leadZone}>
          {ZONES_LEAD.map((z) => (
            <Pastille key={z} actif={filtres.leadZones.includes(z)} onClick={() => maj({ leadZones: basculer(filtres.leadZones, z) })} libelle={nomZoneLead(jeu, z)} />
          ))}
        </div>
      </Rangee>

      <Rangee titre={t.stats} telephone={telephone}>
        <div className={telephone ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-4 gap-x-5 gap-y-2'}>
          {STATS_DE_BASE.map((s) => {
            const b = filtres.stats[s] ?? { min: null, max: null };
            const poser = (borne: 'min' | 'max', v: number | null) => maj({ stats: { ...filtres.stats, [s]: { ...b, [borne]: v } } });
            return (
              <div key={s} className="flex items-center gap-1.5">
                <span className={`flex-none text-xs text-ink-dim ${telephone ? 'w-24' : 'w-20'}`}>{jeu.stats[s]}</span>
                <NumberField value={b.min} onChange={(v) => poser('min', v)} allowEmpty sansBoutons min={0} step={PAS[s] ?? 1} width="w-full" placeholder={t.min} ariaLabel={t.borneMin(jeu.stats[s])} />
                <span className="text-ink-dim">–</span>
                <NumberField value={b.max} onChange={(v) => poser('max', v)} allowEmpty sansBoutons min={0} step={PAS[s] ?? 1} width="w-full" placeholder={t.max} ariaLabel={t.borneMax(jeu.stats[s])} />
              </div>
            );
          })}
        </div>
      </Rangee>

      <Rangee
        titre={t.effets}
        telephone={telephone}
        entete={
          <Segmented<LogiqueEffets>
            size="sm"
            value={filtres.logiqueEffets}
            onChange={(v) => maj({ logiqueEffets: v })}
            options={[
              { key: 'et', label: t.logiqueEt, hint: t.logiqueEtAide },
              { key: 'ou', label: t.logiqueOu, hint: t.logiqueOuAide },
            ]}
          />
        }
      >
        {(['bonus', 'malus', 'autres'] as const).map(encart)}
      </Rangee>

      <Rangee titre={t.details} telephone={telephone}>
        {/* Chaque grandeur des formules que retient l'app : soi-même, la
            cible, le combat (`PROPORTION_DU_JETON`). */}
        <div className="flex flex-col gap-1.5" role="group" aria-label={t.proportionnels}>
          <span className="text-xs font-semibold text-ink-dim">{t.proportionnels}</span>
          <div className={rangee}>
            {competencesPretes ? (
              index!.proportions.map((k) => (
                <Pastille
                  key={k}
                  actif={filtres.proportions.includes(k)}
                  onClick={() => maj({ proportions: basculer(filtres.proportions, k) })}
                  libelle={(t.proportions as Record<string, string>)[k] ?? k}
                />
              ))
            ) : (
              <p className="text-xs text-ink-dim">{aideIndex}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {(['zone', 'passif', 'surCritique'] as const).map((k) => (
            <Case key={k} checked={filtres[k]} onChange={() => maj({ [k]: !filtres[k] })} disabled={!competencesPretes} title={aideIndex} libelle={<span className="text-xs text-ink">{t[k]}</span>} />
          ))}
        </div>
      </Rangee>

      <div className={telephone ? '' : 'flex justify-end'}>
        <Bouton
          taille="sm"
          fond="vide"
          trait="aucun"
          pleineLargeur={telephone}
          disabled={nombreFiltresActifs(filtres) === 0}
          onClick={() => onChange(FILTRES_AVANCES_VIDES)}
          libelle={t.reinitialiser}
        />
      </div>
    </div>
  );
}
