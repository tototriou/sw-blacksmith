// Siège › Statistiques : d'où viennent les sièges — les relevés du plugin, ou un
// salon `blacksmith-siege…` de Discord (docs/02-app/siege/statistiques.md § « Les
// sièges sur Discord »). La zone qui dit l'état de Discord quand aucun siège ne
// s'affiche encore, et le choix de la source.

import { Hash, RotateCw } from 'lucide-react';
import { useTraduction } from '../../hooks/useLangue';
import type { UseDiscord } from '../../hooks/useDiscord';
import type { IndexSieges, SalonDeSieges, SiegesDuSalon } from '../../hooks/useSiegesDiscord';
import { Bouton, Selecteur } from '../../ui';
import { ConnexionParCode } from './discord/DialoguesDiscord';

export const SOURCE_PLUGIN = 'plugin';

// Où en est la lecture des sièges sur Discord, quand la page n'en montre aucun :
// pas connecté (on se connecte ICI, la page revient aux statistiques), salons en
// lecture, aucun salon lisible, salon vide, sièges en chargement.
// ⚠️ Hauteur réservée : l'état change sans faire sauter ce qui suit.
export function ZoneDiscord({
  discord,
  index,
  salon,
  duSalon,
  onRelire,
}: {
  discord: Pick<UseDiscord, 'etat' | 'connecter' | 'validerCode' | 'annulerCode'>;
  index: IndexSieges;
  salon: SalonDeSieges | null;
  duSalon: SiegesDuSalon;
  onRelire: () => void;
}) {
  const textes = useTraduction();
  const d = textes.siegeStats.surDiscord;
  const statut = discord.etat.statut;
  const contenu =
    statut === 'code' ? (
      <ConnexionParCode discord={discord} />
    ) : statut === 'inactif' ? (
      <>
        <span className="min-w-0 flex-1 basis-56">{d.horsConnexion}</span>
        <Bouton taille="sm" icone={<Hash size={13} />} libelle={textes.recosDiscord.connexion.bouton} onClick={() => discord.connecter('statistiques')} data-connexion-discord />
      </>
    ) : index.etat === 'echec' ? (
      <>
        <span className="min-w-0 flex-1 basis-56">{index.echec === 'limite' ? d.limite : d.echec}</span>
        <Bouton taille="sm" fond="vide" trait="plein" icone={<RotateCw size={13} aria-hidden="true" />} libelle={d.reessayer} onClick={onRelire} />
      </>
    ) : index.etat !== 'pret' ? (
      <span>{d.lecture}</span>
    ) : !salon ? (
      <>
        <span className="min-w-0 flex-1 basis-56">{d.aucunSalon}</span>
        <Bouton taille="sm" fond="vide" trait="plein" href="#/bot-discord" libelle={d.guide} />
      </>
    ) : duSalon.total === 0 ? (
      <span>{d.aucunSiege(salon.nom)}</span>
    ) : duSalon.lus < duSalon.total ? (
      <span>{d.chargement(duSalon.lus, duSalon.total)}</span>
    ) : (
      <span>{d.illisibles(salon.nom)}</span>
    );
  return (
    <section className="flex flex-col gap-2" data-sieges-discord>
      <h2 className="label text-ink-dim">{d.titre}</h2>
      <div className="flex min-h-[4.5rem] flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-panel2 px-3 py-2 text-sm text-ink-dim" data-etat-discord={statut}>
        {contenu}
      </div>
    </section>
  );
}

// Le choix de la source, dès qu'il y en a plus d'une : les relevés du plugin
// (application de bureau), puis chaque salon de sièges lisible.
export function ChoixSource({
  pluginDisponible,
  salons,
  valeur,
  onChange,
}: {
  pluginDisponible: boolean;
  salons: SalonDeSieges[];
  valeur: string;
  onChange: (source: string) => void;
}) {
  const d = useTraduction().siegeStats.surDiscord;
  if (salons.length + (pluginDisponible ? 1 : 0) < 2) return null;
  return (
    <label className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-dim" data-choix-source>
      <span className="label">{d.source}</span>
      <Selecteur aria-label={d.source} value={valeur} onChange={(e) => onChange(e.target.value)}>
        {pluginDisponible && <option value={SOURCE_PLUGIN}>{d.mesReleves}</option>}
        {salons.map((c) => (
          <option key={c.id} value={c.id}>
            {d.salonSource(c.nom, c.serveur)}
          </option>
        ))}
      </Selecteur>
    </label>
  );
}
