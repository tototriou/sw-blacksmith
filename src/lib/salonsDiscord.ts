// Les salons Discord du membre, tels que les règle la page Paramètres › Discord
// (docs/02-app/transverse/feat-navigation/parametres-discord.md) : favoris en
// tête et choisis d'office, salons, catégories et serveurs masqués des listes
// de publication. Calcul pur, testé (tests/salons-discord.test.ts).
//
// ⚠️ **Masquer n'est qu'un affichage.** Un salon masqué reste lu (ses
// recommandations se synchronisent toujours) : il n'est seulement plus PROPOSÉ
// quand on choisit où publier. Le salon déjà retenu d'une liste reste proposé
// même masqué : retirer de la liste ce qu'on a sous les yeux le ferait sauter.

import type { ServeurDuService, ServeurEcriture } from './discordClient';

// `categoriesMasquees` : des identifiants de catégorie Discord, uniques sur
// tout Discord — la même catégorie renommée reste masquée.
export interface PreferencesSalons {
  favoris: string[];
  masques: string[];
  serveursMasques: string[];
  categoriesMasquees: string[];
}

export const PREFERENCES_VIDES: PreferencesSalons = { favoris: [], masques: [], serveursMasques: [], categoriesMasquees: [] };

const PREFIXE_RECOS = 'blacksmith-reco';
const PREFIXE_SIEGES = 'blacksmith-siege';

// À quoi sert un salon, lu à son nom (les préfixes du service, api/_source/service).
export type UsageSalon = 'recos' | 'sieges' | 'autre';
export function usageSalon(nom: string): UsageSalon {
  if (nom.startsWith(PREFIXE_SIEGES)) return 'sieges';
  if (nom.startsWith(PREFIXE_RECOS)) return 'recos';
  return 'autre';
}

// Le nom d'un salon de recommandations dans une colonne étroite : tous
// commencent par `blacksmith-reco-`, que la troncature laissait seul visible.
// On montre ce qui les distingue (« blacksmith-reco-black » → « black ») ; le
// nom entier reste en infobulle. Rien après le préfixe, ou un autre nom : entier.
const PREFIXE_RECOS_COURT = `${PREFIXE_RECOS}-`;
export function nomCourtSalon(nom: string): string {
  return nom.startsWith(PREFIXE_RECOS_COURT) && nom.length > PREFIXE_RECOS_COURT.length ? nom.slice(PREFIXE_RECOS_COURT.length) : nom;
}

export function lireListe(brut: unknown): string[] {
  return Array.isArray(brut) ? brut.filter((x): x is string => typeof x === 'string') : [];
}

export function basculer(liste: readonly string[], id: string): string[] {
  return liste.includes(id) ? liste.filter((x) => x !== id) : [...liste, id];
}

// Un salon est masqué par lui-même, par sa catégorie ou par son serveur.
export function estMasque(p: PreferencesSalons, serveurId: string, salonId: string, categorieId: string | null = null): boolean {
  return p.masques.includes(salonId) || p.serveursMasques.includes(serveurId) || (categorieId !== null && p.categoriesMasquees.includes(categorieId));
}

// Une ligne de la page : un salon que le membre voit, réuni des deux lectures
// du service — `salons-ecriture` (tous les salons de texte où il publie) et
// `sources` (les salons `blacksmith-reco…`, lecture seule comprise).
// `categorie` : le nom de sa catégorie Discord, `categorieId` son identifiant,
// `null` hors catégorie.
export interface SalonRegle { salonId: string; nom: string; usage: UsageSalon; ecrire: boolean; categorie: string | null; categorieId: string | null }
export interface ServeurRegle { serveurId: string; nom: string; icone: string | null; salons: SalonRegle[] }

