import type { KeyboardEvent } from 'react';

/**
 * Enter in a one-line field of a Save-only form saves it (a textarea keeps Enter for a new line; a select or a
 * button keeps its own Enter). Put on the element that wraps the form's fields: `onKeyDown={onSubmitKey(save)}`.
 */
export const onSubmitKey =
  (save: () => void) =>
  (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key !== 'Enter' || event.defaultPrevented || event.shiftKey || event.nativeEvent.isComposing) return;
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color'].includes(target.type)) return;
    event.preventDefault();
    save();
  };
