/**
 * Import-graph rules, run by `npm run check:cycles` (part of `npm run lint`).
 * ESLint enforces the `contract/` and `app/` import boundaries; this file forbids loops and deep imports between `src/` modules.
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
      name: 'no-deep-imports',
      comment:
        'Another src/ module is imported only through its top-level files; its sub-folders are internal. Composition roots (*Wiring.ts, *Main.ts), src/testing/ and src/evals/ (harnesses of other modules) may reach in. Tests are excluded from all rules.',
      severity: 'error',
      from: { path: '^src/([^/]+)/', pathNot: '(Wiring|Main)\\.ts$|^src/(testing|evals)/' },
      to: { path: '^src/[^/]+/[^/]+/', pathNot: '^src/$1/' },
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
