import { useState } from 'react';
import { ChevronDown, Eye, EyeOff, Hash, HelpCircle, LayoutList, Link, LogOut, RefreshCw, Smartphone, Star, AlertTriangle } from 'lucide-react';
import type { ArbreMasquees } from '../../../lib/recosMasquees';
import { Bouton, BoutonIcone, ZoneCliquable } from '../../../ui';
import { useTraduction } from '../../../hooks/useLangue';
import { memeProvenance, type EtatAffiche, type GroupeServeur, type Provenance } from '../../../lib/provenancesRecos';
import { nomCourtSalon } from '../../../lib/salonsDiscord';
import type { EtatDiscord } from '../../../hooks/useDiscord';
import type { Reco } from '../../../types';

// Les provenances de la page Recommandations : « Toutes les recommandations »,
// « Sur cet appareil », « Suivis » (dès qu'un salon est lié), « Favoris »
// (application de bureau), puis un groupe
// par serveur Discord et ses salons, et le
// compte Discord en pied. À l'ordinateur, une COLONNE à gauche du contenu ; au
// téléphone, le même bloc en tête de la page, à plat
// (docs/02-app/siege/feat-recommandations/rendu-de-la-page.md).

// Mêmes jetons que les pastilles de statut des decks (`PASTILLE_STATUT`,
// RecoCard.tsx) : fond doux du ton, texte du ton, sans contour.
const TON_ETAT: Record<EtatAffiche, string> = {
  'a-jour': 'bg-good-soft text-good',
  modifiee: 'bg-warn-soft text-warn',
  conflit: 'bg-bad-soft text-bad',
  'lecture-seule': 'bg-panel2 text-ink-dim',
};
const POINT_ETAT: Record<EtatAffiche, string> = { 'a-jour': 'bg-good', modifiee: 'bg-warn', conflit: 'bg-bad', 'lecture-seule': 'hidden' };

export function PastilleEtat({ etat }: { etat: EtatAffiche }) {
  const t = useTraduction().recosDiscord;
  return (
    <span data-etat-salon={etat} className={`inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-micro font-semibold ${TON_ETAT[etat]}`}>
      <span className={`h-1.5 w-1.5 flex-none rounded-full ${POINT_ETAT[etat]}`} aria-hidden />
      {t.etats[etat]}
    </span>
  );
}

export interface PropsProvenances {
  groupes: GroupeServeur[];
  compteToutes: number;
  compteAppareil: number;
  compteSuivis: number;
  compteFavoris: number;
  // Les recommandations masquées (lib/recosMasquees.ts) : leur compte, les serveurs
  // masqués en entier, et les gestes de masquer ou réafficher un serveur.
  compteMasquees: number;
  arbreMasquees: ArbreMasquees;
  // Réafficher une recommandation de l'appareil, ou un salon (sa recommandation).
  onAfficherReco: (reco: Reco) => void;
  onMasquerServeur: (serveurId: string) => void;
  // Masquer un salon : sa recommandation (un salon = une recommandation).
  onMasquerSalon: (reco: Reco) => void;
  onAfficherServeur: (serveurId: string) => void;
  provenance: Provenance;
  onChoisir: (p: Provenance) => void;
  discord: EtatDiscord;
  // Application de bureau : les étoiles de favoris.
  favoris: boolean;
  onFavori: (salonId: string) => void;
  onConnecter: () => void;
  onActualiser: () => void;
  onDeconnecter: () => void;
  onAideInstallation: () => void;
  // Au doigt : lignes de 40 px.
  auDoigt?: boolean;
}

