import { useState, Fragment } from 'react';
import type { ReviewSession, RoleName } from '../types/review';
import { DIMENSION_LABELS, ROLE_LABELS, ROLE_COLORS, ROLES } from '../types/review';

interface Props {
  review: ReviewSession;
}

export function ScoresPage({ review }: Props) {
  const { scores, rounds } = review;
  const [expandedDim, setExpandedDim] = useState<string | null>(null);
  const enabledRoles = ROLES.filter(r => !review.enabledAgents || review.enabledAgents.includes(r));
  const [activeRole, setActiveRole] = useState<RoleName>(enabledRoles[0] || ROLES[0]);

  if (!scores) {
    return <div className="p-6 text-center text-gray-400">评审尚未完成，暂无评分数据</div>;
  }

  return (
    <div className="p-6 space-y-6 max-w-screen-2xl mx-auto">
      {/* Common dimensions table */}
      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 bg-gray-50/50">
          <h3 className="text-sm font-semibold text-gray-700">通用维度明细</h3>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100">
              <th className="text-left px-6 py-3.5 font-semibold text-gray-600 w-40">维度</th>
              {ROLES.map((role) => {
                const disabled = !enabledRoles.includes(role);
                return (
                  <th key={role} className={`text-center px-3 py-3.5 font-semibold w-20 ${disabled ? 'opacity-30' : ''}`}>
                    <div className="flex flex-col items-center gap-1">
                      <span
                        className="w-5 h-5 rounded-md flex items-center justify-center text-white text-[10px] font-bold"
                        style={{ backgroundColor: ROLE_COLORS[role] }}
                      >
                        {ROLE_LABELS[role][0]}
                      </span>
                      <span style={{ color: ROLE_COLORS[role] }} className="text-xs">{ROLE_LABELS[role]}</span>
                    </div>
                  </th>
                );
              })}
              <th className="text-center px-6 py-3.5 font-bold text-gray-900 w-24">加权分</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(scores.common_dimensions).map(([key, dim]) => (
              <Fragment key={key}>
                <tr
                  className="border-b border-gray-50 hover:bg-blue-50/30 cursor-pointer transition-colors"
                  onClick={() => setExpandedDim(expandedDim === key ? null : key)}
                >
                  <td className="px-6 py-3.5 text-gray-700 font-medium">
                    <span className="text-gray-400 mr-2 text-xs">{expandedDim === key ? '▾' : '▸'}</span>
                    {DIMENSION_LABELS[key] || key}
                  </td>
                  {ROLES.map((role) => {
                    const score = dim.role_scores[role];
                    const disabled = !enabledRoles.includes(role);
                    return (
                      <td key={role} className={`text-center px-3 py-3.5 ${disabled ? 'opacity-30' : ''}`}>
                        {score != null ? (
                          <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-sm font-bold ${
                            score >= 7 ? 'bg-green-50 text-green-700' :
                            score >= 4 ? 'bg-amber-50 text-amber-700' :
                            'bg-red-50 text-red-700'
                          }`}>
                            {score}
                          </span>
                        ) : (
                          <span className="text-gray-300">-</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="text-center px-6 py-3.5">
                    <span className="inline-flex items-center justify-center w-14 h-8 rounded-lg bg-gray-900 text-white text-sm font-bold">
                      {dim.weighted_score.toFixed(1)}
                    </span>
                  </td>
                </tr>
                {expandedDim === key && (
                  <tr>
                    <td colSpan={ROLES.length + 2} className="bg-gray-50/70 px-8 py-5" style={{ opacity: 1 }}>
                      <DimensionDetail
                        dimKey={key}
                        rounds={rounds}
                        weightPct={dim.weight_pct}
                        contribution={dim.contribution}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* Role-specific dimensions */}
      <div className="card p-6">
        <h3 className="text-sm font-semibold text-gray-700 mb-4">角色专属维度</h3>
        <div className="flex gap-2 mb-5">
          {ROLES.map((role) => {
            const disabled = !enabledRoles.includes(role);
            return (
              <button
                key={role}
                onClick={() => !disabled && setActiveRole(role)}
                className={`px-4 py-2 text-xs font-medium rounded-lg border-2 transition-all ${
                  disabled
                    ? 'text-gray-300 border-gray-100 bg-gray-50 cursor-not-allowed'
                    : activeRole === role
                      ? 'text-white border-transparent shadow-sm'
                      : 'text-gray-500 border-gray-200 bg-white hover:border-gray-300'
                }`}
                style={activeRole === role && !disabled ? { backgroundColor: ROLE_COLORS[role], borderColor: ROLE_COLORS[role] } : undefined}
              >
                {ROLE_LABELS[role]}
              </button>
            );
          })}
        </div>
        {scores.role_specific[activeRole] ? (
          <div className="space-y-3">
            {Object.entries(scores.role_specific[activeRole].dimensions).map(([key, score]) => (
              <div key={key} className="flex items-center gap-4">
                <span className="text-sm text-gray-600 w-36 font-medium">{key}</span>
                <div className="flex-1 bg-gray-100 rounded-full h-5 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${(score / 10) * 100}%`,
                      backgroundColor: ROLE_COLORS[activeRole],
                    }}
                  />
                </div>
                <span className="text-sm font-bold text-gray-900 w-14 text-right">{score}/10</span>
              </div>
            ))}
            <div className="flex gap-6 text-xs text-gray-400 mt-4 pt-4 border-t border-gray-100">
              <span>平均分: <strong className="text-gray-700">{scores.role_specific[activeRole].avg_score.toFixed(1)}</strong></span>
              <span>权重: <strong className="text-gray-700">{scores.role_specific[activeRole].weight_pct}%</strong></span>
              <span>贡献: <strong className="text-gray-700">{scores.role_specific[activeRole].contribution.toFixed(1)}分</strong></span>
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-400">该角色无专属维度数据</p>
        )}
      </div>
    </div>
  );
}

function DimensionDetail({
  dimKey, rounds, weightPct, contribution,
}: {
  dimKey: string;
  rounds: ReviewSession['rounds'];
  weightPct: number;
  contribution: number;
}) {
  const lastRound = rounds[rounds.length - 1];
  if (!lastRound) return null;

  return (
    <div className="space-y-3 text-sm">
      <div className="flex gap-4 text-xs text-gray-400 mb-3">
        <span>权重: <strong className="text-gray-600">{weightPct}%</strong></span>
        <span>贡献: <strong className="text-gray-600">{contribution.toFixed(1)}分</strong></span>
      </div>
      {ROLES.map((role) => {
        const roleData = lastRound.roles[role];
        if (!roleData) return null;
        const scoreEntry = roleData.common_scores[dimKey];
        if (!scoreEntry) return null;
        return (
          <div key={role} className="border-l-3 pl-4 py-2 rounded-r-lg bg-white" style={{ borderLeftColor: ROLE_COLORS[role], borderLeftWidth: 3 }}>
            <div className="flex items-center gap-2 mb-1">
              <span className="font-semibold text-sm" style={{ color: ROLE_COLORS[role] }}>{ROLE_LABELS[role]}</span>
              <span className="text-xs font-bold text-gray-700 bg-gray-100 px-2 py-0.5 rounded">{scoreEntry.score}分</span>
            </div>
            <p className="text-gray-500 text-xs leading-relaxed">{scoreEntry.evidence}</p>
            {scoreEntry.suggestion && (
              <p className="text-blue-600 text-xs mt-1 flex items-start gap-1">
                <span className="flex-shrink-0">💡</span>
                <span>{scoreEntry.suggestion}</span>
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
