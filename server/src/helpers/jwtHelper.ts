import jwt from 'jsonwebtoken';
import { USER_ROLES, type UserRole } from '../../../shared/orders.js';
import type { IJwtUser } from '../app/modules/Auth/auth.interface.js';
import config from '../config/index.js';

const ALGORITHM = 'HS256';
const ISSUER = 'production-order-dashboard';
const AUDIENCE = 'production-order-dashboard-api';

/** Signs an access token carrying only what authorization needs: id, display name and role. */
const generateToken = (user: IJwtUser): string =>
  jwt.sign({ name: user.name, role: user.role }, config.jwt.secret, {
    subject: String(user.id),
    algorithm: ALGORITHM,
    expiresIn: config.jwt.expiresInSeconds,
    issuer: ISSUER,
    audience: AUDIENCE,
  });

/**
 * Verifies signature, algorithm (rejecting `alg: none` and key-confusion tricks),
 * issuer, audience and expiry, then checks the claims have the expected shape.
 * Throws `jwt.JsonWebTokenError` / `jwt.TokenExpiredError` on failure.
 */
const verifyToken = (token: string): IJwtUser => {
  const payload = jwt.verify(token, config.jwt.secret, { algorithms: [ALGORITHM], issuer: ISSUER, audience: AUDIENCE });
  if (typeof payload === 'string') throw new jwt.JsonWebTokenError('Unexpected token payload.');

  const id = Number(payload.sub);
  const role = payload.role as UserRole;
  if (!Number.isSafeInteger(id) || typeof payload.name !== 'string' || !USER_ROLES.includes(role)) {
    throw new jwt.JsonWebTokenError('Token claims are invalid.');
  }
  return { id, name: payload.name, role };
};

export const JwtHelper = { generateToken, verifyToken };