export function reunirSalons(ecriture: ServeurEcriture[], sources: ServeurDuService[]): ServeurRegle[] {
  const serveurs = new Map<string, ServeurRegle>();
  const serveur = (id: string, nom: string, icone: string | null) => {
    let s = serveurs.get(id);
    if (!s) {
      s = { serveurId: id, nom, icone, salons: [] };
      serveurs.set(id, s);
    }
    return s;
  };
  for (const g of ecriture) {
    const s = serveur(g.id, g.nom, g.icone);
    for (const c of g.salons) {
      s.salons.push({ salonId: c.id, nom: c.nom, usage: usageSalon(c.nom), ecrire: true, categorie: c.categorie ?? null, categorieId: c.categorieId ?? null });
    }
  }
  for (const g of sources) {
    const s = serveur(g.id, g.nom, g.icone);
    for (const c of g.salons) {
      if (s.salons.some((x) => x.salonId === c.id)) continue;
      s.salons.push({ salonId: c.id, nom: c.nom, usage: usageSalon(c.nom), ecrire: c.ecrire, categorie: c.categorie ?? null, categorieId: c.categorieId ?? null });
    }
  }
  return [...serveurs.values()];
}

// Ce que montre la page : tous les salons, les favoris, ou les masqués ; et la
// recherche, sur le nom du salon ou du serveur. Dans l'ordre reçu : la carte
// les range ensuite par catégorie (`parCategorie`).
export type FiltreSalons = 'tous' | 'favoris' | 'masques';

export function salonsAffiches(serveurs: ServeurRegle[], p: PreferencesSalons, filtre: FiltreSalons, recherche: string): ServeurRegle[] {
  const q = recherche.trim().toLowerCase();
  return serveurs
    .map((g) => {
      const serveurTrouve = q !== '' && g.nom.toLowerCase().includes(q);
      const salons = g.salons.filter((c) => {
        if (filtre === 'favoris' && !p.favoris.includes(c.salonId)) return false;
        if (filtre === 'masques' && !estMasque(p, g.serveurId, c.salonId, c.categorieId)) return false;
        return q === '' || serveurTrouve || c.nom.toLowerCase().includes(q);
      });
      return { ...g, salons };
    })
    .filter((g) => g.salons.length > 0 || (filtre === 'masques' && p.serveursMasques.includes(g.serveurId)));
}

// Les salons d'un serveur rangés par catégorie, comme dans Discord : ceux sans
// catégorie d'abord, puis chaque catégorie dans l'ordre reçu (celui du
// serveur) ; dans chacune, les favoris en tête. ⚠️ Un salon en lecture seule
// arrive APRÈS les autres (`reunirSalons`) : regrouper par première apparition
// le remet dans sa catégorie.
// Regroupés par identifiant : deux catégories de même nom restent deux.
export interface GroupeCategorie { categorie: string | null; categorieId: string | null; salons: SalonRegle[] }

export function parCategorie(salons: readonly SalonRegle[], favoris: readonly string[]): GroupeCategorie[] {
  const cle = (c: SalonRegle) => (c.categorie === null ? null : (c.categorieId ?? c.categorie));
  const groupes = new Map<string | null, SalonRegle[]>();
  if (salons.some((c) => cle(c) === null)) groupes.set(null, []);
  for (const c of salons) {
    const g = groupes.get(cle(c));
    if (g) g.push(c);
    else groupes.set(cle(c), [c]);
  }
  return [...groupes.values()].map((s) => ({ categorie: s[0].categorie, categorieId: s[0].categorieId, salons: ordonnerFavorisDabord(s, favoris) }));
}

// Les accordéons de la page, un par serveur et un par catégorie. Repliés
// d'office, pour voir d'un coup d'œil ce qu'on a ; un serveur SEUL se déplie,
// il n'y a rien d'autre à parcourir. ⚠️ Pendant une recherche ou un filtre,
// tout ce qui reste est déplié : un résultat replié ne se verrait pas. Le geste
// du membre (`choix`) l'emporte sur ces défauts.
export const cleServeur = (serveurId: string) => `s:${serveurId}`;
export const cleCategorie = (serveurId: string, categorie: string) => `c:${serveurId}:${categorie}`;

export function estDeplie(choix: Readonly<Record<string, boolean>>, cle: string, contexte: { filtrant: boolean; nServeurs: number }): boolean {
  return choix[cle] ?? (contexte.filtrant || (cle.startsWith('s:') && contexte.nServeurs === 1));
}

