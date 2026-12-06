---
name: ux-review
description: >-
  Review of the running app as its users meet it: the user experience of each task (find the case that needs me, understand it, decide, check the result) and the visual design (hierarchy, type, spacing, colour, data display), from screenshots at phone, tablet and desktop widths in both colour schemes. Proposes two or three design directions with Anthropic's frontend-design skill, built as mockups of the case page. Gives a short verdict, then ranked recommended changes; pass `verbose` for the full walk-through. Use when the user asks whether the UI is easy or pleasant to use, how it should look, for a theme or a visual refresh, or for a UX refactor plan; not for code quality (use frontend-review).
---

# UX review

Review the app the way its users meet it: as an operations or compliance reviewer working a queue of failed payments under time pressure, where a wrong click moves money. Judge what they see and do, not the code. Explain each judgement plainly, with the screenshot that shows it. The project's UI rules (`app/AGENTS.md`) are part of what you review, not the standard you review against: if a rule makes the experience worse, say so.

Don't edit committed code. Design mockups are standalone HTML files under `docs/_ux-review/mockups/` (step 4), never changes to `app/`. Never call the real model: start the case processor only with `ANTHROPIC_API_KEY=` (blank).

## 1. Understand the users and their tasks

- Read `docs/product.md` (who uses it and why), the lifecycle sections of `src/payments/README.md` and `src/cases/README.md` (the payment and case states the screens show) and `app/AGENTS.md`.
- Read `docs/_role.md` if present, for what an evaluator of this demo will look at first. It is private: don't quote it.
- Read the previous report, `docs/_ux-review.md`, if there is one, so you can mark items as new or still open.

The tasks to walk, each as the role that does it:

1. **Sign in** and land somewhere useful (ops, compliance).
2. **See what needs me**: the overview, then the queue. Can a reviewer tell at a glance what to do next, how urgent it is, and how much money is stuck?
3. **Understand a case**: the evidence, the proposal, the reasoning, the ledger preview. Can they judge the fix without reading every line?
4. **Decide**: approve, reject, edit the proposal, request info, and the blocked cases (policy, own proposal, second approval, compliance only). Is it clear what each button will do to the money, and why one is disabled?
5. **Confirm the result**: the status after deciding, the ledger transactions, the audit trail.
6. **Investigate**: ledger balances, suspense ageing and reconciliation, the audit log with filters.
7. **Engineers**: the evals page.
8. **Recover from mistakes and errors**: a refused decision, a changed proposal, an empty queue, a failed load, an unknown URL.

## 2. Capture the screens

- Start the app if it isn't running (`npm run dev`, and `ANTHROPIC_API_KEY= npm run case-processor` for cases to appear), sign in through `/login`, and click **Load demo batch** so every case state exists.
- Script the walk with Playwright (`@playwright/test` is installed; put the script in your scratchpad, not the repo). For each task's pages and states, take full-page screenshots at **390px** (phone), **768px** (tablet) and **1440px** (desktop), in light and dark (`colorScheme` on the browser context). Add 2560px for the overview and the case page.
- Save them under `docs/_ux-review/` (local only, like the report), named `<task>-<page>-<width>-<scheme>.png`. Replace the previous set.
- Look at every screenshot you cite. Don't judge a page from its code.

## 3. Assess

Each finding names the task, the screen (screenshot file) and who it slows down or misleads. Cover:

