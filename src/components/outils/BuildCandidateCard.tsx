import { ReactNode, RefObject, useLayoutEffect, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Pin, PinOff } from 'lucide-react';
import { ArtifactDetail, RelicDetail, RuneDetail } from '../../types';
import { BuildCandidate, candidateMetricTotal } from '../../lib/runeBuildOptim';
import type { PlafondEfficience } from '../../lib/efficiencePlafonnee';
import { activeSets } from '../../lib/effects';
import { EtatRelique } from '../../lib/relicQueue';
import { RuneMetric, formatRuneMetric } from '../../hooks/useRuneMetric';
import { entierAffiche, moyenneParRune } from '../../lib/valeursAffichees';
import type { ColonneResultat } from '../../lib/colonnesResultats';
import { ArtifactDetailBox, RuneDetailBox } from '../PieceDetail';
import RuneWheel from '../RuneWheel';
import ArtifactSlots from '../ArtifactSlots';
import RelicSlot, { RelicDetailBox } from '../RelicSlot';
import StatPanel from '../StatPanel';
import { COMPACT, useMediaQuery } from '../../hooks/useMediaQuery';
import { Bouton, BoutonIcone, FlottantAuto } from '../../ui';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { formatNombre } from '../../i18n/format';
import { nomSet } from '../../i18n/jeu';

