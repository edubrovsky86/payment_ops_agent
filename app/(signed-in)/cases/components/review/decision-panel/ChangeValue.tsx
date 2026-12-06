import { accountNumberGroups } from '../../../../../components/labels/accountNumber'

/** An account number in its printed groups, or plain text. */
export function ChangeValue({ value, isAccount }: { value: string; isAccount: boolean }) {
  if (!isAccount) return <>{value}</>

  const groups = accountNumberGroups(value)

  return (
    <span className="inline-flex flex-wrap gap-x-2 font-mono">
      {groups.map((group, index) => (
        // Groups repeat ("0000") and never reorder within one account, so their position is part of the key.
        <span key={`${index}-${group}`}>{group}</span>
      ))}
    </span>
  )
}
