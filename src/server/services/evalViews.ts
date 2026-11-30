import type { EvalRun, EvalsResponse, RunEvalsRequest } from '../../../contract/api/evalApi'

/** What the evals routes call. */
export interface EvalViews {
  /** The latest stored run of each kind. */
  latest(): Promise<EvalsResponse>
  /** Runs the scripted evals, stores the run and returns it. */
  runMock(request: RunEvalsRequest): Promise<EvalRun>
}
