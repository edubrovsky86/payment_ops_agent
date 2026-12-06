import { Field } from '../ui/Field'
import { Select, type SelectOption } from '../ui/form-controls/Select'

/** The first choice of every filter: no filtering. */
const ALL_OPTION: SelectOption = { value: '', label: 'All' }

/** Props of `FilterSelect`. */
interface FilterSelectProps {
  readonly name: string
  readonly label: string
  readonly options: readonly SelectOption[]
  readonly selected: string | undefined
}

/** A labelled select with an "All" choice. */
export function FilterSelect({ name, label, options, selected }: FilterSelectProps) {
  const value = selected ?? ''
  const choices = [ALL_OPTION, ...options]

  return (
    <Field label={label}>
      <Select name={name} defaultValue={value} options={choices} />
    </Field>
  )
}
