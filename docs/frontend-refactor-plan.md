# Front-end refactor plan

Bring `app/` in line with the new rules in [app/CLAUDE.md](../app/CLAUDE.md): Tailwind CSS v4 instead of CSS Modules, a small `ui/` kit with semantic HTML everywhere else, Storybook stories for every component, and React 19 practice (React Compiler, form actions, `useTransition`, `use`). No API, data or behaviour change beyond the accessibility fixes the new rules require. Archive this file to `docs/archive/<start date>-frontend/` when the work has merged.

## Starting point

| Measure | Now |
|---|---|
| CSS Module files (+ generated `.d.ts`) | 47 (~630 lines) |
| Primitives / feature files importing them | 17 / 50 |
| Wrapper imports that become plain HTML (`Text`, `Box`, `List`, `Form`, `Stack`, `DescriptionList`, `Landmarks`, `Disclosure`) | ~55 |
| Component stories / component tests | 0 / 0 |
| `useCallback` / `useMemo` in hooks | in 6 hooks |
| Pages with a `<title>` | 0 |

## Rules for every task

- **Same gates as any change**, plus `npm run test:stories` once it exists, the Playwright path, the screenshot check (below), and opening every page touched with `npm run dev` in light and dark mode.
- **Looks the same.** Each migrated screen should match the current one in spacing, colour and type. Differences are bugs, unless the task says otherwise.
- **Independent review per branch, by one reviewer.** A single reviewer agent that writes no code reviews every branch of the refactor in turn (continued with `SendMessage`, not restarted). It runs `review-invariants` on each diff, checks it against `app/CLAUDE.md`, and looks for inconsistency across branches (the same thing built or styled two ways). Findings go back to the implementer, and a branch merges only when none are open. If the reviewer's context grows too long, a fresh reviewer takes over with a summary of the findings so far.
- **The Playwright path is the behaviour guard.** It must pass unchanged. Change it only where the plan says so (the 404 page).
- **Each task gets the independent `review-invariants` review before merge.**
- **A rule that turns out wrong mid-task gets reported**, and `app/CLAUDE.md` changes first.

## Order

Phase 1 is shared ground (tooling, the kit, the shell, route moves), so it runs **sequentially** on one branch at a time. Phase 2 splits by feature directory: each part owns its files and needs no shared change, so it runs **in parallel** (3 worktrees with the `orchestrate` skill; agreed). Phase 3 removes the old styling and touches everything, so it is sequential.

### Phase 0: screenshot baseline (one-off, before any change)

- A script in the scratchpad, not the repo, starts the app on a freshly seeded database and signs in as each role the pages need. It takes a full-page Playwright screenshot of every page in light and dark mode: overview, cases, a case detail with an open proposal, ledger, audit, evals, login, and the 404 page.
- Timestamps, generated ids and other values that change from run to run are masked.
- After each phase (and each Phase 2 part, before merge), the same script runs again and diffs against the baseline. Any difference is either fixed or explained in the task handoff (for example the new page titles, or the Preflight switch in Phase 3).
- The images and the script are deleted when Phase 3 merges. Nothing is committed.

### Phase 1: foundation (sequential)

**1a. Tooling**
- Add `tailwindcss`, `@tailwindcss/postcss` and `postcss.config.mjs`. Create `app/styles/globals.css` with the tokens from `tokens.css` moved into `@theme` under Tailwind's namespaces:
  - `--color-*: initial` first, so the default palette is gone. Then semantic colours (`surface`, `muted`, `border`, `accent`, `danger`, `danger-subtle`, …), each a `light-dark()` pair so the app follows the OS and Storybook can toggle the scheme.
  - Font sizes under Tailwind's own names (`--text-sm`, `--text-base`, `--text-lg`, `--text-xl`), so `tailwind-merge` recognises them without extra config. The same goes for radii.
  - Spacing: Tailwind's default scale already matches `--space-1..6` (1, 2, 3, 4, 6, 8).
