import type { UserRole } from '../../../../../shared/orders.js';

export const USER_ROLE = {
  viewer: 'viewer',
  planner: 'planner',
  manager: 'manager',
} as const satisfies Record<UserRole, UserRole>;

/** Roles that may create orders and change their status. Viewers are read-only. */
export const ORDER_WRITE_ROLES: UserRole[] = [USER_ROLE.planner, USER_ROLE.manager];
