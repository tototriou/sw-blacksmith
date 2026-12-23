import { memo, useEffect, useState, type ComponentType, type NamedExoticComponent } from 'react';
import type { ModuleALaDemande } from '../lib/moduleALaDemande';
import { useTraduction } from '../hooks/useLangue';
import { Bouton } from '../ui';
import { Modale } from '../ui/Dialogs';

function useModuleALaDemande<M>(module: ModuleALaDemande<M>): { module: M | null; echec: boolean; reessayer: () => void } {
  const [echec, setEchec] = useState(false);
  const [, setCharge] = useState(false);
  const lu = module.lire();
  const absent = lu === null;
  useEffect(() => {
    if (!absent || echec) return;
    let monte = true;
    module.charger().then(
      () => monte && setCharge(true),
      () => monte && setEchec(true)
    );
    return () => {
      monte = false;
    };
  }, [module, absent, echec]);
  return { module: lu, echec, reessayer: () => setEchec(false) };
}

// Le composant d'un module chargé à la demande (src/pages/chargeurs.ts).
// Chargé, il s'affiche AUSSITÔT, sans écran d'attente ; sinon il se demande, et
// l'attente ou l'échec prennent sa place.
//
// ⚠️ L'échec se dit, avec de quoi réessayer : réseau coupé, ou nouvelle version
// publiée pendant que l'onglet restait ouvert (les fichiers de l'ancienne
// n'existent plus). Jamais de rechargement d'office : sans « Garder mes
// données », il effacerait le travail en cours.
//
// ⚠️ En `memo` : App porte presque tout l'état de l'app, et se redessine pour
// un menu ouvert ou une notification. La page, elle, ne se redessine que si une
// de SES props change : App lui donne des identités stables (src/hooks/useStable.ts).
export function composantALaDemande<M, P extends object>(
  module: ModuleALaDemande<M>,
  choisir: (m: M) => ComponentType<P>
): NamedExoticComponent<P> {
  function ALaDemande(props: P) {
    const { module: m, echec, reessayer } = useModuleALaDemande(module);
    if (m !== null) {
      const Composant = choisir(m);
      return <Composant {...props} />;
    }
    return echec ? <EchecPage onReessayer={reessayer} /> : <AttentePage />;
  }
  return memo(ALaDemande) as unknown as NamedExoticComponent<P>;
}

// La même chose pour un dialogue : rien pendant l'attente (la page dessous
// reste utilisable), et l'échec dans une modale, qui se ferme.
export function dialogueALaDemande<M, P extends { onClose: () => void }>(
  module: ModuleALaDemande<M>,
  choisir: (m: M) => ComponentType<P>
): ComponentType<P> {
  return function DialogueALaDemande(props: P) {
    const { module: m, echec, reessayer } = useModuleALaDemande(module);
    const textes = useTraduction();
    if (m !== null) {
      const Composant = choisir(m);
      return <Composant {...props} />;
    }
    if (!echec) return null;
    return (
      <Modale
        onClose={props.onClose}
        labelledBy="echec-chargement"
        titre={textes.chargementPage.echecTitre}
        croix
        actions={<Bouton ton="accent" fond="plein" libelle={textes.chargementPage.reessayer} onClick={reessayer} />}
      >
        <p className="text-sm text-ink-dim">{textes.chargementPage.echecTexte}</p>
      </Modale>
    );
  };
}

// ⚠️ L'attente n'apparaît qu'après un court délai (`attente-page`, index.css) :
// une page qui arrive en 100 ms ne doit pas faire clignoter un message.
export function AttentePage() {
  const t = useTraduction().chargementPage;
  return (
    <div role="status" data-attente-page="" className="attente-page flex min-h-[50vh] items-center justify-center text-sm text-ink-dim">
      {t.attente}
    </div>
  );
}

export function EchecPage({ onReessayer }: { onReessayer: () => void }) {
  const t = useTraduction().chargementPage;
  return (
    <div role="alert" className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
      <p className="text-base font-semibold text-ink">{t.echecTitre}</p>
      <p className="max-w-md text-sm text-ink-dim">{t.echecTexte}</p>
      <Bouton ton="accent" fond="plein" libelle={t.reessayer} onClick={onReessayer} />
    </div>
  );
}
