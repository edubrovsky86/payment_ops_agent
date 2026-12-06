'use client'

import { RailName } from '../../../../../../contract/rails/rail-types'
import { FixAction } from '../../../../../../contract/cases/case-enums.consts'
import { Field } from '../../../../../components/ui/field'
import { TextArea } from '../../../../../components/ui/form-controls/text-area'
import { TextInput } from '../../../../../components/ui/form-controls/text-input'

import type { ProposalFormValues } from '../proposal-form-values/proposal-form-values'

/** Props of `ProposalParams`. `onValueChange` gets the fields that changed. */
interface ProposalParamsProps {
  readonly values: ProposalFormValues
  readonly rail: RailName
  readonly disabled: boolean
  readonly onValueChange: (patch: Partial<ProposalFormValues>) => void
}

/** Visible lines of the message to the customer. */
const MESSAGE_ROWS = 2

/** The fields of the chosen action's parameters. */
export function ProposalParams({ values, rail, disabled, onValueChange }: ProposalParamsProps) {
  if (values.action === FixAction.RequestInfo) {
    return (
      <Field label="Message to the customer">
        <TextArea
          value={values.message}
          rows={MESSAGE_ROWS}
          disabled={disabled}
          onValueChange={(message) => onValueChange({ message })}
        />
      </Field>
    )
  }

  if (values.action === FixAction.ResendCorrected) {
    return (
      <>
        <Field label="Corrected beneficiary name">
          <TextInput
            value={values.creditorName}
            disabled={disabled}
            onValueChange={(creditorName) => onValueChange({ creditorName })}
          />
        </Field>
        <Field label="Corrected IBAN or wallet address">
          <TextInput
            value={values.creditorAccount}
            disabled={disabled}
            onValueChange={(creditorAccount) => onValueChange({ creditorAccount })}
          />
        </Field>
        {rail === RailName.Stablecoin ? (
          <Field label="Network">
            <TextInput
              value={values.network}
              disabled={disabled}
              onValueChange={(network) => onValueChange({ network })}
            />
          </Field>
        ) : null}
      </>
    )
  }

  return null
}
