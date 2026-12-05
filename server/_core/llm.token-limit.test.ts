import { describe, expect, it } from 'vitest';
import { resolveLlmTokenLimit } from './llm';

describe('LLM token-limit serialization', () => {
  it('uses the GPT-compatible completion limit when explicitly supplied', () => {
    expect(resolveLlmTokenLimit({ maxTokens: 300, maxCompletionTokens: 700 })).toEqual({ max_completion_tokens: 700 });
    expect(resolveLlmTokenLimit({ max_completion_tokens: 300 })).toEqual({ max_completion_tokens: 300 });
  });

  it('keeps the generic max_tokens behavior for non-GPT callers and omits an absent limit', () => {
    expect(resolveLlmTokenLimit({ maxTokens: 500 })).toEqual({ max_tokens: 500 });
    expect(resolveLlmTokenLimit({})).toEqual({});
  });
});
