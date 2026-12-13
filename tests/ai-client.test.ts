import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { generateLearningNotes, rewriteJaToFr, translateFrToJa } from '@/lib/ai/client';
import { getAppEnv, type AppEnv } from '@/lib/cloudflare/context';

vi.mock('@/lib/cloudflare/context', () => ({ getAppEnv: vi.fn() }));

const constraints = { cefrLevel: 'A2', grammaticalGender: 'auto' } as const;

describe('OpenAI Responses configuration', () => {
  const requests: Record<string, unknown>[] = [];

  beforeEach(() => {
    requests.length = 0;
    vi.mocked(getAppEnv).mockRejectedValue(new Error('No Worker context'));
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    vi.stubEnv('OPENAI_MODEL', undefined);
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      requests.push(JSON.parse(String(init.body)));
      return Response.json({ output: [{ content: [{ type: 'output_text', text: 'OK' }] }] });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it('defaults to GPT-6 Luna without reasoning for all three generation tasks', async () => {
    const draftFr = 'Je vais au parc.';
    await translateFrToJa(draftFr);
    await rewriteJaToFr('公園に行きます。', constraints);
    await generateLearningNotes([{ draftFr, finalFr: draftFr }], constraints, { language: 'ja' });

    expect(requests).toHaveLength(3);
    for (const request of requests) {
      expect(request).toMatchObject({
        model: 'gpt-6-luna',
        reasoning: { effort: 'none' },
        store: false
      });
    }
  });

  it('applies the same settings to the Worker binding even with a local override', async () => {
    vi.stubEnv('OPENAI_MODEL', 'gpt-4o-mini');
    vi.mocked(getAppEnv).mockResolvedValue({
      OPENAI_API_KEY: 'worker-key',
      OPENAI_MODEL: 'gpt-6-luna'
    } as AppEnv);

    await translateFrToJa('Bonjour.');
    expect(requests[0]).toMatchObject({ model: 'gpt-6-luna', reasoning: { effort: 'none' } });
  });

  it('omits Luna-specific parameters for a different model', async () => {
    vi.stubEnv('OPENAI_MODEL', 'gpt-4o-mini');
    await translateFrToJa('Bonjour.');
    expect(requests[0].model).toBe('gpt-4o-mini');
    expect(requests[0]).not.toHaveProperty('reasoning');
  });

  it.each([
    ['credit_balance_exhausted', 'credit_balance_exhausted'],
    ['untrusted response text', 'unknown_error']
  ])('only logs the status and a safe provider error code for %s', async (code, expected) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => Response.json({
      error: { code, message: 'Sensitive provider message' }
    }, { status: 429 }));

    await expect(translateFrToJa('Texte privé')).rejects.toThrow('OpenAI request failed');
    expect(warn.mock.calls).toEqual([['openai_request_failed', 429, expected]]);
  });
});
