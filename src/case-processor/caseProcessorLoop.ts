import { setTimeout as sleep } from 'node:timers/promises'

import { nextPollDelayMs } from './caseProcessorPolling'

import type { Logger } from '../logger'

/** One unit of polling work. */
export interface CaseWork {
  /** Claims and handles at most one case. @returns whether a case was claimed */
  processNext(): Promise<boolean>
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

async function pollOnce(processor: CaseWork, logger: Logger): Promise<boolean> {
  try {
    return await processor.processNext()
  } catch (err) {
    logger.error({ err }, 'Case poll failed')
    return false
  }
}

async function waitOrStop(stop: AbortSignal): Promise<void> {
  try {
    await sleep(nextPollDelayMs(Math.random()), undefined, { signal: stop })
  } catch {
    // aborted by the stop signal: the loop ends
  }
}
