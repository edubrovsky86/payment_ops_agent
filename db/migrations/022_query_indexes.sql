-- Indexes for queries that scanned whole tables at volume (300k payments, 45k cases).

-- The open-case budget counts these payments under one global lock on every payment creation; its WHERE clause
-- matches this predicate, so the count reads only the few in-flight rows.
CREATE INDEX payments_open_budget_idx ON payments (id)
  WHERE status IN ('created', 'submitted') OR (status IN ('failed', 'returned') AND case_opened_at IS NULL);

-- The case list pages in (created_at, id) order, unfiltered or by one status tab.
CREATE INDEX cases_created_at_id_idx ON cases (created_at, id);
CREATE INDEX cases_status_created_at_id_idx ON cases (status, created_at, id);
