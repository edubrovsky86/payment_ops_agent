# rules
The deterministic rules engine: pure functions over an `EvidenceBundle`, following the table in docs/domain.md. `evaluateRules(evidence)` returns a `RulesOutcome`: a rule proposal, a route to the agent, or a route to compliance, each with a reason. `decideRoute(evidence)` maps it to a `CaseRoute`.

- Screening runs first, as the second line after the creation-time screen (it catches a payment whose party was listed after it was created): a sanctions match, a compliance-class reason code or a case already on the compliance route never yields a rule proposal.
- Well-understood failure codes propose a fix with high confidence. A duplicate-payment code does so only when an earlier identical payment settled within the duplicate window, otherwise it goes to the agent. Everything else, including a failure with no reason code, goes to the agent.
- The failure reason is the evidence's failure code, falling back to the latest failed, rejected or returned event with a code.
- `evidenceRefs` point at the failing event or payment and, for a duplicate, the earlier payment.

Entry points: `evaluateRules`, `decideRoute`. Depends on: contract, errors, payments, screening.
