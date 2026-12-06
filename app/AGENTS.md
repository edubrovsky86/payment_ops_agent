# Front end (`app/`)

React 19 with the Next.js App Router, served by Express, styled with Tailwind CSS v4 and built component-first in Storybook. These rules add to the root `AGENTS.md`.

## Data

- **Pages stay thin and get data from `/api`** through the typed client in `app/apiClient/`. Server Components call it on the server and forward the session cookie. No Next route handlers or Server Actions.
- **Import only `contract/`**, never `src/`: Next bundles `app/` separately, so a service import would create a second database pool. The one exception is `app/apiClient/serverApiClient.ts`, which reads `src/config/env`.
- **Parse API responses and form input with Zod.** Business rules stay in `src/`, not in components.
- **Show money from minor units through `formatMoney`**, never a JS `number`.
- **No optimistic updates for decisions that move money.** After a mutation, `router.refresh()` shows what the gateway decided.

## Stories

Build bottom up (kit component, feature component, page), each checked in Storybook before a page uses it. A component's tests are its stories.

- **Every kit and feature component has a story file** (`CaseTable.stories.tsx` next to `CaseTable.tsx`) with one story per state a user can see: each variant, and loading, empty, error, disabled and busy where they apply. A component rendered only inside a parent (`ApproveStep` in `DecisionPanel`, a table row) is covered by the parent's stories; one story file may cover one kit family (`FormControls.stories.tsx`). A thin fetching Server Component (`CaseQueueSection`) gets no story; what it renders (`CaseTable`) does.
- **Stories are tests:** each renders in a real browser in both colour schemes (the `stories` and `stories-dark` projects), runs its `play` function, and fails on any axe violation (`a11y: { test: 'error' }`). Behaviour is a `play` function that acts and asserts through roles and labels, as a user would.
- **Pure logic stays out of components** (reducers, form values, filters, labels), as plain functions with `*.test.ts` unit tests in `__tests__/`.
- **Presentational components take data as props.** Mock API calls per story with `parameters: mockApiClient({ ... })` (`.storybook/mockApiClient.ts`), never a real network. An unmocked call rejects and names the method.
- **Reset spies and held promises in `beforeEach`.** A spy is declared at module level (`parameters` need it), and each story that uses it resets it and sets its answer in `beforeEach`:

  ```typescript
  export const Rejecting: Story = {
    parameters: mockApiClient({ rejectCase: rejectSpy }),
    beforeEach: () => {
      rejectSpy.mockReset()
      rejectSpy.mockResolvedValue(closed)
    },
    play: async ({ canvas, userEvent }) => { ... },
  }
  ```

  To check a pending state, `beforeEach` sets an implementation that keeps the promise's `resolve`, and `play` calls it after the check.

