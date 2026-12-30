import { NumberField } from '../../ui';
import { useTraduction } from '../../hooks/useLangue';
import { formatNombre } from '../../i18n/format';

// Les stats d'un monstre en parties : Base | Runes | Lead | Invoc. | Total.
// Un seul tableau pour l'adversaire de la fenêtre « Dégâts réels »
// (SaisieAdversaire.tsx) et pour les fiches du Calculateur de dégâts
// (calculateur/FicheMonstre.tsx). Il ne calcule rien : chaque appelant lui
// donne ses lignes, déjà chiffrées par son propre calcul.
//
// ⚠️ **Chaque nom de colonne est centré sur ce qu'il coiffe** (demande de
// l'utilisateur) : le champ d'une colonne saisie, le nombre d'une colonne
// lue. L'en-tête, le champ et le nombre sont tous centrés dans la cellule ;
// un nom calé à gauche se lisait au-dessus du bouton « − » du champ, pas de
// sa valeur. `tests/rendu/tableau-stats.test.ts` mesure cet alignement au
// navigateur.

export interface LigneDeStats {
  // Le repère de la rangée, et le nom de la stat dans les mots du jeu.
  cle: string;
  nom: string;
  base: number;
  // Présent : la base se saisit (l'adversaire, dont on ne connaît pas
  // toujours le monstre). Absent : elle vient du monstre choisi et se lit.
  surBase?: (valeur: number) => void;
  baseAria?: string;
  // Le champ de la colonne « Runes » : le « + » de la fiche du jeu.
  // `enTotal` : une stat que le jeu ne montre qu'en total (Tx critiq., Dgts
  // critiq.). Son champ, à cheval sur Base et Runes, porte ce total.
  saisie: number;
  surSaisie: (valeur: number) => void;
  saisieAria: string;
  enTotal?: boolean;
  min?: number;
  pas: number;
  // Une stat en pourcentage : le suffixe de son champ, et la forme de ses
  // nombres lus (« 24 % »), écrite par le dictionnaire de l'appelant.
  suffixe?: string;
  forme?: (nombre: string) => string;
  // Ce que le lead et les compétences d'invocateur ajoutent, puis le total.
  lead: number;
  invocateur: number;
  total: number;
  totalAria: string;
}

export interface ColonnesDeStats {
  base: string;
  runes: string;
  lead: string;
  invocateur: string;
  total: string;
}

// Les colonnes Lead et Invoc. : toujours là, jamais (leur part reste dans le
// total, que l'appelant explique sous le tableau), ou selon la largeur que le
// tableau reçoit.
export type PartsDuTableau = 'visibles' | 'masquees' | 'selonLaPlace';

// `selonLaPlace` : sous cette largeur de tableau, cinq colonnes ne tiennent
// plus avec un champ. Requête de conteneur : la fiche du calculateur a la même
// largeur au téléphone et dans une fenêtre d'ordinateur étroite.
const PART_SELON_LA_PLACE = 'hidden @[25rem]:table-cell';

// Les colonnes du tableau `selonLaPlace` aux champs étroits, en parts de sa
// largeur, à trois puis à cinq colonnes de nombres (100 % dans les deux cas).
// ⚠️ Fixées (`table-fixed`) : dans un tableau qui prend la largeur de sa
// place, une colonne libre suit la longueur de ses nombres. Un total passé à
// six chiffres, ou la part d'un lead qu'on vient de choisir, déplaçait de 7 px
// le champ où l'on tapait.
const COLONNES_FIXES = {
  nom: 'w-[22%] @[25rem]:w-[17%]',
  base: 'w-[22%] @[25rem]:w-[13%]',
  runes: 'w-[30%] @[25rem]:w-[20%]',
  part: 'w-[16%]',
  total: 'w-[26%] @[25rem]:w-[18%]',
};
const COLONNES_LIBRES = { nom: '', base: '', runes: '', part: '', total: '' };

