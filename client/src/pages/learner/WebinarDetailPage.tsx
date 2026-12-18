import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { WebinarDetailDto } from '@acevector/shared';
import { apiRequest } from '../../api/client';
import { LanguageToggle } from '../../components/LanguageToggle';

export function WebinarDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [webinar, setWebinar] = useState<WebinarDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    apiRequest<{ webinar: WebinarDetailDto }>(`/api/webinars/${id}?lang=${lang}`)
      .then((res) => {
        if (!cancelled) setWebinar(res.webinar);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load webinar');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, lang]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading webinar details...
      </div>
    );
  }

  if (error || !webinar) {
    return (
      <div className="space-y-4">
        <Link to="/library" className="text-sm font-medium text-indigo-600 hover:underline">
          ← Back to Library
        </Link>
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error ?? 'Webinar not found.'}
        </div>
      </div>
    );
  }

  const summaryText = lang === 'hi' ? webinar.summary.hi : webinar.summary.en;
  const takeawaysList = lang === 'hi' ? webinar.takeaways.hi : webinar.takeaways.en;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link to="/library" className="text-sm font-medium text-indigo-600 hover:underline">
          ← Back to Library
        </Link>
        <div className="flex items-center gap-3">
          <LanguageToggle lang={lang} onChange={setLang} />
          <a
            href={webinar.driveUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Open Drive Source ↗
          </a>
        </div>
      </div>

      <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>{webinar.readMinutes} min read</span>
          <span>•</span>
          <span>{webinar.hasQuiz ? 'Quiz available in courses' : 'Summary only (no quiz)'}</span>
        </div>

        <h1 className="mt-2 text-2xl font-semibold text-slate-900">{webinar.title}</h1>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {webinar.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700"
            >
              {tag}
            </span>
          ))}
        </div>

        <div className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            {lang === 'hi' ? 'Summary (Hinglish)' : 'Summary'}
          </h2>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
            {summaryText}
          </p>
        </div>

        <div className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            {lang === 'hi' ? 'Key Takeaways (Hinglish)' : 'Key Takeaways'}
          </h2>
          {takeawaysList.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No takeaways available.</p>
          ) : (
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
              {takeawaysList.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          )}
        </div>
      </article>
    </div>
  );
}
