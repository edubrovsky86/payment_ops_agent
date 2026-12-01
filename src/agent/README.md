# agent
The case agent: it investigates a case the rules could not resolve and returns a proposal for the gateway. It is advisory only and never calls the gateway itself. The model client and proposal parser are in `llm/`.

Concepts and entry points:
- `CaseAgent.propose(evidence)`: builds the token map, tokenizes the evidence, runs the loop and returns a submit request (case id, tokenized proposal, author with model and prompt version) for the gateway's `submit`. It never throws: any failure returns an `escalate` proposal.
- `AgentLoop.run`: the tool-use loop over the `LlmClient` contract. It is bounded by a step limit and one overall timeout (values in docs/domain.md). Timeout, step limit, provider error, refusal and empty or invalid output all end as an `escalate` proposal. Every model call, failed ones included, goes to the `LlmCallLog` (table `llm_calls`, migration 006); the repository is wired through `FailSafeLlmCallLog` so a failing write never stops a run.
- `agentPrompts.ts`: the system prompt and the evidence message. Customer text is quoted as data inside an `<evidence>` block. `PROMPT_VERSION` changes with every wording change.
- `tools/`: read-only tools the model may call, each with a Zod input schema (a test checks that none writes). They take tokens, resolve them server-side and return results built from the tokenized evidence, so the model never sees real values. `AgentToolbox` turns an unknown tool, bad input, an unknown token or a failing tool into an error result. `ChainReader` is the read-only chain port; `ChainTransferRepository` implements it over the payment tables, because the case processor has no simulator, and tests and evals use `MockChainReader`.

Rules enforced: personal data reaches the model only as tokens (`pseudonym`); a proposal that writes a raw identifier or an unknown token is turned into an escalation; a resend may change only the detail its failure reason code names (`proposalTokenCheck.ts`). Customer replies are an injection surface, so besides the length cap and quoting there are only read-only tools, the token check, gateway policy and human approval of every fix.

Mocks for tests are in `testing/mocks/`. The real API is only called in evals. Depends on: contract, db, errors, gateway (`Proposal`, `SubmitProposalRequest`), logger, pseudonym, rails, screening.
