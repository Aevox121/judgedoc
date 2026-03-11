import { useState } from 'react';
import {
  ROLE_LABELS, ROLE_COLORS, ANNOTATION_TYPE_LABELS, ANNOTATION_TYPE_COLORS,
  DIMENSION_LABELS, type Annotation, type Reply, type RoleName, type AnnotationType,
  type HumanComment,
} from '../../types/review';
import { isExportMode } from '../../exportMode';

interface Props {
  annotation: Annotation;
  replies: Reply[];
  comments: HumanComment[];
  isSelected?: boolean;
  onClick?: () => void;
  onAddComment?: (annotationId: string, content: string) => void;
  onDeleteComment?: (commentId: string) => void;
}

export function AnnotationCard({ annotation, replies, comments, isSelected, onClick, onAddComment, onDeleteComment }: Props) {
  const role = (annotation._role || 'planner') as RoleName;
  const color = ROLE_COLORS[role] || '#6B7280';
  const typeColor = ANNOTATION_TYPE_COLORS[annotation.type as AnnotationType] || '#6B7280';
  const typeLabel = ANNOTATION_TYPE_LABELS[annotation.type as AnnotationType] || annotation.type;
  const dimLabel = DIMENSION_LABELS[annotation.dimension] || annotation.dimension;

  const [draft, setDraft] = useState('');
  const [showInput, setShowInput] = useState(false);
  const exportMode = isExportMode();

  const handleSubmit = () => {
    const text = draft.trim();
    if (!text || !onAddComment) return;
    onAddComment(annotation.id, text);
    setDraft('');
    setShowInput(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
    if (e.key === 'Escape') {
      setShowInput(false);
      setDraft('');
    }
  };

  return (
    <div
      className={`card overflow-hidden transition-all cursor-pointer ${
        isSelected
          ? 'ring-2 ring-yellow-400 shadow-md'
          : 'hover:shadow-md'
      }`}
      onClick={onClick}
    >
      {/* Color top bar */}
      <div className="h-1" style={{ backgroundColor: color }} />

      <div className="p-4">
        {/* Header */}
        <div className="flex items-center gap-2 mb-2.5">
          <span
            className="w-6 h-6 rounded-md flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0"
            style={{ backgroundColor: color }}
          >
            {(ROLE_LABELS[role] || role)[0]}
          </span>
          <span className="text-sm font-semibold" style={{ color }}>
            {ROLE_LABELS[role] || role}
          </span>
          <span className="text-[10px] text-gray-400 font-mono">{annotation.id}</span>
        </div>

        {/* Tags */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-[10px] px-2 py-0.5 rounded-full text-white font-medium" style={{ backgroundColor: typeColor }}>
            {typeLabel}
          </span>
          <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
            {dimLabel}
          </span>
          {(() => {
            const impact = typeof annotation.score_impact === 'number'
              ? annotation.score_impact
              : typeof annotation.score_impact === 'object' && annotation.score_impact
                ? Object.values(annotation.score_impact as Record<string, number>).reduce((a: number, b: number) => a + b, 0)
                : 0;
            return impact !== 0 ? (
              <span className={`text-xs font-bold px-2 py-0.5 rounded ${
                impact < 0 ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-600'
              }`}>
                {impact > 0 ? '+' : ''}{Math.round(impact * 100) / 100}
              </span>
            ) : null;
          })()}
        </div>

        {/* Original text */}
        <div className="text-xs text-gray-400 italic bg-gray-50 rounded-lg px-3 py-2 mb-3 line-clamp-2 border-l-2 border-gray-200">
          "{annotation.original_text}"
        </div>

        {/* Content */}
        <p className="text-sm text-gray-700 leading-relaxed">{annotation.content}</p>

        {/* Suggestion */}
        {annotation.suggestion && (
          <div className="mt-2 text-xs bg-blue-50 rounded-lg px-3 py-2 border-l-2 border-blue-300">
            <span className="font-semibold text-blue-600">修改建议：</span>
            <span className="text-blue-800">{annotation.suggestion}</span>
          </div>
        )}

        {/* Replies */}
        {replies.length > 0 && (
          <div className="mt-3 border-t border-gray-100 pt-3 space-y-2">
            <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
              讨论线程 ({replies.length})
            </span>
            {replies.map((reply, i) => {
              const replyRole = (reply._role || 'planner') as RoleName;
              const replyColor = ROLE_COLORS[replyRole] || '#6B7280';
              const replyType = reply.type || (reply as any).action || 'agree';
              const normalizedType = replyType === 'partially_agree' ? 'agree' : replyType;
              const typeMap: Record<string, string> = { agree: '赞同', disagree: '反对', supplement: '补充' };
              const typeStyleMap: Record<string, string> = {
                agree: 'bg-green-50 text-green-600',
                disagree: 'bg-red-50 text-red-600',
                supplement: 'bg-blue-50 text-blue-600',
              };
              return (
                <div key={i} className="flex gap-2 text-xs bg-gray-50/50 rounded-lg p-2">
                  <span
                    className="w-4 h-4 rounded flex items-center justify-center text-white text-[8px] font-bold flex-shrink-0 mt-0.5"
                    style={{ backgroundColor: replyColor }}
                  >
                    {(ROLE_LABELS[replyRole])[0]}
                  </span>
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="font-semibold" style={{ color: replyColor }}>{ROLE_LABELS[replyRole]}</span>
                      <span className="text-gray-400">R{reply._round}</span>
                      <span className={`px-1 py-0 rounded text-[10px] font-medium ${typeStyleMap[normalizedType] || 'bg-gray-100 text-gray-500'}`}>
                        {typeMap[normalizedType] || normalizedType}
                      </span>
                    </div>
                    <p className="text-gray-600 leading-relaxed">{reply.content}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Human Comments */}
        {comments.length > 0 && (
          <div className={`mt-3 border-t border-gray-100 pt-3 space-y-2 ${replies.length === 0 ? '' : ''}`}>
            <span className="text-[10px] font-semibold text-amber-500 uppercase tracking-wider">
              评论 ({comments.length})
            </span>
            {comments.map((comment) => (
              <div key={comment.id} className="flex gap-2 text-xs bg-amber-50/50 rounded-lg p-2 group">
                <span className="w-4 h-4 rounded flex items-center justify-center bg-amber-500 text-white text-[8px] font-bold flex-shrink-0 mt-0.5">
                  人
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <span className="font-semibold text-amber-600">{comment.author}</span>
                    <span className="text-gray-400">
                      {comment.created_at?.replace('T', ' ').slice(5, 16)}
                    </span>
                    {!exportMode && onDeleteComment && (
                      <button
                        className="ml-auto opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 transition-all"
                        onClick={(e) => { e.stopPropagation(); onDeleteComment(comment.id); }}
                        title="删除评论"
                      >
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </div>
                  <p className="text-gray-600 leading-relaxed whitespace-pre-wrap">{comment.content}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Add Comment Button / Input */}
        {!exportMode && (
          <div className="mt-3 border-t border-gray-100 pt-2" onClick={(e) => e.stopPropagation()}>
            {!showInput ? (
              <button
                className="text-xs text-gray-400 hover:text-amber-500 transition-colors flex items-center gap-1"
                onClick={() => setShowInput(true)}
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
                添加评论
              </button>
            ) : (
              <div className="space-y-2">
                <textarea
                  autoFocus
                  rows={2}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="输入评论... (Enter 发送, Esc 取消)"
                  className="w-full text-xs border border-gray-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-amber-400 focus:border-amber-400 resize-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    className="text-xs text-gray-400 hover:text-gray-600 px-2 py-0.5"
                    onClick={() => { setShowInput(false); setDraft(''); }}
                  >
                    取消
                  </button>
                  <button
                    className="text-xs bg-amber-500 text-white px-3 py-0.5 rounded hover:bg-amber-600 disabled:opacity-40 transition-colors"
                    disabled={!draft.trim()}
                    onClick={handleSubmit}
                  >
                    发送
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
