import { ConflictError, ValidationError } from '../../../contract/errors/appErrors'
import { PaymentStatus, PaymentEventType } from '../../../contract/payments/payment'
import { InsufficientFundsError, PaymentTimeoutError } from '../paymentErrors'
import { PaymentTrigger, nextStatus } from '../paymentLifecycle'
import { PostingStep } from '../postings/paymentPostings'
import { assertPayableRequest, isSameRequest } from './paymentRequest'
import { withTimeout } from '../../async/boundedAsync'
import { assertOpenCaseRoom, MAX_OPEN_CASES } from './openCaseBudget'
import { RailSubmitResultType } from '../../rails/rail'
import { screenPayment } from '../../screening/screenPayment'
import { ScreeningResultType } from '../../screening/screenPayment'

import type { LedgerReader } from '../../ledger/ledger'
import type { Rail, RailInstruction, RailSubmitResult } from '../../rails/rail'
import type { Logger } from '../../logger/logger'
import type { Clock } from '../../clock/clock'
import type { ScreeningMatch } from '../../screening/screenPayment'
import type { RailName } from '../../../contract/rails/railTypes'
import type { PaymentPoster } from '../postings/paymentPostings'
import type { CreatePaymentRequest, PaymentRecord } from '../paymentRecord'
import type { PaymentStore, PaymentTransaction } from '../paymentStore'

/** Kinds of the payment events the service records itself. The rail's own events keep the rail's ids. */
export const InternalEventKind = {
  Created: 'created',
  Submitted: 'submitted',
  Refused: 'refused',
  Screened: 'screened',
} as const

/** A rail that has not answered by now is treated as down: the payment stays `created` until recovery sends it again. SEPA Instant allows 10 s end to end. */
const RAIL_SUBMIT_TIMEOUT_MS = 10_000

/** A payment and whether the call stored it (false: the idempotency key had created it before). */
export interface CreatedPayment {
  readonly payment: PaymentRecord
  readonly created: boolean
}

/** What the payment service is built from. */
export interface PaymentServiceDependencies {
  readonly store: PaymentStore
  readonly poster: PaymentPoster
  readonly accounts: LedgerReader
  readonly rails: readonly Rail[]
  readonly clock: Clock
  readonly logger: Logger
  /** Overrides `RAIL_SUBMIT_TIMEOUT_MS`. */
  readonly railSubmitTimeoutMs?: number
  /** Overrides `MAX_OPEN_CASES`, for tests that need more open payments than the cap. */
  readonly maxOpenCases?: number
}

/** A payment event the service records itself, with the kind that makes its id stable. */
interface InternalEvent {
  readonly type: PaymentEventType
  readonly kind: string
}

function toInstruction(payment: PaymentRecord): RailInstruction {
  return {
    paymentId: payment.id,
    amount: payment.amount,
    currency: payment.currency,
    debtor: payment.debtor,
    creditor: payment.creditor,
    remittanceText: payment.remittanceText,
  }
}

/**
 * Creates payments: screens the parties, checks the open-case budget and the balance, holds the money, and sends the
 * payment to its rail.
 */
export class PaymentService {
  constructor(deps: PaymentServiceDependencies) {
    this._store = deps.store
    this._poster = deps.poster
    this._accounts = deps.accounts
    this._rails = new Map(deps.rails.map((rail) => [rail.name, rail]))
    this._clock = deps.clock
    this._logger = deps.logger
    this._railSubmitTimeoutMs = deps.railSubmitTimeoutMs ?? RAIL_SUBMIT_TIMEOUT_MS
    this._maxOpenCases = deps.maxOpenCases ?? MAX_OPEN_CASES
  }