interface Props {
  rank: number;
  candidate: BuildCandidate;
  runeById: Map<number, RuneDetail>;
  // La paire d'artéfacts retenue POUR CE BUILD.
  //
  // ⚠️ **Elle varie d'une carte à l'autre** : ce n'est pas la paire des
  // artéfacts équipés, identique partout.
  // Deux builds voisins n'appellent pas les mêmes artéfacts, et ce sont ces
  // pièces-là qui ont servi à calculer `candidate.stats` — montrer autre chose
  // afficherait des stats et un équipement qui ne vont pas ensemble.
  artifacts: ArtifactDetail[];
  /**
   * L'état de la relique de CE build,
   * `etatReliqueDuBuild` (relicQueue.ts) — SEULE source, jamais recalculé
   * ici. `undefined` : aucune dimension relique dans cette recherche (hors
   * mode `recherche`) — traité comme `fixe` sans
   * relique, la case reste affichée, grisée « aucune ».
   */
  etatRelique?: EtatRelique;
  // Occupation par `rid` (`n / 150`), affichée dans le détail de la
  // relique — nécessaire seulement quand `etatRelique.etat === 'resolue'` ou
  // `'fixe'` avec une relique.
  relicUsageById?: Record<number, number>;
  // ⚠️ Plus de `paireProvisoire` : une carte n'est
  // affichée qu'une fois son équipement résolu — avant, sa place dit
  // « Vérification… » (`PlaceEnVerification`, plus bas).
  metric: RuneMetric;
  // « Plafonner l'efficience » de la recherche qui a produit la carte
  // (`SearchParams.plafondEfficience`), jamais l'interrupteur courant.
  plafondEfficience: PlafondEfficience | null;
  // Identité de la pièce actuellement ouverte, PARTAGÉE entre tous les
  // résultats affichés — voir OptimizerSection.tsx / useOptimizerState.ts.
  // ⚠️ **UNE seule clé pour les runes ET les artéfacts**, partagée entre
  // TOUTES les cartes : c’est la seule forme qui garantit qu’un seul détail
  // reste ouvert. Deux états, même bien synchronisés, se désynchronisent au
  // premier chemin oublié — c’est précisément ce qui laissait un artéfact
  // ouvert quand on cliquait une rune.
  openDetailKey: string | null;
  onToggleDetail: (key: string) => void;
  // Dégâts du sort visé pour CE candidat, quand l'objectif « Dégâts réels »
  // est actif — `undefined` sinon. ⚠️ Calculé par le PARENT (qui détient le
  // sort résolu et l'adversaire) plutôt que reconstruit ici : cette carte
  // n'a aucune raison de connaître le modèle de dégâts, et le parent trie
  // déjà sur exactement la même valeur.
  // ⚠️ `delta` : l'écart avec le build de référence, fourni SEULEMENT quand
  // cette carte est celle qu'on compare. Sur la même prop que la valeur qu'il
  // qualifie, pour qu'on ne puisse pas afficher l'un sans l'autre.
  degatsReels?: { total: number; partPvCible: number; delta?: number };
  // Les PV EFFECTIFS de ce candidat — la valeur qui l'a classé quand
  // l'objectif ou le tri courant est « PV effectifs ». `undefined` sinon.
  // ⚠️ Même raison que `degatsReels` d'être calculée par le PARENT : c'est le
  // chiffre qui ORDONNE les cartes, il doit venir de la même source que le
  // tri, jamais d'une formule recopiée ici.
  pvEffectifs?: { total: number; delta?: number };
  // Écart d'efficience/score total avec la référence — la ligne de mesure en
  // tête de carte est toujours affichée, donc son écart aussi quand on compare.
  metricDelta?: number;
  // Bouton « Valider » (réservation des 6 runes de CE build, voir
  // docs/02-app/optimizer/,
  // « Créer, valider et réserver dans une liste »).
  // `undefined` : aucun bouton — cas d'un monstre non réellement possédé
  // (repli stats de base, voir OptimizerSection.tsx), rien à réserver sur un
  // exemplaire qui n'existe pas dans le compte.
  onValidate?: () => void;
  /**
   * Ce candidat est-il DÉJÀ le build validé pour ce monstre ? Comparaison
   * faite par le parent (voir `EtatValidation`, optimizer/types.ts).
   *
   * - `'non'` — rien de réservé pour ces runes : « Valider ce build ».
   * - `'oui'` — mêmes runes ET même paire : bouton désactivé, « Validé ».
   * - `'artefacts'` — mêmes runes, PAIRE DIFFÉRENTE : bouton ACTIF,
   *   « Valider les artéfacts ».
   *
   * ⚠️ **Le troisième état n'est pas un raffinement.** Sans lui, un candidat
   * aux mêmes runes mais aux artéfacts différents affichait « Validé » et
   * n'offrait plus rien : l'utilisateur voyait des stats qui ne sont pas
   * celles réservées, sans aucun moyen de les valider. Un artéfact entre dans
   * les statistiques du monstre — deux paires, deux builds.
   */
  validated?: 'non' | 'oui' | 'artefacts';
  // ⚠️ **Une rune de ce build est DÉJÀ RÉSERVÉE** pour un autre monstre de la
  // liste active : le bouton reste AFFICHÉ mais désactivé, et dit pourquoi.
  // Le retirer laisserait croire que ce build n'est pas validable du tout,
  // alors qu'il le redeviendra dès qu'on libère la rune. `null` = aucun
  // conflit. Le texte nomme le monstre concerné, comme le fait la fiche.
  conflit?: string | null;
  /**
   * Ouvre/ferme la comparaison de CE build avec la référence. `undefined` :
   * pas de bouton — aucun monstre résolu, donc aucune référence à comparer.
   */
  onCompare?: () => void;
  // Classement perdu : la carte reste lisible, « Comparer » et « Valider »
  // gardent leur place, désactivés.
  inactif?: boolean;
  /**
   * L'écart, statistique par statistique, entre ce build et la référence —
   * fourni SEULEMENT quand cette carte est celle qu'on compare.
   *
   * ⚠️ **Calculé par le PARENT**, comme `degatsReels` juste au-dessus et pour
   * la même raison : la référence est la fiche affichée, donc le build validé
   * quand il en existe un, et cette carte n'a aucune raison de savoir
   * comment cette résolution se fait.
   */
  comparaison?: { key: string; label: string; suffix: string; delta: number }[];
  // Le rendu du bureau (en-tête, lignes de stats resserrées). ⚠️ **La carte
  // garde son cadre aux deux formats** (contour et fond) : sans lui, au
  // bureau, les résultats se lisaient mal d'une carte à l'autre (décision de
  // l'utilisateur, docs/02-app/optimizer/ecran/README.md, « Panneaux et
  // sections »). Ses rangées « Dégâts », « PV effectifs » et ses écarts
  // gardent leur contour fin aux deux formats (décision de l'utilisateur).
  bureau?: boolean;
  // La colonne qui trie les résultats : sa valeur est mise en avant sur la
  // carte (la ligne de la fiche de stats, ou la valeur moyenne en accent ;
  // PV effectifs et dégâts ont déjà leur rangée). La couleur seulement :
  // rien ne change de taille quand le tri change.
  colonneTriee?: ColonneResultat | null;
  /**
   * L'identité de la carte pour les détails ouverts (`openDetailKey`), quand
   * elle n'est pas celle de ses runes : un build épinglé peut aussi figurer
   * dans la page affichée, et ses deux cartes ne doivent ouvrir qu'UN détail
   * à la fois chacune. Défaut : les runes du candidat.
   */
  cleCarte?: string;
  /**
   * Les builds épinglés (resultats.md, § Builds épinglés). `numero` : le
   * numéro d'épinglage de ce build, `null` s'il n'est pas épinglé ; `zone` :
   * la carte est rendue parmi les épinglés, son numéro remplace son rang.
   * `basculer` épingle ou libère ; `complet` : dix déjà épinglés, le bouton ne
   * peut plus que libérer. Absent : pas de bouton (aucun monstre résolu).
   */
  epingle?: { numero: number | null; zone: boolean; basculer: () => void; complet: boolean };
}

// ⚠️ Même FORME que l'affichage de l'équipement actuellement équipé (RTA/
// Siège/« Équipement actuel » de l'Optimizer) — roue de RuneWheel.tsx et
// emplacements d'ArtifactSlots.tsx, pas une rangée de cadres à plat — mais à
// une échelle réduite pour tenir dans une carte de résultat sans l'alourdir.
// ⚠️ Calibrée pour que DEUX cartes tiennent par ligne dans le conteneur
// `max-w-3xl` (768px) de OptimizerSection.tsx — voir le `minmax` du grid.
/**
 * Un écart avec le build de référence, à gauche de la valeur qu'il qualifie,
 * sur sa ligne (`EmplacementEcart`).
 *
 * ⚠️ Un seul composant pour les trois (dégâts, PV effectifs, efficience) :
 * trois rendus séparés auraient divergé de couleur ou de format au premier
 * ajustement, et c'est précisément la comparaison entre eux qui compte.
 * ⚠️ Un écart NUL s'affiche, en gris — même raison que dans la grille de
 * comparaison des stats : une valeur absente se lirait « non comparée ».
 */
