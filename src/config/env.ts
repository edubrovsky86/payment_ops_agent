import { z } from 'zod'

const MIN_SESSION_SECRET_LENGTH = 32
const DEFAULT_PORT = 3000

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  ANTHROPIC_API_KEY: z.string().optional(),
  LLM_AGENT_MODEL: z.string().min(1).default('claude-sonnet-5-5'),
  LLM_EVAL_MODEL: z.string().min(1).default('claude-haiku-5-5'),
  SESSION_SECRET: z.string().min(MIN_SESSION_SECRET_LENGTH),
  DEMO_RESET_ALLOWED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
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
