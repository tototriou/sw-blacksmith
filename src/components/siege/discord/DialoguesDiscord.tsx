import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink, Hash, Pencil, Undo2 } from 'lucide-react';
import { Bouton, BoutonIcone, Champ, Modale, Option, useNotifier } from '../../../ui';
import { discordBureau, type IssueCodeDiscord } from '../../../lib/bureau';
import { URL_INVITATION } from '../../../lib/discordClient';
import Segmented from '../../../ui/Segmented';
import { useLangue, useTraduction } from '../../../hooks/useLangue';
import { formatDateHeure } from '../../../i18n/format';
import { RECO_STATS, type Monster, type Reco, type RecoDeck } from '../../../types';
import type { SalonDePublication } from '../../../lib/provenancesRecos';
import { aChoisir, deckDuCote, type ChoixDeck, type ChoixFusion, type Cote, type ElementDeck, type Fusion } from '../../../lib/recoDiscord';
import { empreinteDeck, NOTE_MAX } from '../../../lib/recoShare';
import { useGestesDeck } from '../../../hooks/useGestesDeck';
import type { UseDiscord } from '../../../hooks/useDiscord';
import { DetailDeck, NoteEditor, deckLabel } from '../RecoCard';
import { LIEN_DISCORD } from '../../../marque';

// Les dialogues de la synchronisation Discord : se connecter, installer le bot,
// « Publier dans… », et la fusion d'une version arrivée sur une copie modifiée
// (docs/02-app/siege/feat-recommandations/rendu-de-la-page.md, « Discord »).
// Grammaire des modales de l'app : titre en haut à gauche, croix en haut à
// droite, actions en bas à droite, la secondaire d'abord.


export function DialogueConnexion({ onContinuer, onFermer }: { onContinuer: () => void; onFermer: () => void }) {
  const t = useTraduction().recosDiscord.connexion;
  const c = useTraduction().commun;
  return (
    <Modale onClose={onFermer} labelledBy="discord-connexion-titre" croix largeur="max-w-[440px]" titre={t.dialogueTitre}
      sousTitre={t.dialogueTexte}
      actions={<>
        <Bouton onClick={onFermer} libelle={c.annuler} />
        <Bouton onClick={onContinuer} fond="plein" ton="accent" autoFocus libelle={t.continuer} />
      </>}
    >
      <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn" data-avertissement-acces>{t.avertissement}</p>
    </Modale>
  );
}

// Application de bureau : la connexion s'est ouverte dans le navigateur du
// système ; le site y affiche un code, collé ici. Fermer le dialogue abandonne
// la connexion ; « Relancer » rouvre le navigateur (un nouveau code).
export function DialogueCodeBureau({ onValider, onRelancer, onFermer }: {
  onValider: (code: string) => Promise<IssueCodeDiscord>;
  onRelancer: () => void;
  onFermer: () => void;
}) {
  const t = useTraduction().recosDiscord.codeBureau;
  const c = useTraduction().commun;
  const [code, setCode] = useState('');
  const [erreur, setErreur] = useState<IssueCodeDiscord | null>(null);
  const [enCours, setEnCours] = useState(false);
  const valider = async () => {
    setEnCours(true);
    const issue = await onValider(code.trim());
    setEnCours(false);
    if (issue !== 'connecte') setErreur(issue);
  };
  return (
    <Modale onClose={onFermer} labelledBy="discord-code-titre" croix largeur="max-w-[460px]" titre={t.titre}
      actions={<>
        <Bouton onClick={onFermer} libelle={c.annuler} />
        <Bouton onClick={() => void valider()} disabled={!code.trim() || enCours} fond="plein" ton="accent" libelle={t.valider} />
      </>}
    >
      <CorpsCodeBureau code={code} erreur={erreur} onCode={(v) => { setCode(v); setErreur(null); }} onRelancer={() => { setCode(''); setErreur(null); onRelancer(); }} />
    </Modale>
  );
}

