import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Gauge, Wand2, Upload, Download, RefreshCw } from 'lucide-react';
import { IconeDefense, IconeOffense, IconeOptimizer } from '../IconesAtelier';
import { Monster, ElementKey, SiegeTeam as SiegeTeamData } from '../../types';
import { LoadState } from '../../hooks/useMonsters';
import { CoteArene, estDimension, SiegeSide, UseSiegeState } from '../../hooks/useSiegeState';
import { useStickyState } from '../../hooks/useStickyState';
import SiegeTeam from './SiegeTeam';
import SpeedTuneModale from '../outils/SpeedTuneModale';
import CreateMonster from '../CreateMonster';
import { ConfirmDialog } from '../../ui/Dialogs';
import MobileSheet from '../../ui/MobileSheet';
import { BarreActions, Bouton, Interrupteur, Jeton, useNotifier } from '../../ui';
import { useTraduction } from '../../hooks/useLangue';
import { useSynchroPage } from '../../hooks/useSynchroPage';
import type { PageRattrapable } from '../../lib/applyAccount';
import type { Dictionnaire } from '../../i18n/fr';
import MonsterPicker from '../MonsterPicker';
import MonsterAvatar from '../MonsterAvatar';
import { equipeContient } from './rechercheEquipe';
import { compterAvecRunes, exporterEquipes, lireEquipes, nomFichierSiege } from '../../lib/siegeShare';
import ChoixExportSiege from './ChoixExportSiege';
import { telechargerTexte } from '../../lib/telechargement';
import { NOM_APP } from '../../marque';
import { CustomLead } from '../../hooks/useCustomMonsters';
import type { ActionImportOptimizer } from '../../lib/actionImportOptimizer';
import type { ExclusionSourceData } from '../../lib/optimizerExclusion';
import { importerDefensesSiegeOptimizer, importerOffenseSiegeOptimizer } from '../../lib/importEquipes';

interface Props {
  onImporterEquipe: ActionImportOptimizer;
  sourcesOptimizer: ExclusionSourceData;
  compteCharge: boolean;
  side: SiegeSide;
  // Présent : le board montre des équipes d'ARÈNE de ce côté — 4 places, leads
  // d'arène, ses propres textes. Le speed tuning s'y ouvre avec la source d'arène ;
  // l'export vers l'Optimizer et les fichiers d'équipes restent ceux du siège.
  arene?: CoteArene;
  siege: UseSiegeState;
  monsters: Monster[];
  // Les équipes des DEUX camps : l'outil de speed tuning, ouvert en modale
  // depuis une équipe, propose d'importer n'importe quel deck — pas seulement
  // ceux du côté qu'on regarde.
  siegeDefenseTeams: SiegeTeamData[];
  siegeOffenseTeams: SiegeTeamData[];
  loadState: LoadState;
  onCreateMonster: (name: string, element: ElementKey, speed: number, lead?: CustomLead | null) => Monster;
  customMonsters: Monster[];
  onDeleteMonster: (id: string) => void;
  // Panneau d'actions mobile — piloté par le bouton « Options » de la barre
  // d'onglets (voir App.tsx).
  menuOuvert: boolean;
  onFermerMenu: () => void;
}

