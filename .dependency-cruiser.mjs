/**
 * The entry point of a flow folder ends in `Service.ts` (`payments/creation/paymentService.ts`); other `src/` modules
 * may import it. `src/server/` is excluded: it is the web process, and its route services are not for other modules.
 */
const FLOW_ENTRY_POINT = '^src/(?!server/)[^/]+/[^/]+/[^/]+Service\\.ts$'

/**
 * Other sub-folder files that other `src/` modules may import. List a file only when a module other than a composition
 * root imports it. A module's top-level files are public without being listed.
 */
const PUBLIC_SUBFOLDER_FILES = [
  // payments: the gateway stores an approved resend in its own transaction
  'src/payments/store/resendPaymentRepository.ts',
  // payments: cases reads payment parties for evidence
  'src/payments/store/paymentPartyColumns.ts',
  // gateway: the ledger page shows reversal requests, their refusal codes and the approvals required
  'src/gateway/reversals/reversalRequestRepository.ts',
  'src/gateway/reversals/reversalPolicy.ts',
]

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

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
        'Another src/ module is imported only through its top-level files, its flow entry points (*Service.ts one folder down, not in src/server/) and the files in PUBLIC_SUBFOLDER_FILES; the rest of its sub-folders is internal. Composition roots (*Wiring.ts, *Main.ts), src/testing/ and src/evals/ (harnesses of other modules) may reach in. Tests are excluded from all rules.',
      severity: 'error',
      from: { path: '^src/([^/]+)/', pathNot: '(Wiring|Main)\\.ts$|^src/(testing|evals)/' },
      to: {
        path: '^src/[^/]+/[^/]+/',
        pathNot: ['^src/$1/', FLOW_ENTRY_POINT, ...PUBLIC_SUBFOLDER_FILES.map((file) => `^${escapeRegex(file)}$`)],
      },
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
