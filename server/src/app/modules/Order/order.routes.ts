import express from 'express';
import { clock } from '../../../helpers/clock.js';
import auth from '../../middlewares/auth.js';
import validateRequest from '../../middlewares/validateRequest.js';
import { ORDER_DELETE_ROLES, ORDER_WRITE_ROLES } from '../User/user.constant.js';
import { OrderController } from './order.controller.js';
import { OrderValidation } from './order.validation.js';

const router = express.Router();

// Reads: any signed-in user. Create, edit and status changes: planners and managers. Delete: managers.
router.get('/', auth(), OrderController.getAllOrders);
// Fixed paths come before '/:id', so "summary" and "changes" are not read as ids.
router.get('/summary', auth(), OrderController.getOrderSummary);
router.get('/changes', auth(), OrderController.getOrderChanges);
router.get('/:id', auth(), OrderController.getOrderById);

router.post(
  '/',
  auth(...ORDER_WRITE_ROLES),
  validateRequest(() => OrderValidation.create(clock.today())),
  OrderController.createOrder,
);

router.patch('/:id', auth(...ORDER_WRITE_ROLES), validateRequest(OrderValidation.update), OrderController.updateOrder);

router.delete('/:id', auth(...ORDER_DELETE_ROLES), OrderController.deleteOrder);

export const OrderRoutes = router;
