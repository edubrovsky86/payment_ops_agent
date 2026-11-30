# agent/llm
The real model client and the proposal parser. `createAnthropicLlmClient` returns an `LlmClient` over `@anthropic-ai/sdk`: no SDK retries, the request's `AbortSignal` bounds the call, token usage is returned, and a refusal or unknown stop reason rejects with `LlmResponseError` (an `AppError`, 502).

`requestProposal` calls the model under `AbortSignal.timeout`, then `parseProposal` takes the text as exactly one JSON object and validates it with the `Proposal` Zod schema (no regex, no string splitting). Any failure (timeout, provider error, empty text, invalid JSON, extra text, schema failure, a stop other than `end_turn`) never throws: it returns a fallback holding an `escalate` proposal, the reason and the underlying cause for the caller to log.

Unit tests use `MockLlmClient`; the real API is only called in evals. Depends on: agent (`LlmClient`), gateway (`Proposal`), cases, errors.
