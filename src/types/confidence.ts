/** How sure the rule or the agent is of its proposal. */
export const Confidence = {
  Low: 'low',
  Medium: 'medium',
  High: 'high',
} as const
export type Confidence = (typeof Confidence)[keyof typeof Confidence]
