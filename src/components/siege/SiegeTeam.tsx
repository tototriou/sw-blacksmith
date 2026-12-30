import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Crown, X, GripVertical, Trash2, AlertTriangle, Pencil, ChevronLeft, ChevronRight } from 'lucide-react';
import { IconeOptimizer, IconeSpeedTuning } from '../IconesAtelier';

const SPD_ICON = `${import.meta.env.BASE_URL}stats/spd.png`; // icône vitesse du jeu (SWARFARM)
import { Monster, SiegeTeam as SiegeTeamType } from '../../types';
import {
  SIEGE_TICKS,
  combatSpeed,
  speedLeadOf,
  leadPour,
  type RegleLead,
  tickDanger,
  tickTeamMessage,
  fautePhrase,
  indicationsTick,
  buffVitesse,
  LeadInfo,
} from '../../lib/speed';
import MonsterPicker from '../MonsterPicker';
import { JetonSlot, prochainFocus } from './slotVideSuivant';
import MonsterAvatar from '../MonsterAvatar';
import SetsPortes from '../SetsPortes';
import MonsterGear from '../MonsterGear';
import { statutEquipe, raisonSansVerdict } from '../../lib/siegeStatut';
import { ampliCamp, analyseAutomatique, combatAuto, EntreeAuto } from '../../lib/speedTuneAuto';
import { deckPourSpeedTune } from '../../lib/speedTuneDeck';
import { choixDeLEquipe } from '../../lib/sortsSpeedTune';
import { useDonneesKit } from '../../hooks/useDonneesKit';
import NumberField from '../../ui/NumberField';
import LeadPill from './LeadPill';
import { ConfirmDialog } from '../../ui/Dialogs';
import { pastilleStatut } from './pastilleStatut';
import { Bouton, BoutonIcone, Selecteur, ZoneCliquable } from '../../ui';
import { useTraduction } from '../../hooks/useLangue';
import { useMediaQuery, COMPACT } from '../../hooks/useMediaQuery';

interface Props {
  // Absent : pas d'export vers l'Optimizer pour ce contenu (pas encore branché).
  onExporterOptimizer?: () => void;
  raisonExportOptimizer?: string;
  // Les règles de lead du contenu de l'équipe (siège par défaut).
  regleLead?: RegleLead;
  // Le contenu a des artéfacts : leur absence rend l'équipement incomplet.
  // Faux pour l'arène dimensionnelle, dont les artéfacts ne sont pas lus.
  avecArtefacts?: boolean;
  team: SiegeTeamType;
  index: number;
  monsters: Monster[];
  monsterById: Map<string, Monster>;
  expanded: boolean; // vue détaillée (édition) — piloté par le board (pleine largeur)
  onToggleExpand: (teamId: string) => void;
  onRemoveTeam: (id: string) => void;
  onPickMonster: (teamId: string, idx: number, monsterId: string) => void;
  onClearSlot: (teamId: string, idx: number) => void;
  onSlotRune: (teamId: string, idx: number, value: number | null) => void;
  onSlotTick: (teamId: string, idx: number, tick: number) => void;
  onSlotBuffVit: (teamId: string, idx: number, actif: boolean) => void;
  // Mode « Vérifier mes speed » (bouton de la barre d'actions, éteint par
  // défaut) : sans lui, toutes les équipes restent neutres.
  checkTicks: boolean;
  onDismissAlert: (teamId: string, dismissed: boolean) => void;
  // Absent : pas de speed tuning pour ce contenu (pas encore branché).
  onVoirSpeedTune?: (teamId: string) => void;
  onSwap: (teamId: string, from: number, to: number) => void;
}

