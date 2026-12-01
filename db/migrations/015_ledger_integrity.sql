-- A ledger transaction that names a case must name a real one, as it already must for a payment (004).
ALTER TABLE ledger_transactions
  ADD CONSTRAINT ledger_transactions_case_id_fkey FOREIGN KEY (case_id) REFERENCES cases (id);

-- The transactions of a case or a payment, and the join that matches postings to cases.
CREATE INDEX ledger_transactions_case_id_idx ON ledger_transactions (case_id) WHERE case_id IS NOT NULL;
CREATE INDEX ledger_transactions_payment_id_idx ON ledger_transactions (payment_id) WHERE payment_id IS NOT NULL;

-- An entry moves money; a zero entry says nothing.
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_amount_not_zero CHECK (amount <> 0);

-- A reversal undoes exactly what it reverses: per account, its entries sum to the negation of the original's.
-- A reversal is never itself reversed. Checked at commit, once all the reversal's entries are in.
CREATE FUNCTION check_reversal_mirrors_original() RETURNS trigger AS $$
DECLARE
  mismatched bigint;
BEGIN
  IF (SELECT reverses_id FROM ledger_transactions WHERE id = NEW.reverses_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Transaction % reverses a reversal', NEW.id USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  SELECT count(*) INTO mismatched
    FROM (
      SELECT account_id, sum(amount) AS total FROM ledger_entries WHERE transaction_id = NEW.id GROUP BY account_id
    ) reversal
    FULL JOIN (
      SELECT account_id, -sum(amount) AS total FROM ledger_entries WHERE transaction_id = NEW.reverses_id
        GROUP BY account_id
    ) original USING (account_id)
    WHERE reversal.total IS DISTINCT FROM original.total;

  IF mismatched <> 0 THEN
    RAISE EXCEPTION 'Reversal % does not mirror transaction %', NEW.id, NEW.reverses_id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER ledger_transactions_reversal_mirrors
  AFTER INSERT ON ledger_transactions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.reverses_id IS NOT NULL)
  EXECUTE FUNCTION check_reversal_mirrors_original();
