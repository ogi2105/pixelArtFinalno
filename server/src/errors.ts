export type ErrorCode =
  | 'DUPLICATE_USERNAME'
  | 'BAD_PICTURE_DATA'
  | 'LOGGED_IN'
  | 'INCORRECT_CREDENTIALS'
  | 'INVALID_DATA'
  | 'NO_SUCH_ENTITY'
  | 'NOT_YOURS'
  | 'NOT_AUTHENTICATED'
  | 'INTERNAL_ERROR'

const HTTP_STATUS: Record<ErrorCode, number> = {
  DUPLICATE_USERNAME: 409,
  BAD_PICTURE_DATA: 400,
  LOGGED_IN: 403,
  INCORRECT_CREDENTIALS: 401,
  INVALID_DATA: 400,
  NO_SUCH_ENTITY: 404,
  NOT_YOURS: 403,
  NOT_AUTHENTICATED: 401,
  INTERNAL_ERROR: 500,
}

/** Greška koju API vraća klijentu. Baca se bilo gde, a obrađuje je errorHandler u app.ts. */
export class ApiError extends Error {
  readonly status: number

  constructor(
    readonly code: ErrorCode,
    readonly extra?: unknown,
  ) {
    super(code)
    this.status = HTTP_STATUS[code]
  }

  toBody() {
    return {
      failed: true as const,
      code: this.code,
      ...(this.extra !== undefined && { extra: this.extra }),
    }
  }
}
