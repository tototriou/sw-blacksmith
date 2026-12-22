import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Swords, Wand2, RefreshCw } from 'lucide-react';
import {
  Monster,
  ElementKey,
  RUNE_SETS,
  RTA_UNASSIGNED,
  RTA_OTHER,
  sectionLabel,
  sectionAccent,
} from '../types';
import { LoadState } from '../hooks/useMonsters';
import { UseRtaState } from '../hooks/useRtaState';
import RtaSearch from '../components/rta/RtaSearch';
import RtaSection from '../components/rta/RtaSection';
import CategoryBar from '../components/rta/CategoryBar';
import RtaBackupBar from '../components/rta/RtaBackupBar';
import MobileSheet from '../ui/MobileSheet';
import RtaAmiSection from '../components/rta/RtaAmiSection';
import { RtaVueAmi } from '../lib/rtaShare';
import { useStickyState } from '../hooks/useStickyState';
import { useTraduction } from '../hooks/useLangue';
import { useSynchroPage } from '../hooks/useSynchroPage';
import { nomSet } from '../i18n/jeu';
import { ConfirmDialog } from '../ui/Dialogs';
import { useRtaCategories } from '../hooks/useRtaCategories';
import { useRtaBackup } from '../hooks/useRtaBackup';
import { gearSpeedMismatch } from '../lib/gearSync';
import DesyncBadge from '../components/rta/DesyncBadge';
import RtaCard from '../components/rta/RtaCard';
import MonsterGear from '../components/MonsterGear';
import TurnOrder, { TurnItem } from '../components/rta/TurnOrder';
import CreateMonster from '../components/CreateMonster';
import { CustomLead } from '../hooks/useCustomMonsters';
import { Bouton, Onglets, Selecteur } from '../ui';
import RuneIcon from '../components/RuneIcon';
import { IconeOptimizer } from '../components/IconesAtelier';
import IndicateurSauvegarde from '../components/rta/IndicateurSauvegarde';
import { useNotifier } from '../ui/Notification';
import type { RtaSub } from '../App';
import type { ActionImportOptimizer } from '../lib/actionImportOptimizer';
import type { ExclusionSourceData } from '../lib/optimizerExclusion';
import { importerPrepaRtaOptimizer } from '../lib/importEquipes';

interface Props {
  onImporterEquipe: ActionImportOptimizer;
  sourcesOptimizer: ExclusionSourceData;
  compteCharge: boolean;
  // Sous-onglet courant, déduit du hash (voir App.tsx). « Ma prépa » est la
  // sienne ; « Ami » consulte celle de quelqu'un d'autre, en lecture.
  sub: RtaSub;
  rta: UseRtaState;
  monsters: Monster[];
  loadState: LoadState;
  onCreateMonster: (name: string, element: ElementKey, speed: number, lead?: CustomLead | null) => Monster;
  customMonsters: Monster[];
  onDeleteMonster: (id: string) => void;
  // Tiroir d'actions mobile — piloté par la barre supérieure (voir App.tsx).
  menuOuvert: boolean;
  onFermerMenu: () => void;
}

function totalSpeed(it: TurnItem): number | null {
  const b = it.monster.stats.speed;
  const r = it.entry.runeSpeed;
  return b !== null || r !== null ? (b ?? 0) + (r ?? 0) : null;
}

