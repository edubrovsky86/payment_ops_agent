/** Refuses new payments while too many cases wait for the case processor. `OpenCaseBudget` implements it. */
export interface CaseBudget {
  /** @throws ConflictError when too many cases are open */
  assertRoom(): Promise<void>

  /**
   * Like `assertRoom`, but a replay of a payment that already exists always passes.
   * @param idempotencyKey - the key of the payment about to be created
   * @throws ConflictError when the key is new and too many cases are open
   */
  assertRoomForPayment(idempotencyKey: string): Promise<void>
}
