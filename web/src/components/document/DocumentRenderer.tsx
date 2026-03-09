import { useMemo, useState } from 'react';
import type { ParsedDocument, Annotation, RoleName, FigmaItem } from '../../types/review';
import { ROLE_COLORS } from '../../types/review';
import { isExportMode, getExportImageUrl } from '../../exportMode';
import { ImageLightbox } from './ImageLightbox';
import { FigmaBlock } from './FigmaBlock';

interface Props {
  doc: ParsedDocument;
  annotations: Annotation[];
  selectedAnnotationId?: string;
  onSentenceClick?: (annotationIds: string[]) => void;
  reviewId?: string;
  imageDescriptions?: Record<string, string>;
  figmaData?: FigmaItem[];
}

type AnnotationMap = Map<string, Annotation[]>;

function buildAnnotationMap(annotations: Annotation[]): AnnotationMap {
  const map: AnnotationMap = new Map();
  for (const ann of annotations) {
    const key = `${ann.paragraph_index}:${ann.sentence_index}`;
    const list = map.get(key) || [];
    list.push(ann);
    map.set(key, list);
  }
  return map;
}

export function DocumentRenderer({ doc, annotations, selectedAnnotationId, onSentenceClick, reviewId = 'current', imageDescriptions, figmaData }: Props) {
  const annotationMap = useMemo(() => buildAnnotationMap(annotations), [annotations]);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; filename: string; description?: string } | null>(null);

  // Build density map for heatmap
  const densityMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const ann of annotations) {
      map.set(ann.paragraph_index, (map.get(ann.paragraph_index) || 0) + 1);
    }
    return map;
  }, [annotations]);

  const maxDensity = Math.max(...Array.from(densityMap.values()), 1);

  return (
    <div className="space-y-4">
      {lightboxImage && (
        <ImageLightbox
          src={lightboxImage.src}
          filename={lightboxImage.filename}
          description={lightboxImage.description}
          onClose={() => setLightboxImage(null)}
        />
      )}
      {doc.paragraphs.map((para) => {
        const count = densityMap.get(para.index) || 0;
        const intensity = count / maxDensity;
        return (
          <div
            key={para.index}
            data-paragraph-block={para.index}
            className="relative"
            style={count > 0 ? {
              borderLeft: `3px solid rgba(245, 158, 11, ${0.3 + intensity * 0.7})`,
              paddingLeft: '12px',
            } : undefined}
          >
            {count > 0 && (
              <span
                className="absolute -left-px top-0 text-[9px] text-amber-500 font-medium select-none"
                style={{ transform: 'translateX(-100%) translateX(-4px)' }}
              >
                {count}
              </span>
            )}
            <ParagraphBlock
              paragraph={para}
              annotationMap={annotationMap}
              selectedAnnotationId={selectedAnnotationId}
              onSentenceClick={onSentenceClick}
              reviewId={reviewId}
              imageDescriptions={imageDescriptions}
              figmaData={figmaData}
              onImageClick={setLightboxImage}
            />
          </div>
        );
      })}
    </div>
  );
}

