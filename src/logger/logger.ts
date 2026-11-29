import { pino } from 'pino'
import type { Logger } from 'pino'

/** Structured logger used everywhere. */
export type { Logger }

/** Creates the process-wide Pino logger. */
export function createLogger(level: string): Logger {
  return pino({ level, redact: ['req.headers.cookie', 'req.headers.authorization'] })
}

/** Returns a logger that adds the given bindings (for example a request id) to every line. */
export function childLogger(logger: Logger, bindings: Record<string, string>): Logger {
  return logger.child(bindings)
}
