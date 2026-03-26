import { useState, useMemo } from 'react';
import type { ReviewSession, Annotation, RoleName } from '../types/review';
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
  const enabledRoles = useMemo(
    () => (review.enabledAgents || ROLES) as RoleName[],
    [review.enabledAgents],
  );

  const { currentAnnotations, annotationCountsByRole } = useMemo(() => {
    const round = review.rounds.find((r) => r.round === selectedRound);
    if (!round) return { currentAnnotations: [], annotationCountsByRole: {} as Record<string, Record<string, number>> };
    const all: Annotation[] = [];
    const byRole: Record<string, Record<string, number>> = {};
    for (const role of Object.keys(round.roles)) {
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
        enabledRoles={enabledRoles}
      />

      <div className={`grid gap-4`} style={{ gridTemplateColumns: `repeat(${enabledRoles.length}, minmax(0, 1fr))` }}>
        {enabledRoles.map((role) => {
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
