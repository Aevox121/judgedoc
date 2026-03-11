import { useState, useMemo, useCallback, useRef } from 'react';
import type { ReviewSession, Annotation, Reply, RoleName, AnnotationType, HumanComment } from '../types/review';
import { ROLES, ANNOTATION_TYPE_LABELS } from '../types/review';
import { DocumentRenderer } from '../components/document/DocumentRenderer';
import { AnnotationCard } from '../components/document/AnnotationCard';
import { AnnotationFilter, type FilterState } from '../components/document/AnnotationFilter';
import { reviewApi } from '../api/reviewApi';
import { isExportMode } from '../exportMode';

interface Props {
  review: ReviewSession;
}

export function DocumentPage({ review }: Props) {
  const enabledRoles = useMemo(
    () => ROLES.filter(r => !review.enabledAgents || review.enabledAgents.includes(r)),
    [review.enabledAgents],
  );

  const [searchText, setSearchText] = useState('');
  const [selectedAnnIds, setSelectedAnnIds] = useState<Set<string> | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | undefined>();
  const [filter, setFilter] = useState<FilterState>(() => ({
    roles: new Set(ROLES.filter(r => !review.enabledAgents || review.enabledAgents.includes(r))),
    types: new Set(Object.keys(ANNOTATION_TYPE_LABELS) as AnnotationType[]),
    dimension: null,
    round: null,
  }));

  // Human comments state
  const [humanComments, setHumanComments] = useState<HumanComment[]>(
    () => review.humanComments || [],
  );

  const commentMap = useMemo(() => {
    const map = new Map<string, HumanComment[]>();
    for (const c of humanComments) {
      const list = map.get(c.annotation_id) || [];
      list.push(c);
      map.set(c.annotation_id, list);
    }
    return map;
  }, [humanComments]);

  const handleAddComment = useCallback(async (annotationId: string, content: string) => {
    if (isExportMode()) return;
    try {
      const comment = await reviewApi.postComment(review.id, annotationId, content);
      setHumanComments((prev) => [...prev, comment]);
    } catch (e) {
      console.error('Failed to add comment:', e);
    }
  }, [review.id]);

  const handleDeleteComment = useCallback(async (commentId: string) => {
    if (isExportMode()) return;
    try {
      await reviewApi.deleteComment(review.id, commentId);
      setHumanComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (e) {
      console.error('Failed to delete comment:', e);
    }
  }, [review.id]);

  const { annotations, replyMap } = useMemo(() => {
    // Deduplicate annotations by ID across rounds:
    // Keep latest round's data (updated scores), but track first appearance round for filtering
    const annMap = new Map<string, Annotation>();
    const annFirstRound = new Map<string, number>();
    const replies: Reply[] = [];
    for (const round of review.rounds) {
      for (const role of ROLES) {
        const roleData = round.roles[role];
        if (!roleData) continue;
        if (roleData.annotations) {
          for (const a of roleData.annotations) {
            if (!annFirstRound.has(a.id)) {
              annFirstRound.set(a.id, round.round);
            }
            annMap.set(a.id, { ...a, _role: role, _round: annFirstRound.get(a.id)! });
          }
        }
        if (roleData.replies) {
          replies.push(...roleData.replies.map((r) => ({ ...r, _role: role, _round: round.round })));
        }
      }
    }
    const anns = Array.from(annMap.values()).sort((a, b) =>
      a.paragraph_index !== b.paragraph_index
        ? a.paragraph_index - b.paragraph_index
        : a.sentence_index - b.sentence_index
    );
    const rMap = new Map<string, Reply[]>();
    for (const r of replies) {
      const targetId = r.target_id || (r as any).target_annotation_id;
      if (!targetId) continue;
      const list = rMap.get(targetId) || [];
      list.push(r);
      rMap.set(targetId, list);
    }
    return { annotations: anns, replyMap: rMap };
  }, [review.rounds]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return annotations.filter((a) => {
      if (!filter.roles.has(a._role as RoleName)) return false;
      if (!filter.types.has(a.type as AnnotationType)) return false;
      if (filter.dimension && a.dimension !== filter.dimension) return false;
      if (filter.round && a._round !== filter.round) return false;
      if (q) {
        const fields = [
          a.original_text || '',
          a.content || '',
          a.dimension || '',
        ].map(s => s.toLowerCase());
        if (!fields.some(f => f.includes(q))) return false;
      }
      return true;
    });
  }, [annotations, filter, searchText]);

  const panelAnnotations = useMemo(() => {
    if (!selectedAnnIds) return filtered;
    return filtered.filter((a) => selectedAnnIds.has(a.id));
  }, [filtered, selectedAnnIds]);

  const docPanelRef = useRef<HTMLDivElement>(null);

  const scrollDocTo = useCallback((pi: number, si: number) => {
    const container = docPanelRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-paragraph="${pi}"][data-sentence="${si}"]`)
      || container.querySelector(`[data-paragraph-block="${pi}"]`);
    if (!el) return;

    // Instant jump to center the element, then a second instant correction
    // after layout settles (images may shift positions).
    el.scrollIntoView({ behavior: 'instant', block: 'center' });
    setTimeout(() => {
      el.scrollIntoView({ behavior: 'instant', block: 'center' });
    }, 80);
  }, []);

  const handleSentenceClick = useCallback((annotationIds: string[]) => {
    const newSet = new Set(annotationIds);
    setSelectedAnnIds((prev) => {
      // Same set clicked → back to all
      if (prev && prev.size === newSet.size && annotationIds.every((id) => prev.has(id))) {
        return null;
      }
      // Different or from all → filter to this set
      return newSet;
    });
    setSelectedAnnotationId(undefined);
  }, []);

  const handleAnnotationClick = useCallback((ann: Annotation) => {
    const id = ann.id;
    setSelectedAnnotationId((prev) => prev === id ? undefined : id);
    scrollDocTo(ann.paragraph_index, ann.sentence_index);
  }, [scrollDocTo]);

  if (!review.parsedDoc) {
    return <div className="p-6 text-center text-gray-400">文档尚未解析，请等待解析完成</div>;
  }

  return (
    <div className="flex h-[calc(100vh-120px)]">
      {/* Left: document */}
      <div ref={docPanelRef} className="w-3/5 overflow-y-auto p-6 bg-white">
        <div className="max-w-3xl mx-auto">
          <DocumentRenderer
            doc={review.parsedDoc}
            annotations={filtered}
            selectedAnnotationId={selectedAnnotationId}
            onSentenceClick={handleSentenceClick}
            reviewId={review.id}
            imageDescriptions={review.imageDescriptions}
            figmaData={review.figmaData}
          />
        </div>
      </div>

      {/* Divider */}
      <div className="w-px bg-gray-200" />

      {/* Right: annotations */}
      <div className="w-2/5 overflow-y-auto flex flex-col bg-gray-50/50">
        <div className="border-b border-gray-200 bg-white">
          <AnnotationFilter
            filter={filter}
            onChange={setFilter}
            totalRounds={review.totalRounds}
            enabledRoles={enabledRoles}
          />
          <div className="px-3 pb-2">
            <div className="relative">
              <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="搜索批注内容、原文..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 text-xs border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-400 focus:border-blue-400"
              />
              {searchText && (
                <button
                  onClick={() => setSearchText('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {selectedAnnIds && (
            <button
              className="inline-flex items-center gap-1 text-xs text-blue-500 hover:text-blue-700 transition-colors"
              onClick={() => { setSelectedAnnIds(null); setSelectedAnnotationId(undefined); }}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              显示所有批注
            </button>
          )}
          {panelAnnotations.length === 0 ? (
            <div className="text-center mt-16">
              <div className="text-gray-300 text-4xl mb-3">📝</div>
              <p className="text-sm text-gray-400">无匹配批注</p>
            </div>
          ) : (
            panelAnnotations.map((ann) => (
              <AnnotationCard
                key={ann.id}
                annotation={ann}
                replies={replyMap.get(ann.id) || []}
                comments={commentMap.get(ann.id) || []}
                isSelected={ann.id === selectedAnnotationId}
                onClick={() => handleAnnotationClick(ann)}
                onAddComment={handleAddComment}
                onDeleteComment={handleDeleteComment}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
