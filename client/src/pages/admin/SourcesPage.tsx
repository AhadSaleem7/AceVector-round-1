import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SourceDto, SyncRunDto, WebinarListItemDto } from '@acevector/shared';
import { apiRequest } from '../../api/client';
import { StatusBadge } from '../../components/StatusBadge';

export function SourcesPage() {
  const [sources, setSources] = useState<SourceDto[]>([]);
  const [runs, setRuns] = useState<SyncRunDto[]>([]);
  const [webinars, setWebinars] = useState<WebinarListItemDto[]>([]);
  const [activeRun, setActiveRun] = useState<SyncRunDto | null>(null);
  const [name, setName] = useState('');
  const [driveFolderId, setDriveFolderId] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [sRes, rRes, wRes] = await Promise.all([
        apiRequest<{ sources: SourceDto[] }>('/api/admin/sources'),
        apiRequest<{ runs: SyncRunDto[] }>('/api/admin/sync-runs'),
        apiRequest<{ webinars: WebinarListItemDto[] }>('/api/admin/webinars'),
      ]);
      setSources(sRes.sources);
      setRuns(rRes.runs);
      setWebinars(wRes.webinars);
      const running = rRes.runs.find((r) => r.status === 'running') ?? null;
      if (running) setActiveRun(running);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sources');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Poll active sync run every 2 seconds while running
  useEffect(() => {
    if (!activeRun || activeRun.status !== 'running') return;
    const timer = setInterval(() => {
      apiRequest<{ run: SyncRunDto }>(`/api/admin/sync-runs/${activeRun.id}`)
        .then((res) => {
          setActiveRun(res.run);
          if (res.run.status !== 'running') {
            void loadAll();
          }
        })
        .catch(() => undefined);
    }, 2000);
    return () => clearInterval(timer);
  }, [activeRun, loadAll]);

  const handleAddSource = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/admin/sources', {
        method: 'POST',
        body: JSON.stringify({ name, driveFolderId }),
      });
      setName('');
      setDriveFolderId('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add source');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSync = async (sourceId: string) => {
    setError(null);
    try {
      const res = await apiRequest<{ runId: string }>(`/api/admin/sources/${sourceId}/sync`, {
        method: 'POST',
      });
      const runRes = await apiRequest<{ run: SyncRunDto }>(`/api/admin/sync-runs/${res.runId}`);
      setActiveRun(runRes.run);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start sync');
    }
  };

  const handleDelete = async (sourceId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/admin/sources/${sourceId}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete source');
    }
  };

  const toggleWebinarStatus = async (w: WebinarListItemDto) => {
    const nextStatus = w.status === 'published' ? 'unpublished' : 'published';
    try {
      await apiRequest(`/api/admin/webinars/${w.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update webinar');
    }
  };

  const handleRegenerate = async (webinarId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/admin/webinars/${webinarId}/regenerate`, {
        method: 'POST',
        body: JSON.stringify({ what: 'both' }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate webinar');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Google Drive Sources</h1>
        <p className="mt-1 text-sm text-slate-600">
          Connect shared Drive folders and ingest Google Docs / PDFs into the Library.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleAddSource}
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3"
      >
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Source name (e.g. Ops Webinars)"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          type="text"
          required
          value={driveFolderId}
          onChange={(e) => setDriveFolderId(e.target.value)}
          placeholder="Google Drive Folder ID"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {submitting ? 'Verifying folder...' : 'Connect Drive Folder'}
        </button>
      </form>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Loading Drive sources...
        </div>
      ) : sources.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No Drive sources connected yet.
        </div>
      ) : (
        <div className="space-y-3">
          {sources.map((s) => (
            <div
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900">{s.name}</span>
                  {s.lastSyncStatus && <StatusBadge status={s.lastSyncStatus} />}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Folder ID: <code>{s.driveFolderId}</code>
                  {s.lastSyncedAt && ` • Last synced ${new Date(s.lastSyncedAt).toLocaleString()}`}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSync(s.id)}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  Sync now
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(s.id)}
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {(activeRun || runs.length > 0) && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Sync Runs &amp; Pipeline Log</h2>
          <div className="mt-3 space-y-3">
            {(activeRun ? [activeRun, ...runs.filter((r) => r.id !== activeRun.id)] : runs)
              .slice(0, 5)
              .map((run) => (
                <div key={run.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={run.status} />
                      <span className="font-medium text-slate-800">
                        {run.trigger} sync — found {run.counts.found}, processed {run.counts.processed},
                        skipped {run.counts.skipped}, failed {run.counts.failed}
                      </span>
                    </div>
                    <span className="text-slate-500">
                      {new Date(run.startedAt).toLocaleString()}
                    </span>
                  </div>

                  {run.steps.length > 0 && (
                    <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                      {run.steps.map((st, idx) => (
                        <li key={idx} className="flex items-center justify-between text-slate-600">
                          <span>
                            {st.fileName} — <strong>{st.step}</strong> ({st.status})
                            {st.error ? `: ${st.error}` : ''}
                          </span>
                          <span>{st.ms}ms</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
          </div>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Ingested Webinars</h2>
        {webinars.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No webinars ingested yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {webinars.map((w) => (
              <div
                key={w.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900">{w.title}</span>
                    <StatusBadge status={w.status} />
                    {!w.hasQuiz && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                        No quiz
                      </span>
                    )}
                  </div>
                  {w.error && <p className="mt-1 text-xs text-red-600">{w.error}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleWebinarStatus(w)}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {w.status === 'published' ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRegenerate(w.id)}
                    className="rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                  >
                    Regenerate
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
