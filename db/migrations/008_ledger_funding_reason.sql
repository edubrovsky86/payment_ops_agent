-- Opening balances of the demo come from a funding account and have their own ledger reason.
ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transactions_reason_check;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transactions_reason_check CHECK (
  reason IN (
    'payment_hold', 'payment_release', 'payment_settle', 'payment_fail', 'payment_return',
    'fix_return_to_sender', 'fix_resend_corrected', 'reversal', 'funding'
  )
);
