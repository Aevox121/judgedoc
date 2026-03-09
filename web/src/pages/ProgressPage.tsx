import { useState, useMemo } from 'react';
import type { ReviewSession, Annotation } from '../types/review';
import { ROLES } from '../types/review';
import { ReviewTimeline } from '../components/progress/ReviewTimeline';
import { AgentStatusCard } from '../components/progress/AgentStatusCard';
import { AnnotationFeed } from '../components/progress/AnnotationFeed';
import { CompletionSummary } from '../components/progress/CompletionSummary';

interface Props {
  review: ReviewSession;
}

export function ProgressPage({ review }: Props) {
  const { status } = review;
  const [selectedRound, setSelectedRound] = useState<number>(status.currentRound);

  const { currentAnnotations, annotationCountsByRole } = useMemo(() => {
    const round = review.rounds.find((r) => r.round === selectedRound);
    if (!round) return { currentAnnotations: [], annotationCountsByRole: {} as Record<string, Record<string, number>> };
    const all: Annotation[] = [];
    const byRole: Record<string, Record<string, number>> = {};
    for (const role of ROLES) {
      const roleData = round.roles[role];
      if (roleData?.annotations) {
        const anns = roleData.annotations.map((a) => ({ ...a, _role: role, _round: selectedRound }));
        all.push(...anns);
        const counts: Record<string, number> = {};
        for (const a of roleData.annotations) {
          counts[a.type] = (counts[a.type] || 0) + 1;
        }
        byRole[role] = counts;
      }
    }
    return { currentAnnotations: all, annotationCountsByRole: byRole };
  }, [review.rounds, selectedRound]);

  return (
    <div className="space-y-5 p-6 max-w-screen-2xl mx-auto">
      <ReviewTimeline
        status={status}
        selectedRound={selectedRound}
        onSelectRound={setSelectedRound}
      />

      <div className="grid grid-cols-5 gap-4">
        {ROLES.map((role) => {
          const agentStatus = status.agentStatus[role];
          return agentStatus ? (
            <AgentStatusCard
              key={role}
              status={agentStatus}
              annotationCounts={annotationCountsByRole[role]}
            />
          ) : null;
        })}
      </div>

      {currentAnnotations.length > 0 && (
        <AnnotationFeed annotations={currentAnnotations} />
      )}

      {status.phase === 'completed' && review.scores && (
        <CompletionSummary scores={review.scores} />
      )}
    </div>
  );
}
