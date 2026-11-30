/** Base class for every domain error. Carries what the API boundary needs to build a response. */
export class AppError extends Error {
  constructor(message: string, http: { readonly status: number; readonly code: string }, options?: ErrorOptions) {
    super(message, options)
    this.name = new.target.name
    this.status = http.status
    this.code = http.code
  }

  public readonly status: number
  public readonly code: string
}
