# rails/stablecoin-sim

Deterministic stablecoin (USDC) rail, driven by a scenario file and the injected `Clock` like the SEPA simulator.

- **Submit** validates the creditor address and network; an invalid one is refused and nothing is broadcast. Resubmitting returns the first result without new events.
- **Events:** `railAccepted`, then `railSettled` after the required confirmations, or an earlier `railRejected`. Nothing follows finality. Event ids are `<paymentId>:<kind>`.
- **Address registry:** the scenario (`scenarios/stablecoin/`) lists the addresses that exist on each network. A listed address paid on a network that doesn't list it is rejected with `SC_WRONG_NETWORK`; an unlisted address is fresh and valid everywhere. The agent's `lookup_address` reads the same registry, so it learns from chain data, not our records; for an unlisted address it returns no network, leaving the customer message as the only evidence. `check_chain_tx` reads the payment's network and settlement from the rail events (the processor has no chain), so it reports confirmations only for settled transfers. On real EVM networks an address is valid everywhere; "exists" stands for where the receiver controls or watches it (say, an exchange deposit address credited only on Base), which an indexer or the receiver would tell you.
- **No returns.** After finality there is no failure event and no recall, so a stablecoin payment never becomes `returned`.
- **Amounts** convert between ledger minor units (scale 6) and token decimals, rejecting digits finer than the target scale.
- **Chain facts vs simulator choices:** networks and finality confirmations are in `contract/rails/rail-types.ts`; how many confirmations a rejected transaction gets stays here.
