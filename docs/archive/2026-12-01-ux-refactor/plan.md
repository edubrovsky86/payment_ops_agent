# UX refactor plan

Started 2026-12-01. Status: done, archived 2026-12-02. Goal: an operations specialist can find the next case, understand it and decide it without scrolling, translating internal names or guessing what a button does to the money. Source: the `ux-review` skill's report (local, `docs/_ux-review.md`), with the design direction made with Anthropic's `frontend-design` skill and agreed with the product owner as the mockup in this folder.

## Target design

[case-desk-mockup.html](case-desk-mockup.html), open it in a browser. Screens: [desktop](case-desk-1440-light.png), [dark](case-desk-1440-dark.png), [phone](case-desk-390-light.png), [approve step](case-desk-approve-1440-light.png), [reject step](case-desk-reject-1440-light.png).

- **Layout.** The cases list on the left: tabs for *Needs review*, *Escalated* and *Closed* with counts, then one row per case with the reference, the amount, the reason in words and the age. The case on the right: the reference and status, one sentence saying what happened, the evidence (Payment, Why the money should go back, What happened), and a decision panel beside it that stays in view. On a phone the list is its own page and the decision panel comes right after the heading.
- **Decision panel.** The fix as a sentence ("Return 18,500.00 EUR to Bluebird SAS"), who proposed it, an **Edit** button, what leaves and what enters, the approvals in one sentence ("Two operations specialists must approve this return. You would be the first."), then **Note (optional)** with **Reject** and **Approve return**. Reject switches the panel to "Why are you rejecting this?" (required) with **Cancel** and a red **Reject**.
- **Look.** Atkinson Hyperlegible Next for text and Atkinson Hyperlegible Mono for identifiers, IBANs and amounts only (Braille Institute, OFL; 0/O and 1/l can't be confused). Cobalt for the one primary action, amber for *Needs review*, red only for errors, refusals and the confirming Reject. IBANs printed in groups of four.

## Words

The interface names things as the reviewer knows them. These go in one place (`app/components/caseLabels.ts` and `ledgerLabels.ts`) and are used everywhere:

- People: *operations specialists* and *compliance specialists*, not "reviewers" or "people".
- Fixes: "Return 18,500.00 EUR to Bluebird SAS", "Resend to …", "Ask the customer for details"; never `return_to_sender`.
- Reason codes: the code with its meaning ("AC04, account closed"); in lists, the meaning alone.
- Accounts: "SEPA suspense", "Bluebird SAS"; never `suspense_sepa` or `bluebird_sas_eur`.
- Who proposed: "Proposed by the rules", "Proposed by the agent", "Proposed by Ana".
- An action keeps its name from button to confirmation: **Approve return** gives "Return approved".

## Steps

Sequential. Step 1 changes the shared look that every later step builds on, and T3.2 (`docs/tasks.md`) owns `contract/api/`, `src/server/` and `app/(signed-in)/ledger/` while it runs, so the API work waits for it. Revisit after step 2 whether steps 5 and 6 can run in parallel (they own different pages).

1. ✅ **Look and words.**
   - Tokens in `app/styles/globals.css`: the mockup's palette (light and dark), Atkinson fonts through `next/font/google`, radii. A tone for "with a person" (Escalated) that isn't red. Check every pair at WCAG AA.
   - `font-mono` only for identifiers, IBANs and amounts; the IBAN grouping as a pure, unit-tested function.
   - The label maps from *Words*, unit-tested.
   - `app/CLAUDE.md`: the colour, type and words rules.
   - Stories updated; no layout change yet.
2. ✅ **The decision panel.** A `DecisionPanel` replacing `ApprovalControls` and `LedgerPreview` on the case page:
   - the fix sentence, the posting as Leaves and Enters, and the approvals sentence, from the proposal and the dry run (all already in the API);
   - the two-step approve and reject, with the confirmation as a toast;
   - **Edit** opening the proposal editor in a dialog. Adopt shadcn/ui **Dialog** and **Sonner**, wrapped in `app/components/ui/` as `app/CLAUDE.md` asks.
   - Blocked states say why before the click (policy, own proposal, already approved, compliance only).
   - Stories for every state; the Playwright path updated.
3. ✅ **The case page around it.**
   - The heading sentence.
   - Evidence as Payment, Why the money should go back, and What happened.
   - Remittance and customer text quoted as untrusted.
   - The case's ledger transactions and audit trail collapsed below.
   - For escalated and compliance cases, the panel says why the case is with a person and offers the fix form. The compliance match details come in step 5.
4. ✅ **The cases desk** (after T3.2 merges).
   - API: `GET /api/cases` takes a page and a sort (oldest first by default) and returns counts per status and a total, so nothing is cut off silently.
   - UI: the list beside the case as a layout of `app/(signed-in)/cases/`, with tabs and plain-language rows. After a decision, the panel offers the next case in the list.
   - Phone: the list and the case as separate pages.
5. ✅ **Compliance and audit facts** (after T3.2).
   - The screening match (listed name, list, score) in the case evidence, so a compliance specialist sees what matched. `ScreeningMatch` exists in `src/screening/`; it needs a place in `evidenceBundleSchema` and the evidence builder.
   - The audit row gets the actor. The audit page shows the payment reference, not the case id, and pages its rows.
   - The ledger preview's entries carry the account id, so the decision panel names accounts by id instead of relying on `name` equal to `id` (`accountDisplayName` in `app/components/ledgerLabels.ts`).
6. ✅ **The other pages.**
   - Overview: counts link to their list; *Needs review* is the main action; *Load demo batch* becomes a secondary button.
   - Ledger: "All 6 checks reconcile" as one line that expands; transactions paged; account names in words. This page belongs to T3.2 until it merges.
7. ✅ **Close.**
   - Every gate, including the Playwright path and its width test.
   - An independent `review-invariants` review per step.
   - Run `ux-review` again as the acceptance check, and compare it with the first report.
   - Archive this folder to `docs/archive/2026-12-01-ux-refactor/`.

## Decisions made along the way

- **The queue opens on Needs review**, oldest first, 50 a page, with tabs for Needs review, Escalated, Awaiting info and Closed (new and processing cases pass quickly and have none). The tabs are links, not an ARIA tab widget, so they work without JavaScript.
- **The desk shows from `xl:` up**: the queue tab the case was opened from beside it. The page content may be 90rem wide (it was 72rem) so the queue, the facts and the decision panel fit side by side.
- **A new fix starts with no action and no confidence chosen**, so a reviewer picks both rather than accepting a default (it used to preselect the first action and "High"). Editing an existing proposal starts from its values. The network field shows only for stablecoin payments.
- **The sanctions match is screened again when a compliance case is read**, not stored in the evidence: screening is a pure function of the parties and the sample list is fixed, so this is what routed the case, without a change to stored data. A list that changes would need the match stored at routing time.

## Known limits

- On the paged ledger, a funding posting whose reversal is on an earlier page still offers "Request reversal"; the gateway refuses a second reversal, so nothing posts twice.

- A list's rows and its counts are two reads that run side by side, so a case that changes between them can make "of 107" off by one for that one page view. Both are read-only, and the next view is right.

- Proposing a fix on an escalated case replaces the "Choose a fix" panel with the decision panel, so keyboard focus returns to the top of the page. The toast announces the save. Moving focus to the new panel's heading is a small follow-up.

## Follow-ups

The acceptance run of `ux-review` (2026-12-02) found every item of the first report done except these, all small. All of them were done the same day:

- On a closed case, say what happened ("Returned 1,200.00 EUR to Acme GmbH. Approved by Rhea.") instead of "This case is closed".
- Give the per-case audit trail the audit page's words: return its rows structured, as `/api/audit` does, and reuse `auditActorText` and `auditEventText`.
- Name the customer's account in a case's own transactions (it shows the account's name, `acme_gmbh_eur`).
- On a compliance case, explain the hold once (the panel's sentence and the form's hint repeat it).
- Relative times next to absolute ones (in the case's opening sentence); the structured escalation reason on the case (`escalation` in the case API, from the latest escalation in its audit trail); queue tabs on one line beside a case (they scroll sideways inside their row).

## Out of scope

- Keyboard shortcuts (removed from the design on request).
- Visual regression baselines (issue #5).
- The evals page, which works for its readers today.
