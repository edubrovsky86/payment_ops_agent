-- Ledger accounts. Every account has one currency, fixed for its lifetime.
CREATE TABLE accounts (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('customer', 'system')),
  currency text NOT NULL CHECK (currency IN ('EUR', 'USDC')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION reject_account_currency_change() RETURNS trigger AS $$
BEGIN
  IF NEW.currency IS DISTINCT FROM OLD.currency THEN
    RAISE EXCEPTION 'An account currency cannot change' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER accounts_currency_immutable
  BEFORE UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION reject_account_currency_change();
