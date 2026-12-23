// Détail d'un monstre : ses compétences, leurs coefficients, leurs effets.
//
// ⚠️ **UN SEUL point d'entrée** (`chargerDetail`) pour toute l'app. Les données
// sont aujourd'hui des fichiers pré-générés par `scripts/fetch-skills.mjs` ;
// elles vivront en base plus tard. Tout appelant qui irait chercher le JSON
// lui-même rendrait cette bascule invasive — ici, elle tient dans cette
// fonction.

import type { LexiqueJeu } from '../i18n/jeu';

export interface EffetCompetence {
  nom: string | null;
  type: string | null; // « Buff », « Debuff », « Other »…
  bonus: boolean; // effet favorable
  description: string | null;
  icone: string | null;
  // `null` = pas de taux, l'effet est garanti. À ne pas confondre avec 0.
  chance: number | null;
  quantite: number | null;
  surSoi: boolean;
  aoe: boolean;
  surCritique: boolean;
  surMort: boolean;
  note: string | null;
}

export interface Competence {
  id: number;
  com2usId: number | null;
  nom: string;
  description: string | null;
  slot: number | null;
  passif: boolean;
  aoe: boolean;
  cooldown: number | null; // tours de rechargement, `null` = aucun
  coups: number | null;
  niveauMax: number | null;
  // Le coefficient tel que SWARFARM l'écrit : « 3.6*{ATK} ».
  formule: string | null;
  scale: string[]; // stats dont la compétence dépend
  ameliorations: string[]; // ce qu'apporte chaque niveau, dans l'ordre
  icone: string | null;
  effets: EffetCompetence[];
  // Les compétences que SWARFARM relie à celle-ci par `other_skill` sans les
  // lister sur le monstre (seconde phase, coup en plus, riposte, forme archer
  // des anges jumeaux…). Absent quand il n'y en a pas. Ce qu'elles valent pour
  // le calcul ne se déduit pas du lien : `src/lib/damage.ts`.
  auxiliaires?: CompetenceAuxiliaire[];
}

// `versCeSort` : l'auxiliaire désigne la compétence ; `depuisCeSort` : la
// compétence désigne l'auxiliaire ; `mutuel` : les deux.
export interface CompetenceAuxiliaire {
  sens: 'versCeSort' | 'depuisCeSort' | 'mutuel';
  competence: Competence;
}

export interface DetailMonstre {
  com2usId: number;
  archetype: string | null;
  skillUpsToMax: number | null;
  awakensFrom: string | null;
  awakensTo: string | null;
  source: string[];
  competences: Competence[];
}

// Mémoire de session : rouvrir la même fiche ne redemande rien. Le navigateur
// met déjà le fichier en cache, mais on évite aussi le parse et le va-et-vient.
//
// ⚠️ On mémorise AUSSI les absences (`null`) : sans ça, un monstre sans fiche
// relancerait une requête vouée au 404 à chaque ouverture. Un ÉCHEC, lui, ne se
// mémorise jamais : une coupure d'un instant priverait le monstre de ses
// compétences jusqu'au rechargement de l'app.
const cache = new Map<number, DetailMonstre | null>();

