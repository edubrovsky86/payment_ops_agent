import type { RailEvent } from '../rails/railEvent'

/** A pending inbox event and how it has fared so far. */
export interface PendingInboundEvent {
  readonly event: RailEvent
  /** Failed replays so far. */
  readonly attempts: number
  readonly receivedAt: Date
}

/** An inbox row whose payload cannot be read as a rail event. */
export interface MalformedInboundEvent {
  readonly id: string
  readonly error: string
}

/** Answer of `PaymentStore.listPendingEvents`. */
export interface PendingEventsPage {
  readonly events: readonly PendingInboundEvent[]
  readonly malformed: readonly MalformedInboundEvent[]
}
