import type { ReviewSession } from '../../types/review';
import { RATING_COLORS } from '../../types/review';
import { StatusBadge } from './StatusBadge';
import { ReviewSwitcher } from './ReviewSwitcher';
import { isExportMode } from '../../exportMode';

interface Props {
  review: ReviewSession;
  reviewId: string;
  onSwitchReview: (id: string) => void;
}

export function ReviewHeader({ review, reviewId, onSwitchReview }: Props) {
  const { scores, status } = review;

  const displayTitle = review.title || review.docPath || '策划文档评审';

  return (
    <header className="bg-white border-b border-gray-200/80 px-8 py-5 shadow-sm">
      <div className="flex items-center justify-between max-w-screen-2xl mx-auto">
        <div className="flex items-center gap-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-sm font-bold shadow-sm">
              AI
            </div>
            <div>
              <h1 className="text-base font-semibold text-gray-900 truncate max-w-md leading-tight">
                {displayTitle}
              </h1>
              <p className="text-xs text-gray-400 mt-0.5">{review.docType} | {review.totalRounds} 轮评审</p>
            </div>
          </div>
          <StatusBadge phase={status.phase} rating={scores?.rating} />
        </div>
        <div className="flex items-center gap-4">
          {!isExportMode() && status.phase === 'completed' && (
            <button
              onClick={() => {
                window.open(`/api/reviews/${reviewId}/export`, '_blank');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
              title="导出为独立HTML文件"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              导出HTML
            </button>
          )}
          {!isExportMode() && <ReviewSwitcher currentId={reviewId} currentTitle={displayTitle} onSelect={onSwitchReview} />}
          {scores && (
            <div className="flex items-center gap-2">
              <span className="text-3xl font-extrabold tracking-tight" style={{ color: RATING_COLORS[scores.rating] }}>
                {scores.total_score}
              </span>
              <div className="flex flex-col">
                <span className="text-xs text-gray-400 leading-tight">/ 100</span>
                <span className="text-lg font-bold leading-tight" style={{ color: RATING_COLORS[scores.rating] }}>
                  {scores.rating}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
