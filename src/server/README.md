# server
`createApp(services, nextHandler)` builds the Express 5 app: request context (id and logger), `/api` router, Next handler, error handler. `main.ts` starts it with Next in-process and shuts down gracefully. `routes/` is owned by T3.3. Depends on: express, next, config, db, logger, errors.
