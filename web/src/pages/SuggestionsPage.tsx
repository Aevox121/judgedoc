import { useState, useMemo } from 'react';
import type { ReviewSession, RoleName } from '../types/review';
import { ROLE_LABELS, ROLE_COLORS } from '../types/review';

interface Props {
  review: ReviewSession;
}

/** Extract items from a priority group — handles both string[] and {title,detail}[] */
function extractItems(items: unknown[]): string[] {
  return items.map((item) => {
    if (typeof item === 'string') return item;
    if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const title = (obj.title || '') as string;
      const detail = (obj.detail || '') as string;
      return title ? `【${title}】${detail}` : detail;
    }
    return String(item);
  });
}

interface NormalizedVerdict {
  comments: string;
  mustFix: string[];
  shouldFix: string[];
  optional: string[];
  disputes: DisputeData[];
}

interface DisputeData {
  title: string;
  agents: string[];
  views: [string, string][];
  resolution: string;
  reason: string;
}

/** Normalize verdict from either backend-normalized or raw format */
function normalizeVerdict(v: any): NormalizedVerdict {
  // Comments: try normalized then raw
  const comments = v.final_comments || v.producer_notes || v.one_line_summary || '';

  // Priorities: try normalized then raw
  let mustFix: string[] = [];
  let shouldFix: string[] = [];
  let optional: string[] = [];

  if (v.improvement_priorities) {
    // Normalized format
    mustFix = (v.improvement_priorities.must_fix || []).map((i: any) => typeof i === 'string' ? i : '');
    mustFix = mustFix.filter(Boolean);
    shouldFix = (v.improvement_priorities.should_fix || []).map((i: any) => typeof i === 'string' ? i : '');
    shouldFix = shouldFix.filter(Boolean);
    optional = (v.improvement_priorities.optional || []).map((i: any) => typeof i === 'string' ? i : '');
    optional = optional.filter(Boolean);
  }

  if (mustFix.length === 0 && v.priority_improvements) {
    // Raw format: P0_blocker + P1_must_fix -> mustFix, P2_should_fix, P3_nice_to_have
    const pi = v.priority_improvements;
    mustFix = extractItems([...(pi.P0_blocker || []), ...(pi.P1_must_fix || [])]);
    shouldFix = extractItems(pi.P2_should_fix || []);
    optional = extractItems(pi.P3_nice_to_have || []);
  }

  // Disputes: try normalized then raw
  let disputes: DisputeData[] = [];

  if (v.verdicts && v.verdicts.length > 0) {
    disputes = v.verdicts.map((d: any) => ({
      title: d.dispute || '',
      agents: d.agents_involved || [],
      views: d.views ? Object.entries(d.views) : [],
      resolution: d.verdict || '',
      reason: d.reason || '',
    }));
  } else if (v.dispute_resolutions && v.dispute_resolutions.length > 0) {
    disputes = v.dispute_resolutions.map((dr: any) => ({
      title: dr.topic || '',
      agents: Object.keys(dr.agent_positions || {}),
      views: Object.entries(dr.agent_positions || {}).map(([k, v]) => [k, typeof v === 'string' ? v : String(v)]) as [string, string][],
      resolution: dr.resolution || '',
      reason: dr.impact || '',
    }));
  }

  return { comments, mustFix, shouldFix, optional, disputes };
}

export function SuggestionsPage({ review }: Props) {
  const rawVerdict = review.verdict;

  const data = useMemo(() => {
    if (!rawVerdict) return null;
    return normalizeVerdict(rawVerdict);
  }, [rawVerdict]);

  if (!data) {
    return <div className="p-6 text-center text-gray-400">评审尚未完成，暂无改进建议</div>;
  }

  const { comments, mustFix, shouldFix, optional, disputes } = data;

  return (
    <div className="p-6 space-y-6 max-w-screen-2xl mx-auto">
      {/* Producer summary */}
      {comments && (
        <div className="card overflow-hidden">
          <div className="bg-gradient-to-r from-gray-50 to-white px-6 py-3 border-b border-gray-100">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">制作人总评</span>
          </div>
          <div className="p-6">
            <div className="text-gray-700 leading-relaxed text-[15px] whitespace-pre-line">{comments}</div>
          </div>
        </div>
      )}

      {/* Improvement priorities */}
      <PrioritySection title="必须修改" items={mustFix} color="#EF4444" icon="🔴" />
      <PrioritySection title="强烈建议" items={shouldFix} color="#F59E0B" icon="🟡" />
      <PrioritySection title="可选优化" items={optional} color="#10B981" icon="🟢" />

      {/* Dispute verdicts */}
      {disputes.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
            争议裁决
            <span className="text-xs font-normal text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
              {disputes.length}
            </span>
          </h3>
          {disputes.map((d, i) => (
            <DisputeCard key={i} data={d} />
          ))}
        </div>
      )}
    </div>
  );
}

