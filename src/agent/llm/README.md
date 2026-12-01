# agent/llm
The real model client and the proposal parser. `createAnthropicLlmClient` returns an `LlmClient` over `@anthropic-ai/sdk`: no SDK retries, the request's `AbortSignal` bounds the call, token usage is returned, and a refusal or unknown stop reason rejects with `LlmResponseError` (an `AppError`, 502).

Every request runs adaptive thinking at an explicit effort (`AGENT_EFFORT`, `medium`) with `MAX_OUTPUT_TOKENS` (16,000). Effort is set because its default differs by model; the output limit is high because thinking counts against it, and a step cut off by it escalates. Thinking and redacted thinking blocks are kept whole in `LlmContentBlock`, so the loop can send them back as the API requires. Tools marked `strict` are sent with their closed schema, and the API then guarantees the call matches it.

`SUBMIT_PROPOSAL_TOOL` is the strict tool the model calls with its final proposal; it runs nothing. Its schema is the subset strict tools accept (no length bounds, every object closed) and does not tie `params` to `action`, so `parseProposal` validates the call's input with the `Proposal` Zod schema. It never throws: a response cut off by the output limit, one without a `submit_proposal` call, or an input the schema rejects returns a fallback holding an `escalate` proposal, the reason (a `FallbackCause`) and the underlying cause for the caller to log. The call itself, with its deadline, is made by `AgentLoop`.

Why a tool and not `output_config.format`: the run is a tool-use loop, and a final-answer tool keeps "still investigating" and "done" apart by block type, lets the model write text around the call, and needs no second response format next to the tools.

Unit tests use `MockLlmClient`; the real API is only called in evals. Depends on: agent (`LlmClient`), contract, errors.
