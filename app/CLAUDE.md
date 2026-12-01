# Front end (`app/`)

React 19 with the Next.js App Router, served by the Express server, styled with Tailwind CSS v4 and built component-first in Storybook. These rules add to the root `CLAUDE.md`.

## Data

- **Pages stay thin and get data from `/api`** through the typed client in `app/api-client/`. Server Components call it on the server and forward the session cookie. There are no Next route handlers or Server Actions.
- **Import only `contract/`** (API schemas, money, ids, shared enums), never `src/`. Next bundles `app/` separately, so importing a service would create a second copy with its own database pool. Lint enforces this. The one exception is `app/api-client/serverApiClient.ts`, which reads `src/config/env`.
- **Parse API responses and form input with Zod** before use. Business rules stay in `src/`, not in components.
- **Money is shown from integer minor units through `formatMoney`**, never a JS `number`.
- **No optimistic updates for decisions that move money.** The UI shows what the gateway actually decided: after a mutation, `router.refresh()` re-renders from the server.

## Component-driven development

Build from the bottom up: UI kit component, then feature component, then page. Each component is built and checked on its own in Storybook before a page uses it.

- **Every component in `app/components/ui/` and every feature component has a story file** (`Name.stories.tsx` next to `Name.tsx`) with one story per state a user can see: each variant, and loading, empty, error, disabled and busy where they apply. Stories use fixtures built from the `contract/` types (money as `bigint` minor units), not hand-typed JSON.
- **Presentational components take data as props.** The thin Server Component that fetches (`CaseQueueSection`) gets no story. The component it renders (`CaseTable`) does. A client component that calls the API gets a mock `ApiClient` through the Storybook decorator that wraps `ApiClientProvider`. It never gets a real network.
- **Stories are tests.** The Storybook Vitest addon runs every story as a render test in a real browser, in both colour schemes, and the a11y addon fails a story with an axe violation. Interactive behaviour (Reject stays disabled until a note is typed, Approve shows why it is blocked) is a `play` function on a story, asserting through roles and labels as a user would.
- **Pure logic stays out of components** and keeps its plain `*.test.ts` unit tests (reducers, form values, filters, labels).

## Components

