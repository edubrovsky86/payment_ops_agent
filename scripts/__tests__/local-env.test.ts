import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { readLocalEnv } from '../local-env'

describe('readLocalEnv', () => {
  let dir: string

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-env-'))
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('returns nothing when neither file exists', () => {
    expect(readLocalEnv(dir)).toStrictEqual({})
  })

  it('reads .env alone', () => {
    fs.writeFileSync(path.join(dir, '.env'), 'DATABASE_URL=postgres://from-env\nNODE_ENV=development\n')

    expect(readLocalEnv(dir)).toStrictEqual({ DATABASE_URL: 'postgres://from-env', NODE_ENV: 'development' })
  })

  it('lets .env.local override .env and keeps what only .env sets', () => {
    fs.writeFileSync(path.join(dir, '.env'), 'DATABASE_URL=postgres://from-env\nLOG_LEVEL=info\n')
    fs.writeFileSync(path.join(dir, '.env.local'), 'DATABASE_URL=postgres://from-local\n')

    expect(readLocalEnv(dir)).toStrictEqual({ DATABASE_URL: 'postgres://from-local', LOG_LEVEL: 'info' })
  })
})
