// Siège › Statistiques, l'onglet « CARTE » : un siège revu ou suivi sur sa carte
// (src/lib/siegeEnDirect.ts — docs/02-app/siege/statistiques-carte.md) :
// le tableau des scores, la frise du temps, la carte et son journal, toutes les
// défenses, le récapitulatif des joueurs.
//
// ⚠️ **Rien de calculé ici.** L'heure montrée est celle de la frise ; au bout, elle
// suit le siège en cours. La lecture la fait avancer : la page montre alors ce
// qu'elle montrait en direct.
// ⚠️ **La lecture ne recalcule la carte qu'à un changement** (`dernierChangement`) :
// entre deux, seuls les scores et les minuteries avancent.
// ⚠️ **Toucher une tour ne déplace rien** : ses défenses s'ouvrent en fenêtre.

import { memo, useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Castle } from 'lucide-react';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { formatDateHeure, formatNombre } from '../../i18n/format';
import {
  attaquesRestantes,
  avancerLecture,
  baseDeLEvenement,
  bilansDesGuildes,
  cleDeLEvenement,
  combatsEnCours,
  defensesMarquees,
  dernierChangement,
  enPause,
  etatA,
  heuresDesChangements,
  recapDesJoueurs,
  reculer,
  territoiresEnDirect,
  type BilanGuilde,
  type DefenseDirecte,
  type EvenementDuSiege,
  type LigneRecap,
  type TerritoireEnDirect,
  type TourEnDirect,
  type Vitesse,
} from '../../lib/siegeEnDirect';
import type { EtatDirect } from '../../lib/siegeDirect';
import type { SiegeMontrable } from '../../lib/siegeReconstitue';
import { carteDuSiege, guildeDe, maPosition, nomDuJoueur, siegeFini, type InfoGuilde, type SiegeReleve } from '../../lib/siegeStatistiques';
import { Segmented, Tableau, ZoneCliquable, type ColonneTableau } from '../../ui';
import { Modale } from '../../ui/Dialogs';
import SiegeCarte, { LARGEUR_DE_LA_CARTE } from './SiegeCarte';
import SiegeFrise from './SiegeFrise';
import { FOND_GUILDE, TEXTE_GUILDE } from './SiegeGraphes';
import SiegeJournal from './SiegeJournal';
import { Bloc, Equipe, type ParCom2us } from './SiegeStatsElements';
import { NomJoueur, Tour } from './SiegeTour';

const SANS_REPLI: Map<number, InfoGuilde> = new Map();

export type OngletCarte = 'carte' | 'defenses' | 'recap';

interface Props {
  siege: SiegeMontrable;
  maGuilde: number;
  parCom2us: ParCom2us;
  // Seulement le point de départ : l'horloge avance ensuite toute seule.
  maintenant: number;
  onJoueur: (id: number) => void;
  // Les tests de rendu ouvrent chaque onglet.
  ongletDepart?: OngletCarte;
  tempsDepart?: number | null;
  evenementDepart?: EvenementDuSiege | null;
}

