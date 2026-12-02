import pg from 'pg'

const PG_TYPE_INT8 = 20
const PG_TYPE_NUMERIC = 1700
/** The default pool size; `DB_POOL_MAX` overrides it per process. */
export const DEFAULT_POOL_MAX = 10
const STATEMENT_TIMEOUT_MS = 10_000
const CONNECTION_TIMEOUT_MS = 5_000

/** Parses `int8` and `numeric` columns to `bigint` (a fractional `numeric` value, such as an AVG, throws), so money sums never pass through a JS number. */
const bigintTypes: pg.CustomTypesConfig = {
  getTypeParser: (oid: number): ((value: string) => unknown) =>
    oid === PG_TYPE_INT8 || oid === PG_TYPE_NUMERIC ? parseBigInt : defaultParser(oid),
}

function defaultParser(oid: number): (value: string) => unknown {
  const parser: (value: string) => unknown = pg.types.getTypeParser(oid) as (value: string) => unknown
  return parser
}

function parseBigInt(value: string): bigint {
  return BigInt(value)
}

/** How a process sizes its pool, reports idle connection errors and how long idle connections live. */
export interface PoolOptions {
  /** Most connections the pool opens; `DEFAULT_POOL_MAX` when absent. */
  readonly max?: number
  /** Called with the error of an idle connection; ignored when absent. */
  readonly onError?: (err: Error) => void
  /** How long an unused connection stays open; pg's default (10 s) when absent. */
  readonly idleTimeoutMillis?: number
}

/**
 * Creates the one connection pool of a process, with a size cap and a per-query timeout.
 * An idle connection that the server closes (a restart, a dropped database) makes the pool emit `error`, and an
 * unhandled `error` event would stop the process: `onError` receives it (log it), and without one it is ignored.
 * @param databaseUrl - the connection string
 */
export function createPool(databaseUrl: string, options: PoolOptions = {}): pg.Pool {
  const { max = DEFAULT_POOL_MAX, onError = ignoreIdleError, idleTimeoutMillis } = options
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max,
    ...(idleTimeoutMillis === undefined ? {} : { idleTimeoutMillis }),
    statement_timeout: STATEMENT_TIMEOUT_MS,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    types: bigintTypes,
  })

  pool.on('error', onError)

  return pool
}

function ignoreIdleError(): void {
  // Idle connection errors are harmless: the pool drops that client and opens another on demand.
}
