import { UnreachableError } from '../../../../contract/errors/app.errors'
import { assertNever } from '../../../../contract/errors/assert-never'
import { CaseStatus, FixAction } from '../../../../contract/cases/case-enums.consts'
import type { FixPosting } from './fix-posting'
import { planFixPosting } from './fix-posting'
import { buildResendRequest } from './build-resend-request'

import type { CreatePaymentRequest } from '../../../payments'
import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'
import type { OpenProposal } from '../open-proposal'
import type { SuspenseAndHoldAccounts } from '../../../ledger'

/** What carrying out an approved fix does. */
export type FixPlan = ReturnFix | ResendFix | InfoRequestFix

/** Tags of `FixPlan`. */
export const FixPlanType = {
  ReturnFix: 'returnFix',
  ResendFix: 'resendFix',
  InfoRequestFix: 'infoRequestFix',
} as const

/** `return_to_sender`: post the fix with the failed payment as reference, and close the case. */
export interface ReturnFix {
  readonly type: typeof FixPlanType.ReturnFix
  readonly posting: FixPosting
  readonly caseStatus: typeof CaseStatus.Closed
}

/** `resend_corrected`: create the corrected payment, post the fix with it as reference, and close the case. */
export interface ResendFix {
  readonly type: typeof FixPlanType.ResendFix
  readonly resend: CreatePaymentRequest
  readonly posting: FixPosting
  readonly caseStatus: typeof CaseStatus.Closed
}

/** `request_info`: no money moves and the case waits for the customer. */
export interface InfoRequestFix {
  readonly type: typeof FixPlanType.InfoRequestFix
  readonly caseStatus: typeof CaseStatus.AwaitingInfo
}

function postingOf(action: FixAction, evidence: EvidenceBundle, railAccounts: SuspenseAndHoldAccounts): FixPosting {
  const posting = planFixPosting(action, evidence, railAccounts)

  if (posting === undefined) throw new UnreachableError('A fix that posts needs entries')

  return posting
}

/**
 * Works out what the last approval of a proposal carries out. Pure.
 * @param open - the approved proposal with real values
 * @param railAccounts - the suspense and holds accounts of the payment's rail
 * @returns the posting, the payment to create and the case status the fix leads to
 * @throws UnreachableError for `escalate`, which is never approved
 */
export function planFix(open: OpenProposal, railAccounts: SuspenseAndHoldAccounts): FixPlan {
  const { real } = open
  const { evidence } = open.record

  switch (real.action) {
    case FixAction.ReturnToSender:
      return {
        type: FixPlanType.ReturnFix,
        posting: postingOf(real.action, evidence, railAccounts),
        caseStatus: CaseStatus.Closed,
      }
    case FixAction.ResendCorrected:
      return {
        type: FixPlanType.ResendFix,
        resend: buildResendRequest(evidence, real, open.stored.id),
        posting: postingOf(real.action, evidence, railAccounts),
        caseStatus: CaseStatus.Closed,
      }
    case FixAction.RequestInfo:
      return { type: FixPlanType.InfoRequestFix, caseStatus: CaseStatus.AwaitingInfo }
    case FixAction.Escalate:
      throw new UnreachableError('An escalation needs no approval')
    default:
      return assertNever(real)
  }
}
