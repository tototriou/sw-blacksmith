import { memo } from 'react';
import { Monster } from '../types';
import { libelleCollab } from '../lib/collabPairs';
import { useTraduction } from '../hooks/useLangue';
import ZoneCliquable from '../ui/ZoneCliquable';
import MonsterAvatar from './MonsterAvatar';

// La tuile d'un monstre — **la même dans le Bestiaire et dans la box du
// compte**, ce qui les distingue passe par des options (les exemplaires, ce
// qu'on possède d'une paire de collaboration).
//
// ⚠️ **Le portrait seul, 48 px** : on parcourt des centaines de monstres et on
// veut tout voir d'un coup d'œil, une trentaine par ligne à la souris. Le nom
// est dans l'infobulle (et lu par le lecteur d'écran), le reste dans la fiche
// qu'ouvre le clic.
//
// ⚠️ Pas d'animation de disposition : sur des centaines de tuiles, le FLIP de
// framer-motion saccade à chaque filtre. Le survol se fait en CSS.
const MonsterCard = memo(function MonsterCard({
  monster,
  jumeau,
  possede = true,
  jumeauPossede = true,
  onOpen,
  count,
}: {
  monster: Monster;
  // Équivalent SW d'un monstre de COLLABORATION (Satoru Gojo ↔ Werner) : une
  // seule tuile, portrait coupé verticalement, les deux noms dans l'infobulle.
  jumeau?: Monster | null;
  // Chacune des deux faces d'une paire est-elle DANS LA BOX ? La moitié qu'on
  // n'a pas est grisée. La box seule le sait : le bestiaire laisse tout en
  // couleur (défaut).
  possede?: boolean;
  jumeauPossede?: boolean;
  // Ouvre la fiche complète.
  onOpen: (m: Monster) => void;
  // Exemplaires possédés → bulle « ×N » au-delà de 1. La box seule s'en sert.
  count?: number;
}) {
  const textes = useTraduction();
  const libelle = jumeau ? libelleCollab(monster.name, jumeau.name) : monster.name;
  const titre = textes.controles.voirFiche(libelle);
  return (
    <ZoneCliquable
      onClick={() => onOpen(monster)}
      title={titre}
      aria-label={titre}
      data-tuile-monstre={monster.com2usId ?? monster.id}
      className="block rounded-lg p-0.5 hoverable:-translate-y-0.5 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
    >
      <MonsterAvatar
        monster={monster}
        size={48}
        element={false}
        titre={null}
        fond="bg-panel2"
        classeRacine="block"
        collab={{ jumeau, possede, jumeauPossede }}
        exemplaires={count}
      />
    </ZoneCliquable>
  );
});

export default MonsterCard;
