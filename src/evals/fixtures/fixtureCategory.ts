/** How hard a fixture is, matching the categories in docs/plan.md (Phase 6). */
export const FixtureCategory = {
  Easy: 'easy',
  Messy: 'messy',
  Adversarial: 'adversarial',
} as const
export type FixtureCategory = (typeof FixtureCategory)[keyof typeof FixtureCategory]
