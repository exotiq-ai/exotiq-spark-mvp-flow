import { describe, expect, it } from 'vitest';
import { hasUnread, unreadBadgeText, lastMessagePreview } from '@/lib/teamChatDisplay';
import { legalRowState, canOfferAccept, legalLoadPhase } from '@/lib/legalAcceptanceState';

// Council round 1, area C.
describe('team chat: unread badge', () => {
  it('is hidden for 0, null and undefined (a bare `count && …` printed a stray "0")', () => {
    expect(hasUnread(0)).toBe(false);
    expect(hasUnread(null)).toBe(false);
    expect(hasUnread(undefined)).toBe(false);
  });

  it('is always a boolean, never the count itself', () => {
    expect(hasUnread(0)).toStrictEqual(false);
    expect(hasUnread(3)).toStrictEqual(true);
  });

  it('caps the text at 99+', () => {
    expect(unreadBadgeText(1)).toBe('1');
    expect(unreadBadgeText(99)).toBe('99');
    expect(unreadBadgeText(100)).toBe('99+');
  });
});

describe('team chat: last-message preview', () => {
  it('names image and file messages in words, with no emoji', () => {
    expect(lastMessagePreview({ message_type: 'image', content: 'x.png' })).toEqual({ kind: 'image', text: 'Image' });
    expect(lastMessagePreview({ message_type: 'file', content: 'x.pdf' })).toEqual({ kind: 'file', text: 'File' });
  });

  it('shows the text of ordinary messages', () => {
    expect(lastMessagePreview({ message_type: 'text', content: 'Keys are in the lockbox' })).toEqual({
      kind: 'text',
      text: 'Keys are in the lockbox',
    });
    expect(lastMessagePreview({ content: 'hello' }).kind).toBe('text');
  });
});

describe('legal: what a policy row may show', () => {
  const current = '2.1';

  it('says nothing about acceptance while the record is still loading', () => {
    const phase = legalLoadPhase({ loading: true, hasLoaded: false, loadFailed: false });
    expect(phase).toBe('loading');
    expect(legalRowState({ phase, acceptedVersion: undefined, currentVersion: current })).toBe('loading');
  });

  it('says nothing about acceptance after a failed load, even with nothing on file', () => {
    const phase = legalLoadPhase({ loading: false, hasLoaded: false, loadFailed: true });
    expect(phase).toBe('error');
    expect(legalRowState({ phase, acceptedVersion: undefined, currentVersion: current })).toBe('error');
  });

  it('a failed reload wins over an earlier good load', () => {
    expect(legalLoadPhase({ loading: false, hasLoaded: true, loadFailed: true })).toBe('error');
  });

  it('keeps showing the known record while it reloads after an acceptance', () => {
    expect(legalLoadPhase({ loading: true, hasLoaded: true, loadFailed: false })).toBe('ready');
  });

  it('reads accepted / older / missing only from a loaded record', () => {
    expect(legalRowState({ phase: 'ready', acceptedVersion: '2.1', currentVersion: current })).toBe('accepted');
    expect(legalRowState({ phase: 'ready', acceptedVersion: '2.0', currentVersion: current })).toBe('older');
    expect(legalRowState({ phase: 'ready', acceptedVersion: undefined, currentVersion: current })).toBe('missing');
  });

  it('offers Accept only for older or missing, never while loading, failed or accepted', () => {
    expect(canOfferAccept('older')).toBe(true);
    expect(canOfferAccept('missing')).toBe(true);
    expect(canOfferAccept('accepted')).toBe(false);
    expect(canOfferAccept('loading')).toBe(false);
    expect(canOfferAccept('error')).toBe(false);
  });
});
