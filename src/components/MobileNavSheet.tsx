import { ReactNode, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import MobileSheet from '../ui/MobileSheet';
import { SidebarGroupe, SidebarSection } from './Sidebar';
import { useTraduction } from '../hooks/useLangue';
import { useEnPlace, useSortant } from '../hooks/useSortant';

// Choix de la SOUS-SECTION sur téléphone — le second niveau de navigation.
//
// ⚠️ **Toucher une section n'ouvre pas une page, il ouvre ce panneau.** C'est la
// même règle que la barre latérale (« la barre navigue SEULE ») portée au
// format tactile : on choisit d'abord OÙ, la page ne change qu'ensuite. Sans
// lui, « Compte » menait droit à l'inventaire de monstres et les dix autres vues
// n'étaient atteignables que par des rangées d'onglets posées dans la page —
// une par écran, chacune avec son rendu, invisibles tant qu'on n'y était pas.
//
// ⚠️ **DEUX TEMPS quand la section a des groupes** : on choisit d'abord
// l'inventaire (Monstres · Runes · Artéfacts), puis sa vue. Les dix
// destinations de « Mon compte » ont d'abord été posées à plat : c'est la liste
// de la barre latérale, qui tient sur un écran de bureau haut de 900 px et pas
// dans un panneau qui s'arrête au tiers de l'écran.
//
// ⚠️ **Un seul temps quand il n'y a rien à trancher.** « Siège » n'a qu'un
// groupe, sans intitulé : ses trois vues s'affichent directement. Faire choisir
// un groupe unique ajoute un geste sans rien donner à décider — la même règle
// qui laisse « Outils » en simple lien dans la barre d'onglets.
//
// ⚠️ **Une LISTE, une rangée par entrée** (la maquette). Le panneau a été une liste à
// filets, puis une
// grille de cases encadrées parce qu'on ne voyait pas où commençait la cible
// entre deux traits. Le mainteneur a choisi la liste de la maquette ; ce qui répond
// à ce défaut d'alors : chaque rangée prend TOUTE la largeur sur 52 px (la
// cible est la rangée entière, pas le libellé), se surligne au toucher, et
// l'entrée courante porte le marqueur d'état de l'app (encre, icône teintée).
//
// ⚠️ **Il monte du BAS, sous le doigt qui l'a demandé.** Son déclencheur est un
// onglet de la barre du bas ; un menu qui surgirait en haut de l'écran
// obligerait à refaire le lien entre les deux à chaque fois — et le haut d'un
// téléphone tenu à une main est hors d'atteinte du pouce.
//
// ⚠️ **Les mêmes `SidebarSection` que la barre latérale**, pas une seconde
// liste. Une liste parallèle aurait divergé au premier écran ajouté, et le
// manque serait passé inaperçu : on ne cherche pas ce dont on ignore
// l'existence. C'est déjà la règle de `SidebarSearch`.

// Une colonne, une rangée par entrée — la maquette. Elle remplace une grille
// de deux colonnes (`auto-fit`, plancher de 140 px) qui ramassait les sept vues
// de Runes sur quatre rangées : la liste en prend sept, mais le panneau défile
// et chaque libellé tient en entier.
const LISTE = 'flex w-full flex-col';

export default function MobileNavSheet({
  section,
  onFermer,
}: {
  // `null` = aucun panneau ouvert. La section vient du rendu courant, jamais
  // d'un objet mémorisé — voir `Sidebar`, où un objet figé au clic laissait le
  // surlignage en arrière d'une navigation.
  section: SidebarSection | null;
  onFermer: () => void;
}) {
  // Le groupe ouvert, par son TITRE. ⚠️ Le titre et non l'objet, pour la même
  // raison que partout ailleurs dans la navigation : un objet mémorisé se fige
  // à l'instant du clic et cesse de suivre les rendus suivants.
  const t = useTraduction().panneauNavigation;
  const [groupeOuvert, setGroupeOuvert] = useState<string | null>(null);

  // ⚠️ On repart du PREMIER temps à chaque ouverture, et à chaque changement de
  // section. Rouvrir « Compte » sur les vues de Runes parce qu'on y était la
  // fois d'avant ferait apparaître une liste dont le titre ne dit pas d'où elle
  // sort — et « Siège » aurait hérité d'un groupe qui n'est pas le sien.
  useEffect(() => setGroupeOuvert(null), [section?.titre]);

  const groupes = section?.groupes ?? [];
  // Y a-t-il un groupe à CHOISIR ? Il en faut plusieurs, et qu'ils soient
  // nommés : un groupe sans intitulé n'est pas une destination, c'est juste une
  // façon de ranger la liste.
  const aDesGroupes = groupes.length > 1 && groupes.every((g) => g.titre);
  const groupeCourant = aDesGroupes
    ? (groupes.find((g) => g.titre === groupeOuvert) ?? null)
    : null;

  return (
    <MobileSheet
      ouvert={section !== null}
      onFermer={onFermer}
      // Le titre suit le temps où l'on est : « Mon compte », puis « Runes ».
      // C'est la seule chose qui dise ce qu'on est en train de choisir.
      titre={groupeCourant?.titre ?? section?.titre ?? ''}
      // ⚠️ Re-mesure de la hauteur au changement de temps. Figée sur le premier
      // (trois inventaires), les sept vues de Runes se seraient lues en défilant
      // dans une fenêtre trop courte. Voir MobileSheet.
      mesureCle={groupeCourant?.titre ?? ''}
      // ⚠️ **La barre d'onglets reste visible sous le panneau.** Le panneau
      // d'actions la recouvre à dessein — elle mène ailleurs, or on règle la
      // page où l'on est. Ici c'est l'inverse : ce panneau EST la navigation.
      // La masquer retirerait de l'écran la section où l'on se trouve et le
      // moyen d'en changer, au moment précis où l'on navigue.
      surLesOnglets
    >
      {section && (
        <Niveaux groupe={groupeCourant?.titre ?? null}>
          {groupeCourant ? (
            /* ── Second temps : les vues du groupe choisi ─────────────── */
            <nav className={LISTE} aria-label={t.vuesDe(groupeCourant.titre ?? '')}>
              {/* ⚠️ Le RETOUR est la PREMIÈRE rangée de la liste, en haut
                  du panneau — même gabarit que les autres :
                  **toutes les cibles ont la même taille.** Ce qui le
                  distingue est son encre atténuée et son chevron vers la
                  gauche, pas son encombrement.
                  ⚠️ Un `<button>` — il ne va nulle part. */}
              <Case
                onClick={() => setGroupeOuvert(null)}
                icone={<ChevronLeft size={16} />}
                libelle={section.titre}
                discret
              />
              {groupeCourant.liens.map((l) => (
                <Case
                  key={l.key}
                  href={l.hash}
                  onClick={onFermer}
                  icone={l.icon}
                  libelle={l.label}
                  actif={l.actif}
                />
              ))}
            </nav>
          ) : (
            /* ── Premier temps ────────────────────────────────────────
               ⚠️ **La MÊME liste qu'au second temps**, pas une mise en
               page à part. Les deux temps se succèdent au même endroit, à
               quelques centaines de millisecondes d'intervalle : deux
               gabarits de cible pour un seul geste, et le panneau
               changerait de nature en descendant d'un niveau. */
            <nav className={LISTE} aria-label={t.sectionsDe(section.titre)}>
              {aDesGroupes
                ? groupes.map((g) => <EntreeGroupe key={g.titre} groupe={g} onOuvrir={() => setGroupeOuvert(g.titre!)} onFermer={onFermer} />)
                : groupes.flatMap((g) =>
                    g.liens.map((l) => (
                      <Case
                        key={l.key}
                        href={l.hash}
                        onClick={onFermer}
                        icone={l.icon}
                        libelle={l.label}
                        actif={l.actif}
                      />
                    ))
                  )}
            </nav>
          )}
        </Niveaux>
      )}
    </MobileSheet>
  );
}

// Le passage d'un temps à l'autre GLISSE : on entre par la droite, on ressort
// par la gauche, comme on tourne une page. 8 px, 180 ms : la liste doit sembler
// glisser, pas voler à travers le panneau.
const DUREE_GLISSEMENT = 180; // `duration-[180ms]` de `Niveau`
const RACINE = 'racine';

function Niveaux({ groupe, children }: { groupe: string | null; children: ReactNode }) {
  const cle = groupe ?? RACINE;
  const sortant = useSortant(cle, children, DUREE_GLISSEMENT);
  const niveaux = [{ cle, contenu: children }];
  // ⚠️ La racine toujours en tête : remonter pendant la descente échangerait
  // sinon les deux nœuds dans la page, ce qui coupe leur transition en route.
  if (sortant) niveaux.splice(cle === RACINE ? 1 : 0, 0, { cle: sortant.cle, contenu: sortant.valeur });
  return (
    // ⚠️ `relative` : le niveau sortant s'y cale. Sans ancêtre positionné ici,
    // il se calerait sur le panneau `fixed` entier, en travers du titre.
    <div className="relative">
      {niveaux.map((n) => (
        <Niveau key={n.cle} racine={n.cle === RACINE} present={n.cle === cle} dejaEnPlace={!sortant}>
          {n.contenu}
        </Niveau>
      ))}
    </div>
  );
}

function Niveau({ racine, present, dejaEnPlace, children }: {
  racine: boolean;
  present: boolean;
  // À l'ouverture du panneau, le premier niveau est là d'emblée : c'est le
  // panneau qui monte, pas la liste qui glisse.
  dejaEnPlace: boolean;
  children: ReactNode;
}) {
  const boite = useRef<HTMLDivElement>(null);
  const enPlace = useEnPlace(present, boite, dejaEnPlace);
  return (
    <div
      ref={boite}
      // Le fondu reste en mouvement réduit, sans le glissement (index.css).
      data-fondu
      // ⚠️ `absolute` : le niveau sortant quitte le FLUX au lieu de rester
      // empilé sous l'entrant. C'est ce qui permet à `MobileSheet` de re-mesurer
      // la hauteur (voir `mesureCle`) sur le seul niveau entrant — les deux en
      // flux, elle relèverait la somme des deux et le panneau se figerait à une
      // hauteur qui n'existe à aucun moment.
      // ⚠️ `w-full` sur CHAQUE conteneur empilé de ce panneau. Le corps du
      // `MobileSheet` porte `data-tiroir`, et index.css y pose
      // `[data-tiroir] .flex-col { align-items: flex-start }` — une règle écrite
      // pour les RANGÉES D'ACTIONS, où quatre boutons pleine largeur auraient le
      // poids d'un menu principal. Elle s'applique aussi ici, et sans `w-full`
      // elle ramènerait la liste à sa largeur de contenu. Ce panneau EST un menu
      // principal — il reprend donc toute la largeur, explicitement.
      className={`flex w-full flex-col gap-2 transition-[opacity,transform] duration-[180ms] ease-out ${
        present ? '' : 'pointer-events-none absolute left-0 top-0'
      } ${enPlace ? '' : `opacity-0 motion-reduce:translate-x-0 ${racine ? '-translate-x-2' : 'translate-x-2'}`}`}
    >
      {children}
    </div>
  );
}

// Un inventaire, au premier temps.
//
// ⚠️ **Un groupe à VUE UNIQUE mène directement à elle** (« Monstres » n'a que
// « Ma box ») : pas de chevron, pas de second temps. Le faire ouvrir une liste
// d'un seul choix demanderait deux gestes pour un endroit unique. Le libellé
// reste celui du GROUPE — c'est la liste des inventaires qu'on lit, et « Ma
// box » n'y aurait pas le même sens que ses deux voisins.
function EntreeGroupe({
  groupe,
  onOuvrir,
  onFermer,
}: {
  groupe: SidebarGroupe;
  onOuvrir: () => void;
  onFermer: () => void;
}) {
  // Le groupe où l'on se trouve : celui qui contient la vue courante. Sans ce
  // marqueur, le premier temps ne disait pas dans quel inventaire on est déjà.
  const actif = groupe.liens.some((l) => l.actif);
  const seule = groupe.liens.length === 1 ? groupe.liens[0] : null;
  return seule ? (
    <Case href={seule.hash} onClick={onFermer} icone={groupe.icone} libelle={groupe.titre!} actif={actif} />
  ) : (
    <Case onClick={onOuvrir} icone={groupe.icone} libelle={groupe.titre!} actif={actif} chevron />
  );
}

// Une cible du panneau — destination, ouverture de groupe ou retour.
//
// ⚠️ **UN SEUL rendu pour les trois.** Ils avaient chacun le leur, et les
// différences (centré ou non, avec ou sans chevron, cadre propre ou pas) se
// lisaient comme trois natures d'objets alors qu'ils font tous la même chose :
// mener quelque part. Seuls changent la BALISE (`<a>` qui navigue, `<button>`
// qui ne va nulle part) et ce qu'on pose à droite.
function Case({
  href,
  onClick,
  icone,
  libelle,
  actif = false,
  chevron = false,
  discret = false,
}: {
  // Présent = la cible NAVIGUE (`<a>`). Absent = elle agit dans le panneau
  // (`<button>`) : ouvrir un groupe, remonter d'un niveau. Même distinction que
  // la barre latérale — ce qui ne va nulle part n'a rien à faire dans
  // l'historique ni dans un « ouvrir dans un nouvel onglet ».
  href?: string;
  onClick: () => void;
  icone: ReactNode;
  libelle: string;
  actif?: boolean;
  chevron?: boolean;
  // Cible de RETOUR : même gabarit et même cadre, encre atténuée. Elle ramène
  // au niveau du dessus, elle n'est pas une destination de plus — la donner à
  // lire comme les autres la ferait viser par erreur.
  discret?: boolean;
}) {
  const Balise = href ? 'a' : 'button';
  return (
    <Balise
      {...(href ? { href } : { type: 'button' as const })}
      onClick={onClick}
      aria-current={actif ? 'page' : undefined}
      title={libelle}
      // ⚠️ **`data-hauteur-fixe` : c'est LUI qui rend les cibles identiques.**
      // Le corps du panneau porte `data-tiroir`, et index.css y pose
      // `[data-tiroir] button:not(…) { min-height: 34px }` — spécificité
      // (0,3,1), qui BAT un utilitaire de classe (0,1,0). Un `<button>` y était
      // donc ramené à 34 px pendant qu'un `<a>`, que la règle ne vise pas,
      // gardait ses 44 : « Monstres » (lien) était visiblement plus haut que
      // « Runes » et « Artéfacts » (boutons), pour la seule raison qu'ils ne
      // sont pas la même balise. L'attribut est l'échappatoire prévue par la
      // règle elle-même — une hauteur écrite dans le composant est un choix de
      // forme, pas un oubli.
      data-hauteur-fixe
      // ⚠️ `w-full` explicite : un `<button>` ne s'étire pas comme un `<a>`.
      // ⚠️ **52 px de haut EXACTEMENT** (`h-[52px]`, la rangée de la maquette,
      // au-dessus des 44 de la règle tactile) : on vise du pouce sans
      // regarder. Une hauteur FIXE et non un minimum — c'est ce que
      // `data-hauteur-fixe` ci-dessus déclare, et c'est ce qui garantit que
      // toutes les rangées ont la même taille, quelle que soit leur balise.
      // ⚠️ **Une rangée de liste, pas une case encadrée** : un
      // filet SOUS chaque rangée, sauf la dernière — un seul trait entre deux
      // entrées, jamais deux. La cible est la rangée ENTIÈRE ; le fond qui
      // s'allume au toucher (`active:`) et au survol le montre.
      // L'entrée courante : encre pleine, semi-gras, icône teintée de la
      // couleur de contexte — le marqueur de la barre latérale.
      className={`flex h-[52px] w-full items-center gap-3 border-b border-border-soft px-1
                  text-left text-base transition-colors last:border-b-0
                  active:bg-panel2 hoverable:bg-panel2 ${
                    actif
                      ? 'font-semibold text-ink'
                      : `hoverable:text-ink ${discret ? 'text-ink-dimmer' : 'text-ink-dim'}`
                  }`}
    >
      {/* Colonne d'icône à LARGEUR FIXE : sans elle, les libellés se décalaient
          d'une rangée à l'autre au gré de la largeur des symboles. */}
      <span className={`flex w-[18px] flex-none justify-center ${actif ? 'text-ctx' : ''}`}>
        {icone}
      </span>
      {/* `truncate` : « Optimisation » et « Comparaison » frôlent la largeur
          d'une colonne sur les écrans les plus étroits. Le `title` garde le
          libellé entier. */}
      <span className="flex-1 truncate">{libelle}</span>
      {chevron && (
        // Le chevron dit la seule chose utile : « il y a un niveau en dessous ».
        // Même rôle que dans la barre latérale.
        <ChevronRight size={15} aria-hidden className="flex-none text-ink-dimmer" />
      )}
    </Balise>
  );
}
