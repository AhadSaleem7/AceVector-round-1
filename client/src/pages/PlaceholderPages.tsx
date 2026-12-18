export function SectionPlaceholder({
  title,
  description,
  sliceNote,
}: {
  title: string;
  description: string;
  sliceNote: string;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">{description}</p>
      <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-500">
        {sliceNote}
      </div>
    </section>
  );
}
