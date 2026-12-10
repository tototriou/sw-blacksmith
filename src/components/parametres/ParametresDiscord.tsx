import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Hash, LogOut, RefreshCw, Search, Star } from 'lucide-react';
import { useTraduction } from '../../hooks/useLangue';
import type { UseDiscord } from '../../hooks/useDiscord';
import {
  basculerSalonFavori, basculerSalonMasque, basculerServeurMasque, reafficherTousLesSalons, useReglagesDiscord,
} from '../../hooks/useReglagesDiscord';
import type { ServeurEcriture } from '../../lib/discordClient';
import { estMasque, reunirSalons, salonsAffiches, type FiltreSalons, type PreferencesSalons, type ServeurRegle } from '../../lib/salonsDiscord';
import { Bouton, BoutonIcone, Champ, Segmented } from '../../ui';
import { ConnexionParCode } from '../siege/discord/DialoguesDiscord';

// Paramètres › Discord (`#/parametres/discord`) : le compte Discord, puis les
// salons de chaque serveur commun avec le bot, à mettre en favori ou à masquer
// des listes de publication
// (docs/02-app/transverse/feat-navigation/parametres-discord.md).
//
// ⚠️ Les salons se lisent par deux routes du service : `salons-ecriture` (tous
// les salons de texte où le membre publie un compte rendu ou un siège) et
// `tout`, que la page lit déjà (les salons `blacksmith-reco…`, lecture seule
// comprise). Rien n'est lu tant que Discord n'est pas activé.

type Discord = Pick<UseDiscord, 'etat' | 'connecter' | 'deconnecter' | 'actualiser' | 'validerCode' | 'annulerCode' | 'salonsEcriture'>;

export default function ParametresDiscord({ discord, ecritureDepart }: {
  discord: Discord;
  // Les salons déjà lus (tests de rendu, où aucun effet ne tourne).
  ecritureDepart?: ServeurEcriture[];
}) {
  const textes = useTraduction();
  const t = textes.parametres.discord;
  const reglages = useReglagesDiscord();
  const statut = discord.etat.statut;
  const horsConnexion = statut === 'inactif' || statut === 'code';
  const [ecriture, setEcriture] = useState<'lecture' | 'echec' | ServeurEcriture[]>(ecritureDepart ?? 'lecture');
  const [tour, setTour] = useState(0);
  const { salonsEcriture } = discord;
  useEffect(() => {
    if (horsConnexion || ecritureDepart) return;
    let vivant = true;
    void salonsEcriture().then((r) => {
      if (vivant) setEcriture(r.ok ? r.valeur : 'echec');
    });
    return () => {
      vivant = false;
    };
  }, [horsConnexion, salonsEcriture, ecritureDepart, tour]);

  const serveurs = useMemo(
    () => reunirSalons(Array.isArray(ecriture) ? ecriture : [], discord.etat.sources?.serveurs ?? []),
    [ecriture, discord.etat.sources],
  );
  const nMasques = reglages.masques.length + reglages.serveursMasques.length;

  return (
    <div className="flex flex-col gap-5" data-parametres-discord>
      <section>
        <span className="mb-2 block label">{t.blocCompte}</span>
        {/* Hauteur réservée : l'état de Discord change sans faire sauter la liste. */}
        <div className="flex min-h-[4rem] flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-panel px-4 py-3" data-etat-discord={statut}>
          {statut === 'code' ? (
            <ConnexionParCode discord={discord} />
          ) : horsConnexion ? (
            <>
              <span className="min-w-0 flex-1 basis-56 text-sm text-ink-dim">{t.horsConnexion}</span>
              <Bouton taille="sm" icone={<Hash size={13} />} libelle={textes.recosDiscord.connexion.bouton} onClick={() => discord.connecter()} data-connexion-discord />
            </>
          ) : (
            <>
              <span className="h-2 w-2 flex-none rounded-full bg-good" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-ink">{discord.etat.utilisateur ? t.connecteComme(discord.etat.utilisateur.nom) : t.lecture}</div>
                <div className="text-micro text-ink-dim">{t.resume(reglages.favoris.length, nMasques)}</div>
              </div>
              <div className="flex flex-none gap-2">
                <Bouton
                  taille="sm"
                  icone={<RefreshCw size={12} />}
                  libelle={t.actualiser}
                  disabled={statut === 'lecture'}
                  onClick={() => {
                    setEcriture('lecture');
                    setTour((n) => n + 1);
                    void discord.actualiser();
                  }}
                />
                <BoutonIcone icone={<LogOut size={14} />} libelle={textes.recosDiscord.compte.deconnecter} cadre onClick={() => void discord.deconnecter()} />
              </div>
            </>
          )}
        </div>
      </section>

      {!horsConnexion && (
        <section>
          <span className="mb-2 block label">{t.blocSalons}</span>
          <p className="mb-3 text-xs leading-snug text-ink-dim">{t.salonsAide}</p>
          {ecriture === 'lecture' ? (
            <p className="text-sm text-ink-dim">{t.lecture}</p>
          ) : ecriture === 'echec' ? (
            <p className="text-sm text-ink-dim">{t.echec}</p>
          ) : serveurs.length === 0 ? (
            <p className="text-sm text-ink-dim">{t.aucunServeur}</p>
          ) : (
            <ListeSalons serveurs={serveurs} reglages={reglages} />
          )}
          {nMasques > 0 && (
            <Bouton className="mt-3" taille="sm" fond="vide" trait="aucun" icone={<Eye size={12} />} libelle={t.toutReafficher} onClick={reafficherTousLesSalons} />
          )}
        </section>
      )}
    </div>
  );
}

