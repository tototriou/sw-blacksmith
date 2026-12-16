import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { OptimizerList } from '../../lib/optimizerExclusion';
import { Bouton, BoutonIcone, ZoneCliquable, ConfirmDialog, Flottant } from '../../ui';
import type { ContenuListeOptimizer } from '../../lib/optimizerMemberStorage';
import OptimizerCreateListDialog from './OptimizerCreateListDialog';
import { useTraduction } from '../../hooks/useLangue';

interface Props {
  lists: OptimizerList[];
  activeListId: string | null;
  memberCounts: Record<string, number>;
  onSelect: (id: string) => void;
  onCreate: (name: string, contenu: ContenuListeOptimizer) => void;
  listContents: Map<string, ContenuListeOptimizer>;
  onEdit: (id: string, name: string, contenu: ContenuListeOptimizer) => void;
  onDelete: (id: string) => void;
  /** Action posée au bout de la même ligne, alignée sur la liste. */
  action?: ReactNode;
  /** Sous la liste, à sa largeur : l'action prend alors les deux rangées. */
  sousLaListe?: ReactNode;
  /** Titre « Liste active » au style d'un titre de section (bureau) plutôt qu'en étiquette. */
  titreSection?: boolean;
}

// « Liste active » — menu déroulant, jamais de liste fixe (Box/RTA/
// Défense siège ne sont pas des cas spéciaux, voir
// docs/02-app/optimizer/,
// « Créer, valider et réserver dans une liste ») :
// tout est créé, renommé, supprimé par l'utilisateur. Flotte par-dessus zone
// C au lieu de la repousser (voir docs/03-developpeur/interface/, « un clic ne
// déplace jamais ce qu'on vient de cliquer »).
export default function OptimizerListPicker({ lists, activeListId, memberCounts, listContents, onSelect, onCreate, onEdit, onDelete, action, sousLaListe, titreSection = false }: Props) {
  const textes = useTraduction();
  const o = textes.optimizer;
  const l = o.listes;
  // « Nom - Contenu », ou « Sans contenu » pour une liste antérieure.
  const nomEtContenu = (liste: OptimizerList) => {
    const contenu = listContents.get(liste.id);
    return `${liste.name} - ${contenu ? o.contenus[contenu] : l.sansContenu}`;
  };
  const [open, setOpen] = useState(false);
  const [promptFor, setPromptFor] = useState<'create' | { renameId: string; name: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const ref = useRef<HTMLDivElement>(null);
  const actionRef = useRef<HTMLDivElement>(null);
  const dessousRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // L'action et ce qui est sous la liste partagent sa boîte mais ouvrent
    // leur propre flottant : un clic sur eux ferme la liste.
    const onDown = (e: MouseEvent) => {
      const cible = e.target as Node;
      if (ref.current && (!ref.current.contains(cible) || actionRef.current?.contains(cible) || dessousRef.current?.contains(cible))) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const active = lists.find((l) => l.id === activeListId) ?? null;
  const deleteTarget = confirmDeleteId ? lists.find((l) => l.id === confirmDeleteId) : null;

  return (
    <div ref={ref}>
      {/* Rangées : le titre, la liste, puis ce qui va dessous. L'action
          s'aligne sur la liste et, s'il y a quelque chose dessous, tient les
          deux rangées. */}
      <div className={`grid gap-x-2 ${action ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-1'}`}>
        <p className={`col-start-1 row-start-1 ${titreSection ? 'mb-1.5 text-[13.5px] font-bold text-ink' : 'label mb-1.5'}`}>{l.active}</p>
        <div className="col-start-1 row-start-2 min-w-0">
          <Bouton
            pleineLargeur fond="plein" trait="plein"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="[&>span]:w-full"
            libelle={<span className="flex items-center justify-between gap-2">
              <span className="truncate">{active ? nomEtContenu(active) : l.aucune}</span>
              <ChevronDown size={14} className={`flex-none text-ink-dim transition-transform ${open ? 'rotate-180' : ''}`} />
            </span>}
          />
        </div>
        {action && <div ref={actionRef} className={`col-start-2 row-start-2 flex ${sousLaListe ? 'row-span-2' : ''}`}>{action}</div>}
        {sousLaListe && <div ref={dessousRef} className="col-start-1 row-start-3 mt-2 min-w-0">{sousLaListe}</div>}

      {/* Le menu s'ouvre sous la rangée de la liste, sur toute la largeur,
          sans repousser ce qui suit : son ancre est une boîte de hauteur nulle
          posée au bas de cette rangée. */}
      {open && <div className="relative col-span-full row-start-2 h-0 self-end">
        <Flottant aria-label={l.menu} rembourrage="aucun" className="flex max-h-[320px] flex-col">
          {/* Seules les listes défilent : « Nouvelle liste… » reste au pied. */}
          <div className="min-h-0 flex-1 overflow-y-auto">
          {lists.length === 0 && (
            <p className="px-3 py-2 text-[12px] text-ink-dim">{l.aucuneCreer}</p>
          )}
          {lists.map((liste) => (
            <div
              key={liste.id}
              className={`flex items-center gap-2 px-3 py-2 hoverable:bg-accent-soft/60 ${liste.id === activeListId ? 'bg-accent-soft' : ''}`}
            >
              <ZoneCliquable imbrique
                onClick={() => {
                  onSelect(liste.id);
                  setOpen(false);
                }}
                className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
              >
                <span className="truncate text-[12.5px] font-medium text-ink">{nomEtContenu(liste)}</span>
                <span className="flex-none text-[10.5px] text-ink-dim">
                  {l.monstres(memberCounts[liste.id] ?? 0)}
                </span>
              </ZoneCliquable>
              <BoutonIcone
                libelle={l.editer} icone={<Pencil size={13} />}
                onClick={() => setPromptFor({ renameId: liste.id, name: liste.name })}
              />
              <BoutonIcone
                libelle={l.supprimer} icone={<Trash2 size={13} />} ton="danger"
                onClick={() => setConfirmDeleteId(liste.id)}
              />
            </div>
          ))}
          </div>
          <div className="flex-none border-t border-border-soft">
            <Bouton pleineLargeur fond="vide" ton="accent" icone={<Plus size={14} />} libelle={l.nouvelleMenu}
              onClick={() => setPromptFor('create')}
            />
          </div>
        </Flottant>
      </div>}
      </div>
      {/* Seulement pour une liste antérieure sans contenu : le contenu se
          règle dans « Éditer la liste », hors du flux, donc sans place à réserver. */}
      {active && !listContents.has(active.id) && <p className="mt-1 text-xs text-warn">
        {l.sansContenuAvis}
      </p>}

      {promptFor === 'create' && <OptimizerCreateListDialog
        listes={lists}
        onValider={(nom, contenu) => { onCreate(nom, contenu); setPromptFor(null); setOpen(false); }}
        onCancel={() => setPromptFor(null)} />}
      {promptFor && promptFor !== 'create' && (
        <OptimizerCreateListDialog
          listes={lists}
          edition={{ nom: promptFor.name, contenu: listContents.get(promptFor.renameId) }}
          onValider={(nom, contenu) => {
            onEdit(promptFor.renameId, nom, contenu);
            setPromptFor(null);
            setOpen(false);
          }}
          onCancel={() => setPromptFor(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          titre={l.supprimerTitre(deleteTarget.name)}
          message={l.supprimerMessage}
          libelleAction={textes.commun.supprimer}
          destructif
          onConfirm={() => {
            onDelete(deleteTarget.id);
            setConfirmDeleteId(null);
          }}
          onCancel={() => setConfirmDeleteId(null)}
        />
      )}
    </div>
  );
}
