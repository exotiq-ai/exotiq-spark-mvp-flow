import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import {
  SettingsBlock,
  SettingsRow,
  SettingsSection,
} from '@/components/dashboard/settings/SettingsSection';
import { SettingSwitchRow } from '@/components/dashboard/settings/SettingSwitchRow';

// Look brief, area C: every Settings section is drawn with one pattern — a title (always an h2, one size),
// an optional one-line description, then divided rows inside one surface.
describe('SettingsSection', () => {
  it('gives every section the same heading: an h2, with its description under it', () => {
    render(
      <SettingsSection title="Email notifications" description="When we email you">
        <SettingsBlock>body</SettingsBlock>
      </SettingsSection>,
    );
    const heading = screen.getByRole('heading', { level: 2, name: 'Email notifications' });
    expect(heading.className).toContain('text-base');
    expect(screen.getByText('When we email you')).toBeInTheDocument();
    expect(screen.getByText('body')).toBeInTheDocument();
  });

  it('is not a named landmark, so a section title never answers to the name of a field inside it', () => {
    render(
      <SettingsSection title="Business name">
        <SettingsRow label="Business name" htmlFor="business-name">
          <input id="business-name" defaultValue="Example Rentals" />
        </SettingsRow>
      </SettingsSection>,
    );
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.getByLabelText('Business name')).toHaveValue('Example Rentals');
  });

  // Round 3 (Sonnet, Opus M8): no box around a section. Its rows sit on the page, divided by hairlines, under
  // a hairline that opens them (and separates the section from the one above).
  it('draws its rows on the page surface: hairlines, no box, no box per row', () => {
    const { container } = render(
      <SettingsSection title="Integrations">
        <SettingsRow label="Google Calendar" description="One-way sync" />
        <SettingsRow label="Vault eSign" description="Built in" />
      </SettingsSection>,
    );
    expect(container.querySelector('.rounded-xl, .bg-card')).toBeNull();
    const rows = container.querySelector('.divide-y') as HTMLElement;
    expect(rows.className).toContain('border-t');
    expect(rows.children).toHaveLength(2);
    // The rows themselves carry no border, radius, fill or side padding of their own.
    for (const row of Array.from(rows.children)) {
      expect(row.className).not.toMatch(/\bborder\b|rounded|bg-|\bpx-/);
    }
  });

  it('draws no empty surface for a section that is only a title and a description', () => {
    const { container } = render(
      <SettingsSection title="Default deposit has moved" description="It lives in Fleet → Pricing." />,
    );
    expect(container.querySelector('.rounded-xl')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Default deposit has moved' })).toBeInTheDocument();
  });

  it('puts the section action beside the title', () => {
    render(
      <SettingsSection title="Locations" action={<button type="button">Add Location</button>}>
        <SettingsBlock>list</SettingsBlock>
      </SettingsSection>,
    );
    expect(screen.getByRole('button', { name: 'Add Location' })).toBeInTheDocument();
  });
});

describe('SettingsRow', () => {
  it('labels its control and ties the help text to it', () => {
    render(
      <SettingsRow
        label="Session timeout"
        htmlFor="timeout"
        descriptionId="timeout-hint"
        description="Signs you out after this long without activity."
      >
        <select id="timeout" aria-describedby="timeout-hint" defaultValue="60">
          <option value="60">1 hour</option>
        </select>
      </SettingsRow>,
    );
    const select = screen.getByRole('combobox', { name: 'Session timeout' });
    expect(select).toHaveAccessibleDescription('Signs you out after this long without activity.');
  });

  it('stacks the control under the text on a phone and sets it at the right from sm up', () => {
    const { container } = render(
      <SettingsRow label="Delete All Data" description="Cannot be undone.">
        <button type="button">Delete All Data</button>
      </SettingsRow>,
    );
    const row = container.firstElementChild as HTMLElement;
    expect(row.className).toContain('flex-col');
    expect(row.className).toContain('sm:flex-row');
    expect(row.className).toContain('sm:justify-between');
  });

  it('renders no control cell when there is no control', () => {
    const { container } = render(<SettingsRow label="AI Services" description="Always on">{false}</SettingsRow>);
    const row = container.firstElementChild as HTMLElement;
    expect(row.children).toHaveLength(1);
  });
});

describe('SettingSwitchRow', () => {
  it('is a row of the same surface: the whole text block is the switch label', () => {
    const onChange = vi.fn();
    render(
      <SettingsSection title="Email notifications">
        <SettingSwitchRow
          id="email-mentions"
          label="@Mentions"
          description="Receive an email when someone mentions you"
          checked={false}
          onCheckedChange={onChange}
        />
      </SettingsSection>,
    );
    const toggle = screen.getByRole('switch', { name: /@Mentions/ });
    fireEvent.click(within(toggle.parentElement as HTMLElement).getByText('@Mentions'));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
