import { RATING_COLORS, type Rating } from '../../types/review';

interface Props {
  score: number;
  rating: Rating;
  docType: string;
  totalRounds: number;
}

export function ScoreRing({ score, rating, docType, totalRounds }: Props) {
  const color = RATING_COLORS[rating];
  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  const progress = (score / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-4">
      <svg width="190" height="190" viewBox="0 0 190 190">
        {/* Background track */}
        <circle cx="95" cy="95" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="12" />
        {/* Progress arc */}
        <circle
          cx="95" cy="95" r={radius} fill="none"
          stroke={color} strokeWidth="12"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - progress}
          strokeLinecap="round"
          transform="rotate(-90 95 95)"
          style={{ transition: 'stroke-dashoffset 0.8s ease-out' }}
        />
        {/* Score text */}
        <text x="95" y="85" textAnchor="middle" fill={color} fontSize="38" fontWeight="800">
          {score}
        </text>
        <text x="95" y="108" textAnchor="middle" fill="#94A3B8" fontSize="14">
          / 100
        </text>
      </svg>
      <div className="text-center">
        <div
          className="inline-flex items-center justify-center w-12 h-12 rounded-xl text-white text-xl font-extrabold shadow-md"
          style={{ backgroundColor: color }}
        >
          {rating}
        </div>
        <p className="text-xs text-gray-400 mt-2">{docType} | {totalRounds} 轮评审</p>
      </div>
    </div>
  );
}
