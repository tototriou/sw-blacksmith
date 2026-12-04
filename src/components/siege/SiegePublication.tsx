// Siège › Statistiques › « Publier sur Discord » (application de bureau, relevés du
// plugin) : les sièges partent dans un salon `blacksmith-siege…`, où les membres sans
// plugin les lisent (docs/02-app/siege/statistiques.md § « Les sièges sur Discord »).
//
// ⚠️ **Ce que fera le clic est dit d'avance**, siège par siège (`etatDePublication`) :
// pas encore sur Discord, plus complet que celui du salon (il le remplacera), ou déjà
// aussi complet — celui-là ne part pas : le service le refuserait.
// ⚠️ Pas connecté : on se connecte DANS la fenêtre, comme pour le compte rendu.

import { useEffect, useId, useMemo, useState } from 'react';
import { ExternalLink, Hash, Send } from 'lucide-react';
import { useTraduction } from '../../hooks/useLangue';
import { useStickyState } from '../../hooks/useStickyState';
import type { UseDiscord } from '../../hooks/useDiscord';
import { salonsDeSieges, type IndexSieges } from '../../hooks/useSiegesDiscord';
import type { ResultatSiege } from '../../lib/discordClient';
import { etatDePublication, fichierDuSiege, type EtatPublication } from '../../lib/siegePublie';
import { TOUS_LES_SIEGES, type RelevesSiege, type SiegeReleve } from '../../lib/siegeStatistiques';
import { Bouton, Modale, Selecteur } from '../../ui';
import { ConnexionParCode } from './discord/DialoguesDiscord';

type Discord = Pick<UseDiscord, 'etat' | 'connecter' | 'validerCode' | 'annulerCode' | 'publierSiege'>;
type Issue = 'envoi' | ResultatSiege;

// Les sièges que la fenêtre publie : le siège choisi, ou tous sur « Tous les sièges ».
export const siegesAPublier = (releves: RelevesSiege, matchId: number): SiegeReleve[] =>
  matchId === TOUS_LES_SIEGES ? releves.sieges : releves.sieges.filter((x) => x.matchId === matchId);

export default function FenetrePublierSieges({
  releves,
  matchId,
  discord,
  index,
  onRelire,
  libelleSiege,
  onClose,
}: {
  releves: RelevesSiege;
  matchId: number;
  discord: Discord;
  index: IndexSieges;
  onRelire: () => void;
  libelleSiege: (x: SiegeReleve) => string;
  onClose: () => void;
}) {
  const d = useTraduction().siegeStats.surDiscord;
  const id = useId();
  const [salon, setSalon] = useStickyState<string | null>('siege.publier.salon', null);
  const [issues, setIssues] = useState<ReadonlyMap<number, Issue>>(new Map());
  const sieges = useMemo(() => siegesAPublier(releves, matchId), [releves, matchId]);
  const ecrire = useMemo(() => salonsDeSieges(index).filter((c) => c.ecrire), [index]);
  const choisi = ecrire.find((c) => c.id === salon) ?? null;
  // Un salon retenu qui n'est plus permis : le premier où écrire.
  useEffect(() => {
    if (index.etat === 'pret' && !choisi && ecrire[0]) setSalon(ecrire[0].id);
  }, [index.etat, choisi, ecrire, setSalon]);
  const etats = new Map(sieges.map((x) => [x.matchId, etatDePublication(x, choisi?.sieges.find((e) => e.matchId === x.matchId))]));
  const enCours = [...issues.values()].includes('envoi');
  const connecte = !['inactif', 'code'].includes(discord.etat.statut);
  const aPublier = sieges.filter((x) => etats.get(x.matchId) !== 'deja');

  const publier = async () => {
    if (!choisi) return;
    for (const x of aPublier) {
      setIssues((m) => new Map(m).set(x.matchId, 'envoi'));
      const r = await discord.publierSiege(choisi.id, fichierDuSiege(releves, x));
      setIssues((m) => new Map(m).set(x.matchId, r));
      // La session échue éteint Discord : les suivants attendent la reconnexion.
      if (r.type === 'non-connecte' || r.type === 'refuse' || r.type === 'bot-sans-droit') break;
    }
    // Les états de la liste suivent ce que le salon porte désormais.
    onRelire();
  };

  const raison = !connecte ? d.horsConnexionCourt : !choisi ? d.choisirSalon : aPublier.length === 0 ? d.rienAPublier : null;
  return (
    <Modale
      onClose={onClose}
      labelledBy={id}
      titre={d.titrePublier}
      croix
      largeur="max-w-[640px]"
      actions={
        <>
          <Bouton libelle={d.fermer} fond="vide" trait="plein" onClick={onClose} />
          <Bouton
            libelle={enCours ? d.envoi : d.envoyer}
            icone={<Send size={14} aria-hidden="true" />}
            ton="accent"
            fond="plein"
            disabled={raison !== null || enCours}
            title={raison ?? d.publierAide}
            onClick={() => void publier()}
          />
        </>
      }
    >
      <CorpsPublicationSieges
        sieges={sieges}
        etats={etats}
        issues={issues}
        discord={discord}
        index={index}
        salon={choisi?.id ?? null}
        onSalon={setSalon}
        libelleSiege={libelleSiege}
      />
    </Modale>
  );
}

