# agent/llm
The real model client and the proposal parser. `createAnthropicLlmClient` returns an `LlmClient` over `@anthropic-ai/sdk`: no SDK retries, the request's `AbortSignal` bounds the call, token usage is returned, and a refusal or unknown stop reason rejects with `LlmResponseError` (an `AppError`, 502).

`parseProposal` takes the final text of a model response as exactly one JSON object and validates it with the `Proposal` Zod schema (no regex, no string splitting). Any failure (empty text, invalid JSON, extra text, schema failure, a stop other than `end_turn`) never throws: it returns a fallback holding an `escalate` proposal, the reason (a `FallbackCause`) and the underlying cause for the caller to log. The call itself, with its deadline, is made by `AgentLoop`.

Unit tests use `MockLlmClient`; the real API is only called in evals. Depends on: agent (`LlmClient`), contract, errors.
