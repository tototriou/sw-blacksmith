import { AlertTriangle } from 'lucide-react';
import Bouton from '../ui/Bouton';
import { Modale } from '../ui/Dialogs';
import { useTraduction } from '../hooks/useLangue';

// Avant de remplacer un travail que rien ne garde (application de bureau) :
// charger une session, ou quitter un compte que l'app ne sait pas nommer (repris
// d'une version qui n'enregistrait pas son identifiant). Partout ailleurs, le
// travail se range tout seul au changement de compte.
// Spec : docs/02-app/transverse/feat-travail-par-compte.md.
//
// ⚠️ **Le défaut ne perd rien** : « Sauvegarder et changer » est mis en avant
// et reçoit le focus ; « Changer sans sauvegarder », la seule action qui perd,
// porte le ton `danger`. Échap et le clic à côté annulent.
// ⚠️ Pas de croix : « Annuler » est la sortie (voir ConfirmDialog).
// `motif` 'session' : avant de CHARGER une session (« Charger… »), qui
// remplace elle aussi tout le travail — même geste, ses propres mots.
export default function ChangementCompteDialog({
  motif = 'compte',
  sauvegardeIndisponible,
  onSauvegarder,
  onChanger,
  onAnnuler,
}: {
  motif?: 'compte' | 'session';
  // Pourquoi « Sauvegarder et changer » est désactivé, ou `null`.
  sauvegardeIndisponible: string | null;
  onSauvegarder: () => void;
  onChanger: () => void;
  onAnnuler: () => void;
}) {
  const textes = useTraduction();
  const c = motif === 'session' ? { ...textes.changementCompte, ...textes.changementCompte.session } : textes.changementCompte;
  return (
    <Modale
      onClose={onAnnuler}
      labelledBy="changement-compte-titre"
      titre={c.titre}
      sousTitre={c.texte}
      icone={
        <span className="mt-0.5 flex-none rounded-lg bg-warn/15 p-2 text-warn">
          <AlertTriangle size={18} />
        </span>
      }
      actionsEmpilees
      actions={
        <>
          <Bouton onClick={onChanger} ton="danger" fond="vide" trait="plein" libelle={c.sansSauvegarder} />
          <Bouton onClick={onAnnuler} fond="vide" trait="plein" libelle={textes.commun.annuler} />
          <Bouton
            onClick={onSauvegarder}
            autoFocus
            ton="accent"
            fond="plein"
            libelle={c.sauvegarderEtChanger}
            disabled={sauvegardeIndisponible !== null}
            title={sauvegardeIndisponible ?? undefined}
          />
        </>
      }
    />
  );
}
