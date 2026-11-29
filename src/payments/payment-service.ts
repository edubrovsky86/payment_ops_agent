import { ConflictError, ValidationError } from '../errors'
import { AccountKind, PaymentStatus } from '../types/constants'
import { PaymentEventType } from '../types/evidence'
import { InternalEventKind, RAIL_CURRENCY } from './constants'
import { InsufficientFundsError } from './errors'
import { PaymentTrigger, nextStatus } from './lifecycle'
import { PostingStep } from './postings'
import { isSameRequest } from './request'

import type { LedgerReader } from '../ledger/types'
import type { Rail, RailInstruction } from '../rails/types'
import type { Clock } from '../types/clock'
import type { RailName } from '../types/constants'
import type { PaymentPoster } from './payment-poster'
import type { CreatePaymentRequest, PaymentRecord, PaymentStore, PaymentTransaction } from './types'

/** What the payment service is built from. */
export interface PaymentServiceDependencies {
  readonly store: PaymentStore
  readonly poster: PaymentPoster
  readonly accounts: Pick<LedgerReader, 'getAccount'>
  readonly rails: readonly Rail[]
  readonly clock: Clock
}

/** A payment event the service records itself, with the kind that makes its id stable. */
interface InternalEvent {
  readonly type: PaymentEventType
  readonly kind: string
}

/** Creates payments: checks the balance, holds the money, and sends the payment to its rail. */
export class PaymentService {
  constructor(deps: PaymentServiceDependencies) {
    this._store = deps.store
    this._poster = deps.poster
    this._accounts = deps.accounts
    this._rails = new Map(deps.rails.map((rail) => [rail.name, rail]))
    this._clock = deps.clock
  }

  /**
   * Creates a payment, or returns the one the same `idempotencyKey` created before. A repeated request whose
   * payment never reached the rail is sent again. The hold is posted with the payment, in one transaction.
   * @param request - the payment instruction
   * @returns the payment as it stands: `submitted`, or `rejected` when the rail refused it before sending
   * @throws InsufficientFundsError when the account cannot cover the amount
   * @throws ConflictError when the key was used for a different request
   */
  public async createPayment(request: CreatePaymentRequest): Promise<PaymentRecord> {
    const payment = await this._store.transaction((tx) => this._createOrFind(tx, request))
    return payment.status === PaymentStatus.Created ? this._submit(payment) : payment
  }

  private async _createOrFind(tx: PaymentTransaction, request: CreatePaymentRequest): Promise<PaymentRecord> {
    const inserted = await tx.insertPayment(request)
    if (!inserted) return this._findSame(tx, request)
    await this._assertCanPay(tx, inserted)
    await this._poster.post(tx.ledger, inserted, PostingStep.Hold)
    await this._recordInternal(tx, inserted, { type: PaymentEventType.Created, kind: InternalEventKind.Created })
    return inserted
  }

  private async _findSame(tx: PaymentTransaction, request: CreatePaymentRequest): Promise<PaymentRecord> {
    const existing = await tx.findByIdempotencyKey(request.idempotencyKey)
    if (!existing || !isSameRequest(existing, request)) {
      throw new ConflictError(`Idempotency key reused with a different request: ${request.idempotencyKey}`)
    }
    return existing
  }

  private async _assertCanPay(tx: PaymentTransaction, payment: PaymentRecord): Promise<void> {
    if (payment.currency !== RAIL_CURRENCY[payment.rail]) {
      throw new ValidationError(`${payment.rail} payments are in ${RAIL_CURRENCY[payment.rail]}`)
    }
    const account = await this._accounts.getAccount(payment.debitAccountId)
    if (account.kind !== AccountKind.Customer || account.currency !== payment.currency) {
      throw new ValidationError('The paying account must be a customer account in the payment currency')
    }
    const balance = await tx.lockedBalance(payment.debitAccountId)
    if (balance < payment.amount) {
      throw new InsufficientFundsError(`Balance ${balance} cannot cover ${payment.amount}`)
    }
  }

  private async _submit(payment: PaymentRecord): Promise<PaymentRecord> {
    const result = await this._rail(payment.rail).submit(toInstruction(payment))
    return this._store.transaction(async (tx) => {
      const current = await tx.lockPayment(payment.id)
      if (current.status !== PaymentStatus.Created) return current
      return result.type === 'railSubmitted' ? this._markSubmitted(tx, current) : this._markRejected(tx, current)
    })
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
  private readonly _accounts: Pick<LedgerReader, 'getAccount'>
  private readonly _rails: ReadonlyMap<RailName, Rail>
  private readonly _clock: Clock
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
