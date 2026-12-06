import path from 'node:path'

import { CaseOpenerRepository } from '../cases/case-opener.repository'
import { pingDatabase } from '../db/database'
import { ServiceUnavailableError } from '../../contract/errors/app.errors'
import { decideRoute } from '../rules/evaluate-rules/evaluate-rules'
import { CaseRepository } from '../cases/case.repository'
import { CustomerReplyRepository } from '../cases/customer-reply.repository'
import { createScriptedAgentProvider } from '../evals/pipeline/agent-provider'
import { EvalRunRepository } from '../evals/eval-run.repository'
import { runEvalSets } from '../evals/eval-runner'
import { GatewayService } from '../gateway/proposals/gateway.service'
import { ReversalDeskService } from '../gateway/reversals/reversal-desk.service'
import { ReversalRequestRepository } from '../gateway/reversals/reversal-request.repository'
import { LedgerRepository } from '../ledger/ledger-repository/ledger.repository'
import { ReconciliationRepository } from '../ledger/reconciliation.repository'
import { PaymentPoster } from '../payments/postings/payment-postings'
import { PaymentRecoveryService } from '../payments/recovery/payment-recovery.service'
import { PaymentRepository } from '../payments/store/payment.repository'
import { PaymentService } from '../payments/creation/payment.service'
import { RailEventService } from '../payments/rail-events/rail-event.service'
import { ResendPaymentRepository } from '../payments/store/resend-payment.repository'
import { loadScenarioFile } from '../rails/sepa-sim/sepa-scenario/load-scenario-file'
import { SepaSimRail } from '../rails/sepa-sim/sepa-sim-rail'
import { loadStablecoinScenario } from '../rails/stablecoin-sim/stablecoin-scenario'
import { StablecoinSim } from '../rails/stablecoin-sim/stablecoin-sim'
import { createSystemClock } from '../clock/clock'
import { DeliveryTicker } from './delivery-ticker'
import { CaseActionService } from './cases/case-action.service'
import { StoredPaymentSender } from './cases/stored-payment-sender'
import { EvalService } from './evals/eval.service'
import { CaseQueryService } from './cases/case-query.service'
import { CaseViewRepository } from './cases/case-view.repository'
import { AuditViewService } from './audit/audit-view.service'
import { DemoBatchService } from './demo/demo-batch.service'
import { LedgerReconciliationService } from './ledger/ledger-reconciliation.service'
import { LedgerViewService } from './ledger/ledger-view.service'
import { OverviewService } from './overview/overview.service'
import { ReversalService } from './ledger/reversal.service'

import type { AuthConfig } from '../auth/session-cookie'
import type { Database } from '../db/database'
import type { Logger } from '../logger/logger'
import type { SepaScenario } from '../rails/sepa-sim/sepa-scenario/sepa-scenario'
import type { StablecoinScenario } from '../rails/stablecoin-sim/stablecoin-scenario'
import type { Clock } from '../clock/clock'
import type { AppServices } from './create-app'

/** What the web process is built from. */
export interface ServerWiringOptions {
  readonly db: Database
  readonly logger: Logger
  readonly auth: AuthConfig
  /** Defaults to the system clock. Tests pass a mock clock to move the simulators' time. */
  readonly clock?: Clock
  /** Default to the demo scenario files in `scenarios/`. */
  readonly scenarios?: {
    readonly sepa: SepaScenario
    readonly stablecoin: StablecoinScenario
  }
}

/** The services the app needs, and the background work of the web process. */
export interface ServerWiring {
  readonly services: AppServices
  /** Delivers the simulators' due events and runs recovery on request, like the timer does. */
  readonly ticker: DeliveryTicker
  /** Waits for the rail events being applied. */
  readonly railEvents: RailEventService
  /** Subscribes to the rails and starts the delivery ticker. */
  start(): void
  /** Stops the ticker, stops listening to the rails and waits for the events being applied. */
  stop(): Promise<void>
}

