import { InvalidPaymentTransitionError, PaymentNotFoundError } from '../payment.errors'
import { nextStatus, PaymentTrigger } from '../payment-lifecycle'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { paymentIdSchema } from '../../../contract/ids/entity-ids.types'
import { toMinorUnits } from '../../../contract/money/minor-units'

import type { LedgerReader, LedgerWriter } from '../../ledger/ledger.types'
import type { RailEvent } from '../../rails/rail-event.types'
import type { AccountId, PaymentId, RailEventId } from '../../../contract/ids/entity-ids.types'
import type { MinorUnits } from '../../../contract/money/minor-units'
import type { CreatePaymentRequest, PaymentRecord } from '../payment-record.types'
import type {
  NewPaymentEvent,
  PaymentStore,
  PaymentTransaction,
  PendingEventsPage,
  StatusChange,
} from '../payment-store.types'

type InboxState = 'pending' | 'applied' | 'discarded'

interface InboxEntry {
  readonly event: RailEvent
  readonly receivedAt: Date
  state: InboxState
  attempts: number
}

/** Whether one lifecycle step takes this payment, on its rail, to the status. */
function lifecycleAllows(payment: PaymentRecord, status: PaymentStatus): boolean {
  return Object.values(PaymentTrigger).some((trigger) => {
    try {
      return nextStatus(payment.status, trigger, payment.rail) === status
    } catch {
      return false
    }
  })
}

/** In-memory payment store. A transaction that throws restores the payments and events it changed. */
export class MockPaymentStore implements PaymentStore {
  constructor(
    private readonly _ledger: LedgerWriter & LedgerReader,
    private readonly _clock: () => Date,
  ) {}

  public transaction<T>(work: (tx: PaymentTransaction) => Promise<T>): Promise<T> {
    return this._exclusive(() => this._run(work))
  }

  private _exclusive<T>(work: () => Promise<T> | T): Promise<T> {
    const result = this._turn.then(work)

    this._turn = result.then(
      () => undefined,
      () => undefined,
    )

    return result
  }

  private async _run<T>(work: (tx: PaymentTransaction) => Promise<T>): Promise<T> {
    const payments = new Map(this._payments)
    const events = new Map(this._events)
    const inbox = new Map([...this._inbox].map(([id, entry]) => [id, { ...entry }]))

    try {
      return await work(this._tx())
    } catch (err) {
      this._payments = payments
      this._events = events
      this._inbox = inbox

      throw err
    }
  }

  public findPayment(paymentId: PaymentId): Promise<PaymentRecord | undefined> {
    return Promise.resolve(this._payments.get(paymentId))
  }

  public listCreatedBefore(cutoff: Date, limit: number): Promise<readonly PaymentRecord[]> {
    return Promise.resolve(
      this.payments()
        .filter((payment) => payment.status === PaymentStatus.Created && new Date(payment.createdAt) < cutoff)
        .slice(0, limit),
    )
  }

  public listAwaitingCase(limit: number): Promise<readonly PaymentRecord[]> {
    return Promise.resolve(
      this.payments()
        .filter(
          (payment) =>
            (payment.status === PaymentStatus.Failed || payment.status === PaymentStatus.Returned) &&
            payment.caseOpenedAt === undefined,
        )
        .slice(0, limit),
    )
  }

  public markCaseOpened(paymentId: PaymentId): Promise<void> {
    return this._exclusive(() => {
      const payment = this._get(paymentId)
      this._payments.set(paymentId, { ...payment, caseOpenedAt: this._clock().toISOString() })
    })
  }

  public saveInboundEvent(event: RailEvent): Promise<void> {
    return this._exclusive(() => {
      if (!this._inbox.has(event.id)) {
        this._inbox.set(event.id, { event, receivedAt: this._clock(), state: 'pending', attempts: 0 })
      }
    })
  }

  public listPendingEvents(receivedBefore: Date, limit: number): Promise<PendingEventsPage> {
    const pending = [...this._inbox.values()].filter((entry) => entry.state === 'pending')
    const heads = new Map<PaymentId, InboxEntry>()

    for (const entry of pending) if (!heads.has(entry.event.paymentId)) heads.set(entry.event.paymentId, entry)

    const chosen = [...heads.values()]
      .filter((head) => head.receivedAt < receivedBefore)
      .sort((a, b) => a.attempts - b.attempts)
      .slice(0, limit)
      .map((head) => head.event.paymentId)

    const events = pending
      .filter((entry) => chosen.includes(entry.event.paymentId))
      .map((entry) => ({ event: entry.event, attempts: entry.attempts, receivedAt: entry.receivedAt }))

    return Promise.resolve({ events, malformed: [] })
  }

