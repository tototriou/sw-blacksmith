import type { ReactNode } from 'react';
import {
  autresBuffsPropresDepuisTotal,
  resolvedBuffsPropresCount,
  type CombatStatProfile,
  type DamageSetup,
} from '../../lib/damage';
import type { RenduReglageCombat } from '../../lib/proseStatsCombat';
import Interrupteur from '../../ui/Interrupteur';
import Jeton from '../../ui/Jeton';
import NumberField from '../../ui/NumberField';
import { useTraduction } from '../../hooks/useLangue';
import { phraseDegats } from '../../i18n/phrasesDegats';

// « Stats acquises en combat » : les hausses de stats que les passifs d'un
// monstre lui donnent pendant le combat, avec le réglage de chacune (compteur
// de cumuls, interrupteur d'état, malus inversés).
//
// ⚠️ **Un seul rendu pour les deux côtés d'un combat.** La carte « Dégâts
// réels » le montre pour le monstre qui frappe (DamageSetupCard.tsx), le
// Calculateur de dégâts aussi pour celui qui reçoit : ses PV et sa DEF de
// combat lisent les mêmes passifs par les mêmes réglages de `DamageSetup`.
//
// La prose d'un passif ne passe que par `rendu` (`renduStatsCombat`,
// proseStatsCombat.ts) : une fois par passif, jamais quand un autre bloc de la
// carte la rend déjà.
export default function StatsCombatSaisie({
  combatStats,
  rendu,
  clesToggleDejaAffichees,
  setup,
  maj,
}: {
  combatStats: CombatStatProfile[];
  /** Un rendu par profil, dans le même ordre : `renduStatsCombat(combatStats, …)`. */
  rendu: RenduReglageCombat[];
  /** Les interrupteurs d'état qu'un autre bloc affiche déjà : le profil dit alors qui le pilote. */
  clesToggleDejaAffichees: ReadonlySet<number>;
  setup: DamageSetup;
  maj: (patch: Partial<DamageSetup>) => void;
}) {
  const textes = useTraduction();
  const d = textes.degats;
  // Une phrase curée de damage.ts, dans la langue de l'écran.
  const ph = (fr: string) => phraseDegats(fr, textes.codeLangue);
  const majBuffsPropres = (skillCom2usId: number, total: number) => {
    const autres = autresBuffsPropresDepuisTotal(total, setup);
    maj({ buffsPropresCount: { ...(setup.buffsPropresCount ?? {}), [skillCom2usId]: autres } });
  };

  if (combatStats.length === 0) return null;
  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5">
        <p className="label">{d.statsCombat.titre}</p>
      </div>
      <div className="space-y-2">
        {combatStats.map((profile, index) => {
          const key = `${profile.skillCom2usId}-${profile.source}-${index}`;
          const icone = profile.icone ? (
            <img src={profile.icone} alt="" className="h-4 w-4 rounded" loading="lazy" />
          ) : undefined;
          const nom = profile.nom.replace(/\s*\(Passive\)\s*$/i, '');
          // ⚠️ **La prose du jeu, une fois par passif** :
          // sous ce qui NOMME le passif, avant son réglage — jamais répétée
          // pour le second compteur d'Elsharion ou de Crane, jamais quand un
          // bloc des passifs offensifs la rend déjà (`renduStatsCombat`).
          const { ouvre, prose } = rendu[index];
          // Un compteur ou un interrupteur d'état ne nomme pas son passif :
          // l'icône et le nom se posent au-dessus du réglage qui l'ouvre
          // (patron des passifs offensifs).
          const nomDuPassif = ouvre ? <Jeton icone={icone} libelle={nom} /> : null;
          let nomme: ReactNode;
          let reglage: ReactNode = null;
          if (profile.source === 'debuffsInverses') {
            nomme = <Jeton icone={icone} libelle={nom} detail={ph(profile.label)} />;
            reglage = (
              <div className="mt-1.5 flex flex-wrap gap-2">
                <Interrupteur actif={setup.atkDebuff ?? false} onChange={(v) => maj({ atkDebuff: v })} libelle={d.statsCombat.malusAtq} />
                <Interrupteur actif={setup.defDebuff ?? false} onChange={(v) => maj({ defDebuff: v })} libelle={d.statsCombat.malusDef} />
                <Interrupteur actif={setup.spdDebuff ?? false} onChange={(v) => maj({ spdDebuff: v })} libelle={d.statsCombat.malusVit} />
              </div>
            );
          } else if (profile.source === 'toujours') {
            nomme = <Jeton icone={icone} libelle={nom} detail={d.statsCombat.toujoursActif(ph(profile.label))} />;
          } else if (profile.source === 'toggle') {
            if (profile.togglePartageCondition && clesToggleDejaAffichees.has(profile.skillCom2usId)) {
              nomme = <Jeton icone={icone} libelle={nom} detail={d.statsCombat.pilote(ph(profile.label))} />;
            } else {
              nomme = nomDuPassif;
              reglage = (
                <div className={nomDuPassif ? 'mt-1' : undefined}>
                  <PassifInterrupteur
                    actif={setup.statsCombatActives?.[profile.skillCom2usId] ?? false}
                    onChange={(v) => maj({ statsCombatActives: { ...(setup.statsCombatActives ?? {}), [profile.skillCom2usId]: v } })}
                    icone={nomDuPassif ? undefined : icone}
                    libelle={ph(profile.label)}
                    title={`${ph(profile.label)}${d.etat(!!setup.statsCombatActives?.[profile.skillCom2usId])}`}
                  />
                </div>
              );
            }
          } else {
            const record = profile.source === 'buffsPropres'
              ? setup.buffsPropresCount
              : profile.source === 'buffsAllies'
                ? setup.buffsAlliesCount
                : profile.source === 'debuffsPropres'
                  ? setup.effetsPropresCount
                  : setup.stackPersonnalise;
            const patcher = (value: number) => {
              if (profile.source === 'buffsPropres') {
                majBuffsPropres(profile.skillCom2usId, value);
              } else if (profile.source === 'buffsAllies') {
                maj({ buffsAlliesCount: { ...(setup.buffsAlliesCount ?? {}), [profile.skillCom2usId]: value } });
              } else if (profile.source === 'debuffsPropres') {
                maj({ effetsPropresCount: { ...(setup.effetsPropresCount ?? {}), [profile.skillCom2usId]: value } });
              } else {
                maj({ stackPersonnalise: { ...(setup.stackPersonnalise ?? {}), [profile.skillCom2usId]: value } });
              }
            };
            nomme = nomDuPassif;
            reglage = (
              <label className={`${nomDuPassif ? 'mt-1 ' : ''}flex flex-wrap items-center gap-2`}>
                <span className="text-xs text-ink-dim">{ph(profile.label)}</span>
                <NumberField
                  value={profile.source === 'buffsPropres'
                    ? Math.min(profile.max ?? 10, resolvedBuffsPropresCount(profile.skillCom2usId, setup))
                    : record?.[profile.skillCom2usId] ?? 0}
                  onChange={(v) => patcher(v ?? 0)}
                  min={0}
                  max={profile.source === 'buffsPropres' ? Math.min(10, profile.max ?? 10) : profile.max}
                  step={1}
                  boxWidth="w-24"
                  ariaLabel={ph(profile.label)}
                />
              </label>
            );
          }
          return (
            <div key={key}>
              {nomme}
              {prose && <p className="mt-1 text-xs leading-snug text-ink-dim">{prose}</p>}
              {reglage}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Le bouton d'un passif `bonus`/`conditionnel` (Dominic, Ezio, Evan…) ou
// d'un modificateur conditionnel sans formule propre (Jin Kazama, Cyborg,
// Astar, Jean…) — un INTERRUPTEUR (`Interrupteur`, même composant que
// « Stats de base exclues », Critères de recherche), pas une `Pastille`.
//
// ⚠️ **Signalé par l'utilisateur : cliquer sur la DESCRIPTION du passif ne
// faisait rien** — la `Pastille` précédente (une pilule cliquable) portait
// l'icône ET le libellé comme SEULE cible de clic, sans lien visuel évident
// avec le paragraphe de condition juste en dessous. `Interrupteur` porte sa
// propre glissière (état visible sans avoir à cliquer pour le découvrir,
// `role="switch"`/`aria-checked`) — plus proche, dans l'esprit du composant
// lui-même (voir Interrupteur.tsx), d'un réglage SEUL avec une phrase à
// côté que d'une rangée de pastilles de filtre.
export function PassifInterrupteur({
  icone,
  libelle,
  actif,
  onChange,
  title,
}: {
  icone: ReactNode;
  libelle: string;
  actif: boolean;
  onChange: (actif: boolean) => void;
  title?: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      {icone}
      <Interrupteur actif={actif} onChange={onChange} libelle={libelle} title={title} aria-label={libelle} />
    </div>
  );
}