const SCENARIOS_DIR = path.join(import.meta.dirname, '../../scenarios')
/** The SEPA scenario the demo runs: every reason code, a cut-off refusal and a return (src/rules/README.md). */
const SEPA_SCENARIO_FILE = path.join(SCENARIOS_DIR, 'sepa', 'demo.json')
const STABLECOIN_SCENARIO_FILE = path.join(SCENARIOS_DIR, 'stablecoin', 'default.json')

async function loadDemoScenarios(): Promise<NonNullable<ServerWiringOptions['scenarios']>> {
  return {
    sepa: await loadScenarioFile(SEPA_SCENARIO_FILE),
    stablecoin: await loadStablecoinScenario(STABLECOIN_SCENARIO_FILE),
  }
}

/**
 * Builds the web process: the ledger, the payment service over the simulated rails (scenarios from `scenarios/`),
 * the rail event service that opens a case for each failed payment, the gateway reviewer, payment recovery and the
 * ticker that delivers the simulators' events.
 * @param options - the database, the logger and the auth config
 * @returns the app services, and `start` and `stop` for the background work
 */
export async function createServerWiring(options: ServerWiringOptions): Promise<ServerWiring> {
  const { db, logger } = options
  const clock = options.clock ?? createSystemClock()
  const ledger = new LedgerRepository(db)
  const store = new PaymentRepository(db, ledger)
  const poster = new PaymentPoster(ledger)
  const scenarios = options.scenarios ?? (await loadDemoScenarios())
  const sepa = new SepaSimRail({ clock, scenario: scenarios.sepa })
  const stablecoin = new StablecoinSim({ clock, scenario: scenarios.stablecoin })
  const rails = [sepa, stablecoin]
  const caseOpener = new CaseOpenerRepository(db, clock, decideRoute)
  const payments = new PaymentService({ store, poster, accounts: ledger, rails, clock, logger })
  const handler = new RailEventService({ store, poster, caseOpener, rails, logger })

  const recovery = new PaymentRecoveryService({
    store,
    submitter: payments,
    replayer: handler,
    caseOpener,
    clock,
    logger,
  })

  const gateway = new GatewayService({ db, ledger, accounts: ledger, resendPayments: new ResendPaymentRepository() })
  const cases = new CaseRepository(db)
  const views = new CaseViewRepository(db)
  const details = new CaseQueryService({ cases, views, gateway, accounts: ledger })
  const ticker = new DeliveryTicker({ rails, recovery, logger })
  let stopListening: (() => void) | undefined

  return {
    ticker,
    railEvents: handler,
    services: {
      logger,
      auth: options.auth,
      overview: new OverviewService(cases, ledger),
      cases: details,
      caseActions: new CaseActionService({
        cases,
        gateway,
        replies: new CustomerReplyRepository(db, clock),
        details,
        sender: new StoredPaymentSender(store, payments),
        logger,
      }),
      payments,
      ledger: new LedgerViewService(ledger, cases),
      reconciliation: new LedgerReconciliationService({
        accounts: ledger,
        reads: new ReconciliationRepository(db),
        clock,
      }),
      reversals: new ReversalService({
        desk: new ReversalDeskService({ db, ledger }),
        requests: new ReversalRequestRepository(db),
        accounts: ledger,
      }),
      audit: new AuditViewService(views),
      demo: new DemoBatchService(payments),
      evals: new EvalService(
        new EvalRunRepository(db),
        (scenario) =>
          runEvalSets({
            scenario,
            agent: createScriptedAgentProvider(scenario, { logger, addresses: scenarios.stablecoin.networkAddresses }),
            clock,
          }),
        { clock },
      ),
      checkReady: async (): Promise<void> => {
        try {
          await pingDatabase(db)
        } catch (err) {
          throw new ServiceUnavailableError('Database unavailable', { cause: err })
        }
      },
    },
    start: (): void => {
      stopListening = handler.start()
      ticker.start()
    },
    stop: async (): Promise<void> => {
      await ticker.stop()
      stopListening?.()
      await handler.drain()
    },
  }
}
