import { useState, type FormEvent } from 'react';
import Markdown from 'react-markdown';
import { Link } from 'react-router-dom';
import type { ChatCitationDto, ChatResponseDto, ChatToolCallTraceDto } from '@acevector/shared';
import { apiRequest } from '../../api/client';

interface MessageItem {
  role: 'user' | 'assistant';
  content: string;
  citations?: ChatCitationDto[];
  toolCalls?: ChatToolCallTraceDto[];
}

const SUGGESTIONS = [
  'How long is the return window?',
  'What should I study next?',
  'How many images does a product listing need?',
];

export function AskPage() {
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendQuestion = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const res = await apiRequest<ChatResponseDto>('/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message: trimmed, history }),
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.answer,
          citations: res.citations,
          toolCalls: res.toolCalls,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to get an answer');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Ask Learning Assistant</h1>
        <p className="mt-1 text-sm text-slate-600">
          Answers are grounded in published training webinars and your course progress.
        </p>
      </div>

      {messages.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6">
          <div className="text-sm font-medium text-slate-700">Try asking:</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void sendQuestion(s)}
                className="rounded-full border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`rounded-xl border p-4 ${
              msg.role === 'user'
                ? 'ml-8 border-indigo-200 bg-indigo-50'
                : 'mr-4 border-slate-200 bg-white shadow-sm'
            }`}
          >
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {msg.role === 'user' ? 'You' : 'Assistant'}
            </div>
            <div className="prose prose-sm mt-1 max-w-none text-slate-800">
              <Markdown>{msg.content}</Markdown>
            </div>

            {msg.citations && msg.citations.length > 0 && (
              <div className="mt-3 border-t border-slate-100 pt-2">
                <div className="text-xs font-medium text-slate-500">Sources:</div>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {msg.citations.map((c) => (
                    <Link
                      key={c.chunkId}
                      to={`/library/${c.webinarId}`}
                      title={c.snippet}
                      className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                    >
                      {c.title}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {msg.toolCalls && msg.toolCalls.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-slate-400">
                {msg.toolCalls.map((tc, tIdx) => (
                  <span key={tIdx} className="rounded bg-slate-100 px-2 py-0.5">
                    {tc.name} ({tc.ms}ms)
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="mr-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
            Searching training library &amp; thinking...
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about training webinars or what to study next..."
          aria-label="Ask question"
          maxLength={1000}
          className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          Ask
        </button>
      </form>
    </div>
  );
}
