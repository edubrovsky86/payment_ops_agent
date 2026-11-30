/** Approvals a proposal needs before the gateway acts on it. */
export const ApprovalsRequired = {
  None: 0,
  One: 1,
  Two: 2,
} as const
export type ApprovalsRequired = (typeof ApprovalsRequired)[keyof typeof ApprovalsRequired]
