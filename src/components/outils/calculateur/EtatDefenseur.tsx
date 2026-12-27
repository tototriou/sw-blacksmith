import { useMemo } from 'react';
import { Trash2 } from 'lucide-react';
import type { Monster } from '../../../types';
import type { CombatStatProfile, DamageSetup } from '../../../lib/damage';
import { RENVOI_REDUCTION_PCT, SHIELD_PCT_PV_BASE, bouclierDesSets, type IssueDuSort } from '../../../lib/calculateurDegats';
import {
  ALLIES_SHIELD_MAX,
  SETS_MAX_PAR_MONSTRE,
  alliesReducteurs,
  avecAllieReducteur,
  avecAllieShield,
  avecSetsDeLAllie,
  sansAllieShield,
  type CalculDeLEtat,
  type EtatCalculateur,
} from '../../../lib/calculateurFiche';
import {
  EFFET_RENVOI,
  entier,
  etatDeLAllie,
  etatDeLaHausse,
  etatDeLaProtection,
  etatDuPassif,
  phraseDeLaProtection,
  phraseDeLaRegle,
  phraseDeLEtat,
  phraseDeLEtatDeProtection,
  pourcent,
  type EtatSurLeSort,
} from '../../../lib/calculateurAffichage';
import type { DetailMonstre } from '../../../lib/monsterSkills';
import { renduStatsCombat } from '../../../lib/proseStatsCombat';
import { reductionPourSesAllies, reductionsDuMonstre, type VerrouDesPassifs } from '../../../lib/reductionsSubies';
import { monsterBaseStats } from '../../../lib/stats';
import { nomEffet, nomSet } from '../../../i18n/jeu';
import { useTraduction } from '../../../hooks/useLangue';
import { BoutonIcone, Interrupteur, Jeton, NumberField, Selecteur } from '../../../ui';
import HelpPopover from '../../HelpPopover';
import MonsterAvatar from '../../MonsterAvatar';
import MonsterPicker from '../../MonsterPicker';
import StatsCombatSaisie from '../StatsCombatSaisie';

interface Props {
  etat: EtatCalculateur;
  setEtat: (maj: (etat: EtatCalculateur) => EtatCalculateur) => void;
  // La fiche de compétences du défenseur ; `null` : elle se charge (`chargement`), ou il n'en a pas.
  detail: DetailMonstre | null;
  chargement: boolean;
  // Ses hausses de stats de passif (`modificateursDuMonstre`), avec leur réglage dans `reglageDefenseur`.
  combatStats: CombatStatProfile[];
  monstres: Monster[];
  monstreParId: ReadonlyMap<string, Monster>;
  // Le calcul en cours : il dit lequel de ses passifs compte pour ce sort.
  calcul: CalculDeLEtat;
}

const AUCUNE_CLE: ReadonlySet<number> = new Set();
const AUCUN_SORT: readonly IssueDuSort[] = [];

