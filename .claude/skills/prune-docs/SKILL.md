---
name: prune-docs
description: Review the docs agents read (CLAUDE.md, AGENTS.md, style and testing rules, module READMEs, skills, memory) for redundant, contradictory, unclear or verbose text and rules that could be read less often, with concise ranked recommendations. Pass a path to limit scope. Not for writing docs (documentation) or code (prune).
---

# Prune docs

Find text agents read that could go, merge, be clearer or be read less often. The goal is fewer tokens per task with no lost rule that changes behaviour.

Don't edit files. Recommend only.

## 1. What agents read, and how often

Measure each file (`wc -w`) and sort it into a tier. Cost is words × how often it is loaded.

1. **Every session:** `~/.claude/CLAUDE.md`, `CLAUDE.md` → `AGENTS.md`, the memory index (`~/.claude/projects/*financial-system/memory/MEMORY.md`), and every skill's `description` (project `.claude/skills/*` and `~/.claude/skills/*`).
2. **Often:** files `AGENTS.md` tells agents to read before most changes (`CODE_STYLE.md`, `TESTING.md`), `app/AGENTS.md`, and module READMEs loaded through a sibling `CLAUDE.md` with `@README.md`.
3. **On demand:** docs linked under a condition (`docs/*.md`, `README.md`, `db/README.md`), skill bodies, memory files.

Skip `docs/archive/` and `docs/_*`. If an argument names a path, review only that, but check what it duplicates elsewhere.

## 2. Look for

- **Redundant:** the same rule in two places. Keep it in the narrowest place that is still read when it matters; link from the other.
- **Contradictory:** two rules that disagree, including the global `~/.claude/CLAUDE.md` vs project files, and docs vs what the code or config now does (check `package.json`, lint config, file paths).
- **Unclear:** a rule an agent could read two ways, vague words ("appropriate", "where possible"), missing the *when*.
- **Unnecessary:** text that doesn't change what an agent does: what the model already does by default, generic advice that isn't a best principle for this project, history, motivation an agent doesn't need, rules lint already enforces (a pointer to lint is enough).
- **Verbose:** sentences that say less than their length; lists that could be one line.
- **Misplaced:** text in tier 1 or 2 that only matters for one kind of task. Move it to a doc linked under that condition ("When X, read Y"), a module README, or a skill. Also the reverse: a rule that is broken often because it is buried in tier 3.

Never recommend cutting a money, ledger, LLM or security invariant; at most, move or shorten it.

## 3. Report

Reply in chat, at most ~300 words. Nothing else.

1. **Verdict:** one line, with words now loaded per session (tier 1) and roughly how many could go.
2. **Recommendations:** at most 10, ranked by tokens saved × how often read, contradictions first. One line each: the change as the title, file:line, and words saved or the conflict it fixes.
3. **Not checked:** one line, only if something was skipped.

If nothing is worth changing, say so in one line.
