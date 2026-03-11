import type { ReviewSession, ReviewStatus, ReviewSummary, HumanComment, TeamInfo } from '../types/review';

const API_BASE = '/api/reviews';

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

async function postJson<T>(url: string, body: any): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

export const reviewApi = {
  getTeams: () => fetchJson<Record<string, TeamInfo>>('/api/teams'),
  listReviews: () => fetchJson<ReviewSummary[]>(API_BASE),
  getReview: (id: string = 'current') => fetchJson<ReviewSession>(`${API_BASE}/${id}`),
  getStatus: (id: string = 'current') => fetchJson<ReviewStatus>(`${API_BASE}/${id}/status`),
  getRound: (id: string, round: number) => fetchJson<any>(`${API_BASE}/${id}/rounds/${round}`),
  getRoundRole: (id: string, round: number, role: string) =>
    fetchJson<any>(`${API_BASE}/${id}/rounds/${round}/${role}`),
  getComments: (id: string) => fetchJson<HumanComment[]>(`${API_BASE}/${id}/comments`),
  postComment: (id: string, annotationId: string, content: string, author: string = '评审者') =>
    postJson<HumanComment>(`${API_BASE}/${id}/comments`, { annotation_id: annotationId, content, author }),
  deleteComment: (id: string, commentId: string) =>
    fetch(`${API_BASE}/${id}/comments/${commentId}`, { method: 'DELETE' }),
};
