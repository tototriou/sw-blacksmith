import { ChangeEvent, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCopy, Eraser, Layers, Undo2, Upload } from 'lucide-react';
import { useTraduction } from '../../src/hooks/useLangue';
import { loadAccount } from '../../src/lib/accountStore';
import { parseAccountInventory } from '../../src/lib/importAccount';
import { EMPLACEMENTS, EMPLACEMENTS_VITESSE, BORNES, LigneArtefact, ObjectifSet, niveauScore } from '../../src/lib/objectifsCompte';
import {
  BRANCHES,
  CleBranche,
  CompteMesure,
  NIVEAUX_PAR_BRANCHE,
  PALIERS,
  PaliersProgression,
  RANGS,
  evaluerProgression,
  mesurerCompte,
  mesurerNiveau,
  positionNiveau,
  quantiteEtoiles,
} from '../../src/lib/progressionObjectifs';
import { nomBranche, nomNiveau, nomRang } from '../../src/components/account/nomsProgression';
import { FichesArtefacts, FichesRunes, aplat, usePourcent } from '../../src/components/account/VueObjectifs';
import { LignesArtefacts, ListeSets } from '../../src/components/ReglagesObjectifs';
import { Bouton, Onglets } from '../../src/ui';

// L'ATELIER DES PALIERS : on y écrit à la main, niveau par niveau, les paliers
// de la progression des objectifs, mesurés en direct sur un compte. Un outil de
// développement (servi par `npm run dev`), jamais construit pour le site.
// Voir docs/02-app/compte/feat-progression.md.
//
//  - Chaque changement s'enregistre seul dans src/lib/paliersProgression.json
//    (plugin `atelierPaliers` de vite.config.ts) ; l'app ouverte à côté le
//    relit aussitôt. « Annuler » revient en arrière, geste par geste.
//  - ⚠️ Le compte reste sur la machine : celui que l'app a gardé (IndexedDB,
//    même origine), ou un export choisi ici, lu dans la page.
//  - Les textes de l'atelier sont en français, en dur : c'est un outil du
//    dépôt, pas un écran de l'app.

type Choix = { branche: CleBranche; index: number };
type Enregistrement = 'enregistre' | 'en-cours' | 'erreur';

const HISTORIQUE_MAX = 100;
const copie = <T,>(v: T): T => structuredClone(v);

// Les ★ et ★★ d'un rang déclinés depuis son ★★★ : mêmes objectifs, un tiers
// puis deux tiers des quantités (`quantiteEtoiles`).
function declinerRang(p: PaliersProgression, branche: CleBranche, index: number): PaliersProgression {
  const { etoiles } = positionNiveau(index);
  if (etoiles === 0) return p;
  const plein = index - etoiles + 3;
  const suivant = copie(p);
  for (const e of [1, 2] as const) {
    const cible = plein - 3 + e;
    if (branche === 'efficience' || branche === 'vitesse') {
      suivant[branche][cible] = (p[branche][plein] as ObjectifSet[]).map((o) => ({
        ...o,
        cases: o.cases.map((c) => ({ ...c, quantite: quantiteEtoiles(c.quantite, e) })),
      }));
    } else {
      suivant[branche][cible] = (p[branche][plein] as LigneArtefact[]).map((l) => ({
        ...l,
        quantites: l.quantites.map((q) => q.map((x) => quantiteEtoiles(x, e))),
      }));
    }
  }
  return suivant;
}

function useCompte() {
  const [compte, setCompte] = useState<CompteMesure | null>(null);
  const [source, setSource] = useState('Recherche du compte gardé par l’app…');
  useEffect(() => {
    loadAccount()
      .then((rec) => {
        if (!rec) return setSource('Aucun compte gardé par l’app : choisis un export.');
        setCompte(mesurerCompte(rec.runes, rec.artifacts));
        setSource(`Compte gardé par l’app${rec.wizardName ? ` (${rec.wizardName})` : ''}.`);
      })
      .catch(() => setSource('Compte de l’app illisible : choisis un export.'));
  }, []);
  return { compte, source, setCompte, setSource };
}

