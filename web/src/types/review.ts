// === 评审数据类型 ===

export type ReviewPhase =
  | 'parsing'
  | 'reviewing'
  | 'converging'
  | 'calculating'
  | 'producing'
  | 'generating'
  | 'completed';

export type AgentState = 'pending' | 'running' | 'completed' | 'failed' | 'disabled';
export type RoleName = 'planner' | 'client_programmer' | 'server_programmer' | 'artist' | 'tester' | 'operator' | 'agent_expert'
  | 'product_manager' | 'developer' | 'qa' | 'marketing';
export type TeamId = 'game' | 'internet';
export type AnnotationType = 'concern' | 'suggestion' | 'question' | 'approval';
export type ReplyType = 'agree' | 'disagree' | 'supplement';
export type Rating = 'S' | 'A' | 'B' | 'C' | 'D';

export const ROLES: RoleName[] = ['planner', 'client_programmer', 'server_programmer', 'artist', 'tester', 'operator', 'agent_expert'];

export const ROLE_LABELS: Record<string, string> = {
  planner: '策划',
  client_programmer: '客户端程序',
  server_programmer: '服务器程序',
  artist: '美术',
  tester: '测试',
  operator: '运营',
  agent_expert: 'Agent专家',
  producer: '制作人',
  product_manager: '产品经理',
  developer: '程序开发',
  qa: '质量保证',
  marketing: '市场运营',
};

export const ROLE_COLORS: Record<string, string> = {
  planner: '#3B82F6',
  client_programmer: '#10B981',
  server_programmer: '#059669',
  artist: '#8B5CF6',
  tester: '#F59E0B',
  operator: '#EF4444',
  agent_expert: '#06B6D4',
  producer: '#6B7280',
  product_manager: '#7C3AED',
  developer: '#2563EB',
  qa: '#D97706',
  marketing: '#DC2626',
};

export interface TeamInfo {
  id: string;
  name: string;
  description: string;
  agents: Record<string, { label: string; agent_type: string }>;
  doc_types: string[];
  default_doc_type: string;
}

export const TEAM_LABELS: Record<TeamId, string> = {
  game: '游戏团队',
  internet: '互联网产品团队',
};

export const DIMENSION_LABELS: Record<string, string> = {
  completeness: '完整性',
  feasibility: '可行性',
  clarity: '清晰度',
  risk_control: '风险控制',
  player_experience: '玩家体验',
  complexity: '复杂度',
  maintainability: '可维护/迭代性',
  project_fit: '项目适配度',
};

export const COMMON_DIMENSIONS = Object.keys(DIMENSION_LABELS);

export const ANNOTATION_TYPE_LABELS: Record<AnnotationType, string> = {
  concern: '问题',
  suggestion: '建议',
  question: '疑问',
  approval: '肯定',
};

export const ANNOTATION_TYPE_COLORS: Record<AnnotationType, string> = {
  concern: '#EF4444',
  suggestion: '#3B82F6',
  question: '#F59E0B',
  approval: '#10B981',
};

// === 数据结构 ===

export interface ReviewStatus {
  phase: ReviewPhase;
  currentRound: number;
  maxRounds: number;
  agentStatus: Record<string, AgentStatus>;
  convergenceLog: ConvergenceResult[];
  startTime: string;
  lastUpdate: string;
}

export interface AgentStatus {
  role: string;
  state: AgentState;
  completedAt?: string;
  error?: string;
  summary?: string;
  annotationCount?: number;
  commonScoreAvg?: number;
  roleScoreAvg?: number;
}

export interface ConvergenceResult {
  round: number;
  converged: boolean;
  reason: string;
  details: {
    max_score_delta?: number;
    new_annotations_count?: number;
    new_revisions_count?: number;
  };
}

export interface ReviewSummary {
  id: string;
  title: string;
  docPath: string;
  docType: string;
  team?: TeamId;
  rating: Rating | null;
  totalScore: number | null;
  totalRounds: number;
  vetoTriggered: boolean;
  createdAt: string;
  phase: ReviewPhase;
}

