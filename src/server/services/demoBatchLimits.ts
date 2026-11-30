/**
 * "Load demo batch" is refused while this many cases are `new` or `processing` (docs/domain.md). A batch is about 30
 * cases, so the cap keeps the LLM spend of the demo bounded without rate limiting.
 */
export const MAX_OPEN_CASES = 50
