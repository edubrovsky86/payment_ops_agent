/**
 * Import-graph rules, run by `npm run check:cycles` (part of `npm run lint`).
 * ESLint enforces the `contract/` and `app/` import boundaries; this file only forbids loops.
 * @type {import('dependency-cruiser').IConfiguration}
 */
const config = {
  forbidden: [
    {
      name: 'no-folder-cycles',
      comment:
        'Folders must not import each other in a loop. contract/ counts as one module: its sub-folders still import each other.',
      severity: 'error',
      scope: 'folder',
      from: { pathNot: '^contract/' },
      to: { circular: true },
    },
    {
      name: 'no-file-cycles',
      comment:
        'Files must not import each other in a loop at runtime. Loops made only of `import type` are erased by the compiler.',
      severity: 'error',
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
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
