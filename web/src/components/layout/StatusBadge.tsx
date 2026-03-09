import { PHASE_LABELS, RATING_COLORS, type ReviewPhase, type Rating } from '../../types/review';

interface Props {
  phase: ReviewPhase;
  rating?: Rating;
}

const PHASE_STYLES: Record<ReviewPhase, { bg: string; text: string }> = {
  parsing: { bg: 'bg-gray-100', text: 'text-gray-600' },
  reviewing: { bg: 'bg-blue-50', text: 'text-blue-700' },
  converging: { bg: 'bg-amber-50', text: 'text-amber-700' },
  calculating: { bg: 'bg-amber-50', text: 'text-amber-700' },
  producing: { bg: 'bg-purple-50', text: 'text-purple-700' },
  generating: { bg: 'bg-amber-50', text: 'text-amber-700' },
  completed: { bg: 'bg-green-50', text: 'text-green-700' },
};

export function StatusBadge({ phase, rating }: Props) {
  const label = phase === 'completed' && rating ? `${PHASE_LABELS[phase]} ${rating}` : PHASE_LABELS[phase];
  const isPulsing = phase !== 'completed' && phase !== 'parsing';

  if (phase === 'completed' && rating) {
    const color = RATING_COLORS[rating];
    return (
      <span
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-white shadow-sm"
        style={{ backgroundColor: color }}
      >
        {label}
      </span>
    );
  }

  const style = PHASE_STYLES[phase];
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${style.bg} ${style.text}`}>
      {isPulsing && (
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-40" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-current opacity-70" />
        </span>
      )}
      {label}
    </span>
  );
}
