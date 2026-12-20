// Le compte rendu de siège d'un membre, publié par le bot : ce que la page envoie,
// et les messages qu'il en fait. Pur, testé (tests/discord-compte-rendu.test.ts).
// Docs : docs/02-app/siege/feat-recommandations/service-discord.md § « Compte rendu de siège ».
//
// ⚠️ La mise en page de `/speedtune` (décision de l'utilisateur) : un ENCADRÉ (embed)
// avec titre, liseré de couleur et icône de l'app ; les monstres en petites icônes
// DANS le texte — les émojis de l'application (speedtune/emojis.ts) —, jamais en
// grandes images. Une attaque par champ : son résultat, les trois attaquants contre
// les trois défenseurs, puis la note dessous.

export const URL_ICONE_APP = 'https://sw-blacksmith.vercel.app/favicon.png?v=2';
const COULEUR = 0x5865f2;

// Les bornes de ce qu'on accepte de la page (celles de la saisie).
export const BORNES = { joueur: 40, siege: 120, synthese: 1500, note: 1000, attaques: 20 } as const;
// Les limites de Discord : un encadré porte 25 champs, 6 000 caractères au total, une
// valeur de champ 1 024 ; un message, 6 000 caractères pour tous ses encadrés. Un seul
// encadré par message, une marge sous la limite.
export const LIMITES = { champs: 25, encadre: 5800, valeur: 1024 } as const;

export interface AttaqueRecue {
  // Les monstres (`com2usId`), dans l'ordre du combat ; `null` : inconnu (journal jamais ouvert).
  attaque: (number | null)[];
  defense: (number | null)[];
  victoire: boolean | null;
  note: string;
  // L'équipe conseillée (`com2usId`, le chef en premier ; `null` : place vide) ;
  // `null` : aucun conseil.
  conseil: (number | null)[] | null;
}
export interface CompteRenduRecu {
  joueur: string;
  siege: string;
  synthese: string;
  attaques: AttaqueRecue[];
}

const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : null);
const equipe = (v: unknown) =>
  Array.isArray(v) && v.length === 3 && v.every((p) => p === null || (Number.isInteger(p) && p > 0 && p < 1e7)) ? (v as (number | null)[]) : null;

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
    const attaque = equipe(x.attaque);
    const defense = equipe(x.defense);
    const note = texte(x.note, BORNES.note);
    // Absent (une page d'avant les conseils) ou `null` : aucun conseil ; trois
    // places vides n'en sont pas un.
    const conseil = x.conseil === undefined || x.conseil === null ? null : equipe(x.conseil);
    if (!attaque || !defense || note === null || !(x.victoire === null || typeof x.victoire === 'boolean')) return null;
    if (x.conseil != null && !conseil) return null;
    attaques.push({ attaque, defense, victoire: x.victoire as boolean | null, note, conseil: conseil?.some((id) => id !== null) ? conseil : null });
  }
  if (!synthese && attaques.length === 0) return null;
  return { joueur, siege, synthese, attaques };
}

// Un texte du jeu (nom de joueur, de guilde), dans une ligne mise en forme : sans
// mise en forme à lui.
const sansMiseEnForme = (s: string) => s.replace(/([\\*_~`|>#[\]()-])/g, '\\$1');

export interface Encadre {
  title: string;
  description: string;
  color: number;
  fields: { name: string; value: string }[];
  thumbnail: { url: string };
}

const TEXTES = {
  fr: {
    titre: (joueur: string) => `Compte rendu de siège · ${joueur}`,
    publie: (qui: string) => `Publié par ${qui}`,
    attaque: (n: number, victoire: boolean | null) => `Attaque ${n}${victoire === true ? ' · ✅ Victoire' : victoire === false ? ' · ❌ Défaite' : ''}`,
    conseil: (icones: string) => `💡 Conseil : ${icones}`,
  },
  en: {
    titre: (joueur: string) => `Siege report · ${joueur}`,
    publie: (qui: string) => `Posted by ${qui}`,
    attaque: (n: number, victoire: boolean | null) => `Attack ${n}${victoire === true ? ' · ✅ Win' : victoire === false ? ' · ❌ Loss' : ''}`,
    conseil: (icones: string) => `💡 Suggested team: ${icones}`,
  },
};

// Les encadrés du compte rendu, un par message. `icone` : l'émoji d'un monstre, ou son
// nom s'il n'en a pas (le bot sans le droit des émojis d'ailleurs), « ? » s'il est
// inconnu.
// ⚠️ Le message est celui du BOT : l'en-tête dit quel membre l'a publié (une mention,
// sans notification : `allowed_mentions` vide), l'identifiant venu de la session,
// jamais du contenu reçu. Dans la langue du serveur : français, sinon anglais.
export function encadresCompteRendu(cr: CompteRenduRecu, membreId: string, langueServeur: string | undefined, icone: (id: number | null) => string): Encadre[] {
  const t = TEXTES[(langueServeur ?? '').startsWith('fr') ? 'fr' : 'en'];
  const tete = [cr.siege ? sansMiseEnForme(cr.siege) : null, t.publie(`<@${membreId}>`)].filter(Boolean).join('\n');

  // Une attaque : les deux équipes sur une ligne, la note dessous, puis l'équipe
  // conseillée ; une note trop longue pour un champ continue dans le suivant, sans
  // titre, et le conseil la suit.
  const champs: Encadre['fields'][] = cr.attaques.map((a, i) => {
    const icones = (ids: (number | null)[]) => {
      const v = ids.map(icone);
      return v.every((x) => x.startsWith('<:')) ? v.join(' ') : v.join(', ');
    };
    const ligne = `${icones(a.attaque)}  ⚔️  ${icones(a.defense)}`;
    // Une place vide du conseil n'est pas un monstre inconnu : elle ne s'écrit pas.
    const conseil = a.conseil ? t.conseil(icones(a.conseil.filter((id) => id !== null))) : '';
    const valeur = [ligne, a.note, conseil].filter(Boolean).join('\n');
    if (valeur.length <= LIMITES.valeur) return [{ name: t.attaque(i + 1, a.victoire), value: valeur }];
    const out = [{ name: t.attaque(i + 1, a.victoire), value: ligne }];
    for (let k = 0; k < a.note.length; k += LIMITES.valeur) out.push({ name: '​', value: a.note.slice(k, k + LIMITES.valeur) });
    if (conseil) {
      const dernier = out[out.length - 1];
      if (dernier.value.length + 1 + conseil.length <= LIMITES.valeur) dernier.value += `\n${conseil}`;
      else out.push({ name: '​', value: conseil });
    }
    return out;
  });

  const poids = (f: Encadre['fields']) => f.reduce((n, x) => n + x.name.length + x.value.length, 0);
  const base = t.titre(cr.joueur).length + 12 + tete.length;
  const paquets: Encadre['fields'][] = [[]];
  let premier = cr.synthese.length + 2;
  for (const c of champs) {
    const p = paquets[paquets.length - 1];
    if (p.length && (p.length + c.length > LIMITES.champs || base + premier + poids(p) + poids(c) > LIMITES.encadre)) {
      paquets.push([...c]);
      premier = 0;
    } else p.push(...c);
  }
  return paquets.map((fields, k) => ({
    title: t.titre(sansMiseEnForme(cr.joueur)) + (paquets.length > 1 ? ` (${k + 1}/${paquets.length})` : ''),
    description: k === 0 && cr.synthese ? `${tete}\n\n${cr.synthese}` : tete,
    color: COULEUR,
    fields,
    thumbnail: { url: URL_ICONE_APP },
  }));
}
