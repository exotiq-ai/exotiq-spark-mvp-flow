import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PricingEngineCard } from '@/components/motoriq/PricingEngineCard';
import { EventImpactOverview } from '@/components/dashboard/EventImpactOverview';
import { VaultEnhanced } from '@/components/dashboard/VaultEnhanced';
import { DamageClaimsSection } from '@/components/dashboard/DamageClaimsSection';
import { TranscriptHeader } from '@/components/rari/TranscriptHeader';
import type { MotorIQState } from '@/hooks/useMotorIQ';
import type { ImpactEvent } from '@/lib/eventImpact';
import { formatDay } from '@/lib/statusLabels';

// Council round 2, area B, rendered: Dynamic Pricing groups event quotes under their event; Demand Forecast
// uses the house disclosure and plain figures; Vault says how many documents there are, "No expiry" and
// sentence-case statuses; the claim's vehicle link and the transcript's icon buttons are 40 px on touch widths.

const fleet = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('@/hooks/useLocationFilteredFleet', () => ({ useLocationFilteredFleet: () => fleet.current }));
vi.mock('@/hooks/useRealtimeTable', () => ({ useRealtimeTable: () => undefined }));
vi.mock('@/contexts/FleetContext', () => ({
  useFleet: () => ({ refreshMaintenance: () => undefined, refreshDamageClaims: () => undefined }),
}));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: { id: 'team-1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock('@/hooks/useRateOverrideActions', () => ({
  useRateOverrideActions: () => ({ apply: async () => undefined, revoke: async () => undefined }),
}));

// Not under test: the other Vault tabs, the dialogs and the shared thumbnail.
vi.mock('@/components/dashboard/PaymentsSection', () => ({ PaymentsSection: () => null }));
vi.mock('@/components/dashboard/VerificationSection', () => ({ VerificationSection: () => null }));
vi.mock('@/components/charts/ComplianceStackedBar', () => ({ ComplianceStackedBar: () => null }));
vi.mock('@/components/dashboard/AwaitingSignatureBanner', () => ({ AwaitingSignatureBanner: () => null }));
vi.mock('@/components/common/AskRariQuickAction', () => ({ AskRariQuickAction: () => null }));
vi.mock('@/components/common/DocumentPreviewDialog', () => ({ DocumentPreviewDialog: () => null }));
vi.mock('@/components/dialogs/DocumentUploadDialog', () => ({ DocumentUploadDialog: () => null }));
vi.mock('@/components/signing/TenantDocumentSigner', () => ({ TenantDocumentSigner: () => null }));
vi.mock('@/components/dialogs/DamageReportDialog', () => ({ DamageReportDialog: () => null }));
vi.mock('@/components/dialogs/VehicleDetailsDialog', () => ({ VehicleDetailsDialog: () => null }));
vi.mock('@/components/common/VehicleThumbnail', () => ({ VehicleThumbnail: () => null }));
vi.mock('@/components/comments/EntityCommentThread', () => ({ EntityCommentThread: () => null }));
vi.mock('@/components/rari/RariSearchDialog', () => ({ RariSearchDialog: () => null }));
vi.mock('@/components/rari/EmailSummaryButton', () => ({ EmailSummaryButton: () => null }));

