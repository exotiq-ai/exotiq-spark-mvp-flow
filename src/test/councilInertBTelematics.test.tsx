import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TelematicsTab } from '@/components/dashboard/pulse/TelematicsTab';

// Council round 1: the sample drivers were gated on DemoContext, whose isDemo is always true, so every team
// saw them. They are gated on the team's own demo flag now.

const team = vi.hoisted(() => ({ current: null as { id: string; is_demo_account?: boolean | null } | null }));
vi.mock('@/contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: team.current }) }));
vi.mock('@/components/charts/DriverPerformanceTrend', () => ({ DriverPerformanceTrend: () => null }));

describe('Pulse → Telematics sample drivers', () => {
  it('a real team is shown nothing', () => {
    team.current = { id: 'team-1', is_demo_account: false };
    const { container } = render(<TelematicsTab />);
    expect(container).toBeEmptyDOMElement();
  });

  it('a demo team sees them, labelled as demo data', () => {
    team.current = { id: 'team-demo', is_demo_account: true };
    render(<TelematicsTab />);
    expect(screen.getByText('Demo Data')).toBeInTheDocument();
    expect(screen.getByText('Sample telematics data')).toBeInTheDocument();
  });
});
