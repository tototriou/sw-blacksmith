// Le compte rendu de siège d'un membre, publié par le bot : ce que la page envoie,
// et les messages qu'il en fait. Pur, testé (tests/discord-service.test.ts).
// Docs : docs/02-app/siege/feat-recommandations/service-discord.md § « Compte rendu de siège ».
//
// ⚠️ Le message (décision de l'utilisateur) : pour chaque attaque, UNE IMAGE — les
// portraits des attaquants et des défenseurs —, la note en dessous, et un blanc
// avant la suivante. Seuls les composants de Discord (Components V2) posent une
// image AU-DESSUS de son texte : dans un embed, la description passe avant l'image.

// Le drapeau des Components V2 : le message n'est fait que de composants.
export const COMPOSANTS_V2 = 1 << 15;
// Les composants : texte, galerie d'images, séparateur.
const TEXTE = 10;
const GALERIE = 12;
const SEPARATEUR = 14;

// Les bornes de ce qu'on accepte de la page (celles de la saisie).
export const BORNES = { joueur: 40, siege: 120, synthese: 1500, note: 1000, attaques: 20 } as const;
// Les limites d'un message de Discord : fichiers, composants, caractères de texte
// au total. Dix attaques notées (trois composants chacune) tiennent en un message.
export const LIMITES_MESSAGE = { fichiers: 10, composants: 40, texte: 4000 } as const;

// Un portrait : le nom du fichier SWARFARM, seul accepté — le service va le
// chercher lui-même, la page ne poste aucune image de son choix. `null` : un
// monstre inconnu (journal de combat jamais ouvert).
export const FORME_PORTRAIT = /^unit_icon_\d{4}_\d+_\d+\.png$/;
export const URL_PORTRAITS = 'https://swarfarm.com/static/herders/images/monsters/';

export interface AttaqueRecue {
  attaque: (string | null)[];
  defense: (string | null)[];
  note: string;
}
export interface CompteRenduRecu {
  joueur: string;
  siege: string;
  synthese: string;
  attaques: AttaqueRecue[];
}

const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : null);
const portraits = (v: unknown) =>
  Array.isArray(v) && v.length === 3 && v.every((p) => p === null || (typeof p === 'string' && FORME_PORTRAIT.test(p))) ? (v as (string | null)[]) : null;

// Relu avec méfiance : une forme inattendue refuse tout, un texte trop long est coupé.
export function lireCompteRendu(brut: unknown): CompteRenduRecu | null {
  if (!brut || typeof brut !== 'object') return null;
  const b = brut as Record<string, unknown>;
  const joueur = texte(b.joueur, BORNES.joueur);
  const siege = texte(b.siege, BORNES.siege);
  const synthese = texte(b.synthese, BORNES.synthese);
  if (!joueur || siege === null || synthese === null || !Array.isArray(b.attaques) || b.attaques.length > BORNES.attaques) return null;
  const attaques: AttaqueRecue[] = [];
  for (const a of b.attaques) {
    if (!a || typeof a !== 'object') return null;
    const x = a as Record<string, unknown>;
    const attaque = portraits(x.attaque);
    const defense = portraits(x.defense);
    const note = texte(x.note, BORNES.note);
    if (!attaque || !defense || note === null) return null;
    attaques.push({ attaque, defense, note });
  }
  if (!synthese && attaques.length === 0) return null;
  return { joueur, siege, synthese, attaques };
}

// Un nom de joueur du jeu, dans une ligne en gras : sans mise en forme à lui.
const sansMiseEnForme = (s: string) => s.replace(/([\\*_~`|>#[\]()-])/g, '\\$1');

// La ligne d'en-tête : qui, quel siège, et qui a publié — par une mention, qui
// s'affiche sous son nom du serveur sans le notifier (`allowed_mentions` vide).
// ⚠️ Le message est celui du BOT : cette ligne dit quel membre l'a publié, pour
// la modération ; l'identifiant vient de la session, jamais du contenu reçu.
// Dans la langue du serveur : français, sinon anglais.
export function enTete(cr: CompteRenduRecu, membreId: string, langueServeur: string | undefined, partie: number, parties: number): string {
  const fr = (langueServeur ?? '').startsWith('fr');
  const suite = parties > 1 ? ` (${partie}/${parties})` : '';
  const qui = `<@${membreId}>`;
  const siege = cr.siege ? ` · ${sansMiseEnForme(cr.siege)}` : '';
  return fr
    ? `**Compte rendu de ${sansMiseEnForme(cr.joueur)}**${siege}${suite}\nPublié par ${qui}`
    : `**Siege report for ${sansMiseEnForme(cr.joueur)}**${siege}${suite}\nPosted by ${qui}`;
}

export const nomImage = (i: number) => `attaque-${i + 1}.png`;

type Composant = Record<string, unknown>;
export interface MessageCompteRendu {
  // Les attaques de ce message, par leur rang dans le compte rendu.
  attaques: number[];
  composants: Composant[];
}

// Les blocs du compte rendu, dans l'ordre : la synthèse, puis chaque attaque
// (son image, sa note). Puis le découpage en messages, chacun sous les limites
// de Discord, chacun avec son en-tête.
export function messagesCompteRendu(cr: CompteRenduRecu, membreId: string, langueServeur: string | undefined): MessageCompteRendu[] {
  const separateur: Composant = { type: SEPARATEUR, divider: false, spacing: 2 };
  interface Bloc { attaque: number | null; composants: Composant[]; texte: number; fichiers: number; poids: number }
  const blocs: Bloc[] = [];
  if (cr.synthese) blocs.push({ attaque: null, composants: [{ type: TEXTE, content: cr.synthese }, separateur], texte: cr.synthese.length, fichiers: 0, poids: 2 });
  cr.attaques.forEach((a, i) => {
    const composants: Composant[] = [{ type: GALERIE, items: [{ media: { url: `attachment://${nomImage(i)}` } }] }];
    if (a.note) composants.push({ type: TEXTE, content: a.note });
    composants.push(separateur);
    // Une image de galerie n'est pas un composant : la galerie compte pour un.
    blocs.push({ attaque: i, composants, texte: a.note.length, fichiers: 1, poids: composants.length });
  });

  // Une place réservée à l'en-tête : sa longueur la plus grande (« (12/12) »).
  const reserveTexte = enTete(cr, membreId, langueServeur, 99, 99).length;
  const paquets: Bloc[][] = [[]];
  const tient = (p: Bloc[], b: Bloc) =>
    p.reduce((n, x) => n + x.fichiers, 0) + b.fichiers <= LIMITES_MESSAGE.fichiers &&
    1 + p.reduce((n, x) => n + x.poids, 0) + b.poids <= LIMITES_MESSAGE.composants &&
    reserveTexte + p.reduce((n, x) => n + x.texte, 0) + b.texte <= LIMITES_MESSAGE.texte;
  for (const b of blocs) {
    const p = paquets[paquets.length - 1];
    if (p.length && !tient(p, b)) paquets.push([b]);
    else p.push(b);
  }
  return paquets.map((p, k) => {
    const composants = [{ type: TEXTE, content: enTete(cr, membreId, langueServeur, k + 1, paquets.length) }, ...p.flatMap((b) => b.composants)];
    // Pas de séparateur en bout de message : le blanc sépare deux attaques, pas la fin.
    if (composants[composants.length - 1]?.type === SEPARATEUR) composants.pop();
    return { attaques: p.flatMap((b) => (b.attaque === null ? [] : [b.attaque])), composants };
  });
}
