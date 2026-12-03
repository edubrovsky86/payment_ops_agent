import { partySchema } from '../../../contract/rails/railTypes'

import type { Party } from '../../../contract/rails/railTypes'
import type { Payments } from '../../db/schema'

/** The columns of `payments` that hold the debtor and the creditor. */
export type PaymentPartyColumns = Pick<
  Payments,
  'debtor_name' | 'debtor_account' | 'debtor_network' | 'creditor_name' | 'creditor_account' | 'creditor_network'
>

/**
 * The columns to write for a payment's debtor and creditor.
 * @param debtor - who pays
 * @param creditor - who is paid
 * @returns the column values
 */
export function toPartyColumns(debtor: Party, creditor: Party): PaymentPartyColumns {
  return {
    debtor_name: debtor.name,
    debtor_account: debtor.account,
    debtor_network: debtor.network ?? null,
    creditor_name: creditor.name,
    creditor_account: creditor.account,
    creditor_network: creditor.network ?? null,
  }
}

function toParty(name: string, account: string, network: string | null): Party {
  return partySchema.parse(network === null ? { name, account } : { name, account, network })
}

/**
 * The debtor and creditor of a stored payment, parsed with `partySchema`.
 * @param row - the payment row
 * @returns the two parties
 */
export function partiesOf(row: PaymentPartyColumns): { debtor: Party; creditor: Party } {
  return {
    debtor: toParty(row.debtor_name, row.debtor_account, row.debtor_network),
    creditor: toParty(row.creditor_name, row.creditor_account, row.creditor_network),
  }
}
