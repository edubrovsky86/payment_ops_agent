'use client'

import { RailName } from '../../../../../../contract/rails/railTypes'
import { FixAction } from '../../../../../../contract/cases/caseEnums.consts'
import { Field } from '../../../../../components/ui/Field'
import { TextArea } from '../../../../../components/ui/form-controls/TextArea'
import { TextInput } from '../../../../../components/ui/form-controls/TextInput'

import type { ProposalFormValues } from '../proposal-form-values/proposalFormValues'

/** Props of `ProposalParams`. `onValueChange` gets the fields that changed. */
interface ProposalParamsProps {
  readonly values: ProposalFormValues
  readonly rail: RailName
  readonly disabled: boolean
  readonly onValueChange: (patch: Partial<ProposalFormValues>) => void
}

/** Visible lines of the message to the customer. */
const MESSAGE_ROWS = 2

/** The labels of the parameter fields. */
const LABEL = {
  message: 'Message to the customer',
  creditorName: 'Corrected beneficiary name',
  creditorAccount: 'Corrected IBAN or wallet address',
  network: 'Network',
} as const

/** The fields of the chosen action's parameters. A network only applies to the stablecoin rail. */
export function ProposalParams({ values, rail, disabled, onValueChange }: ProposalParamsProps) {
  const changeMessage = (message: string): void => onValueChange({ message })
  const changeCreditorName = (creditorName: string): void => onValueChange({ creditorName })
  const changeCreditorAccount = (creditorAccount: string): void => onValueChange({ creditorAccount })
  const changeNetwork = (network: string): void => onValueChange({ network })

  if (values.action === FixAction.RequestInfo) {
    return (
      <Field label={LABEL.message}>
        <TextArea value={values.message} rows={MESSAGE_ROWS} disabled={disabled} onValueChange={changeMessage} />
      </Field>
    )
  }

  if (values.action !== FixAction.ResendCorrected) return null

  const onStablecoin = rail === RailName.Stablecoin

  const networkField = onStablecoin ? (
    <Field label={LABEL.network}>
      <TextInput value={values.network} disabled={disabled} onValueChange={changeNetwork} />
    </Field>
  ) : null

  return (
    <>
      <Field label={LABEL.creditorName}>
        <TextInput value={values.creditorName} disabled={disabled} onValueChange={changeCreditorName} />
      </Field>
      <Field label={LABEL.creditorAccount}>
        <TextInput value={values.creditorAccount} disabled={disabled} onValueChange={changeCreditorAccount} />
      </Field>
      {networkField}
    </>
  )
}
