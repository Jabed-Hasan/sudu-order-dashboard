import type { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { database } from '../../../database/index.js';
import sendResponse from '../../../utils/sendResponse.js';

/** Liveness + database reachability, for uptime monitors and the hosting platform. */
const getHealth = async (_req: Request, res: Response) => {
  await database.client.query('SELECT 1');
  sendResponse(res, { statusCode: StatusCodes.OK, message: 'Service is healthy.', data: { status: 'ok', time: new Date().toISOString() } });
};

export const HealthController = { getHealth };
