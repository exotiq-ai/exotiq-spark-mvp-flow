// Round 12, area D: every field in an operator dialog has a name. A visible label is tied to its control (htmlFor ↔ id,
// or aria-labelledby for a group or a control a label cannot point at), so a screen reader announces "Vehicle,
// combo box" rather than "edit text". The render tests open the most-used dialogs and look each field up by its
// visible label; the source test keeps new dialogs honest.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import fs from 'fs';
import path from 'path';

// ---- mocks: no live backend -------------------------------------------------------------------------------------
vi.mock('@/integrations/supabase/client', () => {
  const result = { data: [], error: null };
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  for (const k of ['select', 'eq', 'neq', 'in', 'order', 'limit', 'gte', 'lte', 'is', 'not', 'or', 'match']) chain[k] = self;
  chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
  chain.single = () => Promise.resolve({ data: null, error: null });
  chain.then = (resolve: (v: typeof result) => unknown) => Promise.resolve(result).then(resolve);
  return {
    supabase: {
      from: () => chain,
      rpc: () => Promise.resolve({ data: null, error: null }),
      auth: { getUser: () => Promise.resolve({ data: { user: null } }) },
      functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
      storage: { from: () => ({ upload: vi.fn(), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
    },
  };
});
vi.mock('@/contexts/TeamContext', () => ({
  useTeam: () => ({
    currentTeam: { id: 'team-1', currency: 'USD' },
    currentLocation: null,
    selectedLocationId: 'all',
    locations: [
      { id: 'loc-1', name: 'Harbor lot', is_default: true },
      { id: 'loc-2', name: 'Airport lot', is_default: false },
    ],
  }),
}));
vi.mock('@/hooks/useMoney', () => ({
  useMoney: () => ({ money: (n: number) => `$${n}`, currency: 'USD' }),
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }), toast: vi.fn() }));
vi.mock('@/contexts/FleetContext', () => ({
  useFleet: () => ({
    createDamageClaim: vi.fn(),
    updateBookingDetails: vi.fn(),
    bookings: [],
    vehicles: [],
    customers: [],
    payments: [],
    documents: [],
  }),
}));
vi.mock('@/hooks/useWorkOrders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useWorkOrders')>();
  return { ...actual, useWorkOrders: () => ({ createWorkOrder: vi.fn() }) };
});
vi.mock('@/hooks/useLocationFilteredFleet', () => ({
  useLocationFilteredFleet: () => ({ vehicles: [], bookings: [] }),
}));
vi.mock('@/hooks/useVehicleBlockedDates', () => ({
  useVehicleBlockedDates: () => ({ blocks: [], loading: false, addBlock: vi.fn(), removeBlock: vi.fn() }),
}));

import { InviteUserDialog } from '@/components/dialogs/InviteUserDialog';
import { CreateVehicleTaskDialog } from '@/components/dialogs/CreateVehicleTaskDialog';
import { ScheduleMaintenanceDialog } from '@/components/dialogs/ScheduleMaintenanceDialog';
import { SendMessageDialog } from '@/components/dialogs/SendMessageDialog';
import { DamageReportDialog } from '@/components/dialogs/DamageReportDialog';
import { LogPastBookingDialog } from '@/components/dialogs/LogPastBookingDialog';
import { AddLocationDialog } from '@/components/dialogs/AddLocationDialog';
import { AddVehicleDialog } from '@/components/dialogs/AddVehicleDialog';
import { GenerateReportDialog } from '@/components/dialogs/GenerateReportDialog';
import { CreateWorkOrderDialog } from '@/components/fleet/CreateWorkOrderDialog';
import { BlockDatesDialog } from '@/components/fleet/BlockDatesDialog';

beforeAll(() => {
  // Radix Select / Popover touch these in jsdom.
  Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});
  Element.prototype.hasPointerCapture = Element.prototype.hasPointerCapture || (() => false);
});

const noop = () => {};
const asyncNoop = async () => {};

