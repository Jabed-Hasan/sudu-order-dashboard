import type { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import type { ApiFailure } from '../../../../shared/orders.js';

/** Unknown API routes answer in the API's error format instead of Express's HTML page. */
const notFound = (req: Request, res: Response): void => {
  const body: ApiFailure = {
    success: false,
    message: `No API route for ${req.method} ${req.originalUrl}.`,
    errorCode: 'NOT_FOUND',
  };
  res.status(StatusCodes.NOT_FOUND).json(body);
};

export default notFound;
