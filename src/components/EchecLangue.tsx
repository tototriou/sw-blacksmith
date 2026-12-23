import { ignorerEchecLangue, reessayerLangue, useEchecLangue, useTraduction } from '../hooks/useLangue';
import { NOM_LANGUE } from '../i18n';
import { Bouton } from '../ui';
import { Modale } from '../ui/Dialogs';

// Une langue choisie dont les textes ne sont pas arrivés : l'app reste dans la
// précédente, et le dit — dans celle-ci, la seule qu'elle ait.
export default function EchecLangue() {
  const langue = useEchecLangue();
  const t = useTraduction().chargementLangue;
  if (langue === null) return null;
  return (
    <Modale
      onClose={ignorerEchecLangue}
      labelledBy="echec-langue"
      titre={t.titre}
      croix
      actions={<Bouton ton="accent" fond="plein" libelle={t.reessayer} onClick={reessayerLangue} />}
    >
      <p className="text-sm text-ink-dim">{t.texte(NOM_LANGUE[langue])}</p>
    </Modale>
  );
}