// Le corps, rendu seul dans les tests (la coquille passe par un portail).
export function CorpsCodeBureau({ code, erreur, onCode, onRelancer }: {
  code: string; erreur: IssueCodeDiscord | null; onCode: (v: string) => void; onRelancer: () => void;
}) {
  const t = useTraduction().recosDiscord.codeBureau;
  const message = erreur === 'invalide' ? t.invalide : erreur === 'sans-demande' ? t.sansDemande : erreur === 'indisponible' ? t.indisponible : null;
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-ink-dim">
        {t.etapes.map((e, i) => <li key={i}>{e}</li>)}
      </ol>
      <Champ
        value={code}
        onChange={(e) => onCode(e.target.value)}
        onBlur={(e) => onCode(e.target.value.trim())}
        aria-label={t.champ}
        placeholder={t.champ}
        autoFocus
        autoComplete="off"
        spellCheck={false}
        className="font-mono"
      />
      {/* Hauteur réservée : l'erreur n'écarte pas les actions. */}
      <p role="alert" className="min-h-10 text-sm text-bad">{message}</p>
      <Bouton onClick={onRelancer} fond="vide" trait="aucun" taille="sm" icone={<ExternalLink size={13} />} libelle={t.relancer} className="self-start" />
    </div>
  );
}

// La connexion en cours, dans l'application de bureau, DANS une fenêtre ouverte (le
// compte rendu d'un membre, la publication des sièges) : le code que le site affiche,
// collé sans quitter la fenêtre.
export function ConnexionParCode({ discord }: { discord: Pick<UseDiscord, 'validerCode' | 'annulerCode' | 'connecter'> }) {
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

// Site : le code à copier dans l'application de bureau, au retour d'une
// connexion qu'elle a demandée.
export function DialogueCodeSite({ code, onFermer }: { code: string; onFermer: () => void }) {
  const t = useTraduction().recosDiscord.codeSite;
  return (
    <Modale onClose={onFermer} labelledBy="discord-code-site-titre" croix largeur="max-w-[460px]" titre={t.titre}
      actions={<Bouton onClick={onFermer} libelle={useTraduction().commun.fermer} />}
    >
      <CorpsCodeSite code={code} />
    </Modale>
  );
}

export function CorpsCodeSite({ code }: { code: string }) {
  const t = useTraduction().recosDiscord.codeSite;
  const notifier = useNotifier();
  const copier = () => void navigator.clipboard.writeText(code).then(() => notifier({ message: t.copie }), () => {});
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-dim">{t.texte}</p>
      {/* Le code ouvre la connexion Discord du membre à qui détient
          l'application qui l'a demandé : qu'on le lui fasse recopier, et
          c'est sa connexion qui part. */}
      <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn" data-avertissement-code>{t.avertissement}</p>
      <Champ value={code} readOnly aria-label={t.champ} onFocus={(e) => e.target.select()} className="font-mono" data-code-bureau />
      <Bouton onClick={copier} fond="plein" ton="accent" icone={<Copy size={14} />} libelle={t.copier} className="self-start" autoFocus />
    </div>
  );
}

// L'invitation passe par le service, qui connaît l'identifiant du bot de son
// environnement. Dans l'application de bureau, la page ne connaît pas
// l'adresse du service : le processus principal ouvre le navigateur.
export function inviterLeBot() {
  const pont = discordBureau();
  if (pont) void pont.inviter();
  else window.open(URL_INVITATION, '_blank', 'noopener');
}

export function DialogueInstallation({ onFermer }: { onFermer: () => void }) {
  const t = useTraduction().recosDiscord.installation;
  return (
    <Modale onClose={onFermer} labelledBy="discord-installation-titre" croix largeur="max-w-[480px]" titre={t.titre}
      actions={<Bouton onClick={onFermer} libelle={useTraduction().commun.fermer} />}
    >
      <CorpsInstallation onInviter={inviterLeBot} />
    </Modale>
  );
}

// Le corps, rendu seul dans les tests (la coquille passe par un portail).
export function CorpsInstallation({ onInviter }: { onInviter: () => void }) {
  const t = useTraduction().recosDiscord.installation;
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-ink-dim">
        {t.etapes.map((e, i) => <li key={i}>{e}</li>)}
      </ol>
      <Bouton onClick={onInviter} fond="plein" ton="accent" icone={<ExternalLink size={14} />} libelle={t.inviter} className="self-start" data-inviter-bot />
      {/* Le guide complet : sa page change la route, qui démonte la page des
          recommandations et sa modale avec elle. */}
      <a href="#/bot-discord" className="text-sm text-accent-lisible underline" data-guide-bot>
        {t.guide}
      </a>
      <a href={LIEN_DISCORD} target="_blank" rel="noreferrer" className="text-sm text-accent-lisible underline">
        {t.question}
      </a>
    </div>
  );
}

