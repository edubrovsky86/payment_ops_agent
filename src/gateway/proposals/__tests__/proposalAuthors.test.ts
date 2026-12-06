import { describe, expect, it } from 'vitest'

import { authorNameOf, policyActorOf, sourceOf, storedPolicyActor } from '../proposalAuthors'
import { CaseRoute } from '../../../../contract/cases/case.enums'
import { ProposalSource } from '../../../../contract/gateway/proposal.types'
import { Role } from '../../../../contract/auth/session.types'

import type { ProposalAuthor } from '../proposalAuthors'

const RULES: ProposalAuthor = { type: 'rulesAuthor' }
const AGENT: ProposalAuthor = { type: 'agentAuthor', model: 'm', promptVersion: 'v1' }
const HUMAN: ProposalAuthor = { type: 'humanAuthor', displayName: 'Ana', role: Role.Compliance }

describe('proposalAuthors', () => {
  describe('sourceOf and authorNameOf', () => {
    it('map each author to its source and stored name', () => {
      expect([RULES, AGENT, HUMAN].map((author) => [sourceOf(author), authorNameOf(author)])).toStrictEqual([
        [ProposalSource.Rules, 'rules'],
        [ProposalSource.Agent, 'agent'],
        [ProposalSource.Human, 'Ana'],
      ])
    })
  })

  describe('policyActorOf', () => {
    it('gives rules and the agent a system actor and a reviewer a user actor with the role', () => {
      expect([RULES, AGENT, HUMAN].map(policyActorOf)).toStrictEqual([
        { type: 'systemActor', source: ProposalSource.Rules },
        { type: 'systemActor', source: ProposalSource.Agent },
        { type: 'userActor', name: 'Ana', role: Role.Compliance },
      ])
    })
  })

  describe('storedPolicyActor', () => {
    it('uses the role that fits the route for a stored reviewer', () => {
      const author = { source: ProposalSource.Human, name: 'Ana' }

      expect(storedPolicyActor(author, CaseRoute.Compliance)).toStrictEqual({
        type: 'userActor',
        name: 'Ana',
        role: Role.Compliance,
      })

      expect(storedPolicyActor(author, CaseRoute.Agent)).toStrictEqual({
        type: 'userActor',
        name: 'Ana',
        role: Role.Ops,
      })
    })

    it('gives a stored agent proposal a system actor', () => {
      expect(storedPolicyActor({ source: ProposalSource.Agent, name: 'agent' }, CaseRoute.Agent)).toStrictEqual({
        type: 'systemActor',
        source: ProposalSource.Agent,
      })
    })
  })
})
