-- Append-only: posted ledger rows are never changed, deleted or truncated.
CREATE FUNCTION reject_ledger_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'The ledger is append-only: % on % is not allowed', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_transactions_append_only
  BEFORE UPDATE OR DELETE ON ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION reject_ledger_change();
CREATE TRIGGER ledger_transactions_no_truncate
  BEFORE TRUNCATE ON ledger_transactions
  FOR EACH STATEMENT EXECUTE FUNCTION reject_ledger_change();
CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION reject_ledger_change();
CREATE TRIGGER ledger_entries_no_truncate
  BEFORE TRUNCATE ON ledger_entries
  FOR EACH STATEMENT EXECUTE FUNCTION reject_ledger_change();

-- Balanced: at commit, a transaction has at least two entries that sum to zero, all in one currency
-- equal to their accounts' currency. Fires for both tables so a transaction without entries fails too.
CREATE FUNCTION check_transaction_balanced() RETURNS trigger AS $$
DECLARE
  transaction_key text;
  entry_count bigint;
  currency_count bigint;
  total numeric;
  mismatched bigint;
BEGIN
  IF TG_TABLE_NAME = 'ledger_transactions' THEN
    transaction_key := NEW.id;
  ELSE
    transaction_key := NEW.transaction_id;
  END IF;

  SELECT count(*), count(DISTINCT e.currency), COALESCE(sum(e.amount), 0),
         count(*) FILTER (WHERE e.currency <> a.currency)
    INTO entry_count, currency_count, total, mismatched
    FROM ledger_entries e
    JOIN accounts a ON a.id = e.account_id
    WHERE e.transaction_id = transaction_key;

  IF entry_count < 2 THEN
    RAISE EXCEPTION 'Transaction % needs at least two entries', transaction_key
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF currency_count <> 1 THEN
    RAISE EXCEPTION 'Transaction % mixes currencies', transaction_key
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF mismatched <> 0 THEN
    RAISE EXCEPTION 'Transaction % has an entry in another currency than its account', transaction_key
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF total <> 0 THEN
    RAISE EXCEPTION 'Transaction % does not sum to zero', transaction_key
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER ledger_entries_balanced
  AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_transaction_balanced();
CREATE CONSTRAINT TRIGGER ledger_transactions_balanced
  AFTER INSERT ON ledger_transactions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_transaction_balanced();

-- A posted transaction is closed: entries can only be inserted by the database transaction that created it.
CREATE FUNCTION reject_late_entry() RETURNS trigger AS $$
BEGIN
  IF (SELECT created_xid FROM ledger_transactions WHERE id = NEW.transaction_id) IS DISTINCT FROM txid_current() THEN
    RAISE EXCEPTION 'Entries cannot be added to the posted transaction %', NEW.transaction_id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_entries_no_late_entries
  BEFORE INSERT ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION reject_late_entry();
