/** The verdict of one grader on one fixture. */
export interface GradeResult {
  readonly passed: boolean
  /** One short sentence saying why, for the per-case table. */
  readonly detail: string
}
