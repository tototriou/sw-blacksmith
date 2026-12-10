import { CheckCircle2 } from 'lucide-react';
import { type ValidatedBuild } from '../../../lib/optimizerExclusion';
import { useTraduction } from '../../../hooks/useLangue';

export interface BandeauBuildValideProps {
  ownValidatedBuild: ValidatedBuild | undefined;
  runesAbsentesValidees: number[];
  artefactsAbsentsValides: number[];
}

// Le bandeau d'un build validé ne dit que ce qui manque au compte : quel
// équipement la fiche montre, la puce pressée de « Exemplaire » le dit déjà.
export default function BandeauBuildValide({ ownValidatedBuild, runesAbsentesValidees, artefactsAbsentsValides }: BandeauBuildValideProps) {
  const v = useTraduction().optimizer.validation;
  if (!ownValidatedBuild || (runesAbsentesValidees.length === 0 && artefactsAbsentsValides.length === 0)) return null;
  return (
    <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent">
      <CheckCircle2 size={13} className="flex-none" />
      <span className="grid min-w-0 flex-1">
        {runesAbsentesValidees.length > 0 && <span role="status" className="text-warn">
          {v.runesAbsentes(runesAbsentesValidees.length)}
        </span>}
        {artefactsAbsentsValides.length > 0 && <span role="status" className="text-warn">
          {v.artefactsAbsents(artefactsAbsentsValides.length)}
        </span>}
      </span>
    </div>
  );
}
