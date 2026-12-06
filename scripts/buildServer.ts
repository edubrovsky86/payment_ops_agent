// Compiles the production processes to dist/ (one bundle per entry, node_modules left external), so production runs
// plain JavaScript and needs neither tsx nor the TypeScript sources. `next build` builds the UI separately.
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { build } from 'esbuild'

import type { Plugin } from 'esbuild'

const OUT_DIR = 'dist'
/** The name the injected `join` import takes, chosen not to clash with the file's own names. */
const JOIN = '__sourceDirnameJoin'

/** The processes production runs: the web server, the case processor, and the release step's migrations and seed. */
const ENTRIES = ['src/server/main.ts', 'src/caseProcessor/main.ts', 'db/migrate.ts', 'db/seed/seedDatabase.ts']

/**
 * Keeps `import.meta.dirname` pointing at the source file's folder once the file is bundled into `dist/`, so paths
 * to `scenarios/` and `db/migrations/` resolve as they do under tsx. It adds its own `node:path` import.
 * @param outFileDir - the folder of the bundle the files go into
 * @returns the plugin
 */
function sourceDirname(outFileDir: string): Plugin {
  return {
    name: 'source-dirname',
    setup(builder): void {
      builder.onLoad({ filter: /\.ts$/ }, async ({ path: file }) => {
        const source = await readFile(file, 'utf8')

        if (!source.includes('import.meta.dirname')) return undefined

        const relative = path.relative(outFileDir, path.dirname(file))

        return {
          contents:
            `import { join as ${JOIN} } from 'node:path'\n` +
            source.replaceAll('import.meta.dirname', `${JOIN}(import.meta.dirname, ${JSON.stringify(relative)})`),
          loader: 'ts',
        }
      })
    },
  }
}

await Promise.all(
  ENTRIES.map((entry) => {
    const outfile = path.join(OUT_DIR, entry.replace(/\.ts$/, '.js'))

    return build({
      entryPoints: [entry],
      outfile,
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node24',
      packages: 'external',
      sourcemap: true,
      logLevel: 'warning',
      plugins: [sourceDirname(path.resolve(path.dirname(outfile)))],
    })
  }),
)
