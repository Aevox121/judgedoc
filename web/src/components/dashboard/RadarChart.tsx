import {
  Radar, RadarChart as RechartsRadarChart, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Legend,
} from 'recharts';
import { DIMENSION_LABELS, ROLE_LABELS, ROLE_COLORS, type DimensionScore, type RoleName } from '../../types/review';

interface Props {
  dimensions: Record<string, DimensionScore>;
}

export function RadarChart({ dimensions }: Props) {
  // Derive roles from dimension data
  const roles: RoleName[] = [];
  const roleSet = new Set<string>();
  for (const dim of Object.values(dimensions)) {
    for (const r of Object.keys(dim.role_scores)) {
      if (!roleSet.has(r)) { roleSet.add(r); roles.push(r as RoleName); }
    }
  }

  const data = Object.entries(dimensions).map(([key, dim]) => {
    const point: Record<string, string | number> = {
      dimension: DIMENSION_LABELS[key] || key,
      weighted: dim.weighted_score,
    };
    for (const role of roles) {
      point[role] = dim.role_scores[role] ?? 0;
    }
    return point;
  });

  return (
    <ResponsiveContainer width="100%" height={340}>
      <RechartsRadarChart data={data} cx="50%" cy="50%" outerRadius="72%">
        <PolarGrid stroke="#E2E8F0" />
        <PolarAngleAxis dataKey="dimension" tick={{ fontSize: 11, fill: '#64748B' }} />
        <PolarRadiusAxis domain={[0, 10]} tick={{ fontSize: 10, fill: '#94A3B8' }} />
        {roles.map((role) => (
          <Radar
            key={role}
            name={ROLE_LABELS[role]}
            dataKey={role}
            stroke={ROLE_COLORS[role]}
            fill={ROLE_COLORS[role]}
            fillOpacity={0.06}
            strokeWidth={1.5}
          />
        ))}
        <Radar
          name="加权平均"
          dataKey="weighted"
          stroke="#1E293B"
          fill="none"
          strokeWidth={2.5}
          strokeDasharray="5 3"
        />
        <Legend
          iconSize={8}
          wrapperStyle={{ fontSize: 11, color: '#64748B' }}
        />
      </RechartsRadarChart>
    </ResponsiveContainer>
  );
}
