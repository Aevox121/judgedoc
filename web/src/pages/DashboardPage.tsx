import { useMemo } from 'react';
import type { ReviewSession, Annotation } from '../types/review';
import { ROLES } from '../types/review';
import { ScoreRing } from '../components/dashboard/ScoreRing';
import { RadarChart } from '../components/dashboard/RadarChart';
import { VetoAlert } from '../components/dashboard/VetoAlert';
import { DimensionBarChart } from '../components/dashboard/DimensionBarChart';
import { RoleSpecificSummary } from '../components/dashboard/RoleSpecificSummary';
import { AnnotationStats } from '../components/dashboard/AnnotationStats';

interface Props {
  review: ReviewSession;
}

export function DashboardPage({ review }: Props) {
  const { scores } = review;

  const allAnnotations = useMemo(() => {
    const all: Annotation[] = [];
    for (const round of review.rounds) {
      for (const role of Object.keys(round.roles)) {
        const roleData = round.roles[role];
        if (roleData?.annotations) {
          all.push(...roleData.annotations.map((a) => ({ ...a, _role: role, _round: round.round })));
        }
      }
    }
    return all;
  }, [review.rounds]);

  if (!scores) {
    return (
      <div className="p-6 text-center text-gray-400">
        评审尚未完成，暂无评分数据
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-screen-2xl mx-auto">
      {/* Top row: score ring + radar */}
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-4 card p-8 flex items-center justify-center">
          <ScoreRing
            score={scores.total_score}
            rating={scores.rating}
            docType={scores.doc_type}
            totalRounds={review.totalRounds}
          />
        </div>
        <div className="col-span-8 card p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-1">通用维度雷达图</h3>
          <RadarChart dimensions={scores.common_dimensions} />
        </div>
      </div>

      {/* Veto alert */}
      {scores.veto_triggered && <VetoAlert reasons={scores.veto_reasons} />}

      {/* Dimension bar chart */}
      <div className="card p-6">
        <DimensionBarChart dimensions={scores.common_dimensions} />
      </div>

      {/* Bottom row: role specific + annotation stats */}
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-7 card p-6">
          <RoleSpecificSummary roleScores={scores.role_specific} />
        </div>
        <div className="col-span-5 card p-6">
          <AnnotationStats annotations={allAnnotations} />
        </div>
      </div>
    </div>
  );
}
