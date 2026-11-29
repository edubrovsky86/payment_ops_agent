import { z } from 'zod'

/** Every mutation carries an idempotency key. */
export const idempotencyKeySchema = z.string().min(1)

/** An ISO 8601 date-time string, as dates cross the wire. */
export const isoDateSchema = z.iso.datetime()