function PrioritySection({ title, items, color, icon }: { title: string; items: string[]; color: string; icon: string }) {
  const [expanded, setExpanded] = useState(true);

  if (items.length === 0) return null;

  return (
    <div className="card overflow-hidden">
      <button
        className="w-full flex items-center justify-between px-6 py-4 hover:bg-gray-50/50 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-3">
          <span className="text-base">{icon}</span>
          <span className="text-sm font-semibold text-gray-800">{title}</span>
          <span className="text-xs text-white font-medium px-2 py-0.5 rounded-full" style={{ backgroundColor: color }}>
            {items.length}
          </span>
        </div>
        <svg
          className={`w-4 h-4 text-gray-400 transition-transform ${expanded ? 'rotate-180' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {expanded && (
        <div className="px-6 pb-5 space-y-2.5">
          {items.map((item, i) => (
            <div key={i} className="flex gap-3 text-sm text-gray-700 bg-gray-50 rounded-lg px-4 py-3">
              <span className="font-bold text-gray-400 flex-shrink-0 w-6">{i + 1}.</span>
              <span className="leading-relaxed">{item}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DisputeCard({ data }: { data: DisputeData }) {
  const [showDetail, setShowDetail] = useState(false);

  return (
    <div className="card overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-gray-100">
        <h4 className="text-sm font-semibold text-gray-900 mb-2">{data.title}</h4>
        <div className="flex flex-wrap gap-1.5">
          {data.agents.map((agent) => {
            const color = ROLE_COLORS[agent as RoleName] || '#6B7280';
            const label = ROLE_LABELS[agent as RoleName] || agent;
            return (
              <span
                key={agent}
                className="text-[10px] px-2 py-0.5 rounded-full text-white font-medium"
                style={{ backgroundColor: color }}
              >
                {label}
              </span>
            );
          })}
        </div>
      </div>

      {/* Views */}
      {data.views.length > 0 && (
        <div className="grid grid-cols-2 gap-px bg-gray-100">
          {data.views.map(([agent, view]) => {
            const color = ROLE_COLORS[agent as RoleName] || '#6B7280';
            const label = ROLE_LABELS[agent as RoleName] || agent;
            return (
              <div key={agent} className="bg-white p-4">
                <div className="flex items-center gap-2 mb-2">
                  <span
                    className="w-5 h-5 rounded-md flex items-center justify-center text-white text-[10px] font-bold"
                    style={{ backgroundColor: color }}
                  >
                    {label[0]}
                  </span>
                  <span className="text-xs font-semibold" style={{ color }}>{label}</span>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">{view}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* Resolution */}
      <div className="bg-gray-50 border-t border-gray-100 px-5 py-4">
        <div className="flex items-start gap-3">
          <span className="w-6 h-6 rounded-md bg-gray-200 flex items-center justify-center text-[10px] font-bold text-gray-600 flex-shrink-0 mt-0.5">
            裁
          </span>
          <div className="flex-1">
            <p className="text-sm text-gray-800 leading-relaxed">{data.resolution}</p>
            {data.reason && (
              <>
                <button
                  className="text-xs text-blue-500 hover:text-blue-700 mt-1.5 transition-colors"
                  onClick={() => setShowDetail(!showDetail)}
                >
                  {showDetail ? '收起详情 ▲' : '查看详情 ▼'}
                </button>
                {showDetail && (
                  <p className="text-xs text-gray-500 mt-2 leading-relaxed bg-white rounded-lg p-3">{data.reason}</p>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
