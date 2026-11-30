import pg from 'pg'

const PG_TYPE_INT8 = 20
const PG_TYPE_NUMERIC = 1700
const POOL_MAX = 10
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

/**
 * Creates the one connection pool of a process, with a size cap and a per-query timeout.
 * An idle connection that the server closes (a restart, a dropped database) makes the pool emit `error`, and an
 * unhandled `error` event would stop the process: `onError` receives it (log it), and without one it is ignored.
 * @param databaseUrl - the connection string
 * @param onError - called with the error of an idle connection
 */
export function createPool(databaseUrl: string, onError: (err: Error) => void = ignoreIdleError): pg.Pool {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: POOL_MAX,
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