export function ordonnerFavorisDabord<T extends { salonId: string }>(salons: T[], favoris: readonly string[]): T[] {
  return [...salons.filter((c) => favoris.includes(c.salonId)), ...salons.filter((c) => !favoris.includes(c.salonId))];
}

// Une liste de publication : les salons masqués retirés (sauf `garde`, le salon
// déjà retenu), les favoris en tête, chacun dans l'ordre reçu.
export function salonsProposes<T extends { serveurId: string; salonId: string; categorieId?: string | null }>(salons: T[], p: PreferencesSalons, garde: string | null = null): T[] {
  const visibles = salons.filter((c) => c.salonId === garde || !estMasque(p, c.serveurId, c.salonId, c.categorieId ?? null));
  return ordonnerFavorisDabord(visibles, p.favoris);
}

// Le salon choisi d'office : celui qu'on avait retenu s'il est encore proposé,
// sinon le premier favori permis, sinon le premier permis.
export function salonParDefaut<T extends { salonId: string }>(proposes: T[], p: PreferencesSalons, retenu: string | null, permis: (c: T) => boolean = () => true): T | null {
  const ok = proposes.filter(permis);
  return ok.find((c) => c.salonId === retenu) ?? ok.find((c) => p.favoris.includes(c.salonId)) ?? ok[0] ?? null;
}

// Le compte rendu de siège d'un joueur : le salon qui porte son nom d'invocateur
// (docs/02-app/siege/statistiques.md § « Le compte rendu d'un membre »). Les noms
// se comparent mis à plat — sans majuscules, accents, tirets, espaces ni emojis :
// Discord écrit « 🔥-dark-rider » ce que le jeu écrit « DarkRider ». Le meilleur
// d'abord : le nom exact ; puis un nom qui contient l'autre (« revue-black » pour
// « Black »), le plus court en tête ; puis un nom à une ou deux lettres près (une
// lettre par tranche de quatre, deux au plus). Rien qui ressemble assez : `null`,
// et la fenêtre garde le salon retenu — un salon « proche » de rien serait un
// salon au hasard. À égalité, l'ordre reçu (celui des serveurs).
// ⚠️ Les salons du service (`blacksmith-reco…`, `blacksmith-siege…`) ne se
// choisissent jamais ainsi : le service les lit comme des fichiers, un compte
// rendu n'y a pas sa place, même au nom du joueur.
export const aPlat = (s: string) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

function distance(a: string, b: string): number {
  let prec = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cour = [i];
    for (let j = 1; j <= b.length; j++) cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prec = cour;
  }
  return prec[b.length];
}

// Le rang d'un salon pour un nom : 0 exact, 1 contenu, 2 à quelques lettres près ;
// le second terme départage dans le rang. `null` : trop loin.
function rangSalon(nom: string, salon: string): [number, number] | null {
  if (!salon) return null;
  if (salon === nom) return [0, 0];
  const court = Math.min(nom.length, salon.length);
  if (court >= 3 && (salon.includes(nom) || nom.includes(salon))) return [1, Math.abs(salon.length - nom.length)];
  const d = distance(nom, salon);
  return d <= Math.min(2, Math.max(1, Math.floor(nom.length / 4))) && nom.length >= 3 ? [2, d] : null;
}

export function salonDuJoueur<T extends { nom: string }>(nomJoueur: string | null, salons: readonly T[]): T | null {
  const nom = aPlat(nomJoueur ?? '');
  if (!nom) return null;
  let meilleur: { salon: T; rang: [number, number] } | null = null;
  for (const c of salons) {
    if (usageSalon(c.nom) !== 'autre') continue;
    const rang = rangSalon(nom, aPlat(c.nom));
    if (rang && (!meilleur || rang[0] < meilleur.rang[0] || (rang[0] === meilleur.rang[0] && rang[1] < meilleur.rang[1]))) meilleur = { salon: c, rang };
  }
  return meilleur?.salon ?? null;
}
