// Round 13, area Y: Rari's conversation search.
// R12-5 — the typed text is matched literally, so "(", "[", a trailing "\" or "a+b" highlight instead of crashing.
// R12-9 — result rows do nothing, so they do not look clickable; the header button says what it searches.
// R12-12 — the dialog title is sentence case.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const results = vi.hoisted(() => ({
  list: [] as {
    message_id: string;
    conversation_id: string;
    content: string;
    role: 'user' | 'assistant';
    timestamp: string;
    conversation_started_at: string;
  }[],
}));

vi.mock('@/hooks/useRariSearch', () => ({
  useRariSearch: () => ({
    searchMessages: () => {},
    clearSearch: () => {},
    isSearching: false,
    searchResults: results.list,
  }),
}));

import { RariSearchDialog } from '@/components/rari/RariSearchDialog';
import { TranscriptHeader } from '@/components/rari/TranscriptHeader';

const row = (content: string) => ({
  message_id: `m-${content}`,
  conversation_id: 'c-1',
  content,
  role: 'assistant' as const,
  timestamp: '2026-11-30T15:00:00Z',
  conversation_started_at: '2026-11-30T14:00:00Z',
});

const typeQuery = (q: string) => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Search messages' }), { target: { value: q } });
};

describe('council 13 Y — Rari search', () => {
  it.each([
    ['(', 'Rental (two days) booked'],
    ['[', 'Fleet [north] lot'],
    ['\\', 'Path a\\b noted'],
    ['a+b', 'Plan a+b chosen'],
    ['$5,028', 'Net was $5,028 this month'],
  ])('a query of %s renders and highlights the literal text', (q, content) => {
    results.list = [row(content)];
    render(<RariSearchDialog open onOpenChange={() => {}} />);
    typeQuery(q);
    const marks = document.querySelectorAll('mark');
    expect(marks.length).toBe(1);
    expect(marks[0].textContent).toBe(q);
  });

  it('"1.5" does not mark "125"', () => {
    results.list = [row('Rate 125 then 1.5 days')];
    render(<RariSearchDialog open onOpenChange={() => {}} />);
    typeQuery('1.5');
    const marks = [...document.querySelectorAll('mark')].map((m) => m.textContent);
    expect(marks).toEqual(['1.5']);
  });

  it('result rows do not look clickable (no pointer, no hover fill)', () => {
    results.list = [row('Booked the coupe')];
    render(<RariSearchDialog open onOpenChange={() => {}} />);
    typeQuery('coupe');
    const mark = document.querySelector('mark');
    const card = mark?.closest('.rounded-lg');
    expect(card).toBeTruthy();
    expect(card?.className).not.toMatch(/cursor-pointer/);
    expect(card?.className).not.toMatch(/hover:/);
  });

  it('the dialog title is sentence case', () => {
    results.list = [];
    render(<RariSearchDialog open onOpenChange={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Search conversations' })).toBeInTheDocument();
  });

  it('the header button names the scope it searches', () => {
    render(
      <TranscriptHeader
        messageCount={2}
        isConnected={false}
        onExportTXT={() => {}}
        onExportJSON={() => {}}
        onExportPDF={() => {}}
        onClear={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Search conversations' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Search the transcript' })).not.toBeInTheDocument();
  });
});
