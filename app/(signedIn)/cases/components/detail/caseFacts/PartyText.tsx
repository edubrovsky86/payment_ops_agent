import { accountNumberGroups } from '../../../../../components/labels/accountNumber'

import type { Party } from '../../../../../../contract/rails/railTypes'

/** A party's name, then its account number in the groups it is printed in. */
export function PartyText({ party }: { party: Party }) {
  const groups = accountNumberGroups(party.account)
  const network = party.network ? `on ${party.network}` : null

  const networkNote = network ? <span className="font-sans text-muted">{network}</span> : null

  return (
    <>
      {party.name}
      <br />
      <span className="inline-flex flex-wrap gap-x-2 font-mono">
        {groups.map((group, index) => (
          // Groups repeat ("0000"), and their order is fixed by the account number, so the position is the key.
          <span key={`${index}-${group}`}>{group}</span>
        ))}
        {networkNote}
      </span>
    </>
  )
}