- **Server Components by default.** Add `'use client'` only for state, effects, browser APIs or event handlers the component attaches itself (as `Button` does; a Server Component can't render one), and keep those components small and low in the tree.
- **Signed-in pages live in the `(signed-in)` route group.** Its `layout.tsx` renders the shell once, its `loading.tsx` shows at once on navigation, and its `error.tsx` keeps the shell when a page fails. Every page exports `metadata` with a title.
- **Don't let slow data hold the page.** Wrap each slow section in `<Suspense>` with a fallback. Start independent fetches in parallel (create the promises before awaiting), and wrap per-request reads used in several places (the session) in `React.cache`. Every list view has loading, empty and error states.
- **Semantic HTML, plus a small UI kit.** Feature components write semantic HTML directly (`<section>`, `<ul>`, `<dl>`, `<p>`) and style it with Tailwind utilities. Choose the element for its meaning, not its look. `app/components/ui/` holds the components that add behaviour, accessibility wiring or a shared look: `Button`, `Field`, `Fieldset`, `Radio`, `TextInput`, `TextArea`, `Select`, `DataTable`, `Heading`, `Panel`, `Badge`, `Quote`, `StatusRegion`, `AlertRegion`, `Dialog` (Radix UI) and `Toaster` (Sonner, with `notify`). Use them instead of raw `<button>`, `<input>`, `<select>`, `<textarea>`, `<table>` and `<h1>`–`<h6>`. Lint forbids those tags outside `ui/` and runs `jsx-a11y`'s recommended rules everywhere.
- **Kit components accept the native props of the element they render** (`ComponentProps<'button'>`), spread them through, and take `ref` as an ordinary prop (no `forwardRef`). Required semantics stay required: a `Button` always has an explicit `type`. A disabled `Button` stays focusable (`aria-disabled`) and ignores activation, so point its `aria-describedby` at the reason it can't be used.
- **For dialogs, menus, comboboxes or tabs**, use a headless library (React Aria Components or Radix UI) wrapped in a `ui/` component and styled with Tailwind. Don't hand-roll focus management.
- **A component does one thing.** Split it when it mixes data loading, state and layout, or its JSX gets deep. Prefer composition (`children`, slot props) to a growing list of boolean props. More than 3 props, or two of the same type, take one typed props object.
- **Typed props** with branded types for ids and amounts.
- **Extract on the third use, or on the second if it carries behaviour or accessibility wiring.** Search for an existing component, hook or class pattern first.
- **Confirm a decision with a toast** (`notify`), not text inside the form: the page refreshes after a decision and the form may be gone. The toast uses the words of the button that caused it (**Approve return** gives "Return approved…").
- **Accessibility:** semantic elements, labelled controls, keyboard-reachable actions (especially approve and reject), hints linked with `aria-describedby`, and messages in a region that is always present and whose text changes: `StatusRegion` for progress and results, `AlertRegion` for an action's error. `ErrorState` has no role of its own; pass `role="alert"` where it replaces a section that failed to load.

## Hooks and state

- **Components render; logic goes in hooks and functions.** Fetching and state transitions go in small custom hooks with one concern each (`useReviewDecision`). Pure computation goes in plain functions that are easy to unit-test. Reducer states and events are discriminated unions.
- **The React Compiler is on.** Don't write `useMemo`, `useCallback` or `memo` by default. Add one only with a comment saying what measured problem it fixes. Code must follow the Rules of React (pure render, no mutation of props or state); the `react-hooks` lint enforces them.
- **Forms use React 19 form actions on the client**: `<form action={fn}>` with `useActionState` for the result and `useFormStatus` for the pending state of the submit button. These are client functions, not Server Actions. Keep a reducer where it carries real logic (idempotent retries).
- **A form with controlled selects keeps `onSubmit`** and starts its work with `startTransition` (as `ProposalEditor` does). React resets a form after its action, and a controlled select resets to its first value, so after a failed submit it would show a different choice from the state.
- **`useTransition`** for async work started outside a form. Its `isPending` replaces hand-written `busy` flags.
- **Effects only synchronize with something outside React** (a subscription, a timer, the DOM). Derive values during render instead of copying them into state, reset state with a `key`, and handle user events in the event handler, not in an effect.
- **Read context and promises with `use`.** A Server Component may pass a promise to a client component, which reads it with `use` inside `<Suspense>`.
- **Lists have stable keys from ids**, never the array index.
- **State:** local, lifted or a small focused context. No Redux or global store unless context truly isn't enough.

## Words

The interface uses the reviewer's words, not the system's. People are *operations specialists* and *compliance specialists*. A fix is a sentence about money and people ("Return 18,500.00 EUR to Bluebird SAS"), never an enum (`return_to_sender`). A reason code comes with its meaning ("Account closed (AC04)"). Accounts show names ("SEPA suspense", the customer), never ids. The labels live in `app/components/caseLabels.ts` and `ledgerLabels.ts`; the case page's sentences are pure, tested functions in `app/(signed-in)/cases/decisionSummary.ts` and `caseNarrative.ts`.

## Styling

- **Tailwind CSS v4, configured in CSS.** The one global stylesheet, `app/styles/globals.css`, imports Tailwind and holds the design tokens in `@theme`. There is no `tailwind.config.js`, and there are no CSS Modules, Sass or CSS-in-JS.
- **Type.** Atkinson Hyperlegible Next for all text, self-hosted from `@fontsource-variable`. `font-mono` (Atkinson Hyperlegible Mono) only for references, IBANs and amounts, where 0/O and 1/l must not be confused: `MoneyText`, account numbers (printed in groups of four with `accountNumberGroups`), case references.
- **Colour carries meaning.** Accent (cobalt) for the one main action on a screen and the decision panel's outline; warning (amber) for work waiting on the reader; attention (violet) for a case with a person; danger (red) only for errors, refusals and the button that confirms a destructive action. Money leaving an account is not an error, so it isn't red.
- **Tokens only.** Colours, radii, font sizes and fonts are semantic theme variables (`bg-surface`, `text-muted`, `border-border`, `bg-danger-subtle`). Tailwind's default palette is turned off, so `bg-blue-500` doesn't exist. Spacing uses Tailwind's default scale. Lint rejects unknown classes and arbitrary values (`p-[13px]`, `text-[#333]`). Add a token instead.
- **Dark mode comes from the tokens**: each colour token is a `light-dark(light, dark)` pair and the page sets `color-scheme: light dark`, so it follows the OS (Storybook overrides it with `data-color-scheme`). Components don't write `dark:` variants for colour.
- **Preflight is on.** Elements have no browser margins, list bullets or heading sizes, and form controls inherit the font, so a component sets the spacing and type it needs with utilities. The few global element styles (`body`, `a`, `:focus-visible`) live in `@layer base`, so any utility on an element overrides them.
- **Space with `gap`.** A parent's `flex` or `grid` with `gap-*` sets the space between its children (the page's `<main>` and `Panel` do); children don't carry outer margins. Use the spacing scale in whole or half steps.
- **Class strings are complete literals.** Tailwind finds classes by scanning the source, so never build one by concatenation (`` `text-${tone}` ``). Variants are an `as const` map from variant to full class string, as in `Button`.
- **Merge classes with `cn`** (`clsx` plus `tailwind-merge`, in `app/components/ui/classNames.ts`) wherever a component combines its own classes with a `className` from its caller, so the caller's class wins.
- **The component is the unit of reuse**, not a CSS class. No `@apply` in components. A custom `@utility` in `globals.css` is for a pattern that is not a component (rare). The one shared class string is `SURFACE_CLASS` (in `ui/Panel.tsx`), the bordered box that panels, the empty, loading and error states, and feature forms and cards sit in; it is a class, not a component, because those boxes are different elements (`section`, `form`, `li`, `details`).
- **Class order is sorted by Prettier** (`prettier-plugin-tailwindcss`). Don't sort by hand.
- **Responsive, from the smallest phone to the widest monitor.** Every page works from 320px wide to 2560px: no horizontal page scroll, nothing cut off or overlapping (WCAG 1.4.10 reflow). Write mobile-first: the base classes are for the narrowest screen, and `sm:`, `md:` and `lg:` add layout as space grows. Wide tables scroll inside `DataTable`. Use container queries (`@container`, `@md:`) for components that sit in panels of different widths. A change isn't done until it has been checked at phone, tablet and desktop widths (see `TESTING.md`).
