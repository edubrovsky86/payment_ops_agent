import styles from './FilterSelect.module.css'

/** Props of `FilterSelect`. */
interface FilterSelectProps {
  readonly name: string
  readonly label: string
  readonly options: readonly { readonly value: string; readonly label: string }[]
  readonly selected: string | undefined
}

/** A labelled select with an "All" choice. */
export function FilterSelect({ name, label, options, selected }: FilterSelectProps) {
  return (
    <label className={styles.field}>
      {label}
      <select name={name} defaultValue={selected ?? ''}>
        <option value="">All</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}
