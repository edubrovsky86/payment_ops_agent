/** SEPA reason codes: ISO 20022 external status reason codes. Values are stored and never renamed. */
export const SepaReasonCode = {
  IncorrectAccountNumber: 'AC01',
  ClosedAccount: 'AC04',
  InsufficientFunds: 'AM04',
  TimeoutAtCreditorAgent: 'AB05',
  NameMismatch: 'BE01',
  DuplicatePayment: 'DUPL',
  ReasonNotSpecified: 'MS03',
  NarrativeReason: 'NARR',
  RegulatoryReason: 'RR04',
} as const
export type SepaReasonCode = (typeof SepaReasonCode)[keyof typeof SepaReasonCode]
