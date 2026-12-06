# screening

Pure, deterministic sanctions screening, run at three points before money moves:

1. **At payment creation, before the hold.** A debtor or creditor match makes the payment `rejected` in the storing transaction: no hold, rail call or case. A key replay returns the same rejected payment. The API doesn't say why (no tipping off); the `screened` event and a log line (list entry, party, score) are the record.
2. **When a case opens** (rules engine), for a payment that passed at creation (say, its party was listed later): route `compliance` whatever the reason code. Rules and the agent never see it.
3. **On every resend** (gateway policy, [src/gateway/README.md](../gateway/README.md)): the debtor and resulting beneficiary, at submission and again at approval. A match becomes a compliance sanctions hold.

- **Names** of debtor and creditor are normalized (case, accents, punctuation, legal suffixes) and compared with Jaro-Winkler, ignoring word order, against `SANCTIONS_MATCH_THRESHOLD` (Jaro-Winkler ≥ 0.85). A missed match is the expensive mistake, so the threshold prefers false positives; tune it against the sanctions eval fixtures, which must always pass. **Wallet addresses** match exactly, case-insensitive. The highest score wins.
- **The bundled list** is a small fictional sample in OFAC SDN shape.
- **Limits:** non-Latin scripts aren't transliterated (possible false negatives), very long names are truncated for comparison, and a name empty after normalization matches nothing.
