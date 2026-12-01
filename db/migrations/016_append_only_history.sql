-- Payment history and the maker-checker record are evidence: like the ledger, the audit log and llm_calls (003, 005,
-- 006), their rows are only added.
CREATE FUNCTION reject_history_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payment_events_append_only
  BEFORE UPDATE OR DELETE ON payment_events
  FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER payment_events_no_truncate
  BEFORE TRUNCATE ON payment_events
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER approvals_append_only
  BEFORE UPDATE OR DELETE ON approvals
  FOR EACH ROW EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER approvals_no_truncate
  BEFORE TRUNCATE ON approvals
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();

-- A rejection says why, as the gateway already requires: a note with more than whitespace.
ALTER TABLE approvals ADD CONSTRAINT approvals_reject_has_note
  CHECK (decision = 'approve' OR (note IS NOT NULL AND btrim(note, E' \t\r\n') <> ''));

-- A discarded inbox event says why it can never be applied.
ALTER TABLE rail_event_inbox
  ADD CONSTRAINT rail_event_inbox_discard_has_reason CHECK ((discarded_at IS NULL) = (discard_reason IS NULL));
