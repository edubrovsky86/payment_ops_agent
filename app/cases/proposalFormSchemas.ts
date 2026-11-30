import { z } from 'zod'

import { Confidence } from '../../src/gateway/confidence'
import { FixAction } from '../../src/cases/fixAction'

/** The fixes a reviewer can propose. `escalate` is only proposed by the agent. */
export const editableActionSchema = z.enum([FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo])
export type EditableAction = z.infer<typeof editableActionSchema>

/** Schema of the confidence select. */
export const confidenceSchema = z.enum(Confidence)
