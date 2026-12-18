const BADGE_CLASSES: Record<string, string> = {
  published: 'bg-emerald-100 text-emerald-800',
  completed: 'bg-emerald-100 text-emerald-800',
  passed: 'bg-emerald-100 text-emerald-800',
  inProgress: 'bg-blue-100 text-blue-800',
  attempted: 'bg-blue-100 text-blue-800',
  running: 'bg-blue-100 text-blue-800',
  processing: 'bg-blue-100 text-blue-800',
  partial: 'bg-amber-100 text-amber-800',
  notStarted: 'bg-slate-100 text-slate-700',
  not_started: 'bg-slate-100 text-slate-700',
  unenrolled: 'bg-slate-100 text-slate-600',
  unpublished: 'bg-slate-100 text-slate-600',
  atRisk: 'bg-red-100 text-red-800',
  failed: 'bg-red-100 text-red-800',
};

export function StatusBadge({ status }: { status: string }) {
  const cls = BADGE_CLASSES[status] ?? 'bg-slate-100 text-slate-700';
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {status}
    </span>
  );
}
