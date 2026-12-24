// Siège › Statistiques › Membre › Détail › « Compte rendu » : une fenêtre EN DEUX
// TEMPS (décision de l'utilisateur) — écrire, puis publier sur Discord
// (docs/02-app/siege/statistiques.md § « Le compte rendu d'un membre »). Le calcul :
// src/lib/compteRenduSiege.ts ; le message, mis en forme par le service :
// api/_source/service/compteRendu.ts.
//
// ⚠️ **Conseiller une équipe est une ÉTAPE de la même fenêtre**, pas une fenêtre
// de plus : deux `Modale` empilées se fermeraient ensemble à Échap, et le piège
// du Tab de la première gênerait la seconde. On y entre depuis une attaque, on en
// revient sur elle (« Retour » ou « Valider »).

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ExternalLink, Hash, Lightbulb, Pencil, Send, Swords, X } from 'lucide-react';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { useComptesRendusSiege } from '../../hooks/useComptesRendusSiege';
import { useRecosMasquees } from '../../hooks/useRecosMasquees';
import { useStickyState } from '../../hooks/useStickyState';
import type { UseDiscord } from '../../hooks/useDiscord';
import { formatDateHeure } from '../../i18n/format';
import {
  attaquesDuCompteRendu,
  cleAttaque,
  cleConseil,
  compteRenduAPublier,
  compteRenduDe,
  conseilsPossibles,
  NOTE_MAX,
  rienAPublier,
  SYNTHESE_MAX,
  type Conseil,
} from '../../lib/compteRenduSiege';
import type { ResultatCompteRendu, ServeurEcriture } from '../../lib/discordClient';
import { estMasquee } from '../../lib/recosMasquees';
import { salonDuJoueur } from '../../lib/salonsDiscord';
import type { Monster, Reco } from '../../types';
import MonsterAvatar from '../MonsterAvatar';
import MonsterPicker from '../MonsterPicker';
import { ConnexionParCode } from './discord/DialoguesDiscord';
import { EtoilesFiabilite } from './EtoilesFiabilite';
import { prochainFocus, type JetonSlot } from './slotVideSuivant';
import { nomDuJoueur, type AttaqueSiege, type InfoGuilde, type SiegeReleve } from '../../lib/siegeStatistiques';
import { Bouton, BoutonIcone, Modale, Selecteur, ZoneCliquable, ZoneTexte } from '../../ui';
import { CarteCombat } from './SiegeCombat';
import { Equipe, type ParCom2us } from './SiegeStatsElements';

const SANS_CONSEIL: Conseil = [null, null, null];
// Les monstres d'un conseil, sans ses places vides : ce que montrent les portraits.
const presents = (c: Conseil) => c.filter((id): id is number => id !== null);

interface Props {
  siege: SiegeReleve;
  joueur: number;
  maGuilde: number | null;
  guildes: Map<number, InfoGuilde>;
  parCom2us: ParCom2us;
}
export type EditionCompteRendu = ReturnType<typeof useComptesRendusSiege>;
type Discord = Pick<UseDiscord, 'etat' | 'salonsEcriture' | 'publierCompteRendu' | 'connecter' | 'validerCode' | 'annulerCode'>;

