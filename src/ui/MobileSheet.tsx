import { ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { LargeurVolet, SOUS_LG, useMediaQuery } from '../hooks/useMediaQuery';
import { useScrollBloque } from '../hooks/useScrollBloque';
import { useEnPlace, useSortant } from '../hooks/useSortant';
import { useTraduction } from '../hooks/useLangue';
import { BoutonIcone } from '../ui';
import { HAUTEUR_ONGLETS } from '../lib/layout';

// Panneau d'actions MOBILE : les filtres et les actions de la page courante.
//
// ⚠️ **Il monte DEPUIS LE BAS**, et remplace le tiroir latéral qui glissait de
// la gauche. Ce n'était pas une question de goût : son bouton d'ouverture est
// désormais dans la barre d'onglets, en bas de l'écran. Un panneau qui surgit à
// l'opposé de son déclencheur oblige à refaire le lien entre les deux à chaque
// fois. Ici le mouvement part du doigt qui l'a demandé.
//
// ⚠️ **Ce n'est PAS une navigation.** La barre d'onglets mène aux pages ; ce
// panneau ne porte que ce qui agit sur la page où l'on est déjà. Les mêmes
// contrôles y vivent — pas des copies : la page les rend, le panneau ne fait que
// les accueillir sous `lg`.
//
// ⚠️ **Il s'ouvre à la hauteur de son CONTENU, plafonné à 80 % de `dvh`.** Un
// contenu court ne laisse pas de vide sous lui ; au-delà de 80 %, le corps se
// met à défiler. `dvh` et non `vh` : sur iOS, `vh` vaut la hauteur barre
// d'adresse dépliée, et le panneau dépassait de l'écran une fois celle-ci
// repliée. La bande de page visible en haut dit qu'on est toujours sur cette
// page, et qu'un appui hors du panneau le referme — en plein écran, il passerait
// pour un changement de page.
//
// ⚠️ **Hauteur mesurée puis FIGÉE à l'ouverture.** Le panneau est collé en bas
// et ne peut grandir que vers le HAUT : tant que sa hauteur suit le contenu,
// déplier quoi que ce soit dedans (une catégorie RTA, une 4ᵉ propriété) fait
// remonter d'un coup ce qu'on vient de toucher — la règle générale l'interdit
// (docs/03-developpeur/interface/). On mesure donc à l'ouverture (bornée par le plafond),
// on fige, et un contenu qui grandit ensuite se lit en défilant.

// Le temps que le panneau reste monté pour sortir : la plus longue de ses
// transitions (`duration-[240ms]` plus bas).
const DUREE_SORTIE = 240;

export default function MobileSheet({
  ouvert,
  onFermer,
  titre,
  centre = false,
  surLesOnglets = false,
  devantLesDialogues = false,
  mesureCle,
  children,
}: {
  ouvert: boolean;
  onFermer: () => void;
  titre: string;
  // ⚠️ **Le panneau se pose AU-DESSUS de la barre d'onglets au lieu de la
  // recouvrir.** C'est l'inverse du défaut, et pour une raison précise : le
  // panneau par défaut porte des ACTIONS, et la barre mène ailleurs — la
  // laisser dépasser inviterait à quitter la page au milieu d'un réglage. Un
  // panneau de NAVIGATION, lui, EST la barre : la masquer retirerait de l'écran
  // la section où l'on est et le moyen d'en changer, au moment même où l'on
  // navigue.
  // Il passe donc SOUS elle dans la pile (`z-[35]` contre son `z-40`) et se
  // décale de sa hauteur. Son voile, lui, reste sous la barre aussi : il couvre
  // la page et le bouton « Options », pas les onglets.
  surLesOnglets?: boolean;
  // ⚠️ **Re-mesurer la hauteur quand cette clé change.** La hauteur est figée à
  // l'ouverture (voir l'en-tête) pour qu'un dépliage interne ne fasse pas
  // remonter ce qu'on vient de toucher. Mais le panneau de NAVIGATION remplace
  // tout son contenu quand on descend d'un niveau (les trois inventaires → les
  // sept vues de Runes) : figée sur le premier, la seconde liste se serait lue
  // en défilant dans une fenêtre trois fois trop courte. Ce n'est pas un
  // dépliage — rien de ce qu'on vient de toucher n'est encore là.
  mesureCle?: string | number;
  // ⚠️ Panneau de SECOND niveau : celui qui s'ouvre DEPUIS un autre panneau (le
  // formulaire de catégorie, ouvert depuis « Options »). Il se pose plus haut
  // dans la pile et son voile est OPAQUE, de sorte qu'il recouvre entièrement
  // celui d'en dessous. Deux panneaux visibles à la fois, c'était deux titres,
  // deux croix, et plus aucun moyen de savoir laquelle ferme quoi.
  //
  // Il se CENTRE aussi verticalement : ce n'est plus une liste d'actions qu'on
  // parcourt du pouce, mais un formulaire court qu'on remplit. Collé en bas
  // sous le clavier, il n'en restait qu'une bande.
  centre?: boolean;
  // ⚠️ **Au-dessus des dialogues** (`z-[80]` contre `z-[70]` pour la
  // `Modale`) : pour un panneau FEUILLE, qui n'ouvre rien lui-même, comme
  // l'aide « ? ». Ouverte depuis une Modale, elle passait dessous et restait
  // invisible.
  devantLesDialogues?: boolean;
  children: ReactNode;
}) {
  // ⚠️ **Le panneau n'existe qu'en dessous de `lg`.** `lg:hidden` le masquait
  // visuellement, mais l'effet ci-dessous s'exécutait quand même : il posait
  // `overflow: hidden` sur `body` et la page de BUREAU ne défilait plus, sans
  // qu'aucun panneau ne soit visible pour l'expliquer. Il suffisait d'ouvrir le
  // panneau sur un écran étroit puis d'élargir la fenêtre.
  const sousLg = useMediaQuery(SOUS_LG);
  const fermer = useTraduction().commun.fermer;
  const visible = ouvert && sousLg;
  // ⚠️ **Ouvert depuis un volet étroit de l'écran partagé, le panneau existe
  // AU BUREAU** : la page y a sa mise en page de téléphone, et `sousLg` répond
  // selon le volet (docs/02-app/transverse/feat-navigation/ecran-partage.md).
  // Rendu dans un portail, hors du volet, `lg:hidden` suivrait la fenêtre et le
  // masquerait : il n'est posé qu'en dehors d'un volet.
  const masqueBureau = useContext(LargeurVolet) === null ? 'lg:hidden' : '';

  // Hauteur mesurée une fois à l'ouverture, puis figée (voir l'en-tête). ⚠️ En
  // `useLayoutEffect`, avant peinture : en `useEffect`, on voyait le panneau à sa
  // hauteur naturelle une image avant qu'elle soit figée. Le panneau CENTRÉ n'en
  // a pas besoin — il grandit autour de son axe et ne porte que des formulaires
  // courts, sans rien à déplier.
  const boite = useRef<HTMLDivElement>(null);
  const [hauteurFigee, setHauteurFigee] = useState<number | null>(null);
  useLayoutEffect(() => {
    // Refermé, le panneau qui sort garde sa hauteur : elle se re-mesure à la
    // prochaine ouverture.
    if (!visible) return;
    if (centre) {
      setHauteurFigee(null);
      return;
    }
    const el = boite.current;
    if (!el) return;
    // ⚠️ On REND d'abord la hauteur au contenu avant de mesurer. Sans cette
    // ligne, une re-mesure (`mesureCle`) relèverait la hauteur qu'on a figée au
    // passage précédent, et le panneau ne changerait plus jamais de taille.
    // Écrit sur le nœud plutôt que par un rendu intermédiaire : on est en
    // `useLayoutEffect`, donc avant peinture — rien de tout cela n'est vu.
    el.style.height = '';
    // (La translation d'entrée ne change pas la hauteur mesurée.)
    const { height } = el.getBoundingClientRect();
    // ⚠️ Et on la repose sur le nœud : quand la mesure retombe sur la même
    // valeur, React ne re-rend rien et le panneau resterait sans hauteur.
    el.style.height = `${height}px`;
    setHauteurFigee(height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, centre, mesureCle]);

  // La page derrière ne défile plus. ⚠️ Par le hook partagé, jamais à la main :
  // un dialogue peut s'ouvrir PAR-DESSUS ce panneau, et deux composants qui
  // mémorisent chacun la valeur précédente se marchent dessus (voir le hook).
  useScrollBloque(visible);

  // ⚠️ Refermé, le panneau reste monté le temps de SORTIR, avec le titre et le
  // contenu de son dernier rendu ouvert : l'appelant n'a souvent déjà plus rien
  // à y mettre (`MobileNavSheet` sans section). La page, elle, défile à nouveau
  // et Échap ne le vise plus dès la fermeture : ces deux-là suivent `visible`.
  const contenu = { titre, children };
  const sortant = useSortant(visible ? 'ouvert' : null, contenu, DUREE_SORTIE);
  const affiche = visible ? contenu : sortant?.valeur;
  const enPlace = useEnPlace(visible, boite);

  // Échap ferme — même garantie que la coquille `Modale`, dont ce panneau est un
  // cousin.
  useEffect(() => {
    if (!visible) return;
    // ⚠️ `stopPropagation` : deux panneaux peuvent être ouverts l'un sur
    // l'autre (le formulaire de catégorie par-dessus « Options »). Sans cela,
    // une seule pression d'Échap fermait les DEUX — les deux écouteurs sont
    // actifs sur `document`. Le panneau du dessus est le dernier monté, donc le
    // dernier abonné : il reçoit l'événement en premier et l'arrête là.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onFermer();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [visible, onFermer]);

  // ⚠️ **Portalisé dans `<body>`, comme la `Modale` (dont ce panneau est un
  // cousin).** Un MobileSheet peut s'ouvrir DEPUIS un autre — l'aide « ? » ou le
  // formulaire de catégorie ouverts depuis le panneau « Options ». Rendu en
  // place, il hérite alors des règles descendantes de `[data-tiroir]` du panneau
  // parent : `align-items: flex-start` rabotait son en-tête (barrette décentrée,
  // croix collée au titre au lieu d'être poussée à droite), et son
  // `position: fixed` se calait sur le `transform` du panneau parent plutôt que
  // sur le viewport. Le portail le détache des deux. Transparent pour les usages
  // non imbriqués — le panneau est déjà `fixed`.
  if (!affiche || typeof document === 'undefined') return null;

  return createPortal(
    <>
      {/* ⚠️ Il couvre la page jusqu'au bout de la sortie : un second appui au
          même endroit ne doit pas atteindre ce qui était dessous.
          ⚠️ `data-fondu` : gardé en mouvement réduit (voir index.css). */}
      <div
        data-fondu
        className={`fixed inset-0 transition-opacity duration-150 ease-[ease-out] ${enPlace ? '' : 'opacity-0'} ${masqueBureau} ${
          devantLesDialogues
            ? 'z-[80] bg-bg/70'
            : centre
            ? 'z-[60] bg-bg/95'
            : surLesOnglets
              ? 'z-30 bg-bg/70'
              : 'z-50 bg-bg/70'
        }`}
        onClick={onFermer}
        role="presentation"
      />
      <div
        ref={boite}
        data-fondu={centre || undefined}
        role="dialog"
        // ⚠️ **Pas `aria-modal` quand la barre d'onglets reste utilisable.**
        // L'attribut annonce que TOUT le reste de la page est inerte ; ici
        // les onglets restent au-dessus du voile et cliquables, et un
        // lecteur d'écran aurait masqué la seule chose qu'on a
        // délibérément laissée visible.
        aria-modal={surLesOnglets ? undefined : true}
        aria-label={affiche.titre}
        // ⚠️ Le panneau se pose SUR la barre d'onglets (`z-50` contre son
        // `z-40`) : elle mène ailleurs, or on est en train d'agir ici. La
        // laisser dépasser inviterait à quitter la page au milieu d'un
        // réglage.
        //
        // Le panneau de second niveau ne monte pas du bas : il paraît au
        // centre, comme une boîte de dialogue. Le glissement dit « je viens
        // du bord » ; ici on ne vient de nulle part, on interrompt.
        // ⚠️ Son échelle passe par les classes Tailwind, qui la composent
        // avec son `-translate-y-1/2` : un `transform` écrit à la main
        // l'écraserait et le panneau quitterait le centre.
        // ⚠️ En sortant, il ne prend plus les appuis (ils tombent sur le
        // voile) : on ne déclenche rien dans un panneau déjà refermé.
        className={`fixed flex flex-col border-border bg-panel duration-[240ms] ease-out ${
          centre
            ? `transition-[opacity,transform] ${enPlace ? '' : 'scale-[0.96] opacity-0 motion-reduce:scale-100'}`
            : `transition-transform ${enPlace ? '' : 'translate-y-full'}`
        } ${visible ? '' : 'pointer-events-none'} ${masqueBureau} ${
          devantLesDialogues
            ? 'inset-x-0 bottom-0 z-[80] max-h-[80dvh] rounded-t-2xl border-t'
            : centre
            ? 'inset-x-3 top-1/2 z-[60] max-h-[80dvh] -translate-y-1/2 rounded-2xl border shadow-glow shadow-black/60'
            : surLesOnglets
              ? // ⚠️ `bottom` en `style` (voir plus bas), pas `bottom-0` :
                // il se cale sur la hauteur de la barre d'onglets. Et
                // `z-[35]`, donc SOUS elle (`z-40`) mais au-dessus de son
                // propre voile (`z-30`).
                'inset-x-0 z-[35] max-h-[70dvh] rounded-t-2xl border-t'
              : 'inset-x-0 bottom-0 z-50 max-h-[80dvh] rounded-t-2xl border-t'
        }`}
        // Panneau montant : hauteur du contenu mesurée puis figée (voir
        // l'en-tête), plafonnée par `max-h-[80dvh]` ; le corps
        // `overflow-y-auto` défile au-delà. Centré : taille du formulaire,
        // même plafond.
        style={
          centre
            ? undefined
            : {
                // ⚠️ Posé au-dessus des onglets, le panneau ne touche plus
                // le bord de l'écran : c'est la BARRE qui absorbe l'encoche,
                // et un rembourrage ici ajouterait une bande vide de plus.
                ...(surLesOnglets
                  ? {
                      bottom: `calc(env(safe-area-inset-bottom) + ${HAUTEUR_ONGLETS}px)`,
                    }
                  : { paddingBottom: 'env(safe-area-inset-bottom)' }),
                // `undefined` au premier rendu : c'est LUI qu'on mesure.
                height: hauteurFigee ?? undefined,
              }
        }
      >
        {/* Barrette de préhension — la convention des panneaux montants sur
            téléphone. Elle ne fait rien (le glissement n'est pas implémenté)
            mais elle dit d'où vient le panneau et par où il repart.
            ⚠️ Absente du panneau centré : il ne monte pas du bord, une
            poignée y promettrait un geste qui n'existe pas. */}
        {!centre && (
          <div className="flex justify-center pt-2">
            <span className="h-1 w-9 rounded-full bg-border" aria-hidden />
          </div>
        )}

        {/* Même rembourrage latéral que le corps, sinon le titre et la croix
            ne s'alignent pas sur le contenu qu'ils coiffent. */}
        <div
          className={`flex flex-none items-center gap-2 pb-1.5 pt-1.5 ${
            centre ? 'px-3' : 'px-4'
          }`}
        >
          {/* ⚠️ `text-sm` et non `text-base` : ce titre rappelle où l'on est,
              il n'annonce pas une page. À la taille d'un titre de section il
              pesait autant que les actions qu'il coiffe. */}
          {/* ⚠️ Même taille que le reste du panneau (12 px). Ce qui le
              distingue comme titre n'est pas sa taille mais sa POLICE
              d'affichage et son espacement de lettres — à 13 px il pesait
              autant que les actions qu'il coiffe. */}
          <h2 className="font-display text-xs tracking-wide text-ink">{affiche.titre}</h2>
          {/* ⚠️ `data-cible-fine` : cette croix vit dans l'en-tête du
              panneau, dont la hauteur est mesurée pour laisser le maximum au
              contenu. Portée à 40 px, elle imposait sa taille à toute la
              bande de titre. */}
          <BoutonIcone
            onClick={onFermer}
            libelle={fermer}
            icone={<X size={16} />}
            data-cible-fine
            className="ml-auto hoverable:bg-panel2"
          />
        </div>

        {/* ⚠️ `overscroll-contain` : arrivé en bas du panneau, le geste ne
            doit pas se propager à la page derrière — elle défilerait sous
            un panneau qui la recouvre. */}
        {/* ⚠️ `data-tiroir` : les boutons retrouvent leur LIBELLÉ ici. Ils
            le perdent dans la page faute de place (voir RtaBackupBar), mais
            ce panneau tient toute la largeur — une rangée d'icônes sans mots
            y serait un rébus. Voir la règle dans index.css. */}
        {/* ⚠️ Rembourrage LATÉRAL réduit sur le panneau centré : il porte un
            formulaire, dont les champs doivent prendre toute la largeur
            disponible. Entre les 12 px du panneau et les 16 px d'ici, un
            champ perdait 56 px sur 348 — un septième de l'écran en marges.
            Le panneau montant, lui, garde `px-4` : ses boutons en grille ont
            besoin de respirer du bord. */}
        <div
          data-tiroir
          className={`flex-1 overflow-y-auto overscroll-contain pb-4 pt-0.5 ${
            centre ? 'px-3' : 'px-4'
          }`}
        >
          {affiche.children}
        </div>
      </div>
    </>,
    document.body,
  );
}
