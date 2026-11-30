# config
`env.ts`: `loadEnv()` parses and validates environment variables with Zod. The only reader of `process.env`. `internalApiBaseUrl(env)` is the loopback URL Server Components use to call this process's own `/api`. Depends on: zod.
