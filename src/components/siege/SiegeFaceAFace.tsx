// Siège › Statistiques › Détail : un combat cliqué ouvre son FACE-À-FACE, en trois
// onglets (décision de l'utilisateur) — la même offense contre la même défense, la
// même offense contre toute défense, toute offense contre la même défense
// (docs/02-app/siege/statistiques.md § « Une offense contre une défense »). Le
// calcul : `faceAFace` de src/lib/siegeStatistiques.ts.
//
// ⚠️ **Une fenêtre qu'on consulte** : la croix pour sortir, aucune action.
// ⚠️ **Rien n'y bouge sous le doigt** : changer d'onglet, de portée ou de page
// change des chiffres et des cartes, jamais leur place — l'aide de chaque onglet
// a sa hauteur réservée (les trois superposées, une seule visible), la BOÎTE a
// une hauteur fixe et le pager reste en tête de la liste ; la fenêtre ne se
// recentre pas. La liste n'a pas de défilement à elle : seul le corps de la
// fenêtre défile, quand l'écran est trop bas (au doigt).

import { useId, useMemo, useRef, useState } from 'react';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { formatNombre } from '../../i18n/format';
import { idCanoniqueCollab } from '../../lib/monsterForms';
import {
  FACE_A_FACE_PAR_PAGE,
  FILTRE_VIDE,
  faceAFace,
  filtrerGroupes,
  nomDuJoueur,
  pagesDeCombats,
  type AngleFaceAFace,
  type AttaqueSiege,
  type FiltreSiege,
  type InfoGuilde,
  type SiegeReleve,
} from '../../lib/siegeStatistiques';
import { Modale, Onglets, Segmented } from '../../ui';
import Pager from '../account/Pager';
import { CarteCombat } from './SiegeCombat';
import { Equipe, Tuile, type ParCom2us } from './SiegeStatsElements';

export type PorteeFaceAFace = 'siege' | 'tous';
// Les combats de toute la guilde, ou ceux du membre qui a mené le combat ouvert.
export type QuiFaceAFace = 'guilde' | 'joueur';
const ANGLES: AngleFaceAFace[] = ['duel', 'offense', 'defense'];

interface Props {
  combat: AttaqueSiege;
  // Le siège du combat (« Ce siège »), et tous les sièges relevés.
  siege: SiegeReleve;
  sieges: SiegeReleve[];
  maGuilde: number;
  guildes: Map<number, InfoGuilde>;
  parCom2us: ParCom2us;
  libelleSiege: (x: SiegeReleve) => string;
}

export default function FenetreFaceAFace({ onClose, ...props }: Props & { onClose: () => void }) {
  const f = useTraduction().siegeStats.faceAFace;
  const id = useId();
  return (
    // Très large (demande de l'utilisateur) : les combats s'y lisent sur
    // quatre colonnes à la souris ; au doigt, la boîte prend l'écran et une
    // seule. ⚠️ **Hauteur FIXE** (comme FenetreRunesExclues.tsx) : la liste n'a
    // plus de défilement à elle (demande de l'utilisateur), c'est la boîte qui
    // garde sa taille — une page plus courte, un filtre, un autre onglet ne la
    // recentrent pas, rien ne bouge sous le doigt.
    <Modale onClose={onClose} labelledBy={id} titre={f.titre} croix largeur="max-w-[1400px] h-[90dvh]">
      <FaceAFaceCorps {...props} />
    </Modale>
  );
}

