import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { WebinarListItemDto } from '@acevector/shared';
import { apiRequest } from '../../api/client';

interface LibraryResponse {
  webinars: WebinarListItemDto[];
  tags: string[];
}

export function LibraryPage() {
  const [webinars, setWebinars] = useState<WebinarListItemDto[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (selectedTag) params.set('tag', selectedTag);

    apiRequest<LibraryResponse>(`/api/webinars?${params.toString()}`)
      .then((res) => {
        if (!cancelled) {
          setWebinars(res.webinars);
          setTags(res.tags);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load library');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, selectedTag]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Training Library</h1>
          <p className="mt-1 text-sm text-slate-600">
            All published webinars with English &amp; Hinglish summaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search webinars..."
            aria-label="Search webinars"
            className="w-60 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
          <select
            value={selectedTag}
            onChange={(e) => setSelectedTag(e.target.value)}
            aria-label="Filter by tag"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading webinars...
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {!loading && !error && webinars.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No published webinars match your filters yet.
        </div>
      )}

      {!loading && !error && webinars.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {webinars.map((w) => (
            <Link
              key={w.id}
              to={`/library/${w.id}`}
              className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow"
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 group-hover:text-indigo-700">
                  {w.title}
                </h2>
                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                  {w.readMinutes} min read
                </span>
              </div>
              <p className="mt-2 line-clamp-3 text-sm text-slate-600">{w.summary.en}</p>
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                {w.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
