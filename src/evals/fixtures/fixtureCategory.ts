/** How hard a fixture is, as in src/evals/README.md. */
export const FixtureCategory = {
  Easy: 'easy',
  Messy: 'messy',
  Adversarial: 'adversarial',
} as const
export type FixtureCategory = (typeof FixtureCategory)[keyof typeof FixtureCategory]