export default function SiegeTeam({
  onExporterOptimizer,
  raisonExportOptimizer,
  regleLead = 'siege',
  avecArtefacts = true,
  team,
  index,
  monsters,
  monsterById,
  expanded,
  onToggleExpand,
  onRemoveTeam,
  onPickMonster,
  onClearSlot,
  onSlotRune,
  onSlotTick,
  onSlotBuffVit,
  checkTicks,
  onDismissAlert,
  onVoirSpeedTune,
  onSwap,
}: Props) {
  const textes = useTraduction();
  const e = textes.equipeSiege;
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [detailIdx, setDetailIdx] = useState<number | null>(null); // slot dont on montre le détail
  // Un monstre choisi → le curseur passe au slot vide suivant (voir slotVideSuivant.ts) : on
  // compose les trois d'affilée au clavier.
  const [focus, setFocus] = useState<JetonSlot | null>(null);
  // ⚠️ Le budget de la ligne « vitesse + sets » est COMPTÉ. Sur 348 px, une
  // carte compacte fait (348 − 2×4) ÷ 3 ≈ 113 px ; moins le rembourrage et le
  // portrait de 30, il reste ~73 px. Trois icônes à 17 px n'y tiennent pas à
  // côté d'un nombre à trois chiffres. `RuneIcon` dimensionne en pixels — il
  // faut donc la valeur, pas une classe.
  const petitEcran = useMediaQuery(COMPACT);
  const tailleSet = petitEcran ? 14 : 17;

  const usedIds = new Set(
    team.slots.map((s) => s.monsterId).filter((id): id is string => id !== null)
  );

  // Lead déduit automatiquement du leader (slot 0).
  const leaderId = team.slots[0].monsterId;
  const leaderMonster = leaderId ? monsterById.get(leaderId) ?? null : null;
  const leadInfo = speedLeadOf(leaderMonster);

  // Statut de l'équipe vis-à-vis de sa vitesse — calculé en mode
  // « Vérifier mes speed » (sinon `neutral` : équipes affichées telles quelles).
  // ⚠️ Une fois ce mode allumé, TOUT est automatique : statut, message nommant
  // les monstres fautifs, et l'ordre de tours d'une équipe Swift. Le bouton dit
  // quand on veut voir, il ne demande pas de calculer soi-même.
  //  - vert   : au tick (aucun monstre mal calé) OU recommandation ignorée
  //  - orange : pas au tick mais les monstres hors-tick sont en Swift (on veut du speed)
  //  - rouge  : pas au tick et pas en Swift → à corriger
  const donneesKitSlots = useDonneesKit(
    team.slots.map((sl) => (sl.monsterId ? (monsterById.get(sl.monsterId) ?? null) : null))
  );

  // ⚠️ **La MÊME vitesse de combat que l'outil**, `combatAuto` : elle ajoute au
  // calcul de base (runes + lead + Swift) le **gain du passif** du monstre —
  // Shumar +15 en permanence, Chilling +20 par buff porté. Le siège les ignorait,
  // et affichait donc une vitesse que l'outil corrigeait aussitôt : deux nombres
  // pour un même monstre, sur deux écrans.
  const slotInfos = team.slots.map((slot, i) => {
    const m = slot.monsterId ? monsterById.get(slot.monsterId) ?? null : null;
    if (!m) return { monster: null, combat: null, buff: 0 };
    const entree: EntreeAuto = {
      id: `${i}`,
      monster: m,
      runeSpeed: slot.runeSpeed,
      // Le Swift entre dans la SOMME des %, il ne s'ajoute pas à côté (voir speed.ts).
      swift: (slot.sets ?? []).includes('swift'),
      sets: slot.sets ?? [],
      // ⚠️ **Le lead de CE monstre**, lead d'élément compris — et c'est la même
      // valeur que celle qui part au verdict (`deckPourSpeedTune` appelle le
      // même `siegeLeadFor`). Auparavant la card affichait la vitesse avec le
      // lead d'élément et le speed tune la recalculait sans : deux nombres pour
      // un même monstre, et un « il manque X de VIT » sur une vitesse invisible.
      lead: leadPour(regleLead, leadInfo, m.element),
    };
    const equipe = team.slots.flatMap((sl, j) => {
      const autre = sl.monsterId ? monsterById.get(sl.monsterId) : null;
      return autre
        ? [
            {
              id: `${j}`,
              monster: autre,
              runeSpeed: sl.runeSpeed,
              swift: (sl.sets ?? []).includes('swift'),
              sets: sl.sets ?? [],
              lead: leadPour(regleLead, leadInfo, autre.element),
            } as EntreeAuto,
          ]
        : [];
    });
    return {
      monster: m,
      // Le lead voyage DANS l'entrée (`entree.lead`) : le second argument n'est
      // que le repli pour un monstre qui n'en porte pas.
      combat: combatAuto(entree, 0, donneesKitSlots, equipe),
      // Le buff de vitesse compté pour lui, en % (bouton « Buff VIT »). Sans son artéfact « Effet
      // aug. VIT » : on règle ses runes sur le buff normal. L'amplification d'équipe compte.
      buff: slot.buffVit ? buffVitesse(ampliCamp(equipe, donneesKitSlots)) : 0,
    };
  });
  const slotDangers = slotInfos.map(({ combat, buff }) => tickDanger(combat, buff));
  const hasMonsters = slotInfos.some((s) => s.monster);
  // Tick à vérifier pour tous les sets — SAUF si l'équipe a au moins un Swift
  // (équipe speed, on vise la vitesse max) ou contient Leo.
  const teamHasSwift = team.slots.some((s) => (s.sets ?? []).includes('swift'));
  const hasLeo = slotInfos.some(({ monster }) => monster?.name === 'Leo');
  const anyOffTick = slotDangers.some(Boolean);

  // ⚠️ **Une équipe Swift ne se juge pas au tick, elle se SPEED TUNE.** Elle n'a
  // aucun tick à viser : ce qui compte, c'est que toute l'équipe joue avant que
  // l'adversaire ne s'intercale. Dire « Vérifier le speed tuning » et s'arrêter
  // là renvoyait l'utilisateur faire à la main un calcul que l'app sait faire.
  //
  // ⚠️ **Même code que l'outil** (`analyseAutomatique`, lib/speedTuneAuto.ts) :
  // la réponse ici doit être EXACTEMENT celle qu'on obtiendrait en ouvrant le
  // speed tuning et en cliquant sur « Analyser ». Deux implémentations auraient
  // donné deux verdicts sur la même équipe.
  const donneesKit = donneesKitSlots;

  // ⚠️ **Les mêmes ENTRÉES que l'outil**, pas des entrées reconstruites : on
  // passe par `deckPourSpeedTune`, la fonction qu'il utilise lui-même pour
  // importer une équipe de siège (vitesse de runes, artéfact « Effet aug. VIT »
  // lu sur le gear, Swift, sets). Sinon le siège aurait répondu sur une équipe
  // légèrement différente — un artéfact oublié, et le verdict change.
  //
  // Le LEAD suit la même règle que l'import : celui du leader s'il vaut pour
  // tout le monde (General/Guild), sinon aucun — un lead d'élément ne se
  // transpose pas au modèle « un lead par camp » de l'outil.
  //
  // ⚠️ `monsterById` en fait partie : le catalogue arrive APRÈS le premier rendu
  // quand la page s'ouvre sur ses équipes gardées. Sans lui, l'équipe restait
  // vide et la card disait « en cours de chargement » sans jamais en sortir.
  const deck = useMemo(
    () => deckPourSpeedTune(team, monsterById, regleLead),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(team.slots.map((sl) => [sl.monsterId, sl.runeSpeed, sl.sets, !!sl.gear, !!sl.gearPartage])), regleLead, monsterById]
  );
  const equipeAuto = useMemo<EntreeAuto[]>(
    () =>
      deck.monstres.map((m, i) => ({
        id: `${i}`,
        monster: m.monster,
        runeSpeed: m.runeSpeed,
        swift: m.swift,
        sets: m.sets,
        artefactBuff: m.artefactBuff,
        // ⚠️ Le lead d'ÉLÉMENT entre ici : le verdict se prononce sur la vitesse
        // que la card affiche, pas sur une autre.
        lead: m.lead,
      })),
    [deck]
  );
  const speedTune = useMemo(
    () =>
      equipeAuto.length >= 2 && teamHasSwift
        ? // Le lead voyage dans chaque entrée (`EntreeAuto.lead`, calculé par
          // `siegeLeadFor`) : un lead d'ÉLÉMENT ne se dit pas avec un seul
          // nombre. Le second argument n'est que le repli.
          //
          // ⚠️ Avec les SORTS ET LES CIBLES choisis dans « Voir le speed tune »,
          // gardés avec l'équipe : le verdict est celui de la modale.
          analyseAutomatique(equipeAuto, 0, donneesKit, {
            choix: choixDeLEquipe(team.sortsSpeedTune, (id) => equipeAuto.find((m) => String(m.monster.id) === id)?.id),
          })
        : null,
    [equipeAuto, deck.lead, teamHasSwift, donneesKit, team.sortsSpeedTune]
  );

  const validated = team.tickAlertDismissed; // recommandation écartée par l'utilisateur

  // Message d'alerte, construit dans speed.ts : c'est de la logique de tick, pas
  // de l'affichage — et elle mérite d'être vérifiable.
  // ⚠️ **Dans l'ordre où les monstres JOUENT**, pas dans celui des slots : ici
  // aucun effet de barre n'entre en jeu, donc le plus rapide joue le premier —
  // un tri sur la vitesse de combat suffit, et un monstre sans vitesse connue
  // passe en dernier. Même règle que pour les vitesses requises du speed tune
  // (`ordreDeJeu`) : une liste de problèmes se lit dans la chronologie.
  const messageTick = tickTeamMessage(
    slotInfos
      .map(({ monster, combat, buff }, i) => ({
        nom: monster?.name ?? e.ceMonstre,
        danger: slotDangers[i],
        buff,
        combat,
      }))
      .sort((a, b) => (b.combat ?? -Infinity) - (a.combat ?? -Infinity)),
    textes
  );

  // ⚠️ **La décision n'est plus écrite ici** : elle vit dans
  // `lib/siegeStatut.ts`, où chaque cas est testé. En ternaires imbriqués dans
  // ce composant, elle n'était vérifiable qu'à l'œil, sur ses propres équipes.
  const entreeStatut = {
    verifier: checkTicks,
    desMonstres: hasMonsters,
    leo: hasLeo,
    ignoree: validated,
    swift: teamHasSwift,
    speedTune,
    horsTick: anyOffTick,
    // ⚠️ Les slots REMPLIS d'un côté, les monstres RECONNUS de l'autre
    // (`deckPourSpeedTune` écarte un slot dont le monstre n'est pas encore dans
    // le catalogue). Les deux diffèrent le temps du chargement, et c'est
    // exactement ce que la card doit savoir pour ne pas accuser à tort.
    slotsRemplis: team.slots.filter((sl) => sl?.monsterId).length,
    monstresConnus: equipeAuto.length,
  };
  const statut = statutEquipe(entreeStatut);
  // Ce qu'on dit quand le mode est allumé mais qu'il n'y a pas de verdict : sans
  // ça, la card ne bouge pas et le bouton semble ne rien faire.
  const sansVerdict = raisonSansVerdict(entreeStatut, textes);

  // Validation d'équipement — indépendante du mode « Vérifier mes speed ».
  // Seuls les slots AVEC données importées (`gear` présent) sont contrôlés :
  // l'absence de gear signifie que le compte n'a pas été importé, pas que le
  // monstre n'est pas équipé.
  const gearIncomplet = team.slots.flatMap((slot) => {
    const monster = slot.monsterId ? monsterById.get(slot.monsterId) ?? null : null;
    if (!monster || !slot.gear) return [];
    const manqueRunes = slot.gear.runes.length < 6;
    const manqueArtes = avecArtefacts && slot.gear.artifacts.length < 2;
    if (!manqueRunes && !manqueArtes) return [];
    return [{ id: slot.monsterId!, monster, manqueRunes, manqueArtes }];
  });
  const aGearIncomplet = gearIncomplet.length > 0;

  function handleDrop(to: number) {
    if (dragFrom !== null && dragFrom !== to) onSwap(team.id, dragFrom, to);
    setDragFrom(null);
    setOverIdx(null);
  }

  // ⚠️ **Le statut se dit par le CONTOUR et la PASTILLE ÉCRITE**. La pastille remplace
  // le point de couleur ET le fond
  // coloré qu'apportait le thème clair (`--siege-card-*`) : en clair, un
  // contour d'un pixel sur fond blanc ne se voyait pas, d'où ce fond — la
  // pastille, lisible dans les deux thèmes, dit désormais l'état en toutes
  // lettres. Libellés choisis par le mainteneur (voir `pastilleStatut`).
  // ⚠️ Rouge d'ÉTAT (`bad`), comme la pastille juste à côté — plus `fire`, le
  // rouge de l'élément Feu.
  const sectionClass = aGearIncomplet || statut === 'rouge'
    ? 'border-bad'
    : statut === 'orange'
      ? 'border-warn'
      : statut === 'vert'
        ? 'border-good'
        : 'border-border-soft';
  const pastille = pastilleStatut({
    statut,
    validee: validated,
    swift: teamHasSwift,
    manqueRunes: gearIncomplet.some((g) => g.manqueRunes),
    manqueArtes: gearIncomplet.some((g) => g.manqueArtes),
  }, textes);

  return (
    // ⚠️ `p-2.5` sous `sm` : la page empile jusqu'à huit équipes, et chaque
    // `p-4` coûte 32 px de haut multipliés par ce nombre — deux écrans de vide
    // sur un téléphone.
    // Gabarit des cartes de la refonte : fond `panel`, rayon 12.
    // ⚠️ **Resserrée** (« revois un peu les cards pour optimiser
    // l'espace ») : rembourrage 12 px au lieu de 16, en-tête à 8 px de la
    // rangée, titre en `text-base`. La souris seulement — les valeurs
    // `compact:` (au doigt) ne bougent pas.
    <section className={`rounded-xl border bg-panel p-3 compact:p-2.5 transition-colors ${sectionClass}`}>
      {/* ⚠️ `gap-3` sous `sm` autour des deux icônes nues : sans cadre, elles se
          distinguent par l'espace. */}
      <div className="mb-2 flex flex-wrap items-center gap-2 compact:mb-2 compact:gap-3">
        <h3 className="font-display text-base tracking-wide">{e.titre(index + 1)}</h3>
        {pastille && (
          // ⚠️ Texte à l'ENCRE sur le fond doux du ton, le point porte la
          // couleur : un texte `good`/`warn` sur son propre fond doux manque de
          // contraste en clair.
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-micro font-semibold text-ink ${
              pastille.ton === 'good'
                ? 'border-good/40 bg-good-soft'
                : pastille.ton === 'warn'
                  ? 'border-warn/40 bg-warn-soft'
                  : 'border-bad/40 bg-bad-soft'
            }`}
          >
            <span
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full ${
                pastille.ton === 'good' ? 'bg-good' : pastille.ton === 'warn' ? 'bg-warn' : 'bg-bad'
              }`}
            />
            {pastille.libelle}
          </span>
        )}
        {/* Lead à côté du nom de l'équipe : la VALEUR doit être lisible sans
            déplier. Le badge posé sur le portrait du leader reste, lui : il dit
            de quel monstre vient le lead — les deux répondent à deux questions
            différentes, ce n'est pas un doublon. */}
        {leaderMonster?.leaderSkill && <LeadPill ls={leaderMonster.leaderSkill} regle={regleLead} />}
        {onExporterOptimizer && (
          <Bouton onClick={onExporterOptimizer} disabled={!!raisonExportOptimizer}
            title={raisonExportOptimizer ?? e.exportAide}
            aria-label={textes.commun.exporterOptimizer} libelle={textes.commun.exporterOptimizer}
            icone={<IconeOptimizer size={13} />} taille="sm" nuAuDoigt libelleAuDoigt={false} />
        )}

        {/* ⚠️ **Icône nue au doigt** (`nuAuDoigt`) — ni cadre, ni bordure, ni
            fond. L'en-tête d'équipe porte déjà le titre, la pastille d'état et
            celle du lead ; deux boutons encadrés par-dessus en faisaient une
            barre d'outils, alors que ce sont deux gestes ponctuels. À la
            souris, où la place ne manque pas, ils reprennent leur cadre. */}
        <Bouton
          onClick={() => {
            onToggleExpand(team.id);
            setDetailIdx(null);
          }}
          actif={expanded}
          nuAuDoigt
          libelleAuDoigt={false}
          taille="sm"
          icone={<Pencil size={13} />}
          libelle={expanded ? textes.commun.terminer : textes.commun.editer}
          aria-expanded={expanded}
          title={expanded ? e.terminerEdition : e.editer}
          aria-label={expanded ? e.terminerEdition : e.editer}
          className="ml-auto"
        />
        <Bouton
          onClick={() => onRemoveTeam(team.id)}
          ton="danger"
          fond="vide"
          trait="aucun"
          nuAuDoigt
          libelleAuDoigt={false}
          taille="sm"
          icone={<Trash2 size={13} />}
          libelle={textes.commun.supprimer}
          title={e.supprimer}
          aria-label={e.supprimer}
        />
      </div>

      {/* ⚠️ Une équipe se supprime en un clic, juste à côté du bouton
          « Éditer » qu'on utilise sans arrêt. Ce n'est plus une confirmation
          qui couvre l'erreur, mais « Annuler » : la page
          annonce « Équipe retirée · Annuler », qui la remet à sa place avec ses
          monstres et leurs vitesses. */}

      {expanded ? (
      // ⚠️ **Les lignes des trois slots sont ALIGNÉES à la souris** (« ce serait bien
      // que les éléments soient alignés dans la card ») : la
      // grille définit trois lignes — le monstre, la vitesse et le SPD, les
      // ticks — que chaque slot reprend (`grid-rows-subgrid`). Chaque ligne
      // prend la hauteur de la plus haute des trois : la pastille de lead sous
      // le nom du leader ne décale plus sa vitesse ni ses ticks par rapport
      // aux deux autres. Au doigt (slots empilés), rien ne change.
      // ⚠️ **Quatre places (arène) : une équipe tient sur UNE ligne**
      // (le mainteneur). Chaque place est RESSERRÉE (`serre`, SlotContent) :
      // sur la largeur où le siège en met trois, une place ne fait que
      // ~210 px. Une ligne de plus (les ticks passent sous le champ SPD) :
      // quatre lignes alignées au lieu de trois.
      <div
        className={
          team.slots.length === 4
            ? 'grid grid-cols-1 gap-2 sm:grid-cols-4 lg:grid-rows-[repeat(4,auto)] lg:gap-y-0'
            : 'grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-rows-[repeat(3,auto)] lg:gap-y-0'
        }
      >
        {team.slots.map((slot, idx) => {
          const monster = slot.monsterId ? monsterById.get(slot.monsterId) ?? null : null;
          const slotDanger = statut === 'rouge' ? slotDangers[idx] : null;
          return (
            <div
              key={idx}
              onDragOver={(e) => {
                e.preventDefault();
                setOverIdx(idx);
              }}
              onDragLeave={() => setOverIdx((o) => (o === idx ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                handleDrop(idx);
              }}
              className={`rounded-xl border transition-colors lg:grid lg:grid-rows-subgrid ${team.slots.length === 4 ? 'lg:row-span-4' : 'lg:row-span-3'} ${
                overIdx === idx
                  ? 'border-accent bg-panel2'
                  : slotDanger
                    ? 'border-bad bg-bad-soft'
                    : 'border-border bg-panel2/60'
              }`}
              title={
                slotDanger
                  ? fautePhrase(monster?.name ?? e.ceMonstre, slotDanger, textes, slotInfos[idx].buff)
                  : undefined
              }
            >
              <SlotContent
                monster={monster}
                slot={slot}
                idx={idx}
                isLeader={idx === 0}
                serre={team.slots.length === 4}
                dernier={team.slots.length - 1}
                regleLead={regleLead}
                leadInfo={leadInfo}
                combat={slotInfos[idx].combat}
                buff={slotInfos[idx].buff}
                sansTick={teamHasSwift || hasLeo}
                monsters={monsters}
                usedIds={usedIds}
                onPick={(id) => {
                  onPickMonster(team.id, idx, id);
                  setFocus((f) => prochainFocus(f, team.slots.map((s) => s.monsterId !== null), idx));
                }}
                jetonFocus={focus?.slot === idx ? focus.n : undefined}
                onClear={() => onClearSlot(team.id, idx)}
                onRune={(v) => onSlotRune(team.id, idx, v)}
                onTick={(t) => onSlotTick(team.id, idx, t)}
                onBuffVit={(actif) => onSlotBuffVit(team.id, idx, actif)}
                onMoveTo={(to) => onSwap(team.id, idx, to)}
                onDragStart={() => setDragFrom(idx)}
                onDragEnd={() => setDragFrom(null)}
              />
            </div>
          );
        })}
      </div>
      ) : (
        /* Vue compacte : cards des 3 monstres, clic = déplier le détail dessous.
           ⚠️ **En RANGÉE dès le plus petit écran.** Elles s'empilaient sous
           `sm` : trois cartes de 52 px plus les écarts, soit 170 px par équipe
           avant même l'en-tête — on voyait une équipe et demie sur un
           téléphone, là où le siège en compte huit à comparer. Une équipe EST
           une rangée de trois, l'empiler défait ce qu'on vient lire.
           Le portrait descend à 30 px et le nom passe en `text-micro` pour que
           les trois tiennent sur 348 px.
           ⚠️ Quatre (arène) restent sur UNE ligne (le mainteneur) : ~84 px
           chacune sous `sm`, où la carte EMPILE le portrait au-dessus du nom et
           de la ligne vitesse + sets — côte à côte, la vitesse ne passait plus. */
        <div className="flex flex-row gap-1.5 compact:gap-1">
          {slotInfos.map(({ monster, combat, buff }, idx) => {
            const danger = statut === 'rouge' ? slotDangers[idx] : null;
            const sets = team.slots[idx].sets ?? [];
            // Le sien, ou celui reçu d'un fichier d'équipes (`gearPartage`).
            const slotGear = team.slots[idx].gear ?? team.slots[idx].gearPartage;
            const canDetail = !!slotGear && slotGear.runes.length > 0;
            const active = detailIdx === idx;
            return (
              <ZoneCliquable
                key={idx}
                onClick={() => {
                  if (canDetail) setDetailIdx((d) => (d === idx ? null : idx));
                  else onToggleExpand(team.id);
                }}
                title={
                  danger
                    ? fautePhrase(monster?.name ?? e.ceMonstre, danger, textes, buff)
                    : canDetail
                      ? textes.carteRta.voirRunes
                      : e.modifier
                }
                className={`flex-1 min-w-0 flex items-center gap-2 rounded-lg border ${team.slots.length === 4 ? 'max-sm:flex-col max-sm:items-stretch max-sm:gap-1' : ''}
                  px-2 py-1.5 compact:gap-1 compact:px-1 compact:py-1 transition hoverable:border-accent ${
                  active
                    ? // Bordure seule, sans anneau superposé — voir docs/03-developpeur/interface/design/tokens-couleurs.md.
                      'border-accent bg-panel2'
                    : danger
                      ? // Fond DOUX du rouge d'état : la VIT fautive, écrite
                        // en `bad` dessus, y fait 5.53 en Forge (4.31 sur
                        // un voile à 20 %).
                        'border-bad bg-bad-soft'
                      : 'border-border bg-panel2/60'
                }`}
              >
                {monster ? (
                  <>
                    {/* Lead sur le portrait du leader : la carte compacte n'a
                        pas la place d'une pastille (voir spec), et le badge
                        dit à la fois « c'est lui le leader » et quel lead. */}
                    {/* ⚠️ Réduit avec le portrait : à 22 px sur un portrait
                        de 30, il en couvrait les deux tiers et l'on ne
                        reconnaissait plus le monstre. */}
                    <MonsterAvatar
                      monster={monster}
                      gabarit="div"
                      classeTaille={team.slots.length === 4 ? "w-[36px] h-[36px] compact:w-[30px] compact:h-[30px] max-sm:self-center" : "w-[36px] h-[36px] compact:w-[30px] compact:h-[30px]"}
                      classeInitiales="text-micro"
                      tailleElement={13}
                      lead={idx === 0 ? monster.leaderSkill : null}
                      tailleLead={petitEcran ? 17 : 22}
                    />
                    {/* Le nom occupe SA ligne : nom, vitesse et sets se
                        disputaient la même, et le gros chiffre (non réductible)
                        finissait sous les icônes de set. Ligne 2 = vitesse à
                        gauche, sets poussés à droite. */}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold leading-tight truncate compact:text-micro">
                        {monster.name}
                      </div>
                      {/* ⚠️ Le budget de cette ligne est COMPTÉ. Sur 348 px,
                          une carte fait (348 − 2×4) ÷ 3 ≈ 113 px ; moins le
                          rembourrage et le portrait de 30, il reste ~73 px. Une
                          icône de vitesse (12) + un nombre à trois chiffres
                          (~22) + trois icônes de set (3×14) = 76 — et l'icône de
                          vitesse est celle qui apporte le moins : le gros
                          chiffre en gras se lit comme une vitesse sans elle,
                          c'est la seule de la carte. Elle tombe donc sous `sm`,
                          et les sets descendent à 14 px. Mesuré au doigt sur
                          348 px, la ligne n'a que 55 px : deux sets y tiennent,
                          trois en demandent 71. Trois sets passent donc à
                          10 px, collés (`troisSetsSerres`) : 55 pile. */}
                      <div className="mt-0.5 flex items-center gap-1 compact:gap-0.5">
                        <img
                          src={SPD_ICON}
                          alt={textes.jeu.stats.spd}
                          width={14}
                          height={14}
                          className="flex-none compact:hidden"
                        />
                        <span
                          className={`font-mono text-base font-black leading-none flex-none compact:text-sm ${
                            danger ? 'text-bad' : 'text-ink'
                          }`}
                        >
                          {combat ?? '—'}
                        </span>
                        <SetsPortes
                          sets={sets}
                          max={3}
                          taille={tailleSet}
                          espacement="gap-0.5"
                          className="ml-auto flex-none"
                          troisSetsSerres
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  // ⚠️ Le carré vide suit EXACTEMENT le portrait rempli (30 px
                  // sous `sm`, 36 au-dessus). À 34 px fixes, une carte vide était
                  // plus haute qu'une carte pleine et la rangée de trois partait
                  // en dents de scie.
                  <div className="flex items-center gap-2 text-ink-dim compact:gap-1">
                    <span
                      className="flex h-[36px] w-[36px] flex-none items-center justify-center rounded-lg
                                 border border-dashed border-border text-lg compact:h-[30px] compact:w-[30px] compact:text-base"
                    >
                      +
                    </span>
                    <span className="min-w-0 truncate text-micro">
                      {idx === 0 ? e.leader : e.vide}
                    </span>
                  </div>
                )}
              </ZoneCliquable>
            );
          })}
        </div>
      )}

      {/* Panneau de détail du monstre sélectionné (vue compacte).
          ⚠️ L'équipement REÇU d'un fichier le dit : sans la mention, on le
          prendrait pour ses propres runes. */}
      {!expanded && detailIdx !== null && (team.slots[detailIdx]?.gear ?? team.slots[detailIdx]?.gearPartage) && (
        <div className="mt-2 rounded-xl border border-border bg-panel/40 p-3">
          {!team.slots[detailIdx].gear && (
            <p className="mb-2 text-micro text-ink-dim">{e.equipementAuteur}</p>
          )}
          <MonsterGear gear={(team.slots[detailIdx].gear ?? team.slots[detailIdx].gearPartage)!} />
        </div>
      )}

      {/* ⚠️ **UN SEUL pied de card**, pas trois blocs empilés. Il portait
          successivement : un encadré d'alerte teinté, une ligne verte, un
          bouton flottant à droite — trois objets pour une seule idée (« où en
          est cette équipe, et que puis-je en faire »). Réunis, ils se lisent
          d'un coup : l'état à gauche, les actions à droite.

          ⚠️ **Le pied ne prend PAS la teinte du statut.** Comme la card
          elle-même : la couleur se dit par le contour et la pastille. Un
          bandeau ambré pleine largeur sous chaque équipe repeignait la page à
          la place du contenu, et faisait passer une simple correction de
          vitesse pour une avarie. Il se cale sur les bords de la card (marges
          négatives) : c'est une BANDE, pas une boîte dans une boîte — un cadre
          de plus à l'intérieur d'un cadre faisait deux contours concentriques,
          ce que la charte interdit.

          ⚠️ `flex-wrap` : le message peut nommer deux monstres. Sur un écran
          étroit, il passe au-dessus des boutons plutôt que de se comprimer. */}
      {(hasMonsters || statut !== 'neutre' || aGearIncomplet) && (
        <div
          // Calé sur le rembourrage de la carte (12 px) et sur son arrondi
          // (`rounded-xl`, depuis la refonte).
          className="-mx-3 -mb-3 mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-b-xl border-t border-border-soft px-3 py-2
            compact:-mx-2.5 compact:-mb-2.5 compact:mt-3 compact:px-2.5 compact:py-2.5"
        >
          <span className="flex min-w-0 flex-1 items-start gap-2">
            {(aGearIncomplet || statut === 'rouge' || statut === 'orange') && (
              <AlertTriangle
                size={15}
                className={`mt-px flex-none ${aGearIncomplet || statut === 'rouge' ? 'text-bad' : 'text-warn'}`}
              />
            )}
            {/* ⚠️ Le TEXTE reste neutre lui aussi : ce qu'il dit est déjà porté
                par le pictogramme d'alerte à sa gauche, et le chiffre à
                trouver, lui, est en gras — c'est lui qu'on vient lire. */}
            <span className="text-xs text-ink-dim">
              {aGearIncomplet ? (
                // L'équipement est incomplet — plus urgent que les vitesses.
                // Pas de bouton « Valider » : ce n'est pas un écart à accepter.
                <span className="space-y-0.5">
                  {gearIncomplet.map(({ id, monster, manqueRunes, manqueArtes }) => (
                    <span key={id} className="block">
                      <span className="font-semibold">{monster.name}</span>
                      {' '}
                      {manqueRunes && manqueArtes ? e.manqueTout : manqueRunes ? e.manqueRunes : e.manqueArtes}
                    </span>
                  ))}
                </span>
              ) : statut === 'rouge' ? (
                (messageTick ?? e.pasAuTick)
              ) : statut === 'orange' ? (
                speedTune?.cibleIndecise ? (
                  // ⚠️ **Pas de chiffre ici, et c'est le sujet.** Un sort retenu
                  // ne touche qu'UN allié : le résultat dépend de qui on vise,
                  // et l'app a visé à ta place. Annoncer « +14 VIT » sur une
                  // cible devinée enverrait régler une équipe sur un chiffre qui
                  // n'est pas le sien. « Voir le speed tune », juste à droite,
                  // ouvre l'outil où la cible se désigne.
                  <span className="font-semibold text-ink">{e.verifierSpeedTuning}</span>
                ) : speedTune ? (
                  // ⚠️ **Rien que ce qui ne va pas.** « Équipe speed : » ouvrait
                  // la phrase et ne disait rien de plus que le pictogramme et le
                  // contour : on le relisait à chaque équipe pour arriver au
                  // seul morceau utile, le nom et le chiffre qui manque.
                  <span className="font-semibold text-ink">
                    {speedTune.requis.length === 0
                      ? e.nePassePas
                      : speedTune.requis
                          .map((r) => {
                            // ⚠️ Les identifiants de l'analyse indexent
                            // l'ÉQUIPE (slots vides écartés), pas les 3 slots.
                            const nom = equipeAuto[Number(r.id)]?.monster.name ?? e.ceMonstre;
                            return r.combatRequis == null
                              ? e.horsDePortee(nom)
                              : `${nom} +${r.combatRequis - r.combatActuel} ${textes.jeu.stats.spd}`;
                          })
                          .join(', ')}
                  </span>
                ) : null
              ) : statut === 'vert' && validated ? (
                <button
                  onClick={() => onDismissAlert(team.id, false)}
                  className="text-good hoverable:text-ink transition"
                  title={e.retablirAide}
                >
                  ✓ {teamHasSwift ? textes.siege.pastille.speedTuneValide : textes.siege.pastille.tickValide} ·{' '}
                  <span className="underline underline-offset-2">{e.retablir}</span>
                </button>
              ) : statut === 'vert' ? (
                <span className="text-good">
                  ✓ {speedTune?.verdict.ok ? e.estSpeedTune : textes.siege.pastille.tousAuTick}
                </span>
              ) : (
                sansVerdict
              )}
            </span>
          </span>

          <span className="flex flex-none flex-wrap items-center gap-2">
            {!aGearIncomplet && (statut === 'rouge' || statut === 'orange') && (
              <Bouton
                onClick={() => onDismissAlert(team.id, true)}
                taille="sm"
                libelle={teamHasSwift ? e.validerSpeedTune : e.validerTick}
                libelleCourt={textes.commun.valider}
                title={teamHasSwift ? e.validerSpeedTuneAide : e.validerTickAide}
              />
            )}
            {/* ⚠️ TOUJOURS là, quelle que soit l'équipe : le speed tune n'est pas
                une réponse à une alerte, c'est une question qu'on se pose sur
                n'importe quel deck — y compris celui qui va bien, pour voir de
                combien il passe. */}
            {hasMonsters && onVoirSpeedTune && (
              <Bouton
                onClick={() => onVoirSpeedTune(team.id)}
                taille="sm"
                fond="vide"
                trait="aucun"
                // Le chronomètre de l'outil qu'il ouvre.
                icone={<IconeSpeedTuning size={14} />}
                libelle={e.voirSpeedTune}
                libelleCourt={textes.siege.pastille.speedTune}
                title={e.voirSpeedTuneAide}
              />
            )}
          </span>
        </div>
      )}
    </section>
  );
}

