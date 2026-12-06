import { describe, expect, it, vi } from 'vitest'

import { createCaseRouter } from '../case-processor-wiring'
import { createDatabase } from '../../db/database'
import { createPool } from '../../db/create-pool'
import { createLogger } from '../../logger/logger'

import type { CaseQueue } from '../case-processor'

const queue: CaseQueue = {
  claimNext: () => Promise.resolve(undefined),
  release: () => Promise.resolve(true),
  escalate: () => Promise.resolve(true),
}

describe('createCaseRouter', () => {
  describe('when ANTHROPIC_API_KEY is absent', () => {
    it('warns once that cases for the agent are escalated', async () => {
      const logger = createLogger('silent')
      const warn = vi.spyOn(logger, 'warn')
      const db = createDatabase(createPool('postgres://unused:unused@localhost:1/unused'))

      const router = createCaseRouter({
        db,
        queue,
        logger,
        llm: { ANTHROPIC_API_KEY: undefined, LLM_AGENT_MODEL: 'model' },
      })

      expect({ hasRouter: typeof router.routeCase, warnings: warn.mock.calls.length }).toStrictEqual({
        hasRouter: 'function',
        warnings: 1,
      })

      await db.destroy()
    })
  })

  describe('when ANTHROPIC_API_KEY is set', () => {
    it('does not warn', async () => {
      const logger = createLogger('silent')
      const warn = vi.spyOn(logger, 'warn')
      const db = createDatabase(createPool('postgres://unused:unused@localhost:1/unused'))

      createCaseRouter({ db, queue, logger, llm: { ANTHROPIC_API_KEY: 'sk-test', LLM_AGENT_MODEL: 'model' } })

      expect(warn).not.toHaveBeenCalled()
      await db.destroy()
    })
  })
})
