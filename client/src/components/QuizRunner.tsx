import { useState } from 'react';
import type { PublicQuizQuestionDto, QuizAttemptResultDto } from '@acevector/shared';

export function QuizRunner({
  title,
  questions,
  onSubmit,
  onClose,
}: {
  title: string;
  questions: PublicQuizQuestionDto[];
  onSubmit: (answers: Array<{ questionId: string; selectedIndex: number }>) => Promise<QuizAttemptResultDto>;
  onClose?: () => void;
}) {
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QuizAttemptResultDto | null>(null);

  const allAnswered =
    questions.length > 0 && questions.every((q) => selected[q.id] !== undefined);

  const handleSubmit = async () => {
    if (!allAnswered) return;
    setError(null);
    setSubmitting(true);
    try {
      const payload = questions.map((q) => ({
        questionId: q.id,
        selectedIndex: selected[q.id]!,
      }));
      const graded = await onSubmit(payload);
      setResult(graded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit quiz');
    } finally {
      setSubmitting(false);
    }
  };

  const resultMap = new Map(result?.results.map((r) => [r.questionId, r]) ?? []);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Quiz: {title}</h2>
          <p className="text-xs text-slate-500">
            Answer all {questions.length} questions. Passing mark: 60%.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Back
          </button>
        )}
      </div>

      {result && (
        <div
          className={`mt-4 rounded-lg border p-4 ${
            result.passed
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="text-base font-semibold">
            Score: {result.scorePct}% — {result.passed ? 'Passed' : 'Not passed yet'}
          </div>
          <p className="mt-1 text-xs">
            Review explanations below. You can retake the quiz anytime to improve your score.
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <div className="mt-6 space-y-6">
        {questions.map((q, qIdx) => {
          const feedback = resultMap.get(q.id);
          return (
            <fieldset key={q.id} className="rounded-lg border border-slate-200 p-4">
              <legend className="px-1 text-sm font-medium text-slate-900">
                {qIdx + 1}. {q.question}
              </legend>
              <div className="mt-1 text-xs text-slate-500">Topic: {q.topic}</div>

              <div className="mt-3 space-y-2">
                {q.options.map((opt, optIdx) => {
                  const checked = selected[q.id] === optIdx;
                  const isCorrectOption = feedback?.correctIndex === optIdx;
                  const isWrongSelection =
                    feedback && checked && !feedback.correct;

                  return (
                    <label
                      key={optIdx}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm ${
                        feedback
                          ? isCorrectOption
                            ? 'border-emerald-300 bg-emerald-50'
                            : isWrongSelection
                              ? 'border-red-300 bg-red-50'
                              : 'border-slate-200 bg-white'
                          : checked
                            ? 'border-indigo-500 bg-indigo-50'
                            : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`q-${q.id}`}
                        checked={checked}
                        disabled={Boolean(result)}
                        onChange={() =>
                          setSelected((prev) => ({ ...prev, [q.id]: optIdx }))
                        }
                      />
                      <span>{opt}</span>
                    </label>
                  );
                })}
              </div>

              {feedback && (
                <div
                  className={`mt-3 rounded-md px-3 py-2 text-xs ${
                    feedback.correct
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-red-50 text-red-800'
                  }`}
                >
                  <strong>{feedback.correct ? 'Correct: ' : 'Incorrect: '}</strong>
                  {feedback.explanation}
                </div>
              )}
            </fieldset>
          );
        })}
      </div>

      {!result ? (
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            disabled={!allAnswered || submitting}
            onClick={handleSubmit}
            className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Grading...' : 'Submit Quiz'}
          </button>
        </div>
      ) : (
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              setSelected({});
              setResult(null);
            }}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Retake Quiz
          </button>
        </div>
      )}
    </div>
  );
}