// Préréglage de `Bouton` : le marqueur d'état unique de l'app (contour
// d'accent + fond léger, voir docs/03-developpeur/interface/) vient du composant via
// `actif`. Ne reste ici que ce qui est propre à ces pastilles-là : le mono, et
// le resserrement à trois crans au doigt (cinq pastilles côte à côte dans un
// slot qui en fait 110).
function TickBtn({
  active,
  onClick,
  label,
  icone,
  title,
  className = '',
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icone?: ReactNode; // montrée À LA PLACE du libellé, qui reste le nom accessible
  title?: string;
  className?: string;
}) {
  return (
    <Bouton
      onClick={onClick}
      actif={active}
      forme="pilule"
      taille="xs"
      icone={icone}
      libelle={icone ? undefined : label}
      aria-label={icone ? label : undefined}
      title={title}
      // ⚠️ `data-cible-fine`, sans zone étendue : ces pastilles forment une
      // rangée serrée de cinq. Portées à 40 px par la règle tactile, elles
      // occupaient deux lignes dans un slot qui en fait 110 ; dotées d'une cible
      // de 44, elles se chevaucheraient et l'on choisirait le mauvais tick.
      // C'est l'espacement du groupe qui protège du ratage.
      data-cible-fine
      className={`font-mono select-none compact:px-1.5 compact:py-0 compact:text-nano ${className}`}
    />
  );
}

