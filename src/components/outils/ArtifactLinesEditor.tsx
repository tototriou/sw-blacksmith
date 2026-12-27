// Saisie des LIGNES VERROUILLÉES d'artéfact — « je veux au moins X % de cette
// sous-propriété », quel que soit ce que ça coûte en dégâts.
//
// ⚠️ **Une seule liste, pas une par sorte** — contrairement à l'éditeur de
// propriétés des Recommandations (RecoCard.tsx). Une ligne 200-299 n'appartient
// à AUCUNE des deux sortes d'avance : c'est l'optimiseur qui décide sur quelle
// pièce la placer. Demander à l'utilisateur de trancher lui ferait prendre une
// décision qui n'est pas la sienne, et lui ferait rater des paires.
//
// ⚠️ La sorte reste VISIBLE (pastille) parce qu'elle change le plafond : une
// ligne portable par les deux pièces se cumule jusqu'au double, une ligne
// exclusive plafonne au simple. Sans ça, saisir 60 % sur une ligne exclusive
// produirait une exigence que rien ne peut jamais satisfaire.

import { X } from 'lucide-react';
import { BoutonIcone, NumberField, Selecteur } from '../../ui';
import { ARTIFACT_KINDS, ArtifactKind, MAX_ARTIFACT_SUBS } from '../../types';
import { artifactSubName, artifactSubsFor } from '../../lib/effects';
import { useTraduction } from '../../hooks/useLangue';
import type { LexiqueJeu } from '../../i18n/jeu';
import { LigneVerrouillee, budgetEmplacements, plafondLigne } from '../../lib/artifactOptim';
import { ARTIFACT_SUB_MAX, champDeLigne, type UsageDesLignes } from '../../lib/artifacts';
import { codesEquivalentsAuVerrou } from '../../lib/damage';

// Un artéfact porte 4 sous-propriétés, la paire 8.
const MAX_LIGNES = MAX_ARTIFACT_SUBS * 2;

// Toutes les sous-propriétés proposables, dans l'ordre du JEU (celui de la
// « Recherche détaillée » en jeu, voir `artifactSubOrder`), sans doublon entre
// les deux sortes.
function toutesLesLignes(jeu: LexiqueJeu): { code: number; nom: string; sortes: ArtifactKind[] }[] {
  const vues = new Map<number, ArtifactKind[]>();
  for (const { key } of ARTIFACT_KINDS) {
    for (const o of artifactSubsFor(key, jeu)) {
      const deja = vues.get(o.code);
      if (deja) deja.push(key);
      else vues.set(o.code, [key]);
    }
  }
  return [...vues.entries()]
    // ⚠️ Une ligne sans plafond connu (203, 207, 211-213 : d'anciennes lignes
    // devenues inobtenables) n'est PAS proposable — on ne saurait pas borner sa
    // saisie, et exiger une valeur qu'aucun artéfact ne peut porter ne rendrait
    // que « 0 build » sans explication.
    .filter(([code]) => plafondLigne(code) > 0)
    .map(([code, sortes]) => ({ code, nom: artifactSubName(code, jeu), sortes }));
}

function Pastille({ sortes }: { sortes: ArtifactKind[] }) {
  const v = useTraduction().optimizer.verrous;
  const deux = sortes.length === 2;
  const attribut = sortes[0] === 'element';
  const libelle = deux ? v.lesDeux : attribut ? v.attribut : v.type;
  const teinte = deux
    ? 'bg-panel text-ink-dim border-border'
    : attribut
      ? 'bg-dark-soft text-dark border-dark/40'
      : 'bg-accent-soft text-accent border-accent/40';
  return (
    <span className={`shrink-0 rounded-full border px-1.5 py-px text-nano font-semibold ${teinte}`}>{libelle}</span>
  );
}

