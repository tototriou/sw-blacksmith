// ⚠️ EN PREMIER : renomme les clés de stockage de l'ancien nom (SW Forge)
// avant que le moindre module de l'app ne les lise (voir le module).
import './lib/migrationStockage';
import React from 'react';
import ReactDOM from 'react-dom/client';
import './polices.css';
import './index.css';
import { surveillerDebordement } from './lib/detecteurDebordement';
import { habillerBureau, sessionBureau } from './lib/bureau';
import { habillerMobile, installerPontMobile } from './lib/mobile';
import { pageDeLAdresse } from './pages/adresses';
import { chargerLeResteAuRepos, PAGES } from './pages/chargeurs';

// ⚠️ En DÉVELOPPEMENT seulement (le module s'arrête de lui-même en production).
// `overflow-x: hidden` masque les débordements ; ce détecteur les NOMME, sinon
// on cherche à la main un coupable qui se manifeste sur une autre page que la
// sienne.
surveillerDebordement();

// ⚠️ **Une session chargée s'applique AVANT l'import de l'app** (application
// de bureau, « Charger… » ou un changement de compte : voir src/lib/chargementSession.ts). Des réglages
// se lisent au chargement de leur module (thème, langue, mesure…) : l'app
// n'est donc importée qu'ensuite. Les imports ci-dessus n'en entraînent
// aucun : `prechargerApp` (vite.config.ts) le vérifie à chaque build, et fait
// télécharger l'app pendant ce temps, sans l'exécuter. Sur le site, `sessionBureau()` est nul : l'app s'importe aussitôt.
async function demarrer() {
  // Dans l'application Android seulement : le pont vers le code natif
  // (src/lib/mobile.ts), avant l'import de l'app, qui lit `estMobile()` au
  // chargement de ses modules. Sur le site, ne fait rien.
  await installerPontMobile();

  const aCharger = await sessionBureau()?.aCharger().catch(() => null);
  if (aCharger) {
    // Importés ici seulement : ils entraînent l'essentiel du calcul de
    // l'Optimizer, que le premier fichier du site n'a pas à porter.
    const [{ lireSession }, { appliquerSession, appliquerTravailDuCompte }] = await Promise.all([import('./lib/session'), import('./lib/chargementSession')]);
    const lecture = aCharger.texte === null ? null : lireSession(aCharger.texte);
    if (aCharger.motif === 'session') {
      if (lecture?.ok) await appliquerSession(lecture.session, aCharger.nom, lecture.avertissements);
    } else {
      // ⚠️ Même sans travail lisible : la page porte encore celui de l'autre compte.
      await appliquerTravailDuCompte(lecture?.ok ? lecture.session : null, aCharger.nom, aCharger.importe,
        !lecture ? [] : lecture.ok ? lecture.avertissements : ['travailIllisible'], aCharger.communs);
    }
  }

  // Dans l'application de bureau seulement : barre de la fenêtre et couleurs
  // du thème (src/lib/bureau.ts) — après la session, qui peut en changer le
  // thème. Sur le site, ne fait rien.
  habillerBureau();
  // De même dans l'application Android : les barres du système.
  habillerMobile();

  // La page de l'adresse et la langue affichée sont demandées EN MÊME TEMPS que
  // l'app : demandées par elle, elles n'arriveraient qu'un aller-retour plus
  // tard. Après la session, qui peut changer la langue ; l'autre langue n'est
  // pas téléchargée. Un échec de la page se dit à sa place dans l'app
  // (src/components/composantALaDemande.tsx).
  const page = PAGES[pageDeLAdresse(window.location.hash)].charger().catch(() => {});
  const textes = import('./hooks/useLangue').then((m) => m.preparerLangue());
  const { default: App } = await import('./App');
  await Promise.all([page, textes]);
  // En développement seulement : le cadre « DEV », et le titre de la fenêtre (la
  // barre des tâches) qui le dit aussi. Le build retire tout le bloc.
  let marqueur: React.ReactNode = null;
  if (import.meta.env.DEV) {
    const { default: MarqueurDev } = await import('./components/MarqueurDev');
    marqueur = <MarqueurDev />;
    document.title = `[DEV] ${document.title}`;
  }
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
      {marqueur}
    </React.StrictMode>
  );
  chargerLeResteAuRepos();
}
void demarrer();
