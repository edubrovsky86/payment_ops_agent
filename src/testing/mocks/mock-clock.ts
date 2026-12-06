import type { Clock } from '../../clock/clock'

/** A clock that only moves when the test says so. */
export class MockClock implements Clock {
  constructor(start: Date = new Date('2026-01-01T00:00:00.000Z')) {
    this._current = start.getTime()
  }

  /** Returns the current mock time. */
  public now(): Date {
    return new Date(this._current)
  }

  /**
   * Moves the clock forward.
   * @param milliseconds - how far to move
   */
  public advance(milliseconds: number): void {
    this._current += milliseconds
  }

  private _current: number
}
