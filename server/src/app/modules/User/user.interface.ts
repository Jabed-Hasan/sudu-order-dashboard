import type { PublicUser } from '../../../../../shared/orders.js';

/** A user row including the password hash. Never leaves the Auth/User modules. */
export interface IUserWithPassword extends PublicUser {
  passwordHash: string;
}
