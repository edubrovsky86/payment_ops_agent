import type { ReasonCode } from '../../../contract/rails/reasonCodes'
import type { Rail, RailEventListener, RailInstruction, RailSubmitResult, RefusalReason } from '../../rails/rail'
import type { RailEvent } from '../../rails/railEvent'
import type { Clock } from '../../types/clock'
import type { RailName } from '../../../contract/rails/railName'
import { railEventIdSchema } from '../../../contract/ids/entityIds'
import { attempt } from './attempt'

/** What a `MockRail` does with a payment. */
export type MockRailOutcome = MockSettle | MockSettleThenReturn | MockReject | MockRefuse

/** The rail accepts and settles the payment. */
export interface MockSettle {
  readonly type: 'mockSettle'
}

/** The rail settles the payment, then the beneficiary bank returns it. */
export interface MockSettleThenReturn {
  readonly type: 'mockSettleThenReturn'
  readonly reasonCode: ReasonCode
}

/** The rail accepts the payment, then rejects it. */
export interface MockReject {
  readonly type: 'mockReject'
  readonly reasonCode: ReasonCode
}

/** The rail refuses the payment before it leaves. */
export interface MockRefuse {
  readonly type: 'mockRefuse'
  readonly reason: RefusalReason
}

/** Options of `MockRail`. */
export interface MockRailOptions {
  readonly name: RailName
  readonly clock: Clock
  /** Decides what happens to each payment. Settles every payment by default. */
  readonly outcome?: (instruction: RailInstruction) => MockRailOutcome
}

/** In-memory rail. Events are queued by `submit` and delivered to listeners by `flush`. */
export class MockRail implements Rail {
  constructor(options: MockRailOptions) {
    this.name = options.name
    this._clock = options.clock
    this._outcome = options.outcome ?? ((): MockRailOutcome => ({ type: 'mockSettle' }))
  }

  public submit(instruction: RailInstruction): Promise<RailSubmitResult> {
    return attempt((): RailSubmitResult => {
      if (this._submitted.has(instruction.paymentId)) return { type: 'railSubmitted' }

      const outcome = this._outcome(instruction)
      if (outcome.type === 'mockRefuse') return { type: 'railRefused', reason: outcome.reason }

      this._submitted.add(instruction.paymentId)
      this._pending.push(this._accepted(instruction), ...this._followUps(instruction, outcome))

      return { type: 'railSubmitted' }
    })
  }

  public subscribe(listener: RailEventListener): () => void {
    this._listeners.add(listener)
    return () => {
      this._listeners.delete(listener)
    }
  }

  /** Delivers every queued event to the listeners, in order. */
  public flush(): Promise<void> {
    return attempt(() => {
      for (const event of this._pending.splice(0)) {
        for (const listener of this._listeners) listener(event)
      }
    })
  }

  private _followUps(instruction: RailInstruction, outcome: Exclude<MockRailOutcome, MockRefuse>): RailEvent[] {
    switch (outcome.type) {
      case 'mockSettle':
        return [this._settled(instruction)]
      case 'mockSettleThenReturn':
        return [this._settled(instruction), this._returned(instruction, outcome.reasonCode)]
      case 'mockReject':
        return [this._rejected(instruction, outcome.reasonCode)]
      default:
        return outcome satisfies never
    }
  }

  private _accepted(instruction: RailInstruction): RailEvent {
    return { type: 'railAccepted', ...this._base(instruction, 'accepted') }
  }

  private _settled(instruction: RailInstruction): RailEvent {
    return { type: 'railSettled', ...this._base(instruction, 'settled') }
  }

  private _rejected(instruction: RailInstruction, reasonCode: ReasonCode): RailEvent {
    return { type: 'railRejected', reasonCode, ...this._base(instruction, 'rejected') }
  }

  private _returned(instruction: RailInstruction, reasonCode: ReasonCode): RailEvent {
    return { type: 'railReturned', reasonCode, ...this._base(instruction, 'returned') }
  }

  private _base(instruction: RailInstruction, kind: string): Pick<RailEvent, 'id' | 'paymentId' | 'occurredAt'> {
    return {
      id: railEventIdSchema.parse(`${instruction.paymentId}:${kind}`),
      paymentId: instruction.paymentId,
      occurredAt: this._clock.now(),
    }
  }

  public readonly name: RailName
  private readonly _clock: Clock
  private readonly _outcome: (instruction: RailInstruction) => MockRailOutcome
  private readonly _submitted = new Set<string>()
  private readonly _pending: RailEvent[] = []
  private readonly _listeners = new Set<RailEventListener>()
}
