# pseudonym

Lets an LLM see a case without personal data or account identifiers (docs/decisions.md, section 6). Pure.

- **The token map is never stored**: it is a pure function of the case's evidence. Fields get field tokens (`[NAME:debtor]`), free-text hits numbered ones (`[EMAIL:message#1]`), and values in tool results the case doesn't know become `[KIND:redacted]`.
- **Spelling tricks don't matter.** Detection runs on a folded copy (case, accents, invisible characters, look-alike letters and digits, dashes) and maps hits back to the original. It covers IBANs, card numbers, wallet addresses, emails, long identifier-like runs, and the bundle's names and accounts.
- **Over-redaction is accepted; under-redaction is the failure to avoid.** Overlapping hits become one token so no fragment is left.
- **Fake tokens are defused**, so customer text never reads as a real token.
- **Free text is scanned in full, then cut** at `MAX_FREE_TEXT_LENGTH`, so a cut never falls inside an identifier. All patterns are bounded; a performance test checks hostile inputs.
- **Amounts, dates, ids and reason codes pass through.**
- **Detokenizing accepts tokens only where they belong** (a name token in the creditor name, an account token in the creditor account); anything else escalates.

Detection is best effort; docs/decisions.md lists the accepted limits (transliterated names, obfuscated emails, abbreviated addresses).
