import type { IJwtUser } from '../modules/Auth/auth.interface.js';

declare module 'express-serve-static-core' {
  interface Request {
    /** The authenticated user, set by the `auth()` middleware. */
    user?: IJwtUser;
  }
}