export default function TableauStatsEnParties({
  lignes,
  colonnes,
  compact,
  parts,
  ajuste = false,
  repere,
}: {
  lignes: readonly LigneDeStats[];
  colonnes: ColonnesDeStats;
  // Champs étroits, sans leurs boutons − / + : le téléphone, une colonne étroite.
  compact: boolean;
  parts: PartsDuTableau;
  // Le tableau prend la largeur de son contenu, et non celle de sa place.
  ajuste?: boolean;
  // L'attribut de repérage posé sur chaque rangée, avec la clé de sa stat.
  repere: string;
}) {
  const textes = useTraduction();
  const cellule = compact ? 'px-1 py-1.5' : 'px-2 py-1.5';
  const largeurChamp = compact ? 'w-[4.25rem]' : 'w-32';
  const part = parts === 'selonLaPlace' ? PART_SELON_LA_PLACE : '';
  const fixe = compact && parts === 'selonLaPlace';
  const largeur = fixe ? COLONNES_FIXES : COLONNES_LIBRES;
  const largeurPart = compact ? largeur.part : 'w-24';
  const nombre = (n: number, forme?: (nombre: string) => string) => {
    const lu = formatNombre(Math.round(n), textes.codeLangue);
    return forme ? forme(lu) : lu;
  };
  const enPlus = (n: number, forme?: (nombre: string) => string) => (n > 0 ? `+${nombre(n, forme)}` : '—');
  return (
    <div className={parts === 'selonLaPlace' ? '@container' : undefined}>
      <div className={`overflow-hidden rounded-md border border-border ${ajuste ? 'w-fit' : ''}`}>
        <table className={`w-full text-sm ${fixe ? 'table-fixed' : ''}`}>
          <thead className="bg-panel2 text-micro uppercase tracking-wider text-ink-dim">
            <tr>
              <th className={`${cellule} ${largeur.nom}`} />
              <th className={`${cellule} ${largeur.base} text-center font-semibold`} data-colonne="base">{colonnes.base}</th>
              <th className={`${cellule} ${largeur.runes} text-center font-semibold`} data-colonne="runes">{colonnes.runes}</th>
              {parts !== 'masquees' && <th className={`${cellule} ${largeurPart} ${part} text-center font-semibold`} data-colonne="lead">{colonnes.lead}</th>}
              {parts !== 'masquees' && <th className={`${cellule} ${largeurPart} ${part} text-center font-semibold`} data-colonne="invocateur">{colonnes.invocateur}</th>}
              <th className={`${cellule} text-center font-semibold ${compact ? largeur.total : 'w-28'}`} data-colonne="total">{colonnes.total}</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => {
              const champ = (valeur: number, onChange: (v: number) => void, ariaLabel: string) => (
                <div className="flex justify-center">
                  <NumberField
                    value={valeur}
                    onChange={(v) => onChange(v ?? 0)}
                    min={l.min ?? 0}
                    step={l.pas}
                    boxWidth={largeurChamp}
                    sansBoutons={compact}
                    suffix={l.suffixe}
                    ariaLabel={ariaLabel}
                  />
                </div>
              );
              return (
                <tr key={l.cle} className="border-t border-border bg-panel" {...{ [repere]: l.cle }}>
                  <th scope="row" className={`${cellule} text-left text-xs font-normal text-ink-dim`}>{l.nom}</th>
                  {l.enTotal ? (
                    <td className={cellule} colSpan={2} data-colonne="total-saisi">{champ(l.saisie, l.surSaisie, l.saisieAria)}</td>
                  ) : (
                    <>
                      {l.surBase ? (
                        <td className={cellule} data-colonne="base">{champ(l.base, l.surBase, l.baseAria ?? '')}</td>
                      ) : (
                        <td className={`${cellule} text-center font-mono text-xs tabular-nums text-ink-dim`} data-colonne="base">{nombre(l.base)}</td>
                      )}
                      <td className={cellule} data-colonne="runes">{champ(l.saisie, l.surSaisie, l.saisieAria)}</td>
                    </>
                  )}
                  {parts !== 'masquees' && <td className={`${cellule} ${part} text-center font-mono text-xs tabular-nums text-good`} data-colonne="lead">{enPlus(l.lead, l.forme)}</td>}
                  {parts !== 'masquees' && <td className={`${cellule} ${part} text-center font-mono text-xs tabular-nums text-good`} data-colonne="invocateur">{enPlus(l.invocateur, l.forme)}</td>}
                  <td className={`${cellule} text-center font-mono font-semibold tabular-nums text-ink`} aria-label={l.totalAria} data-colonne="total">
                    {nombre(l.total, l.forme)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
