import { useMemo } from 'react';
import { DIMENSION_LABELS, ROLE_LABELS, ROLE_COLORS, type DimensionScore, type RoleName } from '../../types/review';

interface Props {
  dimensions: Record<string, DimensionScore>;
}

export function DimensionBarChart({ dimensions }: Props) {
  const entries = Object.entries(dimensions);
  const maxScore = 10;

  // Derive roles from dimension data
  const roles = useMemo(() => {
    const roleSet = new Set<string>();
    for (const dim of Object.values(dimensions)) {
      for (const r of Object.keys(dim.role_scores)) roleSet.add(r);
    }
    return Array.from(roleSet) as RoleName[];
  }, [dimensions]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-700">通用维度得分</h3>
        <div className="flex gap-3">
          {roles.map((role) => (
            <div key={role} className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: ROLE_COLORS[role] }} />
              {ROLE_LABELS[role]}
            </div>
          ))}
        </div>
      </div>
      {entries.map(([key, dim]) => (
        <div key={key} className="group">
          <div className="flex items-center justify-between text-sm mb-1.5">
            <span className="text-gray-600 font-medium">{DIMENSION_LABELS[key] || key}</span>
            <span className="font-bold text-gray-900">{dim.weighted_score.toFixed(1)}</span>
          </div>
          {/* Stacked bar */}
          <div className="flex h-6 rounded-lg overflow-hidden bg-gray-100 gap-px">
            {roles.map((role) => {
              const roleScore = dim.role_scores[role];
              if (roleScore == null) return null;
              const width = (roleScore / maxScore / roles.length) * 100;
              return (
                <div
                  key={role}
                  className="h-full transition-all relative group/bar"
                  style={{
                    width: `${width}%`,
                    backgroundColor: ROLE_COLORS[role],
                  }}
                  title={`${ROLE_LABELS[role]}: ${roleScore}`}
                >
                  {/* Score label on hover */}
                  <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white opacity-0 group-hover:opacity-100 transition-opacity">
                    {roleScore}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
