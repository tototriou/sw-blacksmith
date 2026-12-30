// Tests de rendu — les textes qui parlent du NAVIGATEUR, dans l'app de bureau.
// Sur le site, rien ne change ; dans
// l'app (pont du préchargement simulé), chaque texte dit « application »,
// « machine », « système » ou « appareil ».

import HomePage from '../../src/pages/HomePage';
import { SettingsList } from '../../src/components/SettingsMenu';
import { KeepAccountDialog } from '../../src/ui/Dialogs';
import { setPersistence } from '../../src/hooks/usePersistence';
import { choixTheme } from '../../src/hooks/useTheme';
import { fr } from '../../src/i18n/fr';
import { ok, titre } from '../outils';
import { auTelephone, rendre, texteVisible } from './outils-rendu';

const rien = () => {};

function textes(): { accueil: string; reglages: string; question: string; theme: string } {
  return {
    accueil: texteVisible(rendre(<HomePage stats={{ rta: 0, defense: 0, offense: 0, recos: 0 }} onImport={rien} />)),
    reglages: texteVisible(rendre(<SettingsList onClearData={rien} onSauvegarderSession={rien} onKeepAccount={rien} accountExportedAt={null} />)),
    // La `Modale` passe par un portail : `auTelephone` le pose en place.
    question: texteVisible(auTelephone(() => rendre(<KeepAccountDialog onChoose={rien} onDismiss={rien} />))),
    theme: choixTheme(fr).find((c) => c.key === 'auto')!.hint,
  };
}

export function testRenduBureauTextes() {
  titre('rendu · textes du navigateur — sur le site, inchangés');
  const site = textes();
  ok(site.accueil.includes('tout est calculé dans ton navigateur'), 'accueil, promesse : « dans ton navigateur »');
  ok(site.reglages.includes('tout est perdu en fermant l’onglet') && site.reglages.includes('Tout reste dans ton navigateur'), 'Garder mes données : « l’onglet », « ton navigateur »');
  ok(site.question.includes('à ta prochaine visite') && site.question.includes("en fermant l'onglet"), 'question du premier import : « visite », « onglet »');
  ok(site.theme === 'Suit le thème de ton navigateur', 'thème Auto : « ton navigateur »');

  titre('rendu · textes du navigateur — dans l\'app de bureau');
  const pont = globalThis as { swblacksmithBureau?: unknown };
  pont.swblacksmithBureau = { bureau: true, plateforme: 'win32' };
  try {
    const app = textes();
    ok(app.accueil.includes('tout est calculé sur ta machine'), 'accueil, promesse : « sur ta machine »');
    ok(!app.accueil.includes('navigateur'), 'accueil : plus un mot de « navigateur »');
    ok(app.reglages.includes('tout est perdu en fermant l’application') && app.reglages.includes('Tout reste sur cette machine'), 'Garder mes données : « l’application », « cette machine »');
    ok(!/navigateur|onglet/.test(app.reglages), 'Réglages : ni « navigateur » ni « onglet »');
    ok(app.reglages.includes('Tout l’état de l’app dans un fichier, enregistré où tu veux'), 'Session : « enregistré où tu veux »');
    // Le bloc « Application » commence par sa ligne « Version ».
    const [dossier, supprimer, application] = ['Dossier SW Blacksmith', 'Tout supprimer', 'Version '].map((t) => app.reglages.indexOf(t));
    ok(
      dossier >= 0 && dossier < supprimer && supprimer < application,
      'Mes données : « Dossier SW Blacksmith », puis « Tout supprimer », en dernier avant le bloc « Application »'
    );
    ok(app.question.includes("à la prochaine ouverture de l'application") && app.question.includes("en fermant l'application"), 'question du premier import : « ouverture », « application »');
    ok(app.theme === 'Suit le thème de ton système', 'thème Auto : « ton système »');
    ok(app.question.includes('avec « Tout supprimer »') && !app.question.includes("changer d'avis"), 'question : « Tout supprimer », plus de réglage où changer d’avis');

    setPersistence(true);
    const garde = textes();
    ok(!garde.reglages.includes('Garder mes données'), 'conservation active : pas d’interrupteur au bureau');
    ok(garde.reglages.includes('Tout supprimer'), 'conservation active : « Tout supprimer » reste');
    delete pont.swblacksmithBureau;
    ok(textes().reglages.includes('Garder mes données'), 'sur le site, conservation active : l’interrupteur reste');
  } finally {
    setPersistence(false);
    delete pont.swblacksmithBureau;
  }
}
