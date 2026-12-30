import { Fragment, useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { DamageSetup, LEADER_SKILL_STATS, LEADER_SKILL_VALEURS, LeaderSkillStat, type SetAura } from '../../lib/damage';
import { leadIconUrl, nomStatLead } from '../siege/LeadPill';
import { useTraduction } from '../../hooks/useLangue';
import { Bouton, BoutonIcone, Jeton, NumberField, Selecteur } from '../../ui';
import type { RappelBuffDePassif } from '../../lib/buffsDePassif';
import HelpPopover from '../HelpPopover';
import EffetVignette from './EffetVignette';
import { motifLeadAffiche, type MotifLeadOptimizer } from '../../lib/equipesOptimizer';
import { ATK_BUFF_ICON, DEF_BUFF_ICON, SPD_BUFF_ICON } from '../../lib/damage';
import {
  PLAFOND_AURAS_EXTERNES,
  ajouterAura,
  changerNombreAura,
  changerSetAura,
  guideVersResPre,
  libelleNombreAura,
  nombreMaxDeLaLigne,
  nomSetAura,
  peutAjouterAura,
  retirerAura,
  setsDisponibles,
  sommeAurasExternes,
  type AuraExterne,
} from '../../lib/aurasExternes';

/**
 * « État de mon monstre » — ce qui rend le monstre plus fort, indépendamment
 * de qui il frappe.
 *
 * ⚠️ **Ces cinq réglages vivaient dans `DamageSetupCard`**, donc atteignables
 * seulement sous l'objectif « Dégâts réels » — alors qu'ils changent AUSSI les
 * dégâts supplémentaires bruts des artéfacts (codes 218-221), affichés quel
 * que soit l'objectif. Un joueur optimisant l'efficience subissait donc des
 * buffs qu'il ne pouvait ni voir ni régler. Aucun champ n'est créé ici : ce
 * sont les mêmes `DamageSetup.atkBuff`/`defBuff`/`spdBuff`/`leaderSkill`
 * montrés ici. Les compétences d'invocateur sont dérivées du contenu de la liste.
 *
 * Un contexte d'équipe s'y ajoute : les sets
 * d'aura des AUTRES monstres de l'équipe (`DamageSetup.setsAuraExternes`),
 * jusque-là saisissables seulement dans une recette — voir
 * `AurasExternesSaisie` plus bas.
 *
 * ⚠️ **Le critère de la coupe, et il se vérifie** : sortent de la description
 * du combat EXACTEMENT les réglages qui modifient les statistiques propres du
 * monstre. Les dégâts bruts valant `%PV×PV + %ATQ×ATQ + %DEF×DEF + %VIT×VIT`,
 * ce sont exactement ceux qui les font bouger. Ce qui reste dans la fenêtre
 * (défense/PV/élément de la cible, sort, critique, réduction de DEF, marque,
 * effets d'alliés) n'y touche pas — voir les correctifs 7798557 et e26118c,
 * « un bonus +X % par effet ne majore pas les dégâts bruts ». Test : changer
 * un réglage d'ici DOIT faire bouger le « +X / coup » — sauf les auras
 * Accuracy et Tolerance. Elles modifient bien des
 * statistiques propres du monstre, la Précision et la RES, mais aucune
 * n'entre dans les dégâts bruts : pour elles, ce qui bouge est la condition
 * RES/PRE (minimum ou maximum), quand `compterAurasResPre` est activé.
 *
 * ⚠️ **Rendus INCONDITIONNELLEMENT**, contrairement à leur ancienne place. Les
 * vignettes n'apparaissaient que si la formule du sort choisi lisait la
 * statistique (`utilise('ATK')`…) — la bonne question tant qu'elles
 * décrivaient un coup. Ce n'est pas la bonne question : un buff change les statistiques du
 * monstre, donc les dégâts bruts des artéfacts, quel que soit le sort et même
 * sans sort du tout.
 */
export default function EtatMonstre({
  setup,
  maj,
  etroit,
  rappelAuras,
  onGuiderResPre,
  rappelsBuffs,
  equipe = false,
  motifLead,
  titre,
  sansLead = false,
}: {
  // Le titre de la carte ; absent, celui de l'Optimizer et son aide
  // (`TitreEtatMonstre`). Un autre écran y dit de quel monstre il s'agit : le
  // Calculateur de dégâts montre cette carte pour l'attaquant et le défenseur.
  titre?: ReactNode;
  // Le lead se choisit ailleurs sur l'écran : au-dessus du tableau des stats
  // de la fiche, dans le Calculateur de dégâts (`LeaderSkillPicker`, le même).
  sansLead?: boolean;
  setup: DamageSetup;
  maj: (patch: Partial<DamageSetup>) => void;
  equipe?: boolean;
  motifLead?: MotifLeadOptimizer | null;
  etroit: boolean;
  // Passifs du monstre choisi qui posent un buff standard (`rappelsBuffsDePassif`, buffsDePassif.ts) : un rappel, jamais un
  // réglage — le buff reste à allumer à la main dans la boîte ci-dessous.
  rappelsBuffs: RappelBuffDePassif[];
  // Rappel « Pense à vérifier les sets d'aura externes. » : décidé et minuté par l'écran (`doitRappeler`, OptimizerSection.tsx,
  // au seul geste de la liste de travail) ; seul son rendu vit ici.
  rappelAuras: boolean;
  // Ouverture guidée vers l'interrupteur des auras RES/PRE : appelée quand une écriture de l'utilisateur fait APPARAÎTRE
  // Accuracy ou Tolerance (`guideVersResPre`) ; défilement, ouverture et
  // surlignage appartiennent à l'écran, qui connaît les deux formats.
  onGuiderResPre: () => void;
}) {
  const textes = useTraduction();
  const e = textes.optimizer.etat;
  const motif = motifLeadAffiche(motifLead);
  return (
    <div className="flex flex-col gap-2">
      {titre ?? <TitreEtatMonstre />}

      {/* ⚠️ **Les deux groupes sur UNE rangée** : buffs et
          leader skill décrivent la même chose — l'état du
          monstre — et les empiler sur deux lignes donnait à la carte une
          hauteur sans rapport avec le peu qu'elle contient.
          ⚠️ `flex-wrap` et non une rangée rigide : au doigt, ou dans une
          colonne étroite, ils repassent à la ligne d'eux-mêmes plutôt que de
          comprimer les contrôles sous leur taille de cible. `gap-x-4` sépare
          les groupes plus franchement que `gap-y-2` ne sépare les lignes, pour
          qu'on lise deux groupes et non une file de contrôles. */}
      {/* ⚠️ **Deux BOÎTES, pas des barres verticales.** Une barre (`border-r`
          sur le premier groupe) aurait été plus légère — c'est le
          patron des deux colonnes de « Critères de recherche ». Mais ces
          groupes-ci sont en `flex-wrap` : dès qu'un passe à la ligne, sa barre
          se retrouve à pendre dans le vide au bout d'une rangée. Un contour
          ferme le groupe où qu'il aille.
          ⚠️ Un SEUL contour, jamais deux superposés (docs/03-developpeur/interface/) :
          ces boîtes sont à l'intérieur de la carte, elles ne longent pas son
          bord. Même patron que les groupes du panneau « Options » mobile.
          ⚠️ `items-stretch` : les deux boîtes prennent la hauteur de la plus
          haute. Sans lui, une boîte d'une rangée flottait au milieu d'une
          boîte de deux, et l'œil lisait un décalage plutôt qu'un groupe. */}
      {/* Au téléphone, buffs et lead se centrent dans la carte ; au bureau, calés à gauche. */}
      <div className="flex flex-wrap items-stretch justify-center gap-2 lg:justify-start">
      {/* Mêmes vignettes qu'avant, même composant : l'ICÔNE est le contrôle. */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border-soft bg-panel2 px-2 py-1.5 lg:w-20 lg:flex-col 2xl:w-auto 2xl:flex-row">
        <EffetVignette
          icone={ATK_BUFF_ICON}
          libelle={e.buffs.atk}
          description={e.descriptionsBuffs.atk}
          onClick={() => maj({ atkBuff: !setup.atkBuff })}
          actif={setup.atkBuff}
          etroit={etroit}
        />
        <EffetVignette
          icone={DEF_BUFF_ICON}
          libelle={e.buffs.def}
          description={e.descriptionsBuffs.def}
          onClick={() => maj({ defBuff: !setup.defBuff })}
          actif={setup.defBuff}
          etroit={etroit}
        />
        <EffetVignette
          icone={SPD_BUFF_ICON}
          libelle={e.buffs.spd}
          description={e.descriptionsBuffs.spd}
          onClick={() => maj({ spdBuff: !setup.spdBuff })}
          actif={setup.spdBuff}
          etroit={etroit}
        />
      </div>

      {/* La boîte est posée ICI et non dans le composant : les deux contours
          se lisent alors d'un coup dans ce fichier, et se corrigent ensemble. */}
      {!sansLead && (
        <div className="flex items-center rounded-lg border border-border-soft bg-panel2 px-2 py-1.5">
          <LeaderSkillPicker setup={setup} maj={maj} />
        </div>
      )}

      <AurasExternesSaisie setup={setup} maj={maj} rappel={rappelAuras} onGuiderResPre={onGuiderResPre} />
      </div>
      {/* ⚠️ Pour un membre d'équipe, seul le motif d'un lead inactif, à place
          réservée (le choix du lead, juste au-dessus, peut le faire paraître).
          Ni phrase d'explication du lead d'équipe ni motif « contenu de combat
          non défini » : l'utilisateur ne veut jamais les voir (`motifLeadAffiche`). */}
      {equipe && <p className="h-20 overflow-y-auto text-xs text-ink-dim">
        {motif && <span className="block text-warn">{textes.optimizer.motifsLead[motif]}</span>}
      </p>}
      {/* ⚠️ **Rappel des buffs posés par un passif** :
          texte `xs` atténué sous la rangée des buffs ; le passif est nommé comme
          dans « Stats acquises en combat » — `Jeton` en lecture
          seule, icône et nom du jeu. La condition est un extrait LITTÉRAL de
          la prose, entre guillemets, jamais reformulé.
          ⚠️ Il dépend du MONSTRE, jamais d'un clic dans cette carte : il
          paraît au choix du monstre, dont le sélecteur et la liste vivent
          plus haut (la carte « Monstre & équipement » au téléphone ; au
          bureau, la liste de travail en tête des essentiels, où ces rappels
          suivent la forme `EtatMonstreEssentiels`) — rien de ce qu'on vient
          de cliquer ne bouge. Les vignettes au-dessus ne bougent pas non
          plus : il vit sous elles. */}
      <RappelsEtatMonstre rappelsBuffs={rappelsBuffs} />


    </div>
  );
}

// Le titre de la carte et son aide. Exporté pour la forme de bureau des
// essentiels (`optimizer/bureau/EtatMonstreEssentiels.tsx`) : une seule prose.
// ⚠️ `bureau` : l'aide de la forme des essentiels ne nomme pas les sets d'aura
// (ils sont dans la colonne « Aura, exclusion, avancés ») et n'a pas le
// paragraphe sur le combat (décision de l'utilisateur) ; le téléphone ne la
// passe pas.
export function TitreEtatMonstre({ bureau = false }: { bureau?: boolean }) {
  const e = useTraduction().optimizer.etat;
  const a = e.aide;
  return (
    <div className="flex items-center gap-1.5">
      <p className="label">{e.titre}</p>
      <HelpPopover title={e.titre}>
        {a.debut}<b className="text-ink">{a.adversaire}</b>{a.reglages}{bureau ? '' : a.auras}{a.changent}
        <b className="text-ink">{a.degatsSupplementaires}</b>{a.artefacts}
        {!bureau && (
          <>
            <br />
            <br />
            {a.combatDebut}<b className="text-ink">{a.combat}</b>{a.combatFin}
          </>
        )}
      </HelpPopover>
    </div>
  );
}

// Les buffs posés par un passif, sous les réglages. Exporté pour la forme de
// bureau des essentiels, comme le titre. ⚠️ Plus de phrase sur
// l'amplification d'un buff par les artéfacts (décision de l'utilisateur) :
// elle portait sur la paire représentative de la recherche, que le joueur ne
// connaît pas, et non sur ses artéfacts. Le calcul, lui, en tient compte.
export function RappelsEtatMonstre({ rappelsBuffs }: { rappelsBuffs: RappelBuffDePassif[] }) {
  const e = useTraduction().optimizer.etat;
  return (
    <>
      {rappelsBuffs.length > 0 && (
        <div className="space-y-0.5 text-xs text-ink-dim">
          {rappelsBuffs.map((r) => (
            <p key={r.skillCom2usId} className="flex flex-wrap items-center gap-1.5">
              <Jeton
                icone={r.icone ? <img src={r.icone} alt="" className="h-4 w-4 rounded" loading="lazy" /> : undefined}
                libelle={r.nom}
              />
              <span>{e.pose(r.buffs, r.condition)}</span>
            </p>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Les sets d'aura des AUTRES monstres de l'équipe (`setsAuraExternes`).
 *
 * ⚠️ **Toute écriture passe par `aurasExternes.ts`**, qui borne le nombre de 1
 * à `15 − somme des autres lignes` et refuse un set répété : `min`/`max` du
 * `NumberField` ne servent qu'à ses boutons ± et à la sortie du champ — une
 * frappe leur échappe, la fonction pure non.
 *
 * ⚠️ **Le bouton d'ajout est FIXE, en tête** (demande explicite) : les lignes
 * s'ajoutent SOUS lui, il ne bouge jamais sous le clic. Désactivé à somme 15
 * ou quand les cinq sets ont leur ligne, avec la raison en `title` — jamais
 * retiré du rendu (docs/03-developpeur/interface/, « un bouton d'action ne disparaît
 * jamais »).
 *
 * ⚠️ **Un champ vidé revient à 1 à la sortie du champ** (demande explicite) :
 * seule la corbeille retire une ligne. Pendant qu'il est vide, l'état porte
 * déjà 1 (la fonction pure l'écrit) ; seul l'affichage reste vide, jusqu'au
 * `onBlur`.
 *
 * ⚠️ **Le libellé explicite est SOUS les contrôles de sa ligne**, jamais
 * au-dessus : il change avec le set choisi (« Determination » est plus long
 * que « Fight ») et peut passer à la ligne ; au-dessus, il ferait descendre
 * le menu qu'on vient de cliquer. Dessous, il ne pousse que vers le bas. Le
 * menu occupe la colonne `1fr` : sa largeur vient de la boîte, jamais de
 * l'option choisie.
 *
 * ⚠️ **Le rappel recolore la boîte, il ne la redessine
 * pas** : contour `warn` et fond `warn-soft` À LA PLACE de `border-soft` et
 * `panel2` — toujours un seul contour de 1 px. Son message occupe la MÊME
 * case de grille que l'en-tête (libellé, aide, total), invisible le reste du
 * temps : la case a donc déjà la hauteur du plus haut des deux, et rien ne
 * bouge quand il paraît (docs/03-developpeur/interface/, réponse n° 1). Pendant les
 * 3 s, l'en-tête s'efface derrière lui.
 *
 * ⚠️ **L'ouverture guidée (7b) part d'`ecrire`, et de lui seul** : c'est le
 * point de passage de chaque geste de cette boîte, jamais celui d'une recette
 * importée (qui écrit `damageSetup` directement) — le guidage n'est donc
 * jamais rejoué à l'import ni au changement de monstre.
 */
// Exporté pour la carte « Sets d'aura des autres monstres » du bureau
// (optimizer/bureau/SetsAuraBureau.tsx), en tête de la colonne « Aura,
// exclusion, avancés » ; rendu inchangé ici.
export function AurasExternesSaisie({
  setup,
  maj,
  rappel,
  onGuiderResPre,
  annonce = true,
  sansCadre = false,
}: {
  setup: DamageSetup;
  maj: (patch: Partial<DamageSetup>) => void;
  rappel: boolean;
  onGuiderResPre: () => void;
  // Hors rappel, la boîte sans contour ni fond (au bureau, section du panneau
  // de sa colonne). Le contour reste en place, transparent, avec le
  // rembourrage : le rappel le teinte sans rien déplacer.
  sansCadre?: boolean;
  // La boîte annonce-t-elle le rappel (`aria-live`) ? Au bureau, non : elle
  // n'est montée que colonne « Aura, exclusion, avancés » ouverte, et la page
  // l'annonce dans une région toujours montée (PageBureau) — deux régions
  // liraient deux fois la même phrase.
  annonce?: boolean;
}) {
  const textes = useTraduction();
  const au = textes.optimizer.auras;
  const entrees = setup.setsAuraExternes ?? [];
  // Le set dont le champ du nombre est momentanément VIDE (affichage seul).
  const [ligneVide, setLigneVide] = useState<SetAura | null>(null);
  const ecrire = (suivantes: AuraExterne[]) => {
    if (suivantes === entrees) return;
    maj({ setsAuraExternes: suivantes });
    if (guideVersResPre({ aurasExternes: entrees }, { aurasExternes: suivantes })) onGuiderResPre();
  };
  const total = sommeAurasExternes(entrees);
  const ajoutPossible = peutAjouterAura(entrees);
  const raisonAjoutImpossible = ajoutPossible
    ? undefined
    : total >= PLAFOND_AURAS_EXTERNES
      ? au.plafond(PLAFOND_AURAS_EXTERNES)
      : au.tousPresents;

  return (
    <div
      className={`min-w-0 flex-1 basis-full lg:basis-0 flex flex-col gap-1.5 rounded-lg border px-2 py-1.5 transition-colors duration-200 ${
        rappel ? 'border-warn bg-warn-soft' : sansCadre ? 'border-transparent' : 'border-border-soft bg-panel2'
      }`}
    >
      <div className="grid">
      <div className={`col-start-1 row-start-1 flex items-center justify-between gap-2 ${rappel ? 'invisible' : ''}`}>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-ink-dim">{au.titre}</span>
          <HelpPopover title={au.titre}>
            {au.aide.setsDebut}
            {au.aide.noms.map((nom, i) => (
              <Fragment key={nom}>
                <b className="text-ink">{nom}</b>
                {i < au.aide.noms.length - 2 ? ', ' : i === au.aide.noms.length - 2 ? au.aide.et : ''}
              </Fragment>
            ))}
            {au.aide.portesPar}<b className="text-ink">{au.aide.autres}</b>{au.aide.equipe(PLAFOND_AURAS_EXTERNES)}
            <br />
            <br />
            {au.aide.optimiseDebut}<b className="text-ink">{au.aide.comptes}</b>{au.aide.optimiseFin}
            <br />
            <br />
            {au.aide.valeurs}
          </HelpPopover>
        </div>
        <span className="font-mono text-micro tabular-nums text-ink-dim">
          {total} / {PLAFOND_AURAS_EXTERNES}
        </span>
      </div>
      {/* ⚠️ Rendu SANS condition, dans la case de l'en-tête : c'est ce qui
          réserve sa place (voir l'en-tête de ce composant). `aria-live` sur
          un conteneur toujours visible : le message qui y devient visible est
          annoncé. `apparition` : un message qui se pose en place
          (docs/03-developpeur/interface/, Mouvement). */}
      <div className="col-start-1 row-start-1 self-center" aria-live={annonce ? 'polite' : undefined}>
        <p
          className={`text-xs font-semibold text-warn ${
            rappel ? 'animate-[apparition_200ms_var(--ease-out)]' : 'invisible'
          }`}
        >
          {au.rappel}
        </p>
      </div>
      </div>

      <Bouton
        trait="pointille"
        taille="sm"
        pleineLargeur
        icone={<Plus size={14} />}
        libelle={au.ajouter}
        disabled={!ajoutPossible}
        title={raisonAjoutImpossible}
        onClick={() => ecrire(ajouterAura(entrees))}
      />

      {entrees.length > 0 && (
        <div className="divide-y divide-border">
          {entrees.map((entree, index) => {
            const libelle = libelleNombreAura(entree.set, textes);
            return (
              // ⚠️ Clé par POSITION et non par set : changer le set d'une
              // ligne la garde montée, et le menu garde le focus.
              <div
                key={index}
                className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-0.5 py-1.5 last:pb-0"
              >
                <Selecteur
                  value={entree.set}
                  onChange={(e) => {
                    setLigneVide(null);
                    ecrire(changerSetAura(entrees, entree.set, e.target.value as SetAura));
                  }}
                  taille="sm"
                  aria-label={au.ligne(index + 1)}
                >
                  {setsDisponibles(entrees, entree.set).map((set) => (
                    <option key={set} value={set}>
                      {nomSetAura(set, textes.jeu)}
                    </option>
                  ))}
                </Selecteur>
                <NumberField
                  value={ligneVide === entree.set ? null : entree.nombre}
                  allowEmpty
                  onChange={(v) => {
                    setLigneVide(v == null ? entree.set : null);
                    ecrire(changerNombreAura(entrees, entree.set, v));
                  }}
                  onBlur={() => setLigneVide(null)}
                  min={1}
                  max={nombreMaxDeLaLigne(entrees, entree.set)}
                  width="w-8"
                  placeholder="1"
                  ariaLabel={libelle}
                  title={libelle}
                />
                <BoutonIcone
                  libelle={au.retirer(nomSetAura(entree.set, textes.jeu))}
                  icone={<Trash2 size={14} />}
                  ton="danger"
                  onClick={() => {
                    setLigneVide(null);
                    ecrire(retirerAura(entrees, entree.set));
                  }}
                />
                <span className="col-span-full text-micro leading-tight text-ink-dim">{libelle}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Leader skill d'ÉQUIPE — demande explicite : « choisir un leader skill…
// PV, ATQ, DEF, VIT, Taux Crit, Dégâts Crit. Il choisira d'abord le TYPE
// (avec actualisation de l'icône), puis la VALEUR ». Un CHOIX de
// l'utilisateur, jamais déduit d'un monstre chargé ici (le lead vient d'un
// AUTRE monstre de l'équipe).
//
// ⚠️ Icône et libellés RÉUTILISÉS depuis `src/components/siege/LeadPill.tsx`
// (`leadIconUrl`/`STAT_LABEL`, déjà l'icône OFFICIELLE du jeu pour un lead de
// monstre) plutôt que dupliqués — « deux tables de libellés auraient
// divergé ». `leadIconUrl` attend un objet `LeaderSkill` complet
// (portée/élément) que ce choix utilisateur n'a pas : traité comme portée
// `'General'`, sans élément, pour obtenir l'icône DE BASE.
//
// `stats` : les leads proposés. Tous par défaut ; le Calculateur de dégâts n'y
// met que ceux que son calcul lit (`leadsProposes`). Un lead déjà posé et
// absent de la liste reste lisible dans le menu.
export function LeaderSkillPicker({ setup, maj, stats = LEADER_SKILL_STATS }: {
  setup: DamageSetup;
  maj: (patch: Partial<DamageSetup>) => void;
  stats?: readonly LeaderSkillStat[];
}) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const l = textes.optimizer.etat.lead;
  const lead = setup.leaderSkill;
  const icone = lead ? leadIconUrl({ stat: lead.stat, amount: lead.pct, area: 'General', element: null }) : null;
  const valeurs = lead ? LEADER_SKILL_VALEURS[lead.stat] : [];

  return (
    /* ⚠️ **Une GRILLE d'une rangée — libellé, icône, type, valeur — dont
        TOUTES les places sont tenues d'avance.**
        Deux choses bougeaient ici au moindre clic, et c'est le même défaut
        deux fois (docs/03-developpeur/interface/, « un clic ne déplace jamais ce qu'on
        vient de cliquer ») :
        1. le menu de la valeur, rendu au choix d'un lead, élargissait le
           groupe et poussait ce qui le suivait ;
        2. l'icône du lead, rendue sous condition, poussait le menu de type
           dès qu'un lead était choisi.
        D'où une grille : la colonne de l'icône existe même vide, et celle de
        la valeur aussi (un menu figurant, invisible), à droite du type, aux
        deux formats (décision de l'utilisateur : sous le type, au bureau,
        elle allongeait la section d'une rangée). L'alignement se DÉDUIT des
        colonnes — il n'est pas reproduit à coups de marges qui dériveraient
        au prochain changement de libellé. */
    <div className="grid w-fit grid-cols-[auto_auto_auto_auto] items-center gap-x-2 gap-y-1">
      {/* « Lead » et non « Leader skill » : le libellé long mangeait la
          largeur d'une carte en colonne étroite, pour un mot que tout joueur
          abrège de toute façon. */}
      <span className="text-xs text-ink-dim">{l.titre}</span>
      {/* ⚠️ **La place de l'icône est TENUE, elle aussi.** Rendue sous
          condition, elle poussait le menu de type à droite dès qu'un lead
          était choisi — le même défaut que celui qu'on vient de corriger sur
          la valeur, une colonne plus loin. */}
      <img
        src={icone ?? undefined}
        alt=""
        className={`h-6 w-6 ${icone ? '' : 'invisible'}`}
        loading="lazy"
        aria-hidden
      />
      <Selecteur
        value={lead?.stat ?? ''}
        onChange={(e) => {
          const stat = e.target.value as LeaderSkillStat | '';
          // Type changé : repart sur le premier palier connu de CE type —
          // jamais garder l'ancien pourcentage, qui n'a de sens que pour
          // l'ancien type (44 % ATQ n'est pas un palier de Taux Crit).
          maj({ leaderSkill: stat ? { stat, pct: LEADER_SKILL_VALEURS[stat][0] } : undefined });
        }}
        taille="sm"
        aria-label={l.type}
      >
        <option value="">{l.aucun}</option>
        {stats.map((stat) => (
          <option key={stat} value={stat}>
            {nomStatLead(jeu, stat)}
          </option>
        ))}
        {lead && !stats.includes(lead.stat) && <option value={lead.stat}>{nomStatLead(jeu, lead.stat)}</option>}
      </Selecteur>

      {/* ⚠️ À droite du TYPE, aux deux formats (décision de l'utilisateur :
          sous le type, au bureau, la valeur allongeait la section d'une
          rangée). `invisible` et non un rendu conditionnel — l'élément tient
          sa place sans se voir, avec `aria-hidden` et `disabled`, sinon on
          tabulerait dans un menu invisible. */}
      <div className={`col-start-4 row-start-1 ${lead ? '' : 'invisible'}`} aria-hidden={!lead}>
      {lead ? (
        /* ⚠️ **Un seul menu, plus de saisie libre.** Il y avait avant un menu
            de « paliers courants » ET un champ numérique, parce que la table
            ne prétendait pas être complète. `LEADER_SKILL_VALEURS` est
            désormais EXHAUSTIVE (liste fournie par l'utilisateur) : le champ
            libre n'a plus rien à rattraper.
            ⚠️ Ça corrige aussi un défaut signalé : l'ancien menu gagnait une
            option « 44 % (personnalisé) » dès que la valeur quittait un
            palier, et un `<select>` natif se dimensionne sur le texte de
            l'option SÉLECTIONNÉE — il s'élargissait donc d'un coup et poussait
            le champ voisin. Un clic qui déplace ce qu'on vient de cliquer,
            interdit par docs/03-developpeur/interface/. */
        <Selecteur
          value={String(lead.pct)}
          onChange={(e) => maj({ leaderSkill: { stat: lead.stat, pct: Number(e.target.value) } })}
          taille="sm"
          aria-label={l.valeur}
        >
          {valeurs.map((v) => (
            <option key={v} value={v}>
              {v} %
            </option>
          ))}
          {/* ⚠️ Une valeur HORS liste ne peut venir que d'une saisie faite à
              l'époque du champ libre (session en cours, recette importée). On
              l'affiche telle quelle plutôt que de la remplacer en silence :
              changer un chiffre sans prévenir serait pire que le défaut qu'on
              corrige. Elle disparaît dès que l'utilisateur choisit autre
              chose. */}
          {!valeurs.includes(lead.pct) && <option value={lead.pct}>{lead.pct} %</option>}
        </Selecteur>
      ) : (
        /* ⚠️ Un menu FIGURANT, désactivé : il ne sert qu'à tenir la hauteur
            quand aucun lead n'est choisi. Sans lui, la rangée réservée serait
            vide et donc plate — la carte grandirait quand même au premier
            choix, ce que toute cette structure existe pour éviter. */
        <Selecteur value="" onChange={() => {}} taille="sm" disabled aria-hidden tabIndex={-1}>
          <option value="">—</option>
        </Selecteur>
      )}
      </div>
    </div>
  );
}
