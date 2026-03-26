import {
  ANNOTATION_TYPE_LABELS, ANNOTATION_TYPE_COLORS, ROLE_LABELS, ROLE_COLORS,
  type Annotation, type AnnotationType, type RoleName,
} from '../../types/review';

interface Props {
  annotations: Annotation[];
}

export function AnnotationStats({ annotations }: Props) {
  const byType: Record<string, number> = {};
  const byRole: Record<string, number> = {};

  for (const ann of annotations) {
    byType[ann.type] = (byType[ann.type] || 0) + 1;
    if (ann._role) byRole[ann._role] = (byRole[ann._role] || 0) + 1;
  }

  const maxRoleCount = Math.max(...Object.values(byRole), 1);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-700">批注统计</h3>
        <span className="text-2xl font-extrabold text-gray-800">{annotations.length}</span>
      </div>

      {/* Type breakdown - as mini cards */}
      <div className="grid grid-cols-2 gap-2">
        {(Object.entries(ANNOTATION_TYPE_LABELS) as [AnnotationType, string][]).map(([type, label]) => {
          const count = byType[type] || 0;
          const color = ANNOTATION_TYPE_COLORS[type];
          return (
            <div key={type} className="flex items-center gap-2.5 bg-gray-50 rounded-lg px-3 py-2">
              <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ backgroundColor: color }} />
              <span className="text-xs text-gray-500 flex-1">{label}</span>
              <span className="text-sm font-bold text-gray-700">{count}</span>
            </div>
          );
        })}
      </div>

      {/* Role breakdown - horizontal bars */}
      <div className="space-y-2">
        <span className="text-xs font-medium text-gray-500">角色分布</span>
        {Object.keys(byRole).map((role) => {
          const count = byRole[role] || 0;
          if (count === 0) return null;
          const barWidth = (count / maxRoleCount) * 100;
          return (
            <div key={role} className="flex items-center gap-2.5">
              <span className="text-xs text-gray-500 w-8">{ROLE_LABELS[role]}</span>
              <div className="flex-1 h-4 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${barWidth}%`, backgroundColor: ROLE_COLORS[role] }}
                />
              </div>
              <span className="text-xs font-bold text-gray-700 w-6 text-right">{count}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
