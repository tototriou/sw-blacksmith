// Le repère de l'application de DÉVELOPPEMENT (`npm run dev`, `npm run bureau`,
// et l'app d'essai `npm run bureau:local`) :
// un cadre bleu autour de la fenêtre et un onglet « DEV » dans son coin. Sans
// lui, rien ne la distingue de l'app installée, ouverte à côté.
//
// ⚠️ Jamais en production : src/main.tsx ne l'importe qu'en développement et sous
// le mode `essai`, que le build publié retire. Son texte n'est donc pas de
// l'interface, et ne passe pas par le dictionnaire.
// ⚠️ Au-dessus de tout, mais hors du flux et transparent aux gestes : il ne
// déplace rien et ne prend aucun clic. L'onglet tient dans la marge du haut,
// libre aux deux formats (logo de la barre latérale, barre supérieure).
const MENTION = 'DEV';

export default function MarqueurDev() {
  return (
    <div aria-hidden="true" data-marqueur-dev className="pointer-events-none fixed inset-0 z-[80] border-2 border-serie-1">
      <span className="absolute left-0 top-0 rounded-br bg-serie-1 px-1.5 text-nano font-bold leading-none text-bg">{MENTION}</span>
    </div>
  );
}
