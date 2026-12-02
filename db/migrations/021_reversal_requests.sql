-- Operator reversals (docs/domain.md, Reversals): a user asks for a manual (funding) posting to be reversed, two other
-- people approve, and the gateway posts the reversal with the last approval, in the same transaction.

-- 002 tied a reversal's reason and its target in one unnamed CHECK. Two named halves say which rule a bad row breaks.
ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transactions_check;
ALTER TABLE ledger_transactions
  ADD CONSTRAINT reversal_has_target CHECK (reason <> 'reversal' OR reverses_id IS NOT NULL),
  ADD CONSTRAINT target_only_on_reversal CHECK (reverses_id IS NULL OR reason = 'reversal');

-- A request to reverse one posted transaction. Its status moves once: open -> posted (with the reversal) or rejected.
CREATE TABLE reversal_requests (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  transaction_id text NOT NULL REFERENCES ledger_transactions (id),
  requested_by text NOT NULL CHECK (btrim(requested_by) <> ''),
  -- Why the posting was a mistake.
  reason text NOT NULL CHECK (btrim(reason, E' \t\r\n') <> ''),
  status text NOT NULL CHECK (status IN ('open', 'posted', 'rejected')),
  reversal_id text UNIQUE REFERENCES ledger_transactions (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  CONSTRAINT reversal_requests_posted_has_reversal CHECK ((status = 'posted') = (reversal_id IS NOT NULL)),
  CONSTRAINT reversal_requests_decided_when_closed CHECK ((status = 'open') = (decided_at IS NULL))
);

-- At most one open request per transaction, so two people cannot both start one.
CREATE UNIQUE INDEX reversal_requests_one_open_per_transaction ON reversal_requests (transaction_id)
  WHERE status = 'open';
CREATE INDEX reversal_requests_open_idx ON reversal_requests (seq) WHERE status = 'open';

-- Only a manual posting is reversed (docs/domain.md, Reversals). Every system posting follows a payment or a case, and
-- reversing one would make the ledger disagree with a status; those are corrected by a forward fix.
CREATE FUNCTION check_reversal_request_target() RETURNS trigger AS $$
BEGIN
  IF (SELECT reason FROM ledger_transactions WHERE id = NEW.transaction_id) IS DISTINCT FROM 'funding' THEN
    RAISE EXCEPTION 'Transaction % is not a manual posting and cannot be reversed', NEW.transaction_id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER reversal_requests_manual_postings_only
  BEFORE INSERT ON reversal_requests
  FOR EACH ROW EXECUTE FUNCTION check_reversal_request_target();

-- A request is evidence: never deleted, and an update only closes an open request. Everything it was opened with stays,
-- and a posted request names a reversal of its own transaction.
CREATE FUNCTION check_reversal_request_change() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'open' AND NEW.status IN ('posted', 'rejected')
    AND (NEW.id, NEW.seq, NEW.idempotency_key, NEW.transaction_id, NEW.requested_by, NEW.reason, NEW.created_at)
      IS NOT DISTINCT FROM (OLD.id, OLD.seq, OLD.idempotency_key, OLD.transaction_id, OLD.requested_by, OLD.reason,
        OLD.created_at)
    AND (NEW.status = 'rejected'
      OR (SELECT reverses_id FROM ledger_transactions WHERE id = NEW.reversal_id) = NEW.transaction_id) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Reversal request % cannot change from % to %', OLD.id, OLD.status, NEW.status
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER reversal_requests_close_only
  BEFORE UPDATE ON reversal_requests
  FOR EACH ROW EXECUTE FUNCTION check_reversal_request_change();
CREATE TRIGGER reversal_requests_no_delete
  BEFORE DELETE ON reversal_requests
  FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER reversal_requests_no_truncate
  BEFORE TRUNCATE ON reversal_requests
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();

-- The decisions on a request, like approvals (005, 016): one per reviewer, a rejection says why, rows are only added.
CREATE TABLE reversal_approvals (
  id text PRIMARY KEY,
  request_id text NOT NULL REFERENCES reversal_requests (id),
  reviewer text NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approve', 'reject')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_id, reviewer),
  CONSTRAINT reversal_approvals_reject_has_note
    CHECK (decision = 'approve' OR (note IS NOT NULL AND btrim(note, E' \t\r\n') <> ''))
);

CREATE INDEX reversal_approvals_request_id_idx ON reversal_approvals (request_id);

-- Four eyes: whoever asked for the reversal never approves it. Names compare as the gateway compares them.
CREATE FUNCTION check_reversal_approver() RETURNS trigger AS $$
BEGIN
  IF NEW.decision = 'approve' AND EXISTS (
    SELECT 1 FROM reversal_requests r
      WHERE r.id = NEW.request_id
        AND lower(btrim(normalize(r.requested_by, NFKC), E' \t\r\n'))
          = lower(btrim(normalize(NEW.reviewer, NFKC), E' \t\r\n'))
  ) THEN
    RAISE EXCEPTION 'The requester of reversal request % cannot approve it', NEW.request_id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER reversal_approvals_not_requester
  BEFORE INSERT ON reversal_approvals
  FOR EACH ROW EXECUTE FUNCTION check_reversal_approver();
CREATE TRIGGER reversal_approvals_append_only
  BEFORE UPDATE OR DELETE ON reversal_approvals
  FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER reversal_approvals_no_truncate
  BEFORE TRUNCATE ON reversal_approvals
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();