describe('MotorIQ → Dynamic Pricing: event quotes', () => {
  const quote = { from: '2026-12-02', to: '2026-12-08', premiumPct: 18, rate: 1416, names: ['Art Week'], confirmed: 1, provenance: { source: 'events', n: 1, asOf: '2026-12-02' } };
  const car = (id: string, name: string, action: 'hold' | 'raise' = 'hold') => ({
    vehicle: { id, name, segment: 'exotic', forward7: { share: 0 }, trailing30: { share: 0.4 } },
    rec: {
      vehicleId: id,
      name,
      action,
      currentRate: 1200,
      recommendedRate: action === 'hold' ? 1200 : 1320,
      changePct: action === 'hold' ? 0 : 0.1,
      confidence: 'low',
      drivers: [],
      holdReasons: [],
      eventRates: [quote],
      estimate: null,
      speakable: '',
    },
  });
  const state = (cars: ReturnType<typeof car>[]) =>
    ({
      snapshot: {
        summary: 'Three cars across all locations.',
        facts: { vehicles: cars.map((c) => c.vehicle) },
        recommendations: cars.map((c) => c.rec),
      },
      activeRateOverrides: [],
    }) as unknown as MotorIQState;
  const noop = () => undefined;

  it('prints the event and its dates once, with one line per car under it', () => {
    const cars = [car('a', 'Audi R8'), car('b', 'BMW M4'), car('c', 'Ford GT')];
    render(
      <MemoryRouter>
        <PricingEngineCard state={state(cars)} canApply onApplyRates={noop} onEditRate={noop} />
      </MemoryRouter>,
    );

    // No rate changes, so the view opens on "Event quotes".
    expect(screen.getByRole('button', { name: /^Event quotes/ })).toHaveAttribute('aria-pressed', 'true');
    const group = screen.getByRole('region', { name: /^Art Week, / });
    expect(within(group).getByRole('heading', { name: 'Art Week' })).toBeInTheDocument();
    expect(within(group).getByText(/3 cars/).closest('p')).toHaveTextContent(/\+18% · 3 cars/);
    expect(within(group).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getAllByText(/Art Week/)).toHaveLength(1);

    const apply = within(group).getByRole('button', { name: 'Apply the quote on Audi R8' });
    // Compact sizes start at lg, not sm.
    expect(apply.className).toContain('h-10');
    expect(apply.className).toContain('lg:h-8');
    expect(apply.className).not.toMatch(/\bsm:h-8\b/);
    expect(within(group).getByRole('button', { name: 'Copy the quote for Audi R8' })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: 'Edit the rate of Audi R8' })).toBeInTheDocument();
  });

  it('keeps the full card for a car whose base rate should also move', () => {
    const cars = [car('a', 'Audi R8', 'raise'), car('b', 'BMW M4')];
    render(
      <MemoryRouter>
        <PricingEngineCard state={state(cars)} canApply onApplyRates={noop} onEditRate={noop} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Event quotes/ }));
    expect(screen.getByRole('button', { name: /^Apply \$1,320/ })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /^Art Week, / })).getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('MotorIQ → Demand Forecast', () => {
  const days = Array.from({ length: 15 }, (_, i) => ({ date: `2026-12-${String(i + 2).padStart(2, '0')}`, demand: 50 }));
  const event: ImpactEvent = {
    id: 'e1',
    name: 'Art Week',
    date: '2026-12-02',
    endDate: '2026-12-08',
    category: 'festival',
    attendance: 76000,
    impactScore: 80,
    tier: 'major',
    evidence: 'curated',
    segmentImpact: { exotic: 1.35, sports: 1.35, luxury: 1.35, suv: 1.35 },
  };
  const facts = { yoyChange: null, momChange: null, avgBookingDuration: '3 days' };

  it('gives the four segment figures inline, with no meter bars and no hero attendance figure', () => {
    // Round 5: the four figures are drawn only when they differ (see council5B tests for the equal case).
    const mixed = { ...event, segmentImpact: { exotic: 1.35, sports: 1.2, luxury: 1.1, suv: 1.05 } };
    const { container } = render(
      <EventImpactOverview events={[mixed]} segmentMultipliers={null} days={days} loading={false} facts={facts} />,
    );
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual(
      expect.arrayContaining(['Exotics', 'Sports cars', 'Luxury', 'SUVs']),
    );
    expect(container.querySelector('.h-1\\.5.overflow-hidden.rounded-full')).toBeNull();
    expect(screen.getByText(/people expected across/)).toHaveTextContent('About 76K people expected across 1 event (estimate).');
    expect(container.querySelector('.text-2xl, .text-\\[1\\.75rem\\]')).toBeNull();
  });

  it('uses the house disclosure, not the browser triangle', () => {
    const { container } = render(
      <EventImpactOverview events={[event]} segmentMultipliers={null} days={days} loading={false} facts={facts} />,
    );
    const summaries = Array.from(container.querySelectorAll('summary'));
    expect(summaries.length).toBeGreaterThanOrEqual(2);
    for (const summary of summaries) {
      expect(summary.className).toContain('list-none');
      expect(summary.querySelector('svg')).not.toBeNull();
    }
  });

  it('says "Scroll" only when the day row is wider than its box', () => {
    render(<EventImpactOverview events={[event]} segmentMultipliers={null} days={days} loading={false} facts={facts} />);
    expect(screen.getByText('Pick a day to see what is on')).toBeInTheDocument();
    expect(screen.queryByText('Scroll, then pick a day')).not.toBeInTheDocument();
  });

  it('prints no eyebrow heading over the notable list', () => {
    const notable = { ...event, id: 'e2', name: 'Boat Show', tier: 'notable' as const };
    render(<EventImpactOverview events={[notable]} segmentMultipliers={null} days={days} loading={false} facts={facts} />);
    expect(screen.getByRole('heading', { name: /^Notable events/ })).toBeInTheDocument();
    expect(screen.queryByText(/^Notable · /)).not.toBeInTheDocument();
  });
});

