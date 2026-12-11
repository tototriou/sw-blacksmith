import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Database } from 'lucide-react';
import { SettingsList } from '../components/SettingsMenu';
import AccountImportControl from '../components/AccountImportControl';
import { IconeParametres } from '../components/IconesAtelier';
import { LogoDiscord } from '../components/IconesSystemes';
import { useTraduction } from '../hooks/useLangue';
import { usePersistence } from '../hooks/usePersistence';
import { useReglagesDiscord } from '../hooks/useReglagesDiscord';
import { useDiscord, type RecosSynchronisees } from '../hooks/useDiscord';
import ParametresDiscord from '../components/parametres/ParametresDiscord';
import { estBureau } from '../lib/bureau';
import {
  hashSectionParametres,
  sectionAuBureau,
  SECTIONS_PARAMETRES,
  type SectionParametres,
} from '../lib/sectionsParametres';

// Page des RÉGLAGES (`#/parametres/<section>`), rangée en sections : Général
// (qui finit, dans l'application de bureau, par sa version et sa mise à jour),
// Compte et données, Discord.
// ⚠️ **La section est dans l'adresse** : elle se partage par un lien.
//
// ⚠️ **Deux mises en page, une par format** (docs/03-developpeur/interface/deux-formats.md) :
// - à la SOURIS, un sommaire à gauche et la section ouverte à droite ;
//   `#/parametres` seul ouvre « Général » ;
// - au DOIGT, `#/parametres` est la LISTE des sections, chacune avec ce
//   qu'elle contient ; une section s'ouvre en plein écran, avec un retour.
// La bascule est en classes `lg:` — pas de `useMediaQuery` : elle suit aussi la
// largeur d'un volet de l'écran partagé, et ne fait que masquer des blocs.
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
  section = null,
  recos,
}: {
  // `null` : aucune section dans l'adresse (`#/parametres`).
  section?: SectionParametres | null;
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
  const textes = useTraduction();
  const t = textes.parametres;
  const garder = usePersistence();
  const discord = useReglagesDiscord();
  const sections = SECTIONS_PARAMETRES;
  // Ce que la page montre à la souris ; au doigt, `section` seule décide.
  const ouverte = sectionAuBureau(section);

  const icones: Record<SectionParametres, ReactNode> = {
    general: <IconeParametres size={16} />,
    donnees: <Database size={16} />,
    discord: <LogoDiscord size={16} />,
  };
  // La ligne grise de chaque section, dans la liste du téléphone.
  const resumes: Record<SectionParametres, string> = {
    // Dans l'application de bureau, Général porte aussi sa version.
    general: estBureau() ? `${t.resumeGeneral} · ${textes.application.version(__APP_VERSION__)}` : t.resumeGeneral,
    donnees: `${accountName ?? t.aucunCompte} · ${garder ? t.donneesGardees : t.donneesNonGardees}`,
    discord: t.discord.resume(discord.favoris.length, discord.masques.length + discord.serveursMasques.length + discord.categoriesMasquees.length),
  };

  // ⚠️ **Colonne CENTRÉE**, contrairement aux autres pages. Celles-ci portent
  // des grilles et des tableaux qui se lisent en largeur ; les réglages sont une
  // pile de lignes courtes « intitulé / contrôle ». Alignés à gauche dans un
  // conteneur de 1180 px, ils laissaient les deux tiers de l'écran vides à
  // droite — et l'œil devait traverser ce vide pour relier l'intitulé au
  // contrôle. À la souris, le sommaire se pose à gauche de la colonne.
  //
  // ⚠️ C'est la COLONNE qui est centrée dans la page, pas le bloc sommaire +
  // colonne : trois pistes, la colonne entre deux `1fr` égaux, le sommaire
  // calé à droite de celui de gauche. Ce dernier ne descend pas sous la
  // largeur du sommaire (`minmax(200px,1fr)`) : quand la place manque, il
  // garde ses 200 px et c'est la piste de droite qui rétrécit — la colonne
  // n'est plus centrée, mais rien ne se chevauche.
  return (
    <div
      className="mx-auto max-w-[620px]
                 lg:grid lg:max-w-none lg:grid-cols-[minmax(200px,1fr)_minmax(0,620px)_minmax(0,1fr)] lg:gap-x-12"
    >
      <header className={`lg:col-start-2 lg:row-start-1 ${section === null ? '' : 'hidden lg:block'}`}>
        {/* ⚠️ À la SOURIS, le titre de la page (la
            maquette), au gabarit des autres pages. Au doigt, la barre du haut
            le dit déjà. */}
        <h1 className="mb-1 hidden font-display text-xl tracking-wide text-ink lg:block">{t.titre}</h1>
        <p className="mb-4 text-sm leading-relaxed text-ink-dim">{t.intro}</p>
      </header>

      {/* Le SOMMAIRE, à la souris : des destinations (liens), pas des
          onglets. L'entrée ouverte porte un fond, jamais un gras : rien ne
          bouge au clic. Collé en haut pendant qu'on fait défiler la section. */}
      <nav
        aria-label={t.sectionsAria}
        className="hidden lg:sticky lg:top-6 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:flex lg:w-[200px] lg:flex-col lg:gap-0.5 lg:self-start lg:justify-self-end lg:pt-1"
        data-sommaire-parametres
      >
        {sections.map((cle) => (
          <a
            key={cle}
            href={hashSectionParametres(cle)}
            aria-current={cle === ouverte ? 'page' : undefined}
            className={`flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-md font-medium transition-colors ${
              cle === ouverte ? 'bg-accent-soft text-accent' : 'text-ink-dim hoverable:bg-ink/5 hoverable:text-ink'
            }`}
          >
            <span className="flex flex-none items-center">{icones[cle]}</span>
            <span className="min-w-0 flex-1 truncate">{t.sections[cle]}</span>
          </a>
        ))}
      </nav>

      {/* La LISTE des sections, au doigt, quand aucune n'est choisie. */}
      {section === null && (
        <nav
          aria-label={t.sectionsAria}
          className="rounded-xl border border-border bg-panel lg:hidden"
          data-liste-parametres
        >
          {sections.map((cle) => (
            <a
              key={cle}
              href={hashSectionParametres(cle)}
              className="flex min-h-[56px] items-center gap-3 border-b border-border-soft px-3.5 py-2 last:border-0"
            >
              <span className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-panel2 text-ink-dim">
                {icones[cle]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-md font-semibold text-ink">{t.sections[cle]}</span>
                <span className="block truncate text-sm text-ink-dim">{resumes[cle]}</span>
              </span>
              <ChevronRight size={16} className="flex-none text-ink-dimmer" aria-hidden />
            </a>
          ))}
        </nav>
      )}

      <div className="lg:col-start-2 lg:row-start-2">
        {/* Au doigt, le retour à la liste et le nom de la section ouverte. */}
        {section !== null && (
          <div className="mb-4 lg:hidden">
            <a href="#/parametres" className="-ml-1 flex h-10 w-fit items-center gap-1 text-md font-semibold text-accent">
              <ChevronLeft size={18} aria-hidden />
              {t.titre}
            </a>
            <h2 className="font-display text-lg tracking-wide text-ink">{t.sections[section]}</h2>
          </div>
        )}
        {/* Sans section, au doigt, la liste suffit : la section n'est que
            pour la souris. ⚠️ Discord n'est jamais l'ouverte par défaut : sa
            lecture des salons ne part qu'une fois la section choisie. */}
        <div className={section === null ? 'hidden lg:block' : ''} data-section-parametres={ouverte}>
          {ouverte === 'discord' ? (
            recos && <SectionDiscord recos={recos} />
          ) : (
            <>
              {/* QUEL compte est chargé, en tête de ses données : la question
                  « est-ce le bon compte ? » vient avant « faut-il le garder ? ». */}
              {ouverte === 'donnees' && (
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
                section={ouverte}
              />
            </>
          )}
        </div>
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
