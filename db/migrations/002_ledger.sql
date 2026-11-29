-- Append-only ledger. Balances are derived with SUM over ledger_entries and never stored.
CREATE TABLE ledger_transactions (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  reason text NOT NULL CHECK (
    reason IN (
      'payment_hold', 'payment_release', 'payment_settle', 'payment_fail', 'payment_return',
      'fix_return_to_sender', 'fix_resend_corrected', 'reversal'
    )
  ),
  -- A transaction is reversed at most once.
  reverses_id text UNIQUE REFERENCES ledger_transactions (id),
  -- Soft references: payments and cases are created by later migrations.
  payment_id text,
  case_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- The database transaction that posted this row. Entries can only be added by that same transaction.
  created_xid bigint NOT NULL DEFAULT txid_current(),
  CHECK ((reason = 'reversal') = (reverses_id IS NOT NULL))
);

CREATE TABLE ledger_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id text NOT NULL REFERENCES ledger_transactions (id),
  account_id text NOT NULL REFERENCES accounts (id),
  amount bigint NOT NULL,
  currency text NOT NULL CHECK (currency IN ('EUR', 'USDC'))
);

CREATE INDEX ledger_entries_transaction_id_idx ON ledger_entries (transaction_id);
CREATE INDEX ledger_entries_account_id_idx ON ledger_entries (account_id);
