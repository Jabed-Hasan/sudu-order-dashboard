import express from 'express';
import { AuthRoutes } from '../modules/Auth/auth.routes.js';
import { HealthRoutes } from '../modules/Health/health.routes.js';
import { OrderRoutes } from '../modules/Order/order.routes.js';

const router = express.Router();

const moduleRoutes = [
  { path: '/health', route: HealthRoutes },
  { path: '/auth', route: AuthRoutes },
  { path: '/orders', route: OrderRoutes },
];

moduleRoutes.forEach(({ path, route }) => router.use(path, route));

export default router;