// ⚠️ Une fenêtre, hors du flux : le bouton qui l'ouvre ne bouge pas, et les attaques du
// détail restent derrière, à leur page. ⚠️ Le bouton principal du pied garde sa place
// d'une étape à l'autre (« Publier… », puis « Publier »).
export default function FenetreCompteRendu({
  libelleSiege,
  discord,
  recos,
  monsters,
  onClose,
  ...props
}: Props & {
  libelleSiege: (x: SiegeReleve) => string;
  discord: Discord;
  // Les recommandations de la page : les offenses à conseiller contre une défense.
  recos: readonly Reco[];
  // Les monstres à composer une équipe conseillée.
  monsters: Monster[];
  onClose: () => void;
}) {
  const textes = useTraduction();
  const s = textes.siegeStats;
  const t = s.compteRendu;
  const id = useId();
  const edition = useComptesRendusSiege();
  const [etape, setEtape] = useState<'ecrire' | 'publier' | 'conseil'>('ecrire');
  // L'attaque dont on choisit l'équipe conseillée, et l'équipe en cours ; puis,
  // revenu à l'écriture, l'attaque à remettre sous les yeux.
  const [conseil, setConseil] = useState<{ cle: string; n: number; equipe: Conseil } | null>(null);
  const [retourA, setRetourA] = useState<string | null>(null);
  // Les recommandations masquées ne sont pas proposées, comme partout
  // (docs/02-app/siege/feat-recommandations/rendu-de-la-page.md § « Masquées »).
  const masquees = useRecosMasquees();
  const proposees = useMemo(() => recos.filter((r) => !estMasquee(r, masquees)), [recos, masquees]);
  // Le salon : celui qui porte le nom du joueur, tant qu'on n'en a pas choisi un
  // autre dans la fenêtre (`salonDuJoueur`) ; sinon le dernier choisi, retenu le
  // temps de la session. ⚠️ Le salon du joueur n'est pas retenu : le joueur suivant
  // qui n'a pas le sien retrouve le dernier salon CHOISI, pas celui d'un autre.
  const [salonRetenu, setSalonRetenu] = useStickyState<string | null>('siege.compteRendu.salon', null);
  const [salonJoueur, setSalonJoueur] = useState<string | null>(null);
  const [salonTouche, setSalonTouche] = useState(false);
  const salon = !salonTouche && salonJoueur ? salonJoueur : salonRetenu;
  const choisirSalon = (id: string | null) => {
    setSalonTouche(true);
    setSalonRetenu(id);
  };
  const [envoi, setEnvoi] = useState<'repos' | 'envoi' | ResultatCompteRendu>('repos');
  const nom = nomDuJoueur(props.siege, props.joueur) || s.joueurInconnu;
  const siegeLibelle = libelleSiege(props.siege);
  const cr = compteRenduDe(edition.comptesRendus, props.siege.matchId, props.joueur);
  const nbAttaques = useMemo(() => attaquesDuCompteRendu(props.siege, props.joueur, props.maGuilde).length, [props.siege, props.joueur, props.maGuilde]);
  const vide = rienAPublier(cr, nbAttaques);
  const connecte = discord.etat.statut === 'connecte' || discord.etat.statut === 'indisponible' || discord.etat.statut === 'lecture';

  const publier = async () => {
    if (!salon) return;
    setEnvoi('envoi');
    const envoye = compteRenduAPublier(props.siege, props.joueur, props.maGuilde, cr, { joueur: nom, siege: siegeLibelle });
    const r = await discord.publierCompteRendu(salon, envoye);
    if (r.type === 'publie') edition.noterPublication(props.siege.matchId, props.joueur, { date: Date.now(), salon: r.salon, lien: r.lien });
    setEnvoi(r);
  };

  const raisonPublier = vide ? t.rienAPublier : !connecte ? t.horsConnexionCourt : !salon ? t.choisirSalon : null;

  const ouvrirConseil = (cle: string, n: number) => {
    setConseil({ cle, n, equipe: cr.conseils?.[cle] ?? SANS_CONSEIL });
    setEtape('conseil');
  };
  const attaqueConseil = useMemo(
    () => (conseil ? attaquesDuCompteRendu(props.siege, props.joueur, props.maGuilde).find((x) => cleAttaque(x) === conseil.cle) ?? null : null),
    [conseil, props.siege, props.joueur, props.maGuilde],
  );
  const revenirDuConseil = (garder: boolean) => {
    // Un conseil ne s'écrit que pour une attaque du compte rendu : jamais orphelin.
    if (conseil && garder && attaqueConseil) edition.ecrireConseil(props.siege.matchId, props.joueur, conseil.cle, conseil.equipe);
    setRetourA(conseil?.cle ?? null);
    setEtape('ecrire');
  };
  // L'attaque a disparu pendant l'étape (relevé remplacé) : retour à l'écriture,
  // plutôt qu'un corps d'écriture sous le titre et le pied du conseil.
  useEffect(() => {
    if (etape === 'conseil' && !attaqueConseil) setEtape('ecrire');
  }, [etape, attaqueConseil]);
  const conseilVide = !conseil || conseil.equipe.every((x) => x === null);

  return (
    <Modale
      // ⚠️ Dans l'étape du conseil, la croix, Échap et le voile RAMÈNENT à
      // l'écriture, comme « Retour » : on en sort sans rien garder (aucune
      // recommandation ne vise la défense, par exemple), jamais en perdant la
      // fenêtre du compte rendu.
      onClose={etape === 'conseil' ? () => revenirDuConseil(false) : onClose}
      labelledBy={id}
      titre={etape === 'ecrire' ? t.titre(nom) : etape === 'conseil' && conseil ? t.titreConseil(conseil.n) : t.titrePublier(nom)}
      sousTitre={siegeLibelle}
      croix
      largeur="max-w-[1040px]"
      padding="p-4"
      actions={
        etape === 'conseil' ? (
          <>
            <Bouton libelle={t.retour} fond="vide" trait="plein" onClick={() => revenirDuConseil(false)} />
            {/* À la place de « Publier… » : le bouton principal ne bouge pas d'une étape à l'autre. */}
            <Bouton
              libelle={t.valider}
              icone={<Check size={14} aria-hidden="true" />}
              ton="accent"
              fond="plein"
              disabled={conseilVide}
              title={conseilVide ? t.validerVide : t.validerAide}
              onClick={() => revenirDuConseil(true)}
              data-valider-conseil
            />
          </>
        ) : etape === 'ecrire' ? (
          <>
            <Bouton libelle={t.fermer} fond="vide" trait="plein" onClick={onClose} />
            <Bouton
              libelle={t.suivant}
              icone={<Send size={14} aria-hidden="true" />}
              ton="accent"
              fond="plein"
              disabled={vide}
              title={vide ? t.rienAPublier : t.suivantAide}
              onClick={() => {
                setEnvoi('repos');
                // Revenir de la publication n'est pas revenir d'un conseil : l'écriture
                // ne redéfile pas vers la dernière attaque conseillée.
                setRetourA(null);
                setEtape('publier');
              }}
            />
          </>
        ) : (
          <>
            <Bouton libelle={t.retour} fond="vide" trait="plein" disabled={envoi === 'envoi'} onClick={() => setEtape('ecrire')} />
            <Bouton
              libelle={envoi === 'envoi' ? t.envoi : t.publier}
              icone={<Send size={14} aria-hidden="true" />}
              ton="accent"
              fond="plein"
              disabled={raisonPublier !== null || envoi === 'envoi'}
              title={raisonPublier ?? t.publierAide}
              onClick={() => void publier()}
            />
          </>
        )
      }
    >
      {etape === 'conseil' && conseil && attaqueConseil ? (
        <CorpsConseil
          attaque={attaqueConseil}
          equipe={conseil.equipe}
          onEquipe={(equipe) => setConseil({ ...conseil, equipe })}
          recos={proposees}
          monsters={monsters}
          parCom2us={props.parCom2us}
          discord={discord}
        />
      ) : etape !== 'publier' ? (
        <CorpsCompteRendu {...props} edition={edition} onConseiller={ouvrirConseil} retourA={retourA} />
      ) : (
        <CorpsPublication {...props} nom={nom} siegeLibelle={siegeLibelle} discord={discord} salon={salon} onSalon={choisirSalon}
          salonDuJoueurActif={!salonTouche} onSalonDuJoueur={setSalonJoueur} onSalonRetenu={setSalonRetenu} envoi={envoi} cr={cr} />
      )}
    </Modale>
  );
}

