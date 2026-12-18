import { useEffect, useState } from 'react';
import type { LearnerCourseSummaryDto, WeakTopicDto } from '@acevector/shared';
import { apiRequest } from '../../api/client';
import { DataTable } from '../../components/DataTable';
import { StatCard } from '../../components/StatCard';
import { StatusBadge } from '../../components/StatusBadge';

interface PerformanceResponse {
  avgScore: number | null;
  courses: LearnerCourseSummaryDto[];
  weakTopics: WeakTopicDto[];
  attempts: Array<{
    id: string;
    courseId: string;
    courseTitle: string;
    webinarId: string;
    webinarTitle: string;
    scorePct: number;
    passed: boolean;
    createdAt: string;
  }>;
}

export function MyPerformancePage() {
  const [data, setData] = useState<PerformanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiRequest<PerformanceResponse>('/api/me/performance')
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load performance');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading performance summary...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {error ?? 'Performance data unavailable'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">My Performance</h1>
        <p className="mt-1 text-sm text-slate-600">
          Your quiz scores, weak topics, and attempt history.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Average Best Score"
          value={data.avgScore !== null ? `${data.avgScore}%` : null}
        />
        <StatCard label="Enrolled Courses" value={data.courses.length} />
        <StatCard label="Total Quiz Attempts" value={data.attempts.length} />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Weak Topics</h2>
        {data.weakTopics.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            No weak topics flagged yet (requires at least 3 answers on a topic with ≥ 40% wrong).
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {data.weakTopics.map((wt) => (
              <div
                key={wt.topic}
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
              >
                <span className="font-semibold">{wt.topic}</span> — {Math.round(wt.wrongRate * 100)}%
                wrong ({wt.wrongCount}/{wt.totalAnswers})
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Attempt History</h2>
        <DataTable
          rows={data.attempts}
          rowKey={(r) => r.id}
          emptyMessage="No quiz attempts recorded yet."
          columns={[
            { key: 'course', header: 'Course', render: (r) => r.courseTitle },
            { key: 'webinar', header: 'Webinar', render: (r) => r.webinarTitle },
            { key: 'score', header: 'Score', render: (r) => `${r.scorePct}%` },
            {
              key: 'status',
              header: 'Result',
              render: (r) => <StatusBadge status={r.passed ? 'passed' : 'failed'} />,
            },
            {
              key: 'date',
              header: 'Date',
              render: (r) => new Date(r.createdAt).toLocaleString(),
            },
          ]}
        />
      </section>
    </div>
  );
}
