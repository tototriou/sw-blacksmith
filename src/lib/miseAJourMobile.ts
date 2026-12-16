// La mise à jour proposée par l'application Android (docs/02-app/mobile/,
// « La mise à jour ») : au lancement, la dernière release GitHub est lue et
// comparée à la version de l'app ; plus récente et pourvue de son APK, elle
// est dite par la notification du bureau (`EtatMiseAJour`, MiseAJourBureau).
//
// ⚠️ **L'utilisateur décide** : rien ne se télécharge sans « Mettre à jour ».
// L'app télécharge alors l'APK et ouvre l'installateur d'Android, qui demande
// confirmation (la première fois, Android fait d'abord autoriser l'app à
// installer). L'APK s'installe par-dessus : même clé, données gardées.
// ⚠️ **Une lecture publique, rien d'envoyé** : la requête ne porte ni compte
// ni identifiant, comme celle de l'app de bureau.

import type { EtatMiseAJour } from './bureau';

// Le dépôt sous son nom actuel : l'ancien (`sw-forge`, DEPOT de bureau.ts)
// redirige, et une redirection d'API ne passe pas toujours dans la WebView.
export const RELEASE_RECENTE = 'https://api.github.com/repos/tototriou/sw-blacksmith/releases/latest';
// Le nom de l'APK attaché à la release (job `android` de bureau.yml).
export const NOM_APK = 'SW-Blacksmith.apk';

// `2.10.0` après `2.9.3` ; un suffixe (`-beta`) ou un « v » sont ignorés.
// `null` : illisible.
export function partiesVersion(v: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function plusRecente(candidate: string, installee: string): boolean {
  const a = partiesVersion(candidate);
  const b = partiesVersion(installee);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

// La réponse de GitHub, relue avec méfiance : la version de la release, si
// elle est publiée ET porte déjà son APK (le job du tag l'attache quelques
// minutes après la publication) ; `null` sinon.
export function versionProposee(brut: unknown): string | null {
  const r = brut as { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown } | null;
  if (!r || typeof r.tag_name !== 'string' || r.draft === true || r.prerelease === true) return null;
  const assets = Array.isArray(r.assets) ? r.assets : [];
  if (!assets.some((a) => (a as { name?: unknown } | null)?.name === NOM_APK)) return null;
  const parties = partiesVersion(r.tag_name);
  return parties ? parties.join('.') : null;
}

export interface MiseAJourMobile {
  suivre: (rappel: (etat: EtatMiseAJour) => void) => () => void;
  rechercher: () => void;
  // « Mettre à jour » : l'APK téléchargé par l'app, puis l'installateur.
  telecharger: () => void;
  // « Installer » : l'installateur d'Android, sur l'APK déjà téléchargé.
  installer: () => void;
}

// Ce que le code natif sait faire (MiseAJourPlugin.java, par src/lib/pontMobile.ts).
export interface NatifMiseAJour {
  // Rejette si le téléchargement échoue.
  telecharger: () => Promise<void>;
  // `autorisation` : Android demande d'abord d'autoriser l'app à installer
  // (réglage ouvert) ; `absent` : l'APK n'est plus dans le cache.
  installer: () => Promise<'installation' | 'autorisation' | 'absent'>;
}

export function creerMiseAJourMobile(options: {
  installee: string;
  lire: () => Promise<unknown>;
  natif: NatifMiseAJour;
}): MiseAJourMobile {
  let etat: EtatMiseAJour = { phase: 'aucune', version: '' };
  const rappels = new Set<(e: EtatMiseAJour) => void>();
  const changer = (e: EtatMiseAJour) => {
    etat = e;
    for (const r of rappels) r(e);
  };

  async function rechercher() {
    if (etat.phase === 'recherche' || etat.phase === 'telechargement') return;
    changer({ phase: 'recherche', version: '' });
    let brut: unknown;
    try {
      brut = await options.lire();
    } catch {
      changer({ phase: 'injoignable', version: '' });
      return;
    }
    const version = versionProposee(brut);
    changer(version && plusRecente(version, options.installee) ? { phase: 'disponible', version } : { phase: 'a-jour', version: '' });
  }

  async function installer() {
    const version = etat.version;
    let issue: Awaited<ReturnType<NatifMiseAJour['installer']>>;
    try {
      issue = await options.natif.installer();
    } catch {
      changer({ phase: 'echec', version });
      return;
    }
    // Vidé du cache entre-temps : retéléchargé. Sinon la proposition reste
    // (installation confirmée ou refusée hors de l'app, autorisation à donner).
    if (issue === 'absent') await telecharger();
  }

  async function telecharger() {
    if (etat.phase !== 'disponible' && etat.phase !== 'echec' && etat.phase !== 'prete') return;
    const version = etat.version;
    changer({ phase: 'telechargement', version });
    try {
      await options.natif.telecharger();
    } catch {
      changer({ phase: 'echec', version });
      return;
    }
    changer({ phase: 'prete', version });
    await installer();
  }

  return {
    suivre(rappel) {
      rappels.add(rappel);
      rappel(etat);
      return () => void rappels.delete(rappel);
    },
    rechercher: () => void rechercher(),
    telecharger: () => void telecharger(),
    installer: () => {
      if (etat.phase === 'prete') void installer();
    },
  };
}