// Le premier temps : la synthèse, puis chaque attaque et sa note. Exporté pour les
// tests de rendu : la modale, montée dans `<body>`, ne se rend pas côté serveur.
export function CorpsCompteRendu({
  siege,
  joueur,
  maGuilde,
  guildes,
  parCom2us,
  edition,
  onConseiller,
  retourA = null,
}: Props & {
  edition: EditionCompteRendu;
  // Ouvre l'étape « Conseiller une équipe » pour une attaque (sa clé, son rang).
  onConseiller: (cle: string, n: number) => void;
  // L'attaque dont on revient : remise sous les yeux, son geste de conseil focalisé.
  retourA?: string | null;
}) {
  const t = useTraduction().siegeStats.compteRendu;
  const { comptesRendus, ecrireSynthese, ecrireNote, ecrireConseil } = edition;
  const attaques = useMemo(() => attaquesDuCompteRendu(siege, joueur, maGuilde), [siege, joueur, maGuilde]);
  const cr = compteRenduDe(comptesRendus, siege.matchId, joueur);
  // ⚠️ Au montage seulement : revenir de l'étape du conseil ne doit pas laisser
  // l'écriture en haut, loin de l'attaque qu'on vient de conseiller.
  useEffect(() => {
    if (!retourA) return;
    const attaque = document.querySelector<HTMLElement>(`[data-attaque="${retourA}"]`);
    attaque?.scrollIntoView?.({ block: 'nearest' });
    attaque?.querySelector<HTMLElement>('[data-conseil-geste]')?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="flex flex-col gap-4" data-compte-rendu>
      <p className="text-xs text-ink-dim">{t.aide}</p>
      <section>
        <h3 className="label mb-1 text-ink-dim">{t.synthese}</h3>
        <ZoneTexte
          aria-label={t.synthese}
          value={cr.synthese}
          maxLength={SYNTHESE_MAX}
          rows={4}
          placeholder={t.syntheseIndice}
          onChange={(v) => ecrireSynthese(siege.matchId, joueur, v)}
        />
      </section>
      {attaques.length === 0 ? (
        <p className="text-sm text-ink-dim">{t.aucuneAttaque}</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] items-start gap-3">
          {attaques.map((x, i) => {
            const cle = cleAttaque(x);
            return (
              <div key={cle} className="flex min-w-0 flex-col gap-1.5" data-attaque={cle}>
                <CarteCombat combat={x} siege={siege} guildes={guildes} parCom2us={parCom2us} avecAttaquant={false} />
                <ZoneTexte
                  aria-label={t.noteDe(i + 1)}
                  value={cr.notes[cle] ?? ''}
                  maxLength={NOTE_MAX}
                  rows={3}
                  placeholder={t.noteIndice}
                  onChange={(v) => ecrireNote(siege.matchId, joueur, cle, v)}
                />
                <LigneConseil
                  conseil={cr.conseils?.[cle] ?? null}
                  n={i + 1}
                  parCom2us={parCom2us}
                  onConseiller={() => onConseiller(cle, i + 1)}
                  onRetirer={() => ecrireConseil(siege.matchId, joueur, cle, null)}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Sous la note d'une attaque : « Conseiller une équipe », ou l'équipe conseillée avec
// ses gestes. ⚠️ Même hauteur dans les deux cas : la ligne prend la place du bouton,
// rien ne bouge en dessous.
function LigneConseil({ conseil, n, parCom2us, onConseiller, onRetirer }: {
  conseil: Conseil | null;
  n: number;
  parCom2us: ParCom2us;
  onConseiller: () => void;
  onRetirer: () => void;
}) {
  const t = useTraduction().siegeStats.compteRendu;
  // « Retirer » démonte la croix : le focus passe au bouton qui prend sa place,
  // plutôt que de retomber sur la page.
  const ligne = useRef<HTMLDivElement>(null);
  const apresRetrait = useRef(false);
  useEffect(() => {
    if (conseil || !apresRetrait.current) return;
    apresRetrait.current = false;
    ligne.current?.querySelector<HTMLElement>('[data-conseil-geste]')?.focus();
  }, [conseil]);
  if (!conseil)
    return (
      // Au doigt, un bouton monte à 40 px : la ligne aussi, dans ses deux états.
      <div ref={ligne} className="flex h-8 items-center compact:h-10">
        <Bouton
          taille="sm"
          fond="vide"
          trait="pointille"
          icone={<Lightbulb size={13} aria-hidden="true" />}
          libelle={t.conseiller}
          title={t.conseillerAide(n)}
          onClick={onConseiller}
          data-conseil-geste
        />
      </div>
    );
  return (
    <div ref={ligne} className="flex h-8 min-w-0 items-center gap-2 compact:h-10" data-conseil>
      <Lightbulb size={13} aria-hidden="true" className="flex-none text-ink-dim" />
      <span className="label flex-none text-ink-dim">{t.conseil}</span>
      <Equipe ids={presents(conseil)} parCom2us={parCom2us} taille={24} />
      <span className="flex-1" />
      <BoutonIcone icone={<Pencil size={13} />} libelle={t.modifierConseil(n)} onClick={onConseiller} data-conseil-geste />
      <BoutonIcone
        icone={<X size={13} />}
        ton="danger"
        libelle={t.retirerConseil(n)}
        onClick={() => {
          apresRetrait.current = true;
          onRetirer();
        }}
      />
    </div>
  );
}

// Au-dessus des offenses proposées : ce que Discord y apporte. ⚠️ Des
// recommandations ne sont parfois QUE dans un salon : sans connexion, c'est dit, et
// l'on se connecte d'ici — dans l'application de bureau, le code se colle dans la
// fenêtre ; sur le site, Discord ramène à Siège › Statistiques. Connecté, la lecture
// des salons (`useDiscord` de la page) ajoute leurs recommandations à la liste, sans
// rien en dire (décision de l'utilisateur).
// ⚠️ Rien pendant la lecture non plus : une zone qui disparaîtrait à sa fin ferait
// remonter les offenses sous la souris. Hauteur RÉSERVÉE tant qu'elle est là : la
// connexion en cours (le code) ne déplace pas les offenses dessous. ⚠️ Et une fois
// montrée, sa place reste jusqu'à la fin de l'étape : le clic qui connecte la
// ferait sinon disparaître, et remonter les offenses sous le pointeur.
function EtatDiscordConseil({ discord }: { discord: Discord }) {
  const textes = useTraduction();
  const statut = discord.etat.statut;
  const visible = statut === 'inactif' || statut === 'code';
  const boite = useRef<HTMLDivElement>(null);
  const [hauteur, setHauteur] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (visible && boite.current) setHauteur(boite.current.offsetHeight);
  }, [visible, statut]);
  if (!visible) return hauteur ? <div aria-hidden="true" className="mb-2" style={{ height: hauteur }} data-etat-discord-conseil="reserve" /> : null;
  return (
    <div ref={boite} className="mb-2 flex min-h-[4.5rem] flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-panel2 px-3 py-2 text-xs text-ink-dim" data-etat-discord-conseil={statut}>
      {statut === 'code' ? (
        <ConnexionParCode discord={discord} />
      ) : (
        <>
          <span className="min-w-0 flex-1 basis-56">
            {textes.siegeStats.compteRendu.conseilHorsConnexion}
            <span className="mt-1 block">{textes.recosDiscord.connexion.dialogueTexte}</span>
          </span>
          <Bouton taille="sm" icone={<Hash size={13} />} libelle={textes.recosDiscord.connexion.bouton} onClick={() => discord.connecter('statistiques')} data-connexion-discord />
        </>
      )}
    </div>
  );
}

// L'étape « Conseiller une équipe » d'une attaque : l'attaque, les offenses des
// recommandations contre sa défense, puis les trois places de l'équipe. Exporté pour
// les tests de rendu.
// ⚠️ **Les offenses AU-DESSUS des places** : en reprendre une remplit les places,
// sous elle — la ligne qu'on vient de toucher ne bouge pas.
export function CorpsConseil({ attaque, equipe, onEquipe, recos, monsters, parCom2us, discord }: {
  attaque: AttaqueSiege;
  equipe: Conseil;
  onEquipe: (equipe: Conseil) => void;
  recos: readonly Reco[];
  monsters: Monster[];
  parCom2us: ParCom2us;
  discord: Discord;
}) {
  const t = useTraduction().siegeStats.compteRendu;
  const possibles = useMemo(() => conseilsPossibles(recos, attaque.monstres?.defense, parCom2us), [recos, attaque, parCom2us]);
  // Un monstre choisi → le curseur passe à la place vide suivante, comme dans un deck.
  const [focus, setFocus] = useState<JetonSlot | null>(null);
  // Un monstre perso (`com2usId` nul) ne se publie pas : il n'est pas proposé, plutôt
  // qu'un choix qui ne ferait rien.
  const publiables = useMemo(() => monsters.filter((m) => m.com2usId != null), [monsters]);
  // Un même monstre n'occupe pas deux places de l'équipe.
  const utilises = new Set(equipe.flatMap((id) => (id !== null && parCom2us.has(id) ? [String(parCom2us.get(id)!.id)] : [])));
  const nomDe = (id: number) => parCom2us.get(id)?.name ?? `#${id}`;
  const placer = (i: number, id: number | null): Conseil => equipe.map((x, k) => (k === i ? id : x)) as Conseil;
  const memeEquipe = (c: Conseil) => c.every((x, k) => x === equipe[k]);
  // La fenêtre garde le défilement de l'écriture, souvent loin en bas : l'étape
  // s'ouvre par son début, l'attaque conseillée. Le geste qui l'a ouverte a disparu
  // avec l'écriture : le focus vient sur l'étape, pas sur la page.
  const racine = useRef<HTMLDivElement>(null);
  useEffect(() => {
    racine.current?.scrollIntoView?.({ block: 'start' });
    racine.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div ref={racine} tabIndex={-1} className="flex flex-col gap-4 outline-none" data-conseil-attaque>
      {attaque.monstres ? (
        <div className="flex flex-wrap items-center gap-2">
          <Equipe ids={attaque.monstres.attaque} parCom2us={parCom2us} taille={32} />
          <Swords size={14} aria-hidden="true" className="text-ink-dim" />
          <Equipe ids={attaque.monstres.defense} parCom2us={parCom2us} taille={32} />
        </div>
      ) : (
        <p className="text-xs text-ink-dim">{t.monstresInconnus}</p>
      )}

      <section>
        <h3 className="label mb-1 text-ink-dim">{t.depuisRecos}</h3>
        <EtatDiscordConseil discord={discord} />
        {!attaque.monstres ? (
          <p className="text-sm text-ink-dim">{t.defenseInconnue}</p>
        ) : possibles.length === 0 ? (
          <p className="text-sm text-ink-dim" data-aucune-reco>{t.aucuneReco}</p>
        ) : (
          <div className="flex max-h-[min(18rem,45dvh)] flex-col gap-1.5 overflow-y-auto" data-conseils-possibles>
            {possibles.map((p) => {
              const choisi = memeEquipe(p.conseil);
              return (
                <ZoneCliquable
                  key={cleConseil(p.conseil)}
                  onClick={() => onEquipe(p.conseil)}
                  aria-pressed={choisi}
                  title={t.depuisRecosAide(presents(p.conseil).map(nomDe).join(' - '))}
                  // Le contour d'accent est le marqueur de l'offense reprise : le survol
                  // ne le prend pas, il se lirait comme un choix.
                  className={`flex w-full min-w-0 items-center gap-3 rounded-lg border bg-panel px-2.5 py-2 ${
                    choisi ? 'border-accent' : 'border-border-soft hoverable:border-border'
                  }`}
                  data-conseil-possible
                >
                  <Equipe ids={presents(p.conseil)} parCom2us={parCom2us} taille={32} />
                  <span className="flex min-w-0 flex-1 flex-col text-left">
                    <span className="truncate text-sm font-semibold text-ink">{p.recos.map((r) => r || t.recoSansNom).join(' · ')}</span>
                    {/* Au doigt, pas de `title` qui s'affiche : la précision de la défense va sur deux lignes. */}
                    {p.note && <span className="truncate text-xs text-ink-dim compact:line-clamp-2 compact:whitespace-normal">{p.note}</span>}
                  </span>
                  {p.fiabilite !== undefined && <EtoilesFiabilite note={p.fiabilite} />}
                </ZoneCliquable>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h3 className="label mb-1 text-ink-dim">{t.equipeConseillee}</h3>
        <p className="mb-1.5 text-xs text-ink-dim">{t.equipeConseilleeAide}</p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3" data-equipe-conseillee>
          {equipe.map((id, i) => {
            const m = id !== null ? parCom2us.get(id) ?? null : null;
            return (
              // ⚠️ Hauteur RÉSERVÉE : la place vide (un champ) et la place remplie
              // tiennent dans la même hauteur, et placer un monstre ne fait pas
              // descendre les places suivantes (une colonne, au téléphone).
              <div key={i} className="flex min-h-[2.5rem] min-w-0 items-center">
                {id === null ? (
                  <div className="w-full min-w-0">
                    <MonsterPicker
                      monsters={publiables}
                      excludeIds={utilises}
                      placeholder={t.monstreN(i + 1)}
                      ariaLabel={t.monstreN(i + 1)}
                      jetonFocus={focus?.slot === i ? focus.n : undefined}
                      onPick={(choix) => {
                        const mon = publiables.find((x) => String(x.id) === choix);
                        if (mon?.com2usId == null) return;
                        onEquipe(placer(i, mon.com2usId));
                        const suivant = prochainFocus(focus, equipe.map((x) => x !== null), i);
                        setFocus(suivant);
                        // Le trio complet : plus de champ à remplir, le focus va à « Valider ».
                        if (!suivant) requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-valider-conseil]')?.focus());
                      }}
                    />
                  </div>
                ) : (
                  <div className="flex min-h-[2.5rem] w-full min-w-0 items-center gap-1.5 rounded-lg border border-border bg-panel px-1.5 py-1" data-place-conseil={i}>
                    <MonsterAvatar monster={m} fallback={m ? undefined : String(id)} size={26} element={false} titre={m?.name ?? null} />
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">{nomDe(id)}</span>
                    <BoutonIcone
                      // La place redevient un champ : il reprend le focus (`jetonFocus`).
                      onClick={() => {
                        onEquipe(placer(i, null));
                        setFocus({ slot: i, n: (focus?.n ?? 0) + 1 });
                      }}
                      ton="danger"
                      taille="serre"
                      icone={<X size={12} />}
                      libelle={t.retirerMonstre(nomDe(id))}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// Le second temps : où publier (serveur, salon), l'aperçu de ce que le bot postera, et
// l'issue de la publication. Exporté pour les tests de rendu.
export function CorpsPublication({
  siege,
  joueur,
  maGuilde,
  parCom2us,
  nom,
  siegeLibelle,
  discord,
  salon,
  onSalon,
  salonDuJoueurActif = false,
  onSalonDuJoueur,
  onSalonRetenu = onSalon,
  envoi,
  cr,
  serveursDepart,
}: Props & {
  nom: string;
  siegeLibelle: string;
  discord: Discord;
  salon: string | null;
  // Le geste du membre (les deux sélecteurs).
  onSalon: (id: string | null) => void;
  // Tant que le membre n'a rien choisi : le salon au nom du joueur, montré choisi
  // dès le rendu et remonté à la fenêtre (`salonDuJoueur`).
  salonDuJoueurActif?: boolean;
  onSalonDuJoueur?: (id: string | null) => void;
  // Le repli quand le salon retenu n'est plus permis : le premier de la liste.
  onSalonRetenu?: (id: string | null) => void;
  envoi: 'repos' | 'envoi' | ResultatCompteRendu;
  cr: ReturnType<typeof compteRenduDe>;
  // Les salons déjà lus (tests de rendu, où aucun effet ne tourne).
  serveursDepart?: ServeurEcriture[];
}) {
  const textes = useTraduction();
  const langue = useLangue();
  const t = textes.siegeStats.compteRendu;
  const statut = discord.etat.statut;
  const horsConnexion = statut === 'inactif' || statut === 'code';
  const [lecture, setLecture] = useState<'lecture' | 'echec' | ServeurEcriture[]>(serveursDepart ?? 'lecture');
  const { salonsEcriture } = discord;
  useEffect(() => {
    if (horsConnexion || serveursDepart) return;
    let vivant = true;
    void salonsEcriture().then((r) => {
      if (vivant) setLecture(r.ok ? r.valeur : 'echec');
    });
    return () => {
      vivant = false;
    };
  }, [horsConnexion, salonsEcriture, serveursDepart]);

  const serveurs = Array.isArray(lecture) ? lecture : [];
  const salons = serveurs.flatMap((g) => g.salons.map((c) => ({ ...c, serveur: g })));
  const invocateur = nomDuJoueur(siege, joueur);
  const duJoueur = salonDuJoueurActif ? salonDuJoueur(invocateur, salons) : null;
  const choisi = duJoueur ?? salons.find((c) => c.id === salon) ?? null;
  const idDuJoueur = duJoueur?.id ?? null;
  useEffect(() => {
    if (Array.isArray(lecture)) onSalonDuJoueur?.(idDuJoueur);
  }, [lecture, idDuJoueur, onSalonDuJoueur]);
  // Un salon retenu qui n'est plus permis : le premier de la liste.
  useEffect(() => {
    if (Array.isArray(lecture) && !choisi) onSalonRetenu(salons[0]?.id ?? null);
  }, [lecture, choisi, salons, onSalonRetenu]);
  const serveur = choisi?.serveur ?? serveurs[0] ?? null;

  const attaques = useMemo(() => attaquesDuCompteRendu(siege, joueur, maGuilde), [siege, joueur, maGuilde]);
  const issue = typeof envoi === 'object' ? envoi : null;

  return (
    <div className="flex flex-col gap-4" data-publication-compte-rendu>
      {/* Hauteur réservée : l'état de Discord change sans faire sauter l'aperçu. */}
      <div className="flex min-h-[4.5rem] flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-panel2 px-3 py-2 text-xs text-ink-dim" data-etat-discord={statut}>
        {statut === 'code' ? (
          <ConnexionParCode discord={discord} />
        ) : horsConnexion ? (
          <>
            <span className="min-w-0 flex-1 basis-56">
              {t.horsConnexion}
              <span className="mt-1 block">{textes.recosDiscord.connexion.dialogueTexte}</span>
            </span>
            {/* ⚠️ La connexion se fait ICI, sans quitter la fenêtre (demande de
                l'utilisateur) : dans l'application de bureau, le navigateur du système
                s'ouvre, puis le code s'y colle. Les notes ne bougent pas. */}
            <Bouton taille="sm" icone={<Hash size={13} />} libelle={textes.recosDiscord.connexion.bouton} onClick={() => discord.connecter()} data-connexion-discord />
          </>
        ) : lecture === 'lecture' ? (
          <span>{t.lectureSalons}</span>
        ) : lecture === 'echec' ? (
          <span>{t.erreurs.indisponible}</span>
        ) : salons.length === 0 ? (
          <span>{t.aucunSalon}</span>
        ) : (
          <>
            <label className="flex min-w-[12rem] flex-1 flex-col gap-1">
              <span className="label">{t.serveur}</span>
              <Selecteur aria-label={t.serveur} value={serveur?.id ?? ''} onChange={(e) => onSalon(serveurs.find((g) => g.id === e.target.value)?.salons[0]?.id ?? null)}>
                {serveurs.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nom}
                  </option>
                ))}
              </Selecteur>
            </label>
            <label className="flex min-w-[12rem] flex-1 flex-col gap-1">
              <span className="label">{t.salon}</span>
              <Selecteur aria-label={t.salon} value={choisi?.id ?? ''} onChange={(e) => onSalon(e.target.value)}>
                {(serveur?.salons ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.nom}
                  </option>
                ))}
              </Selecteur>
            </label>
          </>
        )}
      </div>

      {/* L'issue de la publication, ou la dernière publication. */}
      {issue?.type === 'publie' ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-good" data-issue="publie">
          {t.publie(issue.salon, issue.messages)}
          <Bouton href={issue.lien} nouvelOnglet taille="sm" fond="vide" icone={<ExternalLink size={13} aria-hidden="true" />} libelle={t.ouvrir} />
        </p>
      ) : issue ? (
        <p className="text-sm text-bad" data-issue={issue.type}>
          {t.erreurs[issue.type === 'non-connecte' ? 'nonConnecte' : issue.type === 'bot-sans-droit' ? 'botSansDroit' : issue.type]}
        </p>
      ) : cr.publie ? (
        <p className="text-xs text-ink-dim" data-deja-publie>
          {t.dejaPublie(formatDateHeure(cr.publie.date, langue, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), cr.publie.salon)}
        </p>
      ) : null}

      <section>
        <h3 className="label mb-1 text-ink-dim">{t.apercu}</h3>
        <p className="mb-1.5 text-xs text-ink-dim">{t.apercuAide}</p>
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-panel px-4 py-3" data-apercu>
          <p className="text-sm text-ink">
            <span className="font-semibold">{t.enTete(nom)}</span> · {siegeLibelle}
            <span className="block text-xs text-ink-dim">{t.publiePar}</span>
          </p>
          {cr.synthese && <p className="whitespace-pre-line text-sm text-ink">{cr.synthese}</p>}
          {/* Comme le message du bot : une attaque par entrée — son résultat, les
              petites icônes des deux équipes sur une ligne, la note dessous. */}
          {attaques.map((x, i) => {
            const note = cr.notes[cleAttaque(x)];
            const conseil = cr.conseils?.[cleAttaque(x)];
            return (
              <div key={cleAttaque(x)} className="flex flex-col gap-1" data-apercu-attaque>
                <p className="text-xs font-semibold text-ink">{t.attaqueN(i + 1, x.victoire)}</p>
                {x.monstres ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Equipe ids={x.monstres.attaque} parCom2us={parCom2us} taille={24} />
                    <Swords size={14} aria-hidden="true" className="text-ink-dim" />
                    <Equipe ids={x.monstres.defense} parCom2us={parCom2us} taille={24} />
                  </div>
                ) : (
                  <p className="text-xs text-ink-dim">{t.monstresInconnus}</p>
                )}
                {note && <p className="whitespace-pre-line text-sm text-ink">{note}</p>}
                {/* Sous la note, comme dans le message : « 💡 Conseil : » et ses icônes. */}
                {conseil && (
                  <p className="flex flex-wrap items-center gap-2 text-sm text-ink" data-apercu-conseil>
                    <Lightbulb size={14} aria-hidden="true" className="text-ink-dim" />
                    {t.conseil}
                    <Equipe ids={presents(conseil)} parCom2us={parCom2us} taille={24} />
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
