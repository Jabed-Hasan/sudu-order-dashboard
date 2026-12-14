import type { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import sendResponse from '../../../utils/sendResponse.js';
import ApiError from '../../errors/ApiError.js';
import { AuthService } from './auth.service.js';

const login = async (req: Request, res: Response) => {
  const result = await AuthService.login(req.body);
  sendResponse(res, { statusCode: StatusCodes.OK, message: 'Signed in successfully.', data: result });
};

const getMe = async (req: Request, res: Response) => {
  if (!req.user) throw ApiError.unauthorized();
  const result = await AuthService.getMe(req.user);
  sendResponse(res, { statusCode: StatusCodes.OK, message: 'Current user retrieved.', data: result });
};

export const AuthController = { login, getMe };
