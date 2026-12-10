// Les salons Discord du membre, tels que les règle la page Paramètres › Discord
// (docs/02-app/transverse/feat-navigation/parametres-discord.md) : favoris en
// tête et choisis d'office, salons et serveurs masqués des listes de
// publication. Calcul pur, testé (tests/salons-discord.test.ts).
//
// ⚠️ **Masquer n'est qu'un affichage.** Un salon masqué reste lu (ses
// recommandations se synchronisent toujours) : il n'est seulement plus PROPOSÉ
// quand on choisit où publier. Le salon déjà retenu d'une liste reste proposé
// même masqué : retirer de la liste ce qu'on a sous les yeux le ferait sauter.

import type { ServeurDuService, ServeurEcriture } from './discordClient';

export interface PreferencesSalons {
  favoris: string[];
  masques: string[];
  serveursMasques: string[];
}

export const PREFERENCES_VIDES: PreferencesSalons = { favoris: [], masques: [], serveursMasques: [] };

const PREFIXE_RECOS = 'blacksmith-reco';
const PREFIXE_SIEGES = 'blacksmith-siege';

// À quoi sert un salon, lu à son nom (les préfixes du service, api/_source/service).
export type UsageSalon = 'recos' | 'sieges' | 'autre';
export function usageSalon(nom: string): UsageSalon {
  if (nom.startsWith(PREFIXE_SIEGES)) return 'sieges';
  if (nom.startsWith(PREFIXE_RECOS)) return 'recos';
  return 'autre';
}

export function lireListe(brut: unknown): string[] {
  return Array.isArray(brut) ? brut.filter((x): x is string => typeof x === 'string') : [];
}

export function basculer(liste: readonly string[], id: string): string[] {
  return liste.includes(id) ? liste.filter((x) => x !== id) : [...liste, id];
}

export function estMasque(p: PreferencesSalons, serveurId: string, salonId: string): boolean {
  return p.masques.includes(salonId) || p.serveursMasques.includes(serveurId);
}

// Une ligne de la page : un salon que le membre voit, réuni des deux lectures
// du service — `salons-ecriture` (tous les salons de texte où il publie) et
// `sources` (les salons `blacksmith-reco…`, lecture seule comprise).
export interface SalonRegle { salonId: string; nom: string; usage: UsageSalon; ecrire: boolean }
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
    for (const c of g.salons) s.salons.push({ salonId: c.id, nom: c.nom, usage: usageSalon(c.nom), ecrire: true });
  }
  for (const g of sources) {
    const s = serveur(g.id, g.nom, g.icone);
    for (const c of g.salons) {
      if (s.salons.some((x) => x.salonId === c.id)) continue;
      s.salons.push({ salonId: c.id, nom: c.nom, usage: usageSalon(c.nom), ecrire: c.ecrire });
    }
  }
  return [...serveurs.values()];
}

// Ce que montre la page : tous les salons, les favoris, ou les masqués ; et la
// recherche, sur le nom du salon ou du serveur.
export type FiltreSalons = 'tous' | 'favoris' | 'masques';

export function salonsAffiches(serveurs: ServeurRegle[], p: PreferencesSalons, filtre: FiltreSalons, recherche: string): ServeurRegle[] {
  const q = recherche.trim().toLowerCase();
  return serveurs
    .map((g) => {
      const serveurTrouve = q !== '' && g.nom.toLowerCase().includes(q);
      const salons = g.salons.filter((c) => {
        if (filtre === 'favoris' && !p.favoris.includes(c.salonId)) return false;
        if (filtre === 'masques' && !estMasque(p, g.serveurId, c.salonId)) return false;
        return q === '' || serveurTrouve || c.nom.toLowerCase().includes(q);
      });
      return { ...g, salons: ordonnerFavorisDabord(salons, p.favoris) };
    })
    .filter((g) => g.salons.length > 0 || (filtre === 'masques' && p.serveursMasques.includes(g.serveurId)));
}

export function ordonnerFavorisDabord<T extends { salonId: string }>(salons: T[], favoris: readonly string[]): T[] {
  return [...salons.filter((c) => favoris.includes(c.salonId)), ...salons.filter((c) => !favoris.includes(c.salonId))];
}

// Une liste de publication : les salons masqués retirés (sauf `garde`, le salon
// déjà retenu), les favoris en tête, chacun dans l'ordre reçu.
export function salonsProposes<T extends { serveurId: string; salonId: string }>(salons: T[], p: PreferencesSalons, garde: string | null = null): T[] {
  const visibles = salons.filter((c) => c.salonId === garde || !estMasque(p, c.serveurId, c.salonId));
  return ordonnerFavorisDabord(visibles, p.favoris);
}

// Le salon choisi d'office : celui qu'on avait retenu s'il est encore proposé,
// sinon le premier favori permis, sinon le premier permis.
export function salonParDefaut<T extends { salonId: string }>(proposes: T[], p: PreferencesSalons, retenu: string | null, permis: (c: T) => boolean = () => true): T | null {
  const ok = proposes.filter(permis);
  return ok.find((c) => c.salonId === retenu) ?? ok.find((c) => p.favoris.includes(c.salonId)) ?? ok[0] ?? null;
}
