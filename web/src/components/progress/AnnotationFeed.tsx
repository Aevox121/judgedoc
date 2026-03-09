import {
  ROLE_LABELS, ROLE_COLORS, ANNOTATION_TYPE_LABELS, ANNOTATION_TYPE_COLORS,
  type Annotation, type RoleName, type AnnotationType,
} from '../../types/review';

interface Props {
  annotations: Annotation[];
}

export function AnnotationFeed({ annotations }: Props) {
  if (annotations.length === 0) {
    return (
      <div className="card p-8 text-center text-gray-400 text-sm">
        暂无批注
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
        <span className="text-sm font-semibold text-gray-700">批注实时流</span>
        <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">{annotations.length} 条</span>
      </div>
      <div className="divide-y divide-gray-50 max-h-[420px] overflow-y-auto">
        {annotations.map((ann) => (
          <AnnotationFeedItem key={ann.id} annotation={ann} />
        ))}
      </div>
    </div>
  );
}

function AnnotationFeedItem({ annotation }: { annotation: Annotation }) {
  const role = (annotation._role || 'planner') as RoleName;
  const color = ROLE_COLORS[role] || '#6B7280';
  const typeColor = ANNOTATION_TYPE_COLORS[annotation.type as AnnotationType] || '#6B7280';
  const typeLabel = ANNOTATION_TYPE_LABELS[annotation.type as AnnotationType] || annotation.type;

  return (
    <div className="px-5 py-3.5 hover:bg-gray-50/50 transition-colors">
      <div className="flex items-center gap-2 mb-1.5">
        <span
          className="w-5 h-5 rounded-md flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0"
          style={{ backgroundColor: color }}
        >
          {(ROLE_LABELS[role] || role)[0]}
        </span>
        <span className="text-sm font-medium" style={{ color }}>
          {ROLE_LABELS[role] || role}
        </span>
        <span
          className="text-[10px] px-1.5 py-0.5 rounded-full text-white font-medium"
          style={{ backgroundColor: typeColor }}
        >
          {typeLabel}
        </span>
        <span className="text-xs text-gray-400 font-mono">
          P{annotation.paragraph_index}.S{annotation.sentence_index}
        </span>
        {(() => {
          const impact = typeof annotation.score_impact === 'number'
            ? annotation.score_impact
            : typeof annotation.score_impact === 'object' && annotation.score_impact
              ? Object.values(annotation.score_impact as Record<string, number>).reduce((a: number, b: number) => a + b, 0)
              : 0;
          return impact !== 0 ? (
            <span className={`text-xs font-semibold ${impact < 0 ? 'text-red-500' : 'text-green-500'}`}>
              {impact > 0 ? '+' : ''}{Math.round(impact * 100) / 100}
            </span>
          ) : null;
        })()}
      </div>
      <p className="text-xs text-gray-400 italic truncate mb-1 pl-7">
        "{annotation.original_text}"
      </p>
      <p className="text-sm text-gray-700 line-clamp-2 pl-7">{annotation.content}</p>
    </div>
  );
}
