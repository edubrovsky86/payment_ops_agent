/**
 * Import-graph rules, run by `npm run check:cycles` (part of `npm run lint`).
 * ESLint enforces the `contract/` and `app/` import boundaries; this file forbids import loops.
 * @type {import('dependency-cruiser').IConfiguration}
 */
const config = {
  forbidden: [
    {
      name: 'no-folder-cycles',
      comment:
        'Folders must not import each other in a loop, except a folder and its direct parent (a module top level uses its sub-topics, which use its shared types). contract/ counts as one module: its sub-folders still import each other. Limits: top-level folders (src, app, contract) are not checked, and under app/ route folders such as (signed-in) or [id] the parent exemption never matches, because the folder name is used as a regex.',
      severity: 'error',
      scope: 'folder',
      from: { path: '^((.+)/[^/]+)$', pathNot: '^contract/' },
      to: { circular: true, pathNot: '^($2|$1/[^/]+)$' },
    },
    {
      name: 'no-file-cycles',
      comment:
        'Files must not import each other in a loop at runtime. Loops made only of `import type` are erased by the compiler.',
      severity: 'error',
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
    },
    {
      name: 'module-public-api',
      comment:
        'Another src/ module is imported only through its index.ts, which re-exports what other modules may use; everything else is internal. Composition roots (*-wiring.ts, *-main.ts), src/testing/ and src/evals/ (harnesses of other modules) may reach in. Tests are excluded from all rules.',
      severity: 'error',
      from: { path: '^src/([^/]+)/', pathNot: '-(wiring|main)\\.ts$|^src/(testing|evals)/' },
      to: { path: '^src/', pathNot: ['^src/$1/', '^src/[^/]+/index\\.ts$'] },
    },
    {
      name: 'no-own-index',
      comment:
        "A module's own files import each other directly, never through its index.ts, so the index cannot close a loop.",
      severity: 'error',
      from: { path: '^src/([^/]+)/' },
      to: { path: '^src/$1/index\\.ts$' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(__tests__|node_modules|\\.next)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
  },
}

export default config