- **Usability heuristics** (Nielsen's ten), read for this tool:
  - visibility of status: case and payment status, what is in flight, whether a decision took;
  - match with the user's world: banking terms (suspense, return, resend, reason codes) explained where a reviewer needs them, no internal jargon (`return_to_sender`, `rules (rules)`);
  - user control: undo is impossible for money, so a clear confirm or a clear preview before it moves;
  - consistency: the same action looks and sits the same on every page;
  - error prevention: blocked actions say why before the click, not after;
  - recognition over recall: what the reviewer needs to decide is on the screen at once;
  - efficiency: keyboard, filters, scanning a long queue, moving to the next case after a decision;
  - minimal design: what can go, collapse or move down;
  - error messages: plain words, what happened, what to do;
  - help: where a first-time reviewer gets stuck.
- **Information design for money**: amounts aligned and in one format, signs and direction (what leaves, what enters), currency always next to the amount, totals where a reviewer would add numbers in their head, dates and ages readable.
- **Visual design**: hierarchy (what the eye hits first on each page, and is it the right thing), type scale and weights, spacing rhythm and density, alignment, colour use (status colours carry meaning and are used for nothing else), dark mode quality, consistency of panels, tables and badges, empty and loading states, the header and navigation.
- **Responsiveness and accessibility as experienced**: what a phone user can still do, focus visibility, reading order, target sizes. The automated checks (axe, the width test) already run; report what they can't see.

Separate defects (wrong or misleading), friction (slow, unclear) and polish (looks unfinished). Money-safety and misleading-state problems rank first.

## 4. Propose design directions

Load Anthropic's `frontend-design` skill with the Skill tool first. If it isn't listed, install it at user level: copy `skills/frontend-design/` (`SKILL.md` and `LICENSE.txt`) from `anthropics/skills` on GitHub into `~/.claude/skills/frontend-design/`, then load it. Follow it, read for this product rather than a marketing page: there is no hero, and the reader works a queue for hours, so density, scanning and calm status colour come first. Its "take aesthetic risk" applies to one memorable element at most, never to how money, status or a blocked action reads.

A direction is more than a palette: it is a layout, type, colour and one principle, grounded in the subject (payment orders, ISO 20022 reason codes, IBANs, postings, suspense).

- Propose **two or three directions** that differ in layout as well as look. For each, write the skill's plan: 4–6 named hex values, the typefaces and their roles (Google Fonts with their licence), the layout in a sentence or an ASCII sketch, and the principle. Then check it against the skill's list of generic defaults, and say what you changed and why.
- **Build each as a static HTML mockup** of the case page (the decision screen) with real data from a captured case, light and dark through `light-dark()`. Put it in `docs/_ux-review/mockups/<n>-<name>.html`, local only. Screenshot it at 1440px light and dark and at 390px, check that nothing scrolls sideways, then critique the screenshots as the skill asks and fix what you find.
- Keep every text and status colour pair at WCAG AA (4.5:1 for text, 3:1 for large text and UI parts) in both schemes, and say you checked it.
- Recommend one direction, or a path through them, and say how it maps onto the tokens in `app/styles/globals.css` and which components change shape.

## 5. Report

Write the report to `docs/_ux-review.md`, replacing the previous one (local only, never committed). Link screenshots by relative path so they open from the file.

The report leads with what to change. Say each thing once, lead with the point, and use plain words.

**Default** (no argument). Aim for 700–1,000 words.

1. **Summary**, at most five lines: the verdict in one sentence; grades (strong / good / mixed / weak) for task flow, decision safety, information design, visual design, responsiveness; the one change that matters most and why.
2. **Recommended changes**, the main section, in priority order under *Do now*, *Do next* and *Consider*. Each item has a title that says the change ("Show the money movement before Approve", not "Approve UX"), why in one sentence, where (task, page, screenshot, and the component file when obvious), the size (hours or days), *new* or *still open* when a previous report exists, and, where a library would do it better than hand-rolled code (a dialog, tabs, a combobox, toasts), the component to adopt (shadcn/ui on Radix fits the kit and `app/AGENTS.md`).
3. **Design directions**: the brief in two lines, then per direction its plan, the check against the defaults, the critique and its screenshots, then the recommendation.
4. **Not checked**, in one or two lines.

**Verbose** (invoked with `verbose`). As above, then the walk-through: for each task in step 1, what the user sees and does, step by step, with screenshots and the findings it produced; then a table with one row per heuristic and the columns *how this app does*, *evidence*, *severity*.