// L'import se fait globalement depuis la barre de nav (voir AccountImportControl) :
// un seul import alimente RTA + défense + offense. Ce board ne gère que la
// composition/édition des équipes de son côté.
export default function SiegeBoard({
  onImporterEquipe,
  sourcesOptimizer,
  compteCharge,
  side,
  arene,
  siege,
  monsters,
  siegeDefenseTeams,
  siegeOffenseTeams,
  loadState,
  onCreateMonster,
  customMonsters,
  onDeleteMonster,
  menuOuvert,
  onFermerMenu,
}: Props) {
  const textes = useTraduction();
  const b = textes.siege.board;
  const produireEquipe = useCallback((teamId: string, data: ExclusionSourceData, t: Dictionnaire) => side === 'defense'
    ? importerDefensesSiegeOptimizer({ ...data, siegeDefenseTeams: data.siegeDefenseTeams.filter(e => e.id === teamId) }, t)
    : importerOffenseSiegeOptimizer(teamId, data, t), [side]);
  const disponibiliteExport = useMemo(() => {
    const raisonCompte = b.exportSansCompte;
    const equipes = new Map(siege.state.teams.map(t => [t.id, !compteCharge ? raisonCompte
      : produireEquipe(t.id, sourcesOptimizer, textes).membres.length ? undefined : b.exportEquipeVide]));
    const defenses = !compteCharge ? raisonCompte : importerDefensesSiegeOptimizer(sourcesOptimizer, textes).membres.length
      ? undefined : b.exportDefensesVides;
    return { equipes, defenses };
  }, [b, compteCharge, produireEquipe, siege.state.teams, sourcesOptimizer, textes]);
  const exporterDefensesOptimizer = () => onImporterEquipe(importerDefensesSiegeOptimizer);
  // ⚠️ **Éteint par défaut** : les équipes s'affichent telles quelles, et c'est
  // un geste délibéré qui demande la vérification. Tout ce que l'app calcule
  // ensuite est automatique — statut, message, ordre d'une équipe Swift : le
  // bouton dit QUAND on veut voir, pas ce qu'il faut recalculer soi-même.
  const [checkTicks, setCheckTicks] = useStickyState(arene ? `arene.checkTicks.${arene}` : `siege.checkTicks.${side}`, false);
  // Formulaire de création ouvert depuis le menu « ⋯ » (bureau).
  const [creationOuverte, setCreationOuverte] = useState(false);

  const cote = arene ? textes.arene.cote[arene] : b.cote[side];
  const siegeSeul = !arene; // export vers l'Optimizer, fichiers d'équipes
  const noun = cote.nom;
  // ⚠️ L'élision se choisit AVEC le mot : `d'${noun}` écrivait « équipes
  // d'défense ».
  const deNoun = cote.de;

  // Supprimer une équipe SE DÉFAIT au lieu de se confirmer : immédiat, puis « Équipe
  // retirée · Annuler » la remet à SA place,
  // avec ses monstres, leurs vitesses et ses réglages.
  const notifier = useNotifier();
  function retirerEquipe(teamId: string) {
    const index = siege.state.teams.findIndex((t) => t.id === teamId);
    if (index < 0) return;
    const equipe = siege.state.teams[index];
    siege.removeTeam(teamId);
    notifier({
      message: arene ? textes.arene.retiree(arene) : b.retiree(side),
      action: () => siege.restaurerEquipe(equipe, index),
    });
  }

  // « Voir le speed tune » : l'outil s'ouvre EN MODALE par-dessus le deck.
  //
  // ⚠️ **On ne change pas de page.** Y aller déposait l'équipe dans
  // `sessionStorage`, obligeait à retenir d'où l'on venait et à offrir un
  // « retour » — pour revenir à un écran qu'on n'avait pas de raison de quitter.
  // La page reste là, dessous : fermer la modale rend exactement sa place, son
  // défilement et ses équipes dépliées.
  const [speedTune, setSpeedTune] = useState<string | null>(null);

  // Mode vérification des ticks : désactivé par défaut (équipes neutres), on
  // l'active volontairement pour faire passer les auras de couleur.

  // Équipes en cours d'édition : remontées ici pour que la grille leur donne la
  // pleine largeur (les 3 slots seraient trop à l'étroit sur une demi-colonne).
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const toggleExpand = (teamId: string) =>
    setExpandedIds((s) => {
      const next = new Set(s);
      next.has(teamId) ? next.delete(teamId) : next.add(teamId);
      return next;
    });

  // Scroll automatique vers l'équipe qu'on vient d'ajouter (rendue en dernier).
  const [scrollToLast, setScrollToLast] = useState(false);
  const [effacementAConfirmer, setEffacementAConfirmer] = useState(false);
  const lastTeamRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!scrollToLast) return;
    lastTeamRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setScrollToLast(false);
  }, [scrollToLast]);

  const monsterById = useMemo(() => {
    const m = new Map<string, Monster>();
    for (const mon of monsters) m.set(String(mon.id), mon);
    return m;
  }, [monsters]);

  // ---- Recherche d'équipe par monstre ----------------------
  // ⚠️ État LOCAL, jamais enregistré : revenir sur la page montre toutes ses
  // équipes — un filtre oublié ferait croire à des équipes disparues.
  const [recherche, setRecherche] = useState('');
  // Les équipes affichées, AVEC leur rang dans la liste complète : la
  // numérotation (« Équipe 5 ») est l'identité de l'équipe, elle ne change pas
  // quand on filtre.
  const affichees = siege.state.teams
    .map((team, rang) => ({ team, rang }))
    .filter(({ team }) => equipeContient(team, recherche, monsterById));
  const filtre = recherche.trim() !== '';
  // Les monstres présents dans les équipes de ce côté : ce sont les seules
  // suggestions utiles (un autre monstre ne trouverait aucune équipe).
  const monstresDesEquipes = useMemo(() => {
    const vus = new Map<string, Monster>();
    for (const t of siege.state.teams)
      for (const sl of t.slots) {
        const m = sl.monsterId ? monsterById.get(sl.monsterId) : undefined;
        if (m) vus.set(String(m.id), m);
      }
    return [...vus.values()];
  }, [siege.state.teams, monsterById]);
  const choisi = filtre ? monstresDesEquipes.find((m) => m.name === recherche) ?? null : null;

  // ---- Export / import d'équipes (lib/siegeShare) ------------
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.error ? 9000 : 5000);
    return () => clearTimeout(t);
  }, [msg]);
  const fichierEquipes = useRef<HTMLInputElement>(null);

  // « Exporter » POSE la question des runes (`ChoixExportSiege`), comme la
  // prépa RTA ; le téléchargement suit la réponse.
  const [choixExport, setChoixExport] = useState(false);

  function exporter(avecRunes: boolean) {
    const aExporter = affichees.map((a) => a.team);
    if (aExporter.length === 0) return;
    const { texte, equipes, perso } = exporterEquipes(aExporter, side, monsterById, avecRunes);
    const nom = nomFichierSiege(side);
    telechargerTexte(nom, texte);
    setMsg({
      text: b.exporte(equipes, avecRunes, nom) + (perso > 0 ? b.persoNonExportes(perso) : ''),
    });
  }

  function importer(texte: string) {
    const lu = lireEquipes(texte, monsters, textes);
    if (!lu.ok) {
      setMsg({ text: b.importRefuse(lu.erreur), error: true });
      return;
    }
    siege.appendTeams(lu.equipes);
    setScrollToLast(true);
    setMsg({
      text:
        b.ajoutees(lu.equipes.length) +
        (lu.avecRunes > 0 ? b.avecRunesDe(lu.avecRunes) : '.') +
        (lu.avertissements.length > 0 ? ` ${lu.avertissements.join(' ')}` : '') +
        (lu.cote !== side ? b.venaitDe(lu.cote) : '') +
        (lu.inconnus.length > 0
          ? b.inconnus(lu.inconnus.length, `${lu.inconnus.slice(0, 3).join(', ')}${lu.inconnus.length > 3 ? '…' : ''}`)
          : ''),
      error: lu.inconnus.length > 0,
    });
  }

  // Les actions du board, rendues une seule fois et posées à DEUX endroits
  // selon la largeur : dans la page au-dessus de `lg`, dans le panneau en
  // dessous. Deux copies auraient divergé au premier bouton ajouté.
  // ⚠️ « Tout effacer » est SÉPARÉ des autres actions : dans la page il se pose
  // à l'opposé (`ml-auto`), loin des gestes de construction — un bouton
  // destructeur ne se met pas à côté de celui qu'on presse en boucle. Dans le
  // panneau il garde la même distance, en bas et détaché.
  // ⚠️ **Boutons de la librairie, pas des `<button>` redessinés.** Ce board les
  // écrivait à la main — trois fois la même paire de classes, un `lg:hidden` /
  // `hidden lg:inline` recopié pour chaque libellé court. `Bouton` porte déjà
  // ça par ses axes (`icone`+`libelle`+`libelleCourt`, `actif` pour un
  // interrupteur) : voir le même geste sur RTA (`RtaBackupBar`).
  // ⚠️ **Même bouton que RTA (`boutonEffacer` dans RtaPage.tsx), au trait
  // près.** Deux habillages selon le contenant, pas deux boutons : nu dans la
  // page, où il vit au bout d'une rangée d'actions déjà cadrées (un cadre de
  // plus y ferait du bruit) ; fond + contour rouges et PLEINE LARGEUR dans le
  // panneau, où il est seul sur sa ligne sous un filet — à sa largeur propre,
  // il y flottait au milieu d'une bande vide dont rien n'expliquait la
  // présence.
  // ⚠️ **Toujours affiché, désactivé s'il n'y a rien à effacer** — jamais
  // retiré. Un bouton qui apparaît une fois la première équipe créée ne
  // s'explique pas : on ne l'a jamais vu apparaître d'un geste, il était
  // juste absent. Désactivé, c'est un repère fixe de la page — même règle
  // partout dans l'app, voir RecoBoard.tsx.
  const effacer = (dansLePanneau: boolean) => (
    <Bouton
      onClick={() => {
        setEffacementAConfirmer(true);
        onFermerMenu();
      }}
      disabled={siege.state.teams.length === 0}
      ton="danger"
      fond={dansLePanneau ? 'doux' : 'vide'}
      trait={dansLePanneau ? 'plein' : 'aucun'}
      pleineLargeur={dansLePanneau}
      taille="sm"
      icone={<Trash2 size={13} />}
      libelle={textes.commun.toutEffacer}
      title={siege.state.teams.length === 0 ? b.rienAEffacer : undefined}
      // ⚠️ `leading-none` : l'interligne du libellé donne au texte une boîte
      // plus haute que sa lettre. Centrées boîte contre boîte, la poubelle et
      // le mot ne le sont plus à l'œil.
      className="leading-none"
    />
  );

  // Posé DEUX fois : dans l'en-tête bureau, et seul dans la page au téléphone.
  const compteur = (
    <>
      {b.equipes(siege.state.teams.length)}
    </>
  );

  // « Synchroniser » (« Direct » coupé, application de bureau) : cette page seule reprend la
  // partie. L'arène dimensionnelle a sa propre source : pas de bouton.
  const synchro = useSynchroPage(pageSuivie(side, arene));

  const actions = (
    <>
      {/* ⚠️ Deux longueurs : en grille à trois colonnes, un bouton dispose d'un
          tiers de 348 px. « Ajouter une équipe » y passait à la ligne et
          déformait la rangée. `libelleCourt` porte « Équipe » sous `lg`,
          l'infobulle et `aria-label` gardent la phrase entière. */}
      <Bouton
        onClick={() => {
          siege.addTeam();
          setScrollToLast(true);
          onFermerMenu();
        }}
        aria-label={b.ajouter}
        icone={<Plus size={15} />}
        libelle={b.ajouter}
        libelleCourt={b.ajouterCourt}
      />

      {/* ⚠️ « Vérifier mes speed » n'est PLUS ici : au téléphone, c'est un
          interrupteur sur la page, à côté du compteur —
          un affichage qu'on allume et éteint en parcourant ses équipes. */}

      {/* Export / import d'équipes — mêmes gestes que dans
          l'en-tête bureau, mêmes fonctions. Siège seulement : le format de
          fichier porte des équipes de 3. */}
      {siegeSeul && (
        <>
          <Bouton
            onClick={() => {
              setChoixExport(true);
              onFermerMenu();
            }}
            disabled={affichees.length === 0}
            title={affichees.length === 0 ? b.rienAExporter : b.exporterAffichees}
            icone={<Upload size={15} />}
            libelle={textes.commun.exporter}
          />
          <Bouton
            onClick={() => {
              fichierEquipes.current?.click();
              onFermerMenu();
            }}
            title={b.importerAide(NOM_APP)}
            icone={<Download size={15} />}
            libelle={textes.commun.importer}
          />
        </>
      )}

      {/* En dernier des actions : c'est le geste le plus rare. */}
      <CreateMonster
        onCreate={onCreateMonster}
        customMonsters={customMonsters}
        onDelete={onDeleteMonster}
      />
    </>
  );

  return (
    <div>
      {/* ⚠️ Sous `lg`, les trois actions descendent dans le panneau
          « Options » : à 40 px avec leur libellé complet, elles remplissaient
          deux rangées avant la première équipe. Le COMPTEUR reste, lui — c'est
          une information, pas une action, et elle tient sur une ligne. */}
      {/* ---- En-tête BUREAU --------------------
          Comme la RTA : le titre, le compteur, puis
          les actions — toutes en boutons quand elles tiennent sur la ligne,
          sinon « Ajouter une équipe » et « Vérifier mes speed » visibles et le
          reste (Créer un monstre, Tout effacer) dans le menu « ⋯ ».
          « Ajouter une équipe » est l'action PRINCIPALE de l'écran (aplat d'accent). Le
          téléphone garde son compteur et son panneau
          « Options ». */}
      <div className="mt-5 hidden flex-wrap items-center gap-x-3 gap-y-1 lg:flex">
        <h1 className="font-display text-xl tracking-wide text-ink">
          {cote.titre}
        </h1>
        <span className="rounded-full border border-border-soft bg-panel2 px-2 py-0.5 font-mono text-micro text-ink-dim">
          {compteur}
        </span>
        <BarreActions
          libelleMenu={textes.sauvegardeRta.plusActions}
          toujours={[
            // « Synchroniser » en tête : le geste qu'on vient faire après avoir runé en jeu.
            ...(synchro ? [{ cle: 'synchro', icone: <RefreshCw size={15} />, ...synchro }] : []),
            // « Vérifier mes speed » vient en premier : c'est pour vérifier ses
            // équipes qu'on vient ici, on n'en ajoute qu'une de temps en temps.
            // ⚠️ **Aucune action n'est mise en avant** (pas d'aplat d'accent) :
            // essayé sur ce bouton, le mainteneur l'a retiré — « ça rend pas bien ».
            // Allumé, il prend le fond d'accent doux d'un bouton enclenché.
            {
              cle: 'verifier',
              libelle: b.verifier,
              icone: <Gauge size={15} />,
              actif: checkTicks,
              disabled: siege.state.teams.length === 0,
              // Même texte que le bouton du panneau mobile, ci-dessous.
              title:
                siege.state.teams.length === 0
                  ? b.rienAVerifier
                  : checkTicks
                    ? b.masquerAuras
                    : b.verifierAide,
              onClick: () => setCheckTicks((v) => !v),
            },
            {
              cle: 'ajouter',
              libelle: b.ajouter,
              'aria-label': b.ajouter,
              icone: <Plus size={15} />,
              onClick: () => {
                siege.addTeam();
                setScrollToLast(true);
              },
            },
            ...(siegeSeul && side === 'defense' ? [{
              cle: 'optimizer', libelle: textes.commun.exporterOptimizer, icone: <IconeOptimizer size={15} />,
              disabled: !!disponibiliteExport.defenses,
              title: disponibiliteExport.defenses ?? b.exportDefensesAide,
              onClick: exporterDefensesOptimizer,
            }] : []),
          ]}
          autres={[
            // Export / import d'équipes — ajout décidé par le mainteneur.
            // Siège seulement (voir les actions du panneau).
            ...(siegeSeul ? [{
              cle: 'exporter',
              libelle: textes.commun.exporter,
              icone: <Upload size={14} />,
              disabled: affichees.length === 0,
              title:
                affichees.length === 0
                  ? b.rienAExporter
                  : filtre
                    ? b.exporterRecherche
                    : b.telechargerEquipes(deNoun),
              onClick: () => setChoixExport(true),
            },
            {
              cle: 'importer',
              libelle: textes.commun.importer,
              icone: <Download size={14} />,
              title: b.importerAide(NOM_APP),
              onClick: () => fichierEquipes.current?.click(),
            }] : []),
            {
              cle: 'creer',
              libelle: textes.creerMonstre.bouton,
              icone: <Wand2 size={15} />,
              title: textes.creerMonstre.boutonAide,
              onClick: () => setCreationOuverte(true),
            },
            {
              cle: 'effacer',
              libelle: textes.commun.toutEffacer,
              icone: <Trash2 size={14} />,
              danger: true,
              disabled: siege.state.teams.length === 0,
              title: siege.state.teams.length === 0 ? b.rienAEffacer : undefined,
              onClick: () => setEffacementAConfirmer(true),
            },
          ]}
        />
      </div>
      {/* Le formulaire de création, ouvert depuis le menu (mode piloté). */}
      <CreateMonster
        onCreate={onCreateMonster}
        customMonsters={customMonsters}
        onDelete={onDeleteMonster}
        sansBouton
        ouvert={creationOuverte}
        onOuvert={setCreationOuverte}
      />

      {/* Le sélecteur de fichier de l'import d'équipes (jamais dessiné). */}
      <input
        ref={fichierEquipes}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = ''; // permet de recharger le même fichier
          if (f) f.text().then(importer);
        }}
      />

      {choixExport && (
        <ChoixExportSiege
          avecRunes={compterAvecRunes(affichees.map((a) => a.team), monsterById)}
          onAnnuler={() => setChoixExport(false)}
          onChoisir={(avecRunes) => {
            setChoixExport(false);
            exporter(avecRunes);
          }}
        />
      )}

      {/* ---- Recherche d'équipe par monstre — aux deux formats.
          Le message d'export / d'import s'affiche juste en dessous. */}
      {/* ⚠️ **Une liste de suggestions sous le champ, comme partout ailleurs**
          (RTA, Recommandations) — demandé par le mainteneur : on tape, on CHOISIT un
          monstre dans la liste, et le filtre s'applique. Les suggestions ne
          proposent que les monstres PRÉSENTS dans les équipes de ce côté : un
          autre ne trouverait rien. Le monstre choisi devient un jeton, que sa
          croix retire. */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="w-full sm:w-72">
          <MonsterPicker
            monsters={monstresDesEquipes}
            placeholder={b.nomMonstre}
            ariaLabel={b.chercher}
            onPick={(id) => setRecherche(monsterById.get(id)?.name ?? '')}
          />
        </div>
        {filtre && (
          <>
            <Jeton
              icone={
                choisi ? <MonsterAvatar monster={choisi} size={20} /> : undefined
              }
              libelle={recherche}
              onRetirer={() => setRecherche('')}
              libelleRetrait={b.viderRecherche}
            />
            <span className="font-mono text-xs text-ink-dim">
              {b.surTotal(affichees.length, siege.state.teams.length)}
            </span>
          </>
        )}
      </div>
      {msg && (
        <p className={`mt-2 text-xs ${msg.error ? 'text-bad' : 'text-good'}`} role="status">
          {msg.text}
        </p>
      )}

      {/* TÉLÉPHONE : le compteur et « Vérifier mes speed » ; les autres
          actions sont dans le panneau.
          ⚠️ **Un INTERRUPTEUR sur la page** (la
          maquette) : il était un bouton du panneau « Options », qu'il fallait
          ouvrir pour allumer ou éteindre un AFFICHAGE qu'on consulte en
          parcourant ses équipes. Toujours affiché, désactivé sans équipe. */}
      <div className="mt-5 flex items-center gap-3 lg:hidden">
        <span className="font-mono text-xs text-ink-dim">{compteur}</span>
        {/* L'`Interrupteur` de la LIBRAIRIE, libellé à côté (et non le
            `Switch` des réglages, antérieur à la librairie). */}
        <Interrupteur
          actif={checkTicks}
          onChange={setCheckTicks}
          disabled={siege.state.teams.length === 0}
          libelle={b.verifier}
          aria-label={b.verifier}
          className="ml-auto"
          title={
            siege.state.teams.length === 0
              ? b.rienAVerifier
              : checkTicks
                ? b.masquerAuras
                : // ⚠️ L'interrupteur couvre les DEUX questions : une équipe
                  // Swift se juge sur son speed tune, les autres sur leur tick.
                  b.verifierAide
          }
        />
      </div>

      <MobileSheet ouvert={menuOuvert} onFermer={onFermerMenu} titre={b.actions(noun)}>
        {/* « Synchroniser » seul sur sa ligne, en tête : il ne crée ni n'échange rien. */}
        {synchro && <Bouton className="mb-3" pleineLargeur icone={<RefreshCw size={15} />}
          libelle={synchro.libelle} title={synchro.title} disabled={synchro.disabled}
          onClick={() => { synchro.onClick(); onFermerMenu(); }} />}
        <div data-rangee-actions>{actions}</div>
        {siegeSeul && side === 'defense' && <Bouton className="mt-3" pleineLargeur
          libelle={textes.commun.exporterOptimizer} icone={<IconeOptimizer size={15} />}
          disabled={!!disponibiliteExport.defenses}
          title={disponibiliteExport.defenses ?? b.exportDefensesAide}
          onClick={exporterDefensesOptimizer} />}
        <div data-zone-destructive className="mt-4 border-t border-border pt-3">
          {effacer(true)}
        </div>
      </MobileSheet>

      {effacementAConfirmer && (
        <ConfirmDialog
          titre={b.effacerTitre(deNoun)}
          message={b.effacerMessage}
          libelleAction={textes.commun.toutEffacer}
          destructif
          onCancel={() => setEffacementAConfirmer(false)}
          onConfirm={() => {
            setEffacementAConfirmer(false);
            siege.clearAll();
          }}
        />
      )}

      {loadState === 'loading' && monsters.length === 0 && (
        <p className="mt-4 text-ink-dim text-sm">{textes.commun.chargementMonstres}</p>
      )}

      {siege.state.teams.length === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-border bg-panel/40 py-16 px-6">
          <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-panel2 border border-border mb-4">
            {/* L'icône du CÔTÉ, celle de son entrée de nav — bouclier ou épée. */}
            {side === 'defense' ? (
              <IconeDefense size={26} className="text-ink-dim" />
            ) : (
              <IconeOffense size={26} className="text-ink-dim" />
            )}
          </div>
          <p className="text-ink-dim text-sm max-w-md">
            {b.vide(deNoun)}{' '}
            <b className="text-ink">{b.ajouter}</b> {b.videSuite}
          </p>
        </div>
      ) : affichees.length === 0 ? (
        // La recherche ne trouve rien : on le dit, et on propose d'en sortir.
        <div className="mt-6 flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <p className="text-sm text-ink-dim">
            {b.aucuneAvec(recherche.trim())}
          </p>
          <Bouton taille="sm" libelle={b.effacerRecherche} onClick={() => setRecherche('')} />
        </div>
      ) : (
        // ⚠️ **Autant de colonnes que la PLACE en permet** (« optimiser
        // l'espace ») : des colonnes d'au moins 480 px — la largeur où les trois
        // monstres d'une équipe tiennent côte à côte, nom et vitesse lisibles.
        // Le nombre suit la largeur RÉELLE, barre latérale comprise : 1 colonne
        // sur un écran de 1024 px, 2 sur 1280, 3 sur 1920. Il était fixé à 2
        // à partir de `xl`, même sur un grand écran qui en tenait trois.
        // Une équipe en édition reprend toute la ligne (`col-span-full`).
        // `items-start` évite d'étirer les cartes basses.
        // ⚠️ Écarts réduits sous `sm` : la page empile jusqu'à huit équipes, et
        // chaque écart se paie autant de fois — un écran entier de vide sur un
        // téléphone.
        // En arène, quatre monstres par équipe : 640 px, au même ratio.
        <div className={`mt-3 grid items-start gap-2 sm:mt-4 sm:gap-3 ${arene ? 'grid-cols-[repeat(auto-fill,minmax(min(100%,640px),1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(min(100%,480px),1fr))]'}`}>
          {/* Les équipes AFFICHÉES (filtre de recherche), chacune avec son rang
              dans la liste complète : « Équipe 5 » reste « Équipe 5 ». */}
          {affichees.map(({ team, rang }) => (
            <div
              key={team.id}
              ref={rang === siege.state.teams.length - 1 ? lastTeamRef : undefined}
              className={expandedIds.has(team.id) ? 'col-span-full' : undefined}
            >
            <SiegeTeam
              team={team}
              onExporterOptimizer={siegeSeul ? () => onImporterEquipe((data, t) => produireEquipe(team.id, data, t)) : undefined}
              raisonExportOptimizer={disponibiliteExport.equipes.get(team.id)}
              regleLead={arene ? 'arene' : 'siege'}
              avecArtefacts={!arene || !estDimension(arene)}
              index={rang}
              monsters={monsters}
              monsterById={monsterById}
              checkTicks={checkTicks}
              onVoirSpeedTune={setSpeedTune}
              expanded={expandedIds.has(team.id)}
              onToggleExpand={toggleExpand}
              onRemoveTeam={retirerEquipe}
              onPickMonster={siege.setSlotMonster}
              onClearSlot={siege.clearSlot}
              onSlotRune={siege.setSlotRune}
              onSlotTick={siege.setSlotTick}
              onDismissAlert={siege.dismissTickAlert}
              onSwap={siege.swapSlots}
            />
            </div>
          ))}
          {/* ⚠️ **La carte d'ajout, en fin de grille** (la toile) — en plus du bouton
              de l'en-tête, pas à sa place.
              BUREAU seulement : le téléphone ajoute depuis « Options ».
              - Elle est la PLACE de la nouvelle équipe : l'équipe naît
                exactement là où l'on a cliqué, et la carte passe à la case
                suivante. Rien d'autre ne bouge, donc AUCUN défilement — au
                contraire du bouton d'en-tête, qui va chercher une équipe née
                hors de vue.
              - `self-stretch` : à côté d'une équipe, elle en prend la hauteur ;
                seule sur sa ligne, `min-h-36` la tient à la hauteur d'une
                carte repliée.
              - Désactivée pendant une recherche : une équipe vide n'y
                apparaîtrait pas, et la carte promet de la montrer ici. */}
          <Bouton
            onClick={() => siege.addTeam()}
            disabled={filtre}
            title={
              filtre ? b.ajouterPendantRecherche : b.ajouterALaFin
            }
            fond="vide"
            trait="pointille"
            taille="carre"
            icone={<Plus size={22} />}
            libelle={b.ajouter}
            // ⚠️ `lg:text-sm` et non `text-sm` : le `text-xs` de la taille
            // `carre` vient APRÈS `text-sm` dans le CSS construit et l'emportait.
            className="hidden min-h-36 w-full flex-col gap-2 self-stretch rounded-xl p-4 lg:inline-flex lg:text-sm"
          />
        </div>
      )}

      {/* L'outil de speed tuning, par-dessus le deck. ⚠️ Monté seulement quand
          on le demande : il charge les kits des monstres à l'ouverture. */}
      {speedTune && (
        <SpeedTuneModale
          onImporterEquipe={onImporterEquipe}
          sourcesOptimizer={sourcesOptimizer}
          compteCharge={compteCharge}
          deck={{ source: arene ? `arene-${arene}` as const : side, teamId: speedTune }}
          allMonsters={monsters}
          siegeDefenseTeams={siegeDefenseTeams}
          siegeOffenseTeams={siegeOffenseTeams}
          onClose={() => setSpeedTune(null)}
        />
      )}
    </div>
  );
}

// La page d'équipes que l'export du compte tient à jour, ou `null` (arène dimensionnelle).
export function pageSuivie(side: SiegeSide, arene: CoteArene | undefined): PageRattrapable | null {
  if (!arene) return side === 'defense' ? 'siegeDefense' : 'siegeOffense';
  if (estDimension(arene)) return null;
  return arene === 'defense' ? 'areneDefense' : arene === 'offense' ? 'areneOffense' : 'areneInterserveur';
}
