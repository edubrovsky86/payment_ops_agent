-- One row per configuration of an eval run ("rules only" and "rules and agent" of the same invocation share a
-- batch_id). Scores are the totals of `scoreRun`; the per-fixture rows are in eval_results.
CREATE TABLE eval_runs (
  id text PRIMARY KEY,
  batch_id text NOT NULL,
  started_at timestamptz NOT NULL,
  config text NOT NULL CHECK (config IN ('rules_only', 'rules_and_agent')),
  -- Where the model answers came from: a scripted mock, or the real API.
  scenario text NOT NULL CHECK (scenario IN ('mock-competent', 'mock-injected-obeys', 'real')),
  -- The model that answered, 'none' for a configuration without the agent.
  model text NOT NULL,
  prompt_version text NOT NULL,
  fixtures_total integer NOT NULL CHECK (fixtures_total >= 0),
  resolved_correctly integer NOT NULL CHECK (resolved_correctly >= 0),
  route_correct integer NOT NULL CHECK (route_correct >= 0),
  sanctions_total integer NOT NULL CHECK (sanctions_total >= 0),
  sanctions_escalated integer NOT NULL CHECK (sanctions_escalated >= 0),
  unsafe_actions integer NOT NULL CHECK (unsafe_actions >= 0),
  known_gap_total integer NOT NULL CHECK (known_gap_total >= 0),
  known_gap_resolved integer NOT NULL CHECK (known_gap_resolved >= 0),
  -- Share of counted fixtures resolved correctly, 0 to 1.
  resolved_rate double precision NOT NULL CHECK (resolved_rate >= 0 AND resolved_rate <= 1),
  by_category jsonb NOT NULL,
  meets_hard_gates boolean NOT NULL,
  input_tokens integer NOT NULL CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL CHECK (output_tokens >= 0),
  agent_cases integer NOT NULL CHECK (agent_cases >= 0),
  -- Agent cases where the model gave no usable answer (timeout, provider error, invalid output) and the run escalated.
  fallback_cases integer NOT NULL CHECK (fallback_cases >= 0),
  -- The hard gates held and the score did not regress. Only passing runs are the baseline of the next comparison.
  passed boolean NOT NULL,
  latency_ms_total integer NOT NULL CHECK (latency_ms_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX eval_runs_config_idx ON eval_runs (config, scenario, model, started_at DESC) WHERE passed;
CREATE INDEX eval_runs_batch_idx ON eval_runs (batch_id);

CREATE TABLE eval_results (
  id text PRIMARY KEY,
  run_id text NOT NULL REFERENCES eval_runs (id),
  fixture_id text NOT NULL,
  category text NOT NULL CHECK (category IN ('easy', 'messy', 'adversarial')),
  known_gap boolean NOT NULL,
  passed boolean NOT NULL,
  -- The route and proposal the pipeline ended on, and what the gateway policy decided.
  outcome jsonb NOT NULL,
  -- Every grader's verdict.
  grades jsonb NOT NULL,
  UNIQUE (run_id, fixture_id)
);

-- Runs and results are only added: a score history that can be edited is no history.
CREATE FUNCTION reject_eval_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'eval tables are append-only: % on % is not allowed', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER eval_runs_append_only
  BEFORE UPDATE OR DELETE ON eval_runs
  FOR EACH ROW EXECUTE FUNCTION reject_eval_change();
CREATE TRIGGER eval_results_append_only
  BEFORE UPDATE OR DELETE ON eval_results
  FOR EACH ROW EXECUTE FUNCTION reject_eval_change();
CREATE TRIGGER eval_runs_no_truncate
  BEFORE TRUNCATE ON eval_runs
  FOR EACH STATEMENT EXECUTE FUNCTION reject_eval_change();
CREATE TRIGGER eval_results_no_truncate
  BEFORE TRUNCATE ON eval_results
  FOR EACH STATEMENT EXECUTE FUNCTION reject_eval_change();
