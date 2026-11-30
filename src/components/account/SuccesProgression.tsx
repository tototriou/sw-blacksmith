import { useId } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Crosshair, Gauge, Gem, HeartPulse, ShieldCheck, Sparkles, Swords, Trophy, Users, Wind, Zap } from 'lucide-react';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { formatNombre } from '../../i18n/format';
import { nomSet } from '../../i18n/jeu';
import type { Dictionnaire } from '../../i18n';
import { CleSucces, DefSucces, DomaineSucces, EtatSucces } from '../../lib/succesProgression';
import { ETOILE_ETEINTE, LISERE_JEU, RANG_META } from '../../lib/rangsArene';
import type { Rang } from '../../lib/progressionObjectifs';

// LES SUCCÈS, sous l'arbre de la vue Progression : une grille de badges par
// domaine (runes, artéfacts, monstres). Chaque badge porte sa médaille, au
// métal de son dernier palier — bronze, argent, or, les teintes des rangs
// Challenger, Combattant et Conquérant —, la qualité atteinte et sa jauge vers
// le palier suivant. Un état, pas un raccourci : rien ne se clique. Calcul :
// src/lib/succesProgression.ts.

const ICONES: Record<CleSucces, LucideIcon> = {
  set: Gem,
  scoreRune: Trophy,
  efficience: Gauge,
  vitesse: Zap,
  vitrine: Sparkles,
  scoreArtefact: Trophy,
  bouclier: ShieldCheck,
  infliges: Swords,
  coupCritique: Crosshair,
  soinsPrecision: HeartPulse,
  eclair: Wind,
  escouade: Users,
};

const metalDe = (atteints: number): Rang | null => (atteints === 0 ? null : (atteints as Rang));

function Medaille({ rang, icone: Icone }: { rang: Rang | null; icone: LucideIcon }) {
  const id = `succes-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [ombre, corps, reflet] = rang === null ? [ETOILE_ETEINTE.lisere, ETOILE_ETEINTE.fond, ETOILE_ETEINTE.fond] : RANG_META[rang].metal;
  return (
    <span className="relative grid h-11 w-11 flex-none place-items-center" aria-hidden>
      <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={reflet} />
            <stop offset="0.55" stopColor={corps} />
            <stop offset="1" stopColor={ombre} />
          </linearGradient>
        </defs>
        <circle cx={18} cy={18} r={16} fill={`url(#${id})`} stroke={LISERE_JEU} strokeWidth={1} />
        <circle cx={18} cy={18} r={12.5} fill="none" stroke={LISERE_JEU} strokeOpacity={0.35} strokeWidth={1} />
      </svg>
      <Icone
        size={18}
        strokeWidth={2.2}
        className={`relative ${rang === null ? 'text-ink-dimmer' : ''}`}
        style={rang === null ? undefined : { color: LISERE_JEU }}
      />
    </span>
  );
}

function Badge({ etat }: { etat: EtatSucces }) {
  const textes = useTraduction();
  const langue = useLangue();
  const ts = textes.objectifs.progression.succes;
  const { def, valeur, atteints, prochain } = etat;
  // Une efficience à un chiffre après la virgule ; un score, une VIT, une
  // secondaire d'artéfact en entier.
  const qualite = (v: number) =>
    def.unite === 'pourcent' ? ts.pourcent(formatNombre(v, langue, { maximumFractionDigits: def.cle === 'set' || def.cle === 'efficience' ? 1 : 0 })) : formatNombre(v, langue);
  const rang = metalDe(atteints);
  const cible = prochain ?? def.paliers[def.paliers.length - 1];
  const part = Math.min(1, cible > 0 ? valeur / cible : 1);
  const nom = nomSucces(textes, def);
  const paliers = def.paliers.map(qualite).join(' · ');
  const etatTexte = prochain === null ? ts.complet : ts.vers(qualite(valeur), qualite(prochain));
  return (
    <li
      className={`flex items-start gap-3 rounded-xl border border-border bg-panel px-3 py-2.5 ${atteints === 0 ? 'opacity-80' : ''}`}
      aria-label={ts.libelle(nom, atteints === 0 ? ts.aucun : ts.paliers[atteints - 1], etatTexte)}
      data-succes={def.id}
      data-paliers={atteints}
    >
      <Medaille rang={rang} icone={ICONES[def.cle]} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <b className="truncate text-sm text-ink">{nom}</b>
          <span className="flex flex-none gap-1" aria-hidden>
            {def.paliers.map((_, k) => (
              <span
                key={k}
                className="h-2 w-2 rounded-full border"
                style={
                  k < atteints
                    ? { background: RANG_META[(k + 1) as Rang].metal[1], borderColor: LISERE_JEU }
                    : { background: ETOILE_ETEINTE.fond, borderColor: ETOILE_ETEINTE.lisere, opacity: 0.5 }
                }
              />
            ))}
          </span>
        </div>
        <span className="text-xs leading-snug text-ink-dim">
          {def.cle === 'set' ? ts.descriptionSet(def.nombre, nomSet(textes.jeu, def.set!), paliers) : ts.descriptions[def.cle](paliers)}
        </span>
        <div className="flex items-center gap-2">
          <span className="block h-1.5 flex-1 overflow-hidden rounded-full bg-panel2" aria-hidden>
            <span
              className="block h-full rounded-full"
              style={{ width: `${part * 100}%`, background: rang === null ? 'rgb(var(--ink-dimmer))' : RANG_META[rang].ink }}
            />
          </span>
          <span className="flex-none font-mono text-xs text-ink-dim">{etatTexte}</span>
        </div>
      </div>
    </li>
  );
}

// Un succès de set porte le nom du set dans le jeu.
function nomSucces(t: Dictionnaire, def: DefSucces): string {
  return def.cle === 'set' ? nomSet(t.jeu, def.set!) : t.objectifs.progression.succes.noms[def.cle];
}

const DOMAINES: readonly DomaineSucces[] = ['runes', 'artefacts', 'monstres'];

export default function SuccesProgression({ succes }: { succes: readonly EtatSucces[] }) {
  const textes = useTraduction();
  const ts = textes.objectifs.progression.succes;
  const obtenus = succes.reduce((n, s) => n + s.atteints, 0);
  const total = succes.reduce((n, s) => n + s.def.paliers.length, 0);
  return (
    <section className="flex flex-col gap-3" aria-labelledby="progression-succes">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="progression-succes" className="font-display text-base tracking-wide text-ink">
          {ts.titre}
        </h2>
        <span className="text-xs text-ink-dim">{ts.sousTitre(obtenus, total)}</span>
      </div>
      {DOMAINES.map((d) => (
        <div key={d} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-ink-dim">{ts.domaines[d]}</h3>
          <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {succes
              .filter((s) => s.def.domaine === d)
              .map((s) => (
                <Badge key={s.def.id} etat={s} />
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
