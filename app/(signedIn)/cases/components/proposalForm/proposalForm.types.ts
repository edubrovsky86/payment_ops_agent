import { z } from 'zod'

import { Confidence } from '../../../../../contract/gateway/proposal.types'

/** Schema of the confidence select. */
export const confidenceSchema = z.enum(Confidence)
