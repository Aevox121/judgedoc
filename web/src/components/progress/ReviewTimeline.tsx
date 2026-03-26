import { ROLES, ROLE_COLORS, ROLE_LABELS, type ReviewStatus, type ReviewPhase, type RoleName } from '../../types/review';

interface Props {
  status: ReviewStatus;
  onSelectRound?: (round: number) => void;
  selectedRound?: number;
  enabledRoles?: RoleName[];
}

interface TimelineNode {
  id: string;
  label: string;
  phase: ReviewPhase;
  round?: number;
  state: 'completed' | 'active' | 'pending';
}

function buildNodes(status: ReviewStatus): TimelineNode[] {
  const nodes: TimelineNode[] = [];
  const { phase, currentRound, maxRounds } = status;
  const phaseOrder: ReviewPhase[] = ['parsing', 'reviewing', 'converging', 'calculating', 'producing', 'generating', 'completed'];
  const phaseIdx = phaseOrder.indexOf(phase);

  nodes.push({
    id: 'parsing',
    label: '解析',
    phase: 'parsing',
    state: phaseIdx > 0 ? 'completed' : phaseIdx === 0 ? 'active' : 'pending',
  });

  const totalRounds = Math.max(currentRound, maxRounds, 1);
  for (let r = 1; r <= totalRounds; r++) {
    const reviewDone = r < currentRound || (r === currentRound && phaseIdx > 1);
    const reviewActive = r === currentRound && phase === 'reviewing';
    nodes.push({
      id: `r${r}`,
      label: r === 1 ? `R${r} 独立评审` : `R${r} 讨论`,
      phase: 'reviewing',
      round: r,
      state: reviewDone ? 'completed' : reviewActive ? 'active' : 'pending',
    });

    const convDone = r < currentRound || (r === currentRound && phaseIdx > 2);
    const convActive = r === currentRound && phase === 'converging';
    nodes.push({
      id: `conv${r}`,
      label: '收敛',
      phase: 'converging',
      round: r,
      state: convDone ? 'completed' : convActive ? 'active' : 'pending',
    });
  }

  nodes.push({
    id: 'calculating', label: '评分', phase: 'calculating',
    state: phaseIdx > 3 ? 'completed' : phase === 'calculating' ? 'active' : 'pending',
  });
  nodes.push({
    id: 'producing', label: '制作人', phase: 'producing',
    state: phaseIdx > 4 ? 'completed' : phase === 'producing' ? 'active' : 'pending',
  });
  nodes.push({
    id: 'generating', label: '报告', phase: 'generating',
    state: phaseIdx > 5 ? 'completed' : phase === 'generating' ? 'active' : 'pending',
  });

  return nodes;
}

export function ReviewTimeline({ status, onSelectRound, selectedRound, enabledRoles }: Props) {
  const visibleRoles = enabledRoles || ROLES;
  const nodes = buildNodes(status);

  return (
    <div className="card p-5 overflow-x-auto">
      <div className="flex items-center gap-0 min-w-max">
        {nodes.map((node, i) => (
          <div key={node.id} className="flex items-center">
            {/* Connector line */}
            {i > 0 && (
              <div className={`w-8 h-0.5 flex-shrink-0 ${
                node.state !== 'pending' ? 'bg-green-400' : 'bg-gray-200'
              }`} />
            )}
            {/* Node */}
            <button
              onClick={() => node.round && onSelectRound?.(node.round)}
              disabled={!node.round || node.state === 'pending'}
              className={`group flex flex-col items-center gap-2 px-4 py-3 rounded-xl text-xs transition-all flex-shrink-0 ${
                node.round && selectedRound === node.round
                  ? 'bg-blue-50 ring-2 ring-blue-400 shadow-sm'
                  : node.state === 'active'
                    ? 'bg-blue-50/70'
                    : node.state === 'completed' && node.round
                      ? 'hover:bg-gray-50 cursor-pointer'
                      : ''
              }`}
            >
              <NodeIcon state={node.state} />
              <span className={`whitespace-nowrap font-semibold ${
                node.state === 'completed' ? 'text-green-700' :
                node.state === 'active' ? 'text-blue-600' : 'text-gray-400'
              }`}>
                {node.label}
              </span>
              {/* Agent dots for round nodes */}
              {node.round && node.state !== 'pending' && (
                <div className="flex gap-1">
                  {visibleRoles.map((role) => {
                    const agentKey = `r${node.round}_${role}`;
                    const agent = status.agentStatus[agentKey] || status.agentStatus[role];
                    const isCompleted = agent?.state === 'completed';
                    const isRunning = agent?.state === 'running';
                    return (
                      <span
                        key={role}
                        className={`w-2.5 h-2.5 rounded-full border-2 border-white shadow-sm ${isRunning ? 'animate-pulse' : ''}`}
                        style={{
                          backgroundColor: isCompleted || isRunning ? ROLE_COLORS[role] : '#E5E7EB',
                          opacity: isRunning ? 0.6 : 1,
                        }}
                        title={`${ROLE_LABELS[role]}: ${agent?.state || 'unknown'}`}
                      />
                    );
                  })}
                </div>
              )}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function NodeIcon({ state }: { state: 'completed' | 'active' | 'pending' }) {
  switch (state) {
    case 'completed':
      return (
        <span className="flex items-center justify-center w-7 h-7 rounded-full bg-green-100 text-green-600">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </span>
      );
    case 'active':
      return (
        <span className="relative flex h-7 w-7 items-center justify-center">
          <span className="animate-ping absolute h-7 w-7 rounded-full bg-blue-400 opacity-30" />
          <span className="relative flex h-5 w-5 rounded-full bg-blue-500 shadow-sm" />
        </span>
      );
    default:
      return (
        <span className="flex items-center justify-center w-7 h-7 rounded-full bg-gray-100 text-gray-400">
          <span className="w-2.5 h-2.5 rounded-full bg-gray-300" />
        </span>
      );
  }
}
