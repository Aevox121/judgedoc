import { useState, useEffect, useRef } from 'react';
import type { ReviewSummary } from '../../types/review';
import { RATING_COLORS } from '../../types/review';
import { reviewApi } from '../../api/reviewApi';

interface Props {
  currentId: string;
  currentTitle?: string;
  onSelect: (id: string) => void;
}

export function ReviewSwitcher({ currentId, currentTitle, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const [reviews, setReviews] = useState<ReviewSummary[]>([]);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  // Fetch reviews on mount and when dropdown opens
  useEffect(() => {
    reviewApi.listReviews().then(setReviews).catch(() => {});
  }, []);

  useEffect(() => {
    if (open) {
      reviewApi.listReviews().then(setReviews).catch(() => {});
    }
  }, [open]);

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const filtered = reviews.filter((r) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      r.title.toLowerCase().includes(q) ||
      r.docPath.toLowerCase().includes(q) ||
      r.docType.toLowerCase().includes(q)
    );
  });

  const current = reviews.find((r) => r.id === currentId);
  const displayTitle = current?.title || currentTitle || '当前评审';
  const reviewCount = reviews.length;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors max-w-[240px]"
        title="切换评审"
      >
        <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
        </svg>
        <span className="truncate">{displayTitle}</span>
        {reviewCount > 1 && (
          <span className="flex-shrink-0 text-[10px] px-1 py-0.5 bg-gray-100 text-gray-500 rounded">
            {reviewCount}
          </span>
        )}
        <svg className={`w-3 h-3 flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 w-96 bg-white rounded-lg shadow-xl border border-gray-200 z-50 overflow-hidden">
          {/* Search */}
          <div className="p-2 border-b border-gray-100">
            <input
              type="text"
              placeholder="搜索评审..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-400 focus:border-blue-400"
              autoFocus
            />
          </div>

          {/* List */}
          <div className="max-h-80 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-6 text-center text-sm text-gray-400">
                {search ? '无匹配结果' : '暂无评审记录'}
              </div>
            ) : (
              filtered.map((r) => (
                <button
                  key={r.id}
                  onClick={() => { onSelect(r.id); setOpen(false); setSearch(''); }}
                  className={`w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0 ${
                    r.id === currentId ? 'bg-blue-50/50' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-gray-900 truncate">
                          {r.title || Path_stem(r.docPath)}
                        </span>
                        {r.id === 'current' && (
                          <span className="flex-shrink-0 text-[10px] px-1.5 py-0.5 bg-green-100 text-green-700 rounded font-medium">
                            当前
                          </span>
                        )}
                        {r.id === currentId && r.id !== 'current' && (
                          <span className="flex-shrink-0 text-[10px] px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded font-medium">
                            查看中
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs text-gray-400">{r.docType}</span>
                        <span className="text-xs text-gray-300">|</span>
                        <span className="text-xs text-gray-400">{r.totalRounds} 轮</span>
                        {r.createdAt && (
                          <>
                            <span className="text-xs text-gray-300">|</span>
                            <span className="text-xs text-gray-400">{formatDate(r.createdAt)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    {r.rating && r.totalScore != null && (
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <span className="text-lg font-bold" style={{ color: RATING_COLORS[r.rating] }}>
                          {r.rating}
                        </span>
                        <span className="text-xs text-gray-400">{r.totalScore}</span>
                      </div>
                    )}
                    {!r.rating && r.phase !== 'completed' && (
                      <span className="text-[10px] px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded font-medium flex-shrink-0">
                        进行中
                      </span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Path_stem(path: string): string {
  const name = path.split(/[/\\]/).pop() || path;
  return name.replace(/\.[^.]+$/, '') || '未命名';
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}-${dd} ${hh}:${mi}`;
  } catch {
    return '';
  }
}
