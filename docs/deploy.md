# Deploying to Heroku

**Status: on hold** (the owner asked not to deploy yet). Decided so far: app `payment-ops-agent` in `eu`, the agent on with Haiku, the API key set by the owner. Still open: the account and dyno tier.

One `web` dyno, one `case-processor` dyno and Heroku Postgres. Checked against `Procfile`, `app.json`, `package.json` and `src/config/env.ts` but **never run on Heroku**: treat a surprise as a gap in this file. Needs the Heroku CLI (logged in), git and a clean `main` with CI green.

The `Procfile` release phase runs `npm run db:migrate && npm run db:seed` before each release; both are safe to repeat. A failed release keeps the previous one running. `app.json` (add-on, dynos, config vars) serves review apps and the Deploy button only; `heroku create` ignores it, so the steps below set everything by hand.

## 1. Create the app and the database

```bash
heroku create <your-app-name>
heroku addons:create heroku-postgresql:essential-0
```

This sets `DATABASE_URL` (`heroku config:get DATABASE_URL`).

## 2. Set config vars

Before the first deploy: the release phase loads the full config, so `SESSION_SECRET` is required even for migrations.

```bash
heroku config:set NODE_ENV=production
heroku config:set SESSION_SECRET="$(openssl rand -hex 32)"
heroku config:set PGSSLMODE=no-verify
heroku config:set DEMO_RESET_ALLOWED=false
heroku config:set LLM_AGENT_MODEL=claude-haiku-5-5 LLM_EVAL_MODEL=claude-haiku-5-5
# optional: turn the agent on
heroku config:set ANTHROPIC_API_KEY=<your key>
```

- `SESSION_SECRET`: at least 32 characters. It signs the mock-login cookie; changing it signs everyone out.
- Connections: `essential-0` allows 20. Each process pools up to `DB_POOL_MAX` (default 10) and a release or reset opens another, so set `DB_POOL_MAX=5`, run `demo:reset` while idle, and keep one dyno of each.
- `PGSSLMODE=no-verify`: Heroku Postgres requires TLS with a certificate Node doesn't verify, and `createPool` sets no `ssl` option; `pg` reads `PGSSLMODE`.
- `PORT` is set by Heroku.
- Without `ANTHROPIC_API_KEY` the agent is off: agent-route cases are escalated ("agent not configured"). With it, every agent-route case calls the model, capped by `MAX_OPEN_CASES` ([domain.md](domain.md)). `POST /api/evals/run` never calls the real model and allows one run a minute per process.
- `DEMO_RESET_ALLOWED` stays `false`; set it only for a reset.

## 3. Deploy

```bash
heroku git:remote -a <your-app-name>
git push heroku main
```

Or connect the GitHub repository in the dashboard (Deploy tab), enable "Wait for CI to pass before deploy" and deploy `main`.

## 4. Scale the processes

```bash
heroku ps:scale web=1 case-processor=1
heroku ps
```

Both must be `up`; without `case-processor`, cases never get a proposal. Basic size is enough: `heroku ps:type basic`.

## 5. Verify

```bash
curl -s https://<your-app-name>.herokuapp.com/api/health
# {"status":"ok"}
heroku logs --tail
```

Look for a `Case processor started` line. Then, over https (the session cookie is `Secure`):

1. Open `https://<your-app-name>.herokuapp.com`, sign in as `ops` with any name.
2. **Load demo batch**; cases appear in **Cases** within about a minute.
3. Approve a rules proposal (say an `AC04` return); the case closes and the ledger shows the entries.
4. **Evals** → **Run scripted evals** (scripted model, never the real one).

## Logs and operations

```bash
heroku logs --tail --dyno web
heroku logs --tail --dyno case-processor
heroku ps:restart case-processor
heroku pg:psql        # a SQL shell, read-only use recommended: ledger tables reject edits anyway
```

Logs are Pino JSON; request lines carry a request id.

## Reset the demo data

`npm run demo:reset` drops the schema, migrates and seeds (the ledger rejects `DELETE` and `TRUNCATE`, so a reset starts from an empty schema). It refuses to run unless `DEMO_RESET_ALLOWED=true`:

```bash
heroku ps:scale web=0 case-processor=0
heroku run -e DEMO_RESET_ALLOWED=true npm run demo:reset
heroku ps:scale web=1 case-processor=1
```

Only needed to empty the queue and ledger; **Load demo batch** just adds payments. Without the script: `heroku pg:reset DATABASE_URL --confirm <your-app-name>`, then `heroku run npm run db:migrate` and `heroku run npm run db:seed`.

## Cost

Check current Heroku pricing. Last checked: Basic dyno about 7 USD/month, Postgres Essential-0 about 5 USD/month, so about 19 USD/month for two dynos and the database. Scale both dynos to 0 between demos (`heroku ps:scale web=0 case-processor=0`); the database keeps costing. With an API key, a demo batch sends about 19 cases to the processor and those the rules can't resolve call the model (tokens per case in `llm_calls`).

## Known gaps

- No general rate limiting and a mock login: don't leave a public deployment with a real `ANTHROPIC_API_KEY` unattended. `MAX_OPEN_CASES` bounds spend, but any mock session can refill it as cases close.
