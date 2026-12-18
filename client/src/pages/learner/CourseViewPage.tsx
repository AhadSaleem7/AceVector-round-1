import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type {
  CourseWebinarProgressDto,
  PublicQuizQuestionDto,
  QuizAttemptResultDto,
} from '@acevector/shared';
import { apiRequest } from '../../api/client';
import { QuizRunner } from '../../components/QuizRunner';
import { StatusBadge } from '../../components/StatusBadge';

interface CourseDetailResponse {
  course: {
    courseId: string;
    title: string;
    description?: string;
    dueDate?: string;
    progressPct: number;
    webinars: CourseWebinarProgressDto[];
  };
}

interface ActiveQuiz {
  webinarId: string;
  title: string;
  questions: PublicQuizQuestionDto[];
}

export function CourseViewPage() {
  const { id } = useParams<{ id: string }>();
  const [course, setCourse] = useState<CourseDetailResponse['course'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<ActiveQuiz | null>(null);
  const [quizLoading, setQuizLoading] = useState(false);

  const loadCourse = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<CourseDetailResponse>(`/api/courses/${id}`);
      setCourse(res.course);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load course');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadCourse();
  }, [loadCourse]);

  const openQuiz = async (webinarId: string) => {
    if (!id) return;
    setQuizLoading(true);
    setError(null);
    try {
      const res = await apiRequest<ActiveQuiz>(
        `/api/quizzes/${webinarId}?courseId=${encodeURIComponent(id)}`,
      );
      setActiveQuiz(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load quiz');
    } finally {
      setQuizLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading course...
      </div>
    );
  }

  if (error && !course) {
    return (
      <div className="space-y-4">
        <Link to="/courses" className="text-sm font-medium text-indigo-600 hover:underline">
          ← Back to My Courses
        </Link>
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      </div>
    );
  }

  if (!course) return null;

  return (
    <div className="space-y-6">
      <Link to="/courses" className="text-sm font-medium text-indigo-600 hover:underline">
        ← Back to My Courses
      </Link>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">{course.title}</h1>
            {course.description && <p className="mt-1 text-sm text-slate-600">{course.description}</p>}
          </div>
          <div className="text-right text-sm">
            <div className="font-semibold text-indigo-700">{course.progressPct}% completed</div>
            {course.dueDate && (
              <div className="text-xs text-slate-500">Due {course.dueDate.slice(0, 10)}</div>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {activeQuiz ? (
        <QuizRunner
          title={activeQuiz.title}
          questions={activeQuiz.questions}
          onClose={() => {
            setActiveQuiz(null);
            void loadCourse();
          }}
          onSubmit={async (answers) => {
            const graded = await apiRequest<QuizAttemptResultDto>(
              `/api/quizzes/${activeQuiz.webinarId}/attempts`,
              {
                method: 'POST',
                body: JSON.stringify({ courseId: course.courseId, answers }),
              },
            );
            return graded;
          }}
        />
      ) : course.webinars.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          This course has no webinars assigned yet.
        </div>
      ) : (
        <div className="space-y-3">
          {course.webinars.map((w, idx) => (
            <div
              key={w.webinarId}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {idx + 1}. {w.title}
                  </span>
                  <StatusBadge status={w.status} />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Best score: {w.bestScore !== null ? `${w.bestScore}%` : '—'} • Attempts:{' '}
                  {w.attempts}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  to={`/library/${w.webinarId}`}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Read Summary
                </Link>
                <button
                  type="button"
                  disabled={quizLoading}
                  onClick={() => void openQuiz(w.webinarId)}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {w.attempts > 0 ? 'Retake Quiz' : 'Take Quiz'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
