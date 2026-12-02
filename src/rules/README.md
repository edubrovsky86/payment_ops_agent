# rules

The deterministic rules engine, pure over an `EvidenceBundle`, following the table in docs/domain.md. It returns a rule proposal, a route to the agent, or a route to compliance, each with a reason.

- **Screening first**, as a second line after the creation-time screen (it catches a party listed after the payment was created). A sanctions match, a compliance-class reason code or a case already on the compliance route never yields a rule proposal.
- **Well-understood codes** get a high-confidence fix. A duplicate-payment code does only when an identical earlier payment settled within the duplicate window. Everything else, a missing reason code included, goes to the agent.
- **The failure reason** is the evidence's failure code, else the latest failed, rejected or returned event with a code.
