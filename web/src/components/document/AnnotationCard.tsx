import {
  ROLE_LABELS, ROLE_COLORS, ANNOTATION_TYPE_LABELS, ANNOTATION_TYPE_COLORS,
  DIMENSION_LABELS, type Annotation, type Reply, type RoleName, type AnnotationType,
} from '../../types/review';

interface Props {
  annotation: Annotation;
  replies: Reply[];
  isSelected?: boolean;
  onClick?: () => void;
}

export function AnnotationCard({ annotation, replies, isSelected, onClick }: Props) {
  const role = (annotation._role || 'planner') as RoleName;
  const color = ROLE_COLORS[role] || '#6B7280';
  const typeColor = ANNOTATION_TYPE_COLORS[annotation.type as AnnotationType] || '#6B7280';
  const typeLabel = ANNOTATION_TYPE_LABELS[annotation.type as AnnotationType] || annotation.type;
  const dimLabel = DIMENSION_LABELS[annotation.dimension] || annotation.dimension;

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
      </div>
    </div>
  );
}
