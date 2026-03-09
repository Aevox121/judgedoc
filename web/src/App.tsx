import { useState, useEffect, useRef, useMemo } from 'react';
import { useReviewData } from './hooks/useReviewData';
import { ReviewHeader } from './components/layout/ReviewHeader';
import { TabNavigation } from './components/layout/TabNavigation';
import { ProgressPage } from './pages/ProgressPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentPage } from './pages/DocumentPage';
import { ScoresPage } from './pages/ScoresPage';
import { SuggestionsPage } from './pages/SuggestionsPage';
import { isExportMode } from './exportMode';

const ALL_TABS = [
  { id: 'progress', label: '进度' },
  { id: 'dashboard', label: '总览' },
  { id: 'document', label: '文档批注' },
  { id: 'scores', label: '评分明细' },
  { id: 'suggestions', label: '改进建议' },
];

export default function App() {
  const exportMode = useMemo(() => isExportMode(), []);
  const TABS = useMemo(() => exportMode ? ALL_TABS.filter(t => t.id !== 'progress') : ALL_TABS, [exportMode]);

  const [reviewId, setReviewId] = useState('current');
  const { review, loading, error } = useReviewData(reviewId);
  const [activeTab, setActiveTab] = useState(exportMode ? 'dashboard' : 'progress');
  const initialSet = useRef(exportMode);

  // Reset tab state when switching reviews
  useEffect(() => {
    initialSet.current = false;
  }, [reviewId]);

  useEffect(() => {
    if (review && !initialSet.current) {
      initialSet.current = true;
      if (review.status.phase === 'completed') {
        setActiveTab('dashboard');
      }
    }
  }, [review]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="relative">
            <div className="w-12 h-12 rounded-full border-3 border-gray-200 border-t-blue-500 animate-spin mx-auto" />
          </div>
          <p className="text-sm text-gray-400 mt-4">加载评审数据...</p>
        </div>
      </div>
    );
  }

  if (error || !review) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center card p-8">
          <div className="text-red-400 text-3xl mb-3">!</div>
          <p className="text-red-600 font-medium mb-1">加载失败</p>
          <p className="text-sm text-gray-400">{error || '无评审数据'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <ReviewHeader review={review} reviewId={reviewId} onSwitchReview={setReviewId} />
      <TabNavigation tabs={TABS} activeTab={activeTab} onTabChange={setActiveTab} />
      <main className="flex-1 overflow-hidden">
        {activeTab === 'progress' && <ProgressPage review={review} />}
        {activeTab === 'dashboard' && <DashboardPage review={review} />}
        {activeTab === 'document' && <DocumentPage review={review} />}
        {activeTab === 'scores' && <ScoresPage review={review} />}
        {activeTab === 'suggestions' && <SuggestionsPage review={review} />}
      </main>
    </div>
  );
}
