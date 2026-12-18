import { useEffect, useState } from 'react';
import type { CourseAnalyticsDto } from '@acevector/shared';
import { apiRequest, getStoredToken } from '../../api/client';
import { DataTable } from '../../components/DataTable';
import { StatCard } from '../../components/StatCard';

interface CourseOption {
  id: string;
  title: string;
}

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export function AnalyticsPage() {
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [analytics, setAnalytics] = useState<CourseAnalyticsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiRequest<{ courses: CourseOption[] }>('/api/admin/courses')
      .then((res) => {
        if (!cancelled) {
          setCourses(res.courses);
          if (res.courses[0]) {
            setSelectedId(res.courses[0].id);
          } else {
            setLoading(false);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load courses');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    apiRequest<{ analytics: CourseAnalyticsDto }>(`/api/admin/courses/${selectedId}/analytics`)
      .then((res) => {
        if (!cancelled) setAnalytics(res.analytics);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load analytics');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const handleDownloadCsv = async () => {
    const token = getStoredToken();
    const url = `${API_BASE}/api/admin/export.csv${selectedId ? `?courseId=${encodeURIComponent(selectedId)}` : ''}`;
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      setError('Failed to export CSV');
      return;
    }
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objUrl;
    link.download = 'acevector-analytics.csv';
    link.click();
    URL.revokeObjectURL(objUrl);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Course Analytics</h1>
          <p className="mt-1 text-sm text-slate-600">
            Completion rates, per-webinar pass rates, hardest questions, and CSV export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {courses.length > 0 && (
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              aria-label="Select course"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => void handleDownloadCsv()}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Download CSV
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading course analytics...
        </div>
      )}

      {!loading && courses.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Create a course and enroll learners to view analytics.
        </div>
      )}

      {!loading && analytics && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Enrolled" value={analytics.enrolled} />
            <StatCard label="Started" value={analytics.started} />
            <StatCard label="Completed" value={analytics.completed} />
            <StatCard label="Completion Rate" value={`${analytics.completionRate}%`} />
            <StatCard
              label="Average Score"
              value={analytics.avgScore !== null ? `${analytics.avgScore}%` : null}
            />
          </div>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Per-Webinar Breakdown</h2>
            <DataTable
              rows={analytics.perWebinar}
              rowKey={(r) => r.webinarId}
              emptyMessage="No webinars assigned to this course."
              columns={[
                { key: 'title', header: 'Webinar', render: (r) => r.title },
                { key: 'attempts', header: 'Attempts', render: (r) => r.attempts },
                {
                  key: 'avg',
                  header: 'Avg Score',
                  render: (r) => (r.avgScore !== null ? `${r.avgScore}%` : '—'),
                },
                { key: 'pass', header: 'Pass Rate', render: (r) => `${r.passRate}%` },
              ]}
            />
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Hardest Questions</h2>
            {analytics.hardestQuestions.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                Not enough data yet (questions require at least 3 answers).
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm">
                {analytics.hardestQuestions.map((hq) => (
                  <li
                    key={`${hq.webinarId}:${hq.questionId}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <span className="text-slate-800">{hq.question}</span>
                    <span className="shrink-0 pl-4 text-xs font-medium text-red-700">
                      {hq.correctRate}% correct ({hq.answers} answers)
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
