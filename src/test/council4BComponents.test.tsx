import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MarginOverview } from '@/components/margin/MarginOverview';
import { MarginPeriodSummary } from '@/components/margin/MarginPeriodSummary';
import { TranscriptHeader } from '@/components/rari/TranscriptHeader';
import { MetaLine } from '@/components/dashboard/MetaLine';
import { marginSummary } from '@/lib/marginSummary';

// Council round 3, area B, rendered: Margin's phone summary, its failed-load state, Rari's empty transcript,
// and the separator line.

const margin = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('@/components/margin/useMarginData', async () => {
  const rules = await vi.importActual<typeof import('@/lib/marginSummary')>('@/lib/marginSummary');
  return { ...rules, useMarginData: () => margin.current };
});
vi.mock('@/components/rari/RariSearchDialog', () => ({ RariSearchDialog: () => null }));
vi.mock('@/components/rari/EmailSummaryButton', () => ({ EmailSummaryButton: () => null }));

const empty = marginSummary({ bookings: [], payments: [], expenses: [], payouts: [], pendingPayouts: [] });
const busy = marginSummary({
  bookings: [{ id: 'b1', vehicle_id: 'v1', total_value: 1000, platform_fee_amount: 0, status: 'completed' }],
  payments: [{ id: 'p1', booking_id: 'b1', amount: 600, payment_type: 'rental', payment_status: 'completed' }],
  expenses: [],
  payouts: [],
  pendingPayouts: [],
} as unknown as Parameters<typeof marginSummary>[0]);

describe('Margin summary on a phone', () => {
  it('an empty period shows the headline and one line, not six zero figures', () => {
    render(<MarginOverview loading={false} summary={empty} empty />);
    expect(screen.getByText('No activity')).toBeInTheDocument();
    expect(screen.getByText(/^No bookings, payments or expenses in this period/)).toBeInTheDocument();
    expect(screen.queryByLabelText('What the net is made of')).not.toBeInTheDocument();
  });

  it('puts the six figures behind one disclosure below lg, always shown from lg', () => {
    render(<MarginOverview loading={false} summary={busy} />);
    const toggle = screen.getByRole('button', { name: 'What the net is made of' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle.className).toContain('lg:hidden');
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(panel?.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(panel?.className).toContain('lg:block');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide what the net is made of' })).toHaveAttribute('aria-expanded', 'true');
    expect(panel?.className).not.toMatch(/(^|\s)hidden(\s|$)/);
  });

  it('a failed load is an error with Retry, never "$0.00 · No activity"', () => {
    const reload = vi.fn();
    margin.current = {
      loading: false,
      error: 'The network request failed.',
      reload,
      bookings: [],
      payments: [],
      expenses: [],
      payouts: [],
      pendingPayouts: [],
    };
    render(<MarginPeriodSummary />);
    expect(screen.getByRole('alert')).toHaveTextContent('The network request failed.');
    expect(screen.queryByText('No activity')).not.toBeInTheDocument();
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('Rari transcript header', () => {
  const props = { isConnected: false, onExportTXT: () => undefined, onExportJSON: () => undefined, onExportPDF: () => undefined };

  it('offers Search only once there is a message', () => {
    const { rerender } = render(<TranscriptHeader messageCount={0} {...props} />);
    expect(screen.queryByRole('button', { name: 'Search the transcript' })).not.toBeInTheDocument();
    rerender(<TranscriptHeader messageCount={2} {...props} />);
    expect(screen.getByRole('button', { name: 'Search the transcript' })).toBeInTheDocument();
  });
});

describe('separator dots', () => {
  it('keeps each dot with the fact after it and skips empty facts', () => {
    const { container } = render(<MetaLine parts={['EXQ-1', '', null, 'Other', 'May 30, 2026']} />);
    expect(container.textContent).toBe('EXQ-1 · Other · May 30, 2026');
    const spans = container.querySelectorAll('span.whitespace-nowrap');
    expect([...spans].map((s) => s.textContent)).toEqual(['· Other', '· May 30, 2026']);
  });
});
