---
name: frontend-review
description: >-
  Independent review of the whole front end (app/ and how Next.js is served and loaded) against current React and Next.js practice: performance and bundle size, code quality, component design, CSS approach, Next.js setup and loading, data flow, accessibility, testing and the project's own UI rules. Gives a short verdict, then ranked recommended changes; pass `verbose` for the full analysis and the comparison with what modern teams do. Use when the user asks whether the UI code is good, how it compares with modern React, or whether a front-end convention should change.
---

# Front-end review

Review `app/` as a senior front-end engineer who knows current React (19) and the Next.js App Router well. The reader may not be a front-end specialist, so explain each judgement plainly, with a short code example where it helps. The project's own UI rules (`app/CLAUDE.md`) are part of what you review, not the standard you review against. If a rule makes the code worse than common practice, say so and say what to do instead.

Don't edit code. Never call the real model.

## 1. Understand the context

- Read `docs/product.md` (what the UI is for: an internal ops review tool), `README.md` and `app/CLAUDE.md`.
- Read `docs/_role.md` if present, so you know what an evaluator of this demo will look for in the front end. It is private, so don't quote it.
- Look at the screens: the pages in `app/(signed-in)/` and `app/login/`, `app/components/` and the kit in `app/components/ui/`, the hooks, `app/api-client/`, the one stylesheet (`app/styles/globals.css`, Tailwind and the theme tokens), and `.storybook/` with the stories next to the components.

## 2. Assess

Cover every area below with evidence (file:line or a measurement). Run `npm run build` and use its per-route output for the numbers.

- **Performance, latency and size:**
  - per-route JS and first-load JS, and which routes are static or dynamic and why;
  - the server/client component split and the hydration cost;
  - data-fetching waterfalls: sequential versus parallel fetches, Server Components calling the API over HTTP in the same process;
  - Suspense and streaming, caching and revalidation, fonts, images, link prefetching;
  - what the user waits for on each page, and the biggest wins.
- **Next.js and how the app loads:**
  - the server setup: a custom server versus Next's own server, standalone output, route handlers and Server Actions;
  - the App Router structure: layouts, `loading.tsx` and `error.tsx`, metadata;
  - env handling, the deploy and startup cost;
  - what's fine for a demo versus what production would need.
- **CSS practice:**
  - the chosen approach (Tailwind CSS v4 with its namespaces cleared to the design tokens) compared honestly with CSS Modules, SCSS/Sass, styled-components and other runtime CSS-in-JS (runtime cost, Server Components compatibility), vanilla-extract and Panda;
  - the organization: the theme tokens, the Tailwind lint, variant class maps and `cn`, layers and Preflight, container queries, dark mode through `light-dark()`, unused tokens.
- **Code quality:** across all of `app/`: components, hooks, state, forms, error handling, typing, duplication, naming and layout.

For each area, say what the code does, what current common practice is (name real libraries and conventions where they apply), and whether the difference matters here.

- **Component design:**
  - The `ui/` kit and the lint rule that keeps form controls, tables and headings inside it, compared with the usual approaches:
    - plain semantic HTML with no kit;
    - a small design system of styled components;
    - headless libraries (Radix UI, React Aria) or copy-in kits (shadcn/ui);
    - a full component library.
  - What each costs and gives (accessibility, consistency, speed, readability, bundle), and which fits this app and team.
  - Component size and naming, props design, composition, and reuse versus duplication.
- **Server and client components:** where the `'use client'` boundary sits, data fetching in Server Components, Suspense and streaming, loading and error states, caching.
- **Data flow:** the typed API client, Zod at the boundary, forms (plain GET forms, client forms, Server Actions, which this project forbids: is that right?), mutations and optimistic updates, state management.
- **Styling:** Tailwind and the theme tokens, compared with other options; theming, dark mode, responsiveness.
- **Accessibility:** semantics, labels, focus, keyboard, live regions, colour contrast where checkable.
- **Testing:** what is tested: logic in `*.test.ts`, components through their stories (`play` functions and the a11y addon, run by `npm run test:stories`), and the Playwright path with its axe scans. Point out what's missing, for example visual regression tests.
- **Performance and UX:** bundle size from `next build` output, hydration, and perceived speed for an ops user working a queue.
- **Readability for a newcomer:** how quickly a React developer could make a change.

## 3. Report

Write the report to `docs/_frontend-review.md`, replacing the previous one (it is local only and never committed). Read the previous report first, if there is one, so you can mark which items are new.

The report leads with what to change. Analysis supports the recommendations; it is not the product. Say each thing once, lead with the point, and use plain words a non-specialist can follow.

**Default** (no argument). About one screen of summary, then the recommendations. Aim for 600–900 words in total.

1. **Summary**, at most five lines:
   - the verdict in one sentence;
   - the grades on one line, strong / good / mixed / weak, for component design, React and Next usage, data flow, styling, accessibility and testing;
   - the one change that matters most, and why.
2. **Recommended changes.** This is the main section and takes most of the report. One numbered list in priority order, under the headings *Do now*, *Do next* and *Consider*. Each item has:
   - a title that says the change ("Approve by `proposalId`"), not the problem area;
   - why, in one sentence: what goes wrong, or what is lost, if it is left;
   - where: file:line, or the measurement that shows it;
   - the size (hours or days), and *new* or *still open* if a previous report exists.

   Give a short before-and-after for the top one or two items. A change to a rule in `app/CLAUDE.md` is an item like any other, with the proposed new wording. Put the items the previous report recommended that are now done in one line at the end of the section.
3. **Not checked**, in one or two lines, so nobody over-trusts the review.

**Verbose** (invoked with `verbose`). Summary and recommended changes as above, unchanged, then the analysis, then *Not checked* last:

- **Analysis:** the current approach explained for a non-specialist, with one or two code examples from the repo; for each area in step 2, what the code does and what it does well; a table with one row per area and the columns *this project*, *common practice*, *matters here?* Back each claim with file:line or a measurement. Separate defects from design debt and from taste.