// Le corps : l'état de Discord et le salon, puis chaque siège, ce que fera la
// publication et ce qu'elle a fait. Exporté pour les tests de rendu : la modale,
// montée dans `<body>`, ne se rend pas côté serveur.
export function CorpsPublicationSieges({
  sieges,
  etats,
  issues,
  discord,
  index,
  salon,
  onSalon,
  libelleSiege,
}: {
  sieges: SiegeReleve[];
  etats: ReadonlyMap<number, EtatPublication>;
  issues: ReadonlyMap<number, Issue>;
  discord: Pick<Discord, 'etat' | 'connecter' | 'validerCode' | 'annulerCode'>;
  index: IndexSieges;
  salon: string | null;
  onSalon: (id: string) => void;
  libelleSiege: (x: SiegeReleve) => string;
}) {
  const textes = useTraduction();
  const d = textes.siegeStats.surDiscord;
  const statut = discord.etat.statut;
  const ecrire = salonsDeSieges(index).filter((c) => c.ecrire);
  return (
    <div className="flex flex-col gap-4" data-publication-sieges>
      <p className="text-xs text-ink-dim">{d.aidePublier}</p>
      {/* Hauteur réservée : l'état de Discord change sans faire sauter la liste. */}
      <div className="flex min-h-[4.5rem] flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-panel2 px-3 py-2 text-xs text-ink-dim" data-etat-discord={statut}>
        {statut === 'code' ? (
          <ConnexionParCode discord={discord} />
        ) : statut === 'inactif' ? (
          <>
            <span className="min-w-0 flex-1 basis-56">{d.horsConnexionPublier}</span>
            <Bouton taille="sm" icone={<Hash size={13} />} libelle={textes.recosDiscord.connexion.bouton} onClick={() => discord.connecter()} data-connexion-discord />
          </>
        ) : index.etat === 'echec' ? (
          <span>{index.echec === 'limite' ? d.limite : d.echec}</span>
        ) : index.etat !== 'pret' ? (
          <span>{d.lecture}</span>
        ) : ecrire.length === 0 ? (
          <span>{d.aucunSalonEcriture}</span>
        ) : (
          <label className="flex min-w-[12rem] flex-1 flex-col gap-1">
            <span className="label">{d.salon}</span>
            <Selecteur aria-label={d.salon} value={salon ?? ''} onChange={(e) => onSalon(e.target.value)}>
              {ecrire.map((c) => (
                <option key={c.id} value={c.id}>
                  {d.salonSource(c.nom, c.serveur)}
                </option>
              ))}
            </Selecteur>
          </label>
        )}
      </div>

      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border" data-sieges-a-publier>
        {sieges.map((x) => {
          const issue = issues.get(x.matchId);
          const etat = etats.get(x.matchId) ?? 'nouveau';
          return (
            <li key={x.matchId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2" data-siege={x.matchId} data-etat={etat}>
              <span className="min-w-0 truncate text-sm text-ink">{libelleSiege(x)}</span>
              <span className="text-xs">
                {issue === undefined ? (
                  <span className={etat === 'deja' ? 'text-ink-dim' : 'text-ink'}>{d.etats[etat]}</span>
                ) : issue === 'envoi' ? (
                  <span className="text-ink-dim">{d.envoi}</span>
                ) : issue.type === 'publie' ? (
                  <span className="flex flex-wrap items-center gap-2 text-good" data-issue="publie">
                    {issue.remplaces > 0 ? d.issues.complete : d.issues.publie}
                    <Bouton href={issue.lien} nouvelOnglet taille="sm" fond="vide" icone={<ExternalLink size={13} aria-hidden="true" />} libelle={d.ouvrir} />
                  </span>
                ) : (
                  <span className="text-bad" data-issue={issue.type}>
                    {d.issues[issue.type === 'moins-complet' ? 'moinsComplet' : issue.type === 'non-connecte' ? 'nonConnecte' : issue.type === 'bot-sans-droit' ? 'botSansDroit' : issue.type]}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