- **Build fixtures from the `contract/` types** (money as `bigint`), never hand-typed JSON. One shared through the contract lives in `contract/**/__tests__/` as `*Fixture.ts`; one used by a single feature lives next to it as `*Data.ts`.
- **A component whose layout changes with width gets a phone story** (`globals: { viewport: { value: 'mobile1' } }`, as `AppShell`'s `Phone`).

## Components

- **Server Components by default.** `'use client'` only for state, effects, browser APIs or event handlers the component attaches itself; keep those small and low in the tree.
- **Signed-in pages live in the `(signedIn)` route group**, whose `layout.tsx`, `loading.tsx` and `error.tsx` keep the shell. Every page exports `metadata` with a title.
- **Slow data doesn't hold the page.** Wrap each slow section in `<Suspense>`, start independent fetches before awaiting, and wrap per-request reads used in several places (the session) in `React.cache`. Every list view has loading, empty and error states.
- **Semantic HTML plus a small kit.** Feature components write semantic HTML styled with utilities, choosing elements for meaning. `app/components/ui/` holds what adds behaviour, accessibility wiring or a shared look; use it instead of the raw elements it wraps.
- **Kit components accept the native props of their element** (`ComponentProps<'button'>`), spread them, and take `ref` as a prop (no `forwardRef`). A `Button` always has an explicit `type`. A disabled `Button` stays focusable (`aria-disabled`), ignores activation, and points `aria-describedby` at the reason.
- **Dialogs, menus, comboboxes and tabs** use a headless library (React Aria Components or Radix UI) wrapped in a `ui/` component. Don't hand-roll focus management.
- **One component per file**, named after it (`ApproveStep.tsx` exports `ApproveStep`), with its props type and what only it uses above it. A parent and the sub-components split out of it share a directory named for the parent (`review/decisionPanel/`).
- **A component does one thing.** Split it when it mixes data loading, state and layout. Prefer composition (`children`, slots) to boolean props. More than 3 props, or two of the same type, take one typed props object.
- **Components are small.** Break out each part with its own concern into its own component and file: a table's header and its row are `AuditTableHead` and `AuditTableRow`, grouped with `AuditTable` in `auditTable/`.
- **JSX shows names, not computation.** Compute values (function calls, lookups, ternaries and `??` that pick a value, template strings, handlers) into named consts above the `return` and render `<Cell>{action}</Cell>`, not `<Cell>{row.action ? FIX_ACTION_LABEL[row.action] : '-'}</Cell>`. Fixed text (headers, captions, placeholders) is a module-level const above the component; a set of them is an `as const` list or map (`AUDIT_COLUMNS`). No conditionals in the returned JSX either: an element shown or chosen by a condition is a named const above the `return` (`const networkField = onStablecoin ? <Field …/> : null`, rendered as `{networkField}`), or its own component when it is more than a few lines. Inline are fine: `.map` over a list, and props passed through.
- **Typed props** with branded types for ids and amounts.
- **Extract on the third use**, or the second if it carries behaviour or accessibility wiring. Search for an existing one first.
- **Confirm a decision with a toast** (`notify`), since the form may be gone after the refresh. The toast echoes its button (**Approve return** gives "Return approved…").
- **Accessibility:** keyboard-reachable actions (especially approve and reject), hints linked with `aria-describedby`, and messages in an always-present region whose text changes: `StatusRegion` for progress and results, `AlertRegion` for an action's error. `ErrorState` has no role; pass `role="alert"` where it replaces a section that failed to load.

## Hooks and state

- **Components render; logic goes in hooks and functions.** Fetching and state transitions go in small single-purpose hooks (`useReviewDecision`), pure computation in plain functions. Reducer states and events are discriminated unions.
- **The React Compiler is on.** No `useMemo`, `useCallback` or `memo` unless a comment names the measured problem it fixes.
- **Forms use React 19 client form actions**: `<form action={fn}>` with `useActionState` and `useFormStatus`. Keep a reducer where it carries real logic (idempotent retries).
- **A form with controlled selects keeps `onSubmit`** and uses `startTransition` (as `ProposalEditor` does): React resets a form after its action, which would reset the select after a failed submit.
- **`useTransition`** for async work outside a form, instead of hand-written `busy` flags.
- **Effects only synchronize with something outside React.** Derive values during render, reset state with a `key`, and handle events in handlers.
- **Read context and promises with `use`**; a Server Component may pass a promise to a client component inside `<Suspense>`.
- **List keys come from ids**, never the array index.
- **State is local, lifted or a small context.** No Redux or global store.

## Words

The interface uses the reviewer's words, not the system's. Users are _operations specialists_ and _compliance specialists_. A fix is a sentence about money and people ("Return 18,500.00 EUR to Bluebird SAS"), never an enum. A reason code comes with its meaning ("Account closed (AC04)"). Accounts show names, never ids. Labels live in `app/components/labels/`; the case page's sentences are tested pure functions beside the components that use them.

## Styling

- **Tailwind CSS v4, configured in CSS:** `app/styles/globals.css` holds the design tokens in `@theme`. No `tailwind.config.js`, CSS Modules, Sass or CSS-in-JS.
- **Type.** Atkinson Hyperlegible Next for text. `font-mono` (Atkinson Hyperlegible Mono) only where 0/O and 1/l must not be confused: amounts (`MoneyText`), account numbers (in groups of four, `accountNumberGroups`), case references.
- **Colour carries meaning.** Accent (cobalt) for the one main action and the decision panel's outline; warning (amber) for work waiting on the reader; attention (violet) for a case with a person; danger (red) only for errors, refusals and confirming a destructive action. Money leaving an account isn't red.
- **Tokens only.** Colours, radii, font sizes and fonts are semantic theme variables (`bg-surface`, `text-muted`); Tailwind's default palette is off. Spacing uses Tailwind's scale, in whole or half steps. Need a new value? Add a token.
- **Dark mode comes from the tokens** (`light-dark()` pairs, `color-scheme: light dark`). No `dark:` variants for colour.
- **Preflight is on**, so components set their own spacing and type. Global element styles live in `@layer base`.
- **Space with `gap`** on the parent's `flex` or `grid`; children carry no outer margins.
- **Class strings are complete literals**, never concatenated (`` `text-${tone}` ``), since Tailwind scans the source. Variants are an `as const` map to full class strings, as in `Button`.
- **Merge with `cn`** (`app/components/ui/classNames.ts`) when a component takes a caller's `className`, so the caller's class wins.
- **The component is the unit of reuse**, not a CSS class: no `@apply` in components, a custom `@utility` only for a non-component pattern (rare). The one shared class string is `SURFACE_CLASS` (`ui/Panel.tsx`), the bordered box used on different elements.
- **Responsive from 320px to 2560px:** no horizontal page scroll, nothing cut off or overlapping (WCAG 1.4.10). Mobile-first, adding layout with `sm:`, `md:`, `lg:`. Wide tables scroll inside `DataTable`. Use container queries for components in panels of different widths. `tests/e2e/responsive.spec.ts` catches sideways scroll on every page; check phone, tablet and desktop widths by eye before done.
