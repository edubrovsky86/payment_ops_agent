-- One row per model call of the agent, for audit and cost tracking. Input and output are the scrubbed text the
-- model saw and said (tokens, never real identifiers). A call that got no response has tokens 0 and no output.
CREATE TABLE llm_calls (
  id text PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases (id),
  prompt_version text NOT NULL,
  model text NOT NULL,
  latency_ms integer NOT NULL CHECK (latency_ms >= 0),
  input_tokens integer NOT NULL CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL CHECK (output_tokens >= 0),
  -- Why the model stopped. Null when the call failed before a response.
  stop_reason text,
  -- What the loop did with the call: tool_use, proposal, or the reason it fell back to an escalation.
  outcome text NOT NULL,
  -- Only what was new in this call (the evidence, or the tool results); earlier messages are in earlier rows.
  scrubbed_input jsonb NOT NULL,
  scrubbed_output jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX llm_calls_case_id_idx ON llm_calls (case_id, created_at);

-- Rows are only added: an audit trail that can be edited is no audit trail.
CREATE FUNCTION reject_llm_calls_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'llm_calls is append-only: % on % is not allowed', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER llm_calls_append_only
  BEFORE UPDATE OR DELETE ON llm_calls
  FOR EACH ROW EXECUTE FUNCTION reject_llm_calls_change();
CREATE TRIGGER llm_calls_no_truncate
  BEFORE TRUNCATE ON llm_calls
  FOR EACH STATEMENT EXECUTE FUNCTION reject_llm_calls_change();