  public recordReplayFailure(eventId: string): Promise<number> {
    return this._exclusive(() => {
      const entry = this._inbox.get(eventId)
      if (!entry) throw new Error(`No inbox event ${eventId}`)

      entry.attempts += 1

      return entry.attempts
    })
  }

  public discardInboundEvent(eventId: string): Promise<void> {
    return this._exclusive(() => {
      const entry = this._inbox.get(eventId)
      if (entry && entry.state === 'pending') entry.state = 'discarded'
    })
  }

  /** The state of every inbox event, by event id. */
  public inboxStates(): Record<string, string> {
    return Object.fromEntries([...this._inbox].map(([id, entry]) => [id, entry.state]))
  }

  /**
   * Sets how many cases count as `new` or `processing` for the open-case budget. The mock stores no cases.
   * @param count - the cases waiting for the case processor
   */
  public setOpenCases(count: number): void {
    this._openCases = count
  }

  /** Every payment, in creation order. */
  public payments(): PaymentRecord[] {
    return [...this._payments.values()]
  }

  /** The recorded events, in recording order. */
  public events(): NewPaymentEvent[] {
    return [...this._events.values()]
  }

  private _tx(): PaymentTransaction {
    return {
      ledger: this._ledger,
      insertPayment: (request) => Promise.resolve(this._insert(request)),
      findByIdempotencyKey: (key) => Promise.resolve(this.payments().find((payment) => payment.idempotencyKey === key)),
      lockPayment: (id) => Promise.resolve(this._get(id)),
      lockedBalance: (accountId) => this._balance(accountId),
      lockAndCountOpenCases: () => Promise.resolve(this._openCases + this._mayBecomeCases()),
      updateStatus: (change) => Promise.resolve(this._update(change)),
      recordEvent: (event) => Promise.resolve(this._record(event)),
      claimInboundEvent: (eventId) => Promise.resolve(this._inbox.get(eventId)?.state === 'pending'),
      markInboundEventApplied: (eventId) => Promise.resolve(this._setState(eventId, 'applied')),
    }
  }

  private _insert(request: CreatePaymentRequest): PaymentRecord | undefined {
    if (this.payments().some((payment) => payment.idempotencyKey === request.idempotencyKey)) return undefined

    const id = paymentIdSchema.parse(`payment-${this._payments.size + 1}`)

    const record: PaymentRecord = {
      id,
      idempotencyKey: request.idempotencyKey,
      rail: request.rail,
      status: PaymentStatus.Created,
      amount: request.amount,
      currency: request.currency,
      debitAccountId: request.debitAccountId,
      debtor: request.debtor,
      creditor: request.creditor,
      remittanceText: request.remittanceText,
      ...(request.resendsPaymentId ? { resendsPaymentId: request.resendsPaymentId } : {}),
      createdAt: this._clock().toISOString(),
    }

    this._payments.set(id, record)

    return record
  }

  private _mayBecomeCases(): number {
    return this.payments().filter(
      (payment) =>
        payment.status === PaymentStatus.Created ||
        payment.status === PaymentStatus.Submitted ||
        ((payment.status === PaymentStatus.Failed || payment.status === PaymentStatus.Returned) &&
          payment.caseOpenedAt === undefined),
    ).length
  }

  private _get(id: PaymentId): PaymentRecord {
    const payment = this._payments.get(id)
    if (!payment) throw new PaymentNotFoundError(`Payment not found: ${id}`)

    return payment
  }

  private async _balance(accountId: AccountId): Promise<MinorUnits> {
    return toMinorUnits((await this._ledger.getBalance(accountId)).amount)
  }

  /** Changes the status, refusing a step outside the lifecycle as the database does (migration 020). */
  private _update(change: StatusChange): void {
    const payment = this._get(change.paymentId)
    if (change.status !== payment.status && !lifecycleAllows(payment, change.status)) {
      throw new InvalidPaymentTransitionError(payment.status, `go to ${change.status}`)
    }
    this._payments.set(change.paymentId, {
      ...payment,
      status: change.status,
      ...(change.settledAt ? { settledAt: change.settledAt.toISOString() } : {}),
    })
  }

  private _setState(eventId: RailEventId, state: InboxState): void {
    const entry = this._inbox.get(eventId)
    if (entry) entry.state = state
  }

  private _record(event: NewPaymentEvent): boolean {
    if (this._events.has(event.id)) return false

    this._events.set(event.id, event)

    return true
  }

  /** Transactions run one at a time, because a rollback restores a snapshot of the whole store. */
  private _turn: Promise<void> = Promise.resolve()
  private _payments = new Map<PaymentId, PaymentRecord>()
  private _events = new Map<string, NewPaymentEvent>()
  private _inbox = new Map<string, InboxEntry>()
  private _openCases = 0
}
