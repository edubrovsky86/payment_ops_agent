# errors
`appError.ts`: `AppError`. `requestErrors.ts`: subclasses (`ValidationError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`), `unreachableError.ts`: `UnreachableError`, all carrying an HTTP status and code. The Express error middleware maps them once. Depends on: nothing.
