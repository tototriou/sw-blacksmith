// UN COMBAT de siège : ses deux équipes face à face, qui contre qui, son résultat.
// Partagé par le détail (SiegeStatistiques.tsx) et l'onglet « Carte » (SiegeJournal.tsx).

import { memo } from 'react';
import { ListPlus } from 'lucide-react';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { formatDateHeure } from '../../i18n/format';
import { raisonNonAjoutable, trioDe, type OffenseAAjouter } from '../../lib/ajoutOffenseReco';
import { carteDuSiege, faceAFaceConnu, guildeDe, maPosition, nomDuJoueur, type AttaqueSiege, type InfoGuilde, type SiegeReleve } from '../../lib/siegeStatistiques';
import { BoutonIcone, ZoneCliquable } from '../../ui';
import { NomJoueur, Tour } from './SiegeTour';
import { Equipe, type ParCom2us } from './SiegeStatsElements';

// Le cadre d'une carte de combat, de défense, de membre.
export const CARTE = 'block w-full min-w-0 rounded-lg border border-border bg-panel px-3 py-2 text-left';

// Le combat dont on ouvre le face-à-face (SiegeFaceAFace.tsx), et son siège.
export interface CombatOuvert {
  combat: AttaqueSiege;
  siege: SiegeReleve;
}

// En tête l'heure, la base, le résultat et « Ajouter à une recommandation » (sans
// `onAjouterReco`, aucun bouton) ; puis les deux équipes face à face ; puis qui contre qui.
// Avec `onOuvrir`, TOUTE la carte ouvre le face-à-face du combat (décision de
// l'utilisateur) ; le bouton d'ajout garde son propre geste (`ZoneCliquable`
// imbriquée). Un combat dont une équipe est inconnue ne s'ouvre pas : rien à
// comparer — la raison en infobulle. `actuel` : le combat ouvert, marqué dans
// la liste du face-à-face.
// Mémorisé : un changement de page ou de filtre ne redessine pas les cartes
// qui restent.
export const CarteCombat = memo(function CarteCombat({
  combat: x,
  siege,
  guildes,
  parCom2us,
  avecAttaquant,
  onAjouterReco,
  onOuvrir,
  actuel = false,
}: {
  combat: AttaqueSiege;
  siege: SiegeReleve;
  guildes: Map<number, InfoGuilde>;
  parCom2us: ParCom2us;
  avecAttaquant: boolean;
  onAjouterReco?: (ajout: OffenseAAjouter) => void;
  onOuvrir?: (ouvert: CombatOuvert) => void;
  actuel?: boolean;
}) {
  const s = useTraduction().siegeStats;
  const langue = useLangue();
  const nom = (id: number) => nomDuJoueur(siege, id) || s.joueurInconnu;
  // ⚠️ Toujours affiché, désactivé avec sa raison : seule une victoire aux six
  // monstres connus dit qu'une offense bat une défense.
  const raison = raisonNonAjoutable(x, (id) => parCom2us.has(id));
  const ouvrable = faceAFaceConnu(x);
  const cadre = `${CARTE} ${actuel ? 'border-accent bg-accent-soft' : ''}`;
  if (onOuvrir) {
    return (
      <ZoneCliquable
        imbrique
        onClick={ouvrable ? () => onOuvrir({ combat: x, siege }) : undefined}
        title={ouvrable ? s.faceAFace.ouvrir : s.faceAFace.inconnu}
        className={`${cadre} ${ouvrable ? 'hoverable:border-accent' : ''}`}
        data-face-a-face={ouvrable ? 'ouvrable' : 'inconnu'}
      >
        <ContenuCombat combat={x} siege={siege} guildes={guildes} parCom2us={parCom2us} avecAttaquant={avecAttaquant} onAjouterReco={onAjouterReco} raison={raison} nom={nom} langue={langue} />
      </ZoneCliquable>
    );
  }
  return (
    <div className={cadre} aria-current={actuel || undefined}>
      <ContenuCombat combat={x} siege={siege} guildes={guildes} parCom2us={parCom2us} avecAttaquant={avecAttaquant} onAjouterReco={onAjouterReco} raison={raison} nom={nom} langue={langue} />
    </div>
  );
});