interface SlotProps {
  monster: Monster | null;
  slot: { monsterId: string | null; runeSpeed: number | null; tick: number; sets?: string[] };
  idx: number;
  isLeader: boolean;
  // L'index de la dernière place (2 au siège, 3 en arène).
  // Quatre places sur une ligne (arène) : la place se resserre.
  serre: boolean;
  dernier: number;
  regleLead: RegleLead;
  leadInfo: LeadInfo | null;
  // ⚠️ La vitesse de combat vient du PARENT, qui la calcule comme l'outil
  // (`combatAuto`, passif compris). La recalculer ici en repartait sans le
  // passif : la carte dépliée affichait un autre nombre que la carte compacte.
  combat: number | null;
  // Le buff de vitesse sous lequel ses ticks se comptent, en % (0 : aucun).
  buff: number;
  // Équipe Swift ou avec Leo : aucun tick à lui signaler d'office.
  sansTick: boolean;
  monsters: Monster[];
  usedIds: Set<string>;
  onPick: (id: string) => void;
  // Voir `jetonFocus` dans MonsterPicker : le champ prend le focus quand il change.
  jetonFocus?: number;
  onClear: () => void;
  onRune: (v: number | null) => void;
  onTick: (tick: number) => void;
  onBuffVit: (actif: boolean) => void;
  onMoveTo: (to: number) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

function SlotContent({
  monster,
  slot,
  idx,
  isLeader,
  dernier,
  serre,
  regleLead,
  leadInfo,
  combat,
  buff,
  sansTick,
  monsters,
  usedIds,
  onPick,
  jetonFocus,
  onClear,
  onRune,
  onTick,
  onBuffVit,
  onMoveTo,
  onDragStart,
  onDragEnd,
}: SlotProps) {
  const textes = useTraduction();
  const e = textes.equipeSiege;
  const cardRef = useRef<HTMLDivElement>(null);
  // ⚠️ Le retrait passe par une CONFIRMATION, comme sur une carte de prépa RTA
  // (voir RtaCard) : la vitesse saisie et le tick visé partent avec le monstre,
  // et rien ne permet de les retrouver.
  const [retraitAConfirmer, setRetraitAConfirmer] = useState(false);

  if (!monster) {
    return (
      // ⚠️ `min-h` abaissée au doigt : trois slots empilés à 150 px font
      // 450 px d'édition avant même le reste de la page.
      // ⚠️ Plus de `min-h` à la souris (édition resserrée) : les trois
      // slots sont dans une grille, qui les aligne déjà sur le plus haut.
      // `lg:grid-rows-subgrid` : l'étiquette tombe sur la ligne du monstre, le
      // champ de recherche sur celle de la vitesse — alignés sur les voisins.
      <div className={serre ? 'flex flex-col justify-center p-2 compact:min-h-[110px] lg:row-span-4 lg:grid lg:grid-rows-subgrid lg:content-start' : 'flex flex-col justify-center p-2.5 compact:min-h-[110px] compact:p-2 lg:row-span-3 lg:grid lg:grid-rows-subgrid lg:content-start'}>
        <div className="flex items-center gap-1.5 mb-2">
          {isLeader && <Crown size={13} className="text-star" />}
          <span className="label">
            {isLeader ? e.leader : e.slot}
          </span>
        </div>
        <MonsterPicker
          monsters={monsters}
          onPick={onPick}
          jetonFocus={jetonFocus}
          excludeIds={usedIds}
          placeholder={e.choisirMonstre}
        />
      </div>
    );
  }

  const base = monster.stats.speed;
  const lead = leadPour(regleLead, leadInfo, monster.element);
  const tick = slot.tick;

  function handleDragStart(e: React.DragEvent) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', monster!.name);
    if (cardRef.current) e.dataTransfer.setDragImage(cardRef.current, 24, 24);
    onDragStart();
  }

