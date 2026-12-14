import type { UserRole } from '../../../../../shared/orders.js';

export const USER_ROLE = {
  viewer: 'viewer',
  planner: 'planner',
  manager: 'manager',
} as const satisfies Record<UserRole, UserRole>;

/** Roles that may create and edit orders and change their status. Viewers are read-only. */
export const ORDER_WRITE_ROLES: UserRole[] = [USER_ROLE.planner, USER_ROLE.manager];

/** Roles that may delete orders. */
export const ORDER_DELETE_ROLES: UserRole[] = [USER_ROLE.manager];
