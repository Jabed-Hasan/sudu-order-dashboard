import { STATUS_ACTIONS, type OrderStatus, type StatusAction } from '@shared/orders';
import type { IconName } from '@/components/AppIcon.vue';

/** The icon on each status button, chosen by where the move goes. */
const ICONS: Record<OrderStatus, IconName> = {
  pending: 'undo',
  in_progress: 'play',
  on_hold: 'pause',
  quality_check: 'flask',
  completed: 'check',
  rejected: 'ban',
  cancelled: 'ban',
};

export interface ActionButton extends StatusAction {
  icon: IconName;
}

export const actionIcon = (action: StatusAction): IconName =>
  action.kind === 'back' ? 'undo' : ICONS[action.to];

/** Every move out of `status`, with its icon. */
export const actionsFor = (status: OrderStatus): ActionButton[] =>
  STATUS_ACTIONS[status].map((action) => ({ ...action, icon: actionIcon(action) }));

/** The moves offered inline in rows and cards. Reject and cancel need a reason, so they live in the detail drawer. */
export const quickActionsFor = (status: OrderStatus): ActionButton[] => actionsFor(status).filter((action) => action.kind !== 'stop');
