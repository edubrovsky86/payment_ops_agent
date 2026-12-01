import eslint from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'
import tsdoc from 'eslint-plugin-tsdoc'
import nextVitals from 'eslint-config-next/core-web-vitals'
import prettier from 'eslint-config-prettier'

const testFiles = ['**/__tests__/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}', '**/*.test.{ts,tsx}']

export default defineConfig([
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

  // No magic strings, numbers or regexes: each is a named constant (AGENTS.md, section 7). A literal inside the
  // initializer of a constant (UPPER_SNAKE_CASE or PascalCase) or a static readonly field is already named.
  {
    files: ['src/**/*.{ts,tsx}', 'contract/**/*.ts', 'app/**/*.{ts,tsx}'],
    ignores: ['src/testing/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'Literal[raw=/^(?:[2-9]|[1-9]\\d)/]:not(TSLiteralType > Literal):not(VariableDeclarator[id.name=/^[A-Z]/] Literal):not(PropertyDefinition[static=true][readonly=true] Literal)',
          message:
            'Name the number: declare it as a constant whose name says what it is (section 7 allows 0, 1 and -1).',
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
      ],
    },
  },

  // Explicit return types for plain TypeScript modules and scripts. React components are left to inference.
  {
    files: ['src/**/*.ts', 'contract/**/*.ts', 'db/**/*.ts', 'scripts/**/*.ts'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
    },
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
