/**
 * "Load demo batch" is refused while this many cases are `new` or `processing`, counting the demo payments that may
 * still become a case (docs/domain.md). A batch is 30 payments and about 25 cases (19 `new` for the case
 * processor, 6 compliance cases that start `escalated`), so the cap keeps the LLM spend of the demo bounded
 * without rate limiting.
 */
export const MAX_OPEN_CASES = 50
