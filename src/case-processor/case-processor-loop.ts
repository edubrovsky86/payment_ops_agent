import { setTimeout as sleep } from 'node:timers/promises'
import type { CaseProcessor } from './case-processor'

import type { Logger } from '../logger'

/** Fast enough for the demo, light on the database (src/case-processor/README.md). */
export const CASE_POLL_INTERVAL_MS = 2_000

/** Random extra wait so several case processors do not poll in step (src/case-processor/README.md). */
export const CASE_POLL_JITTER_MS = 500

/** What the loop polls: the processor's `processNext`, so the loop's unit tests can pass a plain mock. */
export type CaseWork = Pick<CaseProcessor, 'processNext'>

export async function pollOnce(processor: CaseWork, logger: Logger): Promise<boolean> {
  try {
    return await processor.processNext()
  } catch (err) {
    logger.error({ err }, 'Case poll failed')
    return false
  }
}

/**
 * The wait before the next poll: the interval plus up to the jitter.
 * @param random - a number in [0, 1), `Math.random` in production
 */
export function nextPollDelayMs(random: number): number {
  return CASE_POLL_INTERVAL_MS + Math.floor(random * CASE_POLL_JITTER_MS)
}

export async function waitOrStop(stop: AbortSignal): Promise<void> {
  try {
    await sleep(nextPollDelayMs(Math.random()), undefined, { signal: stop })
  } catch {
    // aborted by the stop signal: the loop ends
  }
}

/**
 * Polls for cases until `stop` aborts. After a claimed case it polls again at once; when the queue is empty it
 * waits the interval plus jitter. A failing poll is logged and retried after the same wait. Returns once the
 * case in flight (if any) is done.
 */
export async function runCaseProcessorLoop(processor: CaseWork, stop: AbortSignal, logger: Logger): Promise<void> {
  while (!stop.aborted) {
    if (await pollOnce(processor, logger)) continue
    await waitOrStop(stop)
  }
}