export default function ArtifactLinesEditor({
  lignes: lignesRecues,
  onChange: onChangeRecu,
  diagnostic,
  figees = [],
  possedes = [],
  usage = 'verrou',
  proposable,
}: {
  lignes: LigneVerrouillee[];
  onChange: (l: LigneVerrouillee[]) => void;
  /**
   * Ce que la valeur d'une ligne veut dire. `verrou` (défaut) : un MINIMUM
   * exigé de la recherche. `saisie` : la valeur que les artéfacts PORTENT,
   * cumulée sur les deux pièces (Calculateur de dégâts). Mêmes lignes, mêmes
   * plafonds, même partage des 8 sous-propriétés ; seuls changent le titre,
   * le nom du champ, et l'avertissement des formes voisines : il ne vaut que
   * pour un verrou, le calcul des dégâts les compte toutes.
   */
  usage?: UsageDesLignes;
  /** Les lignes proposées à l'ajout ; absent, toutes. Une ligne déjà posée reste affichée. */
  proposable?: (code: number) => boolean;
  /**
   * Les sortes dont l'emplacement est FIGÉ — « Comme équipé »,
   * donc une seule pièce possible, déjà choisie.
   *
   * ⚠️ **Un verrou n'a de sens que sur un emplacement CHERCHÉ.** Sur une sorte
   * figée, exiger une ligne ne fait pas apparaître une meilleure pièce : soit
   * celle qui est portée la porte déjà, soit plus aucune paire ne passe et la
   * recherche refuse de partir. Les lignes EXCLUSIVES à une sorte figée sont
   * donc retirées du choix ; les lignes portables par les deux (200-299)
   * restent proposables tant qu'un emplacement cherche encore.
   *
   * ⚠️ Le défaut de chaque sélecteur étant « Comme équipé », les
   * DEUX sortes sont figées à l'ouverture : l'éditeur y était donc déjà inerte,
   * mais proposé quand même — une saisie sans effet, pire qu'une saisie absente.
   */
  figees?: ArtifactKind[];
  /**
   * Les codes qu'un autre réglage POSSÈDE (le 206 sous une contrainte de speed
   * tune attachée, feat-contrainte-speed-tune.md « Détacher et rattacher ») :
   * ni affichés ni proposés, et conservés tels quels à chaque changement.
   */
  possedes?: number[];
  // Le meilleur cumul RÉELLEMENT atteignable par ligne, quand aucune paire ne
  // passe. `null` le reste du temps — ce bloc n'a rien à dire quand ça marche.
  diagnostic?: { code: number; min: number; auMieux: number; atteint: boolean }[] | null;
}) {
  const toutes = lignesRecues;
  const lignes = possedes.length ? toutes.filter((l) => !possedes.includes(l.code)) : toutes;
  const onChange = (l: LigneVerrouillee[]) =>
    onChangeRecu(possedes.length ? [...toutes.filter((x) => possedes.includes(x.code)), ...l] : l);
  const toutFige = figees.length >= ARTIFACT_KINDS.length;
  // ⚠️ `parCode` part du catalogue COMPLET, jamais du filtré : une ligne déjà
  // posée doit garder son nom, sa pastille et son plafond même si sa sorte
  // vient d'être figée — sinon elle s'afficherait « #308 » sans plus rien dire,
  // au moment précis où l'utilisateur doit décider de la retirer.
  const textes = useTraduction();
  const jeu = textes.jeu;
  const v = textes.optimizer.verrous;
  const catalogueComplet = toutesLesLignes(jeu);
  const parCode = new Map(catalogueComplet.map((l) => [l.code, l]));
  // Proposable seulement si AU MOINS une des sortes qui peuvent la porter
  // cherche encore.
  const catalogue = catalogueComplet.filter(
    (l) => !possedes.includes(l.code) && l.sortes.some((k) => !figees.includes(k)) && (!proposable || proposable(l.code))
  );
  const saisie = usage === 'saisie';
  // Nom lisible d'un code, pour nommer les formes voisines dans
  // l'avertissement — le catalogue ne couvre que les lignes CHOISISSABLES ici,
  // d'où le repli sur le numéro.
  const nomDe = (code: number) => parCode.get(code)?.nom ?? `#${code}`;
  const posees = new Set(lignes.map((l) => l.code));
  const dispo = catalogue.filter((l) => !posees.has(l.code));
  const plein = lignes.length >= MAX_LIGNES;
  const budget = budgetEmplacements(lignes);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`label ${toutFige ? 'text-ink-dimmer' : ''}`}>{saisie ? v.titreSaisie : v.titre}</span>
        <span className="font-mono text-nano text-ink-dim tabular-nums">
          {lignes.length} / {MAX_LIGNES}
        </span>
      </div>

      {/* ⚠️ Dit POURQUOI c'est inerte, plutôt que de laisser un menu vide.
          Un contrôle grisé sans raison se lit comme une panne. */}
      {toutFige && (
        <p className="text-nano leading-tight text-ink-dimmer">
          {v.toutFige}
        </p>
      )}

      {lignes.map((ligne) => {
        const def = parCode.get(ligne.code);
        const plafond = plafondLigne(ligne.code);
        const parPiece = ARTIFACT_SUB_MAX[ligne.code] ?? 0;
        // ⚠️ Au-delà du plafond d'UNE pièce, les DEUX doivent porter la ligne :
        // ça consomme un emplacement de chaque côté, pas un seul « libre ».
        const exigeLesDeux = def?.sortes.length === 2 && ligne.min > parPiece;
        // Les autres formes qui recouvrent celle-ci — équivalentes au CALCUL,
        // étrangères au VERROU. Deux familles : les Dgts CRIT par compétence
        // (3/4 recouvre Comp.3 et Comp.4) et les amplifications de buff
        // (ATQ/DEF recouvre ATQ et DEF).
        const voisins = saisie ? [] : codesEquivalentsAuVerrou(ligne.code);
        const champ = champDeLigne(ligne.code, usage);
        // ⚠️ Cette ligne est-elle devenue SANS EFFET ? C'est le cas dès que
        // TOUTES les sortes capables de la porter sont figées — les deux
        // emplacements sur « Comme équipé », ou bien une ligne
        // exclusive à l'attribut alors que l'attribut est figé. On grise sa
        // valeur mais on garde la croix : c'est le seul geste qui reste utile.
        const inerte = !!def && def.sortes.every((k) => figees.includes(k));
        return (
          <div
            key={ligne.code}
            // ⚠️ UN seul contour. Le plafond vit DANS la boîte, en seconde
            // rangée de la grille — une boîte bordée sous chaque ligne aurait
            // empilé deux contours de 1 px.
            className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-2 gap-y-0.5 rounded border border-border-soft bg-panel2 py-1 pl-2 pr-1"
          >
            <span className={`text-xs leading-tight ${inerte ? 'text-ink-dimmer line-through' : 'text-ink'}`}>
              {def?.nom ?? `#${ligne.code}`}
            </span>
            {def && <Pastille sortes={def.sortes} />}
            <NumberField
              disabled={inerte}
              value={ligne.min}
              onChange={(v) =>
                onChange(lignes.map((l) => (l.code === ligne.code ? { ...l, min: v ?? 0 } : l)))
              }
              // ⚠️ Plancher à 1 pour la même raison que la valeur initiale :
              // un verrou à 0 s'afficherait comme une exigence sans en être
              // une. On retire la ligne, on ne la met pas à zéro. Une valeur
              // SAISIE descend sous 1, au dixième quand la ligne le demande
              // (`champDeLigne`).
              min={champ.min}
              decimales={champ.decimales}
              // ⚠️ **Borné au plafond de la PAIRE**, pas d'un avertissement :
              // une exigence au-delà ne peut être satisfaite par aucun
              // inventaire, aussi riche soit-il. Le plafond double pour une
              // ligne portable par les deux pièces, reste simple sinon.
              max={plafond}
              sansBoutons
              width="w-12"
              suffix="%"
              ariaLabel={(saisie ? v.valeurDe : v.minimumPour)(def?.nom ?? String(ligne.code))}
            />
            <BoutonIcone
              onClick={() => onChange(lignes.filter((l) => l.code !== ligne.code))}
              ton="danger"
              taille="serre"
              icone={<X size={11} />}
              libelle={v.retirer(def?.nom ?? String(ligne.code))}
            />
            {/* ⚠️ Une ligne devenue sans effet le DIT, et dit quoi en faire.
                La barrer sans un mot laisserait croire à un bug. */}
            {inerte && (
              <span className="col-span-full text-nano leading-tight text-ink-dimmer">
                {v.sansEffet(def?.sortes.length === 2 ? v.deuxFiges : v.unFige(def?.sortes[0] === 'element' ? v.attribut : v.type))}
              </span>
            )}
            <span
              className={`col-span-full text-nano tabular-nums ${exigeLesDeux ? 'text-warn' : 'text-ink-dimmer'}`}
            >
              {def?.sortes.length === 2
                ? exigeLesDeux
                  ? v.maxCumuleLesDeux(plafond, parPiece)
                  : v.maxCumule(plafond)
                : v.maxUnSeul(plafond)}
            </span>
            {/* ⚠️ **Le verrou somme STRICTEMENT par code.** Deux familles du
                jeu ont une forme GROUPÉE qui recouvre des formes simples :
                « Dgts CRIT [compétence 3/4] » face à « [Comp.3] » et
                « [Comp.4] », et « Effet renforcement ATQ/DEF » face aux deux
                renforcements séparés. Au calcul des dégâts elles font la même
                chose ; au verrouillage, non — exiger l'une ignore l'autre. Sur
                un inventaire mixte, le verrou écarte donc une partie des
                pièces sans rien dire.
                Signalé par l'utilisateur, qui a préféré l'AVERTISSEMENT à un
                cumul groupé : celui-ci introduirait la première ligne dont la
                valeur ne se lit plus sur un seul code, avec un plafond et une
                arithmétique d'emplacements à repenser. */}
            {voisins.length > 0 && (
              <span className="col-span-full text-nano leading-tight text-warn">
                {v.formeSeule(voisins.map((c) => v.guillemets(nomDe(c))).join(v.et), voisins.length)}
              </span>
            )}
          </div>
        );
      })}

      {/* `value=""` en permanence : ce menu AJOUTE, il ne porte pas de
          sélection courante. Même patron que l'éditeur des Recommandations. */}
      <Selecteur
        value=""
        disabled={plein || dispo.length === 0}
        onChange={(e) => {
          const code = Number(e.target.value);
          // ⚠️ **1 % et non 0** (demande explicite). Un verrou à 0 est INERTE :
          // `paireRespecteLignes` passe les lignes à `min <= 0`. La ligne
          // s'affichait donc comme une contrainte tout en n'en étant pas une —
          // le pire des deux mondes, puisqu'elle occupe un des 8 emplacements
          // à l'écran sans rien exiger. Pour retirer une exigence, on retire
          // la ligne : la croix est là pour ça.
          if (code) onChange([...lignes, { code, min: 1 }]);
        }}
        taille="sm"
        surface="panel2"
      >
        <option value="">
          {plein ? v.pleines(MAX_LIGNES) : v.ajouter}
        </option>
        {dispo.map((l) => (
          <option key={l.code} value={l.code}>
            {l.nom}
          </option>
        ))}
      </Selecteur>

      {lignes.length > 0 && (
        // ⚠️ Le compteur de SOUS-PROPRIÉTÉS OCCUPÉES, pas le compte de lignes :
        // un artéfact en porte 4, la paire 8, en deux moitiés de 4 qui ne se
        // prêtent rien. Verrouiller 5 lignes réservées au type est impossible
        // d'avance, quelle que soit la richesse de l'inventaire — et seul ce
        // découpage le montre PENDANT la saisie.
        <div className="flex flex-wrap items-center gap-x-3 text-nano tabular-nums text-ink-dim">
          <span>
            {v.budgetAttribut}{' '}
            <b className={budget.attribut > MAX_ARTIFACT_SUBS ? 'text-bad' : 'text-ink'}>
              {budget.attribut}/{MAX_ARTIFACT_SUBS}
            </b>
          </span>
          <span>
            {v.type}{' '}
            <b className={budget.type > MAX_ARTIFACT_SUBS ? 'text-bad' : 'text-ink'}>
              {budget.type}/{MAX_ARTIFACT_SUBS}
            </b>
          </span>
          {budget.libres > 0 && <span>{v.aPlacer(budget.libres)}</span>}
        </div>
      )}

      {diagnostic && diagnostic.length > 0 && (
        // ⚠️ **Observé, jamais déduit.** On ne dit pas « c'est impossible » : on
        // rapporte ce que l'inventaire a réellement produit, ligne par ligne.
        // Un pré-contrôle théorique pourrait annoncer l'impossible sur une
        // combinaison réalisable — bien pire que de se taire. L'utilisateur
        // voit laquelle bloque, et de combien.
        <div className="flex flex-col gap-1 rounded border border-bad/50 bg-bad-soft/50 px-2 py-1.5">
          <span className="text-xs font-semibold text-bad">
            {v.aucunePaire}
          </span>
          {diagnostic.map((d) => (
            <div key={d.code} className="flex items-baseline justify-between gap-2 text-xs">
              <span className="text-ink">{parCode.get(d.code)?.nom ?? `#${d.code}`}</span>
              <span className="flex items-baseline gap-1.5 shrink-0">
                <span className="text-nano tabular-nums text-ink-dim">
                  {v.exigeAuMieux(d.min, d.auMieux)}
                </span>
                <span className={`font-semibold ${d.atteint ? 'text-good' : 'text-bad'}`}>
                  {d.atteint ? '✓' : '✗'}
                </span>
              </span>
            </div>
          ))}
          {/* ⚠️ Le maximum est pris ligne par ligne, INDÉPENDAMMENT : deux
              lignes peuvent chacune être atteignables sans qu'aucune paire ne
              les serve ensemble. Le dire, plutôt que laisser croire qu'un « ✓ »
              partout serait contradictoire avec l'échec. */}
          <span className="text-nano text-ink-dimmer">
            {v.chaqueMaximum}
          </span>
        </div>
      )}

      {budget.impossible && (
        // ⚠️ Ne prouve QUE le dépassement d'emplacements — jamais que
        // l'inventaire ne suit pas. Ce diagnostic-là se lit sur le balayage,
        // pas sur une déduction (voir `meilleurCumulParLigne`).
        <p className="rounded border border-bad/50 bg-bad-soft/50 px-2 py-1 text-xs text-bad">
          {v.impossible(MAX_ARTIFACT_SUBS)}
        </p>
      )}
    </div>
  );
}