function Delta({ valeur, suffixe = '' }: { valeur: number; suffixe?: string }) {
  const langue = useLangue();
  const arrondi = Math.round(valeur * 10) / 10;
  return (
    <span
      className={`font-mono text-nano tabular-nums ${
        arrondi > 0 ? 'text-good' : arrondi < 0 ? 'text-bad' : 'text-ink-dimmer'
      }`}
    >
      {arrondi > 0 ? '+' : ''}
      {formatNombre(arrondi, langue)}
      {suffixe}
    </span>
  );
}

/**
 * La place d'un écart À GAUCHE de sa valeur : réservée même vide, à
 * la largeur d'un écart courant (« −12,3 % », 44 px), pour que son apparition
 * au clic sur « Comparer » ne déplace ni la valeur ni ce qui l'entoure.
 * ⚠️ Taille et interligne de l'écart (`text-nano`) sur la place elle-même :
 * sans eux, elle prenait l'interligne du corps du texte, et la ligne
 * grandissait de 5 px à l'apparition de l'écart (mesuré).
 */
function EmplacementEcart({ children }: { children: ReactNode }) {
  return <span className="min-w-11 text-right text-nano">{children}</span>;
}

const WHEEL_SCALE = 0.45;
const ARTIFACT_SCALE = 0.45;

// « Valider », au bureau : 160 px, la largeur de son plus long libellé
// (« Valider les artéfacts », 123 px mesurés) — passer à « Validé » ne change
// pas sa largeur.
const VALIDER_BUREAU = 'w-40';

