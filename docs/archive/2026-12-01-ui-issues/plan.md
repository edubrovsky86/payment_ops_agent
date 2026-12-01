# UI issues plan

Started 2026-12-01. Goal: fix the issues in [issues.md](issues.md), and make every page work from a 320px phone to a 2560px monitor, with a test that fails when a page stops fitting.

Sequential, on one branch (`ui/issues`): the work is small, and part of it touched the case files that T2.1 (`docs/tasks.md`) was rewriting, so that part waited for T2.1 to merge. T2.1 merged while steps 1 to 3 were under way, so all steps went in together.

## What the screenshots showed

All pages, signed in as Ops with demo data, at 320, 390, 768, 1280 and 2560px:

- 768px and wider: no page is wider than the screen. At 2560 the content keeps its maximum width, which is fine.
- **Case view** is wider than the screen at 320 and 390 (399px): long unbroken values (the creditor IBAN, the evidence event id) push the evidence and reasoning panels out.
- **Overview** at 320 (333px): the large suspense balances don't fit their cards.
- **Ledger** at 320 (362px).
- **Header** at phone widths: the title, the five links and the user block stack loosely, and the links are underlined (#1, #3).

## Steps

1. ✅ **Width test.** `tests/e2e/responsive.spec.ts` signs in, loads the demo batch, and visits every page (overview, cases, a case, ledger, audit, evals, login) at 320, 390, 768, 1280 and 2560px, failing when the document is wider than the viewport. It runs in `npm run test:e2e` and CI. Storybook's toolbar already has phone, tablet and desktop presets (its defaults); a component whose layout changes with width gets a phone story. `TESTING.md` and `app/CLAUDE.md` say so.
2. ✅ **Nav bar (#1, #3).** No underlines; a modern bar with a clear current item, hover and focus states, styled from `aria-current`. At phone widths it fits in one row that scrolls sideways inside the bar, not the page. Stories for the current item and a phone width.
3. ✅ **Overview and ledger at 320px.** Long values wrap or shrink to fit; tables keep scrolling inside `DataTable`.
4. ✅ **After T2.1 merges:** the case view at phone widths (#2: long ids and IBANs wrap), then the reviewer note (#4, which T2.1 already fixed) and the author's own proposal (#5).
5. ✅ **Close.** Every gate, including integration and Playwright, an independent `review-invariants` review (no bugs; two nits fixed), the pages opened with `npm run dev` at each width, then this folder moved to `docs/archive/2026-12-01-ui-issues/`.

## Found along the way (not fixed here)

The gateway matches a proposal's author with its approver by normalized name (NFKC, trimmed, lowercase), but earlier approvals by exact name (`UNIQUE (proposal_id, reviewer)` and the repository's lookups). So "Ana" and then "ana" can give both approvals of a dual-approval fix. The UI's new hint is stricter, so it misleads nobody, but the gateway needs a normalized reviewer key (a migration and an integration test), or the limit written down in `docs/decisions.md`. Decided: written down as an accepted demo limit (§11), since the login is a mock and anyone can type any name.

