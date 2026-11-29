/** Who handles a case. Screening sets `compliance` before rules or the agent see the case. */
export const CaseRoute = {
  Rules: 'rules',
  Agent: 'agent',
  Compliance: 'compliance',
} as const
export type CaseRoute = (typeof CaseRoute)[keyof typeof CaseRoute]
