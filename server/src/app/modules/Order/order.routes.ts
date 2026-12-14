import express from 'express';
import { clock } from '../../../helpers/clock.js';
import auth from '../../middlewares/auth.js';
import validateRequest from '../../middlewares/validateRequest.js';
import { ORDER_WRITE_ROLES } from '../User/user.constant.js';
import { OrderController } from './order.controller.js';
import { OrderValidation } from './order.validation.js';

const router = express.Router();

// Reads: any signed-in user. Writes: planners and managers only.
router.get('/', auth(), OrderController.getAllOrders);
router.get('/summary', auth(), OrderController.getOrderSummary); // before '/:id', so "summary" is not read as an id
router.get('/:id', auth(), OrderController.getOrderById);

router.post(
  '/',
  auth(...ORDER_WRITE_ROLES),
  validateRequest(() => OrderValidation.create(clock.today())),
  OrderController.createOrder,
);

router.patch('/:id', auth(...ORDER_WRITE_ROLES), validateRequest(OrderValidation.updateStatus), OrderController.updateOrderStatus);

export const OrderRoutes = router;
