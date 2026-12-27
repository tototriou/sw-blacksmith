import type { ReactNode } from 'react';
import { Download, Shirt } from 'lucide-react';
import type { BaseStats, Monster } from '../../../types';
import type { DamageSetup } from '../../../lib/damage';
import type { RappelBuffDePassif } from '../../../lib/buffsDePassif';
import { SHIELD_PCT_PV_BASE } from '../../../lib/calculateurDegats';
import {
  SETS_MAX_PAR_MONSTRE,
  STATS_DE_LA_FICHE,
  avecSaisie,
  avecSets,
  avecStat,
  baseDeLaFiche,
  ligneLueParLeCalcul,
  reliqueChoisie,
  setsDeLaFiche,
  setsMaxPour,
  setsPortes,
  typesDeReliqueProposes,
  valeurSaisie,
  type FicheCalculateur,
  type RoleCalculateur,
} from '../../../lib/calculateurFiche';
import { entier } from '../../../lib/calculateurAffichage';
import { RELIC_UNIQUE, formatRelicUnique, relicUniqueEffectLabel, runeSetIconFilter, type StatKey } from '../../../lib/effects';
import { STATS_AVEC_BASE } from '../../../lib/stats';
import { nomSet } from '../../../i18n/jeu';
import { useTraduction } from '../../../hooks/useLangue';
import { Bouton, NumberField, Selecteur } from '../../../ui';
import HelpPopover from '../../HelpPopover';
import MonsterAvatar from '../../MonsterAvatar';
import MonsterPicker from '../../MonsterPicker';
import RuneIcon from '../../RuneIcon';
import ArtifactLinesEditor from '../ArtifactLinesEditor';
import EtatMonstre from '../EtatMonstre';

interface Props {
  role: RoleCalculateur;
  fiche: FicheCalculateur;
  // Le monstre de la fiche ; `null` : aucun choisi, ou espèce disparue du bestiaire.
  monstre: Monster | null;
  monstres: Monster[];
  onChoisirMonstre: (monstreId: string) => void;
  onFiche: (fiche: FicheCalculateur) => void;
  // L'app connaît-elle un équipement de ce monstre (Box, decks) ?
  equipementConnu: boolean;
  onEquipement: () => void;
  // Absent : rien à importer là où la fiche est rendue (hors de l'app).
  onImporter?: () => void;
  // Ce que l'équipe du monstre lui apporte : buffs, lead, sets d'aura des alliés.
  reglage: DamageSetup;
  majReglage: (patch: Partial<DamageSetup>) => void;
  rappelsBuffs: RappelBuffDePassif[];
  etroit: boolean;
  // Ce qui ne vaut que pour ce rôle : le coup de l'attaquant, l'état du défenseur.
  children?: ReactNode;
}

const SANS_GUIDE = () => {};

// Les provenances qu'une fiche peut dire, dont la plus longue réserve la place.
const ORIGINES = ['vide', 'saisie', 'build'] as const;

