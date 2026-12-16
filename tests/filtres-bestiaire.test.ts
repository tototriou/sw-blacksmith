// Les filtres avancés du bestiaire (`src/lib/filtresBestiaire.ts`), sur les
// VRAIES données : monstres et index des compétences du dépôt.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Monster } from '../src/types';
import type { IndexCompetences } from '../src/lib/indexCompetences';
import { profilCompetences } from '../src/lib/indexCompetences';
import { FILTRES_AVANCES_VIDES, demandeIndex, filtrerAvances, nombreFiltresActifs, type FiltresAvances } from '../src/lib/filtresBestiaire';
import { autreForme } from '../src/lib/monsterForms';
import { egal, monstersJson, ok, titre } from './outils';

const racine = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

export default function testFiltresBestiaire() {
  titre('bestiaire — les filtres avancés');
  const tous = monstersJson() as Monster[];
  const index = JSON.parse(readFileSync(resolve(racine, 'public/data/competences-index.json'), 'utf8')) as IndexCompetences;
  const f = (x: Partial<FiltresAvances>): FiltresAvances => ({ ...FILTRES_AVANCES_VIDES, ...x });
  const filtrer = (x: Partial<FiltresAvances>, liste: Monster[] = tous) => filtrerAvances(liste, f(x), index, tous) ?? [];

  egal(nombreFiltresActifs(FILTRES_AVANCES_VIDES), 0, 'vide : aucun filtre actif');
  ok(FILTRES_AVANCES_VIDES.jouablesSeulement && FILTRES_AVANCES_VIDES.eveilleesSeulement, 'défaut : les deux formes cochées');
  egal(nombreFiltresActifs(f({ jouablesSeulement: false, eveilleesSeulement: false })), 2, 'une forme décochée compte : elle s’écarte du défaut');
  egal(
    filtrerAvances(tous, f({ jouablesSeulement: false }), null, tous)?.length,
    tous.length,
    'les formes ne passent pas par filtrerAvances (la page les applique avant), et ne demandent pas l’index',
  );
  egal(filtrerAvances(tous, FILTRES_AVANCES_VIDES, null, tous)?.length, tous.length, 'vide : tout passe, même sans index');
  egal(
    nombreFiltresActifs(f({ leadStats: ['HP'], stats: { spd: { min: 100, max: null }, hp: { min: null, max: null } }, effets: ['Stun', 'Freeze'], zone: true })),
    5,
    'le compteur : chaque choix, une stat bornée compte une fois, une borne vide ne compte pas',
  );

  // Talent de meneur : stat ET zone.
  const vitArene = filtrer({ leadStats: ['Attack Speed'], leadZones: ['Arena'] });
  ok(vitArene.length > 0 && vitArene.every((m) => m.leaderSkill?.stat === 'Attack Speed' && m.leaderSkill.area === 'Arena'), 'lead VIT en arène : rien d’autre');
  ok(filtrer({ leadZones: ['Guild'] }).every((m) => m.leaderSkill?.area === 'Guild'), 'lead de guilde, toutes stats');

  // Stats de base : les bornes, sur les valeurs de la fiche.
  const rapides = filtrer({ stats: { spd: { min: 120, max: null } } });
  ok(rapides.length > 0 && rapides.length < tous.length && rapides.every((m) => (m.stats.speed ?? 0) >= 120), 'VIT ≥ 120 : rien en dessous');
  const fenetre = filtrer({ stats: { hp: { min: 10000, max: 11000 } } });
  ok(fenetre.length > 0 && fenetre.every((m) => m.stats.hp! >= 10000 && m.stats.hp! <= 11000), 'PV entre 10 000 et 11 000');
  const sansVit = { ...tous[0], stats: { ...tous[0].stats, speed: null } };
  egal(filtrer({ stats: { spd: { min: 1, max: null } } }, [sansVit]).length, 0, 'une stat inconnue est écartée quand une borne la vise');
  egal(filtrer({ stats: { hp: { min: 1, max: null } } }, [sansVit]).length, 1, '… et seulement celle-là');

  // Effets : ET, OU. Homunculus (Attack) gèle et retire un bonus, sans soigner.
  const homo = tous.find((m) => m.com2usId === 1000101)!;
  ok(!profilCompetences(index, 1000101)!.effets.has('Heal'), 'témoin : Homunculus (Attack) ne soigne pas');
  egal(filtrer({ effets: ['Freeze', 'Remove Buff'] }, [homo]).length, 1, 'ET : Gel et Retrait de bonus');
  egal(filtrer({ effets: ['Freeze', 'Heal'] }, [homo]).length, 0, 'ET : il manque Soin');
  egal(filtrer({ effets: ['Freeze', 'Heal'], logiqueEffets: 'ou' }, [homo]).length, 1, 'OU : Gel suffit');
  ok(filtrer({ effets: ['Stun'] }).every((m) => profilCompetences(index, m.com2usId)?.effets.has('Stun') || m.transformsTo != null), 'Étourdissement : chaque monstre retenu le porte');

  // Détails : stat de dégâts, zone, passif, sur critique.
  egal(filtrer({ proportions: ['atk'], zone: true }, [homo]).length, 1, 'Homunculus (Attack) : attaque de zone proportionnelle à l’ATQ');
  egal(filtrer({ proportions: ['spd'] }, [homo]).length, 0, '… pas à la VIT');
  egal(filtrer({ proportions: ['spd', 'atk'] }, [homo]).length, 1, '… VIT ou ATQ : retenu (OU)');
  egal(filtrer({ passif: true }, [homo]).length, 0, '… sans passif');
  const sukuna = tous.find((m) => m.com2usId === 30215)!;
  egal(filtrer({ passif: true }, [sukuna]).length, 1, 'Ryomen Sukuna : une compétence passive');
  ok(filtrer({ surCritique: true }).every((m) => profilCompetences(index, m.com2usId)?.surCritique || m.transformsTo != null), 'sur critique : chaque monstre retenu en a un');

  // Un transformable vaut pour ses DEUX formes.
  const transformables = tous.filter((m) => autreForme(m, tous));
  const cas = transformables
    .map((m) => {
      const a = profilCompetences(index, m.com2usId);
      const b = profilCompetences(index, autreForme(m, tous)!.com2usId);
      const effet = b && a ? [...b.effets].find((e) => !a.effets.has(e)) : undefined;
      return effet ? { m, effet } : null;
    })
    .find(Boolean);
  ok(!!cas, 'témoin : une forme porte un effet que l’autre n’a pas');
  if (cas) egal(filtrer({ effets: [cas.effet] }, [cas.m]).length, 1, `${cas.m.name} : retenu pour l’effet « ${cas.effet} » de son autre forme`);

  // Sans index, un filtre de compétence ne répond pas.
  ok(demandeIndex(f({ zone: true })) && !demandeIndex(f({ leadStats: ['HP'] })), 'seuls les filtres de compétences demandent l’index');
  egal(filtrerAvances(tous, f({ effets: ['Stun'] }), null, tous), null, 'index absent : pas de réponse plutôt qu’aucun monstre');
  ok((filtrerAvances(tous, f({ leadStats: ['HP'] }), null, tous)?.length ?? 0) > 0, 'index absent : le lead filtre quand même');
  const monstreSansFiche = { ...homo, com2usId: null };
  egal(filtrer({ zone: true }, [monstreSansFiche]).length, 0, 'sans fiche de compétences : écarté par un filtre de compétence');
}
