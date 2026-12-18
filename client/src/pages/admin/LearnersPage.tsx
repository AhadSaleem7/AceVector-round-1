import { useCallback, useEffect, useState } from 'react';
import type { AdminLearnerRowDto, WeakTopicDto } from '@acevector/shared';
import { apiRequest } from '../../api/client';
import { DataTable } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';

interface CourseOption {
  id: string;
  title: string;
}

interface LearnerDetailResponse {
  user: { id: string; name: string; email: string };
  courses: Array<{
    courseId: string;
    title: string;
    dueDate: string | null;
    progressPct: number;
    webinars: Array<{
      webinarId: string;
      title: string;
      status: string;
      bestScore: number | null;
      attempts: number;
    }>;
  }>;
  weakTopics: WeakTopicDto[];
  attempts: Array<{
    id: string;
    courseTitle: string;
    webinarTitle: string;
    scorePct: number;
    passed: boolean;
    createdAt: string;
  }>;
}

export function LearnersPage() {
  const [rows, setRows] = useState<AdminLearnerRowDto[]>([]);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [courseId, setCourseId] = useState('');
  const [status, setStatus] = useState('');
  const [detail, setDetail] = useState<LearnerDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLearners = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (courseId) params.set('courseId', courseId);
      if (status) params.set('status', status);

      const [lRes, cRes] = await Promise.all([
        apiRequest<{ learners: AdminLearnerRowDto[] }>(`/api/admin/learners?${params.toString()}`),
        apiRequest<{ courses: CourseOption[] }>('/api/admin/courses'),
      ]);
      setRows(lRes.learners);
      setCourses(cRes.courses);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load learners');
    } finally {
      setLoading(false);
    }
  }, [courseId, status]);

  useEffect(() => {
    void loadLearners();
  }, [loadLearners]);

  const openDetail = async (userId: string) => {
    try {
      const res = await apiRequest<LearnerDetailResponse>(`/api/admin/learners/${userId}`);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load learner detail');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Learners</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track enrollment progress, quiz scores, weak topics, and at-risk learners.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            aria-label="Filter by course"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter by status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            <option value="atRisk">At risk</option>
            <option value="inProgress">In progress</option>
            <option value="completed">Completed</option>
            <option value="notStarted">Not started</option>
            <option value="unenrolled">Unenrolled</option>
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading learners...
        </div>
      ) : (
        <DataTable
          rows={rows}
          rowKey={(r) => r.userId}
          emptyMessage="No learners match the selected filters."
          columns={[
            {
              key: 'name',
              header: 'Learner',
              render: (r) => (
                <button
                  type="button"
                  onClick={() => void openDetail(r.userId)}
                  className="text-left font-medium text-indigo-700 hover:underline"
                >
                  <div>{r.name}</div>
                  <div className="text-xs text-slate-500">{r.email}</div>
                </button>
              ),
            },
            { key: 'courses', header: 'Courses', render: (r) => r.coursesEnrolled },
            { key: 'completion', header: 'Completion', render: (r) => `${r.completionPct}%` },
            {
              key: 'avg',
              header: 'Avg Score',
              render: (r) => (r.avgScore !== null ? `${r.avgScore}%` : '—'),
            },
            {
              key: 'active',
              header: 'Last Active',
              render: (r) => (r.lastActive ? new Date(r.lastActive).toLocaleDateString() : '—'),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <StatusBadge status={r.status} />,
            },
          ]}
        />
      )}

      {detail && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{detail.user.name}</h2>
              <p className="text-xs text-slate-500">{detail.user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => setDetail(null)}
              className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700"
            >
              Close
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Weak Topics</h3>
              {detail.weakTopics.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">None flagged.</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {detail.weakTopics.map((wt) => (
                    <span
                      key={wt.topic}
                      className="rounded bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900"
                    >
                      {wt.topic}: {Math.round(wt.wrongRate * 100)}% wrong
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-800">Per-Course Progress</h3>
              {detail.courses.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">Not enrolled in any courses.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {detail.courses.map((c) => (
                    <div key={c.courseId} className="rounded-lg border border-slate-200 p-3 text-xs">
                      <div className="font-semibold text-slate-900">
                        {c.title} — {c.progressPct}%
                      </div>
                      <ul className="mt-1.5 space-y-1 text-slate-600">
                        {c.webinars.map((w) => (
                          <li key={w.webinarId}>
                            {w.title}: {w.status} (best:{' '}
                            {w.bestScore !== null ? `${w.bestScore}%` : '—'}, attempts: {w.attempts})
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-800">
                Quiz Attempts ({detail.attempts.length})
              </h3>
              {detail.attempts.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">No attempts yet.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-xs text-slate-600">
                  {detail.attempts.map((a) => (
                    <li key={a.id}>
                      {new Date(a.createdAt).toLocaleString()} — {a.courseTitle} / {a.webinarTitle}:{' '}
                      <strong>{a.scorePct}%</strong> ({a.passed ? 'passed' : 'failed'})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