  /**
   * Creates a payment, or returns the one the same `idempotencyKey` created before. The hold is posted with the
   * payment, in one transaction. A repeated request whose payment never reached the rail is sent again.
   * @param request - the payment instruction
   * @returns the payment as it stands: `submitted`, `rejected` when sanctions screening matched a party (no hold,
   *   never sent) or the rail refused it before sending, or `created` when the rail did not answer. A `created`
   *   payment has its hold and is sent again by the same key or by `PaymentRecoveryService`, so the caller must not
   *   treat it as an error
   * @throws ValidationError when the amount, currency or paying account is wrong
   * @throws InsufficientFundsError when the account cannot cover the amount
   * @throws ConflictError when the key was used for a different request, or a new key finds the open-case budget
   *   (`MAX_OPEN_CASES`) used up. A replay of an existing key is never refused by the budget
   */
  public async createPayment(request: CreatePaymentRequest): Promise<PaymentRecord> {
    return (await this.createPaymentOutcome(request)).payment
  }

  /**
   * Like `createPayment`, and says whether this call stored the payment or found the one the key created before.
   * @param request - the payment instruction
   * @returns the payment as it stands, and `created` (false on an idempotent replay)
   */
  public async createPaymentOutcome(request: CreatePaymentRequest): Promise<CreatedPayment> {
    assertPayableRequest(request, await this._accounts.getAccount(request.debitAccountId))
    this._rail(request.rail)
    await this._assertResentPaymentExists(request)
    await this._poster.load()
    const stored = await this._store.transaction((tx) => this._createOrFind(tx, request))

    const payment =
      stored.payment.status === PaymentStatus.Created ? await this.submitCreated(stored.payment) : stored.payment

    return { payment, created: stored.created }
  }

  /**
   * Refuses up front when the payments of `idempotencyKeys` not stored yet would pass the open-case budget, so a batch
   * is refused before it starts when there is no room. It is a pre-check only: the lock ends with its own transaction,
   * so a concurrent creation can still use the room up. The cap itself holds, because each payment is checked again,
   * under the lock, when it is stored. A replayed batch adds nothing and passes.
   * @param idempotencyKeys - the keys of the payments about to be created
   * @throws ConflictError when the open work plus the new payments exceeds `MAX_OPEN_CASES`
   */
  public async assertRoomFor(idempotencyKeys: readonly string[]): Promise<void> {
    const load = await this._store.transaction(async (tx) => {
      let adding = 0
      for (const key of idempotencyKeys) if (!(await tx.findByIdempotencyKey(key))) adding += 1

      return { open: await tx.lockAndCountOpenCases(), adding }
    })

    assertOpenCaseRoom(load, this._maxOpenCases)
  }

  /**
   * Sends a payment that is still `created` to its rail (the rail ignores a payment it already has). A rail that
   * throws or does not answer in time is logged, and the payment stays `created`.
   * @param payment - the payment
   * @returns the payment as it stands afterwards
   */
  public async submitCreated(payment: PaymentRecord): Promise<PaymentRecord> {
    await this._poster.load()
    const result = await this._sendToRail(payment)
    if (!result) return payment

    return this._store.transaction(async (tx) => {
      const current = await tx.lockPayment(payment.id)
      if (current.status !== PaymentStatus.Created) return current

      return result.type === RailSubmitResultType.RailSubmitted
        ? this._markSubmitted(tx, current)
        : this._markRejected(tx, current)
    })
  }

  private async _assertResentPaymentExists(request: CreatePaymentRequest): Promise<void> {
    if (request.resendsPaymentId && !(await this._store.findPayment(request.resendsPaymentId))) {
      throw new ValidationError(`The payment to resend does not exist: ${request.resendsPaymentId}`)
    }
  }

  private async _createOrFind(tx: PaymentTransaction, request: CreatePaymentRequest): Promise<CreatedPayment> {
    const inserted = await tx.insertPayment(request)
    if (!inserted) return { payment: await this._findSame(tx, request), created: false }

    // Screening comes first: a listed party is refused before any money is held, whatever the budget or balance.
    const screening = screenPayment(inserted)
    if (screening.type === ScreeningResultType.ScreeningMatch) {
      return { payment: await this._refuseListed(tx, inserted, screening), created: true }
    }

    // The count includes the payment just inserted; a refusal rolls the insert back.
    assertOpenCaseRoom({ open: (await tx.lockAndCountOpenCases()) - 1, adding: 1 }, this._maxOpenCases)
    await this._assertCanPay(tx, inserted)
    await this._poster.post(tx.ledger, inserted, PostingStep.Hold)
    await this._recordInternal(tx, inserted, { type: PaymentEventType.Created, kind: InternalEventKind.Created })

    return { payment: inserted, created: true }
  }

