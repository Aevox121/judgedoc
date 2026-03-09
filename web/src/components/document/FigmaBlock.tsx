import { useState } from 'react';
import type { FigmaItem, Annotation, RoleName } from '../../types/review';
import { ROLE_COLORS } from '../../types/review';
import { isExportMode, getExportImageUrl } from '../../exportMode';

interface Props {
  figmaItem?: FigmaItem;
  url: string;
  paragraphIndex: number;
  annotations: Annotation[];
  selectedAnnotationId?: string;
  onSentenceClick?: (annotationIds: string[]) => void;
  reviewId?: string;
}

export function FigmaBlock({
  figmaItem,
  url,
  paragraphIndex: pi,
  annotations,
  selectedAnnotationId,
  onSentenceClick,
  reviewId = 'current',
}: Props) {
  const [expanded, setExpanded] = useState(false);

  const hasAnnotation = annotations.length > 0;
  const isSelected = annotations.some((a) => a.id === selectedAnnotationId);
  const roles = [...new Set(annotations.map((a) => a._role).filter(Boolean))];

  // No Figma data extracted — show link only
  if (!figmaItem) {
    return (
      <div
        data-paragraph={pi}
        data-sentence={0}
        className={`my-3 p-4 rounded-lg border border-gray-200 bg-gray-50 ${
          hasAnnotation
            ? isSelected
              ? 'ring-2 ring-yellow-400 bg-yellow-50'
              : 'bg-yellow-50/50 cursor-pointer'
            : ''
        }`}
        onClick={() => hasAnnotation && onSentenceClick?.(annotations.map((a) => a.id))}
      >
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <FigmaIcon />
          <a href={url} target="_blank" rel="noopener noreferrer"
            className="text-blue-500 hover:underline truncate"
            onClick={(e) => e.stopPropagation()}>
            {url}
          </a>
          <span className="text-xs text-gray-400">(数据未提取)</span>
        </div>
      </div>
    );
  }

  const thumbSrc = figmaItem.thumbnail
    ? isExportMode()
      ? getExportImageUrl(figmaItem.thumbnail) || ''
      : `/api/reviews/${reviewId}/figma/${figmaItem.thumbnail}`
    : '';

  return (
    <div
      data-paragraph={pi}
      data-sentence={0}
      className={`my-3 rounded-lg border overflow-hidden transition-shadow ${
        hasAnnotation
          ? isSelected
            ? 'ring-2 ring-yellow-400 border-yellow-300'
            : 'border-yellow-200 hover:shadow-md cursor-pointer'
          : 'border-gray-200 hover:shadow-sm'
      }`}
      onClick={() => hasAnnotation && onSentenceClick?.(annotations.map((a) => a.id))}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-purple-50 to-blue-50 border-b border-gray-100">
        {hasAnnotation && (
          <span className="inline-flex gap-0.5 mr-0.5">
            {roles.map((role) => (
              <span key={role} className="inline-block w-2 h-2 rounded-full shadow-sm"
                style={{ backgroundColor: ROLE_COLORS[role as RoleName] || '#6B7280' }} />
            ))}
          </span>
        )}
        <FigmaIcon />
        <span className="text-sm font-medium text-gray-700">
          {figmaItem.node_name || figmaItem.file_name || 'Figma UI'}
        </span>
        <div className="flex-1" />
        <a href={url} target="_blank" rel="noopener noreferrer"
          className="text-xs text-blue-500 hover:underline flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}>
          在 Figma 中打开
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
          </svg>
        </a>
      </div>

      {/* Thumbnail */}
      {thumbSrc && (
        <div className="px-4 py-3 bg-white flex justify-center">
          <img src={thumbSrc} alt={figmaItem.node_name || 'Figma'}
            className="max-w-full max-h-64 object-contain rounded shadow-sm"
            loading="lazy"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
        </div>
      )}

      {/* Stats bar */}
      <div className="flex items-center gap-3 px-4 py-2 bg-gray-50/50 border-t border-gray-100 text-xs text-gray-500">
        {figmaItem.node_count && (
          <span>
            {figmaItem.node_count} 节点{figmaItem.truncated ? ' (已截断)' : ''}
          </span>
        )}
        {figmaItem.text_contents.length > 0 && (
          <span>{figmaItem.text_contents.length} 段文本</span>
        )}
        <div className="flex-1" />
        <button
          className="text-blue-500 hover:text-blue-700 flex items-center gap-1"
          onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
        >
          {expanded ? '收起' : '展开详情'}
          <svg className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

      {/* Expanded details */}
      {expanded && (
        <div className="px-4 py-3 border-t border-gray-100 bg-white space-y-3 text-xs">
          {/* Structure tree */}
          <div>
            <div className="font-medium text-gray-600 mb-1">节点结构</div>
            <pre className="bg-gray-50 rounded p-2 overflow-x-auto text-gray-700 whitespace-pre leading-relaxed max-h-64 overflow-y-auto">
              {figmaItem.structure_tree}
            </pre>
          </div>

          {/* Style summary */}
          {figmaItem.style_summary && figmaItem.style_summary !== '(无样式信息)' && (
            <div>
              <div className="font-medium text-gray-600 mb-1">样式</div>
              <div className="text-gray-600 whitespace-pre-line">{figmaItem.style_summary}</div>
            </div>
          )}

          {/* Components */}
          {figmaItem.component_stats && figmaItem.component_stats !== '(无组件)' && (
            <div>
              <div className="font-medium text-gray-600 mb-1">组件</div>
              <div className="text-gray-600">{figmaItem.component_stats}</div>
            </div>
          )}

          {/* Text contents */}
          {figmaItem.text_contents.length > 0 && (
            <div>
              <div className="font-medium text-gray-600 mb-1">文本内容</div>
              <div className="text-gray-600 flex flex-wrap gap-1">
                {figmaItem.text_contents.slice(0, 20).map((t, i) => (
                  <span key={i} className="bg-gray-100 px-1.5 py-0.5 rounded">
                    {t.length > 30 ? t.slice(0, 30) + '...' : t}
                  </span>
                ))}
                {figmaItem.text_contents.length > 20 && (
                  <span className="text-gray-400">+{figmaItem.text_contents.length - 20} more</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FigmaIcon() {
  return (
    <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 38 57" fill="none">
      <path d="M19 28.5a9.5 9.5 0 1 1 19 0 9.5 9.5 0 0 1-19 0z" fill="#1ABCFE" />
      <path d="M0 47.5A9.5 9.5 0 0 1 9.5 38H19v9.5a9.5 9.5 0 1 1-19 0z" fill="#0ACF83" />
      <path d="M19 0v19h9.5a9.5 9.5 0 1 0 0-19H19z" fill="#FF7262" />
      <path d="M0 9.5A9.5 9.5 0 0 0 9.5 19H19V0H9.5A9.5 9.5 0 0 0 0 9.5z" fill="#F24E1E" />
      <path d="M0 28.5A9.5 9.5 0 0 0 9.5 38H19V19H9.5A9.5 9.5 0 0 0 0 28.5z" fill="#A259FF" />
    </svg>
  );
}
