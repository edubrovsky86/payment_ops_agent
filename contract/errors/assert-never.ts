import { UnreachableError } from './app.errors'

function bigintToString(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value
}

/** Marks a branch the compiler proves unreachable, so a new union member fails to compile where it is unhandled. */
export function assertNever(value: never): never {
  throw new UnreachableError(`Unhandled value: ${JSON.stringify(value, bigintToString)}`)
}
