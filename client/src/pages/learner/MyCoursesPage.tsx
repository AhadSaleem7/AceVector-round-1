import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { LearnerCourseSummaryDto } from '@acevector/shared';
import { apiRequest } from '../../api/client';

export function MyCoursesPage() {
  const [courses, setCourses] = useState<LearnerCourseSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiRequest<{ courses: LearnerCourseSummaryDto[] }>('/api/me/courses')
      .then((res) => {
        if (!cancelled) setCourses(res.courses);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load courses');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">My Courses</h1>
        <p className="mt-1 text-sm text-slate-600">
          Complete each webinar quiz inside your assigned courses.
        </p>
      </div>

      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading enrolled courses...
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {!loading && !error && courses.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          You are not enrolled in any courses yet. Browse the{' '}
          <Link to="/library" className="font-medium text-indigo-600 hover:underline">
            Library
          </Link>{' '}
          anytime.
        </div>
      )}

      {!loading && !error && courses.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {courses.map((c) => (
            <Link
              key={c.courseId}
              to={`/courses/${c.courseId}`}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow"
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-lg font-semibold text-slate-900">{c.title}</h2>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                  {c.completed}/{c.total} passed
                </span>
              </div>
              {c.description && <p className="mt-1 text-sm text-slate-600">{c.description}</p>}

              <div className="mt-4">
                <div className="flex justify-between text-xs text-slate-600">
                  <span>Progress</span>
                  <span>{c.progressPct}%</span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{ width: `${c.progressPct}%` }}
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between text-xs text-slate-500">
                <span>Avg score: {c.avgScore !== null ? `${c.avgScore}%` : '—'}</span>
                <span>{c.dueDate ? `Due ${c.dueDate.slice(0, 10)}` : 'No due date'}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
