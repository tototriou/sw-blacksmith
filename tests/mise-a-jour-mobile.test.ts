// La mise à jour de l'application Android (src/lib/miseAJourMobile.ts) : la
// version de la release comparée à celle de l'app, la release sans son APK
// écartée, puis les phases — recherche, disponible, téléchargement, prête,
// installateur, autorisation, APK vidé du cache, échec — sur un code natif
// simulé ; et ce que la notification en dit (MiseAJourBureau, `annonce`).
// Le plugin natif lui-même : tests/mobile.test.ts.

import { annonce } from '../src/components/MiseAJourBureau';
import { fr } from '../src/i18n/fr';
import type { EtatMiseAJour } from '../src/lib/bureau';
import { creerMiseAJourMobile, NOM_APK, plusRecente, versionProposee, type NatifMiseAJour } from '../src/lib/miseAJourMobile';
import { egal, ok, titre } from './outils';

const release = (tag: string, apk = true, extra: Record<string, unknown> = {}) => ({
  tag_name: tag,
  draft: false,
  prerelease: false,
  assets: [{ name: 'SW-Blacksmith-Setup.exe' }, ...(apk ? [{ name: NOM_APK }] : [])],
  ...extra,
});

const attendre = () => new Promise((r) => setTimeout(r, 0));

function natifSimule(issues: Array<'installation' | 'autorisation' | 'absent'>, echecTelechargement = false) {
  const appels: string[] = [];
  const natif: NatifMiseAJour = {
    telecharger: async () => {
      appels.push('telecharger');
      if (echecTelechargement) throw new Error('réseau');
    },
    installer: async () => {
      appels.push('installer');
      return issues.shift() ?? 'installation';
    },
  };
  return { natif, appels };
}

export default async function testMiseAJourMobile() {
  titre('Android — mise à jour : versions');
  egal([plusRecente('2.8.1', '2.8.0'), plusRecente('2.10.0', '2.9.3'), plusRecente('3.0.0', '2.99.99'), plusRecente('v2.8.0', '2.8.0'), plusRecente('2.7.9', '2.8.0'), plusRecente('x', '2.8.0'), plusRecente('2.9.0', 'test')],
    [true, true, true, false, false, false, false], 'plus récente : numérique, champ par champ ; égale, plus ancienne ou illisible : non');
  egal(versionProposee(release('v2.8.1')), '2.8.1', 'la release publiée, avec son APK : sa version, sans le « v »');
  egal(versionProposee(release('v2.8.1', false)), null, 'sans APK attaché (le job du tag tourne encore) : rien à proposer');
  egal([versionProposee(release('v2.8.1', true, { draft: true })), versionProposee(release('v2.8.1', true, { prerelease: true }))], [null, null], 'brouillon ou préversion : rien');
  egal([versionProposee(null), versionProposee({ tag_name: 3 }), versionProposee({ message: 'Not Found' })], [null, null, null], 'réponse illisible : rien');

  titre('Android — mise à jour : les phases');
  {
    const etats: EtatMiseAJour[] = [];
    const { natif, appels } = natifSimule(['autorisation', 'installation']);
    const m = creerMiseAJourMobile({ installee: '2.8.0', lire: async () => release('v2.8.1'), natif });
    m.suivre((e) => void etats.push(e));
    egal(etats[0], { phase: 'aucune', version: '' }, 'au suivi : l\'état courant');
    m.telecharger();
    m.installer();
    await attendre();
    egal(appels, [], 'rien ne se télécharge ni ne s\'installe sans version proposée');
    m.rechercher();
    await attendre();
    egal(etats.slice(1).map((e) => e.phase), ['recherche', 'disponible'], 'recherche, puis « disponible »');
    egal(etats[etats.length - 1].version, '2.8.1', 'la version proposée');
    egal(appels, [], '« disponible » ne télécharge rien : l\'utilisateur décide');

    m.telecharger();
    await attendre();
    await attendre();
    egal(etats.slice(3).map((e) => e.phase), ['telechargement', 'prete'], '« Mettre à jour » : téléchargement, puis prête');
    egal(appels, ['telecharger', 'installer'], 'l\'installateur s\'ouvre dès l\'APK téléchargé');
    m.installer();
    await attendre();
    egal(appels, ['telecharger', 'installer', 'installer'], 'autorisation donnée : « Installer » rouvre l\'installateur');
    egal(etats[etats.length - 1].phase, 'prete', 'la proposition reste tant que l\'installation n\'a pas eu lieu');
  }
  {
    const { natif, appels } = natifSimule(['absent', 'installation']);
    const m = creerMiseAJourMobile({ installee: '2.8.0', lire: async () => release('v2.9.0'), natif });
    m.rechercher();
    await attendre();
    m.telecharger();
    for (let i = 0; i < 6; i++) await attendre();
    egal(appels, ['telecharger', 'installer', 'telecharger', 'installer'], 'APK vidé du cache par Android : retéléchargé, puis installé');
  }
  {
    const etats: EtatMiseAJour[] = [];
    const { natif } = natifSimule([], true);
    const m = creerMiseAJourMobile({ installee: '2.8.0', lire: async () => release('v2.9.0'), natif });
    m.suivre((e) => void etats.push(e));
    m.rechercher();
    await attendre();
    m.telecharger();
    await attendre();
    await attendre();
    egal(etats[etats.length - 1], { phase: 'echec', version: '2.9.0' }, 'téléchargement impossible : « échec », la version gardée pour réessayer');
  }
  {
    const phases: string[] = [];
    const m = creerMiseAJourMobile({ installee: '2.8.0', lire: async () => { throw new Error('hors ligne'); }, natif: natifSimule([]).natif });
    m.suivre((e) => void phases.push(e.phase));
    m.rechercher();
    await attendre();
    egal(phases[phases.length - 1], 'injoignable', 'GitHub injoignable : rien à proposer');
    const m2 = creerMiseAJourMobile({ installee: '2.8.1', lire: async () => release('v2.8.1'), natif: natifSimule([]).natif });
    const p2: string[] = [];
    m2.suivre((e) => void p2.push(e.phase));
    m2.rechercher();
    await attendre();
    egal(p2[p2.length - 1], 'a-jour', 'même version : à jour');
  }

  titre('Android — mise à jour : la notification');
  const dispo = annonce({ phase: 'disponible', version: '2.8.1' }, fr, true);
  ok(dispo?.message === 'Nouvelle version 2.8.1 disponible' && dispo.libelleAction === 'Mettre à jour' && dispo.persistante === true, '« Nouvelle version disponible · Mettre à jour », jusqu\'à la réponse');
  const prete = annonce({ phase: 'prete', version: '2.8.1' }, fr, true);
  ok(prete?.libelleAction === 'Installer' && prete.persistante === true, 'Android : « Mise à jour prête · Installer », qui reste');
  egal(annonce({ phase: 'prete', version: '2.8.1' }, fr)?.libelleAction, 'Redémarrer', 'bureau : « Redémarrer », inchangé');
}
