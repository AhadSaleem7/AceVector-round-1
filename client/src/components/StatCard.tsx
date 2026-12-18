export function StatCard({
  label,
  value,
  subtext,
}: {
  label: string;
  value: string | number | null | undefined;
  subtext?: string;
}) {
  const displayValue =
    value === null || value === undefined || value === '' ? '—' : String(value);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-slate-900">{displayValue}</div>
      {subtext && <div className="mt-1 text-xs text-slate-500">{subtext}</div>}
    </div>
  );
}
