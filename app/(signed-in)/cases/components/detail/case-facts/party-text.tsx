import { accountNumberGroups } from '../../../../../components/labels/account-number'

import type { Party } from '../../../../../../contract/rails/rail-types'

/** A party's name, then its account number in the groups it is printed in. */
export function PartyText({ party }: { party: Party }) {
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
