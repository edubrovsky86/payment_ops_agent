import type { Logger } from '../logger/logger'

/** How long the in-flight case may take after a stop signal before the process exits anyway. */
export const SHUTDOWN_TIMEOUT_MS = 10_000

const STOP_SIGNALS = ['SIGTERM', 'SIGINT'] as const
const EXIT_OK = 0
const EXIT_FAILURE = 1

/** The process functions the shutdown uses, injected so tests do not exit the test runner. */
export interface ShutdownProcess {
  on(event: string, listener: (...args: unknown[]) => void): unknown
  exit(code: number): never
}

/** What shuts down: the loop to stop and the resources to close afterwards. */
export interface CaseProcessorShutdown {
  readonly stop: AbortController
  /** Resolves when the loop has finished its in-flight case. */
  readonly loopDone: () => Promise<void>
  /** Ends the lease of the case still in flight, so another case processor takes it at once. */
  readonly releaseInFlight: () => Promise<void>
  readonly closeDatabase: () => Promise<void>
}

/**
 * Wires the process lifecycle in one place. On `SIGTERM` or `SIGINT`: stop claiming, wait for the in-flight case
 * (up to `SHUTDOWN_TIMEOUT_MS`), close the database pool, exit. On `unhandledRejection` or `uncaughtException`:
 * log once and exit.
 */
export function installShutdown(shutdown: CaseProcessorShutdown, proc: ShutdownProcess, logger: Logger): void {
  let shuttingDown = false

  async function timeOut(): Promise<void> {
    logger.warn('Shutdown timed out with a case in flight, releasing it')

    try {
      await shutdown.releaseInFlight()
    } catch (err) {
      logger.error({ err }, 'Releasing the in-flight case failed')
    }

    proc.exit(EXIT_FAILURE)
  }

  async function shutDown(signal: string): Promise<void> {
    if (shuttingDown) return

    shuttingDown = true
    logger.info({ signal }, 'Shutting down')
    shutdown.stop.abort()
    const timer = setTimeout(() => void timeOut(), SHUTDOWN_TIMEOUT_MS)

    timer.unref()

    try {
      await shutdown.loopDone()
      await shutdown.closeDatabase()
      proc.exit(EXIT_OK)
    } catch (err) {
      logger.error({ err }, 'Shutdown failed')
      proc.exit(EXIT_FAILURE)
    }
  }

  function crash(message: string, err: unknown): void {
    logger.fatal({ err }, message)
    proc.exit(EXIT_FAILURE)
  }

  for (const signal of STOP_SIGNALS) proc.on(signal, () => void shutDown(signal))

  proc.on('unhandledRejection', (err) => crash('Unhandled rejection', err))
  proc.on('uncaughtException', (err) => crash('Uncaught exception', err))
}
