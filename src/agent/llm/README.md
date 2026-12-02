# agent/llm

Everything about talking to the model: the `LlmClient` port, the Anthropic client, the proposal parser, cost, and the `llm_calls` log.

- **No SDK retries.** The `AbortSignal` bounds the call. A refusal or unknown stop reason rejects (502).
- **Thinking.** Adaptive thinking at an explicit effort (`AGENT_EFFORT`, `medium`), because the default differs by model. The output limit is high (16,000) because thinking counts against it; a step cut off by it escalates.
- **Why a final-answer tool, not `output_config.format`.** The run is a tool-use loop: a tool keeps "still investigating" and "done" apart by block type, lets the model write text around the call, and needs no second response format.
- **`submit_proposal` is strict**, so the API enforces its schema. That schema can't bound lengths or tie `params` to `action`, so the parser validates with the `Proposal` Zod schema and returns an `escalate` fallback on any failure.

## Prompt caching

Two 5-minute breakpoints: on the system prompt (shared by every step and case) and on the last conversation block (so the next step reads the history from cache). It needs a byte-stable prefix: no timestamp or id in the tools, system prompt or evidence, and an append-only history. A wording change or a new or reordered tool invalidates every cached prefix once.

## Cost

Priced from a public price table in `bigint` millionths of a dollar, rounded up, per call, never from run totals: Claude Haiku 5.5 charges a whole call at a higher rate once its prompt (cache reads and writes included) passes 100,000 tokens. A model not in the table has unknown cost, never zero.
