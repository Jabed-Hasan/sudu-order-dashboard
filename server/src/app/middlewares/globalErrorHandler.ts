import type { ErrorRequestHandler } from 'express';
import { StatusCodes } from 'http-status-codes';
import { ZodError } from 'zod';
import { fieldErrors, type ApiFailure } from '../../../../shared/orders.js';
import ApiError from '../errors/ApiError.js';

type Failure = { statusCode: number; body: ApiFailure };

const failure = (statusCode: number, message: string, errorCode: string, errorDetails?: Record<string, string>): Failure => ({
  statusCode,
  body: { success: false, message, errorCode, ...(errorDetails && { errorDetails }) },
});

/**
 * PostgreSQL SQLSTATE codes (https://www.postgresql.org/docs/current/errcodes-appendix.html).
 * Drivers expose only the code on `error.code`, so the names live here.
 */
const PG_ERROR = {
  UNIQUE_VIOLATION: '23505',
  CHECK_VIOLATION: '23514',
  INVALID_TEXT_REPRESENTATION: '22P02',
  INVALID_DATETIME_FORMAT: '22007',
  DATETIME_FIELD_OVERFLOW: '22008',
} as const;

/** Postgres errors a client can act on. Anything else is an internal error. */
function fromDatabaseError(error: { code?: unknown }): Failure | null {
  switch (error.code) {
    case PG_ERROR.UNIQUE_VIOLATION:
      return failure(StatusCodes.CONFLICT, 'A record with these details already exists.', 'DUPLICATE');
    case PG_ERROR.CHECK_VIOLATION:
    case PG_ERROR.INVALID_TEXT_REPRESENTATION:
    case PG_ERROR.INVALID_DATETIME_FORMAT:
    case PG_ERROR.DATETIME_FIELD_OVERFLOW:
      return failure(StatusCodes.BAD_REQUEST, 'The data does not satisfy the database rules.', 'VALIDATION_ERROR');
    default:
      return null;
  }
}

function classify(error: unknown): Failure | null {
  if (error instanceof ApiError) return failure(error.statusCode, error.message, error.errorCode, error.errorDetails);
  if (error instanceof ZodError) {
    return failure(StatusCodes.BAD_REQUEST, 'Some fields need attention.', 'VALIDATION_ERROR', fieldErrors(error));
  }
  if (typeof error !== 'object' || error === null) return null;

  const type = (error as { type?: unknown }).type;
  if (type === 'entity.parse.failed') return failure(StatusCodes.BAD_REQUEST, 'The request body is not valid JSON.', 'INVALID_JSON');
  if (type === 'entity.too.large') {
    return failure(StatusCodes.REQUEST_TOO_LONG, 'The request body is too large.', 'PAYLOAD_TOO_LARGE');
  }
  return fromDatabaseError(error as { code?: unknown });
}

/**
 * The single error boundary. Known errors keep their status and message; anything
 * unexpected is logged server-side and answered with a generic 500, so stack traces,
 * SQL and internal messages never reach the client.
 */
const globalErrorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const known = classify(error);
  if (!known) {
    console.error(`[${req.method} ${req.originalUrl}]`, error);
  }
  const { statusCode, body } =
    known ?? failure(StatusCodes.INTERNAL_SERVER_ERROR, 'Something went wrong on our side. Please try again.', 'INTERNAL_ERROR');
  res.status(statusCode).json(body);
};

export default globalErrorHandler;