// « Publier dans… » : les salons que le membre peut lire, avec ce que chacun
// porte déjà ; ceux où il ne peut pas écrire sont visibles, désactivés.
export function DialoguePublierDans({ reco, salons, enCours, onPublier, onFermer }: {
  reco: Reco;
  salons: SalonDePublication[];
  enCours: boolean;
  onPublier: (salon: SalonDePublication) => void;
  onFermer: () => void;
}) {
  const t = useTraduction().recosDiscord;
  const c = useTraduction().commun;
  const [choisi, setChoisi] = useState<string | null>(() => salons.find((s) => s.ecrire && !s.porte)?.salonId ?? salons.find((s) => s.ecrire)?.salonId ?? null);
  const salon = salons.find((s) => s.salonId === choisi) ?? null;
  return (
    <Modale onClose={onFermer} labelledBy="discord-publier-titre" croix largeur="max-w-[480px]"
      titre={t.publierDansDialogue.titre(reco.name || t.appareil)} sousTitre={t.publierDansDialogue.texte}
      actions={<>
        <Bouton onClick={onFermer} libelle={c.annuler} />
        <Bouton onClick={() => salon && onPublier(salon)} disabled={!salon || enCours} fond="plein" ton="accent" libelle={t.publier} />
      </>}
    >
      <ListeSalonsPublication salons={salons} choisi={choisi} onChoisir={setChoisi} />
    </Modale>
  );
}

// Le corps de « Publier dans… », rendu seul dans les tests (la coquille passe
// par un portail).
export function ListeSalonsPublication({ salons, choisi, onChoisir }: {
  salons: SalonDePublication[]; choisi: string | null; onChoisir: (salonId: string) => void;
}) {
  const t = useTraduction().recosDiscord.publierDansDialogue;
  if (salons.length === 0) return <p className="text-sm text-ink-dim">{t.aucun}</p>;
  return (
    <div className="flex flex-col gap-1.5" role="radiogroup">
      {salons.map((s) => (
        <Option
          key={s.salonId}
          onClick={() => onChoisir(s.salonId)}
          actif={choisi === s.salonId}
          disabled={!s.ecrire}
          role="radio"
          aria-checked={choisi === s.salonId}
          icone={<Hash size={15} />}
          titre={s.nomSalon}
          description={`${s.nomServeur} · ${!s.ecrire ? t.lectureSeule : s.porte ? t.porte(s.porte) : t.vide}`}
        />
      ))}
    </div>
  );
}

/* --------------------------------------------------------------------------
 * Fusion
 * ----------------------------------------------------------------------- */

const egaux = (a: RecoDeck | null, b: RecoDeck | null) => a === b;

// Ce qui a passé seul, dit en une ligne par deck : de quel côté vient ce qui
// reste. Un deck identique des deux côtés n'est pas cité.
function ligneAuto(d: ElementDeck, t: ReturnType<typeof useTraduction>['recosDiscord']['fusion']): string | null {
  if (d.resolu === undefined || egaux(d.mien, d.leur) || JSON.stringify(d.mien) === JSON.stringify(d.leur)) return null;
  if (d.resolu === null) return d.mien ? t.retireAuSalon : t.retireParToi;
  return d.resolu === d.leur ? t.versionSalon : t.taVersion;
}