/** Each label must resolve to exactly one control, and that control must be a form control (not the label). */
const expectNamed = (labels: (string | RegExp)[]) => {
  for (const l of labels) {
    const el = screen.getByLabelText(l);
    expect(el.tagName).not.toBe('LABEL');
  }
};

describe('council 12 D — dialog fields have names', () => {
  it('Invite member: email, role, permissions group', () => {
    render(<InviteUserDialog open onOpenChange={noop} />);
    expectNamed(['Email address', 'Role']);
    expect(screen.getByRole('group', { name: 'Permissions' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Role' })).toBeInTheDocument();
  });

  it('Create task: type, title, priority, assignee, due date, notes', () => {
    render(
      <CreateVehicleTaskDialog
        open
        onOpenChange={noop}
        vehicle={{ id: 'v1', name: 'Test coupe' } as never}
        teamMembers={[]}
        onCreateTask={asyncNoop}
      />,
    );
    expectNamed(['Title', 'Assign to (optional)', 'Due date (optional)', 'Notes (optional)']);
    // The label names both the quick-pick buttons (as a group) and the full list (the select).
    expect(screen.getByRole('combobox', { name: 'Task type' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Priority' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Task type' })).toBeInTheDocument();
  });

  it('Schedule maintenance: vehicle, type, date, cost, provider, location, notes', () => {
    render(<ScheduleMaintenanceDialog open onOpenChange={noop} vehicles={[]} onSubmit={asyncNoop} />);
    expectNamed([
      'Vehicle *',
      'Maintenance type *',
      'Scheduled date & time *',
      /Estimated cost/,
      'Service provider',
      'Location',
      'Notes',
    ]);
    expect(screen.getByRole('group', { name: 'Quick templates' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Recurrence' })).toBeInTheDocument();
  });

  it('Send message: booking, recipient, type, email, template group, subject, body', () => {
    render(<SendMessageDialog open onOpenChange={noop} bookings={[]} onSubmit={asyncNoop} />);
    expectNamed([
      'Link to booking (optional)',
      'Recipient name *',
      'Message type *',
      'Email address',
      'Subject',
      'Message *',
    ]);
    expect(screen.getByRole('group', { name: 'Quick templates' })).toBeInTheDocument();
  });

  it('Damage report: vehicle, claim type, severity, description, photos, cost, claim number', () => {
    render(<DamageReportDialog open onOpenChange={noop} vehicles={[]} />);
    expectNamed([
      'Vehicle *',
      'Claim type *',
      'Severity *',
      'Description *',
      'Damage photos',
      'Estimated cost',
      'Insurance claim number',
    ]);
  });

  it('Log past booking: vehicle, renter, new renter fields, dates, total, pickup, notes', () => {
    render(<LogPastBookingDialog open onOpenChange={noop} vehicles={[]} onSubmit={asyncNoop} />);
    expectNamed([
      'Vehicle',
      'Renter',
      'Name',
      'Email (optional)',
      'Phone (optional)',
      'Start date',
      'End date',
      'Total collected',
      'Pickup location (optional)',
      'Notes (optional)',
    ]);
  });

  it('Add location: every form field (shadcn Form wires FormLabel to FormControl)', () => {
    render(<AddLocationDialog open onOpenChange={noop} onSuccess={noop} />);
    expectNamed([/Location name/i, /Timezone/i]);
  });

  it('Add vehicle: name, rate, status, location', () => {
    render(<AddVehicleDialog open onOpenChange={noop} onSubmit={async () => undefined} />);
    expectNamed(['Vehicle name *', 'Status', 'Location', 'Unlimited miles']);
  });

  it('Generate report: dates, export format, report-type group', () => {
    render(<GenerateReportDialog open onOpenChange={noop} />);
    expectNamed(['Start date', 'End date', 'Export format']);
    expect(screen.getByRole('group', { name: 'Report type' })).toBeInTheDocument();
  });

  it('Create work order: vehicle, title, issue type, priority, outsource switch, cost, due, notes', () => {
    render(<CreateWorkOrderDialog open onOpenChange={noop} />);
    expectNamed(['Vehicle *', 'Title *', 'Issue type', 'Estimated cost ($)', 'Due date', 'Notes']);
    expect(screen.getByRole('group', { name: 'Priority' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Outsource to vendor' })).toBeInTheDocument();
  });

  it('Block dates: from, through, reason, note', () => {
    render(<BlockDatesDialog open onOpenChange={noop} vehicle={{ id: 'v1', name: 'Test coupe' }} />);
    expectNamed(['From', 'Through', 'Reason', 'Note (optional)']);
  });

  it('two open dialogs never share a field id (useId)', () => {
    render(
      <>
        <BlockDatesDialog open onOpenChange={noop} vehicle={{ id: 'v1', name: 'Test coupe' }} />
        <CreateWorkOrderDialog open onOpenChange={noop} />
      </>,
    );
    const ids = Array.from(document.querySelectorAll('[id]')).map((e) => e.id).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ---- source-level rule -----------------------------------------------------------------------------------------
// A <Label> in an operator dialog must name something: it has htmlFor, or it has an id that a control or group
// points at with aria-labelledby, or it wraps its control. Exceptions are listed with the reason.
const LABEL_EXCEPTIONS: Record<string, string[]> = {
  // The fuel slider's thumb is named through the Slider's `thumbLabel` (council12UiNames.test.tsx); this Label is
  // the visible caption that also shows the value ("Fuel level: 50%").
  'CheckInOutDialog.tsx': ['Fuel level'],
};

/** Returns every JSX opening tag `<Name …>` with its full text (braces in attributes are skipped). */
const openingTags = (src: string, name: string) => {
  const out: { text: string; index: number }[] = [];
  const re = new RegExp(`<${name}(?=[\\s/>])`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length;
    let depth = 0;
    let quote: string | null = null;
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) {
        if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || (depth > 0 && (c === "'" || c === '`'))) quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    out.push({ text: src.slice(m.index, i + 1), index: m.index });
  }
  return out;
};

const CONTROL = /<(Input|Textarea|SelectTrigger|Switch|Checkbox|RadioGroup|input|textarea|select)[\s/>]/;

describe('council 12 D — source rule for src/components/dialogs', () => {
  const dir = path.resolve(__dirname, '../components/dialogs');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.tsx'));

  it('scans the dialog folder', () => {
    expect(files.length).toBeGreaterThan(30);
  });

  it.each(files)('%s: every <Label> names a control', (file) => {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    const problems: string[] = [];
    for (const tag of openingTags(src, 'Label')) {
      if (/\bhtmlFor=/.test(tag.text)) continue;
      const idMatch = tag.text.match(/\bid=(\{`?[^}]*\}|"[^"]*")/);
      if (idMatch) {
        const ref = idMatch[1];
        if (src.includes(`aria-labelledby=${ref}`)) continue;
      }
      const close = src.indexOf('</Label>', tag.index);
      const body = close > 0 ? src.slice(tag.index + tag.text.length, close) : '';
      if (CONTROL.test(body)) continue;
      const exceptions = LABEL_EXCEPTIONS[file] ?? [];
      if (exceptions.some((e) => body.includes(e))) continue;
      const line = src.slice(0, tag.index).split('\n').length;
      problems.push(`${file}:${line} ${tag.text.replace(/\s+/g, ' ')}`);
    }
    expect(problems).toEqual([]);
  });

  it.each(files)('%s: every htmlFor has a matching id', (file) => {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    const missing: string[] = [];
    for (const m of src.matchAll(/htmlFor=("[^"]+"|\{`[^`]+`\}|\{[a-zA-Z.]+\})/g)) {
      if (!src.includes(`id=${m[1]}`)) missing.push(m[1]);
    }
    expect(missing).toEqual([]);
  });
});
