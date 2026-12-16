// Banc navigateur de comportements de `src/ui/` que le rendu serveur ne voit
// pas : la liste ouverte du `Selecteur` (charte, clavier, doigt), un
// `Flottant` posé dans une boîte qui défile seule, la forme que `Segmented`
// choisit à la mesure (une ligne, ou deux), la fermeture d'une `Modale` au clic
// à côté, et une `ZoneCliquable` imbriquée qui contient un bouton. Monté par
// `navigateurOptimizer` (sources réelles compilées, Chromium) ; les gestes
// sont ceux de Playwright (clavier et pointeur réels), dans ui-flottants.test.ts.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import Selecteur from '../../src/ui/Selecteur';
import Flottant from '../../src/ui/Flottant';
import Segmented from '../../src/ui/Segmented';
import ZoneCliquable from '../../src/ui/ZoneCliquable';
import { Modale } from '../../src/ui/Dialogs';

function BancSelecteur() {
  const [valeur, setValeur] = useState('b');
  return (
    <div style={{ padding: 40 }}>
      <Selecteur aria-label="Tri" value={valeur} onChange={(e) => setValeur(e.target.value)} pleineLargeur={false}>
        <option value="a">Alpha</option>
        <option value="b">Bêta</option>
        <option value="c" disabled>Gamma</option>
        <option value="d">Delta</option>
      </Selecteur>
      <button type="button">Après</button>
      <output data-valeur>{valeur}</output>
    </div>
  );
}

// Le `Selecteur` dans un `<label>` qui porte aussi son intitulé, comme le
// contenu de la fenêtre « Nouvelle liste » de l'Optimizer : un clic dans la
// liste ou sur l'intitulé est aussi un clic sur le `<label>`, que le
// navigateur renvoie au `<select>`.
function BancSelecteurEtiquete() {
  const [valeur, setValeur] = useState('');
  return (
    <div style={{ padding: 40 }}>
      <label className="flex flex-col gap-1">
        <span data-intitule>Contenu</span>
        <Selecteur value={valeur} onChange={(e) => setValeur(e.target.value)}>
          {!valeur && <option value="" disabled>Choisis</option>}
          <option value="a">Alpha</option>
          <option value="b">Bêta</option>
        </Selecteur>
      </label>
      <output data-valeur>{valeur}</output>
    </div>
  );
}

// Une boîte étroite qui défile seule (comme une colonne de l'Optimizer au
// bureau), un flottant plus large qu'elle ouvert sur une ancre près de son haut.
function BancBoite() {
  return (
    <div style={{ padding: 40 }}>
      <div data-boite style={{ height: 160, width: 200, overflowY: 'auto', overflowX: 'hidden', position: 'relative' }}>
        <div style={{ height: 20 }} />
        <div data-ancre className="relative" style={{ width: 100, height: 24 }}>
          <Flottant largeur="" style={{ width: 260 }} aria-label="Surface">
            <div style={{ height: 200 }}>Contenu du flottant</div>
          </Flottant>
        </div>
        <div style={{ height: 600 }} />
      </div>
    </div>
  );
}

// Un `Segmented` `lg` aux libellés de l'exemplaire de l'Optimizer, dans deux
// boîtes : une large où tout tient sur une ligne, une étroite où les libellés
// doivent passer sur deux lignes.
const SOURCES = [
  { key: 'box', label: 'Box' }, { key: 'rta', label: 'RTA' },
  { key: 'defenses', label: 'Défenses siège' }, { key: 'offenses', label: 'Offenses siège' },
];

function BancSegmented() {
  const [valeur, setValeur] = useState('box');
  return (
    <div style={{ padding: 40 }}>
      {[600, 300].map((largeur) => (
        <div key={largeur} data-segmented={largeur} style={{ width: largeur, marginBottom: 24 }}>
          <Segmented size="lg" options={SOURCES} value={valeur} onChange={setValeur} />
        </div>
      ))}
    </div>
  );
}

// Une modale qu'on ferme au clic à côté ; un texte à sélectionner dans son corps.
function BancModale() {
  const [ouverte, setOuverte] = useState(true);
  return ouverte ? (
    <Modale onClose={() => setOuverte(false)} labelledBy="titre-banc" titre="Banc" croix largeur="max-w-[300px]">
      <p data-corps style={{ height: 120 }}>Un texte qu’on sélectionne en glissant hors de la boîte.</p>
    </Modale>
  ) : <output data-modale-fermee>fermée</output>;
}

// Une carte cliquable qui contient un bouton : chacun son geste.
function BancZone() {
  const [gestes, setGestes] = useState<string[]>([]);
  const noter = (g: string) => setGestes((x) => [...x, g]);
  return (
    <div style={{ padding: 40 }}>
      <ZoneCliquable imbrique onClick={() => noter('carte')} data-carte style={{ display: 'block', width: 300, padding: 16 }}>
        <span data-texte>Le corps de la carte</span>
        <button type="button" data-bouton onClick={() => noter('bouton')}>Ajouter</button>
      </ZoneCliquable>
      <output data-gestes>{gestes.join(',')}</output>
    </div>
  );
}

const BANCS = {
  selecteur: BancSelecteur,
  'selecteur-etiquete': BancSelecteurEtiquete,
  boite: BancBoite,
  segmented: BancSegmented,
  modale: BancModale,
  zone: BancZone,
};

export function monter(nom: keyof typeof BANCS) {
  const racine = document.getElementById('racine')!;
  const Banc = BANCS[nom];
  flushSync(() => createRoot(racine).render(<Banc />));
}