function ParagraphBlock({
  paragraph,
  annotationMap,
  selectedAnnotationId,
  onSentenceClick,
  reviewId = 'current',
  imageDescriptions,
  figmaData,
  onImageClick,
}: {
  paragraph: ParsedDocument['paragraphs'][0];
  annotationMap: AnnotationMap;
  selectedAnnotationId?: string;
  onSentenceClick?: (annotationIds: string[]) => void;
  reviewId?: string;
  imageDescriptions?: Record<string, string>;
  figmaData?: FigmaItem[];
  onImageClick?: (info: { src: string; filename: string; description?: string }) => void;
}) {
  const { index: pi, type, heading_level, sentences } = paragraph;

  const renderSentence = (sentence: string, si: number) => {
    const key = `${pi}:${si}`;
    const anns = annotationMap.get(key) || [];
    const hasAnnotation = anns.length > 0;
    const isSelected = anns.some((a) => a.id === selectedAnnotationId);
    const roles = [...new Set(anns.map((a) => a._role).filter(Boolean))];

    return (
      <span
        key={si}
        data-paragraph={pi}
        data-sentence={si}
        className={`inline transition-colors ${
          hasAnnotation
            ? isSelected
              ? 'bg-yellow-200/80 ring-1 ring-yellow-400 rounded-sm'
              : 'bg-yellow-50/80 hover:bg-yellow-100/80 rounded-sm cursor-pointer'
            : ''
        }`}
        onClick={() => hasAnnotation && onSentenceClick?.(anns.map((a) => a.id))}
        title={hasAnnotation ? `${anns.length} 条批注` : undefined}
      >
        {hasAnnotation && (
          <span className="inline-flex gap-0.5 mr-1 align-middle">
            {roles.map((role) => (
              <span
                key={role}
                className="inline-block w-2 h-2 rounded-full shadow-sm"
                style={{ backgroundColor: ROLE_COLORS[role as RoleName] || '#6B7280' }}
              />
            ))}
          </span>
        )}
        {sentence}
      </span>
    );
  };

  switch (type) {
    case 'heading': {
      const Tag = (`h${Math.min(heading_level, 6)}`) as keyof JSX.IntrinsicElements;
      const sizes: Record<number, string> = {
        1: 'text-2xl font-bold mt-6 pb-2 border-b border-gray-200',
        2: 'text-xl font-bold mt-5',
        3: 'text-lg font-semibold mt-4',
        4: 'text-base font-semibold mt-3',
        5: 'text-sm font-semibold mt-2',
        6: 'text-sm font-medium mt-2',
      };
      return (
        <Tag className={`${sizes[heading_level] || sizes[4]} text-gray-900`}>
          {sentences.map((s, si) => renderSentence(s, si))}
        </Tag>
      );
    }
    case 'list': {
      // Split multi-line sentences into individual bullet lines for rendering
      const listLines: { text: string; si: number }[] = [];
      sentences.forEach((sentence, si) => {
        const lines = sentence.split('\n').map((l) => l.replace(/^[-*+]\s*/, '').trim()).filter(Boolean);
        for (const line of lines) {
          listLines.push({ text: line, si });
        }
      });

      // Collect all annotations for this paragraph's sentences
      const allSentenceAnns: Annotation[] = [];
      const seenSi = new Set<number>();
      for (const line of listLines) {
        if (!seenSi.has(line.si)) {
          seenSi.add(line.si);
          allSentenceAnns.push(...(annotationMap.get(`${pi}:${line.si}`) || []));
        }
      }

      // Assign each annotation to its best-matching line using trigram similarity
      const strip = (s: string) => s.replace(/[\s\-*+#>：:，。、""''（）()\[\]|]+/g, '');
      const trigramSimilarity = (query: string, target: string): number => {
        if (!query || !target) return 0;
        if (query.includes(target) || target.includes(query)) return 1;
        const n = 3;
        if (query.length < n) return target.includes(query) ? 1 : 0;
        const qGrams = new Set<string>();
        for (let i = 0; i <= query.length - n; i++) qGrams.add(query.slice(i, i + n));
        let hits = 0;
        for (const g of qGrams) if (target.includes(g)) hits++;
        return hits / qGrams.size;
      };

      // Pre-strip all line texts
      const strippedLines = listLines.map((line) => strip(line.text));
      const lineAnnotations: Annotation[][] = listLines.map(() => []);
      const assignedIds = new Set<string>();

      // For each annotation, find its best matching line
      for (const ann of allSentenceAnns) {
        const origStripped = strip(ann.original_text || '');
        if (origStripped.length < 2) continue;

        let bestLine = -1;
        let bestScore = 0;
        for (let li = 0; li < strippedLines.length; li++) {
          if (strippedLines[li].length < 2) continue;
          const score = trigramSimilarity(origStripped, strippedLines[li]);
          if (score > bestScore) {
            bestScore = score;
            bestLine = li;
          }
        }

        if (bestScore >= 0.3 && bestLine >= 0) {
          lineAnnotations[bestLine].push(ann);
          assignedIds.add(ann.id);
        }
      }

      // Unmatched annotations go to the first line as fallback
      const unmatched = allSentenceAnns.filter((a) => !assignedIds.has(a.id));
      if (unmatched.length > 0 && listLines.length > 0) {
        lineAnnotations[0].push(...unmatched);
      }

      return (
        <ul className="list-disc list-inside text-gray-700 text-sm space-y-1 pl-2">
          {listLines.map((line, li) => {
            const anns = lineAnnotations[li] || [];
            const hasAnnotation = anns.length > 0;
            const isSelected = anns.some((a) => a.id === selectedAnnotationId);
            const roles = [...new Set(anns.map((a) => a._role).filter(Boolean))];
            return (
              <li
                key={li}
                data-paragraph={pi}
                data-sentence={line.si}
                data-line={li}
                className={`py-0.5 rounded-sm transition-colors ${
                  hasAnnotation
                    ? isSelected
                      ? 'bg-yellow-200/80 ring-1 ring-yellow-400'
                      : 'bg-yellow-50/80 hover:bg-yellow-100/80 cursor-pointer'
                    : ''
                }`}
                onClick={() => hasAnnotation && onSentenceClick?.(anns.map((a) => a.id))}
              >
                {hasAnnotation && (
                  <span className="inline-flex gap-0.5 mr-1">
                    {roles.map((role) => (
                      <span key={role} className="inline-block w-2 h-2 rounded-full shadow-sm" style={{ backgroundColor: ROLE_COLORS[role as RoleName] || '#6B7280' }} />
                    ))}
                  </span>
                )}
                {line.text}
              </li>
            );
          })}
        </ul>
      );
    }
    case 'table': {
      // Parse from paragraph.content (complete pipe-separated text) instead of
      // sentences, because _split_sentences may have broken table rows on periods.
      const tableLines = paragraph.content
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.startsWith('|'));
      const rows = tableLines.map((row) =>
        row.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
      );
      // Skip markdown separator rows (e.g. |---|---|)
      const dataRows = rows.filter(
        (cells) => !cells.every((c) => /^[-:]+$/.test(c))
      );
      if (dataRows.length === 0) return null;

      // First row is the header
      const headerRow = dataRows[0];
      const bodyRows = dataRows.slice(1);

      return (
        <div className="my-3 overflow-x-auto" data-paragraph-block={pi}>
          <table className="min-w-full border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                {headerRow.map((cell, ci) => {
                  const anns = annotationMap.get(`${pi}:0`) || [];
                  const hasAnnotation = anns.length > 0;
                  const isSelected = anns.some((a) => a.id === selectedAnnotationId);
                  return (
                    <th
                      key={ci}
                      data-paragraph={pi}
                      data-sentence={0}
                      className={`px-3 py-2 text-left font-semibold text-gray-600 border border-gray-200 ${
                        hasAnnotation
                          ? isSelected
                            ? 'bg-yellow-200/80'
                            : 'bg-yellow-50/80 cursor-pointer'
                          : ''
                      }`}
                      onClick={() => hasAnnotation && onSentenceClick?.(anns.map((a) => a.id))}
                    >
                      {cell}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => {
                const si = ri + 1; // sentence_index (0 = header)
                const anns = annotationMap.get(`${pi}:${si}`) || [];
                const hasAnnotation = anns.length > 0;
                const isSelected = anns.some((a) => a.id === selectedAnnotationId);
                const roles = [...new Set(anns.map((a) => a._role).filter(Boolean))];
                return (
                  <tr
                    key={ri}
                    data-paragraph={pi}
                    data-sentence={si}
                    className={`border-b border-gray-100 transition-colors ${
                      hasAnnotation
                        ? isSelected
                          ? 'bg-yellow-200/80 ring-1 ring-yellow-400'
                          : 'bg-yellow-50/80 hover:bg-yellow-100/80 cursor-pointer'
                        : 'hover:bg-gray-50/50'
                    }`}
                    onClick={() => hasAnnotation && onSentenceClick?.(anns.map((a) => a.id))}
                  >
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2 text-gray-700 border border-gray-200">
                        {ci === 0 && hasAnnotation && (
                          <span className="inline-flex gap-0.5 mr-1">
                            {roles.map((role) => (
                              <span key={role} className="inline-block w-2 h-2 rounded-full shadow-sm" style={{ backgroundColor: ROLE_COLORS[role as RoleName] || '#6B7280' }} />
                            ))}
                          </span>
                        )}
                        {cell}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }
    case 'figma': {
      const figmaItem = figmaData?.find((f) => f.paragraph_index === pi);
      const anns = annotationMap.get(`${pi}:0`) || [];
      return (
        <FigmaBlock
          figmaItem={figmaItem}
          url={paragraph.content}
          paragraphIndex={pi}
          annotations={anns}
          selectedAnnotationId={selectedAnnotationId}
          onSentenceClick={onSentenceClick}
          reviewId={reviewId}
        />
      );
    }
    case 'image': {
      const imgSrc = isExportMode()
        ? (getExportImageUrl(paragraph.content) || `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>`)
        : `/api/reviews/${reviewId}/images/${paragraph.content}`;
      const imgDesc = imageDescriptions?.[paragraph.content];
      return (
        <div className="my-2">
          <img
            src={imgSrc}
            alt="文档图片"
            className="max-w-full h-auto rounded shadow-sm cursor-pointer hover:ring-2 hover:ring-blue-300 transition-shadow"
            loading="lazy"
            onClick={() => onImageClick?.({ src: imgSrc, filename: paragraph.content, description: imgDesc })}
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.dataset.retry) {
                img.dataset.retry = '1';
                img.src = img.src; // retry once
              } else {
                img.style.display = 'none';
                const placeholder = document.createElement('div');
                placeholder.className = 'flex items-center gap-2 px-3 py-2 bg-gray-100 rounded text-xs text-gray-400';
                placeholder.innerHTML = `<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg> 图片加载失败: ${paragraph.content}`;
                img.parentElement?.appendChild(placeholder);
              }
            }}
          />
          {imgDesc && (
            <p className="mt-1 text-xs text-gray-400 flex items-center gap-1">
              <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
              </svg>
              点击查看大图及AI描述
            </p>
          )}
        </div>
      );
    }
    default:
      return (
        <p className="text-gray-700 text-sm leading-relaxed">
          {sentences.map((s, si) => renderSentence(s, si))}
        </p>
      );
  }
}
