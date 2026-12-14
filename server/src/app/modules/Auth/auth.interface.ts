import type { UserRole } from '../../../../../shared/orders.js';

/** The identity carried in the access token and attached to `req.user`. */
export interface IJwtUser {
  id: number;
  name: string;
  role: UserRole;
}