// Le corps : les onglets, les deux équipes, l'aide de l'onglet, la portée, les
// chiffres de la guilde et du joueur, puis les combats par pages. Exporté pour
// les tests de rendu (la `Modale` ne rend rien côté serveur).
export function FaceAFaceCorps({
  combat,
  siege,
  sieges,
  maGuilde,
  guildes,
  parCom2us,
  libelleSiege,
  porteeDepart,
  angleDepart = 'duel',
  resultatDepart = 'tous',
  membreDepart = 'guilde',
}: Props & { porteeDepart?: PorteeFaceAFace; angleDepart?: AngleFaceAFace; resultatDepart?: FiltreSiege['resultat']; membreDepart?: QuiFaceAFace }) {
  const textes = useTraduction();
  const langue = useLangue();
  const s = textes.siegeStats;
  const f = s.faceAFace;
  const plusieurs = sieges.length > 1;
  const [angle, setAngle] = useState<AngleFaceAFace>(angleDepart);
  // Tous les sièges d'abord (décision de l'utilisateur, au choix dans la
  // fenêtre) : dans un seul siège, un même face-à-face revient rarement. La
  // portée vaut pour les trois onglets.
  const [portee, setPortee] = useState<PorteeFaceAFace>(porteeDepart ?? (plusieurs ? 'tous' : 'siege'));
  // Gagnés ou perdus (demande de l'utilisateur) : le filtre de la LISTE
  // seulement — les chiffres restent ceux de tous les combats, un WR sur les
  // seules victoires ne dirait rien. Il vaut pour les trois onglets.
  const [resultat, setResultat] = useState<FiltreSiege['resultat']>(resultatDepart);
  // Toute la guilde ou le membre (demande de l'utilisateur) : le filtre de la
  // LISTE seulement, lui aussi — les deux tuiles montrent déjà l'une et l'autre.
  // Toute la guilde d'abord, même ouverte depuis le détail d'un membre.
  const [qui, setQui] = useState<QuiFaceAFace>(membreDepart);
  const [page, setPage] = useState(0);
  const liste = useRef<HTMLDivElement>(null);
  // Une collaboration et sa version SW sont le même monstre (Satoru Gojo, Werner).
  const ff = useMemo(
    () => faceAFace(portee === 'tous' ? sieges : [siege], combat, maGuilde, (id) => idCanoniqueCollab(id, parCom2us.get(id)?.jumeauCollab), angle),
    [portee, sieges, siege, combat, maGuilde, parCom2us, angle],
  );
  // ⚠️ Un attaquant inconnu (`ff.joueur` null) n'a pas de combats à lui : le
  // choix du membre reste affiché, désactivé, et la liste reste celle de la guilde.
  const membreConnu = ff?.joueur != null;
  const retenus = useMemo(
    () => (ff ? filtrerGroupes(ff.combats, { ...FILTRE_VIDE, resultat }, qui === 'joueur' && ff.joueur ? combat.attaquant : null) : []),
    [ff, resultat, qui, combat.attaquant],
  );
  const pages = useMemo(() => pagesDeCombats(retenus, FACE_A_FACE_PAR_PAGE), [retenus]);
  const nbRetenus = useMemo(() => retenus.reduce((n, g) => n + g.attaques.length, 0), [retenus]);
  if (!ff || !combat.monstres) return null;
  const courante = Math.min(page, Math.max(0, pages.length - 1));
  // Le corps de la fenêtre a pu défiler (au doigt) : la nouvelle page se lit
  // depuis son en-tête.
  const changerPage = (p: number) => {
    setPage(p);
    liste.current?.scrollIntoView({ block: 'nearest' });
  };
  const taux = (t: number | null) => (t === null ? '—' : `${formatNombre(t, langue, { maximumFractionDigits: 0 })} %`);
  const detail = (b: typeof ff.guilde) => s.bilanCombats(b.n, b.victoires, b.defaites, null);
  const nom = nomDuJoueur(siege, combat.attaquant) || s.joueurInconnu;
  // L'équipe qui ne compte pas dans l'onglet (« n'importe laquelle ») pâlit,
  // à sa place : rien ne bouge d'un onglet à l'autre.
  const equipe = (ids: number[], libre: boolean, cote: 'attaque' | 'defense') => (
    <span className={`transition-opacity ${libre ? 'opacity-40' : ''}`} title={libre ? f.nImporteLaquelle : undefined} data-equipe-libre={libre ? cote : undefined}>
      <Equipe ids={ids} parCom2us={parCom2us} taille={40} />
    </span>
  );

  return (
    <div className="flex flex-col gap-3" data-face-a-face-corps data-angle={angle}>
      <Onglets<AngleFaceAFace>
        aria-label={f.ongletsAria}
        valeur={angle}
        onChange={(a) => {
          setAngle(a);
          changerPage(0);
        }}
        options={ANGLES.map((a) => ({ cle: a, libelle: f.onglets[a] }))}
      />
      <div className="flex flex-wrap items-center gap-2">
        {equipe(combat.monstres.attaque, angle === 'defense', 'attaque')}
        <span className="text-xs text-ink-dimmer">{s.versus}</span>
        {equipe(combat.monstres.defense, angle === 'offense', 'defense')}
      </div>
      {/* Les trois aides superposées dans la même case : elle prend la hauteur
          de la plus longue, et changer d'onglet ne décale rien. */}
      <div className="grid text-xs text-ink-dim">
        {ANGLES.map((a) => (
          <p key={a} className={`[grid-area:1/1] ${a === angle ? '' : 'invisible'}`} aria-hidden={a === angle ? undefined : true}>
            {f.aides[a]}
          </p>
        ))}
      </div>
      {/* La portée, le résultat et qui : côte à côte quand ils tiennent, l'un
          sous l'autre au doigt. Le nom du membre a une longueur variable : le
          `Segmented` choisit sa forme lui-même (automatique). */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <Segmented<PorteeFaceAFace>
          value={portee}
          onChange={(p) => {
            setPortee(p);
            changerPage(0);
          }}
          options={[
            { key: 'siege', label: f.portee.siege, hint: libelleSiege(siege) },
            { key: 'tous', label: f.portee.tous, disabled: !plusieurs, hint: plusieurs ? undefined : f.unSeulSiege },
          ]}
        />
        <Segmented<FiltreSiege['resultat']>
          value={resultat}
          onChange={(r) => {
            setResultat(r);
            changerPage(0);
          }}
          options={[
            { key: 'tous', label: s.filtres.resultat.tous },
            { key: 'victoires', label: s.filtres.resultat.victoires },
            { key: 'defaites', label: s.filtres.resultat.defaites },
          ]}
        />
        <Segmented<QuiFaceAFace>
          value={membreConnu ? qui : 'guilde'}
          onChange={(q) => {
            setQui(q);
            changerPage(0);
          }}
          options={[
            { key: 'guilde', label: f.touteLaGuilde },
            { key: 'joueur', label: nom, disabled: !membreConnu, hint: membreConnu ? f.sesCombats : f.attaquantInconnu },
          ]}
        />
      </div>
      {/* La guilde, puis l'attaquant du combat ouvert : ses combats à lui ;
          inconnu, pas de chiffres (ils mêleraient tous les attaquants inconnus). */}
      <div className="grid grid-cols-2 gap-3 rounded-lg bg-panel2 px-3 py-2" data-face-a-face-chiffres>
        <Tuile libelle={f.guilde} valeur={`${f.wr} ${taux(ff.guilde.taux)}`} detail={detail(ff.guilde)} />
        {ff.joueur ? (
          <Tuile libelle={nom} valeur={`${f.wr} ${taux(ff.joueur.taux)}`} detail={detail(ff.joueur)} />
        ) : (
          <Tuile libelle={nom} valeur="—" detail={f.attaquantInconnu} />
        )}
      </div>
      <div ref={liste} className="flex min-h-8 scroll-mt-4 items-center gap-2">
        <span className="label text-ink-dim">{f.combats(nbRetenus)}</span>
        <div className="ml-auto">{pages.length > 1 && <Pager page={courante} pageCount={pages.length} onChange={changerPage} />}</div>
      </div>
      <div className="flex flex-col gap-3" data-face-a-face-combats>
        {/* Aucun combat ne passe le filtre : la phrase du détail, dans la même hauteur. */}
        {nbRetenus === 0 && <p className="text-sm text-ink-dim">{s.filtres.aucunCombat}</p>}
        {(pages[courante] ?? []).map(({ groupe: g, attaques, suite }) => (
          <div key={g.siege.matchId}>
            {portee === 'tous' && (
              <h3 className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-sm text-ink">
                <span className="font-semibold">{libelleSiege(g.siege)}</span>
                {suite && <span className="text-xs text-ink-dim">({s.suite})</span>}
              </h3>
            )}
            {/* Le pas des cartes du détail : autant de colonnes qu'il en tient ;
                jamais plus large que la boîte (un téléphone étroit). */}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(19rem,100%),1fr))] gap-2" data-face-a-face-grille>
              {attaques.map((x) => (
                <CarteCombat key={`${x.t}-${x.attaquant}-${x.defenseur}`} combat={x} siege={g.siege} guildes={guildes} parCom2us={parCom2us} avecAttaquant actuel={x === combat} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
