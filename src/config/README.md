# config
Reads and validates environment variables with Zod and fails fast at startup. It is the only reader of `process.env`: every other module receives the parsed config. Entry point: `loadEnv()`. Depends on: zod.
