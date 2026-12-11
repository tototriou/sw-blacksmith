// Tests de rendu — dans l'application Android (pont simulé), les textes qui
// parlent du NAVIGATEUR disent « application », « système » ou « appareil »,
// jamais « machine » ni « ordinateur » ; et la connexion à Discord, que l'app
// ne porte pas encore, ne quitte pas la page. Le site et le bureau :
// tests/rendu/bureau-textes.test.tsx.

import HomePage from '../../src/pages/HomePage';
import { SettingsList } from '../../src/components/SettingsMenu';
import { KeepAccountDialog } from '../../src/ui/Dialogs';
import { choixTheme } from '../../src/hooks/useTheme';
import { useDiscord, type UseDiscord } from '../../src/hooks/useDiscord';
import { setDiscordActif, useReglagesDiscord } from '../../src/hooks/useReglagesDiscord';
import { en } from '../../src/i18n/en';
import { fr } from '../../src/i18n/fr';
import type { PontMobile } from '../../src/lib/mobile';
import { faussLocalStorage, ok, titre } from '../outils';
import { auTelephone, rendre, texteVisible } from './outils-rendu';

const rien = () => {};
const PONT: PontMobile = {
  mobile: true,
  fichiers: { enregistrer: async () => 'annule' },
  barres: { style: async () => {} },
};

// Le hook, rendu une fois : ce qu'il rend, et l'interrupteur « Discord activé ».
function sondeDiscord(): { discord: UseDiscord; actif: () => boolean } {
  let discord: UseDiscord | null = null;
  const recos = { synchroniserDiscord: () => ({ ajoutees: 0, misesAJour: 0, conflits: 0, retirees: 0, detachees: 0 }), apresPublicationDiscord: rien, apresConflitDiscord: rien };
  function Sonde() {
    discord = useDiscord(recos as unknown as Parameters<typeof useDiscord>[0], async () => new Response(null, { status: 503 }));
    return null;
  }
  rendre(<Sonde />);
  const actif = () => {
    let valeur = false;
    function Lecture() {
      valeur = useReglagesDiscord().actif;
      return null;
    }
    rendre(<Lecture />);
    return valeur;
  };
  return { discord: discord!, actif };
}

export function testRenduMobileTextes() {
  titre('rendu · textes du navigateur — dans l\'app Android');
  const pont = globalThis as { swblacksmithMobile?: PontMobile };
  pont.swblacksmithMobile = PONT;
  try {
    const accueil = texteVisible(auTelephone(() => rendre(<HomePage stats={{ rta: 0, defense: 0, offense: 0, recos: 0 }} onImport={rien} />)));
    const reglages = texteVisible(auTelephone(() => rendre(<SettingsList onClearData={rien} onKeepAccount={rien} accountExportedAt={null} />)));
    const question = texteVisible(auTelephone(() => rendre(<KeepAccountDialog onChoose={rien} onDismiss={rien} />)));
    ok(accueil.includes('tout est calculé sur ton appareil'), 'accueil, promesse : « sur ton appareil »');
    ok(reglages.includes('tout est perdu en fermant l’application') && reglages.includes('Tout reste sur cet appareil.'), 'Garder mes données : « l’application », « cet appareil »');
    ok(question.includes("à la prochaine ouverture de l'application") && question.includes("en fermant l'application"), 'question du premier import : « ouverture », « application »');
    // `texteVisible` remplace chaque balise par une espace : le gras en laisse une avant le point.
    ok(question.includes("Tout reste sur cet appareil . Rien n'est envoyé nulle part"), 'question du premier import : « Tout reste sur cet appareil »');
    ok(choixTheme(fr).find((c) => c.key === 'auto')!.hint === 'Suit le thème de ton système', 'thème Auto : « ton système »');
    for (const [nom, texte] of [['accueil', accueil], ['Réglages', reglages], ['question', question]] as const)
      ok(!/navigateur|onglet|machine|ordinateur/.test(texte), `${nom} : ni « navigateur », ni « onglet », ni « machine », ni « ordinateur »`);
    ok(!reglages.includes('Dossier SW Blacksmith') && !reglages.includes('Version '), 'Réglages : ni dossier des sessions ni bloc « Application », propres au bureau');

    titre('rendu · connexion à Discord — pas encore dans l\'app Android');
    faussLocalStorage();
    setDiscordActif(false);
    const { discord, actif } = sondeDiscord();
    discord.connecter();
    discord.connecter('statistiques');
    ok(!actif(), '« Se connecter à Discord » n\'active pas Discord et ne quitte pas la page');
    ok(fr.recosDiscord.notif.mobileAVenir.includes('application Android') && en.recosDiscord.notif.mobileAVenir.includes('Android app'), 'le message qui le dit existe dans les deux langues');
  } finally {
    delete pont.swblacksmithMobile;
  }
}