export default function Atelier() {
  const t = useTraduction();
  const pourcent = usePourcent();
  const { compte, source, setCompte, setSource } = useCompte();
  const [paliers, setPaliers] = useState<PaliersProgression>(() => copie(PALIERS));
  const [historique, setHistorique] = useState<PaliersProgression[]>([]);
  const [choix, setChoix] = useState<Choix>({ branche: 'efficience', index: 0 });
  const [enregistrement, setEnregistrement] = useState<Enregistrement>('enregistre');
  const fichier = useRef<HTMLInputElement>(null);

  // ⚠️ La mesure de tout l'arbre prend ~100 ms : elle suit la saisie en
  // différé, la frappe reste fluide.
  const mesures = useDeferredValue(paliers);
  const etat = useMemo(() => (compte ? evaluerProgression(compte, mesures) : null), [compte, mesures]);
  const niveau = useMemo(
    () => (compte ? mesurerNiveau(choix.branche, choix.index, compte, mesures) : null),
    [compte, choix, mesures]
  );

  // L'enregistrement suit chaque changement, une fois la saisie posée.
  const premier = useRef(true);
  useEffect(() => {
    if (premier.current) {
      premier.current = false;
      return;
    }
    setEnregistrement('en-cours');
    const minuteur = setTimeout(() => {
      fetch('/__atelier-paliers/enregistrer', { method: 'POST', body: JSON.stringify(paliers) })
        .then((r) => setEnregistrement(r.ok ? 'enregistre' : 'erreur'))
        .catch(() => setEnregistrement('erreur'));
    }, 500);
    return () => clearTimeout(minuteur);
  }, [paliers]);

  function modifier(suivant: PaliersProgression) {
    setHistorique((h) => [...h.slice(-HISTORIQUE_MAX + 1), paliers]);
    setPaliers(suivant);
  }
  function poser(objectifs: ObjectifSet[] | LigneArtefact[]) {
    const suivant = { ...paliers, [choix.branche]: paliers[choix.branche].map((n, i) => (i === choix.index ? objectifs : n)) };
    modifier(suivant as PaliersProgression);
  }
  function annuler() {
    const precedent = historique[historique.length - 1];
    if (!precedent) return;
    setHistorique((h) => h.slice(0, -1));
    setPaliers(precedent);
  }

  function lireExport(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    f.text().then((texte) => {
      const inv = parseAccountInventory(texte, t);
      setCompte(mesurerCompte(inv.runes, inv.artifacts));
      setSource(`Export ${f.name}, lu dans la page.`);
    });
  }

  const { branche, index } = choix;
  const objectifs = paliers[branche][index];
  const runes = branche === 'efficience' || branche === 'vitesse';
  const position = positionNiveau(index);

  return (
    <div className="mx-auto flex max-w-[110rem] flex-col gap-5 p-5">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-xl text-ink">Atelier des paliers</h1>
        <span className="text-xs text-ink-dim">{source}</span>
        <input ref={fichier} type="file" accept=".json" className="hidden" onChange={lireExport} />
        <Bouton taille="sm" icone={<Upload size={14} />} libelle="Choisir un export" onClick={() => fichier.current?.click()} />
        <span className="ml-auto text-xs text-ink-dim">
          {enregistrement === 'enregistre' ? 'Enregistré dans paliersProgression.json' : enregistrement === 'en-cours' ? 'Enregistrement…' : '⚠️ Échec de l’enregistrement (le serveur de dev tourne-t-il ?)'}
        </span>
        <Bouton
          taille="sm"
          icone={<Undo2 size={14} />}
          libelle={`Annuler${historique.length ? ` (${historique.length})` : ''}`}
          disabled={historique.length === 0}
          onClick={annuler}
        />
      </header>

      {/* La carte : une ligne par branche, une case par niveau, le score du
          compte dedans. Le cadre marque le niveau ouvert, le trait le premier
          niveau manqué. */}
      <section className="overflow-x-auto rounded-xl border border-border bg-panel p-3">
        <table className="w-full border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th />
              {RANGS.slice(1).map((r) => (
                <th key={r} colSpan={r === 6 ? 1 : 3} className="font-semibold text-ink-dim">
                  {nomRang(t, r)}
                </th>
              ))}
              <th className="font-semibold text-ink-dim">Ton compte</th>
            </tr>
          </thead>
          <tbody>
            {BRANCHES.map((b) => {
              const e = etat?.branches[b];
              return (
                <tr key={b}>
                  <th scope="row" className="pr-2 text-left font-semibold text-ink">
                    {nomBranche(t, b)}
                  </th>
                  {Array.from({ length: NIVEAUX_PAR_BRANCHE }, (_, i) => {
                    const score = e?.scores[i] ?? null;
                    const ouvert = b === branche && i === index;
                    const manque = e?.atteints === i;
                    return (
                      <td key={i} className="p-0">
                        <button
                          type="button"
                          title={`${nomBranche(t, b)} · ${nomNiveau(t, i)} — ${pourcent(score)}`}
                          onClick={() => setChoix({ branche: b, index: i })}
                          className={`flex w-full min-w-[3.25rem] flex-col items-center rounded-md px-1 py-1 ${aplat(niveauScore(score))} ${
                            ouvert ? 'outline outline-2 outline-accent' : ''
                          } ${manque ? 'ring-1 ring-ink' : ''}`}
                        >
                          <span className="text-[10px] leading-none opacity-80">{positionNiveau(i).etoiles ? '★'.repeat(positionNiveau(i).etoiles) : 'L'}</span>
                          <span className="tabular-nums">{score === null ? '—' : `${Math.floor(score * 100)}`}</span>
                        </button>
                      </td>
                    );
                  })}
                  <td className="whitespace-nowrap pl-2 text-ink">{e ? (e.atteints ? nomNiveau(t, e.atteints - 1) : nomRang(t, 0)) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Onglets
            aria-label="Branche"
            options={BRANCHES.map((b) => ({ cle: b, libelle: nomBranche(t, b) }))}
            valeur={branche}
            onChange={(b) => setChoix({ branche: b, index })}
          />
          <h2 className="text-lg font-semibold text-ink">{nomNiveau(t, index)}</h2>
          <span className="text-sm text-ink-dim">
            niveau {index + 1} sur {NIVEAUX_PAR_BRANCHE} · ton compte : {pourcent(niveau?.score ?? null)}
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Bouton
              taille="sm"
              icone={<ClipboardCopy size={14} />}
              libelle="Copier le niveau précédent"
              disabled={index === 0}
              onClick={() => poser(copie(paliers[branche][index - 1]))}
            />
            <Bouton
              taille="sm"
              icone={<Layers size={14} />}
              libelle="★ et ★★ depuis ★★★"
              title="Recopie le ★★★ de ce rang dans ses ★ et ★★, avec un tiers puis deux tiers des quantités."
              disabled={position.etoiles === 0}
              onClick={() => modifier(declinerRang(paliers, branche, index))}
            />
            <Bouton taille="sm" icone={<Eraser size={14} />} libelle="Vider" disabled={objectifs.length === 0} onClick={() => poser([])} />
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-panel p-4">
            <h3 className="text-sm font-semibold text-ink">Ce que demande le palier</h3>
            {runes ? (
              <ListeSets
                sets={objectifs as ObjectifSet[]}
                colonnes={(branche === 'efficience' ? EMPLACEMENTS : EMPLACEMENTS_VITESSE).map(String)}
                bornesSeuil={branche === 'efficience' ? BORNES.efficience : BORNES.vitesse}
                suffixe={branche === 'efficience' ? '%' : undefined}
                seuilNeuf={branche === 'efficience' ? 100 : 20}
                onChange={poser}
              />
            ) : (
              <LignesArtefacts sorte={branche} lignes={objectifs as LigneArtefact[]} onChange={poser} />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <h3 className="text-sm font-semibold text-ink">Ton compte face au palier</h3>
            {!compte || !niveau ? (
              <p className="text-sm text-ink-dim">Aucun compte : choisis un export pour voir où il tombe.</p>
            ) : niveau.objectifs.branche === 'efficience' || niveau.objectifs.branche === 'vitesse' ? (
              <FichesRunes bloc={niveau.blocs[0]} sorte={niveau.objectifs.branche} />
            ) : (
              <FichesArtefacts familles={niveau.familles} lignes={niveau.objectifs.lignes} sorte={niveau.objectifs.branche} />
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
