import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { geminiImageResponse } from '../../supabase/functions/_shared/geminiImage.ts';

const g = globalThis as unknown as { Deno?: { env: { get(k: string): string | undefined } } };
const ok = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'AAA' } }] } }] }), { status: 200 });

type SentBody = { generationConfig: { imageConfig?: unknown }; contents: Array<{ parts: Array<Record<string, unknown>> }> };
let bodies: SentBody[] = [];
beforeEach(() => {
  bodies = [];
  g.Deno = { env: { get: (k: string) => (k === 'GEMINI_API_KEY' ? 'test-key' : undefined) } };
});
afterEach(() => {
  delete g.Deno;
  vi.unstubAllGlobals();
});

describe('geminiImageResponse (v2.7)', () => {
  it('asks for the requested aspect ratio and puts each label before its image', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return ok(); }));
    const res = await geminiImageResponse({
      prompt: 'P', sourceDataUrl: 'data:image/jpeg;base64,AA', referenceDataUrls: ['data:image/jpeg;base64,BB'],
      labels: ['MAIN', 'STYLE'], aspectRatio: '3:2',
    });
    expect(res.status).toBe(200);
    expect(bodies[0].generationConfig.imageConfig).toEqual({ aspectRatio: '3:2' });
    const parts = bodies[0].contents[0].parts;
    expect(parts.map((p: Record<string, unknown>) => ('text' in p ? p.text : 'IMG'))).toEqual(['P', 'MAIN', 'IMG', 'STYLE', 'IMG']);
  });

  it('retries once without the aspect ratio if the model refuses it', async () => {
    let n = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      n += 1;
      return n === 1 ? new Response(JSON.stringify({ error: { message: 'imageConfig.aspectRatio is not supported' } }), { status: 400 }) : ok();
    }));
    const res = await geminiImageResponse({ prompt: 'P', sourceDataUrl: 'data:image/jpeg;base64,AA', aspectRatio: '3:2' });
    expect(res.status).toBe(200);
    expect(bodies).toHaveLength(2);
    expect(bodies[1].generationConfig.imageConfig).toBeUndefined();
  });

  it('sends no image config when no aspect ratio is asked for', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return ok(); }));
    await geminiImageResponse({ prompt: 'P', sourceDataUrl: 'data:image/jpeg;base64,AA' });
    expect(bodies[0].generationConfig.imageConfig).toBeUndefined();
  });
});
