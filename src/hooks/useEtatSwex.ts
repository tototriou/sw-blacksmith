import { createContext, useContext, useEffect, useState } from 'react';
import { EtatSwex, swex } from '../lib/bureau';

// Passer sur le compte d'un export du dossier (App.tsx, `ouvrirInvocateur`) :
// le travail du compte affiché est rangé, celui du compte choisi repris. Sans
// fournisseur, l'export est seulement suivi.
export const OuvrirInvocateur = createContext<((e: EtatSwex['exports'][number]) => void) | null>(null);

// L'état du dossier SW Exporter (application de bureau — voir
// bureau/swex.ts), tenu à jour par le processus principal. Deux lecteurs :
// le bloc « Application » des Réglages et la carte du compte de la barre
// latérale — un seul réglage, deux accès. Sur le site : `null`, et `agir`
// ne fait rien.
export function useEtatSwex() {
  const [etat, setEtat] = useState<EtatSwex | null>(null);
  useEffect(() => {
    const s = swex();
    if (!s) return;
    let actif = true;
    // Un état diffusé avant la réponse de `etat()` est plus récent : elle ne
    // l'écrase pas (voir useSessionEnCours.ts).
    let diffuse = false;
    void s.etat().then((e) => actif && !diffuse && setEtat(e));
    const desabonner = s.surEtat((e) => {
      diffuse = true;
      setEtat(e);
    });
    return () => {
      actif = false;
      desabonner();
    };
  }, []);

  // Un choix (dossier, invocateur, retrait) : l'état rendu par le processus
  // principal remplace le nôtre.
  const agir = async (faire: (s: NonNullable<ReturnType<typeof swex>>) => Promise<EtatSwex | null>) => {
    const s = swex();
    if (!s) return;
    const e = await faire(s);
    if (e) setEtat(e);
  };

  // ⚠️ **Choisir un invocateur CHANGE DE COMPTE.** Choisir celui déjà suivi ne
  // fait rien ; un dossier qui n'en a qu'un le désigne d'office.
  const ouvrir = useContext(OuvrirInvocateur);
  const choisir = (e: EtatSwex['exports'][number] | undefined) => {
    if (!e) return;
    if (ouvrir) ouvrir(e);
    else void agir((s) => s.choisirInvocateur(e.fichier));
  };
  const choisirInvocateur = (fichier: string) => {
    if (fichier !== etat?.fichier) choisir(etat?.exports.find((e) => e.fichier === fichier));
  };
  const choisirDossier = () =>
    void agir(async (s) => {
      const e = await s.choisirDossier();
      if (e?.exports.length === 1) choisir(e.exports[0]);
      return e;
    });
  return { etat, agir, choisirInvocateur, choisirDossier };
}
