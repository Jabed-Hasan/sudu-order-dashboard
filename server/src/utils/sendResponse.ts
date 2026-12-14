import type { Response } from 'express';
import type { ApiSuccess, PageMeta } from '../../../shared/orders.js';

interface ResponsePayload<T> {
  statusCode: number;
  message: string;
  meta?: PageMeta;
  data: T;
}

/** Sends every successful response in one envelope: `{ success, message, meta?, data }`. */
const sendResponse = <T>(res: Response, { statusCode, message, meta, data }: ResponsePayload<T>): void => {
  const body: ApiSuccess<T> = { success: true, message, ...(meta && { meta }), data };
  res.status(statusCode).json(body);
};

export default sendResponse;