// `action` : un bouton au bout de la ligne, HORS de la zone qui choisit la provenance
// (un bouton dans un bouton serait invalide) — masquer un salon.
// `titre` : le nom entier en infobulle, quand `nom` en montre une partie.
function Ligne({ choisie, onClick, icone, nom, titre, fin, auDoigt, favori, action, etendue }: {
  choisie: boolean; onClick: () => void; icone: React.ReactNode; nom: string; titre?: string; fin?: React.ReactNode; auDoigt?: boolean; favori?: React.ReactNode; action?: React.ReactNode;
  // Une ligne qui déplie une liste (« Masquées ») : dépliée ou non.
  etendue?: boolean;
}) {
  return (
    <div className={`flex items-center gap-1 rounded-lg ${choisie ? 'bg-accent-soft' : 'hoverable:bg-panel2'} ${action ? 'pr-1' : ''}`}>
      {favori}
      <ZoneCliquable
        onClick={onClick}
        aria-current={choisie || undefined}
        aria-expanded={etendue}
        className={`flex min-w-0 flex-1 items-center gap-2 px-2 text-left text-sm ${auDoigt ? 'min-h-10' : 'min-h-8'} ${
          choisie ? 'font-semibold text-accent-lisible' : 'text-ink'
        }`}
      >
        <span className="flex-none text-ink-dim" aria-hidden>{icone}</span>
        {/* Tronqué dans une colonne étroite : le nom entier en infobulle. */}
        <span className="min-w-0 flex-1 truncate" title={titre ?? nom}>{nom}</span>
        {fin}
      </ZoneCliquable>
      {action}
    </div>
  );
}

const Compteur = ({ n }: { n: number }) => (
  <span className="flex-none rounded-full border border-border-soft px-1.5 font-mono text-micro text-ink-dim">{n}</span>
);

// La liste elle-même : commune à la colonne et à la feuille du téléphone.
export function ListeProvenances(p: PropsProvenances) {
  const t = useTraduction().recosDiscord;
  return (
    <div className="flex flex-col gap-0.5" role="list" aria-label={t.provenances}>
      <Ligne auDoigt={p.auDoigt} choisie={p.provenance.type === 'toutes'} onClick={() => p.onChoisir({ type: 'toutes' })}
        icone={<LayoutList size={14} />} nom={t.toutes} fin={<Compteur n={p.compteToutes} />} />
      <Ligne auDoigt={p.auDoigt} choisie={p.provenance.type === 'appareil'} onClick={() => p.onChoisir({ type: 'appareil' })}
        icone={<Smartphone size={14} />} nom={t.appareil} fin={<Compteur n={p.compteAppareil} />} />
      {/* « Suivis » : les recommandations liées à un salon, tous salons
          confondus. Seulement quand la colonne a des salons, comme leurs
          groupes : aucun clic de la colonne ne la fait paraître ni
          disparaître (on détache depuis la carte). */}
      {p.groupes.length > 0 && (
        <Ligne auDoigt={p.auDoigt} choisie={p.provenance.type === 'suivis'} onClick={() => p.onChoisir({ type: 'suivis' })}
          icone={<Link size={14} />} nom={t.suivis} fin={<Compteur n={p.compteSuivis} />} />
      )}
      {/* « Favoris » : les recommandations des salons étoilés. ⚠️ Toujours
          là quand les favoris existent (application de bureau), même à 0 :
          apparaître à la première étoile, ou disparaître à la dernière
          retirée, décalerait les salons sous le clic de l'étoile. */}
      {p.favoris && (
        <Ligne auDoigt={p.auDoigt} choisie={p.provenance.type === 'favoris'} onClick={() => p.onChoisir({ type: 'favoris' })}
          icone={<Star size={14} />} nom={t.favoris} fin={<Compteur n={p.compteFavoris} />} />
      )}
      {p.groupes.map((g) => (
        <div key={g.serveurId} className="mt-2 flex flex-col gap-0.5" data-serveur={g.serveurId}>
          <div className="flex items-center gap-1.5 px-2 pb-0.5 label">
            <span className="min-w-0 truncate" title={g.nom}>{g.nom}</span>
            {g.botAdmin && (
              <span title={t.botAdmin} aria-label={t.botAdmin} className="flex-none text-warn"><AlertTriangle size={12} /></span>
            )}
            {/* Masquer le serveur entier : ses salons quittent la colonne et ses
                recommandations passent dans « Masquées ». Au bout de l'en-tête. */}
            <BoutonIcone
              onClick={() => p.onMasquerServeur(g.serveurId)}
              taille="serre"
              icone={<EyeOff size={12} />}
              libelle={t.masquerServeur(g.nom)}
              className="ml-auto flex-none normal-case"
              data-masquer-serveur={g.serveurId}
            />
          </div>
          {g.salons.map((l) => {
            const salon: Provenance = { type: 'salon', salonId: l.salonId };
            return (
              <Ligne
                key={l.salonId}
                auDoigt={p.auDoigt}
                choisie={memeProvenance(p.provenance, salon)}
                onClick={() => p.onChoisir(salon)}
                icone={<Hash size={14} />}
                // Sans le préfixe commun `blacksmith-reco-` : la partie qui distingue les salons.
                nom={nomCourtSalon(l.nom)}
                titre={l.nom}
                fin={<PastilleEtat etat={l.etat} />}
                favori={p.favoris ? (
                  <BoutonIcone
                    onClick={() => p.onFavori(l.salonId)}
                    taille="serre"
                    icone={<Star size={13} className={l.favori ? 'fill-accent text-accent' : ''} />}
                    libelle={l.favori ? t.retirerFavori : t.favori}
                    aria-pressed={l.favori}
                    className="ml-1 flex-none"
                  />
                ) : undefined}
                // Masquer CE salon, au bout de sa ligne — comme le serveur entier depuis son en-tête.
                action={(
                  <BoutonIcone
                    onClick={() => p.onMasquerSalon(l.reco)}
                    taille="serre"
                    icone={<EyeOff size={12} />}
                    libelle={t.masquerSalon(l.nom)}
                    className="flex-none"
                    data-masquer-salon={l.salonId}
                  />
                )}
              />
            );
          })}
        </div>
      ))}
      {p.compteMasquees > 0 && <ListeMasquees {...p} />}
    </div>
  );
}

