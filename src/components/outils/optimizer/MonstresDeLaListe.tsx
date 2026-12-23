import OptimizerBackupBar from '../OptimizerBackupBar';
import { Bouton, ZoneCliquable, BoutonIcone } from '../../../ui';
import { AlertTriangle, CheckCircle2, Trash2, Unlock } from 'lucide-react';
import { IconeEquipes, IconeSpeedTuning } from '../../IconesAtelier';
import OptimizerLeadInactif, { MotifHorsFlux } from '../OptimizerLeadInactif';
import { resolveExclusionEntry, exclusionSelectorKey, findValidatedBuild, runesManquantesDuBuild, artefactsManquantsDuBuild, type OptimizerList, type OptimizerListMember, type ExclusionSourceData, type ExclusionSelector } from '../../../lib/optimizerExclusion';
import { equipeARunesValidees, leadEffectifMembreOptimizer } from '../../../lib/equipesOptimizer';
import LeadPill, { nomStatLead } from '../../siege/LeadPill';
import { useLangue, useTraduction } from '../../../hooks/useLangue';
import { type OrdreEtTick } from '../../../hooks/useOrdreEtTick';
import { placerAvant } from '../../../lib/ordreEtTick';
import { tourDe } from '../../../lib/toursOptimizer';
import { BandeTours, SelecteurRang, SelecteurTick } from './RangEtTick';
import { textesTour } from './textesTour';
import { nomZoneLead } from '../../../i18n/jeu';
import MonsterAvatar from '../../MonsterAvatar';
import IconeInterdite from '../../IconeInterdite';
import { WHEEL_IMG } from '../../RuneWheel';
import GameIcon from '../../GameIcon';
import { useContext, type Dispatch, type SetStateAction } from 'react';
import { HauteurListeContext } from './bureau/hauteurListe';
import { type EquipeOptimizer } from '../../../lib/optimizerMemberStorage';
import { type UseOptimizerLists } from '../../../hooks/useOptimizerLists';
import { type OptimizerState } from '../../../hooks/useOptimizerState';
import { type ArtifactDetail, type RuneDetail, type Monster, type GearSet } from '../../../types';

export interface MonstresDeLaListeProps {
  activeList: OptimizerList | null;
  activeMembers: OptimizerListMember[];
  setEquipeOuverte: Dispatch<SetStateAction<{ listId: string; equipe: EquipeOptimizer | null; } | null>>;
  lists: UseOptimizerLists;
  optimizer: OptimizerState;
  exclusionData: ExclusionSourceData;
  artifacts: ArtifactDetail[];
  rapportZoneC: string[];
  groupesMembres: ({ equipe: EquipeOptimizer; members: OptimizerListMember[]; } | { equipe: null; members: OptimizerListMember[]; })[];
  runeById: Map<number, RuneDetail>;
  artifactById: Map<number, ArtifactDetail>;
  choisirMembreDeLaListe: (m: OptimizerListMember, resolved: { monster: Monster; gear: GearSet; } | null) => void;
  // Clé (`exclusionSelectorKey`) de l'exemplaire affiché : sa carte est
  // mise en évidence dans la liste.
  membreChoisi: string | null;
  setReleaseConfirm: Dispatch<SetStateAction<{ listId: string; selector: ExclusionSelector; } | null>>;
  setReleaseArtifactsConfirm: Dispatch<SetStateAction<{ listId: string; selector: ExclusionSelector; } | null>>;
  setRemoveMemberConfirm: Dispatch<SetStateAction<{ listId: string; selector: ExclusionSelector; } | null>>;
  // L'état du rappel des auras, le même que celui d'« État de mon monstre ».
  rappelAuras: boolean;
  listHasValidated: boolean;
  setReleaseAllConfirm: Dispatch<SetStateAction<string | null>>;
  // Forme de bureau de la colonne « Monstre » (`bureau/ListeDeTravailBureau.tsx`),
  // que le téléphone ne prend pas : aucun titre ni carte autour de la liste ;
  // « Rechercher un monstre… » est sous « Liste active » (`OptimizerListPicker`).
  bureau?: boolean;
  // « Régler / Modifier le speed tune » sur une équipe : absent hors d'une
  // liste de siège (feat-speed-tune-depuis-optimizer.md).
  onSpeedTune?: (equipe: EquipeOptimizer) => void;
  // « Enregistrer dans Mes équipes » sur une équipe (docs/02-app/compte/feat-equipes.md).
  onEnregistrerEquipe?: (equipe: EquipeOptimizer) => void;
  // L'ordre de tour et les ticks (feat-ordre-et-tick.md) : l'état de chaque
  // membre et les gestes de sa carte.
  ordreEtTick: OrdreEtTick;
}

