import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { UserRole } from '../../../../shared/orders.js';
import { JwtHelper } from '../../helpers/jwtHelper.js';
import ApiError from '../errors/ApiError.js';

/**
 * Authentication + authorization guard.
 *
 *   auth()                          any signed-in user
 *   auth('planner', 'manager')      only these roles (others get 403)
 *
 * Reads `Authorization: Bearer <jwt>`, verifies it and attaches the user to `req.user`.
 */
const auth =
  (...allowedRoles: UserRole[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    const [scheme, token] = (req.get('authorization') ?? '').split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) throw ApiError.unauthorized();

    try {
      req.user = JwtHelper.verifyToken(token);
    } catch (error) {
      throw ApiError.unauthorized(
        error instanceof jwt.TokenExpiredError ? 'Your session has expired. Sign in again.' : 'Sign in to continue.',
      );
    }

    if (allowedRoles.length && !allowedRoles.includes(req.user.role)) {
      throw ApiError.forbidden(`Your role (${req.user.role}) is not allowed to do this. It needs: ${allowedRoles.join(' or ')}.`);
    }
    next();
  };

export default auth;
