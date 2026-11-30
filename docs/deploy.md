# Deploying to Heroku

Manual steps for a demo deployment: one `web` dyno, one `case-processor` dyno and Heroku Postgres. These steps have been checked against `Procfile`, `app.json`, `package.json` and `src/config/env.ts`, but **not run on Heroku**, because the author did not deploy. Check each step as you go and treat a surprise as a gap in this file.

You need the Heroku CLI (`heroku login` done), git, and a clean checkout of `main` with CI green.

## What the repository sets up

- `Procfile`:
  - `release: npm run db:migrate && npm run db:seed` runs before each new release. Migrations are applied once (a migration table records them) and the seed is safe to repeat (accounts use `ON CONFLICT DO NOTHING`, opening balances use fixed idempotency keys).
  - `web: npm start` runs the Express server, which serves the API and the built Next.js UI.
  - `case-processor: npm run case-processor` runs the case processor.
- `package.json`: `"engines": { "node": "24.x" }` selects Node 24. The Heroku Node.js buildpack runs `npm run build` (`css:types` then `next build`) during the build, with dev dependencies installed. `tsx` is a production dependency because `start`, `case-processor` and the release scripts run TypeScript through it.
- `app.json` describes the add-on (`heroku-postgresql:essential-0`), the two dynos and the config vars. It is used by review apps and the Deploy button. A manual `heroku create` does not read it, so the steps below set everything by hand.

## 1. Create the app and the database

```bash
heroku create <your-app-name>
heroku addons:create heroku-postgresql:essential-0
```

This sets `DATABASE_URL`. Check with `heroku config:get DATABASE_URL`.

## 2. Set config vars

Set them before the first deploy, because the release phase loads the full configuration (`SESSION_SECRET` is required even for migrations).

```bash
heroku config:set NODE_ENV=production
heroku config:set SESSION_SECRET="$(openssl rand -hex 32)"
heroku config:set PGSSLMODE=no-verify
heroku config:set DEMO_RESET_ALLOWED=false
heroku config:set LLM_AGENT_MODEL=claude-sonnet-5-5 LLM_EVAL_MODEL=claude-haiku-5-5
# optional: turn the agent on
heroku config:set ANTHROPIC_API_KEY=<your key>
```

Notes:

- `SESSION_SECRET` must be at least 32 characters. `openssl rand -hex 32` gives 64. It signs the mock-login cookie. Changing it signs everyone out.
- The `essential-0` Postgres plan allows 20 connections. Each process (web and case processor) opens a pool of up to 10 (`POOL_MAX` in `src/db/createPool.ts`, not configurable), and a release or reset command opens another, so the limit is tight while a release runs next to the two dynos. Run `demo:reset` while traffic is idle, and do not scale the dynos beyond one each on this plan.
- `PGSSLMODE=no-verify` is needed because Heroku Postgres requires TLS with a certificate that Node does not verify by default, and `createPool` sets no `ssl` option. The `pg` driver reads `PGSSLMODE` (checked in `node_modules/pg/lib/connection-parameters.js`). `app.json` lists it too.
- `PORT` is set by Heroku. The server reads it from `src/config/env.ts`.
- Without `ANTHROPIC_API_KEY` the agent is off. Rules still work, and agent-route cases are escalated with the reason "agent not configured". With a key, every case on the agent route calls the model, so spend is capped by `MAX_OPEN_CASES` (50 open cases, counting payments that may still become a case), which refuses new payments from both `POST /api/payments` and the demo batch button. `POST /api/evals/run` never calls the real model and allows one run a minute per process.
- `DEMO_RESET_ALLOWED` stays `false`. `npm run demo:reset` refuses to run unless it is `true`, so set it only for the reset (see Reset below).

## 3. Deploy

Either push from your clone:

```bash
heroku git:remote -a <your-app-name>
git push heroku main
```

or connect the app to the GitHub repository in the Heroku dashboard (Deploy tab) and enable "Wait for CI to pass before deploy", then deploy the `main` branch. CI must be green first.

The build installs dependencies, runs `npm run build`, then the release phase runs the migrations and the seed. Watch it in the push output. If the release phase fails, the release is not created and the previous one keeps running.

## 4. Scale the processes

```bash
heroku ps:scale web=1 case-processor=1
heroku ps
```

Both dynos must be `up`. Without the `case-processor` dyno, cases are opened but never get a proposal. The Basic dyno size (as in `app.json`) is enough: `heroku ps:type basic`.

## 5. Verify

```bash
curl -s https://<your-app-name>.herokuapp.com/api/health
# {"status":"ok"}
heroku logs --tail
```

In the logs, look for the web process starting and a `Case processor started` line from the `case-processor` dyno. Then in the browser:

1. Open `https://<your-app-name>.herokuapp.com`, which sends you to the mock login. Pick `ops`, type a name, sign in.
2. Click **Load demo batch**. Within about a minute cases appear in **Cases** (the simulated rails take a few seconds and the processor polls every 2 s).
3. Open a case with a rules proposal (for example an `AC04` return), check the ledger preview, and approve. The case closes and the ledger shows the entries.
4. Open **Evals** and click **Run scripted evals** to store a run. It uses the scripted model, never the real one.

The session cookie is `Secure`, so the app must be opened over https (the `herokuapp.com` domain is).

## Logs and operations

```bash
heroku logs --tail --dyno web
heroku logs --tail --dyno case-processor
heroku ps:restart case-processor
heroku pg:psql        # a SQL shell, read-only use recommended: ledger tables reject edits anyway
```

Logs are JSON from Pino. Every line from a request carries a request id.

## Reset the demo data

`npm run demo:reset` drops the whole schema, runs the migrations and loads the seed (accounts and opening balances). The ledger tables reject `UPDATE`, `DELETE` and `TRUNCATE`, so a reset always starts from an empty schema. It refuses to run unless `DEMO_RESET_ALLOWED=true`, so it cannot run against a real database by mistake. Set the variable only for the reset:

```bash
heroku ps:scale web=0 case-processor=0
heroku run -e DEMO_RESET_ALLOWED=true npm run demo:reset
heroku ps:scale web=1 case-processor=1
```

The demo does not need a reset to run again, because **Load demo batch** only adds new payments. Reset when you want the queue and the ledger empty.

Alternative without the script: `heroku pg:reset DATABASE_URL --confirm <your-app-name>`, then `heroku run npm run db:migrate` and `heroku run npm run db:seed`.

## Cost notes

Prices change, so check the Heroku pricing page before you start. At the time of writing, one Basic dyno is about 7 USD per month and Heroku Postgres Essential-0 is about 5 USD per month, billed by the second and capped at the monthly price. This setup uses two Basic dynos (`web` and `case-processor`) and the database, so about 19 USD per month if left running. Scale both dynos to 0 when you are not demoing (`heroku ps:scale web=0 case-processor=0`). The database keeps costing. Model spend is separate: with an API key set, each agent-route case calls the model, tokens per case are logged in the `llm_calls` table, and one demo batch sends about 19 cases to the case processor, of which only the ones rules cannot resolve call the model.

## Known gaps

- Not deployed by the author, so none of this has been run end to end.
- No general rate limiting and a mock login: do not leave a public deployment with a real `ANTHROPIC_API_KEY` unattended. `MAX_OPEN_CASES` bounds spend but anyone with a mock session can keep refilling the budget as cases close.
