import { RATING_COLORS, type CalculatedScores } from '../../types/review';

interface Props {
  scores: CalculatedScores;
}

export function CompletionSummary({ scores }: Props) {
  const ratingColor = RATING_COLORS[scores.rating];

  return (
    <div className="card overflow-hidden">
      <div className="bg-gradient-to-r from-gray-50 to-white px-6 py-2 border-b border-gray-100">
        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">评审完成</span>
      </div>
      <div className="p-6 flex items-center gap-8">
        {/* Score circle */}
        <div className="flex items-center gap-5">
          <div className="relative">
            <svg width="80" height="80" viewBox="0 0 80 80">
              <circle cx="40" cy="40" r="34" fill="none" stroke="#F1F5F9" strokeWidth="6" />
              <circle
                cx="40" cy="40" r="34" fill="none"
                stroke={ratingColor} strokeWidth="6"
                strokeDasharray={2 * Math.PI * 34}
                strokeDashoffset={2 * Math.PI * 34 * (1 - scores.total_score / 100)}
                strokeLinecap="round"
                transform="rotate(-90 40 40)"
              />
              <text x="40" y="44" textAnchor="middle" fill={ratingColor} fontSize="22" fontWeight="800">
                {scores.total_score}
              </text>
            </svg>
          </div>
          <div>
            <div className="text-4xl font-extrabold tracking-tight" style={{ color: ratingColor }}>
              {scores.rating}
            </div>
            <div className="text-xs text-gray-400 mt-0.5">最终评级</div>
          </div>
        </div>

        {/* Veto alert inline */}
        {scores.veto_triggered && (
          <div className="flex-1 bg-red-50 border border-red-200 rounded-xl px-5 py-3">
            <div className="flex items-center gap-2 mb-1">
              <svg className="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <span className="text-red-700 font-semibold text-sm">触发否决线</span>
            </div>
            <ul className="space-y-0.5">
              {scores.veto_reasons.map((r, i) => (
                <li key={i} className="text-xs text-red-600">• {r}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
