import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Builds the full-size diagram site published to GitHub Pages: one page per Mermaid diagram in the repo's Markdown,
 * drawn in the browser at its natural size so it scrolls instead of shrinking to the README's width.
 *
 * Every `mermaid` block must have an `[Open full size ↗](<SITE_URL><name>.html)` line above it; the name in that link
 * is the page's file name. A block without one, or a name used twice, fails the build, so CI catches a missing link.
 *
 * Usage: `npm run diagrams:site` writes `_site/`.
 */

const SITE_URL = 'https://edubrovsky86.github.io/payment_ops_agent/'
const REPO_URL = 'https://github.com/edubrovsky86/payment_ops_agent/blob/main/'
const LINK_PREFIX = `[Open full size ↗](${SITE_URL}`
const LINK_SUFFIX = '.html)'
const FENCE_OPEN = '```mermaid'
const FENCE_CLOSE = '```'
const OUT_DIR = '_site'
/** A page name: kebab-case, so it is a safe file name and needs no escaping in the index. */
const PAGE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
/**
 * Pinned so a Mermaid release can't change the pages unnoticed. No Subresource Integrity: the ESM entry imports
 * further chunks a hash can't cover. Accepted for static pages on an origin with no cookies or secrets.
 */
const MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@12.4.1/dist/mermaid.esm.min.mjs'

interface Diagram {
  readonly name: string
  readonly file: string
  readonly line: number
  readonly source: string
}

/**
 * Finds the Mermaid blocks of one Markdown file and the page name each one links to.
 * @param file - the file's path from the repo root, for error messages and the link back
 * @param text - the file's contents
 * @returns the file's diagrams, in order
 */
function diagramsIn(file: string, text: string): Diagram[] {
  const lines = text.split('\n')
  const diagrams: Diagram[] = []

  for (let i = 0; i < lines.length; i++) {
    if (lines[i]?.trim() !== FENCE_OPEN) continue

    let above = i - 1
    while (above >= 0 && lines[above]?.trim() === '') above--
    const link = lines[above]?.trim() ?? ''
    if (!link.startsWith(LINK_PREFIX) || !link.endsWith(LINK_SUFFIX)) {
      throw new Error(`${file}:${i + 1}: a mermaid block needs an "${LINK_PREFIX}<name>${LINK_SUFFIX}" line above it`)
    }

    const end = lines.findIndex((l, j) => j > i && l.trim() === FENCE_CLOSE)
    if (end === -1) throw new Error(`${file}:${i + 1}: the mermaid block is never closed`)

    const name = link.slice(LINK_PREFIX.length, -LINK_SUFFIX.length)
    if (!PAGE_NAME.test(name)) throw new Error(`${file}:${i + 1}: page name "${name}" must be kebab-case`)

    // Mermaid ends a statement at `;`, so one inside a label splits it into stray nodes.
    const semicolon = lines.findIndex((l, j) => j > i && j < end && l.includes(';'))
    if (semicolon !== -1)
      throw new Error(`${file}:${semicolon + 1}: no ";" in a diagram, Mermaid reads it as a line end`)

    diagrams.push({
      name,
      file,
      line: i + 1,
      source: lines.slice(i + 1, end).join('\n'),
    })
    i = end
  }

  return diagrams
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

/** The page shell: light or dark from the reader's system setting, the diagram at natural size, the page scrolling. */
function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
  body { margin: 1.5rem; }
  pre.mermaid { margin-top: 1.5rem; }
  li { margin: 0.25rem 0; }
</style>
</head>
<body>
${body}
<script type="module">
  import mermaid from '${MERMAID_URL}'
  const dark = matchMedia('(prefers-color-scheme: dark)').matches
  const natural = { useMaxWidth: false }
  mermaid.initialize({
    startOnLoad: true,
    theme: dark ? 'dark' : 'default',
    flowchart: natural, sequence: natural, er: natural, state: natural, class: natural,
  })
</script>
</body>
</html>
`
}

function diagramPage(d: Diagram): string {
  const sourceUrl = escapeHtml(encodeURI(`${REPO_URL}${d.file}`) + `#L${d.line}`)
  return page(
    `${d.name} · ${d.file}`,
    `<p><a href="./">All diagrams</a> · from <a href="${sourceUrl}">${escapeHtml(d.file)}</a></p>
<pre class="mermaid">${escapeHtml(d.source)}</pre>`,
  )
}

function indexPage(diagrams: readonly Diagram[]): string {
  const items = diagrams
    .map((d) => `<li><a href="${d.name}.html">${d.name}</a> · ${escapeHtml(d.file)}</li>`)
    .join('\n')
  return page('Diagrams · payment_ops_agent', `<h1>Diagrams</h1>\n<ul>\n${items}\n</ul>`)
}

function main(): void {
  const files = execFileSync('git', ['ls-files', '-z', '*.md'], { encoding: 'utf8' }).split('\0').filter(Boolean)
  const diagrams = files.flatMap((file) => diagramsIn(file, fs.readFileSync(file, 'utf8')))

  const seen = new Map<string, Diagram>()
  for (const d of diagrams) {
    const other = seen.get(d.name)
    if (other) throw new Error(`${d.file}:${d.line}: "${d.name}" is already used by ${other.file}:${other.line}`)
    seen.set(d.name, d)
  }

  fs.rmSync(OUT_DIR, { recursive: true, force: true })
  fs.mkdirSync(OUT_DIR)
  for (const d of diagrams) fs.writeFileSync(path.join(OUT_DIR, `${d.name}.html`), diagramPage(d))
  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), indexPage(diagrams))
  process.stdout.write(`${diagrams.length} diagrams written to ${OUT_DIR}/\n`)
}

main()
