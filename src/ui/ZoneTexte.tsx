import { forwardRef } from 'react';

// Saisie de texte sur plusieurs lignes : une consigne, une note.
//
// ⚠️ **Le texte est TRIMÉ à la sortie du champ, jamais à la frappe** (la règle
// de `Champ`) : trimer pendant qu'on tape empêcherait d'écrire une espace ou un
// retour à la ligne. Les retours à la ligne INTÉRIEURS sont conservés : ils font
// la mise en forme voulue par l'auteur, rendue ensuite en `whitespace-pre-line`.
//
// ⚠️ Bordure seule au focus, **sans halo** : voir docs/03-developpeur/interface/.

export interface ZoneTexteProps extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> {
  value: string;
  onChange: (valeur: string) => void;
}

const ZoneTexte = forwardRef<HTMLTextAreaElement, ZoneTexteProps>(function ZoneTexte({ value, onChange, onBlur, className = '', ...reste }, ref) {
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => {
        const t = e.target.value.trim();
        if (t !== value) onChange(t);
        onBlur?.(e);
      }}
      className={`w-full resize-y rounded-lg border border-border bg-panel px-2.5 py-1.5 text-xs text-ink outline-none
        transition placeholder:text-ink-dim focus:border-accent ${className}`}
      {...reste}
    />
  );
});

export default ZoneTexte;