export function DialogueFusion({ reco, fusion, monsters, monsterByCom2us, choixDepart, onChoix, onAppliquer, onFermer }: {
  reco: Reco;
  fusion: Fusion;
  monsters: Monster[];
  monsterByCom2us: Map<number, Monster>;
  // Ce qu'on avait déjà choisi et retouché avant « Plus tard ».
  choixDepart?: ChoixFusion;
  onChoix?: (choix: ChoixFusion) => void;
  onAppliquer: (choix: ChoixFusion) => void;
  onFermer: () => void;
}) {
  const t = useTraduction().recosDiscord;
  const langue = useLangue();
  const f = t.fusion;
  const reste = useMemo(() => aChoisir(fusion), [fusion]);
  const [choix, setChoix] = useState<ChoixFusion>(choixDepart ?? { decks: {} });
  useEffect(() => {
    onChoix?.(choix);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choix]);
  const complet = (!reste.nom || choix.nom) && (!reste.consignes || choix.consignes) && reste.decks.every((k) => choix.decks[k]);
  const attente = reco.lien?.enAttente;
  return (
    // ⚠️ Pleine hauteur dès qu'un choix se retouche : la fenêtre est centrée, l'éditeur qui
    // s'ouvre la ferait grandir et déplacerait le bouton touché.
    <Modale onClose={onFermer} labelledBy="discord-fusion-titre" croix largeur={reste.nom || reste.consignes || reste.decks.length ? 'max-w-[760px] h-[90dvh]' : 'max-w-[760px]'} titre={f.titre}
      sousTitre={attente ? f.sousTitre(formatDateHeure(new Date(attente.date), langue, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : undefined}
      actions={<>
        <Bouton onClick={onFermer} libelle={f.plusTard} />
        <Bouton onClick={() => onAppliquer(choix)} disabled={!complet} title={complet ? undefined : f.manque} fond="plein" ton="accent" libelle={f.appliquer} />
      </>}
    >
      <CorpsFusion fusion={fusion} choix={choix} onChoix={setChoix} monsters={monsters} monsterByCom2us={monsterByCom2us} />
    </Modale>
  );
}

// Le corps de la fusion : chaque élément à choisir, puis ce qui a passé seul,
// les deux versions côte à côte (l'une sous l'autre au téléphone). Rendu seul
// dans les tests.
// ⚠️ **Une version se retouche ICI** (✎, qui la choisit aussi) : un deck avec l'éditeur des
// cartes, sous ses deux versions ; un texte à sa place. Un élément à la fois.
export function CorpsFusion({ fusion, choix, onChoix, monsters, monsterByCom2us, editionDepart = null }: {
  fusion: Fusion;
  choix: ChoixFusion;
  onChoix: (c: (avant: ChoixFusion) => ChoixFusion) => void;
  monsters: Monster[];
  monsterByCom2us: Map<number, Monster>;
  // Les tests de rendu ouvrent une édition.
  editionDepart?: { cle: string; cote: Cote } | null;
}) {
  const f = useTraduction().recosDiscord.fusion;
  const reste = aChoisir(fusion);
  const setChoix = onChoix;
  const [edition, setEdition] = useState(editionDepart);
  const enEdition = (cle: string, cote: Cote) => edition?.cle === cle && edition.cote === cote;
  const auto = fusion.decks.flatMap((d) => {
    const quoi = ligneAuto(d, f);
    const deck = d.resolu ?? d.mien ?? d.leur;
    return quoi && deck ? [`${deckLabel(deck, monsterByCom2us, 0)} : ${quoi}`] : [];
  });
  const nbChoix = (reste.nom ? 1 : 0) + (reste.consignes ? 1 : 0) + reste.decks.length;
  const optionsTexte = [{ key: 'mien' as const, label: f.mien }, { key: 'leur' as const, label: f.leur }];
  const optionsDeck = [{ key: 'mien' as ChoixDeck, label: f.mien }, { key: 'leur' as ChoixDeck, label: f.leur }, { key: 'les-deux' as ChoixDeck, label: f.lesDeux }];
  const titres: Record<Cote, string> = { mien: f.mien, leur: f.leur };

  const texte = (titre: string, e: { mien: string; leur: string }, cle: 'nom' | 'consignes') => {
    const choisir = (v: Cote) => {
      setChoix((c) => ({ ...c, [cle]: v }));
      if (!enEdition(cle, v)) setEdition((x) => (x?.cle === cle ? null : x));
    };
    const ecrire = (cote: Cote, v: string) => setChoix((c) => ({ ...c, textes: { ...c.textes, [cle]: { ...c.textes?.[cle], [cote]: v } } }));
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border-soft bg-panel2 p-2.5" data-choix-fusion={cle}>
        <div className="flex flex-wrap items-center gap-2">
          <b className="text-sm text-ink">{titre}</b>
          <span className="flex-1" />
          <Segmented value={choix[cle] ?? null} onChange={(v) => choisir(v as Cote)} options={optionsTexte} />
        </div>
        <div className="grid gap-2 lg:grid-cols-2">
          {COTES.map((cote) => {
            const valeur = choix.textes?.[cle]?.[cote] ?? e[cote];
            const ouvert = enEdition(cle, cote);
            return (
              <Version
                key={cote}
                titre={titres[cote]}
                texte={valeur || f.vide}
                retenue={choix[cle] === cote}
                edition={{
                  ouverte: ouvert,
                  modifiee: choix.textes?.[cle]?.[cote] !== undefined && choix.textes[cle]![cote] !== e[cote],
                  onBasculer: () => {
                    if (!ouvert) setChoix((c) => ({ ...c, [cle]: cote }));
                    setEdition(ouvert ? null : { cle, cote });
                  },
                  onAnnuler: () => ecrire(cote, e[cote]),
                }}
              >
                {ouvert && (cle === 'nom' ? (
                  <Champ value={valeur} maxLength={60} aria-label={titre} onChange={(ev) => ecrire(cote, ev.target.value)} onBlur={(ev) => ecrire(cote, ev.target.value.trim())} />
                ) : (
                  <NoteEditor value={valeur} max={NOTE_MAX} rows={4} label={titre} placeholder="" onChange={(v) => ecrire(cote, v)} />
                ))}
              </Version>
            );
          })}
        </div>
      </div>
    );
  };

  return (
      <div className="flex flex-col gap-3 text-sm" data-dialogue-fusion>
        {nbChoix === 0 ? <p className="text-ink-dim">{f.rien}</p> : <b className="text-ink">{f.aChoisir(nbChoix)}</b>}
        {reste.nom && texte(f.nom, fusion.nom, 'nom')}
        {reste.consignes && texte(f.consignes, fusion.consignes, 'consignes')}
        {fusion.decks.filter((d) => d.resolu === undefined).map((d) => {
          const retenu = (cote: Cote) => choix.decks[d.cle] === cote || choix.decks[d.cle] === 'les-deux';
          const choisir = (v: ChoixDeck) => {
            setChoix((c) => ({ ...c, decks: { ...c.decks, [d.cle]: v } }));
            setEdition((x) => (x?.cle === d.cle && v !== 'les-deux' && x.cote !== v ? null : x));
          };
          const coteEdite = COTES.find((cote) => enEdition(d.cle, cote) && retenu(cote));
          const deckEdite = coteEdite && deckDuCote(d, coteEdite, choix);
          return (
            <div key={d.cle} className="flex flex-col gap-2 rounded-lg border border-border-soft bg-panel2 p-2.5" data-choix-fusion={d.cle}>
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-sm text-ink">{deckLabel((d.mien ?? d.leur)!, monsterByCom2us, 0)}</b>
                <span className="flex-1" />
                <Segmented value={choix.decks[d.cle] ?? null} onChange={(v) => choisir(v as ChoixDeck)} options={optionsDeck} />
              </div>
              <div className="grid gap-2 lg:grid-cols-2">
                {COTES.map((cote) => (
                  <Version
                    key={cote}
                    titre={titres[cote]}
                    deck={deckDuCote(d, cote, choix)}
                    monsterByCom2us={monsterByCom2us}
                    absent={f.absent}
                    retenue={retenu(cote)}
                    edition={d[cote] === null ? undefined : {
                      ouverte: coteEdite === cote,
                      modifiee: choix.edites?.[d.cle]?.[cote] !== undefined && empreinteDeck(choix.edites[d.cle][cote]!) !== empreinteDeck(d[cote]!),
                      onBasculer: () => {
                        const ouvrir = coteEdite !== cote;
                        // « Les deux » les garde toutes les deux : on n'en retouche qu'une à la fois.
                        if (ouvrir && !retenu(cote)) choisir(cote);
                        setEdition(ouvrir ? { cle: d.cle, cote } : null);
                      },
                      onAnnuler: () => setChoix((c) => {
                        const { [cote]: _retouche, ...reste } = c.edites?.[d.cle] ?? {};
                        return { ...c, edites: { ...c.edites, [d.cle]: reste } };
                      }),
                    }}
                  />
                ))}
              </div>
              {coteEdite && deckEdite && (
                <EditionDeck
                  key={coteEdite}
                  deck={deckEdite}
                  monsters={monsters}
                  monsterByCom2us={monsterByCom2us}
                  onChange={(fn) => setChoix((c) => {
                    const avant = deckDuCote(d, coteEdite, c);
                    return avant ? { ...c, edites: { ...c.edites, [d.cle]: { ...c.edites?.[d.cle], [coteEdite]: fn(avant) } } } : c;
                  })}
                />
              )}
            </div>
          );
        })}
        {/* Ce qui a passé seul, APRÈS ce qui attend un choix. */}
        {auto.length > 0 && (
          <div>
            <b className="text-ink">{f.auto(auto.length)}</b>
            <ul className="mt-1 list-disc pl-5 text-ink-dim">{auto.map((l, i) => <li key={i}>{l}</li>)}</ul>
          </div>
        )}
      </div>
  );
}

const COTES: Cote[] = ['mien', 'leur'];

// Le deck retenu, dans l'éditeur des cartes. Rien n'est écrit dans la recommandation avant
// « Appliquer la fusion ».
function EditionDeck({ deck, monsters, monsterByCom2us, onChange }: {
  deck: RecoDeck;
  monsters: Monster[];
  monsterByCom2us: Map<number, Monster>;
  onChange: (fn: (d: RecoDeck) => RecoDeck) => void;
}) {
  const dernier = useRef(onChange);
  dernier.current = onChange;
  const gestes = useGestesDeck(useCallback((_id: string, _deck: number, fn: (d: RecoDeck) => RecoDeck) => dernier.current(fn), []));
  const reco = useMemo<Reco>(() => ({ id: 'fusion', origin: 'mine', name: '', author: '', note: '', decks: [deck] }), [deck]);
  return (
    <div className="rounded-lg border border-border-soft bg-panel p-2.5" data-edition-fusion>
      <DetailDeck reco={reco} deck={deck} deckIndex={0} monsters={monsters} monsterByCom2us={monsterByCom2us} match={null} editing hit={null} recos={gestes} />
    </div>
  );
}

// Une version d'un élément : un texte, ou le résumé d'un deck (monstres,
// stats visées, consignes). `children` : son champ, pendant qu'on le retouche.
function Version({ titre, texte, deck, monsterByCom2us, absent, retenue, edition, children }: {
  titre: string; texte?: string; deck?: RecoDeck | null; monsterByCom2us?: Map<number, Monster>; absent?: string;
  retenue: boolean;
  // Absent : rien à retoucher (un deck retiré).
  edition?: { ouverte: boolean; modifiee: boolean; onBasculer: () => void; onAnnuler: () => void };
  children?: ReactNode;
}) {
  const { jeu, carteReco: cr, recosDiscord: { fusion: f } } = useTraduction();
  return (
    <div className={`flex min-w-0 flex-col gap-1 rounded-lg border bg-panel px-2.5 py-2 text-xs text-ink ${retenue ? 'border-accent' : 'border-border-soft'}`} data-version-retenue={retenue || undefined}>
      <div className="flex items-center gap-1">
        <span className="label">{titre}</span>
        <span className="flex-1" />
        {edition && (
          <>
            {/* Place réservée : rien ne bouge quand « Annuler » apparaît. */}
            <BoutonIcone
              onClick={edition.onAnnuler}
              icone={<Undo2 size={13} />}
              libelle={cr.annulerModifs}
              className={edition.modifiee ? '' : 'invisible'}
              tabIndex={edition.modifiee ? undefined : -1}
              aria-hidden={edition.modifiee ? undefined : true}
            />
            <BoutonIcone
              onClick={edition.onBasculer}
              aria-pressed={edition.ouverte}
              icone={edition.ouverte ? <Check size={14} className="text-star" /> : <Pencil size={13} />}
              libelle={edition.ouverte ? f.terminer(titre) : f.editer(titre)}
            />
          </>
        )}
      </div>
      {children || (texte !== undefined ? <span className="whitespace-pre-wrap">{texte}</span>
        : !deck ? <span className="text-ink-dim">{absent}</span>
        : (
          <>
            {deck.slots.filter((s) => s.com2usId != null).map((s, i) => {
              // Les stats sous leur nom du jeu, dans l'ordre de la carte.
              const stats = RECO_STATS.filter((st) => (s.stats[st.key] ?? 0) > 0)
                .map((st) => `${jeu.stats[st.key]} ≥ ${s.stats[st.key]}${st.suffix}`).join(', ');
              return <span key={i}>{monsterByCom2us?.get(s.com2usId!)?.name ?? s.name}{s.tour !== undefined ? ` (${cr.tour(s.tour)})` : ''}{stats ? ` : ${stats}` : ''}</span>;
            })}
            {deck.note && <span className="text-ink-dim">« {deck.note} »</span>}
          </>
        ))}
    </div>
  );
}
