-- One definition of the currencies the system handles, instead of the same CHECK in three tables (001, 002, 004).
-- Adding a currency now means changing this domain's constraint, in a new migration.
CREATE DOMAIN currency_code AS text CONSTRAINT currency_code_known CHECK (VALUE IN ('EUR', 'USDC'));

ALTER TABLE accounts ALTER COLUMN currency TYPE currency_code;
ALTER TABLE accounts DROP CONSTRAINT accounts_currency_check;

ALTER TABLE ledger_entries ALTER COLUMN currency TYPE currency_code;
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_currency_check;

-- The debit-account trigger (014) names the column, so it is recreated around the type change, unchanged.
DROP TRIGGER payments_debit_account_matches ON payments;
ALTER TABLE payments ALTER COLUMN currency TYPE currency_code;
ALTER TABLE payments DROP CONSTRAINT payments_currency_check;
CREATE TRIGGER payments_debit_account_matches
  BEFORE INSERT OR UPDATE OF debit_account_id, currency ON payments
  FOR EACH ROW EXECUTE FUNCTION check_payment_debit_account();
