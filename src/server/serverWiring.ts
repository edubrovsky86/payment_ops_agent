import path from 'node:path'

import { CaseOpenerRepository } from '../cases/caseOpenerRepository'
import { pingDatabase } from '../db/database'
import { ServiceUnavailableError } from '../../contract/errors/app.errors'
import { decideRoute } from '../rules/evaluateRules'
import { CaseRepository } from '../cases/caseRepository'
import { CustomerReplyRepository } from '../cases/customerReplyRepository'
import { createScriptedAgentProvider } from '../evals/pipeline/agentProvider'
import { EvalRunRepository } from '../evals/evalRunRepository'
import { runEvalSets } from '../evals/evalRunner'
import { GatewayService } from '../gateway/proposals/gatewayService'
import { ReversalDeskService } from '../gateway/reversals/reversalDeskService'
import { ReversalRequestRepository } from '../gateway/reversals/reversalRequestRepository'
import { LedgerRepository } from '../ledger/ledger-repository/ledgerRepository'
import { ReconciliationRepository } from '../ledger/reconciliationRepository'
import { PaymentPoster } from '../payments/postings/paymentPostings'
import { PaymentRecoveryService } from '../payments/recovery/paymentRecoveryService'
import { PaymentRepository } from '../payments/store/paymentRepository'
import { PaymentService } from '../payments/creation/paymentService'
import { RailEventService } from '../payments/rail-events/railEventService'
import { ResendPaymentRepository } from '../payments/store/resendPaymentRepository'
import { loadScenarioFile } from '../rails/sepa-sim/sepaScenario'
import { SepaSimRail } from '../rails/sepa-sim/sepaSimRail'
import { loadStablecoinScenario } from '../rails/stablecoin-sim/stablecoinScenario'
import { StablecoinSim } from '../rails/stablecoin-sim/stablecoinSim'
import { createSystemClock } from '../clock/clock'
import { DeliveryTicker } from './deliveryTicker'
import { CaseActionService } from './cases/caseActionService'
import { StoredPaymentSender } from './cases/storedPaymentSender'
import { EvalService } from './evals/evalService'
import { CaseQueryService } from './cases/caseQueryService'
import { CaseViewRepository } from './cases/caseViewRepository'
import { AuditViewService } from './audit/auditViewService'
import { DemoBatchService } from './demo/demoBatchService'
import { LedgerReconciliationService } from './ledger/ledgerReconciliationService'
import { LedgerViewService } from './ledger/ledgerViewService'
import { OverviewService } from './overview/overviewService'
import { ReversalService } from './ledger/reversalService'

import type { AuthConfig } from '../auth/sessionCookie'
import type { Database } from '../db/database'
import type { Logger } from '../logger/logger'
import type { SepaScenario } from '../rails/sepa-sim/sepaScenario'
import type { StablecoinScenario } from '../rails/stablecoin-sim/stablecoinScenario'
import type { Clock } from '../clock/clock'
import type { AppServices } from './createApp'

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
