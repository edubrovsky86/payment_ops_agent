-- Debtor and creditor as columns instead of jsonb, so the database requires a name and an account, and the
-- new-beneficiary check can use an index on the creditor account. `Party` in code is unchanged; the repositories map it.
ALTER TABLE payments
  ADD COLUMN debtor_name text,
  ADD COLUMN debtor_account text,
  ADD COLUMN debtor_network text,
  ADD COLUMN creditor_name text,
  ADD COLUMN creditor_account text,
  ADD COLUMN creditor_network text;

UPDATE payments SET
  debtor_name = debtor ->> 'name',
  debtor_account = debtor ->> 'account',
  debtor_network = debtor ->> 'network',
  creditor_name = creditor ->> 'name',
  creditor_account = creditor ->> 'account',
  creditor_network = creditor ->> 'network';

ALTER TABLE payments
  ALTER COLUMN debtor_name SET NOT NULL,
  ALTER COLUMN debtor_account SET NOT NULL,
  ALTER COLUMN creditor_name SET NOT NULL,
  ALTER COLUMN creditor_account SET NOT NULL,
  ADD CONSTRAINT payments_parties_not_empty CHECK (
    debtor_name <> '' AND debtor_account <> '' AND creditor_name <> '' AND creditor_account <> ''
  ),
  -- The stablecoin network a party's account is on, as `partySchema` allows it: lowercase letters, digits, - and _.
  ADD CONSTRAINT payments_debtor_network_format CHECK (debtor_network ~ '^[a-z0-9_-]{1,32}$'),
  ADD CONSTRAINT payments_creditor_network_format CHECK (creditor_network ~ '^[a-z0-9_-]{1,32}$'),
  DROP COLUMN debtor,
  DROP COLUMN creditor;

-- The new-beneficiary check looks for settled payments from the same debited account to the same creditor account.
CREATE INDEX payments_debit_creditor_account_idx ON payments (debit_account_id, creditor_account);
