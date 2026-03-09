import type { ReviewSession, ReviewStatus, ReviewSummary } from '../types/review';

const API_BASE = '/api/reviews';

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

export const reviewApi = {
  listReviews: () => fetchJson<ReviewSummary[]>(API_BASE),
  getReview: (id: string = 'current') => fetchJson<ReviewSession>(`${API_BASE}/${id}`),
  getStatus: (id: string = 'current') => fetchJson<ReviewStatus>(`${API_BASE}/${id}/status`),
  getRound: (id: string, round: number) => fetchJson<any>(`${API_BASE}/${id}/rounds/${round}`),
  getRoundRole: (id: string, round: number, role: string) =>
    fetchJson<any>(`${API_BASE}/${id}/rounds/${round}/${role}`),
};
