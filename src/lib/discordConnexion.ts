// La connexion d'une application (bureau, Android) au service Discord, ce qui
// se décide sans plateforme : l'adresse de la connexion et de l'invitation, le
// code collé, les routes qu'une page peut faire appeler avec la session et la
// borne de leur corps. Le bureau (bureau/discordPur.ts, qui les réexporte) et
// l'application Android (src/lib/discordMobile.ts) les partagent. Spec :
// docs/02-app/bureau/README.md § « Discord », docs/02-app/mobile/.
//
// ⚠️ Aucun import de Node ici : ce module part aussi dans la page.

export const SERVICE_PAR_DEFAUT = 'https://sw-blacksmith.vercel.app';
export const ENTETE_SESSION = 'x-session-discord'; // api/_source/service/session.ts

export const adresseConnexion = (service: string, defi: string) => `${service}/api/discord/login?bureau=${encodeURIComponent(defi)}`;
// L'invitation du bot sur un serveur, ouverte dans le navigateur du système.
export const adresseInvitation = (service: string) => `${service}/api/discord/invitation`;

// Le code collé par l'utilisateur : les blancs (retour à la ligne d'un
// copier-coller) retirés ; base64url seulement, d'une longueur plausible.
export function codeColle(texte: unknown): string | null {
  if (typeof texte !== 'string') return null;
  const code = texte.replace(/\s+/g, '');
  return /^[A-Za-z0-9_-]{40,4000}$/.test(code) ? code : null;
}

// ⚠️ **Les seules routes que la page peut faire appeler**, avec leur
// méthode : jamais une adresse quelconque, qui ferait du processus principal
// un relais vers n'importe où, la session du membre en tête.
export function routeAutorisee(chemin: unknown, methode: unknown): string | null {
  if (typeof chemin !== 'string') return null;
  if (
    methode === 'GET' &&
    (chemin === 'session' || chemin === 'sources' || chemin === 'tout' || chemin === 'salons-ecriture' || chemin === 'sieges' ||
      /^tout\?connus=\d{1,25}(,\d{1,25}){0,199}$/.test(chemin) || /^salon\?id=\d{1,25}$/.test(chemin) || /^siege\?salon=\d{1,25}&message=\d{1,25}$/.test(chemin))
  )
    return chemin;
  if (methode === 'POST' && (chemin === 'publier' || chemin === 'compte-rendu' || chemin === 'publier-siege' || chemin === 'deconnexion')) return chemin;
  return null;
}

// La borne du corps d'un compte rendu de siège : celle du service
// (`TAILLE_MAX_COMPTE_RENDU` de api/_source/service/routeur.ts), recopiée.
export const CORPS_COMPTE_RENDU_MAX = 128 * 1024;
// Celle d'un siège publié : `TAILLE_MAX_SIEGE * 1.2` du routeur
// (src/lib/siegePublie.ts), recopiée — le fichier, porté dans le corps JSON.
export const CORPS_SIEGE_MAX = 3.5 * 1024 * 1024 * 1.2;
const BORNE_CORPS: Record<string, number> = { publier: 0, 'compte-rendu': CORPS_COMPTE_RENDU_MAX, 'publier-siege': CORPS_SIEGE_MAX };

// La borne du corps d'une publication, en caractères : celle du service
// (`TAILLE_MAX * 2` dans api/_source/service/routeur.ts, `TAILLE_MAX` de
// recoSalon.ts), que tests/bureau-discord.test.ts compare. Recopiée et non
// importée : recoSalon.ts tirerait le validateur des recommandations dans le
// processus principal. ⚠️ Une borne plus basse que celle du service refuse ici
// une recommandation que le site publie.
export const CORPS_PUBLICATION_MAX = 2 * 3.5 * 1024 * 1024;

const borne = (chemin: string) => (chemin === 'publier' ? CORPS_PUBLICATION_MAX : BORNE_CORPS[chemin]);

// Le corps d'une publication ou d'un compte rendu : du texte, borné comme par
// le service. Les autres routes n'en ont pas.
export function corpsAutorise(chemin: string, corps: unknown): string | undefined | null {
  if (!(chemin in BORNE_CORPS)) return corps === undefined || corps === null ? undefined : null;
  return typeof corps === 'string' && corps.length <= borne(chemin) ? corps : null;
}

// Un corps refusé pour sa seule taille : la page le dit comme telle (413, comme
// le service), pas comme une recommandation sans deck (400).
export function corpsTropGros(chemin: string, corps: unknown): boolean {
  return chemin in BORNE_CORPS && typeof corps === 'string' && corps.length > borne(chemin);
}

// Une réponse du service, `null` : il n'a pas répondu. `renouvelee` : la
// session qu'il rend quand il l'a renouvelée (`ENTETE_SESSION`).
export interface ReponseService { statut: number; corps: string; renouvelee: string | null }

// Les appels d'une application avec sa session, et ce que chaque réponse en
// fait : renouvelée, gardée ou oubliée. Le bureau et Android ne diffèrent que
// par le réseau (`envoyer`) et par l'endroit où ils la gardent.
//
// ⚠️ Discord n'accepte un jeton de renouvellement qu'une fois : de deux appels
// partis ensemble, l'un peut renouveler la session et l'autre recevoir 401. Un
// 401 attend donc les appels partis avec la même session avant de l'oublier ;
// si l'un d'eux l'a renouvelée, l'appel repart une fois avec la nouvelle.
export function creerAppelsSession(lire: () => string | null, changer: (session: string | null) => void) {
  const enRoute = new Map<string, Set<Promise<unknown>>>();

  async function envoyerAvec(session: string, envoyer: (session: string) => Promise<ReponseService | null>) {
    const appel = envoyer(session).then((r) => {
      // Seulement si c'est encore la session envoyée : une déconnexion ou une
      // autre connexion a pu la remplacer pendant l'appel.
      if (r && r.statut !== 401 && r.renouvelee && lire() === session) changer(r.renouvelee);
      return r;
    });
    const memes = enRoute.get(session) ?? new Set();
    enRoute.set(session, memes.add(appel));
    try {
      return await appel;
    } finally {
      memes.delete(appel);
      if (memes.size === 0) enRoute.delete(session);
    }
  }

  return async (route: string, envoyer: (session: string) => Promise<ReponseService | null>): Promise<{ statut: number; corps: string }> => {
    const nonConnecte = { statut: 401, corps: '{"connecte":false}' };
    for (let essai = 0; ; essai++) {
      const session = lire();
      if (!session) return nonConnecte;
      if (route === 'deconnexion') {
        // Oubliée d'abord : même sans réseau, l'utilisateur est déconnecté ici.
        changer(null);
        const r = await envoyer(session);
        return r ? { statut: r.statut, corps: r.corps } : { statut: 0, corps: '' };
      }
      const r = await envoyerAvec(session, envoyer);
      if (!r) return { statut: 0, corps: '' };
      if (r.statut !== 401) return { statut: r.statut, corps: r.corps };
      await Promise.allSettled([...(enRoute.get(session) ?? [])]);
      if (essai === 0 && lire() !== null && lire() !== session) continue;
      if (lire() === session) changer(null);
      return { statut: r.statut, corps: r.corps };
    }
  };
}
