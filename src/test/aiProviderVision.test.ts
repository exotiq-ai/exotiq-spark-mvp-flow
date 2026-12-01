import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aiRequestParams, rejectsReasoningEffort } from '../../supabase/functions/_shared/aiProvider.ts';

// aiProvider reads its settings from Deno.env when called; give it a fake one.
let env: Record<string, string> = {};
const g = globalThis as unknown as { Deno?: { env: { get(k: string): string | undefined } } };

beforeEach(() => {
  env = { AI_MODEL_TEXT: 'text-model' };
  g.Deno = { env: { get: (k: string) => env[k] } };
});
afterEach(() => {
  delete g.Deno;
});

describe('aiRequestParams reasoning effort', () => {
  it('uses the team-wide effort for text calls', () => {
    env.AI_REASONING_EFFORT = 'none';
    env.AI_REASONING_EFFORT_VISION = 'low';
    expect(aiRequestParams('text')).toEqual({ model: 'text-model', reasoning_effort: 'none' });
  });

  it('lets photo calls have their own effort, since not every vision model accepts the text one', () => {
    env.AI_MODEL_VISION = 'vision-model';
    env.AI_REASONING_EFFORT = 'none';
    env.AI_REASONING_EFFORT_VISION = 'low';
    expect(aiRequestParams('vision')).toEqual({ model: 'vision-model', reasoning_effort: 'low' });
  });

  it('falls back to the team-wide effort for photo calls when no photo effort is set', () => {
    env.AI_REASONING_EFFORT = 'medium';
    expect(aiRequestParams('vision')).toEqual({ model: 'text-model', reasoning_effort: 'medium' });
  });

  it('sends no effort for photo calls when the photo effort is "off"', () => {
    env.AI_REASONING_EFFORT = 'none';
    env.AI_REASONING_EFFORT_VISION = 'off';
    expect(aiRequestParams('vision')).toEqual({ model: 'text-model' });
  });
});

describe('rejectsReasoningEffort', () => {
  it('recognises a provider refusing the reasoning effort value', () => {
    const body = JSON.stringify({ error: { message: "Unsupported value: 'reasoning_effort' does not support 'none' with this model.", param: 'reasoning_effort' } });
    expect(rejectsReasoningEffort(400, body)).toBe(true);
  });

  it('ignores other errors', () => {
    expect(rejectsReasoningEffort(401, 'reasoning_effort')).toBe(false);
    expect(rejectsReasoningEffort(400, JSON.stringify({ error: { message: 'Invalid image URL' } }))).toBe(false);
  });
});
