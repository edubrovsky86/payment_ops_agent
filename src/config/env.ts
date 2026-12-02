import { z } from 'zod'

import { DEFAULT_POOL_MAX } from '../db/createPool'

/** The values of `NODE_ENV`. */
export const NodeEnv = { Development: 'development', Test: 'test', Production: 'production' } as const
export type NodeEnv = (typeof NodeEnv)[keyof typeof NodeEnv]

/** How a boolean flag is written in the environment. */
const FlagValue = { True: 'true', False: 'false' } as const

const MIN_SESSION_SECRET_LENGTH = 32
const DEFAULT_PORT = 3000

const envSchema = z.object({
  NODE_ENV: z.enum(NodeEnv).default(NodeEnv.Development),
  PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  /** Connections per process; replicas × this must stay under the database's limit (docs/deploy-kubernetes.md). */
  DB_POOL_MAX: z.coerce.number().int().positive().default(DEFAULT_POOL_MAX),
  /** When set, the case processor serves `GET /health` on this port for a liveness probe. */
  PROCESSOR_HEALTH_PORT: z.coerce.number().int().positive().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  LLM_AGENT_MODEL: z.string().min(1).default('claude-haiku-5-5'),
  LLM_EVAL_MODEL: z.string().min(1).default('claude-haiku-5-5'),
  SESSION_SECRET: z.string().min(MIN_SESSION_SECRET_LENGTH),
  DEMO_RESET_ALLOWED: z
    .enum(FlagValue)
    .default(FlagValue.False)
    .transform((value) => value === FlagValue.True),
})

/** Validated application configuration. */
export type Env = z.infer<typeof envSchema>

/**
 * Parses and validates environment variables. This is the only place that reads `process.env`.
 * @param source - raw variables, defaults to `process.env`
 * @throws ZodError listing every missing or invalid variable
 */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  return envSchema.parse(source)
}

/**
 * Where the server calls its own `/api` from Server Components. The Express server serves Next.js in the same
 * process, so this is the loopback address and the port the server listens on, never a host from a request.
 * @param env - validated configuration
 * @returns for example `http://127.0.0.1:3000`
 */
export function internalApiBaseUrl(env: Pick<Env, 'PORT'>): string {
  return `http://127.0.0.1:${env.PORT}`
}
