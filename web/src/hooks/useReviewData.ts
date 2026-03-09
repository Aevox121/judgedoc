import { useState, useEffect, useCallback } from 'react';
import type { ReviewSession, ReviewStatus } from '../types/review';
import { reviewApi } from '../api/reviewApi';
import { isExportMode, getExportData } from '../exportMode';

export function useReviewData(reviewId: string = 'current') {
  const [review, setReview] = useState<ReviewSession | null>(null);
  const [status, setStatus] = useState<ReviewStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    // In export mode, use embedded data directly — no API calls
    if (isExportMode()) {
      const data = getExportData() as ReviewSession;
      setReview(data);
      setStatus(data.status);
      setError(null);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const data = await reviewApi.getReview(reviewId);
      setReview(data);
      setStatus(data.status);
      setError(null);
    } catch (e: any) {
      setError(e.message);
      setReview(null);
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, [reviewId]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Poll status only for current active review that is in progress (skip in export mode)
  useEffect(() => {
    if (isExportMode()) return;
    if (!status || status.phase === 'completed' || reviewId !== 'current') return;

    const interval = setInterval(async () => {
      try {
        const newStatus = await reviewApi.getStatus(reviewId);
        setStatus(newStatus);
        if (newStatus.phase !== status.phase || JSON.stringify(newStatus.agentStatus) !== JSON.stringify(status.agentStatus)) {
          fetchAll();
        }
      } catch {
        // ignore polling errors
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [status, reviewId, fetchAll]);

  return { review, status, loading, error, refetch: fetchAll };
}
