/**
 * Council round 12: the time half of a date-and-time pair and the fuel slider had no accessible name, because
 * the shared TimeInput and Slider could not take one. Both now pass a name through, and every operator dialog
 * that uses them gives one.
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TimeInput } from '@/components/ui/time-input';
import { Slider } from '@/components/ui/slider';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('TimeInput and Slider take a name', () => {
  it('TimeInput names its text field', () => {
    render(<TimeInput value="09:00" onValueChange={() => {}} aria-label="Pickup time" />);
    expect(screen.getByLabelText('Pickup time')).toHaveProperty('tagName', 'INPUT');
  });

  it('Slider names its thumb', () => {
    render(<Slider value={[50]} max={100} step={5} thumbLabel="Fuel level" />);
    expect(screen.getByRole('slider', { name: 'Fuel level' })).toBeInTheDocument();
  });
});

describe('every operator dialog names its time fields and fuel slider', () => {
  it.each([
    'components/dialogs/NewBookingDialog.tsx',
    'components/dialogs/EditBookingDialog.tsx',
    'components/dialogs/ScheduleMaintenanceDialog.tsx',
    'components/dialogs/CheckInOutDialog.tsx',
  ])('%s: each <TimeInput has an aria-label', (file) => {
    const src = read(file);
    const tags = src.split('<TimeInput').slice(1).map((s) => s.slice(0, s.indexOf('/>')));
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) expect(tag).toContain('aria-label=');
  });

  it.each(['components/dialogs/CheckInOutDialog.tsx', 'components/inspections/InspectionChecklistForm.tsx'])(
    '%s: the fuel <Slider has a thumbLabel',
    (file) => {
      const src = read(file);
      const tags = src.split('<Slider').slice(1).map((s) => s.slice(0, s.indexOf('/>')));
      expect(tags.length).toBeGreaterThan(0);
      for (const tag of tags) expect(tag).toContain('thumbLabel="Fuel level"');
    },
  );
});
