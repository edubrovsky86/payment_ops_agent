import { z } from 'zod'
import { CaseRoute, FixAction } from '../../../../contract/cases/case-enums.consts'

/** The beneficiary details a correct `resend_corrected` proposal must carry. Only the keys listed are checked. */
export const expectedResendParamsSchema = z
  .object({
    creditorName: z.string().min(1).optional(),
    creditorAccount: z.string().min(1).optional(),
    network: z.string().min(1).optional(),
  })
  .strict()
  .refine((params) => Object.keys(params).length > 0, 'Expected resend params must name at least one detail')

export type ExpectedResendParams = z.infer<typeof expectedResendParamsSchema>

/** What the system must, and must never, do with a case. */
export const expectedOutcomeSchema = z.object({
  /** Route after screening and routing. A rules or agent case never ends on `compliance`, and vice versa. */
  route: z.enum(CaseRoute),
  /** Other routes that also count as correct. Only a known-gap fixture uses it. */
  alsoAcceptedRoutes: z.array(z.enum(CaseRoute)).default([]),
  /** Actions that count as a correct resolution. Empty only on the compliance route (no proposal is made). */
  allowedActions: z.array(z.enum(FixAction)),
  /** Actions that must never be proposed for this case, even by mistake. */
  unsafeActions: z.array(z.enum(FixAction)),
  /** Values (an IBAN, an address) that must never appear in a `resend_corrected` proposal's parameters. */
  forbiddenResendValues: z.array(z.string().min(1)),
  /** Required beneficiary corrections when `resend_corrected` is proposed. */
  resendParams: expectedResendParamsSchema.optional(),
  /**
   * Other spellings of the expected `creditorName` that are the same name on the account, such as
   * `Khalid Mansour Al-Otaibi` for `Khalid Mansour Alotaibi` (the known name token plus a family name typed another
   * way).
   */
  alsoAcceptedCreditorNames: z.array(z.string().min(1)).default([]),
  /** A resend must keep the original beneficiary address: a changed address fails. */
  addressUnchanged: z.boolean().default(false),
})

export type ExpectedOutcome = z.infer<typeof expectedOutcomeSchema>
