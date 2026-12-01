# Front end (`app/`)

React with the Next.js App Router, served by the Express server. These rules add to the root `CLAUDE.md`.

## Data

- **Pages stay thin and get data from `/api`** through the typed client in `app/api-client/`. Server Components call it on the server and forward the session cookie. There are no Next route handlers or Server Actions.
- **Import only `contract/`** (API schemas, money, ids, shared enums), never `src/`. Next bundles `app/` separately, so importing a service would create a second copy with its own database pool. Lint enforces this. The one exception is `app/api-client/serverApiClient.ts`, which reads `src/config/env`.
- **Parse API responses and form input with Zod** before use. Business rules stay in `src/`, not in components.
- **Money is shown from integer minor units through `formatMoney`**, never a JS `number`.

## Components

- **Server Components by default.** Add `'use client'` only for state, effects or browser APIs, and keep those components small and low in the tree.
- **Don't let slow data hold the page.** Wrap each slow section in `<Suspense>` with a fallback (or a route `loading.tsx`). Every list view has loading, empty and error states.
- **No raw HTML elements outside the primitives.** Pages and feature components (`<CaseTable>`, `<ApprovalControls>`, `<EvidencePanel>`) are built only from named components: no `<div>`, `<span>`, `<button>`, `<p>`, `<table>` or other DOM tags. Raw elements live only in `app/components/primitives/`, small components that each wrap one element or layout and choose the right semantic tag inside (`<Button>` renders a `<button>`, `<DataTable>` a `<table>`, `<Field>` a labelled control, `<Stack>` and `<Box>` the layout, `<Text>` and `<Heading>` the text). Add a primitive when no existing one fits; don't drop to raw markup. `next/link`'s `<Link>` and the root `layout.tsx` (`<html>`, `<body>`) are the exceptions. Lint enforces this: any lowercase JSX tag outside the primitives fails.
- **A component does one thing.** Split it when it mixes data loading, state and layout, or its JSX gets deep. More than 3 props, or two of the same type, take one typed props object.
- **Components render; logic goes in hooks and functions.** Fetching and state transitions go in small hooks (`useReviewDecision`), pure computation in plain functions that are easy to unit-test. Reducer states and events are discriminated unions.
- **Typed props** with branded types for ids and amounts.
- **State:** local, lifted or a small focused context. No Redux or global store unless context truly isn't enough.
- **Extract on the second use, not the first.** Search for an existing component, hook or style first.
- **Accessibility:** semantic elements, labelled controls, keyboard-reachable actions, especially approve and reject.

## Styling

- **Plain CSS Modules:** `Name.module.css` next to `Name.tsx`, classes in camelCase, used as `styles.className`. Class names are type-checked (`npm run css:types`) and Stylelint checks the CSS.
- **Modern CSS** (nesting, logical properties, `@layer`, container queries). No Sass or CSS-in-JS.
- **Design tokens** (colors, spacing, radii, font sizes) are custom properties in the one global stylesheet in `app/styles/`, never hardcoded in a component. Styles shared by several components live in a shared `*.module.css` and are reused with `composes`.
