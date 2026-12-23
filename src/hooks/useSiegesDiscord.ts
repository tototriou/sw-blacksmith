// Les sièges publiés sur Discord, pour Siège › Statistiques
// (docs/02-app/siege/statistiques.md § « Les sièges sur Discord ») : l'index des
// salons `blacksmith-siege…`, puis les fichiers d'un salon, un à un.
//
// ⚠️ **Rien ne part sans un geste** : l'index ne se lit que connecté à Discord
// (useDiscord : la connexion allume Discord, rien ne se lit avant).
// ⚠️ **Un fichier par siège** (120 à 360 Ko) : la page les télécharge l'un
// après l'autre, le plus récent d'abord, et s'affiche dès le premier. Un
// fichier lu est gardé le temps de la page : changer de salon et revenir ne le
// relit pas.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Echec, SalonSieges, ServeurSieges } from '../lib/discordClient';
import { assemblerReleves, moiParNom, type FichierSiege } from '../lib/siegePublie';
import type { RelevesSiege } from '../lib/siegeStatistiques';
import type { UseDiscord } from './useDiscord';

export type IndexSieges =
  | { etat: 'hors-connexion' }
  | { etat: 'lecture' }
  | { etat: 'echec'; echec: Echec }
  | { etat: 'pret'; serveurs: ServeurSieges[] };

// Un salon de sièges, avec le nom de son serveur (pour le choisir).
export type SalonDeSieges = SalonSieges & { serveur: string };
export const salonsDeSieges = (index: IndexSieges): SalonDeSieges[] =>
  index.etat === 'pret' ? index.serveurs.flatMap((g) => g.salons.map((c) => ({ ...c, serveur: g.nom }))) : [];

type DiscordSieges = Pick<UseDiscord, 'etat' | 'lireSieges' | 'lireSiege'>;

// L'index de chaque salon de sièges lisible, lu à la connexion ; `relire` le
// relit (après une publication).
export function useIndexSieges(discord: DiscordSieges): { index: IndexSieges; relire: () => void } {
  const statut = discord.etat.statut;
  // « indisponible » : la lecture des recommandations a échoué, la session tient.
  // ⚠️ Une RElecture (« lecture », l'utilisateur déjà connu) ne déconnecte pas : l'index
  // s'effacerait, puis se relirait.
  const connecte = statut === 'connecte' || statut === 'indisponible' || (statut === 'lecture' && discord.etat.utilisateur !== null);
  const [index, setIndex] = useState<IndexSieges>({ etat: 'hors-connexion' });
  const [tour, setTour] = useState(0);
  const { lireSieges } = discord;
  useEffect(() => {
    if (!connecte) {
      setIndex({ etat: 'hors-connexion' });
      return;
    }
    let vivant = true;
    setIndex((i) => (i.etat === 'pret' ? i : { etat: 'lecture' }));
    void lireSieges().then((r) => {
      if (vivant) setIndex(r.ok ? { etat: 'pret', serveurs: r.valeur } : { etat: 'echec', echec: r.echec });
    });
    return () => {
      vivant = false;
    };
  }, [connecte, lireSieges, tour]);
  const relire = useCallback(() => setTour((n) => n + 1), []);
  return { index, relire };
}

export interface SiegesDuSalon {
  // Les sièges lus, assemblés pour la page ; `null` tant qu'aucun n'est lu.
  releves: RelevesSiege | null;
  lus: number;
  total: number;
}

// Les fichiers d'un salon, le plus récent d'abord. `nomCompte` : le nom de
// l'invocateur du compte importé, pour dire qui est « moi ».
export function useSiegesDuSalon(discord: DiscordSieges, salon: SalonSieges | null, nomCompte: string | null): SiegesDuSalon {
  // messageId → fichier (`null` : absent ou illisible).
  const [fichiers, setFichiers] = useState<ReadonlyMap<string, FichierSiege | null>>(new Map());
  const { lireSiege } = discord;
  const entrees = useMemo(() => [...(salon?.sieges ?? [])].sort((a, b) => b.debut - a.debut), [salon]);
  useEffect(() => {
    if (!salon) return;
    let vivant = true;
    void (async () => {
      for (const e of entrees) {
        if (!vivant) return;
        if (fichiers.has(e.messageId)) continue;
        const r = await lireSiege(salon.id, e.messageId);
        // Un échec du réseau : ni gardé ni compté, il se relira au prochain passage.
        if (!r.ok) return;
        // Gardé même si la boucle a été relancée entre-temps : il ne se relira pas.
        setFichiers((m) => new Map(m).set(e.messageId, r.valeur));
      }
    })();
    return () => {
      vivant = false;
    };
    // `fichiers` n'entre pas : chaque fichier lu relancerait la boucle depuis le début.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salon, entrees, lireSiege]);

  return useMemo(() => {
    const lus = entrees.filter((e) => fichiers.has(e.messageId));
    const valides = lus.map((e) => fichiers.get(e.messageId)).filter((f): f is FichierSiege => !!f);
    return {
      releves: valides.length ? assemblerReleves(valides, moiParNom(valides, nomCompte)) : null,
      lus: lus.length,
      total: entrees.length,
    };
  }, [entrees, fichiers, nomCompte]);
}
