import { z } from 'zod'

import { reasonCodeSchema } from '../../../contract/rails/reasonCodes'
import { paymentIdSchema, railEventIdSchema } from '../../../contract/ids/entityIds'
import { RailEventType } from '../../rails/railEvent'

import type { RailEvent } from '../../rails/railEvent'

const baseFields = {
  id: railEventIdSchema,
  paymentId: paymentIdSchema,
  occurredAt: z.iso.datetime(),
}

const railEventPayloadSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal(RailEventType.RailAccepted), ...baseFields }),
  z.object({ type: z.literal(RailEventType.RailSettled), ...baseFields }),
  z.object({ type: z.literal(RailEventType.RailRejected), reasonCode: reasonCodeSchema, ...baseFields }),
  z.object({ type: z.literal(RailEventType.RailReturned), reasonCode: reasonCodeSchema, ...baseFields }),
])

/**
 * Turns a rail event into the JSON stored in the inbox.
 * @param event - the rail event
 * @returns the JSON form, with the time as an ISO string
 */
export function serializeRailEvent(event: RailEvent): z.input<typeof railEventPayloadSchema> {
  return { ...event, occurredAt: event.occurredAt.toISOString() }
}

/**
 * Reads an inbox payload back into a rail event. The payload comes from a `jsonb` column, so it is validated.
 * @param payload - the stored JSON
 * @returns the rail event
 * @throws ZodError when the payload is not a rail event
 */
export function parseRailEvent(payload: unknown): RailEvent {
  const parsed = railEventPayloadSchema.parse(payload)
  return { ...parsed, occurredAt: new Date(parsed.occurredAt) }
}
