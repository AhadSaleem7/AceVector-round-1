import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { PublicQuizQuestionDto, WebinarListItemDto } from '@acevector/shared';
import { CourseEditor } from '../src/components/CourseEditor';
import { DataTable } from '../src/components/DataTable';
import { LanguageToggle } from '../src/components/LanguageToggle';
import { QuizRunner } from '../src/components/QuizRunner';
import { StatCard } from '../src/components/StatCard';

describe('LMS UI Components (F4, F7, F9, F12)', () => {
  it('F4: LanguageToggle switches between English and Hinglish', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [lang, setLang] = useState<'en' | 'hi'>('en');
      return (
        <div>
          <LanguageToggle lang={lang} onChange={setLang} />
          <div>{lang === 'en' ? 'English text' : 'Hinglish text'}</div>
        </div>
      );
    }

    render(<Harness />);
    expect(screen.getByText('English text')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hinglish' }));
    expect(screen.getByText('Hinglish text')).toBeInTheDocument();
  });

  it('F7: CourseEditor reorders items and disables no-quiz webinars', async () => {
    const user = userEvent.setup();
    const webinars: WebinarListItemDto[] = [
      {
        id: 'w1',
        sourceId: 's1',
        title: 'Returns 101',
        summary: { en: 'en', hi: 'hi' },
        tags: ['returns'],
        readMinutes: 3,
        hasQuiz: true,
        status: 'published',
        driveUrl: 'https://drive.google.com/1',
      },
      {
        id: 'w2',
        sourceId: 's1',
        title: 'Courier Rules',
        summary: { en: 'en', hi: 'hi' },
        tags: ['courier'],
        readMinutes: 3,
        hasQuiz: true,
        status: 'published',
        driveUrl: 'https://drive.google.com/2',
      },
      {
        id: 'w3',
        sourceId: 's1',
        title: 'Broken Quiz Doc',
        summary: { en: 'en', hi: 'hi' },
        tags: ['ops'],
        readMinutes: 2,
        hasQuiz: false,
        status: 'published',
        driveUrl: 'https://drive.google.com/3',
      },
    ];

    const onSave = vi.fn();
    function EditorHarness() {
      const [selected, setSelected] = useState(['w1', 'w2']);
      return (
        <CourseEditor
          allWebinars={webinars}
          selectedIds={selected}
          onChange={setSelected}
          onSave={onSave}
        />
      );
    }

    render(<EditorHarness />);
    expect(screen.getByText('No quiz')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Move Courier Rules up' }));
    const listItems = screen.getAllByRole('listitem');
    expect(listItems[0]?.textContent).toContain('1. Courier Rules');
    expect(listItems[1]?.textContent).toContain('2. Returns 101');
  });

  it('F9: QuizRunner blocks submit until all questions answered and displays explanations', async () => {
    const user = userEvent.setup();
    const questions: PublicQuizQuestionDto[] = [
      { id: 'q1', question: 'Return window?', options: ['3 days', '7 days', '14 days', '30 days'], topic: 'returns' },
      { id: 'q2', question: 'Min images?', options: ['1', '2', '3', '5'], topic: 'catalogue' },
    ];

    const onSubmit = vi.fn(async () => ({
      attemptId: 'a1',
      scorePct: 100,
      passed: true,
      results: [
        { questionId: 'q1', correct: true, correctIndex: 1, explanation: 'Standard window is 7 days.' },
        { questionId: 'q2', correct: true, correctIndex: 2, explanation: 'Needs at least 3 images.' },
      ],
    }));

    render(<QuizRunner title="Ops Quiz" questions={questions} onSubmit={onSubmit} />);

    const submitBtn = screen.getByRole('button', { name: 'Submit Quiz' });
    expect(submitBtn).toBeDisabled();

    await user.click(screen.getByLabelText('7 days'));
    expect(submitBtn).toBeDisabled();

    await user.click(screen.getByLabelText('3'));
    expect(submitBtn).toBeEnabled();

    await user.click(submitBtn);
    expect(await screen.findByText(/Score: 100%/)).toBeInTheDocument();
    expect(screen.getByText(/Standard window is 7 days/)).toBeInTheDocument();
  });

  it('F12: StatCard and DataTable render empty states cleanly', () => {
    render(
      <div>
        <StatCard label="Avg Score" value={null} />
        <DataTable
          columns={[{ key: 'name', header: 'Name', render: (r: { name: string }) => r.name }]}
          rows={[]}
          rowKey={(r) => r.name}
          emptyMessage="Nothing here yet."
        />
      </div>,
    );

    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('Nothing here yet.')).toBeInTheDocument();
  });
});
