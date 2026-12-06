import { describe, expect, it } from 'vitest'

import { createServerWiring } from '../server-wiring'
import { createDatabase } from '../../db/database'
import { createPool } from '../../db/create-pool'
import { createLogger } from '../../logger/logger'

describe('createServerWiring', () => {
  describe('with the scenarios of the repository', () => {
    it('builds every service the app needs, and starts and stops cleanly', async () => {
      const db = createDatabase(createPool('postgres://unused:unused@localhost:1/unused'))

      const wiring = await createServerWiring({
        db,
        logger: createLogger('silent'),
        auth: { sessionSecret: 'x'.repeat(32), secureCookie: false },
      })

      wiring.start()
      await wiring.stop()
      await db.destroy()

      expect(Object.keys(wiring.services).sort()).toStrictEqual([
        'audit',
        'auth',
        'caseActions',
        'cases',
        'checkReady',
        'demo',
        'evals',
        'ledger',
        'logger',
        'overview',
        'payments',
        'reconciliation',
        'reversals',
      ])
    })
  })
})
