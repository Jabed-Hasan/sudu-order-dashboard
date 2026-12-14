import { StatusCodes } from 'http-status-codes';

/**
 * An error the client is meant to see. Services throw it; `globalErrorHandler`
 * turns it into `{ success: false, message, errorCode, errorDetails? }` with its status.
 */
class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly errorCode: string,
    readonly errorDetails?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static badRequest(message: string, errorDetails?: Record<string, string>) {
    return new ApiError(StatusCodes.BAD_REQUEST, message, 'VALIDATION_ERROR', errorDetails);
  }

  static unauthorized(message = 'Sign in to continue.') {
    return new ApiError(StatusCodes.UNAUTHORIZED, message, 'UNAUTHORIZED');
  }

  static forbidden(message = 'You do not have permission to do that.') {
    return new ApiError(StatusCodes.FORBIDDEN, message, 'FORBIDDEN');
  }

  static notFound(message = 'Not found.') {
    return new ApiError(StatusCodes.NOT_FOUND, message, 'NOT_FOUND');
  }

  static conflict(errorCode: string, message: string) {
    return new ApiError(StatusCodes.CONFLICT, message, errorCode);
  }
}

export default ApiError;
