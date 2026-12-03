import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { leaveAfterChoice, leavePrompt, needsLeaveConfirm } from '@/lib/unsavedLeave';
import {
  UnsavedChangesProvider,
  useConfirmLeave,
  useReportUnsavedChanges,
} from '@/components/dashboard/settings/UnsavedChangesContext';

// Council round 3 (Fable M1, Opus F15, P2): a Settings form written only by Save dropped its edits without a word
// when the operator switched section or left. Now the switch asks first, and closing the tab is guarded.

describe('the leave rule', () => {
  it('asks only when something is unsaved', () => {
    expect(needsLeaveConfirm([])).toBe(false);
    expect(needsLeaveConfirm([{ label: 'Business', dirty: false, canSave: true }])).toBe(false);
    expect(needsLeaveConfirm([{ label: 'Business', dirty: true, canSave: true }])).toBe(true);
  });

  it('leaves on Discard, stays on Keep editing, and on Save leaves only when the save went through', () => {
    expect(leaveAfterChoice('discard')).toBe(true);
    expect(leaveAfterChoice('keep')).toBe(false);
    expect(leaveAfterChoice('save', true)).toBe(true);
    expect(leaveAfterChoice('save', false)).toBe(false);
  });

  it('names the forms, and offers Save only when every unsaved form can be saved from the question', () => {
    expect(leavePrompt([{ label: 'Business', dirty: true, canSave: true }])).toMatchObject({
      title: 'Save your changes to Business?',
      canSave: true,
    });
    expect(
      leavePrompt([
        { label: 'Business', dirty: true, canSave: true },
        { label: 'your profile', dirty: true, canSave: false },
        { label: 'Payments', dirty: false, canSave: false },
      ]),
    ).toMatchObject({ title: 'Save your changes to Business and your profile?', canSave: false });
  });
});

const Form = ({ save }: { save?: () => Promise<boolean> }) => {
  const [value, setValue] = useState('');
  useReportUnsavedChanges(value !== '', { label: 'Business', save });
  return <input aria-label="Tax rate" value={value} onChange={(e) => setValue(e.target.value)} />;
};

const Page = ({ onResult, save }: { onResult: (leave: boolean) => void; save?: () => Promise<boolean> }) => {
  const confirmLeave = useConfirmLeave();
  return (
    <>
      <Form save={save} />
      <button type="button" onClick={async () => onResult(await confirmLeave())}>
        Go to Locations
      </button>
    </>
  );
};

const setup = (save?: () => Promise<boolean>) => {
  const onResult = vi.fn();
  render(
    <UnsavedChangesProvider>
      <Page onResult={onResult} save={save} />
    </UnsavedChangesProvider>,
  );
  return onResult;
};

describe('switching section with a form on screen', () => {
  it('goes at once when nothing changed', async () => {
    const onResult = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Go to Locations' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('asks first when there are unsaved changes; Keep editing stays', async () => {
    const onResult = setup(async () => true);
    fireEvent.change(screen.getByLabelText('Tax rate'), { target: { value: '8.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Go to Locations' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Save your changes to Business?');
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
    expect(screen.getByLabelText('Tax rate')).toHaveValue('8.5');
  });

  it('Discard lets the switch go ahead', async () => {
    const onResult = setup(async () => true);
    fireEvent.change(screen.getByLabelText('Tax rate'), { target: { value: '8.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Go to Locations' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
  });

  it('Save saves first, and the switch goes ahead only when the save went through', async () => {
    let ok = false;
    const save = vi.fn(async () => ok);
    const onResult = setup(save);
    fireEvent.change(screen.getByLabelText('Tax rate'), { target: { value: '8.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Go to Locations' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    // Refused: the question stays open.
    expect(onResult).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    ok = true;
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
  });
});

describe('closing the tab', () => {
  it('asks the browser to confirm only while a form is dirty, with or without a provider', () => {
    render(<Form />);
    const clean = new Event('beforeunload', { cancelable: true });
    act(() => {
      window.dispatchEvent(clean);
    });
    expect(clean.defaultPrevented).toBe(false);

    fireEvent.change(screen.getByLabelText('Tax rate'), { target: { value: '8.5' } });
    const dirty = new Event('beforeunload', { cancelable: true });
    act(() => {
      window.dispatchEvent(dirty);
    });
    expect(dirty.defaultPrevented).toBe(true);
  });

  it('without a provider, confirmLeave never blocks', async () => {
    const onResult = vi.fn();
    render(<Page onResult={onResult} />);
    fireEvent.change(screen.getByLabelText('Tax rate'), { target: { value: '8.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Go to Locations' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
  });
});