describe('Vault → Documents', () => {
  const doc = (i: number, overrides: Record<string, unknown> = {}) => ({
    id: `d${i}`,
    name: `Signed rental agreement number ${i} for a long booking`,
    type: 'rental_agreement',
    status: 'active',
    created_at: '2026-11-03T12:00:00Z',
    expires_at: null,
    file_url: null,
    ...overrides,
  });
  const renderVault = () =>
    render(
      <MemoryRouter>
        <VaultEnhanced />
      </MemoryRouter>,
    );

  beforeEach(() => {
    fleet.current = {
      documents: Array.from({ length: 25 }, (_, i) => doc(i)),
      vehicles: [],
      uploadDocument: async () => undefined,
      deleteDocument: async () => undefined,
      loading: false,
    };
  });

  it('says how many documents there are and offers the rest', () => {
    renderVault();
    // Round 5: the count sits beside the heading, not inside it.
    const heading = screen.getByRole('heading', { name: 'Documents' });
    expect(heading.parentElement).toHaveTextContent('Documents20 of 25');
    expect(screen.getAllByRole('button', { name: /^View Signed rental agreement/ })).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: /Show 5 more/ }));
    expect(screen.getAllByRole('button', { name: /^View Signed rental agreement/ })).toHaveLength(25);
    expect(screen.getByRole('heading', { name: 'Documents' }).parentElement).toHaveTextContent(/^Documents25$/);
    expect(screen.queryByRole('button', { name: /Show \d+ more/ })).not.toBeInTheDocument();
  });

  it('writes "No expiry", house dates and sentence-case statuses', () => {
    const soon = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    fleet.current = {
      ...fleet.current,
      documents: [
        doc(1),
        // Round 4: the badge follows the date, not the stored status.
        doc(2, { status: 'active', expires_at: soon.toISOString() }),
        doc(3, { signed_at: '2026-11-20T12:00:00Z' }),
      ],
    };
    renderVault();
    expect(screen.getByText('No expiry')).toBeInTheDocument();
    expect(screen.queryByText(/N\/A/)).not.toBeInTheDocument();
    expect(screen.getByText(`Expires ${formatDay(soon)}`)).toBeInTheDocument();
    expect(screen.getByText('Signed Nov 20, 2026')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Expiring')).toBeInTheDocument();
    expect(screen.getByText('Signed')).toBeInTheDocument();
    expect(screen.queryByText('active')).not.toBeInTheDocument();
    // The type is sentence case ("Rental agreement", not "Rental Agreement"), beside the house date.
    // Round 5: the shared InlineList draws the dots (CSS), so no line starts with one when it wraps.
    const metaLines = [...document.querySelectorAll('[data-inline-list]')].filter((el) =>
      /^Rental agreementNov 3, 2026/.test(el.textContent ?? ''),
    );
    expect(metaLines).toHaveLength(3);
  });

  it('gives the name two lines on a phone and puts the status and actions on their own row', () => {
    renderVault();
    // Round 5: a row title, not a heading, in the row-title face.
    const name = screen.getAllByText(/^Signed rental agreement number/)[0];
    expect(name.tagName).toBe('P');
    expect(name.className).toContain('row-title');
    expect(name.className).toContain('line-clamp-2');
    expect(name.className).not.toMatch(/(^| )truncate( |$)/);
    const row = name.closest('li') as HTMLElement;
    expect(row.className).toContain('flex-wrap');
    expect(row.className).toContain('sm:flex-nowrap');
    const view = within(row).getByRole('button', { name: /^View / });
    expect(view.className).toContain('h-10');
    expect(view.className).toContain('lg:h-8');
  });
});

describe('Vault → Claims', () => {
  it('uses sentence-case status and severity labels and a 40 px vehicle link', () => {
    fleet.current = {
      vehicles: [{ id: 'v1', name: '2024 Audi S8' }],
      maintenance: [],
      damageClaims: [
        {
          id: 'c1',
          vehicle_id: 'v1',
          claim_status: 'pending_review',
          severity: 'minor',
          claim_type: 'body_damage',
          description: 'Scratch on the rear bumper',
          estimated_cost: 400,
          actual_cost: null,
          reported_date: '2026-11-28T12:00:00Z',
          insurance_claim_number: null,
          team_id: null,
        },
      ],
    };
    render(<DamageClaimsSection />);
    const badges = screen.getAllByText('Pending review');
    // The rail's filter cell and the claim's badge share one label map. Round 5: the badge is drawn twice, on
    // the severity line below sm and in its own column from sm (one of the two is hidden by CSS). Round 6: the
    // separate chip row is gone, the rail is the filter (opus-B R5-3).
    expect(badges.length).toBe(3);
    expect(screen.getByText('Minor')).toBeInTheDocument();
    expect(screen.queryByText('minor')).not.toBeInTheDocument();
    expect(screen.getByText('Body damage')).toBeInTheDocument();
    const link = screen.getByRole('button', { name: '2024 Audi S8' });
    expect(link.className).toContain('min-h-10');
    expect(link.className).toContain('lg:min-h-0');
    // Round 4: four facts in a fixed order; an empty actual cost says "Not final" so "Reported" keeps its column.
    expect([...document.querySelectorAll('dt')].map((d) => d.textContent).slice(-4)).toEqual(['Type', 'Estimated', 'Actual', 'Reported']);
    expect(screen.getByText('Not final')).toBeInTheDocument();
    expect(screen.getByText('Nov 28, 2026')).toBeInTheDocument();
  });
});

describe('FleetCopilot → Rari transcript header', () => {
  it('names its icon buttons and keeps them 40 px until lg', () => {
    render(
      <TranscriptHeader
        messageCount={3}
        isConnected={false}
        onExportPDF={() => undefined}
        onExportTXT={() => undefined}
        onExportJSON={() => undefined}
        onClear={() => undefined}
      />,
    );
    for (const name of ['Search the transcript', 'Export the transcript', 'Clear the transcript']) {
      const button = screen.getByRole('button', { name });
      expect(button.className).toContain('h-10');
      expect(button.className).toContain('lg:h-9');
    }
  });
});
