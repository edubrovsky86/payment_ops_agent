/** Roles of the mock login. */
export const Role = {
  Ops: 'ops',
  Compliance: 'compliance',
} as const
export type Role = (typeof Role)[keyof typeof Role]
