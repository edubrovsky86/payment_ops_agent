import eslint from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'
import tsdoc from 'eslint-plugin-tsdoc'
import eslintComments from '@eslint-community/eslint-plugin-eslint-comments'
import nextVitals from 'eslint-config-next/core-web-vitals'
import prettier from 'eslint-config-prettier'
import betterTailwind from 'eslint-plugin-better-tailwindcss'
import checkFile from 'eslint-plugin-check-file'

const testFiles = ['**/__tests__/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}', '**/*.test.{ts,tsx}']

// File names (micromatch extglobs): a camelCase or PascalCase base, then an optional role and an optional test kind.
const camelName = '+([a-z])*([a-zA-Z0-9])'
const pascalName = '+([A-Z])*([a-zA-Z0-9])'
const roleSuffix = '?(.@(service|repository|routes|helpers|errors|types|consts|enums))?(.@(test|spec|stories))'
// The lowercase .tsx files Next.js and Storybook name for us.
const frameworkTsx = 'page|layout|error|loading|not-found|global-error|template|default|preview'

// No magic strings, numbers or regexes: each is a named constant (AGENTS.md, Design). A literal inside the
// initializer of a constant (UPPER_SNAKE_CASE or PascalCase) or a static readonly field is already named.
const magicLiteralRules = [
  {
    selector:
      'Literal[raw=/^(?:[2-9]|[1-9]\\d)/]:not(TSLiteralType > Literal):not(VariableDeclarator[id.name=/^[A-Z]/] Literal):not(PropertyDefinition[static=true][readonly=true] Literal)',
    message: 'Name the number: declare it as a constant whose name says what it is (0, 1 and -1 are allowed).',
  },
  {
    selector: 'Literal[regex]:not(VariableDeclarator[id.name=/^[A-Z]/] Literal)',
    message: 'Name the regular expression: declare it as a constant and say what it matches.',
  },
  {
    selector: 'SwitchCase > Literal.test[raw=/^[\'"][^\'"]/]',
    message: 'Switch on a named constant, not a string literal.',
  },
  {
    selector:
      "BinaryExpression[operator=/^[!=]==$/]:not([left.operator='typeof']):not([right.operator='typeof']) > Literal[raw=/^['\"][^'\"]/]",
    message: 'Compare with a named constant, not a string literal.',
  },
  {
    selector: "Property[key.name='type'] > Literal[raw=/^['\"][^'\"]/]",
    message: 'Use the named constant for the union tag, not a string literal.',
  },
  {
    selector: "TSPropertySignature[key.name='type'] TSLiteralType > Literal[raw=/^['\"][^'\"]/]",
    message: 'Use the named constant for the union tag, not a string literal.',
  },
]

// Business logic takes time from the injected Clock (AGENTS.md, Design).
const clockRules = [
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: 'Take the time from the injected Clock, not new Date().',
  },
  {
    selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    message: 'Take the time from the injected Clock, not Date.now().',
  },
]

// One exhaustiveness idiom: `return assertNever(x)`, which also throws if a bad value gets
// past the types at runtime. `x satisfies never` checks only at compile time and returns undefined.
const exhaustivenessRule = {
  selector: 'TSSatisfiesExpression > TSNeverKeyword.typeAnnotation',
  message: 'End an exhaustive switch with `return assertNever(x)`, not `x satisfies never`.',
}

// Feature code writes semantic HTML, but the elements the UI kit wraps (they add behaviour, accessibility wiring or a
// shared look) are used through the kit (app/AGENTS.md, Components).
const rawElementRule = {
  selector: "JSXOpeningElement[name.type='JSXIdentifier'][name.name=/^(button|input|select|textarea|table|h[1-6])$/]",
  message:
    'Use the UI kit component (Button, TextInput, Select, TextArea, DataTable, Heading) from app/components/ui/.',
}
// The kit is the only place that renders those elements.
const uiKitFiles = ['app/components/ui/**']

// eslint-config-next already registers jsx-a11y but turns on only a few of its rules. Its peer range stops at
// ESLint 9, so it can't be a direct dependency: take the registered copy and turn on its recommended rules.
const jsxA11y = nextVitals.find((config) => config.plugins?.['jsx-a11y'])?.plugins['jsx-a11y']
if (jsxA11y === undefined) throw new Error('eslint-config-next no longer registers jsx-a11y; add it directly.')

