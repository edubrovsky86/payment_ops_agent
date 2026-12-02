# rails/stablecoin-sim

Deterministic stablecoin (USDC) rail, driven by a scenario file and the injected `Clock` like the SEPA simulator.

- **Submit** validates the creditor address and network; an invalid one is refused and nothing is broadcast. Resubmitting returns the first result without new events.
- **Events:** `railAccepted`, then `railSettled` after the required confirmations, or an earlier `railRejected`. Nothing follows finality. Event ids are `<paymentId>:<kind>`.
- **Address registry:** the scenario lists the addresses that exist on each network. A listed address paid on a network that doesn't list it is rejected with `SC_WRONG_NETWORK`; an unlisted address is valid everywhere.
- **Amounts** convert between ledger minor units (scale 6) and token decimals, rejecting digits finer than the target scale.
- **Chain facts vs simulator choices:** networks and finality confirmations are in `contract/rails/railTypes.ts`; how many confirmations a rejected transaction gets stays here.