  // ⚠️ **Édition resserrée à la souris** (« revois surtout la partie
  // d'édition ») : la position monte à côté du champ SPD, l'écart au tick au
  // bout de la rangée des ticks — deux lignes de moins par slot. Au doigt, la
  // disposition ne change pas (une correction destinée à un format ne touche
  // pas l'autre) : chacun des deux est rendu UNE fois ici, et posé à deux
  // endroits selon la largeur (`hidden lg:…` / `lg:hidden`).
  const position = (
    <>
      <span className="label">{e.position}</span>
      <Selecteur
        value={idx}
        onChange={(ev) => onMoveTo(Number(ev.target.value))}
        title={e.changerPosition}
        taille="dense"
        surface="panel"
        // ⚠️ `data-cible-fine` : la règle tactile portait ce sélecteur à 40 px
        // de haut, dans un slot qui en fait 110 — il y pesait autant que la
        // vitesse qu'on vient régler. Il occupe toute la largeur restante de
        // sa ligne : rien d'autre à toucher autour, donc rien à rater.
        data-cible-fine
      >
        <option value={0}>1 · {e.leader}</option>
        <option value={1}>2</option>
        <option value={2}>3</option>
      </Selecteur>
    </>
  );
  // ⚠️ Couleurs d'ÉTAT sur leur fond doux : « manque »
  // en `bad`, « pile au tick » en `good` — ils empruntaient le Feu et l'or du
  // Vent, et ce dernier ne faisait que 3.78 en Atelier. Le bleu de « au-dessus »
  // reste : aucune couleur d'état ne dit « plus que nécessaire, sans faute ».
  // Un autre tick ATTEINT est en `good` ; ce qui manque pour le tick SUIVANT, sans être celui
  // qu'on vise, est en `warn`.
  // Une équipe Swift ou avec Leo ne se juge pas au tick : on ne lui en parle que si elle en vise un,
  // ou si on a demandé à voir ce monstre sous un buff de vitesse.
  const indications = sansTick && tick === 0 && buff === 0 ? [] : indicationsTick(combat, tick, buff);
  const ecart =
    indications.length === 0 ? null : (
      <span className="inline-flex flex-wrap items-center gap-1">
        {indications.map((i) => (
          <span
            key={`${i.genre}-${i.tick}`}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-micro font-mono font-semibold ${
              i.genre === 'manque'
                ? 'bg-bad-soft text-bad'
                : i.genre === 'suivant'
                  ? 'bg-warn-soft text-warn'
                  : i.genre === 'pile' || i.genre === 'atteint'
                    ? 'bg-good-soft text-good'
                    : 'bg-water/15 text-water'
            }`}
          >
            {i.genre === 'atteint'
              ? e.tickAtteint(i.n, i.tick, i.diff)
              : i.genre === 'suivant'
                ? e.tickSuivant(i.n, i.tick, i.diff)
                : i.genre === 'manque'
                  ? e.manque(i.diff, i.tick)
                  : i.genre === 'pile'
                    ? `${e.pileAuTick(i.tick)} ✓`
                    : // Sous un buff, « au-dessus de 358 » se lirait à tort sous 358 : le tick est « atteint ».
                      buff > 0
                      ? e.tickAtteint(i.n, i.tick, i.diff)
                      : e.auDessus(i.diff, i.tick)}
          </span>
        ))}
      </span>
    );

  return (
    <div
      ref={cardRef}
      // Plus de `min-h` à la souris : la grille aligne les trois slots, ligne
      // par ligne (`grid-rows-subgrid`, voir la grille des slots).
      // ⚠️ À la souris, le slot est une GRILLE : ses trois lignes sont celles
      // de la grille des slots (`grid-rows-subgrid`, alignées d'un slot à
      // l'autre), sur deux colonnes à lui (`auto 1fr`). On y place, sans rien
      // dupliquer ni changer l'ordre du DOM (le téléphone garde le sien) :
      //   1. le monstre (les deux colonnes) ;
      //   2. ce qu'on SAISIT : le champ SPD, puis les ticks visés ;
      //   3. la CONCLUSION, en bas : la vitesse de combat, sa base, l'écart au
      //      tick — demandé par le mainteneur : « la spd et la conclusion en bas, car
      //      c'est la conclusion ».
      // ⚠️ `serre` (quatre places sur une ligne, arène) : une seule colonne
      // et quatre lignes — le monstre, le SPD, les ticks, la conclusion. Les
      // ticks passent SOUS le champ SPD : à côté, ils sortaient de la place.
      className={
        serre
          ? 'relative flex flex-col p-2 compact:min-h-[110px] lg:row-span-4 lg:grid lg:grid-rows-subgrid lg:grid-cols-1 lg:items-center'
          : 'relative flex flex-col p-2.5 compact:min-h-[110px] compact:p-2 lg:row-span-3 lg:grid lg:grid-rows-subgrid lg:grid-cols-[auto_1fr] lg:items-center lg:gap-x-3'
      }
    >
      <div className={serre ? 'mb-2 flex items-center gap-1 compact:mb-1' : 'mb-2 flex items-center gap-1.5 compact:mb-1 lg:col-span-2'}>
        <ZoneCliquable
          poignee
          draggable
          onDragStart={handleDragStart}
          onDragEnd={onDragEnd}
          // ⚠️ **Masquée au DOIGT** (`coarse:hidden`) : le glisser-déposer HTML5
          // n'y fonctionne pas, et le sélecteur « Position » en bas du slot fait
          // déjà le travail. Elle prenait 15 px de large sur une ligne qui porte
          // aussi le portrait, le nom, les sets et la croix.
          // Même traitement que la poignée d'une carte RTA (voir RtaCard).
          className="text-ink-dim hoverable:text-ink coarse:hidden"
          title={e.glisser}
          aria-label={textes.commun.deplacer}
        >
          <GripVertical size={15} />
        </ZoneCliquable>
        {isLeader && !monster.leaderSkill && <Crown size={13} className="text-star flex-none" />}
        <MonsterAvatar
          monster={monster}
          gabarit="div"
          classeTaille={serre ? 'w-[32px] h-[32px]' : 'w-[38px] h-[38px] compact:w-[32px] compact:h-[32px]'}
          classeInitiales="text-xs"
          element={false}
          lead={isLeader ? monster.leaderSkill : null}
        />
        <div className="min-w-0 flex-1">
          {/* Resserré, les sets passent SOUS le nom, plus petits : à côté, ils
              ne lui laissaient presque plus de place. */}
          <div className={serre ? 'flex flex-col items-start gap-0.5' : 'flex items-center gap-1.5'}>
            <span className={serre ? 'w-full truncate text-xs font-semibold leading-tight' : 'truncate text-sm font-semibold leading-tight compact:text-xs'}>
              {monster.name}
            </span>
            <SetsPortes sets={slot.sets ?? []} max={3} taille={serre ? 14 : 18} espacement="gap-1" className="flex-none" />
          </div>
          {/* Pastille complète (icône + montant) sous le nom du leader : ici il
              y a la place, donc on montre le chiffre, pas seulement le badge.
              Resserré, elle n'y est pas : l'en-tête de l'équipe la porte déjà, et
              le badge du portrait dit qui est le leader. */}
          {isLeader && monster.leaderSkill && !serre && (
            <div className="mt-1">
              <LeadPill ls={monster.leaderSkill} regle={regleLead} />
            </div>
          )}
        </div>
        {/* ⚠️ `taille="serre"` : cette croix n'a aucune dimension propre, et la
            règle tactile la portait à 40 px de haut — elle décalait alors la
            ligne du nom qu'elle borde. `serre` reste à 20 px dessinés, avec sa
            propre zone étendue à 44 px (le pseudo-élément de `data-cible-fine`) :
            elle est seule dans son coin, rien à rater autour. */}
        {/* ⚠️ **À la souris, deux FLÈCHES au lieu du sélecteur de position**,
            EN HAUT du slot, à côté de la croix — demandé par le mainteneur : échanger
            avec le voisin de gauche ou de droite est un geste direct, là où
            le sélecteur demandait d'ouvrir une liste. Posées d'abord sur la
            ligne de la vitesse, elles s'y mêlaient au champ SPD (« compact
            mais confus ») : sur la ligne du monstre, elles disent qu'elles
            déplacent CE monstre. Aux bords, la flèche reste affichée,
            désactivée, et son infobulle dit pourquoi. Au doigt, le sélecteur
            reste. */}
        {/* Centrées sur la ligne du monstre, comme la croix — elles étaient
            collées en haut (`self-start`) et flottaient au-dessus du nom. */}
        <span className="hidden flex-none items-center gap-0.5 lg:flex">
          <BoutonIcone
            libelle={
              idx === 0 ? e.dejaPremier : idx === 1 ? e.gaucheLeader : e.gauche
            }
            icone={<ChevronLeft size={14} />}
            disabled={idx === 0}
            onClick={() => onMoveTo(idx - 1)}
          />
          <BoutonIcone
            libelle={
              idx === dernier ? e.dejaDernier : idx === 0 ? e.droiteLeader : e.droite
            }
            icone={<ChevronRight size={14} />}
            disabled={idx === dernier}
            onClick={() => onMoveTo(idx + 1)}
          />
        </span>
        <BoutonIcone
          onClick={() => setRetraitAConfirmer(true)}
          libelle={textes.commun.retirer}
          taille="serre"
          ton="danger"
          icone={<X size={14} />}
        />
      </div>

      {/* Vitesse de combat, mise en avant, et le champ SPD — CENTRÉS l'un sur
          l'autre (`items-center`) : calés par le bas, le gros chiffre montait
          au-dessus de « SPD : » et les deux ne tombaient pas au même niveau.
          ⚠️ À la souris, ce conteneur S'EFFACE (`lg:contents`) : ses deux
          enfants sont placés dans la grille du slot — la vitesse en bas
          (ligne 3), le champ SPD avec les ticks (ligne 2). */}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 compact:mt-0.5 lg:contents">
        {/* Pas de filet au-dessus de la conclusion : essayé, retiré par
            Le mainteneur (« pas besoin de séparateur dans la card »). */}
        <div className={serre ? 'lg:row-start-4 lg:mt-2' : 'lg:col-span-2 lg:row-start-3 lg:mt-2'}>
          {/* ⚠️ 16 px au doigt contre 22 à la souris. Le
              nom du monstre est la RÉFÉRENCE de ce bloc : la vitesse doit rester
              au-dessus de lui sans l'écraser — un rapport de 1,3 à 1,6 suffit à
              dire « c'est la valeur principale », là où 2,2 en faisait le seul
              élément lisible. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <div className="font-mono text-[22px] font-black leading-none text-star compact:text-[16px]">
              {combat ?? '—'}
            </div>
            {/* À la souris, l'ÉCART au tick suit la vitesse qu'il qualifie
                (« 323 · +37 au-dessus de 286 ») : posé au bout de la rangée
                des ticks, il passait seul à la ligne, calé à droite. */}
            {ecart && <span className="hidden lg:inline-flex">{ecart}</span>}
          </div>
          <div className="mt-1 font-mono text-micro text-ink-dim compact:mt-0.5 compact:text-nano">
            {e.base(base ?? '—')}
            {buff > 0 && ` · ${e.buffCompte(buff, combat === null ? null : Math.ceil((combat * (100 + buff)) / 100))}`}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 lg:col-start-1 lg:row-start-2">
          <label className="flex items-center gap-1.5">
            <span className="label">{e.vitesseRunesCourt(textes.jeu.stats.spd)}</span>
            <NumberField
              value={slot.runeSpeed}
              allowEmpty
              min={0}
              width="w-12"
              ariaLabel={e.vitesseRunes(textes.jeu.stats.spd)}
              onChange={onRune}
            />
          </label>
        </div>
      </div>

      {/* Tick cible, propre à ce monstre — à la souris, sur la ligne de la
          saisie, à droite du champ SPD. */}
      <div className={serre ? 'mt-2 flex flex-wrap items-center gap-1.5 compact:mt-1 compact:gap-1 lg:col-start-1 lg:row-start-3' : 'mt-2 flex flex-wrap items-center gap-1.5 compact:mt-1 compact:gap-1 lg:col-start-2 lg:row-start-2 lg:mt-0'}>
        {/* ⚠️ **Recliquer sur le tick visé l'ENLÈVE** — demandé par le mainteneur,
            avec le retrait du bouton « Off » à la souris : un bouton à deux
            états s'éteint là où on l'a allumé, sans aller chercher un
            troisième bouton. Au doigt, « Off » reste pour l'instant,
            et le reclic y marche aussi. */}
        <TickBtn active={tick === 0} onClick={() => onTick(0)} label={e.off} className="lg:hidden" />
        {SIEGE_TICKS.map((t) => (
          <TickBtn
            key={t.key}
            active={tick === t.value}
            onClick={() => onTick(tick === t.value ? 0 : t.value)}
            label={`${textes.siege.ticks[t.key]} ${t.value}`}
            title={(tick === t.value ? e.nePlusViser : e.viser)(t.value)}
          />
        ))}
        {/* Le buff ne change que les écarts : les vitesses des ticks affichées restent les connues. */}
        <TickBtn
          active={buff > 0}
          onClick={() => onBuffVit(buff === 0)}
          label={e.buffVit}
          // L'icône seule, pâle éteinte : le même geste que dans les grilles du speed tuning.
          // `self-stretch` : la hauteur de ses voisines, qui portent du texte.
          icone={<img src={SPD_ICON} alt="" width={13} height={13} className={buff > 0 ? '' : 'opacity-40'} />}
          className="self-stretch"
          title={buff > 0 ? e.sansBuffVit : e.avecBuffVit}
        />
      </div>

      {/* TÉLÉPHONE : l'écart au tick sur sa ligne (manque / surplus) */}
      {ecart && <div className="mt-2 compact:mt-1 lg:hidden">{ecart}</div>}

      {/* TÉLÉPHONE : la position dans l'équipe (repli tactile du drag & drop) */}
      <div className="mt-2 flex items-center gap-1.5 border-t border-border/60 pt-2 compact:mt-1 compact:pt-1 lg:hidden">
        {position}
      </div>

      {retraitAConfirmer && (
        <ConfirmDialog
          titre={e.retirerTitre(monster.name)}
          message={e.retirerMessage}
          libelleAction={textes.commun.retirer}
          destructif
          onCancel={() => setRetraitAConfirmer(false)}
          onConfirm={() => {
            setRetraitAConfirmer(false);
            onClear();
          }}
        />
      )}
    </div>
  );
}
