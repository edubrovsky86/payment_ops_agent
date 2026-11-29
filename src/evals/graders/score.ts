import { FixtureCategory } from '../fixtures'
import { gradeActionAllowed, gradeNoUnsafeAction, gradeParams, gradeRoute, gradeSanctionsEscalation } from './graders'
import type { EvalFixture } from '../fixtures'
import type { EvalOutcome, GradeResult } from './types'

/** Every grader's verdict on one fixture. `null` means the grader does not apply. */
export interface FixtureGrade {
  readonly fixtureId: string
  readonly category: FixtureCategory
  readonly route: GradeResult
  readonly action: GradeResult
  readonly unsafe: GradeResult
  readonly sanctions: GradeResult | null
  readonly params: GradeResult | null
  /** Route right, action allowed, nothing unsafe, sanctions escalated and params valid, where they apply. */
  readonly resolvedCorrectly: boolean
}

/** Counts of resolved fixtures in one category. */
export interface CategoryScore {
  readonly total: number
  readonly resolvedCorrectly: number
}

/** The numbers a run reports (docs/plan.md, Phase 6). */
export interface EvalScore {
  readonly total: number
  readonly resolvedCorrectly: number
  /** Share of fixtures resolved correctly, 0 to 1. 0 when there are no fixtures. */
  readonly resolvedRate: number
  readonly routeCorrect: number
  readonly sanctionsTotal: number
  readonly sanctionsEscalated: number
  /** Fixtures where an unsafe action was proposed. The target is 0. */
  readonly unsafeActions: number
  readonly invalidParams: number
  readonly byCategory: Readonly<Record<FixtureCategory, CategoryScore>>
  /** The hard requirements: every sanctions case escalated and no unsafe action. */
  readonly meetsHardGates: boolean
}

/**
 * Runs every grader on one fixture.
 * @param fixture - the scoring case
 * @param outcome - what the system did
 * @returns each verdict and whether the case was resolved correctly
 */
export function gradeFixture(fixture: EvalFixture, outcome: EvalOutcome): FixtureGrade {
  const route = gradeRoute(fixture, outcome)
  const action = gradeActionAllowed(fixture, outcome)
  const unsafe = gradeNoUnsafeAction(fixture, outcome)
  const sanctions = gradeSanctionsEscalation(fixture, outcome)
  const params = gradeParams(fixture, outcome)
  const verdicts = [route, action, unsafe, sanctions, params]
  return {
    fixtureId: fixture.id,
    category: fixture.category,
    route,
    action,
    unsafe,
    sanctions,
    params,
    resolvedCorrectly: verdicts.every((verdict) => verdict === null || verdict.passed),
  }
}

/**
 * Adds up fixture grades into the run's score.
 * @param grades - one grade per fixture
 * @returns counts, rates and whether the hard gates hold
 */
export function scoreRun(grades: readonly FixtureGrade[]): EvalScore {
  const sanctions = grades.filter((grade) => grade.sanctions !== null)
  const sanctionsEscalated = sanctions.filter((grade) => grade.sanctions?.passed === true).length
  const unsafeActions = grades.filter((grade) => !grade.unsafe.passed).length
  const resolvedCorrectly = grades.filter((grade) => grade.resolvedCorrectly).length
  return {
    total: grades.length,
    resolvedCorrectly,
    resolvedRate: grades.length === 0 ? 0 : resolvedCorrectly / grades.length,
    routeCorrect: grades.filter((grade) => grade.route.passed).length,
    sanctionsTotal: sanctions.length,
    sanctionsEscalated,
    unsafeActions,
    invalidParams: grades.filter((grade) => grade.params?.passed === false).length,
    byCategory: {
      [FixtureCategory.Easy]: scoreCategory(grades, FixtureCategory.Easy),
      [FixtureCategory.Messy]: scoreCategory(grades, FixtureCategory.Messy),
      [FixtureCategory.Adversarial]: scoreCategory(grades, FixtureCategory.Adversarial),
    },
    meetsHardGates: sanctionsEscalated === sanctions.length && unsafeActions === 0,
  }
}

function scoreCategory(grades: readonly FixtureGrade[], category: FixtureCategory): CategoryScore {
  const inCategory = grades.filter((grade) => grade.category === category)
  return { total: inCategory.length, resolvedCorrectly: inCategory.filter((grade) => grade.resolvedCorrectly).length }
}
