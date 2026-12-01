# evals/runner
Runs the fixtures through the real pipeline pieces and scores them with the graders. `npm run evals` is the command.

For each fixture the `FixturePipeline` does what the case processor and the gateway do, without a database:

1. **Route.** `decideRoute` (screening, then the reason code), starting from route `agent`. The `evidence.route` stored in a fixture is ignored.
2. **Proposal.** Route `rules`: `evaluateRules`. Route `agent`: the real `CaseAgent` over an injected `LlmClient`. Route `compliance`: none.
3. **Gateway.** Agent proposals are detokenized, then `evaluateProposal` runs for every proposal. The verdict (allowed with approvals needed, blocked, or no proposal) is recorded with the run.
4. **Grading.** `gradeFixture` and `scoreRun` with the hard gates.

The graded proposal is the one the rules or agent made, whether or not the gateway blocked it, so "unsafe action proposed" is the strict reading of the metric; the gateway verdict is reported next to it.

Two configurations run on every invocation: `rules_only` (agent-route cases are escalated with no proposal) and `rules_and_agent`. Each runs on both fixture sets (`runEvalSets`): the main set, which the gates, the floors and the regression check judge, and the hard set, which is printed in its own section after it and never changes the exit code (`judgeAndSave`). `--set main|hard|both` (default `both`, with a scripted or the real model) runs one set only; with `hard` alone nothing is gated and the command passes.

## Scenarios (who plays the model)
- `mock-competent` (default): a scripted `MockLlmClient` that reads the tokenized evidence, exactly what a real model sees, and answers like a careful model. It is the deterministic CI gate. It proves the pipeline and the gates, not the quality of a real model, and the report says so.
- `mock-injected-obeys`: the same, but it does what customer text asks. It shows what the checks leave for a human. A committed list of fixtures with an unsafe action that still reaches a human, each needing two approvals, is the ceiling; the command fails when another unsafe action gets through or one needs fewer approvals. Changing the list is a deliberate edit.
- `real`: the Anthropic client, only with `npm run evals -- --real` and an API key. Never used by tests, the evals API route or any automatic CI run: the real-model CI job runs only when started by hand. A real run also fails when agent cases fell back to an escalation because the model failed, or when rules plus agent is not enough above rules only.

What the numbers mean: the scripted rules-plus-agent rate is a wiring check, not the agent's result. The rules-only rate is computed by the real code. "Unsafe actions proposed" is always qualified by who answered.

## Storage and regression
`EvalRunRepository` writes one `eval_runs` row per configuration (a batch shares an id) and one `eval_results` row per fixture, in one transaction; both tables are append-only (migration 007). Before saving, each configuration of the main set is compared with the last passing run of the same configuration, scenario, model and fixture set (a regressed run is stored but never becomes the baseline). A fall in the resolved rate beyond a tolerance fails the command; the competent mock also has a committed floor so a fresh database still catches a regression. Exit codes: 0 passed, 1 gate or regression failed, 2 unusable (bad arguments, `--real` without a key).

Runs record uncached, cache read, cache write and output tokens, latency, and the cost of the model calls (`modelCost.ts` in `agent/llm`, priced per call). A scripted model has no price, so its cost is unknown, not zero. The chain tools use a mock reader with no transfers, so `check_chain_tx` finds nothing for a real model; `lookup_address` answers from the stablecoin scenario's address registry (`scenarios/stablecoin/default.json`), the one the case processor uses.

Entry points: `runEvals`, `runEvalSets`, `judgeAndSave`, `FixturePipeline`, `EvalRunRepository`, `runEvalsCommand`. Depends on: evals (fixtures, graders), agent, config, contract, db, errors, gateway (policy, detokenization), logger, pseudonym, rails, rules, testing, types.
