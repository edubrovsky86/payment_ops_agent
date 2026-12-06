# agent/llm

Everything about talking to any model: the `LlmClient` port, the proposal parser, cost, and the `llm_calls` log. The Anthropic version of the port is in [`../anthropic/`](../anthropic/README.md); tests and evals by default use their own versions (mocks, scripted models), so they make no paid calls.

- **Why a final-answer tool, not `output_config.format`.** The run is a tool-use loop: a tool keeps "still investigating" and "done" apart by block type, lets the model write text around the call, and needs no second response format.
- **`submit_proposal` is strict**, so the API enforces its schema. That schema can't bound lengths or tie `params` to `action`, so the parser validates with the `Proposal` Zod schema and returns an `escalate` fallback on any failure.

## Cost

Priced from a public price table in `bigint` millionths of a dollar, rounded up, per call, never from run totals: Claude Haiku 5.5 charges a whole call at a higher rate once its prompt (cache reads and writes included) passes 100,000 tokens. A model not in the table has unknown cost, never zero.