export default function RtaPage({
  onImporterEquipe,
  sourcesOptimizer,
  compteCharge,
  sub,
  rta,
  monsters,
  loadState,
  onCreateMonster,
  customMonsters,
  onDeleteMonster,
  menuOuvert,
  onFermerMenu,
}: Props) {
  const textes = useTraduction();
  // « Synchroniser » au téléphone (l'en-tête bureau : RtaBackupBar).
  const synchro = useSynchroPage('rta');
  const exportDisponible = useMemo(() => importerPrepaRtaOptimizer(sourcesOptimizer, textes).membres.length > 0, [sourcesOptimizer, textes]);
  const raisonExport = !compteCharge ? textes.rta.exportSansCompte
    : !exportDisponible ? textes.rta.exportSansMonstre : undefined;
  const exporterOptimizer = () => onImporterEquipe(importerPrepaRtaOptimizer);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [newSection, setNewSection] = useState('');
  // Un seul détail de runes ouvert à la fois, toutes sections confondues.
  const [openId, setOpenId] = useState<string | null>(null);
  const [effacementAConfirmer, setEffacementAConfirmer] = useState(false);
  // Formulaire de création ouvert depuis le menu « ⋯ » (bureau).
  const [creationOuverte, setCreationOuverte] = useState(false);
  const toggleDetail = (id: string) => setOpenId((cur) => (cur === id ? null : id));

  const monsterById = useMemo(() => {
    const m = new Map<string, Monster>();
    for (const mon of monsters) m.set(String(mon.id), mon);
    return m;
  }, [monsters]);

  // Regroupe les entrées par section + construit la liste globale pour l'ordre de tour.
  const { groups, allItems } = useMemo(() => {
    const groups: Record<string, TurnItem[]> = { [RTA_UNASSIGNED]: [] };
    for (const key of rta.state.sections) groups[key] = [];
    const allItems: TurnItem[] = [];
    for (const entry of Object.values(rta.state.entries)) {
      const monster = monsterById.get(entry.monsterId);
      if (!monster) continue; // monstre absent des données chargées
      const item: TurnItem = { monster, entry };
      (groups[entry.section] ??= []).push(item);
      allItems.push(item);
    }
    // Tri interne de chaque section : plus rapide en premier.
    for (const list of Object.values(groups)) {
      list.sort((a, b) => {
        const ta = totalSpeed(a);
        const tb = totalSpeed(b);
        if (ta === null && tb === null) return a.monster.name.localeCompare(b.monster.name);
        if (ta === null) return 1;
        if (tb === null) return -1;
        return tb - ta || a.monster.name.localeCompare(b.monster.name);
      });
    }
    return { groups, allItems };
  }, [rta.state, monsterById]);

  const addedIds = useMemo(() => new Set(Object.keys(rta.state.entries)), [rta.state.entries]);

  // Catégories libres (« Striper », « Lead SPD »…) : lecture transversale de la
  // box, en plus du classement par set. Voir ../../docs/02-app/rta/.
  const cats = useRtaCategories();
  // Point de restauration manuel (« Sauvegarder » / « Reprendre »), distinct de
  // la conservation automatique. Voir hooks/useRtaBackup.ts.
  const backup = useRtaBackup();

  // ⚠️ À chaque import de compte, on fige la prépa **telle que le fichier vient
  // de la produire** : c'est le point de retour de « Réinitialiser ».
  //
  // Posé ici et non dans App : le point embarque les CATÉGORIES, qui vivent dans
  // cette page. Le déclencheur est le compteur d'imports de `useRtaState` — un
  // compteur, donc deux imports successifs posent bien deux points.
  //
  // ⚠️ L'état est lu APRÈS que l'import l'a modifié : l'effet se déclenche sur
  // le rendu qui suit, `rta.state` y est déjà le nouveau.
  const dernierImport = useRef(0);
  useEffect(() => {
    if (rta.importCount === 0 || rta.importCount === dernierImport.current) return;
    dernierImport.current = rta.importCount;
    backup.poserImport(rta.state, cats.categories);
  }, [rta.importCount, rta.state, cats.categories, backup]);
  // Prépa d'un ami ouverte en consultation. ⚠️ Volontairement en état LOCAL et
  // non persisté : c'est une lecture de passage, pas une donnée de l'utilisateur.
  // La conserver d'une session à l'autre laisserait la prépa de quelqu'un
  // d'autre à l'écran sans qu'on sache d'où elle vient.
  // ⚠️ **En mémoire, jamais sur le disque** (`useStickyState`) : c'est la prépa
  // de QUELQU'UN D'AUTRE. La conserver d'une session à l'autre la laisserait à
  // l'écran sans qu'on sache d'où elle vient. Elle survit en revanche à la
  // navigation : depuis qu'elle a son propre onglet, aller vérifier une vitesse
  // sur sa prépa puis revenir ne doit pas obliger à rouvrir le fichier.
  const [vueAmi, setVueAmi] = useStickyState<RtaVueAmi | null>('rta.ami', null);
  // Monstres réellement présents dans la prépa : ce sont eux qu'on propose dans
  // le panneau d'affectation.
  const pageMonsters = useMemo(
    () => allItems.map((it) => it.monster),
    [allItems]
  );
  // « Lead SPD » proposée d'office à la première prépa non vide : c'est le
  // classement que tout le monde fait de tête en RTA.
  useEffect(() => {
    cats.ensureDefault(pageMonsters);
  }, [cats, pageMonsters]);

  const availableSets = useMemo(
    () => RUNE_SETS.filter((s) => !rta.state.sections.includes(s.key)),
    [rta.state.sections]
  );

  function handleDrop(section: string, id: string) {
    const realId = id || draggingId;
    if (realId) rta.moveMonster(realId, section);
    setDraggingId(null);
  }

  // Destinations proposées dans le sélecteur des cartes (repli tactile du drag).
  const moveTargets = [RTA_UNASSIGNED, ...rta.state.sections];

  // Retirer un monstre de la prépa SE DÉFAIT au lieu de se confirmer : le retrait est
  // immédiat, et la notification « Annuler »
  // remet l'entrée telle quelle — section, vitesse saisie, sets, équipement.
  const notifier = useNotifier();
  function retirerMonstre(id: string) {
    const entree = rta.state.entries[id];
    const nom = monsterById.get(id)?.name ?? textes.rta.monstreParDefaut;
    rta.removeMonster(id);
    if (entree) notifier({ message: textes.rta.retire(nom), action: () => rta.restaurerMonstre(entree) });
  }

  function renderCards(items: TurnItem[]) {
    return items.map((it) => (
      <RtaCard
        key={it.monster.id}
        monster={it.monster}
        entry={it.entry}
        desync={gearSpeedMismatch(it.entry.gear, it.entry.runeSpeed)}
        showSpeed={cats.showSpeeds}
        markDesync={cats.markDesync}
        categoryColors={cats.visible ? cats.categoriesOf(String(it.monster.id)).map((c) => c.color) : []}
        categoryLabels={cats.categoriesOf(String(it.monster.id)).map((c) => c.label)}
        sectionKeys={moveTargets}
        open={openId === String(it.monster.id)}
        onToggleDetail={toggleDetail}
        onMove={rta.moveMonster}
        onRemove={retirerMonstre}
        onDragStart={setDraggingId}
        onDragEnd={() => setDraggingId(null)}
      />
    ));
  }

  // Détail du monstre ouvert dans CETTE section (sinon rien) : position de la
  // carte + panneau, que la grille insère sous la ligne concernée.
  function detailOf(items: TurnItem[]) {
    const openIndex = openId ? items.findIndex((it) => String(it.monster.id) === openId) : -1;
    const entry = openIndex >= 0 ? items[openIndex].entry : undefined;
    const gear = entry?.gear;
    if (openIndex < 0 || !gear) return { openIndex: -1, detail: undefined };
    // Vitesse saisie à la main ≠ vitesse des runes importées : le détail
    // ci-dessous ne correspond plus à la vitesse annoncée, on le signale.
    const ecart = gearSpeedMismatch(gear, entry?.runeSpeed ?? null);
    return {
      openIndex,
      detail: (
        <div className="rounded-xl border border-accent bg-panel/60 p-3">
          {ecart && (
            <div className="mb-2">
              <DesyncBadge ecart={ecart} size={16} />
            </div>
          )}
          <MonsterGear gear={gear} spdCible={ecart ? ecart.saisi : null} />
        </div>
      ),
    };
  }

  // Crée un monstre perso et l'ajoute directement en « Non classé ».
  function handleCreateMonster(
    name: string,
    element: ElementKey,
    speed: number,
    lead: CustomLead | null
  ) {
    const mon = onCreateMonster(name, element, speed, lead);
    rta.addMonster(String(mon.id));
  }

  const runeSections = rta.state.sections;

  // Filtre par section AU TÉLÉPHONE (la maquette) : une
  // seule section affichée, ou toutes (`null`). ⚠️ Affichage seulement —
  // l'ordre de tour et la prépa ne changent pas. Non persisté. Une section
  // supprimée pendant qu'elle est choisie ramène à « Tous ».
  const [filtreSection, setFiltreSection] = useState<string | null>(null);
  const sectionFiltree =
    filtreSection && (filtreSection === RTA_UNASSIGNED || runeSections.includes(filtreSection))
      ? filtreSection
      : null;
  // Au téléphone, une section non choisie sort de l'affichage (`max-lg:hidden`) ;
  // à la souris, tout reste.
  const horsFiltre = (key: string) => (sectionFiltree && sectionFiltree !== key ? 'max-lg:hidden' : '');

  // ⚠️ Rendus une seule fois, posés à DEUX endroits selon la largeur : dans la
  // page au-dessus de `lg`, dans le panneau en dessous. Deux copies auraient
  // divergé au premier ajustement.
  const creation = (
    <CreateMonster
      onCreate={handleCreateMonster}
      customMonsters={customMonsters}
      onDelete={onDeleteMonster}
    />
  );

  // ⚠️ « Tout effacer » reste SÉPARÉ des gestes de construction : dans la page
  // il se pose à l'opposé (`ml-auto`), dans le panneau il est détaché en bas
  // sous un filet. Un bouton destructeur ne se met pas au contact de celui
  // qu'on presse en boucle.
  //
  // ⚠️ **Deux habillages, un seul bouton.** Dans le PANNEAU il porte fond et
  // contour d'alerte : posé seul en bas, sous un filet, un bouton transparent ne
  // se distinguait plus d'une ligne de texte — rien ne disait qu'on pouvait le
  // presser, ni que ce qu'il fait est irréversible. Dans la PAGE il reste nu,
  // comme avant : il y vit au bout d'une rangée d'actions déjà cadrées, où un
  // cadre de plus ferait du bruit.
  const boutonEffacer = (dansLePanneau: boolean) =>
    addedIds.size > 0 && (
    <Bouton
      onClick={() => {
        setEffacementAConfirmer(true);
        onFermerMenu();
      }}
      ton="danger"
      fond={dansLePanneau ? 'doux' : 'vide'}
      trait={dansLePanneau ? 'plein' : 'aucun'}
      // ⚠️ PLEINE LARGEUR dans le panneau : il y est seul sur sa ligne, sous un
      // filet. À sa largeur propre, il flottait au milieu d'une bande vide dont
      // rien n'expliquait la présence. Dans la PAGE il garde sa taille — il y
      // vit au bout d'une rangée d'autres actions.
      pleineLargeur={dansLePanneau}
      taille="sm"
      icone={<Trash2 size={13} />}
      libelle={textes.commun.toutEffacer}
      // ⚠️ `leading-none` : l'interligne du libellé (1,5) donne au texte une
      // boîte plus haute que sa lettre. Centrées boîte contre boîte, la poubelle
      // et le mot ne le sont plus à l'œil — l'icône paraît remonter. Sans
      // interligne, la boîte épouse la lettre et les deux s'alignent vraiment.
      className="leading-none"
    />
  );

  // ⚠️ **Après tous les hooks.** La prépa d'un ami est un ÉCRAN, pas un panneau
  // posé au-dessus de la sienne : les deux prépas dans la même page doublaient
  // sa longueur sans prévenir, et celle du haut n'était pas la sienne. La page
  // reste montée (même route), donc la prépa lue survit à l'aller-retour entre
  // les deux onglets.
  if (sub === 'ami') {
    return (
      <RtaAmiSection
        vue={vueAmi}
        onOuvrir={setVueAmi}
        onFermer={() => setVueAmi(null)}
        monsters={monsters}
      />
    );
  }

  // Posé DEUX fois : dans l'en-tête bureau, et seul dans la page au téléphone.
  const compteur = (
    <>
      {textes.rta.enPrepa(addedIds.size)}
    </>
  );

  return (
    <div>
      {/* ---- En-tête BUREAU ----------
          Le titre, le compteur, « Exporter » et le menu « ⋯ » qui porte les
          autres actions : Sauvegarder, Reprendre, Importer une prépa, Créer un
          monstre, puis — séparés — Réinitialiser et Tout effacer. Elles
          s'alignaient en deux rangées de boutons au-dessus de la prépa.
          ⚠️ `hidden lg:flex` : le téléphone garde son compteur et son panneau
          d'actions, inchangés. */}
      <div className="mb-4 hidden flex-wrap items-center gap-x-3 gap-y-1 lg:flex">
        {/* Cinzel, comme tous les titres de l'app. */}
        <h1 className="font-display text-xl tracking-wide text-ink">{textes.rta.maPrepa}</h1>
        <span className="rounded-full border border-border-soft bg-panel2 px-2 py-0.5 font-mono text-micro text-ink-dim">
          {compteur}
        </span>
        {/* « Sauvegardé il y a … » : la prépa ET ses
            catégories, écrites à chaque changement. */}
        <IndicateurSauvegarde prepa={rta.state} categories={cats.categories} />
        {/* Pas d'espaceur : la barre d'actions prend elle-même la place
            restante (`flex-1`) — c'est cette largeur qu'elle mesure pour
            décider si ses boutons tiennent. */}
        <RtaBackupBar
          rta={rta}
          cats={cats}
          backup={backup}
          monsters={monsters}
          onCreateMonster={onCreateMonster}
          disposition="menu"
          entreesEnPlus={[
            { cle: 'optimizer', libelle: textes.commun.exporterOptimizer, icone: <IconeOptimizer size={14} />,
              disabled: !!raisonExport, title: raisonExport, onClick: exporterOptimizer },
            {
              cle: 'creer',
              libelle: textes.creerMonstre.bouton,
              icone: <Wand2 size={14} />,
              title: textes.creerMonstre.boutonAide,
              onClick: () => setCreationOuverte(true),
            },
            // « Tout effacer » : seulement sur une prépa non vide, comme le
            // bouton qu'il remplace.
            ...(addedIds.size > 0
              ? [
                  {
                    cle: 'effacer',
                    libelle: textes.commun.toutEffacer,
                    icone: <Trash2 size={14} />,
                    onClick: () => setEffacementAConfirmer(true),
                    danger: true,
                  },
                ]
              : []),
          ]}
        />
      </div>
      {/* Le formulaire de création, ouvert depuis le menu (mode piloté). */}
      <CreateMonster
        onCreate={handleCreateMonster}
        customMonsters={customMonsters}
        onDelete={onDeleteMonster}
        sansBouton
        ouvert={creationOuverte}
        onOuvert={setCreationOuverte}
      />

      <div>
        <RtaSearch monsters={monsters} addedIds={addedIds} onAdd={rta.addMonster} />
      </div>

      {/* TÉLÉPHONE : seul le COMPTEUR reste dans la page — c'est une
          information, pas une action. La création et l'effacement vivent dans
          le panneau « Options ». Sur bureau, le compteur est dans l'en-tête. */}
      <div className="mt-4 flex flex-wrap items-center gap-3 lg:hidden">
        <span className="font-mono text-xs text-ink-dim">{compteur}</span>
        <span className="ml-auto">
          <IndicateurSauvegarde prepa={rta.state} categories={cats.categories} />
        </span>
      </div>

      {effacementAConfirmer && (
        <ConfirmDialog
          titre={textes.rta.effacerTitre}
          message={
            <>
              {textes.rta.effacerMessage}
              {/* ⚠️ Le point de sauvegarde SURVIT volontairement : c'est ce qui
                  permet de revenir sur un effacement. L'effacer aussi ferait de
                  ce bouton une perte sans retour. */}
              {backup.backup && (
                <>
                  {' '}
                  {textes.rta.effacerSauvegardeIntacte}{' '}
                  <b className="text-ink">{textes.rta.effacerReprendre}</b>
                </>
              )}
            </>
          }
          libelleAction={textes.commun.toutEffacer}
          destructif
          onCancel={() => setEffacementAConfirmer(false)}
          onConfirm={() => {
            setEffacementAConfirmer(false);
            rta.clearAll();
          }}
        />
      )}

      {/* ⚠️ La barre d'actions vit à DEUX endroits selon la largeur, mais
          c'est le MÊME composant — pas une copie. Au-dessus de `lg`, en
          disposition `menu` dans l'en-tête ci-dessus ; en dessous, en rangées
          dans le tiroir, faute de place : six boutons, deux rangées de
          catégories et un champ de recherche repoussaient la prépa de trois
          écrans. */}

      {/* ⚠️ **Une rangée par TYPE d'action.** Empilés en une seule colonne, six
          boutons de nature différente se lisaient comme une liste indifférenciée
          où il fallait relire chaque libellé. Regroupés — créer, puis sauver et
          revenir, puis échanger un fichier — on vise la bonne rangée d'abord et
          le bon bouton ensuite. `RtaBackupBar` porte ses deux rangées ; celle-ci
          ajoute la création avant, les catégories et l'effacement après. */}
      <MobileSheet ouvert={menuOuvert} onFermer={onFermerMenu} titre={textes.rta.maPrepaRta}>
        <div className="flex flex-col gap-3">
          {/* « Synchroniser » seul, en tête : il ne crée ni n'échange aucun fichier. */}
          {synchro && <Bouton icone={<RefreshCw size={14} />} libelle={synchro.libelle} title={synchro.title}
            disabled={synchro.disabled} onClick={() => { synchro.onClick(); onFermerMenu(); }} />}
          {/* ⚠️ **La création est SEULE sur sa ligne**, hors de la grille des
              six autres. Elle ne relève pas du même geste : les six échangent ou
              figent un fichier de prépa, elle ajoute un monstre qui n'existe pas
              dans les données. La mêler à eux en faisait une action de
              sauvegarde de plus.
              Elle garde le gabarit des autres — même hauteur, même corps — pour
              qu'aucune ne paraisse plus importante. */}
          {creation}

          <Bouton libelle={textes.commun.exporterOptimizer} icone={<IconeOptimizer size={14} />}
            disabled={!!raisonExport} title={raisonExport} onClick={exporterOptimizer} />

          <div data-grille-actions className="flex flex-col gap-1.5">
            <RtaBackupBar
              rta={rta}
              cats={cats}
              backup={backup}
              monsters={monsters}
              onCreateMonster={onCreateMonster}
            />
          </div>

          <CategoryBar cats={cats} monsters={pageMonsters} />
        </div>

        {addedIds.size > 0 && (
          <div data-zone-destructive className="mt-4 border-t border-border pt-3">
            {boutonEffacer(true)}
          </div>
        )}
      </MobileSheet>

      {/* ⚠️ Les catégories descendent AUSSI dans le panneau sous `lg` : deux
          rangées de pastilles plus le bouton de création, soit un tiers d'écran
          de téléphone consacré à un outil d'ORGANISATION — pas au contenu qu'on
          vient organiser. */}
      <div className="hidden lg:block">
        <CategoryBar cats={cats} monsters={pageMonsters} />
      </div>

      {loadState === 'loading' && monsters.length === 0 && (
        <p className="mt-4 text-ink-dim text-sm">{textes.commun.chargementMonstres}</p>
      )}

      {/* ⚠️ **Filtre par section, au TÉLÉPHONE** (la
          maquette) : « Tous », « Non classé », puis chaque section, avec son
          nombre de monstres. De VRAIS onglets (`Onglets`) : une seule section
          ouverte, coiffée par son onglet. La rangée DÉFILE en largeur, jamais
          à la ligne — elle ne pousse pas les sections vers le bas.
          « Tous » a la clé `''` (aucune section ne la porte) : l'état, lui,
          garde `null`. */}
      <Onglets
        aria-label={textes.rta.afficherSection}
        className="mt-4 lg:hidden"
        valeur={sectionFiltree ?? ''}
        onChange={(cle) => setFiltreSection(cle === '' ? null : cle)}
        options={[
          { cle: '', libelle: textes.rta.tous(allItems.length) },
          ...[RTA_UNASSIGNED, ...runeSections].map((key) => ({
            cle: key,
            icone: RUNE_SETS.some((s) => s.key === key) ? <RuneIcon setKey={key} size={15} /> : undefined,
            libelle: `${key === RTA_UNASSIGNED ? textes.sectionsRta.nonClasse : sectionLabel(key, textes)} ${groups[key]?.length ?? 0}`,
          })),
        ]}
      />

      {/* Zone tampon : les monstres ajoutés y arrivent avant classement */}
      <div className={`mt-5 ${horsFiltre(RTA_UNASSIGNED)}`}>
        <RtaSection
          sectionKey={RTA_UNASSIGNED}
          label={textes.sectionsRta.nonClasse}
          accent={sectionAccent(RTA_UNASSIGNED)}
          count={groups[RTA_UNASSIGNED]?.length ?? 0}
          onDropMonster={handleDrop}
          {...detailOf(groups[RTA_UNASSIGNED] ?? [])}
        >
          {renderCards(groups[RTA_UNASSIGNED] ?? [])}
        </RtaSection>
      </div>

      {/* Sections par set de runes */}
      <div className="mt-6 flex flex-col gap-4">
        {runeSections.map((key) => (
          <div key={key} className={horsFiltre(key)}>
            <RtaSection
              sectionKey={key}
              label={sectionLabel(key, textes)}
              accent={sectionAccent(key)}
              count={groups[key]?.length ?? 0}
              removable={key !== RTA_OTHER}
              onRemoveSection={rta.removeSection}
              onDropMonster={handleDrop}
              {...detailOf(groups[key] ?? [])}
            >
              {renderCards(groups[key] ?? [])}
            </RtaSection>
          </div>
        ))}
      </div>

      {/* Ajout d'une nouvelle section par set de runes */}
      <div className="mt-4 flex items-center gap-2.5 flex-wrap">
        <span className="label">
          {textes.rta.ajouterSection}
        </span>
        <Selecteur
          value={newSection}
          onChange={(e) => setNewSection(e.target.value)}
          taille="sm"
          pleineLargeur={false}
          surface="panel"
        >
          <option value="">{textes.rta.choisirSet}</option>
          {availableSets.map((s) => (
            <option key={s.key} value={s.key}>
              {nomSet(textes.jeu, s.key)}
            </option>
          ))}
        </Selecteur>
        <Bouton
          disabled={!newSection}
          onClick={() => {
            rta.addSection(newSection);
            setNewSection('');
          }}
          taille="sm"
          icone={<Plus size={14} />}
          libelle={textes.commun.creer}
        />
      </div>

      {/* Ordre de tour global, trié par vitesse totale */}
      <section className="mt-10">
        <div className="flex items-baseline gap-x-3 gap-y-1 flex-wrap pb-2.5 mb-4 border-b border-border">
          <h2 className="font-display text-lg tracking-wide">{textes.rta.ordreTour}</h2>
          <span className="font-mono text-ink-dim text-xs">{textes.rta.parVitesseTotale}</span>
        </div>
        {/* ⚠️ Les catégories sont passées ENTIÈRES, le masquage est le rôle de
            `categoriesVisible`. Les filtrer ici les retirait du composant, dont
            l'interrupteur ne pouvait alors plus rien réafficher. */}
        <TurnOrder
          items={allItems}
          onRuneSpeed={rta.setRuneSpeed}
          categories={cats.categories}
          categoriesVisible={cats.visible}
          onToggleCategories={cats.setVisible}
          estVisible={cats.estVisible}
          onToggleCategorie={cats.toggleVisible}
        />
      </section>
    </div>
  );
}
