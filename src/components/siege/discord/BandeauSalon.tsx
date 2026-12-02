import { GitMerge, Send, TriangleAlert } from 'lucide-react';
import { Bouton } from '../../../ui';
import { useLangue, useTraduction } from '../../../hooks/useLangue';
import { formatDateHeure } from '../../../i18n/format';
import { etatAffiche, raisonPublier } from '../../../lib/provenancesRecos';
import type { Reco } from '../../../types';
import { PastilleEtat } from './Provenances';

// Le bandeau d'un salon, au-dessus de la carte de sa recommandation : serveur ›
// salon, état, date de la version reçue et ce que l'état veut dire, puis
// « Publier » — ou « Fusionner » en conflit. ⚠️ « Publier » est TOUJOURS
// affiché, désactivé avec sa raison (à jour, lecture seule, hors connexion).
// Au téléphone, le bouton passe sous le texte, pleine largeur.
export default function BandeauSalon({ reco, connecte, enCours, onPublier, onFusionner }: {
  reco: Reco;
  connecte: boolean;
  enCours: boolean;
  onPublier: () => void;
  onFusionner: () => void;
}) {
  const t = useTraduction().recosDiscord;
  const langue = useLangue();
  const lien = reco.lien;
  const etat = etatAffiche(reco);
  if (!lien || !etat) return null;
  const conflit = etat === 'conflit';
  const raison = conflit ? null : raisonPublier(reco, connecte);
  const date = formatDateHeure(new Date(lien.base.date), langue, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div
      data-bandeau-salon={lien.salonId}
      className={`flex flex-col gap-2 rounded-t-xl border border-b-0 border-border-soft px-3 py-2 text-xs lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-3 ${
        conflit ? 'bg-warn-soft' : 'bg-panel2'
      }`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 lg:flex-1">
        <span className="min-w-0 truncate text-ink-dim">{lien.nomServeur} ›</span>
        <span className="font-semibold text-ink">#{lien.nomSalon}</span>
        <PastilleEtat etat={etat} />
        <span className="text-ink-dim">{t.versionDu(date)} · {t.etatsPhrase[etat]}</span>
      </div>
      {conflit ? (
        <Bouton onClick={onFusionner} disabled={enCours} fond="plein" ton="accent" taille="sm" icone={<GitMerge size={13} />}
          libelle={t.fusionner} className="max-lg:w-full max-lg:justify-center" />
      ) : (
        <Bouton onClick={onPublier} disabled={!!raison || enCours} title={raison ? t.raisonsPublier[raison] : undefined}
          fond="plein" ton="accent" taille="sm" icone={<Send size={13} />} libelle={t.publier} className="max-lg:w-full max-lg:justify-center" />
      )}
    </div>
  );
}

// Les recommandations en conflit, EN TÊTE de la page, quelles que soient la vue et la
// provenance : une fenêtre de fusion fermée se rouvre d'ici. Rien sans conflit.
export function BandeauConflits({ recos, onResoudre }: { recos: Reco[]; onResoudre: () => void }) {
  const t = useTraduction().recosDiscord;
  const conflits = recos.filter((r) => r.lien?.enAttente);
  if (!conflits.length) return null;
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-xl border border-bad/40 bg-bad-soft px-3 py-2.5 text-sm lg:flex-row lg:items-center lg:gap-3" data-bandeau-conflits>
      <div className="flex min-w-0 items-start gap-2 lg:flex-1">
        <TriangleAlert size={16} className="mt-0.5 flex-none text-bad" aria-hidden />
        <p className="min-w-0 text-ink">
          <b>{t.conflits.titre(conflits.length)}</b>{' '}
          <span className="text-ink-dim">{conflits.map((r) => `${r.name ? `${r.name} ` : ''}(#${r.lien!.nomSalon})`).join(', ')}</span>
        </p>
      </div>
      <Bouton onClick={onResoudre} fond="plein" ton="accent" icone={<GitMerge size={14} />} libelle={t.conflits.resoudre(conflits.length)} className="max-lg:w-full max-lg:justify-center" />
    </div>
  );
}