- **During migration, import only Tailwind's theme and utilities, not Preflight**, so screens still on CSS Modules don't shift. Preflight is switched on in Phase 3.
- `prettier-plugin-tailwindcss`. `eslint-plugin-better-tailwindcss` with: no unregistered classes, no conflicting or duplicate classes, and a restricted-classes pattern that bans arbitrary values.
- Replace the blanket raw-element lint rule with the narrow one (`button`, `input`, `select`, `textarea`, `table`, `h1`–`h6` only inside `app/components/ui/`). Turn on `jsx-a11y` recommended.
- React Compiler: `reactCompiler: true` in `next.config.ts` plus `babel-plugin-react-compiler`, and `eslint-plugin-react-hooks` with its compiler rules. Check how much slower `npm run build` gets and note it in the task handoff.
- Add `clsx`, `tailwind-merge` and `cn` in `app/components/ui/classNames.ts`.

**1b. Storybook**
- `@storybook/nextjs-vite`, `@storybook/addon-vitest`, `@storybook/addon-a11y`. `.storybook/preview.tsx` imports `globals.css` and toggles dark mode. A decorator provides `ApiClientProvider` with a mock `ApiClient` per story.
- A `stories` Vitest project (browser mode, Chromium, already installed for Playwright), plus scripts `storybook`, `build-storybook` and `test:stories`. Add `test:stories` to the pre-commit hook and CI. a11y violations fail the test.
- Story fixtures come from the existing test fixtures (`app/cases/__tests__/caseDetailData.ts`, `proposalFormData.ts`), moved next to the components that use them.

**1c. The `ui/` kit**
- Move `primitives/` to `ui/`. Rewrite the kept components in Tailwind, taking native props and `ref`:
  - `Button`, `Field`, `Fieldset`, `Radio`, `TextInput`, `TextArea`, `Select`, `DataTable` and its cells, `Heading`, `Panel`, `Quote`.
  - A new `Badge` with a `tone` prop that replaces the duplicated badge styles in `StatusBadge`, `HardGateBadge`, `RoleBadge` and `ConfidenceBadge`.
- **Fixes that come with it:**
  - `Field` puts its hint outside the `<label>` and links it with `aria-describedby`.
  - `DataTable` scrolls horizontally inside a wrapper.
- A story for each kit component, covering every variant and the disabled and error states.
- `Box`, `Stack`, `Text`, `Strong`, `Code`, `List`, `Landmarks`, `Form`, `DescriptionList` and `Disclosure` **stay as they are for now** (marked deprecated in TSDoc). Phase 2 inlines their uses, and Phase 3 deletes them.

**1d. Shell and routes**
- `app/(signed-in)/` route group:
  - `layout.tsx` renders `AppShell` once, with a metadata title template, and pages stop wrapping themselves in `AppShell`.
  - `loading.tsx`.
  - `metadata` on every page, with `generateMetadata` for the case reference.
- `not-found.tsx` inside the shell. Update the one Playwright assertion on the default 404 text.
- Inside `AppShell`, the session-dependent nav sits behind its own `<Suspense>`, and `getSession` is wrapped in `React.cache`.
- Migrate the shared components in `app/components/`: `AppShell`, `NavBar`, `PageHeader`, `MoneyText`, `LoadingState`, `EmptyState`, `ErrorState`, `StateMessage`, `FilterSelect`, `LogoutButton`. Each gets Tailwind classes and a story.
- `error.tsx` also calls `router.refresh()` on retry.

### Phase 2: feature areas (parallel, 3 parts)

Each part does the same things to the directories it owns:
1. Replace each `*.module.css` with utilities, and delete the module and its `.d.ts`.
2. Inline the deprecated wrappers as semantic HTML.
3. Add a story per component, with `play` functions for interactive behaviour.
4. Modernise the hooks: drop `useCallback` and `useMemo`, use form actions with `useActionState` and `useFormStatus`, and use `useTransition` in place of `busy` flags. Keep the reducers that carry idempotent-retry logic.
5. Put status messages in always-present `role="status"` regions.

| Part | Owns | Notable |
|---|---|---|
| **A. Cases** | `app/(signed-in)/cases/**` | The largest (14 components, 5 hooks). Stories with `play` for `ApprovalControls` (Reject disabled until a note is typed; Approve shows its blocked reason; sending, then recorded; failure alert), `ProposalEditor` (fields follow the action; invalid shows an alert) and `CustomerReplyForm`. Fetch the case's transactions in parallel with the case. |
| **B. Overview and login** | `app/(signed-in)/page.tsx` + `overview/**`, `app/login/**` | `LoginForm` moves to a form action. `DemoBatchControl` uses `useTransition`. |
| **C. Evals, ledger and audit** | `app/(signed-in)/evals/**`, `ledger/**`, `audit/**` | Mostly tables and panels. `EvalsSection` uses `settleCall`. |

