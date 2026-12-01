-- Each rail settles in one currency: SEPA in EUR, the stablecoin rail in USDC.
ALTER TABLE payments ADD CONSTRAINT payments_rail_currency CHECK ((rail = 'sepa') = (currency = 'EUR'));

-- A payment debits a customer account in its own currency. Account currencies never change (001), so checking on
-- insert, and when the debited account or the currency changes, is enough.
CREATE FUNCTION check_payment_debit_account() RETURNS trigger AS $$
DECLARE
  account_kind text;
  account_currency text;
BEGIN
  SELECT kind, currency INTO account_kind, account_currency FROM accounts WHERE id = NEW.debit_account_id;

  IF account_kind IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Payment % must debit a customer account, not %', NEW.id, NEW.debit_account_id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF account_currency IS DISTINCT FROM NEW.currency THEN
    RAISE EXCEPTION 'Payment % is in % but debits an account in %', NEW.id, NEW.currency, account_currency
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payments_debit_account_matches
  BEFORE INSERT OR UPDATE OF debit_account_id, currency ON payments
  FOR EACH ROW EXECUTE FUNCTION check_payment_debit_account();

-- Recovery's two scans: payments left in created, and failed or returned payments whose case was never opened.
CREATE INDEX payments_stuck_created_idx ON payments (created_at) WHERE status = 'created';
CREATE INDEX payments_case_pending_idx ON payments (created_at)
  WHERE status IN ('failed', 'returned') AND case_opened_at IS NULL;