// La fiche, `null` si elle n'existe pas, `'echec'` si on n'a pas pu le savoir
// (réseau coupé, serveur en erreur).
async function lireFiche(com2usId: number): Promise<DetailMonstre | null | 'echec'> {
  const connue = cache.get(com2usId);
  if (connue !== undefined) return connue;
  let texte: string;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/skills/${com2usId}.json`);
    if (res.status === 404) {
      cache.set(com2usId, null);
      return null;
    }
    if (!res.ok) return 'echec';
    texte = await res.text();
  } catch {
    return 'echec';
  }
  let fiche: DetailMonstre | null = null;
  try {
    fiche = JSON.parse(texte) as DetailMonstre;
  } catch {
    // Reçue entière mais illisible : c'est la page d'accueil que rend le serveur
    // de développement pour un fichier absent. Une absence, pas un échec.
  }
  cache.set(com2usId, fiche);
  return fiche;
}

/**
 * Charge le détail d'un monstre. `null` = aucune donnée pour lui (monstre perso,
 * fiche absente de SWARFARM, données pas encore générées), ou lecture en échec :
 * le prochain appel la redemande.
 *
 * ⚠️ Ne lève jamais : une fiche indisponible n'est pas une erreur d'application.
 * L'appelant affiche ce qu'il a — les stats du monstre restent, seul le détail
 * des compétences manque.
 */
export async function chargerDetail(com2usId: number | null): Promise<DetailMonstre | null> {
  if (com2usId == null) return null;
  const fiche = await lireFiche(com2usId);
  return fiche === 'echec' ? null : fiche;
}

// Entre deux essais des fiches en échec.
export const REPRISE_FICHES_MS = 5000;

/**
 * Charge les fiches de plusieurs monstres, pour un CALCUL qui se tromperait sans
 * elles (la vitesse lue dans les kits). `recevoir` reçoit les fiches obtenues
 * (`null` : le monstre n'en a pas) ; celles en échec n'y sont pas, et sont
 * redemandées jusqu'à les obtenir. Rend la fonction qui arrête tout.
 */
export function suivreDetails(
  ids: readonly number[],
  recevoir: (fiches: [number, DetailMonstre | null][]) => void,
  reprise = REPRISE_FICHES_MS,
): () => void {
  let arrete = false;
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const essayer = async (demandes: readonly number[]) => {
    const lues = await Promise.all(demandes.map(async (id) => [id, await lireFiche(id)] as const));
    if (arrete) return;
    const obtenues: [number, DetailMonstre | null][] = [];
    const enEchec: number[] = [];
    for (const [id, fiche] of lues) {
      if (fiche === 'echec') enEchec.push(id);
      else obtenues.push([id, fiche]);
    }
    // ⚠️ Le prochain essai se pose AVANT de rendre la main : `recevoir` peut
    // tout arrêter.
    if (enEchec.length) minuteur = setTimeout(() => void essayer(enEchec), reprise);
    if (obtenues.length) recevoir(obtenues);
  };
  if (ids.length) void essayer(ids);
  return () => {
    arrete = true;
    clearTimeout(minuteur);
  };
}

// Rend une formule lisible : « 3.6*{ATK} » → « 3.6 × ATQ ».
//
// ⚠️ On TRADUIT les noms de stats mais on garde la formule telle quelle pour le
// reste : la réécrire (« 360 % de l'ATQ ») ferait perdre la forme que le joueur
// retrouve sur les sites de référence, et introduirait une source d'erreur sur
// les formules composées (« 3.6*{ATK} + 0.5*{DEF} »).
// Les noms de stats du jeu, dans la langue du lexique.
const STAT_DE_FORMULE: Record<string, keyof LexiqueJeu['stats']> = {
  ATK: 'atk',
  DEF: 'def',
  HP: 'hp',
  SPD: 'spd',
};

export function formuleLisible(formule: string | null, jeu: LexiqueJeu): string | null {
  if (!formule) return null;
  return formule
    .replace(/\{(\w+)\}/g, (_, s) => (STAT_DE_FORMULE[s] ? jeu.stats[STAT_DE_FORMULE[s]] : s))
    .replace(/\*/g, ' × ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Les paliers de rechargement d'une compétence, du niveau 1 au niveau max.
//
// ⚠️ **Le `cooldown` de SWARFARM est celui du niveau 1**, pas celui d'une
// compétence maxée. C'est la source d'erreur du champ : afficher « 6 tours »
// pour Protection Field est faux dès qu'on a monté la compétence, et c'est
// maxée qu'on la joue. Chaque `Cooltime Turn -1` des améliorations retire un
// tour — d'où `6 → 5 → 4`.
//
// ⚠️ On COMPTE les lignes de réduction plutôt que d'appliquer une règle : le
// nombre varie d'une compétence à l'autre (une réduction, deux, aucune), et
// une constante aurait été fausse quelque part.
//
// Renvoie une liste vide si la compétence n'a pas de rechargement, et un seul
// palier si rien ne le réduit — l'appelant n'a donc pas de cas particulier à
// traiter.
export function paliersRechargement(c: Competence): number[] {
  if (c.cooldown == null) return [];
  // ⚠️ `trim()` : 12 lignes du corpus traînent un `\r` et ne seraient pas
  // reconnues autrement — la réduction passerait silencieusement à la trappe.
  const reductions = c.ameliorations.filter((a) => /^Cooltime Turn -1$/i.test(a.trim())).length;

  const paliers = [c.cooldown];
  for (let i = 0; i < reductions; i++) {
    const suivant = paliers[paliers.length - 1] - 1;
    // Un rechargement descend à 1 tour au minimum : à 0 la compétence serait
    // disponible en permanence, ce que le jeu ne fait pas. Garde-fou contre une
    // donnée aberrante, pas un cas observé.
    if (suivant < 1) break;
    paliers.push(suivant);
  }
  return paliers;
}