// La fiche d'un des deux monstres du Calculateur de dégâts
// (docs/02-app/calculateur-degats/feat-ecran.md). Un build importé et une
// saisie à la main remplissent les mêmes champs : la fiche ne montre que ce
// que le calcul lit pour ce rôle.
export default function FicheMonstre({
  role, fiche, monstre, monstres, onChoisirMonstre, onFiche, equipementConnu, onEquipement, onImporter,
  reglage, majReglage, rappelsBuffs, etroit, children,
}: Props) {
  const textes = useTraduction();
  const c = textes.calculateur;
  const f = c.fiche;
  const base = monstre ? baseDeLaFiche(fiche, monstre) : null;
  const origine = !monstre ? '' : fiche.source !== null ? f.origines.build : saisieVide(fiche) ? f.origines.vide : f.origines.saisie;
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-panel p-3" aria-label={c.roles[role]} data-fiche={role}>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2.5">
          {monstre ? (
            <MonsterAvatar monster={monstre} size={40} />
          ) : (
            <span className="h-10 w-10 flex-none rounded-md border border-dashed border-border" aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            <p className="label">{c.roles[role]}</p>
            <p className="truncate text-sm font-semibold text-ink">{monstre?.name ?? f.aucun[role]}</p>
          </div>
        </div>
        <MonsterPicker monsters={monstres} onPick={onChoisirMonstre} placeholder={f.chercher[role]} ariaLabel={f.chercher[role]} />
        {/* Les deux boutons et la provenance gardent leur place d'un monstre à
            l'autre : ni l'un ni l'autre ne paraît ou ne disparaît. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <Bouton taille="sm" trait="plein" icone={<Download size={14} />} libelle={f.importer} onClick={onImporter} disabled={!onImporter} />
          <Bouton
            taille="sm"
            trait="plein"
            icone={<Shirt size={14} />}
            libelle={f.equipement}
            onClick={onEquipement}
            disabled={!equipementConnu}
            title={monstre && !equipementConnu ? f.equipementAucun : undefined}
          />
          {/* Les trois provenances se superposent, une seule visible : la plus
              longue réserve la largeur, et la rangée se replie de la même
              façon quel que soit le texte. Sans cela, la première valeur
              saisie changeait « Sans équipement » en « Saisie à la main », la
              rangée perdait une ligne et le champ touché remontait. */}
          <span className="grid min-h-[1rem] text-xs text-ink-dim">
            {ORIGINES.map((o) => (
              <span key={o} data-reserve-texte aria-hidden className="invisible col-start-1 row-start-1">{f.origines[o]}</span>
            ))}
            <span className="col-start-1 row-start-1" data-origine>{origine}</span>
          </span>
        </div>
      </div>

      {monstre && base ? (
        <>
          <StatsDeLaFiche role={role} fiche={fiche} base={base} onFiche={onFiche} etroit={etroit} />
          <SetsPortes role={role} fiche={fiche} onFiche={onFiche} />
          <ArtifactLinesEditor
            usage="saisie"
            proposable={(code) => ligneLueParLeCalcul(code, role)}
            lignes={(fiche.saisie.lignesArtefacts ?? []).map((l) => ({ code: l.code, min: l.value }))}
            onChange={(lignes) => onFiche(avecSaisie(fiche, { lignesArtefacts: lignes.map((l) => ({ code: l.code, value: l.min })) }))}
          />
          <ReliqueDeLaFiche role={role} fiche={fiche} onFiche={onFiche} />
          <EtatMonstre
            titre={<p className="label">{f.equipe[role]}</p>}
            setup={reglage}
            maj={majReglage}
            etroit={etroit}
            rappelsBuffs={rappelsBuffs}
            rappelAuras={false}
            onGuiderResPre={SANS_GUIDE}
          />
          {children}
        </>
      ) : (
        <p className="text-sm text-ink-dim">{f.vide}</p>
      )}
    </section>
  );
}

// Une fiche que rien ne remplit encore : ni stat, ni set, ni ligne, ni relique.
function saisieVide(fiche: FicheCalculateur): boolean {
  const s = fiche.saisie;
  return (
    Object.values(s.bonus).every((v) => !v) &&
    setsPortes(s) === 0 &&
    (s.lignesArtefacts ?? []).length === 0 &&
    !s.relique
  );
}

// PV, ATQ, DEF et VIT en base, « + » de l'équipement et total ; les stats que
// l'app montre toujours en total (`STATS_AVEC_BASE`) se saisissent en total.
function StatsDeLaFiche({ role, fiche, base, onFiche, etroit }: {
  role: RoleCalculateur;
  fiche: FicheCalculateur;
  base: BaseStats;
  onFiche: (fiche: FicheCalculateur) => void;
  etroit: boolean;
}) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const s = textes.calculateur.fiche.stats;
  const stats = STATS_DE_LA_FICHE[role];
  const enPlus = stats.filter((stat) => STATS_AVEC_BASE.has(stat));
  const enTotal = stats.filter((stat) => !STATS_AVEC_BASE.has(stat));
  const cellule = etroit ? 'px-1.5 py-1.5' : 'px-2 py-1.5';
  const champ = (stat: StatKey, ariaLabel: string, suffix?: string) => (
    <NumberField
      value={valeurSaisie(fiche, base, stat)}
      onChange={(v) => onFiche(avecStat(fiche, base, stat, v ?? 0))}
      min={STATS_AVEC_BASE.has(stat) ? 0 : base[stat]}
      step={stat === 'hp' ? 1000 : stat === 'atk' || stat === 'def' ? 10 : 1}
      boxWidth={etroit ? 'w-[5.5rem]' : 'w-32'}
      sansBoutons={etroit}
      suffix={suffix}
      ariaLabel={ariaLabel}
    />
  );
  return (
    <div className="flex flex-col gap-2" data-stats-fiche>
      <div className="flex items-center gap-1.5">
        <p className="label">{s.titre}</p>
        <HelpPopover title={s.titre}>{s.aide}</HelpPopover>
      </div>
      <div className="overflow-hidden rounded-md border border-border-soft">
        <table className="w-full text-sm">
          <thead className="bg-panel2 text-micro uppercase tracking-wider text-ink-dim">
            <tr>
              <th className={cellule} />
              <th className={`${cellule} text-right font-semibold`}>{s.colonnes.base}</th>
              <th className={`${cellule} text-left font-semibold`}>{s.colonnes.equipement}</th>
              <th className={`${cellule} text-right font-semibold`}>{s.colonnes.total}</th>
            </tr>
          </thead>
          <tbody>
            {enPlus.map((stat) => (
              <tr key={stat} className="border-t border-border-soft" data-stat-fiche={stat}>
                <th scope="row" className={`${cellule} text-left text-xs font-normal text-ink-dim`}>{jeu.stats[stat]}</th>
                <td className={`${cellule} text-right font-mono text-xs tabular-nums text-ink-dim`}>{entier(base[stat], textes)}</td>
                <td className={cellule}>{champ(stat, s.equipementAria(jeu.stats[stat]))}</td>
                <td className={`${cellule} text-right font-mono font-semibold tabular-nums text-ink`} aria-label={s.totalAria(jeu.stats[stat])}>
                  {entier(base[stat] + valeurSaisie(fiche, base, stat), textes)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {enTotal.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {enTotal.map((stat) => (
            <div key={stat} className="flex items-center gap-2" data-stat-fiche={stat}>
              <span className="text-xs text-ink-dim">{jeu.stats[stat]}</span>
              {champ(stat, s.totalSaisiAria(jeu.stats[stat]), '%')}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Les sets des runes du monstre que le calcul lit : les sets d'aura, et les
// sets Shield du défenseur. Trois sets au plus, tous confondus.
function SetsPortes({ role, fiche, onFiche }: {
  role: RoleCalculateur;
  fiche: FicheCalculateur;
  onFiche: (fiche: FicheCalculateur) => void;
}) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const s = textes.calculateur.fiche.sets;
  const sets = setsDeLaFiche(role);
  return (
    <div className="flex flex-col gap-2" data-sets-fiche>
      <div className="flex items-center gap-1.5">
        <p className="label">{s.titre}</p>
        <HelpPopover title={s.titre}>
          {s.aide(SETS_MAX_PAR_MONSTRE)}
          {role === 'defenseur' && (
            <>
              <br />
              <br />
              {s.aideShield(nomSet(jeu, 'shield'), SHIELD_PCT_PV_BASE)}
            </>
          )}
        </HelpPopover>
        <span className="ml-auto font-mono text-micro tabular-nums text-ink-dim">
          {setsPortes(fiche.saisie)} / {SETS_MAX_PAR_MONSTRE}
        </span>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {sets.map((set) => (
          <div key={set} className="flex items-center gap-1.5" data-set-fiche={set}>
            <RuneIcon setKey={set} size={18} filter={runeSetIconFilter(false)} />
            <span className="text-xs text-ink">{nomSet(jeu, set)}</span>
            <NumberField
              value={set === 'shield' ? (fiche.saisie.setsShield ?? 0) : (fiche.saisie.setsAura?.[set] ?? 0)}
              onChange={(v) => onFiche(avecSets(fiche, set, v ?? 0))}
              min={0}
              max={setsMaxPour(fiche.saisie, set)}
              width="w-8"
              ariaLabel={s.nombre(nomSet(jeu, set))}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

// La propriété unique de la relique : son type, puis le pourcentage et la
// tranche écrits sur la pièce. La phrase du jeu se relit dessous, à place
// réservée : choisir un type ne pousse pas le reste de la fiche.
function ReliqueDeLaFiche({ role, fiche, onFiche }: {
  role: RoleCalculateur;
  fiche: FicheCalculateur;
  onFiche: (fiche: FicheCalculateur) => void;
}) {
  const r = useTraduction().calculateur.fiche.relique;
  const relique = fiche.saisie.relique;
  const types = typesDeReliqueProposes(role);
  return (
    <div className="flex flex-col gap-2" data-relique-fiche>
      <div className="flex items-center gap-1.5">
        <p className="label">{r.titre}</p>
        <HelpPopover title={r.titre}>{r.aide}</HelpPopover>
      </div>
      <Selecteur
        taille="sm"
        surface="panel2"
        aria-label={r.choix}
        value={relique ? String(relique.type) : ''}
        onChange={(e) => {
          const type = Number(e.target.value);
          onFiche(avecSaisie(fiche, { relique: e.target.value === '' ? undefined : reliqueChoisie(type, relique) }));
        }}
      >
        <option value="">{r.aucune}</option>
        {types.map((type) => (
          <option key={type} value={type}>
            {relicUniqueEffectLabel(type)}
          </option>
        ))}
        {/* Une propriété relue d'un état conservé et que ce rôle ne propose plus reste lisible. */}
        {relique && !types.includes(relique.type) && RELIC_UNIQUE[relique.type] && (
          <option value={relique.type}>{relicUniqueEffectLabel(relique.type)}</option>
        )}
      </Selecteur>
      {/* Les deux champs restent en place, éteints sans propriété unique. */}
      <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${relique ? '' : 'opacity-40'}`}>
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink-dim">{r.pourcent}</span>
          <NumberField
            value={relique?.percent ?? 0}
            onChange={(v) => relique && onFiche(avecSaisie(fiche, { relique: { ...relique, percent: v ?? 0 } }))}
            min={0}
            decimales={1}
            suffix="%"
            width="w-10"
            disabled={!relique}
            ariaLabel={r.pourcentAria}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink-dim">{r.tranche}</span>
          <NumberField
            value={relique?.tranche ?? 0}
            onChange={(v) => relique && onFiche(avecSaisie(fiche, { relique: { ...relique, tranche: Math.max(1, v ?? 1) } }))}
            min={1}
            step={100}
            width="w-16"
            disabled={!relique}
            ariaLabel={r.trancheAria}
          />
        </div>
      </div>
      <p className="min-h-8 text-xs leading-4 text-ink-dim" data-phrase-relique>
        {relique ? formatRelicUnique(relique) : r.sansEffet}
      </p>
    </div>
  );
}
