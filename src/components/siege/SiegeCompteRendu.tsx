// Siège › Statistiques › Membre › Détail › « Compte rendu » : une fenêtre EN DEUX
// TEMPS (décision de l'utilisateur) — écrire, puis publier sur Discord
// (docs/02-app/siege/statistiques.md § « Le compte rendu d'un membre »). Le calcul :
// src/lib/compteRenduSiege.ts ; le message, mis en forme par le service :
// api/_source/service/compteRendu.ts.

import { useEffect, useId, useMemo, useState } from 'react';
import { ExternalLink, Hash, Send, Swords } from 'lucide-react';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { useComptesRendusSiege } from '../../hooks/useComptesRendusSiege';
import { useStickyState } from '../../hooks/useStickyState';
import type { UseDiscord } from '../../hooks/useDiscord';
import { formatDateHeure } from '../../i18n/format';
import {
  attaquesDuCompteRendu,
  cleAttaque,
  compteRenduAPublier,
  compteRenduDe,
  NOTE_MAX,
  rienAPublier,
  SYNTHESE_MAX,
} from '../../lib/compteRenduSiege';
import type { ResultatCompteRendu, ServeurEcriture } from '../../lib/discordClient';
import type { IssueCodeDiscord } from '../../lib/bureau';
import { CorpsCodeBureau } from './discord/DialoguesDiscord';
import { nomDuJoueur, type InfoGuilde, type SiegeReleve } from '../../lib/siegeStatistiques';
import { Bouton, Modale, Selecteur, ZoneTexte } from '../../ui';
import { CarteCombat } from './SiegeCombat';
import { Equipe, type ParCom2us } from './SiegeStatsElements';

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
  onClose,
  ...props
}: Props & { libelleSiege: (x: SiegeReleve) => string; discord: Discord; onClose: () => void }) {
  const textes = useTraduction();
  const s = textes.siegeStats;
  const t = s.compteRendu;
  const id = useId();
  const edition = useComptesRendusSiege();
  const [etape, setEtape] = useState<'ecrire' | 'publier'>('ecrire');
  const [salon, setSalon] = useStickyState<string | null>('siege.compteRendu.salon', null);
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
  return (
    <Modale
      onClose={onClose}
      labelledBy={id}
      titre={etape === 'ecrire' ? t.titre(nom) : t.titrePublier(nom)}
      sousTitre={siegeLibelle}
      croix
      largeur="max-w-[1040px]"
      padding="p-4"
      actions={
        etape === 'ecrire' ? (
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
      {etape === 'ecrire' ? (
        <CorpsCompteRendu {...props} edition={edition} />
      ) : (
        <CorpsPublication {...props} nom={nom} siegeLibelle={siegeLibelle} discord={discord} salon={salon} onSalon={setSalon} envoi={envoi} cr={cr} />
      )}
    </Modale>
  );
}

// Le premier temps : la synthèse, puis chaque attaque et sa note. Exporté pour les
// tests de rendu : la modale, montée dans `<body>`, ne se rend pas côté serveur.
export function CorpsCompteRendu({ siege, joueur, maGuilde, guildes, parCom2us, edition }: Props & { edition: EditionCompteRendu }) {
  const t = useTraduction().siegeStats.compteRendu;
  const { comptesRendus, ecrireSynthese, ecrireNote } = edition;
  const attaques = useMemo(() => attaquesDuCompteRendu(siege, joueur, maGuilde), [siege, joueur, maGuilde]);
  const cr = compteRenduDe(comptesRendus, siege.matchId, joueur);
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
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// La connexion en cours, dans l'application de bureau : le code que le site affiche,
// collé ici — le corps du dialogue de la page Recommandations, sans quitter la fenêtre.
function ConnexionParCode({ discord }: { discord: Discord }) {
  const textes = useTraduction();
  const [code, setCode] = useState('');
  const [erreur, setErreur] = useState<IssueCodeDiscord | null>(null);
  const [enCours, setEnCours] = useState(false);
  const valider = async () => {
    setEnCours(true);
    const issue = await discord.validerCode(code.trim());
    setEnCours(false);
    if (issue !== 'connecte') setErreur(issue);
  };
  return (
    <div className="flex w-full flex-col gap-2" data-code-discord>
      <CorpsCodeBureau code={code} erreur={erreur} onCode={(v) => { setCode(v); setErreur(null); }} onRelancer={() => { setCode(''); setErreur(null); discord.connecter(); }} />
      <div className="flex flex-wrap justify-end gap-2">
        <Bouton taille="sm" fond="vide" trait="plein" libelle={textes.commun.annuler} onClick={discord.annulerCode} />
        <Bouton taille="sm" ton="accent" fond="plein" libelle={textes.recosDiscord.codeBureau.valider} disabled={!code.trim() || enCours} onClick={() => void valider()} />
      </div>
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
  envoi,
  cr,
  serveursDepart,
}: Props & {
  nom: string;
  siegeLibelle: string;
  discord: Discord;
  salon: string | null;
  onSalon: (id: string | null) => void;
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
  const choisi = salons.find((c) => c.id === salon) ?? null;
  // Un salon retenu qui n'est plus permis : le premier de la liste.
  useEffect(() => {
    if (Array.isArray(lecture) && !choisi) onSalon(salons[0]?.id ?? null);
  }, [lecture, choisi, salons, onSalon]);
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
            <Bouton taille="sm" icone={<Hash size={13} />} libelle={textes.recosDiscord.connexion.bouton} onClick={discord.connecter} data-connexion-discord />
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
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
