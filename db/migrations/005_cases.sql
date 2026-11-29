-- The work queue of failed payments. One case per payment. A case processor claims a row with a lease
-- (locked_by, lock_expires_at); every status change is a conditional UPDATE on the expected status.
CREATE TABLE cases (
  id text PRIMARY KEY,
  payment_id text NOT NULL UNIQUE REFERENCES payments (id),
  status text NOT NULL CHECK (status IN ('new', 'processing', 'needs_review', 'awaiting_info', 'escalated', 'closed')),
  route text NOT NULL CHECK (route IN ('rules', 'agent', 'compliance')),
  evidence jsonb NOT NULL,
  -- Claims so far. A claim after the lease expired counts as another attempt.
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  locked_by text,
  lock_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((locked_by IS NULL) = (lock_expires_at IS NULL)),
  CHECK (locked_by IS NULL OR status = 'processing')
);

CREATE INDEX cases_claimable_idx ON cases (created_at) WHERE status IN ('new', 'processing');

-- A fix proposed by rules, the agent or a human. Params may hold tokens, never real identifiers.
CREATE TABLE proposals (
  id text PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases (id),
  source text NOT NULL CHECK (source IN ('rules', 'agent', 'human')),
  status text NOT NULL CHECK (status IN ('open', 'approved', 'rejected', 'superseded')),
  action text NOT NULL CHECK (action IN ('return_to_sender', 'resend_corrected', 'request_info', 'escalate')),
  params jsonb NOT NULL,
  confidence text NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
  reasoning text NOT NULL,
  evidence_refs jsonb NOT NULL DEFAULT '[]',
  -- A rule name, the agent, or the reviewer who created a human proposal.
  author text NOT NULL,
  model text,
  prompt_version text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX proposals_case_id_idx ON proposals (case_id);
-- At most one open proposal per case, so two case processors that finish the same case cannot both leave one.
CREATE UNIQUE INDEX proposals_one_open_per_case_idx ON proposals (case_id) WHERE status = 'open';

CREATE TABLE approvals (
  id text PRIMARY KEY,
  proposal_id text NOT NULL REFERENCES proposals (id),
  reviewer text NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approve', 'reject')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (proposal_id, reviewer)
);

-- Every gateway decision, allowed or blocked, with the reason. Rows are only added.
CREATE TABLE audit_log (
  id text PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  case_id text REFERENCES cases (id),
  proposal_id text REFERENCES proposals (id),
  actor text NOT NULL,
  -- What happened, for example case_opened or a gateway check. Free text so each writer names its own events.
  event text NOT NULL,
  -- The fix the decision is about. Null for events that are not about a fix.
  action text CHECK (action IN ('return_to_sender', 'resend_corrected', 'request_info', 'escalate')),
  decision text NOT NULL CHECK (decision IN ('allowed', 'blocked')),
  reason text NOT NULL,
  -- Reference shown next to the decision, for example a ledger transaction id.
  reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_case_id_idx ON audit_log (case_id, seq);

CREATE FUNCTION reject_audit_log_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'The audit log is append-only: % on % is not allowed', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION reject_audit_log_change();
CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_log_change();
