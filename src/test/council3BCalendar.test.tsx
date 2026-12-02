import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { format, startOfMonth, addDays } from 'date-fns';
import { PricingCalendar } from '@/components/dashboard/PricingCalendar';

// Council round 2 (MotorIQ → Calendar): on a phone the orange event count sat on the date's second digit
// ("21" read as "2 1"), and orange marked nearly every day twice (a stripe and a count). One quiet mark per
// event day now: the stripe. The count is neutral and is not drawn below sm.

const eventDay = addDays(startOfMonth(new Date()), 9);
const eventKey = format(eventDay, 'yyyy-MM-dd');

vi.mock('@/hooks/useLocationFilteredFleet', () => ({
  useLocationFilteredFleet: () => ({
    vehicles: [{ id: 'v1', make: 'Audi', model: 'S8', name: 'Audi S8', location: 'Miami, FL', daily_rate: 800 }],
    bookings: [],
    maintenance: [],
    damageClaims: [],
  }),
}));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/useTenantTimeZone', () => ({ useTenantTimeZone: () => 'America/New_York' }));
vi.mock('@/hooks/useRateOverrides', () => ({ useRateOverrides: () => ({ active: [] }) }));
vi.mock('@/components/common/VehicleThumbnail', () => ({ VehicleThumbnail: () => null }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: {
      invoke: async () => ({
        data: {
          events: [
            { id: 'e1', name: 'Art Week', date: eventKey, category: 'festivals', attendance: 76000, impactScore: 80, tier: 'major', evidence: 'curated' },
            { id: 'e2', name: 'Boat Show', date: eventKey, category: 'expos', attendance: 20000, impactScore: 60, tier: 'notable', evidence: 'verified' },
          ],
        },
        error: null,
      }),
    },
  },
}));

describe('MotorIQ → Calendar day cells', () => {
  it('marks an event day once in orange, with a neutral count that is hidden below sm', async () => {
    render(<PricingCalendar />);
    const cell = await screen.findByRole('button', { name: new RegExp(`^${format(eventDay, 'EEEE, MMMM d')}, 2 events`) });

    const orange = Array.from(cell.querySelectorAll('[class*="bg-accent"]'));
    expect(orange).toHaveLength(1);
    expect(orange[0].className).toContain('bottom-0');
    expect(orange[0].className).toContain('h-1');

    const count = Array.from(cell.querySelectorAll('span')).find((el) => el.textContent === '2' && el.className.includes('absolute'));
    expect(count).toBeDefined();
    expect(count?.className).toContain('hidden');
    expect(count?.className).toContain('sm:block');
    expect(count?.className).toContain('bg-muted');
    expect(count?.className).not.toContain('bg-accent');
  });

  it('names every day, so a cell with no visible marks still says what it holds', async () => {
    render(<PricingCalendar />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /, 2 events/ })).toHaveLength(1));
    const plainDay = addDays(startOfMonth(new Date()), 3);
    expect(screen.getByRole('button', { name: format(plainDay, 'EEEE, MMMM d') })).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps orange off the list of this month\'s events', async () => {
    render(<PricingCalendar />);
    const chips = await screen.findByLabelText('Events this month');
    expect(chips.querySelector('[class*="bg-accent"]')).toBeNull();
  });
});
