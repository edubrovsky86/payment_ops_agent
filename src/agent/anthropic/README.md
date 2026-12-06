# agent/anthropic

The `LlmClient` port's real version: it calls the Anthropic API. `createAnthropicLlmClient` builds it from config; the port and everything that doesn't depend on the provider are in [`../llm/`](../llm/README.md).

- **No SDK retries.** The `AbortSignal` bounds the call. A refusal or unknown stop reason rejects (502).
- **Thinking.** Adaptive thinking at an explicit effort (`AGENT_EFFORT`, `medium`), because the default differs by model. The output limit is high (16,000) because thinking counts against it; a step cut off by it escalates.

## Prompt caching

Two 5-minute breakpoints: on the system prompt (shared by every step and case) and on the last conversation block (so the next step reads the history from cache). It needs a byte-stable prefix: no timestamp or id in the tools, system prompt or evidence, and an append-only history. A wording change or a new or reordered tool invalidates every cached prefix once.