### Phase 3: cleanup (sequential)

- Delete the deprecated wrappers, `tokens.css`, `shared.module.css` (its `button`, `dataTable`, `field` and `visuallyHidden` classes are already unused after F1b), `typed-css-modules`, the `css:types` script and its use in `build` and `type-check`, plus Stylelint and its config. The remaining CSS is `globals.css` alone, which the Tailwind lint and Prettier cover.
- Switch to the full `@import "tailwindcss"` (Preflight on) and fix whatever shifts. Then drop the explicit font classes on `Button` and the form controls (`font-sans text-base leading-normal` and similar), which stand in for `font: inherit` until Preflight is on.
- Shared pieces found during Phase 2, then replace the local copies in all three feature areas:
  - an `AlertRegion` kit component (always mounted, `role="alert"`, takes no space while empty), with `ErrorState` losing its built-in role (a prop adds it back where it renders on load); `LogoutButton`, `RunMockEvalsButton` and any F2A/F2B copies use it;
  - one shared surface style for the bordered box (`rounded-md border border-border bg-surface p-4`, now repeated in `Panel`, `EmptyState`, `ErrorState` and several feature components): a `SURFACE_CLASS` in `ui/Panel.tsx` or a `ui/Surface` component;
  - after Preflight, sweep out the margin resets (`my-0`, `mt-0 mb-2`, …) that only stood in for it, and give explicit margins to the `<p>` elements that relied on browser defaults;
  - small items: `RunMockEvalsButton`'s status ternary as a named function, its story's module-level spy moved into `beforeEach`, `EvalScoreTable`'s surface class on the scroll wrapper instead of the `<table>`, the `DemoBatchStateType` example in `docs/coding-style.md`.
- More from the F2A review: a `--grid-template-columns-facts: max-content 1fr` token so `FactList` becomes a grid (and the case columns can switch at their old 41rem if a container token allows it); one surface style also covers `ApprovalControls`, `CustomerReplyForm`, `ProposalEditor`, `SuspenseBalanceCard`, `TransactionList`, `EvalFailureList`, `EvalScoreTable`; story mocks with call state move from module level into `beforeEach` in all three areas.
- Reword the form-actions rule in `app/CLAUDE.md`: React resets a form after its action, which snaps controlled selects back, so a form with controlled selects keeps `onSubmit` with `startTransition` (as `ProposalEditor` does).
- Install hooks in every new worktree (`npm run prepare` after `npm ci --ignore-scripts`): write it into the `orchestrate` skill.
- Fixture rule (write it into `TESTING.md`): fixtures shared through the contract stay in `contract/**/__tests__`, fixtures used by one feature live next to it. Names: `*Fixture.ts` in `contract/`, `*Data.ts` next to a feature.
- Add an `@axe-core/playwright` scan on every page the end-to-end path visits.
- Update the docs:
  - root `CLAUDE.md`: the `lint` command comment, the lint list and the Storybook commands;
  - `README.md` directory table;
  - `TESTING.md`: stories as component tests, and when to write a story versus a `*.test.ts`;
  - `docs/coding-style.md`: an example of a variant class map;
  - a new entry in `docs/decisions.md`: Tailwind v4 and a small kit, why the blanket ban was dropped, why Storybook;
  - the `frontend-review` skill, which assumes CSS Modules.
- Delete `docs/_frontend-review.md` items that are now done, or note it as superseded.

## Done when

- No `.module.css` remains, and lint passes with the narrow ban, `jsx-a11y` and the Tailwind rules.
- Every `ui/` and feature component has stories, and `test:stories` passes with no axe violations.
- The Playwright path passes with axe scans, and every page has a title.
- Every page looks as before in light and dark mode under `npm run dev`.

## Decided

- **Phase 2 runs in parallel**, 3 worktrees.
- **A one-off screenshot check** (Phase 0) instead of permanent visual regression. Committed baselines for stories can be added later if the UI starts changing often.
