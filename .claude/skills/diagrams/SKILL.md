---
name: diagrams
description: Draw or update this project's architecture diagrams (Mermaid in Markdown) - the module graph, the database diagram, state machines and flows. Use when asked for a diagram, when a change makes an existing diagram wrong (a migration, a new status or transition, a new module or process), or when the user runs /diagrams.
---

# Diagrams

Diagrams help a reader find their way around the code without reading all of it. Each one answers one question, sits next to the code it describes, and stays correct.

## Tool

Mermaid in a fenced `mermaid` block inside a Markdown file. GitHub draws it, and so does VS Code's Markdown preview (with the "Markdown Preview Mermaid Support" extension). Don't use images, other diagram tools, or YAML descriptions of diagrams.

GitHub shrinks a large diagram to the README's width, so every diagram also has a full-size page. `scripts/diagramSite.ts` (`npm run diagrams:site`) turns each `mermaid` block into its own page that draws the diagram at its natural size, scrollable, in light or dark. The `Diagrams` workflow publishes them to GitHub Pages on every push to `main`, at `https://edubrovsky86.github.io/payment_ops_agent/`, with an index of all diagrams. The Mermaid in the README stays the only source; never edit or host a copy elsewhere.

Every `mermaid` block has its link on the line above it, after the sentence that introduces it:

```markdown
[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/database-tables.html)
```

The name in the link (`database-tables`) is the page's file name: kebab-case, unique across the repo, and saying what the diagram shows. `npm run lint` (pre-commit and CI) runs `npm run diagrams:site`, which fails on a block without the link or a name used twice.

## Where each diagram lives

| Diagram | Mermaid type | File | How it's made |
|---|---|---|---|
| System overview: processes, the database, the model, the rails | `flowchart` | `docs/architecture/README.md` | Written by hand |
| Payment exception flow: failure → case → proposal → gateway → approval → ledger | `sequenceDiagram` | `docs/architecture/README.md` | Written by hand |
| Database: tables and foreign keys | `erDiagram` | `db/README.md` | Written by hand from the migrations |
| A module's states (payment status, case status, proposal status) | `stateDiagram-v2` | that module's `README.md` | Written by hand from its transition table |

A new diagram goes in the README of the folder it describes. A diagram that spans modules goes in `docs/architecture/README.md`.

## What to draw

- **Draw** only what code can't show at a glance: the order of steps, why a boundary exists, which states a module allows. Each diagram must match the source it comes from:
  - The database diagram matches `db/migrations/` (and `src/db/schema.ts`).
  - A state diagram matches the module's transition table, and its code (`caseTransitions.ts`, the payment lifecycle).
  - The flow matches `docs/domain.md`.
- Every hand-written diagram names its source in the sentence above it, so a reader knows what to check it against.

## How to draw one

1. Read the source first: the migrations, the transition table or the code. Never draw from memory or from another diagram.
2. Use the names in the code: table and column names, status values, module folder names, function names. A reader should be able to `grep` every label.
3. Show what the question needs, not everything. Aim for 15 boxes at most in a hand-written diagram, and split a bigger one in two.
   - ER diagram: primary keys, foreign keys and the columns that explain the table (status, amount, currency). Leave out timestamps and bookkeeping columns.
   - Sequence diagram: the main path, and only the branches a reader must know about.
   - State diagram: no `[*]` start or end markers, which Mermaid draws as unlabelled dots. Start from a box named in plain words for the event that creates the record (`state "Payment request" as request`), so it can't be mistaken for a status, which uses the code's name. A terminal state is the one with no arrow out.
4. Put one sentence above each diagram: what it shows and what it was drawn from. Then the `[Open full size ↗](…)` link (see Tool), then the block. Add text below only for what the picture can't say, such as a rule enforced in SQL. Renaming a diagram's link breaks old links to its page, so keep the name unless what it shows has changed.
5. No colours, themes or `style` lines: the default theme reads in light and dark mode.
6. Check that it renders: run `npm run diagrams:site` and open `_site/<name>.html` in a browser (it loads Mermaid from a CDN), or open the Markdown preview. Keep labels free of `<`, `>`, `;` and `#`, which Mermaid reads as syntax: a `;` ends the statement and turns the rest of the label into stray states. `npm run diagrams:site` (part of `npm run lint`) fails on a `;`.

## Keeping them current

When a change makes a diagram wrong, update the diagram in the same change:
- A migration that adds or removes a table, column or foreign key shown in the diagram updates `db/README.md`.
- A new status or transition updates the module's state diagram.
- A new process or external system updates the system overview.
