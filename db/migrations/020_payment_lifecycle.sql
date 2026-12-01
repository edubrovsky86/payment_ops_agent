-- A payment's status changes only along the lifecycle in docs/domain.md, the same steps as `nextStatus` in
-- src/payments/paymentLifecycle.ts: created -> submitted or rejected, submitted -> settled or failed,
-- settled -> returned (SEPA only), failed or returned -> resolved. The app already takes these steps only, under a
-- row lock; this stops a bad update (a settled payment back to created) at the database too.
-- tests/integration/payments/paymentLifecycleDatabase.test.ts checks that this table and the code's agree. Like the
-- code, it judges the step by the stored payment (OLD), so an update can't change the rail to make a step pass.
CREATE FUNCTION check_payment_transition() RETURNS trigger AS $$
BEGIN
  IF (OLD.status, NEW.status) IN (
    ('created', 'submitted'),
    ('created', 'rejected'),
    ('submitted', 'settled'),
    ('submitted', 'failed'),
    ('failed', 'resolved'),
    ('returned', 'resolved')
  ) OR (OLD.status = 'settled' AND NEW.status = 'returned' AND OLD.rail = 'sepa') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Payment % cannot go from % to %', NEW.id, OLD.status, NEW.status
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payments_status_follows_lifecycle
  BEFORE UPDATE OF status ON payments
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION check_payment_transition();
