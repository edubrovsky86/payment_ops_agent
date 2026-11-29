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
  scrubbed_input jsonb NOT NULL,
  scrubbed_output jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX llm_calls_case_id_idx ON llm_calls (case_id, created_at);
