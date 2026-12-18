import type { WebinarListItemDto } from '@acevector/shared';

export function CourseEditor({
  allWebinars,
  selectedIds,
  onChange,
  onSave,
  saving = false,
}: {
  allWebinars: WebinarListItemDto[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  onSave: () => void;
  saving?: boolean;
}) {
  const byId = new Map(allWebinars.map((w) => [w.id, w]));
  const selectedSet = new Set(selectedIds);
  const available = allWebinars.filter((w) => !selectedSet.has(w.id));

  const move = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= selectedIds.length) return;
    const copy = [...selectedIds];
    const tmp = copy[idx]!;
    copy[idx] = copy[target]!;
    copy[target] = tmp;
    onChange(copy);
  };

  const addWebinar = (id: string) => {
    onChange([...selectedIds, id]);
  };

  const removeWebinar = (id: string) => {
    onChange(selectedIds.filter((item) => item !== id));
  };

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-medium text-slate-900">
            Selected Webinars ({selectedIds.length})
          </h4>
          <button
            type="button"
            disabled={saving}
            onClick={onSave}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Webinar Order'}
          </button>
        </div>

        {selectedIds.length === 0 ? (
          <p className="mt-2 rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500">
            No webinars in this course yet. Add quiz-ready webinars below.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {selectedIds.map((id, idx) => {
              const w = byId.get(id);
              return (
                <li
                  key={id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                >
                  <span className="font-medium text-slate-800">
                    {idx + 1}. {w?.title ?? id}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Move ${w?.title ?? id} up`}
                      disabled={idx === 0}
                      onClick={() => move(idx, -1)}
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs disabled:opacity-40"
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${w?.title ?? id} down`}
                      disabled={idx === selectedIds.length - 1}
                      onClick={() => move(idx, 1)}
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs disabled:opacity-40"
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      onClick={() => removeWebinar(id)}
                      className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-xs text-red-700"
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <h4 className="text-sm font-medium text-slate-900">Library Webinars</h4>
        {available.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">All available webinars are already added.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {available.map((w) => {
              const disabled = !w.hasQuiz || w.status !== 'published';
              return (
                <li
                  key={w.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <div>
                    <span className="text-slate-800">{w.title}</span>
                    {!w.hasQuiz && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">
                        No quiz
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => addWebinar(w.id)}
                    className="rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    Add
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
