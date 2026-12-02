# screening

Pure, deterministic sanctions screening, run at three points: payment creation (before the hold), case routing (a second line) and every resend's beneficiary (gateway policy).

- **Names** of debtor and creditor are normalized (case, accents, punctuation, legal suffixes) and compared with Jaro-Winkler, ignoring word order, against a threshold whose reason sits next to it. **Wallet addresses** match exactly, case-insensitive. The highest score wins.
- **The bundled list** is a small fictional sample in OFAC SDN shape.
- **Limits:** non-Latin scripts aren't transliterated (possible false negatives), very long names are truncated for comparison, and a name empty after normalization matches nothing.
