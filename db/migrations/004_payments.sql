-- Payments and their events. Money moves only through the ledger; a payment row holds the instruction and its status.
CREATE TABLE payments (
  id text PRIMARY KEY,
  idempotency_key text NOT NULL UNIQUE,
  rail text NOT NULL CHECK (rail IN ('sepa', 'stablecoin')),
  status text NOT NULL CHECK (
    status IN ('created', 'rejected', 'submitted', 'settled', 'failed', 'returned', 'resolved')
  ),
  amount bigint NOT NULL CHECK (amount > 0),
  currency text NOT NULL CHECK (currency IN ('EUR', 'USDC')),
  -- The customer ledger account that pays: debited by the hold, credited by a release or a return to sender.
  debit_account_id text NOT NULL REFERENCES accounts (id),
  debtor jsonb NOT NULL,
  creditor jsonb NOT NULL,
  remittance_text text NOT NULL,
  -- Set when the payment is a resend_corrected fix of an earlier payment.
  resends_payment_id text REFERENCES payments (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  -- Set once the case of a failed or returned payment exists, so recovery does not ask for it again.
  case_opened_at timestamptz
);

CREATE INDEX payments_resends_payment_id_idx ON payments (resends_payment_id) WHERE resends_payment_id IS NOT NULL;

-- Every state change and every rail message. The id is stable: a rail message keeps the rail's event id when it
-- is delivered again, so recording it twice is a no-op.
CREATE TABLE payment_events (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  payment_id text NOT NULL REFERENCES payments (id),
  type text NOT NULL CHECK (
    type IN ('created', 'submitted', 'accepted', 'settled', 'rejected', 'failed', 'returned', 'resolved')
  ),
  reason_code text,
  occurred_at timestamptz NOT NULL
);

CREATE INDEX payment_events_payment_id_idx ON payment_events (payment_id, seq);

-- A ledger transaction that names a payment must name a real one. The hold is posted in the transaction that
-- inserts the payment, so the reference is valid by the time it is checked.
ALTER TABLE ledger_transactions
  ADD CONSTRAINT ledger_transactions_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES payments (id);

-- Every rail event is stored here before it is applied, because the rail does not send it again. The row is marked
-- applied in the transaction that posts its entries. Recovery replays rows that are neither applied nor discarded.
-- payment_id is not a foreign key: an event for an unknown payment is kept, then discarded.
CREATE TABLE rail_event_inbox (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  payment_id text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz,
  -- Set when the event can never be applied (unknown payment, or a lifecycle step that cannot follow).
  discarded_at timestamptz,
  discard_reason text,
  -- Failed replays by recovery, and the last error, so an event that never applies can be given up on.
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  CHECK (applied_at IS NULL OR discarded_at IS NULL)
);

CREATE INDEX rail_event_inbox_pending_idx ON rail_event_inbox (seq) WHERE applied_at IS NULL AND discarded_at IS NULL;
