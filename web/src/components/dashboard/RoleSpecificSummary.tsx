import { ROLE_LABELS, ROLE_COLORS, type RoleSpecificScore, type RoleName } from '../../types/review';

interface Props {
  roleScores: Record<string, RoleSpecificScore>;
}

export function RoleSpecificSummary({ roleScores }: Props) {
  const entries = Object.entries(roleScores);

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-700">角色专属维度</h3>
      {entries.map(([role, data]) => {
        const color = ROLE_COLORS[role as RoleName] || '#6B7280';
        const label = ROLE_LABELS[role as RoleName] || role;
        const barWidth = (data.avg_score / 10) * 100;
        return (
          <div key={role} className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className="w-5 h-5 rounded-md flex items-center justify-center text-white text-[10px] font-bold"
                  style={{ backgroundColor: color }}
                >
                  {label[0]}
                </span>
                <span className="text-sm font-medium text-gray-700">{label}</span>
              </div>
              <div className="flex items-center gap-3 text-xs text-gray-400">
                <span>权重 {data.weight_pct}%</span>
                <span>贡献 {data.contribution.toFixed(1)}分</span>
                <span className="font-bold text-gray-800 text-sm">{data.avg_score.toFixed(1)}</span>
              </div>
            </div>
            <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${barWidth}%`, backgroundColor: color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
