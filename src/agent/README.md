# agent
Contracts of the agent (the real client and proposal parser are in `llm/`): `llmClient.ts` holds `LlmClient` (`complete`) with its request, message, tool and usage types. The `Proposal` schema it must produce lives in `types/proposal.ts`. The tools, prompt and loop come with T3.1; the mock LLM client for tests is `testing/mocks/mockLlmClient.ts`. Depends on: nothing yet.