export default function MonstresDeLaListe({ activeList, activeMembers, setEquipeOuverte, lists, optimizer, exclusionData, artifacts, rapportZoneC, groupesMembres, runeById, artifactById, choisirMembreDeLaListe, membreChoisi, setReleaseConfirm, setReleaseArtifactsConfirm, setRemoveMemberConfirm, rappelAuras, listHasValidated, setReleaseAllConfirm, bureau = false, onSpeedTune, onEnregistrerEquipe, ordreEtTick }: MonstresDeLaListeProps) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const o = textes.optimizer;
  const z = o.zoneC;
  const langue = useLangue();
  const { tours } = ordreEtTick;
  // Au téléphone, le titre nomme la liste et son compte ; au bureau,
  // aucun titre : « Liste active » nomme la liste juste au-dessus.
  const titre = (
    <>
      <p className="truncate text-[12px] font-semibold text-ink-dim">
        {activeList ? z.monstresDe(activeList.name) : z.monstres}
      </p>
      {activeList && <span className="flex-none text-[11px] text-ink-dimmer">{activeMembers.length}</span>}
    </>
  );
  // ⚠️ **Au bureau, pas de carte autour de la liste** : elle est
  // une section du panneau de sa colonne (docs/02-app/optimizer/ecran/README.md,
  // « Panneaux et sections ») ; chaque monstre garde sa propre carte. Le
  // téléphone garde aussi la carte de la liste.
  // Au bureau, la hauteur que « Monstre » laisse à la liste (`PageBureau`).
  const hauteurListe = useContext(HauteurListeContext);
  return (
    <div className={bureau ? 'relative' : 'rounded-lg border border-border-soft bg-panel2/60 p-2.5'}>
      {!bureau && <div className="mb-1.5 flex items-baseline justify-between gap-2">{titre}</div>}

      {/* Le rapport des critères se lit hors du flux, depuis une icône à place
          réservée au bout de la ligne d'annonce ; la liste garde la hauteur. */}
      <OptimizerBackupBar debut={<Bouton libelle={o.equipe.lier} title={o.equipe.lier} taille="sm" pleineLargeur disabled={!activeList}
        onClick={() => activeList && setEquipeOuverte({ listId: activeList.id, equipe: null })} />} listes={lists} optimizer={optimizer} data={exclusionData} artifactIds={new Set(artifacts.map(a => a.id))}
        fin={<span className="inline-flex h-6 w-6 flex-none compact:h-10 compact:w-10">
          {rapportZoneC.length > 0 && <MotifHorsFlux titre={z.rapport} messages={rapportZoneC}
            libelle={z.rapportMessages(rapportZoneC.length)} />}
        </span>} />
      <div className="sr-only" role="status" aria-label={z.rapport}>
        {rapportZoneC.map((message, index) => <p key={index}>{message}</p>)}
      </div>

      {activeMembers.length === 0 ? (
        <p className="px-0.5 py-3 text-center text-[12px] italic text-ink-dim">
          {activeList ? z.listeVide : z.choisirListe}
        </p>
      ) : (
        // Au téléphone, bornés à 412 px : la liste prend la hauteur de ses
        // membres jusque-là, puis défile pour garder les critères accessibles.
        // ⚠️ Au bureau, aucune borne fixe : la liste prend au plus la hauteur
        // que la colonne « Monstre » lui laisse (`HauteurListeContext`), et
        // défile seule au-delà ; la colonne ne défile pas (décision de
        // l'utilisateur).
        // ⚠️ `relative` : la liste contient ses descendants en absolu (les
        // textes `sr-only` des équipes et des membres). Sans elle, leur
        // ancêtre positionné était la racine : la liste ne les rognait pas,
        // et ceux des membres cachés sous son bas allongeaient la colonne
        // « Monstre », qui défilait alors que tout semblait tenir.
        <div data-liste-membres="" className={`relative mt-1 space-y-1 overflow-y-auto ${bureau ? '' : 'max-h-[412px]'}`}
          style={bureau && hauteurListe != null ? { maxHeight: hauteurListe } : undefined}>
          {groupesMembres.filter(g => g.members.length > 0).map((g, numero) => {
            const membres = g.members.map(m => {
              const resolved = resolveExclusionEntry(m.selector, exclusionData);
              const lead = resolved ? leadEffectifMembreOptimizer(lists, m.listId, m.selector, resolved.monster.element) : null;
              return { m, resolved, motif: g.equipe?.lead && lead?.type === 'aucun' ? lead.motif : undefined };
            });
            const groupe = g.equipe && tours?.groupes.find((x) => x.equipe?.id === g.equipe.id);
            const inactifs = membres.filter(m => m.motif).length;
            return <section key={g.equipe?.id ?? 'sans-equipe'} aria-label={g.equipe ? z.equipe(numero + 1) : z.sansEquipe} className={`space-y-0.5 ${g.equipe ? `rounded-lg p-1.5 ${numero % 2 === 0 ? 'bg-equipe-a' : 'bg-equipe-b'}` : ''}`}>
            {g.equipe && <div className="grid grid-cols-[max-content_minmax(0,max-content)_max-content_1fr_max-content_max-content] items-center gap-x-px py-0.5">
              {/* Lead, numéro, compte des leads inactifs et gestes de l'équipe sur une seule ligne.
                  ⚠️ Six cases dans une colonne de 330 px : l'écart est d'un pixel (le lead garde
                  le sien) et « Speed tune » perd son mot au doigt, sans quoi le numéro de
                  l'équipe se tronque. Les gestes en `max-content` : seul le numéro rétrécit,
                  jamais un bouton qui passerait à la ligne. */}
              <span className="flex h-7 items-center whitespace-nowrap pr-0.5">
                {g.equipe.lead ? <LeadPill ls={g.equipe.lead} titre={z.leadEquipe(g.equipe.lead.amount, nomStatLead(jeu, g.equipe.lead.stat), nomZoneLead(jeu, g.equipe.lead.area))} /> : <span className="text-xs text-ink-dim">{z.sansLead}</span>}
              </span>
              {/* Le numéro seul : le leader, tronqué à toutes les largeurs, ne se lisait jamais. */}
              <span title={z.equipe(numero + 1)} className="min-w-0 truncate text-xs font-semibold text-ink">{z.equipe(numero + 1)}</span>
              {/* Le compte en court (« ⚠ 2 »), la phrase en infobulle et pour les lecteurs
                  d'écran : en toutes lettres, sa place réservée chassait les gestes de la ligne. */}
              <span className="inline-grid whitespace-nowrap text-micro text-warn" title={inactifs ? z.leadsInactifs(inactifs) : undefined}>
                <span className="invisible col-start-1 row-start-1" aria-hidden>⚠ 5</span>
                <span className={`col-start-1 row-start-1 ${inactifs ? '' : 'invisible'}`} aria-hidden>⚠ {inactifs}</span>
                {inactifs > 0 && <span className="sr-only">{z.leadsInactifs(inactifs)}</span>}
              </span>
              {/* « Enregistrer dans Mes équipes », centré dans la place entre le numéro et
                  « Speed tune », dans une case oblongue de même hauteur : grisé tant qu'aucun
                  membre n'a de runes validées, l'infobulle dit pourquoi.
                  Sa case prend la place libre ; quand elle manque, le numéro se tronque avant
                  que le bouton ne déborde. Le compte « ⚠ » se glisse entre le numéro et elle :
                  son double invisible, à droite du bouton, le recentre sur l'espace entre le
                  numéro et « Speed tune » (il cède sa place quand elle manque). */}
              <span className="grid grid-cols-[1fr_auto_minmax(0,max-content)_1fr] items-center">
                {onEnregistrerEquipe && (() => {
                  const pret = equipeARunesValidees(g.equipe, lists.validated);
                  const libelle = pret ? o.equipe.enregistrerMesEquipes : o.equipe.validerDAbord;
                  // La hauteur de « Speed tune » (22 px, 40 au doigt), plus large que haute.
                  return <Bouton taille="carre" fond="doux" ton="accent" icone={<IconeEquipes size={16} />} disabled={!pret}
                    className="col-start-2 h-[22px] w-8 compact:w-12" aria-label={libelle} title={libelle} onClick={() => onEnregistrerEquipe(g.equipe!)} />;
                })()}
                {onEnregistrerEquipe && <span aria-hidden className="invisible col-start-3 overflow-hidden whitespace-nowrap pl-px text-micro">⚠ 5</span>}
              </span>
              {/* Place réservée hors siège : changer le contenu de la liste ne déplace pas « Modifier ». */}
              {/* ⚠️ `flex` : en ligne, le bouton se posait sur la ligne de base de sa case et
                  pouvait remonter d'un pixel par rapport à « Modifier l'équipe » selon la police. */}
              <span className={`flex ${onSpeedTune ? '' : 'invisible'}`} aria-hidden={!onSpeedTune}>
                <Bouton taille="xs" fond="doux" ton="accent" icone={<IconeSpeedTuning size={12} />} libelle={o.speedTune.titre} libelleAuDoigt={false} disabled={!onSpeedTune} tabIndex={onSpeedTune ? undefined : -1}
                  aria-label={g.equipe.speedTune?.plan ? o.speedTune.modifier : o.speedTune.regler}
                  title={g.equipe.speedTune?.plan ? o.speedTune.modifier : o.speedTune.regler} onClick={() => onSpeedTune?.(g.equipe!)} />
              </span>
              <Bouton taille="xs" fond="vide" libelle={o.equipe.modifier} onClick={() => setEquipeOuverte({ listId: g.equipe!.listId, equipe: g.equipe })} />
            </div>}
            {!g.equipe && <p className="py-1 text-xs font-semibold text-ink-dim">{z.sansEquipe}</p>}
          {membres.map(({ m, resolved, motif }) => {
            const key = exclusionSelectorKey(m.selector);
            const build = findValidatedBuild(lists.validated, lists.activeListId, key);
            const absentes = build ? runesManquantesDuBuild(build, runeById) : [];
            const artsAbsents = build ? artefactsManquantsDuBuild(build, artifactById) : [];
            const choisi = key === membreChoisi;
            // ⚠️ Sur le voile du monstre affiché, le gris le plus clair, l'ambre
            // et la braise passent sous 4,5:1 : ses textes secondaires prennent
            // le gris moyen, les pictogrammes gardent leur couleur.
            const encreFaible = choisi ? 'text-ink-dim' : 'text-ink-dimmer';
            const manquants = [absentes.length ? z.runesAbsentes(absentes.length) : '', artsAbsents.length ? z.artefactsAbsents(artsAbsents.length) : ''].filter(Boolean).join(' · ');
            const tour = tours && tourDe(tours, key);
            const etat = tour && textesTour(textes, langue, tour.groupe, tours.contenu).etat(tour.membre, !!build);
            // La ligne d'état : un réglage cassé d'abord, puis les pièces
            // absentes du compte, puis la vitesse cherchée ou validée.
            const statut = etat && etat.ton !== 'good' && etat.ton !== 'neutre' ? etat : manquants ? { texte: manquants, ton: 'warn' as const }
              : etat ?? { texte: build ? o.validation.valide : z.pasValide, ton: 'neutre' as const };
            const IconeStatut = statut.ton === 'bad' || statut.ton === 'warn' ? AlertTriangle : build ? CheckCircle2 : null;
            const gestes = (
              <>
                <OptimizerLeadInactif motif={motif ? o.motifsLead[motif] : undefined} />
                {build && (
                  <>
                    {/* ⚠️ **L’icône disait le contraire de l’action.** Ce
                        bouton LIBÈRE, et portait le `CheckCircle2` de la
                        validation — le même pictogramme que le badge
                        « Validé » posé juste à sa gauche. Il porte désormais
                        la roue barrée d’une interdiction, celle d’« Exclure
                        les runes déjà utilisées » : du point de vue du
                        monstre, libérer, c’est lui retirer ses runes. */}
                    <BoutonIcone
                      cadre
                      libelle={z.libererBuild}
                      icone={
                        <IconeInterdite cadre={false} taille={16}>
                          <img src={WHEEL_IMG} alt="" className="h-3.5 w-3.5 object-contain" />
                        </IconeInterdite>
                      }
                      onClick={() => setReleaseConfirm({ listId: m.listId, selector: m.selector })}
                      className="h-6 w-6 flex-none"
                    />
                    {/* ⚠️ **Rendre la PAIRE sans défaire le runage.** Un
                        artéfact physique ne se porte que sur un monstre à la
                        fois : on veut souvent le récupérer pour un autre sans
                        renoncer au runage déjà planifié. Affiché seulement
                        s’il y a quelque chose à rendre — un bouton qui ne
                        ferait rien serait pire qu’un bouton absent. */}
                    {(build.artifactIds ?? []).length > 0 && (
                      <BoutonIcone
                        cadre
                        libelle={z.libererArtefacts}
                        icone={
                          <IconeInterdite cadre={false} taille={16}>
                            <GameIcon name="artifact" size={13} />
                          </IconeInterdite>
                        }
                        onClick={() => setReleaseArtifactsConfirm({ listId: m.listId, selector: m.selector })}
                        className="h-6 w-6 flex-none"
                      />
                    )}
                  </>
                )}
                <BoutonIcone
                  cadre
                  libelle={z.retirer}
                  icone={<Trash2 size={14} className="text-ink-dim" />}
                  onClick={() =>
                    build
                      ? setRemoveMemberConfirm({ listId: m.listId, selector: m.selector })
                      : lists.removeMember(m.listId, m.selector)
                  }
                  className="h-6 w-6 flex-none"
                />
              </>
            );
            return (
              // Chaque monstre garde sa carte, au bureau aussi (décision de
              // l'utilisateur : plus lisible que des lignes sous un trait).
              // Le monstre affiché se repère d'un coup d'œil, dans la teinte de
              // sa bande d'équipe (la première hors équipe) — décision de
              // l'utilisateur : seules les couleurs du contour et du fond
              // changent, la carte ne bouge pas. ⚠️ Jamais le fond même de la
              // bande : la carte s'y fondait et semblait désélectionnée.
              <div key={key} data-carte-membre="" data-membre-optimizer={resolved?.monster.com2usId} aria-current={choisi || undefined}
                className={`rounded-lg border px-2 ${bureau ? 'py-1' : 'py-1.5'} ${!choisi ? 'bg-panel/60' : g.equipe && numero % 2 === 1 ? 'bg-equipe-b-trait/25' : 'bg-equipe-a-trait/25'} ${
                  statut.ton === 'bad' ? 'border-bad' : !choisi ? 'border-border-soft' : g.equipe && numero % 2 === 1 ? 'border-equipe-b-trait' : 'border-equipe-a-trait'}`}>
                {/* Deux lignes : le rang, le monstre et son tick ; puis son état.
                    ⚠️ Au bureau, les gestes sont sur la première : plus haute,
                    la carte faisait passer l'exemplaire dans un onglet sur un
                    écran de 730 px. Au téléphone, sur la seconde : le nom ne
                    gardait pas 50 px dans une colonne de 330. */}
                <div className="flex items-center gap-2">
                {tour && etat && <SelecteurRang groupe={tour.groupe} m={tour.membre} etat={etat} reglages={ordreEtTick} />}
                <ZoneCliquable
                  imbrique
                  disabled={!resolved}
                  onClick={() => choisirMembreDeLaListe(m, resolved)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <MonsterAvatar monster={resolved?.monster ?? null} size={24} className="flex-none" />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">
                    {resolved?.monster.name ?? o.equipe.introuvable}
                    {m.selector.source === 'unowned' && (
                      <span className={`ml-1 text-[10px] font-normal ${encreFaible}`}>{z.nonPossede}</span>
                    )}
                  </span>
                </ZoneCliquable>
                {tour && etat && <SelecteurTick groupe={tour.groupe} m={tour.membre} etat={etat} reglages={ordreEtTick} contenu={tours.contenu} />}
                {bureau && gestes}
                </div>
                <div className={`flex items-center gap-2 ${bureau ? 'leading-[14px]' : 'mt-1'}`}>
                <span data-etat-membre="" className={`flex min-w-0 flex-1 items-center gap-1 text-[11px] ${statut.ton === 'bad' ? 'font-semibold text-bad'
                  : choisi ? 'text-ink-dim' : statut.ton === 'warn' ? 'font-semibold text-warn' : statut.ton === 'good' ? 'font-semibold text-accent' : encreFaible}`}
                  title={manquants && statut.texte === manquants ? z.buildConserve : statut.texte}>
                  {IconeStatut && <IconeStatut size={12} className={`flex-none ${statut.ton === 'bad' ? 'text-bad' : statut.ton === 'warn' ? 'text-warn' : 'text-accent'}`} />}
                  <span className="min-w-0 truncate">{statut.texte}</span>
                </span>
                {!bureau && gestes}
                </div>
              </div>
            );
          })}
          {tours && groupe && <BandeTours groupe={groupe} contenu={tours.contenu} textes={textesTour(textes, langue, groupe, tours.contenu)} reglages={ordreEtTick}
            onPlacer={(cle, avant) => {
              const equipe = groupe.equipe!, cles = placerAvant(equipe.members.map(exclusionSelectorKey), cle, avant);
              lists.setTeams(lists.teams.map((e) => (e.id === equipe.id
                ? { ...e, members: cles.map((c) => e.members.find((s) => exclusionSelectorKey(s) === c)!) } : e)));
            }} />}
          </section>; })}
        </div>
      )}

      {/* ⚠️ **Le rappel des auras, AUSSI sous la liste**
          — là où l'on vient de cliquer : « État de mon monstre » est souvent
          hors de l'écran à ce moment, toujours au téléphone. Le MÊME rappel que la boîte des
          auras : même état (`rappelAuras`, posé par le seul geste d'un
          membre ci-dessus, `choisirMembreDeLaListe` d'OptimizerSection), donc même minuterie (`DUREE_ATTENTION_MS`) —
          jamais un second minuteur ni une seconde condition —, même message,
          même token (`warn` / `warn-soft`, un seul contour de 1 px).
          Au téléphone, rendu SANS condition du rappel, invisible le reste du
          temps : sa place est réservée sous la liste, rien ne bouge quand il
          paraît ni quand il s'efface. Monté avec la liste seulement : sans
          membre, aucun clic ne peut le poser.
          Pas d'`aria-live` : la boîte des auras, montée en permanence au
          téléphone, l'annonce déjà ; au bureau, où cette boîte ne l'est que
          colonne ouverte, la page l'annonce (`AnnonceRappelAuras`,
          PageBureau.tsx) — deux régions liraient deux fois la même phrase.
          Au téléphone, il vit dans le dépliement de la zone C, ouvert au
          moment du clic. */}
      {activeMembers.length > 0 && !bureau && (
        <p
          className={`mt-1 rounded-lg border border-warn bg-warn-soft px-2 py-1 text-xs font-semibold text-warn ${
            rappelAuras ? 'animate-[apparition_200ms_var(--ease-out)]' : 'invisible'
          }`}
        >
          {o.auras.rappel}
        </p>
      )}
      {/* Au bureau, le rappel sort du flux : aucune place n'est
          réservée sous la liste, et il paraît en surimpression au bas de la
          carte (positionnée), DANS ses bords — la colonne des essentiels
          défile seule et rognerait un débordement. Fond `panel` plein : il
          reste lisible par-dessus les lignes. Sans événement de pointeur, il
          ne masque aucun bouton pendant ses 3 s. */}
      {activeMembers.length > 0 && bureau && rappelAuras && (
        <p className="pointer-events-none absolute inset-x-2.5 bottom-2.5 z-10 animate-[apparition_200ms_var(--ease-out)] rounded-lg border border-warn bg-panel px-2 py-1 text-xs font-semibold text-warn">
          {o.auras.rappel}
        </p>
      )}

      {listHasValidated && activeList && (
        <Bouton
          ton="neutre"
          fond="vide"
          trait="plein"
          taille="sm"
          pleineLargeur
          icone={<Unlock size={13} />}
          libelle={z.libererTout(activeList.name)}
          onClick={() => setReleaseAllConfirm(activeList.id)}
          className="mt-2"
        />
      )}
    </div>
  );
}