export default function SiegeEnDirect({ siege, maGuilde, parCom2us, maintenant: depart, onJoueur, ongletDepart = 'carte', tempsDepart = null, evenementDepart = null }: Props) {
  const textes = useTraduction();
  const langue = useLangue();
  const s = textes.siegeStats;
  const d = s.direct;
  const [onglet, setOnglet] = useState<OngletCarte>(ongletDepart);
  const [panneau, setPanneau] = useState<'journal' | 'defenses'>('journal');
  // L'heure choisie sur la frise ; `null` : le bout.
  const [choisi, setChoisi] = useState<number | null>(tempsDepart);
  const [horloge, setHorloge] = useState(depart);
  const fini = siegeFini(siege, horloge);
  // Les minuteries avancent à la seconde, siège en cours et frise au bout seulement.
  const tourne = !fini && choisi === null;
  useEffect(() => {
    if (!tourne) return;
    const avancer = () => setHorloge(Date.now() / 1000);
    avancer();
    const id = setInterval(avancer, 1000);
    return () => clearInterval(id);
  }, [tourne]);

  const premiere = siege.historique.tours[0]?.etats[0]?.t ?? siege.direct.t;
  const debut = siege.debut ?? premiere;
  const bout = Math.max(debut + 1, fini && siege.fin !== null ? siege.fin : horloge);
  const temps = choisi === null ? bout : Math.min(choisi, bout);
  const auBout = choisi === null;
  const direct = auBout && !fini;
  const heures = useMemo(() => heuresDesChangements(siege), [siege]);
  // Au bout, l'état ne change pas avec l'horloge : celui de la dernière carte.
  const cle = auBout ? null : dernierChangement(heures, temps);
  const etat = useMemo(() => (cle === null ? etatA(siege, Infinity) : etatA(siege, cle)), [siege, cle]);
  const territoires = useMemo(() => territoiresEnDirect(siege, etat), [siege, etat]);
  // L'heure d'une défense se dit à la minute près.
  const tempsDefenses = direct ? siege.direct.t : Math.floor(temps / 60) * 60;

  const [lecture, setLecture] = useState(false);
  const [vitesse, setVitesse] = useState<Vitesse>(120);
  const pauseDuSiege = siege.direct.pause;
  useEffect(() => {
    if (!lecture) return;
    let avant = performance.now();
    // Au plus deux secondes d'un coup : une fenêtre endormie ne saute pas le siège.
    const id = setInterval(
      () => {
        const ici = performance.now();
        const secondes = Math.min(2, (ici - avant) / 1000);
        avant = ici;
        setChoisi((t) => (t === null ? t : avancerLecture(t, secondes, vitesse, pauseDuSiege)));
      },
      vitesse === 1 ? 1000 : 200
    );
    return () => clearInterval(id);
  }, [lecture, vitesse, pauseDuSiege]);
  // Arrivée au bout : la lecture s'arrête, la carte suit le siège.
  useEffect(() => {
    if (choisi !== null && choisi >= bout) setChoisi(null);
    if (choisi === null) setLecture(false);
  }, [choisi, bout]);
  // L'évènement du journal dont la carte montre la tour, jusqu'à ce qu'on bouge la frise,
  // qu'on rejoue ou qu'on le retouche.
  const [montre, setMontre] = useState<EvenementDuSiege | null>(evenementDepart);
  const cleMontre = montre && cleDeLEvenement(montre);
  const choisirEvenement = useCallback((e: EvenementDuSiege) => {
    setChoisi(e.t);
    setMontre((avant) => (avant && cleDeLEvenement(avant) === cleDeLEvenement(e) ? null : e));
  }, []);
  const deplacer = (t: number | null) => {
    setMontre(null);
    setChoisi(t);
  };
  // On recule pour REGARDER : la lecture s'arrête, et la tour en avant le reste.
  const reculerUnPeu = () => {
    setLecture(false);
    setChoisi(reculer(temps, debut));
  };
  const basculerLecture = () => {
    if (!lecture) setMontre(null);
    if (!lecture && choisi === null) setChoisi(debut);
    setLecture(!lecture);
  };

  const bilans = useMemo(() => bilansDesGuildes(siege, etat, temps).sort((a, b) => (b.carte?.score ?? 0) - (a.carte?.score ?? 0)), [siege, etat, temps]);
  const carte = carteDuSiege(siege);

  const [ouverte, setOuverte] = useState<number | null>(null);
  const tourOuverte = ouverte === null ? null : (territoires.flatMap((t) => t.tours).find((t) => t.base === ouverte) ?? null);

  const jour = new Date(horloge * 1000).toDateString();
  const heure = useCallback(
    (t: number) => formatDateHeure(t * 1000, langue, { ...(new Date(t * 1000).toDateString() === jour ? {} : { weekday: 'short', day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' }),
    [langue, jour]
  );
  const duree = useCallback(
    (secondes: number) => {
      const minutes = Math.max(1, Math.ceil(secondes / 60));
      return d.duree(Math.floor(minutes / 60), minutes % 60);
    },
    [d]
  );
  const guilde = useCallback((id: number) => guildeDe(siege, id, SANS_REPLI), [siege]);
  const nom = useCallback((id: number | null) => (id === null ? null : nomDuJoueur(siege, id)) || s.joueurInconnu, [siege, s]);
  const nomDeTour = useNomDeTour(siege);
  const etatDeTour = useEtatDeTour(siege);

  const pause = etat.pause;
  const { reconstitution } = siege;
  const avis = [
    reconstitution === null || reconstitution.sansCarte ? null : reconstitution.entiere ? d.reconstitue : d.reconstitueEnPartie,
    reconstitution && !reconstitution.sansCarte && reconstitution.sansTour > 0 ? d.sansTour(reconstitution.sansTour) : null,
    fini || reconstitution?.entiere ? null : d.derniereCarte(heure(siege.direct.t)),
    fini || siege.fin === null ? null : d.finPrevue(heure(siege.fin), duree(siege.fin - horloge)),
    fini || !pause ? null : enPause(siege.direct, horloge) ? d.enPause(heure(pause.fin)) : pause.debut > horloge ? d.pause(heure(pause.debut), heure(pause.fin)) : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex flex-col gap-4">
      <Scores bilans={bilans} guilde={guilde} scoreMax={etat.scoreMax} />
      {avis && <p className="text-center text-xs text-ink-dim">{avis}</p>}

      <div className="flex">
        <Segmented<OngletCarte>
          size="md"
          value={onglet}
          onChange={setOnglet}
          options={[
            { key: 'carte', label: d.onglets.carte },
            { key: 'defenses', label: d.onglets.defenses },
            { key: 'recap', label: d.onglets.recap },
          ]}
        />
      </div>

      {onglet !== 'recap' && (
        <SiegeFrise
          debut={debut}
          fin={bout}
          temps={temps}
          heure={direct ? d.enDirect(heure(temps)) : heure(temps)}
          auBout={auBout}
          enCours={!fini}
          prises={siege.historique.prises}
          guilde={guilde}
          lecture={lecture}
          vitesse={vitesse}
          onLecture={basculerLecture}
          onReculer={reculerUnPeu}
          onVitesse={setVitesse}
          onTemps={deplacer}
        />
      )}

      {onglet === 'carte' && (
        <>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,var(--largeur-carte))_minmax(22rem,1fr)]" style={LARGEUR_DE_LA_CARTE}>
            <section className="mx-auto w-full min-w-0 overflow-hidden lg:max-w-[var(--largeur-carte)] rounded-xl border border-border bg-panel">
              <h2 className="sr-only">{d.carte}</h2>
              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-b border-border px-3 py-2 text-sm tabular-nums">
                {bilans.map((b) => (
                  <Resume key={b.guilde} bilan={b} info={guilde(b.guilde)} />
                ))}
              </div>
              {carte === null || reconstitution?.sansCarte ? (
                <p className="px-4 py-3 text-sm text-ink-dim">{carte === null ? d.carteInconnue : d.sansCarte}</p>
              ) : (
                <SiegeCarte
                  siege={siege}
                  carte={carte}
                  territoires={territoires}
                  maintenant={temps}
                  minuterie={minuterie}
                  libelle={(tour) => `${nomDeTour(tour)}\n${etatDeTour(tour, temps, duree)}`}
                  visee={montre && baseDeLEvenement(montre)}
                  onOuvrir={setOuverte}
                />
              )}
            </section>
            <aside className="relative min-w-0">
              <div className="flex h-[32rem] flex-col overflow-hidden rounded-xl border border-border bg-panel xl:absolute xl:inset-0 xl:h-auto">
                <div className="border-b border-border px-3 py-2">
                  <Segmented<'journal' | 'defenses'>
                    size="lg"
                    value={panneau}
                    onChange={setPanneau}
                    options={[
                      { key: 'journal', label: d.journal },
                      { key: 'defenses', label: d.defenses },
                    ]}
                  />
                </div>
                {panneau === 'journal' ? (
                  <SiegeJournal siege={siege} debut={debut} jusqua={cle} choisi={cleMontre} onEvenement={choisirEvenement} />
                ) : (
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    <DefensesParTour siege={siege} territoires={territoires} parCom2us={parCom2us} nom={nom} heure={heure} duree={duree} temps={tempsDefenses} compact />
                  </div>
                )}
              </div>
            </aside>
          </div>
          <p className="-mt-2 text-xs text-ink-dim">{d.carteAide}</p>
          <Maintenant siege={siege} etat={etat} passe={cle} temps={tempsDefenses} maGuilde={maGuilde} territoires={territoires} parCom2us={parCom2us} nom={nom} duree={duree} onJoueur={onJoueur} />
        </>
      )}

      {onglet === 'defenses' && (
        <DefensesParTour siege={siege} territoires={territoires} parCom2us={parCom2us} nom={nom} heure={heure} duree={duree} temps={tempsDefenses} />
      )}

      {onglet === 'recap' && <Recap siege={siege} guilde={guilde} maGuilde={maGuilde} onJoueur={onJoueur} />}

      {tourOuverte && (
        <FenetreTour titre={nomDeTour(tourOuverte)} sousTitre={etatDeTour(tourOuverte, temps, duree)} onClose={() => setOuverte(null)}>
          <DefensesDeLaTour tour={tourOuverte} siege={siege} parCom2us={parCom2us} maintenant={temps} heure={heure} duree={duree} nom={nom} />
        </FenetreTour>
      )}
    </div>
  );
}

// « 23:53 », « 1:02:10 » : le temps avant qu'une tour s'ouvre.
function minuterie(secondes: number): string {
  const s = Math.max(0, Math.ceil(secondes));
  const deux = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${deux(Math.floor(s / 60) % 60)}:${deux(s % 60)}` : `${Math.floor(s / 60)}:${deux(s % 60)}`;
}

// ── Les scores ──────────────────────────────────────────────────────────

// Une colonne par guilde, de la première à la dernière : son score en grand, ses
// tours, ses points par minute, ses attaques.
function Scores({ bilans, guilde, scoreMax }: { bilans: BilanGuilde[]; guilde: (id: number) => InfoGuilde | null; scoreMax: number | null }) {
  const textes = useTraduction();
  const langue = useLangue();
  const s = textes.siegeStats;
  const d = s.direct;
  const nombre = (n: number) => formatNombre(Math.floor(n), langue);
  return (
    <section className="rounded-xl border border-border bg-panel">
      <h2 className="sr-only">{d.scores}</h2>
      <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
        {bilans.map((b) => {
          const info = guilde(b.guilde);
          const texte = info ? TEXTE_GUILDE[info.couleur] : 'text-ink';
          const fond = info ? FOND_GUILDE[info.couleur] : 'bg-border';
          const connus = b.victoires + b.defaites;
          return (
            <li key={b.guilde} className="flex min-w-0 flex-col items-center gap-2 px-5 py-4">
              <span className="max-w-full text-center">
                <span className={`block truncate text-base font-semibold ${texte}`}>{info?.nom ?? s.guildeInconnue}</span>
                {b.carte && <span className="block font-display text-3xl tabular-nums text-ink">{nombre(b.carte.score)}</span>}
                {info?.mienne && <span className="sr-only">{s.maGuilde}</span>}
              </span>
              {b.carte && scoreMax !== null && (
                <span className="block h-1.5 w-full max-w-64 rounded-full bg-border-soft" title={`${nombre(b.carte.score)} / ${nombre(scoreMax)}`}>
                  <span className={`block h-full rounded-full ${fond}`} style={{ width: `${Math.min(100, (100 * b.carte.score) / scoreMax)}%` }} />
                </span>
              )}
              {b.carte && (
                <span className="flex flex-wrap items-baseline justify-center gap-x-2 text-sm text-ink-dim">
                  <Castle size={15} aria-hidden="true" className={`self-center ${texte}`} />
                  <span className="tabular-nums text-ink">{d.tours(b.carte.tours)}</span>
                  <span className={`font-semibold tabular-nums ${texte}`}>{d.parMinute(nombre(b.carte.parMinute))}</span>
                  <span className="tabular-nums">{d.tours4(b.carte.tours4)}</span>
                </span>
              )}
              <span className="w-full max-w-64">
                <span className="flex items-baseline justify-between text-sm tabular-nums">
                  <span className="text-ink-dim">{d.attaques}</span>
                  <span>
                    <span className={`font-semibold ${texte}`}>{nombre(b.faites)}</span>
                    {b.attendues !== null && <span className="text-ink-dim">{` / ${nombre(b.attendues)}`}</span>}
                  </span>
                </span>
                <span className="my-1 block h-1.5 rounded-full bg-border-soft">
                  <span className={`block h-full rounded-full ${fond}`} style={{ width: `${b.attendues ? Math.min(100, (100 * b.faites) / b.attendues) : 0}%` }} />
                </span>
                <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs tabular-nums text-ink-dim">
                  <span>
                    <span className="text-good">{s.abr.victoires(b.victoires)}</span> <span className="text-bad">{s.abr.defaites(b.defaites)}</span>
                    {connus > 0 && ` · ${nombre(Math.round((100 * b.victoires) / connus))} %`}
                  </span>
                  {b.attendues !== null && <span>{d.reste(Math.max(0, b.attendues - b.faites))}</span>}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// Le score d'une guilde, en une ligne au-dessus de la carte.
function Resume({ bilan, info }: { bilan: BilanGuilde; info: InfoGuilde | null }) {
  const textes = useTraduction();
  const langue = useLangue();
  const d = textes.siegeStats.direct;
  const nombre = (n: number) => formatNombre(Math.floor(n), langue);
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" title={info?.nom}>
      <span className={`h-2.5 w-2.5 flex-none rounded-full ${info ? FOND_GUILDE[info.couleur] : 'bg-border'}`} aria-hidden="true" />
      {bilan.carte ? (
        <>
          <span className="font-semibold text-ink">{nombre(bilan.carte.score)}</span>
          <span className="text-xs text-ink-dim">{`${d.tours(bilan.carte.tours)} · ${d.parMinute(nombre(bilan.carte.parMinute))}`}</span>
        </>
      ) : (
        <span className="text-ink">{info?.nom}</span>
      )}
    </span>
  );
}

// ── Les tours et leurs défenses ─────────────────────────────────────────

// Le nom d'une tour et de la guilde qui la tient.
function useNomDeTour(siege: SiegeReleve) {
  const s = useTraduction().siegeStats;
  return (tour: TourEnDirect) => {
    const nom = tour.numero === 'QG' ? s.qg : tour.numero === null ? s.base(tour.base) : s.tour(tour.numero);
    const guilde = guildeDe(siege, tour.guilde, SANS_REPLI);
    return guilde ? `${nom} · ${guilde.nom}` : nom;
  };
}

// L'état d'une tour, dit en une phrase : c'est son infobulle et son nom accessible.
function useEtatDeTour(siege: SiegeReleve) {
  const d = useTraduction().siegeStats.direct;
  return (tour: TourEnDirect, temps: number, duree: (s: number) => string) =>
    [
      tour.defenses.length ? d.debout(tour.debout, tour.defenses.length) : null,
      tour.enCours ? d.combatsIci(tour.enCours) : null,
      tour.ouvre > temps ? d.ouvreDans(duree(tour.ouvre - temps)) : tour.atteignable ? d.attaquable : null,
      tour.tag !== null ? d.tag(tour.tag) : null,
      tour.croix ? d.croix : null,
      ...tour.messages.map((m) => d.message(m.texte, m.auteur === null ? null : nomDuJoueur(siege, m.auteur))),
    ]
      .filter(Boolean)
      .join(' · ');
}

// Toutes les défenses, une colonne par guilde qui tient des tours : tour par tour.
// `compact` : en une colonne, à côté de la carte. ⚠️ Mémorisé : l'horloge ne le
// redessine pas.
const DefensesParTour = memo(function DefensesParTour({
  siege,
  territoires,
  parCom2us,
  nom,
  heure,
  duree,
  temps,
  compact = false,
}: {
  siege: SiegeReleve;
  territoires: TerritoireEnDirect[];
  parCom2us: ParCom2us;
  nom: (id: number | null) => string;
  heure: (t: number) => string;
  duree: (s: number) => string;
  temps: number;
  compact?: boolean;
}) {
  const s = useTraduction().siegeStats;
  const d = s.direct;
  const tours = territoires.flatMap((t) => t.tours);
  const ordre = [...siege.guildes].sort((a, b) => Number(b.mienne) - Number(a.mienne) || (a.position ?? 9) - (b.position ?? 9));
  return (
    <div className={compact ? 'flex flex-col' : 'grid items-start gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))]'}>
      {ordre.map((g) => {
        const tenues = tours.filter((t) => t.guilde === g.id && t.numero !== 'QG');
        const info = guildeDe(siege, g.id, SANS_REPLI);
        return (
          <section key={g.id} className={compact ? 'border-b border-border last:border-b-0' : 'min-w-0 rounded-xl border border-border bg-panel'}>
            <h3 className="flex items-center gap-2 border-b border-border-soft px-4 py-2">
              <span className={`h-2.5 w-2.5 flex-none rounded-full ${info ? FOND_GUILDE[info.couleur] : 'bg-border'}`} aria-hidden="true" />
              <span className={`min-w-0 truncate font-semibold ${info ? TEXTE_GUILDE[info.couleur] : 'text-ink'}`}>{g.nom || s.guildeInconnue}</span>
              <span className="ml-auto flex-none text-xs tabular-nums text-ink-dim">{d.tours(tenues.length)}</span>
            </h3>
            {tenues.map((tour) => (
              <div key={tour.base} className="border-b border-border-soft px-4 py-2 last:border-b-0">
                <div className="mb-1 flex items-center gap-2 text-xs tabular-nums text-ink-dim">
                  <Tour base={tour.base} mienne={maPosition(siege)} carte={carteDuSiege(siege)} tenue={info} taille={22} />
                  <span>{tour.defenses.length ? d.debout(tour.debout, tour.defenses.length) : d.sansDefense}</span>
                </div>
                <ul className="flex flex-col gap-1.5">
                  {tour.defenses.map((x) => (
                    <li key={x.deck} className={x.statut === 'abattue' ? 'opacity-50' : ''}>
                      <LigneDefense defense={x} siege={siege} parCom2us={parCom2us} guilde={null} taille={compact ? 26 : 34}>
                        <EtatDefense defense={x} nom={nom} heure={heure} duree={duree} temps={temps} />
                      </LigneDefense>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
});

// Ce qui arrive à une défense, en quelques mots.
function EtatDefense({ defense: x, nom, heure, duree, temps }: { defense: DefenseDirecte; nom: (id: number | null) => string; heure: (t: number) => string; duree: (s: number) => string; temps: number }) {
  const d = useTraduction().siegeStats.direct;
  return (
    <>
      {[
        x.statut === 'debout' ? d.estDebout : null,
        x.statut === 'enCours' ? d.attaqueDepuis(nom(x.attaquant), duree(temps - (x.t ?? temps))) : null,
        x.statut === 'abattue' ? d.abattuePar(nom(x.attaquant), heure(x.t ?? temps)) : null,
        x.statut !== 'abattue' && x.marques.length ? d.marqueePar(x.marques.map(nom).join(', ')) : null,
      ]
        .filter(Boolean)
        .join(' · ')}
    </>
  );
}

function LigneDefense({
  defense: x,
  siege,
  parCom2us,
  guilde,
  taille = 30,
  avecTour = false,
  children,
}: {
  defense: DefenseDirecte;
  siege: SiegeReleve;
  parCom2us: ParCom2us;
  // La guilde du défenseur, nommée à côté de lui ; `null` : elle va de soi.
  guilde: InfoGuilde | null;
  taille?: number;
  avecTour?: boolean;
  children: ReactNode;
}) {
  const s = useTraduction().siegeStats;
  return (
    <div className="flex min-w-0 items-center gap-x-3">
      {avecTour && <Tour base={x.base} mienne={maPosition(siege)} carte={carteDuSiege(siege)} tenue={guilde} taille={22} />}
      {x.monstres ? <Equipe ids={x.monstres} parCom2us={parCom2us} taille={taille} /> : <span className="flex-none text-xs italic text-ink-dimmer">{s.monstresNonVus}</span>}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 text-sm text-ink">
          <NomJoueur nom={(x.joueur === null ? null : nomDuJoueur(siege, x.joueur)) || s.joueurInconnu} guilde={guilde} />
        </span>
        <span className="block truncate text-xs tabular-nums text-ink-dim">{children}</span>
      </span>
    </div>
  );
}

function FenetreTour({ titre, sousTitre, onClose, children }: { titre: string; sousTitre: string; onClose: () => void; children: ReactNode }) {
  const titreId = useId();
  return (
    <Modale onClose={onClose} labelledBy={titreId} titre={titre} sousTitre={sousTitre} croix largeur="max-w-[480px]">
      {children}
    </Modale>
  );
}

// Les défenses d'une tour, dans sa fenêtre ; exporté pour les tests de rendu.
export function DefensesDeLaTour({
  tour,
  siege,
  parCom2us,
  maintenant,
  heure,
  duree,
  nom,
}: {
  tour: TourEnDirect;
  siege: SiegeReleve;
  parCom2us: ParCom2us;
  maintenant: number;
  heure: (t: number) => string;
  duree: (s: number) => string;
  nom: (id: number | null) => string;
}) {
  const d = useTraduction().siegeStats.direct;
  if (!tour.defenses.length) return <p className="text-sm text-ink-dim">{d.sansDefense}</p>;
  return (
    <ul className="flex flex-col divide-y divide-border-soft">
      {tour.defenses.map((x) => (
        <li key={x.deck} className={`py-2 ${x.statut === 'abattue' ? 'opacity-60' : ''}`}>
          <LigneDefense defense={x} siege={siege} parCom2us={parCom2us} guilde={null}>
            <EtatDefense defense={x} nom={nom} heure={heure} duree={duree} temps={maintenant} />
          </LigneDefense>
        </li>
      ))}
    </ul>
  );
}

// ── Maintenant : l'attaque de ma guilde, à l'heure montrée ───────────────

const Maintenant = memo(function Maintenant({
  siege,
  etat,
  passe,
  temps,
  maGuilde,
  territoires,
  parCom2us,
  nom,
  duree,
  onJoueur,
}: {
  siege: SiegeMontrable;
  etat: EtatDirect;
  // L'heure passée qu'on montre ; `null` : le bout.
  passe: number | null;
  temps: number;
  maGuilde: number;
  territoires: TerritoireEnDirect[];
  parCom2us: ParCom2us;
  nom: (id: number | null) => string;
  duree: (s: number) => string;
  onJoueur: (id: number) => void;
}) {
  const s = useTraduction().siegeStats;
  const d = s.direct;
  const enCours = useMemo(() => combatsEnCours(territoires), [territoires]);
  const marquees = useMemo(() => defensesMarquees(territoires), [territoires]);
  const restantes = useMemo(
    () => attaquesRestantes(siege, maGuilde, passe === null ? null : { t: passe, enCours: enCours.map((x) => x.attaquant) }),
    [siege, maGuilde, passe, enCours]
  );
  const guildeDeLaTour = (base: number) => {
    const id = etat.tours.find((t) => t.base === base)?.guilde;
    return id === undefined ? null : guildeDe(siege, id, SANS_REPLI);
  };
  const liste = (defenses: DefenseDirecte[], vide: string, detail: (x: DefenseDirecte) => string) =>
    defenses.length === 0 ? (
      <p className="px-4 py-3 text-sm text-ink-dim">{vide}</p>
    ) : (
      <ul className="flex flex-col divide-y divide-border-soft">
        {defenses.map((x) => (
          <li key={x.deck} className="px-4 py-2">
            <LigneDefense defense={x} siege={siege} parCom2us={parCom2us} guilde={guildeDeLaTour(x.base)} avecTour>
              {detail(x)}
            </LigneDefense>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="grid items-start gap-5 grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))]">
      <Bloc titre={d.enCours(enCours.length)} aide={d.enCoursAide}>
        {liste(enCours, d.aucunEnCours, (x) => d.attaqueDepuis(nom(x.attaquant), duree(temps - (x.t ?? temps))))}
      </Bloc>
      <Bloc titre={d.marquees(marquees.length)} aide={d.marqueesAide}>
        {liste(marquees, d.aucuneMarquee, (x) => d.marqueePar(x.marques.map(nom).join(', ')))}
      </Bloc>
      <Bloc titre={d.restantes} aide={restantes ? d.restantesAide(restantes.total, restantes.finis) : undefined}>
        {!restantes || restantes.membres.length === 0 ? (
          <p className="px-4 py-3 text-sm text-ink-dim">{restantes ? d.toutJoue : d.restantesInconnues}</p>
        ) : (
          <ul className="grid gap-x-4 px-2 py-2 grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]">
            {restantes.membres.map(({ joueur, n }) => (
              <li key={joueur.id} className="min-w-0">
                <ZoneCliquable onClick={() => onJoueur(joueur.id)} title={s.voirJoueur(joueur.nom)} className="flex w-full items-baseline justify-between gap-2 rounded-md px-2 py-1 text-left text-sm hoverable:bg-panel2">
                  <span className="truncate text-ink">{joueur.nom || s.joueurInconnu}</span>
                  <span className="flex-none tabular-nums text-ink-dim">{n}</span>
                </ZoneCliquable>
              </li>
            ))}
          </ul>
        )}
      </Bloc>
    </div>
  );
});

// ── Le récapitulatif ────────────────────────────────────────────────────

// Chaque joueur du siège, par guilde ou tous ; un membre de ma guilde s'ouvre.
function Recap({ siege, guilde, maGuilde, onJoueur }: { siege: SiegeReleve; guilde: (id: number) => InfoGuilde | null; maGuilde: number; onJoueur: (id: number) => void }) {
  const textes = useTraduction();
  const langue = useLangue();
  const s = textes.siegeStats;
  const d = s.direct;
  const [choix, setChoix] = useState('toutes');
  const lignes = useMemo(() => recapDesJoueurs(siege), [siege]);
  const montrees = useMemo(() => (choix === 'toutes' ? lignes : lignes.filter((l) => String(l.joueur.guilde) === choix)), [lignes, choix]);
  const col = (cle: keyof typeof d.colonnes) => ({ cle, libelle: d.colonnes[cle], titre: d.titresColonnes[cle] });
  const nombre = (n: number) => formatNombre(n, langue, { maximumFractionDigits: 0 });
  const colonnes: ColonneTableau<LigneRecap>[] = [
    { ...col('joueur'), fixe: true, valeur: (l) => l.joueur.nom || s.joueurInconnu },
    {
      ...col('guilde'),
      valeur: (l) => guilde(l.joueur.guilde)?.nom ?? null,
      rendu: (l) => {
        const g = guilde(l.joueur.guilde);
        return g ? <span className={`font-body ${TEXTE_GUILDE[g.couleur]}`}>{g.nom}</span> : '—';
      },
    },
    { ...col('faites'), valeur: (l) => l.faites },
    { ...col('victoires'), valeur: (l) => l.victoires, rendu: (l) => <span className="text-good">{l.victoires}</span> },
    { ...col('defaites'), valeur: (l) => l.defaites, rendu: (l) => <span className="text-bad">{l.defaites}</span> },
    { ...col('taux'), valeur: (l) => l.taux, rendu: (l) => (l.taux === null ? '—' : `${nombre(l.taux)} %`) },
    { ...col('defVictoires'), valeur: (l) => l.defVictoires, rendu: (l) => <span className="text-good">{l.defVictoires}</span> },
    { ...col('defDefaites'), valeur: (l) => l.defDefaites, rendu: (l) => <span className="text-bad">{l.defDefaites}</span> },
  ];
  return (
    <section className="flex flex-col gap-3">
      <div className="flex">
        <Segmented<string>
          size="md"
          value={choix}
          onChange={setChoix}
          options={[{ key: 'toutes', label: d.toutesLesGuildes }, ...siege.guildes.map((g) => ({ key: String(g.id), label: g.nom || s.guildeInconnue }))]}
        />
      </div>
      <Tableau<LigneRecap>
        lignes={montrees}
        colonnes={colonnes}
        cleLigne={(l) => l.joueur.id}
        libelleTri={(c) => s.ensemble.trier(c)}
        marquee={(l) => l.joueur.guilde === maGuilde && choix === 'toutes'}
        formaterNombre={nombre}
        pleineLargeur
        onLigne={choix === String(maGuilde) ? (l) => onJoueur(l.joueur.id) : undefined}
        libelleLigne={(l) => s.voirJoueur(l.joueur.nom || s.joueurInconnu)}
      />
    </section>
  );
}
