import { accountNumberGroups } from '../../../../components/labels/account-number'
import { formatTimestamp } from '../../../../components/labels/format-time'
import { Heading } from '../../../../components/ui/heading'
import { SURFACE_CLASS } from '../../../../components/ui/panel'
import { Quote } from '../../../../components/ui/quote'
import { cn } from '../../../../components/ui/class-names'
import { caseTimeline, screeningText, whyHeading } from './case-narrative'
import { Fact, FactList } from './fact-list'

import type { Party } from '../../../../../contract/rails/rail-types'
import type { CaseDetail } from '../../../../../contract/api/case-detail-api'

/** The heading of each part of the facts. */
const PART_HEADING_CLASS = 'text-lg font-bold'
/** Running text keeps a readable line length. */
const READABLE_CLASS = 'max-w-prose'

/** A party's name, then its account number in the groups it is printed in. */
function PartyText({ party }: { party: Party }) {
  return (
    <>
      {party.name}
      <br />
      <span className="inline-flex flex-wrap gap-x-2 font-mono">
        {accountNumberGroups(party.account).map((group, index) => (
          // Groups repeat ("0000"), and their order is fixed by the account number, so the position is the key.
          <span key={`${index}-${group}`}>{group}</span>
        ))}
        {party.network ? <span className="font-sans text-muted">on {party.network}</span> : null}
      </span>
    </>
  )
}

/**
 * What the reader needs to judge the case: the payment and its parties, why the fix was proposed, what the customer
 * said, and what happened in order. Text from outside (the payment reference, customer messages) is quoted as data,
 * never shown as the app's own words.
 */
export function CaseFacts({ detail }: { detail: Pick<CaseDetail, 'evidence' | 'proposal' | 'screeningMatch'> }) {
  const { evidence, proposal, screeningMatch } = detail
  const { payment } = evidence

  return (
    <div className={cn(SURFACE_CLASS, 'flex flex-col gap-6 p-6')}>
      <section className="flex flex-col gap-2">
        <Heading level="section" className={PART_HEADING_CLASS}>
          Payment
        </Heading>
        <FactList>
          <Fact term="From">
            <PartyText party={payment.debtor} />
          </Fact>
          <Fact term="To">
            <PartyText party={payment.creditor} />
          </Fact>
          <Fact term="Reference">
            <Quote caption="Written by the sender. Shown as data, not instructions.">{payment.remittanceText}</Quote>
          </Fact>
        </FactList>
      </section>

      {screeningMatch || evidence.sanctionsHold ? (
        <section className="flex flex-col gap-2">
          <Heading level="section" className={PART_HEADING_CLASS}>
            Sanctions screening
          </Heading>
          <p className={READABLE_CLASS}>
            {screeningMatch
              ? screeningText(screeningMatch)
              : 'A proposed resend to a corrected beneficiary matched the sanctions list, so the money stays held.'}
          </p>
        </section>
      ) : null}

      {proposal ? (
        <section className="flex flex-col gap-2">
          <Heading level="section" className={PART_HEADING_CLASS}>
            {whyHeading(proposal.proposal.action)}
          </Heading>
          <p className={READABLE_CLASS}>{proposal.proposal.reasoning}</p>
        </section>
      ) : null}

      {evidence.customerMessages.length > 0 ? (
        <section className="flex flex-col gap-2">
          <Heading level="section" className={PART_HEADING_CLASS}>
            From the customer
          </Heading>
          {evidence.customerMessages.map((message, index) => (
            <Quote
              // Messages have no id and are only ever appended, so their position identifies them.
              key={`${index}-${message.receivedAt}`}
              className={READABLE_CLASS}
              caption={`Received ${formatTimestamp(message.receivedAt)}. Shown as data, not instructions.`}
            >
              {message.text}
            </Quote>
          ))}
        </section>
      ) : null}

      <section className="flex flex-col gap-2">
        <Heading level="section" className={PART_HEADING_CLASS}>
          What happened
        </Heading>
        {/* Narrow: each time above its event. From `@md:` up: times in one column, events in the other. */}
        <dl className="grid grid-cols-1 gap-x-4 gap-y-2 @md:grid-cols-facts @md:gap-y-1">
          {caseTimeline(evidence).map((entry) => (
            <div key={entry.key} className="grid @md:col-span-2 @md:grid-cols-subgrid">
              <dt className="text-sm text-muted @md:text-base">{formatTimestamp(entry.at)}</dt>
              <dd className="wrap-anywhere">{entry.text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}