// « Masquées » : EN BAS de la liste, seulement s'il y en a — paraître ou disparaître ne
// déplace rien au-dessus. ⚠️ **Une liste déroulante, repliée par défaut** (décision de
// l'utilisateur, comme les sections du menu de gauche) : un clic sur « Masquées » choisit
// la provenance et la déplie — les recommandations de l'appareil masquées, puis chaque
// serveur et ses salons masqués, chacun avec « Afficher ». ⚠️ « Afficher » sur un salon le
// rend visible quelle que soit la façon dont il est masqué (lui-même, son serveur, les deux).
// Exporté pour les tests de rendu, qui la rendent dépliée (`ouverteDepart`).
export function ListeMasquees({ ouverteDepart = false, ...p }: PropsProvenances & { ouverteDepart?: boolean }) {
  const t = useTraduction().recosDiscord;
  const [ouverte, setOuverte] = useState(ouverteDepart);
  const afficher = (libelle: string, onClick: () => void, cle: string) => (
    <BoutonIcone onClick={onClick} taille="serre" icone={<Eye size={12} />} libelle={libelle} className="flex-none" data-afficher={cle} />
  );
  const { appareil, serveurs } = p.arbreMasquees;
  return (
    <div className="mt-2 flex flex-col gap-0.5 border-t border-border-soft pt-2" data-provenance-masquees>
      <Ligne
        auDoigt={p.auDoigt}
        choisie={p.provenance.type === 'masquees'}
        etendue={ouverte}
        onClick={() => {
          setOuverte((o) => !o);
          p.onChoisir({ type: 'masquees' });
        }}
        icone={<EyeOff size={14} />}
        nom={t.masquees}
        fin={(
          <>
            <Compteur n={p.compteMasquees} />
            <ChevronDown size={14} aria-hidden className={`flex-none text-ink-dim transition-transform ${ouverte ? '' : '-rotate-90'}`} />
          </>
        )}
      />
      {ouverte && (
        <ul className="ml-3 flex flex-col gap-0.5 border-l border-border-soft pl-2" data-arbre-masquees>
          {appareil.length > 0 && (
            <li className="flex flex-col gap-0.5">
              <span className="label px-1 pt-1">{t.appareil}</span>
              {appareil.map((r) => (
                <div key={r.id} className="flex items-center gap-1.5 pl-2 text-xs text-ink-dim" data-masquee-appareil={r.id}>
                  <Smartphone size={12} className="flex-none" aria-hidden />
                  <span className="min-w-0 flex-1 truncate" title={r.name}>{r.name}</span>
                  {afficher(t.afficherReco(r.name), () => p.onAfficherReco(r), r.id)}
                </div>
              ))}
            </li>
          )}
          {serveurs.map((s) => (
            <li key={s.serveurId} className="flex flex-col gap-0.5" data-serveur-masque={s.serveurId}>
              <span className="flex items-center gap-1.5 px-1 pt-1">
                <span className="label min-w-0 flex-1 truncate" title={s.nom}>{s.nom}</span>
                {/* Un serveur masqué en entier se réaffiche d'un geste. */}
                {s.entier && afficher(t.afficherServeur(s.nom), () => p.onAfficherServeur(s.serveurId), s.serveurId)}
              </span>
              {s.salons.map((c) => (
                <div key={c.salonId} className="flex items-center gap-1.5 pl-2 text-xs text-ink-dim" data-salon-masque={c.salonId}>
                  <Hash size={12} className="flex-none" aria-hidden />
                  <span className="min-w-0 flex-1 truncate" title={c.nom}>{nomCourtSalon(c.nom)}</span>
                  {afficher(t.afficherSalon(c.nom), () => p.onAfficherReco(c.reco), c.salonId)}
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Le compte Discord, en pied : connecté (qui, Actualiser, Se déconnecter), ou
// l'encart de connexion.
export function CompteDiscord(p: PropsProvenances) {
  const t = useTraduction().recosDiscord;
  const d = p.discord;
  const connecte = d.statut === 'connecte' || (d.statut === 'lecture' && d.utilisateur) || (d.statut === 'indisponible' && d.utilisateur);
  if (connecte && d.utilisateur) {
    const minutes = d.luA ? Math.floor((Date.now() - d.luA) / 60000) : null;
    return (
      <div className="flex flex-col gap-1 px-1" data-compte-discord="connecte">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-accent-soft text-micro font-bold text-accent-lisible" aria-hidden>
            {d.utilisateur.nom.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm text-ink">{d.utilisateur.nom}</span>
          {/* Connecté aussi, un admin peut vouloir installer le bot ailleurs. */}
          <BoutonIcone onClick={p.onAideInstallation} taille="serre" icone={<HelpCircle size={13} />} libelle={t.connexion.installer} />
          <BoutonIcone onClick={p.onActualiser} disabled={d.statut === 'lecture'} taille="serre"
            icone={<RefreshCw size={13} className={d.statut === 'lecture' ? 'animate-spin motion-reduce:animate-none' : ''} />}
            libelle={t.compte.actualiserAide} />
          <BoutonIcone onClick={p.onDeconnecter} taille="serre" icone={<LogOut size={13} />} libelle={t.compte.deconnecter} />
        </div>
        <span className="text-micro text-ink-dim">
          {d.statut === 'lecture' ? t.compte.lecture : minutes != null ? t.compte.lusIlYa(minutes) : ''}
        </span>
        {/* Application de bureau sans chiffrement sûr (Linux sans trousseau). */}
        {!d.conservable && <span className="text-micro text-warn" data-connexion-non-gardee>{t.compte.nonGardee}</span>}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border bg-panel2 p-2.5 text-xs text-ink-dim" data-compte-discord="deconnecte">
      <b className="text-sm text-ink">{t.connexion.titre}</b>
      <span>{t.connexion.texte}</span>
      <Bouton onClick={p.onConnecter} fond="plein" ton="accent" taille={p.auDoigt ? 'md' : 'sm'} pleineLargeur libelle={t.connexion.bouton} />
      <Bouton onClick={p.onAideInstallation} fond="vide" trait="aucun" taille="sm" icone={<HelpCircle size={13} />} libelle={t.connexion.installer} />
    </div>
  );
}

// À l'ordinateur : la colonne, à gauche du contenu.
export function ColonneProvenances(p: PropsProvenances) {
  return (
    <aside className="flex flex-col gap-2 rounded-xl border border-border-soft bg-panel p-2" data-colonne-provenances>
      <ListeProvenances {...p} />
      <div className="mt-1 border-t border-border-soft pt-2">
        <CompteDiscord {...p} />
      </div>
    </aside>
  );
}

// Au téléphone : la même liste et le même compte, EN TÊTE de la page et à
// plat — aucun sélecteur à dérouler (choix du mainteneur, 2026-11-10) : la
// provenance choisie et les autres se voient d'un coup d'œil.
export function ProvenancesTelephone(p: PropsProvenances) {
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-border-soft bg-panel p-2" data-provenances-telephone>
      <ListeProvenances {...p} auDoigt />
      <div className="mt-1 border-t border-border-soft pt-2">
        <CompteDiscord {...p} auDoigt />
      </div>
    </section>
  );
}
