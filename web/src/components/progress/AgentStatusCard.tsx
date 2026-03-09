import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ROLE_LABELS, ROLE_COLORS, ANNOTATION_TYPE_LABELS, type RoleName, type AgentStatus, type AnnotationType } from '../../types/review';

interface Props {
  status: AgentStatus;
  annotationCounts?: Record<string, number>;
}

export function AgentStatusCard({ status, annotationCounts }: Props) {
  const role = status.role as RoleName;
  const color = ROLE_COLORS[role];
  const label = ROLE_LABELS[role];
  const isDisabled = status.state === 'disabled';
  const [showSummary, setShowSummary] = useState(false);

  return (
    <div className={`card p-4 min-w-[180px] ${isDisabled ? 'opacity-40 grayscale' : 'card-hover'}`}>
      {/* Header with colored top border */}
      <div className="flex items-center gap-2.5 mb-3">
        <span
          className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xs font-bold shadow-sm"
          style={{ backgroundColor: color }}
        >
          {label[0]}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-gray-900 text-sm">{label}</span>
            <StatusChip state={status.state} />
          </div>
        </div>
      </div>

      {status.state === 'running' && (
        <div className="flex items-center gap-2 text-sm text-blue-500">
          <span className="animate-spin inline-block w-3.5 h-3.5 border-2 border-blue-400 border-t-transparent rounded-full" />
          <span className="animate-soft-pulse">评审中...</span>
        </div>
      )}

      {status.state === 'disabled' && (
        <p className="text-sm text-gray-300">未启用</p>
      )}

      {status.state === 'pending' && (
        <p className="text-sm text-gray-300">等待中</p>
      )}

      {status.state === 'failed' && (
        <div className="text-sm">
          <p className="text-red-500 font-medium">评审失败</p>
          {status.error && <p className="text-xs text-red-400 mt-1">{status.error}</p>}
        </div>
      )}

      {status.state === 'completed' && (
        <div className="space-y-2.5">
          {/* Score row */}
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-gray-50 rounded-lg px-2.5 py-2 text-center">
              <div className="text-xs text-gray-400">通用均分</div>
              <div className="text-sm font-bold text-gray-800 mt-0.5">{status.commonScoreAvg ?? '-'}</div>
            </div>
            <div className="bg-gray-50 rounded-lg px-2.5 py-2 text-center">
              <div className="text-xs text-gray-400">专属均分</div>
              <div className="text-sm font-bold text-gray-800 mt-0.5">{status.roleScoreAvg ?? '-'}</div>
            </div>
          </div>

          {/* Annotation breakdown */}
          <div className="text-xs">
            <div className="flex items-center justify-between text-gray-500 mb-1.5">
              <span>批注数</span>
              <span className="font-semibold text-gray-800">{status.annotationCount ?? 0}</span>
            </div>
            {annotationCounts && Object.keys(annotationCounts).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {(Object.entries(ANNOTATION_TYPE_LABELS) as [AnnotationType, string][]).map(([type, typeLabel]) => {
                  const count = annotationCounts[type];
                  if (!count) return null;
                  const typeColors: Record<AnnotationType, string> = {
                    concern: 'bg-red-50 text-red-600',
                    suggestion: 'bg-blue-50 text-blue-600',
                    question: 'bg-amber-50 text-amber-600',
                    approval: 'bg-green-50 text-green-600',
                  };
                  return (
                    <span key={type} className={`px-1.5 py-0.5 rounded ${typeColors[type]}`}>
                      {typeLabel} {count}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Summary */}
          {status.summary && (
            <p
              className="text-xs text-gray-400 line-clamp-2 pt-2 border-t border-gray-100 italic cursor-pointer hover:text-gray-600 transition-colors"
              onClick={(e) => { e.stopPropagation(); setShowSummary(true); }}
              title="点击查看完整评价"
            >
              "{status.summary}"
            </p>
          )}
        </div>
      )}

      {/* Summary modal via portal */}
      {showSummary && status.summary && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowSummary(false)}>
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100">
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-xs font-bold"
                style={{ backgroundColor: color }}
              >
                {label[0]}
              </span>
              <span className="text-sm font-semibold" style={{ color }}>{label}评价总结</span>
              <button className="ml-auto text-gray-400 hover:text-gray-600 transition-colors" onClick={() => setShowSummary(false)}>
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-5 py-4 max-h-[60vh] overflow-y-auto">
              <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{status.summary}</p>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function StatusChip({ state }: { state: string }) {
  switch (state) {
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-green-700 bg-green-50 px-1.5 py-0.5 rounded-full">
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          完成
        </span>
      );
    case 'running':
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded-full">
          进行中
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center text-[10px] font-medium text-red-700 bg-red-50 px-1.5 py-0.5 rounded-full">
          失败
        </span>
      );
    case 'disabled':
      return (
        <span className="inline-flex items-center text-[10px] font-medium text-gray-400 bg-gray-50 px-1.5 py-0.5 rounded-full">
          未启用
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center text-[10px] font-medium text-gray-400 bg-gray-50 px-1.5 py-0.5 rounded-full">
          等待
        </span>
      );
  }
}
