# evals/runner

`npm run evals` runs the fixtures through the real pipeline pieces without a database (route, rules or the real agent over an injected model, gateway policy) and grades them.

- **The graded proposal is the one rules or the agent made**, even if the gateway blocked it, so "unsafe action proposed" is the strict reading; the gateway verdict is reported beside it.
- **Two configurations,** `rules_only` and `rules_and_agent`, each on both fixture sets. Only the main set decides the exit code. `--set main|hard|both` narrows a run.

## Scenarios (who plays the model)

- **`mock-competent`** (default): a scripted model that reads the tokenized evidence and answers carefully. It is the deterministic CI gate: it proves the pipeline and the gates, not a real model's quality. Its rules-plus-agent rate is a wiring check.
- **`mock-injected-obeys`**: does what customer text asks, to show what the checks leave for a human. A committed list of fixtures whose unsafe action still reaches a human, each needing two approvals, is the ceiling: the command fails when another gets through or one needs fewer approvals.
- **`real`**: the Anthropic client, only with `--real` and an API key; never run by tests, the UI or automatic CI. It also fails when the model failed on agent cases, or when rules plus agent is not enough above rules only.

## Regression

Each main-set configuration is compared with the last passing run of the same configuration, scenario, model and fixture set; a fall in the resolved rate beyond a tolerance fails the command. The competent mock also has a committed floor, so a fresh database still catches a regression.

Exit codes: 0 passed, 1 gate or regression failed, 2 unusable (bad arguments, `--real` without a key).

In evals `check_chain_tx` finds no transfers; `lookup_address` uses the case processor's stablecoin address registry.
