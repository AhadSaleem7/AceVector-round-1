export function LanguageToggle({
  lang,
  onChange,
}: {
  lang: 'en' | 'hi';
  onChange: (next: 'en' | 'hi') => void;
}) {
  return (
    <div
      role="group"
      aria-label="Language selector"
      className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
    >
      <button
        type="button"
        onClick={() => onChange('en')}
        aria-pressed={lang === 'en'}
        className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
          lang === 'en'
            ? 'bg-white text-slate-900 shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        English
      </button>
      <button
        type="button"
        onClick={() => onChange('hi')}
        aria-pressed={lang === 'hi'}
        className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
          lang === 'hi'
            ? 'bg-white text-slate-900 shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Hinglish
      </button>
    </div>
  );
}