  /**
   * A sanctions hit is `rejected` in the transaction that stored it: no hold, no rail call, no case. The customer is
   * not told why (no tipping off); the `screened` event and the log line are the record.
   */
  private async _refuseListed(
    tx: PaymentTransaction,
    payment: PaymentRecord,
    match: ScreeningMatch,
  ): Promise<PaymentRecord> {
    const status = nextStatus(payment.status, PaymentTrigger.Refuse, payment.rail)

    await tx.updateStatus({ paymentId: payment.id, status })
    await this._recordInternal(tx, payment, { type: PaymentEventType.Rejected, kind: InternalEventKind.Screened })

    this._logger.warn(
      {
        paymentId: payment.id,
        listEntryId: match.entry.id,
        party: match.party,
        basis: match.basis,
        score: match.score,
      },
      'Sanctions screening refused the payment before the hold',
    )

    return { ...payment, status }
  }

  private async _findSame(tx: PaymentTransaction, request: CreatePaymentRequest): Promise<PaymentRecord> {
    const existing = await tx.findByIdempotencyKey(request.idempotencyKey)

    if (!existing || !isSameRequest(existing, request)) {
      throw new ConflictError(`Idempotency key reused with a different request: ${request.idempotencyKey}`)
    }

    return existing
  }

  private async _assertCanPay(tx: PaymentTransaction, payment: PaymentRecord): Promise<void> {
    const balance = await tx.lockedBalance(payment.debitAccountId)
    if (balance < payment.amount) {
      throw new InsufficientFundsError(`Balance ${balance} cannot cover ${payment.amount}`)
    }
  }

  private async _sendToRail(payment: PaymentRecord): Promise<RailSubmitResult | undefined> {
    try {
      return await withTimeout(this._rail(payment.rail).submit(toInstruction(payment)), {
        timeoutMs: this._railSubmitTimeoutMs,
        timeoutError: () => new PaymentTimeoutError(`${payment.rail} rail`, this._railSubmitTimeoutMs),
      })
    } catch (err) {
      this._logger.warn({ err, paymentId: payment.id }, 'Rail submit failed, payment stays created for recovery')
      return undefined
    }
  }

  private async _markSubmitted(tx: PaymentTransaction, payment: PaymentRecord): Promise<PaymentRecord> {
    const status = nextStatus(payment.status, PaymentTrigger.Submit, payment.rail)

    await tx.updateStatus({ paymentId: payment.id, status })
    await this._recordInternal(tx, payment, { type: PaymentEventType.Submitted, kind: InternalEventKind.Submitted })

    return { ...payment, status }
  }

  private async _markRejected(tx: PaymentTransaction, payment: PaymentRecord): Promise<PaymentRecord> {
    const status = nextStatus(payment.status, PaymentTrigger.Refuse, payment.rail)

    await this._poster.post(tx.ledger, payment, PostingStep.Release)
    await tx.updateStatus({ paymentId: payment.id, status })
    await this._recordInternal(tx, payment, { type: PaymentEventType.Rejected, kind: InternalEventKind.Refused })

    return { ...payment, status }
  }

  private async _recordInternal(tx: PaymentTransaction, payment: PaymentRecord, event: InternalEvent): Promise<void> {
    await tx.recordEvent({
      id: `${payment.id}:${event.kind}`,
      paymentId: payment.id,
      type: event.type,
      occurredAt: this._clock.now(),
    })
  }

  private _rail(name: RailName): Rail {
    const rail = this._rails.get(name)
    if (!rail) throw new ValidationError(`No rail configured for ${name}`)

    return rail
  }

  private readonly _store: PaymentStore
  private readonly _poster: PaymentPoster
  private readonly _accounts: LedgerReader
  private readonly _rails: ReadonlyMap<RailName, Rail>
  private readonly _clock: Clock
  private readonly _logger: Logger
  private readonly _railSubmitTimeoutMs: number
  private readonly _maxOpenCases: number
}
