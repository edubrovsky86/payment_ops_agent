-- Prompt caching and cost. A call's prompt is input_tokens (uncached) plus cache_read_input_tokens (served from the
-- cache) plus cache_write_input_tokens (written to it); each is priced differently. Existing rows made no cache use.
ALTER TABLE llm_calls
  ADD COLUMN cache_read_input_tokens integer NOT NULL DEFAULT 0 CHECK (cache_read_input_tokens >= 0),
  ADD COLUMN cache_write_input_tokens integer NOT NULL DEFAULT 0 CHECK (cache_write_input_tokens >= 0);

-- fixture_set: 'main' is the gated set of 40, 'hard' the harder set scored apart and never gated. A hard run stores
-- passed = false: it is not judged, so it is never the baseline of a comparison.
-- cost_micro_usd: what the model calls of the run cost in millionths of a US dollar, from the price table at the time
-- of the run. Null when the model has no price (a scripted model), never 0 for an unknown price.
ALTER TABLE eval_runs
  ADD COLUMN fixture_set text NOT NULL DEFAULT 'main' CHECK (fixture_set IN ('main', 'hard')),
  ADD COLUMN cache_read_input_tokens integer NOT NULL DEFAULT 0 CHECK (cache_read_input_tokens >= 0),
  ADD COLUMN cache_write_input_tokens integer NOT NULL DEFAULT 0 CHECK (cache_write_input_tokens >= 0),
  ADD COLUMN cost_micro_usd bigint CHECK (cost_micro_usd >= 0);

COMMENT ON COLUMN eval_runs.passed IS
  'The hard gates held and the score did not regress, so the run may be a baseline. Meaningless for fixture_set = ''hard'': '
  'hard runs are not judged and are stored false so they never become a baseline.';

-- The baseline lookup now also filters on the fixture set.
DROP INDEX eval_runs_config_idx;
CREATE INDEX eval_runs_config_idx ON eval_runs (config, scenario, model, fixture_set, started_at DESC) WHERE passed;
CREATE INDEX eval_runs_latest_idx ON eval_runs (scenario, fixture_set, started_at DESC);