function ContenuCombat({
  combat: x,
  siege,
  guildes,
  parCom2us,
  avecAttaquant,
  onAjouterReco,
  raison,
  nom,
  langue,
}: {
  combat: AttaqueSiege;
  siege: SiegeReleve;
  guildes: Map<number, InfoGuilde>;
  parCom2us: ParCom2us;
  avecAttaquant: boolean;
  onAjouterReco?: (ajout: OffenseAAjouter) => void;
  raison: ReturnType<typeof raisonNonAjoutable>;
  nom: (id: number) => string;
  langue: ReturnType<typeof useLangue>;
}) {
  const s = useTraduction().siegeStats;
  return (
    <>
      <div className="flex items-center gap-2 text-xs text-ink-dim">
        <span className="font-mono">{formatDateHeure(x.t * 1000, langue, { hour: '2-digit', minute: '2-digit' })}</span>
        {x.base !== null && <Tour base={x.base} mienne={maPosition(siege)} carte={carteDuSiege(siege)} tenue={guildeDe(siege, x.guildeDefense, guildes)} />}
        <span className="ml-auto">
          <Resultat victoire={x.victoire} />
        </span>
        {onAjouterReco && (
          <BoutonIcone
            icone={<ListPlus size={15} />}
            libelle={raison ? `${s.ajoutReco.bouton} — ${s.ajoutReco.raisons[raison]}` : s.ajoutReco.bouton}
            disabled={raison !== null}
            onClick={() => {
              if (!x.monstres) return;
              const nomMonstre = (id: number) => parCom2us.get(id)?.name ?? '';
              onAjouterReco({ offense: trioDe(x.monstres.attaque, nomMonstre), defense: trioDe(x.monstres.defense, nomMonstre) });
            }}
            zoneEtendue
            className="-my-1"
            data-ajout-reco
          />
        )}
      </div>
      {x.monstres ? (
        <div className="mt-2 flex items-center gap-2">
          {/* Une équipe que le journal ne donne pas (l'attaque, dans les
              journaux des défenses de la guilde) : « ? ». */}
          {x.monstres.attaque.length ? (
            <Equipe ids={x.monstres.attaque} parCom2us={parCom2us} />
          ) : (
            <span className="w-[7.5rem] text-center text-xs italic text-ink-dimmer" title={s.monstresNonVus}>?</span>
          )}
          <span className="text-xs text-ink-dimmer">{s.versus}</span>
          {x.monstres.defense.length ? (
            <Equipe ids={x.monstres.defense} parCom2us={parCom2us} />
          ) : (
            <span className="w-[7.5rem] text-center text-xs italic text-ink-dimmer" title={s.monstresNonVus}>?</span>
          )}
        </div>
      ) : (
        <div className="mt-2 text-xs italic text-ink-dimmer">{s.monstresNonVus}</div>
      )}
      {/* Qui contre qui, chacun suivi du nom de sa guilde à sa couleur. */}
      <div className="mt-1.5 flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm text-ink">
        {avecAttaquant ? (
          <>
            <NomJoueur nom={nom(x.attaquant)} guilde={guildeDe(siege, x.guildeAttaquante, guildes)} />
            <span className="text-ink-dim">{s.fleche}</span>
          </>
        ) : (
          <span className="text-ink-dim">{s.contreLibelle}</span>
        )}
        <NomJoueur nom={nom(x.defenseur)} guilde={guildeDe(siege, x.guildeDefense, guildes)} />
      </div>
    </>
  );
}

function Resultat({ victoire }: { victoire: boolean | null }) {
  const s = useTraduction().siegeStats;
  const [classe, texte] =
    victoire === true ? ['border-good/40 bg-good-soft text-good', s.victoire]
      : victoire === false ? ['border-bad/40 bg-bad-soft text-bad', s.defaite]
        : ['border-border text-ink-dim', s.resultatInconnu];
  return <span className={`flex-none rounded-md border px-2 py-0.5 text-xs font-semibold ${classe}`}>{texte}</span>;
}
