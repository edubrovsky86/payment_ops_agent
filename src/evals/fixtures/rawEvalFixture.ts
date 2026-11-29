import type { evalFixtureSchema } from './evalFixture'
import type { z } from 'zod'

/** A fixture as written down: JSON-shaped, amounts as decimal strings of minor units. */
export type RawEvalFixture = z.input<typeof evalFixtureSchema>
export type RawEvidence = RawEvalFixture['evidence']
export type RawPayment = RawEvidence['payment']
export type RawParty = RawPayment['debtor']
export type RawExpected = RawEvalFixture['expected']
