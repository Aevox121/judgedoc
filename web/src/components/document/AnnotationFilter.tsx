import {
  ROLES, ROLE_LABELS, ROLE_COLORS,
  ANNOTATION_TYPE_LABELS, ANNOTATION_TYPE_COLORS,
  DIMENSION_LABELS, type RoleName, type AnnotationType,
} from '../../types/review';

export interface FilterState {
  roles: Set<RoleName>;
  types: Set<AnnotationType>;
  dimension: string | null;
  round: number | null;
}

interface Props {
  filter: FilterState;
  onChange: (filter: FilterState) => void;
  totalRounds: number;
  enabledRoles?: RoleName[];
}

export function AnnotationFilter({ filter, onChange, totalRounds, enabledRoles }: Props) {
  const visibleRoles = enabledRoles || ROLES;
  const allTypes = Object.keys(ANNOTATION_TYPE_LABELS) as AnnotationType[];

  const toggleRole = (role: RoleName) => {
    const isExclusive = filter.roles.size === 1 && filter.roles.has(role);
    if (isExclusive) {
      onChange({ ...filter, roles: new Set(visibleRoles) });
    } else {
      onChange({ ...filter, roles: new Set([role]) });
    }
  };

  const toggleType = (type: AnnotationType) => {
    const isExclusive = filter.types.size === 1 && filter.types.has(type);
    if (isExclusive) {
      onChange({ ...filter, types: new Set(allTypes) });
    } else {
      onChange({ ...filter, types: new Set([type]) });
    }
  };

  return (
    <div className="space-y-3 p-3">
      {/* Roles */}
      <div>
        <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5 block">角色</span>
        <div className="flex gap-1.5">
          {visibleRoles.map((role) => (
            <button
              key={role}
              onClick={() => toggleRole(role)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filter.roles.has(role)
                  ? 'text-white shadow-sm'
                  : 'text-gray-500 bg-gray-100 hover:bg-gray-200'
              }`}
              style={filter.roles.has(role) ? { backgroundColor: ROLE_COLORS[role] } : undefined}
            >
              {ROLE_LABELS[role]}
            </button>
          ))}
        </div>
      </div>

      {/* Types */}
      <div>
        <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5 block">类型</span>
        <div className="flex gap-1.5">
          {allTypes.map((type) => (
            <button
              key={type}
              onClick={() => toggleType(type)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filter.types.has(type)
                  ? 'text-white shadow-sm'
                  : 'text-gray-500 bg-gray-100 hover:bg-gray-200'
              }`}
              style={filter.types.has(type) ? { backgroundColor: ANNOTATION_TYPE_COLORS[type] } : undefined}
            >
              {ANNOTATION_TYPE_LABELS[type]}
            </button>
          ))}
        </div>
      </div>

      {/* Dimension & Round */}
      <div className="flex gap-2">
        <select
          className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-xs text-gray-600 focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
          value={filter.dimension || ''}
          onChange={(e) => onChange({ ...filter, dimension: e.target.value || null })}
        >
          <option value="">全部维度</option>
          {Object.entries(DIMENSION_LABELS).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>

        <select
          className="w-28 border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-xs text-gray-600 focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
          value={filter.round ?? ''}
          onChange={(e) => onChange({ ...filter, round: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">全部轮次</option>
          {Array.from({ length: totalRounds }, (_, i) => i + 1).map((r) => (
            <option key={r} value={r}>Round {r}</option>
          ))}
        </select>

        <button
          className="text-xs text-gray-400 hover:text-blue-500 px-2 transition-colors"
          onClick={() => onChange({ roles: new Set(visibleRoles), types: new Set(allTypes), dimension: null, round: null })}
          title="重置筛选"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>
      </div>
    </div>
  );
}
