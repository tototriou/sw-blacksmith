import { Settings } from 'lucide-react';
import { SettingsList } from '../components/SettingsMenu';
import AccountImportControl from '../components/AccountImportControl';
import { useTraduction } from '../hooks/useLangue';
import { useDiscord, type RecosSynchronisees } from '../hooks/useDiscord';
import ParametresDiscord from '../components/parametres/ParametresDiscord';
import { estBureau } from '../lib/bureau';
import { hashSectionParametres, sectionsDisponibles, type SectionParametres } from '../lib/sectionsParametres';
import { Onglets } from '../ui';

// Page des RÉGLAGES (`#/parametres/<section>`), rangée en sections : Général,
// Compte et données, Discord, et Application dans l'application de bureau.
// ⚠️ **La section est dans l'adresse**, comme les onglets du Bot Discord : elle
// se partage par un lien, et le ⚙ ramène à celle qu'on a quittée.
//
// ⚠️ **Une page, pas seulement un popover.** Le menu ⚙ reste — c'est le geste
// rapide, depuis n'importe quel écran. Mais il portait sept réglages dont deux
// à texte long (l'overcap, la conservation des données), et un popover de
// 260 px n'est pas le bon endroit pour lire trois lignes d'explication. Ici,
// tout tient à l'aise et se partage par une URL.
//
// ⚠️ **La MÊME liste** (`SettingsList`) que le popover, pas une copie : deux
// listes auraient divergé au premier réglage ajouté, et personne ne s'en serait
// aperçu puisqu'on n'ouvre jamais les deux à la fois.
export default function SettingsPage({
  onClearData,
  onSauvegarderSession,
  onChargerSession,
  sauvegardeIndisponible = null,
  onKeepAccount,
  onImport,
  accountExportedAt,
  accountName,
  section = 'general',
  recos,
}: {
  section?: SectionParametres;
  // Les recommandations, que la lecture des salons Discord synchronise. Sans
  // elles (tests de rendu des autres sections), la section Discord est vide.
  recos?: RecosSynchronisees;
  onClearData?: () => void;
  onSauvegarderSession?: () => void;
  onChargerSession?: () => void;
  // Pourquoi « Sauvegarder » est désactivé (le compte se relit encore), ou
  // `null`. Le bouton reste affiché, désactivé avec cette raison en infobulle.
  sauvegardeIndisponible?: string | null;
  onKeepAccount?: () => void;
  accountExportedAt?: number | null;
  // Nom du joueur dont le compte est chargé. ⚠️ Répété ici parce que la barre
  // latérale, qui le porte au-dessus de `lg`, n'existe pas en dessous.
  accountName?: string | null;
  // ⚠️ L'import vit ICI depuis qu'il a quitté la barre supérieure : c'est un
  // geste RARE, et la barre est ce qu'on lit en permanence. À côté de l'état du
  // compte, il répond à la question qu'on vient justement de se poser —
  // « lequel est chargé ? » appelle « en charger un autre ».
  onImport: (texte: string) => void;
}) {
  const t = useTraduction().parametres;
  const sections = sectionsDisponibles(estBureau());
  // ⚠️ **Colonne CENTRÉE**, contrairement aux autres pages. Celles-ci portent
  // des grilles et des tableaux qui se lisent en largeur ; les réglages sont une
  // pile de lignes courtes « intitulé / contrôle ». Alignés à gauche dans un
  // conteneur de 1180 px, ils laissaient les deux tiers de l'écran vides à
  // droite — et l'œil devait traverser ce vide pour relier l'intitulé au
  // contrôle.
  return (
    <div className="mx-auto max-w-[620px]">
      {/* ⚠️ À la SOURIS, le titre de la page (la
          maquette), au gabarit des autres pages. Au doigt, la barre du haut
          le dit déjà. */}
      <h1 className="mb-1 hidden font-display text-xl tracking-wide text-ink lg:block">{t.titre}</h1>
      <p className="mb-4 text-sm leading-relaxed text-ink-dim">
        {t.intro}
      </p>
      <Onglets
        aria-label={t.sectionsAria}
        options={sections.map((cle) => ({ cle, libelle: t.sections[cle] }))}
        valeur={section}
        onChange={(cle) => {
          window.location.hash = hashSectionParametres(cle);
        }}
      />
      <div role="tabpanel" aria-label={t.sections[section]} className="pt-5" data-section-parametres={section}>
        {section === 'discord' ? (
          recos && <SectionDiscord recos={recos} />
        ) : (
          <>
            {/* QUEL compte est chargé, en tête de ses données : la question
                « est-ce le bon compte ? » vient avant « faut-il le garder ? ». */}
            {section === 'donnees' && (
              <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-border
                              bg-panel px-4 py-3">
                {accountName ? (
                  <>
                    <span className="h-2 w-2 flex-none rounded-full bg-good" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <span className="label">{t.compteCharge}</span>
                      <div className="truncate text-sm font-semibold text-ink">{accountName}</div>
                    </div>
                  </>
                ) : (
                  <div className="min-w-0 flex-1">
                    <span className="label">{t.compte}</span>
                    <div className="text-sm text-ink-dim">{t.aucunCompte}</div>
                  </div>
                )}
                <AccountImportControl onImport={onImport} variant="desktop" />
              </div>
            )}
            {/* ⚠️ Pas de carte ici : la liste pose ses blocs intitulés, chacun
                dans sa carte (`groupes`), aux deux formats. */}
            <SettingsList
              onClearData={onClearData}
              onSauvegarderSession={onSauvegarderSession}
              onChargerSession={onChargerSession}
              sauvegardeIndisponible={sauvegardeIndisponible}
              onKeepAccount={onKeepAccount}
              accountExportedAt={accountExportedAt}
              groupes
              section={section}
            />
          </>
        )}
      </div>
    </div>
  );
}

// Monté seulement sur la section Discord : la lecture des salons (et la
// synchronisation qui va avec) ne part qu'ici, et seulement Discord activé.
function SectionDiscord({ recos }: { recos: RecosSynchronisees }) {
  const discord = useDiscord(recos);
  return <ParametresDiscord discord={discord} />;
}
