// La barre d'onglets s'efface pendant la saisie : `clavierDeploye` décide, à
// partir des deux fenêtres, si le clavier virtuel est déployé
// (docs/02-app/transverse/feat-navigation/barre-onglets.md).
//
// ⚠️ Défaut corrigé : la hauteur seule lisait un clavier dès que la page
// débordait en largeur. Le speed tuning, élargi à 456 px par une card de
// 440 px, perdait sa barre d'onglets sur un téléphone de 360 px.

import { clavierDeploye } from '../src/hooks/useClavierOuvert';
import { ok, titre } from './outils';

export function testClavierOuvert() {
  titre('Barre d’onglets — le clavier virtuel, lu sur les deux fenêtres');
  const telephone = { hauteurVisuelle: 780, largeurVisuelle: 360, hauteurPage: 780, largeurPage: 360 };
  ok(!clavierDeploye(telephone), 'page au repos : pas de clavier');
  ok(clavierDeploye({ ...telephone, hauteurVisuelle: 480 }), 'la fenêtre visuelle perd de la hauteur seule : clavier');
  ok(!clavierDeploye({ ...telephone, hauteurVisuelle: 724 }), 'la barre d’adresse qui se replie (7 %) : pas de clavier');
  // Ce que Chromium annonce pour un contenu de 456 px sur un écran de 360 px.
  const elargie = { hauteurVisuelle: 780, largeurVisuelle: 360, hauteurPage: 988, largeurPage: 456 };
  ok(!clavierDeploye(elargie), 'page plus large que l’écran : les deux dimensions grandissent, pas de clavier');
  ok(clavierDeploye({ ...elargie, hauteurVisuelle: 480 }), 'page plus large que l’écran ET clavier : clavier');
  ok(!clavierDeploye({ ...telephone, hauteurVisuelle: 390, largeurVisuelle: 180 }), 'zoom ×2 : les deux dimensions rétrécissent, pas de clavier');
  ok(!clavierDeploye({ ...telephone, hauteurPage: 0 }), 'mesure nulle : fermé, la barre reste');
}
