import { memo } from 'react';
import { Github } from 'lucide-react';
import { useTraduction } from '../hooks/useLangue';
import { selonSupport } from '../lib/bureau';
import { LIEN_DISCORD, NOM_APP } from '../marque';
import { IconeNouveautes } from './IconesAtelier';
import { LogoDiscord } from './IconesSystemes';
import { CLASSE_NOM, SymboleLogo } from './Logo';

// Adresses affichées telles quelles dans le pied de page, dans toutes les langues.
const SITE_SWARFARM = 'swarfarm.com';
const SITE_GITHUB = 'github.com/tototriou';

// ⚠️ **Le pied de page de la toile : UNE rangée** (rebranding R4 —
// Le mainteneur : « le pied de page commence à être vraiment gros »). Il
// empilait cinq lignes centrées en police à chasse fixe. Au bureau :
// logo à gauche, mentions au centre, liens à droite. Au téléphone,
// une colonne centrée : logo, liens sur UNE ligne (libellés courts
// « GitHub », « Discord », ceux de la toile — à côté du logo, les
// libellés longs s'empilaient en trois lignes), mentions dessous
// (`order-last`). Police du TEXTE, plus étroite que la mono. Aucune
// phrase ni aucun lien retiré : les libellés longs restent au bureau,
// et l'infobulle garde partout la phrase entière.
//
// ⚠️ Pas de pied de page non plus sur l'Optimizer au format bureau
// dès qu'il a des colonnes : la page tient dans la fenêtre, chaque
// colonne défile seule. Sa page le dit (`data-page-fenetre`), et
// index.css retire alors ce pied (`data-pied-de-page`) ; en une
// colonne, l'Optimizer défile comme les autres pages et le garde.
const PiedDePage = memo(function PiedDePage() {
  const textes = useTraduction();
  return (
    <footer
      data-pied-de-page=""
      className="mt-16 grid grid-cols-1 justify-items-center gap-y-3 border-t border-border-soft pt-5
                 text-xs text-ink-dim lg:grid-cols-[auto_1fr_auto] lg:items-center lg:justify-items-stretch lg:gap-x-6"
    >
      {/* Le logo, en encre éteinte : une signature, pas un titre. */}
      <p className="flex items-center gap-2">
        <SymboleLogo className="h-6 w-6" />
        <span className={`${CLASSE_NOM} text-xs`}>{NOM_APP}</span>
      </p>
      {/* Mentions en encre TERTIAIRE, comme la toile : elles informent, elles
          ne doivent pas rivaliser avec le contenu (5.26 au pire). */}
      <div className="space-y-1 text-center text-ink-dimmer max-lg:order-last">
        <p>
          {selonSupport(textes.piedDePage.localNavigateur, textes.piedDePage.localMachine, textes.piedDePage.localAppareil)}
        </p>
        <p>
          {textes.piedDePage.source}{' '}
          <a href="https://swarfarm.com" target="_blank" rel="noreferrer" className="text-accent">
            {SITE_SWARFARM}
          </a>
          {/* La mention de la toile — l'app montre des images
              et des données du jeu, elle dit qu'elle n'est pas officielle. */}
          <span aria-hidden> · </span>
          <span>{textes.piedDePage.nonOfficiel}</span>
        </p>
      </div>
      {/* Signature : projet perso, code ouvert, et un contact direct pour les
          questions ou les demandes particulières.
          ⚠️ Au bureau, les trois liens EN COLONNE (le mainteneur : « met sur une
          colonne le github la version et le discord ») ; au téléphone, sur
          une ligne, inchangé. Le BLOC se cale à droite (`justify-self-end`),
          mais ses lignes s'alignent à GAUCHE (`items-start`) : alignées à
          droite, les icônes se décalaient d'un libellé à l'autre (« revois
          un peu l'affichage »).
          ⚠️ En encre secondaire, la braise au survol — comme la toile :
          trois liens en braise pesaient plus lourd que tout le pied. */}
      <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 lg:flex-col lg:items-start lg:justify-self-end lg:gap-y-0.5">
        <a
          href="https://github.com/tototriou/sw-forge"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-ink-dim hoverable:text-accent transition"
          title={textes.piedDePage.code(NOM_APP)}
        >
          <Github size={13} /> <span className="lg:hidden">{textes.piedDePage.github}</span>
          <span className="hidden lg:inline">{SITE_GITHUB}</span>
        </a>
        <a
          href="#/releases"
          className="inline-flex items-center gap-1.5 text-ink-dim hoverable:text-accent transition"
          title={textes.piedDePage.nouveautes}
        >
          <IconeNouveautes size={13} /> v{__APP_VERSION__}
        </a>
        {/* Lien vers le SERVEUR plutôt qu'un pseudo : un pseudo se recopie
            à la main et ne mène nulle part au clic. */}
        <a
          href={LIEN_DISCORD}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-ink-dim hoverable:text-accent transition"
          title={textes.piedDePage.discordAide(NOM_APP)}
        >
          <LogoDiscord size={13} /> <span className="lg:hidden">{textes.piedDePage.discord}</span>
          <span className="hidden lg:inline">{textes.piedDePage.rejoindreDiscord}</span>
        </a>
      </p>
    </footer>
  );
});

export default PiedDePage;
