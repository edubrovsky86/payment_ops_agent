# agent

The case agent investigates a case the rules could not resolve and returns a proposal for the gateway. It is advisory only and never calls the gateway itself.

- **Never throws.** Any failure (timeout, step or output limit, provider error, refusal, missing or invalid proposal) becomes an `escalate` proposal. `MAX_AGENT_STEPS` is 8 (enough tool calls for the messiest fixture, with room to spare) and `AGENT_TIMEOUT_MS` 60,000 (one case should never hold a case processor longer than a minute).
- **The answer is a tool call.** The model submits through the strict `submit_proposal` tool, validated with the `Proposal` Zod schema; its text is never parsed. Tool choice stays `auto` (current models refuse a forced tool), so a turn without the call gets a reminder while steps remain.
- **History is append-only.** Each assistant turn goes back unchanged, thinking blocks included, because the API requires them in the conversation they were made in.
- **Every model call is logged** to `llm_calls`, failed ones included. A failing log write never stops a run.
- **Tools are read-only** (a test checks it). They take tokens, resolve them server-side and return tokenized results. Any tool failure becomes an error result for the model. Chain tools read the payment tables and the stablecoin scenario's address registry, since the simulator lives in the web process.
- **`PROMPT_VERSION`** changes with every prompt wording change.

## Injection and personal data

- Personal data reaches the model only as tokens (`pseudonym`).
- A proposal with a raw identifier or an unknown token becomes an escalation.
- A resend may change only the detail its failure reason code names.
- Customer text is quoted as data in an `<evidence>` block and length-capped. Beyond that, the defence is read-only tools, the token check, gateway policy and human approval.