export interface ReviewSession {
  id: string;
  title: string;
  docPath: string;
  docType: string;
  team?: TeamId;
  reviewTime: string;
  totalRounds: number;
  parsedDoc: ParsedDocument;
  scores: CalculatedScores | null;
  verdict: ProducerVerdict | null;
  rounds: RoundData[];
  status: ReviewStatus;
  enabledAgents?: string[];
  imageDescriptions?: Record<string, string>;
  figmaData?: FigmaItem[];
  humanComments?: HumanComment[];
}

export interface ParsedDocument {
  source: string;
  total_paragraphs: number;
  paragraphs: Paragraph[];
}

export interface FigmaMeta {
  file_key: string;
  file_name?: string;
  node_id?: string;
  url: string;
}

export interface FigmaItem {
  paragraph_index: number;
  url: string;
  file_key: string;
  node_id?: string;
  file_name: string;
  node_name: string;
  thumbnail?: string;
  structure_tree: string;
  style_summary: string;
  component_stats: string;
  text_contents: string[];
  node_count?: number;
  truncated?: boolean;
}

export interface Paragraph {
  index: number;
  type: 'heading' | 'text' | 'list' | 'table' | 'image' | 'figma';
  heading_level: number;
  content: string;
  sentences: string[];
  sentence_count: number;
  figma_meta?: FigmaMeta;
}

export interface RoundData {
  round: number;
  roles: Record<string, RoleReview>;
}

export interface RoleReview {
  role: string;
  round: number;
  common_scores: Record<string, ScoreEntry>;
  role_scores: Record<string, ScoreEntry>;
  annotations: Annotation[];
  replies: Reply[];
  score_revisions: ScoreRevision[];
  summary: string;
}

export interface ScoreEntry {
  score: number;
  evidence: string;
  suggestion: string;
}

export interface Annotation {
  id: string;
  paragraph_index: number;
  sentence_index: number;
  original_text: string;
  type: AnnotationType;
  content: string;
  suggestion: string;
  dimension: string;
  score_impact: number;
  _role?: string;
  _round?: number;
}

export interface Reply {
  target_id: string;
  type: ReplyType;
  content: string;
  _role?: string;
  _round?: number;
}

export interface ScoreRevision {
  dimension: string;
  old_score: number;
  new_score: number;
  reason: string;
}

export interface HumanComment {
  id: string;
  annotation_id: string;
  content: string;
  author: string;
  created_at: string;
}

export interface CalculatedScores {
  total_score: number;
  rating: Rating;
  veto_triggered: boolean;
  veto_reasons: string[];
  common_dimensions: Record<string, DimensionScore>;
  role_specific: Record<string, RoleSpecificScore>;
  doc_type: string;
  last_round: string;
}

export interface DimensionScore {
  role_scores: Record<string, number>;
  weighted_score: number;
  weight_pct: number;
  contribution: number;
}

export interface RoleSpecificScore {
  dimensions: Record<string, number>;
  avg_score: number;
  weight_pct: number;
  contribution: number;
}

export interface ProducerVerdict {
  role: string;
  verdicts: Verdict[];
  score_adjustments: Record<string, { adjustment: number; reason: string }>;
  final_comments: string;
  improvement_priorities: {
    must_fix: string[];
    should_fix: string[];
    optional: string[];
  };
}

export interface Verdict {
  dispute: string;
  agents_involved: string[];
  views?: Record<string, string>;
  verdict: string;
  reason: string;
}

// === Rating helpers ===

export const RATING_COLORS: Record<Rating, string> = {
  S: '#F59E0B',
  A: '#10B981',
  B: '#3B82F6',
  C: '#F97316',
  D: '#EF4444',
};

export const PHASE_LABELS: Record<ReviewPhase, string> = {
  parsing: '解析中',
  reviewing: '评审中',
  converging: '收敛检查',
  calculating: '计算评分',
  producing: '制作人汇总',
  generating: '生成报告',
  completed: '已完成',
};
