import { describe, expect, it } from 'vitest';
import { describeFunctionError, functionErrorDetail } from '@/lib/functionError';

const httpError = (body: unknown) => ({
  name: 'FunctionsHttpError',
  message: 'Edge Function returned a non-2xx status code',
  context: new Response(JSON.stringify(body), { status: 503, headers: { 'Content-Type': 'application/json' } }),
});

describe('functionErrorDetail', () => {
  it('returns the detail a function sent with its error', async () => {
    const err = httpError({ error: 'The photo check is unavailable right now.', detail: 'AI provider: 400: bad effort' });
    expect(await functionErrorDetail(err)).toBe('AI provider: 400: bad effort');
  });

  it('leaves the body readable for describeFunctionError afterwards', async () => {
    const err = httpError({ error: 'The photo check is unavailable right now.', detail: 'x' });
    await functionErrorDetail(err);
    expect(await describeFunctionError(err)).toBe('The photo check is unavailable right now.');
  });

  it('returns null when there is no detail or no body', async () => {
    expect(await functionErrorDetail(httpError({ error: 'nope' }))).toBeNull();
    expect(await functionErrorDetail(new Error('boom'))).toBeNull();
    expect(await functionErrorDetail(null)).toBeNull();
  });
});
