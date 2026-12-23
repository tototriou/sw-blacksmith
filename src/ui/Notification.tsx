import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import Bouton from './Bouton';
import BoutonIcone from './BoutonIcone';
import { useTraduction } from '../hooks/useLangue';

// Notification « … · Annuler » (la
// maquette) — voir docs/03-developpeur/interface/ § Notification « Annuler ».
//
// ⚠️ **Elle REMPLACE une confirmation**, pour quatre suppressions (monstre de
// la prépa RTA, équipe, deck, recommandation) : le geste se fait tout de suite,
// et « Annuler » le défait quelques secondes. L'`action` doit alors remettre
// l'élément À SA PLACE, tel quel (les fonctions `restaurer*` des hooks).
//
// Deux axes nés de l'application de bureau : le libellé de l'action
// (« Nouvelle version disponible · Mettre à jour » ; « Annuler » par défaut)
// et la durée — `persistante`, elle reste jusqu'à l'action ou la croix (une
// QUESTION ne s'efface pas toute seule ; 6 s par défaut).
//
// ⚠️ **Une seule à la fois** : la suivante remplace la précédente, dont le geste
// devient définitif. Deux notifications empilées se liraient comme deux choses
// à décider. Une QUESTION remplacée par une annonce passagère n'est pas
// perdue : elle revient quand l'annonce s'en va (`questionEnAttente`).

export interface Annonce {
  message: string;
  // Absente : une simple annonce, sans bouton.
  action?: () => void;
  // « Annuler » par défaut.
  libelleAction?: string;
  // Reste jusqu'à l'action ou la croix, au lieu de 6 s.
  persistante?: boolean;
  // Un problème, pas un geste réussi : le triangle remplace la coche.
  alerte?: boolean;
}

type Notifier = (annonce: Annonce) => void;

// ⚠️ Défaut SANS fournisseur : on ne fait rien. Un écran rendu seul (tests,
// modale montée ailleurs) ne doit pas planter faute de notification.
const Contexte = createContext<Notifier>(() => {});

export const useNotifier = () => useContext(Contexte);

const DUREE = 6000;

type Affichee = Annonce & { cle: number };

// Ce que devient la question mise de côté quand `suivante` s'affiche à la
// place de `courante` : une annonce passagère met la question de côté (ou
// garde celle qui l'était déjà) ; une nouvelle question la remplace.
export function questionEnAttente(courante: Annonce | null, enAttente: Annonce | null, suivante: Annonce): Annonce | null {
  if (suivante.persistante) return null;
  return courante?.persistante ? courante : enAttente;
}

export function FournisseurNotification({ children }: { children: ReactNode }) {
  const [courante, setCourante] = useState<Affichee | null>(null);
  const [retenue, setRetenue] = useState(false);
  const cle = useRef(0);
  const couranteRef = useRef(courante);
  couranteRef.current = courante;
  // La question qu'une annonce passagère a remplacée : elle revient quand
  // l'annonce s'en va.
  const enAttente = useRef<Annonce | null>(null);

  const afficher = useCallback((annonce: Annonce | null) => {
    cle.current += 1;
    setCourante(annonce && { ...annonce, cle: cle.current });
    setRetenue(false);
  }, []);

  const notifier = useCallback<Notifier>(
    (annonce) => {
      enAttente.current = questionEnAttente(couranteRef.current, enAttente.current, annonce);
      afficher(annonce);
    },
    [afficher]
  );

  // Fermée (croix, action, fin des 6 s) : une annonce passagère rend la place
  // à la question qu'elle avait remplacée ; une question fermée ne revient pas.
  const fermer = useCallback(() => {
    const reprise = couranteRef.current?.persistante ? null : enAttente.current;
    enAttente.current = null;
    afficher(reprise);
  }, [afficher]);

  // 6 s, puis elle s'en va — sauf tant qu'on la survole ou qu'elle a le focus,
  // et jamais si elle est persistante.
  useEffect(() => {
    if (!courante || retenue || courante.persistante) return;
    const id = setTimeout(fermer, DUREE);
    return () => clearTimeout(id);
  }, [courante, retenue, fermer]);

  return (
    <Contexte.Provider value={notifier}>
      {children}
      {courante && (
        <BandeauNotification
          key={courante.cle}
          annonce={courante}
          onFermer={fermer}
          onRetenir={setRetenue}
        />
      )}
    </Contexte.Provider>
  );
}

// Le bandeau lui-même, sans la minuterie : ce que la notification MONTRE. Séparé
// du fournisseur pour être rendu (et testé) seul.
export function BandeauNotification({
  annonce,
  onFermer,
  onRetenir,
}: {
  annonce: Annonce;
  onFermer: () => void;
  // Survol ou focus : la notification reste tant qu'on y est.
  onRetenir?: (retenue: boolean) => void;
}) {
  const textes = useTraduction();
  return (
    <div
      role="status"
      onMouseEnter={() => onRetenir?.(true)}
      onMouseLeave={() => onRetenir?.(false)}
      onFocus={() => onRetenir?.(true)}
      onBlur={() => onRetenir?.(false)}
      // ⚠️ Au TÉLÉPHONE, en bas, centrée, AU-DESSUS de la barre d'onglets et du
      // bouton « Options » (même dégagement que le contenu, voir App.tsx :
      // 116 px + l'encoche), jamais dessous.
      // ⚠️ À la SOURIS, en bas à DROITE (la planche
      // « Retours et fenêtres ») : `lg:` seulement, le téléphone ne bouge pas.
      // Fond `panel2`, un cran au-dessus des cartes qu'elle survole, comme la
      // toile.
      className="fixed inset-x-0 z-[70] mx-auto flex w-[min(92vw,440px)] items-center gap-2.5 rounded-xl border
                 border-border bg-panel2 py-2 pl-3.5 pr-2 text-sm text-ink shadow-glow shadow-black/60
                 bottom-[calc(116px+env(safe-area-inset-bottom))] lg:inset-x-auto lg:right-6 lg:mx-0 lg:bottom-6"
    >
      {annonce.alerte ? (
        <AlertTriangle size={15} className="flex-none text-warn" aria-hidden />
      ) : (
        <Check size={15} className="flex-none text-good" aria-hidden />
      )}
      <span className="min-w-0 flex-1">{annonce.message}</span>
      {annonce.action && (
        <Bouton
          taille="sm"
          // Le « fantôme » de la toile : l'action en braise, sans cadre.
          ton="accent"
          fond="vide"
          trait="aucun"
          libelle={annonce.libelleAction ?? textes.commun.annuler}
          onClick={() => {
            annonce.action?.();
            onFermer();
          }}
        />
      )}
      <BoutonIcone taille="serre" libelle={textes.controles.fermerNotification} icone={<X size={13} />} onClick={onFermer} />
    </div>
  );
}
