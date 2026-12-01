import eslint from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'
import tsdoc from 'eslint-plugin-tsdoc'
import nextVitals from 'eslint-config-next/core-web-vitals'
import prettier from 'eslint-config-prettier'

const testFiles = ['**/__tests__/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}', '**/*.test.{ts,tsx}']

// No magic strings, numbers or regexes: each is a named constant (CLAUDE.md, Design). A literal inside the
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

// Business logic takes time from the injected Clock (CLAUDE.md, Design).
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

// DOM elements that only the UI primitives may render (app/CLAUDE.md, Components).
const rawHtmlElements = [
  ...['div', 'span', 'p', 'strong', 'em', 'small', 'code', 'pre', 'time', 'blockquote', 'figure', 'figcaption'],
  ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'nav', 'header', 'footer', 'main', 'article', 'aside'],
  ...['ul', 'ol', 'li', 'dl', 'dt', 'dd', 'details', 'summary', 'a', 'img', 'hr', 'br'],
  ...['table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td'],
  ...['form', 'fieldset', 'legend', 'label', 'input', 'select', 'option', 'textarea', 'button', 'output'],
  ...['html', 'body'],
]

export default defineConfig([
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },

  globalIgnores(['node_modules/**', 'dist/**', '.next/**', 'coverage/**', 'next-env.d.ts', 'src/db/schema.ts']),

  eslint.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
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

  // Project rules. Each one backs one of the project coding rules.
  {
    files: ['src/**/*.{ts,tsx}', 'contract/**/*.ts', 'app/**/*.{ts,tsx}', 'db/**/*.ts', 'scripts/**/*.ts'],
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
    rules: { 'no-restricted-syntax': ['error', ...magicLiteralRules] },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'contract/**/*.ts'],
    ignores: ['src/testing/**'],
    rules: { 'no-restricted-syntax': ['error', ...magicLiteralRules, ...clockRules] },
  },
  {
    files: ['src/types/clock.ts', 'src/server/middleware/requestContext.ts'],
    rules: { 'no-restricted-syntax': ['error', ...magicLiteralRules] },
  },

  // Explicit return types for plain TypeScript modules and scripts. React components are left to inference.
  {
    files: ['src/**/*.ts', 'contract/**/*.ts', 'db/**/*.ts', 'scripts/**/*.ts'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
    },
  },

  // Type imports go in a separate `import type` line, after the value imports (the import order in docs/coding-style.md).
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
    ignores: ['app/api-client/serverApiClient.ts'],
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

  // Pages and feature components are built from named components; raw DOM elements live only in the primitives
  // (app/CLAUDE.md, Components). The root layout owns <html> and <body>.
  {
    files: ['app/**/*.tsx'],
    ignores: ['app/components/primitives/**', 'app/layout.tsx'],
    rules: {
      'react/forbid-elements': [
        'error',
        {
          forbid: rawHtmlElements.map((element) => ({
            element,
            message: `use a named component from app/components/primitives/ instead of <${element}>.`,
          })),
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