// Une combinaison trouvée : les artéfacts (fixes) et les 6 runes (sur la
// roue, façon jeu), les sets obtenus, le panneau de stats (base+bonus ↔
// total, comme la fiche pleine page) et la valeur totale dans la mesure
// choisie (Efficience ou Score SW — réglage global, voir compte/runes.md).
export default function BuildCandidateCard({
  rank,
  candidate,
  runeById,
  artifacts,
  etatRelique,
  relicUsageById,
  metric,
  plafondEfficience,
  openDetailKey,
  onToggleDetail,
  degatsReels,
  onValidate,
  conflit,
  validated,
  onCompare,
  inactif = false,
  comparaison,
  pvEffectifs,
  metricDelta,
  bureau = false,
  colonneTriee = null,
  cleCarte,
  epingle,
}: Props) {
  const textes = useTraduction();
  const langue = useLangue();
  const jeu = textes.jeu;
  const ca = textes.optimizer.carte;
  const runes = candidate.runeIds.map((id) => runeById.get(id)).filter((r): r is RuneDetail => !!r);
  const sets = activeSets(runes.map((r) => r.set));
  // ⚠️ Une même rune peut apparaître dans PLUSIEURS candidats affichés (une
  // bonne rune revient souvent) : identifier par le seul `rune.id` ferait
  // s'ouvrir deux popovers d'un coup si cette rune figure dans deux cartes.
  // La clé combine donc la carte (runeIds du candidat) et le slot.
  const candidateKey = cleCarte ?? candidate.runeIds.join('-');
  // ⚠️ PAS `candidate.effTotal` : figé dans la mesure active au moment de la
  // recherche, il devient incohérent avec le popover d'une rune individuelle
  // (recalculé en direct) si l'utilisateur bascule Efficience ↔ Score après
  // coup sans relancer — voir runeBuildOptim.ts.
  const liveTotal = candidateMetricTotal(candidate, runeById, metric, plafondEfficience);

  // ⚠️ Les artéfacts avaient ici un état LOCAL, au motif qu'ils étaient
  // « identiques d'une carte à l'autre, donc pas besoin d'un état partagé ».
  // La prémisse a cessé d'être vraie (chaque build porte SA paire), et elle ne
  // couvrait de toute façon pas le cas rune↔artéfact, ouvert dès l'origine :
  // deux états distincts laissaient les DEUX popovers affichés.
  //
  // ⚠️ Les trois sortes partagent donc une clé, préfixée pour rester
  // distinguables : `a<kind>` pour un artéfact, `r<slot>` pour une rune,
  // `relic` (fixe, un seul emplacement) pour la relique. Sans préfixe,
  // l'ancien format `<candidateKey>-<slot>` ne se relisait pas.
  const cleArtefact = (kind: string) => `${candidateKey}-a${kind}`;
  const cleRune = (slot: number) => `${candidateKey}-r${slot}`;
  const cleRelique = `${candidateKey}-relic`;
  const detailOuvertIci = openDetailKey?.startsWith(`${candidateKey}-`) ?? false;

  // ⚠️ Même bascule flottant (souris) / en ligne (doigt) que MonsterGear.tsx —
  // voir sa justification. Le flottant, à taille fixe (260×320), débordait de
  // l'écran sur une carte de résultat déjà compacte en mobile.
  const auDoigt = useMediaQuery(COMPACT);
  // La relique à droite de la roue : la disposition du téléphone seul. Une
  // tablette en paysage (iPad, 1 024 px) prend la page de bureau au doigt, où
  // la carte descend sous 360 px : relique à droite, le contenu (354 px)
  // débordait des deux côtés et la fiche de stats était coupée à gauche.
  const reliqueADroite = auDoigt && !bureau;
  const suffixe = detailOuvertIci ? openDetailKey!.slice(candidateKey.length + 1) : null;
  const openArtifact = suffixe?.startsWith('a') ? artifacts.find((a) => a.kind === suffixe.slice(1)) : undefined;
  const openRelique = suffixe === 'relic';
  // ⚠️ `suffixe !== 'relic'` D'ABORD : `'relic'` commence lui aussi par `r`,
  // sans quoi `Number('elic')` (NaN) serait silencieusement comparé plus bas —
  // inoffensif (NaN ne matche jamais un slot réel) mais faux par construction.
  const openRuneSlot = suffixe && suffixe !== 'relic' && suffixe.startsWith('r') ? Number(suffixe.slice(1)) : null;
  const openRune = openRuneSlot !== null ? runes.find((r) => r.slot === openRuneSlot) : undefined;

  // ⚠️ **Seule source** : `etatRelique` vient d'`etatReliqueDuBuild`
  // (relicQueue.ts), jamais recalculé ici. `undefined` (aucune dimension
  // relique dans cette recherche) se traite comme `fixe` sans relique — la
  // case reste affichée, grisée « aucune », comme `MonsterGear`.
  const relicSlot: { relic: RelicDetail | undefined; enAttente: boolean; marques: string[] } =
    !etatRelique || etatRelique.etat === 'fixe'
      ? { relic: etatRelique?.relique, enAttente: false, marques: [] }
      : etatRelique.etat === 'en attente'
        ? { relic: undefined, enAttente: true, marques: [] }
        : etatRelique.etat === 'rejete'
          ? // Jamais affiché en pratique (le classement l'a déjà écarté) —
            // repli sûr si ce chemin était emprunté quand même.
            { relic: undefined, enAttente: false, marques: [] }
          : {
              relic: etatRelique.relique,
              enAttente: false,
              marques: [
                ...(etatRelique.sansEffetSurLeTri ? [ca.reliqueSansEffet] : []),
                ...(etatRelique.equipeeExclue ? [ca.reliqueExclue] : []),
              ],
            };

  // Relique — même composant partagé que l'emplacement de `MonsterGear.tsx`
  // (`RelicSlot`), jamais une copie. `small` :
  // case resserrée à l'échelle 0,45 de cette carte. Un seul élément, posé à
  // l'un de deux endroits selon le pointeur : à droite de la roue au doigt,
  // SOUS la roue à la souris (voir la ligne fiche/artéfacts/roue).
  const relique = (
    <RelicSlot
      relic={relicSlot.relic}
      enAttente={relicSlot.enAttente}
      marques={relicSlot.marques}
      small
      selected={openDetailKey === cleRelique}
      onToggle={() => onToggleDetail(cleRelique)}
      renderOverlay={
        auDoigt
          ? undefined
          : (anchorRef) => (
              <FlottantAuto
                ouvert={openDetailKey === cleRelique}
                ancre={anchorRef}
                largeur={220}
                hauteur={120}
                rembourrage="md"
                // Appelé seulement quand ce détail est ouvert : basculer sa
                // clé le referme.
                onFermer={() => onToggleDetail(cleRelique)}
              >
                {/* Non-null : `RelicSlot` n'invoque `renderOverlay` que
                    dans sa branche « relique présente ». */}
                <RelicDetailBox
                  relic={relicSlot.relic!}
                  count={relicUsageById?.[relicSlot.relic!.id]}
                  encadre={false}
                />
              </FlottantAuto>
            )
      }
    />
  );

  // Parmi les épinglés, le numéro d'épinglage remplace le rang : il ne dit
  // plus rien d'une recherche peut-être déjà remplacée. Dans la page, un build
  // aussi épinglé garde son rang seul — son bouton enclenché dit qu'il l'est :
  // un numéro ajouté à l'en-tête le ferait passer à la ligne au bureau, et la
  // carte grandirait sous le bouton qu'on vient de cliquer.
  const rang = epingle?.zone && epingle.numero != null
    ? (
      <span className="inline-flex items-center gap-0.5 font-mono text-xs font-bold text-accent" aria-label={ca.epingleNumero(epingle.numero)}>
        <Pin size={12} aria-hidden />
        {epingle.numero}
      </span>
    )
    : <span className="font-mono text-xs font-bold text-star">#{rank}</span>;
  // Une phrase : police du texte (la mono ne sert qu'aux chiffres seuls) ;
  // `tabular-nums` aligne la valeur d'une carte à l'autre.
  const texteMoyen = (
    <span className={`text-xs tabular-nums ${colonneTriee === 'efficience' ? 'text-accent' : 'text-ink-dim'}`}>
      {ca.moyenne(metric === 'eff' ? textes.optimizer.resultats.quasi.efficienceMoyenne : textes.optimizer.resultats.quasi.scoreMoyen, formatRuneMetric(moyenneParRune(liveTotal), metric))}
    </span>
  );
  const ecartMoyen = metricDelta != null && <Delta valeur={metricDelta / 6} suffixe={metric === 'eff' ? ' %' : ''} />;
  // ⚠️ **L'écart va À GAUCHE de la valeur, sur sa ligne, aux deux formats**
  // (décision de l'utilisateur) : sous elle, il faisait grandir la carte au
  // clic sur « Comparer », et le bouton descendait sous le pointeur. Sa place
  // est réservée (`EmplacementEcart`) : la valeur reste calée à droite et la
  // ligne garde sa hauteur, avec ou sans écart. Même forme pour la valeur de
  // l'objectif (PV effectifs, dégâts) : `groupeValeur`.
  const valeurMoyenne = (
    <span className="flex flex-none items-baseline gap-x-1.5">
      <EmplacementEcart>{ecartMoyen}</EmplacementEcart>
      {texteMoyen}
    </span>
  );
  const groupeValeur = 'flex flex-none items-baseline gap-x-1.5';
  const lesSets = sets.map((key, i) => (
    <span key={`${key}-${i}`} className="text-micro text-ink-dim">
      {nomSet(jeu, key)}
    </span>
  ));
  // « Valider » — réserve les 6 runes de CE build (bloquées pour les
  // recherches des AUTRES monstres de « Monstres déjà runés », voir
  // OptimizerSection.tsx). Absent (`onValidate` non fourni) pour un monstre
  // non réellement possédé — rien à réserver sur un exemplaire qui n'existe
  // pas dans le compte.
  // ⚠️ Au téléphone, les deux boutons SE PARTAGENT la largeur (demande
  // explicite), côte à côte plutôt qu'empilés : la carte garde la même
  // hauteur qu'avec un seul bouton — une rangée de plus par carte se paie sur
  // toute la grille de résultats. Le partage passe par une ENVELOPPE `flex-1`
  // autour d'un bouton `pleineLargeur` : un `flex-1` posé sur le bouton
  // lui-même ne s'applique pas : le `flex-none` du socle de `Bouton`
  // l'emporte dans la feuille de style.
  const place = (bouton: ReactNode) => (bureau ? bouton : <div className="flex min-w-0 flex-1">{bouton}</div>);
  // « Épingler » : une icône, entre « Comparer » et « Valider ». ⚠️ Pas de
  // libellé : au bureau, la carte la plus étroite (328 px) contient tout juste
  // « Comparer » et « Valider » à sa largeur fixe de 160 px ; un troisième
  // bouton écrit les faisait passer à la ligne. Le geste se nomme en infobulle
  // et pour le lecteur d'écran ; épinglé, le bouton reste enclenché (`actif`)
  // et libère.
  const epinglee = epingle?.numero != null;
  const boutonEpingle = epingle && (
    <BoutonIcone
      icone={epinglee ? <PinOff size={14} /> : <Pin size={14} />}
      libelle={epinglee ? ca.liberer : epingle.complet ? ca.epinglesComplets : ca.epingler}
      cadre
      actif={epinglee}
      disabled={!epinglee && epingle.complet}
      onClick={epingle.basculer}
      className="aspect-square self-center"
    />
  );
  const boutons = (onValidate || onCompare || epingle) && (
    <div className="mt-2.5 flex items-stretch gap-2">
      {onCompare && place(
        <Bouton
          onClick={onCompare}
          disabled={inactif}
          ton={comparaison ? 'accent' : 'neutre'}
          fond={comparaison ? 'doux' : 'vide'}
          taille="sm"
          icone={<ArrowLeftRight size={14} />}
          libelle={ca.comparer}
          pleineLargeur={!bureau}
        />
      )}
      {boutonEpingle}
      {onValidate && place(
        <Bouton
          onClick={onValidate}
          // ⚠️ Seul `'oui'` désactive. `'artefacts'` reste ACTIF : c'est
          // précisément l'état où il reste quelque chose à valider.
          disabled={inactif || validated === 'oui' || !!conflit}
          title={conflit ?? undefined}
          // Le ton « déjà réservé » ne vaut que pour l'identité complète —
          // sinon la carte se lirait comme terminée alors qu'elle attend
          // une action.
          //
          // ⚠️ **`alerte` pour « Valider les artéfacts », et c'est son sens
          // exact** : ce ton « ne dit rien de l'ACTION, il signale l'état
          // des DONNÉES » (voir Bouton.tsx). Ici la donnée signalée est
          // « ce que cette carte montre n'est pas ce qui est réservé ».
          // Sans lui, la carte se confondait avec toutes les autres cartes
          // non validées, alors que c'est la seule où il reste un écart à
          // combler.
          //
          // ⚠️ Un SEUL contour : `trait` vaut `plein` par défaut, donc le
          // bouton en porte déjà un — le ton en change la couleur, il n'en
          // superpose pas un second.
          ton={validated === 'oui' ? 'accent' : validated === 'artefacts' ? 'alerte' : 'neutre'}
          fond={validated === 'oui' || validated === 'artefacts' ? 'doux' : 'plein'}
          taille="sm"
          icone={validated === 'oui' ? <CheckCircle2 size={14} /> : undefined}
          libelle={
            validated === 'oui'
              ? textes.optimizer.validation.valide
              : conflit
                ? ca.runeReservee
                : validated === 'artefacts'
                  ? textes.optimizer.validation.validerArtefacts
                  : textes.optimizer.validation.validerBuild
          }
          pleineLargeur={!bureau}
          className={bureau ? VALIDER_BUREAU : undefined}
        />
      )}
    </div>
  );

  return (
    <div
      // ⚠️ `relative` + `z-10` UNIQUEMENT quand cette carte a un popover
      // ouvert (rune ou artéfact) : sans ça, son popover flottant pouvait se
      // retrouver visuellement recouvert par une carte VOISINE de la grille
      // de résultats, plus tard dans l'ordre du DOM — même sans chevauchement
      // apparent, l'empilement par défaut suit l'ordre du DOM, pas la
      // position à l'écran.
      // Un épinglé, parmi les épinglés, porte son contour en accent : le même
      // trait de 1 px, une autre couleur, pour séparer les épinglés de la page.
      className={`rounded-xl border ${epingle?.zone ? 'border-accent' : 'border-border'} bg-panel p-2.5 ${
        detailOuvertIci ? 'relative z-10' : ''
      }`}
      // Lu par `useHauteurDesCartes` : les places « Vérification… » prennent
      // la hauteur d'une carte réelle.
      data-carte-resultat=""
    >
      {bureau ? (
        // ⚠️ **Au bureau, l'en-tête tient sur une ligne** (décision de
        // l'utilisateur : la carte raccourcit) : le rang et ses sets à gauche,
        // la valeur moyenne calée à droite (décision de l'utilisateur), au lieu
        // d'une ligne de sets à part ; les boutons restent en bas de la carte,
        // comme au téléphone. Les sets se replient sous le rang plutôt que de
        // pousser la valeur : elle ne bouge pas d'une carte à l'autre.
        <div className="mb-2 flex items-baseline justify-between gap-x-2">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            {rang}
            {lesSets}
          </span>
          {valeurMoyenne}
        </div>
      ) : (
        <div className="flex items-start justify-between mb-2">
          {rang}
          {valeurMoyenne}
        </div>
      )}

      {/* ⚠️ Même traitement que les dégâts, et pour la même raison : c'est le
          chiffre qui a CLASSÉ ce candidat quand on optimise la survie. Sans
          lui, on triait par PV effectifs sans jamais voir la valeur triée —
          signalé à l'usage. */}
      {pvEffectifs && (
        <p className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 rounded-lg border border-border-soft bg-panel2 px-2 py-1">
          <span className="text-micro text-ink-dim">{textes.optimizer.objectifs.ehp}</span>
          <span className={groupeValeur}>
            <EmplacementEcart>{pvEffectifs.delta != null && <Delta valeur={pvEffectifs.delta} />}</EmplacementEcart>
            <span className="font-mono text-sm font-bold text-star">
              {formatNombre(entierAffiche(pvEffectifs.total), langue)}
            </span>
          </span>
        </p>
      )}

      {/* ⚠️ Le chiffre qui a servi à CLASSER ce candidat passe devant la
          mesure par rune : quand on optimise des dégâts, c'est lui qu'on
          compare d'une carte à l'autre. La part des PV de la cible le rend
          lisible sans calcul mental (« ça tue ou pas »), le seul rôle des PV
          adverses saisis — ils n'entrent jamais dans le classement. */}
      {degatsReels && (
        <p className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 rounded-lg border border-border-soft bg-panel2 px-2 py-1">
          <span className="text-micro text-ink-dim">{ca.degats}</span>
          <span className={groupeValeur}>
            <EmplacementEcart>{degatsReels.delta != null && <Delta valeur={degatsReels.delta} />}</EmplacementEcart>
            {/* La mono sur le chiffre seul : « tue la cible » / « N % des PV »
                est une phrase, en police du texte. */}
            <span className="text-sm font-bold text-star">
              <span className="font-mono">{formatNombre(entierAffiche(degatsReels.total), langue)}</span>
              <span className="ml-1.5 font-normal text-micro text-ink-dim">
                {degatsReels.partPvCible >= 100 ? ca.tueLaCible : ca.partPv(Math.round(degatsReels.partPvCible))}
              </span>
            </span>
          </span>
          {/* ⚠️ **Il y avait ici une rangée réservée « artéfacts pas encore
              optimisés »**, toujours présente pour que la hauteur de la carte
              ne change pas quand la file trouvait sa paire. Retirée avec la
              carte provisoire elle-même : une carte
              n'apparaît plus qu'une fois résolue, la mention ne pouvait plus
              s'afficher.

              ⚠️ **Il y avait aussi un « +X % grâce aux artéfacts ». RETIRÉ, et
              pas réparé.** Il comparait la paire retenue à la paire SUPPOSÉE —
              celle que le moteur postule pendant qu’il classe les builds. C’est
              un détail d’implémentation : personne n’a de raison de savoir
              qu’elle existe, encore moins d’en vouloir un pourcentage.
              Signalé à l’usage (« je ne sais pas ce qu’il est censé
              représenter »), et c’était le bon diagnostic — le corriger aurait
              donné un nombre exact et toujours incompréhensible.

              ⚠️ Une comparaison n’a de sens que si sa RÉFÉRENCE se nomme.
              Celle qui se nomme — « par rapport aux artéfacts que ce monstre
              porte aujourd’hui » — vit dans « Meilleurs artéfacts pour ce
              build » (OptimizerSection.tsx), où les deux termes partagent le
              même build. Ici, le total affiché inclut DÉJÀ la paire retenue, et
              cette paire est montrée juste à côté : la carte se suffit. */}
        </p>
      )}

      {!bureau && sets.length > 0 && <p className="mb-2 flex flex-wrap items-center gap-1 text-micro text-ink-dim">{lesSets}</p>}

      {/* ⚠️ Panneau de stats à GAUCHE, artéfacts + roue à DROITE — carte
          compacte, en ligne plutôt qu'empilée verticalement (demande
          explicite : « les runes et les artefacts affichés à droite de la
          fiche de statistiques »). */}
      {/* ⚠️ EN PILE sous `sm` : la table de stats, les artéfacts et la roue de
          runes tiennent sur une ligne à partir de 360 px de carte, pas en
          dessous — les trois blocs s'y écrasaient jusqu'à devenir illisibles.
          Empilés, chacun garde sa taille de lecture. */}
      <div className="flex flex-col items-center justify-center gap-2 sm:flex-row">
        <StatPanel stats={candidate.stats} serre={bureau}
          ligneMiseEnAvant={colonneTriee && colonneTriee !== 'efficience' && colonneTriee !== 'ehp' && colonneTriee !== 'degats_reels' ? colonneTriee : null} />
        {/* ⚠️ SUR LA PAGE DE BUREAU, la relique est TOUJOURS SOUS LA ROUE (carte de résultat seulement) :
            fiche 200 px + artéfacts 26 px + roue 94 px (échelle 0,45) et leurs
            écarts font 332 px, ce qu'une carte de 360 px contient tout juste
            (au bureau, fiche resserrée de 174 px : 306 px dans une carte de
            328, sa largeur au plancher, voir GrilleResultats.tsx) —
            la relique à droite de la roue débordait des deux côtés. Grille à
            deux colonnes : artéfacts | roue, puis la relique dans la case sous
            la roue, centrée. Les artéfacts restent centrés sur la ROUE (la
            rangée du haut), pas sur roue + relique. La colonne vaut
            `min-content`, soit la largeur fixe de la roue : la relique et ses
            marques s'y replient sans l'élargir, en entier — et la relique ne
            change jamais de place quand la file la résout.
            Au téléphone, la relique reste à droite de la roue : sa
            disposition, gardée telle quelle. Une tablette au doigt sur la page
            de bureau suit la page, pas le pointeur (`reliqueADroite`). */}
        <div
          className={
            reliqueADroite
              ? 'flex flex-none items-center gap-1'
              : 'grid flex-none grid-cols-[auto_min-content] items-center gap-1'
          }
        >
          <ArtifactSlots
            artifacts={artifacts}
            scale={ARTIFACT_SCALE}
            isSelected={(a) => openDetailKey === cleArtefact(a.kind)}
            onSelectArtifact={(a) => onToggleDetail(cleArtefact(a.kind))}
            // Mêmes dimensions que pour une rune : les deux cartes partagent la
            // même coquille (voir PieceDetail.tsx), donc le même encombrement.
            // ⚠️ `rembourrage="md"` + `encadre={false}` : le flottant pose déjà
            // le cadre, la carte n'a plus à poser le sien — sinon carte dans
            // une carte, à deux rayons de coin différents.
            renderOverlay={
              auDoigt
                ? undefined
                : (a, _i, anchorRef) => (
                    <FlottantAuto
                      ouvert={openDetailKey === cleArtefact(a.kind)}
                      ancre={anchorRef}
                      largeur={260}
                      hauteur={320}
                      rembourrage="md"
                      onFermer={() => onToggleDetail(cleArtefact(a.kind))}
                    >
                      <ArtifactDetailBox artifact={a} encadre={false} />
                    </FlottantAuto>
                  )
            }
          />
          <RuneWheel
            runes={runes}
            scale={WHEEL_SCALE}
            isSelected={(r) => openDetailKey === cleRune(r.slot)}
            onSelectRune={(r) => onToggleDetail(cleRune(r.slot))}
            renderOverlay={
              auDoigt
                ? undefined
                : (r, _i, anchorRef) => (
                    <FlottantAuto
                      ouvert={openDetailKey === cleRune(r.slot)}
                      ancre={anchorRef}
                      largeur={260}
                      hauteur={320}
                      rembourrage="md"
                      onFermer={() => onToggleDetail(cleRune(r.slot))}
                    >
                      <RuneDetailBox rune={r} encadre={false} />
                    </FlottantAuto>
                  )
            }
          />
          {reliqueADroite ? relique : <div className="col-start-2 flex justify-center">{relique}</div>}
        </div>
      </div>

      {/* Au DOIGT : le détail sur sa propre ligne, sous artéfacts/roue/relique
          — voir MonsterGear.tsx. Les trois peuvent être ouverts en même temps
          (états indépendants) : ils s'empilent plutôt que de s'exclure. */}
      {auDoigt && (openArtifact || openRune || (openRelique && relicSlot.relic)) && (
        <div className="mx-auto mt-2 w-full max-w-[280px] space-y-2">
          {openArtifact && <ArtifactDetailBox artifact={openArtifact} />}
          {openRune && <RuneDetailBox rune={openRune} />}
          {openRelique && relicSlot.relic && (
            <RelicDetailBox relic={relicSlot.relic} count={relicUsageById?.[relicSlot.relic.id]} />
          )}
        </div>
      )}

      {boutons}

      {/* ⚠️ L'écart contre le build de RÉFÉRENCE — la fiche affichée, donc le
          build validé quand il en existe un. S'affiche SOUS les boutons : au
          clic, rien de ce qui précède ne bouge (docs/03-developpeur/interface/).
          ⚠️ Les écarts NULS sont montrés aussi, en gris. Ne garder que les
          stats qui changent ferait une liste dont la longueur varie d'une
          carte à l'autre, et laisserait croire qu'une stat absente n'a pas été
          comparée. */}
      {comparaison && (
        <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(72px,1fr))] gap-x-2 gap-y-0.5 rounded border border-border-soft bg-panel2 px-2 py-1.5">
          {comparaison.map((s) => (
            <div key={s.key} className="flex items-baseline justify-between gap-1">
              <span className="text-nano text-ink-dim">{(jeu.stats as Record<string, string>)[s.key] ?? s.label}</span>
              <span
                className={`font-mono text-nano tabular-nums ${
                  s.delta > 0 ? 'text-good' : s.delta < 0 ? 'text-bad' : 'text-ink-dimmer'
                }`}
              >
                {s.delta > 0 ? '+' : ''}
                {formatNombre(Math.round(s.delta), langue)}
                {s.suffix}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Une place de la page de résultats PAS ENCORE VÉRIFIÉE : un build la remplira une fois son équipement résolu et conforme
 * — jamais avant (`compositionDePage`, artifactQueue.ts).
 *
 * ⚠️ **Sa hauteur est réservée**, celle d'une carte : sans ça, chaque carte
 * qui arrive changerait la hauteur de sa rangée et ferait sauter la grille et
 * la pagination. Dans une rangée qui contient déjà une carte, la grille l'étire
 * à sa hauteur ; seule, elle prend `hauteur`, la plus petite carte mesurée à
 * l'écran (`useHauteurDesCartes`) — et, tant qu'aucune carte n'a été vue, une
 * hauteur de repli relevée au navigateur sur une carte « Dégâts réels », par
 * format : empilée au téléphone, en ligne à partir de `sm`.
 *
 * Le pointillé et le fond atténué sont ceux des emplacements vides de l'app ;
 * rien ne s'anime (une liste de résultats se voit cent fois).
 */
export function PlaceEnVerification({ rank, hauteur }: { rank: number; hauteur: number | null }) {
  const verification = useTraduction().optimizer.resultats.verification;
  return (
    <div
      aria-busy="true"
      className={`flex flex-col rounded-xl border border-dashed border-border bg-panel/40 p-2.5 ${
        hauteur == null ? 'min-h-[458px] sm:min-h-[388px]' : ''
      }`}
      style={hauteur == null ? undefined : { minHeight: hauteur }}
    >
      <span className="font-mono text-xs font-bold text-ink-dimmer">#{rank}</span>
      <span className="flex flex-1 items-center justify-center text-xs text-ink-dim">{verification}</span>
    </div>
  );
}

/**
 * La hauteur NATURELLE de la plus petite carte de résultat de la grille — ce
 * que prennent les places « Vérification… » seules sur leur rangée.
 *
 * ⚠️ **Naturelle, pas celle de la boîte** : la grille étire une carte à la
 * hauteur de sa rangée, et une place réservée l'étirerait à son tour — la
 * mesure se nourrirait d'elle-même. On mesure donc jusqu'au bas du dernier
 * enfant, plus le rembourrage et le trait du bas. La plus PETITE : une carte
 * au détail ouvert (au doigt) ou en comparaison ne gonfle pas les places.
 *
 * Relue après chaque rendu, avant la peinture (`useLayoutEffect`) : la carte qui
 * arrive et les places qui s'ajustent apparaissent dans la même image. `null`
 * tant qu'aucune carte n'a été mesurée ; la dernière mesure est gardée quand
 * la page n'en a plus.
 */
export function useHauteurDesCartes(grille: RefObject<HTMLElement | null>): number | null {
  const [hauteur, setHauteur] = useState<number | null>(null);
  useLayoutEffect(() => {
    const cartes = grille.current?.querySelectorAll<HTMLElement>(':scope > [data-carte-resultat]');
    if (!cartes || cartes.length === 0) return;
    const style = getComputedStyle(cartes[0]!);
    const pied = parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth);
    let min = Number.POSITIVE_INFINITY;
    cartes.forEach((carte) => {
      const dernier = carte.lastElementChild;
      if (dernier) min = Math.min(min, dernier.getBoundingClientRect().bottom - carte.getBoundingClientRect().top + pied);
    });
    if (!Number.isFinite(min)) return;
    // Au centième de pixel, jamais arrondie vers le haut : une place plus haute
    // que la carte d'une fraction de pixel ferait encore bouger sa rangée.
    const h = Math.round(min * 100) / 100;
    setHauteur((avant) => (avant === h ? avant : h));
  });
  return hauteur;
}
