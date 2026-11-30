# pseudonym
Pure pseudonymization (docs/plan.md, Phase 4): what lets an LLM see a case without seeing personal data or account identifiers.

Concepts and entry points:
- `buildTokenMap(bundle)` builds the `TokenMap` of a case as a pure function of its `EvidenceBundle`, so it is never stored. Structured fields get field tokens (`[NAME:debtor]`, `[IBAN:creditor]`); hits in free text get numbered tokens (`[EMAIL:message#1]`).
- `tokenizeEvidence(bundle, tokens)` returns a bundle of the same shape without personal data. `tokens.resolve` is the server-side lookup for agent tools, `tokens.kindOf` gives a token's kind, `tokens.tokenizeText` tokenizes tool results (values the case does not know become `[KIND:redacted]`).
- `detokenizeProposal` lives in `gateway`, which owns `Proposal`, and uses this module's token map.

Rules enforced:
- Detection works on a folded copy of the text (case, accents, invisible characters, look-alike letters and digits, dashes), so spelling tricks do not matter, and the hit is mapped back to the original text. It covers IBANs, card numbers, wallet addresses, emails, long identifier-like runs, and the names and accounts the bundle holds. Overlapping hits become one token so no fragment is left. Over-redaction is accepted; under-redaction is the failure to avoid.
- Text written like a token in free text is defused, so customer text never reads as a real token.
- Each free-text field is scanned in full, then cut at `MAX_FREE_TEXT_LENGTH` and marked, so a cut never falls inside an identifier. All patterns are bounded; a performance test checks hostile inputs.
- Structured numeric fields (amounts, dates, ids, reason codes) pass through, and a party's `network` is a bounded slug that still goes through the free-text scan.
- Detokenizing accepts tokens only where they belong (a name token for the creditor name; IBAN, wallet or account tokens for the creditor account); anything else throws `TokenNotAllowedError` or `UnknownTokenError`, which the gateway turns into an escalation.

The detection is best effort (see docs/decisions.md for the accepted limits, for example transliterated names, obfuscated emails and abbreviated addresses).

Depends on: cases (`EvidenceBundle`), rails (`Party`), errors.
