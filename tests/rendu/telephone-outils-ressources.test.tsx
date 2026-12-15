// Tests de rendu AU TÉLÉPHONE — Speed tuning, Ressources (Bestiaire,
// Mécaniques, Nouveautés), Paramètres, Bientôt. Principe dans
// tests/rendu/outils-rendu.tsx ; rendu téléphone par `auTelephone`. Un
// changement de style doit les laisser verts sans qu'une assertion change.

import { Trophy } from 'lucide-react';
import SpeedTuningSection from '../../src/components/outils/SpeedTuningSection';
import BestiaryPage from '../../src/pages/BestiaryPage';
import MechanicsPage from '../../src/pages/MechanicsPage';
import ReleasesPage from '../../src/pages/ReleasesPage';
import SettingsPage from '../../src/pages/SettingsPage';
import ComingSoon from '../../src/pages/ComingSoon';
import type { Monster } from '../../src/types';
import { egal, faussLocalStorage, monstersJson, ok, titre } from '../outils';
import { auTelephone, boutons, rendre, texteVisible, valeurs } from './outils-rendu';

const MONSTRES = monstersJson() as Monster[];
const rien = () => {};

const dialogues = (html: string) => (html.match(/role="dialog"/g) ?? []).length;

export function testRenduTelephoneOutilsRessources() {
  titre('rendu téléphone · Speed tuning, Ressources, Paramètres, Bientôt');
  const speed = auTelephone(() => {
    faussLocalStorage({});
    return rendre(<SpeedTuningSection allMonsters={MONSTRES} siegeDefenseTeams={[]} siegeOffenseTeams={[]} />);
  });
  const ts = texteVisible(speed);
  ok(ts.startsWith('Speed tuning À chaque tick, la barre d\'action monte de vitesse × taille du tick'), 'Speed tuning : titre et règle');
  ok(ts.includes('Contenu Siège · Arène Raid RTA'), 'Speed tuning : le choix du contenu, au téléphone aussi');
  ok(ts.includes('repère de speed tune 3 477 4 358 5 286 6 239'), 'Speed tuning : le repère des ticks');
  ok(valeurs(speed, 'aria-label').includes('Lead de vitesse — Ton équipe') && valeurs(speed, 'aria-label').includes('Lead de vitesse — En face'), 'Speed tuning : les deux camps et leur lead');
  ok(ts.endsWith('Ajoute au moins un monstre pour visualiser le remplissage des barres et l\'ordre de tour.'), 'Speed tuning : ce qu\'il faut faire');

  const best = auTelephone(() => {
    faussLocalStorage({});
    return rendre(<BestiaryPage monsters={MONSTRES} loadState="live" menuOuvert onFermerMenu={rien} />);
  });
  const tb = texteVisible(best);
  egal(dialogues(best), 1, 'Bestiaire : un panneau « Options »');
  ok(valeurs(best, 'aria-label').includes('Filtrer le bestiaire'), 'Bestiaire : le panneau « Filtrer le bestiaire »');
  ok(tb.includes('Filtrer le bestiaire Élément Feu Eau Vent Lumière Ténèbres Autre Étoiles 1★ 2★ 3★ 4★ 5★ 6★ Tri interne Étoiles ↓ puis nom'), 'Bestiaire : ses filtres et le tri');
  ok(tb.includes('Paramètres avancés'), 'Bestiaire : les paramètres avancés, formes comprises, au téléphone aussi');
  ok(valeurs(best, 'placeholder').includes('Rechercher un monstre par nom…'), 'Bestiaire : la recherche sur la page');
  ok(/Feu \d+ monstres/.test(tb), 'Bestiaire : la grille par élément');

  const meca = texteVisible(auTelephone(() => rendre(<MechanicsPage />)));
  ok(meca.includes('Sommaire Vitesse de combat Barre d’action & ordre de tour'), 'Mécaniques : le sommaire');
  const nouv = texteVisible(auTelephone(() => rendre(<ReleasesPage />)));
  ok(nouv.startsWith('Nouveautés Ce qui a changé à chaque version de SW Blacksmith.') && nouv.includes('Voir les releases sur GitHub'), 'Nouveautés : titre, introduction, lien');

  // Au doigt, une section s'ouvre en plein écran : « Général » puis « Données ».
  const parametres = (section: 'general' | 'donnees') => auTelephone(() => {
    faussLocalStorage({});
    return rendre(<SettingsPage onClearData={rien} onKeepAccount={rien} onImport={rien} accountExportedAt={null} accountName="Tototriou" section={section} />);
  });
  const param = parametres('general');
  const donnees = parametres('donnees');
  const tp = texteVisible(param);
  const td = texteVisible(donnees);
  ok(td.includes('Compte chargé Tototriou Importer un JSON'), 'Paramètres, Données : le compte et l\'import');
  ok(
    tp.includes('Langue Auto Français English') && tp.indexOf('Langue') < tp.indexOf('Thème Auto Clair Sombre'),
    'Paramètres, Général : la langue en premier, puis les réglages'
  );
  ok(
    td.includes('Mes données Garder mes données') && td.endsWith('Mes données Tout supprimer'),
    'Paramètres, Données : la conservation, jusqu\'à « Tout supprimer »'
  );
  ok(
    tp.includes('Thème clair Cendre Atelier') && tp.indexOf('Thème Auto Clair Sombre') < tp.indexOf('Thème clair Cendre Atelier'),
    'Paramètres : le thème clair (Cendre · Atelier), sous le thème'
  );
  ok(
    tp.includes('Builds les plus rapides Choisir… 9 combinaisons · 5 builds par combinaison, au Résumé des runes.'),
    'Paramètres : le réglage des builds les plus rapides, et son résumé'
  );
  // Les dix-huit boutons de la page, répartis entre ses deux sections.
  egal(boutons(param).length, 15, 'Paramètres, Général : les quinze boutons (dont Auto · Français · English de la langue, Cendre · Atelier du thème clair, Cartes · Tableau des résultats de l’Optimizer)');
  egal(boutons(donnees).length, 3, 'Paramètres, Données : les trois boutons (dont « Importer un JSON » et « Tout supprimer »)');

  egal(texteVisible(auTelephone(() => rendre(<ComingSoon title="Arène" icon={Trophy} />))), 'Bientôt disponible Cet outil est en cours de construction.', 'Bientôt : le message');
}
