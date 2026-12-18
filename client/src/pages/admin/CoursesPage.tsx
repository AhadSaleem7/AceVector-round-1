import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { UserDto, WebinarListItemDto } from '@acevector/shared';
import { apiRequest } from '../../api/client';
import { CourseEditor } from '../../components/CourseEditor';

interface AdminCourseDto {
  id: string;
  title: string;
  description?: string;
  webinarIds: string[];
  enrolledCount: number;
}

interface EnrollmentRowDto {
  id: string;
  userId: string;
  name: string;
  email: string;
  dueDate?: string;
}

export function CoursesPage() {
  const [courses, setCourses] = useState<AdminCourseDto[]>([]);
  const [webinars, setWebinars] = useState<WebinarListItemDto[]>([]);
  const [learners, setLearners] = useState<UserDto[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedWebinarIds, setSelectedWebinarIds] = useState<string[]>([]);
  const [enrollments, setEnrollments] = useState<EnrollmentRowDto[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingOrder, setSavingOrder] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    try {
      const [cRes, wRes, uRes] = await Promise.all([
        apiRequest<{ courses: AdminCourseDto[] }>('/api/admin/courses'),
        apiRequest<{ webinars: WebinarListItemDto[] }>('/api/admin/webinars'),
        apiRequest<{ users: UserDto[] }>('/api/admin/users?role=learner'),
      ]);
      setCourses(cRes.courses);
      setWebinars(wRes.webinars);
      setLearners(uRes.users);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load courses');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const selectCourse = async (course: AdminCourseDto) => {
    setSelectedCourseId(course.id);
    setSelectedWebinarIds(course.webinarIds);
    try {
      const res = await apiRequest<{ enrollments: EnrollmentRowDto[] }>(
        `/api/admin/courses/${course.id}/enrollments`,
      );
      setEnrollments(res.enrollments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load enrollments');
    }
  };

  const handleCreateCourse = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<{ course: AdminCourseDto }>('/api/admin/courses', {
        method: 'POST',
        body: JSON.stringify({ title, description: description || undefined }),
      });
      setTitle('');
      setDescription('');
      await loadInitial();
      await selectCourse(res.course);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create course');
    }
  };

  const handleSaveWebinars = async () => {
    if (!selectedCourseId) return;
    setSavingOrder(true);
    setError(null);
    try {
      await apiRequest(`/api/admin/courses/${selectedCourseId}/webinars`, {
        method: 'PUT',
        body: JSON.stringify({ webinarIds: selectedWebinarIds }),
      });
      await loadInitial();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save course webinars');
    } finally {
      setSavingOrder(false);
    }
  };

  const handleEnroll = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || selectedUserIds.length === 0) return;
    setError(null);
    try {
      await apiRequest(`/api/admin/courses/${selectedCourseId}/enrollments`, {
        method: 'POST',
        body: JSON.stringify({
          userIds: selectedUserIds,
          dueDate: dueDate || undefined,
        }),
      });
      setSelectedUserIds([]);
      setDueDate('');
      const current = courses.find((c) => c.id === selectedCourseId);
      if (current) await selectCourse(current);
      await loadInitial();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enroll learners');
    }
  };

  const handleUnenroll = async (userId: string) => {
    if (!selectedCourseId) return;
    try {
      await apiRequest(`/api/admin/courses/${selectedCourseId}/enrollments/${userId}`, {
        method: 'DELETE',
      });
      const current = courses.find((c) => c.id === selectedCourseId);
      if (current) await selectCourse(current);
      await loadInitial();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unenroll learner');
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    try {
      await apiRequest(`/api/admin/courses/${courseId}`, { method: 'DELETE' });
      if (selectedCourseId === courseId) {
        setSelectedCourseId(null);
        setEnrollments([]);
      }
      await loadInitial();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete course');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Manage Courses</h1>
        <p className="mt-1 text-sm text-slate-600">
          Bundle quiz-enabled webinars into ordered courses and enroll learners.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleCreateCourse}
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3"
      >
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Course title"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description (optional)"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Create Course
        </button>
      </form>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading courses...
        </div>
      ) : courses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No courses created yet.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-2">
            {courses.map((c) => (
              <div
                key={c.id}
                className={`rounded-xl border p-4 shadow-sm ${
                  selectedCourseId === c.id
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void selectCourse(c)}
                    className="text-left font-semibold text-slate-900 hover:text-indigo-700"
                  >
                    {c.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCourse(c.id)}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {c.webinarIds.length} webinars • {c.enrolledCount} enrolled
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-6 lg:col-span-2">
            {!selectedCourseId ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                Select a course on the left to arrange webinars and manage enrollments.
              </div>
            ) : (
              <>
                <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="mb-3 text-base font-semibold text-slate-900">
                    Course Curriculum
                  </h3>
                  <CourseEditor
                    allWebinars={webinars}
                    selectedIds={selectedWebinarIds}
                    onChange={setSelectedWebinarIds}
                    onSave={() => void handleSaveWebinars()}
                    saving={savingOrder}
                  />
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="text-base font-semibold text-slate-900">Enroll Learners</h3>
                  <form onSubmit={handleEnroll} className="mt-3 space-y-3">
                    <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                      {learners.length === 0 ? (
                        <p className="text-xs text-slate-500">No learner accounts available.</p>
                      ) : (
                        learners.map((u) => (
                          <label key={u.id} className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={selectedUserIds.includes(u.id)}
                              onChange={(e) => {
                                setSelectedUserIds((prev) =>
                                  e.target.checked
                                    ? [...prev, u.id]
                                    : prev.filter((id) => id !== u.id),
                                );
                              }}
                            />
                            <span>
                              {u.name} ({u.email})
                            </span>
                          </label>
                        ))
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        aria-label="Due date"
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={selectedUserIds.length === 0}
                        className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        Enroll Selected
                      </button>
                    </div>
                  </form>

                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Currently Enrolled ({enrollments.length})
                    </h4>
                    {enrollments.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">No learners enrolled yet.</p>
                    ) : (
                      <ul className="mt-2 space-y-1.5">
                        {enrollments.map((enr) => (
                          <li
                            key={enr.id}
                            className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-sm"
                          >
                            <span>
                              {enr.name} ({enr.email})
                              {enr.dueDate ? ` — due ${enr.dueDate.slice(0, 10)}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleUnenroll(enr.userId)}
                              className="text-xs text-red-600 hover:underline"
                            >
                              Unenroll
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