// The design tokens are the only classes (app/AGENTS.md, Styling). Class constants (`*_CLASS`, a string or a variant
// map) are linted too.
const tailwindSettings = {
  entryPoint: 'app/styles/globals.css',
  selectors: {
    extends: [
      { kind: 'variable', name: '^[A-Z_]*_CLASS(?:ES)?$', match: [{ type: 'strings' }, { type: 'objectValues' }] },
    ],
  },
}

export default defineConfig([
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },

  globalIgnores([
    '.claude/**',
    'node_modules/**',
    'dist/**',
    '.next/**',
    'coverage/**',
    'storybook-static/**',
    'next-env.d.ts',
    'src/db/schema.ts',
  ]),

  eslint.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  // Includes eslint-plugin-react-hooks 7's recommended rules: the Rules of React the React Compiler relies on.
  nextVitals,

  // Type-aware linting uses the root tsconfig.json (must include src, app and tests).
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Plain JS/MJS files (config files) have no type information.
  {
    files: ['**/*.js', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },

  // Every eslint-disable says why, after `--`, in every linted file (tests and config files included).
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    plugins: { '@eslint-community/eslint-comments': eslintComments },
    rules: { '@eslint-community/eslint-comments/require-description': 'error' },
  },

  // File names are camelCase `<domain>.<role>` (or a bare `main` or `wiring`), React components PascalCase, with
  // `.test`, `.spec` or `.stories` on top (CODE_STYLE.md, Names). Folders are camelCase too, except `__tests__`;
  // under app/ Next.js's folder forms wrap a camelCase name (`(signedIn)`, `[id]`, `[...slug]`,
  // `@slot`, `_private`).
  {
    files: ['{src,contract,app,db,scripts,tests,.storybook}/**/*.{ts,tsx,js}'],
    plugins: { 'check-file': checkFile },
    rules: {
      'check-file/filename-naming-convention': [
        'error',
        {
          '**/*.{ts,js}': `${camelName}${roleSuffix}`,
          '**/*.tsx': `@(${pascalName}|${frameworkTsx})${roleSuffix}`,
          // `**` doesn't match a folder starting with a dot, so .storybook/ is named explicitly.
          '.storybook/*.{ts,js}': `${camelName}${roleSuffix}`,
          '.storybook/*.tsx': `@(${pascalName}|${frameworkTsx})${roleSuffix}`,
        },
      ],
      'check-file/folder-naming-convention': [
        'error',
        {
          'app/**/': `@(${camelName}|\\(${camelName}\\)|\\[${camelName}\\]|\\[...${camelName}\\]|\\[\\[...${camelName}\\]\\]|@${camelName}|_${camelName})`,
          '{src,contract,db,scripts,tests}/**/': camelName,
        },
        { ignoreWords: ['__tests__'] },
      ],
    },
  },

  // Project rules. Each one backs one of the project coding rules.
  {
    files: [
      'src/**/*.{ts,tsx}',
      'contract/**/*.ts',
      'app/**/*.{ts,tsx}',
      'db/**/*.ts',
      'scripts/**/*.ts',
      '.storybook/**/*.{ts,tsx}',
    ],
    plugins: { tsdoc },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // A forgotten await on a payment call is a real bug.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      // Every payment state and event type must be handled.
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'memberLike', modifiers: ['private'], format: null, leadingUnderscore: 'require' },
        { selector: 'memberLike', modifiers: ['public'], format: null, leadingUnderscore: 'forbid' },
      ],
      'tsdoc/syntax': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      // Blocks `{ ... } as Foo`, which hides missing fields. `as const` is still allowed.
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'as', objectLiteralTypeAssertions: 'never' },
      ],
      '@typescript-eslint/prefer-readonly': 'error',
      // Bottom-up order: helpers before the code that uses them.
      '@typescript-eslint/no-use-before-define': ['error', { typedefs: false, ignoreTypeReferences: true }],
      eqeqeq: ['error', 'always'],
      // Use the injected structured logger.
      'no-console': 'error',
      // Max 3 positional arguments. Use a cohesive options object for more.
      'max-params': ['error', 3],
      // Soft limits: look for a split, not an automatic rewrite.
      'max-depth': ['warn', 4],
      // Read environment variables only through src/config/env.ts.
      'no-restricted-properties': [
        'error',
        {
          object: 'process',
          property: 'env',
          message: 'Import the validated config from src/config/env.ts instead of reading process.env.',
        },
      ],
    },
  },

  // Magic literals (see magicLiteralRules) in all app code; the Clock rule too, except in the UI and in the
  // two infrastructure files that own time: the system clock and request latency logging.
  {
    files: ['app/**/*.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', ...magicLiteralRules, rawElementRule, exhaustivenessRule] },
  },
  {
    files: uiKitFiles,
    rules: { 'no-restricted-syntax': ['error', ...magicLiteralRules, exhaustivenessRule] },
  },
  // Stories are tests (app/AGENTS.md): their fixtures and args are literal, but they still use the kit.
  {
    files: ['app/**/*.stories.tsx'],
    ignores: uiKitFiles,
    rules: { 'no-restricted-syntax': ['error', rawElementRule, exhaustivenessRule] },
  },
  {
    files: uiKitFiles.map((dir) => `${dir}/*.stories.tsx`),
    rules: { 'no-restricted-syntax': 'off' },
  },

  // Accessibility checks on every JSX element in the UI.
  {
    files: ['app/**/*.tsx'],
    rules: jsxA11y.flatConfigs.recommended.rules,
  },

  // Tailwind classes: only registered (token) classes, no conflicts or duplicates, no arbitrary values.
  {
    files: ['app/**/*.{ts,tsx}'],
    plugins: { 'better-tailwindcss': betterTailwind },
    settings: { 'better-tailwindcss': tailwindSettings },
    rules: {
      'better-tailwindcss/no-unknown-classes': 'error',
      'better-tailwindcss/no-conflicting-classes': 'error',
      'better-tailwindcss/no-duplicate-classes': 'error',
      // Prettier sorts class attributes and cn() calls; this sorts the rest (variant maps) in the same order.
      'better-tailwindcss/enforce-consistent-class-order': 'error',
      'better-tailwindcss/no-restricted-classes': [
        'error',
        {
          restrict: [
            {
              pattern: '\\[.*\\]',
              message: 'No arbitrary values ($0): add a design token to app/styles/globals.css instead.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'contract/**/*.ts'],
    ignores: ['src/testing/**'],
    rules: { 'no-restricted-syntax': ['error', ...magicLiteralRules, ...clockRules, exhaustivenessRule] },
  },
  {
    files: ['src/clock/clock.ts', 'src/server/middleware/requestContext.ts'],
    rules: { 'no-restricted-syntax': ['error', ...magicLiteralRules, exhaustivenessRule] },
  },
  // Mocks, migrations tooling and scripts take no literal or Clock rules, but the same exhaustiveness idiom.
  {
    files: ['src/testing/**/*.ts', 'db/**/*.ts', 'scripts/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', exhaustivenessRule] },
  },

  // Explicit return types for plain TypeScript modules and scripts. React components are left to inference.
  {
    files: ['src/**/*.ts', 'contract/**/*.ts', 'db/**/*.ts', 'scripts/**/*.ts'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
    },
  },

  // Type imports go in a separate `import type` line, after the value imports.
  {
    files: ['src/**/*.ts', 'contract/**/*.ts', 'scripts/**/*.ts'],
    rules: { 'import/consistent-type-specifier-style': ['error', 'prefer-top-level'] },
  },

  // The one place allowed to read process.env.
  {
    files: ['src/config/env.ts'],
    rules: { 'no-restricted-properties': 'off' },
  },

  // The shared contract imports nothing from src/ or app/, so both sides can use it.
  {
    files: ['contract/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)(src|app)(/|$)',
              message: 'contract/ must not import from src/ or app/. It holds only what both sides share.',
            },
          ],
        },
      ],
    },
  },

  // The UI imports only contract/. Its server-side API client may read the config.
  {
    files: ['app/**/*.{ts,tsx}'],
    ignores: ['app/apiClient/serverApiClient.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)src(/|$)',
              message: 'app/ imports only from contract/. Move what the UI needs there.',
            },
          ],
        },
      ],
    },
  },

  // Tests: mocks and fixtures are loosely typed.
  {
    files: testFiles,
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/consistent-type-assertions': 'off',
      'max-params': 'off',
      'max-depth': 'off',
      'no-restricted-syntax': 'off',
    },
  },

  // Must be last: turns off rules that conflict with Prettier.
  prettier,
])
