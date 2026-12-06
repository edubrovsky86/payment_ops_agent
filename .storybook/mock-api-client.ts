import type { ApiClient } from '../app/api-client/api-client/api-client'

/** The calls a story answers, by `ApiClient` method name. */
export type MockApiClientCalls = Partial<ApiClient>

/** Story parameters that hold the calls a story answers. */
export interface MockApiClientParameters {
  readonly apiClient: MockApiClientCalls
}

/**
 * Story parameters that give the story's components a mock `ApiClient`. Typed here because Storybook types
 * `parameters` loosely.
 * @example `parameters: mockApiClient({ getCase: () => Promise.resolve(caseDetail) })`
 * @param calls - the calls the story answers; any other call rejects
 * @returns the parameters to set on the story or the meta
 */
export function mockApiClient(calls: MockApiClientCalls): MockApiClientParameters {
  return { apiClient: calls }
}

function unmocked(method: keyof ApiClient): Promise<never> {
  return Promise.reject(new Error(`The story did not mock apiClient.${method}; set it with mockApiClient()`))
}

/**
 * A client that answers only the calls the story set. Any other call rejects and names the method, so a story never
 * reaches the network and a missing mock is obvious.
 * @param calls - the calls the story answers
 * @returns the mock client
 */
export function createMockApiClient(calls: MockApiClientCalls): ApiClient {
  return {
    getSession: calls.getSession ?? (() => unmocked('getSession')),
    login: calls.login ?? (() => unmocked('login')),
    listCases: calls.listCases ?? (() => unmocked('listCases')),
    getCase: calls.getCase ?? (() => unmocked('getCase')),
    approveCase: calls.approveCase ?? (() => unmocked('approveCase')),
    rejectCase: calls.rejectCase ?? (() => unmocked('rejectCase')),
    submitProposal: calls.submitProposal ?? (() => unmocked('submitProposal')),
    replyToCase: calls.replyToCase ?? (() => unmocked('replyToCase')),
    getOverview: calls.getOverview ?? (() => unmocked('getOverview')),
    getAccounts: calls.getAccounts ?? (() => unmocked('getAccounts')),
    getTransactions: calls.getTransactions ?? (() => unmocked('getTransactions')),
    getSuspenseAging: calls.getSuspenseAging ?? (() => unmocked('getSuspenseAging')),
    getReconciliation: calls.getReconciliation ?? (() => unmocked('getReconciliation')),
    getReversalRequests: calls.getReversalRequests ?? (() => unmocked('getReversalRequests')),
    requestReversal: calls.requestReversal ?? (() => unmocked('requestReversal')),
    approveReversal: calls.approveReversal ?? (() => unmocked('approveReversal')),
    rejectReversal: calls.rejectReversal ?? (() => unmocked('rejectReversal')),
    getAudit: calls.getAudit ?? (() => unmocked('getAudit')),
    loadDemoBatch: calls.loadDemoBatch ?? (() => unmocked('loadDemoBatch')),
    getEvals: calls.getEvals ?? (() => unmocked('getEvals')),
    runEvals: calls.runEvals ?? (() => unmocked('runEvals')),
    logout: calls.logout ?? (() => unmocked('logout')),
  }
}

const API_CLIENT_METHODS: ReadonlySet<string> = new Set(Object.keys(createMockApiClient({})))

function isMockApiClientCalls(value: unknown): value is MockApiClientCalls {
  if (typeof value !== 'object' || value === null) return false

  return Object.entries(value).every(([name, call]) => API_CLIENT_METHODS.has(name) && typeof call === 'function')
}

/**
 * Reads `parameters.apiClient`. Storybook types parameters as `any`, so this checks that every entry names an
 * `ApiClient` method and holds a function.
 * @param value - the story's `parameters.apiClient`, if any
 * @returns the calls the story answers
 */
export function readMockApiClientCalls(value: unknown): MockApiClientCalls {
  if (value === undefined) return {}
  if (!isMockApiClientCalls(value)) {
    throw new TypeError('parameters.apiClient must map ApiClient method names to functions; use mockApiClient()')
  }

  return value
}
