import styles from './FormControls.module.css'

/** One choice of a `Select`. */
export interface SelectOption {
  readonly value: string
  readonly label: string
}

/** Props of `Select`. Set `value` and `onChange` for a controlled select, or `name` and `defaultValue` in a plain form. */
interface SelectProps {
  readonly options: readonly SelectOption[]
  readonly name?: string
  readonly defaultValue?: string
  readonly value?: string
  readonly disabled?: boolean
  readonly onChange?: (value: string) => void
}

/** A drop-down choice. Put it in a `Field` for its label. */
export function Select({ options, name, defaultValue, value, disabled, onChange }: SelectProps) {
  return (
    <select
      name={name}
      defaultValue={defaultValue}
      value={value}
      disabled={disabled}
      onChange={onChange ? (event) => onChange(event.target.value) : undefined}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

/** Props of `TextInput`. */
interface TextInputProps {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly name?: string
  readonly disabled?: boolean
  readonly maxLength?: number
  readonly required?: boolean
  readonly autoComplete?: string
}

/** A single line of text. Put it in a `Field` for its label. */
export function TextInput({ value, onChange, name, disabled, maxLength, required, autoComplete }: TextInputProps) {
  return (
    <input
      type="text"
      name={name}
      value={value}
      maxLength={maxLength}
      required={required}
      autoComplete={autoComplete}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

/** Props of `TextArea`. `rows` is the visible height in lines. */
interface TextAreaProps {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly rows: number
  readonly disabled?: boolean
  readonly maxLength?: number
}

/** Several lines of text. Put it in a `Field` for its label. */
export function TextArea({ value, onChange, rows, disabled, maxLength }: TextAreaProps) {
  return (
    <textarea
      value={value}
      rows={rows}
      maxLength={maxLength}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

/** Props of `Radio`. */
interface RadioProps {
  readonly name: string
  readonly value: string
  readonly label: string
  readonly checked: boolean
  readonly onChange: () => void
}

/** One radio button with its label. Group several in a `Fieldset`. */
export function Radio({ name, value, label, checked, onChange }: RadioProps) {
  return (
    <label className={styles.radio}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} />
      {label}
    </label>
  )
}
