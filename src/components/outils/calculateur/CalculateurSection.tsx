import { useCallback, useId, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import type { ArtifactDetail, Monster, RelicDetail, RuneDetail } from '../../../types';
import { monsterDamageSkills, monsterModificateursVit, monsterSeuilsPassifEivor, resolveDamageSkill, type DamageSetup } from '../../../lib/damage';
import { rappelsBuffsDePassif } from '../../../lib/buffsDePassif';
import {
  SOURCE_IMPORT,
  avecContenu,
  avecFiche,
  calculDeLEtat,
  ficheDeLEspece,
  ficheDuBuild,
  type EtatCalculateur,
  type FicheCalculateur,
  type MonstreDuCalcul,
  type RoleCalculateur,
} from '../../../lib/calculateurFiche';
import type { SummonerSkills } from '../../../lib/competencesInvocateur';
import { modificateursDuMonstre } from '../../../lib/contexteDegats';
import { indexerInventaire, tireurIdentifiants, type EquipeEnregistree } from '../../../lib/equipesEnregistrees';
import { monstresChoisis, type SelectionImport } from '../../../lib/fenetreImport';
import {
  sourcesEquipementEspece,
  sourcesImportEquipes,
  sourcesMesEquipes,
  type ContexteSourcesEquipes,
  type SourceEquipement,
  type SourceImportEquipe,
} from '../../../lib/sourcesEquipesEnregistrees';
import { useCalculateurDegats, useDetailMonstre } from '../../../hooks/useCalculateurDegats';
import { useTraduction } from '../../../hooks/useLangue';
import { SOUS_2XL, SOUS_LG, useMediaQuery } from '../../../hooks/useMediaQuery';
import { Modale, Onglets, Segmented } from '../../../ui';
import FenetreImport from '../../FenetreImport';
import { IconeCalculateurDegats } from '../../IconesAtelier';
import { ChoixEquipement } from '../../account/equipes/AjoutMonstreModale';
import DamageSetupCard from '../DamageSetupCard';
import EtatDefenseur from './EtatDefenseur';
import FicheMonstre from './FicheMonstre';
import ResultatCoup, { BandeResultat, DetailResultat, ResumeResultat } from './ResultatCoup';

// Ce que l'app connaît des équipements : la Box, les decks et Mes équipes (`importCommun`, App.tsx).
export interface SourcesDuCalculateur {
  ctx: ContexteSourcesEquipes;
  equipes: readonly EquipeEnregistree[];
}

interface Props {
  allMonsters: Monster[];
  importCommun?: SourcesDuCalculateur;
  runes: RuneDetail[];
  artifacts: ArtifactDetail[];
  relics: RelicDetail[];
}

const AUCUNE_SOURCE: SourceImportEquipe[] = [];
const CONTENUS: readonly SummonerSkills[] = ['normal', 'guilde'];
type OngletCalculateur = RoleCalculateur | 'resultat';

// Outils › Calculateur de dégâts (docs/02-app/calculateur-degats/feat-ecran.md) :
// un attaquant, un défenseur, et ce que le coup de l'un fait à l'autre. La
// page porte l'état, charge les fiches de compétences et rassemble ce que
// l'app connaît des équipements ; `CalculateurVue` rend l'écran.
export default function CalculateurSection({ allMonsters, importCommun, runes, artifacts, relics }: Props) {
  const textes = useTraduction();
  const { etat, setEtat } = useCalculateurDegats();
  const monstreParId = useMemo(() => new Map(allMonsters.map((m) => [String(m.id), m])), [allMonsters]);
  const attaquant = (etat.attaquant.monstreId && monstreParId.get(etat.attaquant.monstreId)) || null;
  const defenseur = (etat.defenseur.monstreId && monstreParId.get(etat.defenseur.monstreId)) || null;
  const detailAttaquant = useDetailMonstre(attaquant?.com2usId ?? null);
  const detailDefenseur = useDetailMonstre(defenseur?.com2usId ?? null);
  // La fenêtre d'import (docs/02-app/transverse/feat-fenetre-import.md) : Mes
  // équipes et les decks du jeu, les deux sources qui portent un équipement.
  const sourcesImport = useMemo(() => {
    if (!importCommun) return AUCUNE_SOURCE;
    const inventaire = indexerInventaire(runes, artifacts, relics);
    return [
      ...sourcesMesEquipes(importCommun.equipes, importCommun.ctx, textes),
      ...sourcesImportEquipes(importCommun.ctx, null, inventaire, 'arene', textes).filter((s) => s.source === 'jeu'),
    ];
  }, [importCommun, runes, artifacts, relics, textes]);
  const monstreDuCalcul = (monstre: Monster | null, detail: ReturnType<typeof useDetailMonstre>['detail']): MonstreDuCalcul | null =>
    monstre ? { monstre, detail } : null;
  return (
    <CalculateurVue
      etat={etat}
      setEtat={setEtat}
      monstres={allMonsters}
      monstreParId={monstreParId}
      attaquant={monstreDuCalcul(attaquant, detailAttaquant.detail)}
      defenseur={monstreDuCalcul(defenseur, detailDefenseur.detail)}
      chargementAttaquant={detailAttaquant.chargement}
      ctx={importCommun?.ctx ?? null}
      sourcesImport={sourcesImport}
    />
  );
}

interface VueProps {
  etat: EtatCalculateur;
  setEtat: Dispatch<SetStateAction<EtatCalculateur>>;
  monstres: Monster[];
  monstreParId: ReadonlyMap<string, Monster>;
  // Les deux monstres et leur fiche de compétences ; `null` : aucun monstre choisi.
  attaquant: MonstreDuCalcul | null;
  defenseur: MonstreDuCalcul | null;
  chargementAttaquant: boolean;
  // `null` : un rendu hors de l'app, sans équipement connu.
  ctx: ContexteSourcesEquipes | null;
  sourcesImport: readonly SourceImportEquipe[];
}

export function CalculateurVue({ etat, setEtat, monstres, monstreParId, attaquant, defenseur, chargementAttaquant, ctx, sourcesImport }: VueProps) {
  const textes = useTraduction();
  const c = textes.calculateur;
  const f = c.fiche;
  const idEquipement = useId();
  const telephone = useMediaQuery(SOUS_LG);
  // Deux fiches côte à côte : sous `2xl`, chaque colonne a la largeur d'un téléphone.
  const etroit = useMediaQuery(SOUS_2XL);
  const [onglet, setOnglet] = useState<OngletCalculateur>('attaquant');
  const [equipementPour, setEquipementPour] = useState<RoleCalculateur | null>(null);
  const [importPour, setImportPour] = useState<RoleCalculateur | null>(null);

  const monstreDuBestiaire = useCallback((monstreId: string) => monstreParId.get(monstreId) ?? null, [monstreParId]);
  const calcul = useMemo(() => calculDeLEtat(etat, attaquant, defenseur, monstreDuBestiaire), [etat, attaquant, defenseur, monstreDuBestiaire]);

  // Ce que la carte « Dégâts réels » lit de l'attaquant : les mêmes producteurs que l'Optimizer.
  const detailAttaquant = attaquant?.detail ?? null;
  const detailDefenseur = defenseur?.detail ?? null;
  const modificateurs = useMemo(() => modificateursDuMonstre(detailAttaquant), [detailAttaquant]);
  const sorts = useMemo(() => monsterDamageSkills(detailAttaquant), [detailAttaquant]);
  const sortRetenu = useMemo(() => resolveDamageSkill(sorts, etat.reglageAttaquant.skillCom2usId), [sorts, etat.reglageAttaquant.skillCom2usId]);
  const modificateursVit = useMemo(() => monsterModificateursVit(detailAttaquant, textes), [detailAttaquant, textes]);
  const seuilsPassifEivor = useMemo(() => monsterSeuilsPassifEivor(detailAttaquant), [detailAttaquant]);
  const combatStatsDefenseur = useMemo(() => modificateursDuMonstre(detailDefenseur).combatStats, [detailDefenseur]);
  const rappels = {
    attaquant: useMemo(() => rappelsBuffsDePassif(detailAttaquant, textes), [detailAttaquant, textes]),
    defenseur: useMemo(() => rappelsBuffsDePassif(detailDefenseur, textes), [detailDefenseur, textes]),
  };

  const monstreDe = (role: RoleCalculateur): Monster | null => (role === 'attaquant' ? attaquant : defenseur)?.monstre ?? null;
  const sourcesDe = (monstre: Monster | null): SourceEquipement[] =>
    ctx && monstre?.com2usId != null ? sourcesEquipementEspece(monstre.com2usId, ctx, textes) : [];
  // « Sans équipement » est toujours proposé : un équipement est connu dès qu'il y a un autre choix.
  const equipementConnu = (role: RoleCalculateur) => sourcesDe(monstreDe(role)).some((s) => s.equipement !== null);

  const poserFiche = (role: RoleCalculateur, fiche: FicheCalculateur) => setEtat((e) => avecFiche(e, role, fiche));
  const majReglage = (role: RoleCalculateur) => (patch: Partial<DamageSetup>) =>
    setEtat((e) => (role === 'attaquant'
      ? { ...e, reglageAttaquant: { ...e.reglageAttaquant, ...patch } }
      : { ...e, reglageDefenseur: { ...e.reglageDefenseur, ...patch } }));
  const setReglageAttaquant: Dispatch<SetStateAction<DamageSetup>> = (action) =>
    setEtat((e) => ({ ...e, reglageAttaquant: typeof action === 'function' ? action(e.reglageAttaquant) : action }));

  // L'espèce choisie entre sans équipement ; si l'app en connaît un, le choix s'ouvre aussitôt.
  const choisirMonstre = (role: RoleCalculateur) => (monstreId: string) => {
    poserFiche(role, ficheDeLEspece(monstreId));
    if (sourcesDe(monstreParId.get(monstreId) ?? null).some((s) => s.equipement !== null)) setEquipementPour(role);
  };
  const choisirEquipement = (role: RoleCalculateur, monstre: Monster, source: SourceEquipement) => {
    poserFiche(role, source.equipement ? ficheDuBuild(monstre, source.equipement, source.cle, role) : ficheDeLEspece(String(monstre.id)));
    setEquipementPour(null);
  };
  const importer = (role: RoleCalculateur, selection: SelectionImport) => {
    const [choisi] = monstresChoisis(sourcesImport, selection.monstres, tireurIdentifiants('m'), new Date());
    const monstre = choisi ? ctx?.monsterByCom2us.get(choisi.com2usId) : undefined;
    if (choisi && monstre) {
      poserFiche(role, choisi.equipement ? ficheDuBuild(monstre, choisi.equipement, SOURCE_IMPORT, role) : ficheDeLEspece(String(monstre.id)));
    }
    setImportPour(null);
  };

  const fiche = (role: RoleCalculateur) => (
    <FicheMonstre
      role={role}
      fiche={etat[role]}
      monstre={monstreDe(role)}
      monstres={monstres}
      onChoisirMonstre={choisirMonstre(role)}
      onFiche={(suivante) => poserFiche(role, suivante)}
      equipementConnu={equipementConnu(role)}
      onEquipement={() => setEquipementPour(role)}
      onImporter={ctx ? () => setImportPour(role) : undefined}
      reglage={role === 'attaquant' ? etat.reglageAttaquant : etat.reglageDefenseur}
      majReglage={majReglage(role)}
      rappelsBuffs={rappels[role]}
      etroit={etroit}
    >
      {role === 'attaquant' ? (
        <div className="flex flex-col gap-2" data-coup-attaquant>
          <p className="label">{f.coup}</p>
          <DamageSetupCard
            adversaireFourni
            sansModeCritique
            skills={sorts}
            resolved={sortRetenu}
            passifs={modificateurs.passifs}
            modificateursVit={modificateursVit}
            setup={etat.reglageAttaquant}
            setSetup={setReglageAttaquant}
            monstres={monstres}
            chargement={chargementAttaquant}
            etroit={etroit}
            critSiPlusRapide={modificateurs.critSiPlusRapide}
            bonusDegatsSelonVit={modificateurs.bonusDegatsSelonVit}
            bonusDegatsStack={modificateurs.bonusDegatsStack}
            critRateSelonVit={modificateurs.critRateSelonVit}
            bonusDegatsConditionnel={modificateurs.bonusDegatsConditionnel}
            bonusParEffetCibleMonstre={modificateurs.bonusParEffetCible}
            bonusParEffetPropre={modificateurs.bonusParEffetPropre}
            bonusSacrifice={modificateurs.bonusSacrifice}
            conditionsCombatMonstre={modificateurs.conditionsCombat}
            combatStats={modificateurs.combatStats}
            seuilsPassifEivor={seuilsPassifEivor}
            elementAttaquant={attaquant?.monstre.element ?? null}
            critInterdit={modificateurs.critInterdit}
          />
        </div>
      ) : (
        <EtatDefenseur
          etat={etat}
          setEtat={setEtat}
          detail={detailDefenseur}
          combatStats={combatStatsDefenseur}
          monstres={monstres}
          monstreParId={monstreParId}
          calcul={calcul}
        />
      )}
    </FicheMonstre>
  );
  const duResultat = {
    calcul,
    chargement: chargementAttaquant,
    attaquant: attaquant?.monstre ?? null,
    defenseur: defenseur?.monstre ?? null,
    // L'allié ne se nomme que s'il pose une réduction : c'est elle que le résultat cite.
    allie: calcul.pret && calcul.reductionDeLAllie && etat.allieReducteur ? monstreDuBestiaire(etat.allieReducteur) : null,
  };
  const monstreAEquiper = equipementPour ? monstreDe(equipementPour) : null;

  return (
    <div className="flex flex-col gap-4" data-calculateur-degats>
      {/* Le titre, et à sa droite quand la place le permet le contenu du combat. */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <header className="flex items-start gap-3">
          <span className="flex h-8 w-8 flex-none items-center justify-center rounded bg-accent-soft text-accent lg:hidden">
            <IconeCalculateurDegats size={18} />
          </span>
          <div>
            <h1 className="text-lg font-semibold leading-tight lg:font-display lg:text-xl lg:font-normal lg:tracking-wide lg:text-ink">{c.titre}</h1>
            <p className="mt-0.5 text-sm text-ink-dim">{c.sousTitre}</p>
          </div>
        </header>
        {/* Le contenu du combat vaut pour les deux monstres : il fixe les compétences d'invocateur. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="text-xs font-semibold text-ink-dim">{c.contenu}</span>
          <Segmented<SummonerSkills>
            value={etat.reglageAttaquant.summonerSkills}
            onChange={(contenu) => setEtat((e) => avecContenu(e, contenu))}
            options={CONTENUS.map((key) => ({ key, label: textes.degats.contenusInvocateur[key] }))}
          />
        </div>
      </div>

      {telephone ? (
        // Au téléphone, une fiche à la fois ; le résumé du résultat reste sous
        // les onglets pendant qu'on règle une fiche, à hauteur fixe.
        <>
          <Onglets<OngletCalculateur>
            aria-label={c.fichesAria}
            valeur={onglet}
            onChange={setOnglet}
            options={[
              { cle: 'attaquant', libelle: c.roles.attaquant },
              { cle: 'defenseur', libelle: c.roles.defenseur },
              { cle: 'resultat', libelle: c.resultat.titre },
            ]}
          />
          {onglet !== 'resultat' && (
            <div className="sticky z-10" style={{ top: 'calc(3rem + env(safe-area-inset-top))' }}>
              <ResumeResultat calcul={calcul} chargement={chargementAttaquant} />
            </div>
          )}
          {onglet === 'resultat' ? <ResultatCoup {...duResultat} /> : fiche(onglet)}
        </>
      ) : (
        // À l'ordinateur, l'essentiel du résultat reste en tête de page pendant
        // qu'on fait défiler les deux fiches, posées côte à côte ; son détail,
        // juste dessous, défile avec elles.
        <>
          <div className="sticky top-12 z-10">
            <BandeResultat {...duResultat} />
          </div>
          <div className="-mt-2">
            <DetailResultat calcul={calcul} allie={duResultat.allie} />
          </div>
          <div className="grid grid-cols-2 items-start gap-4">
            {fiche('attaquant')}
            {fiche('defenseur')}
          </div>
        </>
      )}

      {equipementPour && monstreAEquiper && (
        <Modale onClose={() => setEquipementPour(null)} labelledBy={idEquipement} titre={f.titreEquipement(monstreAEquiper.name)} croix largeur="max-w-[560px]">
          <ChoixEquipement
            espece={monstreAEquiper}
            sources={sourcesDe(monstreAEquiper)}
            onChoisir={(source) => choisirEquipement(equipementPour, monstreAEquiper, source)}
          />
        </Modale>
      )}
      {importPour && ctx && (
        <FenetreImport
          titre={f.titreImport[importPour]}
          sources={sourcesImport}
          ordre={['equipes', 'jeu']}
          ongletInitial={null}
          mode="monstres"
          maxMonstres={1}
          monstreParCom2us={ctx.monsterByCom2us}
          onFermer={() => setImportPour(null)}
          actions={(selection) => [{
            cle: 'importer',
            libelle: f.importerAction,
            principale: true,
            disabled: selection.monstres.length === 0,
            onClick: (choix) => importer(importPour, choix),
          }]}
        />
      )}
    </div>
  );
}