// La recherche, le filtre, puis une carte par serveur. Exportée pour les tests.
export function ListeSalons({ serveurs, reglages }: { serveurs: ServeurRegle[]; reglages: PreferencesSalons }) {
  const t = useTraduction().parametres.discord;
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState<FiltreSalons>('tous');
  const tous = serveurs.flatMap((g) => g.salons.map((c) => ({ g, c })));
  const nFavoris = tous.filter(({ c }) => reglages.favoris.includes(c.salonId)).length;
  const nMasques = tous.filter(({ g, c }) => estMasque(reglages, g.serveurId, c.salonId)).length;
  const affiches = salonsAffiches(serveurs, reglages, filtre, recherche);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Champ
          classNameConteneur="min-w-[12rem] flex-1"
          icone={<Search size={14} />}
          placeholder={t.recherche}
          aria-label={t.recherche}
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
        />
        <Segmented<FiltreSalons>
          options={[
            { key: 'tous', label: `${t.filtres.tous} ${tous.length}` },
            { key: 'favoris', label: `${t.filtres.favoris} ${nFavoris}` },
            { key: 'masques', label: `${t.filtres.masques} ${nMasques}` },
          ]}
          value={filtre}
          onChange={setFiltre}
        />
      </div>
      {affiches.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-dim">{t.aucun}</p>
      ) : (
        affiches.map((g) => <CarteServeur key={g.serveurId} serveur={g} reglages={reglages} />)
      )}
    </div>
  );
}

function CarteServeur({ serveur, reglages }: { serveur: ServeurRegle; reglages: PreferencesSalons }) {
  const t = useTraduction().parametres.discord;
  const serveurMasque = reglages.serveursMasques.includes(serveur.serveurId);
  return (
    <section className="rounded-xl border border-border bg-panel" data-serveur={serveur.serveurId}>
      <header className="flex items-center gap-3 border-b border-border/60 px-4 py-2">
        <span className={`min-w-0 flex-1 truncate text-sm font-semibold ${serveurMasque ? 'text-ink-dim' : 'text-ink'}`}>{serveur.nom}</span>
        <Bouton
          taille="sm"
          fond="vide"
          trait="aucun"
          icone={serveurMasque ? <Eye size={12} /> : <EyeOff size={12} />}
          libelle={serveurMasque ? t.afficherServeur : t.masquerServeur}
          onClick={() => basculerServeurMasque(serveur.serveurId)}
        />
      </header>
      {serveurMasque && <p className="border-b border-border/60 px-4 py-2 text-micro text-ink-dim">{t.serveurMasque}</p>}
      <ul className="divide-y divide-border/60">
        {serveur.salons.map((c) => {
          const favori = reglages.favoris.includes(c.salonId);
          const masque = estMasque(reglages, serveur.serveurId, c.salonId);
          return (
            <li key={c.salonId} className="flex items-center gap-2 px-2 py-1" data-salon={c.salonId} data-masque={masque || undefined}>
              <BoutonIcone
                icone={<Star size={14} className={favori ? 'fill-accent text-accent' : ''} />}
                libelle={favori ? t.retirerFavori(c.nom) : t.favori(c.nom)}
                aria-pressed={favori}
                onClick={() => basculerSalonFavori(c.salonId)}
              />
              <span className={`flex min-w-0 flex-1 items-baseline gap-2 ${masque ? 'opacity-50' : ''}`}>
                <span className="truncate text-sm text-ink">#{c.nom}</span>
                {c.usage !== 'autre' && <span className="flex-none text-micro text-accent-lisible">{t.usages[c.usage]}</span>}
                {!c.ecrire && <span className="flex-none text-micro text-ink-dim">{t.lectureSeule}</span>}
              </span>
              {masque && <span className="flex-none text-micro text-ink-dim">{t.masque}</span>}
              <BoutonIcone
                icone={reglages.masques.includes(c.salonId) ? <Eye size={14} /> : <EyeOff size={14} />}
                libelle={reglages.masques.includes(c.salonId) ? t.afficher(c.nom) : t.masquer(c.nom)}
                aria-pressed={reglages.masques.includes(c.salonId)}
                disabled={serveurMasque}
                onClick={() => basculerSalonMasque(c.salonId)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
