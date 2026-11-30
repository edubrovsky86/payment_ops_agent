/** The only fixes the gateway can carry out. */
export const FixAction = {
  ReturnToSender: 'return_to_sender',
  ResendCorrected: 'resend_corrected',
  RequestInfo: 'request_info',
  Escalate: 'escalate',
} as const
export type FixAction = (typeof FixAction)[keyof typeof FixAction]