// L'état du défenseur au moment du sort : ses PV restants, les boucliers posés
// sur lui, ses réductions de dégâts et les stats que ses passifs lui donnent
// (docs/02-app/calculateur-degats/feat-ecran.md).
export default function EtatDefenseur({ etat, setEtat, detail, chargement, combatStats, monstres, monstreParId, calcul }: Props) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const d = textes.calculateur.defenseur;
  const shield = nomSet(jeu, 'shield');
  const reductions = useMemo(() => reductionsDuMonstre(detail), [detail]);
  const rendu = useMemo(() => renduStatsCombat(combatStats, new Set()), [combatStats]);
  const allies = useMemo(
    () => alliesReducteurs(monstres).sort((a, b) => a.name.localeCompare(b.name, textes.codeLangue)),
    [monstres, textes.codeLangue]
  );
  // Un allié gardé que le bestiaire ne propose plus se lit « Aucun ».
  const allie = allies.find((m) => String(m.id) === etat.allieReducteur) ?? null;
  const reductionDeLAllie = reductionPourSesAllies(allie?.com2usId ?? null);
  // Les sorts qui disent ce que devient un passif : le coup normal, et le critique quand il existe.
  const sorts = useMemo(
    () => (calcul.pret ? [calcul.affrontement.normal, ...(calcul.critPossible ? [calcul.affrontement.critique] : [])] : AUCUN_SORT),
    [calcul]
  );
  // Ce qui verrouille ses passifs : le calcul le dit (l'attaque prime sur l'interrupteur) ; sans calcul, l'interrupteur.
  const verrou: VerrouDesPassifs | null = calcul.pret ? calcul.verrouDesPassifs : etat.passifDesactive ? 'ecran' : null;
  const icone = (skillCom2usId: number) => {
    const url = detail?.competences.find((c) => c.com2usId === skillCom2usId)?.icone;
    return url ? <img src={url} alt="" className="h-4 w-4 rounded" loading="lazy" /> : undefined;
  };
  const majReglage = (patch: Partial<DamageSetup>) => setEtat((e) => ({ ...e, reglageDefenseur: { ...e.reglageDefenseur, ...patch } }));
  const complet = etat.alliesShield.length >= ALLIES_SHIELD_MAX;

  return (
    <div className="flex flex-col gap-4" data-etat-defenseur>
      <div className="flex flex-col gap-2">
        <p className="label">{d.titre}</p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-ink-dim">{d.pvRestants}</span>
            <NumberField
              value={etat.pvRestantsPct}
              onChange={(v) => setEtat((e) => ({ ...e, pvRestantsPct: Math.min(100, Math.max(0, v ?? 0)) }))}
              min={0}
              max={100}
              step={5}
              suffix="%"
              width="w-10"
              ariaLabel={d.pvRestantsAria}
            />
          </div>
          <Interrupteur
            actif={etat.passifDesactive}
            onChange={(passifDesactive) => setEtat((e) => ({ ...e, passifDesactive }))}
            libelle={<span className="text-xs text-ink">{d.passifsVerrouilles(nomEffet(jeu, 'Oblivion'))}</span>}
            title={d.passifsVerrouillesAide}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2" data-boucliers>
        <div className="flex items-center gap-1.5">
          <p className="label">{d.boucliers.titre}</p>
          <HelpPopover title={d.boucliers.titre}>{d.boucliers.aide(shield, SHIELD_PCT_PV_BASE)}</HelpPopover>
        </div>
        <p className="text-xs text-ink-dim">{d.boucliers.allies(shield)}</p>
        {/* La recherche reste en tête : les alliés s'ajoutent sous elle. */}
        <MonsterPicker
          monsters={monstres}
          onPick={(id) => setEtat((e) => avecAllieShield(e, id))}
          placeholder={d.boucliers.chercher}
          ariaLabel={d.boucliers.chercher}
        />
        <p className={`text-xs text-warn ${complet ? '' : 'invisible'}`} aria-hidden={!complet}>{d.boucliers.plein(ALLIES_SHIELD_MAX)}</p>
        {etat.alliesShield.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {etat.alliesShield.map((allie, rang) => {
              const monstre = monstreParId.get(allie.monstreId) ?? null;
              const nom = monstre?.name ?? allie.monstreId;
              const apport = monstre ? bouclierDesSets([{ pvBase: monsterBaseStats(monstre).hp, sets: allie.sets }]) : 0;
              return (
                // Le rang entre dans la clé : la même espèce peut figurer deux fois.
                <li key={`${allie.monstreId}-${rang}`} className="flex items-center gap-2" data-allie-shield>
                  <MonsterAvatar monster={monstre} fallback={nom} size={26} />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{nom}</span>
                  <NumberField
                    value={allie.sets}
                    onChange={(v) => setEtat((e) => avecSetsDeLAllie(e, rang, v ?? 1))}
                    min={1}
                    max={SETS_MAX_PAR_MONSTRE}
                    width="w-8"
                    ariaLabel={d.boucliers.setsAria(shield, nom)}
                  />
                  <span className="w-16 flex-none text-right font-mono text-xs tabular-nums text-good">
                    {d.boucliers.apport(entier(apport, textes))}
                  </span>
                  <BoutonIcone
                    icone={<Trash2 size={14} />}
                    libelle={d.boucliers.retirer(nom)}
                    onClick={() => setEtat((e) => sansAllieShield(e, rang))}
                  />
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink-dim">{d.boucliers.enPlus}</span>
          <NumberField
            value={etat.bouclierEnPlus}
            onChange={(v) => setEtat((e) => ({ ...e, bouclierEnPlus: Math.max(0, v ?? 0) }))}
            min={0}
            step={1000}
            width="w-20"
            ariaLabel={d.boucliers.enPlusAria}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2" data-reductions>
        <div className="flex items-center gap-1.5">
          <p className="label">{d.reductions.titre}</p>
          <HelpPopover title={d.reductions.titre}>{d.reductions.aide}</HelpPopover>
        </div>
        {chargement ? (
          <p className="text-xs text-ink-dim">{textes.calculateur.resultat.manque.chargement}</p>
        ) : detail === null ? (
          // Sans fiche, « aucun passif » serait une affirmation que rien ne fonde.
          <p className="text-xs text-warn" data-fiche-absente>{d.reductions.ficheAbsente}</p>
        ) : reductions.passifs.length === 0 && reductions.protections.length === 0 && reductions.hausses.length === 0 && reductions.horsCalcul.length === 0 ? (
          <p className="text-xs text-ink-dim">{d.reductions.aucune}</p>
        ) : (
          <ul className="flex flex-col gap-1.5 text-xs text-ink-dim">
            {reductions.passifs.map((passif) => {
              const surLeSort = etatDuPassif(passif, sorts, verrou);
              return (
                <li key={passif.skillCom2usId} className="flex flex-wrap items-center gap-x-2 gap-y-1" data-passif-reduction={passif.skillCom2usId}>
                  <Jeton icone={icone(passif.skillCom2usId)} libelle={passif.nom} />
                  <span>{phraseDeLaRegle(passif.regle, textes)}</span>
                  {calcul.pret && <EtatSurCeSort etat={surLeSort.etat} phrase={phraseDeLEtat(surLeSort, textes)} />}
                </li>
              );
            })}
            {reductions.protections.map((passif) => {
              const surLeSort = etatDeLaProtection(passif, sorts, {
                verrou,
                critPossible: calcul.pret && calcul.critPossible,
                critiqueInterditPar: calcul.pret ? calcul.critiqueInterdit?.skillCom2usId : null,
              });
              return (
                <li key={`protection-${passif.skillCom2usId}`} className="flex flex-wrap items-center gap-x-2 gap-y-1" data-passif-protection={passif.skillCom2usId}>
                  <Jeton icone={icone(passif.skillCom2usId)} libelle={passif.nom} />
                  <span>{phraseDeLaProtection(passif.protection, textes)}</span>
                  {calcul.pret && <EtatSurCeSort etat={surLeSort} phrase={phraseDeLEtatDeProtection(surLeSort, passif, textes)} />}
                </li>
              );
            })}
            {reductions.hausses.map((h) => {
              const surLeSort = etatDeLaHausse(verrou);
              const pct = pourcent(h.pct, textes);
              return (
                <li key={`hausse-${h.skillCom2usId}`} className="flex flex-wrap items-center gap-x-2 gap-y-1" data-hausse-subie={h.skillCom2usId}>
                  <Jeton icone={icone(h.skillCom2usId)} libelle={h.nom} />
                  <span>{d.reductions.hausse(pct)}</span>
                  {calcul.pret && (
                    <EtatSurCeSort etat={surLeSort} phrase={surLeSort === 'compte' ? d.reductions.etats.hausse(pct) : d.reductions.etats[surLeSort]} />
                  )}
                </li>
              );
            })}
            {reductions.horsCalcul.map((r) => (
              <li key={`hors-${r.skillCom2usId}`} className="flex flex-wrap items-center gap-x-2 gap-y-1" data-reduction-hors-calcul={r.skillCom2usId}>
                <Jeton icone={icone(r.skillCom2usId)} libelle={r.nom} />
                <span>
                  <b className="font-semibold text-warn">{d.reductions.etats.horsCalcul}</b> : {d.reductions.raisons[r.raison]}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-1" data-allie-reducteur>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-dim">{d.reductions.allie}</span>
            <Selecteur
              taille="sm"
              pleineLargeur={false}
              value={allie ? String(allie.id) : ''}
              onChange={(e) => setEtat((s) => avecAllieReducteur(s, e.target.value === '' ? null : e.target.value))}
              aria-label={d.reductions.allieAria}
            >
              <option value="">{d.reductions.allieAucun}</option>
              {allies.map((m) => (
                <option key={m.id} value={String(m.id)}>{m.name}</option>
              ))}
            </Selecteur>
          </div>
          {/* La ligne garde sa place : choisir un allié ne pousse rien. */}
          <p className="flex min-h-4 flex-wrap items-center gap-x-2 text-xs leading-4 text-ink-dim" data-regle-de-l-allie>
            {reductionDeLAllie && (
              <>
                <span>{phraseDeLaRegle(reductionDeLAllie.regle, textes)}</span>
                {calcul.pret && <EtatSurCeSort etat={etatDeLAllie(sorts, verrou).etat} phrase={phraseDeLEtat(etatDeLAllie(sorts, verrou), textes)} />}
              </>
            )}
          </p>
        </div>
        <Interrupteur
          actif={etat.renvoiDeDegats}
          onChange={(renvoiDeDegats) => setEtat((e) => ({ ...e, renvoiDeDegats }))}
          libelle={<span className="text-xs text-ink">{d.renvoi(nomEffet(jeu, EFFET_RENVOI), RENVOI_REDUCTION_PCT)}</span>}
          title={d.renvoiAide(RENVOI_REDUCTION_PCT)}
        />
      </div>

      <StatsCombatSaisie combatStats={combatStats} rendu={rendu} clesToggleDejaAffichees={AUCUNE_CLE} setup={etat.reglageDefenseur} maj={majReglage} />
    </div>
  );
}

// Ce que devient un passif sur ce sort : le texte porte le sens, la teinte le souligne.
function EtatSurCeSort({ etat, phrase }: { etat: EtatSurLeSort; phrase: string }) {
  return <b className={`font-semibold ${etat === 'compte' ? 'text-good' : 'text-ink-dimmer'}`} data-etat-passif={etat}>{phrase}</b>;
}
