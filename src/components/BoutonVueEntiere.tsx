// « Revenir à la vue entière » d'un graphe zoomable (src/hooks/useZoomGraphe.ts).
// ⚠️ Toujours affiché, DÉSACTIVÉ quand la vue montre déjà tout : il ne paraît
// ni ne disparaît au premier cran de molette, rien ne bouge autour de lui.

import { ZoomOut } from 'lucide-react';
import { BoutonIcone } from '../ui';
import { useTraduction } from '../hooks/useLangue';
import type { EtatVue } from '../hooks/useZoomGraphe';

export default function BoutonVueEntiere({ etat }: { etat: EtatVue }) {
  const t = useTraduction().controles;
  return (
    <BoutonIcone
      onClick={etat.reinitialiser}
      disabled={!etat.zoome}
      libelle={t.vueEntiere}
      icone={<ZoomOut size={14} />}
      cadre
      forme="pilule"
      zoneEtendue
    />
  );
}
